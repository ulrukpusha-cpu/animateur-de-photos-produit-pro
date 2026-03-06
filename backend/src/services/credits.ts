// Système de crédits en mémoire (MVP)
// En production : migrer vers Redis ou PostgreSQL

const userCredits = new Map<string, number>();
const FREE_CREDITS = 3;

export const COSTS = {
  video: 3,
  image: 1,
  preview: 0,
} as const;

export const PACKS = [
  { id: 'starter', name: 'Pack Starter', credits: 10, price: 2000, currency: 'XOF' },
  { id: 'pro', name: 'Pack Pro', credits: 30, price: 5000, currency: 'XOF' },
  { id: 'business', name: 'Pack Business', credits: 75, price: 10000, currency: 'XOF' },
] as const;

export function getCredits(userId: string): number {
  if (!userCredits.has(userId)) {
    userCredits.set(userId, FREE_CREDITS);
  }
  return userCredits.get(userId)!;
}

export function deductCredits(userId: string, amount: number): boolean {
  const current = getCredits(userId);
  if (current < amount) return false;
  userCredits.set(userId, current - amount);
  return true;
}

export function addCredits(userId: string, amount: number): number {
  const current = getCredits(userId);
  const newBalance = current + amount;
  userCredits.set(userId, newBalance);
  return newBalance;
}

// Stockage des sessions Wave en attente
const pendingSessions = new Map<string, { userId: string; packId: string; credits: number }>();

export function storePendingSession(
  sessionId: string,
  userId: string,
  packId: string,
  credits: number
): void {
  pendingSessions.set(sessionId, { userId, packId, credits });
}

export function getPendingSession(sessionId: string) {
  return pendingSessions.get(sessionId);
}

export function removePendingSession(sessionId: string): void {
  pendingSessions.delete(sessionId);
}

// Anti-abus Djamo : limite 1 confirmation par user par 30 min
const djamoLastClaim = new Map<string, number>();

export function canClaimDjamo(userId: string): boolean {
  const last = djamoLastClaim.get(userId);
  if (!last) return true;
  return Date.now() - last > 30 * 60 * 1000; // 30 min
}

export function markDjamoClaimed(userId: string): void {
  djamoLastClaim.set(userId, Date.now());
}
