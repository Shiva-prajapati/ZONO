import { NextResponse } from 'next/server';
import { supabaseAdmin } from '@/lib/supabase-admin';
import { requireAuthenticatedUser } from '@/lib/api-auth';
import {
  broadcastAdminSync,
  pushAdminAlert,
  recordAdminAuditLog,
  recordDeletedAccount,
} from '@/lib/admin-store';
import { cleanupUserUniverseOnDelete } from '@/lib/universe-store';

export const dynamic = 'force-dynamic';

export async function POST(request: Request) {
  const { user, errorResponse } = await requireAuthenticatedUser(request);
  if (errorResponse) return errorResponse;

  try {
    const { data: profile } = await supabaseAdmin
      .from('profiles')
      .select('username, display_name, phone')
      .eq('id', user.id)
      .maybeSingle();

    await cleanupUserUniverseOnDelete(user.id);

    await Promise.all([
      supabaseAdmin.from('push_subscriptions').delete().eq('user_id', user.id),
      supabaseAdmin.from('moments').delete().eq('user_id', user.id),
      supabaseAdmin.from('user_settings').delete().eq('user_id', user.id),
      supabaseAdmin.from('user_blocks').delete().or(`blocker_id.eq.${user.id},blocked_id.eq.${user.id}`),
    ]);

    await supabaseAdmin.from('profiles').delete().eq('id', user.id);

    const { error } = await supabaseAdmin.auth.admin.deleteUser(user.id);
    if (error) {
      return NextResponse.json({ error: error.message }, { status: 500 });
    }

    await Promise.all([
      recordDeletedAccount({
        originalUserId: user.id,
        username: profile?.username || user.user_metadata?.username || `u_${user.id.slice(0, 8)}`,
        displayName: profile?.display_name || user.user_metadata?.display_name || 'ZONO User',
        phone: profile?.phone || user.user_metadata?.phone || null,
        deletedBy: user.id,
        actionType: 'user_self_delete',
        reason: 'Account permanently deleted by user',
      }),
      recordAdminAuditLog({
        adminId: null,
        action: 'USER_SELF_DELETE',
        targetUserId: user.id,
        targetLabel: `${profile?.display_name || 'ZONO User'} (@${profile?.username || user.id.slice(0, 8)})`,
        details: { actionType: 'user_self_delete' },
      }),
      pushAdminAlert({
        type: 'info',
        title: 'User Self-Deleted Account',
        message: `${profile?.display_name || 'A user'} permanently deleted their account.`,
      }),
      broadcastAdminSync('user_deleted', { deletedUserId: user.id }),
    ]);

    return NextResponse.json({ success: true });
  } catch (err: any) {
    return NextResponse.json({ error: err.message || 'Account deletion failed' }, { status: 500 });
  }
}
