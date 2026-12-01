import { NextResponse } from 'next/server';
import { supabaseAdmin } from '@/lib/supabase-admin';
import { requireAuthenticatedUser, verifyConversationParticipant } from '@/lib/api-auth';
import { checkRateLimit } from '@/lib/rate-limit';
import { sendPushNotificationToUser } from '@/lib/web-push';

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

    const { allowed, conversation } = await verifyConversationParticipant(conversationId, user.id);
    if (!allowed || !conversation) {
      return NextResponse.json({ error: 'Forbidden conversation access' }, { status: 403 });
    }

    const recipientId =
      conversation.user1_id === user.id ? conversation.user2_id : conversation.user1_id;

    // Prevent blocked messaging
    const { data: blockRow } = await supabaseAdmin
      .from('user_blocks')
      .select('id')
      .or(
        `and(blocker_id.eq.${user.id},blocked_id.eq.${recipientId}),and(blocker_id.eq.${recipientId},blocked_id.eq.${user.id})`
      )
      .maybeSingle();

    if (blockRow) {
      return NextResponse.json({ error: 'Cannot message a blocked user' }, { status: 403 });
    }

    // Deduplicate retries using clientId if provided
    if (clientId) {
      const { data: existingDup } = await supabaseAdmin
        .from('messages')
        .select('*, attachments:message_attachments(*)')
        .eq('conversation_id', conversationId)
        .eq('sender_id', user.id)
        .eq('client_id', clientId)
        .maybeSingle();

      if (existingDup) {
        return NextResponse.json({ message: existingDup, deduplicated: true });
      }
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
        .select('id, content, sender_id')
        .eq('id', msgData.reply_to_id)
        .maybeSingle();
      if (rep) replySnippet = rep;
    }

    await supabaseAdmin
      .from('conversations')
      .update({ last_message_at: msgData.created_at, updated_at: msgData.created_at })
      .eq('id', conversationId);

    const savedMsg = {
      ...msgData,
      attachments: insertedAttachments,
      reply_to: replySnippet,
      reactions: msgData.reactions || {},
      starred_by: msgData.starred_by || [],
    };

    // Real-time WebSocket dispatch to conversation room + recipient user channel
    try {
      await Promise.all([
        supabaseAdmin.channel(`room_${conversationId}`).httpSend('new_message', savedMsg),
        supabaseAdmin.channel(`user_${recipientId}`).httpSend('new_message', savedMsg),
      ]);
    } catch {}

    // Dispatch background Web Push notification (non-blocking)
    try {
      const { data: senderProfile } = await supabaseAdmin
        .from('profiles')
        .select('display_name, username, avatar_url')
        .eq('id', user.id)
        .maybeSingle();

      const { count: unreadCount } = await supabaseAdmin
        .from('messages')
        .select('id', { count: 'exact', head: true })
        .eq('conversation_id', conversationId)
        .neq('sender_id', recipientId)
        .neq('status', 'read')
        .eq('is_deleted', false);

      await sendPushNotificationToUser(recipientId, {
        title: senderProfile?.display_name || `@${senderProfile?.username || 'ZONO'}`,
        body: finalContent,
        icon: senderProfile?.avatar_url || '/icon-192.png',
        tag: savedMsg.id,
        url: `/chat/${conversationId}`,
        conversationId,
        senderId: user.id,
        unreadCount: unreadCount ?? 1,
      });
    } catch {}

    return NextResponse.json({ message: savedMsg });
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

    const { allowed } = await verifyConversationParticipant(conversationId, user.id);
    if (!allowed) {
      return NextResponse.json({ error: 'Forbidden' }, { status: 403 });
    }

    // Fast delta sync when returning from background / reconnecting / manual refresh
    if (after) {
      const { data: deltaRows, error: deltaErr } = await supabaseAdmin
        .from('messages')
        .select(`*, attachments:message_attachments(*)`)
        .eq('conversation_id', conversationId)
        .gt('updated_at', after)
        .order('created_at', { ascending: true })
        .limit(100);

      if (deltaErr) {
        return NextResponse.json({ error: deltaErr.message }, { status: 500 });
      }

      const visibleDelta = (deltaRows || []).filter(
        (m: any) => !Array.isArray(m.deleted_for_user_ids) || !m.deleted_for_user_ids.includes(user.id)
      );

      const deltaReplyIds = Array.from(new Set(visibleDelta.map((m: any) => m.reply_to_id).filter(Boolean)));
      const deltaReplyMap = new Map<string, any>();
      if (deltaReplyIds.length > 0) {
        const { data: replies } = await supabaseAdmin
          .from('messages')
          .select('id, content, sender_id')
          .in('id', deltaReplyIds);
        (replies || []).forEach((r: any) => deltaReplyMap.set(r.id, r));
      }

      const hydratedDelta = visibleDelta.map((m: any) => ({
        ...m,
        reactions: m.reactions || {},
        starred_by: m.starred_by || [],
        reply_to: m.reply_to_id ? deltaReplyMap.get(m.reply_to_id) || null : null,
      }));

      return NextResponse.json({ messages: hydratedDelta, delta: true });
    }

    let query = supabaseAdmin
      .from('messages')
      .select(`*, attachments:message_attachments(*)`)
      .eq('conversation_id', conversationId)
      .order('created_at', { ascending: false })
      .limit(limit + 1);

    if (before) {
      query = query.lt('created_at', before);
    }

    const { data, error } = await query;
    if (error) {
      return NextResponse.json({ error: error.message }, { status: 500 });
    }

    const rawRows = data || [];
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
        .select('id, content, sender_id')
        .in('id', replyIds);
      (replies || []).forEach((r: any) => replyMap.set(r.id, r));
    }

    const hydrated = visible.map((m: any) => ({
      ...m,
      reactions: m.reactions || {},
      starred_by: m.starred_by || [],
      reply_to: m.reply_to_id ? replyMap.get(m.reply_to_id) || null : null,
    }));

    return NextResponse.json({ messages: hydrated, hasMore });
  } catch (err: any) {
    return NextResponse.json({ error: err.message }, { status: 500 });
  }
}
