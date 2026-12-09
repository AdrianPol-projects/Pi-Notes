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
const TEMPLATES = {
  blank: 'Blank', ruled: 'Ruled', ruled_narrow: 'Ruled (narrow)', ruled_wide: 'Ruled (wide)', seyes: 'Seyès',
  grid: 'Grid', grid_small: 'Grid (5 mm)', grid_large: 'Grid (large)', graph: 'Graph with axes', engineering: 'Engineering',
  dotted: 'Dotted', dotted_small: 'Dotted (fine)', iso: 'Isometric dots', hex: 'Hexagons',
  cornell: 'Cornell', music: 'Music staff', handwriting: 'Handwriting practice', calligraphy: 'Calligraphy guides',
  todo: 'To-do list', week: 'Week planner', day: 'Day planner (hours)', month: 'Month planner', storyboard: 'Storyboard',
};
// page sizes: the height for a width of 1000, and the width in PDF points
const SIZES = {
  a4: { name: 'A4', r: 1.4142, pt: 595.28 }, a4land: { name: 'A4 landscape', r: 0.7071, pt: 841.89 }, a5: { name: 'A5', r: 1.4142, pt: 419.53 },
  letter: { name: 'US Letter', r: 1.2941, pt: 612 }, legal: { name: 'US Legal', r: 1.6471, pt: 612 }, square: { name: 'Square', r: 1, pt: 595.28 },
  wide: { name: 'Widescreen 16:9', r: 0.5625, pt: 841.89 }, index: { name: 'Index card', r: 0.6, pt: 360 }, tall: { name: 'Endless (tall)', r: 4, pt: 595.28 },
};
// OwlLuna's papers (Ivory is the warm white new notebooks get); cream and dark are from before
const PAPER_NAMES = { ivory: 'Ivory', white: 'White', yellow: 'Legal Pad', kraft: 'Kraft', sage: 'Sage', blush: 'Blush', gray: 'Gray', charcoal: 'Charcoal', chalkboard: 'Chalkboard' };
const PAPERS = { ivory: '#fdf9ec', white: '#ffffff', yellow: '#fff8c3', kraft: '#d9c4a0', sage: '#dde5d7', blush: '#f6e4e0', gray: '#eceeef',
  charcoal: '#2a2b2f', chalkboard: '#2b3e36', cream: '#fbf6e9', dark: '#23262e' };
const isDarkPaper = (p) => p === 'charcoal' || p === 'chalkboard' || p === 'dark';
const WIDTHS = { pen: [2, 4, 7], marker: [1.5, 3, 5], pencil: [1.5, 3, 5], hl: [14, 22, 34], eraser: [8, 20, 44], shape: [2, 4, 8] };
const FONTS = {
  fraunces: { name: 'Fraunces', css: '"Fraunces Page", Fraunces, Georgia, "Times New Roman", serif' },     // one optical size: the same at every zoom
  sans: { name: 'Sans', css: '-apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, Helvetica, Arial, sans-serif' },
  rounded: { name: 'Rounded', css: 'ui-rounded, "SF Pro Rounded", "Arial Rounded MT Bold", "Nunito", -apple-system, sans-serif' },
  serif: { name: 'Serif', css: 'Georgia, "Times New Roman", Times, serif' },
  book: { name: 'Book', css: '"Palatino", "Palatino Linotype", "Book Antiqua", Georgia, serif' },
  mono: { name: 'Mono', css: 'Menlo, Consolas, "Courier New", monospace' },
  typewriter: { name: 'Typewriter', css: '"American Typewriter", "Courier New", Courier, monospace' },
  hand: { name: 'Hand', css: '"Bradley Hand", "Segoe Print", "Comic Sans MS", "Chalkboard SE", cursive' },
  marker: { name: 'Marker', css: '"Marker Felt", "Segoe Print", "Chalkboard SE", "Comic Sans MS", cursive' },
  chalk: { name: 'Chalk', css: '"Chalkboard SE", "Chalkduster", "Comic Sans MS", cursive' },
  condensed: { name: 'Condensed', css: '"Avenir Next Condensed", "Arial Narrow", "Roboto Condensed", sans-serif-condensed, sans-serif' },
  didot: { name: 'Elegant', css: '"Didot", "Bodoni 72", "Bodoni MT", "Times New Roman", serif' },
};
const SHAPES = { line: '╱ Line', arrow: '→ Arrow', rect: '▭ Box', ellipse: '◯ Ellipse', triangle: '△ Triangle' };

// ---- Rnote's stroke engine (rnote-compose, GPL-3.0-or-later, by The Rnote Authors), built for the
// browser as WebAssembly (ink/, see ../ink): the pens build and draw strokes the way Rnote does.
const INK_VERSION = '20261209g';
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
  triangle: 'Triangle', right_triangle: 'Right triangle', diamond: 'Diamond', parallelogram: 'Parallelogram', pentagon: 'Pentagon',
  hexagon: 'Hexagon', star: 'Star', heart: 'Heart', cross: 'Cross', spiral: 'Spiral',
};
const RN_SHAPE_ICONS = { line: '╱', arrow: '↗', rectangle: '▭', ellipse: '◯', foci_ellipse: '⬭', grid: '▦', coord_system_2d: '┼', quadrant_coord_system_2d: '└',
  coord_system_3d: '⊹', quadbez: '⌒', cubbez: '∿', polyline: '⟋', polygon: '⬠',
  triangle: '△', right_triangle: '◺', diamond: '◇', parallelogram: '▱', pentagon: '⬟', hexagon: '⬡', star: '☆', heart: '♡', cross: '✚', spiral: '@' };
// shapes made here (dragged from corner to corner), kept as Rnote polygons or polylines
const JS_SHAPES = new Set(['triangle', 'right_triangle', 'diamond', 'parallelogram', 'pentagon', 'hexagon', 'star', 'heart', 'cross', 'spiral']);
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
    const pen = curPen();
    if (pen.style === 'textured') {
      const st = JSON.parse(ink.default_style('textured'));
      Object.assign(st.textured, { seed: seed(), stroke_width: pen.width, stroke_color: rgba(pen.color, pen.opacity), pressure_curve: pen.curve, density: pen.density || 5 });
      return st;
    }
    const st = JSON.parse(ink.default_style('smooth'));
    if (pen.style === 'marker') Object.assign(st.smooth, { stroke_width: pen.width, stroke_color: rgba(pen.color, pen.opacity), pressure_curve: 'const', line_cap: 'straight' });
    else Object.assign(st.smooth, { stroke_width: pen.width, stroke_color: rgba(pen.color, pen.opacity), pressure_curve: pen.curve, line_cap: 'rounded' });
    return st;
  }
  const fill = sh.fill ? rgba(sh.fill, (sh.style === 'rough' ? 1 : 0.35) * sh.opacity) : null;
  if (sh.style === 'rough') {
    const st = JSON.parse(ink.default_style('rough'));
    Object.assign(st.rough, { seed: seed(), stroke_width: sh.width, stroke_color: rgba(sh.color, sh.opacity), fill_color: fill, fill_style: sh.fillStyle || 'hachure' });
    return st;
  }
  const st = JSON.parse(ink.default_style('smooth'));
  Object.assign(st.smooth, { stroke_width: sh.width, stroke_color: rgba(sh.color, sh.opacity), fill_color: fill, line_style: sh.line || 'solid', line_cap: 'rounded' });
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
// the box around some strokes (null when one of them has none: everything is drawn again)
function unionBox(list) {
  let b = null;
  for (const s of list) {
    const x = strokeBox(s);
    if (!x) return null;
    b = b ? [Math.min(b[0], x[0]), Math.min(b[1], x[1]), Math.max(b[2], x[2]), Math.max(b[3], x[3])] : x.slice();
  }
  return b;
}
// a stroke's box in page units (null: not known, so it is always drawn)
const boxCache = new WeakMap();
function strokeBox(s) {
  if (s.t === 'rn') return s.b && (s.b[2] > s.b[0] || s.b[3] > s.b[1]) ? s.b : null;
  let b = boxCache.get(s);
  if (b === undefined) {
    b = null;
    const p = s.p;
    if (p && p.length >= 3) {
      let x0 = Infinity, y0 = Infinity, x1 = -Infinity, y1 = -Infinity;
      for (let i = 0; i < p.length; i += 3) { const x = p[i], y = p[i + 1]; if (x < x0) x0 = x; if (x > x1) x1 = x; if (y < y0) y0 = y; if (y > y1) y1 = y; }
      const r = (s.w || 1) * 1.5 + 2;
      b = [x0 - r, y0 - r, x1 + r, y1 + r];
    }
    boxCache.set(s, b);
  }
  return b;
}
const rnPoints = new WeakMap();     // stroke -> points along it (hitting it)
function strokePoints(s) {
  if (s.t !== 'rn') return null;
  let p = rnPoints.get(s);
  if (!p && ink) {
    try { p = Array.from(ink.points(JSON.stringify(s.j))); } catch (e) { p = []; }
    // a closed shape: its last side (back to the start) too
    const k = s.j.shape && Object.keys(s.j.shape)[0];
    if ((k === 'rect' || k === 'polygon' || k === 'ellipse') && p.length >= 4) {
      const x0 = p[p.length - 2], y0 = p[p.length - 1], n = Math.floor(Math.hypot(p[0] - x0, p[1] - y0) / 4);
      for (let i = 1; i < n; i++) p.push(x0 + (p[0] - x0) * i / n, y0 + (p[1] - y0) * i / n);
    }
    rnPoints.set(s, p);
  }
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
const shaperNew = !prefs.rn.shaper;
prefs.rn.shaper = Object.assign({ shape: 'rectangle', style: 'smooth', width: 3, color: '#000000', fill: null, fillStyle: 'hachure', line: 'solid',
  constraints: false, ratios: ['horizontal', 'vertical', 'one_to_one'] }, prefs.rn.shaper);
prefs.rn.palette = prefs.rn.palette || 'stroke';
prefs.rn.shaper.opacity = prefs.rn.shaper.opacity == null ? 1 : prefs.rn.shaper.opacity;
// pens: saved slots (name, style, colour, width, opacity, pressure curve, smoothing)
const DEFAULT_PENS = [
  { name: 'Pen', style: 'solid', color: '#1b2230', width: 3.5, opacity: 1, curve: 'linear', builder: 'modeled' },
  { name: 'Fineliner', style: 'solid', color: '#2747b8', width: 2.3, opacity: 1, curve: 'const', builder: 'modeled' },
  { name: 'Red pen', style: 'solid', color: '#c9452f', width: 3.5, opacity: 1, curve: 'linear', builder: 'modeled' },
  { name: 'Pencil', style: 'textured', color: '#4a4f5c', width: 4, opacity: 0.85, curve: 'linear', builder: 'modeled', density: 7 },
  { name: 'Marker', style: 'marker', color: '#f6d32d', width: 14, opacity: 0.45, curve: 'const', builder: 'modeled' },
  { name: 'Green marker', style: 'marker', color: '#8ff0a4', width: 14, opacity: 0.45, curve: 'const', builder: 'modeled' },
];
if (!Array.isArray(prefs.pens) || !prefs.pens.length) { prefs.pens = DEFAULT_PENS.map((p) => Object.assign({ id: uid() }, p)); prefs.thicker = 1; }
// the lines were too thin: pens and shapes saved before got one unit thicker (once; markers stay)
if (!prefs.thicker) {
  for (const p of prefs.pens) if (p.style !== 'marker' && typeof p.width === 'number') p.width = Math.round((p.width + 1) * 10) / 10;
  if (!shaperNew && typeof prefs.rn.shaper.width === 'number') prefs.rn.shaper.width += 1;
  prefs.thicker = 1;
}
prefs.pen = Math.min(prefs.pen || 0, prefs.pens.length - 1);
const curPen = () => prefs.pens[prefs.pen] || prefs.pens[0];
// the tools of before: Rnote's pens
const OLD_TOOLS = { pen: 'brush', marker: 'brush', pencil: 'brush', hl: 'brush', shape: 'shaper' };
if (OLD_TOOLS[prefs.tool]) prefs.tool = OLD_TOOLS[prefs.tool];
if (prefs.widths.shape == null) prefs.widths.shape = 1;
function savePrefs() { try { localStorage.setItem(PREFS_STORE, JSON.stringify(prefs)); } catch (e) { /* private mode */ } }
function safeJSON(s) { try { return JSON.parse(s); } catch (e) { return null; } }
function getKey() { try { return localStorage.getItem(KEY_STORE) || ''; } catch (e) { return ''; } }
function setKey(k) { try { k ? localStorage.setItem(KEY_STORE, k) : localStorage.removeItem(KEY_STORE); } catch (e) { /* */ } }

// who the key belongs to: { id, name, color, admin, perms: { notes, create } }. The main key is the admin;
// other keys are people the admin added. Each person's notebooks are kept apart on this device too.
const ACCOUNT_STORE = 'pinotes.account';
let account = safeJSON((() => { try { return localStorage.getItem(ACCOUNT_STORE); } catch (e) { return null; } })());
function setAccount(a) { account = a || null; try { a ? localStorage.setItem(ACCOUNT_STORE, JSON.stringify(a)) : localStorage.removeItem(ACCOUNT_STORE); } catch (e) { /* */ } }
const acctId = () => (account && !account.admin && account.id) || '';
const isAdmin = () => !account || !!account.admin;
const canNotes = () => isAdmin() || !!(account.perms && account.perms.notes);
const canCreate = () => isAdmin() || !!(account.perms && account.perms.create);
const myId = () => (account ? account.id : 'admin');

// ---- IndexedDB -------------------------------------------------------------------------------------
// notebooks: { id, nb, rev (server revision it is based on), dirty, deleted, updated }
// assets:    { h (sha256), blob, up (on the Pi) }

let dbPromise;
function db() {
  if (!dbPromise) {
    dbPromise = new Promise((resolve, reject) => {
      const req = indexedDB.open(acctId() ? 'pinotes-' + acctId() : 'pinotes', 2);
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
  for (const im of page.images || []) if (im.a) hs.push(im.a);
  return hs;
}
const ensureAssets = (page) => Promise.all(pageAssets(page).map(loadAsset));

// ---- offline or cloud only ----------------------------------------------------------------------------
// Offline (the default): the whole notebook is on this device, with every picture and PDF page, so it
// opens without a connection. Cloud only: just its name, cover and words for search stay here (a
// "stub"); it comes from the Pi when opened, and its pictures don't take space here.
prefs.cloudOnly = prefs.cloudOnly || {};
const isCloudOnly = (id) => !!prefs.cloudOnly[id];
function stubRec(rec) {
  const nb = rec.nb;
  const text = nb.pages.flatMap((p) => (p.texts || []).map((t) => String(t.v))
    .concat((p.images || []).filter((im) => im.tb).flatMap((im) => im.tb.rows.flat().map(String)))).join('\n').slice(0, 50000);
  return Object.assign({}, rec, { nb: Object.assign({}, nb, { pages: nb.pages.slice(0, 1) }), stub: { pages: nb.pages.length, text } });
}
const pageCount = (rec) => (rec.stub ? rec.stub.pages : rec.nb.pages.length);
// the whole notebook of a stub, from the Pi (null: not reachable). Its details changed here stay.
async function fullRec(rec, quiet) {
  if (!rec || !rec.stub) return rec;
  let nb;
  try {
    if (!getKey() || !navigator.onLine) throw new Error('offline');
    nb = await api('GET', 'api/notebooks/' + rec.id);
  } catch (e) {
    if (!quiet) toast('“' + (rec.nb.title || 'Notebook') + '” is kept on the Pi only (cloud only). Connect to the Pi to open it, or keep it offline in Settings › Offline notebooks.', 6000);
    return null;
  }
  nb.pages.forEach(fixPage);
  for (const k of Object.keys(rec.nb)) if (k !== 'pages' && k !== 'rev') nb[k] = rec.nb[k];
  const full = { id: rec.id, nb, rev: nb.rev, dirty: !!rec.dirty, deleted: false, updated: rec.updated };
  await dbPut(full);
  return full;
}
// fetches what offline notebooks need; makes cloud-only ones stubs and frees their pictures
const offlineJob = { running: false, again: false, total: 0, done: 0, failed: 0, onChange: null };
async function fetchAsset(h) {
  const res = await fetch('api/assets/' + h, { headers: { Authorization: 'Bearer ' + getKey() } });
  if (!res.ok) throw new Error(res.status);
  const buf = await res.arrayBuffer();
  await assetPut({ h, blob: new Blob([buf], { type: blobType(buf) }), up: true });
}
async function keepOffline() {
  if (offlineJob.running) { offlineJob.again = true; return; }
  if (!getKey() || !canNotes()) return;
  offlineJob.running = true;
  const tell = () => { if (offlineJob.onChange) offlineJob.onChange(); };
  try {
    const recs = (await dbAll()).filter((r) => !r.deleted);
    // cloud only: a stub (once uploaded, and not open)
    for (const r of recs) {
      if (isCloudOnly(r.id) && !r.stub && !r.dirty && r.rev && !(current && current.id === r.id)) await dbPut(stubRec(r));
    }
    // offline: everything there (a stub comes back whole first)
    const keep = new Set();
    const want = [];
    for (let r of recs) {
      if (!isCloudOnly(r.id) && r.stub && navigator.onLine) r = (await fullRec(r, true)) || r;
      for (const p of r.nb.pages) for (const h of pageAssets(p)) keep.add(h);
      if (r.stub) continue;
      for (const p of r.nb.pages) for (const h of pageAssets(p)) want.push(h);
    }
    if (current) for (const p of current.pages) for (const h of pageAssets(p)) keep.add(h);
    const have = new Set(await tx('assets', 'readonly', (st) => reqP(st.getAllKeys())));
    const missing = [...new Set(want)].filter((h) => !have.has(h));
    offlineJob.total = missing.length; offlineJob.done = 0; offlineJob.failed = 0; tell();
    if (missing.length && navigator.onLine) {
      let i = 0;
      const worker = async () => {
        while (i < missing.length) {
          const h = missing[i++];
          try { await fetchAsset(h); } catch (e) { offlineJob.failed++; }
          offlineJob.done++; tell();
        }
      };
      await Promise.all([worker(), worker(), worker()]);
    }
    // pictures no notebook here needs any more (and that are on the Pi) give their space back
    if (Object.keys(prefs.cloudOnly).length) {
      const all = await tx('assets', 'readonly', (st) => reqP(st.getAll()));
      const drop = all.filter((a) => a.up && !keep.has(a.h)).map((a) => a.h);
      if (drop.length) await tx('assets', 'readwrite', (st) => { for (const h of drop) st.delete(h); });
      for (const h of drop) images.delete(h);
    }
  } catch (e) { /* the next sync tries again */ }
  finally {
    offlineJob.running = false; tell();
    if (offlineJob.again) { offlineJob.again = false; setTimeout(keepOffline, 200); }
  }
}
async function setOffline(id, offline) {
  if (offline) delete prefs.cloudOnly[id]; else prefs.cloudOnly[id] = 1;
  savePrefs();
  keepOffline();
}
// Settings › Offline notebooks: which ones this device keeps
async function offlineDialog() {
  const list = el('div', { class: 'offList' });
  const head = el('p', { class: 'small' });
  const progress = el('p', { class: 'small offProgress' });
  const showHead = async () => {
    let used = '';
    if (navigator.storage && navigator.storage.estimate) {
      try { const e = await navigator.storage.estimate(); used = ' Space used on this device: ' + (e.usage / 1048576).toFixed(1) + ' MB.'; } catch (e) { /* */ }
    }
    head.textContent = 'On this device: opens without a connection, with every page, picture and PDF page. Cloud only: kept on the Pi and opened from there (needs a connection); only its cover and words for search stay here.' + used;
  };
  const showProgress = () => {
    const j = offlineJob;
    progress.textContent = j.running && j.total ? 'Downloading pictures and PDF pages: ' + j.done + ' of ' + j.total + (j.failed ? ' (' + j.failed + ' failed, tried again at the next sync)' : '')
      : j.running ? 'Checking…' : !navigator.onLine ? 'Offline: downloads wait for a connection.' : 'Up to date.';
  };
  const rows = async () => {
    const recs = (await dbAll()).filter((r) => !r.deleted).sort((a, b) => (a.nb.title || '').localeCompare(b.nb.title || ''));
    const have = new Set(await tx('assets', 'readonly', (st) => reqP(st.getAllKeys())));
    list.replaceChildren(...recs.map((r) => {
      const hs = r.stub ? [] : [...new Set(r.nb.pages.flatMap(pageAssets))];
      const missing = hs.filter((h) => !have.has(h)).length;
      const state = r.stub ? 'on the Pi only' : missing ? missing + ' of ' + hs.length + ' pictures / PDF pages still to download' : 'all on this device';
      return el('div', { class: 'offRow' },
        el('div', { class: 'offName' }, el('b', {}, r.nb.title || 'Notebook'), el('span', { class: 'meta' }, ' ' + [folderName(r.nb.folder), plural(pageCount(r), 'page'), state].filter(Boolean).join(' · '))),
        choiceRow([['on', 'On this device'], ['cloud', 'Cloud only']], isCloudOnly(r.id) ? 'cloud' : 'on', (v) => setOffline(r.id, v === 'on')));
    }));
  };
  const all = async (on) => { for (const r of await dbAll()) { if (on) delete prefs.cloudOnly[r.id]; else prefs.cloudOnly[r.id] = 1; } savePrefs(); await rows(); keepOffline(); };
  let timer = 0;
  offlineJob.onChange = () => { if (!timer) timer = setTimeout(() => { timer = 0; showProgress(); if (!offlineJob.running) { rows(); showHead(); } }, 300); };
  await showHead(); showProgress(); await rows();
  keepOffline();
  await modal('Offline notebooks', (b, close) => b.append(head,
    buttonsRow(button('All on this device', () => all(true)), button('All cloud only', () => all(false)), button('Download now', () => { if (navigator.onLine) runSync(); else toast('No connection'); })),
    progress, list, buttonsRow(button('Done', () => close('ok'), 'primary'))));
  offlineJob.onChange = null;
  renderShelf();
}

// ---- notebooks -------------------------------------------------------------------------------------

function newPage(template, paper, size) {
  const p = { id: uid(), template: template || 'ruled', paper: paper || 'ivory', strokes: [], texts: [], images: [] };
  if (size && size !== 'a4' && SIZES[size]) { p.size = size; p.h = Math.round(W * SIZES[size].r); }
  return p;
}
function newNotebook(title, template, paper, cover, size) {
  const t = now();
  return { id: uid(), title: title || 'Notebook', created: t, updated: t, cover: cover || COVERS[0],
    template: template || 'ruled', paper: paper || 'ivory', size: size || 'a4', pages: [newPage(template, paper, size)] };
}
function fixPage(p) {             // notebooks from older versions
  if (!p.images) p.images = [];
  if (!p.texts) p.texts = [];
  if (!p.strokes) p.strokes = [];
  return p;
}

// ---- folders: { rev (on the Pi), list: [{ id, name, created }], dirty, gone: [ids deleted here] }

const FOLDERS_STORE = 'pinotes.folders' + (acctId() ? '.' + acctId() : '');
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
  sync.timer = setTimeout(idleSync, ms == null ? 2500 : ms);
}
// saving and syncing wait while the pen is moving (they take the page's time: the next stroke would lag)
let lastInk = 0;
const writingNow = () => !!activePointer || performance.now() - lastInk < 900;
function idleSync() { if (writingNow()) { sync.timer = setTimeout(idleSync, 1200); return; } runSync(); }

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
    if (!canNotes()) {                    // a key with presentations only: nothing to sync here
      sync.lastOk = now();
      sync.setState('ok', 'Connected');
      return;
    }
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
        const full = { id: s.id, nb, rev: nb.rev, dirty: false, deleted: false, updated: nb.updated };
        await dbPut(isCloudOnly(s.id) && !(current && current.id === s.id) ? stubRec(full) : full);
        changedShelf = true;
        if (rec && current && current.id === s.id) reloadCurrent(nb);
      }
    }
    for (const rec of (await dbAll())) {
      if (!rec.dirty || rec.stub) continue;          // (a cloud-only stub is never sent: it is not the notebook)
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
    setTimeout(() => keepOffline(), 300);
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
  const KIND = { pdf: ['A PDF', '.pdf', 'application/pdf'], docx: ['A Word document', '.docx', 'application/vnd.openxmlformats-officedocument.wordprocessingml.document'],
    xlsx: ['An Excel workbook', '.xlsx', 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet'], csv: ['A table (CSV)', '.csv', 'text/csv'], text: ['Some text', '.txt', 'text/plain'] };
  const kind = KIND[it.kind] || ['A picture', '.jpg', ''];
  const name = (it.name || kind[0].replace(/^An? /, 'Shared ')).replace(/\.[^.]+$/, '');
  const recs = (await dbAll()).filter((r) => !r.deleted).sort((a, b) => (b.nb.updated || 0) - (a.nb.updated || 0));
  let folder = prefs.folder && folderById(prefs.folder) ? prefs.folder : '';
  const title = el('input', { value: name, 'aria-label': 'Title' });
  const folderChoice = choiceRow([['', 'No folder']].concat(folders.list.map((f) => [f.id, f.name])), folder, (v) => { folder = v; });
  const r = await modal('“' + name + '” arrived', (b, close) => b.append(
    el('p', { class: 'small' }, kind[0] + ' from the share sheet, ' + new Date(it.time * 1000).toLocaleString() + '.'),
    el('label', {}, 'As a new notebook', title), el('label', {}, 'In the folder', folderChoice),
    buttonsRow(button('Create the notebook', () => close({ to: 'new' }), 'primary')),
    recs.length ? el('label', {}, 'Or add its pages at the end of', el('div', { class: 'list pick' },
      ...recs.slice(0, 30).map((rec) => button(el('span', {}, el('b', {}, rec.nb.title || 'Notebook'),
        el('span', { class: 'meta' }, '  ' + [folderName(rec.nb.folder), pageCount(rec) + ' pages'].filter(Boolean).join(' · '))), () => close({ to: rec.id }))))) : null,
    buttonsRow(button('Throw it away', () => close({ to: 'bin' }), 'danger'), button('Later', () => close(null)))));
  if (!r) return;
  const res = await fetch('api/inbox/' + it.id + '/take', { method: 'POST', headers: { Authorization: 'Bearer ' + getKey() } }).catch(() => null);
  if (!res || !res.ok) { toast('It was already taken on another device'); return; }
  inbox.items = inbox.items.filter((x) => x.id !== it.id);
  if (r.to === 'bin') { toast('Thrown away'); return; }
  const buf = await res.arrayBuffer();
  const type = kind[2] || (blobType(buf) !== 'application/octet-stream' ? blobType(buf) : (it.type || 'image/jpeg'));
  const ext = kind[2] ? kind[1] : '.jpg';
  const file = new File([buf], name + (it.name && /\.(md|markdown|tsv)$/i.test(it.name) ? it.name.slice(it.name.lastIndexOf('.')) : ext), { type });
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
    const rec = await fullRec(await dbGet(id));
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
const button = (text, onclick, cls, attrs) => el('button', Object.assign({ type: 'button', class: cls || '', onclick }, attrs || {}), ...[].concat(text));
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
  let me = null;
  try {
    const res = await fetch('api/check', { headers: { Authorization: 'Bearer ' + k }, cache: 'no-store' });
    if (res.status === 401) { $('keyError').textContent = 'That key is not right.'; return; }
    if (res.status === 429) { $('keyError').textContent = 'Too many tries. Wait a minute.'; return; }
    if (!res.ok) throw new Error();
    me = (await res.json()).me || null;
  } catch (err) {
    $('keyError').textContent = 'The Pi can’t be reached. Try again when online.';
    return;
  }
  const was = myId();
  setKey(k);
  setAccount(me);
  $('keyInput').value = '';
  if (me && me.id !== was) { location.reload(); return; }     // another person: their own notebooks
  openLibrary();
  scheduleSync(0);
});
// who this key is now (names and permissions can change on the Pi)
async function refreshMe() {
  if (!getKey() || !navigator.onLine) return;
  let me;
  try { me = await api('GET', 'api/me'); } catch (e) { return; }
  const was = myId(), before = JSON.stringify(account);
  setAccount(me);
  if (me.id !== was) { location.reload(); return; }
  if (JSON.stringify(me) !== before) { presLib.list = null; if (!$('libraryView').hidden) renderShelf(); }
}
$('keyOffline').addEventListener('click', () => openLibrary());

// ---- library -----------------------------------------------------------------------------------

async function openLibrary() {
  show('libraryView');
  await renderShelf();
  sync.setState(sync.state, sync.text);
}

let shelfRender = 0;
// the two halves of the library: notebooks (folders, tags) and tools (presentations, designs, sheets, documents, maths...)
const FILE_KINDS = {
  pres: { name: 'Presentations', one: 'presentation', icon: '▶︎', page: '/slides.html#', make: 'New presentation', blurb: 'Slides to present, live together', color: '#e8590c' },
  design: { name: 'Designs', one: 'design', icon: '✦', page: '/design#', make: 'New design', blurb: 'Posters, posts, cards, videos', color: '#7048e8' },
  doc: { name: 'Documents', one: 'document', icon: '¶', page: '/docs#', make: 'New document', blurb: 'Write, format, export to Word or PDF', color: '#1c7ed6' },
  sheet: { name: 'Sheets', one: 'sheet', icon: '▦', page: '/sheets#', make: 'New sheet', blurb: 'Tables with formulas, like Excel', color: '#2b8a3e' },
};
const kindOf = (p) => (p && FILE_KINDS[p.kind] ? p.kind : p && p.kind === 'slides' ? 'pres' : 'pres');
// what the library shows: null (notebooks), '' (the tools) or a kind of file
function libKind() {
  if (prefs.section !== 'tools') return null;
  return FILE_KINDS[prefs.lib] ? prefs.lib : '';
}
function setSection(sec, lib) {
  prefs.section = sec;
  if (lib !== undefined) prefs.lib = lib;
  presLib.showDeleted = false;
  savePrefs();
  $('search').value = '';
  renderShelf();
}
async function renderShelf() {
  const q = $('search').value.trim().toLowerCase();
  const ticket = ++shelfRender;
  const all = (await dbAll()).filter((r) => !r.deleted);
  if (ticket !== shelfRender) return;          // a newer redraw is on its way
  // from before there were two halves
  if (prefs.folder === 'pres' || prefs.folder === 'design') { prefs.section = 'tools'; prefs.lib = prefs.folder; prefs.folder = ''; }
  if (prefs.folder === 'none') prefs.folder = '';
  if (prefs.folder && prefs.folder !== 'all' && prefs.folder !== 'star' && !prefs.folder.startsWith('tag:') && !folderById(prefs.folder)) prefs.folder = '';
  if (!canNotes()) prefs.section = 'tools';
  const kind = libKind();
  const tools = kind !== null, isPres = !!kind;
  document.body.classList.toggle('presMode', isPres);
  document.body.classList.toggle('toolsMode', tools);
  document.body.classList.toggle('toolsHome', kind === '');
  document.body.classList.toggle('noNotes', !canNotes());
  $('tabNotes').classList.toggle('on', !tools);
  $('tabTools').classList.toggle('on', tools);
  $('tabNotes').hidden = !canNotes();
  $('tabNotes').setAttribute('aria-selected', String(!tools));
  $('tabTools').setAttribute('aria-selected', String(tools));
  const K = FILE_KINDS[kind];
  $('newNotebook').hidden = (tools && !canCreate()) || kind === '';
  $('importBtn').hidden = (tools && !canCreate()) || kind === '';
  $('shareHelp').hidden = !canNotes();
  renderWho();
  $('newNotebook').textContent = K ? K.make : 'New notebook';
  $('search').placeholder = K ? 'Search ' + K.name.toLowerCase() : 'Search notebooks';
  $('importBtn').title = kind === 'design' ? 'A new design from a picture, a PDF or PowerPoint' : kind === 'pres' ? 'A new presentation from PowerPoint, a PDF or an outline'
    : kind === 'sheet' ? 'A new sheet from Excel (.xlsx) or CSV' : kind === 'doc' ? 'A new document from Word (.docx), text or Markdown' : 'A new notebook from a PDF, pictures or a backup';
  for (const old of [...document.querySelectorAll('.presFoot')]) if (!isPres) old.remove();
  if (tools) {
    $('folders').replaceChildren();
    if (kind === '') { renderTools(); return; }
    await renderPresentations();
    return;
  }
  $('toolsGrid').hidden = true;
  $('shelf').hidden = false;
  renderFolders(all);
  const f = prefs.folder || '';
  const home = !f && !q;
  // home: the notebooks in no folder, after the folders themselves
  const inFolder = (r) => (f === 'all' ? true : !f ? !folderById(r.nb.folder) : f === 'star' ? !!r.nb.star
    : f.startsWith('tag:') ? (r.nb.tags || []).includes(f.slice(4)) : r.nb.folder === f);
  // search: the titles, tags and the typed text inside (everywhere)
  const matches = (r) => !q || (r.nb.title || '').toLowerCase().includes(q) || (r.nb.tags || []).some((t) => t.toLowerCase().includes(q))
    || (r.stub && r.stub.text.toLowerCase().includes(q))
    || r.nb.pages.some((p) => (p.texts || []).some((t) => String(t.v).toLowerCase().includes(q))
      || (p.images || []).some((im) => im.tb && im.tb.rows.some((row) => row.some((v) => String(v).toLowerCase().includes(q)))));
  const recs = all.filter((r) => (q ? true : inFolder(r)) && matches(r));
  const title = $('shelfTitle');
  const inside = folderById(f);
  title.replaceChildren(q ? 'Found: ' + recs.length : f === 'all' ? 'All notebooks' : !f ? 'Notebooks' : f === 'star' ? 'Starred'
    : f.startsWith('tag:') ? '#' + f.slice(4) : folderName(f));
  if (inside && !q) {
    title.prepend(button('‹ Notebooks', () => { prefs.folder = ''; savePrefs(); renderShelf(); }, 'crumb'), el('span', { class: 'crumbSep' }, '/'));
    const m = button('⋯', () => folderMenu(f), 'crumbMenu', { 'aria-label': 'Folder options' });
    title.append(m);
  }
  const sortBy = prefs.sortBy || 'updated';
  $('sortBy').value = sortBy;
  recs.sort((a, b) => (b.nb.star ? 1 : 0) - (a.nb.star ? 1 : 0) || (sortBy === 'title' ? (a.nb.title || '').localeCompare(b.nb.title || '')
    : sortBy === 'created' ? (b.nb.created || 0) - (a.nb.created || 0) : (b.nb.updated || 0) - (a.nb.updated || 0)));
  const shelf = $('shelf');
  shelf.innerHTML = '';
  if (home) for (const fo of folders.list.slice().sort((a, b) => a.name.localeCompare(b.name))) shelf.append(folderCard(fo, all.filter((r) => r.nb.folder === fo.id)));
  $('emptyShelf').hidden = recs.length > 0 || !!q || (home && folders.list.length > 0);
  $('emptyShelf').replaceChildren(inside ? 'Nothing in this folder yet. Make a notebook here with ' : 'No notebooks here yet. Make one with ', el('b', {}, 'New notebook'), '.');
  for (const r of recs) {
    const nb = r.nb;
    nb.pages.forEach(fixPage);
    shelf.append(bookCard(r));
  }
}
// a folder on the Notebooks page: its notebooks peek out of it
function folderCard(fo, recs) {
  const peek = el('div', { class: 'folderPeek' });
  recs.slice().sort((a, b) => (b.nb.updated || 0) - (a.nb.updated || 0)).slice(0, 3).forEach((r, i) => {
    const img = el('img', { alt: '', class: 'p' + i });
    pageThumbnail(r.nb.pages[0], 160).then((url) => { img.src = url; }).catch(() => {});
    peek.append(img);
  });
  const menu = button('⋯', (e) => { e.stopPropagation(); folderMenu(fo.id); }, 'more', { 'aria-label': 'Folder options' });
  const card = el('div', { class: 'card folderCard', role: 'button', tabindex: '0', 'aria-label': 'Folder ' + fo.name },
    el('div', { class: 'book folderBook' }, el('i', { class: 'folderBack' }), peek, el('i', { class: 'folderFront' })),
    el('div', { class: 'cardTitle' }, fo.name),
    el('div', { class: 'cardMeta' }, el('span', { class: 'meta' }, plural(recs.length, 'notebook')), menu));
  const go = () => { prefs.folder = fo.id; savePrefs(); $('search').value = ''; renderShelf(); window.scrollTo(0, 0); };
  card.addEventListener('click', go);
  card.addEventListener('keydown', (e) => { if (e.key === 'Enter') go(); });
  // a notebook dropped on it (a drag with the mouse) goes in
  card.addEventListener('dragover', (e) => { if (e.dataTransfer.types.includes('text/pinotes-nb')) { e.preventDefault(); card.classList.add('dropping'); } });
  card.addEventListener('dragleave', () => card.classList.remove('dropping'));
  card.addEventListener('drop', async (e) => {
    card.classList.remove('dropping');
    const id = e.dataTransfer.getData('text/pinotes-nb');
    if (!id) return;
    e.preventDefault();
    const rec = (await dbAll()).find((r) => r.id === id);
    if (!rec) return;
    rec.nb.folder = fo.id;
    await touchRecord(rec);
    toast('Moved to “' + fo.name + '”');
    renderShelf();
  });
  return card;
}

// the side list: Notebooks (home), Starred, the folders, the tags, and All notebooks at the end
function renderFolders(all) {
  const box = $('folders');
  box.innerHTML = '';
  const count = (fn) => all.filter(fn).length;
  const row = (id, label, n, menu, cls) => {
    const b = button(el('span', { class: 'fname' }, label), () => { prefs.folder = id; savePrefs(); $('search').value = ''; renderShelf(); },
      'folder' + ((prefs.folder || '') === id ? ' chosen' : '') + (cls ? ' ' + cls : ''));
    b.append(el('span', { class: 'fcount' }, String(n)));
    if (menu) {
      const m = el('span', { class: 'fmenu', role: 'button', 'aria-label': 'Folder options', tabindex: '0' }, '⋯');
      m.addEventListener('click', (e) => { e.stopPropagation(); folderMenu(id); });
      b.append(m);
    }
    box.append(b);
    return b;
  };
  row('', '▤ Notebooks', count((r) => !folderById(r.nb.folder)) + folders.list.length, false, 'home');
  const starred = count((r) => r.nb.star);
  if (starred) row('star', '★ Starred', starred);
  box.append(el('div', { class: 'shead' }, 'Folders'));
  for (const f of folders.list.slice().sort((a, b) => a.name.localeCompare(b.name))) {
    const b = row(f.id, f.name, count((r) => r.nb.folder === f.id), true);
    b.prepend(el('i', { class: 'fico', 'aria-hidden': 'true' }));
  }
  box.append(button('+ New folder', () => newFolder(), 'folder add'));
  // tags
  const tags = allTags(all);
  if (tags.length) {
    box.append(el('div', { class: 'shead' }, 'Tags'));
    for (const t of tags) {
      const id = 'tag:' + t;
      const b = button(el('span', { class: 'fname' }, t), () => { prefs.folder = id; savePrefs(); $('search').value = ''; renderShelf(); }, 'folder' + (prefs.folder === id ? ' chosen' : ''));
      b.prepend(el('i', { class: 'tagdot', style: { background: tagColor(t) } }));
      b.append(el('span', { class: 'fcount' }, String(count((r) => (r.nb.tags || []).includes(t)))));
      box.append(b);
    }
  }
  box.append(el('div', { class: 'fsep' }));
  row('all', 'All notebooks', all.length, false, 'allRow');
}

// ---- the tools: a launcher of big tiles (not a shelf of files) -----------------------------------
const TOOL_TILES = [
  { id: 'pres', kind: 'pres' }, { id: 'design', kind: 'design' }, { id: 'doc', kind: 'doc' }, { id: 'sheet', kind: 'sheet' },
  { id: 'math', name: 'Math', icon: '∑', blurb: 'Solve step by step, graph, calculate, scan a problem', color: '#c2255c', href: '/math.html' },
  { id: 'units', name: 'Converter', icon: '⇄', blurb: 'Length, weight, temperature, speed, fuel, number bases', color: '#0c8599', href: '/math.html#units' },
  { id: 'timer', name: 'Timer', icon: '◷', blurb: 'Countdown, stopwatch and focus sessions', color: '#e67700', run: () => timerTool() },
];
function renderTools() {
  const grid = $('toolsGrid');
  $('shelf').hidden = true;
  $('emptyShelf').hidden = true;
  grid.hidden = false;
  $('shelfTitle').replaceChildren('Tools');
  const list = presLib.list;
  if (!list && !presLib.loading) loadPresentations().then(() => { if (libKind() === '') renderTools(); });
  const files = (k) => (list ? list.filter((p) => !p.deleted && kindOf(p) === k).length : null);
  const make = canCreate();
  const tiles = TOOL_TILES.filter((t) => !t.kind || make || files(t.kind)).map((t) => {
    const K = t.kind ? FILE_KINDS[t.kind] : t;
    const n = t.kind ? files(t.kind) : null;
    const tile = el('button', { class: 'toolTile', type: 'button' },
      el('span', { class: 'toolIcon', 'aria-hidden': 'true' }, K.icon),
      el('span', { class: 'toolText' }, el('span', { class: 'toolName' }, K.name), el('span', { class: 'toolBlurb' }, K.blurb)),
      n != null ? el('span', { class: 'toolCount', title: plural(n, K.one || 'file') }, String(n)) : null);
    tile.style.setProperty('--tc', K.color);
    tile.addEventListener('click', () => {
      if (t.kind) { setSection('tools', t.kind); window.scrollTo(0, 0); }
      else if (t.href) location.href = t.href;
      else if (t.run) t.run();
    });
    return tile;
  });
  grid.replaceChildren(el('div', { class: 'toolsGroup' }, ...tiles.slice(0, 4)), el('div', { class: 'toolsGroup small' }, ...tiles.slice(4)));
  if (!make) grid.append(el('p', { class: 'hint' }, 'Files others shared with you are in each tool.'));
}
// a small countdown and stopwatch, on top of the library
function timerTool() {
  const T = timerTool.s || (timerTool.s = { mode: 'timer', left: 5 * 60e3, set: 5 * 60e3, run: false, at: 0, sw: 0, laps: [] });
  modal('Timer', (b, close) => {
    const face = el('div', { class: 'timerFace' });
    const laps = el('ol', { class: 'timerLaps' });
    const tabs = choiceRow([['timer', 'Countdown'], ['sw', 'Stopwatch'], ['focus', 'Focus 25/5']], T.mode, (v) => {
      T.mode = v; T.run = false;
      if (v === 'focus') { T.set = T.left = 25 * 60e3; T.phase = 'work'; }
      else if (v === 'timer') T.left = T.set = T.set || 5 * 60e3;
      draw(); paintBtns();
    });
    const fmt = (ms, cs) => {
      ms = Math.max(0, ms);
      const h = Math.floor(ms / 3600e3), m = Math.floor(ms / 60e3) % 60, s = Math.floor(ms / 1000) % 60, c = Math.floor(ms / 10) % 100;
      return (h ? h + ':' + String(m).padStart(2, '0') : String(m).padStart(2, '0')) + ':' + String(s).padStart(2, '0') + (cs ? '.' + String(c).padStart(2, '0') : '');
    };
    const elapsed = () => T.sw + (T.run ? performance.now() - T.at : 0);
    const remaining = () => T.left - (T.run ? performance.now() - T.at : 0);
    const presets = el('div', { class: 'row timerPresets' }, ...[1, 3, 5, 10, 15, 30, 60].map((m) => button(m < 60 ? m + ' min' : '1 h', () => { T.run = false; T.set = T.left = m * 60e3; draw(); paintBtns(); }, 'small')));
    const startB = button('Start', () => {
      if (T.run) { if (T.mode === 'sw') T.sw = elapsed(); else T.left = remaining(); T.run = false; }
      else { if (T.mode !== 'sw' && T.left <= 0) T.left = T.set; T.at = performance.now(); T.run = true; ring.unlock(); }
      paintBtns(); tick();
    }, 'primary');
    const resetB = button('Reset', () => { T.run = false; T.sw = 0; T.laps = []; T.left = T.set; if (T.mode === 'focus') { T.phase = 'work'; T.left = T.set = 25 * 60e3; } draw(); paintBtns(); });
    const lapB = button('Lap', () => { T.laps.unshift(elapsed()); draw(); });
    const paintBtns = () => {
      startB.textContent = T.run ? 'Pause' : 'Start';
      lapB.hidden = T.mode !== 'sw';
      presets.hidden = T.mode !== 'timer';
    };
    const draw = () => {
      if (T.mode === 'sw') face.textContent = fmt(elapsed(), true);
      else face.textContent = fmt(Math.ceil(remaining() / 1000) * 1000);
      face.classList.toggle('rest', T.mode === 'focus' && T.phase === 'rest');
      laps.replaceChildren(...(T.mode === 'sw' ? T.laps.map((l, i) => el('li', {}, 'Lap ' + (T.laps.length - i) + ' · ' + fmt(l - (T.laps[i + 1] || 0), true) + ' · ' + fmt(l, true))) : []));
      if (T.mode === 'focus') laps.replaceChildren(el('li', {}, T.phase === 'rest' ? 'A break: 5 minutes' : 'Focus: 25 minutes'));
    };
    // a beep when the time is up (the sound is allowed after the tap on Start)
    const ring = {
      ctx: null,
      unlock() { try { this.ctx = this.ctx || new (window.AudioContext || window.webkitAudioContext)(); this.ctx.resume(); } catch (e) { /* */ } },
      play() {
        if (!this.ctx) return;
        for (let i = 0; i < 3; i++) {
          const o = this.ctx.createOscillator(), g = this.ctx.createGain(), t0 = this.ctx.currentTime + i * 0.35;
          o.frequency.value = 880; g.gain.setValueAtTime(0.0001, t0); g.gain.exponentialRampToValueAtTime(0.3, t0 + 0.02); g.gain.exponentialRampToValueAtTime(0.0001, t0 + 0.25);
          o.connect(g).connect(this.ctx.destination); o.start(t0); o.stop(t0 + 0.3);
        }
      },
    };
    let raf = 0;
    const tick = () => {
      cancelAnimationFrame(raf);
      if (!face.isConnected) return;
      if (T.run && T.mode !== 'sw' && remaining() <= 0) {
        T.run = false; T.left = 0; ring.play();
        if (navigator.vibrate) navigator.vibrate([200, 100, 200]);
        if (T.mode === 'focus') { T.phase = T.phase === 'rest' ? 'work' : 'rest'; T.left = T.set = (T.phase === 'rest' ? 5 : 25) * 60e3; toast(T.phase === 'rest' ? 'Time for a break' : 'Back to work'); }
        else toast('Time is up');
        paintBtns();
      }
      draw();
      if (T.run) raf = requestAnimationFrame(tick);
    };
    b.append(tabs, face, presets, laps, buttonsRow(resetB, lapB, startB, button('Close', () => close(null))));
    draw(); paintBtns(); tick();
  }, 'timerBox');
}
const allTags = (recs) => [...new Set(recs.flatMap((r) => r.nb.tags || []))].sort((a, b) => a.localeCompare(b));
function tagColor(t) {
  let h = 0;
  for (const c of t) h = (h * 31 + c.charCodeAt(0)) >>> 0;
  return ['#c9452f', '#e8b023', '#3d8a40', '#2f7d6b', '#2747b8', '#5a2f52', '#9141ac', '#865e3c', '#c98a86', '#56606b'][h % 10];
}
$('sortBy').addEventListener('change', (e) => { prefs.sortBy = e.target.value; savePrefs(); renderShelf(); });
$('tabNotes').addEventListener('click', () => { if (prefs.section !== 'tools' && prefs.folder) { prefs.folder = ''; } setSection('notes'); });
$('tabTools').addEventListener('click', () => setSection('tools', ''));

async function tagsDialog(rec) {
  const have = new Set(rec.nb.tags || []);
  const known = allTags(await dbAll());
  const input = el('input', { placeholder: 'A new tag (e.g. maths, homework)', 'aria-label': 'New tag' });
  const r = await modal('Tags of “' + rec.nb.title + '”', (b, close) => b.append(
    el('div', { class: 'chips' }, ...known.map((t) => el('label', { class: 'chip' },
      el('input', { type: 'checkbox', checked: have.has(t), onchange: (e) => { if (e.target.checked) have.add(t); else have.delete(t); } }), t))),
    input,
    buttonsRow(button('Cancel', () => close(null)), button('Save', () => close('ok'), 'primary'))));
  if (r !== 'ok') return;
  for (const t of input.value.split(',').map((x) => x.trim().replace(/^#/, '')).filter(Boolean)) have.add(t.slice(0, 30));
  rec.nb.tags = [...have].sort((a, b) => a.localeCompare(b));
  await touchRecord(rec);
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
      el('span', { class: 'meta' }, plural(pageCount(r), 'page'), r.dirty ? el('span', { class: 'unsynced' }, ' · not uploaded yet') : null, r.stub ? el('span', { class: 'cloudOnly', title: 'Cloud only: opens from the Pi' }, ' · ☁︎') : null),
      menu));
  card.insertBefore(el('div', { class: 'cardTitle' }, nb.title || 'Notebook'), card.children[2]);
  if ((nb.tags || []).length) card.append(el('div', { class: 'cardTags' }, ...nb.tags.map((t) => el('span', { style: { borderLeft: '3px solid ' + tagColor(t) } }, t))));
  const star = button(nb.star ? '★' : '☆', async (e) => { e.stopPropagation(); nb.star = !nb.star; await touchRecord(r); renderShelf(); }, 'star', { title: nb.star ? 'Unstar' : 'Star', 'aria-label': 'Star' });
  if (!nb.star) star.style.opacity = '0.55';
  card.querySelector('.book').append(star);
  card.addEventListener('click', () => openNotebook(r.id));
  card.addEventListener('keydown', (e) => { if (e.key === 'Enter') openNotebook(r.id); });
  // with a mouse: onto a folder (on the Notebooks page, or in the side list)
  card.draggable = true;
  card.addEventListener('dragstart', (e) => { e.dataTransfer.setData('text/pinotes-nb', r.id); e.dataTransfer.effectAllowed = 'move'; });
  return card;
}
$('search').addEventListener('input', () => renderShelf());

// ---- presentations: the slide decks on the Pi (they open in their own page, slides.html) ------------
const presLib = { list: null, error: null, thumbs: new Map(), loading: null, showDeleted: false };
const PRES_ACCEPT = '.pptx,.potx,.ppsx,.pdf,.txt,.md,application/vnd.openxmlformats-officedocument.presentationml.presentation,application/pdf';
async function loadPresentations(force) {
  if (presLib.loading && !force) return presLib.loading;
  presLib.loading = (async () => {
    try {
      const r = await api('GET', 'api/pres');
      presLib.list = r.presentations || [];
      presLib.error = null;
    } catch (e) {
      presLib.error = e.auth ? 'The key was refused.' : 'Presentations live on the Pi: they need a connection.';
      if (!presLib.list) presLib.list = [];
    }
    presLib.loading = null;
    return presLib.list;
  })();
  return presLib.loading;
}
const openPresentation = (id, extra) => {
  const p = (presLib.list || []).find((x) => x.id === id);
  location.href = FILE_KINDS[kindOf(p)].page + id + (extra || '');
};
// a slide picture for the card (fetched with the key, kept for the session)
function presThumb(p, box) {
  const key = p.id + ':' + p.updated;
  const have = presLib.thumbs.get(key);
  const put = (url) => box.append(el('img', { src: url, alt: '', loading: 'lazy' }));
  if (have) { put(have); return; }
  if (!p.thumb) return;
  fetch('api/pres/' + p.id + '/thumb', { headers: { Authorization: 'Bearer ' + getKey() }, cache: 'no-store' })
    .then((r) => (r.ok ? r.blob() : null)).then((b) => { if (!b) return; const u = URL.createObjectURL(b); presLib.thumbs.set(key, u); put(u); }).catch(() => {});
}
function presCard(p) {
  const menu = button('⋯', (e) => { e.stopPropagation(); presMenu(p); }, 'more', { 'aria-label': 'Presentation options' });
  const pic = el('div', { class: 'book slideBook' + (p.deleted ? ' gone' : '') });
  presThumb(p, pic);
  const pk = kindOf(p);
  if (!p.thumb) pic.append(el('span', { class: 'slideBookEmpty', style: { color: FILE_KINDS[pk].color } }, FILE_KINDS[pk].icon));
  if (pk === 'sheet' || pk === 'doc') pic.classList.add(pk + 'Book');
  if (p.kind === 'design' && p.size) { pic.classList.add('designBook'); pic.style.aspectRatio = p.size[0] + ' / ' + p.size[1]; if (p.size[1] > p.size[0]) pic.classList.add('tall'); }
  const shared = p.edit || p.view;
  const when = p.updated ? new Date(p.updated * (p.updated < 1e12 ? 1000 : 1)).toLocaleDateString() : '';
  // who is in it now, whose it is, and what this key may do with it
  if (p.live && p.live.length) pic.append(el('span', { class: 'liveDots', title: p.live.map((u) => u.name).join(', ') + ' in it now' }, ...p.live.slice(0, 5).map((u) => avatar(u, 'small'))));
  const tags = [];
  if (p.owner && p.owner !== myId()) tags.push(el('span', { class: 'roleTag' }, 'by ' + (p.ownerName || 'someone')));
  if (p.role === 'view') tags.push(el('span', { class: 'roleTag look' }, 'can look'));
  else if (p.role === 'edit' && p.owner !== myId()) tags.push(el('span', { class: 'roleTag' }, 'can edit'));
  if (p.members && (p.role === 'owner')) tags.push(el('span', { class: 'roleTag', title: 'People you added' }, '👥︎ ' + p.members));
  const card = el('div', { class: 'card presCard', role: 'button', tabindex: '0', 'aria-label': p.title || 'Presentation' },
    pic,
    el('div', { class: 'cardTitle' }, p.title || 'Untitled presentation'),
    tags.length ? el('div', { class: 'roleTags' }, ...tags) : null,
    el('div', { class: 'cardMeta' },
      el('span', { class: 'meta' }, (pk === 'sheet' || pk === 'doc' ? when : (p.slides || 0) + (pk === 'design' ? (p.slides === 1 ? ' page' : ' pages') : (p.slides === 1 ? ' slide' : ' slides')) + (when ? ' · ' + when : '')), shared ? el('span', { class: 'sharedMark', title: p.edit ? 'Anyone with the link can edit' : 'Anyone with the link can look' }, p.edit ? ' · shared' : ' · shared to look') : null),
      menu));
  const go = () => { if (p.deleted) presMenu(p); else openPresentation(p.id); };
  card.addEventListener('click', go);
  card.addEventListener('keydown', (e) => { if (e.key === 'Enter') go(); });
  return card;
}
async function renderPresentations() {
  const shelf = $('shelf');
  const q = $('search').value.trim().toLowerCase();
  const kind = libKind(), K = FILE_KINDS[kind];
  const word = K.name.toLowerCase();
  $('toolsGrid').hidden = true;
  shelf.hidden = false;
  $('shelfTitle').replaceChildren(button('‹ Tools', () => setSection('tools', ''), 'crumb'), el('span', { class: 'crumbSep' }, '/'), presLib.showDeleted ? 'Deleted ' + word : K.name);
  if (!presLib.list) { shelf.replaceChildren(el('p', { class: 'empty' }, 'Looking on the Pi…')); await loadPresentations(); }
  if (libKind() !== kind) return;
  const all = (presLib.list || []).filter((p) => kindOf(p) === kind);
  const sortBy = prefs.sortBy || 'updated';
  const recs = all.filter((p) => !!p.deleted === presLib.showDeleted && (!q || (p.title || '').toLowerCase().includes(q)))
    .sort((a, b) => (sortBy === 'title' ? (a.title || '').localeCompare(b.title || '') : sortBy === 'created' ? (b.created || 0) - (a.created || 0) : (b.updated || 0) - (a.updated || 0)));
  // someone else's presentations they were added to: after their own, under their own heading
  const theirs = recs.filter((p) => !isAdmin() && p.role && p.role !== 'owner');
  const own = recs.filter((p) => !theirs.includes(p));
  shelf.replaceChildren(...own.map(presCard), ...(theirs.length ? [el('h3', { class: 'shelfSub' }, 'Shared with you'), ...theirs.map(presCard)] : []));
  const gone = all.filter((p) => p.deleted).length;
  const e = $('emptyShelf');
  e.hidden = recs.length > 0;
  e.replaceChildren(presLib.error ? presLib.error : presLib.showDeleted ? 'Nothing deleted.' : q ? 'Nothing has that name.' : 'No ' + word + ' yet. Make one with ',
    ...(presLib.error || presLib.showDeleted || q ? [] : [el('b', {}, K.make), '.']));
  const foot = el('div', { class: 'presFoot' });
  if (gone || presLib.showDeleted) foot.append(button(presLib.showDeleted ? '‹ Back to ' + word : 'Deleted ' + word + ' (' + gone + ')', () => { presLib.showDeleted = !presLib.showDeleted; renderShelf(); }, 'flat'));
  shelf.after(foot);
  for (const old of [...document.querySelectorAll('.presFoot')]) if (old !== foot) old.remove();
}
async function presMenu(p) {
  const own = !p.role || p.role === 'owner', ed = own || p.role === 'edit';
  const items = p.deleted
    ? [button('Bring it back', () => close2('restore'), 'primary'), button('Delete forever…', () => close2('forever'), 'danger')]
    : [button('Open', () => close2('open')), kindOf(p) === 'pres' || kindOf(p) === 'design' ? button(p.kind === 'design' ? 'Play' : 'Present', () => close2('present')) : null,
      own ? button('People…', () => close2('people')) : null, own ? button('Share link…', () => close2('share')) : null,
      ed ? button('Rename', () => close2('rename')) : null, canCreate() ? button(own ? 'Make a copy' : 'Save a copy as mine', () => close2('copy')) : null,
      kindOf(p) === 'pres' ? button('Download as PowerPoint', () => close2('pptx')) : null,
      own ? button('Delete…', () => close2('delete'), 'danger') : null];
  let close2 = () => {};
  const r = await modal(p.title || 'Presentation', (b, close) => { close2 = close; b.append(el('div', { class: 'list' }, ...items)); });
  try {
    if (r === 'open') openPresentation(p.id);
    else if (r === 'present') openPresentation(p.id, ':present');
    else if (r === 'share') openPresentation(p.id, ':share');
    else if (r === 'people') await membersDialog(p);
    else if (r === 'pptx') openPresentation(p.id, ':pptx');
    else if (r === 'rename') {
      const input = el('input', { value: p.title || '', 'aria-label': 'Title', maxlength: '200' });
      const ok = await modal('Rename', (b, close) => b.append(input, buttonsRow(button('Cancel', () => close(null)), button('Rename', () => close('ok'), 'primary'))));
      if (ok === 'ok' && input.value.trim()) { await api('PATCH', 'api/pres/' + p.id, { title: input.value.trim() }); }
    } else if (r === 'copy') {
      await api('POST', 'api/pres', { title: (p.title || 'Presentation') + ' (copy)', copy: p.id });
      toast(p.role && p.role !== 'owner' ? 'Saved: the copy is yours, as it is now' : 'Copied');
    } else if (r === 'delete') {
      if (!(await confirmBox('Delete “' + (p.title || 'Presentation') + '”?', 'Its share links stop working. It stays in the deleted presentations, from where it can come back.', 'Delete', true))) return;
      await api('DELETE', 'api/pres/' + p.id);
    } else if (r === 'restore') {
      await api('POST', 'api/pres/' + p.id + '/restore');
      toast('“' + (p.title || 'Presentation') + '” is back (its share links were turned off)');
    } else if (r === 'forever') {
      if (!(await confirmBox('Delete forever?', '“' + (p.title || 'Presentation') + '” and its pictures go for good. This can’t be undone.', 'Delete forever', true))) return;
      await api('DELETE', 'api/pres/' + p.id + '?forever=1');
    } else return;
  } catch (e) { toast('That didn’t work: ' + e.message); }
  await loadPresentations(true);
  renderShelf();
}
// a new design: first its size
const DESIGN_SIZES_LIB = [['Instagram post', 1080, 1080], ['Instagram portrait', 1080, 1350], ['Story or reel', 1080, 1920], ['Video (1080p)', 1920, 1080], ['YouTube thumbnail', 1280, 720],
  ['Facebook post', 1200, 630], ['X post', 1600, 900], ['Pinterest pin', 1000, 1500], ['Presentation', 1920, 1080], ['Poster (A3)', 1123, 1587], ['A4 portrait', 794, 1123], ['Flyer (A5)', 559, 794],
  ['Business card', 1050, 600], ['Logo', 500, 500], ['Invitation', 1500, 2100], ['Web banner', 1200, 300]];
async function newDesignFromLibrary(file) {
  let size = null, name = 'design';
  if (file && /^image\//.test(file.type)) {
    try { const b = await createImageBitmap(file); const k = Math.min(1, 2400 / Math.max(b.width, b.height)); size = [Math.max(50, Math.round(b.width * k)), Math.max(50, Math.round(b.height * k))]; b.close && b.close(); } catch (e) { /* the picker below */ }
  }
  if (!size) {
    const grid = el('div', { class: 'list designSizes' });
    const r = await modal(file ? 'What size?' : 'New design', (b, close) => {
      for (const [n, w, h] of DESIGN_SIZES_LIB) {
        const k = 28 / Math.max(w, h);
        grid.append(button([el('i', { class: 'szBox', style: { width: Math.max(5, w * k) + 'px', height: Math.max(5, h * k) + 'px' } }), el('span', {}, n), el('small', {}, w + ' × ' + h)], () => close([n, w, h])));
      }
      b.append(grid, buttonsRow(button('Cancel', () => close(null))));
    });
    if (!r) return;
    name = r[0].toLowerCase(); size = [r[1], r[2]];
  }
  try {
    const title = file ? file.name.replace(/\.[^.]+$/, '') : 'Untitled ' + name;
    const r = await api('POST', 'api/pres', { title, kind: 'design', size });
    if (file) await handoffPut(r.id, file);
    location.href = '/design#' + r.id;
  } catch (e) { toast(e.auth ? 'The key was refused' : 'A new design needs a connection to the Pi'); }
}
async function newPresentationFromLibrary(file) {
  try {
    const title = file ? file.name.replace(/\.[^.]+$/, '') : 'Untitled presentation';
    const r = await api('POST', 'api/pres', { title });
    if (file) await handoffPut(r.id, file);
    openPresentation(r.id);
  } catch (e) { toast(e.auth ? 'The key was refused' : 'A new presentation needs a connection to the Pi'); }
}
const SHEET_ACCEPT = '.xlsx,.csv,.tsv,.txt,application/vnd.openxmlformats-officedocument.spreadsheetml.sheet,text/csv';
const DOC_ACCEPT = '.docx,.txt,.md,.html,.htm,application/vnd.openxmlformats-officedocument.wordprocessingml.document,text/plain,text/markdown,text/html';
// a new sheet or document (from a file: the page reads it when it opens)
async function newFileFromLibrary(kind, file) {
  try {
    const title = file ? file.name.replace(/\.[^.]+$/, '') : kind === 'sheet' ? 'Untitled sheet' : 'Untitled document';
    const r = await api('POST', 'api/pres', { title, kind });
    if (file) await handoffPut(r.id, file);
    location.href = FILE_KINDS[kind].page + r.id;
  } catch (e) { toast(e.auth ? 'The key was refused' : 'A new ' + FILE_KINDS[kind].one + ' needs a connection to the Pi'); }
}
// a file picked here is handed to the presentation's page through this browser's storage
function handoffPut(pid, file) {
  return new Promise((resolve, reject) => {
    const rq = indexedDB.open('pinotes-handoff', 1);
    rq.onupgradeneeded = () => rq.result.createObjectStore('files');
    rq.onerror = () => reject(rq.error);
    rq.onsuccess = () => {
      const tx = rq.result.transaction('files', 'readwrite');
      tx.objectStore('files').put({ name: file.name, type: file.type, blob: file, at: Date.now() }, pid);
      tx.oncomplete = () => { rq.result.close(); resolve(); };
      tx.onerror = () => reject(tx.error);
    };
  });
}

function templatePreview(t, paper) {
  const c = el('canvas', { width: 54, height: 70 });
  drawBackground(c.getContext('2d'), t, paper, 54 / W, H);
  return c;
}

const NOTEBOOK_PRESETS = [
  { name: 'Lecture notes', template: 'cornell', paper: 'ivory', size: 'a4', cover: CLOTHS.Cobalt },
  { name: 'Ruled notebook', template: 'ruled', paper: 'ivory', size: 'a4', cover: CLOTHS.Navy },
  { name: 'Maths', template: 'grid_small', paper: 'white', size: 'a4', cover: CLOTHS.Jade },
  { name: 'Graphs', template: 'graph', paper: 'white', size: 'a4', cover: CLOTHS.Moss },
  { name: 'Journal', template: 'dotted', paper: 'ivory', size: 'a5', cover: CLOTHS.Rose },
  { name: 'Planner', template: 'week', paper: 'ivory', size: 'a4', cover: CLOTHS.Mustard },
  { name: 'To-do list', template: 'todo', paper: 'white', size: 'a5', cover: CLOTHS.Tomato },
  { name: 'Music', template: 'music', paper: 'ivory', size: 'a4', cover: CLOTHS.Plum },
  { name: 'Sketchbook', template: 'blank', paper: 'white', size: 'a4', cover: CLOTHS.Oat },
  { name: 'Storyboard', template: 'storyboard', paper: 'white', size: 'a4land', cover: CLOTHS.Slate },
  { name: 'Handwriting', template: 'handwriting', paper: 'white', size: 'a4', cover: CLOTHS.Tomato },
  { name: 'Engineering', template: 'engineering', paper: 'white', size: 'letter', cover: CLOTHS.Moss },
  { name: 'Legal pad', template: 'ruled', paper: 'yellow', size: 'legal', cover: CLOTHS.Mustard },
  { name: 'Index cards', template: 'ruled_narrow', paper: 'white', size: 'index', cover: CLOTHS.Oxblood },
  { name: 'Whiteboard', template: 'blank', paper: 'white', size: 'wide', cover: CLOTHS.Slate },
  { name: 'Chalkboard', template: 'blank', paper: 'chalkboard', size: 'wide', cover: CLOTHS.Moss },
  { name: 'Isometric', template: 'iso', paper: 'white', size: 'a4', cover: CLOTHS.Navy },
  { name: 'Calligraphy', template: 'calligraphy', paper: 'ivory', size: 'a4land', cover: CLOTHS.Oxblood },
];
$('newNotebook').addEventListener('click', async () => {
  const lk = libKind();
  if (lk === 'design') { newDesignFromLibrary(); return; }
  if (lk === 'pres') { newPresentationFromLibrary(); return; }
  if (lk === 'sheet' || lk === 'doc') { newFileFromLibrary(lk); return; }
  let cfg = Object.assign({}, NOTEBOOK_PRESETS[1]);
  let folder = folderById(prefs.folder) ? prefs.folder : '';
  const title = el('input', { value: 'Notebook ' + new Date().toLocaleDateString(), 'aria-label': 'Title' });
  let tWrap = el('div', {});
  const paperSel = paperSelect(cfg.paper, (v) => { cfg.paper = v; tWrap.replaceChildren(templateGrid(cfg.template, (x) => { cfg.template = x; }, cfg.paper)); });
  const sizeSel = sizeSelect(cfg.size, (v) => { cfg.size = v; });
  const coverRow = el('div', { class: 'row' });
  const paintCovers = () => {
    coverRow.replaceChildren(...Object.entries(CLOTHS).map(([name, c]) => button(el('span', { class: 'cover', title: name, style: { backgroundColor: c, position: 'relative', display: 'block', width: '100%', height: '100%' } }),
      () => { cfg.cover = c; paintCovers(); }, 'clothBtn' + (cfg.cover === c ? ' active' : ''))));
  };
  const presets = el('div', { class: 'presets' });
  const paintAll = () => {
    tWrap.replaceChildren(templateGrid(cfg.template, (x) => { cfg.template = x; }, cfg.paper));
    paperSel.value = cfg.paper; sizeSel.value = cfg.size; paintCovers();
  };
  NOTEBOOK_PRESETS.forEach((pr) => {
    const c = el('canvas', { width: 66, height: Math.round(66 * Math.min(1.5, SIZES[pr.size].r)) });
    drawBackground(c.getContext('2d'), pr.template, pr.paper, 66 / W, W * SIZES[pr.size].r);
    c.style.height = Math.round(86 * Math.min(1.5, SIZES[pr.size].r) / 1.414) + 'px';
    c.style.borderLeft = '5px solid ' + pr.cover;
    const b = button('', () => {
      for (const x of presets.children) x.classList.remove('active');
      b.classList.add('active');
      cfg = Object.assign({}, pr);
      if (/^Notebook /.test(title.value) || NOTEBOOK_PRESETS.some((x) => x.name === title.value)) title.value = pr.name;
      paintAll();
    }, pr.name === cfg.name ? 'active' : '');
    b.append(c, pr.name);
    presets.append(b);
  });
  paintAll();
  const folderSel = el('select', { onchange: (e) => { folder = e.target.value; } }, el('option', { value: '' }, 'No folder'),
    ...folders.list.map((f) => el('option', { value: f.id, selected: f.id === folder }, f.name)));
  const r = await modal('New notebook', (b, close) => b.append(el('label', {}, 'Title', title),
    el('label', {}, 'Start from', presets),
    el('details', {}, el('summary', { class: 'small' }, 'Paper, size and colour'),
      el('label', {}, 'Lines and patterns', tWrap),
      el('div', { class: 'row' }, el('label', {}, 'Paper colour', paperSel), el('label', {}, 'Size', sizeSel), el('label', {}, 'Folder', folderSel)),
      el('label', {}, 'Colour', coverRow)),
    buttonsRow(button('Cancel', () => close(null)), button('Create', () => close('ok'), 'primary'))), 'wide');
  if (r !== 'ok') return;
  const nb = newNotebook(title.value.trim() || cfg.name, cfg.template, cfg.paper, cfg.cover, cfg.size);
  if (folder) nb.folder = folder;
  await dbPut({ id: nb.id, nb, rev: 0, dirty: true, deleted: false, updated: nb.updated });
  scheduleSync();
  openNotebook(nb.id);
});

$('importBtn').addEventListener('click', async () => {
  const lk = libKind();
  if (lk === 'design') { const f = await pickFiles('image/*,' + PRES_ACCEPT, false); if (f.length) newDesignFromLibrary(f[0]); return; }
  if (lk === 'pres') { const f = await pickFiles(PRES_ACCEPT, false); if (f.length) newPresentationFromLibrary(f[0]); return; }
  if (lk === 'sheet') { const f = await pickFiles(SHEET_ACCEPT, false); if (f.length) newFileFromLibrary('sheet', f[0]); return; }
  if (lk === 'doc') { const f = await pickFiles(DOC_ACCEPT, false); if (f.length) newFileFromLibrary('doc', f[0]); return; }
  const picked = await pickFiles('image/*,application/pdf,.pinotes,application/json,' + OFFICE_ACCEPT, true);
  if (!picked.length) return;
  const backups = picked.filter((f) => /\.pinotes$/i.test(f.name) || f.type === 'application/json');
  for (const f of backups) {
    try { const nb = await importBackup(f); toast('“' + nb.title + '” is back'); } catch (e) { toast('Couldn’t read “' + f.name + '”: ' + e.message); }
  }
  const files = picked.filter((f) => !backups.includes(f));
  if (!files.length) { renderShelf(); return; }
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
      button('Rename', () => close('rename')), button('Move to folder…', () => close('move')), button('Tags…', () => close('tags')),
      button(rec.nb.star ? 'Unstar' : 'Star', () => close('star')), button('Cover…', () => close('cover')), button('Duplicate', () => close('dup')),
      button('Export as PDF', () => close('pdf')), button('Export pages as pictures', () => close('png')),
      button(isCloudOnly(rec.id) ? 'Keep on this device (offline)' : 'Cloud only (free space here)', () => close('offline')),
      button('Delete…', () => close('delete'), 'danger')),
    buttonsRow(button('Close', () => close(null)))));
  if (r === 'offline') { await setOffline(rec.id, isCloudOnly(rec.id)); toast(isCloudOnly(rec.id) ? 'Cloud only: it opens from the Pi' : 'Kept on this device: downloading what it needs'); renderShelf(); return; }
  if ((r === 'dup' || r === 'pdf' || r === 'png') && rec.stub) { const full = await fullRec(rec); if (!full) return; rec = full; }
  if (r === 'rename') {
    const t = el('input', { value: rec.nb.title });
    if (await modal('Rename', (b, close) => b.append(t, buttonsRow(button('Cancel', () => close(null)), button('Save', () => close('ok'), 'primary')))) === 'ok') {
      rec.nb.title = t.value.trim() || rec.nb.title; await touchRecord(rec);
    }
  } else if (r === 'move') {
    await moveToFolder(rec);
  } else if (r === 'tags') {
    await tagsDialog(rec);
  } else if (r === 'star') {
    rec.nb.star = !rec.nb.star; await touchRecord(rec);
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
  if (rec.stub) {                 // a cloud-only notebook: changed whole (never the stub sent)
    const full = await fullRec(rec);
    if (!full) return;
    delete rec.stub; Object.assign(rec, full);
  }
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
    el('p', {}, el('b', {}, 'Then: '), 'in Google Classroom open the file, tap Share (or ⋯ › Open in / Send a copy) and choose ', el('b', {}, 'Pi Notes'), '. The same works from Mail, Safari, Files and Photos.'),
    el('p', { class: 'small' }, 'It takes PDFs, pictures, Word documents (.docx), Excel workbooks (.xlsx), CSV and text files. Word and Excel come in as pages you can change: the text as text boxes, tables as tables. (If a Word or Excel file doesn’t show Pi Notes in its share sheet, turn on “Files” under Receive in the Shortcut’s details.)'),
    el('p', { class: 'small' }, 'Without the Shortcut: Share › Save to Files, then here: Import….'),
    buttonsRow(button('Done', () => close('ok'), 'primary'))));
}
$('settingsBtn').addEventListener('click', () => settings());
$('whoBtn').addEventListener('click', () => settings());

async function settings() {
  const finger = el('input', { type: 'checkbox', checked: !!fingerMayDraw() });
  let used = '';
  if (navigator.storage && navigator.storage.estimate) {
    try { const e = await navigator.storage.estimate(); used = 'Space used on this device: ' + (e.usage / 1048576).toFixed(1) + ' MB.'; } catch (e) { /* */ }
  }
  const r = await modal('Settings', (b, close) => b.append(
    account ? el('div', { class: 'acctRow' }, avatar(account), el('div', {}, el('b', {}, account.name), el('div', { class: 'small' },
      isAdmin() ? 'The main key: you decide who else can use Pi Notes and what they see.' : permsText(account.perms)))) : null,
    getKey() ? el('div', { class: 'list' }, button('Your name and colour…', () => close('me')), isAdmin() ? button('People and permissions…', () => close('people'), 'primary') : null) : null,
    el('label', { class: 'check' }, finger, 'Draw with a finger too (off: the Apple Pencil writes, fingers scroll)'),
    el('div', { class: 'list' }, button('Palm protection and your hand…', () => close('palm')), button('Keyboard, suggestions and numbers…', () => close('typing')),
      getKey() && canNotes() ? button('Offline notebooks…', () => close('offline')) : null),
    el('p', { class: 'small' }, 'Linked to the Pi: ' + (getKey() ? 'yes' : 'no') + '. Last sync: ' + (sync.lastOk ? new Date(sync.lastOk).toLocaleString() : 'not yet') + '. ' + used),
    el('p', { class: 'small' }, 'Add Pi Notes to the Home Screen (Safari: Share › Add to Home Screen): it opens like an app, works offline, and the iPad keeps its notes.'),
    el('div', { class: 'versionRow' }, el('span', {}, 'Version ', el('b', {}, versionLabel(APP_VERSION)), upd.ready ? el('span', { class: 'small' }, ' · a newer one is ready') : null),
      button(upd.ready ? 'Update now' : 'Check for updates', () => close('update'))),
    el('div', { class: 'list' }, button(getKey() ? 'Sign in with another key' : 'Enter the key', () => close('key')), getKey() ? button('Sign out on this device', () => close('forget'), 'danger') : null),
    buttonsRow(button('Done', () => close('ok'), 'primary'))));
  prefs.fingerDraw = finger.checked; savePrefs();
  if (r === 'key') show('keyView');
  if (r === 'me') await myNameDialog();
  if (r === 'palm') await palmDialog();
  if (r === 'typing' && window.typingDialog) await typingDialog();
  if (r === 'offline') await offlineDialog();
  if (r === 'people') await peopleDialog();
  if (r === 'forget') await signOut();
  if (r === 'update') await updateNow();
}
// palm protection: how, which hand, where the wrist is; or measured (write in the box, resting your hand)
async function palmDialog() {
  const P = prefs.palm;
  const info = el('p', { class: 'small' });
  const showInfo = () => {
    info.textContent = P.zone ? 'Measured for your hand: touches in that area next to the Pencil are ignored.'
      : 'From the hand and wrist above. Measuring it fits it to how you write.';
  };
  showInfo();
  const area = el('div', { class: 'calib' }, el('span', {}, 'Write a few words here with the Pencil, resting your hand as you do'));
  const cv = el('canvas', { class: 'calibInk' });
  area.append(cv);
  const counter = el('p', { class: 'small' });
  const marks = [];        // where the hand touched, from the Pencil's tip
  let lastPen = null, pending = [];
  const ink2 = () => cv.getContext('2d');
  const sizeCanvas = () => { const r = area.getBoundingClientRect(); cv.width = r.width; cv.height = r.height; };
  area.addEventListener('pointerdown', (e) => {
    e.preventDefault();
    const r = area.getBoundingClientRect();
    if (!cv.width) sizeCanvas();
    if (e.pointerType === 'pen' || e.pointerType === 'mouse') {
      lastPen = [e.clientX, e.clientY, performance.now()];
      for (const t of pending) if (lastPen[2] - t[2] < 1500) marks.push([t[0] - lastPen[0], t[1] - lastPen[1]]);
      pending = [];
      const c = ink2(); c.fillStyle = '#2747b8'; c.beginPath(); c.arc(e.clientX - r.left, e.clientY - r.top, 2, 0, 7); c.fill();
    } else {
      if (lastPen && performance.now() - lastPen[2] < 1500) marks.push([e.clientX - lastPen[0], e.clientY - lastPen[1]]);
      else pending.push([e.clientX, e.clientY, performance.now()]);
      const c = ink2(); c.fillStyle = 'rgba(224,27,36,.35)'; c.beginPath(); c.arc(e.clientX - r.left, e.clientY - r.top, 14, 0, 7); c.fill();
    }
    counter.textContent = marks.length ? 'Hand touches measured: ' + marks.length + (marks.length < 3 ? ' (a few more)' : ' ✓') : '';
  });
  area.addEventListener('pointermove', (e) => {
    if (!(e.buttons & 1) || e.pointerType === 'touch') return;
    const r = area.getBoundingClientRect();
    lastPen = [e.clientX, e.clientY, performance.now()];
    const c = ink2(); c.fillStyle = '#2747b8'; c.beginPath(); c.arc(e.clientX - r.left, e.clientY - r.top, 1.6, 0, 7); c.fill();
  });
  area.addEventListener('touchstart', (e) => e.preventDefault(), { passive: false });
  const r = await modal('Palm protection', (b, close) => b.append(
    el('p', {}, 'While you write with the Pencil, the hand on the screen is left alone: it doesn’t scroll, zoom or draw.'),
    el('h3', {}, 'Protection'),
    choiceRow([['on', 'On'], ['strict', 'Strict'], ['off', 'Off']], P.mode, (v) => { P.mode = v; }),
    el('p', { class: 'small' }, 'On: one finger still scrolls, away from your hand. Strict: while you use the Pencil, one finger does nothing; scroll and zoom with two fingers.'),
    el('h3', {}, 'You write with'),
    choiceRow([['right', 'Right hand'], ['left', 'Left hand']], P.hand, (v) => { P.hand = v; }),
    choiceRow([['below', 'Wrist below the line'], ['above', 'Wrist above the line (hooked)']], P.wrist, (v) => { P.wrist = v; }),
    el('h3', {}, 'Measure it'), area, counter, info,
    buttonsRow(P.zone ? button('Forget the measuring', () => close('reset')) : null,
      button('Done', () => close('ok'), 'primary'))));
  if (r === 'reset') P.zone = null;
  else if (marks.length >= 3) {
    // the area the hand touched, with room around it; the hand and wrist follow from where it was
    const xs = marks.map((m) => m[0]), ys = marks.map((m) => m[1]);
    const pad = 90;
    P.zone = [Math.min(...xs) - pad, Math.min(...ys) - pad, Math.max(...xs) + pad, Math.max(...ys) + pad];
    const mx = xs.reduce((a, b) => a + b, 0) / xs.length, my = ys.reduce((a, b) => a + b, 0) / ys.length;
    P.hand = mx < 0 ? 'left' : 'right'; P.wrist = my < 0 ? 'above' : 'below';
    toast('Measured: ' + (P.hand === 'left' ? 'left' : 'right') + ' hand, wrist ' + (P.wrist === 'above' ? 'above' : 'below') + ' the line');
  }
  savePrefs(); palmClass();
}
async function signOut() {
  if (!isAdmin()) {
    // someone else's device stays clean: their notebooks leave it (they are on the Pi)
    const dirty = (await dbAll().catch(() => [])).some((x) => x.dirty);
    if (dirty && !(await confirmBox('Sign out?', 'Some changes haven’t reached the Pi yet. Signing out now removes them from this device.', 'Sign out', true))) return;
    const name = 'pinotes-' + acctId();
    try { (await db()).close(); } catch (e) { /* */ }
    try { indexedDB.deleteDatabase(name); } catch (e) { /* */ }
    try { localStorage.removeItem(FOLDERS_STORE); } catch (e) { /* */ }
    setKey(''); setAccount(null);
    location.reload();
    return;
  }
  setKey(''); setAccount(null);
  sync.setState('nokey', 'Not linked to the Pi');
  presLib.list = null;
  renderShelf();
  toast('Signed out. Notes stay on this device.');
}

// ---- drawing pages -------------------------------------------------------------------------------

function drawBackground(ctx, template, paper, scale, pageH, view) {
  const w = W * scale, h = (pageH || H) * scale, u = scale;
  const vx0 = view ? view[0] * u - 60 * u : -Infinity, vx1 = view ? view[2] * u + 60 * u : Infinity;
  const vy0 = view ? view[1] * u - 60 * u : -Infinity, vy1 = view ? view[3] * u + 60 * u : Infinity;
  const near = (x, y) => x >= vx0 && x <= vx1 && y >= vy0 && y <= vy1;
  const dark = isDarkPaper(paper);
  ctx.fillStyle = PAPERS[paper] || '#fff';
  ctx.fillRect(0, 0, w, h);
  const line = dark ? 'rgba(255,255,255,0.16)' : 'rgba(60,90,160,0.22)';
  const strong = dark ? 'rgba(255,255,255,0.3)' : 'rgba(60,90,160,0.42)';
  const red = dark ? 'rgba(255,120,120,0.38)' : 'rgba(220,60,60,0.38)';
  const lw = Math.max(1, 1.4 * u);
  const hl = (y, c, wd) => { ctx.strokeStyle = c || line; ctx.lineWidth = wd || lw; ctx.beginPath(); ctx.moveTo(0, y); ctx.lineTo(w, y); ctx.stroke(); };
  const vl = (x, c, wd, y0, y1) => { ctx.strokeStyle = c || line; ctx.lineWidth = wd || lw; ctx.beginPath(); ctx.moveTo(x, y0 || 0); ctx.lineTo(x, y1 || h); ctx.stroke(); };
  const grid = (step, c) => { for (let y = step; y < h; y += step) hl(y, c); for (let x = step; x < w; x += step) vl(x, c); };
  const dots = (step, r) => { ctx.fillStyle = strong; for (let y = step; y < h; y += step) { if (y < vy0 || y > vy1) continue; for (let x = step; x < w; x += step) { if (!near(x, y)) continue; ctx.beginPath(); ctx.arc(x, y, r, 0, 7); ctx.fill(); } } };
  const label = (text, x, y, size) => { ctx.fillStyle = strong; ctx.font = (size * u) + 'px -apple-system, sans-serif'; ctx.textBaseline = 'top'; ctx.fillText(text, x, y); };
  const ruled = (step, top, margin) => { for (let y = top * u; y < h - 30 * u; y += step * u) hl(y); if (margin) vl(margin * u, red); };
  switch (template) {
    case 'ruled': ruled(44, 140, 110); break;
    case 'ruled_narrow': ruled(34, 120, 110); break;
    case 'ruled_wide': ruled(56, 150, 110); break;
    case 'seyes': {
      for (let y = 120 * u, i = 0; y < h - 20 * u; y += 11 * u, i++) hl(y, i % 4 === 0 ? strong : line, i % 4 === 0 ? lw : Math.max(0.6, 0.7 * u));
      for (let x = 160 * u; x < w; x += 44 * u) vl(x, line, Math.max(0.6, 0.7 * u));
      vl(160 * u, red); break;
    }
    case 'grid': grid(44 * u); break;
    case 'grid_small': grid(20 * u); break;
    case 'grid_large': grid(80 * u); break;
    case 'engineering': {
      const g = dark ? 'rgba(140,220,160,0.18)' : 'rgba(60,150,90,0.22)', G = dark ? 'rgba(140,220,160,0.38)' : 'rgba(60,150,90,0.45)';
      for (let y = 20 * u, i = 1; y < h; y += 20 * u, i++) hl(y, i % 5 ? g : G);
      for (let x = 20 * u, i = 1; x < w; x += 20 * u, i++) vl(x, i % 5 ? g : G);
      break;
    }
    case 'graph': {
      grid(25 * u);
      const cx = Math.round(w / 2 / (25 * u)) * 25 * u, cy = Math.round(h / 2 / (25 * u)) * 25 * u;
      hl(cy, strong, 2 * lw); vl(cx, strong, 2 * lw);
      break;
    }
    case 'dotted': dots(44 * u, Math.max(0.8, 2.2 * u)); break;
    case 'dotted_small': dots(22 * u, Math.max(0.6, 1.5 * u)); break;
    case 'iso': {
      ctx.fillStyle = strong;
      const sx = 40 * u, sy = sx * Math.sqrt(3) / 2;
      for (let y = sy, row = 0; y < h; y += sy, row++) for (let x = (row % 2 ? sx / 2 : 0) + sx / 2; x < w; x += sx) { if (!near(x, y)) continue; ctx.beginPath(); ctx.arc(x, y, Math.max(0.8, 2 * u), 0, 7); ctx.fill(); }
      break;
    }
    case 'hex': {
      ctx.strokeStyle = line; ctx.lineWidth = lw;
      const r = 30 * u, hx = r * Math.sqrt(3);
      for (let y = 0, row = 0; y < h + r; y += r * 1.5, row++) for (let x = row % 2 ? hx / 2 : 0; x < w + hx; x += hx) {
        if (!near(x, y)) continue;
        ctx.beginPath();
        for (let k = 0; k < 6; k++) { const a = Math.PI / 6 + k * Math.PI / 3; ctx[k ? 'lineTo' : 'moveTo'](x + r * Math.cos(a), y + r * Math.sin(a)); }
        ctx.closePath(); ctx.stroke();
      }
      break;
    }
    case 'cornell': ruled(44, 140); vl(300 * u, red, lw, 0, h - 300 * u); hl(h - 300 * u, red); break;
    case 'music': {
      for (let top = 120 * u; top + 60 * u < h - 40 * u; top += 150 * u) for (let k = 0; k < 5; k++) { ctx.strokeStyle = strong; ctx.lineWidth = lw; ctx.beginPath(); ctx.moveTo(60 * u, top + k * 15 * u); ctx.lineTo(w - 60 * u, top + k * 15 * u); ctx.stroke(); }
      break;
    }
    case 'handwriting': {
      for (let top = 110 * u; top + 90 * u < h - 30 * u; top += 130 * u) {
        hl(top, strong); ctx.setLineDash([8 * u, 8 * u]); hl(top + 45 * u, line); ctx.setLineDash([]); hl(top + 90 * u, strong);
      }
      break;
    }
    case 'calligraphy': {
      for (let top = 100 * u; top + 70 * u < h - 30 * u; top += 120 * u) { hl(top, line); hl(top + 25 * u, strong); hl(top + 50 * u, strong); hl(top + 75 * u, line); }
      ctx.strokeStyle = line; ctx.lineWidth = Math.max(0.6, 0.8 * u);
      for (let x = -h; x < w; x += 70 * u) { ctx.beginPath(); ctx.moveTo(x, h); ctx.lineTo(x + h * Math.tan(Math.PI / 180 * 35), 0); ctx.stroke(); }
      break;
    }
    case 'todo': {
      ruled(56, 150);
      ctx.strokeStyle = strong; ctx.lineWidth = lw;
      for (let y = 150 * u; y < h - 30 * u; y += 56 * u) ctx.strokeRect(40 * u, y - 38 * u, 26 * u, 26 * u);
      break;
    }
    case 'week': {
      const days = ['Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday', 'Sunday', 'Notes'];
      const top = 110 * u, cellH = (h - top - 30 * u) / 4;
      for (let i = 0; i < 8; i++) {
        const x = (i % 2) * w / 2, y = top + Math.floor(i / 2) * cellH;
        ctx.strokeStyle = strong; ctx.lineWidth = lw; ctx.strokeRect(x + 20 * u, y, w / 2 - 40 * u, cellH - 16 * u);
        label(days[i], x + 34 * u, y + 12 * u, 22);
      }
      break;
    }
    case 'day': {
      const top = 120 * u, step = (h - top - 40 * u) / 16;
      for (let i = 0; i <= 16; i++) { hl(top + i * step, i % 2 ? line : strong); if (i < 16) label(String(7 + i).padStart(2, '0') + ':00', 30 * u, top + i * step + 8 * u, 20); }
      vl(130 * u, red, lw, top, h - 40 * u);
      break;
    }
    case 'month': {
      const top = 140 * u, cw = (w - 40 * u) / 7, ch = (h - top - 40 * u) / 6;
      ['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun'].forEach((d, i) => label(d, 20 * u + i * cw + 8 * u, top - 34 * u, 20));
      ctx.strokeStyle = strong; ctx.lineWidth = lw;
      for (let r = 0; r < 6; r++) for (let c = 0; c < 7; c++) ctx.strokeRect(20 * u + c * cw, top + r * ch, cw, ch);
      break;
    }
    case 'storyboard': {
      const cols = 2, rows = 3, top = 80 * u, fw = (w - 120 * u) / cols, fh = (h - top - 60 * u) / rows;
      ctx.strokeStyle = strong; ctx.lineWidth = 2 * lw;
      for (let r = 0; r < rows; r++) for (let c = 0; c < cols; c++) {
        const x = 40 * u + c * (fw + 40 * u), y = top + r * fh;
        ctx.strokeRect(x, y, fw, fh * 0.62);
        for (let k = 1; k <= 3; k++) hl(0, 'transparent');
        ctx.lineWidth = lw; for (let k = 0; k < 3; k++) { ctx.beginPath(); ctx.moveTo(x, y + fh * 0.62 + (18 + k * 26) * u); ctx.lineTo(x + fw, y + fh * 0.62 + (18 + k * 26) * u); ctx.stroke(); }
        ctx.lineWidth = 2 * lw;
      }
      break;
    }
    default: break;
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

// ---- text boxes: { id, x, y, w, v, s (size), c, f (font), b, i, u, al, bg, bd, ... } and r: the words that
// look different, as runs [{ t: 'text', b, i, u, st, c, s, f, hl (marker behind), va ('sup'|'sub') }] that
// together are v (a run without a property has the box's). No r: the whole box looks one way.

const RUN_KEYS = ['b', 'i', 'u', 'st', 'c', 's', 'f', 'hl', 'va'];
function runsOf(t) {
  const v = String(t.v == null ? '' : t.v);
  if (Array.isArray(t.r) && t.r.map((r) => r.t).join('') === v) return t.r;
  return [{ t: v }];
}
const normV = (x) => (x == null || x === '' || x === false ? null : x);
const lookKey = (r) => RUN_KEYS.map((k) => (r[k] == null ? '' : String(r[k]))).join('|');
// runs tidied: empty ones gone, neighbours that look the same joined; t.r only when something differs
function setRuns(t, runs) {
  const out = [];
  for (const r of runs) {
    if (!r.t) continue;
    const c = {};
    for (const k of RUN_KEYS) if (r[k] !== undefined && normV(r[k]) !== normV(t[k])) c[k] = normV(r[k]) === null ? false : r[k];
    const last = out[out.length - 1];
    if (last && lookKey(last) === lookKey(c)) last.t += r.t;
    else out.push(Object.assign({ t: r.t }, c));
  }
  t.v = out.map((r) => r.t).join('');
  if (out.some((r) => Object.keys(r).length > 1)) t.r = out; else delete t.r;
}
// the runs cut at a and b (text offsets): [before, inside, after]
function cutRuns(runs, a, b) {
  const pre = [], mid = [], post = [];
  let o = 0;
  for (const r of runs) {
    const e = o + r.t.length;
    const piece = (x, y) => Object.assign({}, r, { t: r.t.slice(x - o, y - o) });
    if (e <= a) pre.push(r);
    else if (o >= b) post.push(r);
    else {
      if (o < a) pre.push(piece(o, a));
      mid.push(piece(Math.max(o, a), Math.min(e, b)));
      if (e > b) post.push(piece(b, e));
    }
    o = e;
  }
  return [pre, mid, post];
}
// how a run looks, all told (the box's look with the run's own on top)
function lookOf(t, r) {
  const l = { b: t.b, i: t.i, u: t.u, st: t.st, c: t.c, s: t.s, f: t.f, hl: t.hl || '', va: '' };
  if (r) for (const k of RUN_KEYS) if (r[k] != null) l[k] = r[k];
  return l;
}
// a format on the words from a to b (toggles: b, i, u, st; values: c, s, f, hl, va)
function formatRuns(t, a, b, patch) {
  const [pre, mid, post] = cutRuns(runsOf(t), a, b);
  for (const r of mid) for (const [k, v] of Object.entries(patch)) {
    if (!RUN_KEYS.includes(k)) continue;
    if (normV(v) === normV(t[k])) delete r[k]; else r[k] = normV(v) === null ? false : v;
  }
  setRuns(t, pre.concat(mid, post));
}
// a whole-box format wins over the words' own
function clearRunKeys(t, keys) {
  if (!t.r) return;
  setRuns(t, t.r.map((r) => { const c = Object.assign({}, r); for (const k of keys) delete c[k]; return c; }));
}
const runSize = (l) => (l.va ? l.s * 0.7 : l.s);
function fontOf(l, scale) {
  return (l.i ? 'italic ' : '') + (l.b ? '700 ' : '400 ') + (runSize(l) * scale) + 'px ' + (FONTS[l.f] || FONTS.sans).css;
}
const measureCtx = document.createElement('canvas').getContext('2d');
function textFont(t, scale) { return fontOf(lookOf(t), scale); }
// measured large (a small size is rounded to whole pixels, and then words land elsewhere once zoomed)
function measureRun(text, l) { measureCtx.font = fontOf(l, 16); return measureCtx.measureText(text).width / 16; }
// how far the font reaches above and below its baseline (per pixel of size), as the browser lays out a line:
// the box being written in and the drawn text then put each line's letters at the same height
const metricCache = new Map();
function fontMetrics(l) {
  const font = (l.i ? 'italic ' : '') + (l.b ? '700 ' : '400 ') + '100px ' + (FONTS[l.f] || FONTS.sans).css;
  const key = fontEpoch + font;
  let m = metricCache.get(key);
  if (!m) {
    measureCtx.font = font;
    const r = measureCtx.measureText('Hg');
    const a = r.fontBoundingBoxAscent, d = r.fontBoundingBoxDescent;
    m = a > 0 && d >= 0 ? { a: a / 100, d: d / 100 } : { a: 0.92, d: 0.24 };
    metricCache.set(key, m);
  }
  return m;
}
// a run's baseline above (−) or below (+) the line's: superscript and subscript
const vaShift = (l) => (l.va === 'sup' ? -l.s * 0.34 : l.va === 'sub' ? l.s * 0.2 : 0);

// the laid-out lines: [{ frags: [{ text, l (look), x, w, space }], w, top, h, big (largest size), end }]
const layoutCache = new WeakMap();
let fontEpoch = 0;            // a font arrived: text is measured again
function layoutText(t) {
  const key = JSON.stringify([fontEpoch, t.v, t.r, t.w, t.s, t.f, t.b, t.i, t.u, t.st, t.c, t.up, t.ls, t.lh, t.al]);
  const hit = layoutCache.get(t);
  if (hit && hit.key === key) return hit.lines;
  const box = lookOf(t);
  // the paragraphs, as pieces of runs
  const paras = [[]];
  for (const r of runsOf(t)) {
    const l = lookOf(t, r);
    r.t.split('\n').forEach((part, i) => { if (i) paras.push([]); if (part) paras[paras.length - 1].push({ text: part, l }); });
  }
  const lines = [];
  let n = 0;
  for (const pieces of paras) {
    if (t.up) for (const pc of pieces) pc.text = pc.text.toUpperCase();
    // a list: its marker in the box's look
    let mark = '';
    if (t.ls === 'bullet') mark = '•  ';
    else if (t.ls === 'number') mark = (++n) + '.  ';
    else if (t.ls === 'check') {
      const plain = pieces.map((pc) => pc.text).join('');
      const m = plain.match(/^\s*\[x\]\s*/i);
      if (m) { let k = m[0].length; for (const pc of pieces) { const d = Math.min(k, pc.text.length); pc.text = pc.text.slice(d); k -= d; } }
      mark = m ? '☑  ' : '☐  ';
    }
    if (mark) pieces.unshift({ text: mark, l: box });
    // words (that can span looks) and spaces
    const groups = [];
    for (const pc of pieces) for (const tok of pc.text.split(/( +)/)) {
      if (!tok) continue;
      const space = tok[0] === ' ';
      const frag = { text: tok, l: pc.l, w: measureRun(tok, pc.l), space };
      const g = groups[groups.length - 1];
      if (g && !space && !g.space) { g.frags.push(frag); g.w += frag.w; } else groups.push({ space, frags: [frag], w: frag.w });
    }
    let line = { frags: [], w: 0 };
    const push = () => { lines.push(line); line = { frags: [], w: 0 }; };
    const hasWords = () => line.frags.some((f) => !f.space);
    for (const g of groups) {
      if (!g.space && hasWords() && line.w + g.w > t.w) push();
      if (!g.space && g.w > t.w) {
        // a word longer than the box breaks, letter by letter
        for (const f of g.frags) for (const ch of f.text) {
          const w = measureRun(ch, f.l);
          if (line.w + w > t.w && line.frags.length) push();
          const last = line.frags[line.frags.length - 1];
          if (last && last.l === f.l && !last.space) { last.text += ch; last.w += w; } else line.frags.push({ text: ch, l: f.l, w, space: false });
          line.w += w;
        }
        continue;
      }
      if (g.space && !line.frags.length && lines.length && !lines[lines.length - 1].end) continue;   // spaces at a wrap
      for (const f of g.frags) line.frags.push(Object.assign({}, f));
      line.w += g.w;
    }
    line.end = true;
    lines.push(line);
  }
  // heights as the browser makes them while writing: each piece takes its line height (its size × the
  // spacing), centred on its letters; all stand on one baseline; the box's own font is always there
  const mult = t.lh || 1.3;
  let top = 0;
  for (const ln of lines) {
    while (ln.frags.length && ln.frags[ln.frags.length - 1].space && !ln.end) { ln.w -= ln.frags.pop().w; }
    let trail = 0;
    for (let i = ln.frags.length - 1; i >= 0 && ln.frags[i].space; i--) trail += ln.frags[i].w;
    ln.textW = ln.w - trail;
    ln.big = Math.max(t.s, ...ln.frags.map((f) => f.l.s));
    let up = 0, down = 0;
    for (const l of [box, ...ln.frags.map((f) => f.l)]) {
      const size = runSize(l), m = fontMetrics(l), half = (mult * size - (m.a + m.d) * size) / 2, sh = vaShift(l);
      up = Math.max(up, m.a * size + half - sh);
      down = Math.max(down, m.d * size + half + sh);
    }
    ln.h = up + down;
    ln.base = top + up;
    ln.top = top;
    top += ln.h;
  }
  lines.h = top;
  layoutCache.set(t, { key, lines });
  return lines;
}
// the plain lines (as text), for exports that only take text
function textLines(t) {
  const lines = layoutText(t).map((ln) => ln.frags.map((f) => f.text).join(''));
  return lines;
}
const lineH = (t) => t.s * (t.lh || 1.3);
const textHeight = (t) => Math.max(lineH(t), layoutText(t).h);
const TEXT_PAD = 6;
const padOf = (t) => (t && t.pd != null ? t.pd : TEXT_PAD);

function roundRect(ctx, x, y, w, h, r) {
  ctx.beginPath();
  if (ctx.roundRect && r) ctx.roundRect(x, y, w, h, r); else ctx.rect(x, y, w, h);
}
// where each piece of a line goes: x (page units), the top of its letters, its size
function placeLine(t, ln) {
  const extra = t.al === 'justify' && !ln.end ? (t.w - ln.textW) / Math.max(1, ln.frags.filter((f, i) => f.space && i < ln.frags.length - 1).reduce((a, f) => a + f.text.length, 0)) : 0;
  let x = t.al === 'center' ? t.x + (t.w - ln.textW) / 2 : t.al === 'right' ? t.x + t.w - ln.textW : t.x;
  return ln.frags.map((f, i) => {
    const size = runSize(f.l), m = fontMetrics(f.l);
    const base = t.y + ln.base + vaShift(f.l);
    const y = base - m.a * size;          // the top of its letters' box
    const w = f.w + (f.space && extra && i < ln.frags.length - 1 ? extra * f.text.length : 0);
    const out = { f, x, y, w, size, base, a: m.a, d: m.d };
    x += w;
    return out;
  });
}
function drawText(ctx, t, scale, dark) {
  ctx.save();
  if (t.op != null && t.op < 1) ctx.globalAlpha = t.op;
  const lines = layoutText(t);
  const pad = padOf(t);
  const h = Math.max(lineH(t), lines.h);
  if (t.bg || t.bd) {
    const x = (t.x - pad) * scale, y = (t.y - pad) * scale, w = (t.w + 2 * pad) * scale, hh = (h + 2 * pad) * scale;
    roundRect(ctx, x, y, w, hh, (t.rr || 0) * scale);
    if (t.bg) { ctx.fillStyle = t.bg; ctx.fill(); }
    if (t.bd) { ctx.strokeStyle = inkColor(t.bc || t.c, dark && !t.bg); ctx.lineWidth = Math.max(1, (t.bw || 1.5) * scale); ctx.stroke(); }
  }
  ctx.textBaseline = 'alphabetic';
  for (const ln of lines) {
    const placed = placeLine(t, ln);
    // markers behind the words first (as high as the letters' box, as the browser shows them)
    for (const p of placed) if (p.f.l.hl) { ctx.fillStyle = p.f.l.hl; ctx.fillRect(p.x * scale, p.y * scale, p.w * scale, (p.a + p.d) * p.size * scale); }
    for (const p of placed) {
      const l = p.f.l;
      const color = inkColor(l.c, dark && !t.bg && !l.hl);
      ctx.fillStyle = ctx.strokeStyle = color;
      ctx.font = fontOf(l, scale);
      if (!p.f.space) {
        // exactly as wide as laid out, at every zoom (fonts at different sizes are not quite in proportion)
        const want = p.f.w * scale, got = ctx.measureText(p.f.text).width;
        if (got > 0 && Math.abs(got - want) > 0.25) {
          ctx.save(); ctx.translate(p.x * scale, p.base * scale); ctx.scale(want / got, 1); ctx.fillText(p.f.text, 0, 0); ctx.restore();
        } else ctx.fillText(p.f.text, p.x * scale, p.base * scale);
      }
      if ((l.u || l.st) && (!p.f.space || placed.some((q) => q.x > p.x && !q.f.space))) {
        ctx.lineWidth = Math.max(1, p.size * 0.06 * scale);
        const uy = p.base + p.size * 0.11, sy = p.base - p.size * 0.28;
        if (l.u) { ctx.beginPath(); ctx.moveTo(p.x * scale, uy * scale); ctx.lineTo((p.x + p.w) * scale, uy * scale); ctx.stroke(); }
        if (l.st) { ctx.beginPath(); ctx.moveTo(p.x * scale, sy * scale); ctx.lineTo((p.x + p.w) * scale, sy * scale); ctx.stroke(); }
      }
    }
  }
  ctx.restore();
}

// view: only what is in this part of the page (page units: x0, y0, x1, y1) gets drawn
function renderPage(ctx, page, scale, skip, onAsset, view) {
  const dark = isDarkPaper(page.paper);
  const pageH = ph(page);
  const near = (x0, y0, x1, y1) => !view || (x1 >= view[0] && x0 <= view[2] && y1 >= view[1] && y0 <= view[3]);
  const seen = (s) => { if (!view) return true; const b = strokeBox(s); return !b || near(b[0], b[1], b[2], b[3]); };
  drawBackground(ctx, page.template, page.paper, scale, pageH, view);
  if (page.bg) {
    const img = assetImage(page.bg, onAsset);
    if (img) ctx.drawImage(img, 0, 0, W * scale, pageH * scale);
  }
  for (const im of page.images || []) {
    if (skip && skip.has(im)) continue;
    if (!near(im.x, im.y, im.x + (im.w || W), im.y + (im.h || pageH))) continue;
    if (im.tb) { drawTable(ctx, im, scale, dark); continue; }
    const img = assetImage(im.a, onAsset);
    if (img) drawPicture(ctx, img, im, scale);
    else { ctx.fillStyle = 'rgba(128,128,128,0.15)'; ctx.fillRect(im.x * scale, im.y * scale, im.w * scale, im.h * scale); }
  }
  // highlighter under the ink
  const under = (s) => s.t === 'hl' || s.hl;
  for (const s of page.strokes) if (under(s) && !(skip && skip.has(s)) && seen(s)) drawStroke(ctx, s, scale, dark);
  for (const s of page.strokes) if (!under(s) && !(skip && skip.has(s)) && seen(s)) drawStroke(ctx, s, scale, dark);
  for (const t of page.texts) {
    if (skip && skip.has(t)) continue;
    if (view && (t.x > view[2] + 40 || t.x + (t.w || W) < view[0] - 40 || t.y > view[3] + 40 || t.y + textHeight(t) < view[1] - 40)) continue;
    drawText(ctx, t, scale, dark);
  }
}

// a picture, cropped (cr: the part of it shown, as fractions of its width and height)
function drawPicture(ctx, img, im, scale) {
  const c = im.cr;
  if (!c) { ctx.drawImage(img, im.x * scale, im.y * scale, im.w * scale, im.h * scale); return; }
  const nw = img.naturalWidth || img.width, nh = img.naturalHeight || img.height;
  ctx.drawImage(img, c[0] * nw, c[1] * nh, (c[2] - c[0]) * nw, (c[3] - c[1]) * nh, im.x * scale, im.y * scale, im.w * scale, im.h * scale);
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

async function shareOrDownload(files, title, share) {
  if (share !== false && navigator.canShare && navigator.canShare({ files })) {
    try { await navigator.share({ files, title }); return; } catch (e) { if (e.name === 'AbortError') return; }
  }
  for (const f of files) {
    const a = el('a', { href: URL.createObjectURL(f), download: f.name });
    document.body.append(a); a.click(); a.remove();
  }
}

// a PDF with one picture per page (pages keep their shape; A4 width)
async function exportPdf(nb, pages, share) {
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
    const wPt = (SIZES[page.size] || SIZES.a4).pt, hPt = wPt * ph(page) / W;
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
  await shareOrDownload([file], nb.title, share);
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
      } else {
        const office = await officePages(f);
        if (office) pages.push(...office);
        else toast('“' + f.name + '” isn’t a picture, a PDF, or a Word, Excel or text file');
      }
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
let pageViews = [];        // { page, div, base, live, hit, scale, want, win, dirty } (see drawWindow)
let undoStack = [], redoStack = [];
let selection = null;      // { pv, strokes:Set, texts:Set, images:Set, box, el }
let editing = null;        // the text box being written: { pv, t, orig, snap, box, ta }
let saveTimer = 0, savePending = false;

async function openNotebook(id) {
  const rec = await fullRec(await dbGet(id));
  if (!rec) return;
  current = rec.nb;
  current.pages.forEach(fixPage);
  currentRev = rec.rev;
  undoStack = []; redoStack = [];
  selection = null; editing = null; tableEdit = null;
  $('nbTitle').value = current.title || '';
  show('editorView');
  buildMenubar();
  setFocus(false);
  buildToolbar();
  buildPages();
  updateUndoButtons();
  if (prefs.floatCalc) toggleFloatCalc(true);
}

function closeEditor(deleted) {
  setTimeout(askInbox, 500);
  if (upd.ready) setTimeout(applyUpdate, 400);
  commitText();
  flushSave();
  clearSelection();
  current = null;
  for (const pv of pageViews) releaseView(pv);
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
  saveTimer = setTimeout(idleSave, 800);
  scheduleSync(3000);
}
function idleSave() {
  if (writingNow()) { clearTimeout(saveTimer); saveTimer = setTimeout(idleSave, 600); return; }
  flushSave();
}

async function flushSave() {
  clearTimeout(saveTimer);
  if (!savePending || !current) return;
  savePending = false;
  const nb = current;
  const rec = (await dbGet(nb.id)) || { id: nb.id, rev: currentRev };
  rec.nb = nb; rec.dirty = true; rec.deleted = false; rec.updated = nb.updated;
  delete rec.stub;
  await dbPut(rec);
}
window.addEventListener('pagehide', () => { commitText(); flushSave(); });

// ---- toolbar: the tools, and the options of the chosen tool

const opt = (content, active, onclick, title) => button(content, onclick, 'opt' + (active ? ' active' : ''), { title: title || '', 'aria-pressed': active ? 'true' : 'false' });

let panelOpen = false;          // the floating menu of the tool in hand: a second tap on the tool shows it, a third hides it
let textForSel = false;         // the Text button with text boxes chosen (lasso): the text menu works on them

const TEXT_STYLES = {
  title: { label: 'Title', f: 'fraunces', s: 56, b: true, i: false },
  heading: { label: 'Heading', f: 'fraunces', s: 42, b: true, i: false },
  subheading: { label: 'Subheading', f: 'sans', s: 32, b: true, i: false },
  body: { label: 'Body', f: 'sans', s: 26, b: false, i: false },
  small: { label: 'Small', f: 'sans', s: 20, b: false, i: false },
  caption: { label: 'Caption', f: 'sans', s: 18, b: false, i: true },
  quote: { label: 'Quote', f: 'serif', s: 28, b: false, i: true },
  code: { label: 'Code', f: 'mono', s: 22, b: false, i: false, bg: '#eceeef' },
  sticky: { label: 'Sticky note', f: 'hand', s: 26, b: false, i: false, bg: '#fff59d', pd: 14, bd: false },
};

function chooseTool(t) {
  // writing in a box or a table: the Text button shows or hides the text menu (the writing goes on)
  if (t === 'text' && prefs.tool === 'text' && (editing || tableEdit)) { toggleTextMenu(); return; }
  // text boxes chosen with the lasso: Text shows (and hides) the text menu for them; they stay chosen
  if (t === 'text' && !editing && !tableEdit && selection && selection.texts.size) {
    panelOpen = textForSel ? !panelOpen : true;
    textForSel = panelOpen;
    buildToolbar();
    return;
  }
  textForSel = false;
  commitText();
  cancelShaping();
  if (t !== 'lasso') clearSelection();
  // choosing a tool keeps the page clear: its menu comes with a second tap on it, and goes with another
  if (prefs.tool === t) panelOpen = !panelOpen; else panelOpen = false;
  prefs.tool = t; savePrefs();
  buildToolbar();
}
function choosePen(i) {
  commitText(); cancelShaping(); clearSelection();
  if (prefs.tool === 'brush' && prefs.pen === i) panelOpen = !panelOpen; else panelOpen = false;
  prefs.tool = 'brush'; prefs.pen = i; savePrefs();
  buildToolbar();
}

function buildToolbar() {
  // the pens
  const pens = $('pens');
  pens.innerHTML = '';
  prefs.pens.forEach((p, i) => {
    const h = Math.max(3, Math.min(16, p.style === 'marker' ? p.width * 0.7 : p.width * 1.6));
    const b = button('', () => choosePen(i), 'penBtn' + (prefs.tool === 'brush' && prefs.pen === i ? ' active' : ''), { title: p.name });
    b.append(el('span', { class: 'nib' }, el('i', { class: p.style, style: { height: h + 'px', background: p.color, opacity: p.style === 'marker' ? 0.75 : p.opacity } })),
      el('span', { class: 'name' }, p.name));
    pens.append(b);
  });
  pens.append(button('+', () => addPen(), 'penAdd', { title: 'A new pen', 'aria-label': 'Add a pen' }));
  for (const b of document.querySelectorAll('.tool[data-tool]')) {
    b.classList.toggle('active', b.dataset.tool === (textForSel && selection ? 'text' : prefs.tool));
    b.onclick = () => chooseTool(b.dataset.tool);
    // Text while writing: the box keeps the keyboard and the chosen words
    b.onpointerdown = b.onmousedown = (e) => { if (b.dataset.tool === 'text' && (editing || tableEdit)) e.preventDefault(); };
  }
  $('lockBtn').classList.toggle('on', !!prefs.readOnly);
  $('lockBtn').textContent = prefs.readOnly ? '🔒︎' : '🔓︎';
  $('editorView').classList.toggle('readOnly', !!prefs.readOnly || prefs.tool === 'hand');
  $('editorView').classList.toggle('textTool', prefs.tool === 'text');
  palmClass();
  buildOptions();
  const z = Math.round(prefs.zoom * 100);
  $('zoomLabel').textContent = z + '%';
  $('zoomSlider').value = z;
}

function addPen() {
  const p = Object.assign({}, curPen(), { id: uid(), name: 'Pen ' + (prefs.pens.length + 1) });
  prefs.pens.push(p);
  prefs.pen = prefs.pens.length - 1;
  prefs.tool = 'brush';
  panelOpen = true;
  savePrefs(); buildToolbar();
  toast('A new pen: set it up in the menu below');
}

// the floating menu: the options of the tool in hand
function buildOptions() {
  const o = $('options');
  o.innerHTML = '';
  const forSel = textForSel && selection && selection.texts.size && !editing ? [...selection.texts] : null;
  const tool = forSel ? 'text' : prefs.tool, S = prefs.rn.shaper;
  const rebuild = () => { savePrefs(); buildToolbar(); };
  const set = (fn) => () => { fn(); rebuild(); };
  const grp = (...kids) => el('div', { class: 'grp' }, ...kids);
  const lbl = (t) => el('span', { class: 'lbl' }, t);
  const seg = (items, value, pick) => el('div', { class: 'seg' }, ...items.map(([v, label, title]) =>
    button(label, set(() => pick(v)), v === value ? 'on' : '', { title: title || '' })));
  const slider = (label, value, min, max, step, onInput, fmt) => {
    const out = el('span', { class: 'num' }, fmt ? fmt(value) : String(value));
    const r = el('input', { type: 'range', min, max, step, value });
    r.addEventListener('input', () => { const v = parseFloat(r.value); out.textContent = fmt ? fmt(v) : String(v); onInput(v); savePrefs(); });
    r.addEventListener('change', () => buildToolbar());
    return el('label', { class: 'slider' }, lbl(label), r, out);
  };
  const check = (label, on, flip) => el('label', { class: 'switch' },
    el('input', { type: 'checkbox', checked: !!on, onchange: (e) => { flip(e.target.checked); rebuild(); } }), label);
  const select = (label, value, items, pick) => el('label', { class: 'switch' }, lbl(label),
    el('select', { onchange: (e) => { pick(e.target.value); rebuild(); } }, ...items.map(([k, v]) => el('option', { value: k, selected: k === value }, v))));
  const palette = (value, pick, list, noneOK) => {
    const pal = el('div', { class: 'palette' });
    for (const col of list || PALETTE_WARM) pal.append(button('', () => { pick(col); rebuild(); }, 'dot' + (value === col ? ' on' : ''), { style: { background: col }, 'aria-label': col }));
    if (noneOK) pal.append(button('∅', () => { pick(null); rebuild(); }, 'dot none' + (!value ? ' on' : ''), { 'aria-label': 'None', title: 'None' }));
    const custom = el('input', { type: 'color', value: value || '#000000', 'aria-label': 'Another colour' });
    custom.addEventListener('change', () => { pick(custom.value); rebuild(); });
    pal.append(el('label', { class: 'dot custom', title: 'Another colour' }, custom));
    return pal;
  };
  let show = panelOpen;

  if (tableEdit) {
    const tb = tableEdit.im.tb, A = (kind, v) => () => tableAct(kind, v);
    const tbtn = (label, kind, v, attrs, cls) => button(label, A(kind, v), cls || '', attrs || {});
    o.append(
      grp(lbl('Row'), el('div', { class: 'seg' }, tbtn('+ Above', 'rowAbove'), tbtn('+ Below', 'rowBelow'), tbtn('Delete', 'delRow')),
        lbl('Column'), el('div', { class: 'seg' }, tbtn('+ Left', 'colLeft'), tbtn('+ Right', 'colRight'), tbtn('Delete', 'delCol')),
        el('div', { class: 'seg' }, tbtn('↔−', 'narrower', null, { title: 'This column narrower' }), tbtn('↔+', 'wider', null, { title: 'This column wider' }),
          tbtn('Even', 'even', null, { title: 'All columns the same width' }), tbtn('Fit', 'fit', null, { title: 'Columns as wide as their words' }))),
      grp(el('div', { class: 'seg' }, tbtn('Header row', 'head', null, {}, tb.head ? 'on' : ''), tbtn('Stripes', 'zebra', null, {}, tb.zebra ? 'on' : '')),
        el('div', { class: 'seg' }, ...[['auto', 'Auto', 'Numbers on the right'], ['left', '⯇', 'Left'], ['center', '≡', 'Centre'], ['right', '⯈', 'Right']].map(([k, l, t]) => tbtn(l, 'al', k, { title: t }, (tb.al || 'auto') === k ? 'on' : ''))),
        el('select', { onchange: (e) => tableAct('f', e.target.value) }, ...Object.entries(FONTS).map(([k, f]) => el('option', { value: k, selected: tb.f === k }, f.name))),
        el('div', { class: 'seg' }, tbtn('A−', 's', Math.round(tb.s / 1.12), { 'aria-label': 'Smaller' }), el('span', { class: 'num' }, String(Math.round(tb.s))), tbtn('A+', 's', Math.round(tb.s * 1.12), { 'aria-label': 'Bigger' }))),
      grp(lbl('Text'), palette(tb.c || '#111111', (c) => tableAct('c', c), ['#111111', '#5a6070', '#2747b8', '#c9452f', '#3d8a40', '#9141ac']),
        lbl('Header'), palette(tb.hf || '#e9e2d2', (c) => tableAct('hf', c), ['#e9e2d2', '#fff59d', '#c8e6c9', '#bbdefb', '#f8bbd0'], true),
        lbl('Lines'), palette(tb.bc || '#8a8170', (c) => tableAct('bc', c), ['#8a8170', '#1b2230', '#2747b8', '#c0bfbc'])),
      grp(el('div', { class: 'seg' }, tbtn('Sort A→Z', 'sortUp', null, { title: 'Sort by this column' }), tbtn('Z→A', 'sortDown', null, { title: 'Sort by this column, backwards' })),
        tbtn('Σ Total row', 'total', null, { title: 'A row with the sums of the number columns' }),
        el('div', { class: 'seg' }, tbtn('Excel', 'xlsx', null, { title: 'This table as an Excel file' }), tbtn('CSV', 'csv', null, { title: 'This table as CSV' })),
        button('Delete table', A('delete'), 'danger'), button('Done', () => finishTable(), 'primary', { title: 'Tab: next cell · Return: the cell below · Shift+Return: a new line' })));
  } else if (tool === 'brush') {
    const p = curPen();
    const name = el('input', { value: p.name, 'aria-label': 'Pen name', style: { width: '130px' } });
    name.addEventListener('change', () => { p.name = name.value.trim() || p.name; rebuild(); });
    o.append(
      grp(name, seg([['solid', 'Pen'], ['marker', 'Marker'], ['textured', 'Pencil']], p.style, (v) => {
        p.style = v;
        if (v === 'marker') { p.width = Math.max(p.width, 10); p.opacity = Math.min(p.opacity, 0.5); p.curve = 'const'; }
        else if (p.width > 10) p.width = 2.5;
        if (v !== 'marker' && p.opacity < 0.6) p.opacity = 1;
      })),
      grp(palette(p.color, (c) => { p.color = c; }, p.style === 'marker' ? ['#f6d32d', '#8ff0a4', '#99c1f1', '#f66151', '#ffbe6f', '#dc8add', '#c0bfbc'] : null)),
      grp(slider('Width', p.width, p.style === 'marker' ? 4 : 0.3, p.style === 'marker' ? 60 : 30, 0.1, (v) => { p.width = v; }),
        slider('Opacity', Math.round(p.opacity * 100), 5, 100, 5, (v) => { p.opacity = v / 100; }, (v) => v + '%')),
      grp(select('Pressure', p.curve, Object.entries(CURVES), (v) => { p.curve = v; }),
        select('Smoothing', p.builder || 'modeled', [['modeled', 'Modeled (Rnote)'], ['curved', 'Curved'], ['simple', 'Simple']], (v) => { p.builder = v; }),
        p.style === 'textured' ? slider('Grain', p.density || 5, 1, 15, 0.5, (v) => { p.density = v; }) : null,
        check('Hold to make a shape', prefs.holdShape !== false, (v) => { prefs.holdShape = v; })),
      grp(button('Save as a new pen', () => addPen()),
        button('◀', set(() => { const i = prefs.pen; if (i > 0) { [prefs.pens[i - 1], prefs.pens[i]] = [prefs.pens[i], prefs.pens[i - 1]]; prefs.pen = i - 1; } }), '', { title: 'Move left' }),
        button('▶', set(() => { const i = prefs.pen; if (i < prefs.pens.length - 1) { [prefs.pens[i + 1], prefs.pens[i]] = [prefs.pens[i], prefs.pens[i + 1]]; prefs.pen = i + 1; } }), '', { title: 'Move right' }),
        prefs.pens.length > 1 ? button('Delete pen', set(() => { prefs.pens.splice(prefs.pen, 1); prefs.pen = Math.max(0, prefs.pen - 1); }), 'danger') : null,
        button('Reset pens…', async () => {
          if (await confirmBox('Reset the pens?', 'Your pens go back to the six they started as.', 'Reset')) { prefs.pens = DEFAULT_PENS.map((x) => Object.assign({ id: uid() }, x)); prefs.pen = 0; rebuild(); }
        })));
  } else if (tool === 'shaper') {
    const shapes = el('div', { class: 'shapes' });
    for (const [k, v] of Object.entries(RN_SHAPES)) shapes.append(button(el('span', {}, RN_SHAPE_ICONS[k]), set(() => { cancelShaping(); S.shape = k; }), k === S.shape ? 'on' : '', { title: v, 'aria-label': v }));
    const target = prefs.rn.palette === 'fill' ? 'fill' : 'stroke';
    o.append(el('div', { class: 'grp wide' }, shapes),
      grp(lbl(RN_SHAPES[S.shape] + (MULTI_TAP.has(S.shape) ? ': a tap for each point' : JS_SHAPES.has(S.shape) ? ': drag from corner to corner' : '')),
        seg([['smooth', 'Smooth'], ['rough', 'Hand-drawn']], S.style, (v) => { S.style = v; }),
        S.shape === 'star' ? slider('Points', S.starN || 5, 3, 12, 1, (v) => { S.starN = v; }) : null,
        S.shape === 'star' ? slider('Inner size', Math.round((S.starIn || 0.42) * 100), 15, 90, 1, (v) => { S.starIn = v / 100; }, (v) => v + '%') : null,
        S.shape === 'spiral' ? slider('Turns', S.turns || 3, 1, 10, 0.5, (v) => { S.turns = v; }) : null),
      grp(button(el('span', {}, el('i', { style: { background: S.color } }), 'Outline'), set(() => { prefs.rn.palette = 'stroke'; }), 'well' + (target === 'stroke' ? ' on' : '')),
        button(el('span', {}, el('i', { class: S.fill ? '' : 'none', style: { background: S.fill || 'transparent' } }), 'Fill'), set(() => { prefs.rn.palette = 'fill'; }), 'well' + (target === 'fill' ? ' on' : '')),
        palette(target === 'fill' ? S.fill : S.color, (c) => { if (target === 'fill') S.fill = c; else S.color = c; }, null, target === 'fill')),
      grp(slider('Width', S.width, 0.5, 20, 0.5, (v) => { S.width = v; }),
        slider('Opacity', Math.round(S.opacity * 100), 5, 100, 5, (v) => { S.opacity = v / 100; }, (v) => v + '%')),
      S.style === 'smooth'
        ? grp(select('Line', S.line, [['solid', 'Solid'], ['dotted', 'Dotted'], ['dashed_narrow', 'Dashed'], ['dashed_equidistant', 'Dashed (even)']], (v) => { S.line = v; }))
        : grp(select('Fill pattern', S.fillStyle, [['hachure', 'Hachure'], ['solid', 'Solid'], ['zig_zag', 'Zig-zag'], ['zig_zag_line', 'Zig-zag line'], ['crosshatch', 'Crosshatch'], ['dots', 'Dots'], ['dashed', 'Dashed']], (v) => { S.fillStyle = v; })),
      grp(check('Snap (or hold Shift)', S.constraints, (v) => { S.constraints = v; }),
        el('div', { class: 'chips' }, ...[['horizontal', 'Horizontal'], ['vertical', 'Vertical'], ['one_to_one', '1:1'], ['three_to_two', '3:2'], ['golden', 'Golden']].map(([k, l]) =>
          el('label', { class: 'chip' }, el('input', { type: 'checkbox', checked: S.ratios.includes(k), onchange: (e) => { S.ratios = e.target.checked ? [...new Set(S.ratios.concat(k))] : S.ratios.filter((x) => x !== k); savePrefs(); } }), l)))));
    if (shaping) { show = true; o.prepend(el('div', { class: 'pending' }, el('span', {}, 'Tap for the next point'), button('Done', () => finishShaping(), 'primary'), button('Cancel', () => cancelShaping()))); }
  } else if (tool === 'text') {
    const selL = selectionLook();
    const ts = selL || (editing ? editing.t : forSel ? forSel[0] : prefs.text);
    const setT = (patch) => {
      if (forSel) { textBoxesFormat(patch); buildToolbar(); return; }
      const onWords = editing ? textFormat(patch) : false;
      if (!onWords) { Object.assign(prefs.text, patch); savePrefs(); }
      buildToolbar();
    };
    const T = (patch) => () => setT(patch);
    const styles = el('select', { onchange: (e) => { const st = TEXT_STYLES[e.target.value]; if (st) { const x = Object.assign({ bg: '', pd: 6, bd: false }, st); delete x.label; setT(x); } } },
      el('option', { value: '' }, 'Style…'), ...Object.entries(TEXT_STYLES).map(([k, v]) => el('option', { value: k }, v.label)));
    o.append(
      grp(styles,
        el('select', { onchange: (e) => setT({ f: e.target.value }) }, ...Object.entries(FONTS).map(([k, f]) => el('option', { value: k, selected: ts.f === k }, f.name))),
        el('div', { class: 'seg' }, button('A−', T({ s: Math.max(8, Math.round(ts.s / 1.12)) }), '', { 'aria-label': 'Smaller' }),
          el('span', { class: 'num' }, String(Math.round(ts.s))), button('A+', T({ s: Math.min(200, Math.round(ts.s * 1.12)) }), '', { 'aria-label': 'Bigger' }))),
      grp(el('div', { class: 'seg' },
        button(el('b', {}, 'B'), T({ b: !ts.b }), ts.b ? 'on' : '', { 'aria-label': 'Bold' }), button(el('i', {}, 'I'), T({ i: !ts.i }), ts.i ? 'on' : '', { 'aria-label': 'Italic' }),
        button(el('u', {}, 'U'), T({ u: !ts.u }), ts.u ? 'on' : '', { 'aria-label': 'Underline' }), button(el('s', {}, 'S'), T({ st: !ts.st }), ts.st ? 'on' : '', { 'aria-label': 'Strikethrough' }),
        button('Aa', T({ up: !ts.up }), ts.up ? 'on' : '', { title: 'Capitals' })),
      el('div', { class: 'seg' }, ...[['left', '⯇'], ['center', '≡'], ['right', '⯈'], ['justify', '☰']].map(([k, l]) => button(l, T({ al: k }), (ts.al || 'left') === k ? 'on' : '', { title: k }))),
      el('div', { class: 'seg' }, ...[['', 'No list'], ['bullet', '•'], ['number', '1.'], ['check', '☐']].map(([k, l]) => button(l, T({ ls: k }), (ts.ls || '') === k ? 'on' : '', { title: 'List: ' + (k || 'none') })))),
      grp(el('div', { class: 'seg' },
        button(el('span', {}, 'x', el('sup', {}, '2')), T({ va: ts.va === 'sup' ? '' : 'sup' }), ts.va === 'sup' ? 'on' : '', { title: 'Superscript', disabled: !selL }),
        button(el('span', {}, 'x', el('sub', {}, '2')), T({ va: ts.va === 'sub' ? '' : 'sub' }), ts.va === 'sub' ? 'on' : '', { title: 'Subscript', disabled: !selL })),
        button('Clear formatting', () => { if (forSel) textBoxesFormat(null); else clearFormatting(); buildToolbar(); }, '', { disabled: !editing && !forSel }),
        editing ? el('span', { class: 'hint' }, selL ? 'Changes go to the chosen words' : 'Choose words to change only them')
          : forSel ? el('span', { class: 'hint' }, forSel.length === 1 ? 'Changes go to the chosen text box' : 'Changes go to the ' + forSel.length + ' chosen text boxes') : null),
      grp(lbl('Text'), palette(ts.c, (c) => { if (!selL) prefs.colors.text = c; setT({ c }); })),
      grp(lbl('Marker'), palette(ts.hl || null, (c) => setT({ hl: c || '' }), ['#fff59d', '#c8f7c5', '#bde0ff', '#ffc9de', '#ffd8a8', '#e5dbff'], true)),
      grp(lbl('Fill'), palette(ts.bg || null, (c) => setT({ bg: c || '' }), ['#fff59d', '#c8e6c9', '#bbdefb', '#f8bbd0', '#ffe0b2', '#eceeef', '#ffffff'], true)),
      grp(slider('Line spacing', ts.lh || 1.3, 0.9, 2.5, 0.1, (v) => setT({ lh: v })),
        slider('Padding', ts.pd == null ? 6 : ts.pd, 0, 40, 1, (v) => setT({ pd: v })),
        slider('Opacity', Math.round((ts.op == null ? 1 : ts.op) * 100), 10, 100, 5, (v) => setT({ op: v / 100 }), (v) => v + '%')),
      grp(check('Border', ts.bd, (v) => setT({ bd: v })),
        slider('Border width', ts.bw || 1.5, 0.5, 8, 0.5, (v) => setT({ bw: v })),
        slider('Corners', ts.rr || 0, 0, 30, 1, (v) => setT({ rr: v }))));
    if (editing) o.append(grp(button('Delete box', () => deleteEditing(), 'danger'), button('Done', () => commitText(), 'primary')));
    else if (forSel) o.append(grp(button('Done', () => { panelOpen = false; textForSel = false; buildToolbar(); }, 'primary')));
    else o.append(el('p', { class: 'hint' }, 'Tap the page to write; tap a box to change it.'));
  } else if (tool === 'eraser') {
    o.append(grp(seg([['whole', 'Whole strokes', 'Erase every stroke you touch'], ['part', 'Split', 'Erase only where you go over']], prefs.eraseMode, (v) => { prefs.eraseMode = v; }),
      seg(WIDTHS.eraser.map((w, i) => [i, ['Small', 'Medium', 'Large'][i]]), prefs.widths.eraser || 0, (v) => { prefs.widths.eraser = v; }),
      check('Only markers', prefs.eraseHlOnly, (v) => { prefs.eraseHlOnly = v; }),
      button('Clear the page…', () => clearPage(), 'danger')));
  } else if (tool === 'lasso') {
    flushStyle();
    if (cropping) {
      show = true;
      o.append(grp(lbl('Crop: drag the edges or corners, or the picture inside'),
        button('Whole picture', () => resetCrop()), button('Cancel', () => { finishCrop(false); }), button('Done', () => finishCrop(true), 'primary')));
      o.append(button('×', () => { finishCrop(true); }, 'icon small close', { 'aria-label': 'Close' }));
      o.prepend(menuGrip());
      o.hidden = false;
      placeOptions();
      return;
    }
    const strokes = selection ? [...selection.strokes] : [];
    if (onePicture()) o.append(grp(lbl('Picture'), button('Crop', () => startCrop()), onePicture().cr ? button('Uncrop', () => { startCrop(); resetCrop(); finishCrop(true); }) : null));
    if (selection && (strokes.length || selection.texts.size)) {
      const L = strokes.length ? strokeLook(strokes[0]) : { color: [...selection.texts][0].c };
      const shapes = strokes.filter((x) => (x.t === 'rn' ? !!x.j.shape : x.t === 'shape'));
      const n = strokes.length + selection.texts.size + selection.images.size;
      const what = n > 1 ? 'the ' + n + ' chosen things' : shapes.length ? 'the shape' : strokes.length ? 'the line' : 'the text';
      o.append(grp(lbl('Colour of ' + what), palette(L.color, (c) => applyStyle({ color: c }, true))));
      if (strokes.length) {
        o.append(grp(slider('Thickness', Math.round(L.width * 10) / 10, 0.5, 40, 0.5, (v) => applyStyle({ width: v })),
          L.a != null ? slider('Opacity', Math.round(L.a * 100), 5, 100, 5, (v) => applyStyle({ a: v / 100 }), (v) => v + '%') : null));
      }
      if (shapes.length) {
        const sl = strokeLook(shapes[0]);
        o.append(grp(lbl('Fill'), palette(sl.fill, (c) => applyStyle({ fill: c }, true), null, true)),
          sl.look === 'smooth' || sl.look === 'rough' ? grp(seg([['smooth', 'Smooth'], ['rough', 'Hand-drawn']], sl.look, (v) => applyStyle({ look: v }, true)),
            sl.look === 'smooth' ? select('Line', sl.line || 'solid', [['solid', 'Solid'], ['dotted', 'Dotted'], ['dashed_narrow', 'Dashed'], ['dashed_equidistant', 'Dashed (even)']], (v) => applyStyle({ line: v }, true)) : null) : null);
      }
      const h = editHandles();
      if (h) {
        const canDrop = selection.pt != null && selection.pt < h.v.length && ((h.k === 'polygon' && h.v.length > 3) || (h.k === 'polyline' && h.v.length > 2));
        o.append(grp(lbl(h.mids ? 'Drag a dot to move a corner; a small dot adds one' : 'Drag the dots to change the shape'),
          check('Snap to points and angles', prefs.pointSnap !== false, (v) => { prefs.pointSnap = v; }),
          h.k === 'rect' ? check('Keep it a rectangle', !!prefs.keepRect, (v) => { prefs.keepRect = v; }) : null,
          canDrop ? button('Remove this corner', () => removePoint(), 'danger') : null));
      }
    }
    o.append(grp(el('p', { class: 'hint' }, 'Circle strokes, text or pictures, or tap a line; drag them, or the corner to resize.'),
      button('Select all on this page', () => selectAll()), button('Paste', () => pasteClip(), '', { disabled: !clip })));
  } else if (tool === 'laser') {
    o.append(grp(lbl('Laser pointer: it fades away, nothing is kept'), palette(prefs.laser || '#e01b24', (c) => { prefs.laser = c; }, ['#e01b24', '#2747b8', '#33d17a', '#f6d32d', '#9141ac'])));
  } else if (tool === 'hand') {
    o.append(el('p', { class: 'hint' }, 'Hand: the Pencil and fingers scroll; pinch to zoom. Nothing gets drawn.'));
  }
  if (o.childNodes.length) {
    o.append(button('×', () => { if (tool === 'lasso' && selection) { prefs.selStyle = false; savePrefs(); } panelOpen = false; textForSel = false; buildToolbar(); }, 'icon small close', { 'aria-label': 'Close' }));
    o.prepend(menuGrip());
  }
  o.hidden = !show || !o.childNodes.length;
  placeOptions();
  for (const b of o.querySelectorAll('button')) b.addEventListener('pointerdown', (e) => { if (editing || tableEdit) e.preventDefault(); });
}
function toggleTextMenu() {
  panelOpen = !panelOpen;
  if (panelOpen) keyboardAway(); else writerBack(false);
  buildToolbar();
}
// the text menu and the keyboard take turns: the menu opens, the keyboard goes (the chosen words stay chosen);
// a tap in the box brings the keyboard back and the menu goes
function writerEl() { return editing ? editing.ta : tableEdit ? tableEdit.ta : null; }
function keyboardAway() {
  const w = writerEl();
  if (!w) return;
  if (editing) { const s = editorSel(); if (s) editing.sel = s; editing.away = true; }
  if (tableEdit) tableEdit.away = true;
  if (document.activeElement === w) w.blur();
  if (window.kb && kb.away) kb.away();
  markChosenWords();
}
function writerBack(focus) {
  const w = writerEl();
  if (!w) return;
  const was = editing ? editing.away : tableEdit.away;
  if (editing) editing.away = false;
  if (tableEdit) tableEdit.away = false;
  markChosenWords();
  if (!was) return;
  if (focus) { w.focus(); if (editing && editing.sel) setEditorSel(editing.sel[0], editing.sel[1]); }
  if (window.kb) kb.open();
}
// the chosen words while the box doesn't have the focus (it can't show them itself)
function markChosenWords() {
  if (!window.CSS || !CSS.highlights || typeof Highlight === 'undefined') return;
  CSS.highlights.delete('pinChosen');
  if (!editing || !editing.away || !editing.sel || editing.sel[1] <= editing.sel[0]) return;
  const root = editing.ta, [a, b] = editing.sel;
  const texts = [], tw = document.createTreeWalker(root, NodeFilter.SHOW_TEXT);
  for (let x = tw.nextNode(); x; x = tw.nextNode()) texts.push(x);
  const at = (off) => { let n = 0; for (const x of texts) { if (off <= n + x.data.length) return [x, off - n]; n += x.data.length; } const l = texts[texts.length - 1]; return l ? [l, l.data.length] : [root, 0]; };
  try { const r = document.createRange(); r.setStart(...at(a)); r.setEnd(...at(b)); CSS.highlights.set('pinChosen', new Highlight(r)); } catch (e) { /* */ }
}
// where the floating menu is: on top (in the middle), where it was dropped, or standing up at a side
function menuDockClasses(o, dock) {
  o.classList.toggle('side', dock === 'left' || dock === 'right');
  o.classList.toggle('right', dock === 'right');
  o.classList.toggle('free', dock === 'free');
}
function menuTop() {
  const strip = $('strip'), sb = $('selectionBar');
  const below = sb.hidden ? strip : sb;      // under the selection bar when there is one
  return below.offsetTop + below.offsetHeight + 8;
}
function sideHeight(o, top) {
  const vh = window.visualViewport ? window.visualViewport.height : window.innerHeight;
  const parTop = o.offsetParent ? o.offsetParent.getBoundingClientRect().top : 0;
  return Math.max(160, vh - parTop - top - 12) + 'px';
}
function menuGrip() {
  const g = el('span', { class: 'menuGrip', role: 'button', 'aria-label': 'Move the menu', title: 'Drag to move the menu (at the left or right edge it stands up). Double-tap: back on top' }, '⠿');
  g.addEventListener('touchstart', (e) => e.preventDefault(), { passive: false });
  g.addEventListener('mousedown', (e) => e.preventDefault());
  g.addEventListener('pointerdown', (e) => {
    e.preventDefault(); e.stopPropagation();
    const o = $('options');
    const r = o.getBoundingClientRect(), par = o.offsetParent ? o.offsetParent.getBoundingClientRect() : { left: 0, top: 0 };
    const offX = e.clientX - r.left, offY = e.clientY - r.top, top = menuTop();
    let dock = prefs.menuDock || 'top', moved = false;
    try { g.setPointerCapture(e.pointerId); } catch (err) { /* */ }
    const mv = (ev) => {
      if (!moved && Math.hypot(ev.clientX - e.clientX, ev.clientY - e.clientY) < 5) return;
      moved = true;
      const vw = window.innerWidth;
      dock = ev.clientX < 80 ? 'left' : ev.clientX > vw - 80 ? 'right' : 'free';
      menuDockClasses(o, dock);
      if (dock === 'free') {
        o.style.maxHeight = '';
        o.style.left = Math.max(4, Math.min(vw - par.left - 60, ev.clientX - offX - par.left)) + 'px';
        o.style.top = Math.max(top - 8, ev.clientY - offY - par.top) + 'px';
      } else {
        o.style.left = '';
        o.style.top = top + 'px';
        o.style.maxHeight = sideHeight(o, top);
      }
    };
    const up = () => {
      g.removeEventListener('pointermove', mv); g.removeEventListener('pointerup', up); g.removeEventListener('pointercancel', up);
      if (!moved) {
        // a double tap: back on top
        const now = Date.now();
        if (now - (menuGrip.lastTap || 0) < 400) { menuGrip.lastTap = 0; prefs.menuDock = 'top'; delete prefs.menuAt; savePrefs(); placeOptions(); }
        else menuGrip.lastTap = now;
        return;
      }
      menuGrip.lastTap = 0;
      prefs.menuDock = dock;
      if (dock === 'free') prefs.menuAt = { x: parseFloat(o.style.left) || 0, y: parseFloat(o.style.top) || 0 };
      savePrefs();
      placeOptions();
    };
    g.addEventListener('pointermove', mv);
    g.addEventListener('pointerup', up);
    g.addEventListener('pointercancel', up);
  });
  return g;
}
function placeOptions() {
  const o = $('options');
  const top0 = menuTop();
  const dock = prefs.menuDock || 'top';
  menuDockClasses(o, dock);
  o.style.left = '';
  o.style.maxHeight = '';
  o.style.top = top0 + 'px';
  if (dock === 'left' || dock === 'right') { o.style.maxHeight = sideHeight(o, top0); return; }
  if (dock === 'free' && prefs.menuAt) {
    const par = o.offsetParent;
    const pw = par ? par.clientWidth : window.innerWidth, ph = par ? par.clientHeight : window.innerHeight;
    o.style.left = Math.max(4, Math.min(pw - Math.min(o.offsetWidth || 200, pw - 8) - 4, prefs.menuAt.x)) + 'px';
    o.style.top = Math.max(top0 - 8, Math.min(ph - 60, prefs.menuAt.y)) + 'px';
    return;
  }
  const strip = $('strip'), sb = $('selectionBar');
  const below = sb.hidden ? strip : sb;
  // writing in a box or a cell: the menu mustn't cover it (scroll the page down, or the menu goes to the bottom)
  const target = typeof tableEdit !== 'undefined' && tableEdit ? tableEdit.ta : editing ? editing.box : null;
  if (target && !o.hidden) requestAnimationFrame(() => {
    const m = o.getBoundingClientRect(), r = target.getBoundingClientRect();
    if (r.top >= m.bottom + 6 || r.bottom <= m.top) return;
    const pages = $('pages'), before = pages.scrollTop;
    pages.scrollTop = before - (m.bottom + 16 - r.top);
    if (pages.scrollTop > before - (m.bottom + 16 - r.top) + 2) {
      pages.scrollTop = before;
      const vh = window.visualViewport ? window.visualViewport.height : window.innerHeight;
      o.style.top = Math.max(below.offsetTop + below.offsetHeight + 8, vh - o.offsetHeight - 12 - o.offsetParent.getBoundingClientRect().top) + 'px';
    }
  });
}
window.addEventListener('resize', placeOptions);
const PALETTE_WARM = ['#1b2230', '#5a6070', '#ffffff', '#c9452f', '#e66100', '#e8b023', '#3d8a40', '#2f7d6b', '#2747b8', '#3584e4', '#5a2f52', '#9141ac', '#865e3c', '#c98a86'];

// ---- menus: File, Edit, Insert, Page, View, Help ----------------------------------------------

const MENUS = {
  File: () => [
    ['New notebook…', () => { closeEditor(); setTimeout(() => $('newNotebook').click(), 300); }],
    ['Rename…', () => $('nbTitle').focus()],
    ['Duplicate the notebook', () => duplicateCurrent()],
    ['Notebook info', () => notebookInfo()],
    '-', 'Share and export',
    ['Share as PDF (Classroom, Mail, Files…)', () => exportPdf(current, current.pages, true), '⌘E'],
    ['Download as PDF', () => exportPdf(current, current.pages, false)],
    ['This page as PDF', () => exportPdf(current, [current.pages[visibleIndex()]], false)],
    ['Pages as pictures (PNG)', () => exportPictures(current, current.pages)],
    ['This page as SVG (vector)', () => exportSvg(current, visibleIndex())],
    ['Word document (.docx)', () => exportDocx(current)],
    ['Tables as Excel (.xlsx)', () => exportTablesXlsx(current)],
    ['Text only (.txt)', () => exportText(current)],
    ['Backup of the notebook (.pinotes)', () => exportBackup(current)],
    ['Print…', () => printNotebook(current), '⌘P'],
    '-',
    ['Close the notebook', () => closeEditor()],
  ],
  Edit: () => [
    ['Undo', () => undo(), '⌘Z', !undoStack.length],
    ['Redo', () => redo(), '⇧⌘Z', !redoStack.length],
    '-',
    ['Cut', () => cutSelection(), '⌘X', !selection],
    ['Copy', () => copySelection(), '⌘C', !selection],
    ['Paste', () => pasteClip(), '⌘V', !clip],
    ['Duplicate', () => $('selCopy').click(), '⌘D', !selection],
    ['Delete', () => deleteSelection(), '⌫', !selection],
    ['Select all on this page', () => selectAll(), '⌘A'],
    '-',
    ['Clear this page…', () => clearPage(), '', false, 'danger'],
  ],
  Insert: () => [
    ['Picture on this page…', () => insertPicture()],
    ['Pages from a file (PDF, pictures, Word, Excel…)…', () => insertPages()],
    ['Blank page', () => addPage(visibleIndex() + 1)],
    ['Page from a template…', () => templateDialog()],
    '-',
    ['Text box', () => chooseTool('text')],
    ['Sticky note', () => insertText(Object.assign({}, TEXT_STYLES.sticky, { v: 'Note' }))],
    ['Today’s date', () => insertText({ v: new Date().toLocaleDateString([], { weekday: 'long', year: 'numeric', month: 'long', day: 'numeric' }), s: 24, f: 'sans' })],
    ['Date and time', () => insertText({ v: new Date().toLocaleString(), s: 22, f: 'sans' })],
    ['Shape', () => chooseTool('shaper')],
    '-',
    ['Table…', () => insertTableDialog()],
    ['Table from Excel or CSV…', () => insertTableFile()],
  ],
  Page: () => [
    ['Add a page after this one', () => addPage(visibleIndex() + 1), '⌘↵'],
    ['Duplicate this page', () => pageAction('dup')],
    ['Move up', () => pageAction('up')],
    ['Move down', () => pageAction('down')],
    ['Delete this page', () => pageAction('del'), '', false, 'danger'],
    '-',
    ['Paper, colour and size…', () => paperDialog()],
    ['Same paper for every page…', () => paperDialog(true)],
    '-',
    ['Go to page…', () => goToPage(), '⌘G'],
    ['All pages (overview)…', () => pageOverview()],
  ],
  View: () => [
    ['Zoom in', () => setZoom(prefs.zoom * 1.2), '⌘+'],
    ['Zoom out', () => setZoom(prefs.zoom / 1.2), '⌘−'],
    ['Actual size (100%)', () => setZoom(1), '⌘0'],
    ['Fit the page', () => fitPage()],
    '-',
    ['Read only (the Pencil scrolls)', () => toggleReadOnly(), '', false, '', !!prefs.readOnly],
    ['Draw with a finger too', () => { prefs.fingerDraw = !fingerMayDraw(); savePrefs(); }, '', false, '', !!fingerMayDraw()],
    ['Palm protection…', () => palmDialog()],
    ['Focus mode (the page only)', () => setFocus(true), 'F'],
    ['Calculator and solver (floating)', () => toggleFloatCalc(), '', false, '', !!(floatCalc.el && !floatCalc.el.hidden)],
    ['Show the floating menu', () => { panelOpen = !panelOpen; buildToolbar(); }, '', false, '', panelOpen],
    ['Floating menu back on top', () => { prefs.menuDock = 'top'; delete prefs.menuAt; savePrefs(); placeOptions(); }, '', !prefs.menuDock || prefs.menuDock === 'top'],
  ],
  Help: () => [
    ['Keyboard shortcuts', () => shortcutsDialog()],
    ['Send from other apps (Shortcut)', () => shareHelp()],
    ['Earlier versions of this notebook', () => versions()],
    ['Settings…', () => settings()],
    ['About Pi Notes', () => aboutDialog()],
  ],
};

function buildMenubar() {
  const m = $('menubar');
  m.innerHTML = '';
  for (const name of Object.keys(MENUS)) {
    const b = button(name, (e) => { e.stopPropagation(); openMenu(name, b); });
    m.append(b);
  }
}
function openMenu(name, anchor) {
  const pop = $('menuPop');
  if (!pop.hidden && pop.dataset.menu === name) { closeMenu(); return; }
  commitText();
  pop.innerHTML = '';
  pop.dataset.menu = name;
  for (const it of MENUS[name]()) {
    if (it === '-') { pop.append(el('div', { class: 'msep' })); continue; }
    if (typeof it === 'string') { pop.append(el('div', { class: 'mhead' }, it)); continue; }
    const [label, act, key, disabled, cls, checked] = it;
    const b = button('', () => { closeMenu(); act(); }, 'mi' + (cls ? ' ' + cls : ''), { disabled: !!disabled });
    b.append(el('span', { class: 'chk' }, checked ? '✓' : ''), el('span', {}, label), key ? el('span', { class: 'k' }, key) : '');
    pop.append(b);
  }
  for (const x of document.querySelectorAll('.menubar button')) x.classList.toggle('open', x === anchor);
  pop.hidden = false;
  const r = anchor.getBoundingClientRect();
  pop.style.left = Math.max(8, Math.min(r.left, window.innerWidth - pop.offsetWidth - 8)) + 'px';
  pop.style.top = (r.bottom + 4) + 'px';
}
function closeMenu() {
  $('menuPop').hidden = true;
  for (const x of document.querySelectorAll('.menubar button')) x.classList.remove('open');
}
document.addEventListener('click', (e) => { if (!$('menuPop').hidden && !$('menuPop').contains(e.target)) closeMenu(); });

// ---- a calculator and solver floating over the notebook (the Math page in a window) -------------

const floatCalc = { el: null, frame: null, tab: 'calc' };
function toggleFloatCalc(on) {
  if (on === undefined) on = !floatCalc.el || floatCalc.el.hidden;
  prefs.floatCalc = on; savePrefs();
  $('calcToggle').classList.toggle('on', on);
  $('calcToggle').setAttribute('aria-pressed', String(on));
  if (!on) { if (floatCalc.el) floatCalc.el.hidden = true; return; }
  if (!floatCalc.el) buildFloatCalc();
  floatCalc.el.hidden = false;
  placeFloatCalc();
}
function buildFloatCalc() {
  const box = prefs.floatCalcBox || {};
  floatCalc.tab = ['calc', 'solve', 'graph'].includes(box.tab) ? box.tab : 'calc';
  const tabs = el('div', { class: 'fcTabs', role: 'tablist' });
  const putBtn = button('Put on page', () => floatCalcToPage(), 'fcPut', { title: 'Write the calculation or the answer on the page' });
  const paintTabs = () => {
    for (const b of tabs.children) b.classList.toggle('on', b.dataset.tab === floatCalc.tab);
    putBtn.hidden = floatCalc.tab === 'graph';
  };
  for (const [t, name] of [['calc', 'Calculator'], ['solve', 'Solve'], ['graph', 'Graph']]) {
    tabs.append(button(name, () => {
      floatCalc.tab = t; paintTabs(); saveFloatCalc();
      try { floatCalc.frame.contentWindow.mathUI.showTab(t); } catch (e) { floatCalc.frame.src = 'math.html#' + t; }
    }, 'fcTab', { 'data-tab': t, role: 'tab' }));
  }
  const head = el('div', { class: 'fcHead' }, el('span', { class: 'fcGrip', 'aria-hidden': 'true' }, '⠿'), tabs, el('span', { class: 'grow' }), putBtn,
    button('×', () => toggleFloatCalc(false), 'icon fcClose', { title: 'Close', 'aria-label': 'Close the calculator' }));
  const frame = el('iframe', { class: 'fcFrame', src: 'math.html#' + floatCalc.tab, title: 'Calculator and solver' });
  const grip = el('div', { class: 'fcSize', title: 'Drag to resize', 'aria-hidden': 'true' });
  const win = el('div', { class: 'floatCalc', id: 'floatCalc', role: 'dialog', 'aria-label': 'Calculator and solver' }, head, frame, grip);
  $('editorView').append(win);
  floatCalc.el = win; floatCalc.frame = frame;
  paintTabs();
  // drag by the title bar, resize by the corner (a finger or the Pencil; the page under it is left alone)
  const drag = (handle, move) => handle.addEventListener('pointerdown', (e) => {
    if (e.target.closest('button')) return;
    e.preventDefault(); e.stopPropagation();
    const r = win.getBoundingClientRect(), x0 = e.clientX, y0 = e.clientY;
    win.classList.add('moving');
    handle.setPointerCapture(e.pointerId);
    const mv = (ev) => { move(r, ev.clientX - x0, ev.clientY - y0); };
    const up = () => { win.classList.remove('moving'); handle.removeEventListener('pointermove', mv); handle.removeEventListener('pointerup', up); handle.removeEventListener('pointercancel', up); placeFloatCalc(); saveFloatCalc(); };
    handle.addEventListener('pointermove', mv); handle.addEventListener('pointerup', up); handle.addEventListener('pointercancel', up);
  });
  drag(head, (r, dx, dy) => { win.style.left = (r.left + dx) + 'px'; win.style.top = (r.top + dy) + 'px'; });
  drag(grip, (r, dx, dy) => { win.style.width = Math.max(300, r.width + dx) + 'px'; win.style.height = Math.max(340, r.height + dy) + 'px'; });
  const b = prefs.floatCalcBox;
  const W0 = Math.min(400, window.innerWidth - 24), H0 = Math.min(640, window.innerHeight - 140);
  win.style.width = (b && b.w || W0) + 'px'; win.style.height = (b && b.h || H0) + 'px';
  win.style.left = (b && b.x != null ? b.x : window.innerWidth - W0 - 16) + 'px';
  win.style.top = (b && b.y != null ? b.y : 120) + 'px';
}
// kept on the screen (after turning the iPad too)
function placeFloatCalc() {
  const win = floatCalc.el;
  if (!win || win.hidden) return;
  const vw = window.innerWidth, vh = window.innerHeight;
  const w = Math.min(parseFloat(win.style.width) || 400, vw - 8), h = Math.min(parseFloat(win.style.height) || 600, vh - 8);
  win.style.width = w + 'px'; win.style.height = h + 'px';
  win.style.left = Math.max(4, Math.min(vw - w - 4, parseFloat(win.style.left) || 0)) + 'px';
  win.style.top = Math.max(4, Math.min(vh - h - 4, parseFloat(win.style.top) || 0)) + 'px';
}
function saveFloatCalc() {
  const win = floatCalc.el;
  prefs.floatCalcBox = { x: parseFloat(win.style.left), y: parseFloat(win.style.top), w: parseFloat(win.style.width), h: parseFloat(win.style.height), tab: floatCalc.tab };
  savePrefs();
}
function floatCalcToPage() {
  if (!current) return;
  let text = '';
  try { text = floatCalc.frame.contentWindow.mathUI.forPage(); } catch (e) { text = ''; }
  if (!text) { toast(floatCalc.tab === 'solve' ? 'Solve a problem first' : 'Calculate something first'); return; }
  // under what is already there, not on top of it
  const pv = pageViews[visibleIndex()], r = pv.div.getBoundingClientRect(), box = $('pages').getBoundingClientRect();
  const lineH = (t) => (t.s || 24) * 1.45;
  const tall = (t) => String(t.v || '').split('\n').length * lineH(t) + 8;
  const me = { x: 200, w: 560, s: 24, v: text };
  let y = Math.max(40, Math.min(ph(pv.page) - 200, ((box.top + box.height / 3) - r.top) / r.height * ph(pv.page)));
  for (let moved = true, n = 0; moved && n < 200; n++) {
    moved = false;
    for (const t of pv.page.texts) {
      const tw = t.w || 560;
      if (t.x < me.x + me.w && t.x + tw > me.x && t.y < y + tall(me) && t.y + tall(t) > y) { y = t.y + tall(t) + 12; moved = true; }
    }
  }
  insertText({ v: text, s: 24, f: 'sans', y: Math.min(y, ph(pv.page) - tall(me)) });
  toast('Put on the page');
}
$('calcToggle').addEventListener('click', () => toggleFloatCalc());
window.addEventListener('resize', () => placeFloatCalc());

// ---- read only, focus -------------------------------------------------------------------------

function toggleReadOnly() {
  prefs.readOnly = !prefs.readOnly; savePrefs();
  commitText(); cancelShaping(); clearSelection();
  buildToolbar();
  toast(prefs.readOnly ? 'Read only: the Pencil scrolls, nothing gets drawn' : 'Writing again');
}
$('lockBtn').addEventListener('click', toggleReadOnly);
function setFocus(on) {
  $('editorView').classList.toggle('focus', on);
  $('focusExit').hidden = !on;
  setTimeout(layoutPages, 50);
}
$('focusExit').addEventListener('click', () => setFocus(false));

// ---- zoom: the pages only (pinch, the slider, the menu) ------------------------------------------

$('zoomIn').addEventListener('click', () => setZoom(prefs.zoom * 1.2));
$('zoomOut').addEventListener('click', () => setZoom(prefs.zoom / 1.2));
$('zoomLabel').addEventListener('click', () => setZoom(1));
$('zoomSlider').addEventListener('input', (e) => setZoom(parseInt(e.target.value, 10) / 100, null, true));
// fx, fy: the point (in the pages' box) that stays where it is
function setZoom(z, focal, fromSlider) {
  commitText();
  const pagesEl = $('pages');
  const old = prefs.zoom;
  z = Math.min(8, Math.max(0.25, z));
  if (Math.abs(z - old) < 0.001) return;
  const r = pagesEl.getBoundingClientRect();
  const fx = focal ? focal[0] - r.left : pagesEl.clientWidth / 2, fy = focal ? focal[1] - r.top : pagesEl.clientHeight / 2;
  const cx = pagesEl.scrollLeft + fx, cy = pagesEl.scrollTop + fy;
  const w0 = pageViews.length ? pageViews[0].div.offsetWidth : 1;
  prefs.zoom = z; savePrefs();
  layoutPages(true);
  const k = (pageViews.length ? pageViews[0].div.offsetWidth : 1) / w0;
  pagesEl.scrollLeft = cx * k - fx;
  pagesEl.scrollTop = cy * k - fy;
  const zz = Math.round(z * 100);
  $('zoomLabel').textContent = zz + '%';
  if (!fromSlider) $('zoomSlider').value = zz;
  if (selection) showSelectionBox();
}
function fitPage() {
  const pagesEl = $('pages');
  const pv = pageViews[visibleIndex()];
  if (!pv) return;
  const avail = Math.min(pagesEl.clientWidth - 24, 1100);
  const hFit = (pagesEl.clientHeight - 60) / (avail * ph(pv.page) / W);
  setZoom(Math.min(1, hFit));
  pv.div.scrollIntoView({ block: 'start' });
}
// two fingers on the pages: zoom them (the controls stay)
const pinch = { pts: new Map(), down: new Map(), d0: 0, z0: 1, on: false, frame: 0, target: 1, focal: null, manualPan: false };
function pinchDist() { const [a, b] = [...pinch.pts.values()]; return Math.hypot(a[0] - b[0], a[1] - b[1]); }
function pinchMid() { const [a, b] = [...pinch.pts.values()]; return [(a[0] + b[0]) / 2, (a[1] + b[1]) / 2]; }
$('pages').addEventListener('pointerdown', (e) => {
  if (e.pointerType !== 'touch') return;
  const now = performance.now();
  let why = palmKind(e.clientX, e.clientY, touchSize(e));
  // only where the hand usually lies, with another finger just down: two fingers, a pinch (both of them)
  const partner = [...pinch.down.values()].some((t) => now - t < 300) || [...palmPointers.values()].some((p) => p.soft && now - p.t < 300);
  // with the Select tool, a touch on what is chosen is a finger moving it (the hand only rests there while writing)
  if (why === 1 && prefs.tool === 'lasso' && (selection || cropping)) { const pv = pageAt(e.clientX, e.clientY); if (pv && fingerOnSelection(pv, e)) why = 0; }
  if (why === 1 && partner) {
    why = 0;
    for (const [id, p] of palmPointers) if (p.soft && now - p.t < 300) { palmPointers.delete(id); pinch.pts.set(id, [p.x, p.y]); pinch.down.set(id, p.t); pinch.manualPan = true; }
  }
  if (why) { palmPointers.set(e.pointerId, { soft: why === 1, t: now, x: e.clientX, y: e.clientY }); e.stopImmediatePropagation(); return; }
  pinch.pts.set(e.pointerId, [e.clientX, e.clientY]);
  pinch.down.set(e.pointerId, now);
  if (pinch.pts.size === 2) {
    pinch.on = true; pinch.d0 = pinchDist(); pinch.z0 = prefs.zoom; pinch.lastMid = pinchMid();
    // a finger stroke that had just started: not a stroke, a pinch
    if (activePointer && activePointer.pv) {
      const a = activePointer; activePointer = null;
      if (a.ink) { try { a.ink.event(3, 0, 0, 0, false); a.ink.free(); } catch (err) { /* */ } }
      clearLive(a.pv);
      if (a.lifted) { paintPage(a.pv); if (a.drawnOn && a.drawnOn !== a.pv) clearLive(a.drawnOn); if (selection) showSelectionBox(); }
      if (cropping) drawCrop();
    }
  }
}, true);
$('pages').addEventListener('pointermove', (e) => {
  const pp = palmPointers.get(e.pointerId);
  if (pp) { pp.x = e.clientX; pp.y = e.clientY; return; }
  if (!pinch.pts.has(e.pointerId)) return;
  pinch.pts.set(e.pointerId, [e.clientX, e.clientY]);
  if (!pinch.on || pinch.pts.size < 2) return;
  pinch.target = pinch.z0 * pinchDist() / Math.max(10, pinch.d0);
  pinch.focal = pinchMid();
  if (!pinch.frame) pinch.frame = requestAnimationFrame(() => {
    pinch.frame = 0;
    const mid = pinch.focal;
    setZoom(pinch.target, mid);
    // strict palm protection: the page doesn't scroll by itself, so two fingers move it here
    if ((pinch.manualPan || $('editorView').classList.contains('palmStrict')) && pinch.lastMid) { const p = $('pages'); p.scrollLeft -= mid[0] - pinch.lastMid[0]; p.scrollTop -= mid[1] - pinch.lastMid[1]; }
    pinch.lastMid = mid;
  });
}, true);
const pinchEnd = (e) => { palmPointers.delete(e.pointerId); pinch.pts.delete(e.pointerId); pinch.down.delete(e.pointerId); if (pinch.pts.size < 2) pinch.on = false; if (!pinch.pts.size) pinch.manualPan = false; };
document.addEventListener('pointerup', pinchEnd, true);
document.addEventListener('pointercancel', pinchEnd, true);
// no finger left on the screen: nothing of the last gesture stays (a lost lift would block scrolling)
const touchesGone = (e) => {
  if (e.touches.length) return;
  pinch.pts.clear(); pinch.down.clear(); palmPointers.clear(); pinch.on = false; pinch.manualPan = false;
  // a finger stroke whose lift got lost: it ends where it was (after the lift's own events had their turn)
  const a = activePointer;
  if (a && a.touch) setTimeout(() => { if (activePointer === a) { activePointer = null; try { end(a, false, null); } catch (err) { /* */ } } }, 60);
};
document.addEventListener('touchend', touchesGone, true);
document.addEventListener('touchcancel', touchesGone, true);
// Safari's own pinch (it would zoom the whole app)
for (const ev of ['gesturestart', 'gesturechange', 'gestureend']) document.addEventListener(ev, (e) => e.preventDefault(), { passive: false });
// a trackpad pinch or ⌘ + wheel: the pages
$('pages').addEventListener('wheel', (e) => {
  if (!e.ctrlKey && !e.metaKey) return;
  e.preventDefault();
  setZoom(prefs.zoom * Math.exp(-e.deltaY / 300), [e.clientX, e.clientY]);
}, { passive: false });

// ---- pages

// A page is drawn in tiles (squares of TILE pixels), and only the tiles on the screen and near it: a
// whole page at 400% would need canvases of hundreds of megabytes, past what a browser gives (an iPad
// then shows nothing), and redrawing it makes every change slow. Scrolling draws just the tiles that
// come in; tiles far away are let go (their canvases are used again).

const TILE = 512;              // device pixels
const TILE_AHEAD = 0.35;       // tiles this much of the screen past its edges are drawn while nothing else happens
const TILE_KEEP = 1;           // and tiles further than this many screens away are let go
const TILE_MAX = 110;          // at most this many tiles kept (about 110 MB)
const tilePool = [];
let winFrame = 0, zoomTimer = 0, aheadFrame = 0, tileCount = 0, backFrame = 0, backCount = 0, settling = false;
const pageDpr = () => Math.min(window.devicePixelRatio || 1, 3);

function buildPages() {
  const pagesEl = $('pages');
  // the same notebook drawn again (an update from the Pi, a page added): it stays where it was
  const same = pageViews.length && pageViews[0].div.isConnected, left = pagesEl.scrollLeft, top = pagesEl.scrollTop;
  for (const pv of pageViews) releaseView(pv);
  pagesEl.innerHTML = '';
  pageViews = current.pages.map((page, i) => makePageView(page, i));
  pagesEl.append(...pageViews.map((pv) => pv.div));
  pagesEl.append(button('+ Add page', () => addPage(current.pages.length), 'addPage'));
  layoutPages();
  if (same) { pagesEl.scrollLeft = left; pagesEl.scrollTop = top; scheduleWindows(); }
}

function makePageView(page, i) {
  const div = el('div', { class: 'page' });
  const live = el('canvas', { class: 'live' }), hit = el('div', { class: 'hit' });
  live.width = live.height = 0;
  const sheet = el('div', { class: 'sheet' }, live);
  div.append(sheet, hit, el('span', { class: 'pageNo' }, String(i + 1)));
  const pv = { page, div, sheet, live, hit, tiles: new Map(), old: [], back: null, scale: 1, want: 1, cssW: 1, vis: null, liveKey: '', skip: null };
  attachInput(pv);
  return pv;
}
function dropTile(pv, key) {
  const t = pv.tiles.get(key);
  if (!t) return;
  pv.tiles.delete(key); tileCount--;
  t.c.remove();
  if (tilePool.length < 24) tilePool.push(t.c); else { t.c.width = 0; t.c.height = 0; }
}
function freeCanvas(c) { c.remove(); if (tilePool.length < 24) tilePool.push(c); else { c.width = 0; c.height = 0; } }
// the tiles of an earlier size, kept (stretched) until the new ones are all drawn
function dropOld(pv) { for (const t of pv.old) freeCanvas(t.c); pv.old = []; }
function dropBack(pv) { if (pv.back) { for (const t of pv.back.tiles.values()) { freeCanvas(t.c); backCount--; } pv.back = null; } }
function releaseView(pv) {
  dropOld(pv); dropBack(pv);
  for (const k of [...pv.tiles.keys()]) dropTile(pv, k);
  pv.live.width = 0; pv.live.height = 0; pv.liveKey = ''; pv.vis = null;
}

// sizes the pages; their drawing follows (right away, or once a zoom settles: until then it is stretched)
const laidOut = { w: 0, h: 0 };   // the size of the pages' box when they were last sized
function layoutPages(settleLater) {
  laidOut.w = $('pages').clientWidth; laidOut.h = $('pages').clientHeight;
  const avail = Math.min(laidOut.w - 24, 1100);
  const cssW = Math.max(280, Math.round(avail * prefs.zoom));
  const dpr = pageDpr();
  for (const pv of pageViews) {
    const cssH = Math.round(cssW * ph(pv.page) / W);
    pv.div.style.width = cssW + 'px';
    pv.div.style.height = cssH + 'px';
    pv.div.style.background = PAPERS[pv.page.paper] || '#fff';
    pv.cssW = cssW;
    pv.want = cssW * dpr / W;
    for (const t of pv.tiles.values()) placeTile(pv, t);
    for (const t of pv.old) placeTile(pv, t);
    if (pv.back) for (const t of pv.back.tiles.values()) placeTile(pv, t);
    if (pv.liveKey) placeLive(pv);
  }
  if (selection) showSelectionBox();
  clearTimeout(zoomTimer); zoomTimer = 0;
  if (settleLater) {
    zoomTimer = setTimeout(settleZoom, 140);
    // zooming out uncovers paper the drawn tiles don't reach: draw it now (zooming in just stretches them)
    if (!backFrame) backFrame = requestAnimationFrame(fillBack);
  } else updateWindows();
}
// while zooming out: the page around what was drawn, a little less sharp, under the drawn tiles,
// a few tiles a frame (only the ones newly uncovered)
function fillBack() {
  backFrame = 0;
  if (!current || !zoomTimer) return;
  const vr = $('pages').getBoundingClientRect();
  const t0 = performance.now();
  let more = false;
  for (const pv of pageViews) {
    const r = pv.div.getBoundingClientRect();
    if (!r.width || r.bottom < vr.top || r.top > vr.bottom || r.right < vr.left || r.left > vr.right) continue;
    const drawn = pv.tiles.size || pv.old.length;
    if (drawn && pv.want >= pv.scale * 0.97 && !pv.back) continue;           // zooming in: the stretched tiles cover it
    // half as sharp: it is only seen while the fingers move
    if (pv.back && (pv.want < pv.back.scale * 1.2 || pv.want > pv.back.scale * 3.2)) dropBack(pv);
    if (!pv.back) pv.back = { scale: pv.want * 0.5, tiles: new Map() };
    const b = pv.back;
    // where the sharp tiles already are (page units), nothing is needed under them
    let cov = null;
    for (const t of pv.tiles.values()) {
      if (t.dirty) continue;
      const x0 = t.tx * TILE / t.scale, y0 = t.ty * TILE / t.scale, x1 = (t.tx + 1) * TILE / t.scale, y1 = (t.ty + 1) * TILE / t.scale;
      cov = cov ? [Math.min(cov[0], x0), Math.min(cov[1], y0), Math.max(cov[2], x1), Math.max(cov[3], y1)] : [x0, y0, x1, y1];
    }
    tilesIn(pageArea(pv, r, vr, 0.1, b.scale), (tx, ty) => {
      const key = tx + ',' + ty;
      if (b.tiles.has(key) || more) return;
      if (cov && tx * TILE / b.scale >= cov[0] && ty * TILE / b.scale >= cov[1] && (tx + 1) * TILE / b.scale <= cov[2] && (ty + 1) * TILE / b.scale <= cov[3]) return;
      if (performance.now() - t0 > 9 || backCount > 48) { more = backCount <= 48; return; }
      const c = tilePool.pop() || el('canvas', { class: 'tile' });
      if (c.width !== TILE) { c.width = TILE; c.height = TILE; }
      const t = { c, tx, ty, scale: b.scale, dirty: true };
      b.tiles.set(key, t); backCount++;
      pv.sheet.insertBefore(c, pv.sheet.firstChild);
      placeTile(pv, t);
      drawTile(pv, t);
    });
  }
  if (more) backFrame = requestAnimationFrame(fillBack);
}
function settleZoom() { clearTimeout(zoomTimer); zoomTimer = 0; updateWindows(); }
let settleFrame = 0;
// a new size (turning the iPad, split view): the same spot stays in the middle of the screen. While the app is
// away, iOS resizes and turns it for its app-switcher picture: that is left alone, and coming back puts
// everything where it was.
const away = { view: null, until: 0, pending: false, hidden: false, at: 0 };
function pagesView() {
  const p = $('pages');
  return { w: p.clientWidth, h: p.clientHeight, left: p.scrollLeft, top: p.scrollTop, zoom: prefs.zoom };
}
function putView(v) {
  const p = $('pages');
  if (Math.abs(prefs.zoom - v.zoom) > 0.0005) {
    prefs.zoom = v.zoom; savePrefs();
    const zz = Math.round(v.zoom * 100);
    $('zoomLabel').textContent = zz + '%'; $('zoomSlider').value = zz;
  }
  layoutPages();
  p.scrollLeft = v.left; p.scrollTop = v.top;
  scheduleWindows();
}
function resized() {
  if (!current) return;
  // hidden, or just going (iOS may turn it for its picture a moment before it says so)
  if (document.visibilityState === 'hidden' || (away.until === Infinity && performance.now() - away.at < 1000)) { away.pending = true; return; }
  const p = $('pages'), v = away.view;
  // back at the size it was left at: exactly where it was
  if (v && performance.now() < away.until && p.clientWidth === v.w && p.clientHeight === v.h) { putView(v); return; }
  commitText();
  const w0 = pageViews.length ? pageViews[0].div.offsetWidth : 0;
  // the middle of the screen as it was (the box already has its new size here)
  const cx = p.scrollLeft + (laidOut.w || p.clientWidth) / 2, cy = p.scrollTop + (laidOut.h || p.clientHeight) / 2;
  layoutPages();
  const k = w0 ? pageViews[0].div.offsetWidth / w0 : 1;
  p.scrollLeft = cx * k - p.clientWidth / 2;
  p.scrollTop = cy * k - p.clientHeight / 2;
  // out of focus but on the screen (Split View): this is where it is now
  if (away.until === Infinity) away.view = pagesView();
}
window.addEventListener('resize', resized);
// leaving (the app loses focus first, then is hidden) and coming back
function leaving() {
  // a finger that went to the home screen never lifted here: it mustn't turn the next touch into a pinch
  pinch.pts.clear(); pinch.down.clear(); palmPointers.clear(); pinch.on = false; pinch.manualPan = false;
  if (!current || away.until === Infinity) return;
  away.view = pagesView(); away.until = Infinity; away.pending = false; away.hidden = false; away.at = performance.now();
  // still on the screen after all (Split View): a size held back meanwhile is used now
  setTimeout(() => { if (away.until === Infinity && !away.hidden && away.pending && document.visibilityState === 'visible') { away.pending = false; resized(); } }, 1100);
}
function back() {
  pinch.pts.clear(); pinch.down.clear(); palmPointers.clear(); pinch.on = false; pinch.manualPan = false;
  if (away.until !== Infinity) return;
  // only out of focus (another window on a computer): the pages may have been scrolled meanwhile
  if (!away.hidden) { away.until = 0; away.view = null; if (away.pending && current) { away.pending = false; resized(); } return; }
  const v = away.view;
  away.until = performance.now() + 2500;
  if (!v || !current) return;
  const p = $('pages');
  if (p.clientWidth === v.w && p.clientHeight === v.h) putView(v);
  else if (away.pending) resized();
  away.pending = false;
  // iOS can still be putting the size back for a moment
  requestAnimationFrame(() => { if (current && p.clientWidth === v.w && p.clientHeight === v.h && (p.scrollLeft !== v.left || p.scrollTop !== v.top)) putView(v); });
}
document.addEventListener('visibilitychange', () => {
  if (document.visibilityState === 'hidden') {
    // out of focus for a while before (Split View, the calculator): the spot is the one now
    if (current && away.until === Infinity && !away.pending && performance.now() - away.at > 1000) away.view = pagesView();
    leaving(); away.hidden = true;
  } else back();
});
window.addEventListener('blur', () => { if (document.activeElement && document.activeElement.tagName === 'IFRAME') return; leaving(); });
window.addEventListener('focus', () => { if (document.visibilityState === 'visible') back(); });
$('pages').addEventListener('scroll', () => scheduleWindows(), { passive: true });
function scheduleWindows() { if (!winFrame) winFrame = requestAnimationFrame(() => { winFrame = 0; updateWindows(); }); }

// CSS pixels for device pixels drawn at the tiles' scale (while a zoom settles, they stretch)
const cssPer = (pv, t) => pv.want / (t ? t.scale : pv.scale) / pageDpr();
// moved and stretched with a transform: no layout while zooming
function placeTile(pv, t) {
  const d = pageDpr(), f = pv.want / t.scale, z = TILE * f / d;
  t.c.style.cssText = `width:${TILE / d}px;height:${TILE / d}px;transform-origin:0 0;transform:translate(${t.tx * z}px,${t.ty * z}px)${f === 1 ? '' : ` scale(${f})`}`;
}

// the part of a page on the screen (m: and this much of the screen around it), in device pixels at its new scale
function pageArea(pv, r, vr, m, scale) {
  const k = W / r.width;   // page units per CSS pixel
  const s = scale || pv.want, pw = W * s, phh = ph(pv.page) * s;
  const a = [Math.max(0, (vr.left - m * vr.width - r.left) * k * s), Math.max(0, (vr.top - m * vr.height - r.top) * k * s),
    Math.min(pw, (vr.right + m * vr.width - r.left) * k * s), Math.min(phh, (vr.bottom + m * vr.height - r.top) * k * s)];
  return a[2] > a[0] && a[3] > a[1] ? a : null;
}
function tilesIn(a, fn) {
  if (!a) return;
  for (let ty = Math.floor(a[1] / TILE); ty * TILE < a[3]; ty++) for (let tx = Math.floor(a[0] / TILE); tx * TILE < a[2]; tx++) fn(tx, ty);
}

// draws the tiles on the screen now; the ones near it a little later; lets go of the far ones
// all: draw every tile on the screen now (before writing); otherwise after a zoom the sharp tiles come a
// few a frame, the middle of the screen first, over the stretched ones
function updateWindows(all) {
  if (!current || !pageViews.length || zoomTimer) return;
  const vr = $('pages').getBoundingClientRect();
  if (!vr.width || !vr.height) return;
  const writing = activePointer && activePointer.pv;
  const t0 = performance.now();
  settling = false;
  for (const pv of pageViews) {
    const r = pv.div.getBoundingClientRect();
    if (!r.width) continue;
    if (r.bottom < vr.top - TILE_KEEP * vr.height || r.top > vr.bottom + TILE_KEEP * vr.height || r.right < vr.left - vr.width || r.left > vr.right + vr.width) {
      if (pv.tiles.size && pv !== writing) releaseView(pv);
      continue;
    }
    const vis = pageArea(pv, r, vr, 0);
    pv.vis = vis;
    if (pv === writing && pv.scale === pv.want && !pv.old.length) continue;
    if (pv.scale !== pv.want) {
      // the old size stays on the screen (stretched) until the new one covers it
      // (only the ones on the screen: canvas memory is scarce on an iPad)
      for (const [k, t] of [...pv.tiles]) {
        if (t.scale === pv.want) continue;
        pv.tiles.delete(k); tileCount--;
        const a = pageArea(pv, r, vr, 0, t.scale);
        if (a && t.tx * TILE < a[2] && (t.tx + 1) * TILE > a[0] && t.ty * TILE < a[3] && (t.ty + 1) * TILE > a[1]) pv.old.push(t); else freeCanvas(t.c);
      }
      if (pv.old.length > 48) for (const t of pv.old.splice(0, pv.old.length - 48)) freeCanvas(t.c);
    }
    pv.scale = pv.want;
    const need = [];
    tilesIn(vis, (tx, ty) => { const t = pv.tiles.get(tx + ',' + ty); if (!t || t.dirty) need.push([tx, ty]); });
    if (need.length && (pv.old.length || pv.back) && !all) {
      const cx = (vis[0] + vis[2]) / 2 / TILE - 0.5, cy = (vis[1] + vis[3]) / 2 / TILE - 0.5;
      need.sort((a, b) => Math.hypot(a[0] - cx, a[1] - cy) - Math.hypot(b[0] - cx, b[1] - cy));
    }
    let done = true;
    for (const [tx, ty] of need) {
      if (!all && (pv.old.length || pv.back) && performance.now() - t0 > 10) { done = false; break; }
      ensureTile(pv, tx, ty);
    }
    if (done) { dropOld(pv); dropBack(pv); } else settling = true;
    // far tiles go (and if there are too many, the furthest)
    const keep = pageArea(pv, r, vr, TILE_KEEP);
    for (const [k, t] of [...pv.tiles]) {
      if (!keep || t.tx * TILE > keep[2] || (t.tx + 1) * TILE < keep[0] || t.ty * TILE > keep[3] || (t.ty + 1) * TILE < keep[1]) dropTile(pv, k);
    }
    if (pv.liveKey) liveCtx(pv);
  }
  if (tileCount > TILE_MAX) trimTiles(vr);
  if (settling) { if (!settleFrame) settleFrame = requestAnimationFrame(() => { settleFrame = 0; updateWindows(); }); }
  else if (!aheadFrame) aheadFrame = requestAnimationFrame(drawAhead);
}
function trimTiles(vr) {
  const all = [];
  for (const pv of pageViews) {
    if (!pv.tiles.size) continue;
    const r = pv.div.getBoundingClientRect(), k = r.width / (W * pv.scale);
    const cx = (vr.left + vr.right) / 2, cy = (vr.top + vr.bottom) / 2;
    for (const [key, t] of pv.tiles) all.push([Math.hypot(r.left + (t.tx + 0.5) * TILE * k - cx, r.top + (t.ty + 0.5) * TILE * k - cy), pv, key]);
  }
  all.sort((a, b) => b[0] - a[0]);
  for (const [, pv, key] of all) { if (tileCount <= TILE_MAX) break; dropTile(pv, key); }
}
// the tiles just past the screen, a few each frame (scrolling then finds them drawn)
function drawAhead() {
  aheadFrame = 0;
  if (!current || zoomTimer || activePointer || settling) return;
  const vr = $('pages').getBoundingClientRect();
  const t0 = performance.now();
  let more = false;
  for (const pv of pageViews) {
    if (!pv.vis) continue;
    const r = pv.div.getBoundingClientRect();
    if (r.bottom < vr.top - vr.height || r.top > vr.bottom + vr.height) continue;
    tilesIn(pageArea(pv, r, vr, TILE_AHEAD), (tx, ty) => {
      if (tileCount >= TILE_MAX) return;
      const t = pv.tiles.get(tx + ',' + ty);
      if (t && !t.dirty && t.scale === pv.scale) return;
      if (performance.now() - t0 > 6) { more = true; return; }
      ensureTile(pv, tx, ty);
    });
  }
  if (more) aheadFrame = requestAnimationFrame(drawAhead);
}
function ensureTile(pv, tx, ty) {
  const key = tx + ',' + ty;
  let t = pv.tiles.get(key);
  if (t && !t.dirty && t.scale === pv.scale) return t;
  if (!t || t.scale !== pv.scale) {
    if (t) { pv.tiles.delete(key); tileCount--; t.c.remove(); tilePool.push(t.c); }
    const c = tilePool.pop() || el('canvas', { class: 'tile' });
    if (c.width !== TILE) { c.width = TILE; c.height = TILE; }
    t = { c, tx, ty, scale: pv.scale, dirty: true };
    pv.tiles.set(key, t); tileCount++;
    pv.sheet.insertBefore(c, pv.live);
    placeTile(pv, t);
  }
  drawTile(pv, t);
  return t;
}
function tileCtx(t) {
  const ctx = t.c.getContext('2d');
  ctx.setTransform(1, 0, 0, 1, -t.tx * TILE, -t.ty * TILE);
  return ctx;
}
function drawTile(pv, t) {
  const ctx = t.c.getContext('2d');
  ctx.setTransform(1, 0, 0, 1, 0, 0);
  ctx.clearRect(0, 0, TILE, TILE);
  ctx.setTransform(1, 0, 0, 1, -t.tx * TILE, -t.ty * TILE);
  const s = t.scale;
  const hide = new Set(pv.skip || []);
  if (editing && editing.pv === pv) hide.add(editing.orig);
  renderPage(ctx, pv.page, s, hide, () => repaint(pv), [t.tx * TILE / s, t.ty * TILE / s, (t.tx + 1) * TILE / s, (t.ty + 1) * TILE / s]);
  t.dirty = false;
}
const tileHits = (t, box) => !box || (t.tx * TILE / t.scale <= box[2] && (t.tx + 1) * TILE / t.scale >= box[0] && t.ty * TILE / t.scale <= box[3] && (t.ty + 1) * TILE / t.scale >= box[1]);

// something on the page changed: its tiles again (box: only where it changed, in page units);
// skip: things not drawn (being moved)
function paintPage(pv, skip, box) {
  pv.skip = skip || null;
  if (pv.scale !== pv.want) { for (const t of pv.tiles.values()) t.dirty = true; scheduleWindows(); return; }
  const vis = pv.vis;
  for (const [k, t] of [...pv.tiles]) {
    if (!tileHits(t, box)) continue;
    const onScreen = vis && t.tx * TILE < vis[2] && (t.tx + 1) * TILE > vis[0] && t.ty * TILE < vis[3] && (t.ty + 1) * TILE > vis[1];
    if (onScreen) drawTile(pv, t); else dropTile(pv, k);
  }
  if (!aheadFrame) aheadFrame = requestAnimationFrame(drawAhead);
}
function repaint(pv) { paintPage(pv, pv.skip); }
// a new stroke on top of the page: drawn on the tiles it covers (nothing else is drawn again)
function inkOnPage(pv, st) {
  const b = strokeBox(st), dark = isDarkPaper(pv.page.paper);
  for (const t of pv.tiles.values()) if (t.scale === pv.scale && tileHits(t, b)) drawStroke(tileCtx(t), st, pv.scale, dark);
}
// before a stroke: a zoom that is still settling is drawn now (the stroke is drawn at the new size)
function settleNow() { if (zoomTimer || settling) { clearTimeout(zoomTimer); zoomTimer = 0; updateWindows(true); } }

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
  current.pages.splice(at, 0, newPage(template || (last.bg ? current.template : last.template) || current.template, last.paper || current.paper,
    last.bg ? current.size : (last.size || current.size)));
  changed();
  buildPages();
  const pv = pageViews[at];
  if (pv) pv.div.scrollIntoView({ behavior: 'smooth', block: 'start' });
}

// ---- undo / redo: a step remembers the page's contents (or the list of pages) before it

function snapshot(step) {
  if (step.kind === 'pages') return { kind: 'pages', pages: current.pages.slice() };
  if (step.kind === 'multi') return { kind: 'multi', snaps: step.idxs.map((idx) => snapshot({ kind: 'page', idx })) };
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
  if (snap.kind === 'multi') { snap.snaps.forEach(restore); return; }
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
  if (snap.kind === 'multi') {
    const idxs = snap.snaps.map((x) => current.pages.findIndex((p) => p.id === x.id));
    if (idxs.some((i) => i < 0)) return;
    to.push(snapshot({ kind: 'multi', idxs }));
  } else to.push(snap.kind === 'pages' ? snapshot({ kind: 'pages' }) : snapshot({ kind: 'page', idx }));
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
  if (!current || e.target.tagName === 'INPUT' || e.target.tagName === 'TEXTAREA' || e.target.isContentEditable) return;
  if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === 'z') { e.preventDefault(); e.shiftKey ? redo() : undo(); }
  if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === 'y') { e.preventDefault(); redo(); }
  if ((e.key === 'Delete' || e.key === 'Backspace') && selection) { e.preventDefault(); deleteSelection(); }
  if (e.key === 'Enter' && shaping) { e.preventDefault(); finishShaping(); }
  if (e.key === 'Escape' && shaping) { e.preventDefault(); cancelShaping(); }
});

// ---- input -----------------------------------------------------------------------------------------

let penSeen = false;   // an Apple Pencil (or another pen) was used: fingers scroll unless set otherwise
let activePointer = null;

// ---- palm protection: the hand resting on the screen while the Pencil writes doesn't scroll, zoom or draw.
// A touch is the hand when: the Pencil is down (or was a moment ago, or hovers), the contact is wide, or it
// lands where the hand lies next to the Pencil (from the hand and wrist chosen, or measured: Calibrate).
// 'strict': while the Pencil is in use one finger does nothing; two fingers scroll and zoom.
prefs.palm = Object.assign({ mode: 'on', hand: 'right', wrist: 'below', zone: null }, prefs.palm);
const pen = { down: false, x: 0, y: 0, t: -1e9, td: -1e9 };   // t: any news (hovering too), td: touching the screen       // the Pencil: where it was last (touching or hovering), when
const palmPointers = new Map();     // id: { soft (only where the hand lies), t, x, y }
function notePen(e) {
  if (e.pointerType !== 'pen') {
    // a tap on the bars or a menu: the hand has left the page, so a touch there next is a finger
    if (e.type === 'pointerdown' && !pen.down && !(e.target.closest && e.target.closest('#pages'))) pen.t = pen.td = -1e9;
    return;
  }
  pen.x = e.clientX; pen.y = e.clientY; pen.t = performance.now();
  if (e.type !== 'pointermove' || e.buttons || pen.down) pen.td = pen.t;
  if (e.type === 'pointerdown') { pen.down = true; if (!penSeen) { penSeen = true; palmClass(); } }
  else if (e.type === 'pointerup' || e.type === 'pointercancel') pen.down = false;
}
for (const t of ['pointerdown', 'pointermove', 'pointerup', 'pointercancel']) document.addEventListener(t, notePen, { capture: true, passive: true });
// where the hand lies, from the Pencil's tip (CSS pixels): [left, top, right, bottom]
function palmZone() {
  const P = prefs.palm;
  if (P.zone) return P.zone;
  const L = P.hand === 'left', up = P.wrist === 'above';
  return [L ? -560 : -90, up ? -640 : -150, L ? 90 : 560, up ? 150 : 640];
}
const PALM_SIZE = 110;
const touchSize = (t) => Math.max(t.width || 0, t.height || 0, 2 * (t.radiusX || 0), 2 * (t.radiusY || 0));
function palmKind(x, y, size) {      // 2: surely the hand; 1: where the hand lies (unless a second finger joins); 0: a finger
  const P = prefs.palm;
  if (P.mode === 'off' || !penSeen) return 0;
  const ago = performance.now() - pen.t, agoDown = performance.now() - pen.td;
  // writing or just lifted: any other touch is the hand (a Pencil "down" with no news for 2 s lost its
  // lift: a worn tip, or a lift the iPad didn't report). Hovering: only where the hand lies (below).
  if ((pen.down && agoDown < 2000) || agoDown < 350) return 2;
  if (size > PALM_SIZE) return 2;                    // wide: a palm (an iPad fingertip is 40–70 px across)
  if (ago < 1500) {
    const z = palmZone(), dx = x - pen.x, dy = y - pen.y;
    if (dx >= z[0] && dx <= z[2] && dy >= z[1] && dy <= z[3]) return 1;
  }
  return 0;
}
function palmClass() { $('editorView').classList.toggle('palmStrict', prefs.palm.mode === 'strict' && penSeen); }
// the hand's touches: no scrolling (touchstart) and nothing else (pointerdown, decided in the pinch handler)
$('pages').addEventListener('touchstart', (e) => {
  let palm = false;
  for (const t of e.changedTouches) if (t.touchType !== 'stylus' && palmKind(t.clientX, t.clientY, touchSize(t)) === 2) palm = true;
  if (palm && e.cancelable) e.preventDefault();
}, { capture: true, passive: false });
// a hand already resting (and scrolling) when the Pencil comes down: it stops moving the page
$('pages').addEventListener('touchmove', (e) => {
  if (pinch.manualPan) { if (e.cancelable) e.preventDefault(); return; }
  if (prefs.palm.mode === 'off' || !pen.down || pinch.on || performance.now() - pen.td > 2000) return;
  if ([...e.changedTouches].every((t) => t.touchType === 'stylus')) return;
  if (e.cancelable) e.preventDefault();
}, { capture: true, passive: false });

let fingerTap = null;      // a finger down with the Select tool, not on the selection: a tap chooses
function fingerOnSelection(pv, e) {
  const [x, y] = toPage(pv, e);
  if (cropping) return cropping.pv === pv && !!cropHandleAt(x, y);
  return !!(selection && selection.pv === pv && (pointAt(x, y) || nearHandle(x, y) || insideBox(selection.box, x, y)));
}
function fingerMayDraw() {
  if (prefs.fingerDraw != null) return prefs.fingerDraw;
  return !penSeen;     // until a pen shows up, a finger writes (phones)
}

function toPage(pv, e) {
  const r = pv.div.getBoundingClientRect();
  return [(e.clientX - r.left) / r.width * W, (e.clientY - r.top) / r.height * ph(pv.page)];
}

function attachInput(pv) {
  const live = pv.hit;          // the page's input layer (over the drawing)
  // iPad Safari: stop the Pencil (and drawing fingers) from scrolling the page. Not for the text
  // tool: its tap has to stay a real tap, or the iPad won't open the keyboard.
  live.addEventListener('touchstart', (e) => {
    const stylus = [...e.changedTouches].some((t) => t.touchType === 'stylus');
    if (stylus) penSeen = true;
    if (prefs.tool === 'text' || prefs.readOnly || prefs.tool === 'hand') return;     // the Pencil scrolls
    if (stylus) { e.preventDefault(); return; }
    if (fingerMayDraw() && e.touches.length === 1) e.preventDefault();
    // a finger on what the Select tool chose: it moves that, not the page
    else if (prefs.tool === 'lasso' && e.touches.length === 1 && fingerOnSelection(pv, e.changedTouches[0])) e.preventDefault();
  }, { passive: false });
  live.addEventListener('touchmove', (e) => { if (activePointer) e.preventDefault(); }, { passive: false });

  // the text tool: a tap places (or opens) a box right there, with the keyboard
  live.addEventListener('click', (e) => {
    if (prefs.tool !== 'text' || prefs.readOnly) return;
    const [x, y] = toPage(pv, e);
    const table = tableAt(pv, x, y);
    if (table) {                      // a table: write in the cell
      if (editing) commitText();
      const [r, c] = cellAt(table, x, y);
      startCell(pv, table, r, c);
      return;
    }
    if (tableEdit) { finishTable(); return; }       // a tap away finishes the table
    if (editing) {
      const t = editing.t;
      const inside = editing.pv === pv && x >= t.x - padOf(t) && x <= t.x + t.w + padOf(t) && y >= t.y - padOf(t) && y <= t.y + textHeight(t) + padOf(t);
      if (inside) { if (editing.away) { panelOpen = false; writerBack(true); buildToolbar(); } else editing.ta.focus(); return; }
      commitText();        // a tap away finishes the box; the next tap starts a new one
      return;
    }
    startText(pv, x, y);
  });

  live.addEventListener('pointerdown', (e) => {
    if (e.pointerType === 'pen') penSeen = true;
    lastInk = performance.now();
    if (prefs.tool === 'text' || prefs.readOnly || prefs.tool === 'hand' || pinch.on) return;
    if (e.pointerType === 'touch' && (!fingerMayDraw() || pinch.pts.size > 1 || palmPointers.has(e.pointerId))) {
      // a finger with the Select tool: it moves what is chosen (or crops), and a tap chooses
      const onSel = prefs.tool === 'lasso' && pinch.pts.size <= 1 && !palmPointers.has(e.pointerId) && fingerOnSelection(pv, e);
      if (!onSel) {
        if (prefs.tool === 'lasso' && pinch.pts.size <= 1 && !palmPointers.has(e.pointerId)) fingerTap = { id: e.pointerId, x: e.clientX, y: e.clientY, t: performance.now(), pv };
        return;
      }
    }
    if (e.button > 0) return;
    if (activePointer) {
      // its lift never came (a worn Pencil tip, a lost event): that stroke ends here, this one starts
      if (activePointer.id === e.pointerId || performance.now() - (activePointer.seen || 0) > 600 || e.pointerType === 'pen') {
        const a = activePointer; activePointer = null;
        try { end(a, false, null); } catch (err) { /* */ }
      } else return;
    }
    settleNow();
    if (prefs.tool === 'laser') {
      e.preventDefault();
      try { live.setPointerCapture(e.pointerId); } catch (err) { /* */ }
      activePointer = { id: e.pointerId, pv, tool: 'laser', pts: [] };
      laserAdd(pv, ...toPage(pv, e));
      return;
    }
    // writing: the floating menu makes room (it comes back with a tap on the tool)
    if (panelOpen && !shaping && prefs.tool !== 'lasso') { panelOpen = false; $('options').hidden = true; }
    e.preventDefault();
    try { live.setPointerCapture(e.pointerId); } catch (err) { /* not capturable: the stroke still works */ }
    activePointer = { id: e.pointerId, pv, tool: prefs.tool, pts: [], seen: performance.now(), touch: e.pointerType === 'touch' };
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
    lastInk = activePointer.seen = performance.now();
    const evs = e.getCoalescedEvents ? e.getCoalescedEvents() : [e];
    for (const ce of (evs.length ? evs : [e])) move(activePointer, ce);
  });
  live.addEventListener('pointerup', (e) => {
    const ft = fingerTap;
    fingerTap = null;
    if (!ft || ft.id !== e.pointerId || ft.pv !== pv || prefs.tool !== 'lasso' || pinch.on) return;
    if (Math.hypot(e.clientX - ft.x, e.clientY - ft.y) > 12 || performance.now() - ft.t > 600) return;
    const [x, y] = toPage(pv, e);
    if (cropping) { finishCrop(true); return; }
    if (!tapSelect(pv, x, y)) clearSelection();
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
// the live layer (the stroke being written, the lasso, the eraser...): over the part of the page on the screen
function placeLive(pv) {
  const v = pv.liveArea, k = cssPer(pv, { scale: pv.liveScale });
  if (!v) return;
  pv.live.style.cssText = `left:${v[0] * k}px;top:${v[1] * k}px;width:${(v[2] - v[0]) * k}px;height:${(v[3] - v[1]) * k}px`;
}
function liveCtx(pv) {
  const c = pv.live;
  if (!pv.vis) { if (!pv.liveKey) scheduleWindows(); return c.getContext('2d'); }
  const v = pv.vis.map((x, i) => (i < 2 ? Math.floor(x) : Math.ceil(x))), key = v.join(',') + '@' + pv.scale;
  if (pv.liveKey !== key) {
    c.width = v[2] - v[0]; c.height = v[3] - v[1];
    pv.liveKey = key; pv.liveArea = v; pv.liveScale = pv.scale;
    placeLive(pv);
    c.getContext('2d').setTransform(1, 0, 0, 1, -v[0], -v[1]);
  }
  return c.getContext('2d');
}
function clearLive(pv) {
  const ctx = liveCtx(pv);
  ctx.save(); ctx.setTransform(1, 0, 0, 1, 0, 0); ctx.clearRect(0, 0, pv.live.width, pv.live.height); ctx.restore();
}

let shaping = null;   // a shape that takes several taps (a grid, curves, polylines...): { pv, ink }

function begin(a, e) {
  const [x, y] = toPage(a.pv, e);
  a.last = [x, y];
  a.start = [x, y];
  if (a.tool === 'lasso') {
    if (cropping) {
      const h = cropping.pv === a.pv && cropHandleAt(x, y);
      if (h) { a.mode = 'crop'; a.ch = h; a.r0 = cropping.r.slice(); } else { a.mode = 'none'; finishCrop(true); }
      return;
    }
    const pt = selection && selection.pv === a.pv && pointAt(x, y);
    if (pt) { a.mode = 'point'; a.point = pt; return; }
    if (selection && selection.pv === a.pv && nearHandle(x, y)) { a.mode = 'resize'; return; }
    if (selection && selection.pv === a.pv && insideBox(selection.box, x, y)) { a.mode = 'move'; a.dx = 0; a.dy = 0; return; }
    clearSelection();
    a.pts.push(x, y);
    return;
  }
  if (a.tool === 'eraser') { a.snap = snapshot({ kind: 'page', idx: pageIdx(a.pv.page) }); a.erased = 0; eraseAt(a, x, y); return; }
  if (!ink) { toast('The pens are still loading…'); a.tool = 'none'; return; }
  if (a.tool === 'shaper' && JS_SHAPES.has(prefs.rn.shaper.shape)) {     // dragged from corner to corner
    if (shaping) cancelShaping();
    a.js = true; a.style = rnStyle('shaper');
    return;
  }
  const pr = pressure(e);
  if (a.tool === 'shaper' && shaping && shaping.pv === a.pv) {     // the next tap of a shape
    a.ink = shaping.ink;
  } else {
    if (shaping) cancelShaping();
    const kind = a.tool === 'brush' ? 'path:' + (curPen().builder || 'modeled') : 'shape:' + prefs.rn.shaper.shape;
    a.style = rnStyle(a.tool);
    try { a.ink = new ink.Ink(kind, JSON.stringify(a.style), a.tool === 'shaper' ? rnConstraints() : '', x, y, pr); }
    catch (err) { toast('That didn’t work: ' + err); a.tool = 'none'; return; }
    a.inkKind = kind;
    if (a.tool === 'brush' && prefs.holdShape !== false) { a.raw = [x, y]; holdWatch(a, x, y); }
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
  if (a.tool === 'laser') { laserAdd(a.pv, x, y); return; }
  if (a.tool === 'lasso') {
    if (a.mode === 'point') { dragPoint(a, x, y); return; }
    if (a.mode === 'crop') { dragCrop(a, x, y); return; }
    if (a.mode === 'none') return;
    if (a.mode === 'move') { a.dx = x - a.start[0]; a.dy = y - a.start[1]; a.tgt = pageAt(e.clientX, e.clientY) || a.pv; drawTransformed(a, a.dx, a.dy, 1); return; }
    if (a.mode === 'resize') {
      const b = selection.box;
      a.k = Math.max(0.1, Math.max((x - b[0]) / (b[2] - b[0]), (y - b[1]) / (b[3] - b[1])));
      drawTransformed(a, 0, 0, a.k); return;
    }
    a.pts.push(x, y); drawLasso(a); return;
  }
  if (a.tool === 'eraser') { eraseAt(a, x, y); return; }
  if (a.js) {
    a.jsJ = jsShape(a, x, y, e.shiftKey);
    if (!a.frame) a.frame = requestAnimationFrame(() => {
      a.frame = 0; clearLive(a.pv);
      if (a.jsJ) try { drawOps(liveCtx(a.pv), compileOps(JSON.parse(ink.render(JSON.stringify(a.jsJ)))), a.pv.scale, isDarkPaper(a.pv.page.paper)); } catch (err) { /* */ }
    });
    return;
  }
  if (!a.ink) return;
  if (a.snapped) { if (Math.hypot(x - a.holdAt[0], y - a.holdAt[1]) > 3 / a.pv.scale) adjustSnap(a, x, y); return; }
  if (Math.hypot(x - a.last[0], y - a.last[1]) < 0.3) return;
  a.last = [x, y];
  if (a.raw) { a.raw.push(x, y); if (Math.hypot(x - a.holdAt[0], y - a.holdAt[1]) > 2.5 / a.pv.scale) holdWatch(a, x, y); }
  inkEvent(a, 0, x, y, pressure(e), e.shiftKey);
}

function end(a, cancelled, e) {
  const pv = a.pv;
  if (a.tool === 'laser') return;
  if (a.tool === 'eraser') {
    if (a.erased) { pushSnap(a.snap); changed(); }
    return;
  }
  if (a.tool === 'lasso') {
    clearLive(pv);
    if (a.mode === 'point') { endPoint(a); return; }
    if (a.mode === 'crop' || a.mode === 'none') return;
    if (a.mode === 'move') { finishTransform(a, a.dx || 0, a.dy || 0, 1); return; }
    if (a.mode === 'resize') { finishTransform(a, 0, 0, a.k || 1); return; }
    // a tap (a lasso too small to circle anything): the thing under it
    let x0 = Infinity, y0 = Infinity, x1 = -Infinity, y1 = -Infinity;
    for (let i = 0; i < a.pts.length; i += 2) { x0 = Math.min(x0, a.pts[i]); x1 = Math.max(x1, a.pts[i]); y0 = Math.min(y0, a.pts[i + 1]); y1 = Math.max(y1, a.pts[i + 1]); }
    if (a.pts.length && Math.max(x1 - x0, y1 - y0) < 10 * W / pv.div.clientWidth) { tapSelect(pv, a.pts[0], a.pts[1]); return; }
    selectInLasso(pv, a.pts);
    return;
  }
  if (a.js) {
    if (a.frame) { cancelAnimationFrame(a.frame); a.frame = 0; }
    clearLive(pv);
    const j = e ? jsShape(a, ...toPage(pv, e), e.shiftKey) : a.jsJ;
    if (j && !cancelled) keepShape(pv, j, false);
    return;
  }
  if (a.holdT) { clearTimeout(a.holdT); a.holdT = 0; }
  if (!a.ink) return;
  if (a.frame) { cancelAnimationFrame(a.frame); a.frame = 0; }
  if (cancelled && a.tool === 'brush') { a.ink.event(3, 0, 0, 0, false); clearLive(pv); return; }
  if (a.snapped) {          // held still: the clean shape goes on the page instead of the scribble
    a.ink.event(3, 0, 0, 0, false); a.ink.free(); clearLive(pv);
    keepShape(pv, a.snapped.j, a.snapped.hl);
    return;
  }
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
  keepInk(pv, a.ink, a.tool === 'brush' && curPen().style === 'marker');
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
  if (hl) paintPage(pv, null, unionBox(strokes));
  else for (const st of strokes) inkOnPage(pv, st);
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

// ---- shapes from handwriting: draw, then hold the pen still and the scribble becomes a clean shape
// (a line, an arrow, a rectangle, a circle or ellipse, a triangle, a polygon). Moving on after it
// snapped stretches it (a line follows the pen; a closed shape grows from its centre).

const HOLD_MS = 550;
function holdWatch(a, x, y) {
  a.holdAt = [x, y];
  if (a.holdT) clearTimeout(a.holdT);
  a.holdT = setTimeout(() => { a.holdT = 0; if (activePointer === a && a.ink && !a.snapped) trySnap(a); }, HOLD_MS);
}
function trySnap(a) {
  const r = recognizeShape(a.raw);
  if (!r) return;
  const pen = curPen();
  const st = JSON.parse(ink.default_style('smooth'));
  Object.assign(st.smooth, { stroke_width: Math.max(0.3, Math.min(pen.width, 40)), stroke_color: rgba(pen.color, pen.opacity), pressure_curve: 'const', line_cap: pen.style === 'marker' ? 'straight' : 'rounded' });
  a.snapped = { kind: r.kind, p: r.p, style: JSON.stringify(st), hl: pen.style === 'marker', name: r.name };
  a.snapBase = r.p.slice();
  a.holdAt = a.last.slice();
  renderSnap(a);
  if (navigator.vibrate) try { navigator.vibrate(8); } catch (e) { /* */ }
}
function renderSnap(a) {
  const sn = a.snapped;
  try { sn.j = JSON.parse(ink.make_shape(sn.kind, new Float64Array(sn.p), sn.style)); } catch (e) { a.snapped = null; return; }
  clearLive(a.pv);
  try { drawOps(liveCtx(a.pv), compileOps(JSON.parse(ink.render(JSON.stringify(sn.j)))), a.pv.scale, isDarkPaper(a.pv.page.paper)); } catch (e) { /* */ }
}
// after the snap the pen still moves: a line's end follows it; a closed shape scales around its centre
function adjustSnap(a, x, y) {
  const sn = a.snapped, b = a.snapBase;
  if (sn.kind === 'line' || sn.kind === 'arrow') { sn.p = [b[0], b[1], x, y]; snapAngle(sn.p); }
  else {
    const c = shapeCenter(sn.kind, b);
    const d0 = Math.hypot(a.holdAt[0] - c[0], a.holdAt[1] - c[1]) || 1, d1 = Math.hypot(x - c[0], y - c[1]);
    const k = Math.max(0.05, d1 / d0);
    if (sn.kind === 'rectangle' || sn.kind === 'ellipse') sn.p = [b[0], b[1], b[2] * k, b[3] * k, b[4]];
    else sn.p = b.map((v, i) => (i % 2 ? c[1] + (v - c[1]) * k : c[0] + (v - c[0]) * k));
  }
  renderSnap(a);
}
function shapeCenter(kind, p) {
  if (kind === 'rectangle' || kind === 'ellipse') return [p[0], p[1]];
  let sx = 0, sy = 0; const n = p.length / 2;
  for (let i = 0; i < p.length; i += 2) { sx += p[i]; sy += p[i + 1]; }
  return [sx / n, sy / n];
}
function snapAngle(p) {           // nearly level, upright or diagonal: exactly so
  const dx = p[2] - p[0], dy = p[3] - p[1], len = Math.hypot(dx, dy), ang = Math.atan2(dy, dx);
  const step = Math.PI / 4, near = Math.round(ang / step) * step;
  if (Math.abs(ang - near) < 0.07) { p[2] = p[0] + Math.cos(near) * len; p[3] = p[1] + Math.sin(near) * len; }
}
function keepShape(pv, j, hl) {
  pushUndo({ kind: 'page', idx: pageIdx(pv.page) });
  const s = rnStroke(j, hl);
  pv.page.strokes.push(s);
  if (hl) paintPage(pv, null, strokeBox(s)); else inkOnPage(pv, s);
  changed();
}

// the recognizer: pts = [x, y, x, y, ...] of one stroke. { kind, p, name } or null
function recognizeShape(raw) {
  const P = [];
  for (let i = 0; i < raw.length; i += 2) P.push([raw[i], raw[i + 1]]);
  if (P.length < 4) return null;
  let L = 0, minX = Infinity, minY = Infinity, maxX = -Infinity, maxY = -Infinity;
  for (let i = 0; i < P.length; i++) {
    if (i) L += Math.hypot(P[i][0] - P[i - 1][0], P[i][1] - P[i - 1][1]);
    minX = Math.min(minX, P[i][0]); maxX = Math.max(maxX, P[i][0]); minY = Math.min(minY, P[i][1]); maxY = Math.max(maxY, P[i][1]);
  }
  const diag = Math.hypot(maxX - minX, maxY - minY);
  if (L < 12 || diag < 8) return null;
  const first = P[0];
  let last = P[P.length - 1];
  let gap = Math.hypot(last[0] - first[0], last[1] - first[1]);
  // gone round past the start (overshoot): cut it where it comes back closest to the start
  let cut = P.length - 1, acc = 0, best = gap;
  for (let i = 1; i < P.length; i++) {
    acc += dist(P[i], P[i - 1]);
    if (acc > 0.6 * L) { const d = dist(P[i], first); if (d < best) { best = d; cut = i; } }
  }
  const tail = P.length - 1 - cut;
  if (best < 0.6 * gap || tail > 0 && best < Math.max(0.22 * Math.max(maxX - minX, maxY - minY), 6) && best < gap) {
    P.length = cut + 1; last = P[cut]; gap = best;
    L = 0; for (let i = 1; i < P.length; i++) L += dist(P[i], P[i - 1]);
  }
  const R = resample(P, 96);
  const closed = gap < Math.max(0.22 * Math.max(maxX - minX, maxY - minY), 6) && L > 2.2 * gap + diag;
  if (!closed) {
    // a line: everything near the chord
    const chord = Math.hypot(last[0] - first[0], last[1] - first[1]);
    if (chord > 0.85 * L || maxDev(R, first, last) < Math.max(2.5, 0.05 * chord) && chord > 0.6 * L) {
      const p = [first[0], first[1], last[0], last[1]]; snapAngle(p);
      return { kind: 'line', p, name: 'Line' };
    }
    // an arrow: a long shaft and a short head at its end (→ then a barb, or a barb, back, and the other barb)
    const V = rdp(P, Math.max(3, 0.08 * diag));
    if (V.length >= 3 && V.length <= 5) {
      const [A, B] = V, shaft = dist(A, B);
      const head = V.slice(2);
      if (shaft > 0.55 * L && head.every((h) => dist(h, B) < 0.45 * shaft) && head.some((h) => dist(h, B) > 0.08 * shaft)) {
        const back = Math.atan2(A[1] - B[1], A[0] - B[0]);
        const okBarb = head.filter((h) => dist(h, B) > 0.08 * shaft).every((h) => angDiff(Math.atan2(h[1] - B[1], h[0] - B[0]), back) < 1.2);
        if (okBarb) { const p = [A[0], A[1], B[0], B[1]]; snapAngle(p); return { kind: 'arrow', p, name: 'Arrow' }; }
      }
    }
    // a few straight pieces: a polyline
    const W = rdp(P, Math.max(2.5, 0.05 * diag));
    if (W.length >= 3 && W.length <= 7 && fitErr(R, W, false) < 0.03 * diag) return { kind: 'polyline', p: W.flat(), name: 'Lines' };
    return null;
  }
  // closed: corners, or round?
  const loop = R.slice();
  let V = rdp(loop.concat([loop[0]]), Math.max(3, 0.075 * diag));
  V.pop();
  V = mergeNear(V, 0.12 * diag);
  const ell = fitEllipse(R);
  const polyE = V.length >= 3 ? fitErr(R, V, true) / diag : Infinity;
  const ellE = ell ? ell.err / diag : Infinity;
  if (V.length >= 3 && V.length <= 8 && polyE < 0.04 && (V.length <= 4 ? polyE < ellE * 0.9 : polyE < ellE * 0.6)) {
    if (V.length === 4) { const rect = asRect(V); if (rect) return { kind: 'rectangle', p: rect, name: 'Rectangle' }; }
    return { kind: 'polygon', p: V.flat(), name: V.length === 3 ? 'Triangle' : 'Polygon' };
  }
  if (ell && ellE < 0.06) {
    let [cx, cy, rx, ry, ang] = ell.p;
    if (Math.abs(rx - ry) / Math.max(rx, ry) < 0.12) { rx = ry = (rx + ry) / 2; ang = 0; }   // a circle
    const near = Math.round(ang / (Math.PI / 2)) * (Math.PI / 2);
    if (Math.abs(ang - near) < 0.15) {            // upright: tidy
      if (Math.abs(near % Math.PI) > 0.1) [rx, ry] = [ry, rx];
      ang = 0;
    }
    return { kind: 'ellipse', p: [cx, cy, rx, ry, ang], name: rx === ry ? 'Circle' : 'Ellipse' };
  }
  return null;
}
const dist = (a, b) => Math.hypot(a[0] - b[0], a[1] - b[1]);
function angDiff(a, b) { let d = Math.abs(a - b) % (2 * Math.PI); return d > Math.PI ? 2 * Math.PI - d : d; }
function resample(P, n) {
  let L = 0;
  for (let i = 1; i < P.length; i++) L += dist(P[i], P[i - 1]);
  const step = L / (n - 1), out = [P[0].slice()];
  let acc = 0, prev = P[0];
  for (let i = 1; i < P.length; i++) {
    let cur = P[i], d = dist(prev, cur);
    while (acc + d >= step && d > 0) {
      const t = (step - acc) / d, q = [prev[0] + t * (cur[0] - prev[0]), prev[1] + t * (cur[1] - prev[1])];
      out.push(q); prev = q; d = dist(prev, cur); acc = 0;
    }
    acc += d; prev = cur;
  }
  while (out.length < n) out.push(P[P.length - 1].slice());
  return out.slice(0, n);
}
function segD(p, a, b) {
  const dx = b[0] - a[0], dy = b[1] - a[1], l2 = dx * dx + dy * dy;
  let t = l2 ? ((p[0] - a[0]) * dx + (p[1] - a[1]) * dy) / l2 : 0;
  t = Math.max(0, Math.min(1, t));
  return Math.hypot(p[0] - a[0] - t * dx, p[1] - a[1] - t * dy);
}
function maxDev(R, a, b) { let m = 0; for (const p of R) m = Math.max(m, segD(p, a, b)); return m; }
function rdp(P, eps) {
  if (P.length < 3) return P.slice();
  let idx = 0, m = 0;
  for (let i = 1; i < P.length - 1; i++) { const d = segD(P[i], P[0], P[P.length - 1]); if (d > m) { m = d; idx = i; } }
  if (m <= eps) return [P[0], P[P.length - 1]];
  const l = rdp(P.slice(0, idx + 1), eps), r = rdp(P.slice(idx), eps);
  return l.slice(0, -1).concat(r);
}
function mergeNear(V, d) {
  const out = [];
  for (const v of V) if (!out.length || dist(out[out.length - 1], v) > d) out.push(v);
  while (out.length > 2 && dist(out[0], out[out.length - 1]) < d) out.pop();
  return out;
}
// mean distance of the stroke to the polygon (closed) or polyline
function fitErr(R, V, closed) {
  let sum = 0;
  for (const p of R) {
    let m = Infinity;
    for (let i = 0; i < V.length - (closed ? 0 : 1); i++) m = Math.min(m, segD(p, V[i], V[(i + 1) % V.length]));
    sum += m;
  }
  return sum / R.length;
}
// principal axes of the (evenly spaced) points: centre, radii (√2·σ), angle; error: mean distance off it
function fitEllipse(R) {
  const n = R.length;
  let cx = 0, cy = 0;
  for (const p of R) { cx += p[0]; cy += p[1]; }
  cx /= n; cy /= n;
  let sxx = 0, syy = 0, sxy = 0;
  for (const p of R) { const dx = p[0] - cx, dy = p[1] - cy; sxx += dx * dx; syy += dy * dy; sxy += dx * dy; }
  sxx /= n; syy /= n; sxy /= n;
  const ang = 0.5 * Math.atan2(2 * sxy, sxx - syy);
  const c = Math.cos(ang), s = Math.sin(ang);
  // radii: the extent along each axis (robust to how evenly it was drawn)
  let rx = 0, ry = 0;
  const us = [], vs = [];
  for (const p of R) { const dx = p[0] - cx, dy = p[1] - cy; us.push(dx * c + dy * s); vs.push(-dx * s + dy * c); }
  const pct = (arr) => { const a = arr.map(Math.abs).sort((x, y) => x - y); return a[Math.floor(a.length * 0.95)]; };
  rx = pct(us); ry = pct(vs);
  if (rx < 2 || ry < 2) return null;
  let err = 0;
  for (let i = 0; i < n; i++) { const r = Math.hypot(us[i] / rx, vs[i] / ry); err += Math.abs(r - 1) * Math.sqrt(rx * ry); }
  return { p: [cx, cy, rx, ry, ang], err: err / n };
}
// four corners near right angles: a rectangle [cx, cy, hw, hh, angle] (level ones stay level)
function asRect(V) {
  for (let i = 0; i < 4; i++) {
    const a = V[(i + 3) % 4], b = V[i], c = V[(i + 1) % 4];
    const u = Math.atan2(a[1] - b[1], a[0] - b[0]), w = Math.atan2(c[1] - b[1], c[0] - b[0]);
    if (Math.abs(angDiff(u, w) - Math.PI / 2) > 0.38) return null;
  }
  let sx = 0, sy = 0;
  for (let i = 0; i < 4; i++) { const a = V[i], b = V[(i + 1) % 4], t = 4 * Math.atan2(b[1] - a[1], b[0] - a[0]); sx += Math.cos(t); sy += Math.sin(t); }
  let ang = Math.atan2(sy, sx) / 4;
  if (Math.abs(ang) < 0.12) ang = 0;
  const c = Math.cos(ang), s = Math.sin(ang);
  let mu = Infinity, Mu = -Infinity, mv = Infinity, Mv = -Infinity;
  for (const p of V) { const u = p[0] * c + p[1] * s, v = -p[0] * s + p[1] * c; mu = Math.min(mu, u); Mu = Math.max(Mu, u); mv = Math.min(mv, v); Mv = Math.max(Mv, v); }
  const uc = (mu + Mu) / 2, vc = (mv + Mv) / 2;
  return [uc * c - vc * s, uc * s + vc * c, (Mu - mu) / 2, (Mv - mv) / 2, ang];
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
  const out = [], gone = [];
  let changedAny = false;
  for (const s of page.strokes) {
    if (prefs.eraseHlOnly && s.t !== 'hl' && !s.hl) { out.push(s); continue; }
    const reach = r + (s.t === 'rn' ? 0 : s.w / 2);
    if (!hitStroke(s, x, y, reach)) { out.push(s); continue; }
    changedAny = true;
    gone.push(s);
    a.erased++;
    if (prefs.eraseMode === 'part') out.push(...cutStroke(s, x, y, reach));
  }
  if (changedAny) { page.strokes = out; paintPage(a.pv, null, unionBox(gone)); }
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
  if (prefs.tool !== 'lasso') { prefs.tool = 'lasso'; panelOpen = false; savePrefs(); buildToolbar(); }
  if (prefs.selStyle && !textForSel) panelOpen = true;
  showSelectionBox();
  if (panelOpen && prefs.tool === 'lasso') buildToolbar();
}
function selectionBounds() {
  let x0 = Infinity, y0 = Infinity, x1 = -Infinity, y1 = -Infinity;
  for (const s of selection.strokes) if (s.t === 'rn') { x0 = Math.min(x0, s.b[0]); y0 = Math.min(y0, s.b[1]); x1 = Math.max(x1, s.b[2]); y1 = Math.max(y1, s.b[3]); }
  for (const s of selection.strokes) if (s.t !== 'rn') for (let i = 0; i < s.p.length; i += 3) {
    x0 = Math.min(x0, s.p[i] - s.w); y0 = Math.min(y0, s.p[i + 1] - s.w); x1 = Math.max(x1, s.p[i] + s.w); y1 = Math.max(y1, s.p[i + 1] + s.w);
  }
  for (const t of selection.texts) { x0 = Math.min(x0, t.x - padOf(t)); y0 = Math.min(y0, t.y - padOf(t)); x1 = Math.max(x1, t.x + t.w + padOf(t)); y1 = Math.max(y1, t.y + textHeight(t) + padOf(t)); }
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
  selection.el.style.visibility = '';
  $('selCrop').hidden = !onePicture();
  showPoints();
  placeOptions();
}
function clearSelection() {
  if (textForSel) { textForSel = false; panelOpen = false; if (current) setTimeout(() => buildToolbar(), 0); }
  if (selection && selection.el) selection.el.remove();
  if (selection && selection.pel) selection.pel.remove();
  if (cropping) { const c = cropping; cropping = null; clearLive(c.pv); paintPage(c.pv); }
  const had = !!selection;
  if (styleFrame) flushStyle();
  selection = null;
  $('selectionBar').hidden = true;
  if (had && panelOpen && prefs.tool === 'lasso' && !textForSel) { if (prefs.selStyle) panelOpen = false; setTimeout(() => buildToolbar(), 0); }
  placeOptions();
}
// the selection while dragged or resized (drawn on the live layer, the page without it below)
function drawTransformed(a, dx, dy, k) {
  const pv = a.pv;
  if (!a.lifted) { a.lifted = true; paintPage(pv, new Set([...selection.strokes, ...selection.texts, ...selection.images])); if (selection.pel) selection.pel.style.display = 'none'; }
  // over another page: drawn there (where it lands when let go)
  const tgt = a.tgt || pv, off = pageOffset(pv, tgt);
  if (a.drawnOn && a.drawnOn !== tgt) clearLive(a.drawnOn);
  a.drawnOn = tgt;
  const ctx = liveCtx(tgt), sc = tgt.scale, dark = isDarkPaper(tgt.page.paper);
  clearLive(tgt);
  const b = selection.box;
  const things = transformed(dx + off[0], dy + off[1], k, b[0], b[1]);
  for (const im of things.images) { if (im.tb) { drawTable(ctx, im, sc, dark); continue; } const img = assetImage(im.a); if (img) drawPicture(ctx, img, im, sc); }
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
  const texts = [...selection.texts].map((t) => Object.assign({}, t, { x: X(t.x), y: Y(t.y), w: Math.max(40, t.w * k), s: Math.max(8, t.s * k) },
    t.r && k !== 1 ? { r: t.r.map((r) => (r.s ? Object.assign({}, r, { s: Math.max(6, r.s * k) }) : r)) } : {}));
  const imgs = [...selection.images].map((im) => Object.assign({}, im, { x: X(im.x), y: Y(im.y), w: im.w * k, h: im.h * k },
    im.tb && k !== 1 ? { tb: Object.assign({}, im.tb, { s: Math.max(6, im.tb.s * k) }) } : {}));
  return { strokes, texts, images: imgs };
}
// the page under a point on the screen (between two pages: the nearer one)
function pageAt(cx, cy) {
  let best = null, bd = Infinity;
  for (const pv of pageViews) {
    const r = pv.div.getBoundingClientRect();
    if (cx < r.left - 40 || cx > r.right + 40) continue;
    const d = cy < r.top ? r.top - cy : cy > r.bottom ? cy - r.bottom : 0;
    if (d < bd) { bd = d; best = pv; }
  }
  return bd < 200 ? best : null;
}
// page units to add to a place on one page for the same place on the screen over another
function pageOffset(from, to) {
  if (from === to) return [0, 0];
  const a = from.div.getBoundingClientRect(), b = to.div.getBoundingClientRect(), k = W / a.width;
  return [(a.left - b.left) * k, (a.top - b.top) * k];
}
// the selection let go over another page: it moves there (one undo brings both pages back)
function moveSelectionTo(a, dx, dy) {
  const src = a.pv, dst = a.tgt, off = pageOffset(src, dst);
  pushUndo({ kind: 'multi', idxs: [pageIdx(src.page), pageIdx(dst.page)] });
  const b = selection.box;
  const t = transformed(dx + off[0], dy + off[1], 1, b[0], b[1]);
  src.page.strokes = src.page.strokes.filter((s) => !selection.strokes.has(s));
  src.page.texts = src.page.texts.filter((x) => !selection.texts.has(x));
  src.page.images = src.page.images.filter((im) => !selection.images.has(im));
  dst.page.strokes.push(...t.strokes); dst.page.texts.push(...t.texts); dst.page.images.push(...t.images);
  clearLive(src); clearLive(dst);
  clearSelection();
  paintPage(src); paintPage(dst);
  selectThings(dst, new Set(t.strokes), new Set(t.texts), new Set(t.images));
  changed();
}
function finishTransform(a, dx, dy, k) {
  const pv = a.pv;
  if (a.drawnOn && a.drawnOn !== pv) clearLive(a.drawnOn);
  if (k === 1 && a.tgt && a.tgt !== pv) { moveSelectionTo(a, dx, dy); return; }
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
// ---- the selection's look (the Style menu): colour, thickness, opacity, fill, for one stroke or many

$('selColor').addEventListener('click', () => {
  if (!selection) return;
  if (prefs.tool !== 'lasso') { prefs.tool = 'lasso'; panelOpen = false; }
  panelOpen = !panelOpen;
  textForSel = false;
  prefs.selStyle = panelOpen;
  savePrefs(); buildToolbar();
});
const hexOf = (c) => (c ? '#' + [c.r, c.g, c.b].map((v) => Math.round(Math.max(0, Math.min(1, v)) * 255).toString(16).padStart(2, '0')).join('') : null);
// { color, a (opacity), width, fill, look ('smooth'|'rough'|'textured'|'plain'), line }
function strokeLook(s) {
  if (s.t !== 'rn') return { color: s.c, a: null, width: s.w, fill: s.f ? s.c : null, look: 'plain' };
  const k = Object.keys(s.j.style || {})[0], st = (k && s.j.style[k]) || {};
  return { color: hexOf(st.stroke_color), a: st.stroke_color ? st.stroke_color.a : 1, width: st.stroke_width || 1, fill: hexOf(st.fill_color), look: k, line: st.line_style };
}
// a copy of the stroke with a new look
function restyle(s, patch) {
  if (s.t !== 'rn') {
    const n = Object.assign({}, s);
    if (patch.color) n.c = patch.color;
    if (patch.width != null) n.w = patch.width;
    if ('fill' in patch && n.cl) { if (patch.fill) n.f = 1; else delete n.f; }
    return n;
  }
  const j = JSON.parse(JSON.stringify(s.j));
  let k = Object.keys(j.style)[0];
  if (patch.look && j.shape && patch.look !== k && (patch.look === 'smooth' || patch.look === 'rough')) {
    const old = j.style[k], st = JSON.parse(ink.default_style(patch.look)), n = st[patch.look];
    n.stroke_color = old.stroke_color; n.stroke_width = old.stroke_width;
    if (old.fill_color) n.fill_color = Object.assign({}, old.fill_color, { a: (patch.look === 'rough' ? 1 : 0.35) * (old.stroke_color ? old.stroke_color.a : 1) });
    if (patch.look === 'rough') n.seed = seed();
    if (patch.look === 'smooth') n.line_cap = 'rounded';
    j.style = st; k = patch.look;
  }
  const st = j.style[k];
  if (patch.color) st.stroke_color = rgba(patch.color, st.stroke_color ? st.stroke_color.a : 1);
  if (patch.a != null && st.stroke_color) {
    st.stroke_color.a = patch.a;
    if (st.fill_color) st.fill_color.a = (k === 'rough' ? 1 : 0.35) * patch.a;
  }
  if (patch.width != null) st.stroke_width = patch.width;
  if ('fill' in patch && j.shape && 'fill_color' in st) st.fill_color = patch.fill ? rgba(patch.fill, (k === 'rough' ? 1 : 0.35) * (st.stroke_color ? st.stroke_color.a : 1)) : null;
  if (patch.line && k === 'smooth' && j.shape) st.line_style = patch.line;
  return rnStroke(j, s.hl);
}
// sliders change it once a frame; one undo step for a run of changes to the same selection
let styleFrame = 0, stylePatch = null;
function applyStyle(patch, now) {
  if (!selection) return;
  stylePatch = Object.assign(stylePatch || {}, patch);
  if (now) { flushStyle(); runStyle(); return; }
  if (!styleFrame) styleFrame = requestAnimationFrame(() => { styleFrame = 0; runStyle(); });
}
function flushStyle() { if (styleFrame) { cancelAnimationFrame(styleFrame); styleFrame = 0; runStyle(); } }
function runStyle() {
  const p = stylePatch; stylePatch = null;
  if (!p || !selection) return;
  if (!selection.styleSnap || undoStack[undoStack.length - 1] !== selection.styleSnap) {
    selection.styleSnap = snapshot({ kind: 'page', idx: pageIdx(selection.pv.page) });
    pushSnap(selection.styleSnap);
  }
  replaceSelected({
    strokes: [...selection.strokes].map((x) => restyle(x, p)),
    texts: [...selection.texts].map((t) => (p.color ? Object.assign({}, t, { c: p.color }, t.r ? { r: t.r.map((r) => { const n = Object.assign({}, r); delete n.c; return n; }) } : {}) : t)),
    images: [...selection.images],
  });
}

// a tap with the lasso: the line (or text, or picture) under it is chosen
function tapSelect(pv, x, y) {
  const page = pv.page, u = W / pv.div.clientWidth;
  for (let i = page.strokes.length - 1; i >= 0; i--) {
    const s = page.strokes[i], w = s.t === 'rn' ? strokeLook(s).width : s.w;
    if (hitStroke(s, x, y, 12 * u + w / 2)) { selectThings(pv, new Set([s]), new Set(), new Set()); return true; }
  }
  const t = page.texts.slice().reverse().find((b) => x >= b.x - padOf(b) && x <= b.x + b.w + padOf(b) && y >= b.y - padOf(b) && y <= b.y + textHeight(b) + padOf(b));
  if (t) { selectThings(pv, new Set(), new Set([t]), new Set()); return true; }
  const im = page.images.slice().reverse().find((m) => x >= m.x && x <= m.x + m.w && y >= m.y && y <= m.y + m.h);
  if (im) { selectThings(pv, new Set(), new Set(), new Set([im])); return true; }
  // inside a filled shape
  for (let i = page.strokes.length - 1; i >= 0; i--) {
    const s = page.strokes[i];
    if (s.t !== 'rn' || !s.j.shape || !strokeLook(s).fill) continue;
    const h = shapeHandles(s.j);
    if (h && h.closed && h.v.length > 2 && pointInPoly(x, y, h.v.flat())) { selectThings(pv, new Set([s]), new Set(), new Set()); return true; }
  }
  return false;
}

// ---- a shape's points: drag them to change it (snapping to other points and to angles)

const MAX_EDIT_PTS = 40;
const affPt = (A, x, y) => [A[0] * x + A[2] * y + A[4], A[1] * x + A[3] * y + A[5]];
// { k (Rnote's kind), v: the points to drag, closed, mids (small dots between them add a point), ell: an ellipse }
function shapeHandles(j) {
  const k = j && j.shape && Object.keys(j.shape)[0], sh = k && j.shape[k];
  if (!sh) return null;
  const P = (p) => [p[0], p[1]];
  if (k === 'line') return { k, v: [P(sh.start), P(sh.end)], mids: true };
  if (k === 'arrow') return { k, v: [P(sh.start), P(sh.tip)] };
  if (k === 'quadbez') return { k, v: [P(sh.start), P(sh.cp), P(sh.end)], ctl: [1] };
  if (k === 'cubbez') return { k, v: [P(sh.start), P(sh.cp1), P(sh.cp2), P(sh.end)], ctl: [1, 2] };
  if (k === 'rect') {
    const A = sh.affine, [hx, hy] = sh.cuboid.half_extents;
    return { k, v: [affPt(A, -hx, -hy), affPt(A, hx, -hy), affPt(A, hx, hy), affPt(A, -hx, hy)], closed: true, mids: true };
  }
  if (k === 'ellipse') {
    const A = sh.affine, [rx, ry] = sh.radii;
    return { k, v: [affPt(A, rx, 0), affPt(A, 0, ry), affPt(A, -rx, 0), affPt(A, 0, -ry)], c: [A[4], A[5]], ell: true, closed: true };
  }
  if (k === 'polygon' || k === 'polyline') return { k, v: [P(sh.start), ...sh.path.map(P)], closed: k === 'polygon', mids: true };
  return null;
}
// the chosen thing is one shape with points to drag: its handles
function editHandles() {
  if (!selection || selection.strokes.size !== 1 || selection.texts.size || selection.images.size) return null;
  const s = [...selection.strokes][0];
  if (s.t !== 'rn' || !s.j.shape) return null;
  const h = shapeHandles(s.j);
  if (!h || h.v.length > MAX_EDIT_PTS) return null;
  h.s = s;
  h.m = [];
  if (h.mids) {
    const n = h.v.length;
    const u = W / selection.pv.div.clientWidth;      // only on sides long enough for a dot between
    for (let i = 0; i < (h.closed ? n : n - 1); i++) { const a = h.v[i], b = h.v[(i + 1) % n]; if (Math.hypot(b[0] - a[0], b[1] - a[1]) > 44 * u) h.m.push([(a[0] + b[0]) / 2, (a[1] + b[1]) / 2, i]); }
  }
  return h;
}
// the shape with point i at x,y (ins: a new point after i)
function shapeWith(j, h, i, x, y, ins) {
  const k = h.k, sh = j.shape[k], style = JSON.stringify(j.style);
  const make = (kind, pts) => JSON.parse(ink.make_shape(kind, new Float64Array(pts.flat()), style));
  const V = h.v.map((p) => p.slice());
  if (ins) V.splice(i + 1, 0, [x, y]); else V[i] = [x, y];
  if (ins) return make(k === 'line' || k === 'polyline' ? 'polyline' : 'polygon', V);
  const n = JSON.parse(JSON.stringify(j)), ns = n.shape[k];
  if (k === 'line') { ns.start = V[0]; ns.end = V[1]; return n; }
  if (k === 'arrow') { ns.start = V[0]; ns.tip = V[1]; return n; }
  if (k === 'quadbez') { ns.start = V[0]; ns.cp = V[1]; ns.end = V[2]; return n; }
  if (k === 'cubbez') { ns.start = V[0]; ns.cp1 = V[1]; ns.cp2 = V[2]; ns.end = V[3]; return n; }
  if (k === 'polygon' || k === 'polyline') { ns.start = V[0]; ns.path = V.slice(1); return n; }
  if (k === 'ellipse') {
    const A = sh.affine, cx = A[4], cy = A[5], dx = x - cx, dy = y - cy;
    const sx = Math.hypot(A[0], A[1]), sy = Math.hypot(A[2], A[3]);
    let rx = sh.radii[0] * sx, ry = sh.radii[1] * sy, ang = Math.atan2(dy, dx) - i * Math.PI / 2;
    if (i % 2) ry = Math.max(0.5, Math.hypot(dx, dy)); else rx = Math.max(0.5, Math.hypot(dx, dy));
    ns.radii = [rx, ry];
    ns.affine = [Math.cos(ang), Math.sin(ang), -Math.sin(ang), Math.cos(ang), cx, cy];
    return n;
  }
  if (k === 'rect') {
    if (!prefs.keepRect) return make('polygon', V);
    // stays a rectangle: the opposite corner stays where it is
    const A = sh.affine, det = A[0] * A[3] - A[1] * A[2];
    if (!det) return n;
    const ux = x - A[4], uy = y - A[5];
    const lx = (A[3] * ux - A[2] * uy) / det, ly = (-A[1] * ux + A[0] * uy) / det;
    const [hx, hy] = sh.cuboid.half_extents, sgn = [[-1, -1], [1, -1], [1, 1], [-1, 1]][i];
    const ox = -sgn[0] * hx, oy = -sgn[1] * hy;
    const cx = (lx + ox) / 2, cy = (ly + oy) / 2;
    ns.cuboid.half_extents = [Math.max(0.5, Math.abs(lx - ox) / 2), Math.max(0.5, Math.abs(ly - oy) / 2)];
    const c = affPt(A, cx, cy);
    ns.affine = [A[0], A[1], A[2], A[3], c[0], c[1]];
    return n;
  }
  return n;
}
// where a dragged point lands: on another point, in line with one, or along a neighbour at a step of 15°
function snapPoint(pv, h, i, ins, x, y) {
  if (prefs.pointSnap === false) return { x, y };
  const u = W / pv.div.clientWidth, r = 12 * u;
  const others = [];
  h.v.forEach((p, k) => { if (ins || k !== i) others.push(p); });
  if (h.ell) others.push(h.c);
  for (const s of pv.page.strokes) {
    if (s === h.s || s.t !== 'rn' || !s.j.shape) continue;
    const b = s.b;
    if (b && (x < b[0] - 200 || x > b[2] + 200 || y < b[1] - 200 || y > b[3] + 200)) continue;
    const o = shapeHandles(s.j);
    if (o && o.v.length <= 200) others.push(...o.v);
    if (o && o.ell) others.push(o.c);
  }
  let best = null, bd = r;
  for (const p of others) { const d = Math.hypot(p[0] - x, p[1] - y); if (d < bd) { bd = d; best = { x: p[0], y: p[1], ring: true }; } }
  if (best) return best;
  // its neighbours (an ellipse: its centre)
  const n = h.v.length, nb = [];
  if (h.ell) nb.push(h.c);
  else if (ins) { nb.push(h.v[i], h.v[(i + 1) % n]); }
  else if (!(h.k === 'rect' && prefs.keepRect)) {
    if (i > 0 || h.closed) nb.push(h.v[(i - 1 + n) % n]);
    if (i < n - 1 || h.closed) nb.push(h.v[(i + 1) % n]);
  }
  const step = Math.PI / 12;
  for (const q of nb) {
    const dx = x - q[0], dy = y - q[1], L = Math.hypot(dx, dy);
    if (L < 2 * r) continue;
    const a = Math.round(Math.atan2(dy, dx) / step) * step, c = Math.cos(a), sn = Math.sin(a), t = dx * c + dy * sn;
    const px = q[0] + c * t, py = q[1] + sn * t, d = Math.hypot(px - x, py - y);
    if (d < bd) { bd = d; best = { x: px, y: py, from: q }; }
  }
  if (best) return best;
  // level or upright with any of the points
  const out = { x, y, guides: [] };
  let bx = r, by = r;
  for (const p of others) {
    if (Math.abs(p[0] - x) < bx) { bx = Math.abs(p[0] - x); out.x = p[0]; out.gx = p; }
    if (Math.abs(p[1] - y) < by) { by = Math.abs(p[1] - y); out.y = p[1]; out.gy = p; }
  }
  return out;
}
function drawPointGuides(pv, sp) {
  const ctx = liveCtx(pv), sc = pv.scale;
  ctx.save();
  ctx.strokeStyle = '#3d5afe'; ctx.lineWidth = 1.5; ctx.setLineDash([5, 5]);
  const line = (a, b) => { ctx.beginPath(); ctx.moveTo(a[0] * sc, a[1] * sc); ctx.lineTo(b[0] * sc, b[1] * sc); ctx.stroke(); };
  if (sp.from) line(sp.from, [sp.x, sp.y]);
  if (sp.gx) line(sp.gx, [sp.x, sp.y]);
  if (sp.gy) line(sp.gy, [sp.x, sp.y]);
  ctx.setLineDash([]);
  if (sp.ring) { ctx.beginPath(); ctx.arc(sp.x * sc, sp.y * sc, 10 * sc * W / pv.div.clientWidth, 0, 7); ctx.stroke(); }
  ctx.restore();
}
// the dots on the page (they don't take touches: the lasso finds them)
function showPoints() {
  if (selection && selection.pel) { selection.pel.remove(); selection.pel = null; }
  const h = editHandles();
  if (!h) return;
  const pv = selection.pv, k = pv.div.clientWidth / W;
  const layer = el('div', { class: 'ptLayer' });
  h.v.forEach((p, i) => layer.append(el('span', { class: 'ptH' + (h.ctl && h.ctl.includes(i) ? ' ctl' : '') + (selection.pt === i ? ' on' : ''), style: { left: p[0] * k + 'px', top: p[1] * k + 'px' } })));
  h.m.forEach((p) => layer.append(el('span', { class: 'ptH mid', style: { left: p[0] * k + 'px', top: p[1] * k + 'px' } })));
  if (h.ell) layer.append(el('span', { class: 'ptH ctr', style: { left: h.c[0] * k + 'px', top: h.c[1] * k + 'px' } }));
  pv.div.append(layer);
  selection.pel = layer;
}
// a dot under x,y: { i, ins } (nearest within reach)
function pointAt(x, y) {
  const h = editHandles();
  if (!h) return null;
  const u = W / selection.pv.div.clientWidth, reach = 22 * u;
  let best = null, bd = reach;
  h.v.forEach((p, i) => { const d = Math.hypot(p[0] - x, p[1] - y); if (d < bd) { bd = d; best = { i, ins: false, h }; } });
  h.m.forEach((p) => { const d = Math.hypot(p[0] - x, p[1] - y) + 4 * u; if (d < bd) { bd = d; best = { i: p[2], ins: true, h }; } });
  if (best) {
    const b = selection.box;     // the resize corner, when nearer
    if (b && Math.hypot(b[2] - x, b[3] - y) < bd) return null;
  }
  return best;
}
function dragPoint(a, x, y) {
  const pv = a.pv, P = a.point;
  if (!a.lifted) {
    a.lifted = true;
    paintPage(pv, new Set([P.h.s]));
    if (selection.el) selection.el.style.visibility = 'hidden';
  }
  const sp = snapPoint(pv, P.h, P.i, P.ins, x, y);
  let j;
  try { j = shapeWith(P.h.s.j, P.h, P.i, sp.x, sp.y, P.ins); } catch (e) { return; }
  a.newS = rnStroke(j, P.h.s.hl);
  clearLive(pv);
  drawStroke(liveCtx(pv), a.newS, pv.scale, isDarkPaper(pv.page.paper));
  drawPointGuides(pv, sp);
  // the dots follow
  if (selection.pel) {
    const h = shapeHandles(j), k = pv.div.clientWidth / W, dots = selection.pel.querySelectorAll('.ptH:not(.mid):not(.ctr)');
    if (h) h.v.forEach((p, i) => { if (dots[i]) Object.assign(dots[i].style, { left: p[0] * k + 'px', top: p[1] * k + 'px' }); });
    for (const m of selection.pel.querySelectorAll('.ptH.mid')) m.style.display = 'none';
  }
}
function endPoint(a) {
  const pv = a.pv;
  clearLive(pv);
  if (selection && selection.el) selection.el.style.visibility = '';
  const P = a.point;
  selection.pt = P.ins ? P.i + 1 : P.i;
  if (!a.newS) { if (a.lifted) paintPage(pv); showSelectionBox(); if (panelOpen) buildToolbar(); return; }
  pushUndo({ kind: 'page', idx: pageIdx(pv.page) });
  replaceSelected({ strokes: [a.newS], texts: [], images: [] });
  if (panelOpen) buildToolbar();
}
function removePoint() {
  const h = editHandles();
  if (!h || selection.pt == null) return;
  const V = h.v.filter((p, i) => i !== selection.pt);
  if (V.length < (h.k === 'polygon' ? 3 : 2)) return;
  let j;
  try { j = JSON.parse(ink.make_shape(h.k, new Float64Array(V.flat()), JSON.stringify(h.s.j.style))); } catch (e) { return; }
  pushUndo({ kind: 'page', idx: pageIdx(selection.pv.page) });
  selection.pt = null;
  replaceSelected({ strokes: [rnStroke(j, h.s.hl)], texts: [], images: [] });
  buildToolbar();
}

// ---- cropping a picture: drag its edges and corners (or the part kept); the rest is kept, only hidden

let cropping = null;      // { pv, im, full: [x, y, w, h] the whole picture, r: [x0, y0, x1, y1] the part shown }
function onePicture() {
  if (!selection || selection.strokes.size || selection.texts.size || selection.images.size !== 1) return null;
  const im = [...selection.images][0];
  return im.tb ? null : im;
}
function fullRect(im) {
  const c = im.cr || [0, 0, 1, 1], fw = im.w / (c[2] - c[0]), fh = im.h / (c[3] - c[1]);
  return [im.x - c[0] * fw, im.y - c[1] * fh, fw, fh];
}
function startCrop() {
  const im = onePicture();
  if (!im) return;
  const pv = selection.pv;
  cropping = { pv, im, full: fullRect(im), r: [im.x, im.y, im.x + im.w, im.y + im.h] };
  if (selection.el) selection.el.style.visibility = 'hidden';
  paintPage(pv, new Set([im]));
  drawCrop();
  panelOpen = true;
  if (prefs.tool !== 'lasso') prefs.tool = 'lasso';
  buildToolbar();
}
function cropHandles() {
  const [x0, y0, x1, y1] = cropping.r, mx = (x0 + x1) / 2, my = (y0 + y1) / 2;
  return { nw: [x0, y0], n: [mx, y0], ne: [x1, y0], e: [x1, my], se: [x1, y1], s: [mx, y1], sw: [x0, y1], w: [x0, my] };
}
function cropHandleAt(x, y) {
  const u = W / cropping.pv.div.clientWidth;
  let best = null, bd = 26 * u;
  for (const [k, p] of Object.entries(cropHandles())) { const d = Math.hypot(p[0] - x, p[1] - y) + (k.length === 1 ? 3 * u : 0); if (d < bd) { bd = d; best = k; } }
  if (best) return best;
  const [x0, y0, x1, y1] = cropping.r;
  return x >= x0 && x <= x1 && y >= y0 && y <= y1 ? 'move' : null;
}
function drawCrop() {
  if (!cropping) return;
  const { pv, im, full, r } = cropping, ctx = liveCtx(pv), sc = pv.scale, u = W / pv.div.clientWidth;
  clearLive(pv);
  const img = assetImage(im.a);
  const whole = Object.assign({}, im, { x: full[0], y: full[1], w: full[2], h: full[3] });
  delete whole.cr;
  ctx.save();
  if (img) { ctx.globalAlpha = 0.3; drawPicture(ctx, img, whole, sc); ctx.globalAlpha = 1; }
  ctx.beginPath(); ctx.rect(r[0] * sc, r[1] * sc, (r[2] - r[0]) * sc, (r[3] - r[1]) * sc); ctx.save(); ctx.clip();
  if (img) drawPicture(ctx, img, whole, sc);
  // thirds
  ctx.strokeStyle = 'rgba(255,255,255,0.7)'; ctx.lineWidth = 1;
  for (let i = 1; i < 3; i++) {
    const gx = r[0] + (r[2] - r[0]) * i / 3, gy = r[1] + (r[3] - r[1]) * i / 3;
    ctx.beginPath(); ctx.moveTo(gx * sc, r[1] * sc); ctx.lineTo(gx * sc, r[3] * sc); ctx.moveTo(r[0] * sc, gy * sc); ctx.lineTo(r[2] * sc, gy * sc); ctx.stroke();
  }
  ctx.restore();
  ctx.strokeStyle = '#3d5afe'; ctx.lineWidth = 2;
  ctx.strokeRect(r[0] * sc, r[1] * sc, (r[2] - r[0]) * sc, (r[3] - r[1]) * sc);
  // the grips: corners as L shapes, sides as bars
  const k = sc * u, L = 18 * k, T = 5 * k;
  ctx.fillStyle = '#ffffff'; ctx.strokeStyle = '#3d5afe'; ctx.lineWidth = 1.5;
  for (const [key, p] of Object.entries(cropHandles())) {
    const x = p[0] * sc, y = p[1] * sc;
    const rects = key.length === 2
      ? [[key[1] === 'w' ? x - T / 2 : x - L + T / 2, key[0] === 'n' ? y - T / 2 : y - T / 2, L, T], [key[1] === 'w' ? x - T / 2 : x - T / 2, key[0] === 'n' ? y - T / 2 : y - L + T / 2, T, L]]
      : key === 'n' || key === 's' ? [[x - L / 2, y - T / 2, L, T]] : [[x - T / 2, y - L / 2, T, L]];
    for (const q of rects) { ctx.fillRect(...q); ctx.strokeRect(...q); }
  }
  ctx.restore();
}
function dragCrop(a, x, y) {
  const c = cropping, [fx, fy, fw, fh] = c.full, r0 = a.r0, u = W / c.pv.div.clientWidth, min = 20 * u;
  const dx = x - a.start[0], dy = y - a.start[1], h = a.ch;
  let [x0, y0, x1, y1] = r0;
  if (h === 'move') {
    const w = x1 - x0, hh = y1 - y0;
    x0 = Math.max(fx, Math.min(fx + fw - w, x0 + dx)); y0 = Math.max(fy, Math.min(fy + fh - hh, y0 + dy));
    x1 = x0 + w; y1 = y0 + hh;
  } else {
    if (h.includes('w')) x0 = Math.max(fx, Math.min(x1 - min, x0 + dx));
    if (h.includes('e')) x1 = Math.min(fx + fw, Math.max(x0 + min, x1 + dx));
    if (h.includes('n')) y0 = Math.max(fy, Math.min(y1 - min, y0 + dy));
    if (h.includes('s')) y1 = Math.min(fy + fh, Math.max(y0 + min, y1 + dy));
  }
  c.r = [x0, y0, x1, y1];
  if (!a.frame) a.frame = requestAnimationFrame(() => { a.frame = 0; drawCrop(); });
}
function resetCrop() { if (!cropping) return; const f = cropping.full; cropping.r = [f[0], f[1], f[0] + f[2], f[1] + f[3]]; drawCrop(); }
function finishCrop(apply) {
  const c = cropping;
  if (!c) return;
  cropping = null;
  clearLive(c.pv);
  const [fx, fy, fw, fh] = c.full, r = c.r, im = c.im;
  const changedCrop = Math.abs(r[0] - im.x) > 0.05 || Math.abs(r[1] - im.y) > 0.05 || Math.abs(r[2] - im.x - im.w) > 0.05 || Math.abs(r[3] - im.y - im.h) > 0.05;
  if (!apply || !changedCrop || !selection || !selection.images.has(im)) { paintPage(c.pv); if (selection) showSelectionBox(); buildToolbar(); return; }
  const cr = [(r[0] - fx) / fw, (r[1] - fy) / fh, (r[2] - fx) / fw, (r[3] - fy) / fh].map((v) => Math.round(Math.max(0, Math.min(1, v)) * 10000) / 10000);
  const n = Object.assign({}, im, { x: r[0], y: r[1], w: r[2] - r[0], h: r[3] - r[1], cr });
  if (cr[0] === 0 && cr[1] === 0 && cr[2] === 1 && cr[3] === 1) delete n.cr;
  pushUndo({ kind: 'page', idx: pageIdx(c.pv.page) });
  replaceSelected({ strokes: [], texts: [], images: [n] });
  buildToolbar();
}
$('selCrop').addEventListener('click', () => { if (cropping) finishCrop(true); else startCrop(); });

// ---- shapes made here: polygons and polylines in a dragged box (corner to corner)

function jsShapePoints(kind, x0, y0, x1, y1) {
  const S = prefs.rn.shaper, U = [];
  const ring = (n, rot, rIn) => {
    for (let i = 0; i < n * (rIn ? 2 : 1); i++) {
      const a = rot + i * Math.PI * 2 / (n * (rIn ? 2 : 1)), r = rIn && i % 2 ? rIn : 1;
      U.push([Math.cos(a) * r, Math.sin(a) * r]);
    }
  };
  if (kind === 'triangle') U.push([0.5, 0], [1, 1], [0, 1]);
  else if (kind === 'right_triangle') U.push([0, 0], [0, 1], [1, 1]);
  else if (kind === 'diamond') U.push([0.5, 0], [1, 0.5], [0.5, 1], [0, 0.5]);
  else if (kind === 'parallelogram') U.push([0.25, 0], [1, 0], [0.75, 1], [0, 1]);
  else if (kind === 'pentagon') ring(5, -Math.PI / 2);
  else if (kind === 'hexagon') ring(6, 0);
  else if (kind === 'star') ring(Math.round(S.starN || 5), -Math.PI / 2, S.starIn || 0.42);
  else if (kind === 'cross') { const a = 1 / 3, b = 2 / 3; U.push([a, 0], [b, 0], [b, a], [1, a], [1, b], [b, b], [b, 1], [a, 1], [a, b], [0, b], [0, a], [a, a]); }
  else if (kind === 'heart') {
    for (let i = 0; i < 72; i++) {
      const t = i / 72 * Math.PI * 2;
      U.push([16 * Math.sin(t) ** 3, -(13 * Math.cos(t) - 5 * Math.cos(2 * t) - 2 * Math.cos(3 * t) - Math.cos(4 * t))]);
    }
  } else if (kind === 'spiral') {
    const turns = S.turns || 3, n = Math.max(24, Math.round(turns * 48));
    for (let i = 0; i <= n; i++) { const t = i / n, a = t * turns * Math.PI * 2; U.push([Math.cos(a) * t, Math.sin(a) * t]); }
  }
  // into the box
  let mx = Infinity, my = Infinity, Mx = -Infinity, My = -Infinity;
  for (const [u, v] of U) { mx = Math.min(mx, u); Mx = Math.max(Mx, u); my = Math.min(my, v); My = Math.max(My, v); }
  const w = Mx - mx || 1, hh = My - my || 1;
  return U.map(([u, v]) => [x0 + (u - mx) / w * (x1 - x0), y0 + (v - my) / hh * (y1 - y0)]);
}
function jsShape(a, x, y, shift) {
  const [x0, y0] = a.start, S = prefs.rn.shaper;
  let x1 = x, y1 = y;
  if (shift || S.constraints) {
    const d = Math.max(Math.abs(x1 - x0), Math.abs(y1 - y0));
    x1 = x0 + Math.sign(x1 - x0 || 1) * d; y1 = y0 + Math.sign(y1 - y0 || 1) * d;
  }
  if (Math.hypot(x1 - x0, y1 - y0) < 4) return null;
  const open = S.shape === 'spiral';
  const st = JSON.parse(JSON.stringify(a.style));
  if (open) { const k = Object.keys(st)[0]; if ('fill_color' in st[k]) st[k].fill_color = null; }
  const pts = jsShapePoints(S.shape, x0, y0, x1, y1).map(([px, py]) => [Math.round(px * 10) / 10, Math.round(py * 10) / 10]);
  try { return JSON.parse(ink.make_shape(open ? 'polyline' : 'polygon', new Float64Array(pts.flat()), JSON.stringify(st))); } catch (e) { return null; }
}

// ---- text boxes: written in place, on top of the page

function startText(pv, x, y) {
  const page = pv.page;
  const hit = page.texts.slice().reverse().find((t) => x >= t.x - padOf(t) && x <= t.x + t.w + padOf(t) && y >= t.y - padOf(t) && y <= t.y + textHeight(t) + padOf(t));
  const snap = snapshot({ kind: 'page', idx: pageIdx(page) });
  const t = hit ? JSON.parse(JSON.stringify(hit))
    : Object.assign({ id: uid(), x: Math.max(4, Math.min(W - 120, x)), y: Math.max(4, y - prefs.text.s * 0.6), w: Math.max(120, Math.min(560, W - x - 30)), v: '', c: prefs.colors.text || INKS[0] }, prefs.text);
  editing = { pv, t, orig: hit || null, snap, sel: null };
  panelOpen = false;          // writing: the menu stays out of the way (a tap on Text brings it)
  // the box: a move grip, the words (each with its own look), a width grip
  const ta = el('div', { class: 'textEdit', contenteditable: 'true', spellcheck: 'true', role: 'textbox', 'aria-multiline': 'true', 'aria-label': 'Text', autocapitalize: 'sentences' });
  const grip = el('span', { class: 'textGrip', title: 'Drag to move' }, '✥');
  const widthGrip = el('span', { class: 'textWidth', title: 'Drag to change the width' });
  const edges = ['top', 'right', 'bottom', 'left'].map((side) => el('span', { class: 'textEdge ' + side, 'aria-hidden': 'true' }));
  for (const ed of edges) {
    ed.addEventListener('touchstart', (e) => e.preventDefault(), { passive: false });
    ed.addEventListener('mousedown', (e) => e.preventDefault());
    ed.addEventListener('pointerdown', (e) => { e.preventDefault(); e.stopPropagation(); });
    ed.addEventListener('pointerup', (e) => { e.preventDefault(); e.stopPropagation(); });
  }
  const box = el('div', { class: 'textBox' }, ...edges, grip, ta, widthGrip);
  editing.box = box; editing.ta = ta;
  ta.addEventListener('focus', () => {
    if (!editing || editing.ta !== ta || !editing.away) return;
    panelOpen = false;
    writerBack(false);
    buildToolbar();
  });
  pv.div.append(box);
  renderEditor();
  placeEditing();
  ta.addEventListener('input', () => { if (!editing) return; readEditor(); growEditing(); if (window.kb) kb.changed(); });
  ta.addEventListener('beforeinput', (e) => {
    if (e.inputType === 'insertParagraph' || e.inputType === 'insertLineBreak') { e.preventDefault(); typeInEditor('\n'); }
  });
  ta.addEventListener('keydown', (e) => {
    if (e.key === 'Escape') {
      e.preventDefault();
      const o = editing.orig;
      editing.t.v = o ? o.v : ''; if (o && o.r) editing.t.r = o.r; else delete editing.t.r;
      commitText();
      return;
    }
    if (e.key === 'Enter' && !e.isComposing) { e.preventDefault(); typeInEditor('\n'); return; }
    const mod = e.metaKey || e.ctrlKey;
    if (mod && !e.altKey && ['b', 'i', 'u'].includes(e.key.toLowerCase())) {
      e.preventDefault();
      const k = e.key.toLowerCase(), cur = selectionLook();
      textFormat({ [k]: !(cur || editing.t)[k] });
    }
  });
  ta.addEventListener('paste', (e) => {
    const text = e.clipboardData && e.clipboardData.getData('text/plain');
    if (text == null) return;
    e.preventDefault();
    typeInEditor(text.replace(/\r\n?/g, '\n'));
  });
  dragGrip(grip, (dx, dy, s) => { editing.t.x = s.x + dx; editing.t.y = s.y + dy; placeEditing(); }, () => ({ x: editing.t.x, y: editing.t.y }), toggleTextMenu);
  dragGrip(widthGrip, (dx, dy, s) => { editing.t.w = Math.max(60, Math.min(W - editing.t.x, s.w + dx)); placeEditing(); }, () => ({ w: editing.t.w }), toggleTextMenu);
  if (hit) paintPage(pv);
  if (window.kb) kb.prep(ta);          // the scientific keyboard (when on): no system keyboard
  ta.focus();          // during the tap: the iPad opens the keyboard
  if (hit) setEditorSel(editing.t.v.length, editing.t.v.length);
  buildToolbar();
  if (window.kb) kb.open();
}

// the words in the box being written, as spans that look like the page will
function runCss(t, r) {
  const st = [];
  if (r.b != null) st.push('font-weight:' + (r.b ? 700 : 400));
  if (r.i != null) st.push('font-style:' + (r.i ? 'italic' : 'normal'));
  if (r.f) st.push('font-family:' + (FONTS[r.f] || FONTS.sans).css);
  const l = lookOf(t, r);
  if (r.s || r.va) st.push('font-size:' + (r.va ? 0.7 * l.s / (t.s || 1) : l.s / (t.s || 1)) + 'em');
  if (r.va) st.push('vertical-align:' + (r.va === 'sup' ? 'super' : 'sub'));
  if (r.c) st.push('color:' + inkColor(r.c, isDarkPaper(editing.pv.page.paper) && !t.bg && !l.hl));
  if (r.hl) st.push('background:' + r.hl);
  if (r.u != null || r.st != null) st.push('text-decoration:' + ([l.u ? 'underline' : '', l.st ? 'line-through' : ''].join(' ').trim() || 'none'));
  return st.join(';');
}
function renderEditor() {
  const { t, ta } = editing;
  ta.innerHTML = '';
  for (const r of runsOf(t)) {
    if (!r.t) continue;
    const own = {};
    for (const k of RUN_KEYS) if (r[k] != null) own[k] = r[k];
    const sp = el('span', { 'data-r': JSON.stringify(own) }, r.t);
    sp.style.cssText = runCss(t, r);
    ta.append(sp);
  }
  const end = document.createElement('br');
  end.setAttribute('data-end', '');
  ta.append(end);
}
// the box's words back from what the browser made of them (typing, autocorrect, dictation...)
function readEditor() {
  const runs = [];
  const walk = (node, own) => {
    for (const ch of node.childNodes) {
      if (ch.nodeType === 3) runs.push(Object.assign({ t: ch.data.replace(/ /g, ' ') }, own));
      else if (ch.nodeName === 'BR') { if (!ch.hasAttribute('data-end')) runs.push(Object.assign({ t: '\n' }, own)); }
      else if (ch.nodeType === 1) {
        const block = /^(DIV|P)$/.test(ch.nodeName);
        if (block && runs.length && !runs[runs.length - 1].t.endsWith('\n')) runs.push(Object.assign({ t: '\n' }, own));
        let mine = own;
        if (ch.dataset && ch.dataset.r) { try { mine = Object.assign({}, own, JSON.parse(ch.dataset.r)); } catch (e) { /* */ } }
        walk(ch, mine);
      }
    }
  };
  walk(editing.ta, {});
  setRuns(editing.t, runs);
}
// a text offset from a place in the box, and back
function editorOffset(node, off) {
  const root = editing.ta;
  if (!root.contains(node)) return null;
  const r = document.createRange();
  try { r.setStart(root, 0); r.setEnd(node, off); } catch (e) { return null; }
  let n = 0;
  const walk = (el) => {
    for (const ch of el.childNodes) {
      if (ch.nodeType === 3) n += ch.data.length;
      else if (ch.nodeName === 'BR') { if (!ch.hasAttribute('data-end')) n += 1; }
      else if (ch.nodeType === 1) walk(ch);
    }
  };
  walk(r.cloneContents());
  return n;
}
function editorSel() {
  const sel = window.getSelection();
  if (!editing || !sel || !sel.rangeCount) return null;
  const r = sel.getRangeAt(0);
  const a = editorOffset(r.startContainer, r.startOffset), b = editorOffset(r.endContainer, r.endOffset);
  if (a == null || b == null) return null;
  return [Math.min(a, b), Math.max(a, b)];
}
function setEditorSel(a, b) {
  const root = editing.ta;
  const at = (off) => {
    let n = 0;
    const texts = [];
    const tw = document.createTreeWalker(root, NodeFilter.SHOW_TEXT);
    for (let x = tw.nextNode(); x; x = tw.nextNode()) texts.push(x);
    for (const x of texts) { if (off <= n + x.data.length) return [x, off - n]; n += x.data.length; }
    const last = texts[texts.length - 1];
    return last ? [last, last.data.length] : [root, 0];
  };
  try {
    const r = document.createRange();
    const [sn, so] = at(a), [en, eo] = at(b);
    r.setStart(sn, so); r.setEnd(en, eo);
    const sel = window.getSelection();
    sel.removeAllRanges(); sel.addRange(r);
  } catch (e) { /* */ }
}
// typing that the page does itself (a new line, a paste): in the look of the letter before
function typeInEditor(text) {
  readEditor();
  const t = editing.t;
  const [a, b] = editorSel() || [t.v.length, t.v.length];
  const [pre, , post] = cutRuns(runsOf(t), a, b);
  const before = pre[pre.length - 1];
  const own = {};
  if (before) for (const k of RUN_KEYS) if (before[k] != null) own[k] = before[k];
  setRuns(t, pre.concat([Object.assign({ t: text }, own)], post));
  renderEditor();
  setEditorSel(a + text.length, a + text.length);
  growEditing();
}
// the look of the chosen words (null: none chosen)
function selectionLook() {
  if (!editing || !editing.sel || editing.sel[1] <= editing.sel[0]) return null;
  const t = editing.t;
  const [, mid] = cutRuns(runsOf(t), editing.sel[0], editing.sel[1]);
  if (!mid.length) return null;
  const l = Object.assign({}, t, lookOf(t, mid[0]));
  for (const k of ['b', 'i', 'u', 'st']) l[k] = mid.every((r) => lookOf(t, r)[k]);
  return l;
}
// a format: on the chosen words if some are chosen, otherwise on the whole box
function textFormat(patch) {
  if (!editing) return false;
  const t = editing.t;
  const sel = editing.sel && editing.sel[1] > editing.sel[0] ? editing.sel : null;
  const runPatch = {}, boxPatch = {};
  for (const [k, v] of Object.entries(patch)) (sel && RUN_KEYS.includes(k) ? runPatch : boxPatch)[k] = v;
  if (Object.keys(runPatch).length) formatRuns(t, sel[0], sel[1], runPatch);
  if (Object.keys(boxPatch).length) {
    Object.assign(t, boxPatch);
    clearRunKeys(t, Object.keys(boxPatch).filter((k) => RUN_KEYS.includes(k)));
  }
  renderEditor();
  placeEditing();
  if (sel) { editing.sel = sel; if (editing.away) markChosenWords(); else { editing.ta.focus(); setEditorSel(sel[0], sel[1]); } }
  return !!sel && Object.keys(runPatch).length > 0;
}
// the text menu on text boxes chosen with the lasso: a look for all of them (null: their own formatting goes)
function textBoxesFormat(patch) {
  if (!selection || !selection.texts.size) return;
  pushUndo({ kind: 'page', idx: pageIdx(selection.pv.page) });
  const keys = patch ? Object.keys(patch).filter((k) => RUN_KEYS.includes(k)) : null;
  replaceSelected({
    strokes: [...selection.strokes],
    texts: [...selection.texts].map((t) => {
      const c = JSON.parse(JSON.stringify(t));
      if (!patch) { delete c.r; return c; }
      Object.assign(c, patch);
      clearRunKeys(c, keys);
      return c;
    }),
    images: [...selection.images],
  });
}
function clearFormatting() {
  if (!editing) return;
  const t = editing.t, sel = editing.sel && editing.sel[1] > editing.sel[0] ? editing.sel : null;
  if (sel) {
    const [pre, mid, post] = cutRuns(runsOf(t), sel[0], sel[1]);
    setRuns(t, pre.concat(mid.map((r) => ({ t: r.t })), post));
  } else delete t.r;
  renderEditor(); placeEditing();
  if (sel) { editing.sel = sel; if (editing.away) markChosenWords(); else { editing.ta.focus(); setEditorSel(sel[0], sel[1]); } }
}
document.addEventListener('selectionchange', () => {
  if (!editing) return;
  const s2 = editorSel();
  if (!s2) return;           // outside the box (a menu button): the choice stays
  if (s2[0] === s2[1] && document.activeElement !== editing.ta) return;     // the box let go of the focus: same
  const was = editing.sel;
  editing.sel = s2;
  const had = was && was[1] > was[0], has = s2[1] > s2[0];
  if (had !== has || (has && (was[0] !== s2[0] || was[1] !== s2[1]))) {
    clearTimeout(editing.selT);
    editing.selT = setTimeout(() => { if (editing && current) buildToolbar(); }, 250);
  }
});

// onTap: a tap that didn't move it
function dragGrip(handle, onMove, startState, onTap) {
  handle.addEventListener('pointerdown', (e) => {
    e.preventDefault(); e.stopPropagation();
    const k = W / editing.pv.div.clientWidth;
    const sx = e.clientX, sy = e.clientY, s = startState();
    let moved = false;
    try { handle.setPointerCapture(e.pointerId); } catch (err) { /* */ }
    const mv = (ev) => {
      if (!moved && Math.hypot(ev.clientX - sx, ev.clientY - sy) < 5) return;
      moved = true;
      onMove((ev.clientX - sx) * k, (ev.clientY - sy) * k, s);
    };
    const up = (ev) => {
      handle.removeEventListener('pointermove', mv); handle.removeEventListener('pointerup', up); handle.removeEventListener('pointercancel', up);
      if (!moved && onTap && ev.type === 'pointerup' && editing) onTap();
    };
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
  Object.assign(box.style, { left: (t.x - padOf(t)) * k + 'px', top: (t.y - padOf(t)) * k + 'px', width: (t.w + 2 * padOf(t)) * k + 'px' });
  Object.assign(ta.style, {
    font: textFont(t, k), lineHeight: String(t.lh || 1.3), padding: (padOf(t) * k) + 'px', opacity: t.op == null ? 1 : t.op, minHeight: (lineH(t) * k + 2 * padOf(t) * k) + 'px',
    textTransform: t.up ? 'uppercase' : 'none', borderRadius: ((t.rr || 0) * k) + 'px', color: inkColor(t.c, isDarkPaper(pv.page.paper) && !t.bg),
    textAlign: t.al || 'left', textDecoration: [t.u ? 'underline' : '', t.st ? 'line-through' : ''].join(' ').trim() || 'none', background: t.bg || 'rgba(255,255,255,0.35)',
    border: t.bd ? Math.max(1, 1.5 * k) + 'px solid ' + inkColor(t.c, false) : '',
  });
  growEditing();
}
function growEditing() { /* the box grows by itself */ }
function styleEditing(patch) {
  if (!editing) return;
  textFormat(patch);
}

function commitText() {
  if (tableEdit) finishTable();
  if (!editing) return;
  const { pv, t, orig, snap, box } = editing;
  editing = null;
  markChosenWords();
  box.remove();
  if (window.kb) kb.close(t.v);
  // trailing spaces and empty lines go
  const keep = t.v.replace(/\s+$/, '').length;
  if (keep < t.v.length) setRuns(t, cutRuns(runsOf(t), 0, keep)[1].length ? cutRuns(runsOf(t), 0, keep)[1] : []);
  if (!keep) { t.v = ''; delete t.r; }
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

$('insertBtn').addEventListener('click', (e) => { e.stopPropagation(); openMenu('Insert', $('insertBtn')); });
$('pagesBtn').addEventListener('click', () => pageOverview());

async function insertPicture() {
  const here = visibleIndex();
  const files = await pickFiles('image/*', true);
  if (!files.length) return;
  const pv = pageViews[here];
  const added = [];
  let y = 120;
  for (const f of files) {
    try {
      const a = await pictureAsset(f, 2000);
      const w = Math.min(640, W - 120), h = w * a.h2 / a.w;
      added.push({ id: uid(), x: (W - w) / 2, y: Math.max(10, Math.min(y, ph(pv.page) - h - 20)), w, h, a: a.h });
      y += 40;
    } catch (e) { toast('Couldn’t read “' + f.name + '”'); }
  }
  if (!added.length) return;
  pushUndo({ kind: 'page', idx: here });
  pv.page.images.push(...added);
  changed(); paintPage(pv);
  selectThings(pv, new Set(), new Set(), new Set(added));
  toast('Drag the picture to move it, or its corner to resize it');
}
async function insertPages() {
  const here = visibleIndex();
  const files = await pickFiles('image/*,application/pdf,' + OFFICE_ACCEPT, true);
  if (!files.length) return;
  const pages = await pagesFromFiles(files);
  if (!pages.length) return;
  pushUndo({ kind: 'pages' });
  current.pages.splice(here + 1, 0, ...pages);
  changed(); buildPages();
  pageViews[here + 1].div.scrollIntoView({ block: 'start' });
  toast(pages.length + (pages.length === 1 ? ' page' : ' pages') + ' added');
}

// ---- actions of the menus ----------------------------------------------------------------------

function pageAction(kind) {
  commitText();
  const here = visibleIndex();
  if (kind === 'dup') {
    pushUndo({ kind: 'pages' });
    const copy = JSON.parse(JSON.stringify(current.pages[here])); copy.id = uid();
    current.pages.splice(here + 1, 0, copy); changed(); buildPages();
    pageViews[here + 1].div.scrollIntoView({ block: 'start' });
  } else if (kind === 'up' || kind === 'down') {
    const to = kind === 'up' ? here - 1 : here + 1;
    if (to < 0 || to >= current.pages.length) return;
    pushUndo({ kind: 'pages' });
    const [p] = current.pages.splice(here, 1); current.pages.splice(to, 0, p);
    changed(); buildPages(); pageViews[to].div.scrollIntoView({ block: 'start' });
  } else if (kind === 'del') {
    if (current.pages.length === 1) { toast('A notebook keeps at least one page'); return; }
    pushUndo({ kind: 'pages' });
    current.pages.splice(here, 1); changed(); buildPages();
    toast('Page deleted (Undo brings it back)');
  }
}

function templateGrid(value, pick, paper) {
  const g = el('div', { class: 'presets' });
  for (const [k, name] of Object.entries(TEMPLATES)) {
    const c = el('canvas', { width: 66, height: 86 });
    drawBackground(c.getContext('2d'), k, paper || 'white', 66 / W, H);
    const b = button('', () => { for (const x of g.children) x.classList.remove('active'); b.classList.add('active'); pick(k); }, k === value ? 'active' : '');
    b.append(c, name);
    g.append(b);
  }
  return g;
}
const sizeSelect = (value, pick) => el('select', { onchange: (e) => pick(e.target.value) },
  ...Object.entries(SIZES).map(([k, v]) => el('option', { value: k, selected: k === (value || 'a4') }, v.name)));
const paperSelect = (value, pick) => el('select', { onchange: (e) => pick(e.target.value) },
  ...Object.entries(PAPER_NAMES).map(([k, v]) => el('option', { value: k, selected: k === value }, v)));

async function paperDialog(all) {
  commitText();
  const here = visibleIndex();
  const page = current.pages[here];
  let template = page.template, paper = page.paper, size = page.size || 'a4';
  const r = await modal(all ? 'Paper for every page' : 'Paper of page ' + (here + 1), (b, close) => b.append(
    el('label', {}, 'Lines and patterns', templateGrid(template, (v) => { template = v; }, paper)),
    el('div', { class: 'row' }, el('label', {}, 'Colour', paperSelect(paper, (v) => { paper = v; })), el('label', {}, 'Size', sizeSelect(size, (v) => { size = v; }))),
    el('p', { class: 'small' }, 'Pages made from a PDF or a picture keep it; the lines go over it.'),
    buttonsRow(button('Cancel', () => close(null)), button('Apply', () => close('ok'), 'primary'))), 'wide');
  if (r !== 'ok') return;
  pushUndo({ kind: 'pages' });
  const apply = (p) => {
    const n = Object.assign({}, p, { template, paper });
    if (!p.bg) {
      if (size === 'a4') { delete n.size; delete n.h; } else { n.size = size; n.h = Math.round(W * SIZES[size].r); }
    }
    return n;
  };
  if (all) { current.pages = current.pages.map(apply); current.template = template; current.paper = paper; current.size = size; }
  else current.pages[here] = apply(page);
  changed(); buildPages();
  pageViews[here].div.scrollIntoView({ block: 'start' });
}

async function goToPage() {
  const n = el('input', { type: 'number', min: 1, max: current.pages.length, value: visibleIndex() + 1, inputmode: 'numeric' });
  if (await modal('Go to page', (b, close) => b.append(el('label', {}, 'Page (1–' + current.pages.length + ')', n),
    buttonsRow(button('Cancel', () => close(null)), button('Go', () => close('ok'), 'primary')))) !== 'ok') return;
  const i = Math.max(1, Math.min(current.pages.length, parseInt(n.value, 10) || 1)) - 1;
  pageViews[i].div.scrollIntoView({ block: 'start' });
}

// pages with something on them already
const PAGE_TEMPLATES = {
  meeting: { name: 'Meeting notes', template: 'ruled', texts: [
    { x: 110, y: 40, w: 760, v: 'Meeting', s: 48, f: 'fraunces', b: true },
    { x: 110, y: 150, w: 380, v: 'Date:', s: 24 }, { x: 520, y: 150, w: 380, v: 'People:', s: 24 },
    { x: 110, y: 260, w: 760, v: 'Agenda', s: 30, b: true }, { x: 110, y: 700, w: 760, v: 'Notes', s: 30, b: true },
    { x: 110, y: 1150, w: 760, v: 'Actions', s: 30, b: true }] },
  todo: { name: 'To-do list', template: 'todo', texts: [{ x: 40, y: 30, w: 760, v: 'To do', s: 52, f: 'fraunces', b: true }] },
  week: { name: 'Week planner', template: 'week', texts: [{ x: 30, y: 26, w: 900, v: 'Week of ' + new Date().toLocaleDateString(), s: 40, f: 'fraunces', b: true }] },
  day: { name: 'Day planner', template: 'day', texts: [{ x: 30, y: 30, w: 900, v: new Date().toLocaleDateString([], { weekday: 'long', day: 'numeric', month: 'long' }), s: 40, f: 'fraunces', b: true }] },
  month: { name: 'Month planner', template: 'month', texts: [{ x: 24, y: 30, w: 900, v: new Date().toLocaleDateString([], { month: 'long', year: 'numeric' }), s: 44, f: 'fraunces', b: true }] },
  lecture: { name: 'Lecture (Cornell)', template: 'cornell', texts: [
    { x: 20, y: 40, w: 940, v: 'Lecture', s: 44, f: 'fraunces', b: true },
    { x: 20, y: 140, w: 260, v: 'Questions', s: 22, b: true }, { x: 320, y: 140, w: 640, v: 'Notes', s: 22, b: true },
    { x: 20, y: 1124, w: 900, v: 'Summary', s: 22, b: true }] },
  reading: { name: 'Reading notes', template: 'ruled', texts: [
    { x: 110, y: 30, w: 760, v: 'Reading notes', s: 44, f: 'fraunces', b: true },
    { x: 110, y: 100, w: 400, v: 'Book:', s: 24 }, { x: 520, y: 100, w: 380, v: 'Author:', s: 24 }] },
  storyboard: { name: 'Storyboard', template: 'storyboard', size: 'a4land', texts: [] },
  graph: { name: 'Graph paper', template: 'graph', texts: [] },
  habits: { name: 'Habit tracker', template: 'grid', texts: [
    { x: 30, y: 26, w: 900, v: 'Habits: ' + new Date().toLocaleDateString([], { month: 'long' }), s: 40, f: 'fraunces', b: true }] },
};
async function templateDialog() {
  const pick = await modal('A page from a template', (b, close) => {
    const g = el('div', { class: 'presets' });
    for (const [k, t] of Object.entries(PAGE_TEMPLATES)) {
      const c = el('canvas', { width: 66, height: 86 });
      drawBackground(c.getContext('2d'), t.template, 'ivory', 66 / W, H);
      const bt = button('', () => close(k));
      bt.append(c, t.name);
      g.append(bt);
    }
    b.append(g, buttonsRow(button('Cancel', () => close(null))));
  }, 'wide');
  if (!pick) return;
  const t = PAGE_TEMPLATES[pick];
  const here = visibleIndex();
  const p = newPage(t.template, (current.pages[here] || {}).paper || 'ivory', t.size || current.size);
  p.texts = t.texts.map((x) => Object.assign({ id: uid(), c: '#1b2230', f: 'sans', s: 24, b: false, i: false, u: false, al: 'left', bg: '', bd: false }, x));
  pushUndo({ kind: 'pages' });
  current.pages.splice(here + 1, 0, p);
  changed(); buildPages();
  pageViews[here + 1].div.scrollIntoView({ block: 'start' });
}

// a text box in the middle of what is in view
function insertText(props) {
  commitText();
  const here = visibleIndex(), pv = pageViews[here];
  const r = pv.div.getBoundingClientRect(), box = $('pages').getBoundingClientRect();
  const y = Math.max(40, Math.min(ph(pv.page) - 200, ((box.top + box.height / 3) - r.top) / r.height * ph(pv.page)));
  const t = Object.assign({ id: uid(), x: 200, y, w: 560, v: 'Text', c: prefs.colors.text || '#1b2230' }, prefs.text,
    { ls: '', st: false, up: false, u: false, al: 'left', bg: '', bd: false, op: 1 }, props);
  pushUndo({ kind: 'page', idx: here });
  pv.page.texts.push(t);
  changed(); paintPage(pv);
  selectThings(pv, new Set(), new Set([t]), new Set());
}

// ---- clipboard: copy, cut, paste (between pages and notebooks)
let clip = null;
function copySelection() {
  if (!selection) return;
  clip = JSON.parse(JSON.stringify({ strokes: [...selection.strokes], texts: [...selection.texts], images: [...selection.images] }));
  try { localStorage.setItem('pinotes.clip', JSON.stringify(clip)); } catch (e) { /* too big: this session only */ }
  toast('Copied');
}
function cutSelection() { if (!selection) return; copySelection(); deleteSelection(); }
function pasteClip() {
  if (!clip) { try { clip = JSON.parse(localStorage.getItem('pinotes.clip')); } catch (e) { clip = null; } }
  if (!clip) { toast('Nothing copied yet'); return; }
  const here = visibleIndex(), pv = pageViews[here];
  pushUndo({ kind: 'page', idx: here });
  const c = JSON.parse(JSON.stringify(clip));
  const strokes = c.strokes.map((x) => (x.t === 'rn' ? rnStroke(x.j, x.hl) : x));
  c.texts.forEach((x) => { x.id = uid(); }); c.images.forEach((x) => { x.id = uid(); });
  pv.page.strokes.push(...strokes); pv.page.texts.push(...c.texts); pv.page.images.push(...c.images);
  changed(); paintPage(pv);
  selectThings(pv, new Set(strokes), new Set(c.texts), new Set(c.images));
  toast('Pasted: drag it where it goes');
}
try { clip = JSON.parse(localStorage.getItem('pinotes.clip')); } catch (e) { clip = null; }
function selectAll() {
  const pv = pageViews[visibleIndex()];
  if (!pv) return;
  const p = pv.page;
  if (!p.strokes.length && !p.texts.length && !p.images.length) { toast('Nothing on this page'); return; }
  selectThings(pv, new Set(p.strokes), new Set(p.texts), new Set(p.images));
}
async function clearPage() {
  const here = visibleIndex(), pv = pageViews[here];
  if (!(await confirmBox('Clear page ' + (here + 1) + '?', 'Its writing, text and pictures go (Undo brings them back).', 'Clear', true))) return;
  pushUndo({ kind: 'page', idx: here });
  pv.page.strokes = []; pv.page.texts = []; pv.page.images = [];
  clearSelection(); changed(); paintPage(pv);
}
$('selCopy2').addEventListener('click', copySelection);
$('selCut').addEventListener('click', cutSelection);
$('selFront').addEventListener('click', () => {
  if (!selection) return;
  const p = selection.pv.page;
  pushUndo({ kind: 'page', idx: pageIdx(p) });
  p.strokes = p.strokes.filter((x) => !selection.strokes.has(x)).concat([...selection.strokes]);
  p.texts = p.texts.filter((x) => !selection.texts.has(x)).concat([...selection.texts]);
  p.images = p.images.filter((x) => !selection.images.has(x)).concat([...selection.images]);
  changed(); paintPage(selection.pv);
});

async function duplicateCurrent() {
  await flushSave();
  const copy = JSON.parse(JSON.stringify(current));
  copy.id = uid(); copy.title += ' (copy)'; copy.created = copy.updated = now(); delete copy.rev;
  await dbPut({ id: copy.id, nb: copy, rev: 0, dirty: true, deleted: false, updated: copy.updated });
  scheduleSync();
  toast('“' + copy.title + '” is on the shelf');
}
async function notebookInfo() {
  const n = current, strokes = n.pages.reduce((a, p) => a + p.strokes.length, 0), texts = n.pages.reduce((a, p) => a + p.texts.length, 0);
  const words = n.pages.reduce((a, p) => a + p.texts.reduce((b, t) => b + String(t.v).split(/\s+/).filter(Boolean).length, 0), 0);
  await modal(n.title, (b, close) => b.append(el('div', { class: 'keys' },
    el('span', {}, 'Pages'), el('span', {}, String(n.pages.length)),
    el('span', {}, 'Strokes'), el('span', {}, String(strokes)),
    el('span', {}, 'Text boxes'), el('span', {}, texts + ' (' + words + ' words)'),
    el('span', {}, 'Folder'), el('span', {}, folderName(n.folder) || 'None'),
    el('span', {}, 'Tags'), el('span', {}, (n.tags || []).join(', ') || 'None'),
    el('span', {}, 'Made'), el('span', {}, new Date(n.created).toLocaleString()),
    el('span', {}, 'Changed'), el('span', {}, new Date(n.updated).toLocaleString()),
    el('span', {}, 'On the Pi'), el('span', {}, currentRev ? 'version ' + currentRev : 'not yet')),
  buttonsRow(button('Done', () => close(null), 'primary'))));
}

// ---- more ways out: SVG, Word, text, backup, print

function svgOfPage(page) {
  const h = ph(page), parts = [];
  parts.push(`<rect width="${W}" height="${h}" fill="${PAPERS[page.paper] || '#fff'}"/>`);
  const esc = (x) => String(x).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
  // the paper's lines as a picture under the vector writing
  const bg = document.createElement('canvas'); bg.width = W; bg.height = h;
  drawBackground(bg.getContext('2d'), page.template, page.paper, 1, h);
  parts.push(`<image href="${bg.toDataURL('image/png')}" width="${W}" height="${h}"/>`);
  for (const im of page.images) { if (im.tb) { parts.push(svgTable(im)); continue; } const img = assetImage(im.a); if (img) { const c = document.createElement('canvas'), nw = img.naturalWidth || img.width, nh = img.naturalHeight || img.height, cr = im.cr || [0, 0, 1, 1]; c.width = Math.max(1, Math.round((cr[2] - cr[0]) * nw)); c.height = Math.max(1, Math.round((cr[3] - cr[1]) * nh)); c.getContext('2d').drawImage(img, cr[0] * nw, cr[1] * nh, c.width, c.height, 0, 0, c.width, c.height); parts.push(`<image href="${c.toDataURL('image/jpeg', 0.9)}" x="${im.x}" y="${im.y}" width="${im.w}" height="${im.h}"/>`); } }
  for (const s of page.strokes) {
    if (s.t === 'rn') {
      try {
        for (const o of JSON.parse(ink.render(JSON.stringify(s.j)))) {
          const col = `rgba(${o[2]},${o[3]},${o[4]},${(o[5] / 255).toFixed(3)})`;
          if (o[0] === 'f') parts.push(`<path d="${o[1]}" fill="${col}"${o[6] ? ' fill-rule="evenodd"' : ''}/>`);
          else parts.push(`<path d="${o[1]}" fill="none" stroke="${col}" stroke-width="${o[6]}" stroke-linecap="${['butt', 'round', 'square'][o[7]]}" stroke-linejoin="${['miter', 'round', 'bevel'][o[8]]}"${o[9] && o[9].length ? ` stroke-dasharray="${o[9].join(' ')}"` : ''}/>`);
        }
      } catch (e) { /* */ }
    } else if (s.p && s.p.length >= 6) {
      let d = 'M' + s.p[0] + ' ' + s.p[1];
      for (let i = 3; i < s.p.length; i += 3) d += ' L' + s.p[i] + ' ' + s.p[i + 1];
      parts.push(`<path d="${d}" fill="none" stroke="${s.c}" stroke-width="${s.w}" stroke-linecap="round" stroke-linejoin="round"${s.t === 'hl' ? ' opacity="0.42"' : ''}/>`);
    }
  }
  for (const t of page.texts) {
    const lines = layoutText(t), hh = Math.max(lineH(t), lines.h);
    const op = t.op != null && t.op < 1 ? ` opacity="${t.op}"` : '';
    if (t.bg || t.bd) parts.push(`<rect x="${t.x - padOf(t)}" y="${t.y - padOf(t)}" width="${t.w + 2 * padOf(t)}" height="${hh + 2 * padOf(t)}" rx="${t.rr || 0}" fill="${t.bg || 'none'}"${t.bd ? ` stroke="${t.bc || t.c}" stroke-width="${t.bw || 1.5}"` : ''}${op}/>`);
    for (const ln of lines) for (const pl of placeLine(t, ln)) {
      const l = pl.f.l;
      if (l.hl) parts.push(`<rect x="${pl.x}" y="${pl.y}" width="${pl.w}" height="${(pl.a + pl.d) * pl.size}" fill="${l.hl}"${op}/>`);
      if (pl.f.space && !l.u && !l.st) continue;
      const deco = [l.u ? 'underline' : '', l.st ? 'line-through' : ''].join(' ').trim();
      parts.push(`<text x="${pl.x}" y="${pl.base}" font-family="${esc((FONTS[l.f] || FONTS.sans).css)}" font-size="${pl.size}" fill="${l.c}"${l.b ? ' font-weight="700"' : ''}${l.i ? ' font-style="italic"' : ''}${deco ? ` text-decoration="${deco}"` : ''} xml:space="preserve"${op}>${esc(pl.f.text)}</text>`);
    }
  }
  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${W} ${h}" width="${W}" height="${h}">${parts.join('\n')}</svg>`;
}
async function exportSvg(nb, i) {
  await ensureAssets(nb.pages[i]); await inkReady;
  const file = new File([svgOfPage(nb.pages[i])], (nb.title || 'Notebook') + ' - page ' + (i + 1) + '.svg', { type: 'image/svg+xml' });
  await shareOrDownload([file], nb.title, false);
}
async function exportText(nb) {
  const out = [nb.title, ''];
  nb.pages.forEach((p, i) => {
    const t = p.texts.slice().sort((a, b) => a.y - b.y || a.x - b.x).map((x) => String(x.v))
      .concat((p.images || []).filter(isTable).map((im) => im.tb.rows.map((r) => r.join('\t')).join('\n')));
    if (t.length) out.push('— Page ' + (i + 1) + ' —', ...t, '');
  });
  await shareOrDownload([new File([out.join('\n')], (nb.title || 'Notebook') + '.txt', { type: 'text/plain' })], nb.title, false);
}
// a backup: the notebook with its pictures, one file (Import… takes it back)
async function exportBackup(nb) {
  const assets = {};
  for (const p of nb.pages) for (const h of pageAssets(p)) {
    const rec = await assetGet(h);
    if (rec) assets[h] = await new Promise((res) => { const r = new FileReader(); r.onload = () => res(r.result); r.readAsDataURL(rec.blob); });
  }
  const data = JSON.stringify({ pinotes: 1, notebook: nb, assets });
  await shareOrDownload([new File([data], (nb.title || 'Notebook') + '.pinotes', { type: 'application/json' })], nb.title, false);
}
async function importBackup(file) {
  const d = JSON.parse(await file.text());
  if (!d.pinotes || !d.notebook) throw new Error('not a Pi Notes backup');
  for (const [h, url] of Object.entries(d.assets || {})) {
    const blob = await (await fetch(url)).blob();
    if (!(await assetGet(h))) await assetPut({ h, blob, up: false });
  }
  const nb = d.notebook;
  nb.id = uid(); nb.updated = now(); delete nb.rev;
  nb.pages.forEach(fixPage);
  await dbPut({ id: nb.id, nb, rev: 0, dirty: true, deleted: false, updated: nb.updated });
  scheduleSync();
  return nb;
}

// a Word document: each page as a picture, then its typed text (Word, Pages, Google Docs open it)
const crcTable = (() => { const t = new Uint32Array(256); for (let n = 0; n < 256; n++) { let c = n; for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1; t[n] = c >>> 0; } return t; })();
function crc32(b) { let c = 0xffffffff; for (let i = 0; i < b.length; i++) c = crcTable[(c ^ b[i]) & 255] ^ (c >>> 8); return (c ^ 0xffffffff) >>> 0; }
function zip(files) {          // [{ name, data: Uint8Array }], stored (no compression): a valid .zip/.docx
  const enc = new TextEncoder(), parts = [], central = [];
  let off = 0;
  const u16 = (v) => [v & 255, (v >> 8) & 255], u32 = (v) => [v & 255, (v >> 8) & 255, (v >> 16) & 255, (v >>> 24) & 255];
  for (const f of files) {
    const name = enc.encode(f.name), crc = crc32(f.data), n = f.data.length;
    const head = new Uint8Array([...u32(0x04034b50), ...u16(20), ...u16(0), ...u16(0), ...u16(0), ...u16(0), ...u32(crc), ...u32(n), ...u32(n), ...u16(name.length), ...u16(0)]);
    parts.push(head, name, f.data);
    central.push(new Uint8Array([...u32(0x02014b50), ...u16(20), ...u16(20), ...u16(0), ...u16(0), ...u16(0), ...u16(0), ...u32(crc), ...u32(n), ...u32(n), ...u16(name.length), ...u16(0), ...u16(0), ...u16(0), ...u16(0), ...u32(0), ...u32(off)]), name);
    off += head.length + name.length + n;
  }
  const csize = central.reduce((a, b) => a + b.length, 0);
  const end = new Uint8Array([...u32(0x06054b50), ...u16(0), ...u16(0), ...u16(files.length), ...u16(files.length), ...u32(csize), ...u32(off), ...u16(0)]);
  return new Blob([...parts, ...central, end]);
}
const xmlEsc = (x) => String(x).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
// a font's first real family name (for Word and spreadsheets)
function wordFont(f) {
  const fams = (FONTS[f] || FONTS.sans).css.split(',').map((x) => x.trim().replace(/^"|"$/g, ''));
  return fams.find((x) => !/^(-|ui-|BlinkMac|system-ui|sans-serif|serif|monospace|cursive)/.test(x)) || 'Calibri';
}
// a text box as Word paragraphs, each run with its look
function docxRun(text, l, box) {
  const hex = (c) => (c && /^#[0-9a-f]{6}$/i.test(c) ? c.slice(1) : null);
  const pr = [];
  if (l.f && FONTS[l.f]) { const fam = wordFont(l.f); pr.push(`<w:rFonts w:ascii="${xmlEsc(fam)}" w:hAnsi="${xmlEsc(fam)}"/>`); }
  if (l.b) pr.push('<w:b/>');
  if (l.i) pr.push('<w:i/>');
  if (l.st) pr.push('<w:strike/>');
  if (box.up) pr.push('<w:caps/>');
  if (hex(l.c)) pr.push(`<w:color w:val="${hex(l.c)}"/>`);
  pr.push(`<w:sz w:val="${Math.round(Math.min(144, Math.max(12, l.s * 0.85)))}"/>`);
  if (hex(l.hl)) pr.push(`<w:shd w:val="clear" w:color="auto" w:fill="${hex(l.hl)}"/>`);
  if (l.u) pr.push('<w:u w:val="single"/>');
  if (l.va) pr.push(`<w:vertAlign w:val="${l.va === 'sup' ? 'superscript' : 'subscript'}"/>`);
  return `<w:r><w:rPr>${pr.join('')}</w:rPr><w:t xml:space="preserve">${xmlEsc(text)}</w:t></w:r>`;
}
function docxParas(t) {
  const paras = [[]];
  for (const r of runsOf(t)) r.t.split('\n').forEach((part, i) => { if (i) paras.push([]); if (part) paras[paras.length - 1].push(docxRun(part, lookOf(t, r), t)); });
  const jc = { center: 'center', right: 'right', justify: 'both' }[t.al];
  const ppr = jc || t.bg ? `<w:pPr>${t.bg && /^#[0-9a-f]{6}$/i.test(t.bg) ? `<w:shd w:val="clear" w:color="auto" w:fill="${t.bg.slice(1)}"/>` : ''}${jc ? `<w:jc w:val="${jc}"/>` : ''}</w:pPr>` : '';
  let n = 0;
  return paras.map((runs) => {
    const mark = t.ls === 'bullet' ? '•  ' : t.ls === 'number' ? (++n) + '.  ' : t.ls === 'check' ? '☐  ' : '';
    return `<w:p>${ppr}${mark ? docxRun(mark, lookOf(t), t) : ''}${runs.join('')}</w:p>`;
  });
}
async function exportDocx(nb) {
  toast('Making the Word document…', 60000);
  const enc = new TextEncoder(), esc = (x) => String(x).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
  const files = [], rels = [], body = [];
  body.push(`<w:p><w:pPr><w:pStyle w:val="Title"/></w:pPr><w:r><w:rPr><w:sz w:val="48"/></w:rPr><w:t>${esc(nb.title)}</w:t></w:r></w:p>`);
  for (let i = 0; i < nb.pages.length; i++) {
    const page = nb.pages[i];
    const c = await pageCanvas(page, 1240);
    const png = new Uint8Array(await (await new Promise((r) => c.toBlob(r, 'image/png'))).arrayBuffer());
    files.push({ name: 'word/media/page' + (i + 1) + '.png', data: png });
    rels.push(`<Relationship Id="rP${i + 1}" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/image" Target="media/page${i + 1}.png"/>`);
    const cx = 5943600, cy = Math.round(cx * c.height / c.width);   // 6.5 inches wide
    body.push(`<w:p><w:r><w:drawing><wp:inline><wp:extent cx="${cx}" cy="${cy}"/><wp:docPr id="${i + 1}" name="Page ${i + 1}"/><a:graphic xmlns:a="http://schemas.openxmlformats.org/drawingml/2006/main"><a:graphicData uri="http://schemas.openxmlformats.org/drawingml/2006/picture"><pic:pic xmlns:pic="http://schemas.openxmlformats.org/drawingml/2006/picture"><pic:nvPicPr><pic:cNvPr id="${i + 1}" name="page${i + 1}.png"/><pic:cNvPicPr/></pic:nvPicPr><pic:blipFill><a:blip r:embed="rP${i + 1}"/><a:stretch><a:fillRect/></a:stretch></pic:blipFill><pic:spPr><a:xfrm><a:off x="0" y="0"/><a:ext cx="${cx}" cy="${cy}"/></a:xfrm><a:prstGeom prst="rect"><a:avLst/></a:prstGeom></pic:spPr></pic:pic></a:graphicData></a:graphic></wp:inline></w:drawing></w:r></w:p>`);
    for (const t of page.texts.slice().sort((a, b) => a.y - b.y || a.x - b.x)) body.push(...docxParas(t));
    for (const im of (page.images || []).filter(isTable)) body.push(docxTable(im));
    if (i < nb.pages.length - 1) body.push('<w:p><w:r><w:br w:type="page"/></w:r></w:p>');
  }
  const doc = `<?xml version="1.0" encoding="UTF-8" standalone="yes"?><w:document xmlns:w="http://schemas.openxmlformats.org/wordprocessingml/2006/main" xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships" xmlns:wp="http://schemas.openxmlformats.org/drawingml/2006/wordprocessingDrawing"><w:body>${body.join('')}<w:sectPr><w:pgSz w:w="11906" w:h="16838"/><w:pgMar w:top="1000" w:right="1000" w:bottom="1000" w:left="1000"/></w:sectPr></w:body></w:document>`;
  files.push(
    { name: '[Content_Types].xml', data: enc.encode('<?xml version="1.0" encoding="UTF-8"?><Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types"><Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/><Default Extension="xml" ContentType="application/xml"/><Default Extension="png" ContentType="image/png"/><Override PartName="/word/document.xml" ContentType="application/vnd.openxmlformats-officedocument.wordprocessingml.document.main+xml"/></Types>') },
    { name: '_rels/.rels', data: enc.encode('<?xml version="1.0" encoding="UTF-8"?><Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"><Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/officeDocument" Target="word/document.xml"/></Relationships>') },
    { name: 'word/_rels/document.xml.rels', data: enc.encode('<?xml version="1.0" encoding="UTF-8"?><Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">' + rels.join('') + '</Relationships>') },
    { name: 'word/document.xml', data: enc.encode(doc) });
  const blob = zip(files.reverse());
  $('toast').hidden = true;
  await shareOrDownload([new File([blob], (nb.title || 'Notebook') + '.docx', { type: 'application/vnd.openxmlformats-officedocument.wordprocessingml.document' })], nb.title, false);
}

async function printNotebook(nb) {
  toast('Getting the pages ready…', 60000);
  const imgs = [];
  for (const p of nb.pages) imgs.push((await pageCanvas(p, 1400)).toDataURL('image/jpeg', 0.92));
  $('toast').hidden = true;
  const frame = el('iframe', { style: { position: 'fixed', right: '0', bottom: '0', width: '0', height: '0', border: '0' } });
  document.body.append(frame);
  frame.contentDocument.write('<!doctype html><title>' + (nb.title || '') + '</title><style>@page{margin:0}body{margin:0}img{width:100%;display:block;page-break-after:always}</style>' + imgs.map((u) => '<img src="' + u + '">').join(''));
  frame.contentDocument.close();
  setTimeout(() => { frame.contentWindow.focus(); frame.contentWindow.print(); setTimeout(() => frame.remove(), 2000); }, 400);
}

async function shortcutsDialog() {
  const k = [['⌘Z / ⇧⌘Z', 'Undo / redo'], ['⌘C ⌘X ⌘V', 'Copy, cut, paste'], ['⌘A', 'Select all on the page'], ['⌘D', 'Duplicate the selection'], ['⌫', 'Delete the selection'],
    ['⌘+ ⌘− ⌘0', 'Zoom in, out, 100%'], ['⌘ + scroll, pinch', 'Zoom the pages'], ['⌘G', 'Go to page'], ['⌘E', 'Share as PDF'], ['⌘P', 'Print'], ['⌘↵', 'New page'],
    ['1–9', 'Pen 1 to 9'], ['S T E L', 'Shapes, text, eraser, select'], ['H', 'Hand (scroll only)'], ['R', 'Read only'], ['F', 'Focus mode'], ['Shift (shapes)', 'Snap'], ['↵ / Esc (shapes)', 'Finish / cancel'],
    ['Hold the pen still', 'The stroke becomes a clean shape (keep moving to stretch it)'], ['⌘B ⌘I ⌘U (text)', 'Bold, italic, underline: the chosen words, or the box'],
    ['Tab / ⇧Tab (table)', 'Next / previous cell'], ['↵ / ⇧↵ (table)', 'The cell below / a new line in the cell']];
  await modal('Keyboard shortcuts', (b, close) => b.append(el('div', { class: 'keys' }, ...k.flatMap(([a, c]) => [el('kbd', {}, a), el('span', {}, c)])),
    buttonsRow(button('Done', () => close(null), 'primary'))));
}
async function aboutDialog() {
  await modal('Pi Notes', (b, close) => b.append(
    el('p', {}, 'Handwritten notes on your own Raspberry Pi: they live on your devices and sync to the Pi.'),
    el('p', { class: 'small' }, 'The pens and shapes are Rnote’s engine (rnote-compose, GPL-3.0-or-later, by The Rnote Authors), built as WebAssembly. The look takes after OwlLuna (MIT) and Rnote. PDF reading: pdf.js (Mozilla, Apache-2.0). Fraunces typeface: SIL Open Font Licence. Pi Notes is GPL-3.0-or-later.'),
    buttonsRow(button('Done', () => close(null), 'primary'))));
}

// ---- keyboard
document.addEventListener('keydown', (e) => {
  if (!current || $('editorView').hidden || document.querySelector('.modalBack')) return;
  const tgt = e.target.tagName;
  if (tgt === 'INPUT' || tgt === 'TEXTAREA' || tgt === 'SELECT' || e.target.isContentEditable) return;
  const m = e.metaKey || e.ctrlKey, key = e.key.toLowerCase();
  if (m && key === 'c') { e.preventDefault(); copySelection(); }
  else if (m && key === 'x') { e.preventDefault(); cutSelection(); }
  else if (m && key === 'v') { e.preventDefault(); pasteClip(); }
  else if (m && key === 'a') { e.preventDefault(); selectAll(); }
  else if (m && key === 'd') { e.preventDefault(); $('selCopy').click(); }
  else if (m && (key === '=' || key === '+')) { e.preventDefault(); setZoom(prefs.zoom * 1.2); }
  else if (m && key === '-') { e.preventDefault(); setZoom(prefs.zoom / 1.2); }
  else if (m && key === '0') { e.preventDefault(); setZoom(1); }
  else if (m && key === 'g') { e.preventDefault(); goToPage(); }
  else if (m && key === 'e') { e.preventDefault(); exportPdf(current, current.pages, true); }
  else if (m && key === 'p') { e.preventDefault(); printNotebook(current); }
  else if (m && key === 'enter') { e.preventDefault(); addPage(visibleIndex() + 1); }
  else if (!m && /^[1-9]$/.test(key) && prefs.pens[+key - 1]) choosePen(+key - 1);
  else if (!m && key === 's') chooseTool('shaper');
  else if (!m && key === 't') chooseTool('text');
  else if (!m && key === 'e') chooseTool('eraser');
  else if (!m && key === 'l') chooseTool('lasso');
  else if (!m && key === 'h') chooseTool('hand');
  else if (!m && key === 'r') toggleReadOnly();
  else if (!m && key === 'f') setFocus(!$('editorView').classList.contains('focus'));
});

// ---- the laser pointer: a trail that fades (nothing is kept)
const laser = { pts: [], frame: 0, pv: null };
function laserAdd(pv, x, y) {
  if (laser.pv && laser.pv !== pv) clearLive(laser.pv);
  laser.pv = pv;
  laser.pts.push([x, y, performance.now()]);
  if (!laser.frame) laser.frame = requestAnimationFrame(laserDraw);
}
function laserDraw() {
  laser.frame = 0;
  const pv = laser.pv;
  if (!pv) return;
  const t = performance.now();
  laser.pts = laser.pts.filter((p) => t - p[2] < 900);
  const ctx = liveCtx(pv), sc = pv.scale;
  clearLive(pv);
  ctx.save();
  ctx.lineCap = ctx.lineJoin = 'round';
  ctx.shadowColor = prefs.laser || '#e01b24'; ctx.shadowBlur = 12 * sc;
  for (let i = 1; i < laser.pts.length; i++) {
    const a = laser.pts[i - 1], b = laser.pts[i];
    ctx.globalAlpha = Math.max(0, 1 - (t - b[2]) / 900);
    ctx.strokeStyle = prefs.laser || '#e01b24'; ctx.lineWidth = 5 * sc;
    ctx.beginPath(); ctx.moveTo(a[0] * sc, a[1] * sc); ctx.lineTo(b[0] * sc, b[1] * sc); ctx.stroke();
  }
  ctx.restore();
  if (laser.pts.length) laser.frame = requestAnimationFrame(laserDraw);
}

// ---- pages menu and more

// ---- the page overview: every page small; choose some, drag them elsewhere, delete, copy or export them

const thumbCache = new WeakMap();      // page -> { sig, url }
function thumbSig(p) { return [p.strokes.length, p.texts.length, p.images.length, p.template, p.paper, p.bg, p.size, p.strokes[p.strokes.length - 1] && JSON.stringify(strokeBox(p.strokes[p.strokes.length - 1]))].join('|'); }
async function thumbOf(p, width) {
  const sig = thumbSig(p), hit = thumbCache.get(p);
  if (hit && hit.sig === sig) return hit.url;
  const c = await pageCanvas(p, width);
  const url = await new Promise((res) => c.toBlob((b) => res(URL.createObjectURL(b)), 'image/jpeg', 0.82));
  if (hit) URL.revokeObjectURL(hit.url);
  thumbCache.set(p, { sig, url });
  return url;
}
let overview = null;
function pageOverview() {
  if (!current || overview) return;
  commitText(); clearSelection();
  const here = visibleIndex();
  const chosen = new Set();          // pages (objects)
  const root = el('div', { class: 'overview', role: 'dialog', 'aria-label': 'All pages' });
  const count = el('span', { class: 'ovCount' });
  const grid = el('div', { class: 'ovGrid' });
  const act = (label, fn, cls, attrs) => button(label, fn, cls || '', attrs || {});
  const bDel = act('Delete', () => removeChosen(), 'danger'), bDup = act('Duplicate', () => duplicateChosen());
  const bEarlier = act('◀ Earlier', () => shift(-1), '', { title: 'Move the chosen pages one place earlier' });
  const bLater = act('Later ▶', () => shift(1), '', { title: 'Move the chosen pages one place later' });
  const bFirst = act('To the start', () => moveChosen(0)), bLast = act('To the end', () => moveChosen(current.pages.length));
  const bPdf = act('Export PDF', () => exportChosen('pdf')), bPng = act('Pictures', () => exportChosen('png'), '', { title: 'Export the chosen pages as pictures (PNG)' });
  const bOpen = act('Open', () => { const i = current.pages.indexOf([...chosen][0]); close(i); }, 'primary');
  const bAll = act('Choose all', () => { if (chosen.size === current.pages.length) chosen.clear(); else current.pages.forEach((p) => chosen.add(p)); render(); });
  root.append(
    el('header', { class: 'ovBar' },
      button('‹ Back', () => close(), 'ovBack'), el('h2', {}, 'Pages'), count, el('span', { class: 'grow' }), bAll,
      act('+ Page', () => { pushUndo({ kind: 'pages' }); const at = chosen.size ? Math.max(...[...chosen].map((p) => current.pages.indexOf(p))) + 1 : current.pages.length; const last = current.pages[Math.max(0, at - 1)] || {}; current.pages.splice(at, 0, newPage(last.template || current.template, last.paper || current.paper, last.size || current.size)); changed(); render(); })),
    el('div', { class: 'ovTools' }, bOpen, bEarlier, bLater, bFirst, bLast, bDup, bPdf, bPng, bDel),
    el('p', { class: 'ovHint' }, 'Tap pages to choose them. Drag a page (hold it a moment with a finger) to move it, with the others chosen. Double-tap a page to open it.'),
    grid);
  document.body.append(root);
  overview = { root, close };
  const io = new IntersectionObserver((ents) => {
    for (const e of ents) {
      if (!e.isIntersecting) continue;
      const img = e.target, p = img._page;
      io.unobserve(img);
      thumbOf(p, 300).then((u) => { if (img._page === p) img.src = u; }).catch(() => {});
    }
  }, { root: grid, rootMargin: '400px' });

  function render() {
    for (const p of [...chosen]) if (!current.pages.includes(p)) chosen.delete(p);
    grid.innerHTML = '';
    current.pages.forEach((p, i) => {
      const img = el('img', { alt: '', draggable: 'false' });
      img._page = p;
      const hit = thumbCache.get(p);
      if (hit && hit.sig === thumbSig(p)) img.src = hit.url; else io.observe(img);
      const card = el('div', { class: 'ovPage' + (chosen.has(p) ? ' on' : '') + (i === here ? ' here' : ''), 'data-i': i, role: 'checkbox', 'aria-checked': String(chosen.has(p)), tabindex: '0' },
        el('div', { class: 'ovSheet', style: { aspectRatio: W + ' / ' + ph(p) } }, img, el('span', { class: 'ovTick' }, '✓')),
        el('span', { class: 'ovNum' }, String(i + 1)));
      card._page = p;
      grid.append(card);
    });
    const n = chosen.size;
    count.textContent = n ? n + ' of ' + current.pages.length + ' chosen' : current.pages.length + (current.pages.length === 1 ? ' page' : ' pages');
    for (const b of [bDel, bDup, bEarlier, bLater, bFirst, bLast, bPdf, bPng]) b.disabled = !n;
    bOpen.disabled = n !== 1;
    bAll.textContent = n === current.pages.length ? 'Choose none' : 'Choose all';
  }
  const ordered = () => current.pages.filter((p) => chosen.has(p));
  function moveChosen(to) {          // the chosen pages, together, before page index `to` (of the pages as they are now)
    const pick = ordered();
    if (!pick.length) return;
    const before = current.pages.slice(0, to).filter((p) => !chosen.has(p)).length;
    const rest = current.pages.filter((p) => !chosen.has(p));
    const next = rest.slice(0, before).concat(pick, rest.slice(before));
    if (next.every((p, i) => p === current.pages[i])) return;
    pushUndo({ kind: 'pages' });
    current.pages = next;
    changed(); render();
  }
  function shift(d) {
    const idx = ordered().map((p) => current.pages.indexOf(p));
    if (d < 0) moveChosen(Math.max(0, idx[0] - 1));
    else moveChosen(Math.min(current.pages.length, idx[idx.length - 1] + 2));
  }
  async function removeChosen() {
    const pick = ordered();
    if (pick.length >= current.pages.length) { toast('A notebook keeps at least one page'); return; }
    if (!await confirmBox(pick.length === 1 ? 'Delete this page?' : 'Delete ' + pick.length + ' pages?', 'Undo brings them back.', 'Delete', true)) return;
    pushUndo({ kind: 'pages' });
    current.pages = current.pages.filter((p) => !chosen.has(p));
    chosen.clear(); changed(); render();
    toast(plural(pick.length, 'page') + ' deleted (Undo brings ' + (pick.length === 1 ? 'it' : 'them') + ' back)');
  }
  function duplicateChosen() {
    const pick = ordered();
    pushUndo({ kind: 'pages' });
    const copies = [];
    for (const p of pick) {
      const c = JSON.parse(JSON.stringify(p)); c.id = uid();
      for (const t of c.texts || []) t.id = uid();
      for (const im of c.images || []) im.id = uid();
      current.pages.splice(current.pages.indexOf(p) + 1, 0, c); copies.push(c);
    }
    chosen.clear(); copies.forEach((c) => chosen.add(c));
    changed(); render();
  }
  async function exportChosen(kind) {
    const pick = ordered();
    await flushSave();
    if (kind === 'pdf') exportPdf(current, pick); else exportPictures(current, pick);
  }
  function close(go) {
    if (!overview) return;
    overview = null;
    io.disconnect();
    root.remove();
    document.removeEventListener('keydown', onKey, true);
    buildPages();
    const i = go != null ? go : Math.min(here, current.pages.length - 1);
    requestAnimationFrame(() => { if (pageViews[i]) pageViews[i].div.scrollIntoView({ block: 'start' }); });
  }
  function onKey(e) {
    if (e.key === 'Escape') { e.preventDefault(); e.stopPropagation(); close(); }
    else if ((e.key === 'Delete' || e.key === 'Backspace') && chosen.size && e.target.tagName !== 'INPUT') { e.preventDefault(); e.stopPropagation(); removeChosen(); }
    else if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === 'a') { e.preventDefault(); e.stopPropagation(); current.pages.forEach((p) => chosen.add(p)); render(); }
    else if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === 'z') { e.preventDefault(); e.stopPropagation(); e.shiftKey ? redo() : undo(); render(); }
  }
  document.addEventListener('keydown', onKey, true);

  // taps choose; a double tap opens; a drag (a finger holds first) moves the page and the others chosen
  let press = null, lastTap = { p: null, t: 0 };
  const cardAt = (x, y) => { const e = document.elementFromPoint(x, y); return e && e.closest && e.closest('.ovPage'); };
  grid.addEventListener('pointerdown', (e) => {
    const card = e.target.closest('.ovPage');
    if (!card || e.button > 0) return;
    press = { id: e.pointerId, card, p: card._page, x: e.clientX, y: e.clientY, drag: false, type: e.pointerType };
    if (e.pointerType === 'touch') press.timer = setTimeout(() => { if (press && !press.moved) startDrag(); }, 330);
  });
  grid.addEventListener('pointermove', (e) => {
    if (!press || press.id !== e.pointerId) return;
    const d = Math.hypot(e.clientX - press.x, e.clientY - press.y);
    if (!press.drag) {
      if (d > 8) {
        if (press.type === 'touch') { press.moved = true; clearTimeout(press.timer); press = null; return; }      // scrolling
        startDrag();
      } else return;
    }
    dragTo(e.clientX, e.clientY);
  });
  // while dragging with a finger, the grid doesn't scroll
  grid.addEventListener('touchmove', (e) => { if (press && press.drag) e.preventDefault(); }, { passive: false });
  const up = (e) => {
    if (!press || press.id !== e.pointerId) return;
    const pr = press; press = null; clearTimeout(pr.timer);
    if (pr.drag) { endDrag(pr, e.type === 'pointercancel'); return; }
    if (e.type === 'pointercancel' || pr.moved) return;
    const now = performance.now();
    if (lastTap.p === pr.p && now - lastTap.t < 350) { close(current.pages.indexOf(pr.p)); return; }
    lastTap = { p: pr.p, t: now };
    if (chosen.has(pr.p)) chosen.delete(pr.p); else chosen.add(pr.p);
    render();
  };
  grid.addEventListener('pointerup', up);
  grid.addEventListener('pointercancel', up);
  grid.addEventListener('keydown', (e) => {
    const card = e.target.closest('.ovPage');
    if (card && (e.key === ' ' || e.key === 'Enter')) { e.preventDefault(); if (e.key === 'Enter') { close(current.pages.indexOf(card._page)); return; } if (chosen.has(card._page)) chosen.delete(card._page); else chosen.add(card._page); render(); }
  });
  let ghost = null, mark = null, dropAt = -1, scrollTimer = 0;
  function startDrag() {
    if (!press) return;
    press.drag = true;
    if (!chosen.has(press.p)) { chosen.clear(); chosen.add(press.p); render(); }
    try { grid.setPointerCapture(press.id); } catch (err) { /* */ }
    const n = chosen.size;
    const src = grid.querySelector('.ovPage[data-i="' + current.pages.indexOf(press.p) + '"] img');
    ghost = el('div', { class: 'ovGhost' }, src && src.src ? el('img', { src: src.src }) : '', n > 1 ? el('span', { class: 'ovBadge' }, String(n)) : '');
    mark = el('div', { class: 'ovMark' });
    root.append(ghost, mark);
    for (const c of grid.querySelectorAll('.ovPage.on')) c.classList.add('lifted');
    if (navigator.vibrate) try { navigator.vibrate(8); } catch (err) { /* */ }
    dragTo(press.x, press.y);
  }
  function dragTo(x, y) {
    ghost.style.transform = `translate(${x - 40}px, ${y - 56}px)`;
    // where it would land: before or after the page under the finger
    const card = cardAt(x, y);
    const cards = [...grid.querySelectorAll('.ovPage')];
    let at = -1, ref = null, after = false;
    if (card) { const r = card.getBoundingClientRect(); after = x > r.left + r.width / 2; at = +card.dataset.i + (after ? 1 : 0); ref = card; }
    else if (cards.length) {
      const last = cards[cards.length - 1].getBoundingClientRect();
      if (y > last.top) { at = cards.length; ref = cards[cards.length - 1]; after = true; }
    }
    dropAt = at;
    if (ref) {
      const r = ref.getBoundingClientRect(), rr = root.getBoundingClientRect();
      Object.assign(mark.style, { display: 'block', left: (after ? r.right + 3 : r.left - 7) - rr.left + 'px', top: r.top - rr.top + 'px', height: r.height + 'px' });
    } else mark.style.display = 'none';
    // near the top or bottom: the grid scrolls
    clearInterval(scrollTimer);
    const g = grid.getBoundingClientRect(), edge = 60;
    const v = y < g.top + edge ? -12 : y > g.bottom - edge ? 12 : 0;
    if (v) scrollTimer = setInterval(() => { grid.scrollTop += v; }, 16);
  }
  function endDrag(pr, cancelled) {
    clearInterval(scrollTimer);
    if (ghost) ghost.remove(); if (mark) mark.remove();
    ghost = mark = null;
    if (!cancelled && dropAt >= 0) moveChosen(dropAt); else render();
  }
  render();
  const cur = grid.querySelector('.ovPage.here');
  if (cur) cur.scrollIntoView({ block: 'center' });
}

async function pagesDialog() {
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
}

async function exportDialog() {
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
}

async function moreDialog() {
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
}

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

// ---- people: the main key gives others their own keys, and decides what each may do ----------------------

const PEOPLE_COLORS = ['#e8590c', '#1971c2', '#2f9e44', '#9c36b5', '#c2255c', '#0c8599', '#f08c00', '#5f3dc4', '#d6336c', '#087f5b', '#495057', '#e03131'];
const initials = (n) => String(n || '?').trim().split(/\s+/).slice(0, 2).map((w) => w[0] || '').join('').toUpperCase() || '?';
function avatar(u, cls) { return el('span', { class: 'avatar' + (cls ? ' ' + cls : ''), style: { background: u.color || '#7a7f8c' }, title: u.name || '' }, initials(u.name)); }
function plural(n, w) { return n + ' ' + w + (n === 1 ? '' : 's'); }
function permsText(p) {
  p = p || {};
  return [p.notes ? 'own notebooks' : 'no notebooks', p.create ? 'makes presentations and designs' : 'opens what’s shared with them'].join(' · ');
}
function renderWho() {
  const b = $('whoBtn');
  if (!b) return;
  b.hidden = !account || !getKey();
  if (b.hidden) return;
  b.replaceChildren(avatar(account), el('span', { class: 'whoName' }, account.name));
  b.title = 'Signed in as ' + account.name + (isAdmin() ? ' (main key)' : '');
}
function colorPicker(value, onpick) {
  const row = el('div', { class: 'colorRow' });
  const draw = () => row.replaceChildren(...PEOPLE_COLORS.map((c) => button('', () => { value = c; onpick(c); draw(); }, 'swatch' + (c === value ? ' on' : ''), { style: { background: c }, 'aria-label': c })));
  draw();
  return row;
}
async function myNameDialog() {
  const name = el('input', { value: account ? account.name : '', maxlength: '40', 'aria-label': 'Your name' });
  let color = account ? account.color : PEOPLE_COLORS[0];
  const r = await modal('Your name and colour', (b, close) => b.append(
    el('p', { class: 'small' }, 'Others see this next to what you do in the presentations you work on together.'),
    name, colorPicker(color, (c) => { color = c; }),
    buttonsRow(button('Cancel', () => close(null)), button('Save', () => close('ok'), 'primary'))));
  if (r !== 'ok') return;
  try { setAccount(await api('PATCH', 'api/me', { name: name.value.trim(), color })); renderWho(); toast('Saved'); } catch (e) { toast('That didn’t work: ' + e.message); }
}
function fmtBytes(n) { return n > 1048576 ? (n / 1048576).toFixed(1) + ' MB' : Math.max(1, Math.round(n / 1024)) + ' KB'; }
function seenText(u) {
  if (u.online) return 'here now';
  if (!u.lastSeen) return 'not signed in yet';
  const m = (Date.now() / 1000 - u.lastSeen) / 60;
  return m < 5 ? 'here now' : m < 60 ? Math.round(m) + ' min ago' : m < 1440 ? Math.round(m / 60) + ' h ago' : new Date(u.lastSeen * 1000).toLocaleDateString();
}
// presentations and designs, each with what this person may do with it
function accessList(access) {
  const list = (presLib.list || []).filter((p) => !p.deleted).sort((a, b) => (a.title || '').localeCompare(b.title || ''));
  const sel = new Map();
  const box = el('div', { class: 'accessList' });
  if (!list.length) box.append(el('p', { class: 'small' }, 'No presentations or designs yet.'));
  for (const p of list) {
    const cur = access[p.id] || '';
    if (cur === 'owner') { box.append(el('div', { class: 'accessRow' }, el('span', { class: 'aname' }, FILE_KINDS[kindOf(p)].icon + ' ' + (p.title || 'Untitled')), el('span', { class: 'small' }, 'theirs'))); continue; }
    const s = el('select', { 'aria-label': 'Access to ' + (p.title || 'Untitled') },
      el('option', { value: '' }, '—'), el('option', { value: 'view' }, 'Can look'), el('option', { value: 'edit' }, 'Can edit'));
    s.value = cur;
    sel.set(p.id, [s, cur]);
    box.append(el('div', { class: 'accessRow' + (cur ? ' on' : '') }, el('span', { class: 'aname' }, FILE_KINDS[kindOf(p)].icon + ' ' + (p.title || 'Untitled')), s));
    s.addEventListener('change', () => s.parentNode.classList.toggle('on', !!s.value));
  }
  return { box, changes: () => [...sel].filter(([, [s, cur]]) => s.value !== cur).map(([pid, [s]]) => [pid, s.value || null]) };
}
async function applyAccess(uid, changes) {
  for (const [pid, role] of changes) await api('PUT', 'api/pres/' + pid + '/members', { set: { [uid]: role } });
}
async function peopleDialog() {
  let data;
  try { data = await api('GET', 'api/accounts'); await loadPresentations(true); } catch (e) { toast(e.auth ? 'The key was refused' : 'People live on the Pi: it needs a connection'); return; }
  await modal('People', (b, close) => {
    const draw = () => {
      const row = (u, onclick) => el('button', { type: 'button', class: 'personRow' + (u.disabled ? ' off' : ''), onclick },
        avatar(u), el('span', { class: 'pmain' }, el('b', {}, u.name + (u.disabled ? ' (turned off)' : '')),
          el('span', { class: 'small' }, u.admin ? 'main key · everything' : permsText(u.perms) + ' · ' + plural(Object.keys(u.access || {}).length, 'presentation') + (u.notebooks ? ' · ' + plural(u.notebooks, 'notebook') + ', ' + fmtBytes(u.bytes) : ''))),
        el('span', { class: 'seen' + (u.online || (u.lastSeen && Date.now() / 1000 - u.lastSeen < 300) ? ' now' : '') }, u.admin ? (data.adminOnline ? 'here now' : 'you') : seenText(u)));
      b.replaceChildren(
        el('p', { class: 'small' }, 'Everyone gets their own key. They sign in with it here and are there by their name: in a presentation you share with them, everybody sees who is in it and what they change, live.'),
        el('div', { class: 'people' }, row(data.admin, () => close('me')),
          ...data.accounts.map((u) => row(u, async () => { if (await personDialog(u)) { data = await api('GET', 'api/accounts'); await loadPresentations(true); draw(); } }))),
        buttonsRow(button('+ Add a person', async () => { if (await addPersonDialog()) { data = await api('GET', 'api/accounts'); await loadPresentations(true); draw(); } }), button('Done', () => close('ok'), 'primary')));
    };
    draw();
  }).then(async (r) => { if (r === 'me') await myNameDialog(); });
  presLib.list = null;
  renderShelf();
}
function permChecks(p) {
  const notes = el('input', { type: 'checkbox', checked: !!p.notes });
  const create = el('input', { type: 'checkbox', checked: !!p.create });
  return { box: el('div', {}, el('label', { class: 'check' }, notes, 'Their own notebooks (private: only they see them)'),
    el('label', { class: 'check' }, create, 'Make their own presentations and designs (and save copies of shared ones)')),
  get: () => ({ notes: notes.checked, create: create.checked }) };
}
async function addPersonDialog() {
  const name = el('input', { placeholder: 'Their name', maxlength: '40', 'aria-label': 'Name' });
  const perms = permChecks({ notes: true, create: true });
  const acc = accessList({});
  const r = await modal('Add a person', (b, close) => b.append(name, perms.box,
    el('h3', { class: 'small' }, 'Presentations and designs they can open'), acc.box,
    buttonsRow(button('Cancel', () => close(null)), button('Add and make a key', () => close('ok'), 'primary'))));
  if (r !== 'ok') return false;
  if (!name.value.trim()) { toast('A name, please'); return false; }
  try {
    const res = await api('POST', 'api/accounts', { name: name.value.trim(), perms: perms.get() });
    await applyAccess(res.account.id, acc.changes());
    await showKeyDialog(res.account, res.key, true);
    return true;
  } catch (e) { toast('That didn’t work: ' + e.message); return false; }
}
async function personDialog(u) {
  const name = el('input', { value: u.name, maxlength: '40', 'aria-label': 'Name' });
  let color = u.color;
  const perms = permChecks(u.perms);
  const off = el('input', { type: 'checkbox', checked: !!u.disabled });
  const acc = accessList(u.access || {});
  const r = await modal(u.name, (b, close) => b.append(
    el('p', { class: 'small' }, 'Key ending in …' + (u.keyHint || '????') + ' · ' + seenText(u) + (u.notebooks ? ' · ' + u.notebooks + ' notebooks (' + fmtBytes(u.bytes) + ')' : '')),
    name, colorPicker(color, (c) => { color = c; }), perms.box,
    el('label', { class: 'check' }, off, 'Turned off (the key opens nothing until turned on again)'),
    el('h3', { class: 'small' }, 'Presentations and designs they can open'), acc.box,
    el('div', { class: 'list' }, button('Make a new key…', () => close('key')), button('Delete this person…', () => close('delete'), 'danger')),
    buttonsRow(button('Cancel', () => close(null)), button('Save', () => close('ok'), 'primary'))));
  try {
    if (r === 'ok') {
      await api('PATCH', 'api/accounts/' + u.id, { name: name.value.trim() || u.name, color, perms: perms.get(), disabled: off.checked });
      await applyAccess(u.id, acc.changes());
      toast('Saved: it applies straight away');
      return true;
    }
    if (r === 'key') {
      if (!(await confirmBox('A new key for ' + u.name + '?', 'The old key stops working at once, on every device.', 'New key'))) return false;
      const res = await api('POST', 'api/accounts/' + u.id + '/key');
      await showKeyDialog(u, res.key, false);
      return true;
    }
    if (r === 'delete') {
      if (!(await confirmBox('Delete ' + u.name + '?', 'Their key stops working. Their presentations become yours; their notebooks are kept aside on the Pi (not shown anywhere).', 'Delete', true))) return false;
      await api('DELETE', 'api/accounts/' + u.id);
      return true;
    }
  } catch (e) { toast('That didn’t work: ' + e.message); }
  return false;
}
async function showKeyDialog(u, key, isNew) {
  const url = location.origin + '/';
  const invite = 'Hi ' + u.name + '! You can use Pi Notes now: open ' + url + ' and enter this key: ' + key;
  const input = el('input', { value: key, readonly: true, 'aria-label': 'Key' });
  input.addEventListener('focus', () => input.select());
  const copy = (text, what) => (navigator.clipboard ? navigator.clipboard.writeText(text) : Promise.reject()).then(() => toast(what + ' copied'), () => { input.select(); toast('Copy it from the box'); });
  await modal((isNew ? 'Key for ' : 'New key for ') + u.name, (b, close) => b.append(
    el('p', {}, 'Give ' + u.name + ' this key. They enter it on ', el('b', {}, url), ' (it works on any device, and in the Slides and Design links too).'),
    input,
    el('p', { class: 'small' }, 'It’s shown only now: the Pi keeps just a fingerprint of it. If it gets lost, make a new one.'),
    buttonsRow(button('Copy the key', () => copy(key, 'The key')), button(navigator.share ? 'Send an invite…' : 'Copy an invite', () => (navigator.share ? navigator.share({ text: invite }).catch(() => {}) : copy(invite, 'The invite'))),
      button('Done', () => close('ok'), 'primary'))));
}
// who may open a presentation (in the library: ⋯ › People)
async function membersDialog(p) {
  let st;
  try { st = await api('GET', 'api/pres/' + p.id + '/members'); } catch (e) { toast('That didn’t work: ' + e.message); return; }
  await modal('People in “' + (p.title || 'Untitled') + '”', (b, close) => {
    const set = async (uid, role) => { try { st = await api('PUT', 'api/pres/' + p.id + '/members', { set: { [uid]: role } }); draw(); } catch (e) { toast('That didn’t work: ' + e.message); } };
    const draw = () => {
      const inIt = new Set([st.owner.id, ...st.members.map((m) => m.id)]);
      const rest = st.people.filter((x) => !inIt.has(x.id));
      const who = el('select', { 'aria-label': 'Person' }, ...rest.map((x) => el('option', { value: x.id }, x.name)));
      const role = el('select', { 'aria-label': 'What they may do' }, el('option', { value: 'edit' }, 'Can edit'), el('option', { value: 'view' }, 'Can look'));
      b.replaceChildren(
        el('p', { class: 'small' }, 'People you add find it in their library and open it with their own key. Everyone in it sees who is there and what they change, live.'),
        el('div', { class: 'people' },
          el('div', { class: 'personRow' }, avatar(st.owner), el('span', { class: 'pmain' }, el('b', {}, st.owner.name)), el('span', { class: 'small' }, 'owner')),
          ...st.members.map((m) => {
            const s = el('select', { 'aria-label': 'What ' + m.name + ' may do' }, el('option', { value: 'edit' }, 'Can edit'), el('option', { value: 'view' }, 'Can look'));
            s.value = m.role;
            s.addEventListener('change', () => set(m.id, s.value));
            return el('div', { class: 'personRow' }, avatar(m), el('span', { class: 'pmain' }, el('b', {}, m.name)), s, button('×', () => set(m.id, null), 'icon small', { 'aria-label': 'Take ' + m.name + ' out' }));
          })),
        rest.length ? el('div', { class: 'addRow' }, who, role, button('Add', () => set(who.value, role.value), 'primary'))
          : el('p', { class: 'small' }, isAdmin() ? 'Everyone is in it. Add more people in Settings › People.' : 'Everyone is in it.'),
        buttonsRow(button('Done', () => close('ok'), 'primary')));
    };
    draw();
  });
}

// ---- start -----------------------------------------------------------------------------------------

// ---- updates -----------------------------------------------------------------------------------------
// An app on the Home Screen stays open for days and iOS seldom looks for a new version by itself. So it
// asks the Pi whenever it comes back to the front (and every 20 minutes while open), and moves to a new
// version at a calm moment: just after coming back, in the library, or while it is in the background.
// Everything is saved first, and an open notebook opens again where it was.
const APP_VERSION = INK_VERSION;
const versionLabel = (v) => { const m = /^(\d{4})(\d{2})(\d{2})([a-z]*)$/.exec(v); return m ? m[1] + '.' + m[2] + '.' + m[3] + m[4] : v; };
const upd = { reg: null, ready: false, force: false, checked: 0, shownAt: performance.now(), timer: 0, hadController: false };
function checkForUpdate(force) {
  if (!upd.reg || upd.ready) return Promise.resolve(false);
  if (!force && Date.now() - upd.checked < 60e3) return Promise.resolve(false);
  upd.checked = Date.now();
  return upd.reg.update().then(() => !!(upd.reg.installing || upd.reg.waiting)).catch(() => false);
}
function calmForUpdate() {
  if (upd.force || document.visibilityState === 'hidden') return true;
  if (writingNow() || editing || tableEdit || document.querySelector('.modalBack') || inbox.open) return false;
  if (!current) return true;
  // in a notebook: only just after coming back (afterwards, it waits for the library or the background)
  return performance.now() - upd.shownAt < 20e3;
}
async function applyUpdate() {
  clearTimeout(upd.timer); upd.timer = 0;
  if (!upd.ready) return;
  if (!calmForUpdate()) { upd.timer = setTimeout(applyUpdate, 3000); return; }
  try {
    commitText(); await flushSave();
    const resume = { from: APP_VERSION };
    if (current) { resume.id = current.id; resume.view = pagesView(); }
    sessionStorage.setItem('pinotes.resume', JSON.stringify(resume));
  } catch (e) { /* it opens the library instead */ }
  location.reload();
}
if ('serviceWorker' in navigator) {
  upd.hadController = !!navigator.serviceWorker.controller;
  navigator.serviceWorker.register('sw.js', { updateViaCache: 'none' }).then((r) => { upd.reg = r; }).catch(() => {});
  // the new version took over (sw.js skips waiting): the page still runs the old code until it reloads
  navigator.serviceWorker.addEventListener('controllerchange', () => {
    if (!upd.hadController) { upd.hadController = true; return; }
    upd.ready = true; applyUpdate();
  });
  document.addEventListener('visibilitychange', () => {
    if (document.visibilityState === 'visible') { upd.shownAt = performance.now(); checkForUpdate(); } else if (upd.ready) applyUpdate();
  });
  setInterval(() => { if (document.visibilityState === 'visible') checkForUpdate(); }, 20 * 60e3);
}
// Settings › Check for updates
async function updateNow() {
  if (!upd.reg) { toast('Updates need the app to be opened from the Pi once'); return; }
  if (upd.ready) { upd.force = true; applyUpdate(); return; }
  toast('Looking for a new version…');
  const found = await checkForUpdate(true);
  if (!found) { toast('This is the newest version (' + versionLabel(APP_VERSION) + ')'); return; }
  upd.force = true;
  toast('Getting the new version…', 8000);
}

if (document.fonts) {
  Promise.all(['400 20px Fraunces', '700 20px Fraunces', '400 20px "Fraunces Page"', '700 20px "Fraunces Page"', 'italic 400 20px "Fraunces Page"']
    .map((f) => document.fonts.load(f).catch(() => null))).then(() => {
    fontEpoch++;
    for (const pv of pageViews) repaint(pv);
  });
}

(async function start() {
  const recs = await dbAll().catch(() => []);
  if (!getKey() && !recs.length) show('keyView');
  else openLibrary();
  // just updated: back in the notebook that was open, where it was
  let resume = null;
  try { resume = JSON.parse(sessionStorage.getItem('pinotes.resume') || 'null'); sessionStorage.removeItem('pinotes.resume'); } catch (e) { resume = null; }
  if (resume) {
    if (resume.id && recs.some((r) => r.id === resume.id)) {
      await openNotebook(resume.id);
      if (current && resume.view) requestAnimationFrame(() => { if (current) putView(resume.view); });
    }
    if (resume.from !== APP_VERSION) toast('Updated to version ' + versionLabel(APP_VERSION));
  }
  window.addEventListener('focus', () => setTimeout(askInbox, 300));
  if (getKey()) { scheduleSync(200); refreshMe(); } else sync.setState('nokey', 'Not linked to the Pi');
})();
