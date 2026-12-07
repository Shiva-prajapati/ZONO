import { NextResponse } from 'next/server';
import { requireAuthenticatedUser } from '@/lib/api-auth';
import { supabaseAdmin } from '@/lib/supabase-admin';
import { isSuperAdminUser, isUserAccountSuspended } from '@/lib/admin-auth';
import { getClientIp } from '@/lib/rate-limit';
import { recordAdminAuditLog } from '@/lib/admin-store';

export const dynamic = 'force-dynamic';

/**
 * Returns authenticated user role and routing target without ever exposing
 * hidden administrative routes or capabilities to normal users.
 */
export async function GET(request: Request) {
  const { user, errorResponse } = await requireAuthenticatedUser(request);
  if (errorResponse) return errorResponse;

  const isAdmin = isSuperAdminUser(user);
  const suspended = isUserAccountSuspended(user);

  if (suspended) {
    return NextResponse.json(
      { error: 'Your account has been suspended. Please contact support.', isSuspended: true },
      { status: 403 }
    );
  }

  const includeBoot = new URL(request.url).searchParams.get('includeBoot') === '1';
  const appMeta = (user.app_metadata || {}) as Record<string, any>;
  const userMeta = (user.user_metadata || {}) as Record<string, any>;
  const verifiedEmail =
    appMeta.email_verified === true && appMeta.verified_email
      ? String(appMeta.verified_email)
      : null;

  let bootPayload: {
    profile?: any;
    settings?: any;
    blockedUserIds?: string[];
  } = {};

  if (includeBoot && !isAdmin) {
    const [profileRes, settingsRes, blocksRes] = await Promise.all([
      supabaseAdmin.from('profiles').select('*').eq('id', user.id).maybeSingle(),
      supabaseAdmin.from('user_settings').select('*').eq('user_id', user.id).maybeSingle(),
      supabaseAdmin.from('user_blocks').select('blocked_id').eq('blocker_id', user.id),
    ]);
    bootPayload = {
      profile: profileRes.data || null,
      settings: settingsRes.data || null,
      blockedUserIds: (blocksRes.data || []).map((b: any) => b.blocked_id),
    };
  }

  return NextResponse.json(
    {
      role: isAdmin ? 'super_admin' : 'user',
      redirectTo: isAdmin ? '/control' : '/dashboard',
      mustChangePassword: isAdmin ? Boolean(appMeta.must_change_password) : false,
      isSuspended: false,
      email: verifiedEmail || userMeta.recovery_email || null,
      emailVerified: Boolean(verifiedEmail),
      emailPromptDismissed: Boolean(appMeta.pending_email_prompt_dismissed),
      ...bootPayload,
    },
    { headers: { 'Cache-Control': 'no-store' } }
  );
}

export async function POST(request: Request) {
  const { user, errorResponse } = await requireAuthenticatedUser(request);
  if (errorResponse) return errorResponse;

  const isAdmin = isSuperAdminUser(user);
  const ip = getClientIp(request);

  if (isAdmin) {
    await recordAdminAuditLog({
      adminId: user.id,
      action: 'ADMIN_LOGIN',
      targetUserId: user.id,
      targetLabel: 'Super Admin Session',
      details: { method: 'password' },
      ipAddress: ip,
    });
  }

  const includeBoot = new URL(request.url).searchParams.get('includeBoot') === '1';
  const appMeta = (user.app_metadata || {}) as Record<string, any>;
  const userMeta = (user.user_metadata || {}) as Record<string, any>;
  const verifiedEmail =
    appMeta.email_verified === true && appMeta.verified_email
      ? String(appMeta.verified_email)
      : null;

  let bootPayload: {
    profile?: any;
    settings?: any;
    blockedUserIds?: string[];
  } = {};

  if (includeBoot && !isAdmin) {
    const [profileRes, settingsRes, blocksRes] = await Promise.all([
      supabaseAdmin.from('profiles').select('*').eq('id', user.id).maybeSingle(),
      supabaseAdmin.from('user_settings').select('*').eq('user_id', user.id).maybeSingle(),
      supabaseAdmin.from('user_blocks').select('blocked_id').eq('blocker_id', user.id),
    ]);
    bootPayload = {
      profile: profileRes.data || null,
      settings: settingsRes.data || null,
      blockedUserIds: (blocksRes.data || []).map((b: any) => b.blocked_id),
    };
  }

  return NextResponse.json(
    {
      role: isAdmin ? 'super_admin' : 'user',
      redirectTo: isAdmin ? '/control' : '/dashboard',
      mustChangePassword: isAdmin ? Boolean(appMeta.must_change_password) : false,
      isSuspended: false,
      email: verifiedEmail || userMeta.recovery_email || null,
      emailVerified: Boolean(verifiedEmail),
      emailPromptDismissed: Boolean(appMeta.pending_email_prompt_dismissed),
      ...bootPayload,
    },
    { headers: { 'Cache-Control': 'no-store' } }
  );
}
