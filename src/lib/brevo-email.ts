import dns from 'node:dns';
import https from 'node:https';
import { supabaseAdmin } from '@/lib/supabase-admin';
import {
  applyTemplateTokens,
  htmlToPlainText,
  sanitizeEmailHtml,
  validateSafeCtaUrl,
} from '@/lib/email-templates';

try {
  dns.setDefaultResultOrder('ipv4first');
} catch {}

const BREVO_ENDPOINT = 'https://api.brevo.com/v3/smtp/email';
const LOGS_BUCKET = 'zono-admin-private';
const EMAIL_LOGS_OBJECT = 'email-delivery-logs.json';

export type EmailPurpose =
  | 'register'
  | 'forgot_password'
  | 'email_change'
  | 'password_changed'
  | 'email_changed_notice'
  | 'welcome'
  | 'admin_campaign';

export interface BrevoSendResult {
  ok: boolean;
  messageId?: string;
  statusCode: number;
  error?: string;
  userMessage?: string;
}

export interface BrevoEventRecord {
  email: string;
  event: string;
  messageId?: string;
  date?: string;
  reason?: string;
}

export function getZonoSiteUrl(): string {
  const raw =
    process.env.NEXT_PUBLIC_SITE_URL ||
    (process.env.VERCEL_URL ? `https://${process.env.VERCEL_URL}` : 'https://zono-eight.vercel.app');
  return raw.startsWith('http') ? raw.replace(/\/+$/, '') : `https://${raw.replace(/\/+$/, '')}`;
}

export function escapeEmailHtml(str: string): string {
  return String(str || '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}

export function getEmailAuthReadiness() {
  const siteUrl = getZonoSiteUrl();
  const senderEmail = (process.env.BREVO_SENDER_EMAIL?.trim() || 'zonosecurity@gmail.com').toLowerCase();
  const senderName = process.env.BREVO_SENDER_NAME?.trim() || 'ZONO';
  const senderDomain = senderEmail.split('@')[1] || '';
  const isFreeMailbox = ['gmail.com', 'googlemail.com', 'yahoo.com', 'outlook.com', 'hotmail.com'].includes(
    senderDomain
  );
  const bimiSvgUrl = `${siteUrl}/bimi/zono-bimi.svg`;
  const vmcCertUrl = process.env.BIMI_VMC_CERT_URL?.trim() || '';
  const dmarcPolicy = process.env.EMAIL_DMARC_POLICY?.trim() || 'none';
  const spfReady = process.env.EMAIL_SPF_VERIFIED === 'true';
  const dkimReady = process.env.EMAIL_DKIM_VERIFIED === 'true';
  const dmarcEnforced = ['quarantine', 'reject'].includes(dmarcPolicy.toLowerCase());
  const canDisplayGmailAvatar = Boolean(!isFreeMailbox && spfReady && dkimReady && dmarcEnforced && vmcCertUrl);

  return {
    senderName,
    senderEmail,
    senderDomain,
    isFreeMailbox,
    canDisplayGmailAvatar,
    bimiSvgUrl,
    hasBrevoApiKey: Boolean(process.env.BREVO_API_KEY?.trim()),
    hasWebhookSecret: Boolean(process.env.BREVO_WEBHOOK_SECRET?.trim()),
    spfReady: !isFreeMailbox && spfReady,
    dkimReady: !isFreeMailbox && dkimReady,
    dmarcEnforced: !isFreeMailbox && dmarcEnforced,
    hasVmcOrCmc: Boolean(vmcCertUrl),
    recommendedDnsRecords: {
      spf: 'v=spf1 include:spf.brevo.com ~all',
      dmarc: `v=DMARC1; p=quarantine; pct=100; rua=mailto:dmarc@${isFreeMailbox ? 'yourdomain.com' : senderDomain}`,
      bimi: vmcCertUrl
        ? `default._bimi.${isFreeMailbox ? 'yourdomain.com' : senderDomain} TXT "v=BIMI1; l=${bimiSvgUrl}; a=${vmcCertUrl};"`
        : `default._bimi.${isFreeMailbox ? 'yourdomain.com' : senderDomain} TXT "v=BIMI1; l=${bimiSvgUrl}; a=https://yourdomain.com/bimi/vmc.pem;"`,
    },
    limitationReason: isFreeMailbox
      ? 'Emails currently send from zonosecurity@gmail.com. Gmail BIMI inbox sender avatars only work with an authenticated custom domain (SPF + DKIM + DMARC p=quarantine/reject + BIMI TXT + VMC/CMC certificate), never @gmail.com senders.'
      : !canDisplayGmailAvatar
      ? 'Custom domain detected; complete SPF, DKIM, enforcing DMARC (quarantine/reject), BIMI DNS TXT, and a VMC/CMC certificate for Gmail inbox avatar display.'
      : 'Custom domain + BIMI configured cleanly.',
  };
}

export function buildRosewoodEmailFrame(params: {
  heading: string;
  bodyInnerHtml: string;
  otp?: string;
  securityNote?: string;
  ctaText?: string;
  ctaUrl?: string;
  footerLabel?: string;
  unsubscribeUrl?: string;
  linkFooterDomain?: boolean;
}): string {
  const siteUrl = getZonoSiteUrl();
  const logoUrl = `${siteUrl}/icon-v2-192.png`;
  const safeCtaUrl = validateSafeCtaUrl(params.ctaUrl, siteUrl);

  const otpBlock = params.otp
    ? `<div style="margin:24px 0;text-align:center;">
        <div style="display:inline-block;background:linear-gradient(135deg,#6A1B38 0%,#9A2B51 100%);border:1px solid #B76E79;border-radius:18px;padding:18px 30px;box-shadow:0 8px 20px rgba(106,27,56,0.18);">
          <div style="font-size:11px;letter-spacing:2px;text-transform:uppercase;color:#F8DCE2;margin-bottom:6px;font-weight:700;">
            Verification Code
          </div>
          <div style="font-family:'Courier New',Courier,monospace;font-size:34px;font-weight:800;letter-spacing:8px;color:#FDF7F2;line-height:1.1;">
            ${escapeEmailHtml(params.otp)}
          </div>
        </div>
        <p style="margin:12px 0 0;font-size:12px;color:#7B636F;font-weight:600;">
          Expires in <strong>5 minutes</strong> · Keep this code strictly private.
        </p>
      </div>`
    : '';

  const ctaBlock =
    params.ctaText && safeCtaUrl
      ? `<div style="margin:26px 0 18px;text-align:center;">
          <a href="${escapeEmailHtml(safeCtaUrl)}" target="_blank" rel="noopener noreferrer"
             style="display:inline-block;padding:13px 30px;border-radius:9999px;background:linear-gradient(180deg,#9E2A50 0%,#6D1432 100%);background-color:#743B50;color:#FDF7F2;font-size:14px;font-weight:700;text-decoration:none;letter-spacing:0.3px;box-shadow:0 6px 16px rgba(109,20,50,0.28);">
            ${escapeEmailHtml(params.ctaText)}
          </a>
        </div>`
      : '';

  const noteBlock = params.securityNote
    ? `<div style="margin-top:22px;padding:14px 16px;background-color:#F4E4E7;border-left:3px solid #8E2C4D;border-radius:10px;font-size:12px;color:#4D2434;line-height:1.55;">
        <strong>Security Notice:</strong> ${escapeEmailHtml(params.securityNote)}
      </div>`
    : '';

  const unsubBlock = params.unsubscribeUrl
    ? `<div style="margin-top:8px;">
        <a href="${escapeEmailHtml(params.unsubscribeUrl)}" style="color:#8E6A77;text-decoration:underline;font-size:11px;">
          Unsubscribe from ZONO updates &amp; announcements
        </a>
      </div>`
    : '';

  return `<!DOCTYPE html>
<html lang="en">
<head>
  <meta charset="utf-8" />
  <meta name="viewport" content="width=device-width, initial-scale=1.0" />
  <title>${escapeEmailHtml(params.heading)}</title>
</head>
<body style="margin:0;padding:0;background-color:#FDF7F2;font-family:-apple-system,BlinkMacSystemFont,'Segoe UI',Roboto,Helvetica,Arial,sans-serif;color:#30242B;">
  <table role="presentation" width="100%" cellspacing="0" cellpadding="0" style="background-color:#FDF7F2;padding:24px 12px;">
    <tr>
      <td align="center">
        <table role="presentation" width="100%" cellspacing="0" cellpadding="0" style="max-width:560px;background-color:#FFFCF9;border:1px solid #EACFC2;border-radius:24px;overflow:hidden;box-shadow:0 12px 32px rgba(95,45,64,0.09);">
          <!-- Official Rosewood ZONO Header -->
          <tr>
            <td style="background:linear-gradient(135deg,#5F2D40 0%,#8E2C4D 100%);background-color:#743B50;padding:24px 24px 20px;text-align:center;">
              <img src="${logoUrl}" alt="ZONO" width="48" height="48" style="display:block;margin:0 auto 10px;border-radius:12px;border:1px solid rgba(255,255,255,0.28);" />
              <div style="font-size:22px;font-weight:900;letter-spacing:3px;color:#FDF7F2;line-height:1.1;">ZONO</div>
              <div style="margin-top:4px;font-size:11px;letter-spacing:1.4px;text-transform:uppercase;color:#F4D8DF;">A Little World, Just For Two. ♡</div>
            </td>
          </tr>
          <!-- Main Body -->
          <tr>
            <td style="padding:28px 24px 24px;font-size:14.5px;line-height:1.68;color:#30242B;">
              ${params.bodyInnerHtml}
              ${otpBlock}
              ${ctaBlock}
              ${noteBlock}
            </td>
          </tr>
          <!-- Official Footer -->
          <tr>
            <td style="background-color:#F8EDE9;padding:18px 24px;border-top:1px solid #EACFC2;text-align:center;font-size:11.5px;color:#7B636F;line-height:1.6;">
              <div style="font-weight:700;color:#743B50;">Two Hearts. One Universe. ♡</div>
              <div style="margin-top:4px;">
                ${escapeEmailHtml(params.footerLabel || 'Official ZONO Communication')} ·
                ${
                  params.linkFooterDomain
                    ? `<a href="${escapeEmailHtml(siteUrl)}" style="color:#8E2C4D;text-decoration:none;font-weight:600;">zono-eight.vercel.app</a>`
                    : `<span style="color:#8E2C4D;font-weight:600;">zono-eight.vercel.app</span>`
                }
              </div>
              ${unsubBlock}
            </td>
          </tr>
        </table>
      </td>
    </tr>
  </table>
</body>
</html>`;
}

export function buildWelcomeFeatureCardsHtml(): string {
  const features = [
    ['Our Universe', 'Create your own special space together and make beautiful memories.'],
    ['Private Conversations', 'Stay connected with the person who matters most.'],
    ['Voice & Video Calls', "Feel closer, even when you're miles apart."],
    ['Beautiful Chat Themes', 'Personalize your conversations with beautiful romantic themes.'],
    ['Chat Lock', 'Add an extra layer of privacy to your conversations.'],
    ['Instant Messaging', 'Share your thoughts, feelings and everyday moments in real time.'],
  ];
  return features
    .map(
      ([title, desc]) =>
        `<div style="margin-bottom:10px;padding:12px 14px;background-color:#FDF7F2;border:1px solid #EACFC2;border-radius:14px;">
          <div style="font-size:13.5px;font-weight:700;color:#5F2D40;">${escapeEmailHtml(title)}</div>
          <div style="margin-top:2px;font-size:13px;color:#5A434D;line-height:1.5;">${escapeEmailHtml(desc)}</div>
        </div>`
    )
    .join('');
}

export function buildZonoEmailPayload(params: {
  purpose: EmailPurpose;
  recipientName?: string;
  otp?: string;
}): { subject: string; htmlContent: string; textContent: string } {
  const { purpose, recipientName, otp } = params;
  const siteUrl = getZonoSiteUrl();
  const firstName = (recipientName || '').trim().split(/\s+/)[0] || 'there';
  const greetingLine = recipientName ? `Hi ${escapeEmailHtml(firstName)},` : 'Hello,';
  const textGreeting = recipientName ? `Hi ${firstName},\n\n` : 'Hello,\n\n';

  if (purpose === 'welcome') {
    const subject = 'Welcome to ZONO — Your Little World for Two ♡';
    const bodyInnerHtml = `
      <p style="margin:0 0 12px;font-weight:600;">Hi ${escapeEmailHtml(firstName)},</p>
      <p style="margin:0 0 10px;font-size:18px;font-weight:800;color:#743B50;">Welcome to ZONO! ♡</p>
      <p style="margin:0 0 10px;">We&apos;re so happy to have you here.</p>
      <p style="margin:0 0 18px;">ZONO is your little world for meaningful conversations, beautiful connections and unforgettable moments with someone special.</p>
      <p style="margin:0 0 12px;font-weight:700;color:#5F2D40;">Discover everything waiting for you:</p>
      ${buildWelcomeFeatureCardsHtml()}
      <p style="margin:18px 0 0;font-weight:600;color:#5F2D40;">Your little world is waiting for you.</p>
      <p style="margin:14px 0 0;">We hope you enjoy every moment of your journey with us.</p>
      <p style="margin:14px 0 0;font-weight:700;color:#743B50;">Two Hearts. One Universe. ♡</p>
      <p style="margin:10px 0 0;">With love,<br/><strong>Team ZONO</strong></p>
    `;
    const textContent = `Hi ${firstName},\n\nWelcome to ZONO! ♡\n\nWe're so happy to have you here.\nZONO is your little world for meaningful conversations, beautiful connections and unforgettable moments with someone special.\n\nDiscover everything waiting for you:\n- Our Universe: Create your own special space together and make beautiful memories.\n- Private Conversations: Stay connected with the person who matters most.\n- Voice & Video Calls: Feel closer, even when you're miles apart.\n- Beautiful Chat Themes: Personalize your conversations with beautiful romantic themes.\n- Chat Lock: Add an extra layer of privacy to your conversations.\n- Instant Messaging: Share your thoughts, feelings and everyday moments in real time.\n\nYour little world is waiting for you.\nExplore ZONO: ${siteUrl}/dashboard\n\nWe hope you enjoy every moment of your journey with us.\n\nTwo Hearts. One Universe. ♡\nWith love,\nTeam ZONO`;

    return {
      subject,
      htmlContent: buildRosewoodEmailFrame({
        heading: subject,
        bodyInnerHtml,
        ctaText: 'Explore ZONO',
        ctaUrl: `${siteUrl}/dashboard`,
        footerLabel: 'Official Welcome from Team ZONO',
      }),
      textContent,
    };
  }

  if (purpose === 'register') {
    const subject = 'ZONO — Verify Your Email';
    return {
      subject,
      htmlContent: buildRosewoodEmailFrame({
        heading: 'Verify Your Email Address',
        bodyInnerHtml: `
          <h1 style="margin:0 0 12px;font-size:20px;font-weight:800;color:#5F2D40;">Verify Your Email Address</h1>
          <p style="margin:0 0 10px;">${greetingLine}</p>
          <p style="margin:0;">Enter the 6-digit verification code below to verify your email and activate your private ZONO account.</p>
        `,
        otp,
        securityNote: 'If you did not create a ZONO account, please ignore this email. Never share this code with anyone.',
        footerLabel: 'Thank you for choosing ZONO',
      }),
      textContent: `${textGreeting}Your ZONO registration verification code is: ${otp}\n\nThis code expires in 5 minutes. Never share this code with anyone.\nIf you did not try to register on ZONO, ignore this email.`,
    };
  }

  if (purpose === 'forgot_password') {
    const subject = 'ZONO — Reset Your Password';
    return {
      subject,
      htmlContent: buildRosewoodEmailFrame({
        heading: 'Reset Your ZONO Password',
        bodyInnerHtml: `
          <h1 style="margin:0 0 12px;font-size:20px;font-weight:800;color:#5F2D40;">Reset Your ZONO Password</h1>
          <p style="margin:0 0 10px;">${greetingLine}</p>
          <p style="margin:0;">Use the 6-digit security code below to verify your identity and set a new password for your ZONO account.</p>
        `,
        otp,
        securityNote: 'If you did not request a password reset, your account remains safe unless this code is shared.',
        footerLabel: 'ZONO Account Recovery',
      }),
      textContent: `${textGreeting}Your ZONO password reset code is: ${otp}\n\nThis code expires in 5 minutes. Never share this code with anyone.\nIf you did not request a password reset, please ignore this message.`,
    };
  }

  if (purpose === 'email_change') {
    const subject = 'ZONO — Verify Your New Email';
    return {
      subject,
      htmlContent: buildRosewoodEmailFrame({
        heading: 'Verify Your Email Address',
        bodyInnerHtml: `
          <h1 style="margin:0 0 12px;font-size:20px;font-weight:800;color:#5F2D40;">Verify Your Email Address</h1>
          <p style="margin:0 0 10px;">${greetingLine}</p>
          <p style="margin:0;">Enter the 6-digit code below inside your ZONO settings to verify and link this email address to your account.</p>
        `,
        otp,
        securityNote: 'If you did not initiate an email verification in ZONO Settings, secure your account immediately by changing your password.',
        footerLabel: 'ZONO Account Security',
      }),
      textContent: `${textGreeting}Your ZONO email verification code is: ${otp}\n\nThis code expires in 5 minutes. Never share this code with anyone.`,
    };
  }

  if (purpose === 'email_changed_notice') {
    const subject = 'ZONO — Security Notice: Email Address Changed';
    return {
      subject,
      htmlContent: buildRosewoodEmailFrame({
        heading: 'Your Recovery Email Was Updated',
        bodyInnerHtml: `
          <h1 style="margin:0 0 12px;font-size:20px;font-weight:800;color:#5F2D40;">Your Recovery Email Was Updated</h1>
          <p style="margin:0 0 10px;">${greetingLine}</p>
          <p style="margin:0;">Your verified recovery email address on ZONO was recently updated to a new verified email address.</p>
        `,
        securityNote: 'If you made this change, no action is needed. If you did not authorize this update, log into ZONO immediately and change your password.',
        footerLabel: 'ZONO Security Alert',
      }),
      textContent: `${textGreeting}Your verified ZONO email address was updated. If you did not make this change, sign in and change your password immediately.`,
    };
  }

  const subject = 'ZONO — Your Password Has Been Changed';
  return {
    subject,
    htmlContent: buildRosewoodEmailFrame({
      heading: 'Your ZONO Password Has Been Changed',
      bodyInnerHtml: `
        <h1 style="margin:0 0 12px;font-size:20px;font-weight:800;color:#5F2D40;">Your ZONO Password Has Been Changed</h1>
        <p style="margin:0 0 10px;">${greetingLine}</p>
        <p style="margin:0;">Your ZONO account password was changed successfully, and active sessions across your devices were signed out for protection.</p>
      `,
      securityNote: 'If you did not authorize this password change, contact ZONO support and regain access immediately.',
      footerLabel: 'ZONO Security Alert',
    }),
    textContent: `${textGreeting}Your ZONO password was changed successfully and existing sessions across devices were signed out.\nIf you did not make this change, regain access immediately.`,
  };
}

let emailLogsTableUnavailable = false;

export async function logEmailDelivery(entry: {
  purpose: string;
  recipientEmail: string;
  messageId?: string | null;
  status: string;
  errorMessage?: string | null;
  campaignId?: string | null;
}) {
  await logEmailDeliveryBatch([entry]);
}

export async function logEmailDeliveryBatch(
  entries: Array<{
    purpose: string;
    recipientEmail: string;
    messageId?: string | null;
    status: string;
    errorMessage?: string | null;
    campaignId?: string | null;
  }>
) {
  if (!entries.length) return;
  const nowIso = new Date().toISOString();
  const rows = entries.map((entry) => ({
    purpose: entry.purpose,
    recipient_email: entry.recipientEmail,
    message_id: entry.messageId || null,
    status: entry.status,
    error_message: entry.errorMessage || null,
    campaign_id: entry.campaignId || null,
    created_at: nowIso,
  }));

  if (!emailLogsTableUnavailable) {
    try {
      const { error } = await supabaseAdmin.from('email_delivery_logs').insert(rows);
      if (!error) return;
      if (error.code === 'PGRST205' || error.code === '42P01') {
        emailLogsTableUnavailable = true;
      }
    } catch {}
  }

  try {
    const { data } = await supabaseAdmin.storage.from(LOGS_BUCKET).download(EMAIL_LOGS_OBJECT);
    const existing = data ? (JSON.parse(await data.text()) as any[]) : [];
    const next = [...rows, ...existing].slice(0, 500);
    await supabaseAdmin.storage
      .from(LOGS_BUCKET)
      .upload(EMAIL_LOGS_OBJECT, Buffer.from(JSON.stringify(next), 'utf8'), {
        contentType: 'application/json',
        upsert: true,
        cacheControl: '0',
      });
  } catch {}
}

export async function listEmailDeliveryLogs(limit = 300): Promise<any[]> {
  if (!emailLogsTableUnavailable) {
    try {
      const { data, error } = await supabaseAdmin
        .from('email_delivery_logs')
        .select('*')
        .order('created_at', { ascending: false })
        .limit(limit);
      if (!error && Array.isArray(data) && data.length > 0) return data;
      if (error && (error.code === 'PGRST205' || error.code === '42P01')) {
        emailLogsTableUnavailable = true;
      }
    } catch {}
  }

  try {
    const { data } = await supabaseAdmin.storage.from(LOGS_BUCKET).download(EMAIL_LOGS_OBJECT);
    if (!data) return [];
    const list = JSON.parse(await data.text()) as any[];
    return Array.isArray(list) ? list.slice(0, limit) : [];
  } catch {
    return [];
  }
}

export async function fetchRecentBrevoEvents(limit = 60): Promise<BrevoEventRecord[]> {
  const apiKey = process.env.BREVO_API_KEY?.trim();
  if (!apiKey) return [];

  return new Promise((resolve) => {
    const req = https.request(
      `https://api.brevo.com/v3/smtp/statistics/events?limit=${Math.min(100, Math.max(10, limit))}&sort=desc`,
      {
        method: 'GET',
        family: 4,
        timeout: 4500,
        headers: {
          'api-key': apiKey,
          accept: 'application/json',
        },
      },
      (res) => {
        const chunks: Buffer[] = [];
        res.on('data', (c: Buffer) => chunks.push(c));
        res.on('end', () => {
          if ((res.statusCode || 500) >= 200 && (res.statusCode || 500) < 300) {
            try {
              const parsed = JSON.parse(Buffer.concat(chunks).toString('utf8'));
              resolve(Array.isArray(parsed?.events) ? parsed.events : []);
              return;
            } catch {}
          }
          resolve([]);
        });
      }
    );
    req.on('timeout', () => {
      req.destroy();
      resolve([]);
    });
    req.on('error', () => resolve([]));
    req.end();
  });
}

function mapBrevoErrorMessage(status: number, bodyText: string): string {
  const lower = bodyText.toLowerCase();
  let apiMsg = '';
  try {
    const parsed = JSON.parse(bodyText);
    if (parsed?.message) apiMsg = String(parsed.message);
  } catch {}

  if (status === 401 || lower.includes('key not found') || lower.includes('unauthorized')) {
    return 'Brevo API authentication failed (check BREVO_API_KEY on server).';
  }
  if (status === 403 || lower.includes('permission_denied') || lower.includes('sender')) {
    return apiMsg || 'Sender email is not authorized or verified in Brevo.';
  }
  if (status === 429 || lower.includes('limit') || lower.includes('credit') || lower.includes('quota')) {
    return apiMsg || 'Brevo free email daily quota or rate limit reached. Try again later.';
  }
  if (status === 400 || lower.includes('invalid') || lower.includes('bounce')) {
    return apiMsg || 'Brevo rejected this recipient or payload as invalid.';
  }
  return apiMsg || `Email provider returned HTTP ${status}.`;
}

async function sendRawBrevoRequest(params: {
  toEmail: string;
  toName?: string;
  subject: string;
  htmlContent: string;
  textContent: string;
  purpose: string;
  campaignId?: string;
  headers?: Record<string, string>;
  tags?: string[];
  skipLog?: boolean;
}): Promise<BrevoSendResult> {
  const apiKey = process.env.BREVO_API_KEY?.trim();
  const senderEmail = process.env.BREVO_SENDER_EMAIL?.trim() || 'zonosecurity@gmail.com';
  const senderName = process.env.BREVO_SENDER_NAME?.trim() || 'ZONO';

  if (!apiKey) {
    return {
      ok: false,
      statusCode: 500,
      error: 'Missing BREVO_API_KEY configuration',
      userMessage: 'Email service is temporarily unavailable.',
    };
  }

  const bodyObj: Record<string, any> = {
    sender: { name: senderName, email: senderEmail },
    to: [{ email: params.toEmail, name: params.toName || 'ZONO User' }],
    subject: params.subject,
    htmlContent: params.htmlContent,
    textContent: params.textContent,
  };
  if (params.tags && params.tags.length > 0) {
    bodyObj.tags = params.tags;
  }
  if (params.headers && Object.keys(params.headers).length > 0) {
    bodyObj.headers = params.headers;
  }

  const payload = JSON.stringify(bodyObj);

  const attemptSend = (): Promise<{ status: number; body: string }> => {
    return new Promise((resolve, reject) => {
      const payloadBuf = Buffer.from(payload, 'utf8');
      const req = https.request(
        BREVO_ENDPOINT,
        {
          method: 'POST',
          family: 4,
          timeout: 15000,
          headers: {
            'api-key': apiKey,
            accept: 'application/json',
            'content-type': 'application/json',
            'content-length': String(payloadBuf.byteLength),
          },
        },
        (res) => {
          const chunks: Buffer[] = [];
          res.on('data', (chunk: Buffer) => chunks.push(chunk));
          res.on('end', () => {
            resolve({
              status: res.statusCode || 500,
              body: Buffer.concat(chunks).toString('utf8'),
            });
          });
        }
      );

      req.on('timeout', () => {
        req.destroy(new Error('Brevo request timed out'));
      });
      req.on('error', (err) => reject(err));
      req.write(payloadBuf);
      req.end();
    });
  };

  let status = 500;
  let body = '';

  for (let attempt = 0; attempt < 2; attempt++) {
    try {
      const out = await attemptSend();
      status = out.status;
      body = out.body;
      if (status >= 200 && status < 300) {
        let parsed: any = null;
        try {
          parsed = JSON.parse(body);
        } catch {}
        const messageId = parsed?.messageId || null;
        if (!params.skipLog) {
          await logEmailDelivery({
            purpose: params.purpose,
            recipientEmail: params.toEmail,
            messageId,
            status: 'accepted',
            campaignId: params.campaignId,
          });
        }
        return { ok: true, messageId: messageId || undefined, statusCode: status };
      }

      if (attempt === 0 && (status >= 500 || status === 429)) {
        await new Promise((r) => setTimeout(r, 450));
        continue;
      }
      break;
    } catch (err: any) {
      status = 503;
      body = err?.message || 'Network timeout calling Brevo';
      if (attempt === 0) {
        await new Promise((r) => setTimeout(r, 450));
        continue;
      }
    }
  }

  if (!params.skipLog) {
    await logEmailDelivery({
      purpose: params.purpose,
      recipientEmail: params.toEmail,
      status: `failed_${status}`,
      errorMessage: body.slice(0, 300),
      campaignId: params.campaignId,
    });
  }

  return {
    ok: false,
    statusCode: status,
    error: body,
    userMessage: mapBrevoErrorMessage(status, body),
  };
}

export async function sendBrevoTransactionalEmail(params: {
  toEmail: string;
  toName?: string;
  purpose: Exclude<EmailPurpose, 'admin_campaign'>;
  otp?: string;
}): Promise<BrevoSendResult> {
  const { subject, htmlContent, textContent } = buildZonoEmailPayload({
    purpose: params.purpose,
    recipientName: params.toName,
    otp: params.otp,
  });

  return sendRawBrevoRequest({
    toEmail: params.toEmail,
    toName: params.toName,
    subject,
    htmlContent,
    textContent,
    purpose: params.purpose,
  });
}

export async function sendZonoOfficialCampaignEmail(params: {
  toEmail: string;
  toName?: string;
  subject: string;
  rawBodyHtml: string;
  ctaText?: string;
  ctaUrl?: string;
  unsubscribeUrl?: string;
  isPromotional?: boolean;
  campaignId?: string;
  skipLog?: boolean;
}): Promise<BrevoSendResult> {
  const siteUrl = getZonoSiteUrl();
  const tokenizedSubject = applyTemplateTokens(params.subject, { fullName: params.toName });
  const tokenizedBody = applyTemplateTokens(params.rawBodyHtml, { fullName: params.toName });
  const sanitizedBody = sanitizeEmailHtml(tokenizedBody);
  const safeCtaUrl = validateSafeCtaUrl(params.ctaUrl, siteUrl) || undefined;
  const htmlContent = buildRosewoodEmailFrame({
    heading: tokenizedSubject,
    bodyInnerHtml: sanitizedBody,
    ctaText: params.ctaText?.trim() || undefined,
    ctaUrl: safeCtaUrl,
    footerLabel: 'Official ZONO Communication',
    unsubscribeUrl: params.isPromotional ? params.unsubscribeUrl : undefined,
    linkFooterDomain: Boolean(params.isPromotional),
  });
  const plainCta = params.ctaText && safeCtaUrl ? `\n\n${params.ctaText}: ${safeCtaUrl}` : '';
  const plainUnsub =
    params.isPromotional && params.unsubscribeUrl
      ? `\n\nUnsubscribe from ZONO updates: ${params.unsubscribeUrl}`
      : '';
  const textContent = `${htmlToPlainText(sanitizedBody)}${plainCta}\n\nTwo Hearts. One Universe. ♡\nTeam ZONO${plainUnsub}`;

  const headers: Record<string, string> = {};
  if (params.isPromotional && params.unsubscribeUrl) {
    headers['List-Unsubscribe'] = `<${params.unsubscribeUrl}>`;
    headers['List-Unsubscribe-Post'] = 'List-Unsubscribe=One-Click';
  }

  return sendRawBrevoRequest({
    toEmail: params.toEmail,
    toName: params.toName,
    subject: tokenizedSubject,
    htmlContent,
    textContent,
    purpose: 'admin_campaign',
    campaignId: params.campaignId,
    headers,
    skipLog: params.skipLog,
  });
}
