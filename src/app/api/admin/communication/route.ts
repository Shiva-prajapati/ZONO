import { NextResponse } from 'next/server';
import { requireSuperAdmin } from '@/lib/admin-auth';
import {
  deleteCommunicationDraft,
  getCommunicationOverview,
  RecipientTargetSegment,
  saveCommunicationDraft,
} from '@/lib/communication-store';
import {
  buildRosewoodEmailFrame,
  getZonoSiteUrl,
  sendZonoOfficialCampaignEmail,
} from '@/lib/brevo-email';
import {
  applyTemplateTokens,
  sanitizeEmailHtml,
  validateSafeCtaUrl,
} from '@/lib/email-templates';
import { recordAdminAuditLog } from '@/lib/admin-store';

export const dynamic = 'force-dynamic';

export async function GET(request: Request) {
  const { errorResponse } = await requireSuperAdmin(request, {
    bucketName: 'admin_comm_get',
    maxPerMinute: 120,
  });
  if (errorResponse) return errorResponse;

  try {
    const { searchParams } = new URL(request.url);
    const filter = (searchParams.get('filter') || 'all') as RecipientTargetSegment | 'all';
    const search = searchParams.get('search') || '';
    const overview = await getCommunicationOverview({ filter, search });
    return NextResponse.json(overview, { headers: { 'Cache-Control': 'no-store' } });
  } catch (err: any) {
    return NextResponse.json({ error: err?.message || 'Failed to load Communication Center' }, { status: 500 });
  }
}

export async function POST(request: Request) {
  const { user: adminUser, ip, errorResponse } = await requireSuperAdmin(request, {
    bucketName: 'admin_comm_post',
    maxPerMinute: 60,
  });
  if (errorResponse) return errorResponse;

  try {
    const body = await request.json().catch(() => ({}));
    const action = String(body.action || '').trim();

    if (action === 'preview') {
      const siteUrl = getZonoSiteUrl();
      const subject = applyTemplateTokens(String(body.subject || 'ZONO Announcement'), {
        fullName: body.previewName || 'Priya',
      });
      const bodyHtml = sanitizeEmailHtml(
        applyTemplateTokens(String(body.bodyHtml || ''), { fullName: body.previewName || 'Priya' })
      );
      const ctaUrl = validateSafeCtaUrl(body.ctaUrl, siteUrl) || undefined;
      const html = buildRosewoodEmailFrame({
        heading: subject,
        bodyInnerHtml: bodyHtml,
        ctaText: String(body.ctaText || '').trim() || undefined,
        ctaUrl,
        footerLabel: 'Official ZONO Communication',
        unsubscribeUrl: body.isPromotional ? `${siteUrl}/api/communication/unsubscribe?preview=1` : undefined,
        linkFooterDomain: Boolean(body.isPromotional),
      });
      return NextResponse.json({ html, subject });
    }

    if (action === 'save_draft') {
      const draft = await saveCommunicationDraft({
        id: body.id ? String(body.id) : undefined,
        channel: body.channel === 'notification' ? 'notification' : 'email',
        templateId: body.templateId ? String(body.templateId) : undefined,
        subject: String(body.subject || ''),
        bodyHtml: String(body.bodyHtml || ''),
        ctaText: String(body.ctaText || ''),
        ctaUrl: String(body.ctaUrl || ''),
        isPromotional: Boolean(body.isPromotional),
      });
      return NextResponse.json({ success: true, draft });
    }

    if (action === 'delete_draft' && body.id) {
      await deleteCommunicationDraft(String(body.id));
      return NextResponse.json({ success: true });
    }

    if (action === 'send_test') {
      const testEmail = String(body.testEmail || '').trim().toLowerCase();
      if (!testEmail || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(testEmail)) {
        return NextResponse.json({ error: 'Please provide a valid test email address.' }, { status: 400 });
      }
      const subject = String(body.subject || '').trim();
      const bodyHtml = String(body.bodyHtml || '').trim();
      if (!subject || !bodyHtml) {
        return NextResponse.json({ error: 'Subject and email content are required.' }, { status: 400 });
      }
      const res = await sendZonoOfficialCampaignEmail({
        toEmail: testEmail,
        toName: String(body.previewName || 'Admin Test'),
        subject,
        rawBodyHtml: bodyHtml,
        ctaText: String(body.ctaText || '').trim(),
        ctaUrl: String(body.ctaUrl || '').trim(),
        isPromotional: Boolean(body.isPromotional),
      });
      if (!res.ok) {
        return NextResponse.json(
          { error: res.userMessage || res.error || 'Failed to deliver test email.' },
          { status: res.statusCode || 502 }
        );
      }

      await recordAdminAuditLog({
        adminId: adminUser.id,
        action: 'ADMIN_TEST_EMAIL_SENT',
        targetLabel: testEmail,
        details: { subject, messageId: res.messageId || null },
        ipAddress: ip,
      });

      return NextResponse.json({
        success: true,
        messageId: res.messageId || null,
        status: 'accepted',
      });
    }

    return NextResponse.json({ error: 'Unsupported action' }, { status: 400 });
  } catch (err: any) {
    return NextResponse.json({ error: err?.message || 'Communication action failed' }, { status: 500 });
  }
}
