import { NextResponse } from 'next/server';
import { requireAuthenticatedUser } from '@/lib/api-auth';
import {
  getDailyConnectionState,
  resolveActiveCoupleForUser,
  submitDailyAnswer,
} from '@/lib/universe-store';

export const dynamic = 'force-dynamic';
const NO_STORE = { 'Cache-Control': 'no-store, no-cache, must-revalidate' };

export async function GET(request: Request) {
  const { user, errorResponse } = await requireAuthenticatedUser(request);
  if (errorResponse) return errorResponse;

  const { couple, partnerId } = await resolveActiveCoupleForUser(user.id);
  if (!couple || !partnerId) {
    return NextResponse.json({ connected: false, today: null, history: [] }, { headers: NO_STORE });
  }

  const state = await getDailyConnectionState(couple.id, user.id, partnerId);
  return NextResponse.json({ connected: true, ...state }, { headers: NO_STORE });
}

export async function POST(request: Request) {
  const { user, errorResponse } = await requireAuthenticatedUser(request);
  if (errorResponse) return errorResponse;

  const { couple, partnerId } = await resolveActiveCoupleForUser(user.id);
  if (!couple || !partnerId) {
    return NextResponse.json({ error: 'Connect a partner in Our Universe first.' }, { status: 403, headers: NO_STORE });
  }

  const body = await request.json().catch(() => ({}));
  const res = await submitDailyAnswer({
    coupleId: couple.id,
    userId: user.id,
    partnerId,
    answer: String(body.answer || ''),
  });
  if (!res.ok) {
    return NextResponse.json({ error: res.error }, { status: res.status || 400, headers: NO_STORE });
  }
  const state = await getDailyConnectionState(couple.id, user.id, partnerId);
  return NextResponse.json({ connected: true, ...state }, { headers: NO_STORE });
}
