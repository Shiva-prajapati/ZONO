import { NextResponse } from 'next/server';
import { checkRateLimit, getClientIp } from '@/lib/rate-limit';
import { validateUserPassword } from '@/lib/email-validation';
import { validateEmailServerStrict } from '@/lib/email-validation-server';
import {
  checkAccountDuplicates,
  createAndSendOtpChallenge,
  encryptPendingSecret,
} from '@/lib/otp-service';

export const dynamic = 'force-dynamic';

export async function POST(request: Request) {
  const ip = getClientIp(request);
  const ipRl = checkRateLimit(`reg_otp_start:ip:${ip}`, 15, 15 * 60 * 1000);
  if (!ipRl.allowed) {
    return NextResponse.json(
      { error: `Too many registration attempts. Please try again in ${ipRl.retryAfterSec}s.` },
      { status: 429, headers: { 'Retry-After': String(ipRl.retryAfterSec) } }
    );
  }

  try {
    const body = await request.json().catch(() => ({}));
    const fullName = String(body.fullName || '').trim().replace(/\s+/g, ' ');
    const cleanDigits = String(body.phoneDigits || '').replace(/\D/g, '').slice(-10);
    const rawEmail = String(body.email || '');
    const password = String(body.password || '');

    if (fullName.length < 2 || fullName.length > 80) {
      return NextResponse.json(
        { error: 'Please enter your full name (2 to 80 characters).' },
        { status: 400 }
      );
    }

    if (cleanDigits.length !== 10) {
      return NextResponse.json(
        { error: 'Please enter a valid 10-digit mobile number.' },
        { status: 400 }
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

    const passErr = validateUserPassword(password);
    if (passErr) {
      return NextResponse.json({ error: passErr }, { status: 400 });
    }

    const targetRl = checkRateLimit(
      `reg_otp_start:target:${cleanDigits}:${emailCheck.normalized}`,
      6,
      15 * 60 * 1000
    );
    if (!targetRl.allowed) {
      return NextResponse.json(
        { error: `Too many verification requests. Please wait ${targetRl.retryAfterSec}s.` },
        { status: 429 }
      );
    }

    const { emailTaken, phoneTaken } = await checkAccountDuplicates({
      email: emailCheck.normalized,
      phoneDigits: cleanDigits,
    });

    if (phoneTaken) {
      return NextResponse.json(
        { error: 'An account with this mobile number already exists. Please log in instead.' },
        { status: 400 }
      );
    }

    if (emailTaken) {
      return NextResponse.json(
        { error: 'This email address is already registered to another ZONO account.' },
        { status: 400 }
      );
    }

    const normalizedPhone = `+91${cleanDigits}`;
    const otpRes = await createAndSendOtpChallenge({
      purpose: 'register',
      email: emailCheck.normalized,
      recipientName: fullName,
      phone: normalizedPhone,
      pendingPayload: {
        fullName,
        phoneDigits: cleanDigits,
        normalizedPhone,
        email: emailCheck.normalized,
        encryptedPassword: encryptPendingSecret(password),
      },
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
      { error: err?.message || 'Could not start registration.' },
      { status: 500 }
    );
  }
}
