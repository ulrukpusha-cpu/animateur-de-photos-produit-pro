import { fal } from '@fal-ai/client';
import { config } from '../config';
import { ProductRequest } from '../types';

fal.config({ credentials: config.falKey });

// ===== VIDEO GENERATION (Kling V3) =====

export async function generateProductVideo(
  req: ProductRequest,
  imageDataUrl: string
): Promise<{ videoUrl: string }> {
  const styleDetails: Record<string, string> = {
    'rotation-360': 'Smooth cinematic 360 degree rotation of the product on a clean surface.',
    'action': 'Product shown in dynamic real-life use, energetic movement.',
    'unboxing': 'Dramatic unboxing reveal, hands opening a premium box.',
    'before-after': 'Split-screen before and after transformation.',
  };

  const prompt = `${styleDetails[req.videoType] || styleDetails['rotation-360']} Product: ${req.name}. ${req.message}. Professional studio lighting, 4K quality.`;

  console.log(`[Video] Starting Kling V3 generation for "${req.name}"...`);

  const result = await fal.subscribe(
    'fal-ai/kling-video/v3/standard/image-to-video' as any,
    {
      input: {
        prompt,
        start_image_url: imageDataUrl,
        duration: req.duration,
        aspect_ratio: '16:9',
        negative_prompt: 'blur, distortion, low quality, watermark, text overlay, deformed',
        cfg_scale: 0.5,
      } as any,
      logs: true,
      pollInterval: 5000,
      onQueueUpdate: (update) => {
        console.log(`[Video] ${update.status}`);
      },
    }
  );

  const videoUrl =
    (result as any).data?.video?.url ||
    (result as any).video?.url;

  if (!videoUrl) {
    console.error('[Video] Response structure:', JSON.stringify(result, null, 2).substring(0, 500));
    throw new Error("La vidéo n'a pas été générée. Réponse inattendue de Fal.ai.");
  }

  console.log(`[Video] Done: ${videoUrl}`);
  return { videoUrl };
}

// ===== IMAGE GENERATION (FLUX) =====

export async function generateImage(
  req: ProductRequest,
  imageDataUrl?: string
): Promise<{ imageUrl: string }> {
  const ambianceStyle: Record<string, string> = {
    corporate: 'clean minimalist corporate style, white background, professional lighting',
    energetic: 'vibrant colors, dynamic angles, bold typography, street style',
    luxury: 'dark moody background, golden accents, premium feel, soft bokeh',
    none: 'clean white background, studio lighting',
  };

  const prompt = `High-end product advertisement photo. Product: "${req.name}". Message: "${req.message}". Style: ${ambianceStyle[req.ambiance] || ambianceStyle.none}. Professional commercial photography, 8K quality, sharp focus on product.`;

  console.log(`[Image] Starting FLUX generation for "${req.name}"...`);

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
      console.log(`[Image] ${update.status}`);
    },
  });

  const imageUrl =
    (result as any).data?.images?.[0]?.url ||
    (result as any).images?.[0]?.url;

  if (!imageUrl) {
    console.error('[Image] Response structure:', JSON.stringify(result, null, 2).substring(0, 500));
    throw new Error("L'image n'a pas été générée. Réponse inattendue de Fal.ai.");
  }

  console.log(`[Image] Done: ${imageUrl}`);
  return { imageUrl };
}

// ===== TTS =====

export async function generateTTS(
  productName: string,
  message: string,
  ambiance: string
): Promise<string | null> {
  if (ambiance === 'none') return null;

  try {
    const text = `Discover ${productName}. ${message}`;

    const result = await fal.subscribe(
      'fal-ai/minimax-tts/speech-02-hd' as any,
      {
        input: { text } as any,
        logs: true,
        onQueueUpdate: (update) => {
          console.log(`[TTS] ${update.status}`);
        },
      }
    );

    const audioUrl =
      (result as any).data?.audio_url?.url ||
      (result as any).audio_url?.url ||
      (result as any).data?.audio?.url ||
      (result as any).audio?.url;

    return audioUrl || null;
  } catch (error) {
    console.error('[TTS] Failed:', error);
    return null;
  }
}

// ===== HELPERS =====

export async function uploadImageToFal(
  imageBuffer: Buffer,
  mimeType: string
): Promise<string> {
  const base64 = imageBuffer.toString('base64');
  return `data:${mimeType};base64,${base64}`;
}
