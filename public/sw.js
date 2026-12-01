const SW_VERSION = 'zono-v2.3.0';
const STATIC_CACHE = `zono-static-${SW_VERSION}`;
const PRECACHE_URLS = [
  '/offline.html',
  '/manifest.json',
  '/icon-192.png',
  '/icon.png',
  '/icon-maskable-192.png',
  '/icon-maskable-512.png',
  '/badge-96.png',
  '/favicon.svg',
  '/sounds/zono-tone.wav',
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
    caches
      .keys()
      .then((keys) =>
        Promise.all(keys.filter((k) => k !== STATIC_CACHE).map((k) => caches.delete(k)))
      )
      .then(() => self.clients.claim())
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

  // Static Next assets, app icons & ZONO notification sound: stale-while-revalidate
  if (
    url.pathname.startsWith('/_next/static/') ||
    url.pathname.startsWith('/icon') ||
    url.pathname.startsWith('/badge') ||
    url.pathname.startsWith('/sounds/') ||
    url.pathname.startsWith('/favicon') ||
    url.pathname.endsWith('.png') ||
    url.pathname.endsWith('.svg') ||
    url.pathname.endsWith('.wav') ||
    url.pathname === '/manifest.json'
  ) {
    event.respondWith(
      caches.open(STATIC_CACHE).then(async (cache) => {
        const cached = await cache.match(request);
        const networkPromise = fetch(request)
          .then((res) => {
            if (res && res.ok) cache.put(request, res.clone());
            return res;
          })
          .catch(() => cached);
        return cached || networkPromise;
      })
    );
    return;
  }

  // Navigation requests: Network-first with romantic offline fallback page
  if (request.mode === 'navigate') {
    event.respondWith(
      fetch(request).catch(async () => {
        const cache = await caches.open(STATIC_CACHE);
        return (await cache.match('/offline.html')) || Response.error();
      })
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
  const title = payload.title || 'ZONO';
  const body = payload.body || 'New private message ❤️';
  const tag = payload.tag || `zono-chat-${payload.conversationId || 'msg'}`;
  const data = {
    url: targetUrl,
    conversationId: payload.conversationId,
  };

  const options = {
    body,
    icon: payload.icon || '/icon-192.png',
    badge: payload.badge || '/badge-96.png',
    ...(payload.image ? { image: payload.image } : {}),
    timestamp: payload.timestamp || Date.now(),
    tag,
    renotify: true,
    ...(payload.vibrate === false ? {} : { vibrate: [80, 40, 120] }),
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
          });
        } catch {}
      }

      // Suppress system notification ONLY when user is actively viewing this exact conversation
      const isViewingChat = Boolean(payload.conversationId) && clientList.some(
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
  const targetUrl = event.notification.data?.url || '/chat';

  event.waitUntil(
    self.clients.matchAll({ type: 'window', includeUncontrolled: true }).then((clientList) => {
      if (self.navigator && 'clearAppBadge' in self.navigator) {
        try {
          self.navigator.clearAppBadge();
        } catch {}
      }

      for (const client of clientList) {
        if ('focus' in client) {
          client.focus();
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
