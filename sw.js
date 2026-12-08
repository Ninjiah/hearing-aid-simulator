/* Service worker (generated from sw.template.js by build.py). Makes the app installable and usable offline.
   Pages: network first, so updates show up as soon as the phone is online. Versioned files (?v=hash): cache first. */
const CACHE = 'ljudmiljo-0c770081';
const ASSETS = ["./", "index.html", "manifest.webmanifest", "icons/icon-192.png", "icons/icon-512.png", "icons/apple-touch-icon.png", "icons/icon-maskable-192.png", "icons/icon-maskable-512.png", "icons/icon.svg", "ui/app.css?v=8bb6f53e", "engine/dsp.js?v=9cd9d78e", "engine/engine.js?v=ee85636b", "ui/i18n.js?v=0a81481b", "ui/fog.js?v=da774e32", "ui/rooms.js?v=7c924383", "ui/room-vardagsrum.js?v=d8c02105", "ui/sim.js?v=81890752", "ui/scenes.js?v=520ef7a9", "ui/survey.js?v=41d3ed91", "ui/app.js?v=36276019", "sim/vardagsrum/talker.mp3", "sim/vardagsrum/tvnews.mp3", "sim/vardagsrum/tvsport.mp3", "sim/vardagsrum/radio.mp3", "sim/vardagsrum/fan.mp3", "sim/vardagsrum/wind.mp3", "sim/vardagsrum/vacuum.mp3", "sim/vardagsrum/robot.mp3", "sim/vardagsrum/dog.mp3", "sim/vardagsrum/console.mp3", "sim/vardagsrum/traffic.mp3", "sim/vardagsrum/phone.mp3"];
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
