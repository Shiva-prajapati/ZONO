import { NextResponse } from 'next/server';
import { requireAuthenticatedUser } from '@/lib/api-auth';
import {
  addCoupleMemory,
  deleteCoupleMemory,
  listCoupleMemories,
  resolveActiveCoupleForUser,
  updateCoupleMemory,
} from '@/lib/universe-store';

export const dynamic = 'force-dynamic';
const NO_STORE = { 'Cache-Control': 'no-store, no-cache, must-revalidate' };

export async function GET(request: Request) {
  const { user, errorResponse } = await requireAuthenticatedUser(request);
  if (errorResponse) return errorResponse;

  const { couple, meta, partnerId } = await resolveActiveCoupleForUser(user.id);
  if (!couple || !meta || !partnerId) {
    return NextResponse.json({ memories: [], connected: false }, { headers: NO_STORE });
  }

  const memories = await listCoupleMemories(couple.id, [user.id, partnerId], meta);
  return NextResponse.json({ memories, connected: true, coupleId: couple.id }, { headers: NO_STORE });
}

export async function POST(request: Request) {
  const { user, errorResponse } = await requireAuthenticatedUser(request);
  if (errorResponse) return errorResponse;

  const { couple, partnerId } = await resolveActiveCoupleForUser(user.id);
  if (!couple || !partnerId) {
    return NextResponse.json({ error: 'Connect a partner in Our Universe first.' }, { status: 403, headers: NO_STORE });
  }

  const body = await request.json().catch(() => ({}));
  if (!body.mediaPath || typeof body.mediaPath !== 'string') {
    return NextResponse.json({ error: 'Uploaded media path required' }, { status: 400, headers: NO_STORE });
  }

  const item = await addCoupleMemory({
    coupleId: couple.id,
    authorId: user.id,
    partnerId,
    title: String(body.title || 'Our Memory'),
    description: String(body.description || ''),
    memoryDate: body.memoryDate ? String(body.memoryDate) : undefined,
    mediaPath: body.mediaPath,
    mediaType: body.mediaType === 'video' ? 'video' : 'image',
  });
  return NextResponse.json({ memory: item }, { headers: NO_STORE });
}

export async function PATCH(request: Request) {
  const { user, errorResponse } = await requireAuthenticatedUser(request);
  if (errorResponse) return errorResponse;

  const { couple, partnerId } = await resolveActiveCoupleForUser(user.id);
  if (!couple || !partnerId) {
    return NextResponse.json({ error: 'Not connected' }, { status: 403, headers: NO_STORE });
  }

  const body = await request.json().catch(() => ({}));
  const res = await updateCoupleMemory({
    coupleId: couple.id,
    userId: user.id,
    partnerId,
    memoryId: String(body.memoryId || ''),
    title: body.title,
    description: body.description,
    memoryDate: body.memoryDate,
  });
  if (!res.ok) return NextResponse.json({ error: res.error }, { status: 403, headers: NO_STORE });
  return NextResponse.json({ memory: res.item }, { headers: NO_STORE });
}

export async function DELETE(request: Request) {
  const { user, errorResponse } = await requireAuthenticatedUser(request);
  if (errorResponse) return errorResponse;

  const { couple, partnerId } = await resolveActiveCoupleForUser(user.id);
  if (!couple || !partnerId) {
    return NextResponse.json({ error: 'Not connected' }, { status: 403, headers: NO_STORE });
  }

  const { searchParams } = new URL(request.url);
  const memoryId = searchParams.get('id') || '';
  const res = await deleteCoupleMemory({
    coupleId: couple.id,
    userId: user.id,
    partnerId,
    memoryId,
  });
  if (!res.ok) return NextResponse.json({ error: res.error }, { status: 403, headers: NO_STORE });
  return NextResponse.json({ deleted: true }, { headers: NO_STORE });
}
