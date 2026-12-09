import { NextResponse } from 'next/server';
import { supabaseAdmin } from '@/lib/supabase-admin';
import { requireAuthenticatedUser, verifyConversationParticipant } from '@/lib/api-auth';
import { checkRateLimit } from '@/lib/rate-limit';
import { enforceConversationUnlock } from '@/lib/universe-store';
import {
  createUsSpaceInvite,
  disconnectUsSpace,
  getUsSpaceState,
  respondToUsSpaceInvite,
} from '@/lib/us-space-store';

export const dynamic = 'force-dynamic';
const NO_STORE = { 'Cache-Control': 'no-store, no-cache, must-revalidate' };

async function broadcastSpaceSync(conversationId: string, otherUserId: string) {
  await Promise.allSettled([
    supabaseAdmin.channel(`room_${conversationId}`).httpSend('us_space_sync', { conversationId }),
    supabaseAdmin.channel(`user_${otherUserId}`).httpSend('us_space_sync', { conversationId }),
  ]);
}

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

    if (requestedSpaceId && (!state.space || state.space.id !== requestedSpaceId || state.space.status !== 'accepted')) {
      return NextResponse.json(
        { error: 'Shared space is disconnected or inaccessible.' },
        { status: 403, headers: NO_STORE }
      );
    }

    return NextResponse.json(state, { headers: NO_STORE });
  } catch (err: any) {
    return NextResponse.json(
      { error: err?.message || 'Failed loading Us Space' },
      { status: 500, headers: NO_STORE }
    );
  }
}

export async function POST(request: Request) {
  const { user, errorResponse } = await requireAuthenticatedUser(request);
  if (errorResponse) return errorResponse;

  const rl = checkRateLimit(`us_space_act:${user.id}`, 25, 60_000);
  if (!rl.allowed) {
    return NextResponse.json(
      { error: 'Too many requests. Please wait a moment.' },
      { status: 429, headers: NO_STORE }
    );
  }

  try {
    const body = await request.json().catch(() => ({}));
    const conversationId = String(body.conversationId || '').trim();
    const action = String(body.action || '').trim();
    const inviteId = body.inviteId ? String(body.inviteId).trim() : '';

    if (!conversationId || !['invite', 'accept', 'decline', 'revoke', 'disconnect'].includes(action)) {
      return NextResponse.json({ error: 'Invalid conversationId or action' }, { status: 400, headers: NO_STORE });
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

    const otherId = conversation.user1_id === user.id ? conversation.user2_id : conversation.user1_id;

    if (action === 'invite') {
      const res = await createUsSpaceInvite({
        conversationId,
        senderId: user.id,
        recipientId: otherId,
      });
      if (!res.ok) {
        return NextResponse.json({ error: res.error }, { status: res.status, headers: NO_STORE });
      }
      await broadcastSpaceSync(conversationId, otherId);
      const state = await getUsSpaceState({
        conversationId,
        userId: user.id,
        user1Id: conversation.user1_id,
        user2Id: conversation.user2_id,
      });
      return NextResponse.json({ success: true, ...state }, { headers: NO_STORE });
    }

    if (action === 'accept' || action === 'decline' || action === 'revoke') {
      if (!inviteId) {
        return NextResponse.json({ error: 'inviteId is required' }, { status: 400, headers: NO_STORE });
      }
      const res = await respondToUsSpaceInvite({
        conversationId,
        inviteId,
        actorUserId: user.id,
        action,
      });
      if (!res.ok) {
        return NextResponse.json({ error: res.error }, { status: res.status, headers: NO_STORE });
      }
      await broadcastSpaceSync(conversationId, otherId);
      const state = await getUsSpaceState({
        conversationId,
        userId: user.id,
        user1Id: conversation.user1_id,
        user2Id: conversation.user2_id,
      });
      return NextResponse.json(
        { success: true, idempotent: Boolean((res as any).idempotent), ...state },
        { headers: NO_STORE }
      );
    }

    // disconnect
    const res = await disconnectUsSpace({ conversationId, actorUserId: user.id });
    if (!res.ok) {
      return NextResponse.json({ error: res.error }, { status: res.status, headers: NO_STORE });
    }
    await broadcastSpaceSync(conversationId, otherId);
    const state = await getUsSpaceState({
      conversationId,
      userId: user.id,
      user1Id: conversation.user1_id,
      user2Id: conversation.user2_id,
    });
    return NextResponse.json(
      {
        success: true,
        disconnectedSpaceId: res.spaceId,
        cancelledRemindersCount: res.cancelledRemindersCount,
        purgedTimelineCount: res.purgedTimelineCount,
        ...state,
      },
      { headers: NO_STORE }
    );
  } catch (err: any) {
    return NextResponse.json(
      { error: err?.message || 'Failed processing Us Space action' },
      { status: 500, headers: NO_STORE }
    );
  }
}
