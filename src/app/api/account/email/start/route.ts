import { NextResponse } from 'next/server';
import { requireAuthenticatedUser } from '@/lib/api-auth';
import { verifyAdminPasswordStepUp } from '@/lib/admin-auth';
import { checkRateLimit, getClientIp } from '@/lib/rate-limit';
import { validateEmailServerStrict } from '@/lib/email-validation-server';
import { checkAccountDuplicates, createAndSendOtpChallenge } from '@/lib/otp-service';

export const dynamic = 'force-dynamic';

export async function POST(request: Request) {
  const { user, errorResponse } = await requireAuthenticatedUser(request);
  if (errorResponse) return errorResponse;

  const ip = getClientIp(request);
  const rl = checkRateLimit(`acct_email_start:${user.id}:${ip}`, 8, 15 * 60 * 1000);
  if (!rl.allowed) {
    return NextResponse.json(
      { error: `Too many requests. Wait ${rl.retryAfterSec}s.` },
      { status: 429 }
    );
  }

  try {
    const body = await request.json().catch(() => ({}));
    const rawEmail = String(body.email || '');
    const currentPassword = String(body.currentPassword || '');

    // Require reauthentication before linking or modifying recovery email
    const stepUp = await verifyAdminPasswordStepUp(user.email || '', currentPassword, ip);
    if (!stepUp.ok) {
      return NextResponse.json(
        { error: 'Please enter your current password correctly to verify this change.' },
        { status: stepUp.status || 403 }
      );
    }

    const emailCheck = await validateEmailServerStrict(rawEmail);
    if (!emailCheck.valid) {
      return NextResponse.json(
        {
          error: emailCheck.error || 'Please enter a valid email address.',
          suggestion: emailCheck.suggestion || null,
        },
        { status: 400 }
      );
    }

    const dupes = await checkAccountDuplicates({
      email: emailCheck.normalized,
      excludeUserId: user.id,
    });
    if (dupes.emailTaken) {
      return NextResponse.json(
        { error: 'This email address is already linked to another ZONO account.' },
        { status: 400 }
      );
    }

    const displayName = user.user_metadata?.display_name || 'ZONO User';
    const otpRes = await createAndSendOtpChallenge({
      purpose: 'email_change',
      email: emailCheck.normalized,
      recipientName: displayName,
      userId: user.id,
      phone: user.user_metadata?.phone || null,
      ipAddress: ip,
    });

    if (!otpRes.ok) {
      return NextResponse.json(
        { error: otpRes.error || 'Unable to send verification code.' },
        { status: otpRes.status || 400 }
      );
    }

    return NextResponse.json({
      success: true,
      challengeId: otpRes.challengeId,
      maskedEmail: otpRes.maskedEmail,
      expiresAt: otpRes.expiresAt,
      resendAvailableAt: otpRes.resendAvailableAt,
    });
  } catch (err: any) {
    return NextResponse.json(
      { error: err?.message || 'Failed to start email verification.' },
      { status: 500 }
    );
  }
}
