import { NextResponse } from 'next/server';
import { requireSuperAdmin } from '@/lib/admin-auth';
import { createAndStartCampaign, RecipientTargetSegment } from '@/lib/communication-store';
import { recordAdminAuditLog } from '@/lib/admin-store';

export const dynamic = 'force-dynamic';

export async function POST(request: Request) {
  const { user: adminUser, ip, errorResponse } = await requireSuperAdmin(request, {
    bucketName: 'admin_comm_send',
    maxPerMinute: 25,
  });
  if (errorResponse) return errorResponse;

  try {
    const body = await request.json().catch(() => ({}));
    if (body.channel && !['email', 'notification'].includes(body.channel)) {
      return NextResponse.json({ error: 'Unsupported communication channel.' }, { status: 400 });
    }
    const channel: 'email' | 'notification' =
      body.channel === 'notification' ? 'notification' : 'email';
    const targetSegment = [
      'all_verified',
      'opted_in_announcements',
      'unverified_reminders',
      'push_eligible',
      'selected',
    ].includes(body.targetSegment)
      ? (body.targetSegment as RecipientTargetSegment)
      : 'selected';

    if (!body.confirmed) {
      return NextResponse.json(
        { error: 'Explicit confirmation of channel, recipient count, and preview is required.' },
        { status: 400 }
      );
    }

    const res = await createAndStartCampaign({
      adminId: adminUser.id,
      channel,
      category: String(body.category || 'general'),
      targetSegment,
      selectedUserIds: Array.isArray(body.selectedUserIds)
        ? body.selectedUserIds.map((id: any) => String(id))
        : [],
      subject: String(body.subject || ''),
      bodyHtml: String(body.bodyHtml || ''),
      ctaText: String(body.ctaText || ''),
      ctaUrl: String(body.ctaUrl || ''),
      isPromotional: Boolean(body.isPromotional),
      notificationChannels: body.notificationChannels,
    });

    if (!res.ok || !res.campaign) {
      return NextResponse.json({ error: res.error || 'Could not start campaign.' }, { status: res.status || 400 });
    }

    await recordAdminAuditLog({
      adminId: adminUser.id,
      action: `ADMIN_CAMPAIGN_${channel.toUpperCase()}`,
      targetLabel: `${res.campaign.totalRecipients} recipients`,
      details: {
        campaignId: res.campaign.id,
        channel,
        targetSegment,
        subject: res.campaign.subject,
        totalRecipients: res.campaign.totalRecipients,
      },
      ipAddress: ip,
    });

    return NextResponse.json({ success: true, campaign: res.campaign });
  } catch (err: any) {
    return NextResponse.json({ error: err?.message || 'Campaign dispatch error' }, { status: 500 });
  }
}
