import { NextResponse } from 'next/server';
import { supabaseAdmin } from '@/lib/supabase-admin';
import { requireAuthenticatedUser } from '@/lib/api-auth';
import { checkRateLimit } from '@/lib/rate-limit';
import {
  FeelYouMoodId,
  getMoodState,
  recordHeartbeatAndNotify,
  resolveActiveCoupleForUser,
  updateMoodAndNotify,
} from '@/lib/universe-store';

export const dynamic = 'force-dynamic';
const NO_STORE = { 'Cache-Control': 'no-store, no-cache, must-revalidate' };
const VALID_MOODS = new Set<FeelYouMoodId>([
  'happy',
  'missing_you',
  'thinking_of_you',
  'feeling_low',
  'need_a_hug',
  'sending_love',
]);

export async function GET(request: Request) {
  const { user, errorResponse } = await requireAuthenticatedUser(request);
  if (errorResponse) return errorResponse;

  const { couple, partnerId } = await resolveActiveCoupleForUser(user.id);
  if (!couple || !partnerId) {
    return NextResponse.json({ connected: false, state: null }, { headers: NO_STORE });
  }

  const state = await getMoodState(couple.id);
  return NextResponse.json({ connected: true, coupleId: couple.id, partnerId, state }, { headers: NO_STORE });
}

export async function POST(request: Request) {
  const { user, errorResponse } = await requireAuthenticatedUser(request);
  if (errorResponse) return errorResponse;

  const { couple, partnerId } = await resolveActiveCoupleForUser(user.id);
  if (!couple || !partnerId) {
    return NextResponse.json({ error: 'Connect a partner in Our Universe first.' }, { status: 403, headers: NO_STORE });
  }

  const body = await request.json().catch(() => ({}));
  const action = String(body.action || '');

  if (action === 'set_mood') {
    const mood = String(body.mood || '') as FeelYouMoodId;
    if (!VALID_MOODS.has(mood)) {
      return NextResponse.json({ error: 'Invalid mood selection' }, { status: 400, headers: NO_STORE });
    }
    const state = await updateMoodAndNotify({
      coupleId: couple.id,
      userId: user.id,
      partnerId,
      mood,
      note: body.note ? String(body.note) : undefined,
    });
    return NextResponse.json({ state }, { headers: NO_STORE });
  }

  if (action === 'send_heartbeat') {
    const rl = checkRateLimit(`heartbeat:${user.id}`, 8, 60_000);
    if (!rl.allowed) {
      return NextResponse.json(
        { error: `Heartbeat limit reached. Try again in ${rl.retryAfterSec}s.` },
        { status: 429, headers: NO_STORE }
      );
    }
    const { data: sender } = await supabaseAdmin
      .from('profiles')
      .select('display_name')
      .eq('id', user.id)
      .maybeSingle();

    const state = await recordHeartbeatAndNotify({
      coupleId: couple.id,
      senderId: user.id,
      partnerId,
      senderName: sender?.display_name || 'Your partner',
    });
    return NextResponse.json({ state, sent: true }, { headers: NO_STORE });
  }

  return NextResponse.json({ error: 'Invalid action' }, { status: 400, headers: NO_STORE });
}
