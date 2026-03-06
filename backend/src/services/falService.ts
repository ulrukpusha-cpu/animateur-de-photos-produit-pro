import { fal } from '@fal-ai/client';
import { config } from '../config';
import { ProductRequest } from '../types';

fal.config({ credentials: config.falKey });

// Helper pour extraire une valeur profonde d'un objet inconnu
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

// ===== VIDEO: Kling V3 Image-to-Video =====

export async function generateProductVideo(
  req: ProductRequest,
  imageDataUrl: string
): Promise<{ videoUrl: string }> {
  const motionByStyle: Record<string, string> = {
    'rotation-360': `The ${req.name} slowly rotates 360 degrees on a reflective surface. Camera orbits smoothly around the product. Studio lighting.`,
    'action': `The ${req.name} is shown in dynamic real-life use. Energetic camera movement, cinematic tracking shot.`,
    'unboxing': `Hands open a premium box revealing the ${req.name}. Dramatic slow reveal with soft lighting. Close-up shot.`,
    'before-after': `Smooth transition revealing the ${req.name} from plain to premium. Side-by-side comparison with elegant lighting.`,
  };

  const prompt = motionByStyle[req.videoType] || motionByStyle['rotation-360'];

  console.log(`[Video] Kling V3 for "${req.name}" | style=${req.videoType} | dur=${req.duration}s`);
  console.log(`[Video] Prompt: ${prompt}`);

  const result = await fal.subscribe(
    'fal-ai/kling-video/v3/standard/image-to-video' as any,
    {
      input: {
        prompt,
        start_image_url: imageDataUrl,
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

  console.log(`[Video] Raw response keys:`, Object.keys(result as any));

  // Essayer tous les chemins possibles (fal.subscribe peut wrapper dans .data ou pas)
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
  const sceneByAmbiance: Record<string, string> = {
    corporate: `Professional product photo of ${req.name} on clean white background, studio lighting, commercial photography, sharp focus, minimalist.`,
    energetic: `Vibrant product photo of ${req.name}, colorful dynamic setting, bold lighting, energetic commercial style, eye-catching.`,
    luxury: `Luxury product photo of ${req.name} on dark elegant surface, golden rim lighting, premium feel, soft bokeh, high-end commercial.`,
    none: `Clean product photo of ${req.name}, white background, professional studio lighting, sharp detail.`,
  };

  const prompt = sceneByAmbiance[req.ambiance] || sceneByAmbiance.none;

  console.log(`[Image] FLUX img2img for "${req.name}" | ambiance=${req.ambiance}`);

  const result = await fal.subscribe(
    'fal-ai/flux/dev/image-to-image' as any,
    {
      input: {
        image_url: imageDataUrl,
        prompt,
        strength: 0.45,
        num_inference_steps: 30,
        guidance_scale: 7.5,
        num_images: 1,
        output_format: 'jpeg',
        image_size: 'landscape_16_9',
      } as any,
      logs: true,
      onQueueUpdate: (update) => {
        console.log(`[Image] Queue: ${update.status}`);
      },
    }
  );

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

  const prompt = `Professional advertisement photo of ${req.name}. ${req.message}. ${sceneByAmbiance[req.ambiance] || sceneByAmbiance.none}. Sharp focus, 8K commercial photography.`;

  console.log(`[Image] FLUX text2img for "${req.name}"`);

  const result = await fal.subscribe('fal-ai/flux/dev', {
    input: {
      prompt,
      image_size: 'landscape_16_9',
      num_images: 1,
      num_inference_steps: 30,
      guidance_scale: 7.5,
    } as any,
    logs: true,
    onQueueUpdate: (update) => {
      console.log(`[Image] Queue: ${update.status}`);
    },
  });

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
