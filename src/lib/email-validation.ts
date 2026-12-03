/**
 * Shared client & server email validation, typo detection, disposable blocklist,
 * masking, and password rules for ZONO.
 */

const EMAIL_SYNTAX_REGEX =
  /^[a-z0-9.!#$%&'*+/=?^_`{|}~-]+@[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?(?:\.[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?)+$/i;

const DOMAIN_TYPO_MAP: Record<string, string> = {
  'gmial.com': 'gmail.com',
  'gmal.com': 'gmail.com',
  'gamil.com': 'gmail.com',
  'gmali.com': 'gmail.com',
  'gmaill.com': 'gmail.com',
  'gnail.com': 'gmail.com',
  'gmai.com': 'gmail.com',
  'gmail.co': 'gmail.com',
  'gmail.con': 'gmail.com',
  'gmail.cm': 'gmail.com',
  'gmail.om': 'gmail.com',
  'gmail.vom': 'gmail.com',
  'gamil.con': 'gmail.com',
  'gmial.con': 'gmail.com',
  'googlemail.con': 'gmail.com',
  'outlok.com': 'outlook.com',
  'outllok.com': 'outlook.com',
  'oultook.com': 'outlook.com',
  'outlook.co': 'outlook.com',
  'outlook.con': 'outlook.com',
  'hotmal.com': 'hotmail.com',
  'hotmial.com': 'hotmail.com',
  'hotamil.com': 'hotmail.com',
  'hotmail.co': 'hotmail.com',
  'hotmail.con': 'hotmail.com',
  'yaho.com': 'yahoo.com',
  'yahooo.com': 'yahoo.com',
  'yahho.com': 'yahoo.com',
  'yhoo.com': 'yahoo.com',
  'yahoo.co': 'yahoo.com',
  'yahoo.con': 'yahoo.com',
  'iclod.com': 'icloud.com',
  'icoud.com': 'icloud.com',
  'icloud.co': 'icloud.com',
  'icloud.con': 'icloud.com',
  'protonmal.com': 'protonmail.com',
  'protonmail.con': 'protonmail.com',
  'live.con': 'live.com',
};

const DISPOSABLE_DOMAINS = new Set<string>([
  '10minutemail.com',
  '10minutemail.net',
  '20minutemail.com',
  '33mail.com',
  'anonbox.net',
  'binkmail.com',
  'burnermail.io',
  'disposablemail.com',
  'dispostable.com',
  'dropmail.me',
  'emailondeck.com',
  'fakeinbox.com',
  'fakemailgenerator.com',
  'getairmail.com',
  'getnada.com',
  'guerrillamail.biz',
  'guerrillamail.com',
  'guerrillamail.de',
  'guerrillamail.info',
  'guerrillamail.net',
  'guerrillamail.org',
  'harakirimail.com',
  'inboxbear.com',
  'inboxkitten.com',
  'incognitomail.org',
  'jetable.org',
  'mailcatch.com',
  'maildrop.cc',
  'mailinator.com',
  'mailinator.net',
  'mailinator2.com',
  'mailnesia.com',
  'mailnull.com',
  'mailsac.com',
  'mintemail.com',
  'mohmal.com',
  'moakt.com',
  'mytemp.email',
  'nada.email',
  'noclickemail.com',
  'sharklasers.com',
  'spam4.me',
  'spambox.us',
  'spamgourmet.com',
  'temp-mail.io',
  'temp-mail.org',
  'tempail.com',
  'tempemail.net',
  'tempinbox.com',
  'tempmail.com',
  'tempmail.net',
  'tempmail.org',
  'tempmailaddress.com',
  'tempr.email',
  'throwawaymail.com',
  'trashmail.com',
  'trashmail.de',
  'trashmail.me',
  'trashmail.net',
  'wegwerfmail.de',
  'yopmail.com',
  'yopmail.fr',
  'yopmail.net',
]);

const RESERVED_INVALID_DOMAINS = new Set<string>([
  'example.com',
  'example.net',
  'example.org',
  'test.com',
  'test.org',
  'invalid',
  'localhost',
  'local',
  'fake.com',
  'dummy.com',
  'none.com',
  'noemail.com',
]);

export interface EmailValidationResult {
  valid: boolean;
  normalized: string;
  domain: string;
  error?: string;
  suggestion?: string;
}

export function normalizeEmailInput(email: string): string {
  return String(email || '').trim().toLowerCase();
}

export function validateEmailAddressFormat(rawEmail: string): EmailValidationResult {
  const normalized = normalizeEmailInput(rawEmail);

  if (!normalized) {
    return { valid: false, normalized, domain: '', error: 'Please enter your email address.' };
  }
  if (normalized.length > 254 || normalized.includes('..') || /\s/.test(normalized)) {
    return { valid: false, normalized, domain: '', error: 'Please enter a valid email address.' };
  }
  if (!EMAIL_SYNTAX_REGEX.test(normalized)) {
    return { valid: false, normalized, domain: '', error: 'Please enter a valid email address.' };
  }

  const atIdx = normalized.lastIndexOf('@');
  const local = normalized.slice(0, atIdx);
  const domain = normalized.slice(atIdx + 1);

  if (!local || local.length > 64 || local.startsWith('.') || local.endsWith('.')) {
    return { valid: false, normalized, domain, error: 'Please enter a valid email address.' };
  }

  const tld = domain.split('.').pop() || '';
  if (tld.length < 2 || /^\d+$/.test(tld)) {
    return { valid: false, normalized, domain, error: 'Email domain appears invalid.' };
  }

  if (DOMAIN_TYPO_MAP[domain]) {
    const suggestedDomain = DOMAIN_TYPO_MAP[domain];
    const suggestion = `${local}@${suggestedDomain}`;
    return {
      valid: false,
      normalized,
      domain,
      suggestion,
      error: `Did you mean ${suggestion}? Please check the email domain spelling.`,
    };
  }

  if (RESERVED_INVALID_DOMAINS.has(domain)) {
    return {
      valid: false,
      normalized,
      domain,
      error: 'Please enter your real email address — test/example domains are not allowed.',
    };
  }

  if (DISPOSABLE_DOMAINS.has(domain)) {
    return {
      valid: false,
      normalized,
      domain,
      error: 'Temporary or disposable email addresses are not permitted.',
    };
  }

  return { valid: true, normalized, domain };
}

export function maskEmailAddress(email: string): string {
  const clean = normalizeEmailInput(email);
  const atIdx = clean.indexOf('@');
  if (atIdx <= 0) return 'your email address';
  const local = clean.slice(0, atIdx);
  const domain = clean.slice(atIdx + 1);
  if (local.length <= 2) {
    return `${local[0]}*@${domain}`;
  }
  const visibleStart = local.slice(0, 2);
  const visibleEnd = local.length >= 5 ? local.slice(-1) : '';
  const stars = '*'.repeat(Math.min(5, Math.max(2, local.length - visibleStart.length - visibleEnd.length)));
  return `${visibleStart}${stars}${visibleEnd}@${domain}`;
}

export function validateUserPassword(password: string): string | null {
  if (typeof password !== 'string' || password.length < 8) {
    return 'Password must be at least 8 characters long.';
  }
  if (password.length > 128) {
    return 'Password must be shorter than 128 characters.';
  }
  return null;
}
