// Bump CACHE on every release so clients pick up new files.
const CACHE = 'brickblast-v28';
const ASSETS = [
  './', 'index.html', 'css/style.css',
  'js/levels.js', 'js/audio.js', 'js/config.js', 'js/adapters.js', 'js/namefilter.js', 'js/i18n.js', 'js/game.js',
  'manifest.webmanifest',
  'icons/icon.svg', 'icons/icon-180.png', 'icons/icon-192.png',
  'icons/icon-512.png', 'icons/icon-maskable-512.png',
];

self.addEventListener('install', (e) => {
  self.skipWaiting();
  // Cache each file on its own so one missing file does not fail the install.
  e.waitUntil(caches.open(CACHE).then((c) => Promise.all(ASSETS.map((url) =>
    fetch(url, { cache: 'reload' })
      .then((res) => res.ok && c.put(url, res))
      .catch(() => {})
  ))));
});

self.addEventListener('activate', (e) => {
  e.waitUntil(caches.keys()
    .then((keys) => Promise.all(keys.filter((k) => k !== CACHE).map((k) => caches.delete(k))))
    .then(() => self.clients.claim()));
});

self.addEventListener('fetch', (e) => {
  if (e.request.method !== 'GET') return;
  e.respondWith(caches.match(e.request, { ignoreSearch: true }).then((hit) => hit ||
    fetch(e.request).then((res) => {
      if (res.ok && new URL(e.request.url).origin === location.origin) {
        const copy = res.clone();
        caches.open(CACHE).then((c) => c.put(e.request, copy));
      }
      return res;
    }).catch(() => e.request.mode === 'navigate' ? caches.match('index.html') : Response.error())
  ));
});
