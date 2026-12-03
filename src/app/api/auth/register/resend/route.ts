import { NextResponse } from 'next/server';
import { checkRateLimit, getClientIp } from '@/lib/rate-limit';
import { validateEmailServerStrict } from '@/lib/email-validation-server';
import { checkAccountDuplicates, resendOtpForChallenge } from '@/lib/otp-service';

export const dynamic = 'force-dynamic';

export async function POST(request: Request) {
  const ip = getClientIp(request);
  const ipRl = checkRateLimit(`reg_otp_resend:ip:${ip}`, 12, 15 * 60 * 1000);
  if (!ipRl.allowed) {
    return NextResponse.json(
      { error: `Too many requests. Please wait ${ipRl.retryAfterSec}s.` },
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

    let validatedNewEmail: string | undefined;
    if (rawNewEmail !== undefined) {
      const check = await validateEmailServerStrict(rawNewEmail);
      if (!check.valid) {
        return NextResponse.json(
          { error: check.error || 'Invalid email address.', suggestion: check.suggestion || null },
          { status: 400 }
        );
      }
      const dupes = await checkAccountDuplicates({ email: check.normalized });
      if (dupes.emailTaken) {
        return NextResponse.json(
          { error: 'This email address is already registered to another ZONO account.' },
          { status: 400 }
        );
      }
      validatedNewEmail = check.normalized;
    }

    const res = await resendOtpForChallenge({
      challengeId,
      expectedPurpose: 'register',
      newEmail: validatedNewEmail,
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
    return NextResponse.json({ error: err?.message || 'Failed to resend OTP.' }, { status: 500 });
  }
}
