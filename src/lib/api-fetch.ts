'use client';

import { supabase } from '@/lib/supabase';
import { getChatUnlockToken, getVaultUnlockToken } from '@/lib/universe-lock-client';

let cachedAccessToken: string | null = null;
let cachedTokenExpMs = 0;

export function setCachedAccessToken(token: string | null, expiresAtSec?: number | null) {
  cachedAccessToken = token;
  cachedTokenExpMs = expiresAtSec ? expiresAtSec * 1000 : token ? Date.now() + 300_000 : 0;
}

export async function getAccessToken(): Promise<string | null> {
  if (cachedAccessToken && Date.now() < cachedTokenExpMs - 15_000) {
    return cachedAccessToken;
  }
  try {
    const { data } = await supabase.auth.getSession();
    const sess = data?.session;
    if (sess?.access_token) {
      setCachedAccessToken(sess.access_token, sess.expires_at ?? null);
      return sess.access_token;
    }
    setCachedAccessToken(null, null);
    return null;
  } catch {
    return null;
  }
}

export async function authFetch(
  input: RequestInfo | URL,
  init: RequestInit & { conversationId?: string; coupleId?: string } = {}
): Promise<Response> {
  const token = await getAccessToken();
  const headers = new Headers(init.headers || {});
  if (token && !headers.has('Authorization')) {
    headers.set('Authorization', `Bearer ${token}`);
  }

  const urlStr = typeof input === 'string' ? input : input instanceof URL ? input.toString() : input.url;

  if (init.conversationId && !headers.has('x-zono-chat-unlock')) {
    const lockTok = getChatUnlockToken(init.conversationId);
    if (lockTok) headers.set('x-zono-chat-unlock', lockTok);
  } else if (urlStr.includes('/api/messages') && !headers.has('x-zono-chat-unlock')) {
    try {
      const parsed = new URL(urlStr, 'http://localhost');
      const cid = parsed.searchParams.get('conversationId');
      const lockTok = getChatUnlockToken(cid);
      if (lockTok) headers.set('x-zono-chat-unlock', lockTok);
    } catch {}
  }

  if (init.coupleId && !headers.has('x-zono-vault-unlock')) {
    const vTok = getVaultUnlockToken(init.coupleId);
    if (vTok) headers.set('x-zono-vault-unlock', vTok);
  }

  const { conversationId: _cid, coupleId: _cpid, ...fetchInit } = init;
  return fetch(input, {
    ...fetchInit,
    headers,
  });
}
