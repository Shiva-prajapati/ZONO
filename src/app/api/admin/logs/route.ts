import { NextResponse } from 'next/server';
import { requireSuperAdmin } from '@/lib/admin-auth';
import { listAdminAuditLogs } from '@/lib/admin-store';

export const dynamic = 'force-dynamic';

export async function GET(request: Request) {
  const { errorResponse } = await requireSuperAdmin(request, {
    bucketName: 'admin_logs',
    maxPerMinute: 120,
  });
  if (errorResponse) return errorResponse;

  const { searchParams } = new URL(request.url);
  const limit = Math.min(300, Math.max(20, Number(searchParams.get('limit') || 100) || 100));
  const actionFilter = (searchParams.get('action') || '').trim();

  const logs = await listAdminAuditLogs(limit);
  const filtered = actionFilter ? logs.filter((l) => l.action === actionFilter) : logs;

  return NextResponse.json({ logs: filtered });
}
