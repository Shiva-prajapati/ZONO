import { NextResponse } from 'next/server';
import { supabaseAdmin } from '@/lib/supabase-admin';
import { requireAuthenticatedUser } from '@/lib/api-auth';
import { checkRateLimit, getClientIp } from '@/lib/rate-limit';
import { checkAccountDuplicates, verifyAndConsumeOtp } from '@/lib/otp-service';
import { sendBrevoTransactionalEmail } from '@/lib/brevo-email';
import { normalizeEmailInput } from '@/lib/email-validation';

export const dynamic = 'force-dynamic';

export async function POST(request: Request) {
  const { user, errorResponse } = await requireAuthenticatedUser(request);
  if (errorResponse) return errorResponse;

  const ip = getClientIp(request);
  const rl = checkRateLimit(`acct_email_verify:${user.id}:${ip}`, 15, 15 * 60 * 1000);
  if (!rl.allowed) {
    return NextResponse.json(
      { error: `Too many verification attempts. Wait ${rl.retryAfterSec}s.` },
      { status: 429 }
    );
  }

  try {
    const body = await request.json().catch(() => ({}));
    const challengeId = String(body.challengeId || '').trim();
    const otp = String(body.otp || '');

    if (!challengeId) {
      return NextResponse.json({ error: 'Verification session missing.' }, { status: 400 });
    }

    const res = await verifyAndConsumeOtp({
      challengeId,
      expectedPurpose: 'email_change',
      otp,
      userId: user.id,
    });

    if (!res.ok || !res.challenge) {
      return NextResponse.json(
        { error: res.error || 'Verification failed.' },
        { status: res.status || 400 }
      );
    }

    const newEmail = normalizeEmailInput(res.challenge.email);
    const dupes = await checkAccountDuplicates({ email: newEmail, excludeUserId: user.id });
    if (dupes.emailTaken) {
      return NextResponse.json(
        { error: 'This email address is already linked to another ZONO account.' },
        { status: 400 }
      );
    }

    const prevAppMeta = (user.app_metadata || {}) as Record<string, any>;
    const previousVerifiedEmail =
      prevAppMeta.email_verified === true && prevAppMeta.verified_email
        ? normalizeEmailInput(String(prevAppMeta.verified_email))
        : '';

    const nowIso = new Date().toISOString();

    const { error: updateErr } = await supabaseAdmin.auth.admin.updateUserById(user.id, {
      app_metadata: {
        ...prevAppMeta,
        email_verified: true,
        verified_email: newEmail,
        email_verified_at: nowIso,
        pending_email_prompt_dismissed: false,
      },
      user_metadata: {
        ...(user.user_metadata || {}),
        recovery_email: newEmail,
      },
    });

    if (updateErr) {
      return NextResponse.json({ error: updateErr.message }, { status: 500 });
    }

    await supabaseAdmin
      .from('profiles')
      .update({ recovery_email: newEmail, updated_at: nowIso })
      .eq('id', user.id);

    await supabaseAdmin
      .from('profiles')
      .update({ email: newEmail, email_verified: true, email_verified_at: nowIso })
      .eq('id', user.id)
      .then(() => null, () => null);

    // Notify previous verified email if user replaced an existing verified recovery email
    if (previousVerifiedEmail && previousVerifiedEmail !== newEmail) {
      await sendBrevoTransactionalEmail({
        toEmail: previousVerifiedEmail,
        toName: user.user_metadata?.display_name || 'ZONO User',
        purpose: 'email_changed_notice',
      }).catch(() => null);
    }

    return NextResponse.json({
      success: true,
      email: newEmail,
      emailVerified: true,
      emailVerifiedAt: nowIso,
    });
  } catch (err: any) {
    return NextResponse.json(
      { error: err?.message || 'Failed to verify email.' },
      { status: 500 }
    );
  }
}
