import { NextResponse } from 'next/server';
import { supabaseAdmin } from '@/lib/supabase-admin';
import { requireAuthenticatedUser } from '@/lib/api-auth';
import { parseCallLogMessage, ZONO_CALL_PREFIX } from '@/lib/call-config';
import { isDbOnlineFresh } from '@/lib/presence-utils';
import { getUserCallVisibility, hideCallRecordsForUser } from '@/lib/private-feature-store';

export const dynamic = 'force-dynamic';
const NO_STORE = { 'Cache-Control': 'no-store, no-cache, must-revalidate' };

export async function GET(request: Request) {
  const { user, errorResponse } = await requireAuthenticatedUser(request);
  if (errorResponse) return errorResponse;

  try {
    const { searchParams } = new URL(request.url);
    const filter = (searchParams.get('filter') || 'all').toLowerCase();
    const q = (searchParams.get('q') || '').trim().toLowerCase();
    const limit = Math.min(Number(searchParams.get('limit')) || 80, 150);

    const [convsRes, visState, blocksRes, coupleRes] = await Promise.all([
      supabaseAdmin
        .from('conversations')
        .select('id, user1_id, user2_id')
        .or(`user1_id.eq.${user.id},user2_id.eq.${user.id}`),
      getUserCallVisibility(user.id),
      supabaseAdmin
        .from('user_blocks')
        .select('blocker_id, blocked_id')
        .or(`blocker_id.eq.${user.id},blocked_id.eq.${user.id}`),
      supabaseAdmin
        .from('couple_spaces')
        .select('user1_id, user2_id, status')
        .or(`user1_id.eq.${user.id},user2_id.eq.${user.id}`)
        .limit(5),
    ]);

    if (convsRes.error) {
      return NextResponse.json({ error: convsRes.error.message }, { status: 500, headers: NO_STORE });
    }

    const convs = convsRes.data || [];
    if (convs.length === 0) {
      return NextResponse.json({ calls: [] }, { headers: NO_STORE });
    }

    const blockedSet = new Set<string>();
    for (const b of blocksRes.data || []) {
      if (b.blocker_id === user.id) blockedSet.add(b.blocked_id);
      if (b.blocked_id === user.id) blockedSet.add(b.blocker_id);
    }

    const activeCouple = (coupleRes.data || []).find((r: any) => r.status === 'active' || !r.status);
    const linkedPartnerId = activeCouple
      ? activeCouple.user1_id === user.id
        ? activeCouple.user2_id
        : activeCouple.user1_id
      : null;

    const convIds = convs.map((c: any) => c.id);
    const otherByConv = new Map<string, string>();
    const otherIds = new Set<string>();
    for (const c of convs) {
      const otherId = c.user1_id === user.id ? c.user2_id : c.user1_id;
      if (otherId) {
        otherByConv.set(c.id, otherId);
        otherIds.add(otherId);
      }
    }

    let msgQuery = supabaseAdmin
      .from('messages')
      .select('id, conversation_id, sender_id, content, created_at, deleted_for_user_ids')
      .in('conversation_id', convIds)
      .eq('is_deleted', false)
      .ilike('content', `${ZONO_CALL_PREFIX}%`)
      .order('created_at', { ascending: false })
      .limit(limit);

    if (visState.clearedBefore) {
      msgQuery = msgQuery.gt('created_at', visState.clearedBefore);
    }

    const [callsRes, profilesRes, membersRes] = await Promise.all([
      msgQuery,
      otherIds.size > 0
        ? supabaseAdmin
            .from('profiles')
            .select('id, username, display_name, avatar_url, is_online, show_online_status, show_last_seen, last_seen_at')
            .in('id', Array.from(otherIds))
        : Promise.resolve({ data: [] }),
      supabaseAdmin
        .from('conversation_members')
        .select('conversation_id, is_favorite, partner_nickname')
        .eq('user_id', user.id)
        .in('conversation_id', convIds),
    ]);

    if (callsRes.error) {
      return NextResponse.json({ error: callsRes.error.message }, { status: 500, headers: NO_STORE });
    }

    const hiddenSet = new Set(visState.hiddenCallIds || []);
    const profileMap = new Map<string, any>();
    for (const p of profilesRes.data || []) {
      profileMap.set(p.id, {
        ...p,
        is_online: isDbOnlineFresh(p.is_online, p.last_seen_at, p.show_online_status),
        last_seen_at: p.show_last_seen === false ? undefined : p.last_seen_at,
      });
    }

    const memberMap = new Map<string, any>();
    for (const m of membersRes.data || []) {
      memberMap.set(m.conversation_id, m);
    }

    const formatted = [];
    for (const row of callsRes.data || []) {
      if (hiddenSet.has(row.id)) continue;
      if (Array.isArray(row.deleted_for_user_ids) && row.deleted_for_user_ids.includes(user.id)) continue;

      const parsed = parseCallLogMessage(row.content);
      if (!parsed) continue;

      const otherId = otherByConv.get(row.conversation_id);
      if (!otherId) continue;

      const partner = profileMap.get(otherId);
      const mem = memberMap.get(row.conversation_id);
      const displayName = mem?.partner_nickname || partner?.display_name || 'ZONO User';

      if (q && !displayName.toLowerCase().includes(q) && !(partner?.username || '').toLowerCase().includes(q)) {
        continue;
      }

      const direction: 'outgoing' | 'incoming' = parsed.callerId === user.id ? 'outgoing' : 'incoming';
      const isMissed =
        parsed.outcome === 'missed' ||
        parsed.outcome === 'rejected' ||
        parsed.outcome === 'busy' ||
        (parsed.outcome === 'cancelled' && direction === 'incoming');

      if (filter === 'audio' && parsed.callType !== 'voice') continue;
      if (filter === 'video' && parsed.callType !== 'video') continue;
      if (filter === 'missed' && !isMissed) continue;

      formatted.push({
        id: row.id,
        callId: parsed.callId,
        conversationId: row.conversation_id,
        callType: parsed.callType,
        outcome: parsed.outcome,
        direction,
        isMissed,
        durationSeconds: parsed.durationSeconds || 0,
        createdAt: row.created_at,
        isFavorite: Boolean(mem?.is_favorite || (linkedPartnerId && linkedPartnerId === otherId)),
        isBlocked: blockedSet.has(otherId),
        partner: partner
          ? {
              ...partner,
              display_name: displayName,
            }
          : {
              id: otherId,
              display_name: displayName,
              avatar_url: null,
              is_online: false,
            },
      });
    }

    return NextResponse.json({ calls: formatted }, { headers: NO_STORE });
  } catch (err: any) {
    return NextResponse.json({ error: err?.message || 'Failed loading call history' }, { status: 500, headers: NO_STORE });
  }
}

export async function DELETE(request: Request) {
  const { user, errorResponse } = await requireAuthenticatedUser(request);
  if (errorResponse) return errorResponse;

  try {
    const body = await request.json().catch(() => ({}));
    const mode = body.mode === 'clear_all' ? 'clear_all' : 'selected';
    const callIds: string[] = Array.isArray(body.callIds)
      ? body.callIds.map((x: any) => String(x || '').trim()).filter(Boolean)
      : [];

    if (mode === 'selected' && callIds.length === 0) {
      return NextResponse.json({ error: 'callIds required' }, { status: 400, headers: NO_STORE });
    }

    const vis = await hideCallRecordsForUser(user.id, { mode, callIds });
    return NextResponse.json({ success: true, visibility: vis }, { headers: NO_STORE });
  } catch (err: any) {
    return NextResponse.json({ error: err?.message || 'Failed deleting call history' }, { status: 500, headers: NO_STORE });
  }
}
