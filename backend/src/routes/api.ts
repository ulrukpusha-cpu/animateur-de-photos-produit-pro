import { Router, Request, Response } from 'express';
import multer from 'multer';
import {
  generatePreviewImage,
  submitVideoGeneration,
  checkVideoStatus,
  generateTTS,
} from '../services/falService';
import { ProductRequest } from '../types';

const router = Router();
const upload = multer({
  storage: multer.memoryStorage(),
  limits: { fileSize: 10 * 1024 * 1024 }, // 10MB max
});

/**
 * POST /api/preview
 * Genere un apercu statique enrichi du produit
 * Accepte: multipart/form-data (champ 'image') ou JSON (champ 'imageBase64')
 */
router.post('/preview', upload.single('image'), async (req: Request, res: Response) => {
  try {
    let imageDataUrl: string;

    if (req.file) {
      const base64 = req.file.buffer.toString('base64');
      imageDataUrl = `data:${req.file.mimetype};base64,${base64}`;
    } else if (req.body.imageBase64) {
      imageDataUrl = req.body.imageBase64;
    } else {
      res.status(400).json({ error: 'Aucune image fournie.' });
      return;
    }

    const productReq: ProductRequest = {
      name: req.body.name || 'Produit',
      message: req.body.message || '',
      videoType: req.body.videoType || 'rotation-360',
      ambiance: req.body.ambiance || 'corporate',
      duration: req.body.duration || '5',
    };

    const imageUrl = await generatePreviewImage(productReq, imageDataUrl);
    res.json({ imageUrl });
  } catch (error: any) {
    console.error('[API /preview] Erreur:', error);
    res.status(500).json({
      error: error.message || "Erreur lors de la generation de l'apercu.",
    });
  }
});

/**
 * POST /api/generate
 * Lance la generation video + TTS de maniere asynchrone
 * Retourne immediatement { requestId, audioUrl }
 */
router.post('/generate', upload.single('image'), async (req: Request, res: Response) => {
  try {
    let imageDataUrl: string;

    if (req.file) {
      const base64 = req.file.buffer.toString('base64');
      imageDataUrl = `data:${req.file.mimetype};base64,${base64}`;
    } else if (req.body.imageBase64) {
      imageDataUrl = req.body.imageBase64;
    } else {
      res.status(400).json({ error: 'Aucune image fournie.' });
      return;
    }

    const productReq: ProductRequest = {
      name: req.body.name || 'Produit',
      message: req.body.message || '',
      videoType: req.body.videoType || 'rotation-360',
      ambiance: req.body.ambiance || 'corporate',
      duration: req.body.duration || '5',
    };

    // Lancer generation video + TTS en parallele
    const [requestId, audioUrl] = await Promise.all([
      submitVideoGeneration(productReq, imageDataUrl),
      generateTTS(productReq.name, productReq.message, productReq.ambiance),
    ]);

    res.json({ requestId, audioUrl });
  } catch (error: any) {
    console.error('[API /generate] Erreur:', error);
    res.status(500).json({
      error: error.message || 'Erreur lors du lancement de la generation.',
    });
  }
});

/**
 * GET /api/status/:requestId
 * Verifie l'etat d'une generation video en cours (polling)
 */
router.get('/status/:requestId', async (req: Request, res: Response) => {
  try {
    const { requestId } = req.params;
    const statusResult = await checkVideoStatus(requestId);
    res.json(statusResult);
  } catch (error: any) {
    console.error('[API /status] Erreur:', error);
    res.status(500).json({
      error: error.message || 'Erreur lors de la verification du statut.',
    });
  }
});

/**
 * GET /api/health
 * Endpoint de sante pour Railway et monitoring
 */
router.get('/health', (_req: Request, res: Response) => {
  res.json({
    status: 'ok',
    timestamp: new Date().toISOString(),
    service: 'animateur-backend',
  });
});

export default router;
