import { NextResponse } from 'next/server';
import { supabaseAdmin } from '@/lib/supabase-admin';
import { requireAuthenticatedUser, verifyConversationParticipant } from '@/lib/api-auth';
import { checkRateLimit } from '@/lib/rate-limit';
import { enforceConversationUnlock } from '@/lib/universe-store';
import { createOrUpdatePlan, getUsSpaceState, UsPlanType } from '@/lib/us-space-store';

export const dynamic = 'force-dynamic';
const NO_STORE = { 'Cache-Control': 'no-store, no-cache, must-revalidate' };

export async function GET(request: Request) {
  const { user, errorResponse } = await requireAuthenticatedUser(request);
  if (errorResponse) return errorResponse;

  try {
    const { searchParams } = new URL(request.url);
    const conversationId = String(searchParams.get('conversationId') || '').trim();
    const requestedSpaceId = String(searchParams.get('spaceId') || '').trim();
    if (!conversationId) {
      return NextResponse.json({ error: 'conversationId is required' }, { status: 400, headers: NO_STORE });
    }

    const [{ allowed, conversation }, lockCheck] = await Promise.all([
      verifyConversationParticipant(conversationId, user.id),
      enforceConversationUnlock(request, user.id, conversationId, user),
    ]);
    if (!allowed || !conversation) {
      return NextResponse.json({ error: 'Forbidden' }, { status: 403, headers: NO_STORE });
    }
    if (!lockCheck.ok) {
      return NextResponse.json(
        { error: lockCheck.error, locked: true },
        { status: lockCheck.status, headers: NO_STORE }
      );
    }

    const state = await getUsSpaceState({
      conversationId,
      userId: user.id,
      user1Id: conversation.user1_id,
      user2Id: conversation.user2_id,
    });

    if (!state.space || state.space.status !== 'accepted') {
      return NextResponse.json({ error: 'Us Space is not active' }, { status: 403, headers: NO_STORE });
    }
    if (requestedSpaceId && state.space.id !== requestedSpaceId) {
      return NextResponse.json({ error: 'Shared space disconnected or mismatched' }, { status: 403, headers: NO_STORE });
    }

    return NextResponse.json(
      { plans: state.plans, dueReminders: state.dueReminders, spaceId: state.space.id },
      { headers: NO_STORE }
    );
  } catch (err: any) {
    return NextResponse.json({ error: err?.message || 'Failed loading plans' }, { status: 500, headers: NO_STORE });
  }
}

export async function POST(request: Request) {
  const { user, errorResponse } = await requireAuthenticatedUser(request);
  if (errorResponse) return errorResponse;

  const rl = checkRateLimit(`us_plan:${user.id}`, 25, 60_000);
  if (!rl.allowed) {
    return NextResponse.json({ error: 'Too many plan requests. Please wait.' }, { status: 429, headers: NO_STORE });
  }

  try {
    const body = await request.json().catch(() => ({}));
    const conversationId = String(body.conversationId || '').trim();
    const action = String(body.action || '').trim();

    if (!conversationId || !['propose', 'counter', 'confirm', 'decline', 'cancel'].includes(action)) {
      return NextResponse.json({ error: 'Invalid conversationId or plan action' }, { status: 400, headers: NO_STORE });
    }

    const [{ allowed, conversation }, lockCheck] = await Promise.all([
      verifyConversationParticipant(conversationId, user.id),
      enforceConversationUnlock(request, user.id, conversationId, user),
    ]);
    if (!allowed || !conversation) {
      return NextResponse.json({ error: 'Forbidden' }, { status: 403, headers: NO_STORE });
    }
    if (!lockCheck.ok) {
      return NextResponse.json(
        { error: lockCheck.error, locked: true },
        { status: lockCheck.status, headers: NO_STORE }
      );
    }

    const res = await createOrUpdatePlan({
      conversationId,
      actorUserId: user.id,
      action: action as any,
      planId: body.planId ? String(body.planId).trim() : undefined,
      planType: body.planType ? (String(body.planType).trim() as UsPlanType) : undefined,
      scheduledForUtc: body.scheduledForUtc ? String(body.scheduledForUtc).trim() : undefined,
      note: typeof body.note === 'string' ? body.note : undefined,
    });

    if (!res.ok) {
      return NextResponse.json({ error: res.error }, { status: res.status, headers: NO_STORE });
    }

    const otherId = conversation.user1_id === user.id ? conversation.user2_id : conversation.user1_id;
    await Promise.allSettled([
      supabaseAdmin.channel(`room_${conversationId}`).httpSend('us_space_sync', { conversationId }),
      supabaseAdmin.channel(`user_${otherId}`).httpSend('us_space_sync', { conversationId }),
    ]);

    return NextResponse.json(
      { success: true, plan: res.plan, idempotent: Boolean((res as any).idempotent) },
      { headers: NO_STORE }
    );
  } catch (err: any) {
    return NextResponse.json(
      { error: err?.message || 'Failed updating plan' },
      { status: 500, headers: NO_STORE }
    );
  }
}
