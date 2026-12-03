import { NextResponse } from 'next/server';
import { supabaseAdmin } from '@/lib/supabase-admin';
import { requireAuthenticatedUser } from '@/lib/api-auth';
import { verifyAdminPasswordStepUp } from '@/lib/admin-auth';
import { checkRateLimit, getClientIp } from '@/lib/rate-limit';
import { validateUserPassword } from '@/lib/email-validation';
import { sendBrevoTransactionalEmail } from '@/lib/brevo-email';

export const dynamic = 'force-dynamic';

export async function POST(request: Request) {
  const { user, errorResponse } = await requireAuthenticatedUser(request);
  if (errorResponse) return errorResponse;

  const ip = getClientIp(request);
  const rl = checkRateLimit(`acct_pw_change:${user.id}:${ip}`, 8, 15 * 60 * 1000);
  if (!rl.allowed) {
    return NextResponse.json(
      { error: `Too many requests. Wait ${rl.retryAfterSec}s.` },
      { status: 429 }
    );
  }

  try {
    const body = await request.json().catch(() => ({}));
    const currentPassword = String(body.currentPassword || '');
    const newPassword = String(body.newPassword || '');

    const stepUp = await verifyAdminPasswordStepUp(user.email || '', currentPassword, ip);
    if (!stepUp.ok) {
      return NextResponse.json(
        { error: 'Current password is incorrect.' },
        { status: stepUp.status || 403 }
      );
    }

    const passErr = validateUserPassword(newPassword);
    if (passErr) {
      return NextResponse.json({ error: passErr }, { status: 400 });
    }

    const nowIso = new Date().toISOString();
    const { error } = await supabaseAdmin.auth.admin.updateUserById(user.id, {
      password: newPassword,
      app_metadata: {
        ...(user.app_metadata || {}),
        password_changed_at: nowIso,
      },
    });

    if (error) {
      return NextResponse.json({ error: error.message }, { status: 500 });
    }

    const verifiedEmail =
      user.app_metadata?.email_verified === true && user.app_metadata?.verified_email
        ? String(user.app_metadata.verified_email)
        : '';

    if (verifiedEmail) {
      await sendBrevoTransactionalEmail({
        toEmail: verifiedEmail,
        toName: user.user_metadata?.display_name || 'ZONO User',
        purpose: 'password_changed',
      }).catch(() => null);
    }

    return NextResponse.json({ success: true });
  } catch (err: any) {
    return NextResponse.json(
      { error: err?.message || 'Failed to update password.' },
      { status: 500 }
    );
  }
}
