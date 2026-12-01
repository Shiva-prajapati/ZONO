import { NextResponse } from 'next/server';
import { supabaseAdmin } from '@/lib/supabase-admin';

export const dynamic = 'force-dynamic';

/**
 * Updates user online/last_seen presence safely.
 * Supports Authorization Bearer header OR `token` field in JSON body (for navigator.sendBeacon on tab close).
 */
export async function POST(request: Request) {
  try {
    const rawBody = await request.text();
    const body = rawBody ? JSON.parse(rawBody) : {};

    let token = '';
    const authHeader = request.headers.get('authorization') || request.headers.get('Authorization');
    if (authHeader?.startsWith('Bearer ')) {
      token = authHeader.slice(7).trim();
    } else if (typeof body.token === 'string') {
      token = body.token.trim();
    }

    if (!token) {
      return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
    }

    const { data: userRes, error: authErr } = await supabaseAdmin.auth.getUser(token);
    if (authErr || !userRes?.user) {
      return NextResponse.json({ error: 'Invalid session' }, { status: 401 });
    }

    const userId = userRes.user.id;
    const isOnline = typeof body.isOnline === 'boolean' ? body.isOnline : true;
    const activityStatus =
      body.activityStatus === 'typing' || body.activityStatus === 'recording_audio'
        ? body.activityStatus
        : 'idle';
    const now = new Date().toISOString();

    await supabaseAdmin
      .from('profiles')
      .update({
        is_online: isOnline,
        last_seen_at: now,
        activity_status: isOnline ? activityStatus : 'idle',
      })
      .eq('id', userId);

    return NextResponse.json({ ok: true, isOnline, last_seen_at: now });
  } catch (err: any) {
    return NextResponse.json({ error: err.message || 'Presence update failed' }, { status: 500 });
  }
}
