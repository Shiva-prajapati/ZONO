import { NextResponse } from 'next/server';
import { requireAuthenticatedUser } from '@/lib/api-auth';
import { checkRateLimit, getClientIp } from '@/lib/rate-limit';
import { validateEmailServerStrict } from '@/lib/email-validation-server';
import { checkAccountDuplicates, resendOtpForChallenge } from '@/lib/otp-service';

export const dynamic = 'force-dynamic';

export async function POST(request: Request) {
  const { user, errorResponse } = await requireAuthenticatedUser(request);
  if (errorResponse) return errorResponse;

  const ip = getClientIp(request);
  const rl = checkRateLimit(`acct_email_resend:${user.id}:${ip}`, 10, 15 * 60 * 1000);
  if (!rl.allowed) {
    return NextResponse.json(
      { error: `Too many resend attempts. Wait ${rl.retryAfterSec}s.` },
      { status: 429 }
    );
  }

  try {
    const body = await request.json().catch(() => ({}));
    const challengeId = String(body.challengeId || '').trim();
    const rawNewEmail = body.newEmail !== undefined ? String(body.newEmail) : undefined;

    if (!challengeId) {
      return NextResponse.json({ error: 'Verification session is required.' }, { status: 400 });
    }

    let cleanNewEmail: string | undefined;
    if (rawNewEmail !== undefined) {
      const check = await validateEmailServerStrict(rawNewEmail);
      if (!check.valid) {
        return NextResponse.json(
          { error: check.error || 'Invalid email address.', suggestion: check.suggestion || null },
          { status: 400 }
        );
      }
      const dupes = await checkAccountDuplicates({
        email: check.normalized,
        excludeUserId: user.id,
      });
      if (dupes.emailTaken) {
        return NextResponse.json(
          { error: 'This email address is already linked to another ZONO account.' },
          { status: 400 }
        );
      }
      cleanNewEmail = check.normalized;
    }

    const res = await resendOtpForChallenge({
      challengeId,
      expectedPurpose: 'email_change',
      newEmail: cleanNewEmail,
      recipientName: user.user_metadata?.display_name || 'ZONO User',
    });

    if (!res.ok) {
      return NextResponse.json(
        { error: res.error, cooldownSec: res.cooldownSec },
        { status: res.status || 400 }
      );
    }

    return NextResponse.json({
      success: true,
      maskedEmail: res.maskedEmail,
      expiresAt: res.expiresAt,
      resendAvailableAt: res.resendAvailableAt,
    });
  } catch (err: any) {
    return NextResponse.json({ error: err?.message || 'Resend failed.' }, { status: 500 });
  }
}
