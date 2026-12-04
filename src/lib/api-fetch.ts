'use client';

import { supabase } from '@/lib/supabase';
import { getChatUnlockToken, getVaultUnlockToken } from '@/lib/universe-lock-client';

export async function getAccessToken(): Promise<string | null> {
  try {
    const { data } = await supabase.auth.getSession();
    return data?.session?.access_token || null;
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
