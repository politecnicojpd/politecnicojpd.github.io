/* Guarda una copia de las páginas visitadas para abrirlas sin conexión. */
var CACHE = 'jpd-__VER__';
var BASE = '__BASE__';
self.addEventListener('install', function (e) {
  e.waitUntil(caches.open(CACHE).then(function (c) { return c.addAll([BASE, BASE + 'assets/site.css', BASE + 'assets/site.js']); }).catch(function () {}));
  self.skipWaiting();
});
self.addEventListener('activate', function (e) {
  e.waitUntil(caches.keys().then(function (ks) { return Promise.all(ks.filter(function (k) { return k !== CACHE; }).map(function (k) { return caches.delete(k); })); }));
  self.clients.claim();
});
self.addEventListener('fetch', function (e) {
  var r = e.request;
  if (r.method !== 'GET' || new URL(r.url).origin !== location.origin || r.url.indexOf(BASE + 'admin') > -1) return;
  if (r.mode === 'navigate' || /\.(json)$/.test(r.url)) {
    e.respondWith(fetch(r).then(function (res) { if (res.ok) { var cp = res.clone(); caches.open(CACHE).then(function (c) { c.put(r, cp); }); } return res; })
      .catch(function () { return caches.match(r).then(function (m) { return m || caches.match(BASE); }); }));
  } else {
    e.respondWith(caches.match(r).then(function (m) {
      return m || fetch(r).then(function (res) { if (res.ok) { var cp = res.clone(); caches.open(CACHE).then(function (c) { c.put(r, cp); }); } return res; });
    }));
  }
});
