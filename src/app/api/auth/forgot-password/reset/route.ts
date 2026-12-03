import { NextResponse } from 'next/server';
import { supabaseAdmin } from '@/lib/supabase-admin';
import { checkRateLimit, getClientIp } from '@/lib/rate-limit';
import { isSuperAdminUser } from '@/lib/admin-auth';
import { validateUserPassword } from '@/lib/email-validation';
import { consumePasswordResetToken } from '@/lib/otp-service';
import { sendBrevoTransactionalEmail } from '@/lib/brevo-email';

export const dynamic = 'force-dynamic';

export async function POST(request: Request) {
  const ip = getClientIp(request);
  const ipRl = checkRateLimit(`fp_reset:ip:${ip}`, 10, 15 * 60 * 1000);
  if (!ipRl.allowed) {
    return NextResponse.json(
      { error: `Too many requests. Please wait ${ipRl.retryAfterSec}s.` },
      { status: 429 }
    );
  }

  try {
    const body = await request.json().catch(() => ({}));
    const challengeId = String(body.challengeId || '').trim();
    const resetToken = String(body.resetToken || '').trim();
    const newPassword = String(body.newPassword || '');

    if (!challengeId || !resetToken) {
      return NextResponse.json({ error: 'Missing password reset authorization.' }, { status: 400 });
    }

    const passErr = validateUserPassword(newPassword);
    if (passErr) {
      return NextResponse.json({ error: passErr }, { status: 400 });
    }

    const consumed = await consumePasswordResetToken({ challengeId, resetToken });
    if (!consumed.ok || !consumed.challenge?.user_id) {
      return NextResponse.json(
        { error: consumed.error || 'Reset authorization invalid or expired.' },
        { status: consumed.status || 400 }
      );
    }

    const userId = consumed.challenge.user_id;
    const { data: userRes, error: getErr } = await supabaseAdmin.auth.admin.getUserById(userId);
    if (getErr || !userRes?.user) {
      return NextResponse.json({ error: 'Account not found.' }, { status: 404 });
    }

    if (isSuperAdminUser(userRes.user)) {
      return NextResponse.json(
        { error: 'Standard recovery is not permitted for administrator accounts.' },
        { status: 403 }
      );
    }

    const nowMs = Date.now();
    const { error: updateErr } = await supabaseAdmin.auth.admin.updateUserById(userId, {
      password: newPassword,
      app_metadata: {
        ...(userRes.user.app_metadata || {}),
        force_logout_after: nowMs,
        last_force_logout_at: new Date(nowMs).toISOString(),
        password_changed_at: new Date(nowMs).toISOString(),
      },
    });

    if (updateErr) {
      return NextResponse.json({ error: updateErr.message }, { status: 500 });
    }

    // Revoke live sessions across all open devices in real time
    await supabaseAdmin
      .channel(`user_${userId}`)
      .httpSend('session_revoked', {
        reason: 'password_reset',
        message: 'Your password was changed. Please log in with your new password.',
      })
      .catch(() => null);

    // Send confirmation alert to verified email (never includes password)
    const verifiedEmail =
      userRes.user.app_metadata?.verified_email || consumed.challenge.email;
    if (verifiedEmail) {
      await sendBrevoTransactionalEmail({
        toEmail: String(verifiedEmail),
        toName: userRes.user.user_metadata?.display_name || 'ZONO User',
        purpose: 'password_changed',
      }).catch(() => null);
    }

    return NextResponse.json({
      success: true,
      message: 'Password changed successfully. Active sessions across devices were signed out.',
    });
  } catch (err: any) {
    return NextResponse.json(
      { error: err?.message || 'Failed to reset password.' },
      { status: 500 }
    );
  }
}
