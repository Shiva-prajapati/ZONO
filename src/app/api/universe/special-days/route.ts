import { NextResponse } from 'next/server';
import { supabaseAdmin } from '@/lib/supabase-admin';
import { requireAuthenticatedUser } from '@/lib/api-auth';
import {
  broadcastUniverseEvent,
  listSpecialDays,
  resolveActiveCoupleForUser,
  saveSpecialDayMeta,
} from '@/lib/universe-store';

export const dynamic = 'force-dynamic';
const NO_STORE = { 'Cache-Control': 'no-store, no-cache, must-revalidate' };

export async function GET(request: Request) {
  const { user, errorResponse } = await requireAuthenticatedUser(request);
  if (errorResponse) return errorResponse;

  const { couple, meta } = await resolveActiveCoupleForUser(user.id);
  if (!couple || !meta) {
    return NextResponse.json({ connected: false, dates: [] }, { headers: NO_STORE });
  }

  const dates = await listSpecialDays(couple.id, meta);
  return NextResponse.json({ connected: true, coupleId: couple.id, dates }, { headers: NO_STORE });
}

export async function POST(request: Request) {
  const { user, errorResponse } = await requireAuthenticatedUser(request);
  if (errorResponse) return errorResponse;

  const { couple, partnerId } = await resolveActiveCoupleForUser(user.id);
  if (!couple || !partnerId) {
    return NextResponse.json({ error: 'Connect a partner in Our Universe first.' }, { status: 403, headers: NO_STORE });
  }

  const body = await request.json().catch(() => ({}));
  const title = String(body.title || '').trim().slice(0, 100);
  const eventDate = String(body.event_date || '').slice(0, 10);
  if (!title || !/^\d{4}-\d{2}-\d{2}$/.test(eventDate)) {
    return NextResponse.json({ error: 'Valid title and date are required.' }, { status: 400, headers: NO_STORE });
  }

  const rawCategory = String(body.category || 'milestone');
  const dbCategory = ['anniversary', 'birthday', 'first_date', 'trip', 'milestone'].includes(rawCategory)
    ? rawCategory
    : 'milestone';

  const { data, error } = await supabaseAdmin
    .from('special_dates')
    .insert({
      couple_id: couple.id,
      created_by: user.id,
      title,
      event_date: eventDate,
      category: dbCategory,
      is_yearly: body.is_yearly ?? true,
      notes: body.notes?.trim().slice(0, 500) || null,
    })
    .select()
    .single();

  if (error || !data) {
    return NextResponse.json({ error: error?.message || 'Failed saving special day' }, { status: 500, headers: NO_STORE });
  }

  await Promise.all([
    saveSpecialDayMeta(couple.id, data.id, {
      reminder: body.reminder || 'day_of',
      customCategory: rawCategory,
    }),
    broadcastUniverseEvent([user.id, partnerId], 'couple_updated', { type: 'special_days_updated' }),
  ]);
  return NextResponse.json(
    { date: { ...data, reminder: body.reminder || 'day_of', custom_category: rawCategory } },
    { headers: NO_STORE }
  );
}

export async function PATCH(request: Request) {
  const { user, errorResponse } = await requireAuthenticatedUser(request);
  if (errorResponse) return errorResponse;

  const { couple, partnerId } = await resolveActiveCoupleForUser(user.id);
  if (!couple || !partnerId) {
    return NextResponse.json({ error: 'Not connected' }, { status: 403, headers: NO_STORE });
  }

  const body = await request.json().catch(() => ({}));
  const id = String(body.id || '');
  if (!id) return NextResponse.json({ error: 'Date id required' }, { status: 400, headers: NO_STORE });

  const updates: Record<string, any> = {};
  if (typeof body.title === 'string' && body.title.trim()) updates.title = body.title.trim().slice(0, 100);
  if (typeof body.event_date === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(body.event_date.slice(0, 10))) {
    updates.event_date = body.event_date.slice(0, 10);
  }
  if (body.notes !== undefined) updates.notes = body.notes?.trim().slice(0, 500) || null;
  if (typeof body.is_yearly === 'boolean') updates.is_yearly = body.is_yearly;
  if (typeof body.category === 'string') {
    updates.category = ['anniversary', 'birthday', 'first_date', 'trip', 'milestone'].includes(body.category)
      ? body.category
      : 'milestone';
  }

  const { data, error } = await supabaseAdmin
    .from('special_dates')
    .update(updates)
    .eq('id', id)
    .eq('couple_id', couple.id)
    .select()
    .single();

  if (error || !data) {
    return NextResponse.json({ error: error?.message || 'Special day not found' }, { status: 404, headers: NO_STORE });
  }

  if (body.reminder || body.category) {
    await saveSpecialDayMeta(couple.id, id, {
      reminder: body.reminder,
      customCategory: body.category,
    });
  }

  await broadcastUniverseEvent([user.id, partnerId], 'couple_updated', { type: 'special_days_updated' });
  return NextResponse.json({ date: data }, { headers: NO_STORE });
}

export async function DELETE(request: Request) {
  const { user, errorResponse } = await requireAuthenticatedUser(request);
  if (errorResponse) return errorResponse;

  const { couple, partnerId } = await resolveActiveCoupleForUser(user.id);
  if (!couple || !partnerId) {
    return NextResponse.json({ error: 'Not connected' }, { status: 403, headers: NO_STORE });
  }

  const { searchParams } = new URL(request.url);
  const id = searchParams.get('id') || '';
  if (!id) return NextResponse.json({ error: 'Date id required' }, { status: 400, headers: NO_STORE });

  await supabaseAdmin.from('special_dates').delete().eq('id', id).eq('couple_id', couple.id);
  await broadcastUniverseEvent([user.id, partnerId], 'couple_updated', { type: 'special_days_updated' });
  return NextResponse.json({ deleted: true }, { headers: NO_STORE });
}
