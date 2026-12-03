import { NextResponse } from 'next/server';
import { requireSuperAdmin } from '@/lib/admin-auth';
import { listAdminAlerts, markAllAdminAlertsRead } from '@/lib/admin-store';

export const dynamic = 'force-dynamic';

export async function GET(request: Request) {
  const { errorResponse } = await requireSuperAdmin(request, {
    bucketName: 'admin_alerts',
    maxPerMinute: 120,
  });
  if (errorResponse) return errorResponse;

  const alerts = await listAdminAlerts(30);
  return NextResponse.json({
    alerts,
    unreadCount: alerts.filter((a) => !a.read).length,
  });
}

export async function PATCH(request: Request) {
  const { errorResponse } = await requireSuperAdmin(request, {
    bucketName: 'admin_alerts_mark',
    maxPerMinute: 60,
  });
  if (errorResponse) return errorResponse;

  await markAllAdminAlertsRead();
  return NextResponse.json({ success: true });
}
