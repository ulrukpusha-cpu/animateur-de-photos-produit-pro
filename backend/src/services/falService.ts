import { fal } from '@fal-ai/client';
import { config } from '../config';
import { ProductRequest } from '../types';

fal.config({ credentials: config.falKey });

// ===== HELPERS =====

// Extraire une URL profonde d'un objet inconnu
function deepFind(obj: any, ...paths: string[]): string | undefined {
  for (const path of paths) {
    let current = obj;
    for (const key of path.split('.')) {
      if (current == null) break;
      current = current[key];
    }
    if (typeof current === 'string' && current.startsWith('http')) {
      return current;
    }
  }
  return undefined;
}

// Timeout wrapper pour éviter les requêtes qui bloquent indéfiniment
function withTimeout<T>(promise: Promise<T>, ms: number, label: string): Promise<T> {
  return new Promise<T>((resolve, reject) => {
    const timer = setTimeout(() => {
      reject(new Error(`${label} : timeout après ${Math.round(ms / 1000)}s. Réessayez.`));
    }, ms);

    promise
      .then((val) => { clearTimeout(timer); resolve(val); })
      .catch((err) => { clearTimeout(timer); reject(err); });
  });
}

// Uploader l'image sur le storage Fal pour fiabilité (au lieu d'envoyer du base64 brut)
async function uploadToFalStorage(dataUrl: string): Promise<string> {
  try {
    // Extraire les données du data URL
    const matches = dataUrl.match(/^data:([^;]+);base64,(.+)$/);
    if (!matches) {
      console.log('[Upload] Pas un data URL, utilisation directe');
      return dataUrl;
    }

    const mimeType = matches[1];
    const base64Data = matches[2];
    const buffer = Buffer.from(base64Data, 'base64');

    // Créer un Blob/File pour l'upload
    const blob = new Blob([buffer], { type: mimeType });
    const ext = mimeType.includes('png') ? 'png' : 'jpg';
    const file = new File([blob], `product.${ext}`, { type: mimeType });

    const url = await fal.storage.upload(file);
    console.log(`[Upload] Image uploadée sur Fal storage: ${url}`);
    return url;
  } catch (err: any) {
    console.warn(`[Upload] Échec upload storage, fallback data URL: ${err.message}`);
    return dataUrl;
  }
}

// ===== VIDEO: Kling V3 Image-to-Video =====

export async function generateProductVideo(
  req: ProductRequest,
  imageDataUrl: string
): Promise<{ videoUrl: string }> {
  // Uploader l'image sur Fal storage d'abord
  const imageUrl = await uploadToFalStorage(imageDataUrl);

  // Construire le prompt en incluant le message de l'utilisateur
  const motionByStyle: Record<string, string> = {
    'rotation-360': `The ${req.name} slowly rotates 360 degrees on a reflective surface. Camera orbits smoothly around the product. Studio lighting.`,
    'action': `The ${req.name} is shown in dynamic real-life use. Energetic camera movement, cinematic tracking shot.`,
    'unboxing': `Hands open a premium box revealing the ${req.name}. Dramatic slow reveal with soft lighting. Close-up shot.`,
    'before-after': `Smooth transition revealing the ${req.name} from plain to premium. Side-by-side comparison with elegant lighting.`,
  };

  let prompt = motionByStyle[req.videoType] || motionByStyle['rotation-360'];

  // IMPORTANT: Ajouter le message personnalisé de l'utilisateur au prompt
  if (req.message && req.message.trim()) {
    prompt += ` ${req.message.trim()}`;
  }

  console.log(`[Video] Kling V3 for "${req.name}" | style=${req.videoType} | dur=${req.duration}s`);
  console.log(`[Video] Prompt: ${prompt}`);

  const falPromise = fal.subscribe(
    'fal-ai/kling-video/v3/standard/image-to-video' as any,
    {
      input: {
        prompt,
        start_image_url: imageUrl,
        duration: req.duration,
        aspect_ratio: '16:9',
        negative_prompt: 'blur, distortion, low quality, watermark, text, deformed, ugly',
        cfg_scale: 0.5,
      } as any,
      logs: true,
      pollInterval: 5000,
      onQueueUpdate: (update) => {
        console.log(`[Video] Queue: ${update.status}`);
      },
    }
  );

  // Timeout de 5 minutes pour la vidéo
  const result = await withTimeout(falPromise, 5 * 60 * 1000, 'Génération vidéo');

  console.log(`[Video] Raw response keys:`, Object.keys(result as any));

  const videoUrl = deepFind(
    result,
    'data.video.url',
    'video.url',
    'data.output.video.url',
    'output.video.url'
  );

  if (!videoUrl) {
    const preview = JSON.stringify(result, null, 2).substring(0, 1500);
    console.error('[Video] Cannot find video URL in response:', preview);
    throw new Error("Vidéo non générée. Réponse inattendue de Fal.ai.");
  }

  console.log(`[Video] Done: ${videoUrl}`);
  return { videoUrl };
}

// ===== IMAGE: FLUX Image-to-Image (utilise la photo uploadée) =====

export async function generateImageFromPhoto(
  req: ProductRequest,
  imageDataUrl: string
): Promise<{ imageUrl: string }> {
  // Uploader l'image sur Fal storage d'abord (évite les problèmes de base64 trop gros)
  const uploadedUrl = await uploadToFalStorage(imageDataUrl);

  // Construire le prompt en incluant le message de l'utilisateur
  const sceneByAmbiance: Record<string, string> = {
    corporate: `Professional product photo of ${req.name} on clean white background, studio lighting, commercial photography, sharp focus, minimalist.`,
    energetic: `Vibrant product photo of ${req.name}, colorful dynamic setting, bold lighting, energetic commercial style, eye-catching.`,
    luxury: `Luxury product photo of ${req.name} on dark elegant surface, golden rim lighting, premium feel, soft bokeh, high-end commercial.`,
    none: `Clean product photo of ${req.name}, white background, professional studio lighting, sharp detail.`,
  };

  let prompt = sceneByAmbiance[req.ambiance] || sceneByAmbiance.none;

  // IMPORTANT: Ajouter le message personnalisé de l'utilisateur au prompt
  if (req.message && req.message.trim()) {
    prompt += ` ${req.message.trim()}`;
  }

  console.log(`[Image] FLUX img2img for "${req.name}" | ambiance=${req.ambiance}`);
  console.log(`[Image] Prompt: ${prompt}`);

  const falPromise = fal.subscribe(
    'fal-ai/flux/dev/image-to-image' as any,
    {
      input: {
        image_url: uploadedUrl,
        prompt,
        strength: 0.45,
        num_inference_steps: 28,
        num_images: 1,
        output_format: 'jpeg',
      } as any,
      logs: true,
      pollInterval: 3000,
      onQueueUpdate: (update) => {
        console.log(`[Image] Queue: ${update.status}`);
      },
    }
  );

  // Timeout de 2 minutes pour l'image
  const result = await withTimeout(falPromise, 2 * 60 * 1000, 'Génération image');

  console.log(`[Image] Raw response keys:`, Object.keys(result as any));

  const imageUrl = deepFind(
    result,
    'data.images.0.url',
    'images.0.url',
    'data.output.images.0.url',
    'output.images.0.url'
  );

  if (!imageUrl) {
    const preview = JSON.stringify(result, null, 2).substring(0, 1500);
    console.error('[Image] Cannot find image URL in response:', preview);
    throw new Error("Image non générée. Réponse inattendue de Fal.ai.");
  }

  console.log(`[Image] Done: ${imageUrl}`);
  return { imageUrl };
}

// ===== IMAGE: Text-to-Image (sans photo uploadée) =====

export async function generateImageFromText(
  req: ProductRequest
): Promise<{ imageUrl: string }> {
  const sceneByAmbiance: Record<string, string> = {
    corporate: 'clean white background, professional studio lighting, minimalist commercial style',
    energetic: 'vibrant colorful setting, dynamic angles, bold lighting, eye-catching commercial',
    luxury: 'dark elegant surface, golden rim lighting, premium feel, soft bokeh, high-end',
    none: 'white background, studio lighting, clean product photo',
  };

  let prompt = `Professional advertisement photo of ${req.name}. ${sceneByAmbiance[req.ambiance] || sceneByAmbiance.none}. Sharp focus, 8K commercial photography.`;

  // Ajouter le message personnalisé de l'utilisateur
  if (req.message && req.message.trim()) {
    prompt = `Professional advertisement photo of ${req.name}. ${req.message.trim()}. ${sceneByAmbiance[req.ambiance] || sceneByAmbiance.none}. Sharp focus, 8K commercial photography.`;
  }

  console.log(`[Image] FLUX text2img for "${req.name}"`);
  console.log(`[Image] Prompt: ${prompt}`);

  const falPromise = fal.subscribe('fal-ai/flux/dev', {
    input: {
      prompt,
      image_size: 'landscape_16_9',
      num_images: 1,
      num_inference_steps: 28,
    } as any,
    logs: true,
    pollInterval: 3000,
    onQueueUpdate: (update) => {
      console.log(`[Image] Queue: ${update.status}`);
    },
  });

  // Timeout de 2 minutes
  const result = await withTimeout(falPromise, 2 * 60 * 1000, 'Génération image');

  console.log(`[Image] Raw response keys:`, Object.keys(result as any));

  const imageUrl = deepFind(
    result,
    'data.images.0.url',
    'images.0.url',
    'data.output.images.0.url',
    'output.images.0.url'
  );

  if (!imageUrl) {
    const preview = JSON.stringify(result, null, 2).substring(0, 1500);
    console.error('[Image] Cannot find image URL in response:', preview);
    throw new Error("Image non générée. Réponse inattendue de Fal.ai.");
  }

  console.log(`[Image] Done: ${imageUrl}`);
  return { imageUrl };
}

// ===== HELPER =====

export async function uploadImageToFal(
  imageBuffer: Buffer,
  mimeType: string
): Promise<string> {
  const base64 = imageBuffer.toString('base64');
  return `data:${mimeType};base64,${base64}`;
}
