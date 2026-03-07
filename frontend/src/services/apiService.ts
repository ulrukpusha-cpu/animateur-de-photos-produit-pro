import { ProductFormData } from '../types';

const API_URL = import.meta.env.VITE_API_URL || 'http://localhost:4000';

// ===== HTTP HELPERS =====

async function apiPost(endpoint: string, body: Record<string, unknown>, timeoutMs = 120000): Promise<any> {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);

  let response: Response;
  try {
    response = await fetch(`${API_URL}${endpoint}`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(body),
      signal: controller.signal,
    });
  } catch (err: any) {
    clearTimeout(timer);
    if (err.name === 'AbortError') {
      throw new Error('La requête a expiré (timeout). L\'IA met trop de temps. Réessayez.');
    }
    throw new Error(`Impossible de contacter le serveur. Détail: ${err.message}`);
  } finally {
    clearTimeout(timer);
  }

  const data = await response.json().catch(() => ({}));

  if (!response.ok) {
    throw new Error(data.error || `Erreur serveur (${response.status})`);
  }

  return data;
}

async function apiGet(endpoint: string): Promise<any> {
  let response: Response;
  try {
    response = await fetch(`${API_URL}${endpoint}`);
  } catch (err: any) {
    throw new Error(`Impossible de contacter le serveur. Détail: ${err.message}`);
  }

  const data = await response.json().catch(() => ({}));

  if (!response.ok) {
    throw new Error(data.error || `Erreur serveur (${response.status})`);
  }

  return data;
}

// ===== USER ID =====

export function getUserId(): string {
  let id = localStorage.getItem('animateur_user_id');
  if (!id) {
    id = crypto.randomUUID();
    localStorage.setItem('animateur_user_id', id);
  }
  return id;
}

// ===== CREDITS =====

export async function getCredits(): Promise<{
  credits: number;
  costs: { video: number; image: number; preview: number };
  packs: Array<{ id: string; name: string; credits: number; price: number; currency: string }>;
}> {
  return apiGet(`/api/credits/${getUserId()}`);
}

export async function buyCredits(packId: string): Promise<{
  checkoutUrl: string;
  sessionId: string;
}> {
  return apiPost('/api/buy-credits', { userId: getUserId(), packId });
}

export async function verifyPayment(sessionId: string): Promise<{
  success: boolean;
  credits?: number;
  message?: string;
}> {
  return apiPost('/api/verify-payment', { sessionId, userId: getUserId() });
}

// ===== DJAMO =====

export async function getDjamoInfo(): Promise<{
  payUrl: string;
  packs: Array<{ id: string; name: string; credits: number; price: number; currency: string }>;
}> {
  return apiGet('/api/djamo-info');
}

export async function confirmDjamo(packId: string): Promise<{
  success: boolean;
  credits: number;
  message: string;
}> {
  return apiPost('/api/confirm-djamo', { userId: getUserId(), packId });
}

// ===== GENERATION VIDEO =====

export async function generateVideo(
  formData: ProductFormData
): Promise<{ videoUrl: string; credits?: number }> {
  if (!formData.image) throw new Error("Aucune image de produit fournie.");

  // Timeout 6 min pour la vidéo (upload + génération Kling V3)
  return apiPost('/api/generate', {
    userId: getUserId(),
    name: formData.name,
    message: formData.message,
    videoType: formData.videoType,
    ambiance: formData.ambiance,
    duration: formData.duration,
    imageBase64: formData.image,
  }, 6 * 60 * 1000);
}

// ===== GENERATION IMAGE =====

export async function generateImage(
  formData: ProductFormData
): Promise<{ imageUrl: string; credits?: number }> {
  // Timeout 3 min pour l'image (upload + génération FLUX)
  return apiPost('/api/generate-image', {
    userId: getUserId(),
    name: formData.name,
    message: formData.message,
    ambiance: formData.ambiance,
    imageBase64: formData.image || undefined,
  }, 3 * 60 * 1000);
}
