import { NextResponse } from 'next/server';
import { requireSuperAdmin } from '@/lib/admin-auth';
import { listDeletedAccounts } from '@/lib/admin-store';

export const dynamic = 'force-dynamic';

export async function GET(request: Request) {
  const { errorResponse } = await requireSuperAdmin(request, {
    bucketName: 'admin_deleted_history',
    maxPerMinute: 120,
  });
  if (errorResponse) return errorResponse;

  const { searchParams } = new URL(request.url);
  const limit = Math.min(300, Math.max(20, Number(searchParams.get('limit') || 150) || 150));

  const data = await listDeletedAccounts(limit);
  return NextResponse.json(data, {
    headers: { 'Cache-Control': 'no-store, no-cache, must-revalidate' },
  });
}
