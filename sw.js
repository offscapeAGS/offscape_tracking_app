const CACHE = 'offscape-shell-v1';
const SHELL = ['/', '/index.html', '/views/cabinet.html', '/views/ride.html', '/views/track.html',
  '/css/global.css', '/css/landing.css', '/css/auth.css', '/css/dashboard.css', '/css/home.css', '/css/cabinet.css', '/css/portal.css',
  '/js/home.js', '/js/cabinet.js', '/js/config.js', '/app.js', '/icons/icon-192.png', '/icons/icon-512.png'];
self.addEventListener('install', e => {
  e.waitUntil(caches.open(CACHE).then(c => Promise.allSettled(SHELL.map(u => c.add(u)))));
  self.skipWaiting();
});
self.addEventListener('activate', e => {
  e.waitUntil(caches.keys().then(k => Promise.all(k.filter(n => n !== CACHE).map(n => caches.delete(n)))));
  self.clients.claim();
});
self.addEventListener('fetch', e => {
  const u = new URL(e.request.url);
  if (e.request.method !== 'GET' || u.origin !== location.origin) return;
  e.respondWith(fetch(e.request).catch(() => caches.match(e.request, { ignoreSearch: true }).then(r => r || caches.match('/index.html'))));
});
