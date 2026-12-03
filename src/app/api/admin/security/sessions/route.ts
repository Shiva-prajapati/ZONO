import { NextResponse } from 'next/server';
import { supabaseAdmin } from '@/lib/supabase-admin';
import { requireSuperAdmin } from '@/lib/admin-auth';
import { pushAdminAlert, recordAdminAuditLog } from '@/lib/admin-store';

export const dynamic = 'force-dynamic';

export async function POST(request: Request) {
  const { user: adminUser, ip, errorResponse } = await requireSuperAdmin(request, {
    bucketName: 'admin_sessions_revoke',
    maxPerMinute: 12,
  });
  if (errorResponse) return errorResponse;

  const nowMs = Date.now();
  const { error } = await supabaseAdmin.auth.admin.updateUserById(adminUser.id, {
    app_metadata: {
      ...(adminUser.app_metadata || {}),
      force_logout_after: nowMs,
      last_force_logout_at: new Date(nowMs).toISOString(),
    },
  });

  if (error) {
    return NextResponse.json({ error: error.message }, { status: 500 });
  }

  await Promise.all([
    recordAdminAuditLog({
      adminId: adminUser.id,
      action: 'ADMIN_SESSIONS_REVOKED',
      targetUserId: adminUser.id,
      targetLabel: 'All Admin Sessions',
      details: { revokedBeforeMs: nowMs },
      ipAddress: ip,
    }),
    pushAdminAlert({
      type: 'security',
      title: 'All Active Admin Sessions Revoked',
      message: 'Previous administrator sessions have been terminated.',
    }),
  ]);

  return NextResponse.json({ success: true, revokedAt: new Date(nowMs).toISOString() });
}
