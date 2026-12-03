import { NextResponse } from 'next/server';
import { supabaseAdmin } from '@/lib/supabase-admin';
import {
  requireSuperAdmin,
  validateStrongPassword,
  verifyAdminPasswordStepUp,
} from '@/lib/admin-auth';
import { pushAdminAlert, recordAdminAuditLog } from '@/lib/admin-store';

export const dynamic = 'force-dynamic';

export async function POST(request: Request) {
  const { user: adminUser, ip, errorResponse } = await requireSuperAdmin(request, {
    bucketName: 'admin_change_password',
    maxPerMinute: 12,
  });
  if (errorResponse) return errorResponse;

  const body = await request.json().catch(() => ({}));
  const currentPassword = String(body.currentPassword || '');
  const newPassword = String(body.newPassword || '');

  const stepUp = await verifyAdminPasswordStepUp(adminUser.email, currentPassword, ip);
  if (!stepUp.ok) {
    return NextResponse.json({ error: stepUp.error }, { status: stepUp.status || 403 });
  }

  const strengthError = validateStrongPassword(newPassword);
  if (strengthError) {
    return NextResponse.json({ error: strengthError }, { status: 400 });
  }

  if (currentPassword === newPassword) {
    return NextResponse.json(
      { error: 'New password must be different from the current password.' },
      { status: 400 }
    );
  }

  const nowIso = new Date().toISOString();
  const { error } = await supabaseAdmin.auth.admin.updateUserById(adminUser.id, {
    password: newPassword,
    app_metadata: {
      ...(adminUser.app_metadata || {}),
      must_change_password: false,
      password_changed_at: nowIso,
    },
  });

  if (error) {
    return NextResponse.json({ error: error.message }, { status: 500 });
  }

  await Promise.all([
    recordAdminAuditLog({
      adminId: adminUser.id,
      action: 'ADMIN_PASSWORD_CHANGED',
      targetUserId: adminUser.id,
      targetLabel: 'Super Admin Password',
      details: { changedAt: nowIso },
      ipAddress: ip,
    }),
    pushAdminAlert({
      type: 'security',
      title: 'Administrator Password Updated',
      message: 'Super Admin credentials were updated successfully.',
    }),
  ]);

  return NextResponse.json({ success: true, mustChangePassword: false });
}
