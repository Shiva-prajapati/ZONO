import { NextResponse } from 'next/server';
import { requireAuthenticatedUser } from '@/lib/api-auth';
import {
  createTimeCapsule,
  deleteTimeCapsule,
  listTimeCapsulesForUser,
  openTimeCapsule,
  resolveActiveCoupleForUser,
} from '@/lib/universe-store';

export const dynamic = 'force-dynamic';
const NO_STORE = { 'Cache-Control': 'no-store, no-cache, must-revalidate' };

export async function GET(request: Request) {
  const { user, errorResponse } = await requireAuthenticatedUser(request);
  if (errorResponse) return errorResponse;

  const { couple, partnerId } = await resolveActiveCoupleForUser(user.id);
  if (!couple || !partnerId) {
    return NextResponse.json({ capsules: [], connected: false }, { headers: NO_STORE });
  }

  const capsules = await listTimeCapsulesForUser(couple.id, user.id);
  return NextResponse.json(
    { capsules, connected: true, serverNow: new Date().toISOString() },
    { headers: NO_STORE }
  );
}

export async function POST(request: Request) {
  const { user, errorResponse } = await requireAuthenticatedUser(request);
  if (errorResponse) return errorResponse;

  const { couple, partnerId } = await resolveActiveCoupleForUser(user.id);
  if (!couple || !partnerId) {
    return NextResponse.json({ error: 'Connect a partner in Our Universe first.' }, { status: 403, headers: NO_STORE });
  }

  const body = await request.json().catch(() => ({}));
  const res = await createTimeCapsule({
    coupleId: couple.id,
    creatorId: user.id,
    recipientId: partnerId,
    title: String(body.title || ''),
    message: String(body.message || ''),
    unlockAt: String(body.unlockAt || ''),
    mediaPath: body.mediaPath || null,
    mediaType: body.mediaType === 'video' ? 'video' : body.mediaPath ? 'image' : null,
    mediaName: body.mediaName || null,
  });

  if (!res.ok) {
    return NextResponse.json({ error: res.error }, { status: 400, headers: NO_STORE });
  }
  return NextResponse.json({ capsule: res.capsule }, { headers: NO_STORE });
}

export async function PATCH(request: Request) {
  const { user, errorResponse } = await requireAuthenticatedUser(request);
  if (errorResponse) return errorResponse;

  const { couple } = await resolveActiveCoupleForUser(user.id);
  if (!couple) {
    return NextResponse.json({ error: 'Not connected' }, { status: 403, headers: NO_STORE });
  }

  const body = await request.json().catch(() => ({}));
  const res = await openTimeCapsule({
    coupleId: couple.id,
    userId: user.id,
    capsuleId: String(body.capsuleId || ''),
  });
  if (!res.ok) {
    return NextResponse.json({ error: res.error }, { status: res.status || 403, headers: NO_STORE });
  }
  return NextResponse.json({ capsule: res.capsule }, { headers: NO_STORE });
}

export async function DELETE(request: Request) {
  const { user, errorResponse } = await requireAuthenticatedUser(request);
  if (errorResponse) return errorResponse;

  const { couple, partnerId } = await resolveActiveCoupleForUser(user.id);
  if (!couple || !partnerId) {
    return NextResponse.json({ error: 'Not connected' }, { status: 403, headers: NO_STORE });
  }

  const { searchParams } = new URL(request.url);
  const res = await deleteTimeCapsule({
    coupleId: couple.id,
    userId: user.id,
    partnerId,
    capsuleId: searchParams.get('id') || '',
  });
  if (!res.ok) {
    return NextResponse.json({ error: res.error }, { status: res.status || 400, headers: NO_STORE });
  }
  return NextResponse.json({ deleted: true }, { headers: NO_STORE });
}
