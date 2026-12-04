import { NextResponse } from 'next/server';
import { requireSuperAdmin } from '@/lib/admin-auth';
import {
  computeAdminDashboardStats,
  listManagedUserAccounts,
  rankAndFilterManagedAccounts,
} from '@/lib/admin-users';

export const dynamic = 'force-dynamic';

export async function GET(request: Request) {
  const { errorResponse } = await requireSuperAdmin(request, {
    bucketName: 'admin_users_list',
    maxPerMinute: 180,
  });
  if (errorResponse) return errorResponse;

  try {
    const { searchParams } = new URL(request.url);
    const query = searchParams.get('q') || '';
    const filter = searchParams.get('filter') || 'all';
    const sort = searchParams.get('sort') || 'newest';
    const page = Math.max(1, Number(searchParams.get('page') || 1) || 1);
    const pageSize = Math.min(50, Math.max(5, Number(searchParams.get('pageSize') || 10) || 10));

    const allAccounts = await listManagedUserAccounts();
    const [stats, matched] = await Promise.all([
      computeAdminDashboardStats(allAccounts),
      Promise.resolve(
        rankAndFilterManagedAccounts(allAccounts, { query, filter, sort })
      ),
    ]);

    const total = matched.length;
    const totalPages = Math.max(1, Math.ceil(total / pageSize));
    const safePage = Math.min(page, totalPages);
    const startIdx = (safePage - 1) * pageSize;
    const users = matched.slice(startIdx, startIdx + pageSize);

    return NextResponse.json(
      {
        users,
        total,
        page: safePage,
        pageSize,
        totalPages,
        stats,
      },
      { headers: { 'Cache-Control': 'no-store, no-cache, must-revalidate' } }
    );
  } catch (err: any) {
    return NextResponse.json({ error: err?.message || 'Failed to load users' }, { status: 500 });
  }
}
