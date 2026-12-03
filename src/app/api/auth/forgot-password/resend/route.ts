import { NextResponse } from 'next/server';
import { checkRateLimit, getClientIp } from '@/lib/rate-limit';
import { resendOtpForChallenge } from '@/lib/otp-service';

export const dynamic = 'force-dynamic';

export async function POST(request: Request) {
  const ip = getClientIp(request);
  const ipRl = checkRateLimit(`fp_resend:ip:${ip}`, 10, 15 * 60 * 1000);
  if (!ipRl.allowed) {
    return NextResponse.json(
      { error: `Too many requests. Try again in ${ipRl.retryAfterSec}s.` },
      { status: 429 }
    );
  }

  try {
    const body = await request.json().catch(() => ({}));
    const challengeId = String(body.challengeId || '').trim();
    if (!challengeId) {
      return NextResponse.json({ error: 'Verification session is required.' }, { status: 400 });
    }

    const res = await resendOtpForChallenge({
      challengeId,
      expectedPurpose: 'forgot_password',
    });

    if (!res.ok) {
      return NextResponse.json(
        { error: res.error, cooldownSec: res.cooldownSec },
        { status: res.status || 400 }
      );
    }

    return NextResponse.json({
      success: true,
      resendAvailableAt: res.resendAvailableAt,
    });
  } catch (err: any) {
    return NextResponse.json({ error: err?.message || 'Unable to resend code.' }, { status: 500 });
  }
}
