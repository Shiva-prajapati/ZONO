import * as webpush from 'web-push';
import { supabaseAdmin } from '@/lib/supabase-admin';

const publicKey = process.env.NEXT_PUBLIC_VAPID_PUBLIC_KEY || '';
const privateKey = process.env.VAPID_PRIVATE_KEY || '';
const subject = process.env.VAPID_SUBJECT || 'mailto:admin@zono.app';

let configured = false;
if (publicKey && privateKey) {
  try {
    webpush.setVapidDetails(subject, publicKey, privateKey);
    configured = true;
  } catch (err) {
    console.warn('Web Push VAPID configuration failed:', err);
  }
}

export function isWebPushConfigured(): boolean {
  return configured;
}

export interface PushPayload {
  title: string;
  body: string;
  icon?: string;
  badge?: string;
  image?: string;
  sound?: string;
  timestamp?: number;
  tag?: string;
  url: string;
  conversationId?: string;
  senderId?: string;
  locked?: boolean;
  unreadCount?: number;
  vibrate?: boolean;
  isCall?: boolean;
  callId?: string;
  callType?: 'voice' | 'video';
  requireInteraction?: boolean;
}

export interface PushDeliveryResult {
  configured: boolean;
  attempted: number;
  sent: number;
  failed: number;
  pruned: number;
  skippedReason?: string;
  errors?: string[];
}

function sanitizePushUrl(url?: string): string | undefined {
  if (!url || typeof url !== 'string') return undefined;
  const trimmed = url.trim();
  if (!trimmed || trimmed.startsWith('data:') || trimmed.length > 350) return undefined;
  return trimmed;
}

/**
 * Dispatches real encrypted Web Push notifications to all registered devices of a recipient.
 * Respects mute state, user notification preferences, message preview privacy, retries compact fallback,
 * logs delivery failures cleanly, and prunes expired subscriptions.
 */
export async function sendPushNotificationToUser(
  recipientId: string,
  payload: PushPayload
): Promise<PushDeliveryResult> {
  if (!configured) {
    console.warn('[ZONO WebPush] Skipped push: VAPID keys are not configured.');
    return { configured: false, attempted: 0, sent: 0, failed: 0, pruned: 0, skippedReason: 'vapid_not_configured' };
  }
  if (!recipientId || recipientId === payload.senderId) {
    return { configured: true, attempted: 0, sent: 0, failed: 0, pruned: 0, skippedReason: 'invalid_recipient' };
  }

  try {
    const isUuidConv = /^[0-9a-f-]{36}$/i.test(payload.conversationId || '');

    // Run preference, mute, and device subscription lookups concurrently for minimal latency
    const [settingsRes, memberRes, subsRes] = await Promise.all([
      supabaseAdmin
        .from('user_settings')
        .select('notifications_enabled, preview_notifications, vibration_enabled')
        .eq('user_id', recipientId)
        .maybeSingle(),
      isUuidConv
        ? supabaseAdmin
            .from('conversation_members')
            .select('is_muted')
            .eq('conversation_id', payload.conversationId)
            .eq('user_id', recipientId)
            .maybeSingle()
        : Promise.resolve({ data: null, error: null }),
      supabaseAdmin
        .from('push_subscriptions')
        .select('id, endpoint, p256dh, auth')
        .eq('user_id', recipientId),
    ]);

    const settings = settingsRes.data;
    if (settings && settings.notifications_enabled === false) {
      return { configured: true, attempted: 0, sent: 0, failed: 0, pruned: 0, skippedReason: 'notifications_disabled' };
    }

    if (memberRes.data?.is_muted) {
      return { configured: true, attempted: 0, sent: 0, failed: 0, pruned: 0, skippedReason: 'conversation_muted' };
    }

    const subs = subsRes.data;
    if (subsRes.error || !subs || subs.length === 0) {
      return {
        configured: true,
        attempted: 0,
        sent: 0,
        failed: 0,
        pruned: 0,
        skippedReason: subsRes.error ? `sub_query_error:${subsRes.error.message}` : 'no_subscriptions',
      };
    }

    // Respect lock & hide-preview privacy setting & enforce safe payload size under Web Push 4KB limit
    const hidePreview = Boolean(payload.locked) || settings?.preview_notifications === false;
    const rawBody = (payload.body || 'New private message ❤️').trim();
    const safeBody = rawBody.length > 180 ? `${rawBody.slice(0, 177)}...` : rawBody;
    const safeIcon = sanitizePushUrl(payload.icon) || '/icon-v2-192.png';
    const safeImage = hidePreview ? undefined : sanitizePushUrl(payload.image);

    const defaultFallbackBody = payload.isCall ? 'Incoming ZONO call...' : 'New private message ❤️';
    const safePayload: PushPayload = {
      ...payload,
      title: hidePreview ? 'ZONO' : (payload.title || 'ZONO').slice(0, 80),
      body: hidePreview ? defaultFallbackBody : safeBody,
      icon: hidePreview ? '/icon-v2-192.png' : safeIcon,
      badge: '/badge-96.png',
      ...(safeImage ? { image: safeImage } : {}),
      timestamp: payload.timestamp || Date.now(),
      vibrate: settings?.vibration_enabled ?? true,
    };
    delete (safePayload as any).sound;

    const jsonPayload = JSON.stringify(safePayload);
    const compactPayload = JSON.stringify({
      title: safePayload.title,
      body: hidePreview ? 'New private message ❤️' : safeBody.slice(0, 90),
      icon: '/icon-v2-192.png',
      badge: '/badge-96.png',
      url: payload.url,
      conversationId: payload.conversationId,
      tag: payload.tag,
    });

    let sent = 0;
    let failed = 0;
    let pruned = 0;
    const errors: string[] = [];

    await Promise.allSettled(
      subs.map(async (sub) => {
        const subObj = {
          endpoint: sub.endpoint,
          keys: { p256dh: sub.p256dh, auth: sub.auth },
        };
        try {
          await webpush.sendNotification(subObj, jsonPayload, { TTL: 60 * 60 * 12, urgency: 'high' });
          sent++;
        } catch (err: any) {
          const status = err?.statusCode;
          // Retry once with compact local-asset payload if push provider rejected rich payload size/format
          if (status === 400 || status === 413) {
            try {
              await webpush.sendNotification(subObj, compactPayload, { TTL: 60 * 60 * 12, urgency: 'high' });
              sent++;
              return;
            } catch (retryErr: any) {
              err = retryErr;
            }
          }

          failed++;
          const msg = `${err?.statusCode || 'ERR'}: ${err?.message || 'Push failed'}`;
          errors.push(msg);
          let endpointHost = 'unknown';
          try { endpointHost = new URL(sub.endpoint).host; } catch {}
          console.error('[ZONO WebPush] Delivery failed:', {
            endpointHost,
            statusCode: err?.statusCode,
            body: typeof err?.body === 'string' ? err.body.slice(0, 180) : undefined,
            message: err?.message,
          });

          // Prune expired / unsubscribed endpoints (404 or 410 Gone)
          if (err?.statusCode === 404 || err?.statusCode === 410) {
            await supabaseAdmin.from('push_subscriptions').delete().eq('id', sub.id);
            pruned++;
          }
        }
      })
    );

    return { configured: true, attempted: subs.length, sent, failed, pruned, ...(errors.length ? { errors } : {}) };
  } catch (err: any) {
    console.error('[ZONO WebPush] Unexpected dispatch error:', err);
    return {
      configured: true,
      attempted: 0,
      sent: 0,
      failed: 1,
      pruned: 0,
      errors: [err?.message || 'Unexpected push error'],
    };
  }
}
