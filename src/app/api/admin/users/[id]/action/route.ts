import { NextResponse } from 'next/server';
import { supabaseAdmin } from '@/lib/supabase-admin';
import { isSuperAdminUser, requireSuperAdmin } from '@/lib/admin-auth';
import { getManagedUserById } from '@/lib/admin-users';
import { broadcastAdminSync, pushAdminAlert, recordAdminAuditLog } from '@/lib/admin-store';

export const dynamic = 'force-dynamic';

export async function POST(
  request: Request,
  { params }: { params: { id: string } }
) {
  const { user: adminUser, ip, errorResponse } = await requireSuperAdmin(request, {
    bucketName: 'admin_user_action',
    maxPerMinute: 60,
  });
  if (errorResponse) return errorResponse;

  const targetId = params.id;
  if (!targetId) {
    return NextResponse.json({ error: 'User ID is required' }, { status: 400 });
  }

  if (targetId === adminUser.id) {
    return NextResponse.json(
      { error: 'Cannot perform moderation actions on your own administrator account.' },
      { status: 400 }
    );
  }

  const body = await request.json().catch(() => ({}));
  const action = String(body.action || '');
  const reason = String(body.reason || '').trim().slice(0, 240);

  if (!['suspend', 'reactivate', 'force_logout'].includes(action)) {
    return NextResponse.json({ error: 'Invalid moderation action' }, { status: 400 });
  }

  const { account, authUser } = await getManagedUserById(targetId);
  if (!account || !authUser) {
    return NextResponse.json({ error: 'User account not found' }, { status: 404 });
  }
  if (isSuperAdminUser(authUser)) {
    return NextResponse.json({ error: 'Cannot modify a Super Admin account.' }, { status: 403 });
  }

  const nowIso = new Date().toISOString();
  const existingAppMeta = { ...(authUser.app_metadata || {}) };

  try {
    if (action === 'suspend') {
      const suspendReason = reason || 'Suspended by administrator';
      const { error } = await supabaseAdmin.auth.admin.updateUserById(targetId, {
        ban_duration: '876000h',
        app_metadata: {
          ...existingAppMeta,
          suspended: true,
          suspended_at: nowIso,
          suspended_by: adminUser.id,
          suspended_reason: suspendReason,
          force_logout_after: Date.now(),
        },
      });
      if (error) return NextResponse.json({ error: error.message }, { status: 500 });

      await supabaseAdmin
        .from('profiles')
        .update({
          discoverable: false,
          is_online: false,
          updated_at: nowIso,
        })
        .eq('id', targetId);

      await supabaseAdmin
        .from('user_account_flags')
        .upsert({
          user_id: targetId,
          is_suspended: true,
          suspended_at: nowIso,
          suspended_by: adminUser.id,
          suspended_reason: suspendReason,
          updated_at: nowIso,
        })
        .then(() => null, () => null);

      await supabaseAdmin
        .channel(`user_${targetId}`)
        .httpSend('session_revoked', {
          reason: 'suspended',
          message: 'Your account has been suspended by an administrator.',
        })
        .catch(() => null);

      await Promise.all([
        recordAdminAuditLog({
          adminId: adminUser.id,
          action: 'SUSPEND_USER',
          targetUserId: targetId,
          targetLabel: `${account.display_name} (@${account.username})`,
          details: { reason: suspendReason },
          ipAddress: ip,
        }),
        pushAdminAlert({
          type: 'warning',
          title: 'Account Suspended',
          message: `${account.display_name} (@${account.username}) has been suspended.`,
        }),
        broadcastAdminSync('user_updated', { userId: targetId, action: 'suspend' }),
      ]);

      return NextResponse.json({ success: true, status: 'suspended' });
    }

    if (action === 'reactivate') {
      const { error } = await supabaseAdmin.auth.admin.updateUserById(targetId, {
        ban_duration: 'none',
        app_metadata: {
          ...existingAppMeta,
          suspended: false,
          suspended_at: null,
          suspended_by: null,
          suspended_reason: null,
        },
      });
      if (error) return NextResponse.json({ error: error.message }, { status: 500 });

      await supabaseAdmin
        .from('profiles')
        .update({
          discoverable: true,
          updated_at: nowIso,
        })
        .eq('id', targetId);

      await supabaseAdmin
        .from('user_account_flags')
        .upsert({
          user_id: targetId,
          is_suspended: false,
          suspended_at: null,
          suspended_by: null,
          suspended_reason: null,
          updated_at: nowIso,
        })
        .then(() => null, () => null);

      await Promise.all([
        recordAdminAuditLog({
          adminId: adminUser.id,
          action: 'REACTIVATE_USER',
          targetUserId: targetId,
          targetLabel: `${account.display_name} (@${account.username})`,
          details: { note: reason || 'Account reactivated' },
          ipAddress: ip,
        }),
        broadcastAdminSync('user_updated', { userId: targetId, action: 'reactivate' }),
      ]);

      return NextResponse.json({ success: true, status: 'active' });
    }

    // force_logout
    const nowMs = Date.now();
    const { error } = await supabaseAdmin.auth.admin.updateUserById(targetId, {
      app_metadata: {
        ...existingAppMeta,
        force_logout_after: nowMs,
        last_force_logout_at: nowIso,
      },
    });
    if (error) return NextResponse.json({ error: error.message }, { status: 500 });

    await supabaseAdmin
      .from('profiles')
      .update({
        is_online: false,
        last_seen_at: nowIso,
        updated_at: nowIso,
      })
      .eq('id', targetId);

    await supabaseAdmin
      .channel(`user_${targetId}`)
      .httpSend('session_revoked', {
        reason: 'force_logout',
        message: 'You were signed out by an administrator. Please log in again.',
      })
      .catch(() => null);

    await Promise.all([
      recordAdminAuditLog({
        adminId: adminUser.id,
        action: 'FORCE_LOGOUT_USER',
        targetUserId: targetId,
        targetLabel: `${account.display_name} (@${account.username})`,
        details: { reason: reason || 'Admin triggered session termination' },
        ipAddress: ip,
      }),
      broadcastAdminSync('user_updated', { userId: targetId, action: 'force_logout' }),
    ]);

    return NextResponse.json({ success: true, forceLoggedOutAt: nowIso });
  } catch (err: any) {
    return NextResponse.json(
      { error: err?.message || 'Failed to update account status' },
      { status: 500 }
    );
  }
}
