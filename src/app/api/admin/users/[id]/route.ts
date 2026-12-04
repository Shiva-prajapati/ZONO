import { NextResponse } from 'next/server';
import { supabaseAdmin } from '@/lib/supabase-admin';
import {
  isSuperAdminUser,
  requireSuperAdmin,
  verifyAdminPasswordStepUp,
} from '@/lib/admin-auth';
import { getManagedUserById } from '@/lib/admin-users';
import {
  broadcastAdminSync,
  pushAdminAlert,
  recordAdminAuditLog,
  recordDeletedAccount,
} from '@/lib/admin-store';
import { cleanupUserUniverseOnDelete } from '@/lib/universe-store';

export const dynamic = 'force-dynamic';

async function removeUserStorageFolder(bucket: string, prefix: string): Promise<void> {
  try {
    const { data: items, error } = await supabaseAdmin.storage
      .from(bucket)
      .list(prefix, { limit: 200 });
    if (error || !Array.isArray(items) || items.length === 0) return;

    const files = items
      .filter((item) => item.name && item.id)
      .map((item) => `${prefix}/${item.name}`);

    if (files.length > 0) {
      await supabaseAdmin.storage.from(bucket).remove(files);
    }
  } catch {
    // Non-fatal storage cleanup
  }
}

export async function GET(
  request: Request,
  { params }: { params: { id: string } }
) {
  const { errorResponse } = await requireSuperAdmin(request, {
    bucketName: 'admin_user_view',
    maxPerMinute: 120,
  });
  if (errorResponse) return errorResponse;

  const targetId = params.id;
  if (!targetId) {
    return NextResponse.json({ error: 'User ID is required' }, { status: 400 });
  }

  const { account, authUser } = await getManagedUserById(targetId);
  if (!account || !authUser) {
    return NextResponse.json({ error: 'User account not found' }, { status: 404 });
  }
  if (isSuperAdminUser(authUser)) {
    return NextResponse.json({ error: 'Protected administrator account' }, { status: 403 });
  }

  return NextResponse.json({ user: account });
}

export async function DELETE(
  request: Request,
  { params }: { params: { id: string } }
) {
  const { user: adminUser, ip, errorResponse } = await requireSuperAdmin(request, {
    bucketName: 'admin_user_delete',
    maxPerMinute: 20,
  });
  if (errorResponse) return errorResponse;

  const targetId = params.id;
  if (!targetId) {
    return NextResponse.json({ error: 'User ID is required' }, { status: 400 });
  }

  if (targetId === adminUser.id) {
    return NextResponse.json(
      { error: 'Self-deletion of your active administrator account is prohibited.' },
      { status: 400 }
    );
  }

  const body = await request.json().catch(() => ({}));
  const password = String(body.password || '');
  const reason = String(body.reason || '').trim().slice(0, 200) || 'Permanent removal by Super Admin';

  // Step-up password verification required before irreversible deletion
  const stepUp = await verifyAdminPasswordStepUp(adminUser.email, password, ip);
  if (!stepUp.ok) {
    await recordAdminAuditLog({
      adminId: adminUser.id,
      action: 'DELETE_USER_AUTH_FAILED',
      targetUserId: targetId,
      details: { reason: stepUp.error },
      ipAddress: ip,
    });
    return NextResponse.json({ error: stepUp.error }, { status: stepUp.status || 403 });
  }

  const { account, authUser } = await getManagedUserById(targetId);
  if (!account || !authUser) {
    return NextResponse.json({ error: 'User account not found' }, { status: 404 });
  }

  if (isSuperAdminUser(authUser)) {
    return NextResponse.json(
      { error: 'Cannot delete a Super Admin account.' },
      { status: 403 }
    );
  }

  try {
    // Immediately kick any active live client session off the app
    await supabaseAdmin
      .channel(`user_${targetId}`)
      .httpSend('session_revoked', {
        reason: 'account_deleted',
        message: 'Your account has been permanently removed by an administrator.',
      })
      .catch(() => null);

    // Clean owned storage folders quietly without inspecting media payloads
    await Promise.all([
      removeUserStorageFolder('avatars', `user_${targetId}`),
      removeUserStorageFolder('avatars', targetId),
      removeUserStorageFolder('moments', `user_${targetId}`),
      removeUserStorageFolder('chat-attachments', `user_${targetId}`),
    ]);

    // Safely unlink/archive partner data without exposing private data to admin or erasing surviving partner's own records
    await cleanupUserUniverseOnDelete(targetId);

    // Remove account records cleanly in order
    await Promise.all([
      supabaseAdmin.from('push_subscriptions').delete().eq('user_id', targetId),
      supabaseAdmin.from('moments').delete().eq('user_id', targetId),
      supabaseAdmin.from('user_settings').delete().eq('user_id', targetId),
      supabaseAdmin.from('user_blocks').delete().or(`blocker_id.eq.${targetId},blocked_id.eq.${targetId}`),
    ]);

    await supabaseAdmin.from('profiles').delete().eq('id', targetId);

    const { error: deleteErr } = await supabaseAdmin.auth.admin.deleteUser(targetId);
    if (deleteErr) {
      return NextResponse.json({ error: deleteErr.message }, { status: 500 });
    }

    await Promise.all([
      recordDeletedAccount({
        originalUserId: targetId,
        username: account.username,
        displayName: account.display_name,
        phone: account.phone,
        deletedBy: adminUser.id,
        actionType: 'admin_permanent_delete',
        reason,
      }),
      recordAdminAuditLog({
        adminId: adminUser.id,
        action: 'DELETE_USER',
        targetUserId: targetId,
        targetLabel: `${account.display_name} (@${account.username})`,
        details: { phone: account.phone, reason },
        ipAddress: ip,
      }),
      pushAdminAlert({
        type: 'danger',
        title: 'Account Permanently Deleted',
        message: `${account.display_name} (@${account.username}) was permanently removed.`,
      }),
      broadcastAdminSync('user_deleted', { deletedUserId: targetId }),
    ]);

    return NextResponse.json({
      success: true,
      deletedUserId: targetId,
      username: account.username,
    });
  } catch (err: any) {
    return NextResponse.json(
      { error: err?.message || 'Failed to delete user account' },
      { status: 500 }
    );
  }
}
