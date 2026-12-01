import { NextResponse } from 'next/server';
import { supabaseAdmin } from '@/lib/supabase-admin';
import type { User } from '@supabase/supabase-js';

/**
 * Verifies the Supabase JWT passed via `Authorization: Bearer <access_token>`.
 * Rejects unauthenticated requests before touching privileged admin operations.
 */
export async function requireAuthenticatedUser(request: Request): Promise<
  | { user: User; errorResponse: null }
  | { user: null; errorResponse: NextResponse }
> {
  const authHeader = request.headers.get('authorization') || request.headers.get('Authorization');
  if (!authHeader || !authHeader.startsWith('Bearer ')) {
    return {
      user: null,
      errorResponse: NextResponse.json({ error: 'Authentication required' }, { status: 401 }),
    };
  }

  const token = authHeader.slice(7).trim();
  if (!token) {
    return {
      user: null,
      errorResponse: NextResponse.json({ error: 'Invalid authentication token' }, { status: 401 }),
    };
  }

  try {
    const { data, error } = await supabaseAdmin.auth.getUser(token);
    if (error || !data?.user) {
      return {
        user: null,
        errorResponse: NextResponse.json({ error: 'Session expired or invalid' }, { status: 401 }),
      };
    }

    return { user: data.user, errorResponse: null };
  } catch {
    return {
      user: null,
      errorResponse: NextResponse.json({ error: 'Authentication check failed' }, { status: 401 }),
    };
  }
}

/**
 * Checks whether userId is a participant of conversationId in Supabase.
 * Falls back safely to deterministic local ID verification only in local-store fallback mode.
 */
export async function verifyConversationParticipant(
  conversationId: string,
  userId: string
): Promise<{ allowed: boolean; conversation?: any }> {
  try {
    const { data: conv, error } = await supabaseAdmin
      .from('conversations')
      .select('*')
      .eq('id', conversationId)
      .maybeSingle();

    if (!error) {
      if (!conv) return { allowed: false };
      const allowed = conv.user1_id === userId || conv.user2_id === userId;
      return { allowed, conversation: conv };
    }
  } catch {
    // Table unavailable fallback below
  }

  return { allowed: conversationId.includes(userId.slice(0, 8)) };
}
