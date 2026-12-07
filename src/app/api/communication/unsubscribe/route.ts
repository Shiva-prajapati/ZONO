import { NextResponse } from 'next/server';
import { unsubscribeUserPromotionalEmails } from '@/lib/communication-store';

export const dynamic = 'force-dynamic';

function renderUnsubscribeHtml(title: string, message: string, ok: boolean): string {
  return `<!DOCTYPE html>
<html lang="en">
<head>
  <meta charset="utf-8" />
  <meta name="viewport" content="width=device-width, initial-scale=1.0" />
  <title>ZONO — ${title}</title>
  <style>
    body{margin:0;min-height:100vh;display:flex;align-items:center;justify-content:center;padding:24px;font-family:-apple-system,BlinkMacSystemFont,"Segoe UI",Roboto,sans-serif;background:#FDF7F2;color:#30242B;box-sizing:border-box}
    .card{max-width:420px;width:100%;background:#FFFCF9;border:1px solid #EACFC2;border-radius:24px;padding:32px 24px;text-align:center;box-shadow:0 12px 32px rgba(95,45,64,0.1)}
    h1{margin:12px 0 8px;font-size:20px;color:${ok ? '#743B50' : '#B91C1C'}}
    p{margin:0 0 20px;font-size:14px;color:#5A434D;line-height:1.6}
    a{display:inline-block;padding:12px 26px;border-radius:9999px;background:#743B50;color:#FDF7F2;font-weight:700;font-size:13px;text-decoration:none}
  </style>
</head>
<body>
  <div class="card">
    <img src="/icon-v2-192.png" alt="ZONO" width="52" height="52" style="border-radius:14px" />
    <h1>${title}</h1>
    <p>${message}</p>
    <a href="/settings/notifications">Manage Notification Settings</a>
  </div>
</body>
</html>`;
}

export async function GET(request: Request) {
  const { searchParams } = new URL(request.url);
  if (searchParams.get('preview') === '1') {
    return new NextResponse(
      renderUnsubscribeHtml(
        'Unsubscribe Preview',
        'Recipients clicking this link in promotional ZONO emails will opt out of announcement campaigns immediately while continuing to receive essential security and OTP emails.',
        true
      ),
      { status: 200, headers: { 'Content-Type': 'text/html; charset=utf-8' } }
    );
  }

  const token = searchParams.get('token') || '';
  const res = await unsubscribeUserPromotionalEmails(token);
  if (!res.ok) {
    return new NextResponse(
      renderUnsubscribeHtml('Unsubscribe Error', res.error || 'Invalid unsubscribe link.', false),
      { status: 400, headers: { 'Content-Type': 'text/html; charset=utf-8' } }
    );
  }

  return new NextResponse(
    renderUnsubscribeHtml(
      'Unsubscribed Successfully',
      'You have been unsubscribed from ZONO promotional announcements. Essential account security, OTP verification, and password recovery emails remain unaffected.',
      true
    ),
    { status: 200, headers: { 'Content-Type': 'text/html; charset=utf-8' } }
  );
}

export async function POST(request: Request) {
  const { searchParams } = new URL(request.url);
  const token = searchParams.get('token') || '';
  const res = await unsubscribeUserPromotionalEmails(token);
  if (!res.ok) {
    return NextResponse.json({ error: res.error || 'Invalid token' }, { status: 400 });
  }
  return NextResponse.json({ success: true });
}
