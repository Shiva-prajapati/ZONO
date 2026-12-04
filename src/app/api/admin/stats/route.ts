import { NextResponse } from 'next/server';
import { requireSuperAdmin } from '@/lib/admin-auth';
import { computeAdminDashboardStats } from '@/lib/admin-users';
import { listAdminAlerts } from '@/lib/admin-store';

export const dynamic = 'force-dynamic';

export async function GET(request: Request) {
  const { errorResponse } = await requireSuperAdmin(request, {
    bucketName: 'admin_stats',
    maxPerMinute: 120,
  });
  if (errorResponse) return errorResponse;

  try {
    const [stats, alerts] = await Promise.all([
      computeAdminDashboardStats(),
      listAdminAlerts(15),
    ]);

    return NextResponse.json(
      {
        stats,
        unreadAlertsCount: alerts.filter((a) => !a.read).length,
      },
      { headers: { 'Cache-Control': 'no-store, no-cache, must-revalidate' } }
    );
  } catch (err: any) {
    return NextResponse.json({ error: err?.message || 'Failed to load stats' }, { status: 500 });
  }
}
