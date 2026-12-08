/* Offline cache for the web edition of Codexus Write */
const CACHE = 'codexus-write-v1.1.0';
const FILES = ['./', 'index.html', 'manifest.webmanifest', 'css/app.css', 'css/document.css', 'css/print.css',
  'vendor/purify.min.js', 'vendor/jszip.min.js', 'vendor/mammoth.browser.min.js',
  'js/icons.js', 'js/storage.js', 'js/platform.js', 'js/convert.js', 'js/docx.js', 'js/templates.js', 'js/editor.js', 'js/ui.js', 'js/track.js', 'js/equation.js', 'js/app.js', 'js/features.js',
  'assets/icon-192.png', 'assets/icon-256.png', 'assets/icon-512.png'];
self.addEventListener('install', (e) => e.waitUntil(caches.open(CACHE).then((c) => c.addAll(FILES)).then(() => self.skipWaiting())));
self.addEventListener('activate', (e) => e.waitUntil(caches.keys().then((ks) => Promise.all(ks.filter((k) => k !== CACHE).map((k) => caches.delete(k)))).then(() => self.clients.claim())));
self.addEventListener('fetch', (e) => e.respondWith(caches.match(e.request).then((r) => r || fetch(e.request))));
