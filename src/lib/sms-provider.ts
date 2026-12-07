import https from 'node:https';

export interface SmsConfigStatus {
  configured: boolean;
  provider: string;
  senderId: string | null;
  dltTemplateConfigured: boolean;
  estimatedCostPerSmsInr: number;
  statusText: string;
  requirementsNotice: string;
}

export function getSmsConfigStatus(): SmsConfigStatus {
  const authKey = process.env.MSG91_AUTH_KEY?.trim() || '';
  const senderId = process.env.MSG91_SENDER_ID?.trim() || '';
  const dltTemplateId = process.env.MSG91_DLT_TE_ID?.trim() || '';
  const costRaw = Number(process.env.MSG91_ESTIMATED_COST_INR || '0.25');
  const estimatedCostPerSmsInr = Number.isFinite(costRaw) && costRaw >= 0 ? costRaw : 0.25;
  const configured = Boolean(authKey && senderId && dltTemplateId);

  return {
    configured,
    provider: configured ? 'MSG91 (Indian DLT)' : 'None',
    senderId: configured ? senderId : null,
    dltTemplateConfigured: Boolean(dltTemplateId),
    estimatedCostPerSmsInr,
    statusText: configured ? 'MSG91 Connected (DLT Ready)' : 'SMS Not Configured',
    requirementsNotice: configured
      ? 'Paid SMS requires administrator confirmation and adheres to registered DLT sender ID and template rules.'
      : 'No SMS gateway credentials (MSG91_AUTH_KEY, MSG91_SENDER_ID, MSG91_DLT_TE_ID) are configured on the server. SMS sending is disabled.',
  };
}

export function normalizeIndianPhoneForSms(raw?: string | null): string | null {
  const digits = String(raw || '').replace(/\D/g, '');
  if (digits.length === 10) return `91${digits}`;
  if (digits.length === 12 && digits.startsWith('91')) return digits;
  return null;
}

export async function sendMsg91DltSms(params: {
  mobileWithCountryCode: string;
  firstName: string;
  messageText: string;
}): Promise<{ ok: boolean; error?: string; requestId?: string }> {
  const authKey = process.env.MSG91_AUTH_KEY?.trim();
  const senderId = process.env.MSG91_SENDER_ID?.trim();
  const templateId = process.env.MSG91_DLT_TE_ID?.trim();

  if (!authKey || !senderId || !templateId) {
    return { ok: false, error: 'SMS Not Configured' };
  }

  const payload = JSON.stringify({
    template_id: templateId,
    sender: senderId,
    short_url: '0',
    mobiles: params.mobileWithCountryCode,
    var1: params.firstName.slice(0, 30),
    var2: params.messageText.slice(0, 140),
  });

  return new Promise((resolve) => {
    const buf = Buffer.from(payload, 'utf8');
    const req = https.request(
      'https://control.msg91.com/api/v5/flow/',
      {
        method: 'POST',
        timeout: 12000,
        headers: {
          authkey: authKey,
          'content-type': 'application/json',
          accept: 'application/json',
          'content-length': String(buf.byteLength),
        },
      },
      (res) => {
        const chunks: Buffer[] = [];
        res.on('data', (c: Buffer) => chunks.push(c));
        res.on('end', () => {
          const text = Buffer.concat(chunks).toString('utf8');
          if ((res.statusCode || 500) >= 200 && (res.statusCode || 500) < 300) {
            try {
              const parsed = JSON.parse(text);
              if (parsed.type === 'success') {
                resolve({ ok: true, requestId: parsed.message });
                return;
              }
            } catch {}
          }
          resolve({ ok: false, error: text.slice(0, 200) || `HTTP ${res.statusCode}` });
        });
      }
    );
    req.on('timeout', () => {
      req.destroy(new Error('MSG91 request timed out'));
    });
    req.on('error', (err) => {
      resolve({ ok: false, error: err?.message || 'MSG91 network error' });
    });
    req.write(buf);
    req.end();
  });
}
