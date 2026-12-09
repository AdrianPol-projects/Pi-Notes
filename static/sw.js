// Pi Notes offline: the app's files come from this cache (and are refreshed in the background);
// notes never pass through here - they live in IndexedDB, and the API always goes to the Pi.
const CACHE = 'pinotes-20261209g';
const FILES = ['./', 'index.html', 'style.css?v=20261209g', 'office.js?v=20261209g', 'app.js?v=20261209g', 'keys.js?v=20261209g', 'words/en.txt?v=20261209g', 'words/cs.txt?v=20261209g', 'manifest.webmanifest', 'icons/icon-192.png', 'icons/icon-512.png', 'icons/apple-touch-icon.png', 'lib/pdf.min.js', 'lib/pdf.worker.min.js', 'fonts/fraunces-normal.woff2', 'fonts/fraunces-italic.woff2', 'fonts/fraunces-page-normal.woff2', 'fonts/fraunces-page-italic.woff2', 'ink/pinotes_ink.js?v=20261209g', 'ink/pinotes_ink_bg.wasm?v=20261209g', 'slides.html', 'lib/quill.core.css?v=20261209g', 'slides.css?v=20261209g', 'lib/slides-lib.min.js?v=20261209g', 'slides-render.js?v=20261209g', 'slides-io.js?v=20261209g', 'slides-show.js?v=20261209g', 'slides-ui.js?v=20261209g', 'slides.js?v=20261209g', 'design.html', 'design.css?v=20261209g', 'design-ui.js?v=20261209g', 'lib/video-lib.min.js?v=20261209g', 'math.html', 'math.css?v=20261209g', 'lib/math/math.min.js?v=20261209g', 'lib/math/katex.min.js?v=20261209g', 'lib/math/katex.min.css?v=20261209g', 'math-engine.js?v=20261209g', 'math-graph.js?v=20261209g', 'math.js?v=20261209g', 'lib/math/nerdamer.min.js', 'lib/math/mathsteps.min.js', 'sheets', 'docs', 'collab.css?v=20261209g', 'collab.js?v=20261209g', 'fileio.js?v=20261209g', 'sheets.css?v=20261209g', 'sheets.js?v=20261209g', 'lib/sheets/hyperformula.full.min.js?v=20261209g', 'docs.css?v=20261209g', 'docs.js?v=20261209g', 'lib/docs-lib.min.js?v=20261209g'];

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
