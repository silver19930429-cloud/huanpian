// 幻片的 service worker：只負責推播通知（不快取網頁，避免看到舊版）。
self.addEventListener('install', () => self.skipWaiting());
self.addEventListener('activate', (e) => e.waitUntil(self.clients.claim()));

self.addEventListener('push', (event) => {
  let data = {};
  try { data = event.data ? event.data.json() : {}; } catch { data = { title: '幻片', body: event.data?.text() || '' }; }
  event.waitUntil(self.registration.showNotification(data.title || '幻片', {
    body: data.body || '',
    icon: './icon-192-v2.png',
    badge: './icon-192-v2.png',
    data: { url: data.url || '#/notices' },
    tag: data.url || 'huanpian',
    renotify: true,
  }));
});

self.addEventListener('notificationclick', (event) => {
  event.notification.close();
  const target = new URL('./' + (event.notification.data?.url || ''), self.registration.scope).href;
  event.waitUntil((async () => {
    const wins = await self.clients.matchAll({ type: 'window', includeUncontrolled: true });
    for (const w of wins) {
      if (w.url.startsWith(self.registration.scope)) { await w.focus(); return w.navigate(target); }
    }
    return self.clients.openWindow(target);
  })());
});
