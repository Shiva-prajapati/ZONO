import crypto from 'node:crypto';
import { supabaseAdmin } from '@/lib/supabase-admin';
import { parseCallLogMessage } from '@/lib/call-config';
import { sendPushNotificationToUser } from '@/lib/web-push';
import { getUserChatClearMap } from '@/lib/private-feature-store';

const PRIVATE_BUCKET = 'zono-admin-private';
const US_SPACE_PREFIX = 'us-spaces';
const DEFAULT_INVITE_TTL_MS = 24 * 60 * 60 * 1000; // 24 hours
const PLAN_REMINDER_LEAD_MS = 15 * 60 * 1000; // 15 minutes before scheduled UTC time

let privateBucketReady = false;
const spaceLocks = new Map<string, Promise<unknown>>();

export async function withUsSpaceLock<T>(conversationId: string, fn: () => Promise<T>): Promise<T> {
  const prev = spaceLocks.get(conversationId) || Promise.resolve();
  let release!: () => void;
  const current = new Promise<void>((res) => {
    release = res;
  });
  spaceLocks.set(conversationId, current);
  await prev;
  try {
    return await fn();
  } finally {
    release();
    if (spaceLocks.get(conversationId) === current) {
      spaceLocks.delete(conversationId);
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

function getSpaceDocPath(conversationId: string): string {
  return `${US_SPACE_PREFIX}/${conversationId}.json`;
}

function normalizeDoc(parsed: any): StoredUsSpaceDoc {
  return {
    spaces: Array.isArray(parsed?.spaces) ? parsed.spaces : [],
    invites: Array.isArray(parsed?.invites) ? parsed.invites : [],
    timeline: Array.isArray(parsed?.timeline) ? parsed.timeline : [],
    plans: Array.isArray(parsed?.plans) ? parsed.plans : [],
    reminders: Array.isArray(parsed?.reminders) ? parsed.reminders : [],
  };
}

async function readSpaceDoc(conversationId: string): Promise<StoredUsSpaceDoc> {
  const objPath = getSpaceDocPath(conversationId);
  try {
    const { data: signed, error: signErr } = await supabaseAdmin.storage
      .from(PRIVATE_BUCKET)
      .createSignedUrl(objPath, 60);
    if (!signErr && signed?.signedUrl) {
      const sep = signed.signedUrl.includes('?') ? '&' : '?';
      const url = `${signed.signedUrl}${sep}cb=${Date.now()}_${Math.random().toString(36).slice(2, 6)}`;
      const res = await fetch(url, { cache: 'no-store' });
      if (res.ok) {
        return normalizeDoc(await res.json());
      }
      if (res.status === 404 || res.status === 400) return emptyDoc();
    }
    const { data, error } = await supabaseAdmin.storage.from(PRIVATE_BUCKET).download(objPath);
    if (error || !data) return emptyDoc();
    return normalizeDoc(JSON.parse(await data.text()));
  } catch {
    return emptyDoc();
  }
}

async function writeSpaceDoc(conversationId: string, doc: StoredUsSpaceDoc): Promise<void> {
  await ensurePrivateBucket();
  const payload = Buffer.from(JSON.stringify(doc), 'utf8');
  const { error } = await supabaseAdmin.storage
    .from(PRIVATE_BUCKET)
    .upload(getSpaceDocPath(conversationId), payload, {
      contentType: 'application/json',
      upsert: true,
      cacheControl: '0',
    });
  if (error) {
    throw new Error(error.message || 'Failed saving Us Space state');
  }
}

export type UsSpaceStatus = 'pending' | 'accepted' | 'expired' | 'revoked' | 'disconnected';
export type UsInviteStatus = 'pending' | 'accepted' | 'declined' | 'expired' | 'revoked';
export type UsTimelineItemType = 'text' | 'photo' | 'voice';
export type UsPlanType = 'voice' | 'video' | 'date';
export type UsPlanStatus = 'proposed' | 'countered' | 'confirmed' | 'declined' | 'cancelled' | 'completed';
export type UsReminderStatus = 'scheduled' | 'sent' | 'cancelled' | 'superseded';

export interface StoredUsSpace {
  id: string;
  conversationId: string;
  user1Id: string;
  user2Id: string;
  status: UsSpaceStatus;
  epoch: number;
  createdBy: string;
  disconnectedBy?: string | null;
  disconnectedAt?: string | null;
  createdAt: string;
  updatedAt: string;
}

export interface StoredUsInvite {
  id: string;
  spaceId: string;
  conversationId: string;
  senderId: string;
  recipientId: string;
  tokenHash: string;
  status: UsInviteStatus;
  expiresAt: string;
  respondedAt?: string | null;
  respondedBy?: string | null;
  createdAt: string;
}

export interface StoredUsTimelineItem {
  id: string;
  spaceId: string;
  conversationId: string;
  sourceMessageId: string;
  sourceAttachmentId?: string | null;
  itemType: UsTimelineItemType;
  savedByUserId: string;
  senderId: string;
  sharedNote: string;
  sharedNoteUpdatedBy?: string | null;
  sharedNoteUpdatedAt?: string | null;
  mediaBucket?: 'chat-attachments' | null;
  mediaPath?: string | null;
  mediaMime?: string | null;
  durationSeconds?: number | null;
  sourceCreatedAt: string;
  createdAt: string;
  updatedAt: string;
}

export interface StoredUsPlan {
  id: string;
  spaceId: string;
  conversationId: string;
  planType: UsPlanType;
  status: UsPlanStatus;
  proposedByUserId: string;
  lastUpdatedByUserId: string;
  scheduledForUtc: string;
  note: string;
  reminderVersion: number;
  cancelledBy?: string | null;
  cancelledAt?: string | null;
  createdAt: string;
  updatedAt: string;
}

export interface StoredUsReminder {
  id: string;
  planId: string;
  spaceId: string;
  conversationId: string;
  recipientUserId: string;
  reminderVersion: number;
  remindAtUtc: string;
  status: UsReminderStatus;
  dedupKey: string;
  sentAt?: string | null;
  cancelledAt?: string | null;
  createdAt: string;
}

export interface StoredUsSpaceDoc {
  spaces: StoredUsSpace[];
  invites: StoredUsInvite[];
  timeline: StoredUsTimelineItem[];
  plans: StoredUsPlan[];
  reminders: StoredUsReminder[];
}

function emptyDoc(): StoredUsSpaceDoc {
  return { spaces: [], invites: [], timeline: [], plans: [], reminders: [] };
}

function makeHash(raw: string): string {
  return crypto.createHash('sha256').update(raw).digest('hex');
}

function getLatestSpace(doc: StoredUsSpaceDoc): StoredUsSpace | null {
  if (doc.spaces.length === 0) return null;
  const accepted = doc.spaces.find((s) => s.status === 'accepted');
  if (accepted) return accepted;
  const pending = doc.spaces.find((s) => s.status === 'pending');
  if (pending) return pending;
  return [...doc.spaces].sort((a, b) => Date.parse(b.updatedAt) - Date.parse(a.updatedAt))[0] || null;
}

/**
 * Normalizes any expired pending invites and their owning pending spaces deterministically.
 * Returns true if any state changed.
 */
function normalizeExpiredInvites(doc: StoredUsSpaceDoc, nowMs = Date.now()): boolean {
  let dirty = false;
  const nowIso = new Date(nowMs).toISOString();
  for (const inv of doc.invites) {
    if (inv.status === 'pending' && Date.parse(inv.expiresAt) <= nowMs) {
      inv.status = 'expired';
      inv.respondedAt = nowIso;
      dirty = true;
      const owningSpace = doc.spaces.find((s) => s.id === inv.spaceId);
      if (owningSpace && owningSpace.status === 'pending') {
        const hasOtherPending = doc.invites.some(
          (o) => o.spaceId === owningSpace.id && o.status === 'pending' && Date.parse(o.expiresAt) > nowMs
        );
        if (!hasOtherPending) {
          owningSpace.status = 'expired';
          owningSpace.updatedAt = nowIso;
        }
      }
    }
  }
  return dirty;
}

/**
 * Extracts private storage bucket and path from a signed/private attachment URL without exposing public URLs.
 */
export function extractChatAttachmentStorageRef(
  fileUrl?: string | null
): { bucket: 'chat-attachments'; filePath: string } | null {
  if (!fileUrl || typeof fileUrl !== 'string') return null;
  try {
    const u = new URL(fileUrl);
    const marker = '/storage/v1/object/';
    const idx = u.pathname.indexOf(marker);
    if (idx < 0) return null;
    const rest = u.pathname.slice(idx + marker.length);
    // Expected: sign/chat-attachments/conv_<id>/<file> or public/chat-attachments/...
    const parts = rest.split('/').filter(Boolean);
    if (parts.length < 3) return null;
    const bucketIdx = parts[0] === 'sign' || parts[0] === 'public' || parts[0] === 'authenticated' ? 1 : 0;
    const bucket = decodeURIComponent(parts[bucketIdx] || '');
    if (bucket !== 'chat-attachments') return null;
    const filePath = decodeURIComponent(parts.slice(bucketIdx + 1).join('/'));
    if (!filePath || filePath.includes('..')) return null;
    return { bucket: 'chat-attachments', filePath };
  } catch {
    if (fileUrl.startsWith('conv_')) {
      return { bucket: 'chat-attachments', filePath: fileUrl };
    }
    return null;
  }
}

export function checkTimelineMessageEligibility(
  msg: any,
  userId: string,
  clearedAtIso?: string | null
): { eligible: boolean; reason?: string; itemType?: UsTimelineItemType; primaryAttachment?: any } {
  if (!msg) return { eligible: false, reason: 'Message not found' };
  if (msg.is_deleted) return { eligible: false, reason: 'Deleted messages cannot be saved to Our Timeline.' };
  if (Array.isArray(msg.deleted_for_user_ids) && msg.deleted_for_user_ids.includes(userId)) {
    return { eligible: false, reason: 'This message was removed from your chat view.' };
  }
  if (clearedAtIso && Date.parse(msg.created_at) <= Date.parse(clearedAtIso)) {
    return { eligible: false, reason: 'Cleared messages cannot be saved to Our Timeline.' };
  }
  if (msg.expires_at || msg.disappears_at || msg.is_temporary || msg.view_once) {
    return { eligible: false, reason: 'Temporary messages cannot be saved to Our Timeline.' };
  }
  if (parseCallLogMessage(msg.content)) {
    return { eligible: false, reason: 'Call logs cannot be saved to Our Timeline.' };
  }

  const attachments = Array.isArray(msg.attachments) ? msg.attachments : [];
  const photoAtt = attachments.find((a: any) => a?.file_type === 'image');
  if (photoAtt) {
    return { eligible: true, itemType: 'photo', primaryAttachment: photoAtt };
  }
  const voiceAtt = attachments.find((a: any) => a?.file_type === 'audio');
  if (voiceAtt) {
    return { eligible: true, itemType: 'voice', primaryAttachment: voiceAtt };
  }
  if (attachments.length > 0 && !(msg.content || '').trim()) {
    return { eligible: false, reason: 'Only text messages, photos, and voice notes can be saved to Our Timeline.' };
  }
  if ((msg.content || '').trim().length > 0 && attachments.length === 0) {
    return { eligible: true, itemType: 'text' };
  }
  return { eligible: false, reason: 'Only text messages, photos, and voice notes can be saved to Our Timeline.' };
}

async function signTimelineMediaUrl(bucket: 'chat-attachments', filePath: string): Promise<string | null> {
  try {
    const { data, error } = await supabaseAdmin.storage.from(bucket).createSignedUrl(filePath, 900);
    if (error || !data?.signedUrl) return null;
    return data.signedUrl;
  } catch {
    return null;
  }
}

async function isPairBlocked(user1Id: string, user2Id: string): Promise<boolean> {
  const { data } = await supabaseAdmin
    .from('user_blocks')
    .select('blocker_id, blocked_id')
    .or(`blocker_id.eq.${user1Id},blocker_id.eq.${user2Id}`);
  return (data || []).some(
    (b: any) =>
      (b.blocker_id === user1Id && b.blocked_id === user2Id) ||
      (b.blocker_id === user2Id && b.blocked_id === user1Id)
  );
}

/**
 * Best-effort sync to normalized Supabase tables when v8 migration has been applied.
 * Fails silently with zero impact if tables do not yet exist in live DB.
 */
async function syncPostgresBestEffort(fn: () => PromiseLike<unknown>): Promise<void> {
  try {
    await fn();
  } catch {}
}

/**
 * Evaluates scheduled reminders for an accepted Us Space and delivers idempotently
 * via Web Push + returned due-reminder payload. Guarantees no duplicates and skips cancelled/superseded.
 */
async function evaluateDueRemindersInLock(
  doc: StoredUsSpaceDoc,
  activeSpace: StoredUsSpace,
  senderProfilesMap: Map<string, { display_name?: string; avatar_url?: string | null }>
): Promise<{ modified: boolean; dueForViewer: Record<string, StoredUsReminder[]> }> {
  const nowMs = Date.now();
  const nowIso = new Date(nowMs).toISOString();
  let modified = false;
  const dueForViewer: Record<string, StoredUsReminder[]> = {};

  for (const rem of doc.reminders) {
    if (rem.spaceId !== activeSpace.id || rem.status !== 'scheduled') continue;
    const plan = doc.plans.find((p) => p.id === rem.planId);
    if (
      !plan ||
      plan.status !== 'confirmed' ||
      plan.reminderVersion !== rem.reminderVersion ||
      Date.parse(plan.scheduledForUtc) + 15 * 60_000 < nowMs
    ) {
      rem.status = 'cancelled';
      rem.cancelledAt = nowIso;
      modified = true;
      continue;
    }

    if (Date.parse(rem.remindAtUtc) <= nowMs) {
      rem.status = 'sent';
      rem.sentAt = nowIso;
      modified = true;
      if (!dueForViewer[rem.recipientUserId]) dueForViewer[rem.recipientUserId] = [];
      dueForViewer[rem.recipientUserId].push(rem);

      const otherUserId =
        activeSpace.user1Id === rem.recipientUserId ? activeSpace.user2Id : activeSpace.user1Id;
      const otherName = senderProfilesMap.get(otherUserId)?.display_name || 'Your partner';
      const label =
        plan.planType === 'video' ? 'Video Call' : plan.planType === 'voice' ? 'Voice Call' : 'Date Plan';

      sendPushNotificationToUser(rem.recipientUserId, {
        title: `Us Space · ${label}`,
        body: `Scheduled soon with ${otherName}${plan.note ? ` — ${plan.note}` : ''}`,
        icon: senderProfilesMap.get(otherUserId)?.avatar_url || '/icon-v2-192.png',
        badge: '/badge-96.png',
        tag: `zono-plan-rem-${plan.id}-v${plan.reminderVersion}`,
        url: `/chat/${activeSpace.conversationId}?openUsSpace=plans`,
        conversationId: activeSpace.conversationId,
        senderId: otherUserId,
      }).catch(() => {});
    }
  }

  return { modified, dueForViewer };
}

export async function getUsSpaceState(params: {
  conversationId: string;
  userId: string;
  user1Id: string;
  user2Id: string;
}) {
  const { conversationId, userId, user1Id, user2Id } = params;
  const { doc, dueReminders } = await withUsSpaceLock(conversationId, async () => {
    const loaded = await readSpaceDoc(conversationId);
    let dirty = normalizeExpiredInvites(loaded);

    const activeAccepted = loaded.spaces.find((s) => s.status === 'accepted') || null;
    let due: StoredUsReminder[] = [];

    if (activeAccepted) {
      const { data: profs } = await supabaseAdmin
        .from('profiles')
        .select('id, display_name, avatar_url')
        .in('id', [user1Id, user2Id]);
      const profMap = new Map<string, any>();
      for (const p of profs || []) profMap.set(p.id, p);

      const remRes = await evaluateDueRemindersInLock(loaded, activeAccepted, profMap);
      if (remRes.modified) dirty = true;
      due = remRes.dueForViewer[userId] || [];
    }

    if (dirty) {
      await writeSpaceDoc(conversationId, loaded);
    }
    return { doc: loaded, dueReminders: due };
  });

  const currentSpace = getLatestSpace(doc);
  const latestInvite =
    doc.invites.length > 0
      ? [...doc.invites].sort((a, b) => Date.parse(b.createdAt) - Date.parse(a.createdAt))[0]
      : null;

  // Enforce strict disconnected state: inaccessible shared items/plans when not accepted!
  if (!currentSpace || currentSpace.status !== 'accepted') {
    const publicInvite =
      latestInvite && (latestInvite.senderId === userId || latestInvite.recipientId === userId)
        ? {
            id: latestInvite.id,
            spaceId: latestInvite.spaceId,
            senderId: latestInvite.senderId,
            recipientId: latestInvite.recipientId,
            status: latestInvite.status,
            expiresAt: latestInvite.expiresAt,
            respondedAt: latestInvite.respondedAt || null,
            createdAt: latestInvite.createdAt,
          }
        : null;

    return {
      space: currentSpace
        ? {
            id: currentSpace.id,
            conversationId: currentSpace.conversationId,
            status: currentSpace.status,
            epoch: currentSpace.epoch,
            createdBy: currentSpace.createdBy,
            disconnectedBy: currentSpace.disconnectedBy || null,
            disconnectedAt: currentSpace.disconnectedAt || null,
            createdAt: currentSpace.createdAt,
            updatedAt: currentSpace.updatedAt,
          }
        : null,
      invite: publicInvite,
      timeline: [],
      plans: [],
      dueReminders: [],
    };
  }

  // Space is accepted: hydrate live timeline & plans cleanly
  const hydratedTimeline = await hydrateTimelineItems(
    doc.timeline.filter((item) => item.spaceId === currentSpace.id),
    userId,
    conversationId
  );

  const spacePlans = doc.plans
    .filter((p) => p.spaceId === currentSpace.id)
    .sort((a, b) => Date.parse(a.scheduledForUtc) - Date.parse(b.scheduledForUtc));

  return {
    space: {
      id: currentSpace.id,
      conversationId: currentSpace.conversationId,
      status: currentSpace.status,
      epoch: currentSpace.epoch,
      createdBy: currentSpace.createdBy,
      createdAt: currentSpace.createdAt,
      updatedAt: currentSpace.updatedAt,
    },
    invite:
      latestInvite && latestInvite.spaceId === currentSpace.id
        ? {
            id: latestInvite.id,
            spaceId: latestInvite.spaceId,
            senderId: latestInvite.senderId,
            recipientId: latestInvite.recipientId,
            status: latestInvite.status,
            expiresAt: latestInvite.expiresAt,
            respondedAt: latestInvite.respondedAt || null,
            createdAt: latestInvite.createdAt,
          }
        : null,
    timeline: hydratedTimeline,
    plans: spacePlans,
    dueReminders,
  };
}

async function hydrateTimelineItems(
  items: StoredUsTimelineItem[],
  viewerId: string,
  conversationId: string
) {
  if (items.length === 0) return [];

  const msgIds = Array.from(new Set(items.map((i) => i.sourceMessageId)));
  const userIds = Array.from(
    new Set(items.flatMap((i) => [i.savedByUserId, i.senderId, i.sharedNoteUpdatedBy].filter(Boolean) as string[]))
  );

  const [msgRes, clearMap, profilesRes] = await Promise.all([
    supabaseAdmin
      .from('messages')
      .select('id, content, sender_id, is_deleted, deleted_for_user_ids, created_at, attachments:message_attachments(id, file_url, file_type, file_name, duration_seconds)')
      .in('id', msgIds)
      .eq('conversation_id', conversationId),
    getUserChatClearMap(viewerId),
    userIds.length > 0
      ? supabaseAdmin.from('profiles').select('id, display_name, avatar_url').in('id', userIds)
      : Promise.resolve({ data: [] }),
  ]);

  const msgMap = new Map<string, any>();
  for (const m of msgRes.data || []) msgMap.set(m.id, m);

  const profMap = new Map<string, any>();
  for (const p of profilesRes.data || []) profMap.set(p.id, p);

  const clearedAt = clearMap[conversationId] || null;
  const ordered = [...items].sort((a, b) => Date.parse(b.createdAt) - Date.parse(a.createdAt));

  const results = await Promise.all(
    ordered.map(async (item) => {
      const liveMsg = msgMap.get(item.sourceMessageId);
      const eligibility = checkTimelineMessageEligibility(liveMsg, viewerId, clearedAt);
      if (!eligibility.eligible) {
        // Source message was deleted or became inaccessible -> honor deletion & media access rules
        return null;
      }

      let signedMediaUrl: string | null = null;
      if ((item.itemType === 'photo' || item.itemType === 'voice') && item.mediaBucket && item.mediaPath) {
        signedMediaUrl = await signTimelineMediaUrl(item.mediaBucket, item.mediaPath);
        if (!signedMediaUrl) return null;
      }

      return {
        id: item.id,
        spaceId: item.spaceId,
        sourceMessageId: item.sourceMessageId,
        itemType: item.itemType,
        content: liveMsg.content || '',
        mediaUrl: signedMediaUrl,
        mediaMime: item.mediaMime || null,
        durationSeconds: eligibility.primaryAttachment?.duration_seconds ?? item.durationSeconds ?? null,
        savedByUserId: item.savedByUserId,
        savedByName: profMap.get(item.savedByUserId)?.display_name || 'Partner',
        senderId: item.senderId,
        senderName: profMap.get(item.senderId)?.display_name || 'Partner',
        sharedNote: item.sharedNote || '',
        sharedNoteUpdatedByName: item.sharedNoteUpdatedBy
          ? profMap.get(item.sharedNoteUpdatedBy)?.display_name || null
          : null,
        sharedNoteUpdatedAt: item.sharedNoteUpdatedAt || null,
        sourceCreatedAt: liveMsg.created_at || item.sourceCreatedAt,
        createdAt: item.createdAt,
        updatedAt: item.updatedAt,
      };
    })
  );

  return results.filter(Boolean);
}

export async function createUsSpaceInvite(params: {
  conversationId: string;
  senderId: string;
  recipientId: string;
  ttlMinutes?: number;
}) {
  const { conversationId, senderId, recipientId, ttlMinutes } = params;
  if (senderId === recipientId) {
    return { ok: false as const, status: 400, error: 'Cannot invite yourself' };
  }
  if (await isPairBlocked(senderId, recipientId)) {
    return { ok: false as const, status: 403, error: 'Cannot create Us Space while user is blocked' };
  }

  const clampedTtlMs =
    typeof ttlMinutes === 'number' && Number.isFinite(ttlMinutes)
      ? Math.max(1, Math.min(10080, ttlMinutes)) * 60_000
      : DEFAULT_INVITE_TTL_MS;

  return withUsSpaceLock(conversationId, async () => {
    const doc = await readSpaceDoc(conversationId);
    normalizeExpiredInvites(doc);
    const nowIso = new Date().toISOString();

    const active = doc.spaces.find((s) => s.status === 'accepted');
    if (active) {
      return { ok: false as const, status: 409, error: 'Us Space is already active in this chat.' };
    }

    const openOtherInvite = doc.invites.find(
      (i) => i.status === 'pending' && i.senderId === recipientId && Date.parse(i.expiresAt) > Date.now()
    );
    if (openOtherInvite) {
      return {
        ok: false as const,
        status: 409,
        error: 'You already have an incoming Us Space invitation to accept or decline.',
      };
    }

    // Revoke any earlier pending invite from same sender cleanly so only one active invite exists
    for (const inv of doc.invites) {
      if (inv.status === 'pending' && inv.senderId === senderId) {
        inv.status = 'revoked';
        inv.respondedAt = nowIso;
        inv.respondedBy = senderId;
      }
    }
    for (const sp of doc.spaces) {
      if (sp.status === 'pending') {
        sp.status = 'revoked';
        sp.updatedAt = nowIso;
      }
    }

    const nextEpoch = doc.spaces.reduce((max, s) => Math.max(max, s.epoch || 0), 0) + 1;
    const spaceId = crypto.randomUUID();
    const rawToken = crypto.randomBytes(24).toString('hex');
    const inviteId = crypto.randomUUID();
    const expiresAt = new Date(Date.now() + clampedTtlMs).toISOString();

    const newSpace: StoredUsSpace = {
      id: spaceId,
      conversationId,
      user1Id: senderId,
      user2Id: recipientId,
      status: 'pending',
      epoch: nextEpoch,
      createdBy: senderId,
      createdAt: nowIso,
      updatedAt: nowIso,
    };

    const newInvite: StoredUsInvite = {
      id: inviteId,
      spaceId,
      conversationId,
      senderId,
      recipientId,
      tokenHash: makeHash(rawToken),
      status: 'pending',
      expiresAt,
      createdAt: nowIso,
    };

    doc.spaces.push(newSpace);
    doc.invites.push(newInvite);
    await writeSpaceDoc(conversationId, doc);

    syncPostgresBestEffort(() =>
      supabaseAdmin.from('us_spaces').insert({
        id: newSpace.id,
        conversation_id: conversationId,
        user1_id: senderId,
        user2_id: recipientId,
        status: 'pending',
        epoch: nextEpoch,
        created_by: senderId,
      })
    );
    syncPostgresBestEffort(() =>
      supabaseAdmin.from('us_space_invites').insert({
        id: newInvite.id,
        space_id: spaceId,
        conversation_id: conversationId,
        sender_id: senderId,
        recipient_id: recipientId,
        token_hash: newInvite.tokenHash,
        status: 'pending',
        expires_at: expiresAt,
      })
    );

    void (async () => {
      try {
        const { data: senderProf } = await supabaseAdmin
          .from('profiles')
          .select('display_name, avatar_url')
          .eq('id', senderId)
          .maybeSingle();
        await sendPushNotificationToUser(recipientId, {
          title: senderProf?.display_name || 'ZONO',
          body: 'Invited you to open Us Space ❤️',
          icon: senderProf?.avatar_url || '/icon-v2-192.png',
          badge: '/badge-96.png',
          tag: `zono-us-invite-${conversationId}`,
          url: `/chat/${conversationId}?openUsSpace=1`,
          conversationId,
          senderId,
        });
      } catch {}
    })();

    return {
      ok: true as const,
      space: newSpace,
      invite: {
        id: newInvite.id,
        spaceId: newInvite.spaceId,
        senderId: newInvite.senderId,
        recipientId: newInvite.recipientId,
        status: newInvite.status,
        expiresAt: newInvite.expiresAt,
        createdAt: newInvite.createdAt,
      },
    };
  });
}

export async function respondToUsSpaceInvite(params: {
  conversationId: string;
  inviteId: string;
  actorUserId: string;
  action: 'accept' | 'decline' | 'revoke';
}) {
  const { conversationId, inviteId, actorUserId, action } = params;

  return withUsSpaceLock(conversationId, async () => {
    const doc = await readSpaceDoc(conversationId);
    normalizeExpiredInvites(doc);

    const invite = doc.invites.find((i) => i.id === inviteId);
    if (!invite) {
      return { ok: false as const, status: 404, error: 'Invitation not found' };
    }

    const space = doc.spaces.find((s) => s.id === invite.spaceId);
    if (!space) {
      return { ok: false as const, status: 404, error: 'Shared space not found' };
    }

    const nowIso = new Date().toISOString();

    if (action === 'revoke') {
      if (invite.senderId !== actorUserId) {
        return { ok: false as const, status: 403, error: 'Only the sender can revoke this invite' };
      }
      if (invite.status === 'accepted') {
        return { ok: false as const, status: 409, error: 'Invite was already accepted; use disconnect instead' };
      }
      invite.status = 'revoked';
      invite.respondedAt = nowIso;
      invite.respondedBy = actorUserId;
      if (space.status === 'pending') {
        space.status = 'revoked';
        space.updatedAt = nowIso;
      }
      await writeSpaceDoc(conversationId, doc);
      return { ok: true as const, space, invite };
    }

    if (invite.recipientId !== actorUserId) {
      return { ok: false as const, status: 403, error: 'Only the invited recipient can accept or decline' };
    }

    // Check expiry/revoked/declined strictly BEFORE idempotent accept check
    if (invite.status === 'expired' || Date.parse(invite.expiresAt) <= Date.now()) {
      invite.status = 'expired';
      if (space.status === 'pending') space.status = 'expired';
      await writeSpaceDoc(conversationId, doc);
      return { ok: false as const, status: 410, error: 'This invitation has expired.' };
    }

    if (invite.status === 'revoked' || invite.status === 'declined') {
      return { ok: false as const, status: 409, error: `This invitation was already ${invite.status}.` };
    }

    if (action === 'accept') {
      if (space.status === 'disconnected' || space.status === 'revoked') {
        return { ok: false as const, status: 409, error: 'This shared space was closed and cannot be reused.' };
      }
      // Idempotent if same invite was already accepted concurrently/retried
      if (invite.status === 'accepted' && space.status === 'accepted') {
        return { ok: true as const, idempotent: true, space, invite };
      }

      if (doc.spaces.some((s) => s.status === 'accepted' && s.id !== space.id)) {
        return { ok: false as const, status: 409, error: 'Another Us Space is already active.' };
      }

      invite.status = 'accepted';
      invite.respondedAt = nowIso;
      invite.respondedBy = actorUserId;
      space.status = 'accepted';
      space.updatedAt = nowIso;

      await writeSpaceDoc(conversationId, doc);

      syncPostgresBestEffort(() =>
        supabaseAdmin.from('us_space_invites').update({
          status: 'accepted',
          responded_at: nowIso,
          responded_by: actorUserId,
        }).eq('id', invite.id)
      );
      syncPostgresBestEffort(() =>
        supabaseAdmin.from('us_spaces').update({
          status: 'accepted',
          updated_at: nowIso,
        }).eq('id', space.id)
      );

      void (async () => {
        try {
          const { data: prof } = await supabaseAdmin
            .from('profiles')
            .select('display_name, avatar_url')
            .eq('id', actorUserId)
            .maybeSingle();
          await sendPushNotificationToUser(invite.senderId, {
            title: prof?.display_name || 'ZONO',
            body: 'Accepted your Us Space invite ❤️',
            icon: prof?.avatar_url || '/icon-v2-192.png',
            badge: '/badge-96.png',
            tag: `zono-us-accept-${conversationId}`,
            url: `/chat/${conversationId}?openUsSpace=1`,
            conversationId,
            senderId: actorUserId,
          });
        } catch {}
      })();

      return { ok: true as const, idempotent: false, space, invite };
    }

    // decline
    if (invite.status === 'accepted') {
      return { ok: false as const, status: 409, error: 'Invite already accepted; use disconnect to leave Us Space.' };
    }
    invite.status = 'declined';
    invite.respondedAt = nowIso;
    invite.respondedBy = actorUserId;
    space.status = 'revoked';
    space.updatedAt = nowIso;
    await writeSpaceDoc(conversationId, doc);
    return { ok: true as const, space, invite };
  });
}

export async function disconnectUsSpace(params: {
  conversationId: string;
  actorUserId: string;
}) {
  const { conversationId, actorUserId } = params;

  return withUsSpaceLock(conversationId, async () => {
    const doc = await readSpaceDoc(conversationId);
    const activeSpace = doc.spaces.find((s) => s.status === 'accepted');
    if (!activeSpace) {
      return { ok: false as const, status: 404, error: 'No active Us Space found to disconnect' };
    }

    const nowIso = new Date().toISOString();
    activeSpace.status = 'disconnected';
    activeSpace.disconnectedBy = actorUserId;
    activeSpace.disconnectedAt = nowIso;
    activeSpace.updatedAt = nowIso;

    // Revoke pending invites for this space
    for (const inv of doc.invites) {
      if (inv.spaceId === activeSpace.id && inv.status === 'pending') {
        inv.status = 'revoked';
        inv.respondedAt = nowIso;
        inv.respondedBy = actorUserId;
      }
    }

    // Cancel pending/confirmed plans & ALL scheduled reminders cleanly
    let cancelledRemindersCount = 0;
    for (const plan of doc.plans) {
      if (
        plan.spaceId === activeSpace.id &&
        (plan.status === 'proposed' || plan.status === 'countered' || plan.status === 'confirmed')
      ) {
        plan.status = 'cancelled';
        plan.cancelledBy = actorUserId;
        plan.cancelledAt = nowIso;
        plan.updatedAt = nowIso;
      }
    }
    for (const rem of doc.reminders) {
      if (rem.spaceId === activeSpace.id && rem.status === 'scheduled') {
        rem.status = 'cancelled';
        rem.cancelledAt = nowIso;
        cancelledRemindersCount += 1;
      }
    }

    // Purge shared timeline copies & notes permanently while preserving original chat history untouched
    const purgedTimelineCount = doc.timeline.filter((t) => t.spaceId === activeSpace.id).length;
    doc.timeline = doc.timeline.filter((t) => t.spaceId !== activeSpace.id);

    await writeSpaceDoc(conversationId, doc);

    syncPostgresBestEffort(() =>
      supabaseAdmin.from('us_spaces').update({
        status: 'disconnected',
        disconnected_by: actorUserId,
        disconnected_at: nowIso,
        updated_at: nowIso,
      }).eq('id', activeSpace.id)
    );
    syncPostgresBestEffort(() =>
      supabaseAdmin.from('us_plan_reminders').update({
        status: 'cancelled',
        cancelled_at: nowIso,
      }).eq('space_id', activeSpace.id).eq('status', 'scheduled')
    );
    syncPostgresBestEffort(() =>
      supabaseAdmin.from('us_timeline_items').delete().eq('space_id', activeSpace.id)
    );

    const otherId = activeSpace.user1Id === actorUserId ? activeSpace.user2Id : activeSpace.user1Id;
    sendPushNotificationToUser(otherId, {
      title: 'Us Space Closed',
      body: 'Us Space was disconnected. Your original chat messages stay untouched.',
      icon: '/icon-v2-192.png',
      badge: '/badge-96.png',
      tag: `zono-us-close-${conversationId}`,
      url: `/chat/${conversationId}`,
      conversationId,
      senderId: actorUserId,
    }).catch(() => {});

    return {
      ok: true as const,
      spaceId: activeSpace.id,
      cancelledRemindersCount,
      purgedTimelineCount,
      disconnectedAt: nowIso,
    };
  });
}

export async function saveMessageToTimeline(params: {
  conversationId: string;
  messageId: string;
  actorUserId: string;
  sharedNote?: string;
}) {
  const { conversationId, messageId, actorUserId, sharedNote } = params;

  const [{ data: msg, error: msgErr }, clearMap] = await Promise.all([
    supabaseAdmin
      .from('messages')
      .select('id, conversation_id, sender_id, content, is_deleted, deleted_for_user_ids, created_at, attachments:message_attachments(id, file_url, file_type, file_name, duration_seconds)')
      .eq('id', messageId)
      .eq('conversation_id', conversationId)
      .maybeSingle(),
    getUserChatClearMap(actorUserId),
  ]);

  if (msgErr || !msg) {
    return { ok: false as const, status: 404, error: 'Message not found' };
  }

  const eligibility = checkTimelineMessageEligibility(msg, actorUserId, clearMap[conversationId]);
  if (!eligibility.eligible || !eligibility.itemType) {
    return {
      ok: false as const,
      status: 400,
      error: eligibility.reason || 'This message cannot be saved to Our Timeline.',
    };
  }

  let storageBucket: 'chat-attachments' | null = null;
  let storagePath: string | null = null;
  let mediaMime: string | null = null;

  if (eligibility.itemType === 'photo' || eligibility.itemType === 'voice') {
    const ref = extractChatAttachmentStorageRef(eligibility.primaryAttachment?.file_url);
    if (!ref) {
      return { ok: false as const, status: 400, error: 'Protected media path unavailable for Timeline.' };
    }
    storageBucket = ref.bucket;
    storagePath = ref.filePath;
    mediaMime =
      eligibility.itemType === 'photo'
        ? 'image/*'
        : 'audio/*';
  }

  return withUsSpaceLock(conversationId, async () => {
    const doc = await readSpaceDoc(conversationId);
    const activeSpace = doc.spaces.find((s) => s.status === 'accepted');
    if (!activeSpace) {
      return {
        ok: false as const,
        status: 409,
        code: 'SPACE_NOT_PAIRED',
        error: 'Pair inside Us Space in this chat first to save items to Our Timeline.',
      };
    }

    // Prevent duplicate saves across retries or concurrent clicks for the same message in this active space
    const existing = doc.timeline.find(
      (t) => t.spaceId === activeSpace.id && t.sourceMessageId === messageId
    );
    if (existing) {
      const [hydrated] = await hydrateTimelineItems([existing], actorUserId, conversationId);
      return {
        ok: true as const,
        alreadySaved: true,
        item: hydrated || existing,
      };
    }

    const nowIso = new Date().toISOString();
    const cleanNote = String(sharedNote || '').trim().slice(0, 300);
    const newItem: StoredUsTimelineItem = {
      id: crypto.randomUUID(),
      spaceId: activeSpace.id,
      conversationId,
      sourceMessageId: messageId,
      sourceAttachmentId: eligibility.primaryAttachment?.id || null,
      itemType: eligibility.itemType!,
      savedByUserId: actorUserId,
      senderId: msg.sender_id,
      sharedNote: cleanNote,
      ...(cleanNote
        ? { sharedNoteUpdatedBy: actorUserId, sharedNoteUpdatedAt: nowIso }
        : {}),
      mediaBucket: storageBucket,
      mediaPath: storagePath,
      mediaMime,
      durationSeconds: eligibility.primaryAttachment?.duration_seconds ?? null,
      sourceCreatedAt: msg.created_at,
      createdAt: nowIso,
      updatedAt: nowIso,
    };

    doc.timeline.push(newItem);
    await writeSpaceDoc(conversationId, doc);

    syncPostgresBestEffort(() =>
      supabaseAdmin.from('us_timeline_items').insert({
        id: newItem.id,
        space_id: activeSpace.id,
        conversation_id: conversationId,
        source_message_id: messageId,
        source_attachment_id: newItem.sourceAttachmentId,
        item_type: newItem.itemType,
        saved_by_user_id: actorUserId,
        sender_id: msg.sender_id,
        shared_note: cleanNote,
        media_bucket: storageBucket,
        media_path: storagePath,
        media_mime: mediaMime,
      })
    );

    const [hydrated] = await hydrateTimelineItems([newItem], actorUserId, conversationId);
    return {
      ok: true as const,
      alreadySaved: false,
      item: hydrated || newItem,
    };
  });
}

export async function updateTimelineItemNote(params: {
  conversationId: string;
  itemId: string;
  actorUserId: string;
  sharedNote: string;
}) {
  const { conversationId, itemId, actorUserId, sharedNote } = params;
  const cleanNote = String(sharedNote || '').trim().slice(0, 300);

  return withUsSpaceLock(conversationId, async () => {
    const doc = await readSpaceDoc(conversationId);
    const activeSpace = doc.spaces.find((s) => s.status === 'accepted');
    if (!activeSpace) {
      return { ok: false as const, status: 403, error: 'Us Space is not active' };
    }

    const item = doc.timeline.find((t) => t.id === itemId && t.spaceId === activeSpace.id);
    if (!item) {
      return { ok: false as const, status: 404, error: 'Timeline item not found' };
    }

    const nowIso = new Date().toISOString();
    item.sharedNote = cleanNote;
    item.sharedNoteUpdatedBy = actorUserId;
    item.sharedNoteUpdatedAt = nowIso;
    item.updatedAt = nowIso;
    await writeSpaceDoc(conversationId, doc);

    const [hydrated] = await hydrateTimelineItems([item], actorUserId, conversationId);
    return { ok: true as const, item: hydrated || item };
  });
}

export async function removeTimelineItem(params: {
  conversationId: string;
  itemId: string;
}) {
  const { conversationId, itemId } = params;
  return withUsSpaceLock(conversationId, async () => {
    const doc = await readSpaceDoc(conversationId);
    const activeSpace = doc.spaces.find((s) => s.status === 'accepted');
    if (!activeSpace) {
      return { ok: false as const, status: 403, error: 'Us Space is not active' };
    }

    const before = doc.timeline.length;
    doc.timeline = doc.timeline.filter((t) => !(t.id === itemId && t.spaceId === activeSpace.id));
    if (doc.timeline.length === before) {
      return { ok: false as const, status: 404, error: 'Timeline item not found' };
    }

    await writeSpaceDoc(conversationId, doc);
    syncPostgresBestEffort(() =>
      supabaseAdmin.from('us_timeline_items').delete().eq('id', itemId).eq('space_id', activeSpace.id)
    );
    return { ok: true as const, removedId: itemId };
  });
}

export async function createOrUpdatePlan(params: {
  conversationId: string;
  actorUserId: string;
  action: 'propose' | 'counter' | 'confirm' | 'decline' | 'cancel';
  planId?: string;
  planType?: UsPlanType;
  scheduledForUtc?: string;
  note?: string;
}) {
  const { conversationId, actorUserId, action, planId, planType, scheduledForUtc, note } = params;

  return withUsSpaceLock(conversationId, async () => {
    const doc = await readSpaceDoc(conversationId);
    const activeSpace = doc.spaces.find((s) => s.status === 'accepted');
    if (!activeSpace) {
      return { ok: false as const, status: 403, error: 'Accept Us Space invite first before scheduling plans.' };
    }

    const otherUserId = activeSpace.user1Id === actorUserId ? activeSpace.user2Id : activeSpace.user1Id;
    const nowMs = Date.now();
    const nowIso = new Date(nowMs).toISOString();

    if (action === 'propose') {
      const validType: UsPlanType = ['voice', 'video', 'date'].includes(planType || '')
        ? (planType as UsPlanType)
        : 'voice';
      const parsedMs = scheduledForUtc ? Date.parse(scheduledForUtc) : NaN;
      if (!Number.isFinite(parsedMs) || parsedMs < nowMs - 60_000) {
        return { ok: false as const, status: 400, error: 'Choose a valid upcoming UTC date and time.' };
      }

      const plan: StoredUsPlan = {
        id: crypto.randomUUID(),
        spaceId: activeSpace.id,
        conversationId,
        planType: validType,
        status: 'proposed',
        proposedByUserId: actorUserId,
        lastUpdatedByUserId: actorUserId,
        scheduledForUtc: new Date(parsedMs).toISOString(),
        note: String(note || '').trim().slice(0, 240),
        reminderVersion: 1,
        createdAt: nowIso,
        updatedAt: nowIso,
      };
      doc.plans.push(plan);
      await writeSpaceDoc(conversationId, doc);

      sendPlanNotification(actorUserId, otherUserId, conversationId, validType, 'proposed a plan');
      return { ok: true as const, plan };
    }

    const plan = doc.plans.find((p) => p.id === planId && p.spaceId === activeSpace.id);
    if (!plan) {
      return { ok: false as const, status: 404, error: 'Plan not found' };
    }

    if (action === 'counter') {
      if (plan.status === 'cancelled' || plan.status === 'declined' || plan.status === 'completed') {
        return { ok: false as const, status: 409, error: `Cannot reschedule a ${plan.status} plan.` };
      }
      const parsedMs = scheduledForUtc ? Date.parse(scheduledForUtc) : NaN;
      if (!Number.isFinite(parsedMs) || parsedMs < nowMs - 60_000) {
        return { ok: false as const, status: 400, error: 'Choose a valid upcoming time suggestion.' };
      }

      // Cancel / supersede any outdated reminders before bumping reminderVersion
      for (const rem of doc.reminders) {
        if (rem.planId === plan.id && rem.status === 'scheduled') {
          rem.status = 'superseded';
          rem.cancelledAt = nowIso;
        }
      }

      plan.reminderVersion += 1;
      plan.scheduledForUtc = new Date(parsedMs).toISOString();
      plan.status = 'countered';
      plan.lastUpdatedByUserId = actorUserId;
      if (typeof note === 'string') {
        plan.note = note.trim().slice(0, 240);
      }
      plan.updatedAt = nowIso;
      await writeSpaceDoc(conversationId, doc);

      sendPlanNotification(actorUserId, otherUserId, conversationId, plan.planType, 'suggested a new time');
      return { ok: true as const, plan };
    }

    if (action === 'confirm') {
      if (plan.status === 'cancelled' || plan.status === 'declined') {
        return { ok: false as const, status: 409, error: `Cannot confirm a ${plan.status} plan.` };
      }
      if (plan.status === 'confirmed') {
        // Idempotent confirm retry: keep existing reminders without duplicating
        return { ok: true as const, idempotent: true, plan };
      }
      if (plan.lastUpdatedByUserId === actorUserId) {
        return { ok: false as const, status: 400, error: 'Waiting for your partner to confirm this time.' };
      }

      plan.status = 'confirmed';
      plan.updatedAt = nowIso;

      // Supersede any stale version reminders and create deduplicated scheduled reminders for both partners
      for (const rem of doc.reminders) {
        if (rem.planId === plan.id && rem.reminderVersion !== plan.reminderVersion && rem.status === 'scheduled') {
          rem.status = 'superseded';
          rem.cancelledAt = nowIso;
        }
      }

      const schedMs = Date.parse(plan.scheduledForUtc);
      const remindMs = Math.max(nowMs, schedMs - PLAN_REMINDER_LEAD_MS);
      const remindAtIso = new Date(remindMs).toISOString();

      for (const uid of [activeSpace.user1Id, activeSpace.user2Id]) {
        const dedupKey = `${plan.id}:v${plan.reminderVersion}:${uid}`;
        const exists = doc.reminders.some((r) => r.dedupKey === dedupKey);
        if (!exists) {
          doc.reminders.push({
            id: crypto.randomUUID(),
            planId: plan.id,
            spaceId: activeSpace.id,
            conversationId,
            recipientUserId: uid,
            reminderVersion: plan.reminderVersion,
            remindAtUtc: remindAtIso,
            status: 'scheduled',
            dedupKey,
            createdAt: nowIso,
          });
        }
      }

      await writeSpaceDoc(conversationId, doc);
      sendPlanNotification(actorUserId, otherUserId, conversationId, plan.planType, 'confirmed your plan ❤️');
      return { ok: true as const, plan };
    }

    if (action === 'decline') {
      if (plan.lastUpdatedByUserId === actorUserId) {
        return { ok: false as const, status: 400, error: 'Use cancel to withdraw your own proposal.' };
      }
      plan.status = 'declined';
      plan.updatedAt = nowIso;
      for (const rem of doc.reminders) {
        if (rem.planId === plan.id && rem.status === 'scheduled') {
          rem.status = 'cancelled';
          rem.cancelledAt = nowIso;
        }
      }
      await writeSpaceDoc(conversationId, doc);
      sendPlanNotification(actorUserId, otherUserId, conversationId, plan.planType, 'declined the plan');
      return { ok: true as const, plan };
    }

    // cancel (either partner can cancel)
    plan.status = 'cancelled';
    plan.cancelledBy = actorUserId;
    plan.cancelledAt = nowIso;
    plan.updatedAt = nowIso;
    for (const rem of doc.reminders) {
      if (rem.planId === plan.id && rem.status === 'scheduled') {
        rem.status = 'cancelled';
        rem.cancelledAt = nowIso;
      }
    }
    await writeSpaceDoc(conversationId, doc);
    sendPlanNotification(actorUserId, otherUserId, conversationId, plan.planType, 'cancelled the scheduled plan');
    return { ok: true as const, plan };
  });
}

export async function listSpaceRemindersDebugSafe(conversationId: string, viewerId: string) {
  const doc = await readSpaceDoc(conversationId);
  const activeSpace = doc.spaces.find((s) => s.status === 'accepted');
  if (!activeSpace) return [];
  return doc.reminders.filter((r) => r.spaceId === activeSpace.id && r.recipientUserId === viewerId);
}

function sendPlanNotification(
  senderId: string,
  recipientId: string,
  conversationId: string,
  planType: UsPlanType,
  verb: string
) {
  const kindLabel = planType === 'video' ? 'video call' : planType === 'voice' ? 'voice call' : 'date';
  void (async () => {
    try {
      const { data: prof } = await supabaseAdmin
        .from('profiles')
        .select('display_name, avatar_url')
        .eq('id', senderId)
        .maybeSingle();
      await sendPushNotificationToUser(recipientId, {
        title: prof?.display_name || 'ZONO',
        body: `${verb} (${kindLabel})`,
        icon: prof?.avatar_url || '/icon-v2-192.png',
        badge: '/badge-96.png',
        tag: `zono-plan-${conversationId}`,
        url: `/chat/${conversationId}?openUsSpace=plans`,
        conversationId,
        senderId,
      });
    } catch {}
  })();
}
