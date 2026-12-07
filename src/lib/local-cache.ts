'use client';

/**
 * User-scoped, lock-aware L1 (in-memory) + L2 (IndexedDB) cache for ZONO.
 * Guarantees:
 * - Every entry is scoped to an explicit authenticated `userId`.
 * - Switching accounts or logging out clears sensitive data.
 * - PIN-locked conversations are NEVER persisted to IndexedDB and are evicted immediately on lock/close.
 * - Never caches passwords, OTPs, or secrets.
 */

const DB_NAME = 'zono_client_cache_v1';
const STORE_NAME = 'kv';
const CACHE_SCHEMA_VERSION = 1;

interface CacheEnvelope<T = unknown> {
  v: number;
  uid: string;
  ts: number;
  data: T;
}

const memoryCache = new Map<string, CacheEnvelope<any>>();
let activeCacheUserId: string | null = null;
let dbPromise: Promise<IDBDatabase | null> | null = null;

function openCacheDb(): Promise<IDBDatabase | null> {
  if (typeof window === 'undefined' || typeof indexedDB === 'undefined') {
    return Promise.resolve(null);
  }
  if (dbPromise) return dbPromise;

  dbPromise = new Promise((resolve) => {
    try {
      const req = indexedDB.open(DB_NAME, 1);
      req.onupgradeneeded = () => {
        const db = req.result;
        if (!db.objectStoreNames.contains(STORE_NAME)) {
          db.createObjectStore(STORE_NAME);
        }
      };
      req.onsuccess = () => resolve(req.result);
      req.onerror = () => resolve(null);
      req.onblocked = () => resolve(null);
    } catch {
      resolve(null);
    }
  });

  return dbPromise;
}

function makeKey(userId: string, namespace: string): string {
  return `${userId}::${namespace}`;
}

export async function idbGet<T>(userId: string, namespace: string, maxAgeMs?: number): Promise<T | null> {
  if (!userId) return null;
  const fullKey = makeKey(userId, namespace);

  const mem = memoryCache.get(fullKey);
  if (mem && mem.uid === userId && mem.v === CACHE_SCHEMA_VERSION) {
    if (!maxAgeMs || Date.now() - mem.ts <= maxAgeMs) {
      return mem.data as T;
    }
  }

  const db = await openCacheDb();
  if (!db) return null;

  return new Promise((resolve) => {
    try {
      const tx = db.transaction(STORE_NAME, 'readonly');
      const store = tx.objectStore(STORE_NAME);
      const req = store.get(fullKey);
      req.onsuccess = () => {
        const env = req.result as CacheEnvelope<T> | undefined;
        if (!env || env.uid !== userId || env.v !== CACHE_SCHEMA_VERSION) {
          resolve(null);
          return;
        }
        if (maxAgeMs && Date.now() - env.ts > maxAgeMs) {
          resolve(null);
          return;
        }
        memoryCache.set(fullKey, env);
        resolve(env.data);
      };
      req.onerror = () => resolve(null);
    } catch {
      resolve(null);
    }
  });
}

export async function idbSet<T>(userId: string, namespace: string, data: T): Promise<void> {
  if (!userId) return;
  const fullKey = makeKey(userId, namespace);
  const env: CacheEnvelope<T> = {
    v: CACHE_SCHEMA_VERSION,
    uid: userId,
    ts: Date.now(),
    data,
  };
  memoryCache.set(fullKey, env);

  const db = await openCacheDb();
  if (!db) return;

  await new Promise<void>((resolve) => {
    try {
      const tx = db.transaction(STORE_NAME, 'readwrite');
      tx.objectStore(STORE_NAME).put(env, fullKey);
      tx.oncomplete = () => resolve();
      tx.onerror = () => resolve();
    } catch {
      resolve();
    }
  });
}

export async function idbDelete(userId: string, namespace: string): Promise<void> {
  if (!userId) return;
  const fullKey = makeKey(userId, namespace);
  memoryCache.delete(fullKey);

  const db = await openCacheDb();
  if (!db) return;

  await new Promise<void>((resolve) => {
    try {
      const tx = db.transaction(STORE_NAME, 'readwrite');
      tx.objectStore(STORE_NAME).delete(fullKey);
      tx.oncomplete = () => resolve();
      tx.onerror = () => resolve();
    } catch {
      resolve();
    }
  });
}

export async function ensureCacheScope(userId: string): Promise<void> {
  if (activeCacheUserId && activeCacheUserId !== userId) {
    await clearAllLocalCache();
  }
  activeCacheUserId = userId;
}

export async function clearAllLocalCache(): Promise<void> {
  activeCacheUserId = null;
  memoryCache.clear();
  const db = await openCacheDb();
  if (!db) return;

  await new Promise<void>((resolve) => {
    try {
      const tx = db.transaction(STORE_NAME, 'readwrite');
      tx.objectStore(STORE_NAME).clear();
      tx.oncomplete = () => resolve();
      tx.onerror = () => resolve();
    } catch {
      resolve();
    }
  });
}

export function getCachedSync<T>(userId: string, namespace: string, maxAgeMs?: number): T | null {
  if (!userId) return null;
  const fullKey = makeKey(userId, namespace);
  const mem = memoryCache.get(fullKey);
  if (!mem || mem.uid !== userId || mem.v !== CACHE_SCHEMA_VERSION) return null;
  if (maxAgeMs && Date.now() - mem.ts > maxAgeMs) return null;
  return mem.data as T;
}

export async function setCachedMessages(
  userId: string,
  conversationId: string,
  payload: { messages: any[]; hasMore: boolean },
  isLocked: boolean
): Promise<void> {
  if (!userId || !conversationId) return;
  const ns = `msgs:${conversationId}`;
  if (isLocked) {
    await idbDelete(userId, ns);
    return;
  }
  // Cap persisted history per conversation to the most recent 60 messages to stay compact
  const trimmed =
    payload.messages.length > 60
      ? payload.messages.slice(payload.messages.length - 60)
      : payload.messages;
  await idbSet(userId, ns, {
    messages: trimmed,
    hasMore: payload.hasMore || payload.messages.length > 60,
  });
}

export async function evictConversationCache(userId: string, conversationId: string): Promise<void> {
  if (!userId || !conversationId) return;
  await idbDelete(userId, `msgs:${conversationId}`);
}
