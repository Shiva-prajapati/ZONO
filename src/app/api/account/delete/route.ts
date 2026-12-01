import { NextResponse } from 'next/server';
import { supabaseAdmin } from '@/lib/supabase-admin';
import { requireAuthenticatedUser } from '@/lib/api-auth';

export const dynamic = 'force-dynamic';

export async function POST(request: Request) {
  const { user, errorResponse } = await requireAuthenticatedUser(request);
  if (errorResponse) return errorResponse;

  try {
    // 1. Delete user's push subscriptions
    await supabaseAdmin.from('push_subscriptions').delete().eq('user_id', user.id);

    // 2. Delete user's couple data, moments, blocks, settings, profile (cascades messages/conversations)
    await supabaseAdmin.from('moments').delete().eq('user_id', user.id);
    await supabaseAdmin.from('profiles').delete().eq('id', user.id);

    // 3. Delete auth user permanently (invalidates all sessions & tokens)
    const { error } = await supabaseAdmin.auth.admin.deleteUser(user.id);
    if (error) {
      return NextResponse.json({ error: error.message }, { status: 500 });
    }

    return NextResponse.json({ success: true });
  } catch (err: any) {
    return NextResponse.json({ error: err.message || 'Account deletion failed' }, { status: 500 });
  }
}
