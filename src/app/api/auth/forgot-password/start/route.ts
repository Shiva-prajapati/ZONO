import crypto from 'node:crypto';
import { NextResponse } from 'next/server';
import { supabaseAdmin } from '@/lib/supabase-admin';
import { checkRateLimit, getClientIp } from '@/lib/rate-limit';
import { isSuperAdminUser } from '@/lib/admin-auth';
import { pushAdminAlert, recordAdminAuditLog } from '@/lib/admin-store';
import { createAndSendOtpChallenge } from '@/lib/otp-service';
import { normalizeEmailInput } from '@/lib/email-validation';

export const dynamic = 'force-dynamic';

const GENERIC_MESSAGE =
  'If an account with this mobile number has a verified email address on ZONO, a 6-digit reset code has been sent.';

export async function POST(request: Request) {
  const ip = getClientIp(request);
  const ipRl = checkRateLimit(`fp_start:ip:${ip}`, 12, 15 * 60 * 1000);
  if (!ipRl.allowed) {
    return NextResponse.json(
      { error: `Too many password reset requests. Please try again in ${ipRl.retryAfterSec}s.` },
      { status: 429, headers: { 'Retry-After': String(ipRl.retryAfterSec) } }
    );
  }

  try {
    const body = await request.json().catch(() => ({}));
    const cleanDigits = String(body.phoneDigits || '').replace(/\D/g, '').slice(-10);

    if (cleanDigits.length !== 10) {
      return NextResponse.json(
        { error: 'Please enter a valid 10-digit registered mobile number.' },
        { status: 400 }
      );
    }

    const phoneRl = checkRateLimit(`fp_start:phone:${cleanDigits}`, 5, 15 * 60 * 1000);
    if (!phoneRl.allowed) {
      return NextResponse.json(
        { error: `Too many requests for this number. Wait ${phoneRl.retryAfterSec}s.` },
        { status: 429 }
      );
    }

    const internalEmail = `phone_${cleanDigits}@zono.internal`;
    const { data: usersList } = await supabaseAdmin.auth.admin.listUsers({ page: 1, perPage: 1000 });
    const targetUser = (usersList?.users || []).find((u) => u.email === internalEmail);

    const dummyChallengeId = crypto.randomUUID();
    const dummyResendAt = new Date(Date.now() + 60_000).toISOString();

    if (!targetUser) {
      return NextResponse.json({
        ok: true,
        challengeId: dummyChallengeId,
        resendAvailableAt: dummyResendAt,
        message: GENERIC_MESSAGE,
      });
    }

    // Protect Super Admin against ordinary email OTP password recovery
    if (isSuperAdminUser(targetUser)) {
      await Promise.all([
        recordAdminAuditLog({
          adminId: targetUser.id,
          action: 'SUPER_ADMIN_RECOVERY_BLOCKED',
          targetUserId: targetUser.id,
          targetLabel: 'Super Admin Password Recovery Blocked',
          details: { reason: 'Standard email OTP recovery is prohibited for Super Admin.' },
          ipAddress: ip,
        }),
        pushAdminAlert({
          type: 'security',
          title: 'Admin Password Reset Blocked',
          message: `An ordinary email OTP reset attempt targeting Super Admin was blocked from IP ${ip}.`,
        }),
      ]);
      return NextResponse.json({
        ok: true,
        challengeId: dummyChallengeId,
        resendAvailableAt: dummyResendAt,
        message: GENERIC_MESSAGE,
      });
    }

    const appMeta = targetUser.app_metadata || {};
    const verifiedEmail =
      appMeta.email_verified === true && appMeta.verified_email
        ? normalizeEmailInput(String(appMeta.verified_email))
        : '';

    // Never allow recovery on unverified accounts or newly typed arbitrary emails
    if (!verifiedEmail) {
      return NextResponse.json({
        ok: true,
        challengeId: dummyChallengeId,
        resendAvailableAt: dummyResendAt,
        message: GENERIC_MESSAGE,
      });
    }

    const displayName = targetUser.user_metadata?.display_name || 'ZONO User';
    const otpRes = await createAndSendOtpChallenge({
      purpose: 'forgot_password',
      email: verifiedEmail,
      recipientName: displayName,
      userId: targetUser.id,
      phone: `+91${cleanDigits}`,
      ipAddress: ip,
    });

    if (!otpRes.ok) {
      return NextResponse.json(
        { error: otpRes.error || 'Unable to send reset code right now.' },
        { status: otpRes.status || 502 }
      );
    }

    return NextResponse.json({
      ok: true,
      challengeId: otpRes.challengeId,
      resendAvailableAt: otpRes.resendAvailableAt,
      message: GENERIC_MESSAGE,
    });
  } catch (err: any) {
    return NextResponse.json(
      { error: err?.message || 'Failed to initiate password recovery.' },
      { status: 500 }
    );
  }
}
