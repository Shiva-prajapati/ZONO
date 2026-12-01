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

export type PushSupportState = 'supported' | 'ios-needs-install' | 'unsupported';

export function getWebPushSupport(): PushSupportState {
  if (typeof window === 'undefined') return 'unsupported';
  const ua = window.navigator.userAgent || '';
  const isIOS = /iPhone|iPad|iPod/i.test(ua);
  const isStandalone =
    window.matchMedia('(display-mode: standalone)').matches || (window.navigator as any).standalone === true;

  if (isIOS && !isStandalone) {
    return 'ios-needs-install';
  }
  if (!('serviceWorker' in navigator) || !('PushManager' in window) || !('Notification' in window)) {
    return 'unsupported';
  }
  return 'supported';
}

export async function subscribeToWebPush(): Promise<{
  success: boolean;
  permission: NotificationPermission | 'unsupported';
  error?: string;
}> {
  if (typeof window === 'undefined' || !('Notification' in window)) {
    return { success: false, permission: 'unsupported', error: 'Browser does not support notifications' };
  }

  const support = getWebPushSupport();
  if (support === 'ios-needs-install') {
    return {
      success: false,
      permission: Notification.permission,
      error: 'On iPhone/iPad, tap Share -> Add to Home Screen first to enable background push notifications.',
    };
  }
  if (support === 'unsupported') {
    return { success: false, permission: 'unsupported', error: 'Push notifications are unsupported in this browser' };
  }

  try {
    const permission =
      Notification.permission === 'granted' ? 'granted' : await Notification.requestPermission();
    if (permission !== 'granted') {
      return { success: false, permission, error: 'Notification permission was not granted' };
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
