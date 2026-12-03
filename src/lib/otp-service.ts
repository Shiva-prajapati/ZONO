import crypto from 'node:crypto';
import { supabaseAdmin } from '@/lib/supabase-admin';
import { sendBrevoTransactionalEmail } from '@/lib/brevo-email';
import { maskEmailAddress, normalizeEmailInput } from '@/lib/email-validation';

const VAULT_BUCKET = 'zono-admin-private';
const CHALLENGE_PREFIX = 'otp-challenges/';
const OTP_TTL_MS = 5 * 60 * 1000; // 5 minutes
const RESEND_COOLDOWN_MS = 60 * 1000; // 60 seconds
const MAX_ATTEMPTS = 5;
const MAX_RESENDS = 4;
const RESET_TOKEN_TTL_MS = 10 * 60 * 1000; // 10 minutes

export type OtpPurpose = 'register' | 'forgot_password' | 'email_change';

export interface OtpChallengeRecord {
  id: string;
  purpose: OtpPurpose;
  user_id: string | null;
  email: string;
  phone: string | null;
  otp_hash: string;
  attempts: number;
  max_attempts: number;
  resend_count: number;
  expires_at: string;
  resend_available_at: string;
  consumed_at: string | null;
  superseded: boolean;
  pending_payload?: Record<string, any> | null;
  reset_token_hash?: string | null;
  reset_token_expires_at?: string | null;
  reset_consumed_at?: string | null;
  ip_address: string | null;
  created_at: string;
}

const inMemoryChallengeMutex = new Map<string, Promise<unknown>>();
let vaultReady = false;

async function withChallengeLock<T>(challengeId: string, fn: () => Promise<T>): Promise<T> {
  const prev = inMemoryChallengeMutex.get(challengeId) || Promise.resolve();
  let release!: () => void;
  const current = new Promise<void>((res) => {
    release = res;
  });
  inMemoryChallengeMutex.set(challengeId, current);
  await prev;
  try {
    return await fn();
  } finally {
    release();
    if (inMemoryChallengeMutex.get(challengeId) === current) {
      inMemoryChallengeMutex.delete(challengeId);
    }
  }
}

async function ensurePrivateVault(): Promise<void> {
  if (vaultReady) return;
  try {
    const { data: buckets } = await supabaseAdmin.storage.listBuckets();
    if (!(buckets || []).some((b) => b.name === VAULT_BUCKET)) {
      await supabaseAdmin.storage.createBucket(VAULT_BUCKET, { public: false });
    }
    vaultReady = true;
  } catch {}
}

function getSecretMaterial(): string {
  const secret = process.env.OTP_HMAC_SECRET?.trim() || process.env.SUPABASE_SERVICE_ROLE_KEY?.trim();
  if (!secret) {
    throw new Error('Server cryptographic secret missing');
  }
  return secret;
}

function getHmacKey(): Buffer {
  return crypto.createHash('sha256').update(`zono:otp-hmac:${getSecretMaterial()}`).digest();
}

function getAesKey(): Buffer {
  return crypto.createHash('sha256').update(`zono:pending-secret:${getSecretMaterial()}`).digest();
}

export function generateSixDigitOtp(): string {
  return String(crypto.randomInt(100000, 1000000));
}

export function hashOtpSecret(
  challengeId: string,
  purpose: OtpPurpose,
  email: string,
  otp: string
): string {
  return crypto
    .createHmac('sha256', getHmacKey())
    .update(`${challengeId}:${purpose}:${normalizeEmailInput(email)}:${otp}`)
    .digest('hex');
}

export function hashResetToken(challengeId: string, resetToken: string): string {
  return crypto
    .createHmac('sha256', getHmacKey())
    .update(`reset:${challengeId}:${resetToken}`)
    .digest('hex');
}

export function timingSafeHexEquals(a: string, b: string): boolean {
  if (!a || !b || a.length !== b.length) return false;
  try {
    return crypto.timingSafeEqual(Buffer.from(a, 'hex'), Buffer.from(b, 'hex'));
  } catch {
    return false;
  }
}

export function encryptPendingSecret(plainText: string): string {
  const iv = crypto.randomBytes(12);
  const cipher = crypto.createCipheriv('aes-256-gcm', getAesKey(), iv);
  const encrypted = Buffer.concat([cipher.update(plainText, 'utf8'), cipher.final()]);
  const tag = cipher.getAuthTag();
  return `${iv.toString('base64url')}.${tag.toString('base64url')}.${encrypted.toString('base64url')}`;
}

export function decryptPendingSecret(packed: string): string {
  const [ivStr, tagStr, dataStr] = String(packed || '').split('.');
  if (!ivStr || !tagStr || !dataStr) throw new Error('Invalid encrypted secret');
  const decipher = crypto.createDecipheriv(
    'aes-256-gcm',
    getAesKey(),
    Buffer.from(ivStr, 'base64url')
  );
  decipher.setAuthTag(Buffer.from(tagStr, 'base64url'));
  const out = Buffer.concat([
    decipher.update(Buffer.from(dataStr, 'base64url')),
    decipher.final(),
  ]);
  return out.toString('utf8');
}

async function saveChallenge(record: OtpChallengeRecord): Promise<void> {
  try {
    const { error } = await supabaseAdmin.from('email_otp_challenges').upsert({
      id: record.id,
      purpose: record.purpose,
      user_id: record.user_id,
      email: record.email,
      phone: record.phone,
      otp_hash: record.otp_hash,
      attempts: record.attempts,
      max_attempts: record.max_attempts,
      resend_count: record.resend_count,
      expires_at: record.expires_at,
      resend_available_at: record.resend_available_at,
      consumed_at: record.consumed_at,
      superseded: record.superseded,
      pending_payload: record.pending_payload || null,
      reset_token_hash: record.reset_token_hash || null,
      reset_token_expires_at: record.reset_token_expires_at || null,
      reset_consumed_at: record.reset_consumed_at || null,
      ip_address: record.ip_address,
      created_at: record.created_at,
    });
    if (!error) return;
  } catch {}

  await ensurePrivateVault();
  await supabaseAdmin.storage
    .from(VAULT_BUCKET)
    .upload(`${CHALLENGE_PREFIX}${record.id}.json`, Buffer.from(JSON.stringify(record), 'utf8'), {
      contentType: 'application/json',
      upsert: true,
      cacheControl: '0',
    });
}

async function loadChallenge(challengeId: string): Promise<OtpChallengeRecord | null> {
  if (!challengeId || !/^[a-f0-9-]{20,64}$/i.test(challengeId)) return null;

  try {
    const { data, error } = await supabaseAdmin
      .from('email_otp_challenges')
      .select('*')
      .eq('id', challengeId)
      .maybeSingle();
    if (!error && data) return data as OtpChallengeRecord;
  } catch {}

  await ensurePrivateVault();
  try {
    const { data, error } = await supabaseAdmin.storage
      .from(VAULT_BUCKET)
      .download(`${CHALLENGE_PREFIX}${challengeId}.json`);
    if (error || !data) return null;
    return JSON.parse(await data.text()) as OtpChallengeRecord;
  } catch {
    return null;
  }
}

async function invalidatePriorChallenges(purpose: OtpPurpose, email: string): Promise<void> {
  const cleanEmail = normalizeEmailInput(email);
  try {
    await supabaseAdmin
      .from('email_otp_challenges')
      .update({ superseded: true })
      .eq('purpose', purpose)
      .eq('email', cleanEmail)
      .is('consumed_at', null)
      .eq('superseded', false);
  } catch {}

  // Best-effort cleanup of stale storage challenge objects
  try {
    await ensurePrivateVault();
    const { data: items } = await supabaseAdmin.storage
      .from(VAULT_BUCKET)
      .list('otp-challenges', { limit: 100 });
    if (Array.isArray(items) && items.length > 0) {
      const now = Date.now();
      const stalePaths: string[] = [];
      for (const item of items) {
        if (!item.name?.endsWith('.json')) continue;
        const created = item.created_at ? new Date(item.created_at).getTime() : 0;
        if (created && now - created > 30 * 60 * 1000) {
          stalePaths.push(`${CHALLENGE_PREFIX}${item.name}`);
        }
      }
      if (stalePaths.length > 0) {
        await supabaseAdmin.storage.from(VAULT_BUCKET).remove(stalePaths);
      }
    }
  } catch {}
}

export async function createAndSendOtpChallenge(params: {
  purpose: OtpPurpose;
  email: string;
  recipientName?: string;
  userId?: string | null;
  phone?: string | null;
  pendingPayload?: Record<string, any> | null;
  ipAddress: string;
}): Promise<{
  ok: boolean;
  challengeId?: string;
  maskedEmail?: string;
  expiresAt?: string;
  resendAvailableAt?: string;
  error?: string;
  status?: number;
}> {
  const cleanEmail = normalizeEmailInput(params.email);
  const challengeId = crypto.randomUUID();
  const otp = generateSixDigitOtp();
  const now = Date.now();
  const expiresAt = new Date(now + OTP_TTL_MS).toISOString();
  const resendAvailableAt = new Date(now + RESEND_COOLDOWN_MS).toISOString();

  await invalidatePriorChallenges(params.purpose, cleanEmail);

  const record: OtpChallengeRecord = {
    id: challengeId,
    purpose: params.purpose,
    user_id: params.userId ?? null,
    email: cleanEmail,
    phone: params.phone ?? null,
    otp_hash: hashOtpSecret(challengeId, params.purpose, cleanEmail, otp),
    attempts: 0,
    max_attempts: MAX_ATTEMPTS,
    resend_count: 0,
    expires_at: expiresAt,
    resend_available_at: resendAvailableAt,
    consumed_at: null,
    superseded: false,
    pending_payload: params.pendingPayload ?? null,
    ip_address: params.ipAddress,
    created_at: new Date(now).toISOString(),
  };

  await saveChallenge(record);

  const mailRes = await sendBrevoTransactionalEmail({
    toEmail: cleanEmail,
    toName: params.recipientName,
    purpose: params.purpose,
    otp,
  });

  if (!mailRes.ok) {
    // Mark un-delivered challenge consumed/superseded immediately so nobody attempts against unsent code
    record.superseded = true;
    await saveChallenge(record).catch(() => {});
    return {
      ok: false,
      status: mailRes.statusCode >= 500 ? 502 : 400,
      error: mailRes.userMessage || 'Unable to deliver verification email.',
    };
  }

  // Anchor OTP expiry and 60s resend cooldown strictly after Brevo delivery acceptance
  const sentAt = Date.now();
  const finalExpiresAt = new Date(sentAt + OTP_TTL_MS).toISOString();
  const finalResendAt = new Date(sentAt + RESEND_COOLDOWN_MS).toISOString();
  record.expires_at = finalExpiresAt;
  record.resend_available_at = finalResendAt;
  await saveChallenge(record);

  return {
    ok: true,
    challengeId,
    maskedEmail: maskEmailAddress(cleanEmail),
    expiresAt: finalExpiresAt,
    resendAvailableAt: finalResendAt,
  };
}

export async function resendOtpForChallenge(params: {
  challengeId: string;
  expectedPurpose: OtpPurpose;
  newEmail?: string;
  recipientName?: string;
}): Promise<{
  ok: boolean;
  maskedEmail?: string;
  expiresAt?: string;
  resendAvailableAt?: string;
  cooldownSec?: number;
  error?: string;
  status?: number;
}> {
  return withChallengeLock(params.challengeId, async () => {
    const existing = await loadChallenge(params.challengeId);
    if (!existing || existing.purpose !== params.expectedPurpose || existing.superseded || existing.consumed_at) {
      return {
        ok: false,
        status: 400,
        error: 'Verification session has expired. Please start again.',
      };
    }

    const now = Date.now();
    const cooldownEnd = new Date(existing.resend_available_at).getTime();
    if (!params.newEmail && !Number.isNaN(cooldownEnd) && now < cooldownEnd) {
      const waitSec = Math.max(1, Math.ceil((cooldownEnd - now) / 1000));
      return {
        ok: false,
        status: 429,
        cooldownSec: waitSec,
        error: `Please wait ${waitSec}s before requesting a new code.`,
      };
    }

    if (existing.resend_count >= MAX_RESENDS) {
      return {
        ok: false,
        status: 429,
        error: 'Maximum resend limit reached. Please start a fresh verification request.',
      };
    }

    const targetEmail = params.newEmail ? normalizeEmailInput(params.newEmail) : existing.email;
    const otp = generateSixDigitOtp();
    const expiresAt = new Date(now + OTP_TTL_MS).toISOString();
    const resendAvailableAt = new Date(now + RESEND_COOLDOWN_MS).toISOString();

    const updated: OtpChallengeRecord = {
      ...existing,
      email: targetEmail,
      otp_hash: hashOtpSecret(existing.id, existing.purpose, targetEmail, otp),
      attempts: 0,
      resend_count: existing.resend_count + 1,
      expires_at: expiresAt,
      resend_available_at: resendAvailableAt,
      pending_payload: existing.pending_payload
        ? { ...existing.pending_payload, email: targetEmail }
        : existing.pending_payload,
    };

    const mailRes = await sendBrevoTransactionalEmail({
      toEmail: targetEmail,
      toName: params.recipientName || existing.pending_payload?.fullName,
      purpose: existing.purpose,
      otp,
    });

    if (!mailRes.ok) {
      return {
        ok: false,
        status: mailRes.statusCode >= 500 ? 502 : 400,
        error: mailRes.userMessage || 'Unable to deliver verification email.',
      };
    }

    await saveChallenge(updated);
    return {
      ok: true,
      maskedEmail: maskEmailAddress(targetEmail),
      expiresAt,
      resendAvailableAt,
    };
  });
}

export async function verifyAndConsumeOtp(params: {
  challengeId: string;
  expectedPurpose: OtpPurpose;
  otp: string;
  userId?: string;
  issueResetToken?: boolean;
}): Promise<{
  ok: boolean;
  challenge?: OtpChallengeRecord;
  resetToken?: string;
  error?: string;
  status?: number;
}> {
  const cleanOtp = String(params.otp || '').replace(/\D/g, '');
  if (cleanOtp.length !== 6) {
    return { ok: false, status: 400, error: 'Please enter the full 6-digit verification code.' };
  }

  return withChallengeLock(params.challengeId, async () => {
    const record = await loadChallenge(params.challengeId);
    if (!record || record.purpose !== params.expectedPurpose) {
      return { ok: false, status: 400, error: 'Invalid or expired verification session.' };
    }
    if (params.userId && record.user_id !== params.userId) {
      return { ok: false, status: 403, error: 'Unauthorized verification session.' };
    }
    if (record.superseded || record.consumed_at) {
      return { ok: false, status: 400, error: 'This code has already been used or replaced.' };
    }
    if (Date.now() > new Date(record.expires_at).getTime()) {
      return { ok: false, status: 400, error: 'Your OTP code has expired. Please request a new one.' };
    }
    if (record.attempts >= record.max_attempts) {
      return {
        ok: false,
        status: 429,
        error: 'Too many incorrect attempts. Please request a fresh verification code.',
      };
    }

    const expectedHash = hashOtpSecret(record.id, record.purpose, record.email, cleanOtp);
    if (!timingSafeHexEquals(expectedHash, record.otp_hash)) {
      const nextAttempts = record.attempts + 1;
      await saveChallenge({
        ...record,
        attempts: nextAttempts,
      });
      const remaining = Math.max(0, record.max_attempts - nextAttempts);
      return {
        ok: false,
        status: 400,
        error:
          remaining > 0
            ? `Incorrect verification code. ${remaining} attempt${remaining === 1 ? '' : 's'} remaining.`
            : 'Too many incorrect attempts. Please request a new code.',
      };
    }

    const nowIso = new Date().toISOString();
    let resetToken: string | undefined;
    let resetTokenHash: string | null = null;
    let resetTokenExpiresAt: string | null = null;

    if (params.issueResetToken) {
      resetToken = crypto.randomBytes(32).toString('hex');
      resetTokenHash = hashResetToken(record.id, resetToken);
      resetTokenExpiresAt = new Date(Date.now() + RESET_TOKEN_TTL_MS).toISOString();
    }

    const consumed: OtpChallengeRecord = {
      ...record,
      consumed_at: nowIso,
      reset_token_hash: resetTokenHash,
      reset_token_expires_at: resetTokenExpiresAt,
    };

    // Persist consumption atomically before returning success
    await saveChallenge(consumed);
    return { ok: true, challenge: consumed, resetToken };
  });
}

export async function consumePasswordResetToken(params: {
  challengeId: string;
  resetToken: string;
}): Promise<{ ok: boolean; challenge?: OtpChallengeRecord; error?: string; status?: number }> {
  return withChallengeLock(params.challengeId, async () => {
    const record = await loadChallenge(params.challengeId);
    if (
      !record ||
      record.purpose !== 'forgot_password' ||
      !record.consumed_at ||
      !record.reset_token_hash ||
      record.reset_consumed_at
    ) {
      return {
        ok: false,
        status: 400,
        error: 'Password reset authorization expired or already used. Please verify a new OTP.',
      };
    }

    const expMs = record.reset_token_expires_at
      ? new Date(record.reset_token_expires_at).getTime()
      : 0;
    if (Date.now() > expMs) {
      return { ok: false, status: 400, error: 'Password reset authorization has expired.' };
    }

    const expectedHash = hashResetToken(record.id, params.resetToken);
    if (!timingSafeHexEquals(expectedHash, record.reset_token_hash)) {
      return { ok: false, status: 403, error: 'Invalid password reset authorization.' };
    }

    const finalized: OtpChallengeRecord = {
      ...record,
      reset_consumed_at: new Date().toISOString(),
    };
    await saveChallenge(finalized);
    return { ok: true, challenge: finalized };
  });
}

/**
 * Checks whether an email or mobile number already belongs to any registered user.
 */
export async function checkAccountDuplicates(params: {
  email?: string;
  phoneDigits?: string;
  excludeUserId?: string;
}): Promise<{ emailTaken: boolean; phoneTaken: boolean }> {
  const cleanEmail = params.email ? normalizeEmailInput(params.email) : '';
  const cleanDigits = params.phoneDigits ? params.phoneDigits.replace(/\D/g, '').slice(-10) : '';
  const internalPhoneEmail = cleanDigits.length === 10 ? `phone_${cleanDigits}@zono.internal` : '';
  const normalizedPhone = cleanDigits.length === 10 ? `+91${cleanDigits}` : '';

  let emailTaken = false;
  let phoneTaken = false;

  const { data: usersData } = await supabaseAdmin.auth.admin.listUsers({ page: 1, perPage: 1000 });
  const authUsers = usersData?.users || [];

  for (const u of authUsers) {
    if (params.excludeUserId && u.id === params.excludeUserId) continue;

    if (internalPhoneEmail && u.email === internalPhoneEmail) {
      phoneTaken = true;
    }

    if (cleanEmail) {
      const appVerifiedEmail = normalizeEmailInput(u.app_metadata?.verified_email || '');
      const metaRecEmail = normalizeEmailInput(u.user_metadata?.recovery_email || '');
      if (
        (u.app_metadata?.email_verified && appVerifiedEmail === cleanEmail) ||
        (metaRecEmail && metaRecEmail === cleanEmail)
      ) {
        emailTaken = true;
      }
    }
  }

  if (normalizedPhone && !phoneTaken) {
    const { data: pPhone } = await supabaseAdmin
      .from('profiles')
      .select('id')
      .eq('phone', normalizedPhone)
      .maybeSingle();
    if (pPhone && pPhone.id !== params.excludeUserId) phoneTaken = true;
  }

  if (cleanEmail && !emailTaken) {
    const { data: pEmail } = await supabaseAdmin
      .from('profiles')
      .select('id')
      .ilike('recovery_email', cleanEmail)
      .limit(1);
    if (Array.isArray(pEmail) && pEmail.some((p) => p.id !== params.excludeUserId)) {
      emailTaken = true;
    }
  }

  return { emailTaken, phoneTaken };
}
