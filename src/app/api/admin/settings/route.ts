import { NextResponse } from 'next/server';
import { requireSuperAdmin } from '@/lib/admin-auth';
import { getAdminPreferences, recordAdminAuditLog, saveAdminPreferences } from '@/lib/admin-store';
import { supabaseAdmin } from '@/lib/supabase-admin';

export const dynamic = 'force-dynamic';

export async function GET(request: Request) {
  const { user: adminUser, errorResponse } = await requireSuperAdmin(request, {
    bucketName: 'admin_settings_get',
    maxPerMinute: 120,
  });
  if (errorResponse) return errorResponse;

  const preferences = await getAdminPreferences(adminUser.id);
  const meta = adminUser.user_metadata || {};
  const appMeta = adminUser.app_metadata || {};

  return NextResponse.json({
    preferences,
    mustChangePassword: Boolean(appMeta.must_change_password),
    account: {
      id: adminUser.id,
      displayName: meta.display_name || 'ZONO Super Admin',
      username: meta.username || 'zono_super_admin',
      phone: meta.phone || '',
      role: 'Super Admin',
      lastSignInAt: adminUser.last_sign_in_at || null,
      passwordChangedAt: appMeta.password_changed_at || null,
      createdAt: adminUser.created_at || null,
      mfaFactors: Array.isArray(adminUser.factors)
        ? adminUser.factors.filter((f: any) => f.status === 'verified').length
        : 0,
    },
  });
}

export async function PATCH(request: Request) {
  const { user: adminUser, ip, errorResponse } = await requireSuperAdmin(request, {
    bucketName: 'admin_settings_patch',
    maxPerMinute: 60,
  });
  if (errorResponse) return errorResponse;

  const body = await request.json().catch(() => ({}));
  const updates: any = {};
  if (body.theme && ['light', 'dark', 'system'].includes(body.theme)) {
    updates.theme = body.theme;
  }
  if (typeof body.auto_lock_minutes === 'number') {
    updates.auto_lock_minutes = body.auto_lock_minutes;
  }
  if (typeof body.compact_sidebar === 'boolean') {
    updates.compact_sidebar = body.compact_sidebar;
  }

  const saved = await saveAdminPreferences(adminUser.id, updates);

  if (typeof body.displayName === 'string' && body.displayName.trim().length >= 2) {
    const cleanName = body.displayName.trim().slice(0, 60);
    await supabaseAdmin.auth.admin.updateUserById(adminUser.id, {
      user_metadata: {
        ...(adminUser.user_metadata || {}),
        display_name: cleanName,
      },
    });
    await supabaseAdmin
      .from('profiles')
      .update({ display_name: cleanName, updated_at: new Date().toISOString() })
      .eq('id', adminUser.id);
  }

  await recordAdminAuditLog({
    adminId: adminUser.id,
    action: 'ADMIN_SETTINGS_UPDATED',
    targetUserId: adminUser.id,
    targetLabel: 'Administrator Settings',
    details: { fields: Object.keys(updates) },
    ipAddress: ip,
  });

  return NextResponse.json({ success: true, preferences: saved });
}
