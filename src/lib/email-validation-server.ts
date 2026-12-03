import dns from 'node:dns';
import {
  EmailValidationResult,
  validateEmailAddressFormat,
} from '@/lib/email-validation';

const KNOWN_MAIL_DOMAINS = new Set([
  'gmail.com',
  'googlemail.com',
  'outlook.com',
  'hotmail.com',
  'live.com',
  'msn.com',
  'yahoo.com',
  'yahoo.co.in',
  'yahoo.in',
  'ymail.com',
  'icloud.com',
  'me.com',
  'mac.com',
  'proton.me',
  'protonmail.com',
  'zoho.com',
  'zohomail.in',
  'aol.com',
  'gmx.com',
  'rediffmail.com',
]);

function resolveMxWithTimeout(domain: string, timeoutMs = 2500): Promise<dns.MxRecord[]> {
  return new Promise((resolve, reject) => {
    const timer = setTimeout(() => {
      const err: any = new Error('DNS MX lookup timed out');
      err.code = 'ETIMEOUT';
      reject(err);
    }, timeoutMs);

    dns.promises
      .resolveMx(domain)
      .then((records) => {
        clearTimeout(timer);
        resolve(records);
      })
      .catch((err) => {
        clearTimeout(timer);
        reject(err);
      });
  });
}

/**
 * Full server-side email verification: syntax + typo suggestions + disposable domain block +
 * mail-receiving DNS MX record validation for custom/unknown domains.
 */
export async function validateEmailServerStrict(rawEmail: string): Promise<EmailValidationResult> {
  const base = validateEmailAddressFormat(rawEmail);
  if (!base.valid) return base;

  if (KNOWN_MAIL_DOMAINS.has(base.domain)) {
    return base;
  }

  try {
    const mxRecords = await resolveMxWithTimeout(base.domain, 2500);
    const hasValidMx =
      Array.isArray(mxRecords) &&
      mxRecords.some((r) => Boolean(r?.exchange && r.exchange.trim() && r.exchange.trim() !== '.'));

    if (!hasValidMx) {
      return {
        ...base,
        valid: false,
        error: `The domain "${base.domain}" cannot receive emails. Please check your email address.`,
      };
    }

    return base;
  } catch (err: any) {
    const code = String(err?.code || '');
    if (
      code === 'ENOTFOUND' ||
      code === 'ENODATA' ||
      code === 'NXDOMAIN' ||
      code === 'ESERVFAIL' ||
      code === 'EBADNAME'
    ) {
      return {
        ...base,
        valid: false,
        error: `The email domain "${base.domain}" does not appear valid or able to receive emails.`,
      };
    }
    // Transient timeout on valid DNS infrastructure: do not block user artificially
    return base;
  }
}
