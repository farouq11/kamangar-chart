// Service worker — cache app shell + cached candles for offline use.
// Relative paths only: works under GitHub Pages subpath /kamangar-chart/.
const CACHE = 'kamangar-chart-v3';
const SHELL = [
  '.', 'index.html', 'manifest.webmanifest',
  'js/data.js', 'js/live.js', 'js/chart.js',
  'data/xauusd-m1.json', 'data/eurusd-m1.json', 'data/gbpusd-m1.json', 'data/nasdaq-m1.json', 'data/dow-m1.json', 'icons/icon.svg'
];
self.addEventListener('install', e => {
  e.waitUntil(caches.open(CACHE)
    .then(c => Promise.allSettled(SHELL.map(u => c.add(u))))
    .then(() => self.skipWaiting()));
});
self.addEventListener('activate', e => {
  e.waitUntil(caches.keys()
    .then(keys => Promise.all(keys.filter(k => k !== CACHE).map(k => caches.delete(k))))
    .then(() => self.clients.claim()));
});
self.addEventListener('fetch', e => {
  const url = new URL(e.request.url);
  if (url.origin !== location.origin) return;      // live Binance: network only
  e.respondWith(
    fetch(e.request).then(r => {
      const copy = r.clone();
      caches.open(CACHE).then(c => c.put(e.request, copy));
      return r;
    }).catch(() => caches.match(e.request, { ignoreSearch: true }))
  );
});
