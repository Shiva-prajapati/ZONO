import { NextResponse } from 'next/server';
import { supabaseAdmin } from '@/lib/supabase-admin';
import { requireAuthenticatedUser, verifyConversationParticipant } from '@/lib/api-auth';
import { enforceConversationUnlock } from '@/lib/universe-store';

export const dynamic = 'force-dynamic';

/**
 * Real device-level Delivery and Read Receipts endpoint.
 * Never simulated with timers: called only when recipient device receives or visibly views messages.
 */
export async function POST(request: Request) {
  const { user, errorResponse } = await requireAuthenticatedUser(request);
  if (errorResponse) return errorResponse;

  try {
    const { conversationId, action, messageIds } = await request.json();
    if (!conversationId || !['delivered', 'read'].includes(action)) {
      return NextResponse.json({ error: 'Invalid ack parameters' }, { status: 400 });
    }

    const [{ allowed, conversation }, lockCheck] = await Promise.all([
      verifyConversationParticipant(conversationId, user.id),
      action === 'read'
        ? enforceConversationUnlock(request, user.id, conversationId, user)
        : Promise.resolve({ ok: true as const }),
    ]);

    if (!allowed || !conversation) {
      return NextResponse.json({ error: 'Forbidden' }, { status: 403 });
    }
    if (!lockCheck.ok) {
      return NextResponse.json({ error: lockCheck.error, locked: true }, { status: lockCheck.status });
    }

    const otherUserId =
      conversation.user1_id === user.id ? conversation.user2_id : conversation.user1_id;
    const now = new Date().toISOString();

    if (action === 'delivered') {
      let query = supabaseAdmin
        .from('messages')
        .update({ status: 'delivered', delivered_at: now, updated_at: now })
        .eq('conversation_id', conversationId)
        .neq('sender_id', user.id)
        .eq('status', 'sent');

      if (Array.isArray(messageIds) && messageIds.length > 0) {
        query = query.in('id', messageIds);
      }

      let res = await query.select('id, status, delivered_at, read_at');
      if (res.error && (res.error.code === '42703' || res.error.code === 'PGRST204')) {
        let fallbackQuery = supabaseAdmin
          .from('messages')
          .update({ status: 'delivered', updated_at: now })
          .eq('conversation_id', conversationId)
          .neq('sender_id', user.id)
          .eq('status', 'sent');
        if (Array.isArray(messageIds) && messageIds.length > 0) {
          fallbackQuery = fallbackQuery.in('id', messageIds);
        }
        res = await fallbackQuery.select('id, status');
      }

      const updated = res.data || [];
      if (updated.length > 0) {
        await supabaseAdmin
          .channel(`room_${conversationId}`)
          .httpSend('message_status_updated', {
            conversationId,
            status: 'delivered',
            timestamp: now,
            messageIds: updated.map((m: any) => m.id),
          })
          .catch(() => {});
      }

      return NextResponse.json({ updatedCount: updated.length, status: 'delivered' });
    }

    // action === 'read': Enforce both parties' read receipt privacy settings
    const { data: profiles } = await supabaseAdmin
      .from('profiles')
      .select('id, show_read_receipts')
      .in('id', [user.id, otherUserId]);

    const readReceiptsEnabled = (profiles || []).every((p: any) => p.show_read_receipts !== false);

    // If read receipts are disabled, only upgrade to 'delivered' instead of 'read'
    const targetStatus = readReceiptsEnabled ? 'read' : 'delivered';

    const updateFields: Record<string, any> =
      targetStatus === 'read'
        ? { status: 'read', read_at: now, delivered_at: now, updated_at: now }
        : { status: 'delivered', delivered_at: now, updated_at: now };

    let res = await supabaseAdmin
      .from('messages')
      .update(updateFields)
      .eq('conversation_id', conversationId)
      .neq('sender_id', user.id)
      .neq('status', targetStatus)
      .select('id, status');

    if (res.error && (res.error.code === '42703' || res.error.code === 'PGRST204')) {
      res = await supabaseAdmin
        .from('messages')
        .update({ status: targetStatus, updated_at: now })
        .eq('conversation_id', conversationId)
        .neq('sender_id', user.id)
        .neq('status', targetStatus)
        .select('id, status');
    }

    await supabaseAdmin
      .from('conversation_members')
      .update({ last_read_at: now })
      .eq('conversation_id', conversationId)
      .eq('user_id', user.id);

    const updated = res.data || [];
    if (updated.length > 0) {
      await Promise.all([
        supabaseAdmin.channel(`room_${conversationId}`).httpSend('message_status_updated', {
          conversationId,
          status: targetStatus,
          timestamp: now,
          messageIds: updated.map((m: any) => m.id),
        }),
        supabaseAdmin.channel(`user_${otherUserId}`).httpSend('message_status_updated', {
          conversationId,
          status: targetStatus,
          timestamp: now,
          messageIds: updated.map((m: any) => m.id),
        }),
      ]).catch(() => {});
    }

    return NextResponse.json({
      updatedCount: updated.length,
      status: targetStatus,
      readReceiptsEnabled,
    });
  } catch (err: any) {
    return NextResponse.json({ error: err.message || 'Ack failed' }, { status: 500 });
  }
}
