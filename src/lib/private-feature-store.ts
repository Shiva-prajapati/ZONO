import crypto from 'node:crypto';
import { supabaseAdmin } from '@/lib/supabase-admin';
import { getFastConversationLockAndPartnerMeta } from '@/lib/universe-store';

const PRIVATE_BUCKET = 'zono-admin-private';
export const MOMENTS_STORAGE_BUCKET = 'moments';
const MOMENTS_INDEX_PATH = 'status-moments/feed.json';
const MOMENT_TTL_MS = 24 * 60 * 60 * 1000;

let privateBucketReady = false;
let momentsBucketReady = false;
let lastCleanupAt = 0;

const lockQueues = new Map<string, Promise<unknown>>();

export async function withPrivateLock<T>(key: string, fn: () => Promise<T>): Promise<T> {
  const prev = lockQueues.get(key) || Promise.resolve();
  let release!: () => void;
  const next = new Promise<void>((res) => {
    release = res;
  });
  lockQueues.set(key, next);
  await prev;
  try {
    return await fn();
  } finally {
    release();
    if (lockQueues.get(key) === next) {
      lockQueues.delete(key);
    }
  }
}

async function ensurePrivateBucket(): Promise<void> {
  if (privateBucketReady) return;
  try {
    const { data } = await supabaseAdmin.storage.listBuckets();
    if (!(data || []).some((b) => b.name === PRIVATE_BUCKET)) {
      await supabaseAdmin.storage.createBucket(PRIVATE_BUCKET, { public: false });
    }
    privateBucketReady = true;
  } catch {}
}

export async function ensureMomentsBucket(): Promise<void> {
  if (momentsBucketReady) return;
  try {
    const { data } = await supabaseAdmin.storage.listBuckets();
    if (!(data || []).some((b) => b.name === MOMENTS_STORAGE_BUCKET)) {
      await supabaseAdmin.storage.createBucket(MOMENTS_STORAGE_BUCKET, { public: false });
    }
    momentsBucketReady = true;
  } catch {}
}

async function readPrivateJson<T>(objectPath: string, fallback: T): Promise<T> {
  try {
    const { data, error } = await supabaseAdmin.storage.from(PRIVATE_BUCKET).download(objectPath);
    if (error || !data) return fallback;
    return JSON.parse(await data.text()) as T;
  } catch {
    return fallback;
  }
}

async function writePrivateJson<T>(objectPath: string, payload: T): Promise<void> {
  await ensurePrivateBucket();
  const buf = Buffer.from(JSON.stringify(payload), 'utf8');
  const { error } = await supabaseAdmin.storage.from(PRIVATE_BUCKET).upload(objectPath, buf, {
    contentType: 'application/json',
    upsert: true,
    cacheControl: '0',
  });
  if (error) {
    throw new Error(error.message || `Failed storing ${objectPath}`);
  }
}

// ==============================================================================
// 1. PER-USER CONVERSATION CLEARED STATE (Strict user isolation)
// ==============================================================================

export type UserChatClearMap = Record<string, string>; // conversationId -> clearedAt ISO

export async function getUserChatClearMap(userId: string): Promise<UserChatClearMap> {
  return readPrivateJson<UserChatClearMap>(`user-chat-clear/${userId}.json`, {});
}

export async function markConversationsClearedForUser(
  userId: string,
  conversationIds: string[],
  clearedAtIso = new Date().toISOString()
): Promise<UserChatClearMap> {
  return withPrivateLock(`chat_clear_${userId}`, async () => {
    const existing = await readPrivateJson<UserChatClearMap>(`user-chat-clear/${userId}.json`, {});
    const updated: UserChatClearMap = { ...existing };
    for (const cid of conversationIds) {
      if (cid) updated[cid] = clearedAtIso;
    }
    await writePrivateJson(`user-chat-clear/${userId}.json`, updated);

    // Best-effort sync to PostgreSQL cleared_at column if migrated
    try {
      await supabaseAdmin
        .from('conversation_members')
        .update({ cleared_at: clearedAtIso })
        .eq('user_id', userId)
        .in('conversation_id', conversationIds);
    } catch {}

    return updated;
  });
}

// ==============================================================================
// 2. PER-USER CALL HISTORY VISIBILITY (Private clear/delete per user account)
// ==============================================================================

export interface UserCallVisibilityState {
  clearedBefore: string | null;
  hiddenCallIds: string[];
}

export async function getUserCallVisibility(userId: string): Promise<UserCallVisibilityState> {
  return readPrivateJson<UserCallVisibilityState>(`user-call-visibility/${userId}.json`, {
    clearedBefore: null,
    hiddenCallIds: [],
  });
}

export async function hideCallRecordsForUser(
  userId: string,
  opts: { mode: 'selected' | 'clear_all'; callIds?: string[] }
): Promise<UserCallVisibilityState> {
  return withPrivateLock(`call_vis_${userId}`, async () => {
    const existing = await getUserCallVisibility(userId);
    const next: UserCallVisibilityState =
      opts.mode === 'clear_all'
        ? { clearedBefore: new Date().toISOString(), hiddenCallIds: [] }
        : {
            clearedBefore: existing.clearedBefore,
            hiddenCallIds: Array.from(new Set([...existing.hiddenCallIds, ...(opts.callIds || [])])).slice(-600),
          };
    await writePrivateJson(`user-call-visibility/${userId}.json`, next);
    return next;
  });
}

// ==============================================================================
// 3. 24-HOUR PHOTO-ONLY MOMENTS FEED (Strict Privacy & Auto Cleanup)
// ==============================================================================

export type MomentAudience = 'contacts' | 'selected' | 'partner';

export interface StoredStatusMoment {
  id: string;
  userId: string;
  storagePath: string;
  mimeType: string;
  caption: string;
  audience: MomentAudience;
  selectedViewerIds: string[];
  reactionUserIds: string[];
  views: Array<{ userId: string; viewedAt: string }>;
  createdAt: string;
  expiresAt: string;
}

export async function cleanupExpiredStatusMomentsIfNeeded(force = false): Promise<StoredStatusMoment[]> {
  const nowMs = Date.now();
  if (!force && nowMs - lastCleanupAt < 120_000) {
    const raw = await readPrivateJson<StoredStatusMoment[]>(MOMENTS_INDEX_PATH, []);
    return raw.filter((m) => new Date(m.expiresAt).getTime() > nowMs);
  }

  return withPrivateLock('status_moments_feed', async () => {
    lastCleanupAt = Date.now();
    const list = await readPrivateJson<StoredStatusMoment[]>(MOMENTS_INDEX_PATH, []);
    const active: StoredStatusMoment[] = [];
    const expiredPaths: string[] = [];

    for (const item of list) {
      if (new Date(item.expiresAt).getTime() > lastCleanupAt) {
        active.push(item);
      } else if (item.storagePath) {
        expiredPaths.push(item.storagePath);
      }
    }

    if (expiredPaths.length > 0) {
      await writePrivateJson(MOMENTS_INDEX_PATH, active);
      supabaseAdmin.storage
        .from(MOMENTS_STORAGE_BUCKET)
        .remove(expiredPaths)
        .catch(() => null);
    }

    return active;
  });
}

export async function resolveUserMomentRelationships(userId: string): Promise<{
  partnerId: string | null;
  contactIds: Set<string>;
  blockedIds: Set<string>;
  nicknameMap: Map<string, string>;
}> {
  const [convsRes, blocksRes, coupleRes, memberRes] = await Promise.all([
    supabaseAdmin
      .from('conversations')
      .select('id, user1_id, user2_id')
      .or(`user1_id.eq.${userId},user2_id.eq.${userId}`),
    supabaseAdmin
      .from('user_blocks')
      .select('blocker_id, blocked_id')
      .or(`blocker_id.eq.${userId},blocked_id.eq.${userId}`),
    supabaseAdmin
      .from('couple_spaces')
      .select('user1_id, user2_id, status')
      .or(`user1_id.eq.${userId},user2_id.eq.${userId}`)
      .limit(5),
    supabaseAdmin
      .from('conversation_members')
      .select('conversation_id, partner_nickname')
      .eq('user_id', userId),
  ]);

  const blockedIds = new Set<string>();
  for (const b of blocksRes.data || []) {
    if (b.blocker_id === userId) blockedIds.add(b.blocked_id);
    if (b.blocked_id === userId) blockedIds.add(b.blocker_id);
  }

  const nickByConv = new Map<string, string>();
  for (const m of memberRes.data || []) {
    if (m.partner_nickname) nickByConv.set(m.conversation_id, m.partner_nickname);
  }

  const contactIds = new Set<string>();
  const nicknameMap = new Map<string, string>();
  for (const c of convsRes.data || []) {
    const otherId = c.user1_id === userId ? c.user2_id : c.user1_id;
    if (otherId && !blockedIds.has(otherId)) {
      contactIds.add(otherId);
      const nick = nickByConv.get(c.id);
      if (nick) nicknameMap.set(otherId, nick);
    }
  }

  let partnerId: string | null = null;
  const activeCouple = (coupleRes.data || []).find((r: any) => r.status === 'active' || !r.status);
  if (activeCouple) {
    const pid = activeCouple.user1_id === userId ? activeCouple.user2_id : activeCouple.user1_id;
    if (pid && !blockedIds.has(pid)) partnerId = pid;
  }

  if (partnerId) contactIds.add(partnerId);

  return { partnerId, contactIds, blockedIds, nicknameMap };
}

export async function getAuthorActivePartnerId(authorId: string): Promise<string | null> {
  try {
    const { data } = await supabaseAdmin
      .from('couple_spaces')
      .select('user1_id, user2_id, status')
      .or(`user1_id.eq.${authorId},user2_id.eq.${authorId}`)
      .limit(5);
    const active = (data || []).find((r: any) => r.status === 'active' || !r.status);
    if (!active) return null;
    return active.user1_id === authorId ? active.user2_id : active.user1_id;
  } catch {
    return null;
  }
}

export function canUserAccessMoment(params: {
  moment: StoredStatusMoment;
  viewerId: string;
  viewerContactIds: Set<string>;
  viewerBlockedIds: Set<string>;
  authorPartnerId: string | null;
}): boolean {
  const { moment, viewerId, viewerContactIds, viewerBlockedIds, authorPartnerId } = params;
  if (new Date(moment.expiresAt).getTime() <= Date.now()) return false;
  if (moment.userId === viewerId) return true;
  if (viewerBlockedIds.has(moment.userId)) return false;

  if (moment.audience === 'partner') {
    return authorPartnerId === viewerId;
  }
  if (moment.audience === 'selected') {
    return moment.selectedViewerIds.includes(viewerId) && viewerContactIds.has(moment.userId);
  }
  return viewerContactIds.has(moment.userId);
}

export async function createStatusMomentRecord(params: {
  userId: string;
  storagePath: string;
  mimeType: string;
  caption?: string;
  audience: MomentAudience;
  selectedViewerIds?: string[];
}): Promise<StoredStatusMoment> {
  return withPrivateLock('status_moments_feed', async () => {
    const existing = await readPrivateJson<StoredStatusMoment[]>(MOMENTS_INDEX_PATH, []);
    const now = Date.now();
    const active = existing.filter((m) => new Date(m.expiresAt).getTime() > now);
    const record: StoredStatusMoment = {
      id: crypto.randomUUID(),
      userId: params.userId,
      storagePath: params.storagePath,
      mimeType: params.mimeType || 'image/webp',
      caption: (params.caption || '').trim().slice(0, 220),
      audience: params.audience,
      selectedViewerIds: Array.from(new Set(params.selectedViewerIds || [])).filter(
        (id) => id && id !== params.userId
      ),
      reactionUserIds: [],
      views: [],
      createdAt: new Date(now).toISOString(),
      expiresAt: new Date(now + MOMENT_TTL_MS).toISOString(),
    };
    await writePrivateJson(MOMENTS_INDEX_PATH, [record, ...active]);
    return record;
  });
}

export async function signMomentPhotoUrl(storagePath: string): Promise<string | null> {
  if (!storagePath) return null;
  try {
    const { data, error } = await supabaseAdmin.storage
      .from(MOMENTS_STORAGE_BUCKET)
      .createSignedUrl(storagePath, 3600);
    if (error || !data?.signedUrl) return null;
    return data.signedUrl;
  } catch {
    return null;
  }
}

export async function recordStatusMomentAction(params: {
  momentId: string;
  viewerId: string;
  action: 'view' | 'react';
}): Promise<{ ok: boolean; moment?: StoredStatusMoment; liked?: boolean; error?: string; status?: number }> {
  return withPrivateLock('status_moments_feed', async () => {
    const list = await readPrivateJson<StoredStatusMoment[]>(MOMENTS_INDEX_PATH, []);
    const nowIso = new Date().toISOString();
    const idx = list.findIndex((m) => m.id === params.momentId);
    if (idx === -1) return { ok: false, status: 404, error: 'Moment not found or expired' };

    const target = { ...list[idx] };
    if (new Date(target.expiresAt).getTime() <= Date.now()) {
      return { ok: false, status: 410, error: 'This moment has expired' };
    }

    const [rel, authorPartnerId] = await Promise.all([
      resolveUserMomentRelationships(params.viewerId),
      target.audience === 'partner' ? getAuthorActivePartnerId(target.userId) : Promise.resolve(null),
    ]);

    if (
      !canUserAccessMoment({
        moment: target,
        viewerId: params.viewerId,
        viewerContactIds: rel.contactIds,
        viewerBlockedIds: rel.blockedIds,
        authorPartnerId,
      })
    ) {
      return { ok: false, status: 403, error: 'Not authorized to view this moment' };
    }

    let liked: boolean | undefined;
    if (params.action === 'view') {
      if (target.userId !== params.viewerId && !target.views.some((v) => v.userId === params.viewerId)) {
        target.views = [...target.views, { userId: params.viewerId, viewedAt: nowIso }];
        list[idx] = target;
        await writePrivateJson(MOMENTS_INDEX_PATH, list);
      }
    } else if (params.action === 'react') {
      const set = new Set(target.reactionUserIds || []);
      if (set.has(params.viewerId)) {
        set.delete(params.viewerId);
        liked = false;
      } else {
        set.add(params.viewerId);
        liked = true;
      }
      target.reactionUserIds = Array.from(set);
      list[idx] = target;
      await writePrivateJson(MOMENTS_INDEX_PATH, list);
    }

    return { ok: true, moment: target, liked };
  });
}

export async function deleteStatusMomentByOwner(params: {
  momentId: string;
  userId: string;
}): Promise<{ ok: boolean; status?: number; error?: string }> {
  return withPrivateLock('status_moments_feed', async () => {
    const list = await readPrivateJson<StoredStatusMoment[]>(MOMENTS_INDEX_PATH, []);
    const target = list.find((m) => m.id === params.momentId);
    if (!target) return { ok: false, status: 404, error: 'Moment not found' };
    if (target.userId !== params.userId) {
      return { ok: false, status: 403, error: 'You can only delete your own moments' };
    }

    const next = list.filter((m) => m.id !== params.momentId);
    await writePrivateJson(MOMENTS_INDEX_PATH, next);
    if (target.storagePath) {
      await supabaseAdmin.storage
        .from(MOMENTS_STORAGE_BUCKET)
        .remove([target.storagePath])
        .catch(() => null);
    }
    return { ok: true };
  });
}
