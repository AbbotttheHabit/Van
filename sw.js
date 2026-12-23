/* Offline app shell. Change VERSION whenever any app file changes. Inventory data lives in IndexedDB, not here. */
const VERSION = 'van-shell-v1';
const FILES = ['./', 'index.html', 'app.css', 'catalog.js', 'db.js', 'files.js', 'app.js', 'manifest.webmanifest', 'icon-180.png', 'icon-192.png', 'icon-512.png'];
self.addEventListener('install', e => {
  e.waitUntil(caches.open(VERSION).then(c => c.addAll(FILES.map(f => new Request(f, { cache: 'reload' })))).then(() => self.skipWaiting()));
});
self.addEventListener('activate', e => {
  e.waitUntil(caches.keys().then(keys => Promise.all(keys.filter(k => k.startsWith('van-shell-') && k !== VERSION).map(k => caches.delete(k)))).then(() => self.clients.claim()));
});
self.addEventListener('fetch', e => {
  const r = e.request;
  if (r.method !== 'GET' || new URL(r.url).origin !== location.origin) return;
  e.respondWith(caches.open(VERSION).then(async c =>
    (await c.match(r, { ignoreSearch: true })) || (r.mode === 'navigate' && (await c.match('index.html'))) || fetch(r)));
});
