import { ProductFormData } from '../types';

const API_URL = import.meta.env.VITE_API_URL || 'http://localhost:4000';

async function apiPost(endpoint: string, body: Record<string, unknown>): Promise<any> {
  let response: Response;
  try {
    response = await fetch(`${API_URL}${endpoint}`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(body),
    });
  } catch (err: any) {
    throw new Error(
      `Impossible de contacter le serveur (${API_URL}${endpoint}). ` +
      `Vérifiez votre connexion. Détail: ${err.message}`
    );
  }

  if (!response.ok) {
    const data = await response.json().catch(() => ({}));
    throw new Error(data.error || `Erreur serveur (${response.status})`);
  }

  return response.json();
}

async function apiGet(endpoint: string): Promise<any> {
  let response: Response;
  try {
    response = await fetch(`${API_URL}${endpoint}`);
  } catch (err: any) {
    throw new Error(
      `Impossible de contacter le serveur. Détail: ${err.message}`
    );
  }

  if (!response.ok) {
    const data = await response.json().catch(() => ({}));
    throw new Error(data.error || `Erreur serveur (${response.status})`);
  }

  return response.json();
}

/**
 * Apercu statique - Envoie les donnees au backend qui appelle Fal.ai FLUX
 */
export async function generateStaticPreview(
  formData: ProductFormData
): Promise<string> {
  if (!formData.image) throw new Error("Aucune image de produit fournie.");

  const data = await apiPost('/api/preview', {
    name: formData.name,
    message: formData.message,
    videoType: formData.videoType,
    ambiance: formData.ambiance,
    duration: formData.duration,
    imageBase64: formData.image,
  });

  return data.imageUrl;
}

/**
 * Lance la generation video de maniere asynchrone
 */
export async function startVideoGeneration(
  formData: ProductFormData
): Promise<{ requestId: string; audioUrl: string | null }> {
  if (!formData.image) throw new Error("Aucune image de produit fournie.");

  return apiPost('/api/generate', {
    name: formData.name,
    message: formData.message,
    videoType: formData.videoType,
    ambiance: formData.ambiance,
    duration: formData.duration,
    imageBase64: formData.image,
  });
}

/**
 * Verifie le statut d'une generation video en cours
 */
export async function checkGenerationStatus(
  requestId: string
): Promise<{
  status: 'IN_QUEUE' | 'IN_PROGRESS' | 'COMPLETED' | 'FAILED';
  videoUrl?: string;
  logs?: Array<{ message: string; timestamp: string }>;
}> {
  return apiGet(`/api/status/${requestId}`);
}
