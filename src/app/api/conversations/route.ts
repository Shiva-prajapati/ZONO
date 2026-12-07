import { NextResponse } from 'next/server';
import { supabaseAdmin } from '@/lib/supabase-admin';
import { requireAuthenticatedUser, verifyConversationParticipant } from '@/lib/api-auth';
import { isDbOnlineFresh } from '@/lib/presence-utils';
import { getUserChatClearMap } from '@/lib/private-feature-store';
import {
  getChatLockPublicStatus,
  getFastConversationLockAndPartnerMeta,
  isConversationLockedForUser,
} from '@/lib/universe-store';

export const dynamic = 'force-dynamic';

export async function POST(request: Request) {
  const { user, errorResponse } = await requireAuthenticatedUser(request);
  if (errorResponse) return errorResponse;

  try {
    const { user1Id, user2Id } = await request.json();
    const initiatorId = user.id;

    if (user1Id && user1Id !== initiatorId) {
      return NextResponse.json({ error: 'Forbidden' }, { status: 403 });
    }
    if (!user2Id || initiatorId === user2Id) {
      return NextResponse.json({ error: 'Valid recipient ID is required' }, { status: 400 });
    }

    // Check existing conversation in either direction
    const { data: existing, error: findError } = await supabaseAdmin
      .from('conversations')
      .select('*')
      .or(
        `and(user1_id.eq.${initiatorId},user2_id.eq.${user2Id}),and(user1_id.eq.${user2Id},user2_id.eq.${initiatorId})`
      )
      .maybeSingle();

    let finalConv = existing;

    if (!findError && !finalConv) {
      const { data: created, error: createError } = await supabaseAdmin
        .from('conversations')
        .insert({
          user1_id: initiatorId,
          user2_id: user2Id,
          last_message_at: new Date().toISOString(),
        })
        .select()
        .single();

      if (createError || !created) {
        return NextResponse.json(
          { error: createError?.message || 'Could not create conversation' },
          { status: 500 }
        );
      }

      await supabaseAdmin.from('conversation_members').upsert([
        { conversation_id: created.id, user_id: initiatorId },
        { conversation_id: created.id, user_id: user2Id },
      ]);
      finalConv = created;
    }

    try {
      await Promise.all([
        supabaseAdmin
          .channel(`user_${initiatorId}`)
          .httpSend('conversation_created', { conversation: finalConv }),
        supabaseAdmin
          .channel(`user_${user2Id}`)
          .httpSend('conversation_created', { conversation: finalConv }),
      ]);
    } catch {}

    const isPostConvLocked = finalConv?.id
      ? await isConversationLockedForUser(initiatorId, finalConv.id)
      : false;
    return NextResponse.json(
      { conversation: finalConv ? { ...finalConv, is_chat_locked: isPostConvLocked } : finalConv },
      { headers: { 'Cache-Control': 'no-store' } }
    );
  } catch (err: any) {
    return NextResponse.json({ error: err.message || 'Failed to start conversation' }, { status: 500 });
  }
}

export async function GET(request: Request) {
  const { user, errorResponse } = await requireAuthenticatedUser(request);
  if (errorResponse) return errorResponse;

  try {
    const { searchParams } = new URL(request.url);
    const convId = searchParams.get('conversationId');

    if (convId) {
      const [{ allowed, conversation }, memberRes, lockStatus] = await Promise.all([
        verifyConversationParticipant(convId, user.id),
        supabaseAdmin
          .from('conversation_members')
          .select('is_muted, is_favorite, wallpaper, partner_nickname')
          .eq('conversation_id', convId)
          .eq('user_id', user.id)
          .maybeSingle(),
        getChatLockPublicStatus(user.id, user),
      ]);
      if (!allowed || !conversation) {
        return NextResponse.json({ error: 'Conversation not found' }, { status: 404 });
      }
      const otherId = conversation.user1_id === user.id ? conversation.user2_id : conversation.user1_id;
      const { data: otherProfile } = otherId
        ? await supabaseAdmin
            .from('profiles')
            .select(
              'id, username, display_name, avatar_url, bio, is_online, show_online_status, show_last_seen, show_read_receipts, last_seen_at'
            )
            .eq('id', otherId)
            .maybeSingle()
        : { data: null };

      const member = memberRes.data;
      const isConvLocked = lockStatus.enabled && lockStatus.conversationId === convId;
      const formattedOther = otherProfile
        ? {
            ...otherProfile,
            is_online: isDbOnlineFresh(
              otherProfile.is_online,
              otherProfile.last_seen_at,
              otherProfile.show_online_status
            ),
            last_seen_at: otherProfile.show_last_seen === false ? undefined : otherProfile.last_seen_at,
          }
        : undefined;

      return NextResponse.json(
        {
          conversation: {
            ...conversation,
            other_user: formattedOther,
            is_muted: member?.is_muted ?? false,
            is_favorite: member?.is_favorite ?? false,
            wallpaper: member?.wallpaper || 'romantic-default',
            partner_nickname: member?.partner_nickname || null,
            is_chat_locked: isConvLocked,
          },
        },
        { headers: { 'Cache-Control': 'no-store' } }
      );
    }

    const [{ data: convData, error }, fastMeta, clearMap] = await Promise.all([
      supabaseAdmin
        .from('conversations')
        .select('id, user1_id, user2_id, last_message_at, updated_at, created_at')
        .or(`user1_id.eq.${user.id},user2_id.eq.${user.id}`)
        .order('last_message_at', { ascending: false }),
      getFastConversationLockAndPartnerMeta(user),
      getUserChatClearMap(user.id),
    ]);

    if (error) {
      return NextResponse.json({ error: error.message }, { status: 500 });
    }

    const convIds = (convData || []).map((c: any) => c.id);
    const otherIds = Array.from(
      new Set(
        (convData || []).map((c: any) => (c.user1_id === user.id ? c.user2_id : c.user1_id))
      )
    ).filter(Boolean) as string[];

    const memberMap = new Map<string, any>();
    const profileMap = new Map<string, any>();
    const unreadMap = new Map<string, number>();
    const lastMsgMap = new Map<string, any>();

    if (convIds.length > 0) {
      const batchLimit = Math.min(Math.max(convIds.length * 10, 40), 160);
      await Promise.all([
        supabaseAdmin
          .from('conversation_members')
          .select('conversation_id, is_muted, is_favorite, wallpaper, partner_nickname')
          .eq('user_id', user.id)
          .in('conversation_id', convIds)
          .then(({ data }) => {
            (data || []).forEach((m: any) => memberMap.set(m.conversation_id, m));
          }),
        otherIds.length > 0
          ? supabaseAdmin
              .from('profiles')
              .select(
                'id, username, display_name, avatar_url, bio, is_online, show_online_status, show_last_seen, show_read_receipts, last_seen_at'
              )
              .in('id', otherIds)
              .then(({ data }) => {
                (data || []).forEach((p: any) => {
                  profileMap.set(p.id, {
                    ...p,
                    is_online: isDbOnlineFresh(p.is_online, p.last_seen_at, p.show_online_status),
                    last_seen_at: p.show_last_seen === false ? undefined : p.last_seen_at,
                  });
                });
              })
          : Promise.resolve(),
        supabaseAdmin
          .from('messages')
          .select('conversation_id, created_at, deleted_for_user_ids')
          .in('conversation_id', convIds)
          .neq('sender_id', user.id)
          .neq('status', 'read')
          .eq('is_deleted', false)
          .then(({ data }) => {
            (data || []).forEach((m: any) => {
              const clearedAt = clearMap[m.conversation_id];
              if (clearedAt && Date.parse(m.created_at) <= Date.parse(clearedAt)) return;
              if (!Array.isArray(m.deleted_for_user_ids) || !m.deleted_for_user_ids.includes(user.id)) {
                unreadMap.set(m.conversation_id, (unreadMap.get(m.conversation_id) || 0) + 1);
              }
            });
          }),
        supabaseAdmin
          .from('messages')
          .select(
            'id, conversation_id, content, sender_id, created_at, status, is_deleted, deleted_for_user_ids, attachments:message_attachments(file_type, file_name)'
          )
          .in('conversation_id', convIds)
          .eq('is_deleted', false)
          .order('created_at', { ascending: false })
          .limit(batchLimit)
          .then(({ data }) => {
            for (const m of data || []) {
              if (lastMsgMap.has(m.conversation_id)) continue;
              const clearedAt = clearMap[m.conversation_id];
              if (clearedAt && Date.parse(m.created_at) <= Date.parse(clearedAt)) continue;
              if (!Array.isArray(m.deleted_for_user_ids) || !m.deleted_for_user_ids.includes(user.id)) {
                lastMsgMap.set(m.conversation_id, m);
              }
            }
          }),
      ]);

      // Fallback ONLY for conversations that had messages but weren't covered by batchLimit
      const missingLastMsgIds = (convData || [])
        .filter(
          (c: any) =>
            !lastMsgMap.has(c.id) &&
            c.last_message_at &&
            (!clearMap[c.id] || Date.parse(c.last_message_at) > Date.parse(clearMap[c.id]))
        )
        .map((c: any) => c.id);
      if (missingLastMsgIds.length > 0 && missingLastMsgIds.length < convIds.length) {
        await Promise.all(
          missingLastMsgIds.map((cid: string) =>
            supabaseAdmin
              .from('messages')
              .select(
                'id, conversation_id, content, sender_id, created_at, status, is_deleted, deleted_for_user_ids, attachments:message_attachments(file_type, file_name)'
              )
              .eq('conversation_id', cid)
              .eq('is_deleted', false)
              .order('created_at', { ascending: false })
              .limit(6)
              .then(({ data }) => {
                const clearedAt = clearMap[cid];
                const visible = (data || []).find(
                  (m: any) =>
                    (!clearedAt || Date.parse(m.created_at) > Date.parse(clearedAt)) &&
                    (!Array.isArray(m.deleted_for_user_ids) || !m.deleted_for_user_ids.includes(user.id))
                );
                if (visible) lastMsgMap.set(cid, visible);
              })
          )
        );
      }
    }

    const lockedConvId = fastMeta.lockedConvId;

    const formatted = (convData || []).map((c: any) => {
      const isLocked = Boolean(lockedConvId && c.id === lockedConvId);
      const rawLastMsg = lastMsgMap.get(c.id);
      const lastMsg =
        isLocked && rawLastMsg
          ? {
              ...rawLastMsg,
              content: '🔒 Locked message',
              attachments: [],
              is_locked_preview: true,
            }
          : rawLastMsg;
      const unreadCount = unreadMap.get(c.id) || 0;
      const mem = memberMap.get(c.id);
      const otherId = c.user1_id === user.id ? c.user2_id : c.user1_id;

      return {
        ...c,
        messages: lastMsg ? [lastMsg] : [],
        last_message: lastMsg || null,
        unread_count: unreadCount,
        other_user: profileMap.get(otherId) || undefined,
        is_muted: mem?.is_muted ?? false,
        is_favorite: mem?.is_favorite ?? false,
        wallpaper: mem?.wallpaper || 'romantic-default',
        partner_nickname: mem?.partner_nickname || null,
        is_chat_locked: isLocked,
      };
    });

    return NextResponse.json(
      { conversations: formatted, linkedPartnerId: fastMeta.partnerId },
      { headers: { 'Cache-Control': 'no-store, no-cache, must-revalidate' } }
    );
  } catch (err: any) {
    return NextResponse.json({ error: err.message }, { status: 500 });
  }
}

export async function PATCH(request: Request) {
  const { user, errorResponse } = await requireAuthenticatedUser(request);
  if (errorResponse) return errorResponse;

  try {
    const { conversationId, is_muted, is_favorite, wallpaper, partner_nickname } = await request.json();
    if (!conversationId) {
      return NextResponse.json({ error: 'conversationId required' }, { status: 400 });
    }

    const { allowed } = await verifyConversationParticipant(conversationId, user.id);
    if (!allowed) {
      return NextResponse.json({ error: 'Forbidden' }, { status: 403 });
    }

    const updates: Record<string, any> = {
      conversation_id: conversationId,
      user_id: user.id,
    };
    if (typeof is_muted === 'boolean') updates.is_muted = is_muted;
    if (typeof is_favorite === 'boolean') updates.is_favorite = is_favorite;
    if (typeof wallpaper === 'string') updates.wallpaper = wallpaper;
    if (partner_nickname !== undefined) updates.partner_nickname = partner_nickname;

    const { data, error } = await supabaseAdmin
      .from('conversation_members')
      .upsert(updates, { onConflict: 'conversation_id,user_id' })
      .select()
      .single();

    if (error) {
      return NextResponse.json({ error: error.message }, { status: 500 });
    }

    return NextResponse.json({ member: data });
  } catch (err: any) {
    return NextResponse.json({ error: err.message || 'Update failed' }, { status: 500 });
  }
}
