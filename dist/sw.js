const CACHE = 'llegamos-shell-v9';
const SHELL = ['/', '/index.html', '/manifest.webmanifest', '/branding/logo-llegamos-lockup-light.png', '/branding/logo-llegamos-lockup-dark.png', '/icons/llegamos-192.png', '/icons/llegamos-512.png', '/icons/llegamos-64.png'];
self.addEventListener('install', event => {
  event.waitUntil(caches.open(CACHE).then(cache => cache.addAll(SHELL)));
  self.skipWaiting();
});
self.addEventListener('activate', event => {
  event.waitUntil(caches.keys().then(keys => Promise.all(keys.filter(key => key !== CACHE).map(key => caches.delete(key)))).then(() => self.clients.claim()));
});
self.addEventListener('message', event => {
  if (event.data?.type !== 'show-arrival-alert') return;
  const { stopName, distance, time } = event.data;
  event.waitUntil(self.registration.showNotification(`Aviso: ${stopName}`, {
    body: `${distance} · ${time} para llegar`,
    icon: '/icons/llegamos-192.png',
    badge: '/icons/llegamos-64.png',
    tag: 'llegamos-arrival-alert',
    renotify: true,
    requireInteraction: true,
    vibrate: [500, 250, 500],
    data: { type: 'arrival-alert' },
    actions: [{ action: 'stop-alert', title: 'Detener' }],
  }));
});
self.addEventListener('notificationclick', event => {
  event.notification.close();
  event.waitUntil(self.clients.matchAll({ type: 'window', includeUncontrolled: true }).then(clientList => {
    for (const client of clientList) {
      client.postMessage({ type: event.action === 'stop-alert' ? 'stop-arrival-alert' : 'open-arrival-alert' });
      if ('focus' in client) return client.focus();
    }
    return self.clients.openWindow ? self.clients.openWindow('/') : undefined;
  }));
});
self.addEventListener('fetch', event => {
  if (event.request.method !== 'GET') return;
  const requestUrl = new URL(event.request.url);
  const isDevelopmentAsset = requestUrl.pathname.startsWith('/src/') || requestUrl.pathname.startsWith('/node_modules/') || requestUrl.pathname.startsWith('/@vite/');
  if (isDevelopmentAsset) return;
  if (event.request.mode === 'navigate') {
    event.respondWith(fetch(event.request).then(response => {
      const copy = response.clone();
      caches.open(CACHE).then(cache => cache.put('/index.html', copy));
      return response;
    }).catch(() => caches.match('/index.html').then(cached => cached || caches.match('/'))));
    return;
  }
  event.respondWith(caches.match(event.request).then(cached => cached || fetch(event.request).then(response => {
    const copy = response.clone();
    caches.open(CACHE).then(cache => cache.put(event.request, copy));
    return response;
  }).catch(() => Response.error())));
});
