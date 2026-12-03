import { NextResponse } from 'next/server';
import { supabaseAdmin } from '@/lib/supabase-admin';
import { requireAuthenticatedUser } from '@/lib/api-auth';

export const dynamic = 'force-dynamic';

export async function GET(request: Request) {
  const { user, errorResponse } = await requireAuthenticatedUser(request);
  if (errorResponse) return errorResponse;

  const appMeta = (user.app_metadata || {}) as Record<string, any>;
  const userMeta = (user.user_metadata || {}) as Record<string, any>;

  const verifiedEmail =
    appMeta.email_verified === true && appMeta.verified_email
      ? String(appMeta.verified_email)
      : null;

  return NextResponse.json({
    email: verifiedEmail || userMeta.recovery_email || null,
    emailVerified: Boolean(verifiedEmail),
    emailVerifiedAt: appMeta.email_verified_at || null,
    promptDismissed: Boolean(appMeta.pending_email_prompt_dismissed),
  });
}

export async function POST(request: Request) {
  const { user, errorResponse } = await requireAuthenticatedUser(request);
  if (errorResponse) return errorResponse;

  await supabaseAdmin.auth.admin.updateUserById(user.id, {
    app_metadata: {
      ...(user.app_metadata || {}),
      pending_email_prompt_dismissed: true,
    },
  });

  return NextResponse.json({ success: true });
}
