import { ProductFormData } from '../types';

const API_URL = import.meta.env.VITE_API_URL || 'http://localhost:4000';

/**
 * Apercu statique - Envoie les donnees au backend qui appelle Fal.ai FLUX
 * Retourne une URL d'image (au lieu du base64 de l'ancien geminiService)
 */
export async function generateStaticPreview(
  formData: ProductFormData
): Promise<string> {
  if (!formData.image) throw new Error("Aucune image de produit fournie.");

  const response = await fetch(`${API_URL}/api/preview`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      name: formData.name,
      message: formData.message,
      videoType: formData.videoType,
      ambiance: formData.ambiance,
      duration: formData.duration,
      imageBase64: formData.image,
    }),
  });

  if (!response.ok) {
    const err = await response.json().catch(() => ({}));
    throw new Error(err.error || `Erreur serveur (${response.status})`);
  }

  const data = await response.json();
  return data.imageUrl;
}

/**
 * Lance la generation video de maniere asynchrone
 * Retourne un requestId pour le suivi + audioUrl optionnel
 */
export async function startVideoGeneration(
  formData: ProductFormData
): Promise<{ requestId: string; audioUrl: string | null }> {
  if (!formData.image) throw new Error("Aucune image de produit fournie.");

  const response = await fetch(`${API_URL}/api/generate`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      name: formData.name,
      message: formData.message,
      videoType: formData.videoType,
      ambiance: formData.ambiance,
      duration: formData.duration,
      imageBase64: formData.image,
    }),
  });

  if (!response.ok) {
    const err = await response.json().catch(() => ({}));
    throw new Error(err.error || `Erreur serveur (${response.status})`);
  }

  return response.json();
}

/**
 * Verifie le statut d'une generation video en cours
 * Appele en polling par le frontend toutes les 5 secondes
 */
export async function checkGenerationStatus(
  requestId: string
): Promise<{
  status: 'IN_QUEUE' | 'IN_PROGRESS' | 'COMPLETED' | 'FAILED';
  videoUrl?: string;
  logs?: Array<{ message: string; timestamp: string }>;
}> {
  const response = await fetch(`${API_URL}/api/status/${requestId}`);

  if (!response.ok) {
    const err = await response.json().catch(() => ({}));
    throw new Error(err.error || `Erreur serveur (${response.status})`);
  }

  return response.json();
}
