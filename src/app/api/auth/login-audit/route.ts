import { NextResponse } from 'next/server';
import { supabaseAdmin } from '@/lib/supabase-admin';
import { isSuperAdminUser } from '@/lib/admin-auth';
import { checkRateLimit, getClientIp } from '@/lib/rate-limit';
import { pushAdminAlert, recordAdminAuditLog } from '@/lib/admin-store';

export const dynamic = 'force-dynamic';

/**
 * Silently audits failed sign-in attempts without disclosing to the client
 * whether any phone number holds elevated privileges.
 */
export async function POST(request: Request) {
  const ip = getClientIp(request);
  const rl = checkRateLimit(`login_audit:${ip}`, 30, 60 * 1000);
  if (!rl.allowed) {
    return NextResponse.json({ ok: true });
  }

  try {
    const body = await request.json().catch(() => ({}));
    const digits = String(body.phoneDigits || '').replace(/[^0-9]/g, '').slice(-10);
    if (digits.length === 10) {
      const targetEmail = `phone_${digits}@zono.internal`;
      const { data } = await supabaseAdmin.auth.admin.listUsers({ page: 1, perPage: 1000 });
      const matched = (data?.users || []).find((u) => u.email === targetEmail);
      if (matched && isSuperAdminUser(matched)) {
        await Promise.all([
          recordAdminAuditLog({
            adminId: matched.id,
            action: 'FAILED_ADMIN_LOGIN',
            targetUserId: matched.id,
            targetLabel: 'Super Admin Account',
            details: { reason: 'Invalid password attempt' },
            ipAddress: ip,
          }),
          pushAdminAlert({
            type: 'security',
            title: 'Failed Admin Sign-In Attempt',
            message: `Incorrect password entered for administrator login from IP ${ip}.`,
          }),
        ]);
      }
    }
  } catch {
    // Always return uniform non-leaky response
  }

  return NextResponse.json({ ok: true });
}
