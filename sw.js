/* Service worker (generated from sw.template.js by build.py). Makes the app installable and usable offline.
   Pages: network first, so updates show up as soon as the phone is online. Versioned files (?v=hash): cache first. */
const CACHE = 'ljudmiljo-36b06031';
const ASSETS = ["./", "index.html", "manifest.webmanifest", "icons/icon-192.png", "icons/icon-512.png", "icons/apple-touch-icon.png", "icons/icon-maskable-192.png", "icons/icon-maskable-512.png", "icons/icon.svg", "ui/app.css?v=b07400fd", "engine/dsp.js?v=68063e4f", "engine/engine.js?v=20f965dd", "ui/i18n.js?v=238953eb", "ui/scenes.js?v=520ef7a9", "ui/app.js?v=f68aea32"];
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
