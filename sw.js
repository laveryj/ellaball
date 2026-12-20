// Offline support: every file is fetched fresh when online and kept in a cache,
// so the game still opens with no signal. Bump VERSION when files are renamed.
const VERSION = 'sq-9';
// Asset links carry ?v=N: bump it with VERSION so phones never mix old and new files.
const Q = '?v=9';
const FILES = ['./', 'index.html', 'styles.css' + Q, 'app.js' + Q, 'queens.js' + Q, 'worker.js' + Q, 'manifest.webmanifest',
  'icons/icon-192.png', 'icons/icon-512.png', 'icons/apple-touch-icon.png', 'ellaball.jpg'];

self.addEventListener('install', e => {
  e.waitUntil(caches.open(VERSION).then(c => c.addAll(FILES)).then(() => self.skipWaiting()));
});
self.addEventListener('activate', e => {
  e.waitUntil(caches.keys()
    .then(keys => Promise.all(keys.filter(k => k !== VERSION).map(k => caches.delete(k))))
    .then(() => self.clients.claim()));
});
self.addEventListener('fetch', e => {
  const req = e.request;
  if (req.method !== 'GET' || new URL(req.url).origin !== location.origin) return;
  e.respondWith(
    fetch(req, { cache: 'no-cache' }) // always check with the server, never a stale copy
      .then(res => {
        if (res.ok) { const copy = res.clone(); caches.open(VERSION).then(c => c.put(req, copy)); }
        return res;
      })
      .catch(() => caches.match(req, { ignoreSearch: true }).then(hit => hit || caches.match('index.html')))
  );
});
