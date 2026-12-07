import { NextResponse } from 'next/server';
import { supabaseAdmin } from '@/lib/supabase-admin';
import { requireAuthenticatedUser } from '@/lib/api-auth';
import {
  computeDaysTogetherUtc,
  disconnectPartnerForUser,
  getChatLockPublicStatus,
  getInvitationsWithProfiles,
  getUserPartnerConversationId,
  listCoupleMemories,
  listSpecialDays,
  resolveActiveCoupleForUser,
  respondToInvitation,
  searchEligiblePartners,
  sendPartnerInvitation,
} from '@/lib/universe-store';

export const dynamic = 'force-dynamic';

const NO_STORE = { 'Cache-Control': 'no-store, no-cache, must-revalidate' };

export async function GET(request: Request) {
  const { user, errorResponse } = await requireAuthenticatedUser(request);
  if (errorResponse) return errorResponse;

  try {
    const { searchParams } = new URL(request.url);
    const searchQuery = searchParams.get('searchPartners');
    if (typeof searchQuery === 'string') {
      const candidates = await searchEligiblePartners(user.id, searchQuery);
      return NextResponse.json({ candidates }, { headers: NO_STORE });
    }

    const [{ couple, meta, partnerId }, invitations, lockStatus] = await Promise.all([
      resolveActiveCoupleForUser(user.id),
      getInvitationsWithProfiles(user.id),
      getChatLockPublicStatus(user.id, user),
    ]);

    if (!couple || !partnerId || !meta) {
      return NextResponse.json(
        {
          couple: null,
          partnerConversationId: null,
          chatLock: lockStatus,
          daysTogether: null,
          invitations,
          notes: [],
          dates: [],
          moments: [],
        },
        { headers: NO_STORE }
      );
    }

    const [partnerRes, convId, notesRes, dates, memories] = await Promise.all([
      supabaseAdmin
        .from('profiles')
        .select('id, username, display_name, avatar_url, bio, is_online, show_online_status, last_seen_at')
        .eq('id', partnerId)
        .maybeSingle(),
      couple.conversation_id
        ? Promise.resolve(couple.conversation_id)
        : getUserPartnerConversationId(user.id),
      supabaseAdmin
        .from('love_notes')
        .select('*')
        .eq('couple_id', couple.id)
        .gte('created_at', meta.activatedAt || '1970-01-01T00:00:00.000Z')
        .order('is_pinned', { ascending: false })
        .order('created_at', { ascending: false }),
      listSpecialDays(couple.id, meta),
      listCoupleMemories(couple.id, [user.id, partnerId], meta),
    ]);

    return NextResponse.json(
      {
        couple: {
          ...couple,
          conversation_id: convId || couple.conversation_id || null,
          partner: partnerRes.data || null,
        },
        partnerConversationId: convId || couple.conversation_id || null,
        daysTogether: computeDaysTogetherUtc(couple.anniversary_date),
        chatLock: lockStatus,
        invitations,
        notes: notesRes.data || [],
        dates,
        moments: memories,
      },
      { headers: NO_STORE }
    );
  } catch (err: any) {
    return NextResponse.json(
      { error: err.message || 'Failed to load Our Universe' },
      { status: 500, headers: NO_STORE }
    );
  }
}

export async function POST(request: Request) {
  const { user, errorResponse } = await requireAuthenticatedUser(request);
  if (errorResponse) return errorResponse;

  try {
    const body = await request.json();
    const { action } = body;

    if (action === 'send_invite') {
      const result = await sendPartnerInvitation(user.id, String(body.recipientId || ''));
      if (!result.ok) {
        return NextResponse.json({ error: result.error }, { status: result.status || 400, headers: NO_STORE });
      }
      return NextResponse.json({ invitation: result.invitation }, { headers: NO_STORE });
    }

    if (action === 'respond_invite') {
      const respAction = body.response as 'accept' | 'decline' | 'cancel';
      if (!['accept', 'decline', 'cancel'].includes(respAction)) {
        return NextResponse.json({ error: 'Invalid response action' }, { status: 400, headers: NO_STORE });
      }
      const result = await respondToInvitation({
        userId: user.id,
        inviteId: String(body.inviteId || ''),
        action: respAction,
      });
      if (!result.ok) {
        return NextResponse.json({ error: result.error }, { status: result.status || 400, headers: NO_STORE });
      }
      return NextResponse.json({ success: true, couple: result.couple || null }, { headers: NO_STORE });
    }

    if (action === 'disconnect_partner') {
      const result = await disconnectPartnerForUser(user.id);
      if (!result.ok) {
        return NextResponse.json({ error: result.error }, { status: 400, headers: NO_STORE });
      }
      return NextResponse.json({ success: true }, { headers: NO_STORE });
    }

    // All remaining mutations require an active relationship
    const { couple, partnerId } = await resolveActiveCoupleForUser(user.id);
    if (!couple || !partnerId || (body.coupleId && body.coupleId !== couple.id)) {
      return NextResponse.json(
        { error: 'No active Our Universe connection found.' },
        { status: 403, headers: NO_STORE }
      );
    }

    const notifyPartner = async () => {
      await supabaseAdmin
        .channel(`user_${partnerId}`)
        .httpSend('couple_updated', { coupleId: couple.id })
        .catch(() => {});
    };

    if (action === 'update_space') {
      const updates: Record<string, any> = { updated_at: new Date().toISOString() };
      if (typeof body.couple_title === 'string') {
        updates.couple_title = body.couple_title.trim().slice(0, 80) || 'Our Universe';
      }
      if (body.anniversary_date !== undefined) {
        const cleanDate = typeof body.anniversary_date === 'string' ? body.anniversary_date.slice(0, 10) : null;
        if (cleanDate && !/^\d{4}-\d{2}-\d{2}$/.test(cleanDate)) {
          return NextResponse.json({ error: 'Invalid start date format (YYYY-MM-DD)' }, { status: 400, headers: NO_STORE });
        }
        updates.anniversary_date = cleanDate || null;
      }
      if (body.welcome_note !== undefined) {
        updates.welcome_note = body.welcome_note?.trim().slice(0, 280) || null;
      }
      if (body.partner_nickname !== undefined) {
        if (couple.user1_id === user.id) {
          updates.nickname_for_user2 = body.partner_nickname?.trim().slice(0, 64) || null;
        } else {
          updates.nickname_for_user1 = body.partner_nickname?.trim().slice(0, 64) || null;
        }
      }

      const { data, error } = await supabaseAdmin
        .from('couple_spaces')
        .update(updates)
        .eq('id', couple.id)
        .select()
        .single();
      if (error) return NextResponse.json({ error: error.message }, { status: 500, headers: NO_STORE });
      await notifyPartner();
      return NextResponse.json(
        { couple: data, daysTogether: computeDaysTogetherUtc(data.anniversary_date) },
        { headers: NO_STORE }
      );
    }

    if (action === 'add_note') {
      const clean = (body.content || '').trim();
      if (!clean) return NextResponse.json({ error: 'Note content required' }, { status: 400, headers: NO_STORE });
      const { data, error } = await supabaseAdmin
        .from('love_notes')
        .insert({
          couple_id: couple.id,
          author_id: user.id,
          title: body.title?.trim().slice(0, 100) || null,
          content: clean.slice(0, 1500),
          mood: body.mood || 'romantic',
        })
        .select()
        .single();
      if (error) return NextResponse.json({ error: error.message }, { status: 500, headers: NO_STORE });
      await notifyPartner();
      return NextResponse.json({ note: data }, { headers: NO_STORE });
    }

    if (action === 'delete_note') {
      await supabaseAdmin.from('love_notes').delete().eq('id', body.noteId).eq('couple_id', couple.id);
      await notifyPartner();
      return NextResponse.json({ deleted: true }, { headers: NO_STORE });
    }

    if (action === 'add_date') {
      if (!body.title?.trim() || !body.event_date) {
        return NextResponse.json({ error: 'Title and date required' }, { status: 400, headers: NO_STORE });
      }
      const { data, error } = await supabaseAdmin
        .from('special_dates')
        .insert({
          couple_id: couple.id,
          created_by: user.id,
          title: body.title.trim().slice(0, 100),
          event_date: String(body.event_date).slice(0, 10),
          category: body.category || 'milestone',
          is_yearly: body.is_yearly ?? true,
          notes: body.notes?.trim() || null,
        })
        .select()
        .single();
      if (error) return NextResponse.json({ error: error.message }, { status: 500, headers: NO_STORE });
      await notifyPartner();
      return NextResponse.json({ date: data }, { headers: NO_STORE });
    }

    if (action === 'delete_date') {
      await supabaseAdmin.from('special_dates').delete().eq('id', body.dateId).eq('couple_id', couple.id);
      await notifyPartner();
      return NextResponse.json({ deleted: true }, { headers: NO_STORE });
    }

    return NextResponse.json({ error: 'Invalid action' }, { status: 400, headers: NO_STORE });
  } catch (err: any) {
    return NextResponse.json(
      { error: err.message || 'Our Universe operation failed' },
      { status: 500, headers: NO_STORE }
    );
  }
}
