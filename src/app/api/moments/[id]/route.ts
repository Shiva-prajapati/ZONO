import { NextResponse } from 'next/server';
import { requireAuthenticatedUser } from '@/lib/api-auth';
import { deleteStatusMomentByOwner, recordStatusMomentAction } from '@/lib/private-feature-store';

export const dynamic = 'force-dynamic';
const NO_STORE = { 'Cache-Control': 'no-store, no-cache, must-revalidate' };

export async function POST(
  request: Request,
  context: { params: { id: string } }
) {
  const { user, errorResponse } = await requireAuthenticatedUser(request);
  if (errorResponse) return errorResponse;

  try {
    const momentId = String(context.params?.id || '').trim();
    const body = await request.json().catch(() => ({}));
    const action = body.action === 'react' ? 'react' : body.action === 'view' ? 'view' : null;
    if (!momentId || !action) {
      return NextResponse.json({ error: 'momentId and valid action required' }, { status: 400, headers: NO_STORE });
    }

    const res = await recordStatusMomentAction({
      momentId,
      viewerId: user.id,
      action,
    });
    if (!res.ok || !res.moment) {
      return NextResponse.json({ error: res.error || 'Action failed' }, { status: res.status || 400, headers: NO_STORE });
    }

    return NextResponse.json(
      {
        success: true,
        liked: res.liked,
        reactionCount: (res.moment.reactionUserIds || []).length,
        hasLiked: (res.moment.reactionUserIds || []).includes(user.id),
      },
      { headers: NO_STORE }
    );
  } catch (err: any) {
    return NextResponse.json(
      { error: err?.message || 'Failed updating moment' },
      { status: 500, headers: NO_STORE }
    );
  }
}

export async function DELETE(
  request: Request,
  context: { params: { id: string } }
) {
  const { user, errorResponse } = await requireAuthenticatedUser(request);
  if (errorResponse) return errorResponse;

  try {
    const momentId = String(context.params?.id || '').trim();
    if (!momentId) {
      return NextResponse.json({ error: 'Moment id required' }, { status: 400, headers: NO_STORE });
    }

    const res = await deleteStatusMomentByOwner({ momentId, userId: user.id });
    if (!res.ok) {
      return NextResponse.json({ error: res.error || 'Forbidden' }, { status: res.status || 403, headers: NO_STORE });
    }

    return NextResponse.json({ success: true, deletedId: momentId }, { headers: NO_STORE });
  } catch (err: any) {
    return NextResponse.json(
      { error: err?.message || 'Failed deleting moment' },
      { status: 500, headers: NO_STORE }
    );
  }
}
