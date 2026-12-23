const VERSION = 'v5'; // bump on every release so installed copies refresh
const CACHE = 'knifesaver-demo-' + VERSION;
const TYPES = ['gyuto', 'santoku', 'nakiri', 'petty', 'bunka', 'sujihiki', 'honesuki', 'deba', 'yanagiba', 'usuba', 'kiritsuke', 'paring', 'takobiki', 'utility', 'cleaver', 'other'];
const FILES = ['./', 'index.html', 'style.css', 'logic.js', 'sfx.js', 'app.js', 'manifest.json',
  'icons/icon-192.png', 'icons/apple-touch-icon.png', 'icons/icon-512.png', 'icons/icon-maskable-192.png', 'icons/icon-maskable-512.png']
  .concat(TYPES.flatMap(t => ['new', 'worn', 'rusted'].map(c => `assets/knives/${t}-${c}.png`)))
  .concat([1, 2, 3, 4, 5, 6].map(n => `assets/ranks/rank-${n}.png`));
self.addEventListener('install', e => e.waitUntil(caches.open(CACHE).then(c => c.addAll(FILES)).then(() => self.skipWaiting())));
self.addEventListener('activate', e => e.waitUntil(caches.keys().then(ks => Promise.all(ks.filter(k => k !== CACHE).map(k => caches.delete(k)))).then(() => self.clients.claim())));
self.addEventListener('fetch', e => {
  if (e.request.method !== 'GET' || new URL(e.request.url).origin !== location.origin) return;
  // stale-while-revalidate: instant from cache, refreshed in the background for next time
  e.respondWith(caches.open(CACHE).then(async cache => {
    const hit = await cache.match(e.request);
    const net = fetch(e.request).then(r => { if (r.ok) cache.put(e.request, r.clone()); return r; }).catch(() => hit);
    return hit || net;
  }));
});

