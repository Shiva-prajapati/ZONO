import { NextResponse } from 'next/server';
import { supabaseAdmin } from '@/lib/supabase-admin';
import { requireAuthenticatedUser, verifyConversationParticipant } from '@/lib/api-auth';
import { checkRateLimit } from '@/lib/rate-limit';
import { enforceConversationUnlock } from '@/lib/universe-store';
import {
  getUsSpaceState,
  removeTimelineItem,
  saveMessageToTimeline,
  updateTimelineItemNote,
} from '@/lib/us-space-store';

export const dynamic = 'force-dynamic';
const NO_STORE = { 'Cache-Control': 'no-store, no-cache, must-revalidate' };

async function authorizeActiveConv(request: Request, conversationId: string, user: any) {
  if (!conversationId) {
    return {
      ok: false as const,
      response: NextResponse.json({ error: 'conversationId is required' }, { status: 400, headers: NO_STORE }),
    };
  }
  const [{ allowed, conversation }, lockCheck] = await Promise.all([
    verifyConversationParticipant(conversationId, user.id),
    enforceConversationUnlock(request, user.id, conversationId, user),
  ]);
  if (!allowed || !conversation) {
    return {
      ok: false as const,
      response: NextResponse.json({ error: 'Forbidden' }, { status: 403, headers: NO_STORE }),
    };
  }
  if (!lockCheck.ok) {
    return {
      ok: false as const,
      response: NextResponse.json(
        { error: lockCheck.error, locked: true },
        { status: lockCheck.status, headers: NO_STORE }
      ),
    };
  }
  return { ok: true as const, conversation };
}

export async function GET(request: Request) {
  const { user, errorResponse } = await requireAuthenticatedUser(request);
  if (errorResponse) return errorResponse;

  try {
    const { searchParams } = new URL(request.url);
    const conversationId = String(searchParams.get('conversationId') || '').trim();
    const requestedSpaceId = String(searchParams.get('spaceId') || '').trim();
    const authRes = await authorizeActiveConv(request, conversationId, user);
    if (!authRes.ok) return authRes.response;

    const state = await getUsSpaceState({
      conversationId,
      userId: user.id,
      user1Id: authRes.conversation.user1_id,
      user2Id: authRes.conversation.user2_id,
    });

    if (!state.space || state.space.status !== 'accepted') {
      return NextResponse.json(
        { error: 'Us Space is not active for this chat.' },
        { status: 403, headers: NO_STORE }
      );
    }
    if (requestedSpaceId && state.space.id !== requestedSpaceId) {
      return NextResponse.json({ error: 'Shared space disconnected or mismatched.' }, { status: 403, headers: NO_STORE });
    }

    return NextResponse.json({ items: state.timeline, spaceId: state.space.id }, { headers: NO_STORE });
  } catch (err: any) {
    return NextResponse.json(
      { error: err?.message || 'Failed loading timeline' },
      { status: 500, headers: NO_STORE }
    );
  }
}

export async function POST(request: Request) {
  const { user, errorResponse } = await requireAuthenticatedUser(request);
  if (errorResponse) return errorResponse;

  const rl = checkRateLimit(`us_timeline_save:${user.id}`, 30, 60_000);
  if (!rl.allowed) {
    return NextResponse.json({ error: 'Saving too fast. Please wait.' }, { status: 429, headers: NO_STORE });
  }

  try {
    const body = await request.json().catch(() => ({}));
    const conversationId = String(body.conversationId || '').trim();
    const messageId = String(body.messageId || '').trim();
    const sharedNote = typeof body.sharedNote === 'string' ? body.sharedNote : '';

    const authRes = await authorizeActiveConv(request, conversationId, user);
    if (!authRes.ok) return authRes.response;

    if (!messageId) {
      return NextResponse.json({ error: 'messageId is required' }, { status: 400, headers: NO_STORE });
    }

    const res = await saveMessageToTimeline({
      conversationId,
      messageId,
      actorUserId: user.id,
      sharedNote,
    });
    if (!res.ok) {
      return NextResponse.json(
        { error: res.error, code: (res as any).code },
        { status: res.status, headers: NO_STORE }
      );
    }

    const otherId =
      authRes.conversation.user1_id === user.id ? authRes.conversation.user2_id : authRes.conversation.user1_id;
    await Promise.allSettled([
      supabaseAdmin.channel(`room_${conversationId}`).httpSend('us_space_sync', { conversationId }),
      supabaseAdmin.channel(`user_${otherId}`).httpSend('us_space_sync', { conversationId }),
    ]);

    return NextResponse.json(
      { success: true, alreadySaved: res.alreadySaved, item: res.item },
      { headers: NO_STORE }
    );
  } catch (err: any) {
    return NextResponse.json(
      { error: err?.message || 'Failed saving to timeline' },
      { status: 500, headers: NO_STORE }
    );
  }
}

export async function PATCH(request: Request) {
  const { user, errorResponse } = await requireAuthenticatedUser(request);
  if (errorResponse) return errorResponse;

  try {
    const body = await request.json().catch(() => ({}));
    const conversationId = String(body.conversationId || '').trim();
    const itemId = String(body.itemId || '').trim();
    const sharedNote = typeof body.sharedNote === 'string' ? body.sharedNote : '';

    const authRes = await authorizeActiveConv(request, conversationId, user);
    if (!authRes.ok) return authRes.response;

    if (!itemId) {
      return NextResponse.json({ error: 'itemId is required' }, { status: 400, headers: NO_STORE });
    }

    const res = await updateTimelineItemNote({
      conversationId,
      itemId,
      actorUserId: user.id,
      sharedNote,
    });
    if (!res.ok) {
      return NextResponse.json({ error: res.error }, { status: res.status, headers: NO_STORE });
    }

    await supabaseAdmin.channel(`room_${conversationId}`).httpSend('us_space_sync', { conversationId }).catch(() => null);
    return NextResponse.json({ success: true, item: res.item }, { headers: NO_STORE });
  } catch (err: any) {
    return NextResponse.json(
      { error: err?.message || 'Failed updating shared note' },
      { status: 500, headers: NO_STORE }
    );
  }
}

export async function DELETE(request: Request) {
  const { user, errorResponse } = await requireAuthenticatedUser(request);
  if (errorResponse) return errorResponse;

  try {
    const { searchParams } = new URL(request.url);
    const body = await request.json().catch(() => ({}));
    const conversationId = String(searchParams.get('conversationId') || body.conversationId || '').trim();
    const itemId = String(searchParams.get('itemId') || body.itemId || '').trim();

    const authRes = await authorizeActiveConv(request, conversationId, user);
    if (!authRes.ok) return authRes.response;

    if (!itemId) {
      return NextResponse.json({ error: 'itemId is required' }, { status: 400, headers: NO_STORE });
    }

    const res = await removeTimelineItem({ conversationId, itemId });
    if (!res.ok) {
      return NextResponse.json({ error: res.error }, { status: res.status, headers: NO_STORE });
    }

    await supabaseAdmin.channel(`room_${conversationId}`).httpSend('us_space_sync', { conversationId }).catch(() => null);
    return NextResponse.json({ success: true, removedId: res.removedId }, { headers: NO_STORE });
  } catch (err: any) {
    return NextResponse.json(
      { error: err?.message || 'Failed removing timeline item' },
      { status: 500, headers: NO_STORE }
    );
  }
}
