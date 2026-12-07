import { NextResponse } from 'next/server';
import { requireSuperAdmin } from '@/lib/admin-auth';
import { processCampaignBatch } from '@/lib/communication-store';

export const dynamic = 'force-dynamic';

export async function POST(
  request: Request,
  { params }: { params: { id: string } }
) {
  const { errorResponse } = await requireSuperAdmin(request, {
    bucketName: 'admin_comm_process',
    maxPerMinute: 90,
  });
  if (errorResponse) return errorResponse;

  try {
    const id = params.id;
    const updated = await processCampaignBatch(id, 12);
    if (!updated) {
      return NextResponse.json({ error: 'Campaign not found.' }, { status: 404 });
    }
    return NextResponse.json({ success: true, campaign: updated });
  } catch (err: any) {
    return NextResponse.json({ error: err?.message || 'Failed processing campaign batch' }, { status: 500 });
  }
}
