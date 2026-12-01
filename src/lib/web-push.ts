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
  conversationId: string;
  senderId: string;
  unreadCount?: number;
  vibrate?: boolean;
}

/**
 * Dispatches real encrypted Web Push notifications to all registered devices of a recipient.
 * Respects mute state, user notification preferences, message preview privacy, and prunes expired subscriptions.
 */
export async function sendPushNotificationToUser(recipientId: string, payload: PushPayload) {
  if (!configured || !recipientId || recipientId === payload.senderId) return;

  try {
    // Run preference, mute, and device subscription lookups concurrently for minimal latency
    const [settingsRes, memberRes, subsRes] = await Promise.all([
      supabaseAdmin
        .from('user_settings')
        .select('notifications_enabled, preview_notifications, vibration_enabled')
        .eq('user_id', recipientId)
        .maybeSingle(),
      supabaseAdmin
        .from('conversation_members')
        .select('is_muted')
        .eq('conversation_id', payload.conversationId)
        .eq('user_id', recipientId)
        .maybeSingle(),
      supabaseAdmin
        .from('push_subscriptions')
        .select('id, endpoint, p256dh, auth')
        .eq('user_id', recipientId),
    ]);

    const settings = settingsRes.data;
    if (settings && settings.notifications_enabled === false) {
      return;
    }

    if (memberRes.data?.is_muted) {
      return;
    }

    const subs = subsRes.data;
    if (subsRes.error || !subs || subs.length === 0) return;

    // Respect hide-preview privacy setting (default hide if preview_notifications is false)
    const hidePreview = settings?.preview_notifications === false;
    const safePayload: PushPayload = {
      ...payload,
      title: hidePreview ? 'ZONO' : payload.title,
      body: hidePreview ? 'New private message ❤️' : payload.body,
      icon: hidePreview ? '/icon-192.png' : payload.icon || '/icon-192.png',
      badge: '/badge-96.png',
      image: hidePreview ? undefined : payload.image,
      sound: payload.sound || '/sounds/zono-tone.wav',
      timestamp: payload.timestamp || Date.now(),
      vibrate: settings?.vibration_enabled ?? true,
    };

    const jsonPayload = JSON.stringify(safePayload);

    await Promise.allSettled(
      subs.map(async (sub) => {
        try {
          await webpush.sendNotification(
            {
              endpoint: sub.endpoint,
              keys: {
                p256dh: sub.p256dh,
                auth: sub.auth,
              },
            },
            jsonPayload,
            { TTL: 60 * 60 * 12, urgency: 'high' }
          );
        } catch (err: any) {
          // Prune expired / unsubscribed endpoints (404 or 410 Gone)
          if (err?.statusCode === 404 || err?.statusCode === 410) {
            await supabaseAdmin.from('push_subscriptions').delete().eq('id', sub.id);
          }
        }
      })
    );
  } catch (err) {
    console.warn('Web Push dispatch warning:', err);
  }
}
