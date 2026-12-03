import { NextResponse } from 'next/server';
import { checkRateLimit, getClientIp } from '@/lib/rate-limit';
import { verifyAndConsumeOtp } from '@/lib/otp-service';

export const dynamic = 'force-dynamic';

export async function POST(request: Request) {
  const ip = getClientIp(request);
  const ipRl = checkRateLimit(`fp_verify:ip:${ip}`, 20, 15 * 60 * 1000);
  if (!ipRl.allowed) {
    return NextResponse.json(
      { error: `Too many attempts. Try again in ${ipRl.retryAfterSec}s.` },
      { status: 429 }
    );
  }

  try {
    const body = await request.json().catch(() => ({}));
    const challengeId = String(body.challengeId || '').trim();
    const otp = String(body.otp || '');

    if (!challengeId) {
      return NextResponse.json({ error: 'Invalid verification session.' }, { status: 400 });
    }

    const res = await verifyAndConsumeOtp({
      challengeId,
      expectedPurpose: 'forgot_password',
      otp,
      issueResetToken: true,
    });

    if (!res.ok || !res.resetToken) {
      return NextResponse.json(
        { error: res.error || 'Verification failed.' },
        { status: res.status || 400 }
      );
    }

    return NextResponse.json({
      verified: true,
      resetToken: res.resetToken,
    });
  } catch (err: any) {
    return NextResponse.json({ error: err?.message || 'Verification failed.' }, { status: 500 });
  }
}
