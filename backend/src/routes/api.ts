import { Router, Request, Response } from 'express';
import {
  generateProductVideo,
  generateImageFromPhoto,
  generateImageFromText,
} from '../services/falService';
import {
  getCredits,
  deductCredits,
  addCredits,
  COSTS,
  PACKS,
  storePendingSession,
  getPendingSession,
  removePendingSession,
  canClaimDjamo,
  markDjamoClaimed,
} from '../services/credits';
import { config } from '../config';
import { ProductRequest } from '../types';

interface WaveCheckoutSession {
  id: string;
  wave_launch_url: string;
  payment_status: string;
  checkout_status: string;
  client_reference?: string;
}

const router = Router();

// ===== CREDITS =====

router.get('/credits/:userId', (req: Request, res: Response) => {
  const credits = getCredits(req.params.userId);
  res.json({ credits, costs: COSTS, packs: PACKS });
});

// ===== WAVE CHECKOUT =====

router.post('/buy-credits', async (req: Request, res: Response) => {
  try {
    const { userId, packId } = req.body;
    if (!userId || !packId) {
      return res.status(400).json({ error: 'userId et packId requis.' });
    }

    const pack = PACKS.find((p) => p.id === packId);
    if (!pack) {
      return res.status(400).json({ error: 'Pack invalide.' });
    }

    if (!config.waveApiKey) {
      return res.status(503).json({ error: 'Paiement Wave non configuré sur le serveur.' });
    }

    const frontendUrl = config.frontendUrl;

    const waveRes = await fetch('https://api.wave.com/v1/checkout/sessions', {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${config.waveApiKey}`,
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({
        amount: String(pack.price),
        currency: 'XOF',
        success_url: `${frontendUrl}?payment=success&session_id={checkout_session_id}`,
        error_url: `${frontendUrl}?payment=error`,
        client_reference: `${userId}:${packId}`,
      }),
    });

    if (!waveRes.ok) {
      const err = await waveRes.text();
      console.error('[Wave] Checkout error:', err);
      return res.status(500).json({ error: 'Erreur Wave. Veuillez réessayer.' });
    }

    const session = (await waveRes.json()) as WaveCheckoutSession;
    storePendingSession(session.id, userId, packId, pack.credits);

    res.json({
      checkoutUrl: session.wave_launch_url,
      sessionId: session.id,
    });
  } catch (error: any) {
    console.error('[Wave] Error:', error);
    res.status(500).json({ error: error.message });
  }
});

router.post('/verify-payment', async (req: Request, res: Response) => {
  try {
    const { sessionId, userId } = req.body;
    if (!sessionId) {
      return res.status(400).json({ error: 'sessionId requis.' });
    }

    if (!config.waveApiKey) {
      return res.status(503).json({ error: 'Paiement Wave non configuré.' });
    }

    const waveRes = await fetch(
      `https://api.wave.com/v1/checkout/sessions/${sessionId}`,
      { headers: { Authorization: `Bearer ${config.waveApiKey}` } }
    );

    if (!waveRes.ok) {
      return res.status(500).json({ error: 'Impossible de vérifier le paiement.' });
    }

    const session = (await waveRes.json()) as WaveCheckoutSession;

    if (session.payment_status === 'succeeded') {
      const pending = getPendingSession(sessionId);
      if (pending) {
        const newBalance = addCredits(pending.userId, pending.credits);
        removePendingSession(sessionId);
        return res.json({
          success: true,
          credits: newBalance,
          message: `${pending.credits} crédits ajoutés !`,
        });
      }
      if (session.client_reference && userId) {
        const ref = session.client_reference;
        const pack = PACKS.find((p) => ref.includes(p.id));
        if (pack) {
          const newBalance = addCredits(userId, pack.credits);
          return res.json({ success: true, credits: newBalance });
        }
      }
      return res.json({ success: true });
    }

    res.json({
      success: false,
      payment_status: session.payment_status,
      checkout_status: session.checkout_status,
    });
  } catch (error: any) {
    console.error('[Wave] Verify error:', error);
    res.status(500).json({ error: error.message });
  }
});

// ===== DJAMO PAYMENT =====

router.get('/djamo-info', (_req: Request, res: Response) => {
  res.json({
    payUrl: config.djamoPayUrl,
    packs: PACKS,
  });
});

router.post('/confirm-djamo', (req: Request, res: Response) => {
  const { userId, packId } = req.body;

  if (!userId || !packId) {
    return res.status(400).json({ error: 'userId et packId requis.' });
  }

  const pack = PACKS.find((p) => p.id === packId);
  if (!pack) {
    return res.status(400).json({ error: 'Pack invalide.' });
  }

  // Anti-abus : max 1 confirmation par 30 min par user
  if (!canClaimDjamo(userId)) {
    return res.status(429).json({
      error: 'Vous avez déjà confirmé un paiement récemment. Attendez 30 minutes.',
    });
  }

  markDjamoClaimed(userId);
  const newBalance = addCredits(userId, pack.credits);

  console.log(`[Djamo] ${pack.credits} credits added for user ${userId} (pack: ${packId})`);

  res.json({
    success: true,
    credits: newBalance,
    message: `${pack.credits} crédits ajoutés !`,
  });
});

// ===== GENERATION VIDEO =====

router.post('/generate', async (req: Request, res: Response) => {
  const { userId, imageBase64 } = req.body;

  if (!imageBase64) {
    return res.status(400).json({ error: 'Aucune image fournie.' });
  }

  // Vérifier et déduire crédits
  if (userId && !deductCredits(userId, COSTS.video)) {
    return res.status(402).json({
      error: `Crédits insuffisants. Il faut ${COSTS.video} crédits pour une vidéo.`,
      credits: getCredits(userId),
    });
  }

  try {
    const productReq: ProductRequest = {
      name: req.body.name || 'Produit',
      message: req.body.message || '',
      videoType: req.body.videoType || 'rotation-360',
      ambiance: req.body.ambiance || 'corporate',
      duration: req.body.duration || '5',
    };

    const { videoUrl } = await generateProductVideo(productReq, imageBase64);

    res.json({
      videoUrl,
      credits: userId ? getCredits(userId) : undefined,
    });
  } catch (error: any) {
    // REMBOURSEMENT automatique en cas d'erreur
    if (userId) {
      addCredits(userId, COSTS.video);
      console.log(`[API] Refund ${COSTS.video} credits to ${userId}`);
    }
    console.error('[API /generate] Error:', error.message);
    res.status(500).json({
      error: error.message || 'Erreur génération vidéo.',
      credits: userId ? getCredits(userId) : undefined,
      refunded: true,
    });
  }
});

// ===== GENERATION IMAGE =====

router.post('/generate-image', async (req: Request, res: Response) => {
  const { userId, imageBase64 } = req.body;

  // Vérifier et déduire crédits
  if (userId && !deductCredits(userId, COSTS.image)) {
    return res.status(402).json({
      error: `Crédits insuffisants. Il faut ${COSTS.image} crédit pour une image.`,
      credits: getCredits(userId),
    });
  }

  try {
    const productReq: ProductRequest = {
      name: req.body.name || 'Produit',
      message: req.body.message || '',
      videoType: req.body.videoType || 'rotation-360',
      ambiance: req.body.ambiance || 'corporate',
      duration: req.body.duration || '5',
    };

    let imageUrl: string;

    // Si une photo est fournie → image-to-image (améliore la photo)
    // Sinon → text-to-image (génère de zéro)
    if (imageBase64) {
      const result = await generateImageFromPhoto(productReq, imageBase64);
      imageUrl = result.imageUrl;
    } else {
      const result = await generateImageFromText(productReq);
      imageUrl = result.imageUrl;
    }

    res.json({
      imageUrl,
      credits: userId ? getCredits(userId) : undefined,
    });
  } catch (error: any) {
    // REMBOURSEMENT automatique en cas d'erreur
    if (userId) {
      addCredits(userId, COSTS.image);
      console.log(`[API] Refund ${COSTS.image} credit to ${userId}`);
    }
    console.error('[API /generate-image] Error:', error.message);
    res.status(500).json({
      error: error.message || "Erreur génération image.",
      credits: userId ? getCredits(userId) : undefined,
      refunded: true,
    });
  }
});

// ===== HEALTH =====

router.get('/health', (_req: Request, res: Response) => {
  res.json({
    status: 'ok',
    timestamp: new Date().toISOString(),
    service: 'animateur-backend',
  });
});

export default router;
