import dns from 'node:dns';
import https from 'node:https';
import { supabaseAdmin } from '@/lib/supabase-admin';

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
  | 'email_changed_notice';

export interface BrevoSendResult {
  ok: boolean;
  messageId?: string;
  statusCode: number;
  error?: string;
  userMessage?: string;
}

function getSiteUrl(): string {
  const raw =
    process.env.NEXT_PUBLIC_SITE_URL ||
    (process.env.VERCEL_URL ? `https://${process.env.VERCEL_URL}` : 'https://zono-eight.vercel.app');
  return raw.startsWith('http') ? raw.replace(/\/+$/, '') : `https://${raw.replace(/\/+$/, '')}`;
}

function escapeHtml(str: string): string {
  return String(str || '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}

function buildBrandedHtml(params: {
  title: string;
  greetingName?: string;
  lead: string;
  otp?: string;
  note: string;
  footerNote: string;
}): string {
  const siteUrl = getSiteUrl();
  const logoUrl = `${siteUrl}/icon-v2-192.png`;
  const greeting = params.greetingName
    ? `Hi ${escapeHtml(params.greetingName)},`
    : 'Hello,';

  const otpSection = params.otp
    ? `
      <div style="margin: 24px 0; text-align: center;">
        <div style="display: inline-block; background-color: #073D2E; border: 1px solid #21C063; border-radius: 16px; padding: 18px 28px;">
          <div style="font-size: 11px; letter-spacing: 2px; text-transform: uppercase; color: #94E2B5; margin-bottom: 6px; font-weight: 700;">
            One-Time Verification Code
          </div>
          <div style="font-family: 'Courier New', Courier, monospace; font-size: 34px; font-weight: 800; letter-spacing: 8px; color: #F7F4ED; line-height: 1.1;">
            ${escapeHtml(params.otp)}
          </div>
        </div>
        <p style="margin: 12px 0 0; font-size: 12px; color: #586862; font-weight: 600;">
          This code expires in <strong>5 minutes</strong>.
        </p>
      </div>
    `
    : '';

  return `<!DOCTYPE html>
<html lang="en">
<head>
  <meta charset="utf-8" />
  <meta name="viewport" content="width=device-width, initial-scale=1.0" />
  <title>${escapeHtml(params.title)}</title>
</head>
<body style="margin: 0; padding: 0; background-color: #F7F4ED; font-family: -apple-system, BlinkMacSystemFont, 'Segoe UI', Roboto, Helvetica, Arial, sans-serif; color: #182420;">
  <table role="presentation" width="100%" cellspacing="0" cellpadding="0" style="background-color: #F7F4ED; padding: 28px 14px;">
    <tr>
      <td align="center">
        <table role="presentation" width="100%" cellspacing="0" cellpadding="0" style="max-width: 520px; background-color: #FFFCF7; border: 1px solid #E3E0D8; border-radius: 20px; overflow: hidden;">
          <!-- Header -->
          <tr>
            <td style="background-color: #071A14; padding: 20px 24px; text-align: center; border-bottom: 2px solid #21C063;">
              <img src="${logoUrl}" alt="ZONO" width="44" height="44" style="display: inline-block; border-radius: 12px; vertical-align: middle; margin-right: 10px;" />
              <span style="font-size: 22px; font-weight: 900; letter-spacing: 2px; color: #F7F4ED; vertical-align: middle;">ZONO</span>
            </td>
          </tr>
          <!-- Body -->
          <tr>
            <td style="padding: 28px 26px;">
              <h1 style="margin: 0 0 12px; font-size: 20px; font-weight: 800; color: #073D2E; line-height: 1.3;">
                ${escapeHtml(params.title)}
              </h1>
              <p style="margin: 0 0 12px; font-size: 14px; color: #182420; line-height: 1.6;">
                ${greeting}
              </p>
              <p style="margin: 0; font-size: 14px; color: #182420; line-height: 1.6;">
                ${escapeHtml(params.lead)}
              </p>
              ${otpSection}
              <div style="margin-top: 20px; padding: 14px 16px; background-color: #EFEAE2; border-left: 3px solid #21C063; border-radius: 10px; font-size: 12px; color: #182420; line-height: 1.5;">
                <strong>Security Notice:</strong> ${escapeHtml(params.note)} Never share this code with anyone, including anyone claiming to be from ZONO.
              </div>
            </td>
          </tr>
          <!-- Footer -->
          <tr>
            <td style="background-color: #FAF7F0; padding: 16px 24px; border-top: 1px solid #E3E0D8; text-align: center; font-size: 11px; color: #66736D;">
              ${escapeHtml(params.footerNote)}<br />
              ZONO Private Messaging · Automated security notification
            </td>
          </tr>
        </table>
      </td>
    </tr>
  </table>
</body>
</html>`;
}

export function buildZonoEmailPayload(params: {
  purpose: EmailPurpose;
  recipientName?: string;
  otp?: string;
}): { subject: string; htmlContent: string; textContent: string } {
  const { purpose, recipientName, otp } = params;
  const greeting = recipientName ? `Hi ${recipientName},\n\n` : '';

  if (purpose === 'register') {
    const subject = 'ZONO — Verify Your Email';
    return {
      subject,
      htmlContent: buildBrandedHtml({
        title: 'Verify Your Email Address',
        greetingName: recipientName,
        lead: 'Enter the 6-digit verification code below to verify your email and activate your private ZONO account.',
        otp,
        note: 'If you did not create a ZONO account, please ignore this email.',
        footerNote: 'Thank you for choosing ZONO.',
      }),
      textContent: `${greeting}Your ZONO registration verification code is: ${otp}\n\nThis code expires in 5 minutes. Never share this code with anyone.\nIf you did not try to register on ZONO, ignore this email.`,
    };
  }

  if (purpose === 'forgot_password') {
    const subject = 'ZONO — Reset Your Password';
    return {
      subject,
      htmlContent: buildBrandedHtml({
        title: 'Reset Your ZONO Password',
        greetingName: recipientName,
        lead: 'Use the 6-digit security code below to verify your identity and set a new password for your ZONO account.',
        otp,
        note: 'If you did not request a password reset, someone may have entered your mobile number. Your account remains safe unless this code is shared.',
        footerNote: 'ZONO Account Recovery',
      }),
      textContent: `${greeting}Your ZONO password reset code is: ${otp}\n\nThis code expires in 5 minutes. Never share this code with anyone.\nIf you did not request a password reset, please ignore this message.`,
    };
  }

  if (purpose === 'email_change') {
    const subject = 'ZONO — Verify Your New Email';
    return {
      subject,
      htmlContent: buildBrandedHtml({
        title: 'Verify Your Email Address',
        greetingName: recipientName,
        lead: 'Enter the 6-digit code below inside your ZONO settings to verify and link this email address to your account.',
        otp,
        note: 'If you did not initiate an email verification or update in ZONO Settings, secure your account immediately by changing your password.',
        footerNote: 'ZONO Account Security',
      }),
      textContent: `${greeting}Your ZONO email verification code is: ${otp}\n\nThis code expires in 5 minutes. Never share this code with anyone.`,
    };
  }

  if (purpose === 'email_changed_notice') {
    const subject = 'ZONO — Security Notice: Email Address Changed';
    return {
      subject,
      htmlContent: buildBrandedHtml({
        title: 'Your Recovery Email Was Updated',
        greetingName: recipientName,
        lead: 'Your verified recovery email address on ZONO was recently updated to a new verified email address.',
        note: 'If you made this change, no further action is needed. If you did not authorize this update, log into ZONO immediately and update your password.',
        footerNote: 'ZONO Security Alert',
      }),
      textContent: `${greeting}Your verified ZONO email address was updated. If you did not make this change, sign in and change your password immediately.`,
    };
  }

  // password_changed
  const subject = 'ZONO — Your Password Has Been Changed';
  return {
    subject,
    htmlContent: buildBrandedHtml({
      title: 'Your ZONO Password Has Been Changed',
      greetingName: recipientName,
      lead: 'Your ZONO account password was changed successfully, and active sessions across your devices were signed out for protection.',
      note: 'If you did not authorize this password change, contact ZONO support and regain access immediately.',
      footerNote: 'ZONO Security Alert',
    }),
    textContent: `${greeting}Your ZONO password was changed successfully and existing sessions across devices were signed out.\nIf you did not make this change, regain access immediately.`,
  };
}

async function logEmailDelivery(entry: {
  purpose: string;
  recipientEmail: string;
  messageId?: string | null;
  status: string;
  errorMessage?: string | null;
}) {
  const row = {
    purpose: entry.purpose,
    recipient_email: entry.recipientEmail,
    message_id: entry.messageId || null,
    status: entry.status,
    error_message: entry.errorMessage || null,
    created_at: new Date().toISOString(),
  };

  try {
    const { error } = await supabaseAdmin.from('email_delivery_logs').insert(row);
    if (!error) return;
  } catch {}

  try {
    const { data } = await supabaseAdmin.storage.from(LOGS_BUCKET).download(EMAIL_LOGS_OBJECT);
    const existing = data ? (JSON.parse(await data.text()) as any[]) : [];
    const next = [row, ...existing].slice(0, 300);
    await supabaseAdmin.storage
      .from(LOGS_BUCKET)
      .upload(EMAIL_LOGS_OBJECT, Buffer.from(JSON.stringify(next), 'utf8'), {
        contentType: 'application/json',
        upsert: true,
        cacheControl: '0',
      });
  } catch {}
}

function mapBrevoErrorMessage(status: number, bodyText: string): string {
  const lower = bodyText.toLowerCase();
  if (status === 401 || lower.includes('key not found') || lower.includes('unauthorized')) {
    return 'Email service authentication error. Please try again later.';
  }
  if (status === 403 || lower.includes('permission_denied') || lower.includes('sender')) {
    return 'Sender authorization error on email service. Please contact support.';
  }
  if (status === 429 || lower.includes('limit') || lower.includes('credit') || lower.includes('quota')) {
    return 'Email delivery limit temporarily reached. Please wait a moment and try again.';
  }
  if (status === 400 || lower.includes('invalid') || lower.includes('bounce')) {
    return 'This email address could not receive our message. Please check the spelling.';
  }
  return 'Unable to send verification email right now. Please try again shortly.';
}

/**
 * Sends a transactional email via Brevo HTTP v3 API without simulating success.
 * Retries carefully once only on transient 429/5xx/network errors.
 */
export async function sendBrevoTransactionalEmail(params: {
  toEmail: string;
  toName?: string;
  purpose: EmailPurpose;
  otp?: string;
}): Promise<BrevoSendResult> {
  const apiKey = process.env.BREVO_API_KEY?.trim();
  const senderEmail = process.env.BREVO_SENDER_EMAIL?.trim() || 'zonosecurity@gmail.com';
  const senderName = process.env.BREVO_SENDER_NAME?.trim() || 'ZONO';

  if (!apiKey) {
    return {
      ok: false,
      statusCode: 500,
      error: 'Missing BREVO_API_KEY configuration',
      userMessage: 'Email verification service is temporarily unavailable.',
    };
  }

  const { subject, htmlContent, textContent } = buildZonoEmailPayload({
    purpose: params.purpose,
    recipientName: params.toName,
    otp: params.otp,
  });

  const payload = JSON.stringify({
    sender: { name: senderName, email: senderEmail },
    to: [{ email: params.toEmail, name: params.toName || 'ZONO User' }],
    subject,
    htmlContent,
    textContent,
  });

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
        await logEmailDelivery({
          purpose: params.purpose,
          recipientEmail: params.toEmail,
          messageId,
          status: 'accepted',
        });
        return { ok: true, messageId: messageId || undefined, statusCode: status };
      }

      // Only retry transient server/rate-limit errors; never retry auth/validation failures
      if (attempt === 0 && (status >= 500 || status === 429)) {
        await new Promise((r) => setTimeout(r, 400));
        continue;
      }
      break;
    } catch (err: any) {
      status = 503;
      body = err?.message || 'Network timeout calling Brevo';
      if (attempt === 0) {
        await new Promise((r) => setTimeout(r, 400));
        continue;
      }
    }
  }

  await logEmailDelivery({
    purpose: params.purpose,
    recipientEmail: params.toEmail,
    status: `failed_${status}`,
    errorMessage: body.slice(0, 300),
  });

  return {
    ok: false,
    statusCode: status,
    error: body,
    userMessage: mapBrevoErrorMessage(status, body),
  };
}
