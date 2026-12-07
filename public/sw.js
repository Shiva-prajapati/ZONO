const SW_VERSION = 'zono-v3.8.0';
const STATIC_CACHE = `zono-static-${SW_VERSION}`;
const PRECACHE_URLS = [
  '/offline.html',
  '/manifest.json',
  '/favicon-v2.ico',
  '/icon-v2-192.png',
  '/icon-v2-512.png',
  '/icon-v2-maskable-192.png',
  '/icon-v2-maskable-512.png',
  '/apple-touch-icon-v2.png',
  '/badge-96.png',
  '/images/zono-brand-64.webp',
  '/images/zono-brand-128.webp',
  '/sounds/zono-tone.wav',
  '/sounds/zono-ringtone.wav',
];

self.addEventListener('install', (event) => {
  event.waitUntil(
    caches.open(STATIC_CACHE).then((cache) => cache.addAll(PRECACHE_URLS)).catch(() => {})
  );
  // Activate immediately so fixed notification & cache handlers apply without reinstalling PWA
  self.skipWaiting();
});

self.addEventListener('activate', (event) => {
  event.waitUntil(
    Promise.all([
      caches
        .keys()
        .then((keys) =>
          Promise.all(keys.filter((k) => k !== STATIC_CACHE).map((k) => caches.delete(k)))
        ),
      self.registration?.navigationPreload ? self.registration.navigationPreload.enable().catch(() => {}) : Promise.resolve(),
    ]).then(() => self.clients.claim())
  );
});

self.addEventListener('message', (event) => {
  if (event.data && event.data.type === 'SKIP_WAITING') {
    self.skipWaiting();
  }
});

self.addEventListener('fetch', (event) => {
  const { request } = event;
  if (request.method !== 'GET') return;

  const url = new URL(request.url);

  // NEVER cache API routes, auth endpoints, or external Supabase requests (security & privacy)
  if (
    url.origin !== self.location.origin ||
    url.pathname.startsWith('/api/') ||
    url.pathname.includes('supabase')
  ) {
    return;
  }

  // Immutable content-hashed Next.js static bundles: Cache-First (zero redundant network hops)
  if (url.pathname.startsWith('/_next/static/')) {
    event.respondWith(
      caches.open(STATIC_CACHE).then(async (cache) => {
        const cached = await cache.match(request);
        if (cached) return cached;
        const res = await fetch(request);
        if (res && res.ok) cache.put(request, res.clone()).catch(() => {});
        return res;
      })
    );
    return;
  }

  // Manifest, icons & media: Stale-While-Revalidate (instant paint on repeat launch, silent updates)
  if (
    url.pathname === '/manifest.json' ||
    url.pathname.startsWith('/icon') ||
    url.pathname.startsWith('/apple-touch-icon') ||
    url.pathname.startsWith('/badge') ||
    url.pathname.startsWith('/favicon') ||
    url.pathname.startsWith('/sounds/') ||
    url.pathname.endsWith('.png') ||
    url.pathname.endsWith('.webp') ||
    url.pathname.endsWith('.avif') ||
    url.pathname.endsWith('.svg') ||
    url.pathname.endsWith('.wav')
  ) {
    event.respondWith(
      caches.open(STATIC_CACHE).then(async (cache) => {
        const cached = await cache.match(request);
        const networkPromise = fetch(request)
          .then((res) => {
            if (res && res.ok) cache.put(request, res.clone()).catch(() => {});
            return res;
          })
          .catch(() => cached || Response.error());
        return cached || networkPromise;
      })
    );
    return;
  }

  // Navigation requests: Network-first using parallel navigationPreload with offline fallback page
  if (request.mode === 'navigate') {
    event.respondWith(
      (async () => {
        try {
          const preloaded = event.preloadResponse ? await event.preloadResponse : null;
          if (preloaded) return preloaded;
          return await fetch(request);
        } catch {
          const cache = await caches.open(STATIC_CACHE);
          return (await cache.match('/offline.html')) || Response.error();
        }
      })()
    );
  }
});

// Web Push Notification handler (works even when app is backgrounded/closed where OS allows)
self.addEventListener('push', (event) => {
  let payload = {};
  if (event.data) {
    try {
      payload = event.data.json();
    } catch {
      try {
        payload = { title: 'ZONO', body: event.data.text() || 'New private message ❤️', url: '/chat' };
      } catch {
        payload = { title: 'ZONO', body: 'New private message ❤️', url: '/chat' };
      }
    }
  } else {
    payload = { title: 'ZONO', body: 'New private message ❤️', url: '/chat' };
  }

  const targetUrl = payload.url || '/chat';
  const isLockedNotif = Boolean(payload.locked);
  const title = isLockedNotif ? 'ZONO' : payload.title || 'ZONO';
  const body = isLockedNotif ? 'New private message ❤️' : payload.body || 'New private message ❤️';
  const tag = payload.tag || `zono-chat-${payload.conversationId || 'msg'}`;
  const data = {
    url: targetUrl,
    conversationId: payload.conversationId,
    isCall: Boolean(payload.isCall),
    callId: payload.callId,
    callType: payload.callType,
    locked: isLockedNotif,
  };

  const options = {
    body,
    icon: isLockedNotif ? '/icon-v2-192.png' : payload.icon || '/icon-v2-192.png',
    badge: payload.badge || '/badge-96.png',
    ...(!isLockedNotif && payload.image ? { image: payload.image } : {}),
    timestamp: payload.timestamp || Date.now(),
    tag,
    renotify: true,
    ...(payload.isCall || payload.requireInteraction ? { requireInteraction: true } : {}),
    ...(payload.isCall
      ? {
          actions: [
            { action: 'accept_call', title: 'Answer' },
            { action: 'decline_call', title: 'Decline' },
          ],
        }
      : {}),
    ...(payload.vibrate === false
      ? {}
      : { vibrate: payload.isCall ? [260, 150, 260, 150, 400] : [80, 40, 120] }),
    data,
  };

  event.waitUntil(
    self.clients.matchAll({ type: 'window', includeUncontrolled: true }).then((clientList) => {
      // Notify open tabs silently so badges/sounds/lists update right away
      for (const client of clientList) {
        try {
          client.postMessage({
            type: 'ZONO_PUSH_RECEIVED',
            conversationId: payload.conversationId,
            unreadCount: payload.unreadCount,
            isCall: Boolean(payload.isCall),
            callId: payload.callId,
          });
        } catch {}
      }

      // Suppress system notification ONLY when user is actively viewing ZONO (calls) or this conversation (messages)
      const isFocusedOnZono = clientList.some(
        (client) => client.focused === true && client.visibilityState === 'visible'
      );
      const isViewingChat = payload.isCall
        ? isFocusedOnZono
        : Boolean(payload.conversationId) &&
          clientList.some(
            (client) =>
              client.focused === true &&
              client.visibilityState === 'visible' &&
              client.url.includes(payload.conversationId)
          );
      if (isViewingChat) return;

      if (self.navigator && 'setAppBadge' in self.navigator && typeof payload.unreadCount === 'number') {
        try {
          if (payload.unreadCount > 0) {
            self.navigator.setAppBadge(payload.unreadCount);
          } else {
            self.navigator.clearAppBadge();
          }
        } catch {}
      }

      return self.registration
        .showNotification(title, options)
        .catch((err) => {
          console.warn('[ZONO SW] Rich notification failed, falling back to local ZONO icon:', err);
          return self.registration.showNotification(title, {
            body,
            icon: '/icon-192.png',
            badge: '/badge-96.png',
            tag,
            renotify: true,
            data,
          });
        })
        .catch((err) => {
          console.error('[ZONO SW] Fallback notification error, showing bare alert:', err);
          return self.registration.showNotification('ZONO', {
            body: 'New private message ❤️',
            data,
          });
        });
    })
  );
});

self.addEventListener('notificationclick', (event) => {
  event.notification.close();
  const data = event.notification.data || {};
  let targetUrl = data.url || '/chat';

  if (data.isCall) {
    const sep = targetUrl.includes('?') ? '&' : '?';
    if (event.action === 'accept_call') {
      targetUrl = `${targetUrl}${sep}autoAccept=1`;
    } else if (event.action === 'decline_call') {
      targetUrl = `${targetUrl}${sep}callAction=decline`;
    }
  }

  event.waitUntil(
    self.clients.matchAll({ type: 'window', includeUncontrolled: true }).then((clientList) => {
      if (self.navigator && 'clearAppBadge' in self.navigator) {
        try {
          self.navigator.clearAppBadge();
        } catch {}
      }

      if (data.isCall && event.action === 'decline_call' && clientList.length > 0) {
        for (const client of clientList) {
          try {
            client.postMessage({
              type: 'ZONO_CALL_ACTION',
              action: 'decline',
              callId: data.callId,
              conversationId: data.conversationId,
            });
          } catch {}
        }
        return;
      }

      for (const client of clientList) {
        if ('focus' in client) {
          client.focus();
          if (data.isCall && event.action === 'accept_call') {
            try {
              client.postMessage({
                type: 'ZONO_CALL_ACTION',
                action: 'accept',
                callId: data.callId,
                conversationId: data.conversationId,
              });
            } catch {}
          }
          if ('navigate' in client) {
            return client.navigate(targetUrl);
          }
          return client;
        }
      }
      if (self.clients.openWindow) {
        return self.clients.openWindow(targetUrl);
      }
    })
  );
});
