import { unstable_noStore as noStore } from 'next/cache';
import { supabaseAdmin } from '@/lib/supabase-admin';

const ADMIN_PRIVATE_BUCKET = 'zono-admin-private';
const LOGS_OBJECT = 'audit-logs.json';
const DELETED_OBJECT = 'deleted-accounts.json';
const PREFS_OBJECT = 'admin-preferences.json';
const ALERTS_OBJECT = 'admin-alerts.json';

const MAX_AUDIT_LOGS = 500;
const MAX_DELETED_HISTORY = 500;
const MAX_ALERTS = 50;

let bucketEnsured = false;

export interface AdminAuditLogEntry {
  id: string;
  admin_id: string | null;
  action: string;
  target_user_id?: string | null;
  target_label?: string | null;
  details?: Record<string, any>;
  ip_address?: string | null;
  created_at: string;
}

export interface DeletedAccountEntry {
  id: string;
  original_user_id: string;
  username: string;
  display_name: string | null;
  phone: string | null;
  deleted_by: string | null;
  action_type?: 'admin_permanent_delete' | 'user_self_delete';
  status?: 'permanently_deleted';
  reason: string | null;
  deleted_at: string;
}

export interface AdminPreferences {
  theme: 'light' | 'dark' | 'system';
  auto_lock_minutes: number;
  compact_sidebar: boolean;
  updated_at: string;
}

export interface AdminSystemAlert {
  id: string;
  type: 'info' | 'warning' | 'security' | 'danger';
  title: string;
  message: string;
  created_at: string;
  read?: boolean;
}

const DEFAULT_PREFS: AdminPreferences = {
  theme: 'dark',
  auto_lock_minutes: 15,
  compact_sidebar: false,
  updated_at: new Date().toISOString(),
};

async function ensurePrivateBucket(): Promise<void> {
  if (bucketEnsured) return;
  try {
    const { data: buckets } = await supabaseAdmin.storage.listBuckets();
    const exists = (buckets || []).some((b) => b.name === ADMIN_PRIVATE_BUCKET);
    if (!exists) {
      await supabaseAdmin.storage.createBucket(ADMIN_PRIVATE_BUCKET, {
        public: false,
      });
    }
    bucketEnsured = true;
  } catch {
    // Retry next call if transient
  }
}

async function readJsonObject<T>(objectPath: string, fallback: T): Promise<T> {
  await ensurePrivateBucket();
  try {
    const { data, error } = await supabaseAdmin.storage
      .from(ADMIN_PRIVATE_BUCKET)
      .download(objectPath);
    if (error || !data) return fallback;
    const text = await data.text();
    return JSON.parse(text) as T;
  } catch {
    return fallback;
  }
}

async function writeJsonObject<T>(objectPath: string, payload: T): Promise<void> {
  await ensurePrivateBucket();
  const body = Buffer.from(JSON.stringify(payload), 'utf8');
  await supabaseAdmin.storage.from(ADMIN_PRIVATE_BUCKET).upload(objectPath, body, {
    contentType: 'application/json',
    upsert: true,
    cacheControl: '0',
  });
}

function makeUuidLike(): string {
  if (typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function') {
    return crypto.randomUUID();
  }
  return `${Date.now()}-${Math.random().toString(36).slice(2, 10)}`;
}

/**
 * Appends an audit event to `public.admin_audit_logs` (if migrated) AND mirrors to the
 * strictly private service-role-only storage vault so audit logs always persist cleanly.
 */
export async function recordAdminAuditLog(entry: {
  adminId: string | null;
  action: string;
  targetUserId?: string | null;
  targetLabel?: string | null;
  details?: Record<string, any>;
  ipAddress?: string | null;
}): Promise<AdminAuditLogEntry> {
  const record: AdminAuditLogEntry = {
    id: makeUuidLike(),
    admin_id: entry.adminId,
    action: entry.action,
    target_user_id: entry.targetUserId ?? null,
    target_label: entry.targetLabel ?? null,
    details: entry.details ?? {},
    ip_address: entry.ipAddress ?? null,
    created_at: new Date().toISOString(),
  };

  try {
    const { error } = await supabaseAdmin.from('admin_audit_logs').insert({
      id: record.id,
      admin_id: record.admin_id,
      action: record.action,
      target_user_id: record.target_user_id,
      target_label: record.target_label,
      details: record.details,
      ip_address: record.ip_address,
      created_at: record.created_at,
    });
    if (!error) {
      return record;
    }
  } catch {}

  try {
    const existing = await readJsonObject<AdminAuditLogEntry[]>(LOGS_OBJECT, []);
    const next = [record, ...existing].slice(0, MAX_AUDIT_LOGS);
    await writeJsonObject(LOGS_OBJECT, next);
  } catch {}

  return record;
}

export async function listAdminAuditLogs(limit = 100): Promise<AdminAuditLogEntry[]> {
  try {
    const { data, error } = await supabaseAdmin
      .from('admin_audit_logs')
      .select('*')
      .order('created_at', { ascending: false })
      .limit(limit);
    if (!error && Array.isArray(data)) {
      return data as AdminAuditLogEntry[];
    }
  } catch {}

  const stored = await readJsonObject<AdminAuditLogEntry[]>(LOGS_OBJECT, []);
  return stored.slice(0, limit);
}

/**
 * Records strictly account-level deletion metadata (never private messages or passwords).
 */
export async function recordDeletedAccount(entry: {
  originalUserId: string;
  username: string;
  displayName?: string | null;
  phone?: string | null;
  deletedBy?: string | null;
  actionType?: 'admin_permanent_delete' | 'user_self_delete';
  reason?: string | null;
}): Promise<DeletedAccountEntry> {
  const record: DeletedAccountEntry = {
    id: makeUuidLike(),
    original_user_id: entry.originalUserId,
    username: entry.username,
    display_name: entry.displayName ?? null,
    phone: entry.phone ?? null,
    deleted_by: entry.deletedBy ?? null,
    action_type: entry.actionType || 'admin_permanent_delete',
    status: 'permanently_deleted',
    reason: entry.reason ?? 'Permanent removal by Super Admin',
    deleted_at: new Date().toISOString(),
  };

  try {
    const { error } = await supabaseAdmin.from('deleted_accounts_history').insert({
      id: record.id,
      original_user_id: record.original_user_id,
      username: record.username,
      display_name: record.display_name,
      phone: record.phone,
      deleted_by: record.deleted_by,
      reason: record.reason,
      deleted_at: record.deleted_at,
    });
    if (!error) {
      // Also mirror cleanly into private storage fallback so counts match even across views
      try {
        const existing = await readJsonObject<DeletedAccountEntry[]>(DELETED_OBJECT, []);
        const filtered = existing.filter((r) => r.original_user_id !== record.original_user_id);
        await writeJsonObject(DELETED_OBJECT, [record, ...filtered].slice(0, MAX_DELETED_HISTORY));
      } catch {}
      return record;
    }
  } catch {}

  try {
    const existing = await readJsonObject<DeletedAccountEntry[]>(DELETED_OBJECT, []);
    const filtered = existing.filter((r) => r.original_user_id !== record.original_user_id);
    const next = [record, ...filtered].slice(0, MAX_DELETED_HISTORY);
    await writeJsonObject(DELETED_OBJECT, next);
  } catch {}

  return record;
}

export async function listDeletedAccounts(limit = 200): Promise<{
  records: DeletedAccountEntry[];
  totalCount: number;
}> {
  noStore();
  try {
    const { data, count, error } = await supabaseAdmin
      .from('deleted_accounts_history')
      .select('*', { count: 'exact' })
      .order('deleted_at', { ascending: false })
      .limit(limit);
    if (!error && Array.isArray(data)) {
      return {
        records: (data as DeletedAccountEntry[]).map((r) => ({
          ...r,
          action_type: r.action_type || 'admin_permanent_delete',
          status: r.status || 'permanently_deleted',
        })),
        totalCount: typeof count === 'number' ? count : data.length,
      };
    }
  } catch {}

  const stored = await readJsonObject<DeletedAccountEntry[]>(DELETED_OBJECT, []);
  // Deduplicate by original_user_id while reconciling any historical DELETE_USER audit entries missing from deleted-accounts
  const dedupedMap = new Map<string, DeletedAccountEntry>();
  for (const r of stored) {
    if (r?.original_user_id && !dedupedMap.has(r.original_user_id)) {
      dedupedMap.set(r.original_user_id, {
        ...r,
        action_type: r.action_type || (r.deleted_by === r.original_user_id ? 'user_self_delete' : 'admin_permanent_delete'),
        status: r.status || 'permanently_deleted',
      });
    }
  }
  try {
    const auditLogs = await readJsonObject<AdminAuditLogEntry[]>(LOGS_OBJECT, []);
    let changed = false;
    for (const log of auditLogs) {
      if (log.action === 'DELETE_USER' && log.target_user_id && !dedupedMap.has(log.target_user_id)) {
        const label = String(log.target_label || '');
        const unameMatch = label.match(/@([A-Za-z0-9_.-]+)\)/);
        const dname = label.replace(/\s*\(@[^)]+\)\s*$/, '').trim() || 'Deleted User';
        dedupedMap.set(log.target_user_id, {
          id: log.id || makeUuidLike(),
          original_user_id: log.target_user_id,
          username: unameMatch ? unameMatch[1] : `u_${log.target_user_id.slice(0, 8)}`,
          display_name: dname,
          phone: log.details?.phone || null,
          deleted_by: log.admin_id || null,
          action_type: 'admin_permanent_delete',
          status: 'permanently_deleted',
          reason: log.details?.reason || 'Permanent removal by Super Admin',
          deleted_at: log.created_at,
        });
        changed = true;
      }
    }
    if (changed) {
      const reconciled = Array.from(dedupedMap.values())
        .sort((a, b) => new Date(b.deleted_at).getTime() - new Date(a.deleted_at).getTime())
        .slice(0, MAX_DELETED_HISTORY);
      await writeJsonObject(DELETED_OBJECT, reconciled).catch(() => {});
    }
  } catch {}

  const list = Array.from(dedupedMap.values()).sort(
    (a, b) => new Date(b.deleted_at).getTime() - new Date(a.deleted_at).getTime()
  );
  return {
    records: list.slice(0, limit),
    totalCount: list.length,
  };
}

/**
 * Broadcasts real-time control-plane updates to connected Super Admin sessions.
 */
export async function broadcastAdminSync(
  event: 'user_registered' | 'user_deleted' | 'user_updated' | 'alerts_updated',
  payload: Record<string, any> = {}
): Promise<void> {
  try {
    await supabaseAdmin.channel('admin_control_live').httpSend(event, {
      ...payload,
      at: new Date().toISOString(),
    });
  } catch {
    // Non-fatal
  }
}

export async function getAdminPreferences(adminId: string): Promise<AdminPreferences> {
  try {
    const { data, error } = await supabaseAdmin
      .from('admin_settings')
      .select('*')
      .eq('admin_id', adminId)
      .maybeSingle();
    if (!error && data) {
      return {
        theme: (data.theme as AdminPreferences['theme']) || 'dark',
        auto_lock_minutes: Number(data.auto_lock_minutes) || 15,
        compact_sidebar: Boolean(data.compact_sidebar),
        updated_at: data.updated_at || new Date().toISOString(),
      };
    }
  } catch {}

  const stored = await readJsonObject<Record<string, AdminPreferences>>(PREFS_OBJECT, {});
  return stored[adminId] || { ...DEFAULT_PREFS };
}

export async function saveAdminPreferences(
  adminId: string,
  updates: Partial<AdminPreferences>
): Promise<AdminPreferences> {
  const current = await getAdminPreferences(adminId);
  const next: AdminPreferences = {
    theme:
      updates.theme && ['light', 'dark', 'system'].includes(updates.theme)
        ? updates.theme
        : current.theme,
    auto_lock_minutes:
      typeof updates.auto_lock_minutes === 'number' &&
      [5, 10, 15, 30, 60].includes(updates.auto_lock_minutes)
        ? updates.auto_lock_minutes
        : current.auto_lock_minutes,
    compact_sidebar:
      typeof updates.compact_sidebar === 'boolean'
        ? updates.compact_sidebar
        : current.compact_sidebar,
    updated_at: new Date().toISOString(),
  };

  try {
    const { error } = await supabaseAdmin.from('admin_settings').upsert({
      admin_id: adminId,
      theme: next.theme,
      auto_lock_minutes: next.auto_lock_minutes,
      compact_sidebar: next.compact_sidebar,
      updated_at: next.updated_at,
    });
    if (!error) return next;
  } catch {}

  const stored = await readJsonObject<Record<string, AdminPreferences>>(PREFS_OBJECT, {});
  stored[adminId] = next;
  await writeJsonObject(PREFS_OBJECT, stored);
  return next;
}

export async function pushAdminAlert(alert: {
  type: AdminSystemAlert['type'];
  title: string;
  message: string;
}): Promise<AdminSystemAlert> {
  const item: AdminSystemAlert = {
    id: makeUuidLike(),
    type: alert.type,
    title: alert.title,
    message: alert.message,
    created_at: new Date().toISOString(),
    read: false,
  };

  try {
    const existing = await readJsonObject<AdminSystemAlert[]>(ALERTS_OBJECT, []);
    const next = [item, ...existing].slice(0, MAX_ALERTS);
    await writeJsonObject(ALERTS_OBJECT, next);
  } catch {}

  return item;
}

export async function listAdminAlerts(limit = 20): Promise<AdminSystemAlert[]> {
  const stored = await readJsonObject<AdminSystemAlert[]>(ALERTS_OBJECT, []);
  return stored.slice(0, limit);
}

export async function markAllAdminAlertsRead(): Promise<void> {
  const stored = await readJsonObject<AdminSystemAlert[]>(ALERTS_OBJECT, []);
  const next = stored.map((a) => ({ ...a, read: true }));
  await writeJsonObject(ALERTS_OBJECT, next);
}
