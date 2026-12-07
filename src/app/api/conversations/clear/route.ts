import { NextResponse } from 'next/server';
import { supabaseAdmin } from '@/lib/supabase-admin';
import { requireAuthenticatedUser } from '@/lib/api-auth';
import { checkRateLimit } from '@/lib/rate-limit';
import { markConversationsClearedForUser } from '@/lib/private-feature-store';

export const dynamic = 'force-dynamic';
const NO_STORE = { 'Cache-Control': 'no-store, no-cache, must-revalidate' };

export async function POST(request: Request) {
  const { user, errorResponse } = await requireAuthenticatedUser(request);
  if (errorResponse) return errorResponse;

  const rl = checkRateLimit(`clear_conv:${user.id}`, 30, 60_000);
  if (!rl.allowed) {
    return NextResponse.json({ error: 'Too many clear requests' }, { status: 429, headers: NO_STORE });
  }

  try {
    const body = await request.json().catch(() => ({}));
    const rawIds: string[] = Array.isArray(body.conversationIds)
      ? body.conversationIds.map((x: any) => String(x || '').trim()).filter(Boolean)
      : body.conversationId
      ? [String(body.conversationId).trim()]
      : [];

    const uniqueIds = Array.from(new Set(rawIds)).slice(0, 50);
    if (uniqueIds.length === 0) {
      return NextResponse.json({ error: 'conversationIds required' }, { status: 400, headers: NO_STORE });
    }

    const { data: userConvs, error: convErr } = await supabaseAdmin
      .from('conversations')
      .select('id, user1_id, user2_id')
      .in('id', uniqueIds)
      .or(`user1_id.eq.${user.id},user2_id.eq.${user.id}`);

    if (convErr) {
      return NextResponse.json({ error: convErr.message }, { status: 500, headers: NO_STORE });
    }

    const authorizedIds = (userConvs || []).map((c: any) => c.id);
    if (authorizedIds.length === 0) {
      return NextResponse.json({ error: 'Forbidden conversation access' }, { status: 403, headers: NO_STORE });
    }

    const clearedAt = new Date().toISOString();
    await markConversationsClearedForUser(user.id, authorizedIds, clearedAt);

    return NextResponse.json(
      { success: true, clearedConversationIds: authorizedIds, clearedAt },
      { headers: NO_STORE }
    );
  } catch (err: any) {
    return NextResponse.json(
      { error: err?.message || 'Failed clearing conversation(s)' },
      { status: 500, headers: NO_STORE }
    );
  }
}
