import { NextResponse } from 'next/server';
import { requireAuthenticatedUser } from '@/lib/api-auth';
import { checkRateLimit, getClientIp } from '@/lib/rate-limit';
import {
  changeOrRemoveChatLock,
  enableOrSetChatLock,
  getChatLockPublicStatus,
  verifyChatLockPin,
} from '@/lib/universe-store';

export const dynamic = 'force-dynamic';
const NO_STORE = { 'Cache-Control': 'no-store, no-cache, must-revalidate' };

export async function GET(request: Request) {
  const { user, errorResponse } = await requireAuthenticatedUser(request);
  if (errorResponse) return errorResponse;

  const status = await getChatLockPublicStatus(user.id);
  return NextResponse.json({ lock: status }, { headers: NO_STORE });
}

export async function POST(request: Request) {
  const { user, errorResponse } = await requireAuthenticatedUser(request);
  if (errorResponse) return errorResponse;

  const ip = getClientIp(request);
  const rl = checkRateLimit(`pin_lock:${user.id}:${ip}`, 30, 60_000);
  if (!rl.allowed) {
    return NextResponse.json(
      { error: `Too many requests. Wait ${rl.retryAfterSec}s.` },
      { status: 429, headers: NO_STORE }
    );
  }

  try {
    const body = await request.json().catch(() => ({}));
    const action = String(body.action || '');

    if (action === 'enable') {
      const res = await enableOrSetChatLock({
        userId: user.id,
        pin: String(body.pin || ''),
        autoLockSeconds: Number(body.autoLockSeconds) || 120,
      });
      if (!res.ok) {
        return NextResponse.json({ error: res.error }, { status: res.status || 400, headers: NO_STORE });
      }
      return NextResponse.json(
        {
          success: true,
          conversationId: res.conversationId,
          unlockToken: res.unlockToken,
          expiresAt: res.expiresAt,
        },
        { headers: NO_STORE }
      );
    }

    if (action === 'verify') {
      const res = await verifyChatLockPin({
        userId: user.id,
        conversationId: String(body.conversationId || ''),
        pin: String(body.pin || ''),
      });
      if (!res.ok) {
        return NextResponse.json(
          { error: res.error, retryAfterSec: res.retryAfterSec },
          { status: res.status || 401, headers: NO_STORE }
        );
      }
      return NextResponse.json(
        {
          success: true,
          unlockToken: res.unlockToken,
          expiresAt: res.expiresAt,
          autoLockSeconds: res.autoLockSeconds,
        },
        { headers: NO_STORE }
      );
    }

    if (action === 'change' || action === 'remove' || action === 'reset') {
      const res = await changeOrRemoveChatLock({
        user,
        mode: action,
        currentPin: body.currentPin ? String(body.currentPin) : undefined,
        accountPassword: body.accountPassword ? String(body.accountPassword) : undefined,
        newPin: body.newPin ? String(body.newPin) : undefined,
        autoLockSeconds: body.autoLockSeconds ? Number(body.autoLockSeconds) : undefined,
      });
      if (!res.ok) {
        return NextResponse.json({ error: res.error }, { status: res.status || 400, headers: NO_STORE });
      }
      return NextResponse.json(
        {
          success: true,
          unlockToken: res.unlockToken || null,
          expiresAt: res.expiresAt || null,
        },
        { headers: NO_STORE }
      );
    }

    return NextResponse.json({ error: 'Invalid lock action' }, { status: 400, headers: NO_STORE });
  } catch (err: any) {
    return NextResponse.json(
      { error: err?.message || 'Chat lock action failed' },
      { status: 500, headers: NO_STORE }
    );
  }
}
