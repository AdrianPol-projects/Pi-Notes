'use strict';
// Pi Notes slides: how a slide looks. One canvas renderer for the editor, the slide list, presenting,
// and the PDF and picture exports, so a slide looks the same everywhere.
//
// Everything is in points (1/72 inch, PowerPoint's own unit); a 16:9 slide is 960 x 540.
// A slide here is a plain "view" (slides.js makes it from the shared document):
//   { id, bg, layout, hidden, objs: [obj...] (bottom first), anims, tr }
// and an object: { id, type: shape|line|image|ink|table|chart, x, y, w, h, rot, flipH, flipV, ... }.
// Colours are "#rrggbb", or the theme's: "@text", "@title", "@bg", "@a1".."@a6", "@light", "@dark",
// lighter "@a1+40" or darker "@a1-25".

const SLIDE_SIZES = [
  ['16:9', 'Widescreen (16:9)', 960, 540], ['4:3', 'Standard (4:3)', 720, 540], ['16:10', '16:10', 960, 600],
  ['a4', 'A4 landscape', 842, 595], ['letter', 'Letter landscape', 792, 612], ['1:1', 'Square', 540, 540],
  ['9:16', 'Portrait (9:16, phone stories)', 540, 960], ['a4p', 'A4 portrait', 595, 842],
];

// ---- fonts -------------------------------------------------------------------------------------
const FONT_LIST = [
  ['Avenir Next', '"Avenir Next", Avenir, "Segoe UI", Roboto, "Helvetica Neue", Arial, sans-serif'],
  ['Helvetica Neue', '"Helvetica Neue", Helvetica, Arial, sans-serif'],
  ['Arial', 'Arial, Helvetica, sans-serif'],
  ['Calibri', 'Calibri, Carlito, "Segoe UI", "Helvetica Neue", Arial, sans-serif'],
  ['Calibri Light', '"Calibri Light", Calibri, Carlito, "Helvetica Neue", Arial, sans-serif'],
  ['Segoe UI', '"Segoe UI", -apple-system, Roboto, "Helvetica Neue", Arial, sans-serif'],
  ['Verdana', 'Verdana, Geneva, sans-serif'],
  ['Trebuchet MS', '"Trebuchet MS", "Lucida Grande", sans-serif'],
  ['Gill Sans', '"Gill Sans", "Gill Sans MT", Calibri, sans-serif'],
  ['Futura', 'Futura, "Century Gothic", "Avenir Next", sans-serif'],
  ['Optima', 'Optima, Candara, "Segoe UI", sans-serif'],
  ['Fraunces', 'Fraunces, Georgia, serif'],
  ['Georgia', 'Georgia, "Times New Roman", serif'],
  ['Times New Roman', '"Times New Roman", Times, serif'],
  ['Palatino', 'Palatino, "Palatino Linotype", "Book Antiqua", serif'],
  ['Baskerville', 'Baskerville, "Baskerville Old Face", Georgia, serif'],
  ['Didot', 'Didot, "Bodoni 72", "Bodoni MT", serif'],
  ['Rockwell', 'Rockwell, "American Typewriter", Georgia, serif'],
  ['American Typewriter', '"American Typewriter", "Courier New", serif'],
  ['Copperplate', 'Copperplate, "Copperplate Gothic Light", serif'],
  ['Courier New', '"Courier New", Courier, monospace'],
  ['Menlo', 'Menlo, Consolas, "Courier New", monospace'],
  ['Chalkboard SE', '"Chalkboard SE", "Comic Sans MS", cursive'],
  ['Comic Sans MS', '"Comic Sans MS", "Chalkboard SE", cursive'],
  ['Marker Felt', '"Marker Felt", "Comic Sans MS", cursive'],
  ['Noteworthy', 'Noteworthy, "Segoe Print", "Comic Sans MS", cursive'],
  ['Snell Roundhand', '"Snell Roundhand", "Brush Script MT", cursive'],
  ['Impact', 'Impact, "Arial Black", sans-serif'],
  ['Papyrus', 'Papyrus, fantasy'],
];
const FONT_CSS = new Map(FONT_LIST);
function fontCss(name) {
  if (!name) return FONT_CSS.get('Avenir Next');
  return FONT_CSS.get(name) || ('"' + String(name).replace(/["\\;{}<>]/g, '') + '", "Avenir Next", Arial, sans-serif');
}
window.slidesFontCss = fontCss;

// ---- themes ------------------------------------------------------------------------------------
// bg: a fill; text/title: colours; a: six accents; hf/bf: heading and body fonts; decor: shapes drawn
// behind every slide (x, y, w, h as parts of the slide), "title" ones only on title slides.
const THEMES = {
  paper: { name: 'Paper', bg: { t: 'solid', c: '#fbf8f1' }, text: '#1b2230', title: '#1b2230', light: '#efe9dd', dark: '#1b2230', a: ['#2747b8', '#c9452f', '#e8b023', '#3f8f5a', '#7a4fb8', '#1f8a9e'], hf: 'Fraunces', bf: 'Avenir Next',
    decor: [{ s: 'rect', x: 0, y: 0, w: 0.012, h: 1, c: '@a1' }] },
  office: { name: 'Office', bg: { t: 'solid', c: '#ffffff' }, text: '#262626', title: '#262626', light: '#e7e6e6', dark: '#44546a', a: ['#4472c4', '#ed7d31', '#a5a5a5', '#ffc000', '#5b9bd5', '#70ad47'], hf: 'Calibri Light', bf: 'Calibri' },
  night: { name: 'Night', bg: { t: 'grad', c1: '#1c2233', c2: '#0d1018', a: 135 }, text: '#e8ebf2', title: '#ffffff', light: '#2a3146', dark: '#0d1018', a: ['#7aa2ff', '#ff8a65', '#ffd166', '#5fd39a', '#c792ea', '#4dd0e1'], hf: 'Avenir Next', bf: 'Avenir Next',
    decor: [{ s: 'ellipse', x: 0.72, y: -0.35, w: 0.5, h: 0.9, c: '@a1', op: 0.12 }, { s: 'ellipse', x: -0.15, y: 0.7, w: 0.35, h: 0.6, c: '@a5', op: 0.1 }] },
  ocean: { name: 'Ocean', bg: { t: 'grad', c1: '#0f4c81', c2: '#11998e', a: 120 }, text: '#f2fbff', title: '#ffffff', light: '#d8f3f0', dark: '#0b3558', a: ['#ffd166', '#ef476f', '#06d6a0', '#ffffff', '#8ecae6', '#ffb703'], hf: 'Futura', bf: 'Avenir Next' },
  sunset: { name: 'Sunset', bg: { t: 'grad', c1: '#ff7e5f', c2: '#feb47b', a: 160 }, text: '#2b1a12', title: '#2b1a12', light: '#fff1e6', dark: '#5a2a17', a: ['#7a1f5c', '#2b4c7e', '#ffffff', '#3d5a40', '#c0392b', '#f9c74f'], hf: 'Didot', bf: 'Avenir Next' },
  forest: { name: 'Forest', bg: { t: 'solid', c: '#f3f1e7' }, text: '#22301f', title: '#1f3a22', light: '#e2e6d3', dark: '#1f3a22', a: ['#2d6a4f', '#b5651d', '#95a849', '#40916c', '#8d6e63', '#d4a373'], hf: 'Baskerville', bf: 'Gill Sans',
    decor: [{ s: 'rect', x: 0, y: 0.94, w: 1, h: 0.06, c: '@a1' }] },
  blush: { name: 'Blush', bg: { t: 'solid', c: '#fff5f5' }, text: '#3a2630', title: '#6b2346', light: '#fde2e4', dark: '#6b2346', a: ['#e05780', '#6b2346', '#f7a072', '#7d8cc4', '#a0c4ff', '#ffc8dd'], hf: 'Didot', bf: 'Avenir Next',
    decor: [{ s: 'ellipse', x: 0.8, y: -0.2, w: 0.35, h: 0.6, c: '@a1', op: 0.15 }] },
  mono: { name: 'Bold mono', bg: { t: 'solid', c: '#ffffff' }, text: '#111111', title: '#000000', light: '#eeeeee', dark: '#000000', a: ['#000000', '#e63946', '#555555', '#999999', '#1d3557', '#f4a261'], hf: 'Impact', bf: 'Helvetica Neue', caps: true,
    decor: [{ s: 'rect', x: 0.06, y: 0.9, w: 0.12, h: 0.012, c: '@a2' }] },
  retro: { name: 'Retro', bg: { t: 'solid', c: '#f4ecd8' }, text: '#3d2c1e', title: '#c1440e', light: '#ead9b5', dark: '#3d2c1e', a: ['#c1440e', '#e9a23b', '#2a6f97', '#5c8001', '#7b2d26', '#3d2c1e'], hf: 'Rockwell', bf: 'American Typewriter',
    decor: [{ s: 'rect', x: 0, y: 0, w: 1, h: 0.025, c: '@a1' }, { s: 'rect', x: 0, y: 0.025, w: 1, h: 0.012, c: '@a2' }] },
  slate: { name: 'Slate', bg: { t: 'solid', c: '#2f3542' }, text: '#eceff4', title: '#ffffff', light: '#3d4454', dark: '#1e222b', a: ['#70a1ff', '#ff6b81', '#eccc68', '#7bed9f', '#a29bfe', '#ffa502'], hf: 'Gill Sans', bf: 'Gill Sans' },
  chalk: { name: 'Chalkboard', bg: { t: 'grad', c1: '#2e4a3a', c2: '#1f3329', a: 90 }, text: '#f1f1e6', title: '#ffffff', light: '#3c5a48', dark: '#1f3329', a: ['#ffe066', '#ff8fa3', '#8ecae6', '#caffbf', '#ffffff', '#ffb4a2'], hf: 'Chalkboard SE', bf: 'Chalkboard SE' },
  lavender: { name: 'Lavender', bg: { t: 'grad', c1: '#f3f0ff', c2: '#e5dbff', a: 180 }, text: '#2b2140', title: '#4b2a8f', light: '#ece6ff', dark: '#2b2140', a: ['#7048e8', '#e64980', '#15aabf', '#fab005', '#40c057', '#4b2a8f'], hf: 'Optima', bf: 'Avenir Next' },
  citrus: { name: 'Citrus', bg: { t: 'solid', c: '#fffdf2' }, text: '#2d2a1f', title: '#2d2a1f', light: '#fff3bf', dark: '#2d2a1f', a: ['#f59f00', '#82c91e', '#fa5252', '#1c7ed6', '#ae3ec9', '#12b886'], hf: 'Futura', bf: 'Futura',
    decor: [{ s: 'ellipse', x: 0.86, y: 0.7, w: 0.28, h: 0.5, c: '@a1', op: 0.35 }, { s: 'ellipse', x: 0.8, y: 0.85, w: 0.16, h: 0.28, c: '@a2', op: 0.35 }] },
  navy: { name: 'Navy and gold', bg: { t: 'solid', c: '#13213c' }, text: '#e5e9f0', title: '#fca311', light: '#1d3054', dark: '#0b1424', a: ['#fca311', '#e5e9f0', '#4ea8de', '#e76f51', '#8ab17d', '#b5838d'], hf: 'Palatino', bf: 'Avenir Next',
    decor: [{ s: 'rect', x: 0.06, y: 0.06, w: 0.88, h: 0.88, c: 'none', ln: '@a1', lw: 1.5 }] },
  mint: { name: 'Mint', bg: { t: 'solid', c: '#effaf5' }, text: '#1f3b33', title: '#0b7a5a', light: '#d3f2e6', dark: '#1f3b33', a: ['#0b7a5a', '#ff7f50', '#4f86c6', '#f2c14e', '#7a5980', '#3bb273'], hf: 'Avenir Next', bf: 'Avenir Next',
    decor: [{ s: 'rtTriangle', x: 0, y: 0.7, w: 0.22, h: 0.3, c: '@a1', op: 0.2 }] },
  classic: { name: 'Classic serif', bg: { t: 'solid', c: '#fdfcf9' }, text: '#2a2a2a', title: '#7a1f1f', light: '#f1ece2', dark: '#2a2a2a', a: ['#7a1f1f', '#22577a', '#b08968', '#38a3a5', '#57a773', '#6d597a'], hf: 'Georgia', bf: 'Georgia' },
};

function themeOf(meta) {
  const base = THEMES[meta && meta.theme] || THEMES.paper;
  const custom = meta && meta.themeX;      // the presentation's own changes to its theme
  return custom ? Object.assign({}, base, custom, { a: custom.a || base.a }) : base;
}

// ---- colours -----------------------------------------------------------------------------------
function hexRgb(h) {
  const m = /^#?([0-9a-f]{6})$/i.exec(h || '');
  if (!m) return [0, 0, 0];
  const n = parseInt(m[1], 16);
  return [(n >> 16) & 255, (n >> 8) & 255, n & 255];
}
function rgbHex(r, g, b) {
  return '#' + [r, g, b].map((v) => Math.max(0, Math.min(255, Math.round(v))).toString(16).padStart(2, '0')).join('');
}
function mixColor(a, b, t) {
  const x = hexRgb(a), y = hexRgb(b);
  return rgbHex(x[0] + (y[0] - x[0]) * t, x[1] + (y[1] - x[1]) * t, x[2] + (y[2] - x[2]) * t);
}
function luminance(c) {
  const [r, g, b] = hexRgb(c).map((v) => { v /= 255; return v <= 0.03928 ? v / 12.92 : Math.pow((v + 0.055) / 1.055, 2.4); });
  return 0.2126 * r + 0.7152 * g + 0.0722 * b;
}
function themeColor(key, th) {
  if (key === 'text') return th.text;
  if (key === 'title') return th.title;
  if (key === 'bg') return th.bg.c || th.bg.c1 || '#ffffff';
  if (key === 'light') return th.light || '#eeeeee';
  if (key === 'dark') return th.dark || '#111111';
  if (key === 'link') return th.link || th.a[0];
  const m = /^a([1-6])$/.exec(key);
  return m ? th.a[+m[1] - 1] : '#000000';
}
// a colour in the document -> "#rrggbb" (or null for none)
function col(c, th) {
  if (!c || c === 'none') return null;
  if (c[0] !== '@') return /^#[0-9a-f]{6}$/i.test(c) ? c : (/^#[0-9a-f]{3}$/i.test(c) ? '#' + c[1] + c[1] + c[2] + c[2] + c[3] + c[3] : null);
  const m = /^@([a-z0-9]+)(?:([+-])(\d{1,3}))?$/.exec(c);
  if (!m) return null;
  let v = themeColor(m[1], th);
  if (m[2]) v = mixColor(v, m[2] === '+' ? '#ffffff' : '#000000', Math.min(100, +m[3]) / 100);
  return v;
}
function rgba(c, a) {
  const [r, g, b] = hexRgb(c);
  return `rgba(${r},${g},${b},${a})`;
}

// ---- shapes ------------------------------------------------------------------------------------
// path(w, h, o) -> Path2D (o: the object, for its adjustments); names are PowerPoint's own.
const poly = (pts) => (w, h) => {
  const p = new Path2D();
  pts.forEach(([x, y], i) => (i ? p.lineTo(x * w, y * h) : p.moveTo(x * w, y * h)));
  p.closePath();
  return p;
};
const absPoly = (fn) => (w, h, o) => {
  const pts = fn(w, h, Math.min(w, h), o || {});
  const p = new Path2D();
  pts.forEach(([x, y], i) => (i ? p.lineTo(x, y) : p.moveTo(x, y)));
  p.closePath();
  return p;
};
function regular(n, rot) {
  const pts = [];
  for (let i = 0; i < n; i++) {
    const a = -Math.PI / 2 + (rot || 0) + i * 2 * Math.PI / n;
    pts.push([0.5 + 0.5 * Math.cos(a), 0.5 + 0.5 * Math.sin(a)]);
  }
  return pts;
}
function star(n, inner) {
  const pts = [];
  for (let i = 0; i < 2 * n; i++) {
    const a = -Math.PI / 2 + i * Math.PI / n, r = i % 2 ? inner * 0.5 : 0.5;
    pts.push([0.5 + r * Math.cos(a), 0.5 + r * Math.sin(a)]);
  }
  return poly(pts);
}
function roundRectPath(p, x, y, w, h, r) {
  r = Math.max(0, Math.min(r, w / 2, h / 2));
  p.moveTo(x + r, y);
  p.lineTo(x + w - r, y); p.arcTo(x + w, y, x + w, y + r, r);
  p.lineTo(x + w, y + h - r); p.arcTo(x + w, y + h, x + w - r, y + h, r);
  p.lineTo(x + r, y + h); p.arcTo(x, y + h, x, y + h - r, r);
  p.lineTo(x, y + r); p.arcTo(x, y, x + r, y, r);
  p.closePath();
}
function ellipsePath(p, cx, cy, rx, ry) { p.moveTo(cx + rx, cy); p.ellipse(cx, cy, Math.max(0, rx), Math.max(0, ry), 0, 0, Math.PI * 2); p.closePath(); }
function tailOf(o, w, h) {
  const t = Array.isArray(o.tail) ? o.tail : [-0.2083, 0.625];
  return [w / 2 + t[0] * w, h / 2 + t[1] * h];
}
// a callout's outline: the box, with a wedge out to the tail's tip on the side it points to
function calloutPath(w, h, o, rounded) {
  const p = new Path2D();
  const [tx, ty] = tailOf(o, w, h);
  const r = rounded ? Math.min(w, h) * 0.16 : 0;
  const inside = tx > 0 && tx < w && ty > 0 && ty < h;
  const dx = (tx - w / 2) / w, dy = (ty - h / 2) / h;
  const side = inside ? null : Math.abs(dx) > Math.abs(dy) ? (dx > 0 ? 'r' : 'l') : (dy > 0 ? 'b' : 't');
  const bw = (side === 'l' || side === 'r' ? h : w) * 0.16;
  const along = (len, at) => Math.max(r + 1, Math.min(len - r - 1 - bw, at - bw / 2));
  const bx = along(w, w / 2 + (tx - w / 2) * 0.35), by = along(h, h / 2 + (ty - h / 2) * 0.35);
  p.moveTo(r, 0);
  if (side === 't') { p.lineTo(bx, 0); p.lineTo(tx, ty); p.lineTo(bx + bw, 0); }
  p.lineTo(w - r, 0); if (r) p.arcTo(w, 0, w, r, r);
  if (side === 'r') { p.lineTo(w, by); p.lineTo(tx, ty); p.lineTo(w, by + bw); }
  p.lineTo(w, h - r); if (r) p.arcTo(w, h, w - r, h, r);
  if (side === 'b') { p.lineTo(bx + bw, h); p.lineTo(tx, ty); p.lineTo(bx, h); }
  p.lineTo(r, h); if (r) p.arcTo(0, h, 0, h - r, r);
  if (side === 'l') { p.lineTo(0, by + bw); p.lineTo(tx, ty); p.lineTo(0, by); }
  p.lineTo(0, r); if (r) p.arcTo(0, 0, r, 0, r);
  p.closePath();
  return p;
}
function cloudPath(w, h) {
  const p = new Path2D();
  const n = 10, pts = [];
  for (let i = 0; i < n; i++) {
    const a = i * 2 * Math.PI / n + 0.2;
    pts.push([w / 2 + w * 0.4 * Math.cos(a), h / 2 + h * 0.36 * Math.sin(a)]);
  }
  p.moveTo(pts[0][0], pts[0][1]);
  for (let i = 0; i < n; i++) {
    const a = pts[i], b = pts[(i + 1) % n];
    const mx = (a[0] + b[0]) / 2, my = (a[1] + b[1]) / 2;
    const ox = mx - w / 2, oy = my - h / 2, len = Math.hypot(ox / w, oy / h) || 1;
    p.quadraticCurveTo(mx + ox / len * 0.22, my + oy / len * 0.22, b[0], b[1]);
  }
  p.closePath();
  return p;
}
function heartPath(w, h) {
  const p = new Path2D();
  p.moveTo(w / 2, h * 0.25);
  p.bezierCurveTo(w * 0.5, h * 0.02, w * 0.02, h * -0.02, w * 0.02, h * 0.3);
  p.bezierCurveTo(w * 0.02, h * 0.58, w * 0.35, h * 0.75, w / 2, h);
  p.bezierCurveTo(w * 0.65, h * 0.75, w * 0.98, h * 0.58, w * 0.98, h * 0.3);
  p.bezierCurveTo(w * 0.98, h * -0.02, w * 0.5, h * 0.02, w / 2, h * 0.25);
  p.closePath();
  return p;
}
function arrowPts(w, h, ss, dir, both) {
  // a right-pointing arrow in (L, T) space, turned to the direction
  const vertical = dir === 'up' || dir === 'down';
  const L = vertical ? h : w, T = vertical ? w : h;
  const hl = Math.min(L / (both ? 2 : 1), ss * 0.5), b0 = T * 0.25, b1 = T * 0.75;
  let pts = both
    ? [[0, T / 2], [hl, 0], [hl, b0], [L - hl, b0], [L - hl, 0], [L, T / 2], [L - hl, T], [L - hl, b1], [hl, b1], [hl, T]]
    : [[0, b0], [L - hl, b0], [L - hl, 0], [L, T / 2], [L - hl, T], [L - hl, b1], [0, b1]];
  if (dir === 'left') pts = pts.map(([x, y]) => [L - x, y]);
  if (dir === 'down') pts = pts.map(([x, y]) => [y, x]);
  if (dir === 'up') pts = pts.map(([x, y]) => [y, L - x]);
  return pts;
}

const SHAPES = {
  rect: { name: 'Rectangle', group: 'Basic', path: poly([[0, 0], [1, 0], [1, 1], [0, 1]]) },
  roundRect: { name: 'Rounded rectangle', group: 'Basic', path: (w, h, o) => { const p = new Path2D(); roundRectPath(p, 0, 0, w, h, (o && o.rad != null ? o.rad : 0.1667) * Math.min(w, h)); return p; }, adj: 'rad' },
  snip1Rect: { name: 'Snipped corner', group: 'Basic', path: absPoly((w, h, ss) => [[0, 0], [w - ss * 0.2, 0], [w, ss * 0.2], [w, h], [0, h]]) },
  round2SameRect: { name: 'Rounded top', group: 'Basic', path: (w, h, o) => { const r = (o && o.rad != null ? o.rad : 0.1667) * Math.min(w, h); const p = new Path2D(); p.moveTo(0, h); p.lineTo(0, r); p.arcTo(0, 0, r, 0, r); p.lineTo(w - r, 0); p.arcTo(w, 0, w, r, r); p.lineTo(w, h); p.closePath(); return p; }, adj: 'rad' },
  ellipse: { name: 'Oval', group: 'Basic', path: (w, h) => { const p = new Path2D(); ellipsePath(p, w / 2, h / 2, w / 2, h / 2); return p; }, text: 0.146 },
  triangle: { name: 'Triangle', group: 'Basic', path: poly([[0.5, 0], [1, 1], [0, 1]]), textBox: [0.25, 0.5, 0.75, 1] },
  rtTriangle: { name: 'Right triangle', group: 'Basic', path: poly([[0, 0], [1, 1], [0, 1]]), textBox: [0.08, 0.5, 0.5, 0.92] },
  diamond: { name: 'Diamond', group: 'Basic', path: poly([[0.5, 0], [1, 0.5], [0.5, 1], [0, 0.5]]), text: 0.25 },
  parallelogram: { name: 'Parallelogram', group: 'Basic', path: absPoly((w, h, ss) => [[ss * 0.25, 0], [w, 0], [w - ss * 0.25, h], [0, h]]) },
  trapezoid: { name: 'Trapezoid', group: 'Basic', path: absPoly((w, h, ss) => [[ss * 0.25, 0], [w - ss * 0.25, 0], [w, h], [0, h]]) },
  pentagon: { name: 'Pentagon', group: 'Basic', path: poly([[0.5, 0], [1, 0.382], [0.809, 1], [0.191, 1], [0, 0.382]]), text: 0.18 },
  hexagon: { name: 'Hexagon', group: 'Basic', path: absPoly((w, h, ss) => [[ss * 0.25, 0], [w - ss * 0.25, 0], [w, h / 2], [w - ss * 0.25, h], [ss * 0.25, h], [0, h / 2]]), text: 0.1 },
  heptagon: { name: 'Heptagon', group: 'Basic', path: poly(regular(7)), text: 0.15 },
  octagon: { name: 'Octagon', group: 'Basic', path: absPoly((w, h, ss) => { const o = ss * 0.2929; return [[o, 0], [w - o, 0], [w, o], [w, h - o], [w - o, h], [o, h], [0, h - o], [0, o]]; }), text: 0.1 },
  decagon: { name: 'Decagon', group: 'Basic', path: poly(regular(10)), text: 0.12 },
  can: { name: 'Cylinder', group: 'Basic', path: (w, h, o) => { const e = Math.min(h * 0.25, w * 0.25); const p = new Path2D(); p.moveTo(0, e / 2); p.ellipse(w / 2, e / 2, w / 2, e / 2, 0, Math.PI, 0); p.lineTo(w, h - e / 2); p.ellipse(w / 2, h - e / 2, w / 2, e / 2, 0, 0, Math.PI); p.closePath(); return p; },
    faces: (w, h) => { const e = Math.min(h * 0.25, w * 0.25); const p = new Path2D(); ellipsePath(p, w / 2, e / 2, w / 2, e / 2); return [[p, 0.25]]; }, textBox: [0, 0.3, 1, 0.95] },
  cube: { name: 'Cube', group: 'Basic', path: absPoly((w, h, ss) => { const d = ss * 0.25; return [[0, d], [d, 0], [w, 0], [w, h - d], [w - d, h], [0, h]]; }),
    faces: (w, h) => { const d = Math.min(w, h) * 0.25; const top = new Path2D(); top.moveTo(0, d); top.lineTo(d, 0); top.lineTo(w, 0); top.lineTo(w - d, d); top.closePath(); const side = new Path2D(); side.moveTo(w - d, d); side.lineTo(w, 0); side.lineTo(w, h - d); side.lineTo(w - d, h); side.closePath(); return [[top, 0.3], [side, -0.2]]; }, textBox: [0, 0.25, 0.75, 1] },
  bevel: { name: 'Bevel', group: 'Basic', path: poly([[0, 0], [1, 0], [1, 1], [0, 1]]),
    faces: (w, h) => { const d = Math.min(w, h) * 0.125; const f = (pts) => { const p = new Path2D(); pts.forEach(([x, y], i) => (i ? p.lineTo(x, y) : p.moveTo(x, y))); p.closePath(); return p; };
      return [[f([[0, 0], [w, 0], [w - d, d], [d, d]]), 0.3], [f([[0, 0], [d, d], [d, h - d], [0, h]]), 0.15], [f([[w, 0], [w, h], [w - d, h - d], [w - d, d]]), -0.15], [f([[0, h], [d, h - d], [w - d, h - d], [w, h]]), -0.3]]; }, text: 0.125 },
  frame: { name: 'Frame', group: 'Basic', path: (w, h) => { const d = Math.min(w, h) * 0.125; const p = new Path2D(); p.rect(0, 0, w, h); p.rect(d, d, w - 2 * d, h - 2 * d); return p; }, evenodd: true },
  donut: { name: 'Donut', group: 'Basic', path: (w, h) => { const d = Math.min(w, h) * 0.25; const p = new Path2D(); ellipsePath(p, w / 2, h / 2, w / 2, h / 2); ellipsePath(p, w / 2, h / 2, w / 2 - d, h / 2 - d); return p; }, evenodd: true },
  noSmoking: { name: '“No” sign', group: 'Basic', path: (w, h) => { const d = Math.min(w, h) * 0.18; const p = new Path2D(); ellipsePath(p, w / 2, h / 2, w / 2, h / 2); ellipsePath(p, w / 2, h / 2, w / 2 - d, h / 2 - d);
    const a = Math.PI / 4, rx = w / 2 - d, ry = h / 2 - d, t = d / Math.max(rx, ry) / 1.2; p.moveTo(w / 2 + rx * Math.cos(-a - t), h / 2 + ry * Math.sin(-a - t)); p.ellipse(w / 2, h / 2, rx, ry, 0, -a - t, -a + Math.PI + t, true); p.closePath(); return p; }, evenodd: true },
  blockArc: { name: 'Arch', group: 'Basic', path: (w, h) => { const d = Math.min(w, h) * 0.25; const p = new Path2D(); p.moveTo(0, h / 2); p.ellipse(w / 2, h / 2, w / 2, h / 2, 0, Math.PI, 0); p.lineTo(w - d, h / 2); p.ellipse(w / 2, h / 2, w / 2 - d, h / 2 - d, 0, 0, Math.PI, true); p.closePath(); return p; } },
  pie: { name: 'Pie', group: 'Basic', path: (w, h) => { const p = new Path2D(); p.moveTo(w / 2, h / 2); p.ellipse(w / 2, h / 2, w / 2, h / 2, 0, 0, Math.PI * 1.5); p.closePath(); return p; } },
  teardrop: { name: 'Teardrop', group: 'Basic', path: (w, h) => { const p = new Path2D(); p.moveTo(w, 0); p.lineTo(w, h / 2); p.ellipse(w / 2, h / 2, w / 2, h / 2, 0, 0, Math.PI * 1.5); p.closePath(); return p; }, text: 0.146 },
  plaque: { name: 'Plaque', group: 'Basic', path: (w, h) => { const r = Math.min(w, h) * 0.16; const p = new Path2D(); p.moveTo(r, 0); p.lineTo(w - r, 0); p.arc(w, 0, r, Math.PI, Math.PI / 2, true); p.lineTo(w, h - r); p.arc(w, h, r, -Math.PI / 2, Math.PI, true); p.lineTo(r, h); p.arc(0, h, r, 0, -Math.PI / 2, true); p.lineTo(0, r); p.arc(0, 0, r, Math.PI / 2, 0, true); p.closePath(); return p; } },
  foldedCorner: { name: 'Folded corner', group: 'Basic', path: absPoly((w, h, ss) => [[0, 0], [w, 0], [w, h - ss * 0.17], [w - ss * 0.17, h], [0, h]]),
    faces: (w, h) => { const d = Math.min(w, h) * 0.17; const p = new Path2D(); p.moveTo(w, h - d); p.lineTo(w - d * 0.8, h - d * 0.8); p.lineTo(w - d, h); p.closePath(); return [[p, -0.25]]; } },
  wave: { name: 'Wave', group: 'Basic', path: (w, h) => { const a = h * 0.12; const p = new Path2D(); p.moveTo(0, a); p.bezierCurveTo(w / 3, -a, w * 2 / 3, 3 * a, w, a); p.lineTo(w, h - a); p.bezierCurveTo(w * 2 / 3, h + a, w / 3, h - 3 * a, 0, h - a); p.closePath(); return p; }, textBox: [0, 0.15, 1, 0.85] },
  heart: { name: 'Heart', group: 'Basic', path: heartPath, textBox: [0.2, 0.2, 0.8, 0.7] },
  lightningBolt: { name: 'Lightning', group: 'Basic', path: poly([[8458, 0], [0, 3923], [7564, 8416], [4993, 9720], [12197, 13904], [9987, 14934], [21600, 21600], [14768, 12911], [16558, 12016], [11030, 6840], [12831, 6120], [8458, 0]].map(([x, y]) => [x / 21600, y / 21600])) },
  sun: { name: 'Sun', group: 'Basic', path: (w, h) => { const p = new Path2D(); ellipsePath(p, w / 2, h / 2, w * 0.25, h * 0.25);
    for (let i = 0; i < 8; i++) { const a = i * Math.PI / 4, b = 0.12; p.moveTo(w / 2 + w * 0.5 * Math.cos(a), h / 2 + h * 0.5 * Math.sin(a)); p.lineTo(w / 2 + w * 0.32 * Math.cos(a + b), h / 2 + h * 0.32 * Math.sin(a + b)); p.lineTo(w / 2 + w * 0.32 * Math.cos(a - b), h / 2 + h * 0.32 * Math.sin(a - b)); p.closePath(); } return p; }, text: 0.3 },
  moon: { name: 'Moon', group: 'Basic', path: (w, h) => { const p = new Path2D(); p.moveTo(w, 0); p.ellipse(w, h / 2, w, h / 2, 0, -Math.PI / 2, Math.PI / 2, true); p.ellipse(w, h / 2, w * 0.5, h / 2, 0, Math.PI / 2, -Math.PI / 2); p.closePath(); return p; } },
  smileyFace: { name: 'Smiley', group: 'Basic', path: (w, h) => { const p = new Path2D(); ellipsePath(p, w / 2, h / 2, w / 2, h / 2); return p; },
    faces: (w, h) => { const e = new Path2D(); ellipsePath(e, w * 0.34, h * 0.38, w * 0.06, h * 0.07); ellipsePath(e, w * 0.66, h * 0.38, w * 0.06, h * 0.07); const m = new Path2D(); m.moveTo(w * 0.27, h * 0.62); m.quadraticCurveTo(w / 2, h * 0.86, w * 0.73, h * 0.62); m.quadraticCurveTo(w / 2, h * 0.76, w * 0.27, h * 0.62); return [[e, -0.45], [m, -0.45]]; } },
  cloud: { name: 'Cloud', group: 'Basic', path: cloudPath, text: 0.18 },
  // arrows
  rightArrow: { name: 'Arrow right', group: 'Arrows', path: absPoly((w, h, ss) => arrowPts(w, h, ss, 'right')), textBox: [0, 0.25, 0.8, 0.75] },
  leftArrow: { name: 'Arrow left', group: 'Arrows', path: absPoly((w, h, ss) => arrowPts(w, h, ss, 'left')), textBox: [0.2, 0.25, 1, 0.75] },
  upArrow: { name: 'Arrow up', group: 'Arrows', path: absPoly((w, h, ss) => arrowPts(w, h, ss, 'up')), textBox: [0.25, 0.2, 0.75, 1] },
  downArrow: { name: 'Arrow down', group: 'Arrows', path: absPoly((w, h, ss) => arrowPts(w, h, ss, 'down')), textBox: [0.25, 0, 0.75, 0.8] },
  leftRightArrow: { name: 'Double arrow', group: 'Arrows', path: absPoly((w, h, ss) => arrowPts(w, h, ss, 'right', true)), textBox: [0.2, 0.25, 0.8, 0.75] },
  upDownArrow: { name: 'Up-down arrow', group: 'Arrows', path: absPoly((w, h, ss) => arrowPts(w, h, ss, 'down', true)), textBox: [0.25, 0.2, 0.75, 0.8] },
  chevron: { name: 'Chevron', group: 'Arrows', path: absPoly((w, h, ss) => [[0, 0], [w - ss * 0.5, 0], [w, h / 2], [w - ss * 0.5, h], [0, h], [ss * 0.5, h / 2]]), textBox: [0.2, 0, 0.8, 1] },
  homePlate: { name: 'Pentagon arrow', group: 'Arrows', path: absPoly((w, h, ss) => [[0, 0], [w - ss * 0.5, 0], [w, h / 2], [w - ss * 0.5, h], [0, h]]), textBox: [0, 0, 0.85, 1] },
  notchedRightArrow: { name: 'Notched arrow', group: 'Arrows', path: absPoly((w, h, ss) => { const hl = ss * 0.5; return [[0, h * 0.25], [w - hl, h * 0.25], [w - hl, 0], [w, h / 2], [w - hl, h], [w - hl, h * 0.75], [0, h * 0.75], [hl * 0.5, h / 2]]; }) },
  // stars
  star4: { name: '4-point star', group: 'Stars', path: star(4, 0.25), text: 0.3 },
  star5: { name: '5-point star', group: 'Stars', path: star(5, 0.382), text: 0.3 },
  star6: { name: '6-point star', group: 'Stars', path: star(6, 0.577), text: 0.25 },
  star8: { name: '8-point star', group: 'Stars', path: star(8, 0.765), text: 0.2 },
  star12: { name: '12-point star', group: 'Stars', path: star(12, 0.75), text: 0.2 },
  star24: { name: 'Seal', group: 'Stars', path: star(24, 0.85), text: 0.17 },
  // callouts
  wedgeRectCallout: { name: 'Speech (square)', group: 'Callouts', path: (w, h, o) => calloutPath(w, h, o || {}, false), adj: 'tail' },
  wedgeRoundRectCallout: { name: 'Speech bubble', group: 'Callouts', path: (w, h, o) => calloutPath(w, h, o || {}, true), adj: 'tail' },
  wedgeEllipseCallout: { name: 'Speech (oval)', group: 'Callouts', path: (w, h, o) => { const [tx, ty] = tailOf(o || {}, w, h); const a = Math.atan2((ty - h / 2) / h, (tx - w / 2) / w); const p = new Path2D(); p.moveTo(tx, ty); p.ellipse(w / 2, h / 2, w / 2, h / 2, 0, a + 0.22, a - 0.22 + Math.PI * 2); p.closePath(); return p; }, adj: 'tail', text: 0.146 },
  cloudCallout: { name: 'Thought', group: 'Callouts', path: (w, h, o) => { const p = cloudPath(w, h); const [tx, ty] = tailOf(o || {}, w, h); for (const k of [0.25, 0.55]) { const x = w / 2 + (tx - w / 2) * (0.75 + k * 0.5), y = h / 2 + (ty - h / 2) * (0.75 + k * 0.5), r = Math.min(w, h) * (0.09 - k * 0.08); ellipsePath(p, x, y, r, r); } return p; }, adj: 'tail', text: 0.18 },
  // flowchart
  flowChartProcess: { name: 'Process', group: 'Flowchart', path: poly([[0, 0], [1, 0], [1, 1], [0, 1]]) },
  flowChartAlternateProcess: { name: 'Alternate process', group: 'Flowchart', path: (w, h) => { const p = new Path2D(); roundRectPath(p, 0, 0, w, h, Math.min(w, h) * 0.17); return p; } },
  flowChartDecision: { name: 'Decision', group: 'Flowchart', path: poly([[0.5, 0], [1, 0.5], [0.5, 1], [0, 0.5]]), text: 0.25 },
  flowChartTerminator: { name: 'Start / end', group: 'Flowchart', path: (w, h) => { const p = new Path2D(); roundRectPath(p, 0, 0, w, h, Math.min(w, h) / 2); return p; } },
  flowChartInputOutput: { name: 'Data', group: 'Flowchart', path: poly([[0.2, 0], [1, 0], [0.8, 1], [0, 1]]), textBox: [0.15, 0, 0.85, 1] },
  flowChartDocument: { name: 'Document', group: 'Flowchart', path: (w, h) => { const p = new Path2D(); p.moveTo(0, 0); p.lineTo(w, 0); p.lineTo(w, h * 0.83); p.bezierCurveTo(w * 0.7, h * 0.7, w * 0.3, h * 1.1, 0, h * 0.92); p.closePath(); return p; }, textBox: [0, 0, 1, 0.8] },
  flowChartPredefinedProcess: { name: 'Predefined process', group: 'Flowchart', path: poly([[0, 0], [1, 0], [1, 1], [0, 1]]),
    lines: (w, h) => { const p = new Path2D(); p.moveTo(w * 0.12, 0); p.lineTo(w * 0.12, h); p.moveTo(w * 0.88, 0); p.lineTo(w * 0.88, h); return p; }, textBox: [0.12, 0, 0.88, 1] },
  flowChartManualInput: { name: 'Manual input', group: 'Flowchart', path: poly([[0, 0.2], [1, 0], [1, 1], [0, 1]]), textBox: [0, 0.2, 1, 1] },
  flowChartManualOperation: { name: 'Manual operation', group: 'Flowchart', path: poly([[0, 0], [1, 0], [0.8, 1], [0.2, 1]]), textBox: [0.2, 0, 0.8, 1] },
  flowChartPreparation: { name: 'Preparation', group: 'Flowchart', path: poly([[0.2, 0], [0.8, 0], [1, 0.5], [0.8, 1], [0.2, 1], [0, 0.5]]), textBox: [0.2, 0, 0.8, 1] },
  flowChartConnector: { name: 'Connector', group: 'Flowchart', path: (w, h) => { const p = new Path2D(); ellipsePath(p, w / 2, h / 2, w / 2, h / 2); return p; }, text: 0.146 },
  flowChartOffpageConnector: { name: 'Off-page connector', group: 'Flowchart', path: poly([[0, 0], [1, 0], [1, 0.8], [0.5, 1], [0, 0.8]]), textBox: [0, 0, 1, 0.8] },
  flowChartMerge: { name: 'Merge', group: 'Flowchart', path: poly([[0, 0], [1, 0], [0.5, 1]]), textBox: [0.25, 0, 0.75, 0.5] },
  flowChartExtract: { name: 'Extract', group: 'Flowchart', path: poly([[0.5, 0], [1, 1], [0, 1]]), textBox: [0.25, 0.5, 0.75, 1] },
  flowChartDelay: { name: 'Delay', group: 'Flowchart', path: (w, h) => { const p = new Path2D(); p.moveTo(0, 0); p.lineTo(w / 2, 0); p.ellipse(w / 2, h / 2, w / 2, h / 2, 0, -Math.PI / 2, Math.PI / 2); p.lineTo(0, h); p.closePath(); return p; } },
  flowChartMagneticDisk: { name: 'Database', group: 'Flowchart', path: (w, h) => SHAPES.can.path(w, h), faces: (w, h) => SHAPES.can.faces(w, h), textBox: [0, 0.3, 1, 0.95] },
  // maths
  mathPlus: { name: 'Plus', group: 'Maths', path: absPoly((w, h) => { const a = 0.38, b = 0.62; return [[w * a, 0], [w * b, 0], [w * b, h * a], [w, h * a], [w, h * b], [w * b, h * b], [w * b, h], [w * a, h], [w * a, h * b], [0, h * b], [0, h * a], [w * a, h * a]]; }) },
  mathMinus: { name: 'Minus', group: 'Maths', path: poly([[0, 0.38], [1, 0.38], [1, 0.62], [0, 0.62]]) },
  mathMultiply: { name: 'Times', group: 'Maths', path: (w, h) => { const p = new Path2D(); const d = 0.12; const pts = [[d, 0], [0.5, 0.5 - d], [1 - d, 0], [1, d], [0.5 + d, 0.5], [1, 1 - d], [1 - d, 1], [0.5, 0.5 + d], [d, 1], [0, 1 - d], [0.5 - d, 0.5], [0, d]]; pts.forEach(([x, y], i) => (i ? p.lineTo(x * w, y * h) : p.moveTo(x * w, y * h))); p.closePath(); return p; } },
  mathDivide: { name: 'Divide', group: 'Maths', path: (w, h) => { const p = new Path2D(); p.rect(0, h * 0.42, w, h * 0.16); ellipsePath(p, w / 2, h * 0.18, h * 0.12, h * 0.12); ellipsePath(p, w / 2, h * 0.82, h * 0.12, h * 0.12); return p; } },
  mathEqual: { name: 'Equals', group: 'Maths', path: (w, h) => { const p = new Path2D(); p.rect(0, h * 0.22, w, h * 0.2); p.rect(0, h * 0.58, w, h * 0.2); return p; } },
  // brackets (lines only)
  bracketPair: { name: 'Brackets', group: 'Maths', open: true, path: (w, h) => { const d = Math.min(w, h) * 0.12; const p = new Path2D(); p.moveTo(d, 0); p.lineTo(0, 0); p.lineTo(0, h); p.lineTo(d, h); p.moveTo(w - d, 0); p.lineTo(w, 0); p.lineTo(w, h); p.lineTo(w - d, h); return p; } },
  bracePair: { name: 'Braces', group: 'Maths', open: true, path: (w, h) => { const d = Math.min(w, h * 0.3) * 0.2; const p = new Path2D(); p.moveTo(2 * d, 0); p.quadraticCurveTo(d, 0, d, d); p.lineTo(d, h / 2 - d); p.quadraticCurveTo(d, h / 2, 0, h / 2); p.quadraticCurveTo(d, h / 2, d, h / 2 + d); p.lineTo(d, h - d); p.quadraticCurveTo(d, h, 2 * d, h);
    p.moveTo(w - 2 * d, 0); p.quadraticCurveTo(w - d, 0, w - d, d); p.lineTo(w - d, h / 2 - d); p.quadraticCurveTo(w - d, h / 2, w, h / 2); p.quadraticCurveTo(w - d, h / 2, w - d, h / 2 + d); p.lineTo(w - d, h - d); p.quadraticCurveTo(w - d, h, w - 2 * d, h); return p; } },
  arc: { name: 'Arc', group: 'Maths', open: true, path: (w, h) => { const p = new Path2D(); p.ellipse(w / 2, h / 2, w / 2, h / 2, 0, -Math.PI / 2, 0); return p; } },
  // a free shape (imported, or a drawing made solid): path in parts of the box
  custom: { name: 'Free shape', group: '', path: (w, h, o) => customPath(o && o.path, w, h), hidden: true },
};

function customPath(cmds, w, h) {
  const p = new Path2D();
  if (!Array.isArray(cmds)) { p.rect(0, 0, w, h); return p; }
  for (const c of cmds) {
    const v = c.slice(1);
    switch (c[0]) {
      case 'M': p.moveTo(v[0] * w, v[1] * h); break;
      case 'L': p.lineTo(v[0] * w, v[1] * h); break;
      case 'C': p.bezierCurveTo(v[0] * w, v[1] * h, v[2] * w, v[3] * h, v[4] * w, v[5] * h); break;
      case 'Q': p.quadraticCurveTo(v[0] * w, v[1] * h, v[2] * w, v[3] * h); break;
      case 'Z': p.closePath(); break;
      default:
    }
  }
  return p;
}

function shapeDef(kind) { return SHAPES[kind] || SHAPES.rect; }
// the part of a shape that holds its text, as [x0, y0, x1, y1] in parts of the box
function textBoxOf(kind) {
  const d = shapeDef(kind);
  if (d.textBox) return d.textBox;
  const t = d.text || 0;
  return [t, t, 1 - t, 1 - t];
}

// ---- text: Quill's model (paragraph looks on the "\n" that ends each paragraph) -----------------
const PARA_KEYS = ['align', 'list', 'indent', 'lh', 'sb', 'sa'];
function paragraphs(delta) {
  const paras = [];
  let cur = [];
  for (const op of delta || []) {
    if (typeof op.insert !== 'string') continue;
    const a = op.attributes || {};
    const parts = op.insert.split('\n');
    parts.forEach((part, k) => {
      if (k > 0) {
        const pa = {};
        for (const key of PARA_KEYS) if (a[key] != null) pa[key] = a[key];
        paras.push({ runs: cur, a: pa });
        cur = [];
      }
      if (part) cur.push({ t: part, a });
    });
  }
  if (cur.length || !paras.length) paras.push({ runs: cur, a: {} });
  return paras;
}
function deltaText(delta) { return paragraphs(delta).map((p) => p.runs.map((r) => r.t).join('')).join('\n'); }
function deltaEmpty(delta) { return !(delta || []).some((op) => typeof op.insert === 'string' && op.insert.replace(/\n/g, '').length); }

const measureCanvas = document.createElement('canvas').getContext('2d');
const measureCache = new Map();
function fontString(f) { return (f.i ? 'italic ' : '') + (f.b ? '700 ' : '400 ') + f.s + 'px ' + fontCss(f.f); }
function measure(font, text) {
  let m = measureCache.get(font);
  if (!m) { m = new Map(); measureCache.set(font, m); if (measureCache.size > 400) measureCache.delete(measureCache.keys().next().value); }
  let w = m.get(text);
  if (w == null) {
    measureCanvas.font = font;
    w = measureCanvas.measureText(text).width;
    if (m.size > 3000) m.clear();
    m.set(text, w);
  }
  return w;
}
const metricCache = new Map();
function fontMetrics(font, size) {
  let v = metricCache.get(font);
  if (!v) {
    measureCanvas.font = font;
    const t = measureCanvas.measureText('Hg');
    const asc = t.fontBoundingBoxAscent, desc = t.fontBoundingBoxDescent;
    v = asc > 0 ? [asc / size, desc / size] : [0.92, 0.25];
    metricCache.set(font, v);
  }
  return [v[0] * size, v[1] * size];
}
function caps(text, mode) {
  if (mode === 'uppercase') return text.toUpperCase();
  if (mode === 'lowercase') return text.toLowerCase();
  if (mode === 'capitalize') return text.replace(/(^|\s)(\S)/g, (m, a, b) => a + b.toUpperCase());
  return text;
}
function toRoman(n) {
  const r = [[1000, 'm'], [900, 'cm'], [500, 'd'], [400, 'cd'], [100, 'c'], [90, 'xc'], [50, 'l'], [40, 'xl'], [10, 'x'], [9, 'ix'], [5, 'v'], [4, 'iv'], [1, 'i']];
  let s = '';
  for (const [v, l] of r) while (n >= v) { s += l; n -= v; }
  return s;
}
function toAlpha(n) { let s = ''; while (n > 0) { n--; s = String.fromCharCode(97 + (n % 26)) + s; n = Math.floor(n / 26); } return s; }
function listMarker(kind, level, n) {
  if (kind === 'bullet') return ['•', '◦', '▪'][level % 3];
  if (kind === 'checked') return '☑';
  if (kind === 'unchecked') return '☐';
  const f = level % 3;
  return (f === 0 ? String(n) : f === 1 ? toAlpha(n) : toRoman(n)) + '.';
}
const sizeOf = (v, base) => { const n = parseFloat(v); return n > 0 ? n : base; };

// d: { f, s, c, b, i, al, lh, caps } the box's own look; th: theme; w: the width for the text
// -> { lines: [...], h, paras }
function layoutText(delta, d, th, w, scale) {
  scale = scale || 1;
  const base = d.s * scale;
  const baseFont = { f: d.f, s: base, b: !!d.b, i: !!d.i };
  const baseStr = fontString(baseFont);
  const [bAsc, bDesc] = fontMetrics(baseStr, base);
  const lines = [];
  const counters = [];
  let y = 0, prevSa = 0, first = true;
  for (const para of paragraphs(delta)) {
    const pa = para.a;
    const lh = parseFloat(pa.lh || d.lh || 1.2) || 1.2;
    const sb = parseFloat(pa.sb || 0) * scale, sa = parseFloat(pa.sa || 0) * scale;
    y += first ? sb : Math.max(prevSa, sb);
    first = false;
    const level = Math.max(0, Math.min(8, parseInt(pa.indent, 10) || 0));
    let marker = null;
    if (pa.list) {
      counters.length = level + 1;
      if (pa.list === 'ordered') counters[level] = (counters[level] || 0) + 1;
      marker = listMarker(pa.list, level, counters[level] || 1);
    } else counters.length = 0;
    const left = (pa.list ? 1.5 * base : 0) + level * 3 * base;
    const avail = Math.max(base, w - left);
    const align = pa.align || d.al || 'left';
    // pieces: stretches of one look, all spaces or no spaces
    const pieces = [];
    for (const r of para.runs) {
      const a = r.a;
      const s = sizeOf(a.size, d.s) * scale;
      const sup = a.script === 'super' || a.script === 'sub' ? a.script : null;
      const fs = sup ? s * 0.83 : s;
      const look = {
        f: a.font || d.f, s: fs, b: a.bold != null ? !!a.bold : !!d.b, i: a.italic != null ? !!a.italic : !!d.i,
        u: !!a.underline || !!a.link, st: !!a.strike, c: a.color || (a.link ? '@link' : null), bg: a.background || null, link: a.link || null,
        sup, ps: s,
      };
      const font = fontString(look);
      const text = caps(r.t, a.caps || d.caps);
      for (const m of text.match(/\s+|\S+/g) || []) pieces.push({ text: m, look, font, space: /^\s/.test(m), w: measure(font, m) });
    }
    // lines: words (pieces between spaces) never split unless longer than the line
    const out = [];
    let line = [], lw = 0;
    const push = () => { out.push(line); line = []; lw = 0; };
    let i = 0;
    while (i < pieces.length) {
      if (pieces[i].space) {
        if (line.length) { line.push(pieces[i]); lw += pieces[i].w; }
        i++;
        continue;
      }
      let j = i, ww = 0;
      while (j < pieces.length && !pieces[j].space) { ww += pieces[j].w; j++; }
      const trail = line.length && line[line.length - 1].space ? 0 : 0;
      if (line.length && lw - trail + ww > avail + 0.01) {
        while (line.length && line[line.length - 1].space) line.pop();
        push();
      }
      if (ww > avail && !line.length) {
        // a word longer than the line: break it by letters
        for (let k = i; k < j; k++) {
          const p = pieces[k];
          let chunk = '';
          for (const ch of p.text) {
            const cw = measure(p.font, chunk + ch);
            if (lw + cw > avail && (chunk || line.length)) {
              if (chunk) line.push(Object.assign({}, p, { text: chunk, w: measure(p.font, chunk) }));
              push();
              chunk = ch;
            } else chunk += ch;
          }
          if (chunk) { const cw = measure(p.font, chunk); line.push(Object.assign({}, p, { text: chunk, w: cw })); lw += cw; }
        }
      } else {
        for (let k = i; k < j; k++) { line.push(pieces[k]); lw += pieces[k].w; }
      }
      i = j;
    }
    if (line.length || !out.length) out.push(line);
    out.forEach((ln, li) => {
      while (ln.length && ln[ln.length - 1].space && li < out.length - 1) ln.pop();
      // the line's height: CSS's, every look's box (size x line height) around one baseline
      let above = (base * lh - (bAsc + bDesc)) / 2 + bAsc, below = (base * lh - (bAsc + bDesc)) / 2 + bDesc;
      let textW = 0;
      for (const p of ln) {
        const [asc, desc] = fontMetrics(p.font, p.look.s);
        const box = p.look.s * lh;
        const shift = p.look.sup === 'super' ? -0.36 * p.look.ps : p.look.sup === 'sub' ? 0.18 * p.look.ps : 0;
        above = Math.max(above, (box - (asc + desc)) / 2 + asc - shift);
        below = Math.max(below, (box - (asc + desc)) / 2 + desc + shift);
        textW += p.w;
      }
      let trailing = 0;
      for (let k = ln.length - 1; k >= 0 && ln[k].space; k--) trailing += ln[k].w;
      const visW = textW - trailing;
      let x = left;
      if (align === 'center') x = left + (avail - visW) / 2;
      else if (align === 'right') x = left + avail - visW;
      const just = align === 'justify' && li < out.length - 1 ? ln.filter((p) => p.space).length : 0;
      const extra = just ? (avail - visW) / just : 0;
      const frags = [];
      for (const p of ln) {
        const shift = p.look.sup === 'super' ? -0.36 * p.look.ps : p.look.sup === 'sub' ? 0.18 * p.look.ps : 0;
        frags.push({ x, w: p.w, text: p.text, look: p.look, font: p.font, space: p.space, dy: shift });
        x += p.w + (p.space ? extra : 0);
      }
      lines.push({
        y, h: above + below, base: y + above, frags, left, w: visW,
        marker: li === 0 && marker ? { text: marker, x: left - 0.3 * base, font: baseStr, kind: pa.list } : null,
      });
      y += above + below;
    });
    prevSa = sa;
  }
  y += prevSa;
  return { lines, h: y };
}

// a text box's look, with the theme's fonts and colours filled in
function textLook(o, th) {
  const t = o.td || {};
  const head = o.ph === 'title' || o.ph === 'ctrTitle';
  let f = t.f || (head ? '@head' : '@body');
  if (f === '@head') f = th.hf; else if (f === '@body') f = th.bf;
  return {
    f, s: t.s || (head ? 40 : 20), c: t.c || (head ? '@title' : '@text'), b: !!t.b, i: !!t.i, al: t.al || 'left',
    lh: t.lh || (head ? 1.1 : 1.2), caps: t.caps || (head && th.caps ? 'uppercase' : null),
  };
}
const INSET = [7.2, 3.6, 7.2, 3.6];
function insetOf(o) { return Array.isArray(o.ins) ? o.ins : INSET; }

const layoutCache = new WeakMap();
// where an object's text goes: { lay, x, y, w, scale } (in the object's own box)
function textPlace(o, th) {
  const delta = o.text;
  if (!delta) return null;
  const look = textLook(o, th);
  const [x0, y0, x1, y1] = textBoxOf(o.shape);
  const ins = insetOf(o);
  const bx = x0 * o.w + ins[0], by = y0 * o.h + ins[1];
  const bw = Math.max(4, (x1 - x0) * o.w - ins[0] - ins[2]), bh = Math.max(4, (y1 - y0) * o.h - ins[1] - ins[3]);
  const key = JSON.stringify([delta, look, bw, bh, o.fit, o.va]);
  let c = layoutCache.get(o);
  if (c && c.key === key) return c.v;
  let scale = 1, lay = layoutText(delta, look, th, bw, 1);
  if (o.fit === 'shrink' && lay.h > bh) {
    let lo = 0.25, hi = 1;
    for (let k = 0; k < 7; k++) {
      const mid = (lo + hi) / 2;
      const l2 = layoutText(delta, look, th, bw, mid);
      if (l2.h > bh) hi = mid; else { lo = mid; lay = l2; scale = mid; }
    }
    if (scale === 1) { lay = layoutText(delta, look, th, bw, lo); scale = lo; }
  }
  const va = o.va || (o.tb ? 'top' : 'middle');
  let ty = by;
  if (va === 'middle') ty = by + (bh - lay.h) / 2;
  else if (va === 'bottom') ty = by + bh - lay.h;
  if (o.tb && va === 'top') ty = by;
  const v = { lay, x: bx, y: ty, w: bw, h: bh, look, scale };
  layoutCache.set(o, { key, v });
  return v;
}
// how tall a text box must be for its text (a text box grows with what is written)
function textHeightFor(o, th) {
  const place = textPlace(o, th);
  if (!place) return o.h;
  const ins = insetOf(o);
  return Math.max(place.look.s * 1.2 + ins[1] + ins[3], place.lay.h + ins[1] + ins[3]);
}

// text effects (o.tfx: { k, c, amt }) and reveals (opts.reveal: { mode: type|words|lines|baseline|letters, p })
const TEXT_FX = [['none', 'None'], ['shadow', 'Shadow'], ['lift', 'Lift'], ['hollow', 'Hollow'], ['outline', 'Outline'], ['splice', 'Splice'], ['echo', 'Echo'], ['glitch', 'Glitch'], ['neon', 'Neon'], ['highlight', 'Background'], ['gradient', 'Gradient']];
function drawTextLayout(ctx, place, th, opts) {
  const { lay, x, y, look } = place;
  const defColor = col(look.c, th) || th.text;
  const tfx = opts && opts.fx && opts.fx.k && opts.fx.k !== 'none' && !opts.hint ? opts.fx : null;
  const px = (opts && opts.px) || 1;
  const rv = opts && opts.reveal && !opts.hint ? opts.reveal : null;
  const base = ctx.globalAlpha;
  ctx.textBaseline = 'alphabetic';
  // how much of the text is out: letters, words and lines counted in reading order
  let chars = Infinity, words = 0, wordsTotal = 0, charsTotal = 0;
  if (rv) {
    for (const ln of lay.lines) for (const f of ln.frags) { charsTotal += f.text.length; if (!f.space) wordsTotal++; }
    if (rv.mode === 'type') chars = Math.floor(charsTotal * Math.max(0, Math.min(1, rv.p)) + 1e-6);
  }
  const fc = tfx ? col(tfx.c, th) : null;
  const amt = tfx && tfx.amt != null ? tfx.amt : 1;
  let grad = null;
  if (tfx && tfx.k === 'gradient') {
    grad = ctx.createLinearGradient(x, y, x + place.w, y + lay.h);
    grad.addColorStop(0, fc || col('@a1', th) || '#ef476f'); grad.addColorStop(1, col(tfx.c2, th) || col('@a2', th) || '#118ab2');
  }
  const paint = (text, tx, ty, c, s) => {
    if (!tfx) { ctx.fillStyle = c; ctx.fillText(text, tx, ty); return; }
    ctx.save();
    switch (tfx.k) {
      case 'shadow':
        ctx.shadowColor = rgba(fc || '#000000', 0.55); ctx.shadowBlur = s * 0.1 * amt * px; ctx.shadowOffsetX = ctx.shadowOffsetY = s * 0.06 * amt * px;
        ctx.fillStyle = c; ctx.fillText(text, tx, ty); break;
      case 'lift':
        ctx.shadowColor = 'rgba(0,0,0,' + (0.3 * amt) + ')'; ctx.shadowBlur = s * 0.35 * px; ctx.shadowOffsetY = s * 0.12 * px;
        ctx.fillStyle = c; ctx.fillText(text, tx, ty); break;
      case 'hollow':
        ctx.strokeStyle = c; ctx.lineWidth = Math.max(0.5, s * 0.04 * amt); ctx.lineJoin = 'round'; ctx.strokeText(text, tx, ty); break;
      case 'outline':
        ctx.strokeStyle = fc || (luminance(c) > 0.5 ? '#000000' : '#ffffff'); ctx.lineWidth = Math.max(1, s * 0.12 * amt); ctx.lineJoin = 'round';
        ctx.strokeText(text, tx, ty); ctx.fillStyle = c; ctx.fillText(text, tx, ty); break;
      case 'splice':
        ctx.fillStyle = fc || rgba(c, 0.35); ctx.fillText(text, tx + s * 0.06 * amt, ty + s * 0.06 * amt);
        ctx.strokeStyle = c; ctx.lineWidth = Math.max(0.5, s * 0.035); ctx.lineJoin = 'round'; ctx.strokeText(text, tx, ty); break;
      case 'echo':
        ctx.fillStyle = fc || c;
        ctx.globalAlpha = base * 0.2; ctx.fillText(text, tx + s * 0.12 * amt, ty + s * 0.12 * amt);
        ctx.globalAlpha = base * 0.45; ctx.fillText(text, tx + s * 0.06 * amt, ty + s * 0.06 * amt);
        ctx.globalAlpha = base; ctx.fillStyle = c; ctx.fillText(text, tx, ty); break;
      case 'glitch': {
        const d = s * 0.04 * amt;
        ctx.globalCompositeOperation = 'source-over';
        ctx.fillStyle = 'rgba(0,229,255,0.85)'; ctx.fillText(text, tx - d, ty);
        ctx.fillStyle = 'rgba(255,0,170,0.85)'; ctx.fillText(text, tx + d, ty);
        ctx.fillStyle = c; ctx.fillText(text, tx, ty); break;
      }
      case 'neon': {
        const g = fc || c;
        ctx.shadowColor = g; ctx.shadowBlur = s * 0.45 * amt * px; ctx.fillStyle = g; ctx.fillText(text, tx, ty);
        ctx.shadowBlur = s * 0.15 * px; ctx.fillStyle = mixColor(g, "#ffffff", 0.65); ctx.fillText(text, tx, ty); break;
      }
      case 'gradient': ctx.fillStyle = grad; ctx.fillText(text, tx, ty); break;
      default: ctx.fillStyle = c; ctx.fillText(text, tx, ty);
    }
    ctx.restore();
  };
  const nl = lay.lines.length;
  lay.lines.forEach((ln, li) => {
    // a line coming in by itself
    let la = 1, ldy = 0, clipped = false;
    if (rv && (rv.mode === 'lines' || rv.mode === 'baseline')) {
      const q = Math.max(0, Math.min(1, rv.p * (nl * 0.45 + 1) - li * 0.45));
      const e = easeOut(q);
      if (q <= 0) return;
      la = rv.mode === 'lines' ? e : Math.min(1, q * 2);
      ldy = (1 - e) * ln.h * (rv.mode === 'baseline' ? 1 : 0.7);
      if (rv.mode === 'baseline') { ctx.save(); ctx.beginPath(); ctx.rect(x - 4 + ln.left - ln.left, y + ln.y - ln.h * 0.1, place.w + 8, ln.h * 1.25); ctx.clip(); clipped = true; }
    }
    ctx.globalAlpha = base * la;
    if (ln.marker && chars > 0) {
      ctx.font = ln.marker.font;
      ctx.textAlign = 'right';
      ctx.fillStyle = opts && opts.hint ? rgba(defColor, 0.45) : ln.marker.kind === 'checked' || ln.marker.kind === 'unchecked' ? '#777777' : defColor;
      ctx.fillText(ln.marker.text, x + ln.marker.x, y + ln.base + ldy);
      ctx.textAlign = 'left';
    }
    for (const f of ln.frags) {
      if (chars <= 0) break;
      let text = f.text;
      if (chars < text.length) text = text.slice(0, chars);
      if (chars !== Infinity) chars -= f.text.length;
      let fa = 1, fdy = 0;
      if (rv && (rv.mode === 'words' || rv.mode === 'letters') && !f.space) {
        const q = Math.max(0, Math.min(1, rv.p * (wordsTotal * 0.35 + 1) - words * 0.35));
        words++;
        if (q <= 0) continue;
        fa = easeOut(q); fdy = (1 - easeOut(q)) * f.look.s * (rv.mode === 'letters' ? -0.6 : 0.5);
      }
      ctx.globalAlpha = base * la * fa;
      const c = col(f.look.c, th) || defColor;
      const by = y + ln.base + f.dy + ldy + fdy;
      const fw = text === f.text ? f.w : measure(f.font, text);
      const hl = f.look.bg ? col(f.look.bg, th) : tfx && tfx.k === 'highlight' && !f.space ? fc || '#ffe066' : null;
      if (hl) {
        const [asc, desc] = fontMetrics(f.font, f.look.s);
        ctx.fillStyle = hl;
        const pad = tfx && tfx.k === 'highlight' ? f.look.s * 0.12 : 0;
        ctx.fillRect(x + f.x - pad, by - asc - pad / 2, fw + 0.5 + pad * 2, asc + desc + pad);
      }
      if (f.space && !f.look.u && !f.look.st) continue;
      ctx.font = f.font;
      if (!f.space) paint(text, x + f.x, by, c, f.look.s);
      if (f.look.u || f.look.st) {
        ctx.fillStyle = c;
        const t = Math.max(0.6, f.look.s / 16);
        if (f.look.u) ctx.fillRect(x + f.x, by + f.look.s * 0.11, fw, t);
        if (f.look.st) ctx.fillRect(x + f.x, by - f.look.s * 0.3, fw, t);
      }
    }
    if (clipped) ctx.restore();
  });
  ctx.globalAlpha = base;
  // the typing cursor while typing
  if (rv && rv.mode === 'type' && rv.p > 0 && rv.p < 1 && rv.caret !== false) {
    let left = charsTotal * rv.p, cx = x, cy = y, ch = look.s;
    for (const ln of lay.lines) {
      for (const f of ln.frags) {
        if (left <= 0) break;
        const n = Math.min(left, f.text.length);
        cx = x + f.x + (n === f.text.length ? f.w : measure(f.font, f.text.slice(0, Math.floor(n))));
        cy = y + ln.base; ch = f.look.s;
        left -= f.text.length;
      }
    }
    ctx.fillStyle = defColor; ctx.fillRect(cx + 1, cy - ch * 0.8, Math.max(1, ch * 0.06), ch * 0.95);
  }
  if (opts && opts.hint && lay.lines.length) {
    ctx.font = fontString({ f: look.f, s: look.s * place.scale, b: look.b, i: look.i });
    ctx.fillStyle = rgba(defColor, 0.45);
    const ln = lay.lines[0];
    const al = look.al || 'left';
    ctx.textAlign = al === 'center' ? 'center' : al === 'right' ? 'right' : 'left';
    const indent = ln.marker ? ln.marker.x + 0.3 * look.s * place.scale : 0;      // after the bullet, like the words would be
    ctx.fillText(opts.hint, al === 'center' ? x + place.w / 2 : al === 'right' ? x + place.w : x + indent, y + ln.base);
    ctx.textAlign = 'left';
  }
}

// ---- fills and lines ---------------------------------------------------------------------------
function fillStyle(ctx, fill, th, w, h, env) {
  if (!fill || fill.t === 'none') return null;
  if (fill.t === 'grad') {
    const c1 = col(fill.c1, th) || '#ffffff', c2 = col(fill.c2, th) || '#000000';
    let g;
    if (fill.kind === 'radial') g = ctx.createRadialGradient(w / 2, h / 2, 0, w / 2, h / 2, Math.hypot(w, h) / 2);
    else {
      const a = ((fill.a != null ? fill.a : 90) - 90) * Math.PI / 180;
      const dx = Math.cos(a), dy = Math.sin(a);
      const half = (Math.abs(dx) * w + Math.abs(dy) * h) / 2;
      g = ctx.createLinearGradient(w / 2 - dx * half, h / 2 - dy * half, w / 2 + dx * half, h / 2 + dy * half);
    }
    g.addColorStop(0, c1);
    if (fill.mid) g.addColorStop(0.5, col(fill.mid, th) || c1);
    g.addColorStop(1, c2);
    return g;
  }
  if (fill.t === 'img') return null;
  const c = col(fill.c, th);
  if (!c) return null;
  return fill.op != null && fill.op < 1 ? rgba(c, fill.op) : c;
}
function dashOf(kind, lw) {
  const w = Math.max(lw, 0.5);
  switch (kind) {
    case 'dash': return [4 * w, 3 * w];
    case 'dot': return [w, 2 * w];
    case 'dashdot': return [4 * w, 3 * w, w, 3 * w];
    case 'longdash': return [8 * w, 3 * w];
    default: return [];
  }
}
function strokeWith(ctx, line, th, path, env) {
  if (!line || line.none) return;
  const c = col(line.c || '@text', th);
  if (!c) return;
  const lw = line.w != null ? line.w : 1;
  if (lw <= 0) return;
  ctx.strokeStyle = line.op != null && line.op < 1 ? rgba(c, line.op) : c;
  ctx.lineWidth = lw;
  ctx.setLineDash(dashOf(line.dash, lw));
  ctx.lineJoin = line.join || 'round';
  ctx.lineCap = line.dash === 'dot' ? 'round' : (line.cap || 'butt');
  ctx.stroke(path);
  ctx.setLineDash([]);
}

// ---- pictures ----------------------------------------------------------------------------------
// env.img(hash) -> a loaded picture (or null while loading; slides.js draws again once it is in)
const filterCache = new Map();
const canFilter = (() => { try { const c = document.createElement('canvas').getContext('2d'); c.filter = 'blur(1px)'; return c.filter === 'blur(1px)'; } catch (e) { return false; } })();
function filtered(img, fx, key) {
  if (!fx || !Object.keys(fx).some((k) => fx[k])) return img;
  const k = key + JSON.stringify(fx);
  let c = filterCache.get(k);
  if (c) return c;
  const iw = img.naturalWidth || img.width, ih = img.naturalHeight || img.height;
  const sc = Math.min(1, 1600 / Math.max(iw, ih));
  c = document.createElement('canvas');
  c.width = Math.max(1, Math.round(iw * sc)); c.height = Math.max(1, Math.round(ih * sc));
  const x = c.getContext('2d');
  if (fx.blur && canFilter) x.filter = `blur(${fx.blur * sc}px)`;
  x.drawImage(img, 0, 0, c.width, c.height);
  x.filter = 'none';
  const d = x.getImageData(0, 0, c.width, c.height), p = d.data;
  const br = (fx.bright || 0) * 255, ct = 1 + (fx.contrast || 0), sat = fx.sat != null ? fx.sat : 1;
  for (let i = 0; i < p.length; i += 4) {
    let r = p[i], g = p[i + 1], b = p[i + 2];
    if (fx.invert) { r = 255 - r; g = 255 - g; b = 255 - b; }
    const l = 0.299 * r + 0.587 * g + 0.114 * b;
    if (fx.gray) { r = g = b = l; } else if (sat !== 1) { r = l + (r - l) * sat; g = l + (g - l) * sat; b = l + (b - l) * sat; }
    if (fx.sepia) { const R = r * 0.393 + g * 0.769 + b * 0.189, G = r * 0.349 + g * 0.686 + b * 0.168, B = r * 0.272 + g * 0.534 + b * 0.131; r = R; g = G; b = B; }
    if (br) { r += br; g += br; b += br; }
    if (ct !== 1) { r = (r - 128) * ct + 128; g = (g - 128) * ct + 128; b = (b - 128) * ct + 128; }
    p[i] = r; p[i + 1] = g; p[i + 2] = b;
  }
  x.putImageData(d, 0, 0);
  if (filterCache.size > 40) filterCache.delete(filterCache.keys().next().value);
  filterCache.set(k, c);
  return c;
}
function drawPicture(ctx, img, o, w, h, crop) {
  const iw = img.naturalWidth || img.width, ih = img.naturalHeight || img.height;
  const c = crop || {};
  const sx = (c.l || 0) * iw, sy = (c.t || 0) * ih;
  const sw = Math.max(1, iw * (1 - (c.l || 0) - (c.r || 0))), sh = Math.max(1, ih * (1 - (c.t || 0) - (c.b || 0)));
  ctx.drawImage(img, sx, sy, sw, sh, 0, 0, w, h);
}
function drawCover(ctx, img, w, h, fit) {
  const iw = img.naturalWidth || img.width, ih = img.naturalHeight || img.height;
  if (fit === 'stretch') { ctx.drawImage(img, 0, 0, w, h); return; }
  if (fit === 'tile') {
    const pat = ctx.createPattern(img, 'repeat');
    if (pat) { ctx.fillStyle = pat; ctx.fillRect(0, 0, w, h); }
    return;
  }
  const k = fit === 'contain' ? Math.min(w / iw, h / ih) : Math.max(w / iw, h / ih);
  ctx.drawImage(img, (w - iw * k) / 2, (h - ih * k) / 2, iw * k, ih * k);
}
function pictureMissing(ctx, w, h) {
  ctx.fillStyle = 'rgba(120,120,120,.18)';
  ctx.fillRect(0, 0, w, h);
  ctx.strokeStyle = 'rgba(120,120,120,.5)';
  ctx.lineWidth = 1;
  ctx.strokeRect(0.5, 0.5, w - 1, h - 1);
  const s = Math.min(w, h) * 0.3;
  ctx.fillStyle = 'rgba(120,120,120,.6)';
  ctx.beginPath(); ctx.moveTo(w / 2 - s / 2, h / 2 + s / 3); ctx.lineTo(w / 2 - s / 8, h / 2 - s / 4); ctx.lineTo(w / 2 + s / 8, h / 2 + s / 8); ctx.lineTo(w / 2 + s / 4, 0 + h / 2); ctx.lineTo(w / 2 + s / 2, h / 2 + s / 3); ctx.closePath(); ctx.fill();
}

// ---- ink ---------------------------------------------------------------------------------------
function drawInk(ctx, o, th) {
  const ink = o.ink;
  if (!ink || !Array.isArray(ink.s)) return;
  const kx = o.w / (ink.ow || o.w || 1), ky = o.h / (ink.oh || o.h || 1), kw = Math.sqrt(Math.abs(kx * ky)) || 1;
  for (const s of ink.s) {
    const p = s.p || [];
    const c = col(s.c, th) || th.text;
    const width = (s.w || 2) * kw;
    ctx.lineCap = s.hl ? 'butt' : 'round';
    ctx.lineJoin = 'round';
    ctx.globalAlpha = (s.hl ? 0.38 : (s.a != null ? s.a : 1)) * (ctx._baseAlpha != null ? ctx._baseAlpha : 1);
    ctx.strokeStyle = c;
    ctx.fillStyle = c;
    if (p.length < 6) {
      if (p.length >= 3) { ctx.beginPath(); ctx.arc(p[0] * kx, p[1] * ky, width / 2, 0, Math.PI * 2); ctx.fill(); }
      continue;
    }
    if (s.hl || s.even) {
      ctx.lineWidth = width;
      ctx.beginPath();
      ctx.moveTo(p[0] * kx, p[1] * ky);
      for (let i = 3; i < p.length; i += 3) ctx.lineTo(p[i] * kx, p[i + 1] * ky);
      ctx.stroke();
      continue;
    }
    // a pen: thinner where it was pressed lightly; drawn as short smooth pieces
    for (let i = 3; i < p.length; i += 3) {
      const pr = (p[i + 2] + p[i - 1]) / 2 || 0.5;
      ctx.lineWidth = width * (0.35 + 0.9 * Math.min(1, pr));
      ctx.beginPath();
      if (i >= 6) {
        const mx0 = (p[i - 6] + p[i - 3]) / 2 * kx, my0 = (p[i - 5] + p[i - 2]) / 2 * ky;
        const mx1 = (p[i - 3] + p[i]) / 2 * kx, my1 = (p[i - 2] + p[i + 1]) / 2 * ky;
        ctx.moveTo(mx0, my0);
        ctx.quadraticCurveTo(p[i - 3] * kx, p[i - 2] * ky, mx1, my1);
        if (i === p.length - 3) ctx.lineTo(p[i] * kx, p[i + 1] * ky);
      } else {
        ctx.moveTo(p[i - 3] * kx, p[i - 2] * ky);
        ctx.lineTo((p[i - 3] + p[i]) / 2 * kx, (p[i - 2] + p[i + 1]) / 2 * ky);
      }
      ctx.stroke();
    }
  }
  ctx.globalAlpha = ctx._baseAlpha != null ? ctx._baseAlpha : 1;
}

// ---- lines and arrows --------------------------------------------------------------------------
// a line goes from (x, y) to (x + w, y + h); w and h can be negative
function linePoints(o) {
  const x1 = o.x, y1 = o.y, x2 = o.x + o.w, y2 = o.y + o.h;
  if (o.conn === 'elbow') {
    if (Math.abs(o.w) >= Math.abs(o.h)) { const mx = (x1 + x2) / 2; return { kind: 'poly', pts: [[x1, y1], [mx, y1], [mx, y2], [x2, y2]] }; }
    const my = (y1 + y2) / 2;
    return { kind: 'poly', pts: [[x1, y1], [x1, my], [x2, my], [x2, y2]] };
  }
  if (o.conn === 'curve') {
    const horiz = Math.abs(o.w) >= Math.abs(o.h);
    const c1 = horiz ? [(x1 + x2) / 2, y1] : [x1, (y1 + y2) / 2], c2 = horiz ? [(x1 + x2) / 2, y2] : [x2, (y1 + y2) / 2];
    return { kind: 'curve', pts: [[x1, y1], c1, c2, [x2, y2]] };
  }
  return { kind: 'poly', pts: [[x1, y1], [x2, y2]] };
}
function headSize(lw, size) { const k = { s: 2, m: 3, l: 4.5 }[size || 'm'] || 3; return Math.max(5, lw * k); }
function drawHead(ctx, kind, tip, from, lw, size, color) {
  const L = headSize(lw, size), W = L * 0.8;
  const a = Math.atan2(tip[1] - from[1], tip[0] - from[0]);
  ctx.save();
  ctx.translate(tip[0], tip[1]);
  ctx.rotate(a);
  ctx.fillStyle = color; ctx.strokeStyle = color; ctx.setLineDash([]);
  ctx.beginPath();
  if (kind === 'arrow') { ctx.lineWidth = lw; ctx.lineJoin = 'round'; ctx.lineCap = 'round'; ctx.moveTo(-L, -W / 2); ctx.lineTo(0, 0); ctx.lineTo(-L, W / 2); ctx.stroke(); }
  else if (kind === 'stealth') { ctx.moveTo(0, 0); ctx.lineTo(-L, -W / 2); ctx.lineTo(-L * 0.6, 0); ctx.lineTo(-L, W / 2); ctx.closePath(); ctx.fill(); }
  else if (kind === 'oval') { ctx.ellipse(-L / 2 + lw / 2, 0, L / 2.4, L / 2.4, 0, 0, Math.PI * 2); ctx.fill(); }
  else if (kind === 'diamond') { ctx.moveTo(0, 0); ctx.lineTo(-L / 2, -W / 2); ctx.lineTo(-L, 0); ctx.lineTo(-L / 2, W / 2); ctx.closePath(); ctx.fill(); }
  else { ctx.moveTo(0, 0); ctx.lineTo(-L, -W / 2); ctx.lineTo(-L, W / 2); ctx.closePath(); ctx.fill(); }
  ctx.restore();
}
function drawLineObj(ctx, o, th) {
  const ln = Object.assign({ c: '@text', w: 2 }, o.line || {});
  const c = col(ln.c, th);
  if (!c) return;
  const lp = linePoints(o);
  const lw = ln.w;
  const pts = lp.pts.map((p) => p.slice());
  const shorten = (end, prev, kind) => {
    if (!kind || kind === 'none' || kind === 'arrow' || kind === 'oval') return;
    const L = headSize(lw, ln.hs) * (kind === 'stealth' ? 0.6 : kind === 'diamond' ? 0.5 : 0.9);
    const d = Math.hypot(end[0] - prev[0], end[1] - prev[1]) || 1;
    end[0] -= (end[0] - prev[0]) / d * Math.min(L, d * 0.9);
    end[1] -= (end[1] - prev[1]) / d * Math.min(L, d * 0.9);
  };
  const n = pts.length;
  const tipEnd = lp.pts[n - 1], fromEnd = lp.pts[n - 2], tipStart = lp.pts[0], fromStart = lp.pts[1];
  shorten(pts[n - 1], pts[n - 2], ln.tail);
  shorten(pts[0], pts[1], ln.head);
  ctx.strokeStyle = ln.op != null && ln.op < 1 ? rgba(c, ln.op) : c;
  ctx.lineWidth = lw;
  ctx.lineCap = ln.dash === 'dot' ? 'round' : 'round';
  ctx.lineJoin = 'round';
  ctx.setLineDash(dashOf(ln.dash, lw));
  ctx.beginPath();
  ctx.moveTo(pts[0][0], pts[0][1]);
  if (lp.kind === 'curve') ctx.bezierCurveTo(pts[1][0], pts[1][1], pts[2][0], pts[2][1], pts[3][0], pts[3][1]);
  else for (let i = 1; i < n; i++) ctx.lineTo(pts[i][0], pts[i][1]);
  ctx.stroke();
  ctx.setLineDash([]);
  if (ln.tail && ln.tail !== 'none') drawHead(ctx, ln.tail, tipEnd, fromEnd, lw, ln.hs, c);
  if (ln.head && ln.head !== 'none') drawHead(ctx, ln.head, tipStart, fromStart, lw, ln.hs, c);
}

// ---- tables ------------------------------------------------------------------------------------
// o.rows: [{ h, cells: [{ text: delta, fill, va }] }], o.cw: column widths (parts), o.ts: the look
function tableLook(o, th) {
  const ts = o.ts || {};
  const acc = ts.c || '@a1';
  return {
    head: ts.head !== false, band: ts.band !== false, first: !!ts.first, last: !!ts.last,
    headFill: col(acc, th), headText: luminance(col(acc, th) || '#000') > 0.5 ? '#000000' : '#ffffff',
    bandFill: col(acc + '+80', th), plainFill: ts.plain ? col(ts.plain, th) : null,
    border: col(ts.bc || '@bg', th), bw: ts.bw != null ? ts.bw : 1, outer: ts.outer ? col(ts.outer, th) : null,
    fs: ts.fs || 16, style: ts.style || 'medium',
  };
}
function tableLayout(o, th) {
  const rows = o.rows || [];
  const ncols = Math.max(1, ...rows.map((r) => (r.cells || []).length));
  let cw = Array.isArray(o.cw) && o.cw.length === ncols ? o.cw : Array(ncols).fill(1 / ncols);
  const sum = cw.reduce((a, b) => a + b, 0) || 1;
  cw = cw.map((v) => v / sum * o.w);
  const look = tableLook(o, th);
  const xs = [0];
  for (const w of cw) xs.push(xs[xs.length - 1] + w);
  const out = [];
  let y = 0;
  rows.forEach((r, ri) => {
    const cells = [];
    let rh = r.h || 0;
    for (let ci = 0; ci < ncols; ci++) {
      const cell = (r.cells || [])[ci] || {};
      const headRow = look.head && ri === 0, lastRow = look.last && ri === rows.length - 1, firstCol = look.first && ci === 0;
      const cellObj = {
        text: cell.text || [], shape: 'rect', w: cw[ci], h: 10, fit: 'none', va: cell.va || 'top',
        td: { s: cell.s || look.fs, b: headRow || lastRow || firstCol, c: headRow ? look.headText : '@text', f: '@body', al: cell.al },
        ins: [7.2, 3.6, 7.2, 3.6],
      };
      const lay = layoutText(cellObj.text, textLook(cellObj, th), th, Math.max(4, cw[ci] - 14.4), 1);
      rh = Math.max(rh, lay.h + 7.2, (cellObj.td.s || 16) * 1.2 + 7.2);
      cells.push({ x: xs[ci], w: cw[ci], cell, cellObj, lay, headRow, lastRow, firstCol });
    }
    out.push({ y, h: rh, cells });
    y += rh;
  });
  return { rows: out, xs, h: y, look, ncols };
}
function drawTable(ctx, o, th, env) {
  const L = tableLayout(o, th);
  const look = L.look;
  L.rows.forEach((row, ri) => {
    for (const c of row.cells) {
      let fill = c.cell.fill ? col(c.cell.fill, th) : null;
      if (!fill) {
        if (c.headRow) fill = look.headFill;
        else if (c.lastRow) fill = col((o.ts && o.ts.c ? o.ts.c : '@a1') + '+60', th);
        else if (look.band && ri % 2 === (look.head ? 1 : 0)) fill = look.bandFill;
        else fill = look.plainFill || col((o.ts && o.ts.c ? o.ts.c : '@a1') + '+90', th);
      }
      if (fill) { ctx.fillStyle = fill; ctx.fillRect(c.x, row.y, c.w, row.h); }
      const editing = env && env.editCell && env.editCell[0] === o.id && env.editCell[1] === ri && env.editCell[2] === row.cells.indexOf(c);
      if (!editing) {
        const look2 = textLook(c.cellObj, th);
        let ty = row.y + 3.6;
        const va = c.cell.va || 'top';
        if (va === 'middle') ty = row.y + (row.h - c.lay.h) / 2;
        else if (va === 'bottom') ty = row.y + row.h - c.lay.h - 3.6;
        drawTextLayout(ctx, { lay: c.lay, x: c.x + 7.2, y: ty, w: c.w - 14.4, look: look2, scale: 1 }, th);
      }
    }
  });
  if (look.bw > 0 && look.border) {
    ctx.strokeStyle = look.border;
    ctx.lineWidth = look.bw;
    ctx.beginPath();
    for (const r of L.rows.slice(1)) { ctx.moveTo(0, r.y); ctx.lineTo(o.w, r.y); }
    for (const x of L.xs.slice(1, -1)) { ctx.moveTo(x, 0); ctx.lineTo(x, L.h); }
    ctx.stroke();
  }
  if (look.outer) { ctx.strokeStyle = look.outer; ctx.lineWidth = Math.max(1, look.bw); ctx.strokeRect(0, 0, o.w, L.h); }
  return L;
}

// ---- charts ------------------------------------------------------------------------------------
// o.chart: { kind: column|bar|line|area|pie|doughnut|scatter, labels, series: [{ name, values, c }],
//            title, legend: bottom|right|top|none, grid, values (show numbers), stacked }
function niceStep(range, n) {
  const raw = range / Math.max(1, n), mag = Math.pow(10, Math.floor(Math.log10(raw || 1)));
  const f = raw / mag;
  return (f < 1.5 ? 1 : f < 3 ? 2 : f < 7 ? 5 : 10) * mag;
}
function fmtNum(v) {
  if (!isFinite(v)) return '';
  const a = Math.abs(v);
  if (a >= 1e6) return (v / 1e6).toFixed(a >= 1e7 ? 0 : 1).replace(/\.0$/, '') + 'M';
  if (a >= 1e4) return (v / 1e3).toFixed(a >= 1e5 ? 0 : 1).replace(/\.0$/, '') + 'k';
  return String(Math.round(v * 100) / 100);
}
const CHART_PALETTES = {
  vivid: ['#ef476f', '#ffd166', '#06d6a0', '#118ab2', '#8338ec', '#fb5607'],
  pastel: ['#a0c4ff', '#ffadad', '#caffbf', '#fdffb6', '#bdb2ff', '#ffc6ff'],
  warm: ['#d62828', '#f77f00', '#fcbf49', '#e76f51', '#9d0208', '#ffb703'],
  cool: ['#0077b6', '#00b4d8', '#90e0ef', '#2a9d8f', '#3a0ca3', '#4cc9f0'],
  earth: ['#606c38', '#283618', '#dda15e', '#bc6c25', '#8d6e63', '#a3b18a'],
  mono: ['#1b2230', '#3d4656', '#5f6b7d', '#8792a4', '#b0b9c7', '#d5dbe3'],
  neon: ['#ff00a0', '#00f0ff', '#faff00', '#7cff00', '#b300ff', '#ff7a00'],
};
// a number as the chart shows it: fmt { pre, suf, dp } (e.g. "$", "%"); short: 12k, 3.4M
function chartNum(v, ch, short) {
  if (!isFinite(v)) return '';
  const f = ch.fmt || {};
  let s;
  if (f.dp != null && !short) s = (+v).toFixed(Math.max(0, Math.min(6, f.dp)));
  else s = fmtNum(v);
  if (f.sep && !short) { const [a, b] = s.split('.'); s = a.replace(/\B(?=(\d{3})+(?!\d))/g, ',') + (b ? '.' + b : ''); }
  return (f.pre || '') + s + (f.suf || '');
}
// ch: { kind, labels, series: [{ name, values, c, colors }], title, legend: bottom|top|right|left|none, grid, axes,
//       values, pct, stacked: true|'percent', smooth, markers, xTitle, yTitle, fmt, palette, rounded, hole, max, fs, tc }
// p (0..1): how much of the chart has been built (its animation)
function drawChart(ctx, o, th, p) {
  const ch = o.chart || {};
  p = p == null ? 1 : Math.max(0, Math.min(1, p));
  const ep = easeOut(p);
  const w = o.w, h = o.h;
  const series = (ch.series || []).filter((s) => s && Array.isArray(s.values));
  const labels = ch.labels || [];
  const textC = col(ch.tc, th) || col('@text', th), gridC = rgba(textC, 0.15);
  const fs = ch.fs || 12;
  const ff = fontCss(ch.font || th.bf);
  const font = (s, b) => (b ? '700 ' : '400 ') + s + 'px ' + ff;
  const pal = CHART_PALETTES[ch.palette];
  const colorOf = (i, s) => col(s && s.c, th) || (pal ? pal[i % pal.length] : col('@a' + ((i % 6) + 1), th)) || '#888';
  const pointColor = (s, si, i, byPoint) => (s && s.colors && s.colors[i] ? col(s.colors[i], th) || colorOf(byPoint ? i : si) : colorOf(byPoint ? i : si, byPoint ? null : s));
  const kind = ch.kind || 'column';
  let top = 6, left = 6, right = w - 6, bottom = h - 6;
  ctx.textBaseline = 'middle';
  if (ch.title) {
    ctx.font = font(fs * 1.4, true); ctx.fillStyle = textC; ctx.textAlign = 'center';
    ctx.fillText(ch.title, w / 2, top + fs * 0.8, w - 12);
    top += fs * 2;
  }
  const byPoint = ['pie', 'doughnut', 'polar', 'funnel'].includes(kind);
  const single = kind === 'progress' || kind === 'gauge';
  const legendItems = single ? [] : byPoint ? labels.map((l, i) => [l, pointColor(series[0], 0, i, true)]) : series.map((s, i) => [s.name || 'Series ' + (i + 1), colorOf(i, s)]);
  const legend = ch.legend || (byPoint ? 'right' : 'bottom');
  if (legend !== 'none' && legendItems.length) {
    ctx.font = font(fs);
    if (legend === 'right' || legend === 'left') {
      const lw = Math.min(w * 0.35, Math.max(...legendItems.map(([l]) => measure(font(fs), String(l)))) + fs * 2);
      let ly = (top + bottom) / 2 - (legendItems.length - 1) * fs * 0.8;
      const lx = legend === 'right' ? right - lw : left;
      for (const [l, c] of legendItems) { ctx.fillStyle = c; ctx.fillRect(lx, ly - fs * 0.35, fs * 0.7, fs * 0.7); ctx.fillStyle = textC; ctx.textAlign = 'left'; ctx.fillText(String(l), lx + fs, ly, lw - fs); ly += fs * 1.6; }
      if (legend === 'right') right -= lw + 8; else left += lw + 8;
    } else {
      const items = legendItems.map(([l, c]) => [String(l), c, measure(font(fs), String(l)) + fs * 2.2]);
      const total = items.reduce((a, b) => a + b[2], 0);
      let lx = Math.max(left, w / 2 - total / 2);
      const ly = legend === 'top' ? top + fs * 0.7 : bottom - fs * 0.7;
      for (const [l, c, iw] of items) { ctx.fillStyle = c; ctx.fillRect(lx, ly - fs * 0.35, fs * 0.7, fs * 0.7); ctx.fillStyle = textC; ctx.textAlign = 'left'; ctx.fillText(l, lx + fs, ly); lx += iw; }
      if (legend === 'top') top += fs * 1.8; else bottom -= fs * 1.8;
    }
  }
  const s0 = series[0] || { values: [] };
  // ---- one number: a ring or a gauge
  if (single) {
    const max = +ch.max || 100;
    const v = Math.max(0, +s0.values[0] || 0);
    const f = Math.min(1, v / max) * ep;
    const c = colorOf(0, s0);
    const cx = (left + right) / 2;
    ctx.lineCap = ch.rounded === false ? 'butt' : 'round';
    if (kind === 'progress') {
      const cy = (top + bottom) / 2, r = Math.max(6, Math.min(right - left, bottom - top) / 2 - 4), lw = r * (ch.hole != null ? 1 - ch.hole : 0.22);
      const rr = r - lw / 2;
      ctx.lineWidth = lw; ctx.strokeStyle = rgba(c, 0.18); ctx.beginPath(); ctx.arc(cx, cy, rr, 0, Math.PI * 2); ctx.stroke();
      if (f > 0) { ctx.strokeStyle = c; ctx.beginPath(); ctx.arc(cx, cy, rr, -Math.PI / 2, -Math.PI / 2 + f * Math.PI * 2); ctx.stroke(); }
      ctx.fillStyle = textC; ctx.textAlign = 'center'; ctx.font = font(Math.max(8, r * 0.42), true);
      ctx.fillText(ch.fmt ? chartNum(v * ep, ch) : Math.round(f / Math.max(0.0001, ep) * 100 * ep) + '%', cx, cy);
      if (labels[0]) { ctx.font = font(Math.max(7, r * 0.14)); ctx.fillStyle = rgba(textC, 0.75); ctx.fillText(String(labels[0]), cx, cy + r * 0.33); }
    } else {
      const r = Math.max(6, Math.min((right - left) / 2 - 4, (bottom - top) / 1.45)), cy = top + r + ((bottom - top) - r * 1.45) / 2 + 2, lw = r * 0.2;
      ctx.lineWidth = lw; ctx.strokeStyle = rgba(c, 0.18); ctx.beginPath(); ctx.arc(cx, cy, r - lw / 2, Math.PI, Math.PI * 2); ctx.stroke();
      if (f > 0) { ctx.strokeStyle = c; ctx.beginPath(); ctx.arc(cx, cy, r - lw / 2, Math.PI, Math.PI + f * Math.PI); ctx.stroke(); }
      const a = Math.PI + f * Math.PI;
      ctx.strokeStyle = textC; ctx.lineWidth = Math.max(2, r * 0.035); ctx.beginPath(); ctx.moveTo(cx, cy); ctx.lineTo(cx + Math.cos(a) * r * 0.62, cy + Math.sin(a) * r * 0.62); ctx.stroke();
      ctx.fillStyle = textC; ctx.beginPath(); ctx.arc(cx, cy, Math.max(3, r * 0.06), 0, Math.PI * 2); ctx.fill();
      ctx.textAlign = 'center'; ctx.font = font(Math.max(8, r * 0.2), true);
      ctx.fillText(chartNum(v * ep, ch), cx, cy + r * 0.2);
      ctx.font = font(Math.max(7, Math.min(fs, r * 0.1))); ctx.fillStyle = rgba(textC, 0.7);
      ctx.fillText(chartNum(0, ch, true), cx - r + lw / 2, cy + r * 0.08); ctx.fillText(chartNum(max, ch, true), cx + r - lw / 2, cy + r * 0.08);
      if (labels[0]) ctx.fillText(String(labels[0]), cx, cy + r * 0.36);
    }
    ctx.lineCap = 'butt';
    return;
  }
  // ---- slices: pie, doughnut, polar area
  if (kind === 'pie' || kind === 'doughnut' || kind === 'polar') {
    const vals = s0.values.map((v) => Math.max(0, +v || 0));
    const total = vals.reduce((a, b) => a + b, 0) || 1;
    const vmax = Math.max(...vals, 1);
    const cx = (left + right) / 2, cy = (top + bottom) / 2, r = Math.max(4, Math.min(right - left, bottom - top) / 2 - 4);
    let a = -Math.PI / 2;
    const sweep = kind === 'polar' ? 1 : ep;
    vals.forEach((v, i) => {
      const da = (kind === 'polar' ? 1 / Math.max(1, vals.length) : v / total) * Math.PI * 2 * sweep;
      const rr = kind === 'polar' ? r * Math.sqrt(v / vmax) * ep : r;
      ctx.beginPath(); ctx.moveTo(cx, cy); ctx.arc(cx, cy, Math.max(0.1, rr), a, a + da); ctx.closePath();
      const c = pointColor(s0, 0, i, true);
      ctx.fillStyle = kind === 'polar' ? rgba(c, 0.85) : c; ctx.fill();
      ctx.strokeStyle = col('@bg', th) || '#fff'; ctx.lineWidth = 1.5; ctx.stroke();
      if (ch.values !== false && da > 0.25 && p >= 1) {
        const m = a + da / 2, tr = kind === 'doughnut' ? r * (0.5 + (ch.hole != null ? ch.hole : 0.55) / 2) : kind === 'polar' ? rr * 0.65 : r * 0.62;
        ctx.fillStyle = luminance(c) > 0.5 ? '#000' : '#fff'; ctx.font = font(fs, true); ctx.textAlign = 'center';
        ctx.fillText(ch.pct ? Math.round(v / total * 100) + '%' : chartNum(v, ch, true), cx + Math.cos(m) * tr, cy + Math.sin(m) * tr);
      }
      a += da;
    });
    if (kind === 'doughnut') {
      ctx.save(); ctx.globalCompositeOperation = 'destination-out'; ctx.beginPath(); ctx.arc(cx, cy, r * (ch.hole != null ? ch.hole : 0.55), 0, Math.PI * 2); ctx.fill(); ctx.restore();
      if (ch.center) { ctx.fillStyle = textC; ctx.textAlign = 'center'; ctx.font = font(Math.max(8, r * 0.22), true); ctx.fillText(String(ch.center), cx, cy); }
    }
    return;
  }
  // ---- a funnel: one bar per stage, narrowing
  if (kind === 'funnel') {
    const vals = s0.values.map((v) => Math.max(0, +v || 0));
    const vmax = Math.max(...vals, 1), n = Math.max(1, vals.length);
    const slot = (bottom - top) / n, cx = (left + right) / 2, full = right - left;
    vals.forEach((v, i) => {
      const bw = full * (v / vmax) * ep, y = top + slot * i;
      const c = pointColor(s0, 0, i, true);
      ctx.fillStyle = c;
      const rr = ch.rounded === false ? 0 : Math.min(6, slot * 0.2);
      const path = new Path2D(); roundRectPath(path, cx - bw / 2, y + slot * 0.06, Math.max(0.5, bw), slot * 0.88, rr); ctx.fill(path);
      if (ch.values !== false && p >= 1) { ctx.fillStyle = luminance(c) > 0.5 ? '#000' : '#fff'; ctx.textAlign = 'center'; ctx.font = font(fs, true); ctx.fillText((labels[i] != null ? labels[i] + '  ' : '') + chartNum(v, ch), cx, y + slot / 2, Math.max(20, full - 8)); }
    });
    return;
  }
  // ---- a radar: a web of the categories, one shape per series
  if (kind === 'radar') {
    const n = Math.max(3, labels.length, ...series.map((s) => s.values.length));
    const cx = (left + right) / 2, cy = (top + bottom) / 2 + fs * 0.3, r = Math.max(6, Math.min(right - left, bottom - top) / 2 - fs * 1.6);
    const vmax = Math.max(...series.flatMap((s) => s.values.map((v) => +v || 0)), 1);
    const step = niceStep(vmax, 4), hi = Math.ceil(vmax / step) * step;
    const ang = (i) => -Math.PI / 2 + i / n * Math.PI * 2;
    ctx.strokeStyle = gridC; ctx.lineWidth = 1;
    for (let v = step; v <= hi + step / 2; v += step) {
      ctx.beginPath();
      for (let i = 0; i <= n; i++) { const rr = r * v / hi; const x = cx + Math.cos(ang(i)) * rr, y = cy + Math.sin(ang(i)) * rr; if (i) ctx.lineTo(x, y); else ctx.moveTo(x, y); }
      ctx.stroke();
    }
    ctx.fillStyle = rgba(textC, 0.85); ctx.font = font(fs);
    for (let i = 0; i < n; i++) {
      ctx.beginPath(); ctx.moveTo(cx, cy); ctx.lineTo(cx + Math.cos(ang(i)) * r, cy + Math.sin(ang(i)) * r); ctx.stroke();
      const lx = cx + Math.cos(ang(i)) * (r + fs * 0.9), ly = cy + Math.sin(ang(i)) * (r + fs * 0.9);
      ctx.textAlign = Math.abs(Math.cos(ang(i))) < 0.2 ? 'center' : Math.cos(ang(i)) > 0 ? 'left' : 'right';
      ctx.fillText(labels[i] != null ? String(labels[i]) : '', lx, ly);
    }
    series.forEach((s, si) => {
      const c = colorOf(si, s);
      ctx.beginPath();
      for (let i = 0; i <= n; i++) { const v = (+s.values[i % n] || 0) * ep; const x = cx + Math.cos(ang(i)) * r * v / hi, y = cy + Math.sin(ang(i)) * r * v / hi; if (i) ctx.lineTo(x, y); else ctx.moveTo(x, y); }
      ctx.fillStyle = rgba(c, 0.25); ctx.fill(); ctx.strokeStyle = c; ctx.lineWidth = 2; ctx.stroke();
    });
    return;
  }
  // ---- along two axes: column, bar, line, area, scatter, combo, waterfall, step
  const n = Math.max(labels.length, ...series.map((s) => s.values.length), 1);
  const percent = ch.stacked === 'percent' && ['column', 'bar', 'area'].includes(kind);
  const stacked = (!!ch.stacked || percent) && ['column', 'bar', 'area'].includes(kind);
  const totals = new Array(n).fill(0);
  if (percent) for (let i = 0; i < n; i++) for (const s of series) totals[i] += Math.abs(+s.values[i] || 0);
  const val = (s, i) => { const v = +s.values[i] || 0; return percent ? (totals[i] ? v / totals[i] * 100 : 0) : v; };
  let lo = 0, hi = 0;
  if (kind === 'waterfall') {
    let run = 0;
    for (let i = 0; i < n; i++) { run += +s0.values[i] || 0; hi = Math.max(hi, run); lo = Math.min(lo, run); }
  } else {
    for (let i = 0; i < n; i++) {
      let pos = 0, neg = 0;
      for (const s of series) {
        const v = val(s, i);
        if (stacked) { if (v >= 0) pos += v; else neg += v; } else { hi = Math.max(hi, v); lo = Math.min(lo, v); }
      }
      if (stacked) { hi = Math.max(hi, pos); lo = Math.min(lo, neg); }
    }
  }
  if (kind === 'scatter') lo = Math.min(lo, ...series.flatMap((s) => s.values.map((v) => +v || 0)));
  if (percent) { hi = 100; lo = Math.min(0, lo); }
  if (hi === lo) hi = lo + 1;
  const step = niceStep(hi - lo, 5);
  hi = Math.ceil(hi / step - 1e-9) * step; lo = Math.floor(lo / step + 1e-9) * step;
  const bar = kind === 'bar';
  const fmtAxis = (v) => (percent ? Math.round(v) + '%' : chartNum(v, ch, true));
  ctx.font = font(fs);
  if (ch.yTitle) {
    ctx.save(); ctx.fillStyle = rgba(textC, 0.8); ctx.font = font(fs, true); ctx.textAlign = 'center';
    if (bar) { ctx.fillText(String(ch.yTitle), (left + right) / 2, bottom - fs * 0.6); bottom -= fs * 1.6; }
    else { ctx.translate(left + fs * 0.6, (top + bottom) / 2); ctx.rotate(-Math.PI / 2); ctx.fillText(String(ch.yTitle), 0, 0); left += fs * 1.6; }
    ctx.restore();
  }
  if (ch.xTitle) {
    ctx.save(); ctx.fillStyle = rgba(textC, 0.8); ctx.font = font(fs, true); ctx.textAlign = 'center';
    if (bar) { ctx.translate(left + fs * 0.6, (top + bottom) / 2); ctx.rotate(-Math.PI / 2); ctx.fillText(String(ch.xTitle), 0, 0); left += fs * 1.6; }
    else { ctx.fillText(String(ch.xTitle), (left + right) / 2, bottom - fs * 0.6); bottom -= fs * 1.6; }
    ctx.restore();
  }
  ctx.font = font(fs);
  const axisW = Math.max(...[lo, hi].map((v) => measure(font(fs), fmtAxis(v)))) + 8;
  const catH = fs * 1.6;
  const px0 = left + (bar ? Math.min((right - left) * 0.3, Math.max(...labels.map((l) => measure(font(fs), String(l))), 10) + 8) : (ch.axes === false ? 4 : axisW));
  const px1 = right, py0 = top + 4, py1 = bottom - (bar ? fs * 1.4 : catH);
  const valToPx = (v) => (bar ? px0 + (v - lo) / (hi - lo) * (px1 - px0) : py1 - (v - lo) / (hi - lo) * (py1 - py0));
  ctx.strokeStyle = gridC; ctx.lineWidth = 1; ctx.fillStyle = rgba(textC, 0.75);
  for (let v = lo; v <= hi + step / 2; v += step) {
    const q = valToPx(v);
    if (ch.grid !== false) { ctx.beginPath(); if (bar) { ctx.moveTo(q, py0); ctx.lineTo(q, py1); } else { ctx.moveTo(px0, q); ctx.lineTo(px1, q); } ctx.stroke(); }
    if (ch.axes !== false) { if (bar) { ctx.textAlign = 'center'; ctx.fillText(fmtAxis(v), q, py1 + fs * 0.8); } else { ctx.textAlign = 'right'; ctx.fillText(fmtAxis(v), px0 - 5, q); } }
  }
  ctx.strokeStyle = rgba(textC, 0.45);
  const zero = valToPx(Math.max(lo, 0));
  ctx.beginPath();
  if (bar) { ctx.moveTo(zero, py0); ctx.lineTo(zero, py1); } else { ctx.moveTo(px0, zero); ctx.lineTo(px1, zero); }
  ctx.stroke();
  const slot = (bar ? py1 - py0 : px1 - px0) / n;
  ctx.fillStyle = rgba(textC, 0.85);
  for (let i = 0; i < n; i++) {
    const l = labels[i] != null ? String(labels[i]) : '';
    if (bar) { ctx.textAlign = 'right'; ctx.fillText(l, px0 - 5, py0 + slot * (i + 0.5), Math.max(10, px0 - left - 6)); } else { ctx.textAlign = 'center'; ctx.fillText(l, px0 + slot * (i + 0.5), py1 + catH / 2, slot - 2); }
  }
  const rect = (x, y, ww, hh, c, round) => {
    ctx.fillStyle = c;
    if (!round || ww < 2 || hh < 2) { ctx.fillRect(x, y, ww, hh); return; }
    const pth = new Path2D(); roundRectPath(pth, x, y, ww, hh, Math.min(round, ww / 2, hh / 2)); ctx.fill(pth);
  };
  const round = ch.rounded ? Math.max(2, Math.min(10, slot * 0.12)) : 0;
  // waterfall: each step starts where the last ended; ups and downs in two colours, the total in a third
  if (kind === 'waterfall') {
    let run = 0;
    const up = col(ch.upC, th) || (pal ? pal[2] : '#3f8f5a'), down = col(ch.downC, th) || (pal ? pal[0] : '#c9452f');
    for (let i = 0; i < n; i++) {
      const v = (+s0.values[i] || 0) * ep;
      const isTotal = ch.totals && ch.totals.includes(i);
      const a = isTotal ? 0 : run, b = isTotal ? run : run + v;
      const p0 = valToPx(a), p1 = valToPx(b);
      const off = px0 + slot * i + slot * 0.15;
      rect(off, Math.min(p0, p1), slot * 0.7, Math.max(0.5, Math.abs(p1 - p0)), isTotal ? colorOf(0, s0) : v >= 0 ? up : down, round);
      if (ch.values !== false && p >= 1) { ctx.fillStyle = textC; ctx.font = font(fs * 0.9); ctx.textAlign = 'center'; ctx.fillText(chartNum(isTotal ? run : v, ch, true), off + slot * 0.35, Math.min(p0, p1) - fs * 0.6); }
      if (!isTotal) run += v;
    }
    return;
  }
  const lineKinds = ['line', 'area', 'scatter', 'step'];
  const colSeries = kind === 'combo' ? series.slice(0, 1) : lineKinds.includes(kind) ? [] : series;
  const lineSeries = kind === 'combo' ? series.slice(1) : lineKinds.includes(kind) ? series : [];
  // columns and bars
  if (colSeries.length) {
    const groups = stacked ? 1 : Math.max(1, colSeries.length);
    const gap = slot * (ch.gap != null ? ch.gap : 0.2) / 2 * 2, bw = (slot - gap) / groups;
    const pos = new Array(n).fill(0), neg = new Array(n).fill(0);
    colSeries.forEach((s, si) => {
      for (let i = 0; i < n; i++) {
        const v = val(s, i) * ep;
        let a = 0, b = v;
        if (stacked) { if (v >= 0) { a = pos[i]; b = pos[i] + v; pos[i] = b; } else { a = neg[i]; b = neg[i] + v; neg[i] = b; } }
        const p0 = valToPx(Math.max(lo, Math.min(hi, a))), p1 = valToPx(Math.max(lo, Math.min(hi, b)));
        const off = (bar ? py0 : px0) + slot * i + gap / 2 + (stacked ? 0 : bw * si);
        const c = pointColor(s, si, i, false);
        if (bar) rect(Math.min(p0, p1), off, Math.abs(p1 - p0), bw * 0.92, c, round);
        else rect(off, Math.min(p0, p1), bw * 0.92, Math.abs(p1 - p0), c, round);
        if (ch.values && p >= 1) {
          const raw = +s.values[i] || 0;
          const txt = percent ? Math.round(val(s, i)) + '%' : chartNum(raw, ch, true);
          ctx.font = font(fs * 0.9);
          if (stacked) { ctx.fillStyle = luminance(c) > 0.5 ? '#000' : '#fff'; ctx.textAlign = 'center'; if (bar) ctx.fillText(txt, (p0 + p1) / 2, off + bw * 0.46); else ctx.fillText(txt, off + bw * 0.46, (p0 + p1) / 2); }
          else { ctx.fillStyle = textC; if (bar) { ctx.textAlign = 'left'; ctx.fillText(txt, Math.max(p0, p1) + 3, off + bw * 0.46); } else { ctx.textAlign = 'center'; ctx.fillText(txt, off + bw * 0.46, Math.min(p0, p1) - fs * 0.6); } }
        }
      }
    });
  }
  // lines, areas, dots: drawn from left to right as the chart builds
  if (lineSeries.length) {
    const base = new Array(n).fill(0);
    ctx.save();
    if (p < 1) { ctx.beginPath(); ctx.rect(px0 - 6, 0, (px1 - px0 + 12) * ep + 6, h); ctx.clip(); }
    lineSeries.forEach((s, k) => {
      const si = kind === 'combo' ? k + 1 : k;
      const c = colorOf(si, s);
      const pts = [];
      for (let i = 0; i < n; i++) pts.push([px0 + slot * (i + 0.5), valToPx(val(s, i) + (stacked ? base[i] : 0))]);
      const trace = (path) => {
        if (kind === 'step') { pts.forEach(([x, y], i) => { if (!i) path.moveTo(x - slot / 2, y); else path.lineTo(x - slot / 2, y); path.lineTo(x + slot / 2, y); }); return; }
        if (ch.smooth && pts.length > 2) {
          path.moveTo(pts[0][0], pts[0][1]);
          for (let i = 0; i < pts.length - 1; i++) {
            const p0 = pts[Math.max(0, i - 1)], p1 = pts[i], p2 = pts[i + 1], p3 = pts[Math.min(pts.length - 1, i + 2)];
            path.bezierCurveTo(p1[0] + (p2[0] - p0[0]) / 6, p1[1] + (p2[1] - p0[1]) / 6, p2[0] - (p3[0] - p1[0]) / 6, p2[1] - (p3[1] - p1[1]) / 6, p2[0], p2[1]);
          }
          return;
        }
        pts.forEach(([x, y], i) => (i ? path.lineTo(x, y) : path.moveTo(x, y)));
      };
      if (kind === 'area') {
        const a = new Path2D(); trace(a);
        for (let i = n - 1; i >= 0; i--) a.lineTo(pts[i][0], valToPx(stacked ? base[i] : Math.max(lo, 0)));
        a.closePath();
        ctx.fillStyle = rgba(c, 0.5); ctx.fill(a);
      }
      if (kind !== 'scatter') { const l = new Path2D(); trace(l); ctx.strokeStyle = c; ctx.lineWidth = ch.lw || 2.5; ctx.lineJoin = 'round'; ctx.lineCap = 'round'; ctx.stroke(l); }
      if (kind === 'scatter' || (ch.markers !== false && kind !== 'area' && kind !== 'step')) for (const [x, y] of pts) { ctx.beginPath(); ctx.arc(x, y, kind === 'scatter' ? 4.5 : 3.2, 0, Math.PI * 2); ctx.fillStyle = c; ctx.fill(); }
      if (ch.values && p >= 1) { ctx.fillStyle = textC; ctx.textAlign = 'center'; ctx.font = font(fs * 0.9); pts.forEach(([x, y], i) => ctx.fillText(chartNum(+s.values[i] || 0, ch, true), x, y - fs * 0.8)); }
      if (stacked) for (let i = 0; i < n; i++) base[i] += val(s, i);
    });
    ctx.restore();
  }
}

// ---- one object ---------------------------------------------------------------------------------
// env: { th, img(hash), editing (object id whose text is being written), hints, anim: Map id -> state }
// state: { hide, a (opacity), dx, dy, sc, rot, clip: { kind: wipe|split|circle, p, dir } }
function drawObject(ctx, o, env) {
  const th = env.th;
  const an = env.anim && env.anim.get(o.id);
  if (an && an.hide) return;
  if (o.hidden) return;
  if (o.ph === 'pic' && !env.hints && deltaEmpty(o.text)) return;      // an empty picture box shows only while editing
  ctx.save();
  const alpha = (o.op != null ? o.op : 1) * (an && an.a != null ? an.a : 1);
  ctx.globalAlpha = alpha;
  ctx._baseAlpha = alpha;
  if (o.type === 'line') {
    if (an) {
      const bx = Math.min(o.x, o.x + o.w), by = Math.min(o.y, o.y + o.h);
      const cx = bx + Math.abs(o.w) / 2, cy = by + Math.abs(o.h) / 2;
      ctx.translate(cx + (an.dx || 0), cy + (an.dy || 0));
      if (an.rot) ctx.rotate(an.rot * Math.PI / 180);
      if (an.sc != null) ctx.scale(an.sc, an.sc);
      ctx.translate(-cx, -cy);
      if (an.clip) clipFor(ctx, an.clip, bx, by, Math.abs(o.w), Math.abs(o.h));
    }
    if (o.shadow) shadowOn(ctx, o.shadow, env);
    drawLineObj(ctx, o, th);
    ctx.restore();
    return;
  }
  const w = o.w, h = o.h;
  ctx.translate(o.x + w / 2 + (an && an.dx || 0), o.y + h / 2 + (an && an.dy || 0));
  const rot = (o.rot || 0) + (an && an.rot || 0);
  if (rot) ctx.rotate(rot * Math.PI / 180);
  if (an && an.sc != null) ctx.scale(an.sc, an.sc);
  if (an && an.sx != null) ctx.scale(an.sx, 1);
  ctx.translate(-w / 2, -h / 2);
  if (an && an.clip) clipFor(ctx, an.clip, 0, 0, w, h);
  if (an && an.blur > 0.05 && canFilter) ctx.filter = 'blur(' + (an.blur * (env.px || 1)).toFixed(2) + 'px)';
  // the box's content flips; its text doesn't
  const flip = () => {
    if (o.flipH || o.flipV) { ctx.translate(o.flipH ? w : 0, o.flipV ? h : 0); ctx.scale(o.flipH ? -1 : 1, o.flipV ? -1 : 1); }
  };
  if (o.type === 'image') {
    ctx.save();
    flip();
    const img = env.img ? env.img(o.src) : null;
    const clip = o.mask ? shapeDef(o.mask).path(w, h, o) : o.rad ? (() => { const p = new Path2D(); roundRectPath(p, 0, 0, w, h, o.rad * Math.min(w, h)); return p; })() : null;
    if (o.shadow) {
      ctx.save(); shadowOn(ctx, o.shadow, env); ctx.fillStyle = '#fff';
      if (clip) ctx.fill(clip); else ctx.fillRect(0, 0, w, h);
      ctx.restore();
    }
    if (clip) ctx.clip(clip);
    if (img) drawPicture(ctx, filtered(img, o.fx, o.src), o, w, h, o.crop);
    else pictureMissing(ctx, w, h);
    ctx.restore();
    if (o.line && !o.line.none) strokeWith(ctx, o.line, th, clip || rectPath(w, h), env);
  } else if (o.type === 'ink') {
    flip();
    if (o.shadow) shadowOn(ctx, o.shadow, env);
    drawInk(ctx, o, th);
  } else if (o.type === 'table') {
    if (o.shadow) { ctx.save(); shadowOn(ctx, o.shadow, env); ctx.fillStyle = col('@bg', th); ctx.fillRect(0, 0, w, h); ctx.restore(); }
    drawTable(ctx, o, th, env);
  } else if (o.type === 'chart') {
    if (o.fill && o.fill.t !== 'none') { ctx.fillStyle = fillStyle(ctx, o.fill, th, w, h, env) || 'transparent'; ctx.fillRect(0, 0, w, h); }
    drawChart(ctx, o, th, an && an.chart != null ? an.chart : null);
    if (o.line && !o.line.none) strokeWith(ctx, o.line, th, rectPath(w, h), env);
  } else {
    // a shape (a text box is a shape with no fill and no line)
    const def = shapeDef(o.shape);
    ctx.save();
    flip();
    const path = def.path(w, h, o);
    const fs = def.open ? null : fillStyle(ctx, o.fill, th, w, h, env);
    const pictureFill = o.fill && o.fill.t === 'img' && !def.open ? (env.img ? env.img(o.fill.src) : null) : null;
    if (o.shadow && (fs || pictureFill || (o.line && !o.line.none))) {
      ctx.save(); shadowOn(ctx, o.shadow, env);
      ctx.fillStyle = fs || '#ffffff';
      if (fs || pictureFill) ctx.fill(path, def.evenodd ? 'evenodd' : 'nonzero'); else { ctx.strokeStyle = '#000'; strokeWith(ctx, o.line, th, path, env); }
      ctx.restore();
    }
    if (fs) { ctx.fillStyle = fs; ctx.fill(path, def.evenodd ? 'evenodd' : 'nonzero'); }
    if (pictureFill) { ctx.save(); ctx.clip(path, def.evenodd ? 'evenodd' : 'nonzero'); drawCover(ctx, pictureFill, w, h, o.fill.fit || 'cover'); ctx.restore(); }
    if (def.faces && (fs || pictureFill)) {
      for (const [p, k] of def.faces(w, h, o)) { ctx.fillStyle = k > 0 ? 'rgba(255,255,255,' + k + ')' : 'rgba(0,0,0,' + (-k) + ')'; ctx.fill(p); }
    }
    const line = o.line || null;
    if (line && !line.none) {
      strokeWith(ctx, line, th, path, env);
      if (def.lines) strokeWith(ctx, line, th, def.lines(w, h, o), env);
      if (def.faces) for (const [p] of def.faces(w, h, o)) strokeWith(ctx, line, th, p, env);
    } else if (def.open && !line) strokeWith(ctx, { c: '@text', w: 2 }, th, path, env);
    ctx.restore();
    if (o.text && env.editing !== o.id) {
      const place = textPlace(o, th);
      const empty = deltaEmpty(o.text);
      if (place && (!empty || (env.hints && o.ph))) {
        if (o.text && !empty) ctx.save();
        if (o.fit !== 'grow' && !o.tb && !env.noClip) { /* text may spill out of a shape, like PowerPoint */ }
        drawTextLayout(ctx, place, th, empty ? { hint: hintFor(o) } : { fx: o.tfx, reveal: an && an.text, px: env.px || 1 });
        if (o.text && !empty) ctx.restore();
      }
    }
  }
  ctx.restore();
}
function hintFor(o) {
  return { title: 'Click to add a title', ctrTitle: 'Click to add a title', sub: 'Click to add a subtitle', body: 'Click to add text', pic: 'Click to add a picture' }[o.ph] || 'Click to add text';
}
function rectPath(w, h) { const p = new Path2D(); p.rect(0, 0, w, h); return p; }
function shadowOn(ctx, s, env) {
  const k = env.px || 1;
  const sh = typeof s === 'object' ? s : {};
  ctx.shadowColor = rgba(col(sh.c || '#000000', env.th) || '#000000', sh.a != null ? sh.a : 0.35);
  ctx.shadowBlur = (sh.b != null ? sh.b : 8) * k;
  ctx.shadowOffsetX = (sh.x != null ? sh.x : 3) * k;
  ctx.shadowOffsetY = (sh.y != null ? sh.y : 4) * k;
}
function clipFor(ctx, c, x, y, w, h) {
  const p = Math.max(0, Math.min(1, c.p));
  ctx.beginPath();
  if (c.kind === 'wipe') {
    const d = c.dir || 'left';
    if (d === 'left') ctx.rect(x, y - 1e4, w * p, h + 2e4);
    else if (d === 'right') ctx.rect(x + w * (1 - p), y - 1e4, w * p, h + 2e4);
    else if (d === 'up') ctx.rect(x - 1e4, y + h * (1 - p), w + 2e4, h * p);
    else ctx.rect(x - 1e4, y, w + 2e4, h * p);
  } else if (c.kind === 'split') {
    if (c.dir === 'h') ctx.rect(x - 1e4, y + h / 2 * (1 - p), w + 2e4, h * p);
    else ctx.rect(x + w / 2 * (1 - p), y - 1e4, w * p, h + 2e4);
  } else if (c.kind === 'circle') {
    ctx.arc(x + w / 2, y + h / 2, Math.hypot(w, h) / 2 * p + 0.01, 0, Math.PI * 2);
  } else if (c.kind === 'wheel') {
    ctx.moveTo(x + w / 2, y + h / 2); ctx.arc(x + w / 2, y + h / 2, Math.hypot(w, h), -Math.PI / 2, -Math.PI / 2 + Math.PI * 2 * p + 0.001); ctx.closePath();
  } else ctx.rect(x - 1e4, y - 1e4, w + 2e4, h + 2e4);
  ctx.clip();
}

// ---- a whole slide -----------------------------------------------------------------------------
function drawBackground(ctx, bg, th, W, H, env) {
  const fill = bg || th.bg;
  ctx.save();
  if (fill.t === 'img') {
    ctx.fillStyle = col(fill.c || '@bg', th) || '#ffffff';
    ctx.fillRect(0, 0, W, H);
    const img = env.img ? env.img(fill.src) : null;
    if (img) { if (fill.op != null) ctx.globalAlpha = fill.op; drawCover(ctx, filtered(img, fill.fx, fill.src), W, H, fill.fit || 'cover'); }
  } else {
    ctx.fillStyle = fillStyle(ctx, fill.t ? fill : { t: 'solid', c: '#ffffff' }, th, W, H, env) || '#ffffff';
    ctx.fillRect(0, 0, W, H);
  }
  ctx.restore();
}
function drawDecor(ctx, th, W, H, slide, env) {
  if (!th.decor || (slide && slide.noDecor)) return;
  for (const d of th.decor) {
    if (d.only === 'title' && slide && slide.layout !== 'title') continue;
    drawObject(ctx, { id: '', type: 'shape', shape: d.s, x: d.x * W, y: d.y * H, w: d.w * W, h: d.h * H, op: d.op, fill: d.c === 'none' ? { t: 'none' } : { t: 'solid', c: d.c }, line: d.ln ? { c: d.ln, w: d.lw || 1 } : null }, env);
  }
}
// env also: W, H, index (0-based), count, footer: { text, num, date, skipTitle }
function drawSlide(ctx, slide, env) {
  const { th, W, H } = env;
  drawBackground(ctx, slide.bg, th, W, H, env);
  drawDecor(ctx, th, W, H, slide, env);
  for (const o of slide.objs) drawObject(ctx, o, env);
  const f = env.footer;
  if (f && (f.text || f.num || f.date) && !(f.skipTitle && slide.layout === 'title')) {
    ctx.save();
    ctx.font = '400 12px ' + fontCss(th.bf);
    ctx.fillStyle = rgba(col('@text', th), 0.7);
    ctx.textBaseline = 'middle';
    const y = H - 22;
    if (f.date) { ctx.textAlign = 'left'; ctx.fillText(f.dateText || new Date().toLocaleDateString(), 36, y); }
    if (f.text) { ctx.textAlign = 'center'; ctx.fillText(f.text, W / 2, y, W * 0.5); }
    if (f.num) { ctx.textAlign = 'right'; ctx.fillText(String((env.index || 0) + 1), W - 36, y); }
    ctx.restore();
  }
}

// a canvas of a slide at a given width (thumbnails, exports, transitions)
function slideCanvas(slide, env, width, canvas) {
  const k = width / env.W;
  const c = canvas || document.createElement('canvas');
  c.width = Math.max(1, Math.round(env.W * k));
  c.height = Math.max(1, Math.round(env.H * k));
  const ctx = c.getContext('2d');
  ctx.setTransform(k, 0, 0, k, 0, 0);
  drawSlide(ctx, slide, Object.assign({}, env, { px: k }));
  return c;
}

// ---- where things are ---------------------------------------------------------------------------
// the four corners of an object's box on the slide (rotation included)
function objCorners(o) {
  if (o.type === 'line') {
    const x0 = Math.min(o.x, o.x + o.w), y0 = Math.min(o.y, o.y + o.h), x1 = Math.max(o.x, o.x + o.w), y1 = Math.max(o.y, o.y + o.h);
    return [[x0, y0], [x1, y0], [x1, y1], [x0, y1]];
  }
  const cx = o.x + o.w / 2, cy = o.y + o.h / 2, a = (o.rot || 0) * Math.PI / 180, c = Math.cos(a), s = Math.sin(a);
  return [[-1, -1], [1, -1], [1, 1], [-1, 1]].map(([sx, sy]) => [cx + sx * o.w / 2 * c - sy * o.h / 2 * s, cy + sx * o.w / 2 * s + sy * o.h / 2 * c]);
}
function objBounds(o) {
  const pts = objCorners(o);
  const xs = pts.map((p) => p[0]), ys = pts.map((p) => p[1]);
  return { x: Math.min(...xs), y: Math.min(...ys), x2: Math.max(...xs), y2: Math.max(...ys) };
}
// a point on the slide -> the object's own (unrotated) box
function toLocal(o, x, y) {
  const cx = o.x + o.w / 2, cy = o.y + o.h / 2, a = -(o.rot || 0) * Math.PI / 180;
  const dx = x - cx, dy = y - cy;
  return [dx * Math.cos(a) - dy * Math.sin(a) + o.w / 2, dx * Math.sin(a) + dy * Math.cos(a) + o.h / 2];
}
function distToSegment(px, py, ax, ay, bx, by) {
  const dx = bx - ax, dy = by - ay, l2 = dx * dx + dy * dy;
  const t = l2 ? Math.max(0, Math.min(1, ((px - ax) * dx + (py - ay) * dy) / l2)) : 0;
  return Math.hypot(px - ax - t * dx, py - ay - t * dy);
}
// is (x, y) on the object? tol: how near counts (points)
function hitObject(o, x, y, tol, th) {
  if (o.type === 'line') {
    const lp = linePoints(o);
    const pts = lp.kind === 'curve' ? bezierPoints(lp.pts, 16) : lp.pts;
    for (let i = 1; i < pts.length; i++) if (distToSegment(x, y, pts[i - 1][0], pts[i - 1][1], pts[i][0], pts[i][1]) <= tol + ((o.line && o.line.w) || 2) / 2) return true;
    return false;
  }
  const [lx, ly] = toLocal(o, x, y);
  if (lx < -tol || ly < -tol || lx > o.w + tol || ly > o.h + tol) return false;
  if (o.type === 'ink') {
    const ink = o.ink || {};
    const kx = o.w / (ink.ow || o.w || 1), ky = o.h / (ink.oh || o.h || 1);
    for (const s of ink.s || []) {
      const p = s.p || [];
      const r = tol + (s.w || 2) * 0.7;
      if (p.length === 3 && Math.hypot(lx - p[0] * kx, ly - p[1] * ky) <= r) return true;
      for (let i = 3; i < p.length; i += 3) if (distToSegment(lx, ly, p[i - 3] * kx, p[i - 2] * ky, p[i] * kx, p[i + 1] * ky) <= r) return true;
    }
    return false;
  }
  return true;
}
function bezierPoints(p, n) {
  const out = [];
  for (let i = 0; i <= n; i++) {
    const t = i / n, u = 1 - t;
    out.push([u * u * u * p[0][0] + 3 * u * u * t * p[1][0] + 3 * u * t * t * p[2][0] + t * t * t * p[3][0], u * u * u * p[0][1] + 3 * u * u * t * p[1][1] + 3 * u * t * t * p[2][1] + t * t * t * p[3][1]]);
  }
  return out;
}

// ---- animations ---------------------------------------------------------------------------------
// an object's look t (0..1) into an effect. kind: in | out | em | loop (loop: over and over while the page shows)
const EFFECTS = {
  in: [['appear', 'Appear'], ['fade', 'Fade in'], ['fly', 'Fly in'], ['float', 'Float in'], ['rise', 'Rise'], ['pan', 'Pan'], ['drift', 'Drift'], ['zoom', 'Zoom in'], ['grow', 'Grow'], ['pop', 'Pop'],
    ['breathe', 'Breathe'], ['blur', 'Blur in'], ['wipe', 'Wipe'], ['split', 'Split'], ['circle', 'Circle'], ['wheel', 'Wheel'], ['spin', 'Spin in'], ['bounce', 'Bounce in'], ['swivel', 'Swivel'],
    ['flip', 'Flip'], ['drop', 'Drop'], ['tumble', 'Tumble'], ['stomp', 'Stomp'], ['neon', 'Neon flicker'], ['elastic', 'Elastic'], ['skate', 'Skate'],
    ['typewriter', 'Typewriter (text)'], ['ascend', 'Ascend lines (text)'], ['baseline', 'Baseline (text)'], ['words', 'Word by word (text)'], ['letters', 'Drop words (text)'], ['build', 'Build (charts)']],
  em: [['pulse', 'Pulse'], ['spin', 'Spin'], ['teeter', 'Teeter'], ['grow', 'Grow and stay'], ['shrink', 'Shrink and stay'], ['blink', 'Blink'], ['wave', 'Wave'], ['jump', 'Jump'],
    ['shake', 'Shake'], ['heartbeat', 'Heartbeat'], ['rubber', 'Rubber band'], ['tada', 'Tada'], ['flash', 'Flash'], ['flip', 'Flip'], ['transparent', 'See-through']],
  out: [['disappear', 'Disappear'], ['fade', 'Fade out'], ['fly', 'Fly out'], ['float', 'Float out'], ['rise', 'Rise out'], ['pan', 'Pan out'], ['drift', 'Drift out'], ['zoom', 'Zoom out'], ['shrink', 'Shrink'],
    ['pop', 'Pop out'], ['blur', 'Blur out'], ['wipe', 'Wipe out'], ['split', 'Split out'], ['circle', 'Circle out'], ['spin', 'Spin out'], ['flip', 'Flip out'], ['drop', 'Drop out'], ['tumble', 'Tumble out'],
    ['typewriter', 'Untype (text)'], ['ascend', 'Lines out (text)']],
  loop: [['pulse', 'Pulse'], ['wiggle', 'Wiggle'], ['float', 'Float'], ['rotate', 'Rotate'], ['heartbeat', 'Heartbeat'], ['shake', 'Shake'], ['flicker', 'Flicker'], ['blink', 'Blink'],
    ['swing', 'Swing'], ['bounce', 'Bounce'], ['breathe', 'Breathe'], ['glow', 'Fade in and out']],
};
const easeOut = (t) => 1 - Math.pow(1 - t, 3);
const easeInOut = (t) => (t < 0.5 ? 4 * t * t * t : 1 - Math.pow(-2 * t + 2, 3) / 2);
const backOut = (t) => 1 + 2.70158 * Math.pow(t - 1, 3) + 1.70158 * Math.pow(t - 1, 2);
const elasticOut = (t) => (t <= 0 ? 0 : t >= 1 ? 1 : Math.pow(2, -10 * t) * Math.sin((t * 10 - 0.75) * (2 * Math.PI) / 3) + 1);
function bounceOut(t) {
  const n = 7.5625, d = 2.75;
  if (t < 1 / d) return n * t * t;
  if (t < 2 / d) return n * (t -= 1.5 / d) * t + 0.75;
  if (t < 2.5 / d) return n * (t -= 2.25 / d) * t + 0.9375;
  return n * (t -= 2.625 / d) * t + 0.984375;
}
// how far off the slide "fly" starts: dir left|right|top|bottom (where it comes from)
function flyOffset(o, dir, W, H) {
  const b = objBounds(o);
  if (dir === 'left') return [-(b.x2 + 10), 0];
  if (dir === 'right') return [W - b.x + 10, 0];
  if (dir === 'top') return [0, -(b.y2 + 10)];
  return [0, H - b.y + 10];
}
// a direction as a unit step: where an effect comes from
function dirVec(dir, def) {
  return { left: [-1, 0], right: [1, 0], top: [0, -1], up: [0, -1], bottom: [0, 1], down: [0, 1] }[dir || def] || [0, 1];
}
const isTextObj = (o) => o && o.text && o.type !== 'table' && o.type !== 'image' && !deltaEmpty(o.text);
// a page-long effect at `sec` seconds into it (period: an.dur seconds)
function loopState(an, o, sec) {
  const per = Math.max(0.2, an.dur || 1.2);
  const ph = ((sec % per) + per) % per / per;
  const k = an.amt != null ? an.amt : 1;
  const s = {};
  switch (an.fx) {
    case 'pulse': s.sc = 1 + 0.06 * k * Math.sin(ph * Math.PI * 2); break;
    case 'wiggle': s.rot = 4 * k * Math.sin(ph * Math.PI * 2); break;
    case 'float': s.dy = -8 * k * Math.sin(ph * Math.PI * 2); break;
    case 'rotate': s.rot = 360 * ph * (an.dir === 'ccw' ? -1 : 1); break;
    case 'heartbeat': { const b = ph < 0.15 ? Math.sin(ph / 0.15 * Math.PI) : ph > 0.25 && ph < 0.4 ? Math.sin((ph - 0.25) / 0.15 * Math.PI) * 0.7 : 0; s.sc = 1 + 0.1 * k * b; break; }
    case 'shake': s.dx = 5 * k * Math.sin(ph * Math.PI * 8) * (ph < 0.5 ? 1 : 0); break;
    case 'flicker': { const r = Math.sin(Math.floor(sec * 18) * 12.9898) * 43758.5453; s.a = Math.abs(r % 1) < 0.12 * k ? 0.35 : 1; break; }
    case 'blink': s.a = ph < 0.5 ? 1 : 0.15; break;
    case 'swing': s.rot = 10 * k * Math.sin(ph * Math.PI * 2); break;
    case 'bounce': s.dy = -16 * k * Math.abs(Math.sin(ph * Math.PI)); break;
    case 'breathe': s.sc = 1 + 0.04 * k * (1 - Math.cos(ph * Math.PI * 2)) / 2; s.a = 0.85 + 0.15 * (1 + Math.cos(ph * Math.PI * 2)) / 2; break;
    case 'glow': s.a = 0.35 + 0.65 * (1 + Math.cos(ph * Math.PI * 2)) / 2; break;
  }
  return s;
}
// the state of an object part-way through an effect (t: 0..1), and what stays after
function effectState(an, o, t, W, H) {
  const fx = an.fx, k = an.kind;
  const s = {};
  if (k === 'loop') return loopState(an, o, t * Math.max(0.2, an.dur || 1.2));
  if (k === 'em') {
    if (fx === 'pulse') s.sc = 1 + 0.12 * Math.sin(t * Math.PI);
    else if (fx === 'spin') s.rot = 360 * easeInOut(t) * (an.dir === 'ccw' ? -1 : 1);
    else if (fx === 'teeter') s.rot = 8 * Math.sin(t * Math.PI * 4) * (1 - t);
    else if (fx === 'grow') s.sc = 1 + 0.5 * easeOut(t);
    else if (fx === 'shrink') s.sc = 1 - 0.4 * easeOut(t);
    else if (fx === 'blink') s.a = Math.round(t * 6) % 2 ? 0.15 : 1;
    else if (fx === 'wave') s.dy = -12 * Math.sin(t * Math.PI * 2) * (1 - t);
    else if (fx === 'jump') s.dy = -40 * Math.sin(t * Math.PI);
    else if (fx === 'shake') s.dx = 10 * Math.sin(t * Math.PI * 10) * (1 - t);
    else if (fx === 'heartbeat') s.sc = 1 + 0.15 * Math.abs(Math.sin(t * Math.PI * 2)) * (1 - t * 0.5);
    else if (fx === 'rubber') { const q = Math.sin(t * Math.PI * 3) * (1 - t); s.sx = 1 + 0.25 * q; s.sc = 1 - 0.1 * q; }
    else if (fx === 'tada') { s.sc = 1 + 0.1 * Math.sin(t * Math.PI); s.rot = t > 0.15 && t < 0.85 ? 4 * Math.sin(t * Math.PI * 8) : 0; }
    else if (fx === 'flash') s.a = 0.5 + 0.5 * Math.cos(t * Math.PI * 4);
    else if (fx === 'flip') s.sx = Math.cos(t * Math.PI * 2) || 0.001;
    else if (fx === 'transparent') s.a = 1 - 0.6 * easeOut(t);
    return s;
  }
  const p = k === 'in' ? t : 1 - t;     // how much of it is there
  const e = easeOut(p);
  const [vx, vy] = dirVec(an.dir, fx === 'pan' || fx === 'drift' || fx === 'skate' ? 'left' : 'bottom');
  switch (fx) {
    case 'appear': case 'disappear': if (p < 1) s.hide = k === 'in' ? t < 1 : t > 0; break;
    case 'fade': s.a = e; break;
    case 'fly': { const [dx, dy] = flyOffset(o, an.dir || 'bottom', W, H); const q = k === 'in' ? easeOut(t) : 1 - easeOut(1 - p); s.dx = dx * (1 - q); s.dy = dy * (1 - q); break; }
    case 'float': s.a = e; s.dy = (an.dir === 'down' ? -1 : 1) * 40 * (1 - e); break;
    case 'rise': s.a = Math.min(1, p * 2); s.dy = vy * 0 + 50 * (1 - e) * (an.dir === 'top' ? -1 : 1); break;
    case 'pan': s.a = Math.min(1, p * 2); s.dx = vx * 120 * (1 - e); s.dy = vy * 120 * (1 - e) * (vx ? 0 : 1); break;
    case 'drift': s.a = e; s.dx = vx * 30 * (1 - easeInOut(p)); s.dy = vy * 30 * (1 - easeInOut(p)) * (vx ? 0 : 1); break;
    case 'skate': { const q = backOut(p); s.a = Math.min(1, p * 3); s.dx = vx * 160 * (1 - q); s.dy = vy * 160 * (1 - q) * (vx ? 0 : 1); break; }
    case 'zoom': s.a = e; s.sc = 0.3 + 0.7 * e; break;
    case 'grow': s.sc = Math.max(0.001, e); break;
    case 'shrink': s.sc = Math.max(0.001, e); break;
    case 'pop': s.a = Math.min(1, p * 3); s.sc = Math.max(0.001, k === 'in' ? backOut(p) : e); break;
    case 'elastic': s.a = Math.min(1, p * 4); s.sc = Math.max(0.001, elasticOut(p)); break;
    case 'breathe': s.a = easeInOut(p); s.sc = 0.85 + 0.15 * easeInOut(p); break;
    case 'blur': s.a = e; s.blur = (1 - e) * 16; break;
    case 'wipe': s.clip = { kind: 'wipe', p: e, dir: an.dir || 'left' }; break;
    case 'split': s.clip = { kind: 'split', p: e, dir: an.dir === 'h' ? 'h' : 'v' }; break;
    case 'circle': s.clip = { kind: 'circle', p: e }; break;
    case 'wheel': s.clip = { kind: 'wheel', p: e }; break;
    case 'spin': s.a = e; s.sc = Math.max(0.001, e); s.rot = (1 - e) * -360; break;
    case 'bounce': { const q = k === 'in' ? bounceOut(t) : 1 - easeOut(t); s.dy = -(H * 0.6) * (1 - q); if (k === 'out') s.a = q; break; }
    case 'swivel': s.sx = Math.max(0.001, Math.abs(Math.cos((1 - e) * Math.PI * 2.5))); s.a = e; break;
    case 'flip': s.sx = Math.max(0.001, Math.sin(e * Math.PI / 2)); s.a = Math.min(1, p * 3); break;
    case 'drop': s.a = e; s.dy = -60 * (1 - e); s.sc = 1 + 0.4 * (1 - e); break;
    case 'tumble': s.a = e; s.rot = (1 - e) * -120; s.sc = Math.max(0.001, 0.4 + 0.6 * e); s.dx = -80 * (1 - e); s.dy = 40 * (1 - e); break;
    case 'stomp': {
      s.a = Math.min(1, p * 5);
      if (k === 'in') { s.sc = p < 0.55 ? 2.4 - 1.4 * Math.pow(p / 0.55, 2) : 1; if (p >= 0.55 && p < 1) s.dy = 4 * Math.sin((p - 0.55) / 0.45 * Math.PI * 4) * (1 - p) * 3; }
      else s.sc = 1 + 1.4 * (1 - e);
      break;
    }
    case 'neon': { const r = Math.sin(Math.floor(p * 14) * 12.9898) * 43758.5453; s.a = p >= 0.75 ? 1 : Math.abs(r % 1) < p ? 1 : 0.08; break; }
    case 'typewriter': if (isTextObj(o)) s.text = { mode: 'type', p }; else s.clip = { kind: 'wipe', p, dir: 'left' }; break;
    case 'ascend': if (isTextObj(o)) s.text = { mode: 'lines', p }; else { s.a = e; s.dy = 30 * (1 - e); } break;
    case 'baseline': if (isTextObj(o)) s.text = { mode: 'baseline', p }; else s.clip = { kind: 'wipe', p: e, dir: 'bottom' }; break;
    case 'words': if (isTextObj(o)) s.text = { mode: 'words', p }; else s.a = e; break;
    case 'letters': if (isTextObj(o)) s.text = { mode: 'letters', p }; else { s.a = e; s.dy = -30 * (1 - e); } break;
    case 'build': if (o.type === 'chart') s.chart = p; else { s.a = e; s.sc = Math.max(0.001, e); } break;
    default: s.a = e;
  }
  // a chart builds itself while it comes in, whatever the effect
  if (o.type === 'chart' && k === 'in' && an.build !== false && s.chart == null) s.chart = Math.min(1, p * 1.4);
  return s;
}
// the steps of a slide: what each click does. anims: [{ id, obj, kind, fx, dir, trig: click|with|after, dur, delay }]
function animSteps(anims, objIds) {
  const steps = [];
  let cur = null, prevStart = 0, prevEnd = 0;
  for (const a of (anims || []).filter((x) => objIds.has(x.obj) && x.kind !== 'loop')) {
    const instant = (a.kind === 'in' && a.fx === 'appear') || (a.kind === 'out' && a.fx === 'disappear');
    const dur = instant ? 0.001 : Math.max(0.05, a.dur || 0.5);
    const delay = Math.max(0, a.delay || 0);
    const trig = a.trig || 'click';
    let start;
    if (trig === 'click' || !cur) {
      // a click starts a step; "with" or "after" at the very start runs by itself when the slide opens
      cur = { auto: trig !== 'click', items: [], len: 0 };
      steps.push(cur);
      start = delay;
    } else if (trig === 'with') start = prevStart + delay;
    else start = prevEnd + delay;
    const item = { a, start, end: start + dur };
    cur.items.push(item);
    prevStart = start;
    prevEnd = item.end;
    cur.len = Math.max(cur.len, item.end);
  }
  return steps;
}
// merge two looks of one object: moves add up, sizes and see-through multiply
function stateMerge(a, b) {
  if (!a || a.hide) return Object.assign({}, b);
  if (b.hide) return { hide: true };
  const s = Object.assign({}, a);
  for (const k of ['dx', 'dy', 'rot', 'blur']) if (b[k] != null) s[k] = (s[k] || 0) + b[k];
  for (const k of ['a', 'sc', 'sx']) if (b[k] != null) s[k] = (s[k] != null ? s[k] : 1) * b[k];
  for (const k of ['clip', 'text', 'chart']) if (b[k] != null) s[k] = b[k];
  return s;
}
// the look of every animated object after `done` steps, plus step `cur` at time `time` (seconds); `clock`: seconds the slide has shown (for loops)
function animState(steps, objs, done, cur, time, W, H, anims, clock) {
  const map = new Map();
  const byId = new Map(objs.map((o) => [o.id, o]));
  // before anything: objects that come in are hidden
  const firstKind = new Map();
  for (const st of steps) for (const it of st.items) if (!firstKind.has(it.a.obj)) firstKind.set(it.a.obj, it.a.kind);
  for (const [id, kind] of firstKind) if (kind === 'in') map.set(id, { hide: true });
  const apply = (it, t) => {
    const o = byId.get(it.a.obj);
    if (!o) return;
    const st = effectState(it.a, o, t, W, H);
    if (it.a.kind === 'em') {
      const keep = t >= 1 ? (it.a.fx === 'grow' || it.a.fx === 'shrink' || it.a.fx === 'transparent' ? st : {}) : st;
      map.set(o.id, Object.assign({}, map.get(o.id) && !map.get(o.id).hide ? map.get(o.id) : {}, keep));
    } else if (it.a.kind === 'out' && t >= 1) map.set(o.id, { hide: true });
    else if (it.a.kind === 'in' && t >= 1) map.delete(o.id);
    else map.set(o.id, st);
  };
  for (let i = 0; i < steps.length && i < done; i++) for (const it of steps[i].items) apply(it, 1);
  if (cur != null && steps[cur]) {
    for (const it of steps[cur].items) {
      if (time < it.start) continue;
      apply(it, Math.min(1, (time - it.start) / Math.max(0.001, it.end - it.start)));
    }
  }
  if (anims && clock != null) for (const a of anims) {
    if (a.kind !== 'loop' || !byId.has(a.obj)) continue;
    const cur2 = map.get(a.obj);
    if (cur2 && cur2.hide) continue;
    map.set(a.obj, stateMerge(cur2, loopState(a, byId.get(a.obj), clock - (a.delay || 0))));
  }
  return map;
}
// ---- the timeline of a design page: every effect has a start (seconds from the page's start) and a length
// anims: [{ obj, kind: in|out|em|loop, fx, dir, start, dur, end (loops: when they stop) }]; page: seconds the page lasts
function timelineState(anims, objs, t, W, H) {
  const map = new Map();
  const byId = new Map(objs.map((o) => [o.id, o]));
  const list = (anims || []).filter((a) => byId.has(a.obj)).slice().sort((a, b) => (a.start || 0) - (b.start || 0));
  // an object whose first effect brings it in is hidden until then
  const first = new Map();
  for (const a of list) if (a.kind !== 'loop' && !first.has(a.obj)) first.set(a.obj, a);
  for (const [id, a] of first) if (a.kind === 'in' && t < (a.start || 0)) map.set(id, { hide: true });
  for (const a of list) {
    const o = byId.get(a.obj);
    const st0 = a.start || 0;
    if (t < st0) continue;
    const cur = map.get(a.obj);
    if (cur && cur.hide && !(a.kind === 'in')) continue;
    if (a.kind === 'loop') {
      if (a.end != null && t > a.end) continue;
      map.set(a.obj, stateMerge(cur, loopState(a, o, t - st0)));
      continue;
    }
    const instant = (a.kind === 'in' && a.fx === 'appear') || (a.kind === 'out' && a.fx === 'disappear');
    const dur = instant ? 0.001 : Math.max(0.05, a.dur || 0.6);
    const p = Math.min(1, (t - st0) / dur);
    if (a.kind === 'in') { if (p < 1) map.set(a.obj, effectState(a, o, p, W, H)); else map.delete(a.obj); }
    else if (a.kind === 'out') { if (p >= 1) map.set(a.obj, { hide: true }); else map.set(a.obj, stateMerge(cur, effectState(a, o, p, W, H))); }
    else {
      const st = effectState(a, o, p, W, H);
      const keep = p >= 1 ? (a.fx === 'grow' || a.fx === 'shrink' || a.fx === 'transparent' ? st : {}) : st;
      map.set(a.obj, stateMerge(cur, keep));
    }
  }
  return map;
}
// how long a page's own animations run (seconds), loops not counted
function timelineLength(anims) {
  let n = 0;
  for (const a of anims || []) if (a.kind !== 'loop') n = Math.max(n, (a.start || 0) + Math.max(0.05, a.dur || 0.6));
  return n;
}
// a whole-page animation like a design tool's: every object gets the effect, one after another
// order: objects top to bottom, left to right. returns new anims (without ids)
const PAGE_PRESETS = [['none', 'None'], ['fade', 'Fade'], ['rise', 'Rise'], ['pan', 'Pan'], ['pop', 'Pop'], ['breathe', 'Breathe'], ['drift', 'Drift'], ['tumble', 'Tumble'], ['stomp', 'Stomp'],
  ['blur', 'Blur'], ['neon', 'Neon'], ['typewriter', 'Typewriter'], ['ascend', 'Ascend'], ['baseline', 'Baseline'], ['words', 'Word by word'], ['elastic', 'Elastic'], ['skate', 'Skate'], ['flip', 'Flip'], ['wipe', 'Wipe'], ['zoom', 'Zoom']];
function pagePreset(fx, objs, opt) {
  opt = opt || {};
  const order = objs.filter((o) => !o.hidden && !o.locked).map((o) => ({ o, b: objBounds(o) })).sort((a, b) => (a.b.y - b.b.y) || (a.b.x - b.b.x));
  const out = [];
  const stagger = opt.stagger != null ? opt.stagger : 0.15;
  const dur = opt.dur || (fx === 'typewriter' ? 1.4 : fx === 'breathe' ? 1.2 : 0.7);
  order.forEach(({ o }, i) => {
    let f = fx;
    if (['typewriter', 'ascend', 'baseline', 'words'].includes(fx) && !isTextObj(o)) f = 'fade';
    out.push({ obj: o.id, kind: 'in', fx: f, dir: opt.dir || null, start: (opt.at || 0) + i * stagger, dur, preset: true });
    if (opt.out) out.push({ obj: o.id, kind: 'out', fx: f === 'typewriter' ? 'fade' : f, dir: opt.dir || null, start: Math.max(0, opt.out - dur * 0.8), dur: dur * 0.8, preset: true });
  });
  return out;
}

// ---- transitions between slides -----------------------------------------------------------------
const TRANSITIONS = [
  ['none', 'None'], ['fade', 'Fade'], ['fadeBlack', 'Fade through black'], ['push', 'Push'], ['wipe', 'Wipe'], ['cover', 'Cover'], ['uncover', 'Uncover'],
  ['split', 'Split'], ['zoom', 'Zoom'], ['circle', 'Circle'], ['clock', 'Clock'], ['blinds', 'Blinds'], ['flip', 'Flip'], ['dissolve', 'Dissolve'], ['slide', 'Slide in'],
];
// draw a moment of a transition (p: 0..1) from canvas a to canvas b on ctx (W x H device pixels)
function drawTransition(ctx, kind, dir, a, b, p, W, H) {
  const e = easeInOut(Math.max(0, Math.min(1, p)));
  const d = dir || 'left';
  const vec = { left: [-1, 0], right: [1, 0], up: [0, -1], down: [0, 1] }[d] || [-1, 0];
  ctx.save();
  ctx.fillStyle = '#000'; ctx.fillRect(0, 0, W, H);
  switch (kind) {
    case 'fade': ctx.drawImage(a, 0, 0, W, H); ctx.globalAlpha = e; ctx.drawImage(b, 0, 0, W, H); break;
    case 'fadeBlack': if (e < 0.5) { ctx.globalAlpha = 1 - e * 2; ctx.drawImage(a, 0, 0, W, H); } else { ctx.globalAlpha = e * 2 - 1; ctx.drawImage(b, 0, 0, W, H); } break;
    case 'push': ctx.drawImage(a, vec[0] * W * e, vec[1] * H * e, W, H); ctx.drawImage(b, vec[0] * W * (e - 1), vec[1] * H * (e - 1), W, H); break;
    case 'cover': case 'slide': ctx.drawImage(a, 0, 0, W, H); ctx.drawImage(b, -vec[0] * W * (1 - e), -vec[1] * H * (1 - e), W, H); break;
    case 'uncover': ctx.drawImage(b, 0, 0, W, H); ctx.drawImage(a, vec[0] * W * e, vec[1] * H * e, W, H); break;
    case 'wipe': {
      ctx.drawImage(a, 0, 0, W, H); ctx.beginPath();
      if (d === 'left') ctx.rect(W * (1 - e), 0, W * e, H); else if (d === 'right') ctx.rect(0, 0, W * e, H); else if (d === 'up') ctx.rect(0, H * (1 - e), W, H * e); else ctx.rect(0, 0, W, H * e);
      ctx.clip(); ctx.drawImage(b, 0, 0, W, H); break;
    }
    case 'split': ctx.drawImage(a, 0, 0, W, H); ctx.beginPath(); if (d === 'up' || d === 'down') ctx.rect(0, H / 2 * (1 - e), W, H * e); else ctx.rect(W / 2 * (1 - e), 0, W * e, H); ctx.clip(); ctx.drawImage(b, 0, 0, W, H); break;
    case 'zoom': ctx.drawImage(a, 0, 0, W, H); ctx.globalAlpha = e; { const s = 0.6 + 0.4 * e; ctx.drawImage(b, W * (1 - s) / 2, H * (1 - s) / 2, W * s, H * s); } break;
    case 'circle': ctx.drawImage(a, 0, 0, W, H); ctx.beginPath(); ctx.arc(W / 2, H / 2, Math.hypot(W, H) / 2 * e + 0.5, 0, Math.PI * 2); ctx.clip(); ctx.drawImage(b, 0, 0, W, H); break;
    case 'clock': ctx.drawImage(a, 0, 0, W, H); ctx.beginPath(); ctx.moveTo(W / 2, H / 2); ctx.arc(W / 2, H / 2, Math.hypot(W, H), -Math.PI / 2, -Math.PI / 2 + Math.PI * 2 * e + 0.0001); ctx.closePath(); ctx.clip(); ctx.drawImage(b, 0, 0, W, H); break;
    case 'blinds': { ctx.drawImage(a, 0, 0, W, H); ctx.beginPath(); const n = 8; for (let i = 0; i < n; i++) ctx.rect(0, i * H / n, W, H / n * e); ctx.clip(); ctx.drawImage(b, 0, 0, W, H); break; }
    case 'flip': { const half = e < 0.5; const s = Math.abs(Math.cos(e * Math.PI)); ctx.drawImage(half ? a : b, W * (1 - s) / 2, 0, W * s, H); break; }
    case 'dissolve': {
      ctx.drawImage(a, 0, 0, W, H); ctx.beginPath(); const n = 24, m = Math.round(n * H / W) || 1;
      for (let i = 0; i < n; i++) for (let j = 0; j < m; j++) { const r = (Math.sin(i * 12.9898 + j * 78.233) * 43758.5453) % 1; if (Math.abs(r) < e) ctx.rect(i * W / n, j * H / m, W / n + 1, H / m + 1); }
      ctx.clip(); ctx.drawImage(b, 0, 0, W, H); break;
    }
    default: ctx.drawImage(b, 0, 0, W, H);
  }
  ctx.restore();
}
