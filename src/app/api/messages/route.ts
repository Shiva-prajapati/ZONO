import { NextResponse } from 'next/server';
import { supabaseAdmin } from '@/lib/supabase-admin';
import { requireAuthenticatedUser, verifyConversationParticipant } from '@/lib/api-auth';
import { checkRateLimit } from '@/lib/rate-limit';
import { enforceConversationUnlock, isConversationLockedForUser } from '@/lib/universe-store';
import { getUserChatClearMap } from '@/lib/private-feature-store';

export const dynamic = 'force-dynamic';

export async function POST(request: Request) {
  const { user, errorResponse } = await requireAuthenticatedUser(request);
  if (errorResponse) return errorResponse;

  const rl = checkRateLimit(`msg:${user.id}`, 45, 10_000);
  if (!rl.allowed) {
    return NextResponse.json({ error: 'Sending too fast. Please wait a moment.' }, { status: 429 });
  }

  try {
    const { conversationId, senderId, content, attachments, replyToId, clientId } = await request.json();

    if (senderId && senderId !== user.id) {
      return NextResponse.json({ error: 'Forbidden sender mismatch' }, { status: 403 });
    }

    const hasAttachments = Array.isArray(attachments) && attachments.length > 0;
    const cleanContent = (content || '').trim();

    if (!conversationId || (!cleanContent && !hasAttachments)) {
      return NextResponse.json(
        { error: 'conversationId and message content or attachment are required' },
        { status: 400 }
      );
    }

    if (cleanContent.length > 5000) {
      return NextResponse.json({ error: 'Message exceeds 5000 characters' }, { status: 400 });
    }

    const [{ allowed, conversation }, lockCheck, blockRowsRes, existingDupRes] = await Promise.all([
      verifyConversationParticipant(conversationId, user.id),
      enforceConversationUnlock(request, user.id, conversationId, user),
      supabaseAdmin
        .from('user_blocks')
        .select('blocker_id, blocked_id')
        .or(`blocker_id.eq.${user.id},blocked_id.eq.${user.id}`),
      clientId
        ? supabaseAdmin
            .from('messages')
            .select('*, attachments:message_attachments(*)')
            .eq('conversation_id', conversationId)
            .eq('sender_id', user.id)
            .eq('client_id', clientId)
            .maybeSingle()
        : Promise.resolve({ data: null }),
    ]);

    if (!allowed || !conversation) {
      return NextResponse.json({ error: 'Forbidden conversation access' }, { status: 403 });
    }
    if (!lockCheck.ok) {
      return NextResponse.json({ error: lockCheck.error, locked: true }, { status: lockCheck.status });
    }

    const recipientId =
      conversation.user1_id === user.id ? conversation.user2_id : conversation.user1_id;

    const isBlockedPair = (blockRowsRes.data || []).some(
      (b: any) =>
        (b.blocker_id === user.id && b.blocked_id === recipientId) ||
        (b.blocker_id === recipientId && b.blocked_id === user.id)
    );
    if (isBlockedPair) {
      return NextResponse.json({ error: 'Cannot message a blocked user' }, { status: 403 });
    }

    if (existingDupRes.data) {
      return NextResponse.json({ message: existingDupRes.data, deduplicated: true });
    }

    const finalContent = cleanContent || 'Media attachment';

    // Insert message (gracefully handle if v2 schema columns aren't migrated yet)
    let insertPayload: Record<string, any> = {
      conversation_id: conversationId,
      sender_id: user.id,
      content: finalContent,
      reply_to_id: replyToId || null,
      status: 'sent',
      client_id: clientId || null,
    };

    let msgRes = await supabaseAdmin.from('messages').insert(insertPayload).select().single();
    if (msgRes.error && (msgRes.error.code === '42703' || msgRes.error.code === 'PGRST204')) {
      delete insertPayload.client_id;
      msgRes = await supabaseAdmin.from('messages').insert(insertPayload).select().single();
    }

    if (msgRes.error || !msgRes.data) {
      return NextResponse.json(
        { error: msgRes.error?.message || 'Failed to persist message' },
        { status: 500 }
      );
    }

    const msgData = msgRes.data;
    let insertedAttachments: any[] = [];

    if (hasAttachments) {
      const attachmentInserts = attachments.map((att: any) => ({
        message_id: msgData.id,
        file_url: att.url,
        file_name: (att.name || 'attachment').slice(0, 255),
        file_type: att.type || 'image',
        file_size: Number(att.size) || 0,
        duration_seconds: Number(att.duration_seconds) || 0,
      }));
      let attRes = await supabaseAdmin
        .from('message_attachments')
        .insert(attachmentInserts)
        .select();

      if (attRes.error && (attRes.error.code === '42703' || attRes.error.code === 'PGRST204')) {
        const legacyInserts = attachmentInserts.map(({ duration_seconds, ...rest }: any) => rest);
        attRes = await supabaseAdmin.from('message_attachments').insert(legacyInserts).select();
      }
      insertedAttachments = attRes.data || [];
    }

    let replySnippet = null;
    if (msgData.reply_to_id) {
      const { data: rep } = await supabaseAdmin
        .from('messages')
        .select('id, content, sender_id, is_deleted')
        .eq('id', msgData.reply_to_id)
        .maybeSingle();
      if (rep) replySnippet = rep;
    }

    const savedMsg = {
      ...msgData,
      attachments: insertedAttachments,
      reply_to: replySnippet,
      reactions: msgData.reactions || {},
      starred_by: msgData.starred_by || [],
    };

    const imageAttachment = insertedAttachments.find(
      (a: any) => a?.file_type === 'image' && typeof a?.file_url === 'string'
    );

    // Run DB timestamp update, Realtime WebSocket dispatch, push prep & lock lookup concurrently for speed
    const [, , , senderRes, unreadRes, recipientLocked] = await Promise.all([
      supabaseAdmin
        .from('conversations')
        .update({ last_message_at: msgData.created_at, updated_at: msgData.created_at })
        .eq('id', conversationId),
      supabaseAdmin
        .channel(`room_${conversationId}`)
        .httpSend('new_message', savedMsg)
        .catch(() => null),
      supabaseAdmin
        .channel(`user_${recipientId}`)
        .httpSend('new_message', savedMsg)
        .catch(() => null),
      supabaseAdmin
        .from('profiles')
        .select('display_name, username, avatar_url')
        .eq('id', user.id)
        .maybeSingle(),
      supabaseAdmin
        .from('messages')
        .select('id', { count: 'exact', head: true })
        .eq('conversation_id', conversationId)
        .neq('sender_id', recipientId)
        .neq('status', 'read')
        .eq('is_deleted', false),
      isConversationLockedForUser(recipientId, conversationId).catch(() => false),
    ]);

    try {
      const senderProfile = senderRes.data;
      const senderName = senderProfile?.display_name?.trim() || 'ZONO';
      const { sendPushNotificationToUser } = await import('@/lib/web-push');

      const pushResult = await sendPushNotificationToUser(recipientId, {
        title: recipientLocked ? 'ZONO' : senderName,
        body: recipientLocked
          ? 'New private message ❤️'
          : cleanContent || (imageAttachment ? 'Sent a photo 📷' : 'Sent an attachment'),
        icon: recipientLocked ? '/icon-v2-192.png' : senderProfile?.avatar_url || '/icon-v2-192.png',
        badge: '/badge-96.png',
        image: recipientLocked ? undefined : imageAttachment?.file_url,
        tag: `zono-chat-${conversationId}`,
        url: `/chat/${conversationId}`,
        conversationId,
        senderId: recipientLocked ? undefined : user.id,
        unreadCount: unreadRes.count ?? 1,
        locked: recipientLocked,
      });
      if (pushResult.failed > 0) {
        console.warn('[ZONO Messages] Push partial/failed:', pushResult);
      }
    } catch (pushErr) {
      console.error('[ZONO Messages] Push error:', pushErr);
    }

    return NextResponse.json({ message: savedMsg }, { headers: { 'Cache-Control': 'no-store' } });
  } catch (err: any) {
    return NextResponse.json({ error: err.message || 'Failed to send message' }, { status: 500 });
  }
}

export async function GET(request: Request) {
  const { user, errorResponse } = await requireAuthenticatedUser(request);
  if (errorResponse) return errorResponse;

  try {
    const { searchParams } = new URL(request.url);
    const conversationId = searchParams.get('conversationId');
    const limit = Math.min(100, Math.max(10, Number(searchParams.get('limit')) || 50));
    const before = searchParams.get('before');
    const after = searchParams.get('after');

    if (!conversationId) {
      return NextResponse.json({ error: 'conversationId is required' }, { status: 400 });
    }

    // Fast delta sync when returning from background / reconnecting / manual refresh
    if (after) {
      const [{ allowed }, lockCheck, deltaRes, clearMap] = await Promise.all([
        verifyConversationParticipant(conversationId, user.id),
        enforceConversationUnlock(request, user.id, conversationId, user),
        supabaseAdmin
          .from('messages')
          .select(`*, attachments:message_attachments(*)`)
          .eq('conversation_id', conversationId)
          .gt('updated_at', after)
          .order('created_at', { ascending: true })
          .limit(100),
        getUserChatClearMap(user.id),
      ]);

      if (!allowed) {
        return NextResponse.json({ error: 'Forbidden' }, { status: 403 });
      }
      if (!lockCheck.ok) {
        return NextResponse.json(
          { error: lockCheck.error, locked: true, conversationId },
          { status: lockCheck.status, headers: { 'Cache-Control': 'no-store' } }
        );
      }
      if (deltaRes.error) {
        return NextResponse.json({ error: deltaRes.error.message }, { status: 500 });
      }

      const clearedAt = clearMap[conversationId] || null;
      const clearedAtMs = clearedAt ? Date.parse(clearedAt) : 0;
      const visibleDelta = (deltaRes.data || []).filter(
        (m: any) =>
          (!clearedAt || Date.parse(m.created_at) > clearedAtMs) &&
          (!Array.isArray(m.deleted_for_user_ids) || !m.deleted_for_user_ids.includes(user.id))
      );

      const deltaReplyIds = Array.from(new Set(visibleDelta.map((m: any) => m.reply_to_id).filter(Boolean)));
      const deltaReplyMap = new Map<string, any>();
      if (deltaReplyIds.length > 0) {
        const { data: replies } = await supabaseAdmin
          .from('messages')
          .select('id, content, sender_id, is_deleted')
          .in('id', deltaReplyIds);
        (replies || []).forEach((r: any) => deltaReplyMap.set(r.id, r));
      }

      const hydratedDelta = visibleDelta.map((m: any) => ({
        ...m,
        reactions: m.reactions || {},
        starred_by: m.starred_by || [],
        reply_to: m.reply_to_id ? deltaReplyMap.get(m.reply_to_id) || null : null,
      }));

      return NextResponse.json(
        { messages: hydratedDelta, delta: true },
        { headers: { 'Cache-Control': 'no-store' } }
      );
    }

    let msgQuery = supabaseAdmin
      .from('messages')
      .select(`*, attachments:message_attachments(*)`)
      .eq('conversation_id', conversationId)
      .order('created_at', { ascending: false })
      .limit(limit + 1);

    if (before) {
      msgQuery = msgQuery.lt('created_at', before);
    }

    const [{ allowed }, lockCheck, { data, error }, clearMap] = await Promise.all([
      verifyConversationParticipant(conversationId, user.id),
      enforceConversationUnlock(request, user.id, conversationId, user),
      msgQuery,
      getUserChatClearMap(user.id),
    ]);

    if (!allowed) {
      return NextResponse.json({ error: 'Forbidden' }, { status: 403 });
    }
    if (!lockCheck.ok) {
      return NextResponse.json(
        { error: lockCheck.error, locked: true, conversationId },
        { status: lockCheck.status, headers: { 'Cache-Control': 'no-store' } }
      );
    }
    if (error) {
      return NextResponse.json({ error: error.message }, { status: 500 });
    }

    const clearedAt = clearMap[conversationId] || null;
    const clearedAtMs = clearedAt ? Date.parse(clearedAt) : 0;
    const rawRows = (data || []).filter((m: any) => !clearedAt || Date.parse(m.created_at) > clearedAtMs);
    const hasMore = rawRows.length > limit;
    const pageRows = hasMore ? rawRows.slice(0, limit) : rawRows;

    // Filter out messages deleted specifically for this user, then restore chronological order
    const visible = pageRows
      .filter((m: any) => !Array.isArray(m.deleted_for_user_ids) || !m.deleted_for_user_ids.includes(user.id))
      .reverse();

    // Hydrate reply_to snippets in one batch
    const replyIds = Array.from(new Set(visible.map((m: any) => m.reply_to_id).filter(Boolean)));
    const replyMap = new Map<string, any>();
    if (replyIds.length > 0) {
      const { data: replies } = await supabaseAdmin
        .from('messages')
        .select('id, content, sender_id, is_deleted')
        .in('id', replyIds);
      (replies || []).forEach((r: any) => replyMap.set(r.id, r));
    }

    const hydrated = visible.map((m: any) => ({
      ...m,
      reactions: m.reactions || {},
      starred_by: m.starred_by || [],
      reply_to: m.reply_to_id ? replyMap.get(m.reply_to_id) || null : null,
    }));

    return NextResponse.json({ messages: hydrated, hasMore }, { headers: { 'Cache-Control': 'no-store' } });
  } catch (err: any) {
    return NextResponse.json({ error: err.message }, { status: 500 });
  }
}
