// Veilé Mv app: makes the shop load fast and open offline. Live data (stock, prices) always comes
// from the network; only the page design, code and photos are kept on the phone.
const VERSION = 'veile-v2';
const SHELL = ['./', 'index.html', 'css/site.css', 'js/config.js', 'js/common.js', 'js/app.js', 'js/fallback.js', 'vendor/supabase.js',
  'img/logo-lily.png', 'img/shimmer-all.jpg', 'img/app/icon-192.png', 'manifest.webmanifest'];
const BASE = new URL('./', self.location).href;

self.addEventListener('install', e => {
  e.waitUntil(caches.open(VERSION).then(c => c.addAll(SHELL.map(u => new URL(u, BASE).href))).then(() => self.skipWaiting()));
});
self.addEventListener('activate', e => {
  e.waitUntil(caches.keys().then(ks => Promise.all(ks.filter(k => k !== VERSION).map(k => caches.delete(k)))).then(() => self.clients.claim()));
});

const fresh = async (req, fallbackUrl) => {
  const cache = await caches.open(VERSION);
  try {
    const res = await Promise.race([fetch(req), new Promise((_, rej) => setTimeout(() => rej(new Error('slow')), 4000))]);
    if (res.ok) cache.put(fallbackUrl || req, res.clone());
    return res;
  } catch (e) {
    return (await cache.match(fallbackUrl || req)) || (await cache.match(new URL('./', BASE).href)) || Response.error();
  }
};
const quick = async req => {
  const cache = await caches.open(VERSION);
  const hit = await cache.match(req);
  const net = fetch(req).then(res => { if (res.ok) cache.put(req, res.clone()); return res; }).catch(() => hit);
  return hit || net;
};

self.addEventListener('fetch', e => {
  const req = e.request;
  if (req.method !== 'GET') return;
  const url = new URL(req.url);
  if (url.origin === self.location.origin) {
    if (url.pathname.includes('/admin/')) return;                    // admin: always straight from the network
    if (req.mode === 'navigate') return e.respondWith(fresh(req, new URL('./', BASE).href));
    if (/\.(js|css|webmanifest)$/.test(url.pathname)) return e.respondWith(fresh(req));   // code: newest first
    if (/\.(png|jpe?g|webp|svg)$/.test(url.pathname)) return e.respondWith(quick(req));  // photos: instant
    return;
  }
  // Uploaded product photos never change (each upload gets a new name), so keep them.
  if (url.pathname.includes('/storage/v1/object/public/')) return e.respondWith(quick(req));
});
