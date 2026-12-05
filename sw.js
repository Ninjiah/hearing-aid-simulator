/* Service worker (generated from sw.template.js by build.py). Makes the app installable and usable offline.
   Pages: network first, so updates show up as soon as the phone is online. Versioned files (?v=hash): cache first. */
const CACHE = 'ljudmiljo-d3121038';
const ASSETS = ["./", "index.html", "manifest.webmanifest", "icons/icon-192.png", "icons/icon-512.png", "icons/apple-touch-icon.png", "ui/app.css?v=16ff0414", "engine/dsp.js?v=6c0de986", "engine/engine.js?v=5b35bfe3", "ui/i18n.js?v=ada45e7c", "ui/scenes.js?v=520ef7a9", "ui/app.js?v=c36c33b4"];
self.addEventListener('install', e => { e.waitUntil(caches.open(CACHE).then(c => c.addAll(ASSETS)).then(() => self.skipWaiting())); });
self.addEventListener('activate', e => { e.waitUntil(caches.keys().then(ks => Promise.all(ks.filter(k => k !== CACHE).map(k => caches.delete(k)))).then(() => self.clients.claim())); });
self.addEventListener('fetch', e => {
  const r = e.request; if (r.method !== 'GET' || new URL(r.url).origin !== location.origin) return;
  const page = r.mode === 'navigate' || r.destination === 'document';
  if (page) {
    e.respondWith(fetch(r).then(res => { const c = res.clone(); caches.open(CACHE).then(k => k.put(r, c)); return res; }).catch(() => caches.match(r).then(m => m || caches.match('index.html'))));
  } else {
    e.respondWith(caches.match(r).then(m => m || fetch(r).then(res => { if (res.ok) { const c = res.clone(); caches.open(CACHE).then(k => k.put(r, c)); } return res; })));
  }
});
