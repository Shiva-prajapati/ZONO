'use client';

import { authFetch } from '@/lib/api-fetch';

function urlBase64ToUint8Array(base64String: string): Uint8Array {
  const padding = '='.repeat((4 - (base64String.length % 4)) % 4);
  const base64 = (base64String + padding).replace(/-/g, '+').replace(/_/g, '/');
  const rawData = window.atob(base64);
  const outputArray = new Uint8Array(rawData.length);
  for (let i = 0; i < rawData.length; ++i) {
    outputArray[i] = rawData.charCodeAt(i);
  }
  return outputArray;
}

function keysEqual(existingKey: ArrayBuffer | null | undefined, expectedKey: Uint8Array): boolean {
  if (!existingKey) return false;
  const existing = new Uint8Array(existingKey);
  if (existing.length !== expectedKey.length) return false;
  for (let i = 0; i < existing.length; i++) {
    if (existing[i] !== expectedKey[i]) return false;
  }
  return true;
}

async function ensureServiceWorkerReady(): Promise<ServiceWorkerRegistration> {
  const existingReg = await navigator.serviceWorker.getRegistration();
  if (!existingReg) {
    await navigator.serviceWorker.register('/sw.js', { scope: '/' });
  }
  return Promise.race([
    navigator.serviceWorker.ready,
    new Promise<never>((_, reject) =>
      setTimeout(() => reject(new Error('Service worker activation timed out')), 10_000)
    ),
  ]);
}

export type PushSupportState = 'supported' | 'ios-needs-install' | 'in-app-browser' | 'unsupported';

export function isInAppBrowser(): boolean {
  if (typeof window === 'undefined') return false;
  const ua = window.navigator.userAgent || '';
  return /\b(FBAN|FBAV|Instagram|WhatsApp|Line|MicroMessenger|Snapchat|Twitter|LinkedInApp)\b|; wv\)/i.test(
    ua
  );
}

export function getWebPushSupport(): PushSupportState {
  if (typeof window === 'undefined') return 'unsupported';
  const ua = window.navigator.userAgent || '';
  const isIOS = /iPhone|iPad|iPod/i.test(ua);
  const isStandalone =
    window.matchMedia('(display-mode: standalone)').matches || (window.navigator as any).standalone === true;

  if (isInAppBrowser()) {
    return 'in-app-browser';
  }
  if (isIOS && !isStandalone) {
    return 'ios-needs-install';
  }
  if (!('serviceWorker' in navigator) || !('PushManager' in window) || !('Notification' in window)) {
    return 'unsupported';
  }
  return 'supported';
}

async function requestNotificationPermissionCompat(): Promise<NotificationPermission> {
  if (typeof Notification === 'undefined') return 'denied';
  if (Notification.permission === 'granted') return 'granted';
  try {
    let cbPerm: NotificationPermission | null = null;
    const maybePromise = Notification.requestPermission((perm) => {
      cbPerm = perm;
    });
    if (maybePromise && typeof (maybePromise as Promise<NotificationPermission>).then === 'function') {
      return await maybePromise;
    }
    return cbPerm || Notification.permission;
  } catch {
    return await Notification.requestPermission();
  }
}

export async function subscribeToWebPush(): Promise<{
  success: boolean;
  permission: NotificationPermission | 'unsupported';
  blockedReason?: 'denied' | 'dismissed' | 'in-app-browser' | 'ios-needs-install' | 'unsupported';
  error?: string;
}> {
  if (typeof window === 'undefined' || !('Notification' in window)) {
    return {
      success: false,
      permission: 'unsupported',
      blockedReason: 'unsupported',
      error: 'This browser does not support web notifications. Open ZONO in Chrome, Edge, or Safari.',
    };
  }

  const support = getWebPushSupport();
  if (support === 'in-app-browser') {
    return {
      success: false,
      permission: Notification.permission,
      blockedReason: 'in-app-browser',
      error: 'In-app browsers block notification permissions. Tap ⋮ (menu) -> "Open in Chrome" or "Open in Safari".',
    };
  }
  if (support === 'ios-needs-install') {
    return {
      success: false,
      permission: Notification.permission,
      blockedReason: 'ios-needs-install',
      error: 'On iPhone/iPad, tap Share -> Add to Home Screen first to enable background push notifications.',
    };
  }
  if (support === 'unsupported') {
    return {
      success: false,
      permission: 'unsupported',
      blockedReason: 'unsupported',
      error: 'Push notifications are unsupported in this browser or private window. Use standard Chrome, Edge, or Safari.',
    };
  }

  try {
    // Request permission synchronously on user gesture (before any async fetches) so Safari/Chrome keep activation
    const permission = await requestNotificationPermissionCompat();
    if (permission === 'denied') {
      return {
        success: false,
        permission,
        blockedReason: 'denied',
        error:
          'Notifications are currently blocked by your browser or phone settings. Tap the lock/tune icon in the address bar -> Permissions -> Allow Notifications (or enable ZONO / Chrome in Phone Settings -> Notifications).',
      };
    }
    if (permission !== 'granted') {
      return {
        success: false,
        permission,
        blockedReason: 'dismissed',
        error: 'Notification prompt was dismissed. Tap the switch again and choose "Allow" when prompted.',
      };
    }

    return await registerPushSubscription(permission);
  } catch (err: any) {
    return {
      success: false,
      permission: Notification.permission,
      error: err?.message || 'Push subscription failed',
    };
  }
}

async function registerPushSubscription(permission: NotificationPermission): Promise<{
  success: boolean;
  permission: NotificationPermission | 'unsupported';
  error?: string;
}> {
  try {
    const [reg, keyRes] = await Promise.all([ensureServiceWorkerReady(), fetch('/api/push')]);
    const keyJson = await keyRes.json();
    const vapidKey = keyJson.publicKey || process.env.NEXT_PUBLIC_VAPID_PUBLIC_KEY;

    if (!vapidKey) {
      return { success: false, permission, error: 'Web Push VAPID public key is not configured on the server' };
    }

    const expectedKeyBytes = urlBase64ToUint8Array(vapidKey);
    let sub = await reg.pushManager.getSubscription();

    // If an old browser subscription was created with a mismatched VAPID key, rotate cleanly
    if (sub && !keysEqual(sub.options?.applicationServerKey, expectedKeyBytes)) {
      try {
        await sub.unsubscribe();
      } catch {}
      sub = null;
    }

    if (!sub) {
      sub = await reg.pushManager.subscribe({
        userVisibleOnly: true,
        applicationServerKey: expectedKeyBytes as unknown as BufferSource,
      });
    }

    const deviceName = /Android|iPhone|iPad/i.test(navigator.userAgent) ? 'Mobile App' : 'Desktop Browser';
    const saveRes = await authFetch('/api/push', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ subscription: sub.toJSON(), deviceName }),
    });

    if (!saveRes.ok) {
      const errJson = await saveRes.json().catch(() => ({}));
      return { success: false, permission, error: errJson.error || 'Could not save subscription' };
    }

    return { success: true, permission };
  } catch (err: any) {
    return {
      success: false,
      permission: typeof Notification !== 'undefined' ? Notification.permission : 'unsupported',
      error: err?.message || 'Push subscription failed',
    };
  }
}

/**
 * Silently ensures push subscription is synced with server ONLY if permission is already granted.
 * Restores missing or rotated subscriptions without ever prompting the user.
 */
export async function syncGrantedPushSubscription(): Promise<{ synced: boolean; error?: string }> {
  if (
    typeof window === 'undefined' ||
    !('Notification' in window) ||
    Notification.permission !== 'granted' ||
    getWebPushSupport() !== 'supported'
  ) {
    return { synced: false };
  }
  const res = await registerPushSubscription('granted');
  return { synced: res.success, error: res.error };
}

export async function sendTestWebPush(): Promise<{
  success: boolean;
  sent?: number;
  failed?: number;
  skippedReason?: string;
  error?: string;
}> {
  const res = await authFetch('/api/push', { method: 'PUT' });
  const json = await res.json().catch(() => ({}));
  if (!res.ok) {
    return { success: false, error: json.error || 'Test push failed' };
  }
  return {
    success: (json.sent || 0) > 0,
    sent: json.sent || 0,
    failed: json.failed || 0,
    skippedReason: json.skippedReason,
    error: json.errors?.[0],
  };
}

export async function unsubscribeFromWebPush(): Promise<void> {
  if (typeof window === 'undefined' || !('serviceWorker' in navigator)) return;
  try {
    const reg = await navigator.serviceWorker.getRegistration();
    const sub = await reg?.pushManager.getSubscription();
    const endpoint = sub?.endpoint;
    if (sub) {
      await sub.unsubscribe();
    }
    await authFetch('/api/push', {
      method: 'DELETE',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ endpoint }),
    });
  } catch {}
}
