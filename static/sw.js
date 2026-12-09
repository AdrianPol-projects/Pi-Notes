// Pi Notes offline: the app's files come from this cache (and are refreshed in the background);
// notes never pass through here - they live in IndexedDB, and the API always goes to the Pi.
const CACHE = 'pinotes-20261209d';
const FILES = ['./', 'index.html', 'style.css?v=20261209d', 'office.js?v=20261209d', 'app.js?v=20261209d', 'keys.js?v=20261209d', 'words/en.txt?v=20261209d', 'words/cs.txt?v=20261209d', 'manifest.webmanifest', 'icons/icon-192.png', 'icons/icon-512.png', 'icons/apple-touch-icon.png', 'lib/pdf.min.js', 'lib/pdf.worker.min.js', 'fonts/fraunces-normal.woff2', 'fonts/fraunces-italic.woff2', 'fonts/fraunces-page-normal.woff2', 'fonts/fraunces-page-italic.woff2', 'ink/pinotes_ink.js?v=20261209d', 'ink/pinotes_ink_bg.wasm?v=20261209d', 'slides.html', 'lib/quill.core.css?v=20261209d', 'slides.css?v=20261209d', 'lib/slides-lib.min.js?v=20261209d', 'slides-render.js?v=20261209d', 'slides-io.js?v=20261209d', 'slides-show.js?v=20261209d', 'slides-ui.js?v=20261209d', 'slides.js?v=20261209d', 'design.html', 'design.css?v=20261209d', 'design-ui.js?v=20261209d', 'lib/video-lib.min.js?v=20261209d'];

self.addEventListener('install', (e) => {
  e.waitUntil(caches.open(CACHE).then((c) => c.addAll(FILES)).then(() => self.skipWaiting()));
});
self.addEventListener('activate', (e) => {
  e.waitUntil(caches.keys().then((keys) => Promise.all(keys.filter((k) => k !== CACHE).map((k) => caches.delete(k))))
    .then(() => self.clients.claim()));
});
self.addEventListener('fetch', (e) => {
  const url = new URL(e.request.url);
  if (e.request.method !== 'GET' || url.origin !== location.origin || url.pathname.includes('/api/')) return;
  e.respondWith(caches.open(CACHE).then(async (cache) => {
    const key = url.pathname.endsWith('/') ? './' : e.request;
    const cached = await cache.match(key);
    const fresh = fetch(e.request).then((res) => {
      if (res.ok) cache.put(key, res.clone());
      return res;
    }).catch(() => cached);
    return cached || fresh;
  }));
});
