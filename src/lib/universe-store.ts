import crypto from 'node:crypto';
import { createClient } from '@supabase/supabase-js';
import { supabaseAdmin } from '@/lib/supabase-admin';
import {
  getCooldownSecondsForFailures,
  hashSixDigitPin,
  isValidSixDigitPin,
  issueScopedUnlockToken,
  verifyScopedUnlockToken,
  verifySixDigitPinHash,
} from '@/lib/universe-crypto';
import { sendPushNotificationToUser } from '@/lib/web-push';

const PRIVATE_BUCKET = 'zono-admin-private';
const MOMENTS_BUCKET = 'moments';

let privateBucketReady = false;
const mutexMap = new Map<string, Promise<unknown>>();

async function withStoreLock<T>(key: string, fn: () => Promise<T>): Promise<T> {
  const prev = mutexMap.get(key) || Promise.resolve();
  let release!: () => void;
  const current = new Promise<void>((res) => {
    release = res;
  });
  mutexMap.set(key, current);
  await prev;
  try {
    return await fn();
  } finally {
    release();
    if (mutexMap.get(key) === current) {
      mutexMap.delete(key);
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

async function readStoreJson<T>(objectPath: string, fallback: T): Promise<T> {
  try {
    const { data, error } = await supabaseAdmin.storage.from(PRIVATE_BUCKET).download(objectPath);
    if (error || !data) return fallback;
    const text = await data.text();
    return JSON.parse(text) as T;
  } catch {
    return fallback;
  }
}

export async function mergeUserFastAppMetadata(
  userId: string,
  patch: {
    chat_lock?: { enabled: boolean; conversationId?: string | null; pinVersion?: number };
    partner_cache?: { coupleId: string | null; partnerId: string | null; conversationId: string | null };
  }
): Promise<void> {
  try {
    const { data } = await supabaseAdmin.auth.admin.getUserById(userId);
    if (!data?.user) return;
    const currentMeta = (data.user.app_metadata || {}) as Record<string, any>;
    await supabaseAdmin.auth.admin.updateUserById(userId, {
      app_metadata: {
        ...currentMeta,
        ...patch,
      },
    });
  } catch {}
}

async function writeStoreJson<T>(objectPath: string, payload: T): Promise<void> {
  await ensurePrivateBucket();
  const buf = Buffer.from(JSON.stringify(payload), 'utf8');
  const { error } = await supabaseAdmin.storage.from(PRIVATE_BUCKET).upload(objectPath, buf, {
    contentType: 'application/json',
    upsert: true,
    cacheControl: '0',
  });
  if (error) {
    throw new Error(error.message || `Failed saving ${objectPath}`);
  }
}

function makeId(): string {
  return crypto.randomUUID();
}

export function getTodayUtcDateStr(now = new Date()): string {
  return now.toISOString().slice(0, 10);
}

/**
 * Computes consistent calendar days together across all device time zones using UTC dates.
 */
export function computeDaysTogetherUtc(startDateStr?: string | null): number | null {
  if (!startDateStr || typeof startDateStr !== 'string') return null;
  const match = startDateStr.trim().match(/^(\d{4})-(\d{2})-(\d{2})/);
  if (!match) return null;
  const startUtc = Date.UTC(Number(match[1]), Number(match[2]) - 1, Number(match[3]));
  const now = new Date();
  const todayUtc = Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), now.getUTCDate());
  if (todayUtc < startUtc) return 0;
  return Math.floor((todayUtc - startUtc) / 86_400_000) + 1;
}

export async function broadcastUniverseEvent(
  userIds: string[],
  event: string,
  payload: Record<string, any> = {}
): Promise<void> {
  const uniqueIds = Array.from(new Set(userIds.filter(Boolean)));
  if (uniqueIds.length === 0) return;

  const sendAll = Promise.all(
    uniqueIds.map(async (uid) => {
      const channel = supabaseAdmin.channel(`user_${uid}`);
      try {
        await channel.httpSend(event, { ...payload, at: new Date().toISOString() });
      } catch {
        // Ignore transient realtime errors
      } finally {
        supabaseAdmin.removeChannel(channel).catch(() => null);
      }
    })
  );

  await Promise.race([
    sendAll,
    new Promise<void>((resolve) => setTimeout(resolve, 1800)),
  ]);
}

export async function signPrivateMediaUrl(
  bucket: string,
  path: string | null | undefined,
  expiresSec = 3600
): Promise<string | null> {
  if (!path) return null;
  if (path.startsWith('http://') || path.startsWith('https://')) {
    return path;
  }
  const { data } = await supabaseAdmin.storage.from(bucket).createSignedUrl(path, expiresSec);
  return data?.signedUrl || null;
}

/* ============================================================================
   1. ACTIVE RELATIONSHIP & PARTNER INVITATIONS
   ============================================================================ */

export interface ActivePartnerPointer {
  userId: string;
  activeCoupleId: string | null;
  updatedAt: string;
}

export interface CoupleMetaRecord {
  coupleId: string;
  status: 'active' | 'ended';
  activeEpoch: number;
  activatedAt: string;
  endedAt?: string | null;
  endedBy?: string | null;
}

export interface UniverseInvitation {
  id: string;
  senderId: string;
  recipientId: string;
  status: 'pending' | 'accepted' | 'declined' | 'cancelled';
  mode: 'add' | 'change';
  createdAt: string;
  respondedAt?: string | null;
}

async function getCoupleMeta(coupleId: string): Promise<CoupleMetaRecord> {
  const existing = await readStoreJson<CoupleMetaRecord | null>(`universe-meta/${coupleId}.json`, null);
  if (existing) return existing;
  return {
    coupleId,
    status: 'active',
    activeEpoch: 1,
    activatedAt: '1970-01-01T00:00:00.000Z',
    endedAt: null,
  };
}

async function getActivePointer(userId: string): Promise<ActivePartnerPointer | null> {
  return readStoreJson<ActivePartnerPointer | null>(`universe-active/${userId}.json`, null);
}

async function setActivePointer(userId: string, activeCoupleId: string | null): Promise<void> {
  await writeStoreJson<ActivePartnerPointer>(`universe-active/${userId}.json`, {
    userId,
    activeCoupleId,
    updatedAt: new Date().toISOString(),
  });
}

export async function resolveActiveCoupleForUser(userId: string): Promise<{
  couple: any | null;
  meta: CoupleMetaRecord | null;
  partnerId: string | null;
}> {
  const pointer = await getActivePointer(userId);
  if (pointer && pointer.activeCoupleId === null) {
    return { couple: null, meta: null, partnerId: null };
  }

  let candidateRow: any = null;
  let candidateMeta: CoupleMetaRecord | null = null;
  if (pointer?.activeCoupleId) {
    const [{ data }, prefetchedMeta] = await Promise.all([
      supabaseAdmin
        .from('couple_spaces')
        .select('*')
        .eq('id', pointer.activeCoupleId)
        .or(`user1_id.eq.${userId},user2_id.eq.${userId}`)
        .maybeSingle(),
      getCoupleMeta(pointer.activeCoupleId),
    ]);
    candidateRow = data || null;
    candidateMeta = prefetchedMeta;
  }

  if (!candidateRow && !pointer) {
    // Backward-compatible lookup for existing ZONO couples created before v6
    const { data: rows } = await supabaseAdmin
      .from('couple_spaces')
      .select('*')
      .or(`user1_id.eq.${userId},user2_id.eq.${userId}`)
      .order('updated_at', { ascending: false })
      .limit(5);

    for (const row of rows || []) {
      const meta = await getCoupleMeta(row.id);
      if (meta.status === 'active') {
        // Also ensure neither participant pointed away to another active partner
        const otherId = row.user1_id === userId ? row.user2_id : row.user1_id;
        const otherPtr = await getActivePointer(otherId);
        if (!otherPtr || otherPtr.activeCoupleId === row.id) {
          candidateRow = row;
          candidateMeta = meta;
          break;
        }
      }
    }
  }

  if (!candidateRow) {
    return { couple: null, meta: null, partnerId: null };
  }

  const meta = candidateMeta ?? (await getCoupleMeta(candidateRow.id));
  if (meta.status !== 'active') {
    return { couple: null, meta: null, partnerId: null };
  }

  const partnerId =
    candidateRow.user1_id === userId ? candidateRow.user2_id : candidateRow.user1_id;
  return { couple: candidateRow, meta, partnerId };
}

async function listUserInvitations(userId: string): Promise<UniverseInvitation[]> {
  return readStoreJson<UniverseInvitation[]>(`universe-invitations/${userId}.json`, []);
}

async function saveUserInvitations(userId: string, list: UniverseInvitation[]): Promise<void> {
  await writeStoreJson(`universe-invitations/${userId}.json`, list.slice(0, 60));
}

export async function getInvitationsWithProfiles(userId: string): Promise<{
  incoming: Array<UniverseInvitation & { senderProfile?: any }>;
  outgoing: Array<UniverseInvitation & { recipientProfile?: any }>;
}> {
  const raw = await listUserInvitations(userId);
  const pending = raw.filter((inv) => inv.status === 'pending');
  const otherIds = Array.from(
    new Set(pending.map((i) => (i.senderId === userId ? i.recipientId : i.senderId)))
  );

  const profileMap = new Map<string, any>();
  if (otherIds.length > 0) {
    const { data } = await supabaseAdmin
      .from('profiles')
      .select('id, username, display_name, avatar_url, bio, is_online, show_online_status, last_seen_at')
      .in('id', otherIds);
    (data || []).forEach((p: any) => profileMap.set(p.id, p));
  }

  return {
    incoming: pending
      .filter((i) => i.recipientId === userId)
      .map((i) => ({ ...i, senderProfile: profileMap.get(i.senderId) || null })),
    outgoing: pending
      .filter((i) => i.senderId === userId)
      .map((i) => ({ ...i, recipientProfile: profileMap.get(i.recipientId) || null })),
  };
}

export async function searchEligiblePartners(userId: string, rawQuery: string): Promise<any[]> {
  const q = rawQuery.trim().slice(0, 64);
  if (!q) return [];

  const digits = q.replace(/\D/g, '');
  const [{ data: blocks }, { data: authList }, activeConvs] = await Promise.all([
    supabaseAdmin
      .from('user_blocks')
      .select('blocker_id, blocked_id')
      .or(`blocker_id.eq.${userId},blocked_id.eq.${userId}`),
    supabaseAdmin.auth.admin.listUsers({ page: 1, perPage: 500 }),
    resolveActiveCoupleForUser(userId),
  ]);

  const excluded = new Set<string>([userId]);
  if (activeConvs.partnerId) excluded.add(activeConvs.partnerId);
  (blocks || []).forEach((b: any) => {
    if (b.blocker_id === userId) excluded.add(b.blocked_id);
    if (b.blocked_id === userId) excluded.add(b.blocker_id);
  });

  const nonAdminActiveAuthIds = new Set<string>();
  for (const au of authList?.users || []) {
    if (!au.deleted_at && au.app_metadata?.deleted !== true && au.app_metadata?.role !== 'super_admin' && !au.app_metadata?.suspended) {
      nonAdminActiveAuthIds.add(au.id);
    }
  }

  let query = supabaseAdmin
    .from('profiles')
    .select('id, username, display_name, avatar_url, bio, phone, discoverable')
    .neq('id', userId)
    .limit(30);

  if (digits.length === 10) {
    // Allow exact 10-digit mobile number lookup OR discoverable name match
    query = query.or(`phone.ilike.%${digits},and(discoverable.eq.true,display_name.ilike.%${q.replace(/[%_]/g, '')}%)`);
  } else {
    const safeLike = q.replace(/^@+/, '').replace(/[%_]/g, '');
    if (!safeLike) return [];
    query = query
      .eq('discoverable', true)
      .or(`display_name.ilike.%${safeLike}%,username.ilike.%${safeLike}%`);
  }

  const { data: candidates } = await query;
  const results: any[] = [];
  for (const c of candidates || []) {
    if (excluded.has(c.id)) continue;
    if (nonAdminActiveAuthIds.size > 0 && !nonAdminActiveAuthIds.has(c.id)) continue;
    // Never expose raw phone number to other users in search results
    results.push({
      id: c.id,
      username: c.username,
      display_name: c.display_name,
      avatar_url: c.avatar_url,
      bio: c.bio || '',
    });
  }
  return results.slice(0, 15);
}

export async function sendPartnerInvitation(
  senderId: string,
  recipientId: string
): Promise<{ ok: boolean; error?: string; status?: number; invitation?: UniverseInvitation }> {
  if (!recipientId || senderId === recipientId) {
    return { ok: false, error: 'You cannot select yourself as a partner.', status: 400 };
  }

  // Verify recipient exists and is not suspended or admin or blocked
  const [{ data: targetAuth }, { data: targetProfile }, { data: blockRow }] = await Promise.all([
    supabaseAdmin.auth.admin.getUserById(recipientId),
    supabaseAdmin.from('profiles').select('id, display_name').eq('id', recipientId).maybeSingle(),
    supabaseAdmin
      .from('user_blocks')
      .select('id')
      .or(`and(blocker_id.eq.${senderId},blocked_id.eq.${recipientId}),and(blocker_id.eq.${recipientId},blocked_id.eq.${senderId})`)
      .maybeSingle(),
  ]);

  if (!targetAuth?.user || targetAuth.user.app_metadata?.role === 'super_admin' || !targetProfile) {
    return { ok: false, error: 'Selected user cannot be invited.', status: 404 };
  }
  if (blockRow) {
    return { ok: false, error: 'Cannot invite a blocked account.', status: 403 };
  }

  const [senderActive, recipientActive] = await Promise.all([
    resolveActiveCoupleForUser(senderId),
    resolveActiveCoupleForUser(recipientId),
  ]);

  if (senderActive.partnerId === recipientId) {
    return { ok: false, error: 'You are already connected with this partner.', status: 400 };
  }
  if (recipientActive.partnerId && recipientActive.partnerId !== senderId) {
    return { ok: false, error: 'This user is already connected in another Our Universe.', status: 409 };
  }

  return withStoreLock(`invite_pair_${[senderId, recipientId].sort().join('_')}`, async () => {
    const [senderInvs, recInvs, senderProfileRes] = await Promise.all([
      listUserInvitations(senderId),
      listUserInvitations(recipientId),
      supabaseAdmin.from('profiles').select('display_name, avatar_url').eq('id', senderId).maybeSingle(),
    ]);

    const duplicate = senderInvs.find(
      (i) => i.status === 'pending' && ((i.senderId === senderId && i.recipientId === recipientId) || (i.senderId === recipientId && i.recipientId === senderId))
    );
    if (duplicate) {
      return { ok: false, error: 'A pending partner invitation already exists between you two.', status: 409 };
    }

    const inv: UniverseInvitation = {
      id: makeId(),
      senderId,
      recipientId,
      status: 'pending',
      mode: senderActive.couple ? 'change' : 'add',
      createdAt: new Date().toISOString(),
    };

    await Promise.all([
      saveUserInvitations(senderId, [inv, ...senderInvs]),
      saveUserInvitations(recipientId, [inv, ...recInvs]),
    ]);

    const senderName = senderProfileRes.data?.display_name || 'Someone special';
    await Promise.all([
      broadcastUniverseEvent([senderId, recipientId], 'couple_updated', { type: 'invite_sent', inviteId: inv.id }),
      sendPushNotificationToUser(recipientId, {
        title: 'Our Universe Invitation 🌿',
        body: `${senderName} invited you to connect in Our Universe`,
        icon: senderProfileRes.data?.avatar_url || '/icon-v2-192.png',
        badge: '/badge-96.png',
        url: '/couple',
        tag: `universe-invite-${inv.id}`,
      }).catch(() => null),
    ]);

    return { ok: true, invitation: inv };
  });
}

export async function respondToInvitation(params: {
  userId: string;
  inviteId: string;
  action: 'accept' | 'decline' | 'cancel';
}): Promise<{ ok: boolean; error?: string; status?: number; couple?: any }> {
  const { userId, inviteId, action } = params;
  const userInvs = await listUserInvitations(userId);
  const inv = userInvs.find((i) => i.id === inviteId);
  if (!inv || inv.status !== 'pending') {
    return { ok: false, error: 'Invitation is no longer active.', status: 404 };
  }

  if (action === 'cancel' && inv.senderId !== userId) {
    return { ok: false, error: 'Only sender can cancel invitation.', status: 403 };
  }
  if ((action === 'accept' || action === 'decline') && inv.recipientId !== userId) {
    return { ok: false, error: 'Only recipient can respond to this invitation.', status: 403 };
  }

  const otherId = inv.senderId === userId ? inv.recipientId : inv.senderId;

  return withStoreLock(`invite_respond_${inviteId}`, async () => {
    const [uInvs, oInvs] = await Promise.all([listUserInvitations(userId), listUserInvitations(otherId)]);
    const nowIso = new Date().toISOString();
    const nextStatus = action === 'accept' ? 'accepted' : action === 'decline' ? 'declined' : 'cancelled';

    const mapUpdate = (arr: UniverseInvitation[]) =>
      arr.map((i) => (i.id === inviteId ? { ...i, status: nextStatus as any, respondedAt: nowIso } : i));

    if (action !== 'accept') {
      await Promise.all([saveUserInvitations(userId, mapUpdate(uInvs)), saveUserInvitations(otherId, mapUpdate(oInvs))]);
      await broadcastUniverseEvent([userId, otherId], 'couple_updated', { type: `invite_${nextStatus}`, inviteId });
      return { ok: true };
    }

    // Verify neither party accepted someone else first
    const recipientActive = await resolveActiveCoupleForUser(inv.recipientId);
    if (recipientActive.partnerId && recipientActive.partnerId !== inv.senderId) {
      return { ok: false, error: 'You must disconnect your current partner before accepting another invitation.', status: 409 };
    }

    // If sender had a previous active relationship (Change Partner), cleanly end it without exposing or migrating history
    const senderActive = await resolveActiveCoupleForUser(inv.senderId);
    if (senderActive.couple && senderActive.partnerId && senderActive.partnerId !== inv.recipientId) {
      await endCoupleRelationshipInternal({
        coupleId: senderActive.couple.id,
        userId: inv.senderId,
        formerPartnerId: senderActive.partnerId,
      });
    }

    // Ensure a 1:1 conversation exists for messaging + partner chat lock
    const [u1, u2] = [inv.senderId, inv.recipientId].sort();
    let { data: existingConv } = await supabaseAdmin
      .from('conversations')
      .select('id')
      .or(`and(user1_id.eq.${u1},user2_id.eq.${u2}),and(user1_id.eq.${u2},user2_id.eq.${u1})`)
      .maybeSingle();

    if (!existingConv) {
      const { data: newConv } = await supabaseAdmin
        .from('conversations')
        .insert({ user1_id: u1, user2_id: u2, last_message_at: nowIso })
        .select('id')
        .single();
      existingConv = newConv || null;
      if (existingConv?.id) {
        await supabaseAdmin.from('conversation_members').upsert([
          { conversation_id: existingConv.id, user_id: u1 },
          { conversation_id: existingConv.id, user_id: u2 },
        ]);
      }
    }

    // Upsert shared couple_spaces record cleanly
    const { data: existingCouple } = await supabaseAdmin
      .from('couple_spaces')
      .select('*')
      .eq('user1_id', u1)
      .eq('user2_id', u2)
      .maybeSingle();

    let coupleRow: any = null;
    if (existingCouple) {
      const { data: updated, error: upErr } = await supabaseAdmin
        .from('couple_spaces')
        .update({
          conversation_id: existingConv?.id || existingCouple.conversation_id || null,
          updated_at: nowIso,
        })
        .eq('id', existingCouple.id)
        .select()
        .single();
      if (upErr) return { ok: false, error: upErr.message, status: 500 };
      coupleRow = updated;
    } else {
      const { data: created, error: crErr } = await supabaseAdmin
        .from('couple_spaces')
        .insert({
          user1_id: u1,
          user2_id: u2,
          conversation_id: existingConv?.id || null,
          couple_title: 'Our Universe',
          anniversary_date: nowIso.slice(0, 10),
        })
        .select()
        .single();
      if (crErr) return { ok: false, error: crErr.message, status: 500 };
      coupleRow = created;
    }

    // Advance activeEpoch so a re-paired couple starts clean without stale former sessions leaking
    const prevMeta = await readStoreJson<CoupleMetaRecord | null>(`universe-meta/${coupleRow.id}.json`, null);
    const nextMeta: CoupleMetaRecord = {
      coupleId: coupleRow.id,
      status: 'active',
      activeEpoch: prevMeta ? prevMeta.activeEpoch + 1 : 1,
      activatedAt: nowIso,
      endedAt: null,
      endedBy: null,
    };

    // Cancel any other pending incoming/outgoing invitations for both participants
    const markAcceptedAndClean = (arr: UniverseInvitation[]) =>
      arr.map((i) => {
        if (i.id === inviteId) return { ...i, status: 'accepted' as const, respondedAt: nowIso };
        if (i.status === 'pending') return { ...i, status: 'cancelled' as const, respondedAt: nowIso };
        return i;
      });

    const { data: convData } = await supabaseAdmin
      .from('conversations')
      .select('id')
      .or(
        `and(user1_id.eq.${inv.senderId},user2_id.eq.${inv.recipientId}),and(user1_id.eq.${inv.recipientId},user2_id.eq.${inv.senderId})`
      )
      .maybeSingle();

    await Promise.all([
      writeStoreJson(`universe-meta/${coupleRow.id}.json`, nextMeta),
      setActivePointer(inv.senderId, coupleRow.id),
      setActivePointer(inv.recipientId, coupleRow.id),
      saveUserInvitations(userId, markAcceptedAndClean(uInvs)),
      saveUserInvitations(otherId, markAcceptedAndClean(oInvs)),
      mergeUserFastAppMetadata(inv.senderId, {
        partner_cache: {
          coupleId: coupleRow.id,
          partnerId: inv.recipientId,
          conversationId: coupleRow.conversation_id || convData?.id || null,
        },
      }),
      mergeUserFastAppMetadata(inv.recipientId, {
        partner_cache: {
          coupleId: coupleRow.id,
          partnerId: inv.senderId,
          conversationId: coupleRow.conversation_id || convData?.id || null,
        },
      }),
    ]);

    const { data: accepterProfile } = await supabaseAdmin
      .from('profiles')
      .select('display_name, avatar_url')
      .eq('id', inv.recipientId)
      .maybeSingle();

    await Promise.all([
      broadcastUniverseEvent([inv.senderId, inv.recipientId], 'couple_updated', {
        type: 'partner_connected',
        coupleId: coupleRow.id,
      }),
      sendPushNotificationToUser(inv.senderId, {
        title: 'Our Universe Connected ✨',
        body: `${accepterProfile?.display_name || 'Your partner'} accepted your Our Universe invitation!`,
        icon: accepterProfile?.avatar_url || '/icon-v2-192.png',
        badge: '/badge-96.png',
        url: '/couple',
      }).catch(() => null),
    ]);

    return { ok: true, couple: coupleRow };
  });
}

async function endCoupleRelationshipInternal(params: {
  coupleId: string;
  userId: string;
  formerPartnerId: string;
}): Promise<void> {
  const nowIso = new Date().toISOString();
  const prevMeta = await getCoupleMeta(params.coupleId);
    await Promise.all([
      writeStoreJson<CoupleMetaRecord>(`universe-meta/${params.coupleId}.json`, {
        coupleId: params.coupleId,
        status: 'ended',
        activeEpoch: prevMeta.activeEpoch,
        activatedAt: prevMeta.activatedAt,
        endedAt: nowIso,
        endedBy: params.userId,
      }),
      setActivePointer(params.userId, null),
      setActivePointer(params.formerPartnerId, null),
      // Revoke active chat lock for ended partner chat cleanly on disconnect
      removeChatLockInternal(params.userId).catch(() => null),
      removeChatLockInternal(params.formerPartnerId).catch(() => null),
      mergeUserFastAppMetadata(params.userId, {
        chat_lock: { enabled: false },
        partner_cache: { coupleId: null, partnerId: null, conversationId: null },
      }),
      mergeUserFastAppMetadata(params.formerPartnerId, {
        chat_lock: { enabled: false },
        partner_cache: { coupleId: null, partnerId: null, conversationId: null },
      }),
    ]);
  await broadcastUniverseEvent([params.userId, params.formerPartnerId], 'couple_updated', {
    type: 'partner_disconnected',
    coupleId: params.coupleId,
  });
}

export async function disconnectPartnerForUser(userId: string): Promise<{ ok: boolean; error?: string }> {
  const { couple, partnerId } = await resolveActiveCoupleForUser(userId);
  if (!couple || !partnerId) {
    return { ok: false, error: 'No active partner connection found.' };
  }
  await endCoupleRelationshipInternal({
    coupleId: couple.id,
    userId,
    formerPartnerId: partnerId,
  });
  return { ok: true };
}

/* ============================================================================
   2. SIX-DIGIT PERSONAL PARTNER CHAT LOCK
   ============================================================================ */

export interface StoredChatLockRecord {
  userId: string;
  conversationId: string;
  pinHash: string;
  pinSalt: string;
  pinVersion: number;
  failedAttempts: number;
  lockedUntil: string | null;
  autoLockSeconds: number;
  updatedAt: string;
}

async function readChatLockRecord(userId: string): Promise<StoredChatLockRecord | null> {
  return readStoreJson<StoredChatLockRecord | null>(`universe-locks/${userId}.json`, null);
}

async function removeChatLockInternal(userId: string): Promise<void> {
  await writeStoreJson(`universe-locks/${userId}.json`, null);
}

export async function getUserPartnerConversationId(userId: string): Promise<string | null> {
  const { couple, partnerId } = await resolveActiveCoupleForUser(userId);
  if (!couple || !partnerId) return null;
  if (couple.conversation_id) return couple.conversation_id;

  const { data } = await supabaseAdmin
    .from('conversations')
    .select('id')
    .or(`and(user1_id.eq.${userId},user2_id.eq.${partnerId}),and(user1_id.eq.${partnerId},user2_id.eq.${userId})`)
    .maybeSingle();

  if (data?.id) {
    await supabaseAdmin.from('couple_spaces').update({ conversation_id: data.id }).eq('id', couple.id);
    return data.id;
  }
  return null;
}

export async function getChatLockPublicStatus(
  userId: string,
  authUser?: any
): Promise<{
  enabled: boolean;
  conversationId: string | null;
  autoLockSeconds: number;
  lockedUntil: string | null;
}> {
  const fastLock = authUser?.app_metadata?.chat_lock;
  const fastPartner = authUser?.app_metadata?.partner_cache;
  if (fastLock && fastLock.enabled === false && fastPartner !== undefined) {
    return {
      enabled: false,
      conversationId: fastPartner?.conversationId || null,
      autoLockSeconds: 120,
      lockedUntil: null,
    };
  }

  const [lockRec, partnerConvId] = await Promise.all([
    readChatLockRecord(userId),
    getUserPartnerConversationId(userId),
  ]);

  if (!lockRec || !partnerConvId || lockRec.conversationId !== partnerConvId) {
    if (authUser && fastLock === undefined) {
      mergeUserFastAppMetadata(userId, { chat_lock: { enabled: false } }).catch(() => {});
    }
    return {
      enabled: false,
      conversationId: partnerConvId,
      autoLockSeconds: 120,
      lockedUntil: null,
    };
  }

  if (authUser && fastLock === undefined) {
    mergeUserFastAppMetadata(userId, {
      chat_lock: {
        enabled: true,
        conversationId: lockRec.conversationId,
        pinVersion: lockRec.pinVersion,
      },
    }).catch(() => {});
  }

  return {
    enabled: true,
    conversationId: lockRec.conversationId,
    autoLockSeconds: lockRec.autoLockSeconds || 120,
    lockedUntil:
      lockRec.lockedUntil && new Date(lockRec.lockedUntil).getTime() > Date.now()
        ? lockRec.lockedUntil
        : null,
  };
}

export async function isConversationLockedForUser(userId: string, conversationId: string): Promise<boolean> {
  if (!userId || !conversationId) return false;
  const rec = await readChatLockRecord(userId);
  return Boolean(rec && rec.conversationId === conversationId && rec.pinHash);
}

export async function enforceConversationUnlock(
  request: Request,
  userId: string,
  conversationId: string,
  authUser?: any
): Promise<{ ok: true } | { ok: false; status: number; error: string }> {
  const fastLock = authUser?.app_metadata?.chat_lock;
  if (fastLock && typeof fastLock.enabled === 'boolean') {
    if (!fastLock.enabled || fastLock.conversationId !== conversationId || !fastLock.pinVersion) {
      return { ok: true };
    }
    const token =
      request.headers.get('x-zono-chat-unlock') || new URL(request.url).searchParams.get('unlockToken');
    const valid = verifyScopedUnlockToken(token, {
      scope: 'chat_lock',
      userId,
      targetId: conversationId,
      minPinVersion: fastLock.pinVersion,
    });
    if (!valid) {
      return {
        ok: false,
        status: 423,
        error: 'Partner conversation is locked. Enter your 6-digit PIN.',
      };
    }
    return { ok: true };
  }

  const rec = await readChatLockRecord(userId);
  if (authUser && fastLock === undefined) {
    mergeUserFastAppMetadata(userId, {
      chat_lock:
        rec && rec.pinHash
          ? { enabled: true, conversationId: rec.conversationId, pinVersion: rec.pinVersion }
          : { enabled: false },
    }).catch(() => {});
  }

  if (!rec || rec.conversationId !== conversationId || !rec.pinHash) {
    return { ok: true };
  }

  const token =
    request.headers.get('x-zono-chat-unlock') || new URL(request.url).searchParams.get('unlockToken');
  const valid = verifyScopedUnlockToken(token, {
    scope: 'chat_lock',
    userId,
    targetId: conversationId,
    minPinVersion: rec.pinVersion,
  });

  if (!valid) {
    return { ok: false, status: 423, error: 'Partner conversation is locked. Enter your 6-digit PIN.' };
  }
  return { ok: true };
}

export async function getFastConversationLockAndPartnerMeta(authUser: any): Promise<{
  lockedConvId: string | null;
  partnerId: string | null;
}> {
  const userId = authUser.id;
  const appMeta = authUser?.app_metadata || {};
  const fastLock = appMeta.chat_lock;
  const fastPartner = appMeta.partner_cache;

  if (fastLock !== undefined && fastPartner !== undefined) {
    return {
      lockedConvId:
        fastLock?.enabled && fastLock?.conversationId ? String(fastLock.conversationId) : null,
      partnerId: fastPartner?.partnerId ? String(fastPartner.partnerId) : null,
    };
  }

  const [lockRec, coupleRes] = await Promise.all([
    readChatLockRecord(userId),
    resolveActiveCoupleForUser(userId),
  ]);

  let partnerConvId = coupleRes.couple?.conversation_id || null;
  if (coupleRes.couple && coupleRes.partnerId && !partnerConvId) {
    const { data } = await supabaseAdmin
      .from('conversations')
      .select('id')
      .or(
        `and(user1_id.eq.${userId},user2_id.eq.${coupleRes.partnerId}),and(user1_id.eq.${coupleRes.partnerId},user2_id.eq.${userId})`
      )
      .maybeSingle();
    partnerConvId = data?.id || null;
  }

  const nextLock =
    lockRec && partnerConvId && lockRec.conversationId === partnerConvId
      ? { enabled: true, conversationId: lockRec.conversationId, pinVersion: lockRec.pinVersion }
      : { enabled: false };
  const nextPartner = coupleRes.couple
    ? { coupleId: coupleRes.couple.id, partnerId: coupleRes.partnerId, conversationId: partnerConvId }
    : { coupleId: null, partnerId: null, conversationId: null };

  mergeUserFastAppMetadata(userId, { chat_lock: nextLock, partner_cache: nextPartner }).catch(() => {});

  return {
    lockedConvId: nextLock.enabled ? nextLock.conversationId || null : null,
    partnerId: nextPartner.partnerId,
  };
}

export async function enableOrSetChatLock(params: {
  userId: string;
  pin: string;
  autoLockSeconds?: number;
}): Promise<{ ok: boolean; error?: string; status?: number; conversationId?: string; unlockToken?: string; expiresAt?: number }> {
  if (!isValidSixDigitPin(params.pin)) {
    return { ok: false, error: 'PIN must be exactly 6 numeric digits.', status: 400 };
  }
  const convId = await getUserPartnerConversationId(params.userId);
  if (!convId) {
    return { ok: false, error: 'Connect a partner in Our Universe before locking your partner chat.', status: 400 };
  }

  return withStoreLock(`chat_lock_${params.userId}`, async () => {
    const existing = await readChatLockRecord(params.userId);
    const { hash, salt } = hashSixDigitPin(params.pin);
    const nextVersion = (existing?.pinVersion || 0) + 1;
    const autoSec = [30, 60, 120, 300, 900].includes(Number(params.autoLockSeconds))
      ? Number(params.autoLockSeconds)
      : existing?.autoLockSeconds || 120;

    await Promise.all([
      writeStoreJson<StoredChatLockRecord>(`universe-locks/${params.userId}.json`, {
        userId: params.userId,
        conversationId: convId,
        pinHash: hash,
        pinSalt: salt,
        pinVersion: nextVersion,
        failedAttempts: 0,
        lockedUntil: null,
        autoLockSeconds: autoSec,
        updatedAt: new Date().toISOString(),
      }),
      mergeUserFastAppMetadata(params.userId, {
        chat_lock: { enabled: true, conversationId: convId, pinVersion: nextVersion },
      }),
    ]);

    const issued = issueScopedUnlockToken({
      scope: 'chat_lock',
      userId: params.userId,
      targetId: convId,
      pinVersion: nextVersion,
    });

    return {
      ok: true,
      conversationId: convId,
      unlockToken: issued.token,
      expiresAt: issued.expiresAt,
    };
  });
}

export async function verifyChatLockPin(params: {
  userId: string;
  conversationId: string;
  pin: string;
}): Promise<{ ok: boolean; error?: string; status?: number; retryAfterSec?: number; unlockToken?: string; expiresAt?: number; autoLockSeconds?: number }> {
  if (!isValidSixDigitPin(params.pin)) {
    return { ok: false, error: 'Enter a valid 6-digit PIN.', status: 400 };
  }

  return withStoreLock(`chat_lock_${params.userId}`, async () => {
    const rec = await readChatLockRecord(params.userId);
    if (!rec || rec.conversationId !== params.conversationId) {
      return { ok: false, error: 'Chat lock is not enabled for this conversation.', status: 400 };
    }

    if (rec.lockedUntil) {
      const waitMs = new Date(rec.lockedUntil).getTime() - Date.now();
      if (waitMs > 0) {
        const sec = Math.ceil(waitMs / 1000);
        return {
          ok: false,
          error: `Too many wrong PIN attempts. Try again in ${sec}s.`,
          status: 429,
          retryAfterSec: sec,
        };
      }
    }

    const match = verifySixDigitPinHash(params.pin, rec.pinHash, rec.pinSalt);
    if (!match) {
      const nextFails = (rec.failedAttempts || 0) + 1;
      const cooldownSec = getCooldownSecondsForFailures(nextFails);
      const lockedUntil = cooldownSec > 0 ? new Date(Date.now() + cooldownSec * 1000).toISOString() : null;
      await writeStoreJson<StoredChatLockRecord>(`universe-locks/${params.userId}.json`, {
        ...rec,
        failedAttempts: nextFails,
        lockedUntil,
        updatedAt: new Date().toISOString(),
      });
      return {
        ok: false,
        error: cooldownSec > 0
          ? `Incorrect PIN. Locked for ${cooldownSec}s for security.`
          : 'Incorrect 6-digit PIN.',
        status: cooldownSec > 0 ? 429 : 401,
        retryAfterSec: cooldownSec || undefined,
      };
    }

    if (rec.failedAttempts > 0 || rec.lockedUntil) {
      await writeStoreJson<StoredChatLockRecord>(`universe-locks/${params.userId}.json`, {
        ...rec,
        failedAttempts: 0,
        lockedUntil: null,
        updatedAt: new Date().toISOString(),
      });
    }

    const issued = issueScopedUnlockToken({
      scope: 'chat_lock',
      userId: params.userId,
      targetId: rec.conversationId,
      pinVersion: rec.pinVersion,
    });

    return {
      ok: true,
      unlockToken: issued.token,
      expiresAt: issued.expiresAt,
      autoLockSeconds: rec.autoLockSeconds || 120,
    };
  });
}

export async function verifyUserAccountPasswordForReauth(user: any, password: string): Promise<boolean> {
  if (!user?.email || !password) return false;
  const anon = createClient(
    process.env.NEXT_PUBLIC_SUPABASE_URL!,
    process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY!,
    { auth: { autoRefreshToken: false, persistSession: false } }
  );
  const { data, error } = await anon.auth.signInWithPassword({ email: user.email, password });
  return Boolean(!error && data?.user?.id === user.id);
}

export async function changeOrRemoveChatLock(params: {
  user: any;
  mode: 'change' | 'remove' | 'reset';
  currentPin?: string;
  accountPassword?: string;
  newPin?: string;
  autoLockSeconds?: number;
}): Promise<{ ok: boolean; error?: string; status?: number; unlockToken?: string; expiresAt?: number }> {
  return withStoreLock(`chat_lock_${params.user.id}`, async () => {
    const rec = await readChatLockRecord(params.user.id);
    if (!rec) {
      return { ok: false, error: 'Partner chat lock is not active.', status: 400 };
    }

    if (rec.lockedUntil && new Date(rec.lockedUntil).getTime() > Date.now() && params.mode !== 'reset') {
      const sec = Math.ceil((new Date(rec.lockedUntil).getTime() - Date.now()) / 1000);
      return { ok: false, error: `Too many failed attempts. Wait ${sec}s or verify account password via Forgot PIN.`, status: 429 };
    }

    let authorized = false;
    if (params.currentPin && isValidSixDigitPin(params.currentPin)) {
      authorized = verifySixDigitPinHash(params.currentPin, rec.pinHash, rec.pinSalt);
      if (!authorized) {
        const nextFails = (rec.failedAttempts || 0) + 1;
        const cooldown = getCooldownSecondsForFailures(nextFails);
        await writeStoreJson<StoredChatLockRecord>(`universe-locks/${params.user.id}.json`, {
          ...rec,
          failedAttempts: nextFails,
          lockedUntil: cooldown > 0 ? new Date(Date.now() + cooldown * 1000).toISOString() : null,
          updatedAt: new Date().toISOString(),
        });
        return { ok: false, error: 'Current 6-digit PIN is incorrect.', status: 401 };
      }
    } else if (params.accountPassword) {
      authorized = await verifyUserAccountPasswordForReauth(params.user, params.accountPassword);
      if (!authorized) {
        return { ok: false, error: 'Account password verification failed.', status: 401 };
      }
    } else {
      return { ok: false, error: 'Current PIN or account password required.', status: 400 };
    }

    if (params.mode === 'remove') {
      await Promise.all([
        removeChatLockInternal(params.user.id),
        mergeUserFastAppMetadata(params.user.id, { chat_lock: { enabled: false } }),
      ]);
      return { ok: true };
    }

    if (!isValidSixDigitPin(params.newPin)) {
      return { ok: false, error: 'New PIN must be exactly 6 numeric digits.', status: 400 };
    }

    const { hash, salt } = hashSixDigitPin(params.newPin);
    const nextVersion = rec.pinVersion + 1;
    await Promise.all([
      writeStoreJson<StoredChatLockRecord>(`universe-locks/${params.user.id}.json`, {
        ...rec,
        pinHash: hash,
        pinSalt: salt,
        pinVersion: nextVersion,
        failedAttempts: 0,
        lockedUntil: null,
        autoLockSeconds: [30, 60, 120, 300, 900].includes(Number(params.autoLockSeconds))
          ? Number(params.autoLockSeconds)
          : rec.autoLockSeconds,
        updatedAt: new Date().toISOString(),
      }),
      mergeUserFastAppMetadata(params.user.id, {
        chat_lock: { enabled: true, conversationId: rec.conversationId, pinVersion: nextVersion },
      }),
    ]);

    const issued = issueScopedUnlockToken({
      scope: 'chat_lock',
      userId: params.user.id,
      targetId: rec.conversationId,
      pinVersion: nextVersion,
    });
    return { ok: true, unlockToken: issued.token, expiresAt: issued.expiresAt };
  });
}

/* ============================================================================
   3. SHARED MEMORIES
   ============================================================================ */

export interface UniverseMemoryItem {
  id: string;
  coupleId: string;
  authorId: string;
  title: string;
  description: string;
  memoryDate: string;
  mediaBucket: 'moments';
  mediaPath: string;
  mediaType: 'image' | 'video';
  createdAt: string;
  updatedAt: string;
  signedUrl?: string | null;
  source?: 'universe' | 'legacy_moment';
}

export async function listCoupleMemories(coupleId: string, partnerIds: [string, string], meta: CoupleMetaRecord): Promise<UniverseMemoryItem[]> {
  const [stored, legacyRes] = await Promise.all([
    readStoreJson<UniverseMemoryItem[]>(`universe-memories/${coupleId}.json`, []),
    supabaseAdmin
      .from('moments')
      .select('*')
      .in('user_id', partnerIds)
      .gte('created_at', meta.activatedAt || '1970-01-01T00:00:00.000Z')
      .order('created_at', { ascending: false })
      .limit(50),
  ]);

  const seenPaths = new Set(stored.map((m) => m.mediaPath));
  const combined: UniverseMemoryItem[] = [...stored];

  for (const leg of legacyRes.data || []) {
    if (!leg.image_url) continue;
    // Legacy moments stored full signed URL or bucket path in image_url
    const extracted = leg.image_url.includes('/moments/')
      ? decodeURIComponent(leg.image_url.split('/moments/')[1].split('?')[0])
      : leg.image_url;
    if (seenPaths.has(extracted)) continue;
    combined.push({
      id: `leg_${leg.id}`,
      coupleId,
      authorId: leg.user_id,
      title: leg.caption?.slice(0, 80) || 'Saved Moment',
      description: leg.caption || '',
      memoryDate: (leg.taken_at || leg.created_at || new Date().toISOString()).slice(0, 10),
      mediaBucket: 'moments',
      mediaPath: extracted,
      mediaType: 'image',
      createdAt: leg.created_at,
      updatedAt: leg.created_at,
      source: 'legacy_moment',
    });
  }

  combined.sort((a, b) => (b.memoryDate || b.createdAt).localeCompare(a.memoryDate || a.createdAt));

  return Promise.all(
    combined.map(async (item) => ({
      ...item,
      signedUrl: await signPrivateMediaUrl(MOMENTS_BUCKET, item.mediaPath, 3600),
    }))
  );
}

export async function addCoupleMemory(params: {
  coupleId: string;
  authorId: string;
  partnerId: string;
  title: string;
  description?: string;
  memoryDate?: string;
  mediaPath: string;
  mediaType: 'image' | 'video';
}): Promise<UniverseMemoryItem> {
  return withStoreLock(`memories_${params.coupleId}`, async () => {
    const list = await readStoreJson<UniverseMemoryItem[]>(`universe-memories/${params.coupleId}.json`, []);
    const nowIso = new Date().toISOString();
    const item: UniverseMemoryItem = {
      id: makeId(),
      coupleId: params.coupleId,
      authorId: params.authorId,
      title: params.title.trim().slice(0, 120) || 'Our Moment',
      description: (params.description || '').trim().slice(0, 1000),
      memoryDate: params.memoryDate?.slice(0, 10) || getTodayUtcDateStr(),
      mediaBucket: 'moments',
      mediaPath: params.mediaPath,
      mediaType: params.mediaType,
      createdAt: nowIso,
      updatedAt: nowIso,
      source: 'universe',
    };
    await writeStoreJson(`universe-memories/${params.coupleId}.json`, [item, ...list]);
    await broadcastUniverseEvent([params.authorId, params.partnerId], 'couple_updated', { type: 'memories_updated' });
    return {
      ...item,
      signedUrl: await signPrivateMediaUrl(MOMENTS_BUCKET, item.mediaPath, 3600),
    };
  });
}

export async function updateCoupleMemory(params: {
  coupleId: string;
  userId: string;
  partnerId: string;
  memoryId: string;
  title?: string;
  description?: string;
  memoryDate?: string;
}): Promise<{ ok: boolean; error?: string; item?: UniverseMemoryItem }> {
  return withStoreLock(`memories_${params.coupleId}`, async () => {
    const list = await readStoreJson<UniverseMemoryItem[]>(`universe-memories/${params.coupleId}.json`, []);
    const idx = list.findIndex((m) => m.id === params.memoryId);
    if (idx === -1) return { ok: false, error: 'Memory not found' };
    if (list[idx].authorId !== params.userId) {
      return { ok: false, error: 'Only the creator can edit this memory.' };
    }
    const updated: UniverseMemoryItem = {
      ...list[idx],
      title: typeof params.title === 'string' ? params.title.trim().slice(0, 120) || list[idx].title : list[idx].title,
      description: typeof params.description === 'string' ? params.description.trim().slice(0, 1000) : list[idx].description,
      memoryDate: params.memoryDate ? params.memoryDate.slice(0, 10) : list[idx].memoryDate,
      updatedAt: new Date().toISOString(),
    };
    list[idx] = updated;
    await writeStoreJson(`universe-memories/${params.coupleId}.json`, list);
    await broadcastUniverseEvent([params.userId, params.partnerId], 'couple_updated', { type: 'memories_updated' });
    return { ok: true, item: { ...updated, signedUrl: await signPrivateMediaUrl(MOMENTS_BUCKET, updated.mediaPath, 3600) } };
  });
}

export async function deleteCoupleMemory(params: {
  coupleId: string;
  userId: string;
  partnerId: string;
  memoryId: string;
}): Promise<{ ok: boolean; error?: string }> {
  if (params.memoryId.startsWith('leg_')) {
    const realId = params.memoryId.slice(4);
    const { data: row } = await supabaseAdmin.from('moments').select('id, user_id').eq('id', realId).maybeSingle();
    if (!row) return { ok: false, error: 'Memory not found' };
    if (row.user_id !== params.userId) return { ok: false, error: 'Only the creator can delete this memory.' };
    await supabaseAdmin.from('moments').delete().eq('id', realId);
    await broadcastUniverseEvent([params.userId, params.partnerId], 'couple_updated', { type: 'memories_updated' });
    return { ok: true };
  }

  return withStoreLock(`memories_${params.coupleId}`, async () => {
    const list = await readStoreJson<UniverseMemoryItem[]>(`universe-memories/${params.coupleId}.json`, []);
    const target = list.find((m) => m.id === params.memoryId);
    if (!target) return { ok: false, error: 'Memory not found' };
    if (target.authorId !== params.userId) {
      return { ok: false, error: 'Only the creator can delete this memory.' };
    }
    const next = list.filter((m) => m.id !== params.memoryId);
    await writeStoreJson(`universe-memories/${params.coupleId}.json`, next);
    if (target.mediaPath && !target.mediaPath.startsWith('http')) {
      await supabaseAdmin.storage.from(MOMENTS_BUCKET).remove([target.mediaPath]).catch(() => {});
    }
    await broadcastUniverseEvent([params.userId, params.partnerId], 'couple_updated', { type: 'memories_updated' });
    return { ok: true };
  });
}

/* ============================================================================
   4. TIME CAPSULES (STRICT SERVER-SIDE UNLOCK TIME ENFORCEMENT)
   ============================================================================ */

export interface TimeCapsuleRecord {
  id: string;
  coupleId: string;
  creatorId: string;
  recipientId: string;
  title: string;
  message: string;
  mediaPath?: string | null;
  mediaType?: 'image' | 'video' | null;
  mediaName?: string | null;
  unlockAt: string;
  openedAt?: string | null;
  notifiedAt?: string | null;
  createdAt: string;
}

export async function listTimeCapsulesForUser(coupleId: string, userId: string): Promise<any[]> {
  const list = await readStoreJson<TimeCapsuleRecord[]>(`universe-capsules/${coupleId}.json`, []);
  const nowMs = Date.now();

  let changed = false;
  const output = await Promise.all(
    list.map(async (c) => {
      const unlockMs = new Date(c.unlockAt).getTime();
      const isUnlockedByTime = !Number.isNaN(unlockMs) && nowMs >= unlockMs;
      const isCreator = c.creatorId === userId;

      // Never leak protected capsule content to recipient before unlock time!
      const canRevealContent = isUnlockedByTime || isCreator;

      // Notify recipient once when unlock time arrives and they query unlocked capsules
      if (isUnlockedByTime && !c.notifiedAt && c.recipientId === userId) {
        c.notifiedAt = new Date().toISOString();
        changed = true;
      }

      return {
        id: c.id,
        coupleId: c.coupleId,
        creatorId: c.creatorId,
        recipientId: c.recipientId,
        title: c.title,
        unlockAt: c.unlockAt,
        openedAt: c.openedAt || null,
        createdAt: c.createdAt,
        isUnlocked: isUnlockedByTime,
        isCreator,
        message: canRevealContent ? c.message : null,
        mediaType: canRevealContent ? c.mediaType || null : null,
        mediaName: canRevealContent ? c.mediaName || null : null,
        signedUrl: canRevealContent && c.mediaPath ? await signPrivateMediaUrl(MOMENTS_BUCKET, c.mediaPath, 3600) : null,
      };
    })
  );

  if (changed) {
    await writeStoreJson(`universe-capsules/${coupleId}.json`, list).catch(() => {});
  }

  return output.sort((a, b) => new Date(a.unlockAt).getTime() - new Date(b.unlockAt).getTime());
}

export async function createTimeCapsule(params: {
  coupleId: string;
  creatorId: string;
  recipientId: string;
  title: string;
  message: string;
  unlockAt: string;
  mediaPath?: string | null;
  mediaType?: 'image' | 'video' | null;
  mediaName?: string | null;
}): Promise<{ ok: boolean; error?: string; capsule?: any }> {
  const unlockMs = new Date(params.unlockAt).getTime();
  if (Number.isNaN(unlockMs) || unlockMs <= Date.now() + 30_000) {
    return { ok: false, error: 'Unlock date & time must be at least 1 minute in the future.' };
  }
  const cleanTitle = params.title.trim().slice(0, 140);
  const cleanMsg = params.message.trim().slice(0, 4000);
  if (!cleanTitle || !cleanMsg) {
    return { ok: false, error: 'Title and secret message are required.' };
  }

  return withStoreLock(`capsules_${params.coupleId}`, async () => {
    const list = await readStoreJson<TimeCapsuleRecord[]>(`universe-capsules/${params.coupleId}.json`, []);
    const item: TimeCapsuleRecord = {
      id: makeId(),
      coupleId: params.coupleId,
      creatorId: params.creatorId,
      recipientId: params.recipientId,
      title: cleanTitle,
      message: cleanMsg,
      mediaPath: params.mediaPath || null,
      mediaType: params.mediaType || null,
      mediaName: params.mediaName || null,
      unlockAt: new Date(unlockMs).toISOString(),
      openedAt: null,
      notifiedAt: null,
      createdAt: new Date().toISOString(),
    };
    await writeStoreJson(`universe-capsules/${params.coupleId}.json`, [item, ...list]);
    await broadcastUniverseEvent([params.creatorId, params.recipientId], 'couple_updated', {
      type: 'capsule_created',
      capsuleId: item.id,
    });
    return { ok: true, capsule: item };
  });
}

export async function openTimeCapsule(params: {
  coupleId: string;
  userId: string;
  capsuleId: string;
}): Promise<{ ok: boolean; status?: number; error?: string; capsule?: any }> {
  return withStoreLock(`capsules_${params.coupleId}`, async () => {
    const list = await readStoreJson<TimeCapsuleRecord[]>(`universe-capsules/${params.coupleId}.json`, []);
    const idx = list.findIndex((c) => c.id === params.capsuleId);
    if (idx === -1) return { ok: false, status: 404, error: 'Time Capsule not found.' };
    const cap = list[idx];

    if (cap.creatorId !== params.userId && cap.recipientId !== params.userId) {
      return { ok: false, status: 403, error: 'Forbidden' };
    }

    const unlockMs = new Date(cap.unlockAt).getTime();
    if (Number.isNaN(unlockMs) || Date.now() < unlockMs) {
      return {
        ok: false,
        status: 403,
        error: 'This Time Capsule is still sealed until its scheduled unlock time.',
      };
    }

    if (!cap.openedAt && cap.recipientId === params.userId) {
      cap.openedAt = new Date().toISOString();
      list[idx] = cap;
      await writeStoreJson(`universe-capsules/${params.coupleId}.json`, list);

      // Send notification to creator that their surprise was opened
      await Promise.all([
        broadcastUniverseEvent([cap.creatorId, cap.recipientId], 'couple_updated', { type: 'capsule_opened', capsuleId: cap.id }),
        sendPushNotificationToUser(cap.creatorId, {
          title: 'Time Capsule Opened ⏳',
          body: `Your partner just opened "${cap.title}"!`,
          icon: '/icon-v2-192.png',
          badge: '/badge-96.png',
          url: '/couple/time-capsule',
        }).catch(() => null),
      ]);
    }

    return {
      ok: true,
      capsule: {
        ...cap,
        isUnlocked: true,
        isCreator: cap.creatorId === params.userId,
        signedUrl: cap.mediaPath ? await signPrivateMediaUrl(MOMENTS_BUCKET, cap.mediaPath, 3600) : null,
      },
    };
  });
}

export async function deleteTimeCapsule(params: {
  coupleId: string;
  userId: string;
  partnerId: string;
  capsuleId: string;
}): Promise<{ ok: boolean; error?: string; status?: number }> {
  return withStoreLock(`capsules_${params.coupleId}`, async () => {
    const list = await readStoreJson<TimeCapsuleRecord[]>(`universe-capsules/${params.coupleId}.json`, []);
    const target = list.find((c) => c.id === params.capsuleId);
    if (!target) return { ok: false, status: 404, error: 'Time Capsule not found.' };
    if (target.creatorId !== params.userId) {
      return { ok: false, status: 403, error: 'Only the creator can cancel this capsule.' };
    }
    if (target.openedAt) {
      return { ok: false, status: 400, error: 'Already opened capsules cannot be cancelled.' };
    }
    await writeStoreJson(
      `universe-capsules/${params.coupleId}.json`,
      list.filter((c) => c.id !== params.capsuleId)
    );
    if (target.mediaPath) {
      await supabaseAdmin.storage.from(MOMENTS_BUCKET).remove([target.mediaPath]).catch(() => {});
    }
    await broadcastUniverseEvent([params.userId, params.partnerId], 'couple_updated', { type: 'capsule_deleted' });
    return { ok: true };
  });
}

/* ============================================================================
   5. DAILY CONNECTION (LOCAL CURATED QUESTIONS & MUTUAL-REVEAL PRIVACY)
   ============================================================================ */

export const CURATED_DAILY_QUESTIONS: Array<{ id: string; text: string }> = [
  { id: 'dq01', text: 'What is your favourite memory of us together?' },
  { id: 'dq02', text: 'What small thing did I do recently that made you smile?' },
  { id: 'dq03', text: 'What is one peaceful place you dream of visiting together?' },
  { id: 'dq04', text: 'What do you appreciate most about our bond right now?' },
  { id: 'dq05', text: 'If we had an unplanned weekend off tomorrow, how would you spend it with me?' },
  { id: 'dq06', text: 'Which song always reminds you of us or makes you think of me?' },
  { id: 'dq07', text: 'What moment made you realize how deeply you care about us?' },
  { id: 'dq08', text: 'What is one quiet everyday ritual of ours you never want to lose?' },
  { id: 'dq09', text: 'When are you happiest when we are together?' },
  { id: 'dq10', text: 'What is something new you would love for us to learn or try together?' },
  { id: 'dq11', text: 'What comfort food or late-night snack reminds you of our best nights?' },
  { id: 'dq12', text: 'What is one thing I say that always calms you down?' },
  { id: 'dq13', text: 'What kind of future morning with me do you picture most often?' },
  { id: 'dq14', text: 'What is your favourite photo of the two of us and why?' },
  { id: 'dq15', text: 'In three words, how does being with me make you feel?' },
  { id: 'dq16', text: 'What kind of surprise would brighten your whole week right now?' },
  { id: 'dq17', text: 'Which quality of mine makes you proudest to call me yours?' },
  { id: 'dq18', text: 'What is a funny inside joke between us that never gets old?' },
  { id: 'dq19', text: 'How can I love or support you even better this week?' },
  { id: 'dq20', text: 'What conversation with me stayed in your heart the longest?' },
  { id: 'dq21', text: 'Would you rather watch a sunrise on a mountain or stargaze by the sea together?' },
  { id: 'dq22', text: 'What was your very first impression of me when we met?' },
  { id: 'dq23', text: 'What is one promise you quietly keep for the two of us?' },
  { id: 'dq24', text: 'Which celebration or festival are you most excited to share next?' },
  { id: 'dq25', text: 'What scent, season, or weather feels the most romantic to you?' },
  { id: 'dq26', text: 'What is one dream we have talked about that you hope comes true soon?' },
  { id: 'dq27', text: 'How do you feel closest to me when we are miles apart?' },
  { id: 'dq28', text: 'What was our best unplanned adventure so far?' },
  { id: 'dq29', text: 'What tiny habit of mine do you secretly find adorable?' },
  { id: 'dq30', text: 'If you wrote a title for our chapter this year, what would it be?' },
];

function getQuestionForUtcDate(dateStr: string): { id: string; text: string } {
  let hash = 0;
  for (let i = 0; i < dateStr.length; i++) {
    hash = (hash * 31 + dateStr.charCodeAt(i)) >>> 0;
  }
  return CURATED_DAILY_QUESTIONS[hash % CURATED_DAILY_QUESTIONS.length];
}

export interface DailyAnswerDayRecord {
  date: string;
  questionId: string;
  questionText: string;
  answers: Record<string, { text: string; answeredAt: string }>;
}

export async function getDailyConnectionState(
  coupleId: string,
  userId: string,
  partnerId: string
): Promise<{
  today: {
    date: string;
    questionId: string;
    questionText: string;
    myAnswer: string | null;
    myAnsweredAt: string | null;
    partnerAnswered: boolean;
    partnerAnswer: string | null;
    partnerAnsweredAt: string | null;
    revealed: boolean;
  };
  history: Array<{
    date: string;
    questionText: string;
    myAnswer: string;
    partnerAnswer: string;
  }>;
}> {
  const todayStr = getTodayUtcDateStr();
  const qToday = getQuestionForUtcDate(todayStr);
  const store = await readStoreJson<DailyAnswerDayRecord[]>(`universe-daily/${coupleId}.json`, []);

  const todayRec = store.find((d) => d.date === todayStr);
  const myAns = todayRec?.answers?.[userId] || null;
  const partnerAns = todayRec?.answers?.[partnerId] || null;
  const revealed = Boolean(myAns && partnerAns);

  // Never reveal partner's answer unless BOTH partners have answered!
  const today = {
    date: todayStr,
    questionId: todayRec?.questionId || qToday.id,
    questionText: todayRec?.questionText || qToday.text,
    myAnswer: myAns?.text || null,
    myAnsweredAt: myAns?.answeredAt || null,
    partnerAnswered: Boolean(partnerAns),
    partnerAnswer: revealed ? partnerAns!.text : null,
    partnerAnsweredAt: revealed ? partnerAns!.answeredAt : null,
    revealed,
  };

  const history = store
    .filter((d) => d.date !== todayStr && d.answers?.[userId] && d.answers?.[partnerId])
    .sort((a, b) => b.date.localeCompare(a.date))
    .slice(0, 30)
    .map((d) => ({
      date: d.date,
      questionText: d.questionText,
      myAnswer: d.answers[userId].text,
      partnerAnswer: d.answers[partnerId].text,
    }));

  return { today, history };
}

export async function submitDailyAnswer(params: {
  coupleId: string;
  userId: string;
  partnerId: string;
  answer: string;
}): Promise<{ ok: boolean; error?: string; status?: number }> {
  const clean = params.answer.trim().slice(0, 1000);
  if (!clean) {
    return { ok: false, error: 'Please write an answer before submitting.', status: 400 };
  }

  const todayStr = getTodayUtcDateStr();
  const qToday = getQuestionForUtcDate(todayStr);

  return withStoreLock(`daily_${params.coupleId}`, async () => {
    const list = await readStoreJson<DailyAnswerDayRecord[]>(`universe-daily/${params.coupleId}.json`, []);
    let idx = list.findIndex((d) => d.date === todayStr);
    if (idx === -1) {
      list.unshift({
        date: todayStr,
        questionId: qToday.id,
        questionText: qToday.text,
        answers: {},
      });
      idx = 0;
    }

    if (list[idx].answers[params.userId]) {
      return { ok: false, error: "You have already submitted today's answer.", status: 409 };
    }

    list[idx].answers[params.userId] = {
      text: clean,
      answeredAt: new Date().toISOString(),
    };
    await writeStoreJson(`universe-daily/${params.coupleId}.json`, list.slice(0, 90));

    const bothDone = Boolean(list[idx].answers[params.partnerId]);
    await broadcastUniverseEvent([params.userId, params.partnerId], 'couple_updated', {
      type: 'daily_updated',
      date: todayStr,
      revealed: bothDone,
    });

    await sendPushNotificationToUser(params.partnerId, {
      title: 'Daily Connection 🌿',
      body: bothDone
        ? 'Both answers are in! Open Daily Connection to read what your partner wrote.'
        : 'Your partner answered today’s question! Add yours to reveal.',
      icon: '/icon-192.png',
      badge: '/badge-96.png',
      url: '/couple/daily-connection',
    }).catch(() => null);

    return { ok: true };
  });
}

/* ============================================================================
   6. FEEL YOU (MOOD SHARING + HEARTBEAT)
   ============================================================================ */

export type FeelYouMoodId =
  | 'happy'
  | 'missing_you'
  | 'thinking_of_you'
  | 'feeling_low'
  | 'need_a_hug'
  | 'sending_love';

export interface CoupleMoodState {
  moods: Record<string, { mood: FeelYouMoodId; note?: string; updatedAt: string }>;
  lastHeartbeat?: { fromUserId: string; sentAt: string } | null;
}

export async function getMoodState(coupleId: string): Promise<CoupleMoodState> {
  return readStoreJson<CoupleMoodState>(`universe-moods/${coupleId}.json`, {
    moods: {},
    lastHeartbeat: null,
  });
}

export async function updateMoodAndNotify(params: {
  coupleId: string;
  userId: string;
  partnerId: string;
  mood: FeelYouMoodId;
  note?: string;
}): Promise<CoupleMoodState> {
  return withStoreLock(`mood_${params.coupleId}`, async () => {
    const state = await getMoodState(params.coupleId);
    state.moods[params.userId] = {
      mood: params.mood,
      note: (params.note || '').trim().slice(0, 120),
      updatedAt: new Date().toISOString(),
    };
    await writeStoreJson(`universe-moods/${params.coupleId}.json`, state);
    await broadcastUniverseEvent([params.userId, params.partnerId], 'couple_updated', {
      type: 'mood_updated',
      userId: params.userId,
      mood: params.mood,
    });
    return state;
  });
}

export async function recordHeartbeatAndNotify(params: {
  coupleId: string;
  senderId: string;
  partnerId: string;
  senderName: string;
}): Promise<CoupleMoodState> {
  return withStoreLock(`mood_${params.coupleId}`, async () => {
    const state = await getMoodState(params.coupleId);
    const nowIso = new Date().toISOString();
    state.lastHeartbeat = { fromUserId: params.senderId, sentAt: nowIso };
    await writeStoreJson(`universe-moods/${params.coupleId}.json`, state);

    await Promise.all([
      broadcastUniverseEvent([params.senderId, params.partnerId], 'couple_updated', {
        type: 'heartbeat_sent',
        fromUserId: params.senderId,
        sentAt: nowIso,
      }),
      sendPushNotificationToUser(params.partnerId, {
        title: 'Heartbeat from Your Universe 💚',
        body: `${params.senderName} just sent you a heartbeat`,
        icon: '/icon-192.png',
        badge: '/badge-96.png',
        url: '/couple/feel-you',
        tag: `heartbeat-${params.coupleId}`,
      }).catch(() => null),
    ]);

    return state;
  });
}

/* ============================================================================
   7. SECRET VAULT (SEPARATE PERSONAL PIN + PRIVATE NOTES/MEDIA)
   ============================================================================ */

export interface VaultPinRecord {
  userId: string;
  pinHash: string;
  pinSalt: string;
  pinVersion: number;
  failedAttempts: number;
  lockedUntil: string | null;
  updatedAt: string;
}

export interface SecretVaultItem {
  id: string;
  coupleId: string;
  authorId: string;
  itemType: 'letter' | 'note' | 'photo' | 'video';
  title: string;
  content: string;
  mediaPath?: string | null;
  mediaType?: 'image' | 'video' | null;
  mediaName?: string | null;
  createdAt: string;
  updatedAt: string;
  signedUrl?: string | null;
  source?: 'vault' | 'legacy_note';
}

async function readVaultPinRecord(userId: string): Promise<VaultPinRecord | null> {
  return readStoreJson<VaultPinRecord | null>(`universe-vault-pins/${userId}.json`, null);
}

export async function getVaultAccessStatus(userId: string, coupleId: string): Promise<{
  hasPin: boolean;
  lockedUntil: string | null;
}> {
  const rec = await readVaultPinRecord(userId);
  return {
    hasPin: Boolean(rec && rec.pinHash),
    lockedUntil: rec?.lockedUntil && new Date(rec.lockedUntil).getTime() > Date.now() ? rec.lockedUntil : null,
  };
}

export async function enforceVaultUnlock(
  request: Request,
  userId: string,
  coupleId: string
): Promise<{ ok: true } | { ok: false; status: number; error: string }> {
  const rec = await readVaultPinRecord(userId);
  if (!rec || !rec.pinHash) return { ok: true };
  const token = request.headers.get('x-zono-vault-unlock') || new URL(request.url).searchParams.get('vaultToken');
  const valid = verifyScopedUnlockToken(token, {
    scope: 'vault_lock',
    userId,
    targetId: coupleId,
    minPinVersion: rec.pinVersion,
  });
  if (!valid) {
    return { ok: false, status: 423, error: 'Secret Vault is locked. Enter your 6-digit Vault PIN.' };
  }
  return { ok: true };
}

export async function setOrVerifyVaultPin(params: {
  user: any;
  coupleId: string;
  action: 'setup' | 'verify' | 'change' | 'remove' | 'reset';
  pin?: string;
  currentPin?: string;
  newPin?: string;
  accountPassword?: string;
}): Promise<{ ok: boolean; status?: number; error?: string; vaultToken?: string; expiresAt?: number }> {
  return withStoreLock(`vault_pin_${params.user.id}`, async () => {
    const rec = await readVaultPinRecord(params.user.id);

    if (params.action === 'setup') {
      if (!isValidSixDigitPin(params.pin)) {
        return { ok: false, status: 400, error: 'Vault PIN must be 6 digits.' };
      }
      const { hash, salt } = hashSixDigitPin(params.pin);
      const nextVer = (rec?.pinVersion || 0) + 1;
      await writeStoreJson<VaultPinRecord>(`universe-vault-pins/${params.user.id}.json`, {
        userId: params.user.id,
        pinHash: hash,
        pinSalt: salt,
        pinVersion: nextVer,
        failedAttempts: 0,
        lockedUntil: null,
        updatedAt: new Date().toISOString(),
      });
      const issued = issueScopedUnlockToken({
        scope: 'vault_lock',
        userId: params.user.id,
        targetId: params.coupleId,
        pinVersion: nextVer,
      });
      return { ok: true, vaultToken: issued.token, expiresAt: issued.expiresAt };
    }

    if (!rec || !rec.pinHash) {
      return { ok: false, status: 400, error: 'Vault PIN is not configured yet.' };
    }

    if (params.action === 'verify') {
      if (!isValidSixDigitPin(params.pin)) {
        return { ok: false, status: 400, error: 'Enter a valid 6-digit PIN.' };
      }
      if (rec.lockedUntil) {
        const wait = new Date(rec.lockedUntil).getTime() - Date.now();
        if (wait > 0) {
          return { ok: false, status: 429, error: `Too many failed attempts. Wait ${Math.ceil(wait / 1000)}s.` };
        }
      }
      const ok = verifySixDigitPinHash(params.pin, rec.pinHash, rec.pinSalt);
      if (!ok) {
        const nextFails = (rec.failedAttempts || 0) + 1;
        const cooldown = getCooldownSecondsForFailures(nextFails);
        await writeStoreJson<VaultPinRecord>(`universe-vault-pins/${params.user.id}.json`, {
          ...rec,
          failedAttempts: nextFails,
          lockedUntil: cooldown > 0 ? new Date(Date.now() + cooldown * 1000).toISOString() : null,
          updatedAt: new Date().toISOString(),
        });
        return {
          ok: false,
          status: cooldown > 0 ? 429 : 401,
          error: cooldown > 0 ? `Incorrect Vault PIN. Wait ${cooldown}s.` : 'Incorrect Vault PIN.',
        };
      }
      if (rec.failedAttempts > 0 || rec.lockedUntil) {
        await writeStoreJson<VaultPinRecord>(`universe-vault-pins/${params.user.id}.json`, {
          ...rec,
          failedAttempts: 0,
          lockedUntil: null,
          updatedAt: new Date().toISOString(),
        });
      }
      const issued = issueScopedUnlockToken({
        scope: 'vault_lock',
        userId: params.user.id,
        targetId: params.coupleId,
        pinVersion: rec.pinVersion,
      });
      return { ok: true, vaultToken: issued.token, expiresAt: issued.expiresAt };
    }

    // change / remove / reset
    let reauthed = false;
    if (params.currentPin && isValidSixDigitPin(params.currentPin)) {
      reauthed = verifySixDigitPinHash(params.currentPin, rec.pinHash, rec.pinSalt);
    } else if (params.accountPassword) {
      reauthed = await verifyUserAccountPasswordForReauth(params.user, params.accountPassword);
    }
    if (!reauthed) {
      return { ok: false, status: 401, error: 'Current Vault PIN or account password verification failed.' };
    }

    if (params.action === 'remove') {
      await writeStoreJson(`universe-vault-pins/${params.user.id}.json`, null);
      return { ok: true };
    }

    if (!isValidSixDigitPin(params.newPin)) {
      return { ok: false, status: 400, error: 'New Vault PIN must be 6 digits.' };
    }
    const { hash, salt } = hashSixDigitPin(params.newPin);
    const nextVer = rec.pinVersion + 1;
    await writeStoreJson<VaultPinRecord>(`universe-vault-pins/${params.user.id}.json`, {
      ...rec,
      pinHash: hash,
      pinSalt: salt,
      pinVersion: nextVer,
      failedAttempts: 0,
      lockedUntil: null,
      updatedAt: new Date().toISOString(),
    });
    const issued = issueScopedUnlockToken({
      scope: 'vault_lock',
      userId: params.user.id,
      targetId: params.coupleId,
      pinVersion: nextVer,
    });
    return { ok: true, vaultToken: issued.token, expiresAt: issued.expiresAt };
  });
}

export async function listVaultItems(coupleId: string, meta: CoupleMetaRecord): Promise<SecretVaultItem[]> {
  const [stored, legacyNotesRes] = await Promise.all([
    readStoreJson<SecretVaultItem[]>(`universe-vault-data/${coupleId}.json`, []),
    supabaseAdmin
      .from('love_notes')
      .select('*')
      .eq('couple_id', coupleId)
      .gte('created_at', meta.activatedAt || '1970-01-01T00:00:00.000Z')
      .order('created_at', { ascending: false }),
  ]);

  const combined: SecretVaultItem[] = [...stored];
  for (const n of legacyNotesRes.data || []) {
    combined.push({
      id: `note_${n.id}`,
      coupleId,
      authorId: n.author_id,
      itemType: 'note',
      title: n.title || 'Private Love Note',
      content: n.content,
      createdAt: n.created_at,
      updatedAt: n.created_at,
      source: 'legacy_note',
    });
  }

  combined.sort((a, b) => new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime());

  return Promise.all(
    combined.map(async (item) => ({
      ...item,
      signedUrl: item.mediaPath ? await signPrivateMediaUrl(MOMENTS_BUCKET, item.mediaPath, 1800) : null,
    }))
  );
}

export async function addVaultItem(params: {
  coupleId: string;
  authorId: string;
  partnerId: string;
  itemType: 'letter' | 'note' | 'photo' | 'video';
  title: string;
  content?: string;
  mediaPath?: string | null;
  mediaType?: 'image' | 'video' | null;
  mediaName?: string | null;
}): Promise<SecretVaultItem> {
  return withStoreLock(`vault_data_${params.coupleId}`, async () => {
    const list = await readStoreJson<SecretVaultItem[]>(`universe-vault-data/${params.coupleId}.json`, []);
    const nowIso = new Date().toISOString();
    const item: SecretVaultItem = {
      id: makeId(),
      coupleId: params.coupleId,
      authorId: params.authorId,
      itemType: params.itemType,
      title: params.title.trim().slice(0, 140) || 'Secret Note',
      content: (params.content || '').trim().slice(0, 5000),
      mediaPath: params.mediaPath || null,
      mediaType: params.mediaType || null,
      mediaName: params.mediaName || null,
      createdAt: nowIso,
      updatedAt: nowIso,
      source: 'vault',
    };
    await writeStoreJson(`universe-vault-data/${params.coupleId}.json`, [item, ...list]);
    await broadcastUniverseEvent([params.authorId, params.partnerId], 'couple_updated', { type: 'vault_updated' });
    return {
      ...item,
      signedUrl: item.mediaPath ? await signPrivateMediaUrl(MOMENTS_BUCKET, item.mediaPath, 1800) : null,
    };
  });
}

export async function deleteVaultItem(params: {
  coupleId: string;
  userId: string;
  partnerId: string;
  itemId: string;
}): Promise<{ ok: boolean; error?: string }> {
  if (params.itemId.startsWith('note_')) {
    const realId = params.itemId.slice(5);
    await supabaseAdmin.from('love_notes').delete().eq('id', realId).eq('couple_id', params.coupleId);
    await broadcastUniverseEvent([params.userId, params.partnerId], 'couple_updated', { type: 'vault_updated' });
    return { ok: true };
  }

  return withStoreLock(`vault_data_${params.coupleId}`, async () => {
    const list = await readStoreJson<SecretVaultItem[]>(`universe-vault-data/${params.coupleId}.json`, []);
    const target = list.find((i) => i.id === params.itemId);
    if (!target) return { ok: false, error: 'Item not found' };
    if (target.authorId !== params.userId) {
      return { ok: false, error: 'Only the creator can remove this vault item.' };
    }
    await writeStoreJson(
      `universe-vault-data/${params.coupleId}.json`,
      list.filter((i) => i.id !== params.itemId)
    );
    if (target.mediaPath) {
      await supabaseAdmin.storage.from(MOMENTS_BUCKET).remove([target.mediaPath]).catch(() => {});
    }
    await broadcastUniverseEvent([params.userId, params.partnerId], 'couple_updated', { type: 'vault_updated' });
    return { ok: true };
  });
}

/* ============================================================================
   8. SPECIAL DAYS + REMINDER PREFERENCES
   ============================================================================ */

export interface SpecialDayMetaMap {
  [dateId: string]: {
    reminder?: 'none' | 'day_of' | '1_day' | '3_days' | '1_week';
    customCategory?: string;
  };
}

export async function listSpecialDays(coupleId: string, meta: CoupleMetaRecord): Promise<any[]> {
  const [datesRes, extraMeta] = await Promise.all([
    supabaseAdmin
      .from('special_dates')
      .select('*')
      .eq('couple_id', coupleId)
      .gte('created_at', meta.activatedAt || '1970-01-01T00:00:00.000Z')
      .order('event_date', { ascending: true }),
    readStoreJson<SpecialDayMetaMap>(`universe-dates-meta/${coupleId}.json`, {}),
  ]);

  return (datesRes.data || []).map((d: any) => ({
    ...d,
    reminder: extraMeta[d.id]?.reminder || 'day_of',
    custom_category: extraMeta[d.id]?.customCategory || d.category || 'milestone',
  }));
}

export async function saveSpecialDayMeta(
  coupleId: string,
  dateId: string,
  meta: { reminder?: string; customCategory?: string }
): Promise<void> {
  await withStoreLock(`dates_meta_${coupleId}`, async () => {
    const existing = await readStoreJson<SpecialDayMetaMap>(`universe-dates-meta/${coupleId}.json`, {});
    existing[dateId] = {
      reminder: (['none', 'day_of', '1_day', '3_days', '1_week'].includes(meta.reminder || '')
        ? meta.reminder
        : 'day_of') as any,
      customCategory: meta.customCategory || existing[dateId]?.customCategory || 'milestone',
    };
    await writeStoreJson(`universe-dates-meta/${coupleId}.json`, existing);
  });
}

/* ============================================================================
   9. CLEANUP WHEN USER ACCOUNT IS DELETED (PROTECT PARTNER LEGITIMATE DATA)
   ============================================================================ */

export async function cleanupUserUniverseOnDelete(targetId: string): Promise<void> {
  try {
    const active = await resolveActiveCoupleForUser(targetId);
    if (active.couple && active.partnerId) {
      const coupleId = active.couple.id;
      const partnerId = active.partnerId;

      // Preserve surviving partner's own records cleanly in their personal archive before cascade deletion
      const [partnerNotes, partnerDates] = await Promise.all([
        supabaseAdmin.from('love_notes').select('*').eq('couple_id', coupleId).eq('author_id', partnerId),
        supabaseAdmin.from('special_dates').select('*').eq('couple_id', coupleId).eq('created_by', partnerId),
      ]);

      await writeStoreJson(`universe-partner-archive/${partnerId}.json`, {
        savedAt: new Date().toISOString(),
        notes: partnerNotes.data || [],
        specialDates: partnerDates.data || [],
      }).catch(() => {});

      await endCoupleRelationshipInternal({
        coupleId,
        userId: targetId,
        formerPartnerId: partnerId,
      });
    }

    await Promise.all([
      writeStoreJson(`universe-locks/${targetId}.json`, null).catch(() => {}),
      writeStoreJson(`universe-vault-pins/${targetId}.json`, null).catch(() => {}),
      writeStoreJson(`universe-invitations/${targetId}.json`, []).catch(() => {}),
      writeStoreJson(`universe-active/${targetId}.json`, { userId: targetId, activeCoupleId: null, updatedAt: new Date().toISOString() }).catch(() => {}),
    ]);
  } catch {
    // Best effort non-fatal cleanup
  }
}
