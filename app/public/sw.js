/* Service worker: receives Web Push reminders even when the app is closed. */
self.addEventListener('install', () => self.skipWaiting());
self.addEventListener('activate', (e) => e.waitUntil(self.clients.claim()));

self.addEventListener('push', (event) => {
  let data = {};
  try { data = event.data ? event.data.json() : {}; } catch { data = { title: 'تذكير', body: event.data && event.data.text() }; }
  const title = data.title || 'د. خالد – المساعد الذكي';
  event.waitUntil(self.registration.showNotification(title, {
    body: data.body || '',
    icon: '/icon-192.png',
    badge: '/icon-192.png',
    tag: data.tag || undefined,
    dir: 'auto',
    data: { url: data.url || '/' },
    requireInteraction: false,
  }));
});

self.addEventListener('notificationclick', (event) => {
  event.notification.close();
  const url = new URL((event.notification.data && event.notification.data.url) || '/', self.location.origin).href;
  event.waitUntil((async () => {
    const all = await self.clients.matchAll({ type: 'window', includeUncontrolled: true });
    for (const c of all) {
      if (c.url.startsWith(self.location.origin)) { await c.focus(); c.navigate(url); return; }
    }
    await self.clients.openWindow(url);
  })());
});

// Network-first passthrough (keeps the app installable as a PWA)
self.addEventListener('fetch', () => {});
