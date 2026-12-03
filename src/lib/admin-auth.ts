import { createClient } from '@supabase/supabase-js';
import { NextResponse } from 'next/server';
import { supabaseAdmin } from '@/lib/supabase-admin';
import { checkRateLimit, getClientIp } from '@/lib/rate-limit';

export const ADMIN_ROLE_SUPER = 'super_admin';

export interface VerifiedAdminResult {
  user: any | null;
  ip: string;
  errorResponse: NextResponse | null;
}

export function isSuperAdminUser(user: any): boolean {
  if (!user) return false;
  return user.app_metadata?.role === ADMIN_ROLE_SUPER;
}

export function isUserAccountSuspended(user: any): boolean {
  if (!user) return false;
  if (user.app_metadata?.suspended === true) return true;
  if (user.banned_until) {
    const untilMs = new Date(user.banned_until).getTime();
    if (!Number.isNaN(untilMs) && untilMs > Date.now()) {
      return true;
    }
  }
  return false;
}

export function validateStrongPassword(password: string): string | null {
  if (typeof password !== 'string' || password.length < 10) {
    return 'Password must be at least 10 characters long.';
  }
  if (!/[A-Z]/.test(password)) {
    return 'Password must include at least one uppercase letter.';
  }
  if (!/[a-z]/.test(password)) {
    return 'Password must include at least one lowercase letter.';
  }
  if (!/[0-9]/.test(password)) {
    return 'Password must include at least one number.';
  }
  if (!/[^A-Za-z0-9]/.test(password)) {
    return 'Password must include at least one special character (e.g. !@#$%).';
  }
  const lower = password.toLowerCase();
  if (lower.includes('password') || lower.includes('123456') || lower.includes('000000') || lower.includes('qwerty')) {
    return 'Please choose a stronger password that avoids common sequences.';
  }
  return null;
}

/**
 * Verifies the caller's Bearer JWT using Supabase service-role auth, enforces strict
 * `app_metadata.role === 'super_admin'`, checks rate limits, and rejects normal users.
 */
export async function requireSuperAdmin(
  request: Request,
  options: { maxPerMinute?: number; bucketName?: string } = {}
): Promise<VerifiedAdminResult> {
  const ip = getClientIp(request);
  const bucketName = options.bucketName || 'admin_api';
  const maxPerMinute = options.maxPerMinute ?? 120;

  const rl = checkRateLimit(`${bucketName}:ip:${ip}`, maxPerMinute, 60 * 1000);
  if (!rl.allowed) {
    return {
      user: null,
      ip,
      errorResponse: NextResponse.json(
        { error: 'Too many requests. Please wait before retrying.' },
        { status: 429, headers: { 'Retry-After': String(rl.retryAfterSec) } }
      ),
    };
  }

  const authHeader = request.headers.get('authorization');
  if (!authHeader || !authHeader.startsWith('Bearer ')) {
    return {
      user: null,
      ip,
      errorResponse: NextResponse.json({ error: 'Unauthorized' }, { status: 401 }),
    };
  }

  const token = authHeader.slice(7).trim();
  if (!token) {
    return {
      user: null,
      ip,
      errorResponse: NextResponse.json({ error: 'Unauthorized' }, { status: 401 }),
    };
  }

  const {
    data: { user },
    error,
  } = await supabaseAdmin.auth.getUser(token);

  if (error || !user) {
    return {
      user: null,
      ip,
      errorResponse: NextResponse.json({ error: 'Invalid or expired session' }, { status: 401 }),
    };
  }

  if (!isSuperAdminUser(user)) {
    return {
      user: null,
      ip,
      errorResponse: NextResponse.json({ error: 'Forbidden' }, { status: 403 }),
    };
  }

  if (isUserAccountSuspended(user)) {
    return {
      user: null,
      ip,
      errorResponse: NextResponse.json({ error: 'Account is suspended' }, { status: 403 }),
    };
  }

  return { user, ip, errorResponse: null };
}

/**
 * Verifies an admin's current password server-side before destructive actions
 * (permanent deletion, security changes) without touching client storage.
 */
export async function verifyAdminPasswordStepUp(
  email: string,
  password: string,
  ip: string
): Promise<{ ok: boolean; error?: string; status?: number }> {
  const rl = checkRateLimit(`admin_stepup:${ip}:${email}`, 6, 15 * 60 * 1000);
  if (!rl.allowed) {
    return {
      ok: false,
      error: `Too many verification attempts. Try again in ${rl.retryAfterSec}s.`,
      status: 429,
    };
  }

  if (!email || !password || typeof password !== 'string') {
    return { ok: false, error: 'Current password confirmation is required.', status: 400 };
  }

  const supabaseUrl = process.env.NEXT_PUBLIC_SUPABASE_URL;
  const supabaseAnonKey = process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY;
  if (!supabaseUrl || !supabaseAnonKey) {
    return { ok: false, error: 'Server auth configuration missing.', status: 500 };
  }

  const verifyClient = createClient(supabaseUrl, supabaseAnonKey, {
    auth: {
      persistSession: false,
      autoRefreshToken: false,
      detectSessionInUrl: false,
    },
  });

  const { data, error } = await verifyClient.auth.signInWithPassword({
    email,
    password,
  });

  if (error || !data?.user) {
    return { ok: false, error: 'Incorrect administrator password.', status: 403 };
  }

  return { ok: true };
}
