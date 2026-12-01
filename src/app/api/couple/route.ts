import { NextResponse } from 'next/server';
import { supabaseAdmin } from '@/lib/supabase-admin';
import { requireAuthenticatedUser } from '@/lib/api-auth';

export const dynamic = 'force-dynamic';

export async function GET(request: Request) {
  const { user, errorResponse } = await requireAuthenticatedUser(request);
  if (errorResponse) return errorResponse;

  try {
    const { searchParams } = new URL(request.url);
    const partnerIdParam = searchParams.get('partnerId');

    // 1. Find existing couple space for this user
    let { data: couple, error } = await supabaseAdmin
      .from('couple_spaces')
      .select('*')
      .or(`user1_id.eq.${user.id},user2_id.eq.${user.id}`)
      .order('updated_at', { ascending: false })
      .limit(1)
      .maybeSingle();

    if (error && error.code === 'PGRST205') {
      return NextResponse.json({
        couple: null,
        notes: [],
        dates: [],
        moments: [],
        migrationPending: true,
      });
    }

    // Auto-connect couple space if requested with partnerId or from existing 1:1 conversation
    if (!couple) {
      let targetPartnerId = partnerIdParam;
      let convId: string | null = null;

      const { data: conv } = await supabaseAdmin
        .from('conversations')
        .select('id, user1_id, user2_id')
        .or(`user1_id.eq.${user.id},user2_id.eq.${user.id}`)
        .order('last_message_at', { ascending: false })
        .limit(1)
        .maybeSingle();

      if (conv) {
        convId = conv.id;
        if (!targetPartnerId) {
          targetPartnerId = conv.user1_id === user.id ? conv.user2_id : conv.user1_id;
        }
      }

      if (targetPartnerId && targetPartnerId !== user.id) {
        const [u1, u2] = [user.id, targetPartnerId].sort();
        const { data: created } = await supabaseAdmin
          .from('couple_spaces')
          .upsert(
            {
              user1_id: u1,
              user2_id: u2,
              conversation_id: convId,
              couple_title: 'Our Little World',
            },
            { onConflict: 'user1_id,user2_id' }
          )
          .select()
          .single();
        if (created) couple = created;
      }
    }

    if (!couple) {
      return NextResponse.json({ couple: null, notes: [], dates: [], moments: [] });
    }

    const partnerId = couple.user1_id === user.id ? couple.user2_id : couple.user1_id;

    const [partnerRes, notesRes, datesRes, momentsRes] = await Promise.all([
      supabaseAdmin
        .from('profiles')
        .select('id, username, display_name, avatar_url, bio, is_online, show_online_status, last_seen_at')
        .eq('id', partnerId)
        .maybeSingle(),
      supabaseAdmin
        .from('love_notes')
        .select('*')
        .eq('couple_id', couple.id)
        .order('is_pinned', { ascending: false })
        .order('created_at', { ascending: false }),
      supabaseAdmin
        .from('special_dates')
        .select('*')
        .eq('couple_id', couple.id)
        .order('event_date', { ascending: true }),
      supabaseAdmin
        .from('moments')
        .select('*')
        .in('user_id', [user.id, partnerId])
        .order('created_at', { ascending: false })
        .limit(40),
    ]);

    return NextResponse.json({
      couple: { ...couple, partner: partnerRes.data || null },
      notes: notesRes.data || [],
      dates: datesRes.data || [],
      moments: momentsRes.data || [],
    });
  } catch (err: any) {
    return NextResponse.json({ error: err.message || 'Failed to load couple space' }, { status: 500 });
  }
}

export async function POST(request: Request) {
  const { user, errorResponse } = await requireAuthenticatedUser(request);
  if (errorResponse) return errorResponse;

  try {
    const body = await request.json();
    const { action } = body;

    if (action === 'connect_partner') {
      const { partnerId } = body;
      if (!partnerId || partnerId === user.id) {
        return NextResponse.json({ error: 'Valid partnerId required' }, { status: 400 });
      }
      const [u1, u2] = [user.id, partnerId].sort();
      const { data: created, error } = await supabaseAdmin
        .from('couple_spaces')
        .upsert({ user1_id: u1, user2_id: u2, couple_title: 'Our Little World' }, { onConflict: 'user1_id,user2_id' })
        .select()
        .single();
      if (error) return NextResponse.json({ error: error.message }, { status: 500 });
      return NextResponse.json({ couple: created });
    }

    // Verify couple membership for all remaining actions
    const { data: couple } = await supabaseAdmin
      .from('couple_spaces')
      .select('*')
      .eq('id', body.coupleId)
      .or(`user1_id.eq.${user.id},user2_id.eq.${user.id}`)
      .maybeSingle();

    if (!couple) {
      return NextResponse.json({ error: 'Couple space not found or access denied' }, { status: 403 });
    }

    const partnerId = couple.user1_id === user.id ? couple.user2_id : couple.user1_id;

    const notifyPartner = async () => {
      await supabaseAdmin
        .channel(`user_${partnerId}`)
        .httpSend('couple_updated', { coupleId: couple.id })
        .catch(() => {});
    };

    if (action === 'update_space') {
      const updates: Record<string, any> = { updated_at: new Date().toISOString() };
      if (typeof body.couple_title === 'string') updates.couple_title = body.couple_title.trim().slice(0, 80);
      if (body.anniversary_date !== undefined) updates.anniversary_date = body.anniversary_date || null;
      if (body.welcome_note !== undefined) updates.welcome_note = body.welcome_note?.trim().slice(0, 280) || null;
      if (body.partner_nickname !== undefined) {
        // Store nickname for the partner specifically in the partner's slot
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
      if (error) return NextResponse.json({ error: error.message }, { status: 500 });
      await notifyPartner();
      return NextResponse.json({ couple: data });
    }

    if (action === 'add_note') {
      const clean = (body.content || '').trim();
      if (!clean) return NextResponse.json({ error: 'Note content required' }, { status: 400 });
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
      if (error) return NextResponse.json({ error: error.message }, { status: 500 });
      await notifyPartner();
      return NextResponse.json({ note: data });
    }

    if (action === 'delete_note') {
      await supabaseAdmin
        .from('love_notes')
        .delete()
        .eq('id', body.noteId)
        .eq('couple_id', couple.id);
      await notifyPartner();
      return NextResponse.json({ deleted: true });
    }

    if (action === 'toggle_pin_note') {
      const { data: existing } = await supabaseAdmin
        .from('love_notes')
        .select('is_pinned')
        .eq('id', body.noteId)
        .eq('couple_id', couple.id)
        .single();
      const { data } = await supabaseAdmin
        .from('love_notes')
        .update({ is_pinned: !existing?.is_pinned })
        .eq('id', body.noteId)
        .select()
        .single();
      await notifyPartner();
      return NextResponse.json({ note: data });
    }

    if (action === 'add_date') {
      if (!body.title?.trim() || !body.event_date) {
        return NextResponse.json({ error: 'Title and date required' }, { status: 400 });
      }
      const { data, error } = await supabaseAdmin
        .from('special_dates')
        .insert({
          couple_id: couple.id,
          created_by: user.id,
          title: body.title.trim().slice(0, 100),
          event_date: body.event_date,
          category: body.category || 'milestone',
          is_yearly: body.is_yearly ?? true,
          notes: body.notes?.trim() || null,
        })
        .select()
        .single();
      if (error) return NextResponse.json({ error: error.message }, { status: 500 });
      await notifyPartner();
      return NextResponse.json({ date: data });
    }

    if (action === 'delete_date') {
      await supabaseAdmin
        .from('special_dates')
        .delete()
        .eq('id', body.dateId)
        .eq('couple_id', couple.id);
      await notifyPartner();
      return NextResponse.json({ deleted: true });
    }

    if (action === 'add_moment') {
      if (!body.image_url) {
        return NextResponse.json({ error: 'Image URL required' }, { status: 400 });
      }
      const { data, error } = await supabaseAdmin
        .from('moments')
        .insert({
          user_id: user.id,
          conversation_id: couple.conversation_id || null,
          image_url: body.image_url,
          caption: body.caption?.trim().slice(0, 300) || null,
          is_favorite: false,
          taken_at: body.taken_at || new Date().toISOString(),
        })
        .select()
        .single();
      if (error) return NextResponse.json({ error: error.message }, { status: 500 });
      await notifyPartner();
      return NextResponse.json({ moment: data });
    }

    if (action === 'toggle_moment_fav') {
      const { data: existing } = await supabaseAdmin
        .from('moments')
        .select('is_favorite')
        .eq('id', body.momentId)
        .single();
      const { data } = await supabaseAdmin
        .from('moments')
        .update({ is_favorite: !existing?.is_favorite })
        .eq('id', body.momentId)
        .select()
        .single();
      await notifyPartner();
      return NextResponse.json({ moment: data });
    }

    if (action === 'delete_moment') {
      await supabaseAdmin
        .from('moments')
        .delete()
        .eq('id', body.momentId)
        .eq('user_id', user.id);
      await notifyPartner();
      return NextResponse.json({ deleted: true });
    }

    return NextResponse.json({ error: 'Unknown action' }, { status: 400 });
  } catch (err: any) {
    return NextResponse.json({ error: err.message || 'Couple action failed' }, { status: 500 });
  }
}
