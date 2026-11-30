import { NextResponse } from 'next/server';
import { supabaseAdmin } from '@/lib/supabase-admin';
import {
  findOrCreateLocalConversation,
  getLocalConversations,
  getLocalMessages,
} from '@/lib/server-chat-store';

export const dynamic = 'force-dynamic';

export async function POST(request: Request) {
  try {
    const { user1Id, user2Id } = await request.json();
    if (!user1Id || !user2Id) {
      return NextResponse.json({ error: 'Both user1Id and user2Id are required' }, { status: 400 });
    }

    if (user1Id === user2Id) {
      return NextResponse.json({ error: 'Cannot start conversation with yourself' }, { status: 400 });
    }

    let finalConv = null;

    // 1. Try Supabase PostgreSQL conversations table first
    try {
      const { data: existing, error: findError } = await supabaseAdmin
        .from('conversations')
        .select('*')
        .or(
          `and(user1_id.eq.${user1Id},user2_id.eq.${user2Id}),and(user1_id.eq.${user2Id},user2_id.eq.${user1Id})`
        )
        .maybeSingle();

      if (!findError && existing) {
        finalConv = existing;
      } else if (!findError) {
        const { data: created, error: createError } = await supabaseAdmin
          .from('conversations')
          .insert({
            user1_id: user1Id,
            user2_id: user2Id,
            last_message_at: new Date().toISOString(),
          })
          .select()
          .single();

        if (!createError && created) {
          // Add membership records
          await supabaseAdmin.from('conversation_members').insert([
            { conversation_id: created.id, user_id: user1Id },
            { conversation_id: created.id, user_id: user2Id },
          ]);
          finalConv = created;
        }
      }
    } catch (dbErr) {
      console.warn('Supabase conversations table query fallback:', dbErr);
    }

    // 2. Resilient Fallback Store (Ensures conversation is NEVER lost)
    if (!finalConv) {
      finalConv = findOrCreateLocalConversation(user1Id, user2Id);
    }

    // Broadcast new conversation notice over Realtime to both participants
    try {
      await Promise.all([
        supabaseAdmin.channel(`user_${user1Id}`).httpSend('conversation_created', { conversation: finalConv }),
        supabaseAdmin.channel(`user_${user2Id}`).httpSend('conversation_created', { conversation: finalConv }),
      ]);
    } catch (rtErr) {
      console.warn('Realtime conversation broadcast:', rtErr);
    }

    return NextResponse.json({ conversation: finalConv });
  } catch (err: any) {
    console.error('Conversations POST error:', err);
    return NextResponse.json({ error: err.message || 'Failed to start conversation' }, { status: 500 });
  }
}

export async function GET(request: Request) {
  try {
    const { searchParams } = new URL(request.url);
    const userId = searchParams.get('userId');
    const convId = searchParams.get('conversationId');

    if (convId) {
      // Get single conversation
      try {
        const { data: conv, error } = await supabaseAdmin
          .from('conversations')
          .select('*')
          .eq('id', convId)
          .maybeSingle();

        if (!error && conv) {
          return NextResponse.json({ conversation: conv });
        }
      } catch {}

      const local = getLocalConversations().find((c) => c.id === convId);
      if (local) {
        return NextResponse.json({ conversation: local });
      }
      return NextResponse.json({ error: 'Conversation not found' }, { status: 404 });
    }

    if (!userId) {
      return NextResponse.json({ error: 'userId parameter is required' }, { status: 400 });
    }

    // 1. Try Supabase table
    try {
      const { data: convData, error } = await supabaseAdmin
        .from('conversations')
        .select(`
          *,
          messages:messages(id, content, sender_id, created_at, status, is_deleted)
        `)
        .or(`user1_id.eq.${userId},user2_id.eq.${userId}`)
        .order('last_message_at', { ascending: false });

      if (!error && Array.isArray(convData)) {
        const formattedSupabase = convData.map((c: any) => {
          const convMsgs = (c.messages || [])
            .filter((m: any) => !m.is_deleted)
            .sort((a: any, b: any) => new Date(a.created_at).getTime() - new Date(b.created_at).getTime());
          const lastMsg = convMsgs.length > 0 ? convMsgs[convMsgs.length - 1] : undefined;
          const unreadCount = convMsgs.filter((m: any) => m.sender_id !== userId && m.status !== 'read').length;

          return {
            ...c,
            messages: convMsgs,
            last_message: lastMsg,
            unread_count: unreadCount,
          };
        });
        return NextResponse.json({ conversations: formattedSupabase });
      }
    } catch {}

    // 2. Fallback to local store
    const localConvs = getLocalConversations().filter(
      (c) => c.user1_id === userId || c.user2_id === userId
    );
    const localMsgs = getLocalMessages();

    const formatted = localConvs.map((c) => {
      const convMsgs = localMsgs
        .filter((m) => m.conversation_id === c.id && !m.is_deleted)
        .sort((a, b) => new Date(a.created_at).getTime() - new Date(b.created_at).getTime());
      const lastMsg = convMsgs.length > 0 ? convMsgs[convMsgs.length - 1] : undefined;
      const unreadCount = convMsgs.filter((m) => m.sender_id !== userId && m.status !== 'read').length;

      return {
        ...c,
        messages: convMsgs,
        last_message: lastMsg,
        unread_count: unreadCount,
      };
    });

    return NextResponse.json({ conversations: formatted });
  } catch (err: any) {
    return NextResponse.json({ error: err.message }, { status: 500 });
  }
}
