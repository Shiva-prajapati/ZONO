import { NextResponse } from 'next/server';
import { supabaseAdmin } from '@/lib/supabase-admin';
import { requireAuthenticatedUser, verifyConversationParticipant } from '@/lib/api-auth';
import { enforceConversationUnlock } from '@/lib/universe-store';

export const dynamic = 'force-dynamic';

export async function POST(request: Request) {
  const { user, errorResponse } = await requireAuthenticatedUser(request);
  if (errorResponse) return errorResponse;

  try {
    const body = await request.json();
    const { action, messageId, conversationId, content, emoji, targetConversationIds } = body;

    if (!action || !messageId || !conversationId) {
      return NextResponse.json({ error: 'Missing required fields' }, { status: 400 });
    }

    const [{ allowed }, lockCheck] = await Promise.all([
      verifyConversationParticipant(conversationId, user.id),
      enforceConversationUnlock(request, user.id, conversationId, user),
    ]);
    if (!allowed) {
      return NextResponse.json({ error: 'Forbidden' }, { status: 403 });
    }
    if (!lockCheck.ok) {
      return NextResponse.json({ error: lockCheck.error, locked: true }, { status: lockCheck.status });
    }

    const { data: msg, error: fetchErr } = await supabaseAdmin
      .from('messages')
      .select('*, attachments:message_attachments(*)')
      .eq('id', messageId)
      .eq('conversation_id', conversationId)
      .single();

    if (fetchErr || !msg) {
      return NextResponse.json({ error: 'Message not found' }, { status: 404 });
    }

    const now = new Date().toISOString();
    let updatedMsg = msg;

    if (action === 'edit') {
      if (msg.sender_id !== user.id) {
        return NextResponse.json({ error: 'Only the sender can edit a message' }, { status: 403 });
      }
      const clean = (content || '').trim();
      if (!clean) {
        return NextResponse.json({ error: 'Message content cannot be empty' }, { status: 400 });
      }
      const { data, error } = await supabaseAdmin
        .from('messages')
        .update({ content: clean, edited_at: now, updated_at: now })
        .eq('id', messageId)
        .select('*, attachments:message_attachments(*)')
        .single();
      if (error) return NextResponse.json({ error: error.message }, { status: 500 });
      updatedMsg = data;
    } else if (action === 'delete_for_everyone') {
      if (msg.sender_id !== user.id) {
        return NextResponse.json({ error: 'Only the sender can delete for everyone' }, { status: 403 });
      }
      const { data, error } = await supabaseAdmin
        .from('messages')
        .update({ is_deleted: true, content: 'This message was deleted', updated_at: now })
        .eq('id', messageId)
        .select('*, attachments:message_attachments(*)')
        .single();
      if (error) return NextResponse.json({ error: error.message }, { status: 500 });
      updatedMsg = data;
    } else if (action === 'delete_for_me') {
      const existingList: string[] = Array.isArray(msg.deleted_for_user_ids)
        ? msg.deleted_for_user_ids
        : [];
      const nextList = Array.from(new Set([...existingList, user.id]));
      const { error } = await supabaseAdmin
        .from('messages')
        .update({ deleted_for_user_ids: nextList })
        .eq('id', messageId);
      if (error) return NextResponse.json({ error: error.message }, { status: 500 });
      return NextResponse.json({ deletedForMe: true, messageId });
    } else if (action === 'react') {
      if (!emoji || typeof emoji !== 'string') {
        return NextResponse.json({ error: 'Emoji is required' }, { status: 400 });
      }
      const currentReactions: Record<string, string[]> =
        msg.reactions && typeof msg.reactions === 'object' ? { ...msg.reactions } : {};
      const usersForEmoji = Array.isArray(currentReactions[emoji]) ? [...currentReactions[emoji]] : [];
      const idx = usersForEmoji.indexOf(user.id);
      if (idx >= 0) {
        usersForEmoji.splice(idx, 1);
      } else {
        usersForEmoji.push(user.id);
      }
      if (usersForEmoji.length === 0) {
        delete currentReactions[emoji];
      } else {
        currentReactions[emoji] = usersForEmoji;
      }

      const { data, error } = await supabaseAdmin
        .from('messages')
        .update({ reactions: currentReactions, updated_at: now })
        .eq('id', messageId)
        .select('*, attachments:message_attachments(*)')
        .single();
      if (error) return NextResponse.json({ error: error.message }, { status: 500 });
      updatedMsg = data;
    } else if (action === 'pin') {
      const { data, error } = await supabaseAdmin
        .from('messages')
        .update({ is_pinned: !msg.is_pinned, updated_at: now })
        .eq('id', messageId)
        .select('*, attachments:message_attachments(*)')
        .single();
      if (error) return NextResponse.json({ error: error.message }, { status: 500 });
      updatedMsg = data;
    } else if (action === 'star') {
      const existing: string[] = Array.isArray(msg.starred_by) ? [...msg.starred_by] : [];
      const idx = existing.indexOf(user.id);
      if (idx >= 0) existing.splice(idx, 1);
      else existing.push(user.id);

      const { data, error } = await supabaseAdmin
        .from('messages')
        .update({ starred_by: existing, updated_at: now })
        .eq('id', messageId)
        .select('*, attachments:message_attachments(*)')
        .single();
      if (error) return NextResponse.json({ error: error.message }, { status: 500 });
      updatedMsg = data;
    } else if (action === 'forward') {
      const targets: string[] = Array.isArray(targetConversationIds) ? targetConversationIds : [];
      if (targets.length === 0) {
        return NextResponse.json({ error: 'Select a target chat' }, { status: 400 });
      }
      const forwardedResults: any[] = [];
      for (const targetId of targets.slice(0, 5)) {
        const { allowed: targetAllowed, conversation: targetConv } =
          await verifyConversationParticipant(targetId, user.id);
        if (!targetAllowed || !targetConv) continue;

        const { data: fwdMsg } = await supabaseAdmin
          .from('messages')
          .insert({
            conversation_id: targetId,
            sender_id: user.id,
            content: msg.content,
            status: 'sent',
          })
          .select()
          .single();

        if (fwdMsg) {
          if (Array.isArray(msg.attachments) && msg.attachments.length > 0) {
            await supabaseAdmin.from('message_attachments').insert(
              msg.attachments.map((a: any) => ({
                message_id: fwdMsg.id,
                file_url: a.file_url,
                file_name: a.file_name,
                file_type: a.file_type,
                file_size: a.file_size || 0,
              }))
            );
          }
          await supabaseAdmin
            .from('conversations')
            .update({ last_message_at: fwdMsg.created_at })
            .eq('id', targetId);
          await supabaseAdmin.channel(`room_${targetId}`).httpSend('new_message', fwdMsg).catch(() => {});
          forwardedResults.push(fwdMsg);
        }
      }
      return NextResponse.json({ forwarded: forwardedResults });
    }

    await supabaseAdmin
      .channel(`room_${conversationId}`)
      .httpSend('message_updated', updatedMsg)
      .catch(() => {});

    return NextResponse.json({ message: updatedMsg });
  } catch (err: any) {
    return NextResponse.json({ error: err.message || 'Message action failed' }, { status: 500 });
  }
}
