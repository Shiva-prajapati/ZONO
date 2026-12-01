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
    // 1. Check user_settings (notifications_enabled, preview_notifications, vibration_enabled)
    const { data: settings } = await supabaseAdmin
      .from('user_settings')
      .select('notifications_enabled, preview_notifications, vibration_enabled')
      .eq('user_id', recipientId)
      .maybeSingle();

    if (settings && settings.notifications_enabled === false) {
      return;
    }

    // 2. Check conversation mute setting
    const { data: member } = await supabaseAdmin
      .from('conversation_members')
      .select('is_muted')
      .eq('conversation_id', payload.conversationId)
      .eq('user_id', recipientId)
      .maybeSingle();

    if (member?.is_muted) {
      return;
    }

    // 3. Respect hide-preview privacy setting (default hide if preview_notifications is false)
    const hidePreview = settings?.preview_notifications === false;
    const safePayload: PushPayload = {
      ...payload,
      body: hidePreview ? 'New private message ❤️' : payload.body,
      vibrate: settings?.vibration_enabled ?? true,
    };

    // 4. Fetch recipient's push subscriptions
    const { data: subs, error: subErr } = await supabaseAdmin
      .from('push_subscriptions')
      .select('id, endpoint, p256dh, auth')
      .eq('user_id', recipientId);

    if (subErr || !subs || subs.length === 0) return;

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
