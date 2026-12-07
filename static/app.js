// Pi Notes: handwritten notebooks that live on this device and on your Raspberry Pi.
// The idea of OwlLuna (github.com/owaisazmal/OwlLuna, MIT), made for the web so it runs anywhere.
//
// Storage: notebooks are kept in IndexedDB on this device (works offline); pictures and PDF pages
// are kept apart from them, named by their SHA-256 ("assets"). When the Pi can be reached, changed
// notebooks (and their new assets) go to it and newer ones come back (runSync). Each save names the
// server revision it was based on; if another device saved in between, this device's version is kept
// as a copy of the notebook, so nothing written is ever lost.
'use strict';

const W = 1000, H = 1414;                  // page units: A4 portrait (pictures and PDF pages keep their own height)
const KEY_STORE = 'pinotes.key';
const PREFS_STORE = 'pinotes.prefs';
// OwlLuna's cloths (covers); notebooks from before keep theirs, matched to the nearest cloth
const CLOTHS = { Oxblood: '#6E2A2A', Tomato: '#C9452F', Mustard: '#D6A02A', Moss: '#3D5A40', Jade: '#2F7D6B', Cobalt: '#2F4DA0',
  Navy: '#1E2A45', Plum: '#5A2F52', Slate: '#56606B', Rose: '#C98A86', Oat: '#CDBF9F' };
const COVERS = Object.values(CLOTHS);
const OLD_COVERS = { '#3d5afe': '#2F4DA0', '#e53935': '#C9452F', '#43a047': '#3D5A40', '#fb8c00': '#D6A02A', '#8e24aa': '#5A2F52',
  '#00897b': '#2F7D6B', '#5d4037': '#6E2A2A', '#37474f': '#56606B', '#d81b60': '#C98A86', '#fdd835': '#CDBF9F' };
const clothOf = (nb) => OLD_COVERS[nb.cover] || nb.cover || CLOTHS.Cobalt;
const INKS = ['#111111', '#1e4fd8', '#d32f2f', '#2e7d32', '#ef6c00', '#7b1fa2', '#ffffff', '#8d6e63'];
const HIGHLIGHTS = ['#ffeb3b', '#a5f36b', '#7fdcff', '#ff9ad5', '#ffb74d'];
const TEXT_BGS = ['', '#fff59d', '#c8e6c9', '#bbdefb', '#f8bbd0', '#ffffff'];
const TEMPLATES = { blank: 'Blank', ruled: 'Ruled', grid: 'Grid', dotted: 'Dotted', cornell: 'Cornell' };
// OwlLuna's papers (Ivory is the warm white new notebooks get); cream and dark are from before
const PAPER_NAMES = { ivory: 'Ivory', white: 'White', yellow: 'Legal Pad', kraft: 'Kraft', sage: 'Sage', blush: 'Blush', gray: 'Gray', charcoal: 'Charcoal', chalkboard: 'Chalkboard' };
const PAPERS = { ivory: '#fdf9ec', white: '#ffffff', yellow: '#fff8c3', kraft: '#d9c4a0', sage: '#dde5d7', blush: '#f6e4e0', gray: '#eceeef',
  charcoal: '#2a2b2f', chalkboard: '#2b3e36', cream: '#fbf6e9', dark: '#23262e' };
const isDarkPaper = (p) => p === 'charcoal' || p === 'chalkboard' || p === 'dark';
const WIDTHS = { pen: [2, 4, 7], marker: [1.5, 3, 5], pencil: [1.5, 3, 5], hl: [14, 22, 34], eraser: [8, 20, 44], shape: [2, 4, 8] };
const FONTS = {
  fraunces: { name: 'Fraunces', css: 'Fraunces, Georgia, "Times New Roman", serif' },
  sans: { name: 'Sans', css: '-apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, Helvetica, Arial, sans-serif' },
  serif: { name: 'Serif', css: 'Georgia, "Times New Roman", Times, serif' },
  mono: { name: 'Mono', css: 'Menlo, Consolas, "Courier New", monospace' },
  hand: { name: 'Hand', css: '"Bradley Hand", "Segoe Print", "Comic Sans MS", "Chalkboard SE", cursive' },
};
const SHAPES = { line: '╱ Line', arrow: '→ Arrow', rect: '▭ Box', ellipse: '◯ Ellipse', triangle: '△ Triangle' };

// ---- Rnote's stroke engine (rnote-compose, GPL-3.0-or-later, by The Rnote Authors), built for the
// browser as WebAssembly (ink/, see ../ink): the pens build and draw strokes the way Rnote does.
const INK_VERSION = '20261207e';
let ink = null;
const inkReady = import('./ink/pinotes_ink.js?v=' + INK_VERSION).then(async (m) => {
  await m.default({ module_or_path: 'ink/pinotes_ink_bg.wasm?v=' + INK_VERSION });
  ink = m;
  return m;
}).catch((e) => { console.error('Rnote engine', e); return null; });

// Rnote's palette (GNOME's colours)
const PALETTE = ['#000000', '#ffffff', '#9a9996', '#e01b24', '#ff7800', '#f6d32d', '#33d17a', '#3584e4', '#9141ac', '#865e3c'];
const RN_SHAPES = {
  line: 'Line', arrow: 'Arrow', rectangle: 'Rectangle', ellipse: 'Ellipse', foci_ellipse: 'Ellipse (foci)', grid: 'Grid',
  coord_system_2d: '2D axes', quadrant_coord_system_2d: 'Quadrant axes', coord_system_3d: '3D axes',
  quadbez: 'Quadratic curve', cubbez: 'Cubic curve', polyline: 'Polyline', polygon: 'Polygon',
};
const RN_SHAPE_ICONS = { line: '╱', arrow: '↗', rectangle: '▭', ellipse: '◯', foci_ellipse: '⬭', grid: '▦', coord_system_2d: '┼', quadrant_coord_system_2d: '└',
  coord_system_3d: '⊹', quadbez: '⌒', cubbez: '∿', polyline: '⟋', polygon: '⬠' };
const MULTI_TAP = new Set(['grid', 'quadbez', 'cubbez', 'polyline', 'polygon', 'foci_ellipse']);
const CURVES = { const: 'Constant', linear: 'Linear', sqrt: 'Square root', cbrt: 'Cube root', pow2: 'Squared', pow3: 'Cubed' };

function rgba(hex, a) {
  const n = parseInt(hex.slice(1), 16);
  return { r: ((n >> 16) & 255) / 255, g: ((n >> 8) & 255) / 255, b: (n & 255) / 255, a: a == null ? 1 : a };
}
const seed = () => Math.floor(Math.random() * 2 ** 31);
// Rnote's style for the pen in hand (its own option names)
function rnStyle(kind) {
  const b = prefs.rn.brush, sh = prefs.rn.shaper;
  if (kind === 'brush') {
    if (b.style === 'textured') {
      const st = JSON.parse(ink.default_style('textured'));
      Object.assign(st.textured, { seed: seed(), stroke_width: b.width.textured, stroke_color: rgba(b.color), pressure_curve: b.curve, density: b.density });
      return st;
    }
    const st = JSON.parse(ink.default_style('smooth'));
    if (b.style === 'marker') Object.assign(st.smooth, { stroke_width: b.width.marker, stroke_color: rgba(b.markerColor, 0.45), pressure_curve: 'const', line_cap: 'straight' });
    else Object.assign(st.smooth, { stroke_width: b.width.solid, stroke_color: rgba(b.color), pressure_curve: b.curve, line_cap: 'rounded' });
    return st;
  }
  const fill = sh.fill ? rgba(sh.fill, sh.style === 'rough' ? 1 : 0.35) : null;
  if (sh.style === 'rough') {
    const st = JSON.parse(ink.default_style('rough'));
    Object.assign(st.rough, { seed: seed(), stroke_width: sh.width, stroke_color: rgba(sh.color), fill_color: fill, fill_style: sh.fillStyle || 'hachure' });
    return st;
  }
  const st = JSON.parse(ink.default_style('smooth'));
  Object.assign(st.smooth, { stroke_width: sh.width, stroke_color: rgba(sh.color), fill_color: fill, line_style: sh.line || 'solid', line_cap: 'rounded' });
  return st;
}
function rnConstraints() {
  const sh = prefs.rn.shaper;
  return JSON.stringify({ enabled: !!sh.constraints, ratios: sh.ratios });
}
// a kept Rnote stroke: { t: 'rn', j: Rnote's JSON ({path|shape, style}), b: its bounds, hl: under the ink }
function rnStroke(j, hl) {
  const s = { t: 'rn', j };
  if (hl) s.hl = 1;
  try { s.b = Array.from(ink.bounds(JSON.stringify(j))).map((v) => Math.round(v * 10) / 10); } catch (e) { s.b = [0, 0, 0, 0]; }
  return s;
}
const rnCache = new WeakMap();      // stroke -> its drawing (Path2D ops)
function rnOps(s) {
  let ops = rnCache.get(s);
  if (ops) return ops;
  if (!ink) return null;
  try { ops = compileOps(JSON.parse(ink.render(JSON.stringify(s.j)))); } catch (e) { ops = []; }
  rnCache.set(s, ops);
  return ops;
}
function compileOps(raw) {
  return raw.map((o) => (o[0] === 'f'
    ? { f: true, p: new Path2D(o[1]), c: [o[2], o[3], o[4], o[5]], eo: o[6] }
    : { f: false, p: new Path2D(o[1]), c: [o[2], o[3], o[4], o[5]], w: o[6], cap: ['butt', 'round', 'square'][o[7]] || 'butt', join: ['miter', 'round', 'bevel'][o[8]] || 'round', dash: o[9] }));
}
function drawOps(ctx, ops, scale, dark) {
  ctx.save();
  ctx.scale(scale, scale);
  for (const o of ops) {
    let [r, g, b, a] = o.c;
    if (dark && r < 40 && g < 40 && b < 40) r = g = b = 236;           // black ink shows on dark paper
    const col = `rgba(${r},${g},${b},${a / 255})`;
    if (o.f) { ctx.fillStyle = col; ctx.fill(o.p, o.eo ? 'evenodd' : 'nonzero'); }
    else {
      ctx.strokeStyle = col; ctx.lineWidth = o.w; ctx.lineCap = o.cap; ctx.lineJoin = o.join;
      ctx.setLineDash(o.dash || []);
      ctx.stroke(o.p);
    }
  }
  ctx.restore();
}
const rnPoints = new WeakMap();     // stroke -> points along it (hitting it)
function strokePoints(s) {
  if (s.t !== 'rn') return null;
  let p = rnPoints.get(s);
  if (!p && ink) { try { p = Array.from(ink.points(JSON.stringify(s.j))); } catch (e) { p = []; } rnPoints.set(s, p); }
  return p || [];
}

const $ = (id) => document.getElementById(id);
const now = () => Date.now();
const uid = () => (crypto.randomUUID ? crypto.randomUUID().replace(/-/g, '') : Math.random().toString(36).slice(2) + now().toString(36));
const ph = (page) => page.h || H;        // a page's height in page units

// ---- preferences -------------------------------------------------------------------------------

const prefs = Object.assign({
  tool: 'pen', colors: { pen: INKS[0], marker: INKS[1], pencil: INKS[0], hl: HIGHLIGHTS[0], shape: INKS[0], text: INKS[0] },
  widths: { pen: 1, marker: 1, pencil: 1, hl: 1, eraser: 1, shape: 1 }, fingerDraw: null, zoom: 1,
  eraseMode: 'whole', eraseHlOnly: false, shape: 'rect', shapeFill: false,
  text: { f: 'fraunces', s: 28, b: false, i: false, u: false, al: 'left', bg: '', bd: false },
}, safeJSON(localStorage.getItem(PREFS_STORE)) || {});
for (const k of ['shape', 'text']) if (!prefs.colors[k]) prefs.colors[k] = INKS[0];
prefs.rn = Object.assign({}, prefs.rn);
prefs.rn.brush = Object.assign({ style: 'solid', builder: 'modeled', curve: 'linear', color: '#000000', markerColor: '#f6d32d', density: 5,
  width: { solid: 2.5, marker: 12, textured: 6 } }, prefs.rn.brush);
prefs.rn.shaper = Object.assign({ shape: 'rectangle', style: 'smooth', width: 2, color: '#000000', fill: null, fillStyle: 'hachure', line: 'solid',
  constraints: false, ratios: ['horizontal', 'vertical', 'one_to_one'] }, prefs.rn.shaper);
prefs.rn.palette = prefs.rn.palette || 'stroke';
// the tools of before: Rnote's pens
const OLD_TOOLS = { pen: 'brush', marker: 'brush', pencil: 'brush', hl: 'brush', shape: 'shaper' };
if (OLD_TOOLS[prefs.tool]) prefs.tool = OLD_TOOLS[prefs.tool];
if (prefs.widths.shape == null) prefs.widths.shape = 1;
function savePrefs() { try { localStorage.setItem(PREFS_STORE, JSON.stringify(prefs)); } catch (e) { /* private mode */ } }
function safeJSON(s) { try { return JSON.parse(s); } catch (e) { return null; } }
function getKey() { try { return localStorage.getItem(KEY_STORE) || ''; } catch (e) { return ''; } }
function setKey(k) { try { k ? localStorage.setItem(KEY_STORE, k) : localStorage.removeItem(KEY_STORE); } catch (e) { /* */ } }

// ---- IndexedDB -------------------------------------------------------------------------------------
// notebooks: { id, nb, rev (server revision it is based on), dirty, deleted, updated }
// assets:    { h (sha256), blob, up (on the Pi) }

let dbPromise;
function db() {
  if (!dbPromise) {
    dbPromise = new Promise((resolve, reject) => {
      const req = indexedDB.open('pinotes', 2);
      req.onupgradeneeded = () => {
        const d = req.result;
        if (!d.objectStoreNames.contains('notebooks')) d.createObjectStore('notebooks', { keyPath: 'id' });
        if (!d.objectStoreNames.contains('assets')) d.createObjectStore('assets', { keyPath: 'h' });
      };
      req.onsuccess = () => resolve(req.result);
      req.onerror = () => reject(req.error);
    });
  }
  return dbPromise;
}
async function tx(storeName, mode, fn) {
  const d = await db();
  return new Promise((resolve, reject) => {
    const t = d.transaction(storeName, mode);
    let result;
    Promise.resolve(fn(t.objectStore(storeName))).then((r) => { result = r; });
    t.oncomplete = () => resolve(result);
    t.onerror = () => reject(t.error);
    t.onabort = () => reject(t.error);
  });
}
const reqP = (r) => new Promise((resolve, reject) => { r.onsuccess = () => resolve(r.result); r.onerror = () => reject(r.error); });
const dbAll = () => tx('notebooks', 'readonly', (s) => reqP(s.getAll()));
const dbGet = (id) => tx('notebooks', 'readonly', (s) => reqP(s.get(id)));
const dbPut = (rec) => tx('notebooks', 'readwrite', (s) => reqP(s.put(rec)));
const dbDelete = (id) => tx('notebooks', 'readwrite', (s) => reqP(s.delete(id)));
const assetGet = (h) => tx('assets', 'readonly', (s) => reqP(s.get(h)));
const assetPut = (rec) => tx('assets', 'readwrite', (s) => reqP(s.put(rec)));

// ask the browser to keep our storage (Safari may otherwise clear a website's data after weeks unused)
if (navigator.storage && navigator.storage.persist) navigator.storage.persist().catch(() => {});

// ---- assets: pictures and PDF pages ------------------------------------------------------------

const images = new Map();   // hash -> { img, ready, waiters }

async function sha256(buf) {
  const d = await crypto.subtle.digest('SHA-256', buf);
  return [...new Uint8Array(d)].map((b) => b.toString(16).padStart(2, '0')).join('');
}

async function storeAsset(blob) {
  const h = await sha256(await blob.arrayBuffer());
  const old = await assetGet(h);
  if (!old) await assetPut({ h, blob, up: false });
  return h;
}

function blobType(buf) {
  const b = new Uint8Array(buf.slice(0, 4));
  if (b[0] === 0x89 && b[1] === 0x50) return 'image/png';
  if (b[0] === 0xff && b[1] === 0xd8) return 'image/jpeg';
  return 'application/octet-stream';
}

// the picture of an asset, from this device or the Pi; null while it loads (onReady: then)
function assetImage(h, onReady) {
  let e = images.get(h);
  if (e && e.ready) return e.img;
  if (!e) {
    e = { img: null, ready: false, waiters: [] };
    images.set(h, e);
    (async () => {
      let rec = await assetGet(h);
      if (!rec && getKey() && navigator.onLine) {
        try {
          const res = await fetch('api/assets/' + h, { headers: { Authorization: 'Bearer ' + getKey() } });
          if (res.ok) {
            const buf = await res.arrayBuffer();
            rec = { h, blob: new Blob([buf], { type: blobType(buf) }), up: true };
            await assetPut(rec);
          }
        } catch (err) { /* offline: try again later */ }
      }
      if (!rec) { images.delete(h); e.waiters.forEach((f) => f(false)); return; }
      const img = new Image();
      img.onload = () => { e.img = img; e.ready = true; e.waiters.forEach((f) => f(true)); e.waiters = []; };
      img.onerror = () => { images.delete(h); e.waiters.forEach((f) => f(false)); };
      img.src = URL.createObjectURL(rec.blob);
    })();
  }
  if (onReady) e.waiters.push(onReady);
  return null;
}
function loadAsset(h) {
  return new Promise((resolve) => { if (assetImage(h, resolve)) resolve(true); });
}
function pageAssets(page) {
  const hs = [];
  if (page.bg) hs.push(page.bg);
  for (const im of page.images || []) hs.push(im.a);
  return hs;
}
const ensureAssets = (page) => Promise.all(pageAssets(page).map(loadAsset));

// ---- notebooks -------------------------------------------------------------------------------------

function newPage(template, paper) {
  return { id: uid(), template: template || 'ruled', paper: paper || 'ivory', strokes: [], texts: [], images: [] };
}
function newNotebook(title, template, paper, cover) {
  const t = now();
  return { id: uid(), title: title || 'Notebook', created: t, updated: t, cover: cover || COVERS[0],
    template: template || 'ruled', paper: paper || 'ivory', pages: [newPage(template, paper)] };
}
function fixPage(p) {             // notebooks from older versions
  if (!p.images) p.images = [];
  if (!p.texts) p.texts = [];
  if (!p.strokes) p.strokes = [];
  return p;
}

// ---- folders: { rev (on the Pi), list: [{ id, name, created }], dirty, gone: [ids deleted here] }

const FOLDERS_STORE = 'pinotes.folders';
const folders = Object.assign({ rev: 0, list: [], dirty: false, gone: [] }, safeJSON(localStorage.getItem(FOLDERS_STORE)) || {});
function saveFolders() { try { localStorage.setItem(FOLDERS_STORE, JSON.stringify(folders)); } catch (e) { /* */ } }
const folderById = (id) => folders.list.find((f) => f.id === id);
const folderName = (id) => (folderById(id) || {}).name || '';
function foldersChanged() { folders.dirty = true; saveFolders(); scheduleSync(800); }
async function syncFolders() {
  if (folders.dirty) {
    const sent = JSON.stringify(folders.list);
    const done = () => { if (JSON.stringify(folders.list) === sent) { folders.dirty = false; folders.gone = []; } else scheduleSync(300); };
    try {
      const r = await api('PUT', 'api/folders', { baseRev: folders.rev, folders: folders.list });
      folders.rev = r.rev; done();
    } catch (e) {
      if (!e.conflict) throw e;
      // another device changed them: theirs, plus the ones made here, minus the ones deleted here
      const theirs = await api('GET', 'api/folders');
      const ids = new Set(theirs.folders.map((f) => f.id));
      const mine = folders.list.filter((f) => !ids.has(f.id));
      const local = new Map(folders.list.map((f) => [f.id, f]));
      const merged = theirs.folders.filter((f) => !folders.gone.includes(f.id)).map((f) => local.get(f.id) || f).concat(mine);
      const added = folders.list.filter((f) => !merged.some((m) => m.id === f.id));   // made while this ran
      const r = await api('PUT', 'api/folders', { baseRev: theirs.rev, folders: merged });
      folders.list = merged.concat(added); folders.rev = r.rev;
      if (added.length) scheduleSync(300); else { folders.dirty = false; folders.gone = []; }
    }
    saveFolders();
    return true;
  }
  const r = await api('GET', 'api/folders');
  if (r.rev !== folders.rev && !folders.dirty) { folders.list = r.folders; folders.rev = r.rev; saveFolders(); return true; }
  return false;
}

// ---- sync with the Pi --------------------------------------------------------------------------

const sync = {
  state: 'idle', busy: false, again: false, timer: 0, lastOk: 0, text: '',
  setState(state, text) {
    this.state = state; this.text = text;
    for (const el of [$('syncStatus'), $('syncStatus2')]) if (el) el.textContent = text;
  },
};

async function api(method, path, body, raw) {
  const res = await fetch(path, {
    method, cache: 'no-store',
    headers: Object.assign({ Authorization: 'Bearer ' + getKey() }, body && !raw ? { 'Content-Type': 'application/json' } : {}),
    body: body ? (raw ? body : JSON.stringify(body)) : undefined,
  });
  if (res.status === 401) { const e = new Error('Wrong key'); e.auth = true; throw e; }
  if (res.status === 409) { const e = new Error('Conflict'); e.conflict = true; throw e; }
  if (!res.ok) throw new Error(res.status + ' ' + (await res.text()).slice(0, 100));
  return res.json();
}

function scheduleSync(ms) {
  clearTimeout(sync.timer);
  sync.timer = setTimeout(runSync, ms == null ? 2500 : ms);
}

async function uploadAssets(nb) {
  const hs = new Set();
  for (const p of nb.pages) for (const h of pageAssets(p)) hs.add(h);
  for (const h of hs) {
    const rec = await assetGet(h);
    if (!rec || rec.up) continue;          // not here: it came from the Pi, so it is there
    await api('PUT', 'api/assets/' + h, rec.blob, true);
    rec.up = true;
    await assetPut(rec);
  }
}

async function runSync() {
  if (!getKey()) { sync.setState('nokey', 'Not linked to the Pi'); return; }
  if (!navigator.onLine) { sync.setState('offline', 'Offline · saved here'); return; }
  if (sync.busy) { sync.again = true; return; }
  sync.busy = true;
  sync.setState('busy', 'Syncing…');
  try {
    await flushSave();
    let changedShelf = await syncFolders();
    const { notebooks: remote } = await api('GET', 'api/notebooks');
    const local = new Map((await dbAll()).map((r) => [r.id, r]));
    for (const s of remote) {
      const rec = local.get(s.id);
      if (s.deleted) {
        // deleted on another device: gone here too, unless changed here since (then it comes back)
        if (rec && !rec.dirty && rec.rev <= s.rev) {
          await dbDelete(s.id); changedShelf = true;
          if (current && current.id === s.id) closeEditor(true);
        }
        continue;
      }
      if (!rec || (!rec.dirty && rec.rev < s.rev)) {
        const nb = await api('GET', 'api/notebooks/' + s.id);
        nb.pages.forEach(fixPage);
        await dbPut({ id: s.id, nb, rev: nb.rev, dirty: false, deleted: false, updated: nb.updated });
        changedShelf = true;
        if (rec && current && current.id === s.id) reloadCurrent(nb);
      }
    }
    for (const rec of (await dbAll())) {
      if (!rec.dirty) continue;
      if (rec.deleted) {
        await api('DELETE', 'api/notebooks/' + rec.id);
        await dbDelete(rec.id);
        continue;
      }
      try {
        await uploadAssets(rec.nb);
        const { rev } = await api('PUT', 'api/notebooks/' + rec.id, { baseRev: rec.rev || 0, notebook: rec.nb });
        const latest = await dbGet(rec.id);       // it may have changed while sending
        if (latest) {
          latest.rev = rev;
          if (latest.updated === rec.updated) { latest.dirty = false; latest.nb.rev = rev; }
          await dbPut(latest);
        }
        if (current && current.id === rec.id) currentRev = rev;
      } catch (e) {
        if (!e.conflict) throw e;
        await resolveConflict(rec);
        changedShelf = true;
      }
    }
    if (await takeInbox()) changedShelf = true;
    sync.lastOk = now();
    sync.setState('ok', 'Synced ' + new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' }));
    if (changedShelf && !$('libraryView').hidden) renderShelf();
  } catch (e) {
    if (e.auth) { sync.setState('auth', 'Key refused'); toast('The Pi refused the key. Enter it again in Settings.'); }
    else sync.setState('error', navigator.onLine ? 'Pi not reachable · saved here' : 'Offline · saved here');
  } finally {
    sync.busy = false;
    if (sync.again) { sync.again = false; scheduleSync(500); }
  }
}

// files sent from the share sheet (the "Pi Notes" Shortcut): waiting on the Pi until you say what they
// become here: a new notebook (in a folder), pages added to a notebook, later, or nothing. The Pi hands
// each file to one device only, so two iPads never both import it.
const inbox = { items: [], asked: new Set(), open: false };

async function takeInbox() {
  const { items } = await api('GET', 'api/inbox');
  inbox.items = items;
  askInbox();
  return false;
}

async function askInbox() {
  if (inbox.open || document.visibilityState !== 'visible' || document.querySelector('.modalBack') || editing) return;
  const it = inbox.items.find((x) => !inbox.asked.has(x.id));
  if (!it) return;
  inbox.open = true;
  inbox.asked.add(it.id);
  try { await inboxPrompt(it); } finally { inbox.open = false; }
  setTimeout(askInbox, 300);
}

async function inboxPrompt(it) {
  const name = (it.name || (it.kind === 'pdf' ? 'Shared PDF' : 'Shared picture')).replace(/\.[^.]+$/, '');
  const recs = (await dbAll()).filter((r) => !r.deleted).sort((a, b) => (b.nb.updated || 0) - (a.nb.updated || 0));
  let folder = prefs.folder && folderById(prefs.folder) ? prefs.folder : '';
  const title = el('input', { value: name, 'aria-label': 'Title' });
  const folderChoice = choiceRow([['', 'No folder']].concat(folders.list.map((f) => [f.id, f.name])), folder, (v) => { folder = v; });
  const r = await modal('“' + name + '” arrived', (b, close) => b.append(
    el('p', { class: 'small' }, (it.kind === 'pdf' ? 'A PDF' : 'A picture') + ' from the share sheet, ' + new Date(it.time * 1000).toLocaleString() + '.'),
    el('label', {}, 'As a new notebook', title), el('label', {}, 'In the folder', folderChoice),
    buttonsRow(button('Create the notebook', () => close({ to: 'new' }), 'primary')),
    recs.length ? el('label', {}, 'Or add its pages at the end of', el('div', { class: 'list pick' },
      ...recs.slice(0, 30).map((rec) => button(el('span', {}, el('b', {}, rec.nb.title || 'Notebook'),
        el('span', { class: 'meta' }, '  ' + [folderName(rec.nb.folder), rec.nb.pages.length + ' pages'].filter(Boolean).join(' · '))), () => close({ to: rec.id }))))) : null,
    buttonsRow(button('Throw it away', () => close({ to: 'bin' }), 'danger'), button('Later', () => close(null)))));
  if (!r) return;
  const res = await fetch('api/inbox/' + it.id + '/take', { method: 'POST', headers: { Authorization: 'Bearer ' + getKey() } }).catch(() => null);
  if (!res || !res.ok) { toast('It was already taken on another device'); return; }
  inbox.items = inbox.items.filter((x) => x.id !== it.id);
  if (r.to === 'bin') { toast('Thrown away'); return; }
  const buf = await res.arrayBuffer();
  const type = it.kind === 'pdf' ? 'application/pdf' : (blobType(buf) !== 'application/octet-stream' ? blobType(buf) : (it.type || 'image/jpeg'));
  const file = new File([buf], name + (it.kind === 'pdf' ? '.pdf' : '.jpg'), { type });
  const pages = await pagesFromFiles([file]);
  if (!pages.length) return;
  if (r.to === 'new') {
    const nb = newNotebook(title.value.trim() || name, 'blank', 'white', CLOTHS.Slate);
    nb.pages = pages; nb.coverStyle = 'page'; nb.folder = folder || undefined;
    await dbPut({ id: nb.id, nb, rev: 0, dirty: true, deleted: false, updated: nb.updated });
    scheduleSync(500);
    openNotebook(nb.id);
  } else await addPagesTo(r.to, pages);
}

// pages at the end of a notebook (the open one too), then open it there
async function addPagesTo(id, pages) {
  if (current && current.id === id) {
    commitText();
    pushUndo({ kind: 'pages' });
    const at = current.pages.length;
    current.pages.push(...pages);
    changed(); buildPages();
    pageViews[at].div.scrollIntoView({ block: 'start' });
  } else {
    const rec = await dbGet(id);
    if (!rec) return;
    const at = rec.nb.pages.length;
    rec.nb.pages.push(...pages);
    await touchRecord(rec);
    if (current) closeEditor();
    await openNotebook(id);
    if (pageViews[at]) pageViews[at].div.scrollIntoView({ block: 'start' });
  }
  toast(pages.length + (pages.length === 1 ? ' page' : ' pages') + ' added at the end');
}

// another device saved the notebook too: theirs stays, this device's becomes a copy
async function resolveConflict(rec) {
  const theirs = await api('GET', 'api/notebooks/' + rec.id).catch(() => null);
  const copy = JSON.parse(JSON.stringify(rec.nb));
  copy.id = uid();
  copy.title = rec.nb.title + ' (edited on ' + deviceName() + ')';
  copy.updated = now();
  await dbPut({ id: copy.id, nb: copy, rev: 0, dirty: true, deleted: false, updated: copy.updated });
  if (theirs) {
    theirs.pages.forEach(fixPage);
    await dbPut({ id: theirs.id, nb: theirs, rev: theirs.rev, dirty: false, deleted: false, updated: theirs.updated });
    if (current && current.id === rec.id) reloadCurrent(theirs, true);
  }
  toast('“' + rec.nb.title + '” was changed on another device too. Your version is kept as “' + copy.title + '”.', 7000);
  scheduleSync(300);
}

function deviceName() {
  const ua = navigator.userAgent;
  if (/iPad|Macintosh/.test(ua) && navigator.maxTouchPoints > 1) return 'iPad';
  if (/iPhone/.test(ua)) return 'iPhone';
  if (/Android/.test(ua)) return 'Android';
  if (/Mac/.test(ua)) return 'Mac';
  if (/Windows/.test(ua)) return 'Windows';
  return 'another device';
}

window.addEventListener('online', () => scheduleSync(300));
window.addEventListener('offline', () => sync.setState('offline', 'Offline · saved here'));
document.addEventListener('visibilitychange', () => {
  if (document.visibilityState === 'visible') { inbox.asked.clear(); scheduleSync(300); }
  else { commitText(); flushSave().then(() => runSync()); }
});
setInterval(() => { if (document.visibilityState === 'visible') runSync(); }, 30000);

// ---- small UI helpers ----------------------------------------------------------------------------

function show(view) {
  for (const v of ['keyView', 'libraryView', 'editorView']) $(v).hidden = v !== view;
}

function toast(text, ms) {
  const t = $('toast');
  t.textContent = text;
  t.hidden = false;
  clearTimeout(toast.timer);
  toast.timer = setTimeout(() => { t.hidden = true; }, ms || 3500);
}

function el(tag, attrs, ...kids) {
  const e = document.createElement(tag);
  for (const [k, v] of Object.entries(attrs || {})) {
    if (k === 'class') e.className = v;
    else if (k === 'style' && typeof v === 'object') Object.assign(e.style, v);
    else if (k.startsWith('on')) e.addEventListener(k.slice(2), v);
    else if (v === true) e.setAttribute(k, '');
    else if (v !== false && v != null) e.setAttribute(k, v);
  }
  for (const k of kids) if (k != null && k !== false) e.append(k);
  return e;
}

// a pop-up: build(body, close) fills it; resolves with what close() was given (null: dismissed).
// Plain elements and click handlers only, so every button works the same in every browser.
function modal(title, build, kind) {
  return new Promise((resolve) => {
    const back = el('div', { class: 'modalBack' });
    const box = el('div', { class: 'modal' + (kind ? ' alert ' + kind : ''), role: 'dialog', 'aria-modal': 'true', 'aria-label': title });
    const body = el('div', { class: 'body' });
    let done = false;
    const close = (v) => {
      if (done) return; done = true;
      back.remove(); document.removeEventListener('keydown', onKey);
      resolve(v === undefined ? null : v);
    };
    const onKey = (e) => { if (e.key === 'Escape') close(null); };
    document.addEventListener('keydown', onKey);
    back.addEventListener('click', (e) => { if (e.target === back) close(null); });
    box.append(el('h2', {}, title), body);
    build(body, close);
    back.append(box);
    document.body.append(back);
    const first = box.querySelector('input:not([type=checkbox]), button.primary');
    if (first && first.tagName === 'INPUT') first.focus();
  });
}
const button = (text, onclick, cls, attrs) => el('button', Object.assign({ type: 'button', class: cls || '', onclick }, attrs || {}), text);
const row = (...kids) => el('div', { class: 'row' }, ...kids);
const buttonsRow = (...kids) => el('div', { class: 'buttons' }, ...kids);
function confirmBox(title, text, yes, destroy) {
  return modal(title, (b, close) => b.append(el('p', {}, text),
    buttonsRow(button('Cancel', () => close(false)), button(yes || 'OK', () => close(true), destroy ? 'dangerCloth' : 'primary'))), destroy ? 'destroy' : 'plain');
}
// one choice from several: buttons that light up (no re-building while you tap)
function choiceRow(items, value, onPick, cls) {
  const r = row();
  for (const [v, content] of items) {
    const b = button('', () => { for (const x of r.children) x.classList.remove('active'); b.classList.add('active'); onPick(v); }, (cls || 'choice') + (v === value ? ' active' : ''));
    b.append(content);
    r.append(b);
  }
  return r;
}

// files the person picks (the iPad offers Photos, Files and the camera; nothing else is needed)
function pickFiles(accept, multiple) {
  return new Promise((resolve) => {
    const input = el('input', { type: 'file', accept, multiple: !!multiple, style: { display: 'none' } });
    input.addEventListener('change', () => { resolve([...input.files]); input.remove(); });
    document.body.append(input);
    input.click();
  });
}

// ---- the key ---------------------------------------------------------------------------------------

$('keyForm').addEventListener('submit', async (e) => {
  e.preventDefault();
  const k = $('keyInput').value.trim();
  $('keyError').textContent = '';
  try {
    const res = await fetch('api/check', { headers: { Authorization: 'Bearer ' + k }, cache: 'no-store' });
    if (res.status === 401) { $('keyError').textContent = 'That key is not right.'; return; }
    if (res.status === 429) { $('keyError').textContent = 'Too many tries. Wait a minute.'; return; }
    if (!res.ok) throw new Error();
  } catch (err) {
    $('keyError').textContent = 'The Pi can’t be reached. Try again when online.';
    return;
  }
  setKey(k);
  $('keyInput').value = '';
  openLibrary();
  scheduleSync(0);
});
$('keyOffline').addEventListener('click', () => openLibrary());

// ---- library -----------------------------------------------------------------------------------

async function openLibrary() {
  show('libraryView');
  await renderShelf();
  sync.setState(sync.state, sync.text);
}

let shelfRender = 0;
async function renderShelf() {
  const q = $('search').value.trim().toLowerCase();
  const ticket = ++shelfRender;
  const all = (await dbAll()).filter((r) => !r.deleted);
  if (ticket !== shelfRender) return;          // a newer redraw is on its way
  if (prefs.folder && prefs.folder !== 'none' && !folderById(prefs.folder)) prefs.folder = '';
  renderFolders(all);
  const inFolder = (r) => !prefs.folder || (prefs.folder === 'none' ? !folderById(r.nb.folder) : r.nb.folder === prefs.folder);
  const recs = all.filter((r) => (q ? true : inFolder(r)) && (!q || (r.nb.title || '').toLowerCase().includes(q)));
  $('shelfTitle').textContent = q ? 'Found' : !prefs.folder ? 'All notebooks' : prefs.folder === 'none' ? 'No folder' : folderName(prefs.folder);
  recs.sort((a, b) => (b.nb.updated || 0) - (a.nb.updated || 0));
  const shelf = $('shelf');
  shelf.innerHTML = '';
  $('emptyShelf').hidden = recs.length > 0 || !!q;
  for (const r of recs) {
    const nb = r.nb;
    nb.pages.forEach(fixPage);
    shelf.append(bookCard(r));
  }
}

// the folders: all, each folder, the ones in none; + to make one; ⋯ to rename or delete
function renderFolders(all) {
  const box = $('folders');
  box.innerHTML = '';
  const count = (fn) => all.filter(fn).length;
  const row = (id, label, n, menu) => {
    const b = button(el('span', { class: 'fname' }, label), () => { prefs.folder = id; savePrefs(); renderShelf(); },
      'folder' + ((prefs.folder || '') === id ? ' chosen' : ''));
    b.append(el('span', { class: 'fcount' }, String(n)));
    if (menu) {
      const m = el('span', { class: 'fmenu', role: 'button', 'aria-label': 'Folder options', tabindex: '0' }, '⋯');
      m.addEventListener('click', (e) => { e.stopPropagation(); folderMenu(id); });
      b.append(m);
    }
    box.append(b);
  };
  row('', 'All notebooks', all.length);
  for (const f of folders.list.slice().sort((a, b) => a.name.localeCompare(b.name))) row(f.id, f.name, count((r) => r.nb.folder === f.id), true);
  const loose = count((r) => !folderById(r.nb.folder));
  if (folders.list.length && loose) row('none', 'No folder', loose);
  box.append(button('+ New folder', () => newFolder(), 'folder add'));
}

async function newFolder(thenMove) {
  const name = el('input', { placeholder: 'Folder name', 'aria-label': 'Folder name' });
  const r = await modal('New folder', (b, close) => b.append(name,
    buttonsRow(button('Cancel', () => close(null)), button('Create', () => close('ok'), 'primary'))));
  if (r !== 'ok' || !name.value.trim()) return null;
  const f = { id: uid(), name: name.value.trim().slice(0, 60), created: now() };
  folders.list.push(f);
  foldersChanged();
  if (!thenMove) { prefs.folder = f.id; savePrefs(); }
  renderShelf();
  return f.id;
}

async function folderMenu(id) {
  const f = folderById(id);
  if (!f) return;
  const r = await modal(f.name, (b, close) => b.append(el('div', { class: 'list' },
    button('Rename', () => close('rename')), button('Delete the folder…', () => close('delete'), 'danger')),
  buttonsRow(button('Close', () => close(null)))));
  if (r === 'rename') {
    const name = el('input', { value: f.name });
    if (await modal('Rename the folder', (b, close) => b.append(name, buttonsRow(button('Cancel', () => close(null)), button('Save', () => close('ok'), 'primary')))) === 'ok' && name.value.trim()) {
      f.name = name.value.trim().slice(0, 60); foldersChanged();
    }
  } else if (r === 'delete') {
    if (await confirmBox('Delete “' + f.name + '”?', 'Its notebooks stay: they go to “No folder”.', 'Delete', true)) {
      folders.list = folders.list.filter((x) => x.id !== id);
      folders.gone.push(id);
      for (const rec of await dbAll()) if (rec.nb.folder === id) { delete rec.nb.folder; await touchRecord(rec); }
      if (prefs.folder === id) { prefs.folder = ''; savePrefs(); }
      foldersChanged();
    }
  }
  renderShelf();
}

async function moveToFolder(rec) {
  let pick = await modal('Move “' + rec.nb.title + '” to', (b, close) => b.append(el('div', { class: 'list' },
    button('No folder', () => close({ id: '' })),
    ...folders.list.map((f) => button(f.name + (rec.nb.folder === f.id ? '  ✓' : ''), () => close({ id: f.id }))),
    button('+ New folder…', () => close({ make: true }))),
  buttonsRow(button('Cancel', () => close(null)))));
  if (!pick) return;
  if (pick.make) { const id = await newFolder(true); if (!id) return; pick = { id }; }
  if (pick.id) rec.nb.folder = pick.id; else delete rec.nb.folder;
  await touchRecord(rec);
  toast('Moved to ' + (pick.id ? '“' + folderName(pick.id) + '”' : 'no folder'));
}

const monthOf = (t) => new Date(t || now()).toLocaleDateString([], { month: 'long', year: 'numeric' });

// a closed notebook: cloth with a cream label, or (imported PDFs) the first page behind a cloth spine
function bookCover(nb) {
  // the first page on a card, the notebook's colour as a stripe (as GNOME shows files)
  const img = el('img', { alt: '' });
  pageThumbnail(nb.pages[0], 240).then((url) => { img.src = url; });
  return el('div', { class: 'coverIn' }, img, el('i', { class: 'tag', style: { background: clothOf(nb) } }));
}
function bookCard(r) {
  const nb = r.nb;
  const menu = button('⋯', (e) => { e.stopPropagation(); notebookMenu(r); }, 'more', { 'aria-label': 'Notebook options' });
  const card = el('div', { class: 'card', role: 'button', tabindex: '0', 'aria-label': nb.title || 'Notebook' },
    el('div', { class: 'book' }, bookCover(nb)),
    el('div', { class: 'ledge' }),
    el('div', { class: 'cardMeta' },
      el('span', { class: 'meta' }, nb.pages.length + (nb.pages.length === 1 ? ' page' : ' pages'), r.dirty ? el('span', { class: 'unsynced' }, ' · not uploaded yet') : null),
      menu));
  card.insertBefore(el('div', { class: 'cardTitle' }, nb.title || 'Notebook'), card.children[2]);
  card.addEventListener('click', () => openNotebook(r.id));
  card.addEventListener('keydown', (e) => { if (e.key === 'Enter') openNotebook(r.id); });
  return card;
}
$('search').addEventListener('input', () => renderShelf());

function templatePreview(t, paper) {
  const c = el('canvas', { width: 54, height: 70 });
  drawBackground(c.getContext('2d'), t, paper, 54 / W, H);
  return c;
}

$('newNotebook').addEventListener('click', async () => {
  let template = 'ruled', paper = 'ivory', cover = COVERS[Math.floor(Math.random() * COVERS.length)];
  const title = el('input', { value: 'Notebook ' + new Date().toLocaleDateString(), 'aria-label': 'Title' });
  let tRow;
  const makeTRow = () => choiceRow(Object.keys(TEMPLATES).map((t) => [t, el('span', { class: 'choiceIn' }, templatePreview(t, paper), TEMPLATES[t])]), template, (v) => { template = v; });
  tRow = makeTRow();
  const tWrap = el('div', {}, tRow);
  const pRow = choiceRow(Object.entries(PAPER_NAMES), paper, (v) => {
    paper = v; const n = makeTRow(); tWrap.replaceChild(n, tRow); tRow = n;
  });
  const cRow = choiceRow(Object.entries(CLOTHS).map(([name, c]) => [c, el('span', { class: 'cover', style: { backgroundColor: c, position: 'relative', display: 'block', width: '100%', height: '100%' }, title: name })]), cover, (v) => { cover = v; }, 'clothBtn');
  const r = await modal('New notebook', (b, close) => b.append(el('label', {}, 'Title', title),
    el('label', {}, 'Paper', tWrap), el('label', {}, 'Paper colour', pRow), el('label', {}, 'Cover', cRow),
    buttonsRow(button('Cancel', () => close(null)), button('Create', () => close('ok'), 'primary'))));
  if (r !== 'ok') return;
  const nb = newNotebook(title.value.trim() || 'Notebook', template, paper, cover);
  if (folderById(prefs.folder)) nb.folder = prefs.folder;
  await dbPut({ id: nb.id, nb, rev: 0, dirty: true, deleted: false, updated: nb.updated });
  scheduleSync();
  openNotebook(nb.id);
});

$('importBtn').addEventListener('click', async () => {
  const files = await pickFiles('image/*,application/pdf', true);
  if (!files.length) return;
  const pages = await pagesFromFiles(files);
  if (!pages.length) return;
  const nb = newNotebook(files[0].name.replace(/\.[^.]+$/, '') || 'Imported', 'blank', 'white', CLOTHS.Slate);
  nb.pages = pages;
  nb.coverStyle = 'page';
  if (folderById(prefs.folder)) nb.folder = prefs.folder;
  await dbPut({ id: nb.id, nb, rev: 0, dirty: true, deleted: false, updated: nb.updated });
  scheduleSync();
  openNotebook(nb.id);
});

async function notebookMenu(rec) {
  const r = await modal(rec.nb.title, (b, close) => b.append(
    el('div', { class: 'list' },
      button('Rename', () => close('rename')), button('Move to folder…', () => close('move')), button('Cover…', () => close('cover')), button('Duplicate', () => close('dup')),
      button('Export as PDF', () => close('pdf')), button('Export pages as pictures', () => close('png')),
      button('Delete…', () => close('delete'), 'danger')),
    buttonsRow(button('Close', () => close(null)))));
  if (r === 'rename') {
    const t = el('input', { value: rec.nb.title });
    if (await modal('Rename', (b, close) => b.append(t, buttonsRow(button('Cancel', () => close(null)), button('Save', () => close('ok'), 'primary')))) === 'ok') {
      rec.nb.title = t.value.trim() || rec.nb.title; await touchRecord(rec);
    }
  } else if (r === 'move') {
    await moveToFolder(rec);
  } else if (r === 'cover') {
    let cloth = clothOf(rec.nb), style = rec.nb.coverStyle || 'cloth';
    if (await modal('Cover', (b, close) => b.append(
      el('label', {}, 'Style', choiceRow([['cloth', 'Cloth with a label'], ['page', 'The first page']], style, (v) => { style = v; })),
      el('label', {}, 'Cloth', choiceRow(Object.entries(CLOTHS).map(([name, c]) => [c, el('span', { class: 'cover', title: name, style: { backgroundColor: c, position: 'relative', display: 'block', width: '100%', height: '100%' } })]), cloth, (v) => { cloth = v; }, 'clothBtn')),
      buttonsRow(button('Cancel', () => close(null)), button('Save', () => close('ok'), 'primary')))) === 'ok') {
      rec.nb.cover = cloth; rec.nb.coverStyle = style; await touchRecord(rec);
    }
  } else if (r === 'dup') {
    const copy = JSON.parse(JSON.stringify(rec.nb));
    copy.id = uid(); copy.title += ' (copy)'; copy.created = copy.updated = now(); delete copy.rev;
    await dbPut({ id: copy.id, nb: copy, rev: 0, dirty: true, deleted: false, updated: copy.updated });
    scheduleSync();
  } else if (r === 'pdf') {
    await exportPdf(rec.nb, rec.nb.pages);
  } else if (r === 'png') {
    await exportPictures(rec.nb, rec.nb.pages);
  } else if (r === 'delete') {
    if (await confirmBox('Delete “' + rec.nb.title + '”?', 'It goes from every device. The Pi keeps a copy in its trash.', 'Delete', true)) {
      rec.deleted = true; rec.dirty = true; rec.updated = now(); await dbPut(rec); scheduleSync(200);
    }
  }
  renderShelf();
}
async function touchRecord(rec) {
  rec.nb.updated = rec.updated = now(); rec.dirty = true; await dbPut(rec); scheduleSync();
}

$('syncNow').addEventListener('click', () => runSync());
$('shareHelp').addEventListener('click', () => shareHelp());

// sending files here from other apps (Google Classroom, Mail, Safari, Files...): iPadOS doesn't let
// web apps into the share sheet, but a Shortcut can be there, and it sends the file to the Pi
async function shareHelp() {
  const url = location.origin + location.pathname.replace(/[^/]*$/, '') + 'api/inbox';
  const key = getKey();
  const copy = (text, what) => {
    (navigator.clipboard ? navigator.clipboard.writeText(text) : Promise.reject()).then(() => toast(what + ' copied'), () => toast(text, 8000));
  };
  await modal('Send from other apps', (b, close) => b.append(
    el('p', {}, 'iPadOS doesn’t let web apps into the share sheet, so a small Shortcut does it: it sends the file to your Pi, and it opens here as a notebook at the next sync. Set it up once:'),
    el('ol', { class: 'steps' },
      el('li', {}, 'Open the ', el('b', {}, 'Shortcuts'), ' app and tap ', el('b', {}, '+'), '. Name the shortcut ', el('b', {}, 'Pi Notes'), '.'),
      el('li', {}, 'Tap ', el('b', {}, 'ⓘ'), ' (Details) and turn on ', el('b', {}, 'Show in Share Sheet'), '. Under “Receive”, keep ', el('b', {}, 'PDFs'), ', ', el('b', {}, 'Images'), ' and ', el('b', {}, 'Files'), '.'),
      el('li', {}, 'Add the action ', el('b', {}, 'Get Contents of URL'), '. URL: ', el('code', {}, url), ' ', button('Copy', () => copy(url, 'The address'), 'small')),
      el('li', {}, 'Tap ', el('b', {}, 'Show More'), ': Method ', el('b', {}, 'POST'), '. Add a header: Key ', el('code', {}, 'Authorization'), ', Text ', el('code', {}, 'Bearer ' + (key ? '•••• your key' : '(your key)')), ' ',
        key ? button('Copy “Bearer key”', () => copy('Bearer ' + key, 'The header'), 'small') : null),
      el('li', {}, 'Request Body: ', el('b', {}, 'File'), ', and as the file pick the variable ', el('b', {}, 'Shortcut Input'), '.'),
      el('li', {}, 'Optional, for the file’s name as the notebook’s title: at the end of the URL type ', el('code', {}, '?name='), ' and insert the variable ', el('b', {}, 'Shortcut Input'), ', set to show its ', el('b', {}, 'Name'), '.')),
    el('p', {}, el('b', {}, 'Then: '), 'in Google Classroom open the PDF, tap Share (or ⋯ › Open in / Send a copy) and choose ', el('b', {}, 'Pi Notes'), '. The same works from Mail, Safari, Files and Photos.'),
    el('p', { class: 'small' }, 'Without the Shortcut: Share › Save to Files, then here: Import PDF or pictures.'),
    buttonsRow(button('Done', () => close('ok'), 'primary'))));
}
$('settingsBtn').addEventListener('click', () => settings());

async function settings() {
  const finger = el('input', { type: 'checkbox', checked: !!fingerMayDraw() });
  let used = '';
  if (navigator.storage && navigator.storage.estimate) {
    try { const e = await navigator.storage.estimate(); used = 'Space used on this device: ' + (e.usage / 1048576).toFixed(1) + ' MB.'; } catch (e) { /* */ }
  }
  const r = await modal('Settings', (b, close) => b.append(
    el('label', { class: 'check' }, finger, 'Draw with a finger too (off: the Apple Pencil writes, fingers scroll)'),
    el('p', { class: 'small' }, 'Linked to the Pi: ' + (getKey() ? 'yes' : 'no') + '. Last sync: ' + (sync.lastOk ? new Date(sync.lastOk).toLocaleString() : 'not yet') + '. ' + used),
    el('p', { class: 'small' }, 'Add Pi Notes to the Home Screen (Safari: Share › Add to Home Screen): it opens like an app, works offline, and the iPad keeps its notes.'),
    el('div', { class: 'list' }, button(getKey() ? 'Change the key' : 'Enter the key', () => close('key')), button('Forget the key on this device', () => close('forget'), 'danger')),
    buttonsRow(button('Done', () => close('ok'), 'primary'))));
  prefs.fingerDraw = finger.checked; savePrefs();
  if (r === 'key') show('keyView');
  if (r === 'forget') { setKey(''); sync.setState('nokey', 'Not linked to the Pi'); toast('The key is forgotten. Notes stay on this device.'); }
}

// ---- drawing pages -------------------------------------------------------------------------------

function drawBackground(ctx, template, paper, scale, pageH) {
  const w = W * scale, h = (pageH || H) * scale;
  const dark = isDarkPaper(paper);
  ctx.fillStyle = PAPERS[paper] || '#fff';
  ctx.fillRect(0, 0, w, h);
  const line = dark ? 'rgba(255,255,255,0.16)' : 'rgba(60,90,160,0.22)';
  ctx.strokeStyle = line; ctx.fillStyle = line;
  ctx.lineWidth = Math.max(1, 1.4 * scale);
  const step = 44 * scale;
  ctx.beginPath();
  if (template === 'ruled' || template === 'cornell') {
    for (let y = 140 * scale; y < h - 40 * scale; y += step) { ctx.moveTo(0, y); ctx.lineTo(w, y); }
  } else if (template === 'grid') {
    for (let y = step; y < h; y += step) { ctx.moveTo(0, y); ctx.lineTo(w, y); }
    for (let x = step; x < w; x += step) { ctx.moveTo(x, 0); ctx.lineTo(x, h); }
  }
  ctx.stroke();
  if (template === 'dotted') {
    const r = Math.max(0.8, 2.2 * scale);
    for (let y = step; y < h; y += step) for (let x = step; x < w; x += step) { ctx.beginPath(); ctx.arc(x, y, r, 0, 7); ctx.fill(); }
  }
  if (template === 'ruled' || template === 'cornell') {
    ctx.strokeStyle = dark ? 'rgba(255,120,120,0.35)' : 'rgba(220,60,60,0.35)';
    ctx.beginPath();
    const mx = (template === 'cornell' ? 300 : 110) * scale;
    ctx.moveTo(mx, 0); ctx.lineTo(mx, template === 'cornell' ? h - 300 * scale : h);
    if (template === 'cornell') { ctx.moveTo(0, h - 300 * scale); ctx.lineTo(w, h - 300 * scale); }
    ctx.stroke();
  }
}

function inkColor(c, dark) {
  if (dark && c === '#111111') return '#f2f2f2';      // black ink shows on dark paper
  if (!dark && c === '#ffffff') return '#cccccc';
  return c;
}

// one stroke: pen widths follow the pressure; the others keep theirs; shapes have straight sides
function drawStroke(ctx, s, scale, dark) {
  if (s.t === 'rn') { const ops = rnOps(s); if (ops) drawOps(ctx, ops, scale, dark); return; }
  const p = s.p, n = p.length / 3;
  if (!n) return;
  ctx.save();
  ctx.lineCap = 'round'; ctx.lineJoin = 'round';
  ctx.strokeStyle = ctx.fillStyle = inkColor(s.c, dark);
  if (s.t === 'hl') { ctx.globalAlpha = dark ? 0.35 : 0.42; ctx.globalCompositeOperation = dark ? 'screen' : 'multiply'; }
  if (s.t === 'pencil') ctx.globalAlpha = 0.78;
  const width = (i) => {
    const pr = p[i * 3 + 2];
    if (s.t === 'pen') return s.w * (0.35 + 1.1 * pr) * scale;
    if (s.t === 'pencil') return s.w * (0.6 + 0.7 * pr) * scale;
    return s.w * scale;
  };
  if (s.t === 'shape') {
    ctx.lineWidth = Math.max(0.5, s.w * scale);
    ctx.beginPath(); ctx.moveTo(p[0] * scale, p[1] * scale);
    for (let i = 1; i < n; i++) ctx.lineTo(p[i * 3] * scale, p[i * 3 + 1] * scale);
    if (s.cl) ctx.closePath();
    if (s.f) { ctx.save(); ctx.globalAlpha = 0.22; ctx.fill(); ctx.restore(); }
    ctx.stroke();
  } else if (n === 1) {
    ctx.beginPath(); ctx.arc(p[0] * scale, p[1] * scale, Math.max(0.5, width(0) / 2), 0, 7); ctx.fill();
  } else if (s.t === 'pen' || s.t === 'pencil') {
    // segments with their own widths, through the midpoints (smooth)
    let px = p[0] * scale, py = p[1] * scale;
    for (let i = 1; i < n; i++) {
      const x = p[i * 3] * scale, y = p[i * 3 + 1] * scale;
      const mx = i < n - 1 ? (x + p[(i + 1) * 3] * scale) / 2 : x;
      const my = i < n - 1 ? (y + p[(i + 1) * 3 + 1] * scale) / 2 : y;
      ctx.lineWidth = Math.max(0.5, width(i));
      ctx.beginPath(); ctx.moveTo(px, py); ctx.quadraticCurveTo(x, y, mx, my); ctx.stroke();
      px = mx; py = my;
    }
  } else {
    ctx.lineWidth = Math.max(0.5, width(0));
    ctx.beginPath(); ctx.moveTo(p[0] * scale, p[1] * scale);
    for (let i = 1; i < n - 1; i++) {
      const x = p[i * 3] * scale, y = p[i * 3 + 1] * scale;
      ctx.quadraticCurveTo(x, y, (x + p[(i + 1) * 3] * scale) / 2, (y + p[(i + 1) * 3 + 1] * scale) / 2);
    }
    ctx.lineTo(p[(n - 1) * 3] * scale, p[(n - 1) * 3 + 1] * scale);
    ctx.stroke();
  }
  ctx.restore();
}

// ---- text boxes: { id, x, y, w, v, s (size), c, f (font), b, i, u, al, bg, bd }

const measureCtx = document.createElement('canvas').getContext('2d');
function textFont(t, scale) {
  return (t.i ? 'italic ' : '') + (t.b ? '700 ' : '400 ') + (t.s * scale) + 'px ' + (FONTS[t.f] || FONTS.sans).css;
}
// the lines of a text box (wrapped to its width, in page units)
function textLines(t) {
  measureCtx.font = textFont(t, 1);
  const lines = [];
  for (const para of String(t.v).split('\n')) {
    let line = '';
    for (const word of para.split(' ')) {
      let w = word;
      // a word longer than the box breaks
      while (measureCtx.measureText(w).width > t.w && w.length > 1) {
        let k = w.length - 1;
        while (k > 1 && measureCtx.measureText(w.slice(0, k)).width > t.w) k--;
        if (line) { lines.push(line); line = ''; }
        lines.push(w.slice(0, k)); w = w.slice(k);
      }
      const test = line ? line + ' ' + w : w;
      if (measureCtx.measureText(test).width > t.w && line) { lines.push(line); line = w; } else line = test;
    }
    lines.push(line);
  }
  return lines;
}
const textHeight = (t) => Math.max(1, textLines(t).length) * t.s * 1.3;
const TEXT_PAD = 6;

function drawText(ctx, t, scale, dark) {
  ctx.save();
  const lines = textLines(t);
  const h = lines.length * t.s * 1.3;
  if (t.bg || t.bd) {
    const x = (t.x - TEXT_PAD) * scale, y = (t.y - TEXT_PAD) * scale, w = (t.w + 2 * TEXT_PAD) * scale, hh = (h + 2 * TEXT_PAD) * scale;
    if (t.bg) { ctx.fillStyle = t.bg; ctx.fillRect(x, y, w, hh); }
    if (t.bd) { ctx.strokeStyle = inkColor(t.c, dark && !t.bg); ctx.lineWidth = Math.max(1, 1.5 * scale); ctx.strokeRect(x, y, w, hh); }
  }
  const color = inkColor(t.c, dark && !t.bg);
  ctx.fillStyle = ctx.strokeStyle = color;
  ctx.font = textFont(t, scale);
  ctx.textBaseline = 'top';
  const lh = t.s * 1.3 * scale;
  let y = t.y * scale + t.s * 0.15 * scale;
  for (const line of lines) {
    const lw = ctx.measureText(line).width;
    const x = t.al === 'center' ? (t.x + t.w / 2) * scale - lw / 2 : t.al === 'right' ? (t.x + t.w) * scale - lw : t.x * scale;
    ctx.fillText(line, x, y);
    if (t.u && line) { ctx.lineWidth = Math.max(1, t.s * 0.06 * scale); ctx.beginPath(); ctx.moveTo(x, y + t.s * 1.05 * scale); ctx.lineTo(x + lw, y + t.s * 1.05 * scale); ctx.stroke(); }
    y += lh;
  }
  ctx.restore();
}

function renderPage(ctx, page, scale, skip, onAsset) {
  const dark = isDarkPaper(page.paper);
  const pageH = ph(page);
  drawBackground(ctx, page.template, page.paper, scale, pageH);
  if (page.bg) {
    const img = assetImage(page.bg, onAsset);
    if (img) ctx.drawImage(img, 0, 0, W * scale, pageH * scale);
  }
  for (const im of page.images || []) {
    if (skip && skip.has(im)) continue;
    const img = assetImage(im.a, onAsset);
    if (img) ctx.drawImage(img, im.x * scale, im.y * scale, im.w * scale, im.h * scale);
    else { ctx.fillStyle = 'rgba(128,128,128,0.15)'; ctx.fillRect(im.x * scale, im.y * scale, im.w * scale, im.h * scale); }
  }
  // highlighter under the ink
  const under = (s) => s.t === 'hl' || s.hl;
  for (const s of page.strokes) if (under(s) && !(skip && skip.has(s))) drawStroke(ctx, s, scale, dark);
  for (const s of page.strokes) if (!under(s) && !(skip && skip.has(s))) drawStroke(ctx, s, scale, dark);
  for (const t of page.texts) if (!(skip && skip.has(t))) drawText(ctx, t, scale, dark);
}

async function pageCanvas(page, width) {
  await ensureAssets(page);
  await inkReady;
  const c = document.createElement('canvas');
  const scale = width / W;
  c.width = Math.round(width); c.height = Math.round(ph(page) * scale);
  renderPage(c.getContext('2d'), page, scale);
  return c;
}
async function pageThumbnail(page, width) {
  return (await pageCanvas(page || newPage(), width)).toDataURL('image/png');
}

// ---- export: PDF and pictures ------------------------------------------------------------------

async function shareOrDownload(files, title) {
  if (navigator.canShare && navigator.canShare({ files })) {
    try { await navigator.share({ files, title }); return; } catch (e) { if (e.name === 'AbortError') return; }
  }
  for (const f of files) {
    const a = el('a', { href: URL.createObjectURL(f), download: f.name });
    document.body.append(a); a.click(); a.remove();
  }
}

// a PDF with one picture per page (pages keep their shape; A4 width)
async function exportPdf(nb, pages) {
  toast('Making the PDF…', 60000);
  const enc = new TextEncoder();
  const parts = [];
  let size = 0;
  const offsets = [];
  const push = (x) => { const b = typeof x === 'string' ? enc.encode(x) : x; parts.push(b); size += b.length; };
  const obj = (n, body) => { offsets[n] = size; push(n + ' 0 obj\n'); for (const b of [].concat(body)) push(b); push('\nendobj\n'); };
  push('%PDF-1.4\n%\xe2\xe3\xcf\xd3\n');
  const kids = [];
  let n = 3;
  const pageObjs = [];
  for (const page of pages) {
    const c = await pageCanvas(page, 1654);                 // 200 dpi across A4
    const blob = await new Promise((r) => c.toBlob(r, 'image/jpeg', 0.9));
    const jpg = new Uint8Array(await blob.arrayBuffer());
    const wPt = 595.28, hPt = wPt * ph(page) / W;
    const pageN = n++, contN = n++, imgN = n++;
    kids.push(pageN + ' 0 R');
    pageObjs.push({ pageN, contN, imgN, jpg, w: c.width, h: c.height, wPt, hPt });
  }
  obj(1, '<< /Type /Catalog /Pages 2 0 R >>');
  obj(2, '<< /Type /Pages /Kids [' + kids.join(' ') + '] /Count ' + kids.length + ' >>');
  for (const p of pageObjs) {
    obj(p.pageN, `<< /Type /Page /Parent 2 0 R /MediaBox [0 0 ${p.wPt.toFixed(2)} ${p.hPt.toFixed(2)}] /Resources << /XObject << /Im0 ${p.imgN} 0 R >> >> /Contents ${p.contN} 0 R >>`);
    const content = `q ${p.wPt.toFixed(2)} 0 0 ${p.hPt.toFixed(2)} 0 0 cm /Im0 Do Q`;
    obj(p.contN, [`<< /Length ${content.length} >>\nstream\n`, content, '\nendstream']);
    obj(p.imgN, [`<< /Type /XObject /Subtype /Image /Width ${p.w} /Height ${p.h} /ColorSpace /DeviceRGB /BitsPerComponent 8 /Filter /DCTDecode /Length ${p.jpg.length} >>\nstream\n`, p.jpg, '\nendstream']);
  }
  const xref = size;
  let x = 'xref\n0 ' + n + '\n0000000000 65535 f \n';
  for (let i = 1; i < n; i++) x += String(offsets[i]).padStart(10, '0') + ' 00000 n \n';
  push(x);
  push('trailer\n<< /Size ' + n + ' /Root 1 0 R >>\nstartxref\n' + xref + '\n%%EOF\n');
  const file = new File(parts, (nb.title || 'Notebook').replace(/[\\/:*?"<>|]/g, '-') + '.pdf', { type: 'application/pdf' });
  $('toast').hidden = true;
  await shareOrDownload([file], nb.title);
}

async function exportPictures(nb, pages) {
  const files = [];
  for (let i = 0; i < pages.length; i++) {
    const c = await pageCanvas(pages[i], 1500);
    const blob = await new Promise((r) => c.toBlob(r, 'image/png'));
    files.push(new File([blob], (nb.title || 'Notebook') + ' - page ' + (nb.pages.indexOf(pages[i]) + 1) + '.png', { type: 'image/png' }));
  }
  await shareOrDownload(files, nb.title);
}

// ---- import: pictures and PDFs -----------------------------------------------------------------

let pdfjsPromise;
function loadPdfJs() {
  if (!pdfjsPromise) {
    pdfjsPromise = new Promise((resolve, reject) => {
      const s = el('script', { src: 'lib/pdf.min.js' });
      s.onload = () => { window.pdfjsLib.GlobalWorkerOptions.workerSrc = 'lib/pdf.worker.min.js'; resolve(window.pdfjsLib); };
      s.onerror = () => { pdfjsPromise = null; reject(new Error('The PDF reader didn’t load')); };
      document.head.append(s);
    });
  }
  return pdfjsPromise;
}

// a picture file, made a sensible size (big photos would fill the iPad and the Pi)
async function pictureAsset(file, maxSide) {
  const url = URL.createObjectURL(file);
  try {
    const img = await new Promise((resolve, reject) => { const i = new Image(); i.onload = () => resolve(i); i.onerror = reject; i.src = url; });
    const k = Math.min(1, (maxSide || 2200) / Math.max(img.naturalWidth, img.naturalHeight));
    const c = document.createElement('canvas');
    c.width = Math.max(1, Math.round(img.naturalWidth * k)); c.height = Math.max(1, Math.round(img.naturalHeight * k));
    const ctx = c.getContext('2d');
    const png = /png|gif|webp/.test(file.type);
    if (!png) { ctx.fillStyle = '#fff'; ctx.fillRect(0, 0, c.width, c.height); }
    ctx.drawImage(img, 0, 0, c.width, c.height);
    const blob = await new Promise((r) => c.toBlob(r, png ? 'image/png' : 'image/jpeg', 0.86));
    return { h: await storeAsset(blob), w: c.width, h2: c.height };
  } finally { URL.revokeObjectURL(url); }
}

// pages from pictures and PDFs (a page each, in the shape of the picture or PDF page)
async function pagesFromFiles(files) {
  const pages = [];
  try {
    for (const f of files) {
      if (f.type === 'application/pdf' || /\.pdf$/i.test(f.name)) {
        toast('Reading “' + f.name + '”…', 60000);
        const pdfjs = await loadPdfJs();
        const doc = await pdfjs.getDocument({ data: new Uint8Array(await f.arrayBuffer()) }).promise;
        for (let i = 1; i <= doc.numPages; i++) {
          toast('Reading “' + f.name + '”: page ' + i + ' of ' + doc.numPages, 60000);
          const pg = await doc.getPage(i);
          const vp1 = pg.getViewport({ scale: 1 });
          const vp = pg.getViewport({ scale: 1700 / vp1.width });
          const c = document.createElement('canvas');
          c.width = Math.round(vp.width); c.height = Math.round(vp.height);
          const ctx = c.getContext('2d');
          ctx.fillStyle = '#fff'; ctx.fillRect(0, 0, c.width, c.height);
          await pg.render({ canvasContext: ctx, viewport: vp }).promise;
          const blob = await new Promise((r) => c.toBlob(r, 'image/jpeg', 0.85));
          const p = newPage('blank', 'white');
          p.bg = await storeAsset(blob);
          p.h = Math.round(W * c.height / c.width);
          pages.push(p);
          pg.cleanup();
        }
      } else if (f.type.startsWith('image/') || /\.(png|jpe?g|gif|webp|heic)$/i.test(f.name)) {
        const a = await pictureAsset(f, 2200);
        const p = newPage('blank', 'white');
        p.bg = a.h;
        p.h = Math.round(W * a.h2 / a.w);
        pages.push(p);
      } else toast('“' + f.name + '” isn’t a picture or a PDF');
    }
  } catch (e) {
    toast('Couldn’t read that file: ' + e.message, 6000);
  }
  $('toast').hidden = true;
  return pages;
}

// ---- the editor ------------------------------------------------------------------------------------

let current = null;        // the open notebook
let currentRev = 0;
let pageViews = [];        // { page, div, base, live, scale, dirty, visible }
let undoStack = [], redoStack = [];
let selection = null;      // { pv, strokes:Set, texts:Set, images:Set, box, el }
let editing = null;        // the text box being written: { pv, t, orig, snap, box, ta }
let saveTimer = 0, savePending = false;
let observer = null;

async function openNotebook(id) {
  const rec = await dbGet(id);
  if (!rec) return;
  current = rec.nb;
  current.pages.forEach(fixPage);
  currentRev = rec.rev;
  undoStack = []; redoStack = [];
  selection = null; editing = null;
  $('nbTitle').value = current.title || '';
  show('editorView');
  buildToolbar();
  buildPages();
  updateUndoButtons();
}

function closeEditor(deleted) {
  setTimeout(askInbox, 500);
  commitText();
  flushSave();
  clearSelection();
  current = null;
  pageViews = [];
  $('pages').innerHTML = '';
  openLibrary();
  if (deleted) toast('That notebook was deleted on another device.');
}

// a newer version came from the Pi while it was open (no unsaved changes here)
function reloadCurrent(nb, force) {
  if ((savePending || editing) && !force) return;
  commitText(true);
  current = nb;
  currentRev = nb.rev;
  undoStack = []; redoStack = [];
  clearSelection();
  $('nbTitle').value = current.title || '';
  buildPages();
  updateUndoButtons();
  toast('Updated from another device');
}

$('backBtn').addEventListener('click', () => closeEditor());
$('nbTitle').addEventListener('change', () => { if (current) { current.title = $('nbTitle').value.trim() || 'Notebook'; changed(); } });

function changed() {
  current.updated = now();
  savePending = true;
  clearTimeout(saveTimer);
  saveTimer = setTimeout(flushSave, 400);
  scheduleSync(3000);
}

async function flushSave() {
  clearTimeout(saveTimer);
  if (!savePending || !current) return;
  savePending = false;
  const nb = current;
  const rec = (await dbGet(nb.id)) || { id: nb.id, rev: currentRev };
  rec.nb = nb; rec.dirty = true; rec.deleted = false; rec.updated = nb.updated;
  await dbPut(rec);
}
window.addEventListener('pagehide', () => { commitText(); flushSave(); });

// ---- toolbar: the tools, and the options of the chosen tool

const opt = (content, active, onclick, title) => button(content, onclick, 'opt' + (active ? ' active' : ''), { title: title || '', 'aria-pressed': active ? 'true' : 'false' });

let panelOpen = false;          // the pen's settings (tap the pen in hand again, as in Rnote)

function buildToolbar() {
  for (const b of document.querySelectorAll('.tool[data-tool]')) {
    b.classList.toggle('active', b.dataset.tool === prefs.tool);
    b.onclick = () => {
      const t = b.dataset.tool;
      if (prefs.tool === t) { panelOpen = !panelOpen; buildToolbar(); return; }
      commitText();
      cancelShaping();
      prefs.tool = t; savePrefs();
      panelOpen = false;
      if (t !== 'lasso') clearSelection();
      buildToolbar();
    };
  }
  const tool = prefs.tool;
  const o = $('options');
  o.innerHTML = '';
  const B = prefs.rn.brush, S = prefs.rn.shaper;
  const set = (fn) => () => { fn(); savePrefs(); buildToolbar(); };
  const head = (t) => el('div', { class: 'phead' }, t);
  const seg = (items, value, pick) => el('div', { class: 'seg' }, ...items.map(([v, label, title]) =>
    button(label, set(() => pick(v)), v === value ? 'on' : '', { title: title || '' })));
  const slider = (label, value, min, max, step, onInput) => {
    const out = el('span', { class: 'num' }, String(value));
    const r = el('input', { type: 'range', min, max, step, value });
    r.addEventListener('input', () => { out.textContent = r.value; onInput(parseFloat(r.value)); savePrefs(); });
    return el('label', { class: 'slider' }, el('span', {}, label), r, out);
  };
  const check = (label, on, flip) => el('label', { class: 'switch' }, el('span', {}, label),
    el('input', { type: 'checkbox', checked: !!on, onchange: (e) => { flip(e.target.checked); savePrefs(); buildToolbar(); } }));
  let show = panelOpen;

  if (tool === 'brush') {
    o.append(head('Brush'),
      seg([['solid', 'Solid'], ['marker', 'Marker'], ['textured', 'Textured']], B.style, (v) => { B.style = v; }),
      slider('Width', B.width[B.style], B.style === 'marker' ? 2 : 0.5, B.style === 'marker' ? 60 : 30, 0.5, (v) => { B.width[B.style] = v; }));
    if (B.style !== 'marker') {
      const sel = el('select', { onchange: (e) => { B.curve = e.target.value; savePrefs(); } }, ...Object.entries(CURVES).map(([k, v]) => el('option', { value: k, selected: k === B.curve }, v)));
      o.append(el('label', { class: 'row2' }, el('span', {}, 'Pressure curve'), sel));
    }
    if (B.style === 'textured') o.append(slider('Density', B.density, 1, 15, 0.5, (v) => { B.density = v; }));
    o.append(el('div', { class: 'phead small' }, 'Smoothing'),
      seg([['modeled', 'Modeled', 'Rnote’s stroke modeler: smooth, and keeps up'], ['curved', 'Curved'], ['simple', 'Simple']], B.builder, (v) => { B.builder = v; }));
  } else if (tool === 'shaper') {
    const grid = el('div', { class: 'shapes' });
    for (const [k, v] of Object.entries(RN_SHAPES)) grid.append(button(el('span', {}, RN_SHAPE_ICONS[k]), set(() => { cancelShaping(); S.shape = k; }), k === S.shape ? 'on' : '', { title: v, 'aria-label': v }));
    o.append(head(RN_SHAPES[S.shape] + (MULTI_TAP.has(S.shape) ? ' · tap for each point' : '')), grid,
      seg([['smooth', 'Smooth'], ['rough', 'Rough']], S.style, (v) => { S.style = v; }),
      slider('Width', S.width, 0.5, 20, 0.5, (v) => { S.width = v; }));
    if (S.style === 'smooth') {
      const ls = el('select', { onchange: (e) => { S.line = e.target.value; savePrefs(); } },
        ...[['solid', 'Solid line'], ['dotted', 'Dotted'], ['dashed_narrow', 'Dashed'], ['dashed_equidistant', 'Dashed (even)']].map(([k, v]) => el('option', { value: k, selected: k === S.line }, v)));
      o.append(el('label', { class: 'row2' }, el('span', {}, 'Line'), ls));
    } else {
      const fs = el('select', { onchange: (e) => { S.fillStyle = e.target.value; savePrefs(); } },
        ...[['hachure', 'Hachure'], ['solid', 'Solid'], ['zig_zag', 'Zig-zag'], ['zig_zag_line', 'Zig-zag line'], ['crosshatch', 'Crosshatch'], ['dots', 'Dots'], ['dashed', 'Dashed']]
          .map(([k, v]) => el('option', { value: k, selected: k === S.fillStyle }, v)));
      o.append(el('label', { class: 'row2' }, el('span', {}, 'Fill style'), fs));
    }
    const ratio = (k, label) => el('label', { class: 'chip' }, el('input', { type: 'checkbox', checked: S.ratios.includes(k),
      onchange: (e) => { S.ratios = e.target.checked ? [...new Set(S.ratios.concat(k))] : S.ratios.filter((x) => x !== k); savePrefs(); } }), label);
    o.append(check('Snap (or hold Shift)', S.constraints, (v) => { S.constraints = v; }),
      el('div', { class: 'chips' }, ratio('horizontal', 'Horizontal'), ratio('vertical', 'Vertical'), ratio('one_to_one', '1:1'), ratio('three_to_two', '3:2'), ratio('golden', 'Golden')));
    if (shaping) {
      show = true;
      o.prepend(el('div', { class: 'pending' }, el('span', {}, 'Tap for the next point'),
        button('Done', () => finishShaping(), 'primary'), button('Cancel', () => cancelShaping())));
    }
  } else if (tool === 'eraser') {
    o.append(head('Eraser'),
      seg([['whole', 'Whole strokes', 'Rnote: trash colliding strokes'], ['part', 'Split', 'Rnote: split colliding strokes']], prefs.eraseMode, (v) => { prefs.eraseMode = v; }),
      check('Only the marker (highlighter)', prefs.eraseHlOnly, (v) => { prefs.eraseHlOnly = v; }),
      el('div', { class: 'phead small' }, 'Size'),
      seg(WIDTHS.eraser.map((w, i) => [i, ['Small', 'Medium', 'Large'][i]]), prefs.widths.eraser || 0, (v) => { prefs.widths.eraser = v; }));
  } else if (tool === 'text') {
    const ts = editing ? editing.t : prefs.text;
    const setT = (patch) => () => { Object.assign(prefs.text, patch); savePrefs(); if (editing) styleEditing(patch); buildToolbar(); };
    const font = el('select', { onchange: (e) => setT({ f: e.target.value })() }, ...Object.entries(FONTS).map(([k, f]) => el('option', { value: k, selected: ts.f === k }, f.name)));
    o.append(head(editing ? 'Text box' : 'Text'),
      el('label', { class: 'row2' }, el('span', {}, 'Font'), font),
      el('div', { class: 'seg' },
        button('A−', setT({ s: Math.max(10, Math.round(ts.s / 1.15)) }), '', { 'aria-label': 'Smaller' }),
        el('span', { class: 'num' }, String(Math.round(ts.s))),
        button('A+', setT({ s: Math.min(160, Math.round(ts.s * 1.15)) }), '', { 'aria-label': 'Bigger' })),
      el('div', { class: 'seg' },
        button(el('b', {}, 'B'), setT({ b: !ts.b }), ts.b ? 'on' : '', { 'aria-label': 'Bold' }),
        button(el('i', {}, 'I'), setT({ i: !ts.i }), ts.i ? 'on' : '', { 'aria-label': 'Italic' }),
        button(el('u', {}, 'U'), setT({ u: !ts.u }), ts.u ? 'on' : '', { 'aria-label': 'Underline' })),
      el('div', { class: 'seg' },
        button('Left', setT({ al: 'left' }), ts.al === 'left' ? 'on' : ''), button('Centre', setT({ al: 'center' }), ts.al === 'center' ? 'on' : ''),
        button('Right', setT({ al: 'right' }), ts.al === 'right' ? 'on' : '')),
      check('Border', ts.bd, (v) => { prefs.text.bd = v; if (editing) styleEditing({ bd: v }); }));
    if (editing) {
      show = true;
      o.append(el('div', { class: 'pending' }, button('Delete box', () => deleteEditing(), 'danger'), button('Done', () => commitText(), 'primary')));
    }
  } else if (tool === 'lasso') {
    o.append(head('Selector'), el('p', { class: 'hint' }, 'Circle strokes, text or pictures. Then drag them, or the corner to resize.'));
  }
  o.hidden = !show;
  for (const b of o.querySelectorAll('button, select, input')) b.addEventListener('pointerdown', (e) => { if (editing && e.target.tagName === 'BUTTON') e.preventDefault(); });
  buildColors();
  $('zoomLabel').textContent = Math.round(prefs.zoom * 100) + '%';
}

// Rnote's colour picker: the colour for the outline (and the fill, for shapes), then the palette
function buildColors() {
  const c = $('colors');
  c.innerHTML = '';
  const tool = prefs.tool, B = prefs.rn.brush, S = prefs.rn.shaper;
  if (!['brush', 'shaper', 'text'].includes(tool)) { c.hidden = true; return; }
  c.hidden = false;
  let target = 'stroke';
  if (tool === 'shaper' && prefs.rn.palette === 'fill') target = 'fill';
  const current = tool === 'brush' ? (B.style === 'marker' ? B.markerColor : B.color)
    : tool === 'shaper' ? (target === 'fill' ? S.fill : S.color) : (editing ? editing.t.c : prefs.colors.text);
  const pickColor = (col) => {
    if (tool === 'brush') { if (B.style === 'marker') B.markerColor = col; else B.color = col; }
    else if (tool === 'shaper') { if (target === 'fill') S.fill = col; else S.color = col; }
    else { prefs.colors.text = col; if (editing) styleEditing({ c: col }); }
    savePrefs(); buildColors();
  };
  if (tool === 'shaper') {
    c.append(el('div', { class: 'wells' },
      button(el('i', { style: { background: S.color } }), () => { prefs.rn.palette = 'stroke'; savePrefs(); buildColors(); }, 'well' + (target === 'stroke' ? ' on' : ''), { title: 'Outline colour' }),
      button(el('i', { class: S.fill ? '' : 'none', style: { background: S.fill || 'transparent' } }), () => { prefs.rn.palette = 'fill'; savePrefs(); buildColors(); }, 'well fill' + (target === 'fill' ? ' on' : ''), { title: 'Fill colour' })));
  } else {
    c.append(el('div', { class: 'wells' }, el('span', { class: 'well on' }, el('i', { style: { background: current } }))));
  }
  const pal = el('div', { class: 'palette' });
  for (const col of (tool === 'brush' && B.style === 'marker' ? ['#f6d32d', '#8ff0a4', '#99c1f1', '#f66151', '#ffbe6f', '#dc8add'] : PALETTE)) {
    pal.append(button('', () => pickColor(col), 'dot' + (current === col ? ' on' : ''), { style: { background: col }, 'aria-label': col }));
  }
  if (target === 'fill') pal.append(button('∅', () => { S.fill = null; savePrefs(); buildColors(); }, 'dot none' + (!S.fill ? ' on' : ''), { 'aria-label': 'No fill', title: 'No fill' }));
  const custom = el('input', { type: 'color', value: current || '#000000', 'aria-label': 'Another colour' });
  custom.addEventListener('input', () => pickColor(custom.value));
  pal.append(el('label', { class: 'dot custom', title: 'Another colour' }, custom));
  c.append(pal);
  for (const b of c.querySelectorAll('button')) b.addEventListener('pointerdown', (e) => { if (editing) e.preventDefault(); });
}
$('zoomIn').addEventListener('click', () => setZoom(prefs.zoom * 1.25));
$('zoomOut').addEventListener('click', () => setZoom(prefs.zoom / 1.25));
function setZoom(z) {
  commitText();
  const pagesEl = $('pages');
  const frac = pagesEl.scrollTop / Math.max(1, pagesEl.scrollHeight);
  prefs.zoom = Math.min(3, Math.max(0.5, z)); savePrefs();
  buildToolbar();
  layoutPages();
  pagesEl.scrollTop = frac * pagesEl.scrollHeight;
}

// ---- pages

function buildPages() {
  const pagesEl = $('pages');
  pagesEl.innerHTML = '';
  if (observer) observer.disconnect();
  observer = new IntersectionObserver((entries) => {
    for (const e of entries) {
      const pv = pageViews.find((v) => v.div === e.target);
      if (!pv) continue;
      pv.visible = e.isIntersecting;
      if (pv.visible && pv.dirty) paintPage(pv);
    }
  }, { root: pagesEl, rootMargin: '600px 0px' });
  pageViews = current.pages.map((page, i) => makePageView(page, i));
  pagesEl.append(...pageViews.map((pv) => pv.div));
  pagesEl.append(button('+ Add page', () => addPage(current.pages.length), 'addPage'));
  layoutPages();
}

function makePageView(page, i) {
  const div = el('div', { class: 'page' });
  const base = el('canvas'), live = el('canvas', { class: 'live' });
  div.append(base, live, el('span', { class: 'pageNo' }, String(i + 1)));
  const pv = { page, div, base, live, scale: 1, dirty: true, visible: false };
  attachInput(pv);
  observer.observe(div);
  return pv;
}

function layoutPages() {
  const avail = Math.min($('pages').clientWidth - 24, 1100);
  const cssW = Math.max(280, Math.round(avail * prefs.zoom));
  const dpr = Math.min(window.devicePixelRatio || 1, 3);
  for (const pv of pageViews) {
    const cssH = Math.round(cssW * ph(pv.page) / W);
    pv.div.style.width = cssW + 'px';
    pv.div.style.height = cssH + 'px';
    pv.scale = cssW * dpr / W;
    for (const c of [pv.base, pv.live]) { c.width = Math.round(cssW * dpr); c.height = Math.round(cssH * dpr); }
    pv.dirty = true;
    if (pv.visible) paintPage(pv);
  }
  if (selection) showSelectionBox();
}
window.addEventListener('resize', () => { if (current) { commitText(); layoutPages(); } });

function paintPage(pv, skip) {
  const ctx = pv.base.getContext('2d');
  ctx.setTransform(1, 0, 0, 1, 0, 0);
  const hide = new Set(skip || []);
  if (editing && editing.pv === pv) hide.add(editing.orig);
  renderPage(ctx, pv.page, pv.scale, hide, () => repaint(pv));
  pv.dirty = false;
}
function repaint(pv) { if (pv.visible) paintPage(pv); else pv.dirty = true; }

function visibleIndex() {
  const top = $('pages').getBoundingClientRect().top + 80;
  let best = 0;
  pageViews.forEach((pv, i) => { if (pv.div.getBoundingClientRect().top <= top) best = i; });
  return best;
}

async function addPage(at, template) {
  commitText();
  pushUndo({ kind: 'pages' });
  const last = current.pages[Math.max(0, at - 1)] || {};
  current.pages.splice(at, 0, newPage(template || (last.bg ? current.template : last.template) || current.template, last.paper || current.paper));
  changed();
  buildPages();
  const pv = pageViews[at];
  if (pv) pv.div.scrollIntoView({ behavior: 'smooth', block: 'start' });
}

// ---- undo / redo: a step remembers the page's contents (or the list of pages) before it

function snapshot(step) {
  if (step.kind === 'pages') return { kind: 'pages', pages: current.pages.slice() };
  const page = current.pages[step.idx];
  return { kind: 'page', id: page.id, strokes: page.strokes.slice(), texts: page.texts.slice(), images: page.images.slice() };
}
function pushSnap(snap) {
  undoStack.push(snap);
  if (undoStack.length > 100) undoStack.shift();
  redoStack = [];
  updateUndoButtons();
}
const pushUndo = (step) => pushSnap(snapshot(step));
const pageIdx = (page) => current.pages.indexOf(page);
function restore(snap) {
  if (snap.kind === 'pages') { current.pages = snap.pages; buildPages(); return; }
  const page = current.pages.find((p) => p.id === snap.id);
  if (!page) return;
  page.strokes = snap.strokes; page.texts = snap.texts; page.images = snap.images;
  const pv = pageViews.find((v) => v.page === page);
  if (pv) repaint(pv);
}
function undoRedo(from, to) {
  commitText();
  const snap = from.pop(); if (!snap) return;
  clearSelection();
  const idx = snap.kind === 'page' ? current.pages.findIndex((p) => p.id === snap.id) : 0;
  if (idx < 0) return;
  to.push(snap.kind === 'pages' ? snapshot({ kind: 'pages' }) : snapshot({ kind: 'page', idx }));
  restore(snap); changed(); updateUndoButtons();
}
const undo = () => undoRedo(undoStack, redoStack);
const redo = () => undoRedo(redoStack, undoStack);
function updateUndoButtons() {
  $('undoBtn').disabled = !undoStack.length;
  $('redoBtn').disabled = !redoStack.length;
}
$('undoBtn').addEventListener('click', undo);
$('redoBtn').addEventListener('click', redo);
document.addEventListener('keydown', (e) => {
  if (!current || e.target.tagName === 'INPUT' || e.target.tagName === 'TEXTAREA') return;
  if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === 'z') { e.preventDefault(); e.shiftKey ? redo() : undo(); }
  if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === 'y') { e.preventDefault(); redo(); }
  if ((e.key === 'Delete' || e.key === 'Backspace') && selection) { e.preventDefault(); deleteSelection(); }
  if (e.key === 'Enter' && shaping) { e.preventDefault(); finishShaping(); }
  if (e.key === 'Escape' && shaping) { e.preventDefault(); cancelShaping(); }
});

// ---- input -----------------------------------------------------------------------------------------

let penSeen = false;   // an Apple Pencil (or another pen) was used: fingers scroll unless set otherwise
let activePointer = null;

function fingerMayDraw() {
  if (prefs.fingerDraw != null) return prefs.fingerDraw;
  return !penSeen;     // until a pen shows up, a finger writes (phones)
}

function toPage(pv, e) {
  const r = pv.live.getBoundingClientRect();
  return [(e.clientX - r.left) / r.width * W, (e.clientY - r.top) / r.height * ph(pv.page)];
}

function attachInput(pv) {
  const live = pv.live;
  // iPad Safari: stop the Pencil (and drawing fingers) from scrolling the page. Not for the text
  // tool: its tap has to stay a real tap, or the iPad won't open the keyboard.
  live.addEventListener('touchstart', (e) => {
    const stylus = [...e.changedTouches].some((t) => t.touchType === 'stylus');
    if (stylus) penSeen = true;
    if (prefs.tool === 'text') return;
    if (stylus) { e.preventDefault(); return; }
    if (fingerMayDraw() && e.touches.length === 1) e.preventDefault();
  }, { passive: false });
  live.addEventListener('touchmove', (e) => { if (activePointer) e.preventDefault(); }, { passive: false });

  // the text tool: a tap places (or opens) a box right there, with the keyboard
  live.addEventListener('click', (e) => {
    if (prefs.tool !== 'text') return;
    const [x, y] = toPage(pv, e);
    if (editing) {
      const t = editing.t;
      const inside = editing.pv === pv && x >= t.x - TEXT_PAD && x <= t.x + t.w + TEXT_PAD && y >= t.y - TEXT_PAD && y <= t.y + textHeight(t) + TEXT_PAD;
      if (inside) { editing.ta.focus(); return; }
      commitText();        // a tap away finishes the box; the next tap starts a new one
      return;
    }
    startText(pv, x, y);
  });

  live.addEventListener('pointerdown', (e) => {
    if (e.pointerType === 'pen') penSeen = true;
    if (prefs.tool === 'text') return;
    if (e.pointerType === 'touch' && !fingerMayDraw()) return;
    if (e.button > 0 || activePointer) return;
    e.preventDefault();
    try { live.setPointerCapture(e.pointerId); } catch (err) { /* not capturable: the stroke still works */ }
    activePointer = { id: e.pointerId, pv, tool: prefs.tool, pts: [] };
    begin(activePointer, e);
  });
  live.addEventListener('pointermove', (e) => {
    if (!activePointer && shaping && shaping.pv === pv) {          // hovering: the next point of the shape
      const [x, y] = toPage(pv, e);
      shaping.ink.event(2, x, y, 0.5, e.shiftKey);
      if (!shaping.frame) shaping.frame = requestAnimationFrame(() => { if (shaping) { shaping.frame = 0; drawPreview(pv, shaping.ink); } });
      return;
    }
    if (!activePointer || activePointer.id !== e.pointerId) return;
    const evs = e.getCoalescedEvents ? e.getCoalescedEvents() : [e];
    for (const ce of (evs.length ? evs : [e])) move(activePointer, ce);
  });
  const finish = (e) => {
    if (!activePointer || activePointer.id !== e.pointerId) return;
    const a = activePointer; activePointer = null;
    end(a, e.type === 'pointercancel', e);
  };
  live.addEventListener('pointerup', finish);
  live.addEventListener('pointercancel', finish);
}

function pressure(e) {
  if (e.pointerType === 'mouse' || !e.pressure) return 0.5;
  return Math.min(1, e.pressure);
}
const liveCtx = (pv) => pv.live.getContext('2d');
const clearLive = (pv) => liveCtx(pv).clearRect(0, 0, pv.live.width, pv.live.height);

let shaping = null;   // a shape that takes several taps (a grid, curves, polylines...): { pv, ink }

function begin(a, e) {
  const [x, y] = toPage(a.pv, e);
  a.last = [x, y];
  a.start = [x, y];
  if (a.tool === 'lasso') {
    if (selection && selection.pv === a.pv && nearHandle(x, y)) { a.mode = 'resize'; return; }
    if (selection && selection.pv === a.pv && insideBox(selection.box, x, y)) { a.mode = 'move'; a.dx = 0; a.dy = 0; return; }
    clearSelection();
    a.pts.push(x, y);
    return;
  }
  if (a.tool === 'eraser') { a.snap = snapshot({ kind: 'page', idx: pageIdx(a.pv.page) }); a.erased = 0; eraseAt(a, x, y); return; }
  if (!ink) { toast('The pens are still loading…'); a.tool = 'none'; return; }
  const pr = pressure(e);
  if (a.tool === 'shaper' && shaping && shaping.pv === a.pv) {     // the next tap of a shape
    a.ink = shaping.ink;
  } else {
    if (shaping) cancelShaping();
    const kind = a.tool === 'brush' ? 'path:' + prefs.rn.brush.builder : 'shape:' + prefs.rn.shaper.shape;
    a.style = rnStyle(a.tool);
    try { a.ink = new ink.Ink(kind, JSON.stringify(a.style), a.tool === 'shaper' ? rnConstraints() : '', x, y, pr); }
    catch (err) { toast('That didn’t work: ' + err); a.tool = 'none'; return; }
    a.inkKind = kind;
  }
  inkEvent(a, 0, x, y, pr, e.shiftKey);
}

// a pen event for Rnote's builder; the preview on the live layer (once a frame)
function inkEvent(a, kind, x, y, pr, shift) {
  const done = a.ink.event(kind, x, y, pr, !!shift);
  if (!a.frame) a.frame = requestAnimationFrame(() => { a.frame = 0; drawPreview(a.pv, a.ink); });
  return done;
}
function drawPreview(pv, k) {
  clearLive(pv);
  if (!k || !k.__wbg_ptr) return;     // finished (and freed) meanwhile
  try { drawOps(liveCtx(pv), compileOps(JSON.parse(k.preview(1))), pv.scale, isDarkPaper(pv.page.paper)); } catch (e) { /* */ }
}

function move(a, e) {
  const [x, y] = toPage(a.pv, e);
  if (a.tool === 'lasso') {
    if (a.mode === 'move') { a.dx = x - a.start[0]; a.dy = y - a.start[1]; drawTransformed(a, a.dx, a.dy, 1); return; }
    if (a.mode === 'resize') {
      const b = selection.box;
      a.k = Math.max(0.1, Math.max((x - b[0]) / (b[2] - b[0]), (y - b[1]) / (b[3] - b[1])));
      drawTransformed(a, 0, 0, a.k); return;
    }
    a.pts.push(x, y); drawLasso(a); return;
  }
  if (a.tool === 'eraser') { eraseAt(a, x, y); return; }
  if (!a.ink) return;
  if (Math.hypot(x - a.last[0], y - a.last[1]) < 0.3) return;
  a.last = [x, y];
  inkEvent(a, 0, x, y, pressure(e), e.shiftKey);
}

function end(a, cancelled, e) {
  const pv = a.pv;
  if (a.tool === 'eraser') {
    if (a.erased) { pushSnap(a.snap); changed(); }
    return;
  }
  if (a.tool === 'lasso') {
    clearLive(pv);
    if (a.mode === 'move') { finishTransform(a, a.dx || 0, a.dy || 0, 1); return; }
    if (a.mode === 'resize') { finishTransform(a, 0, 0, a.k || 1); return; }
    selectInLasso(pv, a.pts);
    return;
  }
  if (!a.ink) return;
  if (a.frame) { cancelAnimationFrame(a.frame); a.frame = 0; }
  if (cancelled && a.tool === 'brush') { a.ink.event(3, 0, 0, 0, false); clearLive(pv); return; }
  const [x, y] = e ? toPage(pv, e) : a.last;
  const done = a.ink.event(1, x, y, e ? pressure(e) : 0.5, !!(e && e.shiftKey));
  if (!done) {
    // a shape that takes more taps: it waits for them (hovering shows where it goes)
    shaping = { pv, ink: a.ink, hl: false };
    drawPreview(pv, a.ink);
    buildToolbar();
    return;
  }
  const wasShaping = shaping && shaping.ink === a.ink;
  if (wasShaping) { if (shaping.frame) cancelAnimationFrame(shaping.frame); shaping = null; }   // its last tap
  keepInk(pv, a.ink, a.tool === 'brush' && prefs.rn.brush.style === 'marker');
  if (wasShaping) buildToolbar();
}

// what a builder made goes on the page
function keepInk(pv, k, hl) {
  clearLive(pv);
  let made = [];
  try { made = JSON.parse(k.result()); } catch (e) { /* */ }
  k.free();
  if (!made.length) return;
  pushUndo({ kind: 'page', idx: pageIdx(pv.page) });
  const strokes = made.map((j) => rnStroke(j, hl));
  pv.page.strokes.push(...strokes);
  if (hl) paintPage(pv);
  else for (const st of strokes) drawStroke(pv.base.getContext('2d'), st, pv.scale, isDarkPaper(pv.page.paper));
  changed();
}

// the shape in progress: finish it (Enter), or let it go (Escape)
function finishShaping() {
  if (!shaping) return;
  const { pv, ink: k } = shaping;
  shaping = null;
  const done = k.event(4, 0, 0, 0.5, false);
  if (done) keepInk(pv, k, false); else { k.free(); clearLive(pv); }
  buildToolbar();
}
function cancelShaping() {
  if (!shaping) return;
  const { pv, ink: k } = shaping;
  shaping = null;
  k.free();
  clearLive(pv);
  buildToolbar();
}

// ---- shapes: kept as strokes (so the eraser and the lasso work on them)

function makeShape(a) {
  const [x0, y0] = a.start, [x1, y1] = a.end;
  if (Math.hypot(x1 - x0, y1 - y0) < 4) return null;
  const pts = [];
  const add = (x, y) => pts.push(Math.round(x * 10) / 10, Math.round(y * 10) / 10, 0.5);
  const kind = prefs.shape;
  const w = WIDTHS.shape[prefs.widths.shape || 0];
  let closed = false;
  if (kind === 'line') { add(x0, y0); add(x1, y1); }
  else if (kind === 'arrow') {
    const ang = Math.atan2(y1 - y0, x1 - x0), head = Math.max(16, w * 5);
    add(x0, y0); add(x1, y1);
    add(x1 - head * Math.cos(ang - 0.45), y1 - head * Math.sin(ang - 0.45));
    add(x1, y1);
    add(x1 - head * Math.cos(ang + 0.45), y1 - head * Math.sin(ang + 0.45));
  } else if (kind === 'rect') { add(x0, y0); add(x1, y0); add(x1, y1); add(x0, y1); closed = true; }
  else if (kind === 'triangle') { add((x0 + x1) / 2, y0); add(x1, y1); add(x0, y1); closed = true; }
  else if (kind === 'ellipse') {
    const cx = (x0 + x1) / 2, cy = (y0 + y1) / 2, rx = Math.abs(x1 - x0) / 2, ry = Math.abs(y1 - y0) / 2;
    for (let i = 0; i < 72; i++) add(cx + rx * Math.cos(i / 72 * 2 * Math.PI), cy + ry * Math.sin(i / 72 * 2 * Math.PI));
    closed = true;
  }
  const s = { t: 'shape', k: kind, c: prefs.colors.shape || INKS[0], w, p: pts };
  if (closed) { s.cl = 1; if (prefs.shapeFill) s.f = 1; }
  return s;
}

// ---- eraser: whole strokes, or only the part you go over

function hitStroke(s, x, y, reach) {
  if (s.t === 'rn') {
    const b = s.b;
    if (b && (x < b[0] - reach || x > b[2] + reach || y < b[1] - reach || y > b[3] + reach)) return false;
    const p = strokePoints(s);
    for (let i = 0; i < p.length; i += 2) { const dx = p[i] - x, dy = p[i + 1] - y; if (dx * dx + dy * dy < reach * reach) return true; }
    return false;
  }
  for (let i = 0; i < s.p.length; i += 3) {
    const dx = s.p[i] - x, dy = s.p[i + 1] - y;
    if (dx * dx + dy * dy < reach * reach) return true;
  }
  for (let i = 3; i < s.p.length; i += 3) if (segDist(x, y, s.p[i - 3], s.p[i - 2], s.p[i], s.p[i + 1]) < reach) return true;
  if (s.cl && s.p.length >= 6 && segDist(x, y, s.p[s.p.length - 3], s.p[s.p.length - 2], s.p[0], s.p[1]) < reach) return true;
  return false;
}
// the stroke's points, close enough together to cut neatly
function densePoints(s, step) {
  const p = s.p.slice();
  if (s.cl) p.push(p[0], p[1], p[2]);
  const out = [];
  for (let i = 0; i < p.length; i += 3) {
    if (i) {
      const dx = p[i] - p[i - 3], dy = p[i + 1] - p[i - 2], d = Math.hypot(dx, dy);
      const k = Math.floor(d / step);
      for (let j = 1; j < k; j++) out.push(p[i - 3] + dx * j / k, p[i - 2] + dy * j / k, p[i - 1] + (p[i + 2] - p[i - 1]) * j / k);
    }
    out.push(p[i], p[i + 1], p[i + 2]);
  }
  return out;
}
function cutStroke(s, x, y, r) {
  if (s.t === 'rn') {
    if (!s.j.path) return [];             // shapes go whole, as in Rnote
    try { return JSON.parse(ink.split(JSON.stringify(s.j), x, y, r)).map((j) => rnStroke(j, s.hl)); } catch (e) { return []; }
  }
  const pts = densePoints(s, Math.max(1, r / 3));
  const pieces = [];
  let cur = [];
  for (let i = 0; i < pts.length; i += 3) {
    const dx = pts[i] - x, dy = pts[i + 1] - y;
    if (dx * dx + dy * dy < r * r) { if (cur.length >= 6) pieces.push(cur); cur = []; }
    else cur.push(Math.round(pts[i] * 10) / 10, Math.round(pts[i + 1] * 10) / 10, pts[i + 2]);
  }
  if (cur.length >= 6) pieces.push(cur);
  return pieces.map((p) => { const n = Object.assign({}, s, { p }); delete n.cl; delete n.f; return n; });
}
// along the way from where the eraser was (a fast swipe mustn't jump over a line)
function eraseAt(a, x, y) {
  const r = WIDTHS.eraser[prefs.widths.eraser || 0] / 2;
  const from = a.eraseLast || [x, y];
  const d = Math.hypot(x - from[0], y - from[1]), steps = Math.max(1, Math.ceil(d / Math.max(2, r / 2)));
  for (let i = 1; i <= steps; i++) eraseSpot(a, from[0] + (x - from[0]) * i / steps, from[1] + (y - from[1]) * i / steps, r);
  a.eraseLast = [x, y];
  const ctx = liveCtx(a.pv);
  clearLive(a.pv);
  ctx.strokeStyle = 'rgba(120,120,120,0.8)'; ctx.lineWidth = 1.5;
  ctx.beginPath(); ctx.arc(x * a.pv.scale, y * a.pv.scale, r * a.pv.scale, 0, 7); ctx.stroke();
  clearTimeout(a.pv.eraseTimer);
  a.pv.eraseTimer = setTimeout(() => clearLive(a.pv), 250);
}
function eraseSpot(a, x, y, r) {
  const page = a.pv.page;
  const out = [];
  let changedAny = false;
  for (const s of page.strokes) {
    if (prefs.eraseHlOnly && s.t !== 'hl' && !s.hl) { out.push(s); continue; }
    const reach = r + (s.t === 'rn' ? 0 : s.w / 2);
    if (!hitStroke(s, x, y, reach)) { out.push(s); continue; }
    changedAny = true;
    a.erased++;
    if (prefs.eraseMode === 'part') out.push(...cutStroke(s, x, y, reach));
  }
  if (changedAny) { page.strokes = out; paintPage(a.pv); }
}
function segDist(px, py, ax, ay, bx, by) {
  const dx = bx - ax, dy = by - ay, l = dx * dx + dy * dy;
  let t = l ? ((px - ax) * dx + (py - ay) * dy) / l : 0;
  t = Math.max(0, Math.min(1, t));
  return Math.hypot(px - (ax + t * dx), py - (ay + t * dy));
}

// ---- lasso: select, move, resize

function drawLasso(a) {
  const ctx = liveCtx(a.pv), sc = a.pv.scale;
  clearLive(a.pv);
  ctx.setLineDash([6, 6]); ctx.strokeStyle = '#3d5afe'; ctx.lineWidth = 2;
  ctx.beginPath();
  for (let i = 0; i < a.pts.length; i += 2) (i ? ctx.lineTo : ctx.moveTo).call(ctx, a.pts[i] * sc, a.pts[i + 1] * sc);
  ctx.stroke(); ctx.setLineDash([]);
}
function pointInPoly(x, y, poly) {
  let inside = false;
  for (let i = 0, j = poly.length - 2; i < poly.length; j = i, i += 2) {
    const xi = poly[i], yi = poly[i + 1], xj = poly[j], yj = poly[j + 1];
    if ((yi > y) !== (yj > y) && x < (xj - xi) * (y - yi) / (yj - yi) + xi) inside = !inside;
  }
  return inside;
}
function selectInLasso(pv, poly) {
  if (poly.length < 6) return;
  const strokes = new Set(), texts = new Set(), imgs = new Set();
  for (const s of pv.page.strokes) {
    if (s.t === 'rn') {
      const p = strokePoints(s);
      let inside = 0;
      for (let i = 0; i < p.length; i += 2) if (pointInPoly(p[i], p[i + 1], poly)) inside++;
      if (p.length && inside > p.length / 4) strokes.add(s);
      continue;
    }
    let inside = 0; const n = s.p.length / 3;
    for (let i = 0; i < s.p.length; i += 3) if (pointInPoly(s.p[i], s.p[i + 1], poly)) inside++;
    if (inside > n / 2) strokes.add(s);
  }
  for (const t of pv.page.texts) if (pointInPoly(t.x + t.w / 2, t.y + textHeight(t) / 2, poly) || pointInPoly(t.x + 4, t.y + 4, poly)) texts.add(t);
  for (const im of pv.page.images) if (pointInPoly(im.x + im.w / 2, im.y + im.h / 2, poly)) imgs.add(im);
  if (!strokes.size && !texts.size && !imgs.size) return;
  selectThings(pv, strokes, texts, imgs);
}
function selectThings(pv, strokes, texts, imgs) {
  clearSelection();
  selection = { pv, strokes, texts, images: imgs, box: null };
  if (prefs.tool !== 'lasso') { prefs.tool = 'lasso'; savePrefs(); buildToolbar(); }
  showSelectionBox();
}
function selectionBounds() {
  let x0 = Infinity, y0 = Infinity, x1 = -Infinity, y1 = -Infinity;
  for (const s of selection.strokes) if (s.t === 'rn') { x0 = Math.min(x0, s.b[0]); y0 = Math.min(y0, s.b[1]); x1 = Math.max(x1, s.b[2]); y1 = Math.max(y1, s.b[3]); }
  for (const s of selection.strokes) if (s.t !== 'rn') for (let i = 0; i < s.p.length; i += 3) {
    x0 = Math.min(x0, s.p[i] - s.w); y0 = Math.min(y0, s.p[i + 1] - s.w); x1 = Math.max(x1, s.p[i] + s.w); y1 = Math.max(y1, s.p[i + 1] + s.w);
  }
  for (const t of selection.texts) { x0 = Math.min(x0, t.x - TEXT_PAD); y0 = Math.min(y0, t.y - TEXT_PAD); x1 = Math.max(x1, t.x + t.w + TEXT_PAD); y1 = Math.max(y1, t.y + textHeight(t) + TEXT_PAD); }
  for (const im of selection.images) { x0 = Math.min(x0, im.x); y0 = Math.min(y0, im.y); x1 = Math.max(x1, im.x + im.w); y1 = Math.max(y1, im.y + im.h); }
  return [x0 - 8, y0 - 8, x1 + 8, y1 + 8];
}
function insideBox(b, x, y) { return b && x >= b[0] && x <= b[2] && y >= b[1] && y <= b[3]; }
function nearHandle(x, y) {
  const b = selection.box, k = W / selection.pv.div.clientWidth;   // 30 screen pixels around the corner
  return b && Math.abs(x - b[2]) < 30 * k && Math.abs(y - b[3]) < 30 * k;
}
function showSelectionBox() {
  if (!selection) return;
  selection.box = selectionBounds();
  const pv = selection.pv, b = selection.box;
  if (!selection.el) { selection.el = el('div', { class: 'selBox' }, el('span', { class: 'selHandle' })); pv.div.append(selection.el); }
  const k = pv.div.clientWidth / W;
  Object.assign(selection.el.style, { left: b[0] * k + 'px', top: b[1] * k + 'px', width: (b[2] - b[0]) * k + 'px', height: (b[3] - b[1]) * k + 'px', transform: '' });
  $('selectionBar').hidden = false;
}
function clearSelection() {
  if (selection && selection.el) selection.el.remove();
  selection = null;
  $('selectionBar').hidden = true;
}
// the selection while dragged or resized (drawn on the live layer, the page without it below)
function drawTransformed(a, dx, dy, k) {
  const pv = a.pv, ctx = liveCtx(pv), sc = pv.scale, dark = isDarkPaper(pv.page.paper);
  if (!a.lifted) { a.lifted = true; paintPage(pv, new Set([...selection.strokes, ...selection.texts, ...selection.images])); }
  clearLive(pv);
  const b = selection.box;
  const things = transformed(dx, dy, k, b[0], b[1]);
  for (const im of things.images) { const img = assetImage(im.a); if (img) ctx.drawImage(img, im.x * sc, im.y * sc, im.w * sc, im.h * sc); }
  for (const s of things.strokes) drawStroke(ctx, s, sc, dark);
  for (const t of things.texts) drawText(ctx, t, sc, dark);
  const kk = pv.div.clientWidth / W;
  selection.el.style.transform = `translate(${dx * kk}px, ${dy * kk}px)`;
  if (k !== 1) Object.assign(selection.el.style, { width: (b[2] - b[0]) * k * kk + 'px', height: (b[3] - b[1]) * k * kk + 'px' });
}
// copies of the selected things, moved by dx,dy and scaled by k around ox,oy
function transformed(dx, dy, k, ox, oy) {
  const X = (x) => ox + (x - ox) * k + dx, Y = (y) => oy + (y - oy) * k + dy;
  const strokes = [...selection.strokes].map((s) => {
    if (s.t === 'rn') {
      // Rnote moves and scales its own strokes (widths stay as they are, as in Rnote)
      try { return rnStroke(JSON.parse(ink.transform(JSON.stringify(s.j), dx, dy, k, ox, oy)), s.hl); } catch (e) { return s; }
    }
    const p = s.p.slice();
    for (let i = 0; i < p.length; i += 3) { p[i] = Math.round(X(p[i]) * 10) / 10; p[i + 1] = Math.round(Y(p[i + 1]) * 10) / 10; }
    return Object.assign({}, s, { p, w: Math.max(0.5, s.w * k) });
  });
  const texts = [...selection.texts].map((t) => Object.assign({}, t, { x: X(t.x), y: Y(t.y), w: Math.max(40, t.w * k), s: Math.max(8, t.s * k) }));
  const imgs = [...selection.images].map((im) => Object.assign({}, im, { x: X(im.x), y: Y(im.y), w: im.w * k, h: im.h * k }));
  return { strokes, texts, images: imgs };
}
function finishTransform(a, dx, dy, k) {
  const pv = a.pv;
  if (Math.abs(dx) < 1 && Math.abs(dy) < 1 && Math.abs(k - 1) < 0.01) { paintPage(pv); showSelectionBox(); return; }
  pushUndo({ kind: 'page', idx: pageIdx(pv.page) });
  const b = selection.box;
  const t = transformed(dx, dy, k, b[0], b[1]);
  replaceSelected(t);
}
// the selected things are swapped for changed copies (undo keeps the old ones)
function replaceSelected(t) {
  const pv = selection.pv, page = pv.page;
  const swap = (list, sel, repl) => { let i = 0; const order = [...sel]; return list.map((x) => (sel.has(x) ? repl[order.indexOf(x)] : x)); void i; };
  page.strokes = swap(page.strokes, selection.strokes, t.strokes);
  page.texts = swap(page.texts, selection.texts, t.texts);
  page.images = swap(page.images, selection.images, t.images);
  selection.strokes = new Set(t.strokes); selection.texts = new Set(t.texts); selection.images = new Set(t.images);
  paintPage(pv); showSelectionBox(); changed();
}
function deleteSelection() {
  if (!selection) return;
  const pv = selection.pv;
  pushUndo({ kind: 'page', idx: pageIdx(pv.page) });
  pv.page.strokes = pv.page.strokes.filter((s) => !selection.strokes.has(s));
  pv.page.texts = pv.page.texts.filter((t) => !selection.texts.has(t));
  pv.page.images = pv.page.images.filter((im) => !selection.images.has(im));
  clearSelection(); paintPage(pv); changed();
}
$('selDelete').addEventListener('click', deleteSelection);
$('selDone').addEventListener('click', clearSelection);
$('selCopy').addEventListener('click', () => {
  if (!selection) return;
  const pv = selection.pv;
  pushUndo({ kind: 'page', idx: pageIdx(pv.page) });
  const t = transformed(30, 30, 1, 0, 0);
  t.texts.forEach((x) => { x.id = uid(); });
  t.images.forEach((x) => { x.id = uid(); });
  pv.page.strokes.push(...t.strokes); pv.page.texts.push(...t.texts); pv.page.images.push(...t.images);
  selection.strokes = new Set(t.strokes); selection.texts = new Set(t.texts); selection.images = new Set(t.images);
  paintPage(pv); showSelectionBox(); changed();
});
$('selColor').addEventListener('click', async () => {
  if (!selection) return;
  const pick = await modal('Colour', (b, close) => b.append(
    el('div', { class: 'row' }, ...INKS.concat(HIGHLIGHTS).map((c) => button('', () => close(c), 'swatch big', { style: { background: c }, 'aria-label': c }))),
    buttonsRow(button('Cancel', () => close(null)))));
  if (!pick || !selection) return;
  pushUndo({ kind: 'page', idx: pageIdx(selection.pv.page) });
  replaceSelected({
    strokes: [...selection.strokes].map((s) => {
      if (s.t !== 'rn') return Object.assign({}, s, { c: pick });
      const j = JSON.parse(JSON.stringify(s.j));
      const st = j.style.smooth || j.style.rough || j.style.textured;
      if (st) st.stroke_color = rgba(pick, st.stroke_color ? st.stroke_color.a : 1);
      return rnStroke(j, s.hl);
    }),
    texts: [...selection.texts].map((t) => Object.assign({}, t, { c: pick })),
    images: [...selection.images],
  });
});

// ---- text boxes: written in place, on top of the page

function startText(pv, x, y) {
  const page = pv.page;
  const hit = page.texts.slice().reverse().find((t) => x >= t.x - TEXT_PAD && x <= t.x + t.w + TEXT_PAD && y >= t.y - TEXT_PAD && y <= t.y + textHeight(t) + TEXT_PAD);
  const snap = snapshot({ kind: 'page', idx: pageIdx(page) });
  const t = hit ? Object.assign({}, hit)
    : Object.assign({ id: uid(), x: Math.max(4, Math.min(W - 120, x)), y: Math.max(4, y - prefs.text.s * 0.6), w: Math.max(120, Math.min(560, W - x - 30)), v: '', c: prefs.colors.text || INKS[0] }, prefs.text);
  editing = { pv, t, orig: hit || null, snap };
  // the box: a move grip, the text, a width grip
  const ta = el('textarea', { class: 'textEdit', rows: 1, spellcheck: 'true', 'aria-label': 'Text' });
  ta.value = t.v;
  const grip = el('span', { class: 'textGrip', title: 'Drag to move' }, '✥');
  const widthGrip = el('span', { class: 'textWidth', title: 'Drag to change the width' });
  const box = el('div', { class: 'textBox' }, grip, ta, widthGrip);
  editing.box = box; editing.ta = ta;
  pv.div.append(box);
  placeEditing();
  ta.addEventListener('input', () => { editing.t.v = ta.value; growEditing(); });
  ta.addEventListener('keydown', (e) => { if (e.key === 'Escape') { ta.value = t.v = editing.orig ? editing.orig.v : ''; commitText(); } });
  dragGrip(grip, (dx, dy, s) => { editing.t.x = s.x + dx; editing.t.y = s.y + dy; placeEditing(); }, () => ({ x: editing.t.x, y: editing.t.y }));
  dragGrip(widthGrip, (dx, dy, s) => { editing.t.w = Math.max(60, Math.min(W - editing.t.x, s.w + dx)); placeEditing(); }, () => ({ w: editing.t.w }));
  if (hit) paintPage(pv);
  ta.focus();          // during the tap: the iPad opens the keyboard
  buildToolbar();
}

function dragGrip(handle, onMove, startState) {
  handle.addEventListener('pointerdown', (e) => {
    e.preventDefault(); e.stopPropagation();
    const k = W / editing.pv.div.clientWidth;
    const sx = e.clientX, sy = e.clientY, s = startState();
    try { handle.setPointerCapture(e.pointerId); } catch (err) { /* */ }
    const mv = (ev) => onMove((ev.clientX - sx) * k, (ev.clientY - sy) * k, s);
    const up = () => { handle.removeEventListener('pointermove', mv); handle.removeEventListener('pointerup', up); handle.removeEventListener('pointercancel', up); };
    handle.addEventListener('pointermove', mv);
    handle.addEventListener('pointerup', up);
    handle.addEventListener('pointercancel', up);
  });
  handle.addEventListener('touchstart', (e) => e.preventDefault(), { passive: false });
}

// the textarea looks exactly like the text will on the page
function placeEditing() {
  const { t, box, ta, pv } = editing;
  const k = pv.div.clientWidth / W;
  Object.assign(box.style, { left: (t.x - TEXT_PAD) * k + 'px', top: (t.y - TEXT_PAD) * k + 'px', width: (t.w + 2 * TEXT_PAD) * k + 'px' });
  Object.assign(ta.style, {
    font: textFont(t, k), lineHeight: (t.s * 1.3 * k) + 'px', padding: (TEXT_PAD * k) + 'px', color: inkColor(t.c, isDarkPaper(pv.page.paper) && !t.bg),
    textAlign: t.al || 'left', textDecoration: t.u ? 'underline' : 'none', background: t.bg || 'rgba(255,255,255,0.35)',
    border: t.bd ? Math.max(1, 1.5 * k) + 'px solid ' + inkColor(t.c, false) : '',
  });
  growEditing();
}
function growEditing() {
  const ta = editing.ta;
  ta.style.height = 'auto';
  ta.style.height = ta.scrollHeight + 'px';
}
function styleEditing(patch) {
  if (!editing) return;
  Object.assign(editing.t, patch);
  placeEditing();
}

function commitText() {
  if (!editing) return;
  const { pv, t, orig, snap, box } = editing;
  editing = null;
  box.remove();
  t.v = t.v.replace(/\s+$/, '');
  const page = pv.page;
  const same = orig && JSON.stringify(orig) === JSON.stringify(t);
  if (!same && (t.v || orig)) {
    pushSnap(snap);
    page.texts = page.texts.filter((o) => o !== orig);
    if (t.v) page.texts.push(t);
    changed();
  }
  paintPage(pv);
  if (current) buildToolbar();
}
function deleteEditing() {
  if (!editing) return;
  editing.t.v = '';
  commitText();
}

// ---- insert pictures and PDFs

$('insertBtn').addEventListener('click', async () => {
  commitText();
  const r = await modal('Insert', (b, close) => b.append(
    el('div', { class: 'list' },
      button('A picture on this page', () => close('pic')),
      button('Pictures or a PDF as new pages (after this page)', () => close('pages')),
      button('Blank page after this page', () => close('blank'))),
    el('p', { class: 'small' }, 'The iPad lets you choose from Photos, Files (iCloud Drive, On My iPad…) or take a photo. Pi Notes only sees what you pick.'),
    buttonsRow(button('Cancel', () => close(null)))));
  const here = visibleIndex();
  if (r === 'blank') { addPage(here + 1); return; }
  if (r === 'pic') {
    const files = await pickFiles('image/*', true);
    if (!files.length) return;
    const pv = pageViews[here];
    const added = [];
    let y = 120;
    for (const f of files) {
      try {
        const a = await pictureAsset(f, 2000);
        const w = Math.min(640, W - 120), h = w * a.h2 / a.w;
        added.push({ id: uid(), x: (W - w) / 2, y: Math.min(y, ph(pv.page) - h - 20), w, h, a: a.h });
        y += 40;
      } catch (e) { toast('Couldn’t read “' + f.name + '”'); }
    }
    if (!added.length) return;
    pushUndo({ kind: 'page', idx: here });
    pv.page.images.push(...added);
    changed(); paintPage(pv);
    pv.div.scrollIntoView({ block: 'start' });
    selectThings(pv, new Set(), new Set(), new Set(added));
    toast('Drag the picture to move it, or its corner to resize it');
  }
  if (r === 'pages') {
    const files = await pickFiles('image/*,application/pdf', true);
    if (!files.length) return;
    const pages = await pagesFromFiles(files);
    if (!pages.length) return;
    pushUndo({ kind: 'pages' });
    current.pages.splice(here + 1, 0, ...pages);
    changed(); buildPages();
    pageViews[here + 1].div.scrollIntoView({ block: 'start' });
    toast(pages.length + (pages.length === 1 ? ' page' : ' pages') + ' added');
  }
});

// ---- pages menu and more

$('pagesBtn').addEventListener('click', async () => {
  commitText();
  const here = visibleIndex();
  let tpl = current.pages[here].template || 'ruled';
  const r = await modal('Pages', (b, close) => {
    const thumbs = el('div', { class: 'thumbs' });
    current.pages.forEach((p, i) => {
      const img = el('img', { alt: 'Page ' + (i + 1) });
      pageThumbnail(p, 160).then((u) => { img.src = u; });
      thumbs.append(button('', () => close({ go: i }), 'thumb' + (i === here ? ' current' : '')));
      thumbs.lastChild.append(img, 'Page ' + (i + 1));
    });
    b.append(thumbs,
      el('label', {}, 'Paper for a new page', choiceRow(Object.entries(TEMPLATES).map(([k, v]) => [k, v]), tpl, (v) => { tpl = v; })),
      el('div', { class: 'list' },
        button('Add a page after page ' + (here + 1), () => close('add')),
        button('Duplicate page ' + (here + 1), () => close('dup')),
        button('Move page ' + (here + 1) + ' up', () => close('up')),
        button('Move page ' + (here + 1) + ' down', () => close('down')),
        button('Delete page ' + (here + 1), () => close('del'), 'danger')),
      buttonsRow(button('Close', () => close(null))));
  });
  if (r && r.go != null) { pageViews[r.go].div.scrollIntoView({ block: 'start' }); return; }
  if (r === 'add') addPage(here + 1, tpl);
  else if (r === 'dup') {
    pushUndo({ kind: 'pages' });
    const copy = JSON.parse(JSON.stringify(current.pages[here])); copy.id = uid();
    current.pages.splice(here + 1, 0, copy); changed(); buildPages();
    pageViews[here + 1].div.scrollIntoView({ block: 'start' });
  } else if (r === 'up' || r === 'down') {
    const to = r === 'up' ? here - 1 : here + 1;
    if (to < 0 || to >= current.pages.length) return;
    pushUndo({ kind: 'pages' });
    const [p] = current.pages.splice(here, 1); current.pages.splice(to, 0, p);
    changed(); buildPages(); pageViews[to].div.scrollIntoView({ block: 'start' });
  } else if (r === 'del') {
    if (current.pages.length === 1) { toast('A notebook keeps at least one page'); return; }
    pushUndo({ kind: 'pages' });
    current.pages.splice(here, 1); changed(); buildPages();
    toast('Page deleted (Undo brings it back)');
  }
});

$('exportBtn').addEventListener('click', async () => {
  commitText();
  const here = visibleIndex();
  const r = await modal('Export', (b, close) => b.append(
    el('div', { class: 'list' },
      button('The notebook as a PDF (' + current.pages.length + (current.pages.length === 1 ? ' page)' : ' pages)'), () => close('pdf')),
      button('Page ' + (here + 1) + ' as a PDF', () => close('pdf1')),
      button('Pages as pictures (PNG)', () => close('png'))),
    el('p', { class: 'small' }, 'On the iPad this opens the share sheet: Save to Files, AirDrop, Mail, Google Classroom…'),
    buttonsRow(button('Cancel', () => close(null)))));
  if (r === 'pdf') { await flushSave(); exportPdf(current, current.pages); }
  else if (r === 'pdf1') exportPdf(current, [current.pages[here]]);
  else if (r === 'png') { await flushSave(); exportPictures(current, current.pages); }
});

$('moreBtn').addEventListener('click', async () => {
  commitText();
  const here = visibleIndex();
  const r = await modal(current.title || 'Notebook', (b, close) => b.append(
    el('div', { class: 'list' },
      button('Export the notebook as PDF', () => close('pdf')),
      button('Export page ' + (here + 1) + ' as PDF', () => close('pdf1')),
      button('Export pages as pictures', () => close('png')),
      button('Change the paper of page ' + (here + 1), () => close('paper')),
      button('Earlier versions (from the Pi)', () => close('versions')),
      button('Settings', () => close('settings'))),
    buttonsRow(button('Close', () => close(null)))));
  if (r === 'pdf') { await flushSave(); exportPdf(current, current.pages); }
  else if (r === 'pdf1') exportPdf(current, [current.pages[here]]);
  else if (r === 'png') { await flushSave(); exportPictures(current, current.pages); }
  else if (r === 'settings') settings();
  else if (r === 'paper') {
    const page = current.pages[here];
    let template = page.template, paper = page.paper;
    if (await modal('Paper of page ' + (here + 1), (b, close) => b.append(
      el('label', {}, 'Lines', choiceRow(Object.entries(TEMPLATES), template, (v) => { template = v; })),
      el('label', {}, 'Colour', choiceRow(Object.entries(PAPER_NAMES), paper, (v) => { paper = v; })),
      buttonsRow(button('Cancel', () => close(null)), button('Apply', () => close('ok'), 'primary')))) === 'ok') {
      pushUndo({ kind: 'pages' });
      current.pages[here] = Object.assign({}, page, { template, paper });
      changed(); buildPages();
      pageViews[here].div.scrollIntoView({ block: 'start' });
    }
  } else if (r === 'versions') versions();
});

async function versions() {
  if (!getKey() || !navigator.onLine) { toast('Earlier versions are on the Pi: connect first'); return; }
  let list;
  try { list = (await api('GET', 'api/notebooks/' + current.id + '/versions')).versions; } catch (e) { toast('The Pi can’t be reached'); return; }
  if (!list.length) { toast('No earlier versions yet'); return; }
  const pick = await modal('Earlier versions', (b, close) => b.append(
    el('p', { class: 'small' }, 'Opening one puts its pages back. Undo returns to what you have now.'),
    el('div', { class: 'list' }, ...list.slice(0, 40).map((v) => button('Version ' + v.rev + ' · ' + new Date(v.saved * 1000).toLocaleString(), () => close(v.rev)))),
    buttonsRow(button('Close', () => close(null)))));
  if (pick == null) return;
  try {
    const old = await api('GET', 'api/notebooks/' + current.id + '/versions/' + pick);
    pushUndo({ kind: 'pages' });
    current.pages = old.pages.map(fixPage); changed(); buildPages();
    toast('Version ' + pick + ' is back');
  } catch (e) { toast('Couldn’t load that version'); }
}

// ---- start -----------------------------------------------------------------------------------------

if ('serviceWorker' in navigator) {
  navigator.serviceWorker.register('sw.js').catch(() => {});
}

if (document.fonts) {
  document.fonts.load('400 20px Fraunces').then(() => document.fonts.load('700 20px Fraunces')).then(() => {
    for (const pv of pageViews) repaint(pv);
  }).catch(() => {});
}

(async function start() {
  const recs = await dbAll().catch(() => []);
  if (!getKey() && !recs.length) show('keyView');
  else openLibrary();
  window.addEventListener('focus', () => setTimeout(askInbox, 300));
  if (getKey()) scheduleSync(200); else sync.setState('nokey', 'Not linked to the Pi');
})();
