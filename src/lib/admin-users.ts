import { unstable_noStore as noStore } from 'next/cache';
import { supabaseAdmin } from '@/lib/supabase-admin';
import { isDbOnlineFresh } from '@/lib/presence-utils';
import { isSuperAdminUser, isUserAccountSuspended } from '@/lib/admin-auth';
import { listDeletedAccounts } from '@/lib/admin-store';

export interface AdminUserAccountRecord {
  id: string;
  username: string;
  display_name: string;
  phone: string;
  email: string | null;
  email_verified: boolean;
  email_verified_at: string | null;
  avatar_url: string | null;
  bio: string;
  gender: string;
  created_at: string;
  last_seen_at: string | null;
  last_sign_in_at: string | null;
  is_online: boolean;
  status: 'active' | 'suspended';
  suspended_at: string | null;
  suspended_reason: string | null;
  last_force_logout_at: string | null;
  discoverable: boolean;
  push_enabled?: boolean;
}

export interface AdminDashboardStats {
  totalUsers: number;
  onlineUsers: number;
  offlineUsers: number;
  newToday: number;
  newThisWeek: number;
  newThisMonth: number;
  suspendedUsers: number;
  deletedUsers: number;
  verifiedEmailUsers: number;
  unverifiedEmailUsers: number;
  computedAt: string;
}

async function fetchAllAuthUsers(): Promise<any[]> {
  const collected: any[] = [];
  let page = 1;
  while (page <= 20) {
    const { data, error } = await supabaseAdmin.auth.admin.listUsers({
      page,
      perPage: 1000,
    });
    if (error || !data?.users?.length) break;
    collected.push(...data.users);
    if (data.users.length < 1000) break;
    page += 1;
  }
  return collected;
}

function mapMergedAccount(authUser: any, profile: any | undefined): AdminUserAccountRecord {
  const userMeta = authUser.user_metadata || {};
  const appMeta = authUser.app_metadata || {};
  const suspended = isUserAccountSuspended(authUser);

  const createdAt = profile?.created_at || authUser.created_at || new Date().toISOString();
  const lastSeenAt = profile?.last_seen_at || authUser.last_sign_in_at || createdAt;
  const isOnline = suspended
    ? false
    : isDbOnlineFresh(profile?.is_online, profile?.last_seen_at, true);

  const emailVerified = Boolean(appMeta.email_verified === true && appMeta.verified_email);
  const resolvedEmail =
    (emailVerified ? String(appMeta.verified_email) : null) ||
    profile?.recovery_email ||
    userMeta.recovery_email ||
    null;

  return {
    id: authUser.id,
    username: profile?.username || userMeta.username || `u_${String(authUser.id).slice(0, 8)}`,
    display_name:
      profile?.display_name || userMeta.display_name || 'ZONO User',
    phone: profile?.phone || userMeta.phone || '',
    email: resolvedEmail,
    email_verified: emailVerified,
    email_verified_at: emailVerified ? appMeta.email_verified_at || null : null,
    avatar_url: profile?.avatar_url ?? userMeta.avatar_url ?? null,
    bio: profile?.bio || userMeta.bio || '',
    gender: profile?.gender || userMeta.gender || 'Prefer not to say',
    created_at: createdAt,
    last_seen_at: lastSeenAt,
    last_sign_in_at: authUser.last_sign_in_at || null,
    is_online: isOnline,
    status: suspended ? 'suspended' : 'active',
    suspended_at: appMeta.suspended_at || null,
    suspended_reason: appMeta.suspended_reason || null,
    last_force_logout_at: appMeta.last_force_logout_at || null,
    discoverable: profile?.discoverable !== false,
  };
}

/**
 * Fetches strictly account-level ZONO user records (never messages, chats, media, or passwords).
 * Excludes Super Admin accounts from regular user moderation lists & counts.
 */
export async function listManagedUserAccounts(): Promise<AdminUserAccountRecord[]> {
  noStore();
  const [authUsers, profilesRes] = await Promise.all([
    fetchAllAuthUsers(),
    supabaseAdmin
      .from('profiles')
      .select(
        'id, phone, username, display_name, gender, avatar_url, bio, recovery_email, is_online, last_seen_at, discoverable, created_at, updated_at'
      )
      .limit(5000),
  ]);

  const profileMap = new Map<string, any>();
  if (!profilesRes.error && Array.isArray(profilesRes.data)) {
    for (const p of profilesRes.data) {
      profileMap.set(p.id, p);
    }
  }

  return authUsers
    .filter((u) => !u.deleted_at && u.app_metadata?.deleted !== true && !isSuperAdminUser(u))
    .map((u) => mapMergedAccount(u, profileMap.get(u.id)));
}

export async function getManagedUserById(userId: string): Promise<{
  account: AdminUserAccountRecord | null;
  authUser: any | null;
}> {
  const [{ data: authRes, error: authErr }, { data: profile }] = await Promise.all([
    supabaseAdmin.auth.admin.getUserById(userId),
    supabaseAdmin
      .from('profiles')
      .select(
        'id, phone, username, display_name, gender, avatar_url, bio, recovery_email, is_online, last_seen_at, discoverable, created_at, updated_at'
      )
      .eq('id', userId)
      .maybeSingle(),
  ]);

  if (authErr || !authRes?.user) {
    return { account: null, authUser: null };
  }

  const pushRes = await supabaseAdmin
    .from('push_subscriptions')
    .select('id', { count: 'exact', head: true })
    .eq('user_id', userId);

  const mapped = mapMergedAccount(authRes.user, profile || undefined);
  mapped.push_enabled = (pushRes.count || 0) > 0;
  return { account: mapped, authUser: authRes.user };
}

export async function computeAdminDashboardStats(
  accountsInput?: AdminUserAccountRecord[]
): Promise<AdminDashboardStats> {
  const [accounts, deletedInfo] = await Promise.all([
    accountsInput ? Promise.resolve(accountsInput) : listManagedUserAccounts(),
    listDeletedAccounts(1),
  ]);

  const now = new Date();
  const startOfToday = new Date(now.getFullYear(), now.getMonth(), now.getDate()).getTime();
  const weekAgoMs = now.getTime() - 7 * 24 * 60 * 60 * 1000;
  const monthAgoMs = now.getTime() - 30 * 24 * 60 * 60 * 1000;

  let onlineUsers = 0;
  let suspendedUsers = 0;
  let newToday = 0;
  let newThisWeek = 0;
  let newThisMonth = 0;
  let verifiedEmailUsers = 0;

  for (const acc of accounts) {
    if (acc.status === 'suspended') {
      suspendedUsers += 1;
    } else if (acc.is_online) {
      onlineUsers += 1;
    }
    if (acc.email_verified) {
      verifiedEmailUsers += 1;
    }

    const createdMs = new Date(acc.created_at).getTime();
    if (!Number.isNaN(createdMs)) {
      if (createdMs >= startOfToday) newToday += 1;
      if (createdMs >= weekAgoMs) newThisWeek += 1;
      if (createdMs >= monthAgoMs) newThisMonth += 1;
    }
  }

  const totalUsers = accounts.length;
  const offlineUsers = Math.max(0, totalUsers - onlineUsers - suspendedUsers);

  return {
    totalUsers,
    onlineUsers,
    offlineUsers,
    newToday,
    newThisWeek,
    newThisMonth,
    suspendedUsers,
    deletedUsers: deletedInfo.totalCount,
    verifiedEmailUsers,
    unverifiedEmailUsers: Math.max(0, totalUsers - verifiedEmailUsers),
    computedAt: now.toISOString(),
  };
}

export function rankAndFilterManagedAccounts(
  accounts: AdminUserAccountRecord[],
  options: {
    query?: string;
    filter?: string;
    sort?: string;
  }
): AdminUserAccountRecord[] {
  const rawQuery = (options.query || '').trim().toLowerCase();
  const digitsQuery = rawQuery.replace(/[^0-9]/g, '');

  const filter = options.filter || 'all';
  const sort = options.sort || 'newest';
  const weekAgoMs = Date.now() - 7 * 24 * 60 * 60 * 1000;

  const filtered = accounts.filter((acc) => {
    if (filter === 'online' && (!acc.is_online || acc.status === 'suspended')) return false;
    if (filter === 'offline' && (acc.is_online || acc.status === 'suspended')) return false;
    if (filter === 'suspended' && acc.status !== 'suspended') return false;
    if (filter === 'verified_email' && !acc.email_verified) return false;
    if (filter === 'unverified_email' && acc.email_verified) return false;
    if (filter === 'recent') {
      const createdMs = new Date(acc.created_at).getTime();
      if (Number.isNaN(createdMs) || createdMs < weekAgoMs) return false;
    }

    if (!rawQuery) return true;

    const name = acc.display_name.toLowerCase();
    const emailLower = (acc.email || '').toLowerCase();
    const phoneDigits = acc.phone.replace(/[^0-9]/g, '');
    const phoneLower = acc.phone.toLowerCase();
    const idLower = acc.id.toLowerCase();

    if (
      name.includes(rawQuery) ||
      emailLower.includes(rawQuery) ||
      phoneLower.includes(rawQuery) ||
      idLower.includes(rawQuery)
    ) {
      return true;
    }

    if (digitsQuery.length >= 2 && phoneDigits.includes(digitsQuery)) {
      return true;
    }

    return false;
  });

  const scoreAccount = (acc: AdminUserAccountRecord): number => {
    if (!rawQuery) return 0;
    const name = acc.display_name.toLowerCase();
    const emailLower = (acc.email || '').toLowerCase();
    const phoneDigits = acc.phone.replace(/[^0-9]/g, '');
    if (
      name === rawQuery ||
      emailLower === rawQuery ||
      (digitsQuery.length >= 6 && phoneDigits.endsWith(digitsQuery))
    ) {
      return 0;
    }
    if (
      name.startsWith(rawQuery) ||
      emailLower.startsWith(rawQuery) ||
      (digitsQuery.length >= 2 && phoneDigits.startsWith(digitsQuery))
    ) {
      return 1;
    }
    return 2;
  };

  filtered.sort((a, b) => {
    if (rawQuery) {
      const scoreDiff = scoreAccount(a) - scoreAccount(b);
      if (scoreDiff !== 0) return scoreDiff;
    }

    if (sort === 'oldest') {
      return new Date(a.created_at).getTime() - new Date(b.created_at).getTime();
    }
    if (sort === 'name') {
      return a.display_name.localeCompare(b.display_name);
    }
    if (sort === 'last_active') {
      const aMs = new Date(a.last_seen_at || a.created_at).getTime();
      const bMs = new Date(b.last_seen_at || b.created_at).getTime();
      return bMs - aMs;
    }
    // default newest first
    return new Date(b.created_at).getTime() - new Date(a.created_at).getTime();
  });

  return filtered;
}
