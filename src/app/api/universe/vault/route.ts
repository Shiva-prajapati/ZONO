import { NextResponse } from 'next/server';
import { requireAuthenticatedUser } from '@/lib/api-auth';
import { checkRateLimit, getClientIp } from '@/lib/rate-limit';
import {
  addVaultItem,
  deleteVaultItem,
  enforceVaultUnlock,
  getVaultAccessStatus,
  listVaultItems,
  resolveActiveCoupleForUser,
  setOrVerifyVaultPin,
} from '@/lib/universe-store';

export const dynamic = 'force-dynamic';
const NO_STORE = { 'Cache-Control': 'no-store, no-cache, must-revalidate' };

export async function GET(request: Request) {
  const { user, errorResponse } = await requireAuthenticatedUser(request);
  if (errorResponse) return errorResponse;

  const { couple, meta, partnerId } = await resolveActiveCoupleForUser(user.id);
  if (!couple || !meta || !partnerId) {
    return NextResponse.json({ connected: false, items: [], hasPin: false }, { headers: NO_STORE });
  }

  const access = await getVaultAccessStatus(user.id, couple.id);
  const lockCheck = await enforceVaultUnlock(request, user.id, couple.id);
  if (!lockCheck.ok) {
    return NextResponse.json(
      {
        connected: true,
        locked: true,
        hasPin: access.hasPin,
        lockedUntil: access.lockedUntil,
        items: [],
      },
      { status: 423, headers: NO_STORE }
    );
  }

  const items = await listVaultItems(couple.id, meta);
  return NextResponse.json(
    {
      connected: true,
      locked: false,
      hasPin: access.hasPin,
      coupleId: couple.id,
      items,
    },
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
  const action = String(body.action || '');

  if (['setup_pin', 'verify_pin', 'change_pin', 'remove_pin', 'reset_pin'].includes(action)) {
    const ip = getClientIp(request);
    const rl = checkRateLimit(`vault_pin:${user.id}:${ip}`, 25, 60_000);
    if (!rl.allowed) {
      return NextResponse.json({ error: `Try again in ${rl.retryAfterSec}s.` }, { status: 429, headers: NO_STORE });
    }
    const modeMap: Record<string, 'setup' | 'verify' | 'change' | 'remove' | 'reset'> = {
      setup_pin: 'setup',
      verify_pin: 'verify',
      change_pin: 'change',
      remove_pin: 'remove',
      reset_pin: 'reset',
    };
    const res = await setOrVerifyVaultPin({
      user,
      coupleId: couple.id,
      action: modeMap[action],
      pin: body.pin ? String(body.pin) : undefined,
      currentPin: body.currentPin ? String(body.currentPin) : undefined,
      newPin: body.newPin ? String(body.newPin) : undefined,
      accountPassword: body.accountPassword ? String(body.accountPassword) : undefined,
    });
    if (!res.ok) {
      return NextResponse.json({ error: res.error }, { status: res.status || 400, headers: NO_STORE });
    }
    return NextResponse.json(
      { success: true, vaultToken: res.vaultToken || null, expiresAt: res.expiresAt || null },
      { headers: NO_STORE }
    );
  }

  // All content mutations strictly require verified Vault unlock when Vault PIN is enabled
  const lockCheck = await enforceVaultUnlock(request, user.id, couple.id);
  if (!lockCheck.ok) {
    return NextResponse.json({ error: lockCheck.error, locked: true }, { status: 423, headers: NO_STORE });
  }

  if (action === 'add_item') {
    const itemType = ['letter', 'note', 'photo', 'video'].includes(body.itemType) ? body.itemType : 'note';
    const title = String(body.title || '').trim();
    const content = String(body.content || '').trim();
    if (!title && !content && !body.mediaPath) {
      return NextResponse.json({ error: 'Please add content or media.' }, { status: 400, headers: NO_STORE });
    }
    const item = await addVaultItem({
      coupleId: couple.id,
      authorId: user.id,
      partnerId,
      itemType,
      title: title || (itemType === 'letter' ? 'Private Letter' : 'Secret Note'),
      content,
      mediaPath: body.mediaPath || null,
      mediaType: body.mediaType === 'video' ? 'video' : body.mediaPath ? 'image' : null,
      mediaName: body.mediaName || null,
    });
    return NextResponse.json({ item }, { headers: NO_STORE });
  }

  return NextResponse.json({ error: 'Invalid vault action' }, { status: 400, headers: NO_STORE });
}

export async function DELETE(request: Request) {
  const { user, errorResponse } = await requireAuthenticatedUser(request);
  if (errorResponse) return errorResponse;

  const { couple, partnerId } = await resolveActiveCoupleForUser(user.id);
  if (!couple || !partnerId) {
    return NextResponse.json({ error: 'Not connected' }, { status: 403, headers: NO_STORE });
  }

  const lockCheck = await enforceVaultUnlock(request, user.id, couple.id);
  if (!lockCheck.ok) {
    return NextResponse.json({ error: lockCheck.error, locked: true }, { status: 423, headers: NO_STORE });
  }

  const { searchParams } = new URL(request.url);
  const res = await deleteVaultItem({
    coupleId: couple.id,
    userId: user.id,
    partnerId,
    itemId: searchParams.get('id') || '',
  });
  if (!res.ok) return NextResponse.json({ error: res.error }, { status: 403, headers: NO_STORE });
  return NextResponse.json({ deleted: true }, { headers: NO_STORE });
}
