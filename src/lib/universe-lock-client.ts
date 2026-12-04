'use client';

/**
 * Strictly volatile in-memory unlock store for 6-digit Partner Chat Lock and Secret Vault PIN.
 * Zero persistence in localStorage, sessionStorage, cookies, or service worker cache.
 */
const chatUnlockTokens = new Map<string, { token: string; expiresAt: number }>();
const vaultUnlockTokens = new Map<string, { token: string; expiresAt: number }>();
const lockListeners = new Set<() => void>();

function notifyListeners() {
  lockListeners.forEach((cb) => {
    try {
      cb();
    } catch {}
  });
}

export function subscribeLockChanges(cb: () => void): () => void {
  lockListeners.add(cb);
  return () => lockListeners.delete(cb);
}

export function setChatUnlockToken(conversationId: string, token: string, expiresAt?: number): void {
  if (!conversationId || !token) return;
  chatUnlockTokens.set(conversationId, {
    token,
    expiresAt: expiresAt || Date.now() + 15 * 60 * 1000,
  });
  notifyListeners();
}

export function getChatUnlockToken(conversationId?: string | null): string | null {
  if (!conversationId) return null;
  const entry = chatUnlockTokens.get(conversationId);
  if (!entry) return null;
  if (Date.now() > entry.expiresAt) {
    chatUnlockTokens.delete(conversationId);
    notifyListeners();
    return null;
  }
  return entry.token;
}

export function clearChatUnlockToken(conversationId?: string | null): void {
  if (conversationId) {
    if (chatUnlockTokens.delete(conversationId)) notifyListeners();
  } else if (chatUnlockTokens.size > 0) {
    chatUnlockTokens.clear();
    notifyListeners();
  }
}

export function setVaultUnlockToken(coupleId: string, token: string, expiresAt?: number): void {
  if (!coupleId || !token) return;
  vaultUnlockTokens.set(coupleId, {
    token,
    expiresAt: expiresAt || Date.now() + 15 * 60 * 1000,
  });
  notifyListeners();
}

export function getVaultUnlockToken(coupleId?: string | null): string | null {
  if (!coupleId) return null;
  const entry = vaultUnlockTokens.get(coupleId);
  if (!entry) return null;
  if (Date.now() > entry.expiresAt) {
    vaultUnlockTokens.delete(coupleId);
    notifyListeners();
    return null;
  }
  return entry.token;
}

export function clearVaultUnlockToken(coupleId?: string | null): void {
  if (coupleId) {
    if (vaultUnlockTokens.delete(coupleId)) notifyListeners();
  } else if (vaultUnlockTokens.size > 0) {
    vaultUnlockTokens.clear();
    notifyListeners();
  }
}

export function clearAllUniverseMemoryLocks(): void {
  const hadAny = chatUnlockTokens.size > 0 || vaultUnlockTokens.size > 0;
  chatUnlockTokens.clear();
  vaultUnlockTokens.clear();
  if (hadAny) notifyListeners();
}
