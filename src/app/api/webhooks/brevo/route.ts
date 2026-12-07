import crypto from 'node:crypto';
import { NextResponse } from 'next/server';
import { recordBrevoWebhookEvents } from '@/lib/communication-store';

export const dynamic = 'force-dynamic';

export async function POST(request: Request) {
  const expectedSecret = process.env.BREVO_WEBHOOK_SECRET?.trim();
  if (!expectedSecret) {
    return NextResponse.json({ error: 'Webhook secret not configured' }, { status: 503 });
  }

  const provided =
    request.headers.get('x-zono-webhook-secret') ||
    request.headers.get('authorization')?.replace(/^Bearer\s+/i, '') ||
    new URL(request.url).searchParams.get('token') ||
    '';

  const bufA = Buffer.from(provided, 'utf8');
  const bufB = Buffer.from(expectedSecret, 'utf8');
  if (bufA.length !== bufB.length || !crypto.timingSafeEqual(bufA, bufB)) {
    return NextResponse.json({ error: 'Unauthorized webhook' }, { status: 401 });
  }

  try {
    const body = await request.json().catch(() => null);
    const events = Array.isArray(body) ? body : body ? [body] : [];
    const processed = await recordBrevoWebhookEvents(events);
    return NextResponse.json({ success: true, processed });
  } catch (err: any) {
    return NextResponse.json({ error: err?.message || 'Webhook error' }, { status: 400 });
  }
}
