const CACHE = 'toytalk-v11';
const FILES = ['./', 'index.html', 'style.css', 'style2.css', 'games.css', 'games5.css', 'games.js', 'games2.js', 'games3.js', 'games4.js', 'sand.js', 'dress.js', 'games5.js', 'app.js', 'puppet.js', 'voice.js', 'cutout.js', 'u2gl.js', 'autocut.js', 'u2netp.bin', 'u2netp_256.json', 'u2netp_192.json', 'manifest.webmanifest', 'icon-192.png', 'icon-512.png'];
self.addEventListener('install', e => {
  e.waitUntil(caches.open(CACHE).then(c => c.addAll(FILES)).then(() => self.skipWaiting()));
});
self.addEventListener('activate', e => {
  e.waitUntil(caches.keys().then(ks => Promise.all(ks.filter(k => k !== CACHE).map(k => caches.delete(k)))).then(() => self.clients.claim()));
});
self.addEventListener('fetch', e => {
  if (e.request.method !== 'GET') return;
  e.respondWith(
    caches.match(e.request).then(hit => {
      const net = fetch(e.request).then(r => {
        if (r && r.ok) { const copy = r.clone(); caches.open(CACHE).then(c => c.put(e.request, copy)); }
        return r;
      }).catch(() => hit);
      return hit || net;
    })
  );
});
