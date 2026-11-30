import { NextResponse } from 'next/server';
import { supabaseAdmin } from '@/lib/supabase-admin';
import { addLocalMessage, getLocalMessages } from '@/lib/server-chat-store';

export const dynamic = 'force-dynamic';

export async function POST(request: Request) {
  try {
    const { conversationId, senderId, content, attachments, replyToId } = await request.json();

    if (!conversationId || !senderId || !content?.trim()) {
      return NextResponse.json(
        { error: 'conversationId, senderId, and non-empty content are required' },
        { status: 400 }
      );
    }

    const cleanContent = content.trim();
    let savedMsg: any = null;

    // 1. Try Supabase messages table
    try {
      const { data: msgData, error: msgError } = await supabaseAdmin
        .from('messages')
        .insert({
          conversation_id: conversationId,
          sender_id: senderId,
          content: cleanContent,
          reply_to_id: replyToId || null,
          status: 'sent',
        })
        .select()
        .single();

      if (!msgError && msgData) {
        let insertedAttachments: any[] = [];
        if (Array.isArray(attachments) && attachments.length > 0) {
          const attachmentInserts = attachments.map((att: any) => ({
            message_id: msgData.id,
            file_url: att.url,
            file_name: att.name || 'attachment',
            file_type: att.type || 'image',
            file_size: att.size || 0,
          }));
          const { data: attData } = await supabaseAdmin
            .from('message_attachments')
            .insert(attachmentInserts)
            .select();
          insertedAttachments = attData || [];
        }

        // Update conversation last_message_at
        await supabaseAdmin
          .from('conversations')
          .update({ last_message_at: new Date().toISOString() })
          .eq('id', conversationId);

        savedMsg = {
          ...msgData,
          attachments: insertedAttachments,
        };
      }
    } catch (dbErr) {
      console.warn('Supabase messages insert fallback:', dbErr);
    }

    // 2. Resilient Fallback Store (Ensures message is ALWAYS saved & never lost)
    if (!savedMsg) {
      savedMsg = addLocalMessage({
        conversation_id: conversationId,
        sender_id: senderId,
        content: cleanContent,
        attachments: attachments || [],
        reply_to_id: replyToId || null,
      });
    }

    // 3. Supabase Realtime WebSocket Instant Broadcast
    // Broadcasts to room channel so connected peers receive it immediately over WebSocket
    try {
      const roomChannel = supabaseAdmin.channel(`room_${conversationId}`);
      await roomChannel.httpSend('new_message', savedMsg);
    } catch (wsErr) {
      console.warn('Realtime message broadcast notification:', wsErr);
    }

    return NextResponse.json({ message: savedMsg });
  } catch (err: any) {
    console.error('Messages POST error:', err);
    return NextResponse.json({ error: err.message || 'Failed to send message' }, { status: 500 });
  }
}

export async function GET(request: Request) {
  try {
    const { searchParams } = new URL(request.url);
    const conversationId = searchParams.get('conversationId');

    if (!conversationId) {
      return NextResponse.json({ error: 'conversationId is required' }, { status: 400 });
    }

    // 1. Try Supabase messages table
    try {
      const { data, error } = await supabaseAdmin
        .from('messages')
        .select(`
          *,
          attachments:message_attachments(*)
        `)
        .eq('conversation_id', conversationId)
        .eq('is_deleted', false)
        .order('created_at', { ascending: true });

      if (!error && Array.isArray(data)) {
        return NextResponse.json({ messages: data });
      }
    } catch {}

    // 2. Fallback to local store
    const localMsgs = getLocalMessages()
      .filter((m) => m.conversation_id === conversationId && !m.is_deleted)
      .sort((a, b) => new Date(a.created_at).getTime() - new Date(b.created_at).getTime());

    return NextResponse.json({ messages: localMsgs });
  } catch (err: any) {
    return NextResponse.json({ error: err.message }, { status: 500 });
  }
}
