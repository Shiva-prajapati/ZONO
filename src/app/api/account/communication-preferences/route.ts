import { NextResponse } from 'next/server';
import { requireAuthenticatedUser } from '@/lib/api-auth';
import { supabaseAdmin } from '@/lib/supabase-admin';
import { addEmailSuppression, listSuppressionRecords } from '@/lib/communication-store';

export const dynamic = 'force-dynamic';

export async function GET(request: Request) {
  const { user, errorResponse } = await requireAuthenticatedUser(request);
  if (errorResponse) return errorResponse;

  const appMeta = (user.app_metadata || {}) as Record<string, any>;
  const announcements = appMeta.comm_prefs?.announcements !== false;
  return NextResponse.json({ announcements });
}

export async function PATCH(request: Request) {
  const { user, errorResponse } = await requireAuthenticatedUser(request);
  if (errorResponse) return errorResponse;

  const body = await request.json().catch(() => ({}));
  const announcements = Boolean(body.announcements);
  const appMeta = (user.app_metadata || {}) as Record<string, any>;

  await supabaseAdmin.auth.admin.updateUserById(user.id, {
    app_metadata: {
      ...appMeta,
      comm_prefs: {
        ...(appMeta.comm_prefs || {}),
        announcements,
        updated_at: new Date().toISOString(),
      },
    },
  });

  // Also keep suppression vault in sync cleanly if re-opting in
  const verifiedEmail = String(appMeta.verified_email || '').trim().toLowerCase();
  if (verifiedEmail && !announcements) {
    await addEmailSuppression(verifiedEmail, 'unsubscribed');
  } else if (verifiedEmail && announcements) {
    const list = await listSuppressionRecords();
    const match = list.find((r) => r.email === verifiedEmail && r.reason === 'unsubscribed');
    if (match) {
      // Remove unsubscribed marker only on explicit authenticated opt-in (keep hard_bounce/spam)
      const bodyBuf = Buffer.from(
        JSON.stringify(list.filter((r) => !(r.email === verifiedEmail && r.reason === 'unsubscribed'))),
        'utf8'
      );
      await supabaseAdmin.storage
        .from('zono-admin-private')
        .upload('email-suppressions.json', bodyBuf, { contentType: 'application/json', upsert: true, cacheControl: '0' })
        .catch(() => null);
    }
  }

  return NextResponse.json({ success: true, announcements });
}
