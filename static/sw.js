// Pi Notes offline: the app's files come from this cache (and are refreshed in the background);
// notes never pass through here - they live in IndexedDB, and the API always goes to the Pi.
const CACHE = 'pinotes-20261209f';
const FILES = ['./', 'index.html', 'style.css?v=20261209f', 'office.js?v=20261209f', 'app.js?v=20261209f', 'keys.js?v=20261209f', 'words/en.txt?v=20261209f', 'words/cs.txt?v=20261209f', 'manifest.webmanifest', 'icons/icon-192.png', 'icons/icon-512.png', 'icons/apple-touch-icon.png', 'lib/pdf.min.js', 'lib/pdf.worker.min.js', 'fonts/fraunces-normal.woff2', 'fonts/fraunces-italic.woff2', 'fonts/fraunces-page-normal.woff2', 'fonts/fraunces-page-italic.woff2', 'ink/pinotes_ink.js?v=20261209f', 'ink/pinotes_ink_bg.wasm?v=20261209f', 'slides.html', 'lib/quill.core.css?v=20261209f', 'slides.css?v=20261209f', 'lib/slides-lib.min.js?v=20261209f', 'slides-render.js?v=20261209f', 'slides-io.js?v=20261209f', 'slides-show.js?v=20261209f', 'slides-ui.js?v=20261209f', 'slides.js?v=20261209f', 'design.html', 'design.css?v=20261209f', 'design-ui.js?v=20261209f', 'lib/video-lib.min.js?v=20261209f', 'math.html', 'math.css?v=20261209f', 'lib/math/math.min.js?v=20261209f', 'lib/math/katex.min.js?v=20261209f', 'lib/math/katex.min.css?v=20261209f', 'math-engine.js?v=20261209f', 'math-graph.js?v=20261209f', 'math.js?v=20261209f', 'lib/math/nerdamer.min.js', 'lib/math/mathsteps.min.js', 'sheets', 'docs', 'collab.css?v=20261209f', 'collab.js?v=20261209f', 'fileio.js?v=20261209f', 'sheets.css?v=20261209f', 'sheets.js?v=20261209f', 'lib/sheets/hyperformula.full.min.js?v=20261209f', 'docs.css?v=20261209f', 'docs.js?v=20261209f', 'lib/docs-lib.min.js?v=20261209f'];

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
