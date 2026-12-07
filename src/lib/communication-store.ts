import crypto from 'node:crypto';
import { unstable_noStore as noStore } from 'next/cache';
import { supabaseAdmin } from '@/lib/supabase-admin';
import { listManagedUserAccounts, AdminUserAccountRecord } from '@/lib/admin-users';
import {
  fetchRecentBrevoEvents,
  getEmailAuthReadiness,
  getZonoSiteUrl,
  listEmailDeliveryLogs,
  logEmailDelivery,
  logEmailDeliveryBatch,
  sendZonoOfficialCampaignEmail,
} from '@/lib/brevo-email';
import {
  applyTemplateTokens,
  OFFICIAL_EMAIL_TEMPLATES,
  sanitizeEmailHtml,
  validateSafeCtaUrl,
} from '@/lib/email-templates';
import { sendPushNotificationToUser } from '@/lib/web-push';

const ADMIN_PRIVATE_BUCKET = 'zono-admin-private';
const CAMPAIGNS_OBJECT = 'communication-campaigns.json';
const DRAFTS_OBJECT = 'communication-drafts.json';
const SUPPRESSIONS_OBJECT = 'email-suppressions.json';
const OFFICIAL_NOTIFS_OBJECT = 'official-notifications.json';

let bucketEnsured = false;

async function ensurePrivateBucket(): Promise<void> {
  if (bucketEnsured) return;
  try {
    const { data: buckets } = await supabaseAdmin.storage.listBuckets();
    if (!(buckets || []).some((b) => b.name === ADMIN_PRIVATE_BUCKET)) {
      await supabaseAdmin.storage.createBucket(ADMIN_PRIVATE_BUCKET, { public: false });
    }
    bucketEnsured = true;
  } catch {}
}

async function readVaultJson<T>(objectPath: string, fallback: T): Promise<T> {
  await ensurePrivateBucket();
  try {
    const { data, error } = await supabaseAdmin.storage.from(ADMIN_PRIVATE_BUCKET).download(objectPath);
    if (error || !data) return fallback;
    return JSON.parse(await data.text()) as T;
  } catch {
    return fallback;
  }
}

async function writeVaultJson<T>(objectPath: string, payload: T): Promise<void> {
  await ensurePrivateBucket();
  const body = Buffer.from(JSON.stringify(payload), 'utf8');
  await supabaseAdmin.storage.from(ADMIN_PRIVATE_BUCKET).upload(objectPath, body, {
    contentType: 'application/json',
    upsert: true,
    cacheControl: '0',
  });
}

function getUnsubSecret(): string {
  return (
    process.env.OTP_CHALLENGE_SECRET?.trim() ||
    process.env.SUPABASE_SERVICE_ROLE_KEY?.trim() ||
    'zono-comm-unsub-fallback'
  );
}

export function createUnsubscribeToken(userId: string, email: string): string {
  const payload = Buffer.from(
    JSON.stringify({ uid: userId, em: email.trim().toLowerCase() }),
    'utf8'
  ).toString('base64url');
  const sig = crypto.createHmac('sha256', getUnsubSecret()).update(payload).digest('base64url');
  return `${payload}.${sig}`;
}

export function verifyUnsubscribeToken(token: string): { userId: string; email: string } | null {
  try {
    const parts = String(token || '').split('.');
    if (parts.length !== 2) return null;
    const [payload, sig] = parts;
    const expected = crypto.createHmac('sha256', getUnsubSecret()).update(payload).digest('base64url');
    const bufA = Buffer.from(sig, 'utf8');
    const bufB = Buffer.from(expected, 'utf8');
    if (bufA.length !== bufB.length || !crypto.timingSafeEqual(bufA, bufB)) return null;
    const decoded = JSON.parse(Buffer.from(payload, 'base64url').toString('utf8'));
    if (!decoded?.uid || !decoded?.em) return null;
    return { userId: String(decoded.uid), email: String(decoded.em).toLowerCase() };
  } catch {
    return null;
  }
}

export interface EmailSuppressionRecord {
  email: string;
  reason: 'unsubscribed' | 'hard_bounce' | 'spam' | 'blocked';
  updatedAt: string;
}

export async function listSuppressionRecords(): Promise<EmailSuppressionRecord[]> {
  noStore();
  return readVaultJson<EmailSuppressionRecord[]>(SUPPRESSIONS_OBJECT, []);
}

export async function addEmailSuppression(
  email: string,
  reason: EmailSuppressionRecord['reason']
): Promise<void> {
  const normalized = email.trim().toLowerCase();
  if (!normalized) return;
  const list = await listSuppressionRecords();
  const filtered = list.filter((r) => r.email !== normalized);
  await writeVaultJson(SUPPRESSIONS_OBJECT, [
    { email: normalized, reason, updatedAt: new Date().toISOString() },
    ...filtered.slice(0, 999),
  ]);
}

export async function unsubscribeUserPromotionalEmails(token: string): Promise<{
  ok: boolean;
  email?: string;
  error?: string;
}> {
  const parsed = verifyUnsubscribeToken(token);
  if (!parsed) {
    return { ok: false, error: 'Invalid or expired unsubscribe link.' };
  }

  await addEmailSuppression(parsed.email, 'unsubscribed');

  try {
    const { data: userRes } = await supabaseAdmin.auth.admin.getUserById(parsed.userId);
    const existingAppMeta = (userRes?.user?.app_metadata || {}) as Record<string, any>;
    await supabaseAdmin.auth.admin.updateUserById(parsed.userId, {
      app_metadata: {
        ...existingAppMeta,
        comm_prefs: {
          ...(existingAppMeta.comm_prefs || {}),
          announcements: false,
          unsubscribed_at: new Date().toISOString(),
        },
      },
    });
  } catch {}

  return { ok: true, email: parsed.email };
}

export interface OfficialNotificationRecord {
  id: string;
  title: string;
  message: string;
  category: string;
  ctaPath: string;
  createdAt: string;
  targetAll: boolean;
  targetUserIds: string[];
  readBy: string[];
  dismissedBy: string[];
}

export async function appendOfficialInAppNotification(params: {
  title: string;
  message: string;
  category: string;
  ctaPath: string;
  targetAll: boolean;
  targetUserIds: string[];
}): Promise<OfficialNotificationRecord> {
  const existing = await readVaultJson<OfficialNotificationRecord[]>(OFFICIAL_NOTIFS_OBJECT, []);
  const item: OfficialNotificationRecord = {
    id: crypto.randomUUID(),
    title: params.title.trim().slice(0, 90),
    message: params.message.trim().slice(0, 320),
    category: params.category || 'general',
    ctaPath: params.ctaPath || '/dashboard',
    createdAt: new Date().toISOString(),
    targetAll: params.targetAll,
    targetUserIds: params.targetAll ? [] : Array.from(new Set(params.targetUserIds)),
    readBy: [],
    dismissedBy: [],
  };
  await writeVaultJson(OFFICIAL_NOTIFS_OBJECT, [item, ...existing].slice(0, 80));
  return item;
}

export async function listUserOfficialNotifications(userId: string): Promise<{
  notifications: Array<{
    id: string;
    title: string;
    message: string;
    category: string;
    ctaPath: string;
    createdAt: string;
    read: boolean;
  }>;
  unreadCount: number;
}> {
  noStore();
  const all = await readVaultJson<OfficialNotificationRecord[]>(OFFICIAL_NOTIFS_OBJECT, []);
  const relevant = all
    .filter(
      (n) =>
        (n.targetAll || n.targetUserIds.includes(userId)) &&
        !n.dismissedBy.includes(userId)
    )
    .slice(0, 20)
    .map((n) => ({
      id: n.id,
      title: n.title,
      message: n.message,
      category: n.category,
      ctaPath: n.ctaPath,
      createdAt: n.createdAt,
      read: n.readBy.includes(userId),
    }));

  return {
    notifications: relevant,
    unreadCount: relevant.filter((n) => !n.read).length,
  };
}

export async function markOfficialNotificationState(params: {
  userId: string;
  notificationId?: string;
  dismiss?: boolean;
}): Promise<void> {
  const all = await readVaultJson<OfficialNotificationRecord[]>(OFFICIAL_NOTIFS_OBJECT, []);
  const updated = all.map((n) => {
    if (params.notificationId && n.id !== params.notificationId) return n;
    const readBy = n.readBy.includes(params.userId) ? n.readBy : [...n.readBy, params.userId];
    const dismissedBy =
      params.dismiss && !n.dismissedBy.includes(params.userId)
        ? [...n.dismissedBy, params.userId]
        : n.dismissedBy;
    return { ...n, readBy, dismissedBy };
  });
  await writeVaultJson(OFFICIAL_NOTIFS_OBJECT, updated);
}

export interface CommunicationRecipientItem {
  id: string;
  displayName: string;
  phone: string;
  email: string | null;
  emailVerified: boolean;
  promotionalOptIn: boolean;
  suppressed: boolean;
  suppressionReason?: string;
  pushEligible: boolean;
  status: 'active' | 'suspended';
}

export type RecipientTargetSegment =
  | 'all_verified'
  | 'opted_in_announcements'
  | 'unverified_reminders'
  | 'push_eligible'
  | 'selected';

export async function getCommunicationOverview(params?: {
  filter?: RecipientTargetSegment | 'all';
  search?: string;
}) {
  noStore();
  const [
    users,
    pushSubsRes,
    userSettingsRes,
    emailLogs,
    campaigns,
    drafts,
    suppressions,
    officialNotifs,
    brevoEvents,
  ] = await Promise.all([
    listManagedUserAccounts(),
    supabaseAdmin.from('push_subscriptions').select('user_id').limit(10000),
    supabaseAdmin.from('user_settings').select('user_id, notifications_enabled').limit(10000),
    listEmailDeliveryLogs(500),
    readVaultJson<CommunicationCampaign[]>(CAMPAIGNS_OBJECT, []),
    readVaultJson<CommunicationDraft[]>(DRAFTS_OBJECT, []),
    listSuppressionRecords(),
    readVaultJson<OfficialNotificationRecord[]>(OFFICIAL_NOTIFS_OBJECT, []),
    fetchRecentBrevoEvents(80).catch(() => []),
  ]);

  // Build authoritative event lookup by Brevo messageId so Accepted vs Delivered vs Bounced is truthful
  const brevoStatusByMsgId = new Map<string, { status: 'delivered' | 'bounced' | 'failed'; reason?: string; date?: string }>();
  for (const ev of brevoEvents) {
    const mid = ev?.messageId ? String(ev.messageId).trim() : '';
    const evtName = String(ev?.event || '').toLowerCase();
    if (!mid || !evtName) continue;
    const prev = brevoStatusByMsgId.get(mid);
    if (evtName === 'hard_bounce' || evtName === 'soft_bounce' || evtName === 'invalid_email' || evtName === 'spam') {
      brevoStatusByMsgId.set(mid, { status: 'bounced', reason: ev.reason || evtName, date: ev.date });
    } else if (evtName === 'blocked' || evtName === 'error') {
      brevoStatusByMsgId.set(mid, { status: 'failed', reason: ev.reason || evtName, date: ev.date });
    } else if (evtName === 'delivered' && prev?.status !== 'bounced' && prev?.status !== 'failed') {
      brevoStatusByMsgId.set(mid, { status: 'delivered', date: ev.date });
    }
  }

  let campaignsDirty = false;
  for (const camp of campaigns) {
    if (camp.channel !== 'email' || !Array.isArray(camp.queue)) continue;
    let changed = false;
    for (const q of camp.queue) {
      if (!q.messageId) continue;
      const evState = brevoStatusByMsgId.get(q.messageId);
      if (evState && q.status !== evState.status) {
        q.status = evState.status;
        if (evState.status === 'delivered') q.deliveredAt = evState.date || new Date().toISOString();
        if (evState.reason) q.error = evState.reason;
        changed = true;
      }
    }
    if (changed) {
      campaignsDirty = true;
      recomputeCampaignCounts(camp);
    }
  }
  if (campaignsDirty) {
    writeVaultJson(CAMPAIGNS_OBJECT, campaigns).catch(() => {});
  }

  // Enrich announcements opt-in from auth app_metadata in bulk auth lookup
  const optOutSet = new Set<string>();
  try {
    const { data: authList } = await supabaseAdmin.auth.admin.listUsers({ page: 1, perPage: 1000 });
    for (const u of authList?.users || []) {
      const prefs = (u.app_metadata as any)?.comm_prefs;
      if (prefs && prefs.announcements === false) {
        optOutSet.add(u.id);
      }
    }
  } catch {}

  const disabledPushSet = new Set<string>();
  for (const s of userSettingsRes.data || []) {
    if (s.notifications_enabled === false) disabledPushSet.add(s.user_id);
  }
  const pushUserSet = new Set<string>();
  for (const sub of pushSubsRes.data || []) {
    if (sub.user_id && !disabledPushSet.has(sub.user_id)) {
      pushUserSet.add(sub.user_id);
    }
  }

  const suppressionMap = new Map<string, EmailSuppressionRecord>();
  for (const s of suppressions) suppressionMap.set(s.email, s);

  const enrichedUsers: CommunicationRecipientItem[] = users.map((u: AdminUserAccountRecord) => {
    const emailNorm = u.email ? u.email.trim().toLowerCase() : null;
    const sup = emailNorm ? suppressionMap.get(emailNorm) : undefined;
    const promoOptIn = !optOutSet.has(u.id) && !sup;
    return {
      id: u.id,
      displayName: u.display_name,
      phone: u.phone,
      email: u.email,
      emailVerified: u.email_verified,
      promotionalOptIn: promoOptIn,
      suppressed: Boolean(sup),
      suppressionReason: sup?.reason,
      pushEligible: pushUserSet.has(u.id),
      status: u.status,
    };
  });

  const activeUsers = enrichedUsers.filter((u) => u.status === 'active');
  const verifiedEmailUsers = activeUsers.filter((u) => u.emailVerified && u.email);
  const unverifiedEmailUsers = activeUsers.filter((u) => !u.emailVerified);
  const pushEligibleUsers = activeUsers.filter((u) => u.pushEligible);
  const optedInPromotionalUsers = verifiedEmailUsers.filter((u) => u.promotionalOptIn && !u.suppressed);

  let acceptedDeliveries = 0;
  let confirmedDelivered = 0;
  let failedDeliveries = 0;
  let bouncedDeliveries = 0;
  for (const l of emailLogs) {
    const mid = l.message_id ? String(l.message_id).trim() : '';
    const liveEv = mid ? brevoStatusByMsgId.get(mid) : undefined;
    const st = liveEv?.status || String(l.status || '').toLowerCase();
    if (st === 'delivered') {
      confirmedDelivered++;
    } else if (st === 'accepted') {
      acceptedDeliveries++;
    } else if (st === 'bounced' || st.includes('bounce')) {
      bouncedDeliveries++;
    } else if (st.startsWith('failed') || st === 'spam' || st === 'error' || st === 'blocked') {
      failedDeliveries++;
    }
  }
  const pendingMessages = campaigns
    .filter((c) => c.channel !== 'sms')
    .reduce((acc, c) => acc + (c.pendingCount || 0), 0);

  const q = (params?.search || '').trim().toLowerCase();
  const filter = params?.filter || 'all';
  const filteredRecipients = activeUsers.filter((u) => {
    if (filter === 'all_verified' && (!u.emailVerified || !u.email)) return false;
    if (filter === 'opted_in_announcements' && (!u.emailVerified || !u.promotionalOptIn || u.suppressed)) {
      return false;
    }
    if (filter === 'unverified_reminders' && u.emailVerified) return false;
    if (filter === 'push_eligible' && !u.pushEligible) return false;

    if (!q) return true;
    return (
      u.displayName.toLowerCase().includes(q) ||
      (u.email || '').toLowerCase().includes(q) ||
      u.phone.toLowerCase().includes(q)
    );
  });

  const cleanDrafts = drafts.filter((d) => d.channel === 'email' || d.channel === 'notification');
  const cleanCampaigns = campaigns.filter((c) => c.channel === 'email' || c.channel === 'notification');

  return {
    stats: {
      totalUsers: activeUsers.length,
      verifiedEmailUsers: verifiedEmailUsers.length,
      unverifiedEmailUsers: unverifiedEmailUsers.length,
      pushEligibleUsers: pushEligibleUsers.length,
      optedInPromotionalUsers: optedInPromotionalUsers.length,
      totalEmailsSent: emailLogs.length,
      acceptedDeliveries,
      confirmedDelivered,
      successfulDeliveries: acceptedDeliveries + confirmedDelivered,
      failedDeliveries: failedDeliveries + bouncedDeliveries,
      bouncedDeliveries,
      pendingMessages,
      totalCampaigns: cleanCampaigns.length,
      totalInAppAnnouncements: officialNotifs.length,
    },
    recipients: filteredRecipients.slice(0, 200),
    templates: OFFICIAL_EMAIL_TEMPLATES,
    campaigns: cleanCampaigns.slice(0, 40),
    drafts: cleanDrafts.slice(0, 25),
    emailReadiness: getEmailAuthReadiness(),
  };
}

export interface CommunicationDraft {
  id: string;
  channel: 'email' | 'notification';
  templateId?: string;
  subject: string;
  bodyHtml: string;
  ctaText: string;
  ctaUrl: string;
  isPromotional: boolean;
  updatedAt: string;
}

export async function saveCommunicationDraft(draft: Omit<CommunicationDraft, 'id' | 'updatedAt'> & { id?: string }) {
  const existing = await readVaultJson<CommunicationDraft[]>(DRAFTS_OBJECT, []);
  const id = draft.id || crypto.randomUUID();
  const entry: CommunicationDraft = {
    id,
    channel: draft.channel === 'notification' ? 'notification' : 'email',
    templateId: draft.templateId,
    subject: draft.subject.slice(0, 180),
    bodyHtml: sanitizeEmailHtml(draft.bodyHtml).slice(0, 15000),
    ctaText: draft.ctaText.slice(0, 60),
    ctaUrl: draft.ctaUrl.slice(0, 300),
    isPromotional: Boolean(draft.isPromotional),
    updatedAt: new Date().toISOString(),
  };
  const next = [entry, ...existing.filter((d) => d.id !== id)].slice(0, 30);
  await writeVaultJson(DRAFTS_OBJECT, next);
  return entry;
}

export async function deleteCommunicationDraft(id: string) {
  const existing = await readVaultJson<CommunicationDraft[]>(DRAFTS_OBJECT, []);
  await writeVaultJson(
    DRAFTS_OBJECT,
    existing.filter((d) => d.id !== id)
  );
}

export interface CampaignQueueItem {
  userId: string;
  displayName: string;
  email: string | null;
  phone: string;
  status: 'pending' | 'processing' | 'accepted' | 'delivered' | 'bounced' | 'sent' | 'failed' | 'skipped';
  messageId?: string | null;
  sentAt?: string;
  deliveredAt?: string;
  error?: string;
}

export interface CommunicationCampaign {
  id: string;
  channel: 'email' | 'notification' | 'sms';
  category: string;
  targetSegment: RecipientTargetSegment;
  subject: string;
  bodyHtml: string;
  ctaText: string;
  ctaUrl: string;
  isPromotional: boolean;
  fingerprint: string;
  createdBy: string;
  createdAt: string;
  updatedAt: string;
  status: 'processing' | 'completed' | 'failed';
  totalRecipients: number;
  sentCount: number;
  acceptedCount?: number;
  deliveredCount?: number;
  bouncedCount?: number;
  failedCount: number;
  skippedCount: number;
  pendingCount: number;
  queue: CampaignQueueItem[];
}

function recomputeCampaignCounts(campaign: CommunicationCampaign) {
  const delivered = campaign.queue.filter((q) => q.status === 'delivered').length;
  const accepted = campaign.queue.filter((q) => q.status === 'accepted' || q.status === 'sent').length;
  const bounced = campaign.queue.filter((q) => q.status === 'bounced').length;
  const failed = campaign.queue.filter((q) => q.status === 'failed' || q.status === 'bounced').length;
  const skipped = campaign.queue.filter((q) => q.status === 'skipped').length;
  const pending = campaign.queue.filter((q) => q.status === 'pending' || q.status === 'processing').length;

  campaign.deliveredCount = delivered;
  campaign.acceptedCount = accepted;
  campaign.bouncedCount = bounced;
  campaign.sentCount = accepted + delivered;
  campaign.failedCount = failed;
  campaign.skippedCount = skipped;
  campaign.pendingCount = pending;
  campaign.updatedAt = new Date().toISOString();
  campaign.status =
    pending > 0
      ? 'processing'
      : campaign.sentCount === 0 && failed > 0
      ? 'failed'
      : 'completed';
}

export async function createAndStartCampaign(params: {
  adminId: string;
  channel: 'email' | 'notification';
  category: string;
  targetSegment: RecipientTargetSegment;
  selectedUserIds?: string[];
  subject: string;
  bodyHtml: string;
  ctaText?: string;
  ctaUrl?: string;
  isPromotional?: boolean;
  notificationChannels?: { inApp?: boolean; push?: boolean };
}): Promise<{ ok: boolean; error?: string; status?: number; campaign?: CommunicationCampaign }> {
  const [usersFull, suppressions, pushSubsRes, userSettingsRes, existingCampaigns, authUsersData] =
    await Promise.all([
      listManagedUserAccounts(),
      listSuppressionRecords(),
      params.targetSegment === 'push_eligible'
        ? supabaseAdmin.from('push_subscriptions').select('user_id').limit(10000)
        : Promise.resolve({ data: [] as any[] }),
      params.targetSegment === 'push_eligible'
        ? supabaseAdmin.from('user_settings').select('user_id, notifications_enabled').limit(10000)
        : Promise.resolve({ data: [] as any[] }),
      readVaultJson<CommunicationCampaign[]>(CAMPAIGNS_OBJECT, []),
      supabaseAdmin.auth.admin.listUsers({ page: 1, perPage: 1000 }).catch(() => ({ data: { users: [] } })),
    ]);

  const supMap = new Map<string, EmailSuppressionRecord>();
  suppressions.forEach((s) => supMap.set(s.email, s));

  const optOutSet = new Set<string>();
  for (const u of authUsersData?.data?.users || []) {
    if ((u.app_metadata as any)?.comm_prefs?.announcements === false) optOutSet.add(u.id);
  }

  const pushEligibleSet = new Set<string>();
  if (params.targetSegment === 'push_eligible') {
    const disabledSet = new Set<string>(
      (userSettingsRes.data || []).filter((s: any) => s.notifications_enabled === false).map((s: any) => s.user_id)
    );
    for (const sub of pushSubsRes.data || []) {
      if (sub.user_id && !disabledSet.has(sub.user_id)) pushEligibleSet.add(sub.user_id);
    }
  }

  const selectedSet = new Set(params.selectedUserIds || []);
  const cleanSubject = params.subject.trim().slice(0, 180);
  const cleanBodyHtml =
    params.channel === 'email'
      ? sanitizeEmailHtml(params.bodyHtml).slice(0, 15000)
      : params.bodyHtml.trim().slice(0, 500);
  const siteUrl = getZonoSiteUrl();
  const safeCtaUrl = validateSafeCtaUrl(params.ctaUrl, siteUrl) || '';

  if (!cleanSubject || !cleanBodyHtml) {
    return { ok: false, status: 400, error: 'Subject/title and message body are required.' };
  }

  // Deduplicate strictly by userId + target channel eligibility
  const dedupedTargets = new Map<string, CampaignQueueItem>();
  const seenEmails = new Set<string>();
  for (const u of usersFull) {
    if (u.status !== 'active') continue;
    if (params.targetSegment === 'selected' && !selectedSet.has(u.id)) continue;
    if (params.targetSegment === 'all_verified' && (!u.email_verified || !u.email)) continue;
    if (params.targetSegment === 'opted_in_announcements') {
      const emNorm = (u.email || '').trim().toLowerCase();
      if (!u.email_verified || !emNorm || optOutSet.has(u.id) || supMap.has(emNorm)) continue;
    }
    if (params.targetSegment === 'unverified_reminders' && u.email_verified) continue;
    if (params.targetSegment === 'push_eligible' && !pushEligibleSet.has(u.id)) continue;

    if (params.channel === 'email') {
      const em = (u.email || '').trim().toLowerCase();
      if (!u.email_verified || !em) continue;
      if (params.isPromotional && (optOutSet.has(u.id) || supMap.has(em))) continue;
      if (seenEmails.has(em)) continue;
      seenEmails.add(em);
      dedupedTargets.set(u.id, {
        userId: u.id,
        displayName: u.display_name,
        email: em,
        phone: u.phone,
        status: 'pending',
      });
    } else {
      dedupedTargets.set(u.id, {
        userId: u.id,
        displayName: u.display_name,
        email: u.email,
        phone: u.phone,
        status: 'pending',
      });
    }
  }

  const queue = Array.from(dedupedTargets.values());
  if (queue.length === 0) {
    return {
      ok: false,
      status: 400,
      error:
        params.channel === 'email'
          ? 'No eligible recipients with verified emails matched the selected segment.'
          : 'No eligible recipients matched the selected segment.',
    };
  }

  const fingerprint = crypto
    .createHash('sha256')
    .update(
      JSON.stringify({
        channel: params.channel,
        subject: cleanSubject,
        bodyHtml: cleanBodyHtml,
        segment: params.targetSegment,
        ids: queue.map((q) => q.userId).sort(),
      })
    )
    .digest('hex')
    .slice(0, 24);

  const dup = existingCampaigns.find(
    (c) =>
      c.fingerprint === fingerprint &&
      Date.now() - new Date(c.createdAt).getTime() < 12_000
  );
  if (dup) {
    return {
      ok: false,
      status: 409,
      error: 'Duplicate submission blocked. Wait a few seconds before sending the exact same message.',
    };
  }

  const nowIso = new Date().toISOString();
  const campaign: CommunicationCampaign = {
    id: crypto.randomUUID(),
    channel: params.channel,
    category: params.category || 'general',
    targetSegment: params.targetSegment,
    subject: cleanSubject,
    bodyHtml: cleanBodyHtml,
    ctaText: (params.ctaText || '').trim().slice(0, 60),
    ctaUrl: safeCtaUrl,
    isPromotional: Boolean(params.isPromotional),
    fingerprint,
    createdBy: params.adminId,
    createdAt: nowIso,
    updatedAt: nowIso,
    status: 'processing',
    totalRecipients: queue.length,
    sentCount: 0,
    acceptedCount: 0,
    deliveredCount: 0,
    bouncedCount: 0,
    failedCount: 0,
    skippedCount: 0,
    pendingCount: queue.length,
    queue,
  };

  // For notification campaigns targeting in-app, record official announcement right away cleanly
  if (params.channel === 'notification' && params.notificationChannels?.inApp !== false) {
    const relativePath = safeCtaUrl.startsWith(siteUrl)
      ? safeCtaUrl.slice(siteUrl.length) || '/dashboard'
      : safeCtaUrl || '/dashboard';
    await appendOfficialInAppNotification({
      title: cleanSubject,
      message: applyTemplateTokens(cleanBodyHtml.replace(/<[^>]+>/g, ''), { fullName: '' }),
      category: params.category || 'general',
      ctaPath: relativePath.startsWith('/') ? relativePath : '/dashboard',
      targetAll: false,
      targetUserIds: queue.map((q) => q.userId),
    });
  }

  await writeVaultJson(CAMPAIGNS_OBJECT, [campaign, ...existingCampaigns].slice(0, 60));

  // Process first Vercel-Free-safe batch immediately
  const updated = await processCampaignBatch(campaign.id, 6, {
    sendPush: params.notificationChannels?.push !== false,
  });

  return { ok: true, campaign: updated || campaign };
}

export async function processCampaignBatch(
  campaignId: string,
  batchSize = 6,
  opts?: { sendPush?: boolean }
): Promise<CommunicationCampaign | null> {
  const startedAt = Date.now();
  const campaigns = await readVaultJson<CommunicationCampaign[]>(CAMPAIGNS_OBJECT, []);
  const idx = campaigns.findIndex((c) => c.id === campaignId);
  if (idx === -1) return null;

  const campaign = campaigns[idx];
  const siteUrl = getZonoSiteUrl();
  const pendingIndices = campaign.queue
    .map((q, i) => (q.status === 'pending' ? i : -1))
    .filter((i) => i !== -1)
    .slice(0, batchSize);

  if (pendingIndices.length === 0) {
    recomputeCampaignCounts(campaign);
    return campaign;
  }

  if (campaign.channel === 'email') {
    // Mark selected items processing cleanly without wasting extra Storage round trips
    for (const qi of pendingIndices) {
      campaign.queue[qi].status = 'processing';
    }

    const logBatch: Array<{
      purpose: string;
      recipientEmail: string;
      messageId?: string | null;
      status: string;
      errorMessage?: string | null;
      campaignId?: string | null;
    }> = [];

    // Send with safe concurrency of 3 + strict 6.5s deadline guard so Vercel Free never hits 10s timeout
    for (let offset = 0; offset < pendingIndices.length; offset += 3) {
      if (Date.now() - startedAt > 6500) {
        // Revert unprocessed items back to pending for next batch call
        for (const remIdx of pendingIndices.slice(offset)) {
          if (campaign.queue[remIdx].status === 'processing') {
            campaign.queue[remIdx].status = 'pending';
          }
        }
        break;
      }

      const chunk = pendingIndices.slice(offset, offset + 3);
      await Promise.all(
        chunk.map(async (qi) => {
          const item = campaign.queue[qi];
          if (!item.email) {
            item.status = 'skipped';
            item.error = 'No verified email';
            return;
          }

          const unsubToken = campaign.isPromotional
            ? createUnsubscribeToken(item.userId, item.email)
            : null;
          const res = await sendZonoOfficialCampaignEmail({
            toEmail: item.email,
            toName: item.displayName,
            subject: campaign.subject,
            rawBodyHtml: campaign.bodyHtml,
            ctaText: campaign.ctaText,
            ctaUrl: campaign.ctaUrl || `${siteUrl}/dashboard`,
            unsubscribeUrl: unsubToken
              ? `${siteUrl}/api/communication/unsubscribe?token=${encodeURIComponent(unsubToken)}`
              : undefined,
            isPromotional: campaign.isPromotional,
            campaignId: campaign.id,
            skipLog: true,
          });

          if (res.ok) {
            item.status = 'accepted';
            item.messageId = res.messageId || null;
            item.sentAt = new Date().toISOString();
            item.error = undefined;
            logBatch.push({
              purpose: 'admin_campaign',
              recipientEmail: item.email,
              messageId: res.messageId || null,
              status: 'accepted',
              campaignId: campaign.id,
            });
          } else {
            item.status = 'failed';
            item.error = res.userMessage || res.error?.slice(0, 180) || `HTTP ${res.statusCode}`;
            logBatch.push({
              purpose: 'admin_campaign',
              recipientEmail: item.email,
              status: `failed_${res.statusCode}`,
              errorMessage: (res.userMessage || res.error || '').slice(0, 300),
              campaignId: campaign.id,
            });
          }
        })
      );
    }

    if (logBatch.length > 0) {
      await logEmailDeliveryBatch(logBatch);
    }
  } else if (campaign.channel === 'notification') {
    for (const qi of pendingIndices) {
      const item = campaign.queue[qi];
      if (opts?.sendPush === false) {
        item.status = 'sent';
        continue;
      }
      const relUrl = campaign.ctaUrl.startsWith(siteUrl)
        ? campaign.ctaUrl.slice(siteUrl.length) || '/dashboard'
        : '/dashboard';
      const plainBody = applyTemplateTokens(campaign.bodyHtml.replace(/<[^>]+>/g, ''), {
        fullName: item.displayName,
      }).slice(0, 180);
      const pushRes = await sendPushNotificationToUser(item.userId, {
        title: applyTemplateTokens(campaign.subject, { fullName: item.displayName }),
        body: plainBody,
        icon: '/icon-v2-192.png',
        badge: '/badge-96.png',
        url: relUrl.startsWith('/') ? relUrl : '/dashboard',
        tag: `zono-official-${campaign.id}`,
      });
      if (pushRes.sent > 0 || pushRes.failed === 0) {
        item.status = 'sent';
      } else {
        item.status = 'failed';
        item.error = pushRes.errors?.[0] || 'Push delivery failed';
      }
    }
  }

  recomputeCampaignCounts(campaign);
  campaigns[idx] = campaign;
  await writeVaultJson(CAMPAIGNS_OBJECT, campaigns);
  return campaign;
}

export async function recordBrevoWebhookEvents(events: any[]): Promise<number> {
  let processed = 0;
  for (const ev of events) {
    const email = String(ev?.email || '').trim().toLowerCase();
    const evt = String(ev?.event || '').toLowerCase();
    if (!email || !evt) continue;
    processed++;

    if (evt === 'hard_bounce' || evt === 'invalid_email' || evt === 'blocked') {
      await addEmailSuppression(email, 'hard_bounce');
      await logEmailDelivery({ purpose: 'webhook', recipientEmail: email, status: evt, messageId: ev['message-id'] });
    } else if (evt === 'spam' || evt === 'complaint') {
      await addEmailSuppression(email, 'spam');
      await logEmailDelivery({ purpose: 'webhook', recipientEmail: email, status: 'spam', messageId: ev['message-id'] });
    } else if (evt === 'unsubscribed') {
      await addEmailSuppression(email, 'unsubscribed');
      await logEmailDelivery({ purpose: 'webhook', recipientEmail: email, status: 'unsubscribed', messageId: ev['message-id'] });
    } else if (evt === 'delivered') {
      await logEmailDelivery({ purpose: 'webhook', recipientEmail: email, status: 'delivered', messageId: ev['message-id'] });
    }
  }
  return processed;
}
