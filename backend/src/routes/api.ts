import { Router, Request, Response } from 'express';
import {
  generateProductVideo,
  generateImage,
  generateTTS,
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
} from '../services/credits';
import { config } from '../config';
import { ProductRequest } from '../types';

// Types pour les réponses Wave API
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
      // Fallback via client_reference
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

// ===== GENERATION VIDEO =====

router.post('/generate', async (req: Request, res: Response) => {
  try {
    const { userId, imageBase64 } = req.body;

    if (userId && !deductCredits(userId, COSTS.video)) {
      return res.status(402).json({
        error: `Crédits insuffisants (${COSTS.video} requis).`,
        credits: getCredits(userId),
      });
    }

    if (!imageBase64) {
      return res.status(400).json({ error: 'Aucune image fournie.' });
    }

    const productReq: ProductRequest = {
      name: req.body.name || 'Produit',
      message: req.body.message || '',
      videoType: req.body.videoType || 'rotation-360',
      ambiance: req.body.ambiance || 'corporate',
      duration: req.body.duration || '5',
    };

    // fal.subscribe gère le polling côté serveur — attend la vidéo complète
    const { videoUrl } = await generateProductVideo(productReq, imageBase64);

    // TTS optionnel
    let audioUrl: string | null = null;
    try {
      audioUrl = await generateTTS(productReq.name, productReq.message, productReq.ambiance);
    } catch { /* audio optionnel */ }

    res.json({
      videoUrl,
      audioUrl,
      credits: userId ? getCredits(userId) : undefined,
    });
  } catch (error: any) {
    console.error('[API /generate] Error:', error.message);
    res.status(500).json({ error: error.message || 'Erreur génération vidéo.' });
  }
});

// ===== GENERATION IMAGE =====

router.post('/generate-image', async (req: Request, res: Response) => {
  try {
    const { userId } = req.body;

    if (userId && !deductCredits(userId, COSTS.image)) {
      return res.status(402).json({
        error: `Crédits insuffisants (${COSTS.image} requis).`,
        credits: getCredits(userId),
      });
    }

    const productReq: ProductRequest = {
      name: req.body.name || 'Produit',
      message: req.body.message || '',
      videoType: req.body.videoType || 'rotation-360',
      ambiance: req.body.ambiance || 'corporate',
      duration: req.body.duration || '5',
    };

    const { imageUrl } = await generateImage(productReq);

    res.json({
      imageUrl,
      credits: userId ? getCredits(userId) : undefined,
    });
  } catch (error: any) {
    console.error('[API /generate-image] Error:', error.message);
    res.status(500).json({ error: error.message || "Erreur génération image." });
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
