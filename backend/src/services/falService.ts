import { fal } from '@fal-ai/client';
import { config } from '../config';
import { ProductRequest } from '../types';

// Configuration globale du client Fal.ai
fal.config({
  credentials: config.falKey,
});

/**
 * Apercu statique - Genere une image publicitaire enrichie
 * Utilise FLUX dev pour creer un visuel pro a partir de l'image produit + prompt
 */
export async function generatePreviewImage(
  req: ProductRequest,
  imageDataUrl: string
): Promise<string> {
  const prompt = `Professional high-end product advertisement for "${req.name}".
Promotional text: "${req.message}".
Style: modern commercial-grade typography, elegant layout.
Ambiance: ${req.ambiance}.
The product should be the focal point with text integrated elegantly.
Professional studio lighting, clean composition.
Reference product image provided.`;

  const result = await fal.subscribe('fal-ai/flux/dev', {
    input: {
      prompt: prompt,
      num_images: 1,
      image_size: 'landscape_16_9',
      num_inference_steps: 28,
      guidance_scale: 3.5,
    } as any,
    logs: true,
    onQueueUpdate: (update) => {
      console.log(`[Preview] Status: ${update.status}`);
    },
  });

  const imageUrl = (result as any).data?.images?.[0]?.url
    || (result as any).images?.[0]?.url;

  if (!imageUrl) {
    throw new Error("Fal.ai n'a pas retourne d'image d'apercu.");
  }

  return imageUrl;
}

/**
 * Soumission asynchrone de generation video
 * Utilise Kling V3 pour generer une video a partir d'une image produit
 * Retourne un requestId pour le suivi via polling
 */
export async function submitVideoGeneration(
  req: ProductRequest,
  imageDataUrl: string
): Promise<string> {
  const styleDetails: Record<string, string> = {
    'rotation-360': 'Smooth 360 degree rotation showcasing all angles of the product.',
    'action': 'Product in dynamic action, lifestyle context with movement and energy.',
    'unboxing': 'Dramatic unboxing reveal with anticipation and excitement.',
    'before-after': 'Clear before/after transformation showing the product impact.',
  };

  const prompt = `High-quality commercial video for product "${req.name}".
${styleDetails[req.videoType] || styleDetails['rotation-360']}
Promotional message: "${req.message}".
Ambiance: ${req.ambiance}.
Duration: ${req.duration} seconds.
Professional camera work, smooth lighting, cinematic quality.
Use the provided image as the reference for the product's appearance.`;

  const { request_id } = await fal.queue.submit('fal-ai/kling-video/v3', {
    input: {
      prompt: prompt,
      image_url: imageDataUrl,
      duration: req.duration,
      aspect_ratio: '16:9',
    } as any,
  });

  console.log(`[Video] Generation soumise, requestId: ${request_id}`);
  return request_id;
}

/**
 * Verification du statut d'une generation video en cours
 * Retourne le statut + l'URL video quand terminee
 */
export async function checkVideoStatus(requestId: string): Promise<{
  status: string;
  videoUrl?: string;
  logs?: Array<{ message: string; timestamp: string }>;
}> {
  const statusResult = await fal.queue.status('fal-ai/kling-video/v3', {
    requestId,
    logs: true,
  });

  if (statusResult.status === 'COMPLETED') {
    const result = await fal.queue.result('fal-ai/kling-video/v3', {
      requestId,
    });

    const videoUrl = (result as any).data?.video?.url
      || (result as any).video?.url;

    return {
      status: 'COMPLETED',
      videoUrl,
      logs: (statusResult as any).logs,
    };
  }

  return {
    status: statusResult.status,
    logs: (statusResult as any).logs,
  };
}

/**
 * Generation Text-to-Speech
 * Utilise F5-TTS pour generer une voix-off publicitaire
 * Retourne l'URL du fichier audio ou null si ambiance = 'none'
 */
export async function generateTTS(
  productName: string,
  message: string,
  ambiance: string
): Promise<string | null> {
  if (ambiance === 'none') return null;

  try {
    const text = `Discover ${productName}. ${message}`;

    // Utiliser le modele MiniMax Speech pour le TTS (plus flexible que F5-TTS)
    const result = await fal.subscribe('fal-ai/minimax-tts/speech-02-hd' as any, {
      input: {
        text: text,
      } as any,
      logs: true,
      onQueueUpdate: (update) => {
        console.log(`[TTS] Status: ${update.status}`);
      },
    });

    const audioUrl = (result as any).data?.audio_url?.url
      || (result as any).audio_url?.url
      || (result as any).data?.audio?.url
      || (result as any).audio?.url;

    return audioUrl || null;
  } catch (error) {
    console.error('[TTS] Echec de la generation audio:', error);
    return null;
  }
}

/**
 * Convertit un buffer d'image en data URL pour envoi a Fal.ai
 * Utilise principalement par le bot Telegram
 */
export async function uploadImageToFal(
  imageBuffer: Buffer,
  mimeType: string
): Promise<string> {
  const base64 = imageBuffer.toString('base64');
  return `data:${mimeType};base64,${base64}`;
}
