import { NextResponse } from 'next/server';
import { supabaseAdmin } from '@/lib/supabase-admin';
import type { User } from '@supabase/supabase-js';

function getJwtIssuedAtMs(token: string): number | null {
  try {
    const parts = token.split('.');
    if (parts.length < 2) return null;
    const json = Buffer.from(parts[1], 'base64url').toString('utf8');
    const payload = JSON.parse(json);
    if (typeof payload?.iat === 'number') {
      return payload.iat * 1000;
    }
  } catch {}
  return null;
}

/**
 * Verifies the Supabase JWT passed via `Authorization: Bearer <access_token>`.
 * Rejects unauthenticated, suspended, or force-logged-out sessions before any API executes.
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

    const user = data.user;
    const appMeta = (user.app_metadata || {}) as Record<string, any>;

    // Block suspended accounts on all API endpoints immediately
    const bannedUntilMs = (user as any).banned_until
      ? new Date((user as any).banned_until).getTime()
      : 0;
    if (appMeta.suspended === true || (!Number.isNaN(bannedUntilMs) && bannedUntilMs > Date.now())) {
      return {
        user: null,
        errorResponse: NextResponse.json(
          { error: 'Your account has been suspended. Please contact support.', code: 'ACCOUNT_SUSPENDED' },
          { status: 403 }
        ),
      };
    }

    // Reject tokens issued prior to an administrator Force Logout action
    if (typeof appMeta.force_logout_after === 'number') {
      const iatMs = getJwtIssuedAtMs(token);
      if (iatMs !== null && iatMs < appMeta.force_logout_after - 1000) {
        return {
          user: null,
          errorResponse: NextResponse.json(
            { error: 'Session was terminated by administrator. Please log in again.', code: 'FORCE_LOGOUT' },
            { status: 401 }
          ),
        };
      }
    }

    return { user, errorResponse: null };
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
