// Service Worker: Netz zuerst, bei fehlender Verbindung aus dem Cache (Offline-Betrieb)
const CACHE = 'retropaint-v11';
const FILES = ['./', './index.html', './manifest.webmanifest', './css/app.css', './icons/icon-32.png', './icons/icon-64.png', './icons/icon-192.png', './icons/icon-512.png',
  './icons/icon-maskable-192.png', './icons/icon-maskable-512.png',
  ...['i18n', 'util', 'codecs', 'selection', 'doc', 'brush', 'filters', 'icons', 'ui', 'view', 'colorpal', 'tools', 'scan', 'dialogs', 'fileio', 'app'].map(n => `./js/${n}.js`)];
self.addEventListener('install', e => e.waitUntil(caches.open(CACHE).then(c => c.addAll(FILES)).then(() => self.skipWaiting())));
self.addEventListener('activate', e => e.waitUntil(caches.keys().then(ks => Promise.all(ks.filter(k => k !== CACHE).map(k => caches.delete(k)))).then(() => self.clients.claim())));
self.addEventListener('fetch', e => {
  const req = e.request;
  if (req.method !== 'GET' || new URL(req.url).origin !== location.origin) return;
  e.respondWith(fetch(req).then(res => {
    if (res.ok) { const copy = res.clone(); caches.open(CACHE).then(c => c.put(req, copy)); }
    return res;
  }).catch(() => caches.match(req, { ignoreSearch: true }).then(r => r || caches.match('./index.html'))));
});
