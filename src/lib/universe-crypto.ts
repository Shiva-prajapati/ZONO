import crypto from 'node:crypto';

export type UnlockTokenScope = 'chat_lock' | 'vault_lock';

const UNLOCK_TOKEN_TTL_MS = 15 * 60 * 1000; // 15 minutes max server-side expiry
const SCRYPT_KEYLEN = 64;

function getMasterSecret(): string {
  const secret = process.env.OTP_HMAC_SECRET?.trim() || process.env.SUPABASE_SERVICE_ROLE_KEY?.trim();
  if (!secret) {
    throw new Error('Server cryptographic secret missing');
  }
  return secret;
}

function getSigningKey(scope: UnlockTokenScope): Buffer {
  return crypto
    .createHash('sha256')
    .update(`zono:${scope}:token-signing:${getMasterSecret()}`)
    .digest();
}

export function isValidSixDigitPin(pin: unknown): pin is string {
  return typeof pin === 'string' && /^\d{6}$/.test(pin);
}

export function hashSixDigitPin(pin: string): { hash: string; salt: string } {
  const salt = crypto.randomBytes(16).toString('hex');
  const derived = crypto.scryptSync(pin, salt, SCRYPT_KEYLEN, { N: 16384, r: 8, p: 1 });
  return { hash: derived.toString('hex'), salt };
}

export function verifySixDigitPinHash(pin: string, expectedHashHex: string, salt: string): boolean {
  if (!isValidSixDigitPin(pin) || !expectedHashHex || !salt) return false;
  try {
    const derived = crypto.scryptSync(pin, salt, SCRYPT_KEYLEN, { N: 16384, r: 8, p: 1 });
    const expected = Buffer.from(expectedHashHex, 'hex');
    if (derived.length !== expected.length) return false;
    return crypto.timingSafeEqual(derived, expected);
  } catch {
    return false;
  }
}

export interface SignedUnlockPayload {
  s: UnlockTokenScope;
  u: string; // userId
  t: string; // targetId (conversationId or coupleId)
  v: number; // pinVersion
  exp: number;
}

export function issueScopedUnlockToken(params: {
  scope: UnlockTokenScope;
  userId: string;
  targetId: string;
  pinVersion: number;
  ttlMs?: number;
}): { token: string; expiresAt: number } {
  const expiresAt = Date.now() + (params.ttlMs || UNLOCK_TOKEN_TTL_MS);
  const payload: SignedUnlockPayload = {
    s: params.scope,
    u: params.userId,
    t: params.targetId,
    v: params.pinVersion,
    exp: expiresAt,
  };
  const encoded = Buffer.from(JSON.stringify(payload), 'utf8').toString('base64url');
  const sig = crypto
    .createHmac('sha256', getSigningKey(params.scope))
    .update(encoded)
    .digest('base64url');
  return { token: `${encoded}.${sig}`, expiresAt };
}

export function verifyScopedUnlockToken(
  token: string | null | undefined,
  expected: {
    scope: UnlockTokenScope;
    userId: string;
    targetId: string;
    minPinVersion: number;
  }
): boolean {
  if (!token || typeof token !== 'string') return false;
  const parts = token.split('.');
  if (parts.length !== 2) return false;
  const [encoded, sig] = parts;
  if (!encoded || !sig) return false;

  try {
    const expectedSig = crypto
      .createHmac('sha256', getSigningKey(expected.scope))
      .update(encoded)
      .digest('base64url');
    const a = Buffer.from(sig, 'utf8');
    const b = Buffer.from(expectedSig, 'utf8');
    if (a.length !== b.length || !crypto.timingSafeEqual(a, b)) return false;

    const payload = JSON.parse(Buffer.from(encoded, 'base64url').toString('utf8')) as SignedUnlockPayload;
    if (payload.s !== expected.scope) return false;
    if (payload.u !== expected.userId) return false;
    if (payload.t !== expected.targetId) return false;
    if (Number(payload.v) !== expected.minPinVersion) return false;
    if (typeof payload.exp !== 'number' || Date.now() > payload.exp) return false;
    return true;
  } catch {
    return false;
  }
}

export function getCooldownSecondsForFailures(failures: number): number {
  if (failures < 5) return 0;
  if (failures === 5) return 60;
  if (failures === 6) return 180;
  if (failures === 7) return 300;
  return 600;
}
