'use strict';
// Pi Notes: tables, and Word, Excel, CSV and text files in and out. Loaded before app.js; everything here
// runs only when called, and uses app.js's helpers (W, H, el, button, uid, newPage, setRuns, textHeight...).

// ---- zip (Word and Excel files are zip files) -----------------------------------------------------

async function unzipFile(buf) {
  const u8 = new Uint8Array(buf), dv = new DataView(u8.buffer, u8.byteOffset, u8.byteLength);
  let end = -1;
  for (let i = u8.length - 22; i >= Math.max(0, u8.length - 65557); i--) if (dv.getUint32(i, true) === 0x06054b50) { end = i; break; }
  if (end < 0) throw new Error('it isn’t a Word or Excel file');
  const count = dv.getUint16(end + 10, true);
  let p = dv.getUint32(end + 16, true);
  const entries = new Map(), dec = new TextDecoder();
  for (let k = 0; k < count && p + 46 <= u8.length; k++) {
    if (dv.getUint32(p, true) !== 0x02014b50) break;
    const method = dv.getUint16(p + 10, true), csize = dv.getUint32(p + 20, true), usize = dv.getUint32(p + 24, true);
    const nl = dv.getUint16(p + 28, true), xl = dv.getUint16(p + 30, true), cl = dv.getUint16(p + 32, true), at = dv.getUint32(p + 42, true);
    entries.set(dec.decode(u8.subarray(p + 46, p + 46 + nl)), { method, csize, usize, at });
    p += 46 + nl + xl + cl;
  }
  const read = async (name) => {
    const en = entries.get(name);
    if (!en) return null;
    if (en.usize > 300e6) throw new Error('a part of it is too big');
    const start = en.at + 30 + dv.getUint16(en.at + 26, true) + dv.getUint16(en.at + 28, true);
    const data = u8.subarray(start, start + en.csize);
    if (en.method === 0) return data;
    if (en.method !== 8) throw new Error('it is packed in a way Pi Notes can’t open');
    if (typeof DecompressionStream === 'undefined') throw new Error('this browser can’t unpack it (an iPadOS update helps)');
    const out = new Blob([data]).stream().pipeThrough(new DecompressionStream('deflate-raw'));
    return new Uint8Array(await new Response(out).arrayBuffer());
  };
  const text = async (name) => { const d = await read(name); return d ? new TextDecoder().decode(d) : null; };
  return { names: [...entries.keys()], read, text };
}
const parseXml = (s) => new DOMParser().parseFromString(s || '<x/>', 'application/xml');
const byTag = (node, name) => (node ? [...node.getElementsByTagNameNS('*', name)] : []);
const kid = (node, name) => (node ? [...node.children].find((c) => c.localName === name) : null);
const kids = (node, name) => (node ? [...node.children].filter((c) => c.localName === name) : []);
const attr = (node, name) => {
  if (!node) return null;
  for (const a of node.attributes) if (a.localName === name) return a.value;
  return null;
};
function relsOf(text, base) {      // Id -> path inside the zip
  const m = new Map();
  for (const r of byTag(parseXml(text), 'Relationship')) {
    let t = r.getAttribute('Target') || '';
    if (r.getAttribute('TargetMode') === 'External') continue;
    t = t.startsWith('/') ? t.slice(1) : base + t;
    const parts = [];
    for (const seg of t.split('/')) { if (seg === '..') parts.pop(); else if (seg !== '.') parts.push(seg); }
    m.set(r.getAttribute('Id'), parts.join('/'));
  }
  return m;
}
const mimeOf = (name) => ({ png: 'image/png', jpg: 'image/jpeg', jpeg: 'image/jpeg', gif: 'image/gif', webp: 'image/webp', bmp: 'image/bmp', svg: 'image/svg+xml', tif: 'image/tiff', tiff: 'image/tiff' })[(name.split('.').pop() || '').toLowerCase()] || '';

// ---- tables: kept with the page's pictures ({ id, x, y, w, h, tb }), so the lasso moves, resizes, copies
// and deletes them like pictures, and undo works the same. tb: { rows: [[text]], cols: [fractions of w],
// s (text size), f (font), c (text colour), head (first row is a header), hf (header fill), bc (lines),
// al ('auto': numbers right | 'left' | 'center' | 'right'), zebra (stripes) }

const isTable = (im) => !!(im && im.tb);
const TABLE_INK = '#111111', TABLE_LINES = '#8a8170', TABLE_HEAD = '#e9e2d2';
function makeTable(x, y, w, rows, opts) {
  const n = Math.max(1, ...rows.map((r) => r.length));
  const tb = Object.assign({ rows: rows.map((r) => Array.from({ length: n }, (_, i) => (r[i] == null ? '' : String(r[i])))), cols: null, s: 18, f: 'sans', c: TABLE_INK, head: true, hf: TABLE_HEAD, bc: TABLE_LINES, al: 'auto', zebra: false }, opts || {});
  if (!tb.cols || tb.cols.length !== n) tb.cols = autoCols(tb, w);
  const im = { id: uid(), x, y, w, h: 0, tb };
  im.h = tableLayout(im).h;
  return im;
}
const isNumberText = (v) => /^\s*[-+(]?[$€£¥]?\s*\d[\d\s.,']*%?\)?\s*$/.test(v) && /\d/.test(v);
function tableFont(tb, bold, scale) { return (bold ? '700 ' : '400 ') + (tb.s * scale) + 'px ' + (FONTS[tb.f] || FONTS.sans).css; }
// columns as wide as their words need (within reason), as fractions of the table
function autoCols(tb, w) {
  const n = Math.max(1, ...tb.rows.map((r) => r.length));
  const need = new Array(n).fill(30);
  tb.rows.slice(0, 200).forEach((row, r) => {
    measureCtx.font = tableFont(tb, tb.head && r === 0, 1);
    row.forEach((v, c) => {
      const longest = String(v).split('\n').reduce((a, line) => Math.max(a, measureCtx.measureText(line).width), 0);
      need[c] = Math.max(need[c], Math.min(w * 0.6, longest + tb.s));
    });
  });
  const sum = need.reduce((a, b) => a + b, 0);
  return need.map((x) => x / sum);
}
function normCols(cols, n) {
  let c = (cols || []).slice(0, n);
  while (c.length < n) c.push(1 / n);
  const sum = c.reduce((a, b) => a + Math.max(0.02, b), 0);
  return c.map((x) => Math.max(0.02, x) / sum);
}
// a cell's lines, wrapped to its width
function wrapCell(text, font, width) {
  measureCtx.font = font;
  const out = [];
  for (const para of String(text).split('\n')) {
    let line = '';
    for (const word of para.split(' ')) {
      let w = word;
      while (measureCtx.measureText(w).width > width && w.length > 1) {
        let k = w.length - 1;
        while (k > 1 && measureCtx.measureText(w.slice(0, k)).width > width) k--;
        if (line) { out.push(line); line = ''; }
        out.push(w.slice(0, k)); w = w.slice(k);
      }
      const test = line ? line + ' ' + w : w;
      if (line && measureCtx.measureText(test).width > width) { out.push(line); line = w; } else line = test;
    }
    out.push(line);
  }
  return out;
}
const tableCache = new WeakMap();
function tableLayout(im) {
  const tb = im.tb, key = JSON.stringify(tb) + '|' + im.w;
  const hit = tableCache.get(im);
  if (hit && hit.key === key) { im.h = hit.L.h; return hit.L; }
  const n = Math.max(1, ...tb.rows.map((r) => r.length));
  const pad = Math.max(3, tb.s * 0.4), lh = tb.s * 1.3;
  const colW = normCols(tb.cols, n).map((f) => f * im.w), colX = [];
  let x = 0;
  for (const w of colW) { colX.push(x); x += w; }
  const cells = [], rowY = [], rowH = [];
  let y = 0;
  tb.rows.forEach((row, r) => {
    const font = tableFont(tb, tb.head && r === 0, 1);
    const lines = [];
    let most = 1;
    for (let c = 0; c < n; c++) { const L = wrapCell(row[c] == null ? '' : row[c], font, Math.max(4, colW[c] - 2 * pad)); lines.push(L); most = Math.max(most, L.length); }
    cells.push(lines); rowY.push(y); rowH.push(most * lh + 2 * pad); y += most * lh + 2 * pad;
  });
  const L = { n, pad, lh, colX, colW, rowY, rowH, cells, h: Math.max(y, lh + 2 * pad) };
  tableCache.set(im, { key, L });
  im.h = L.h;
  return L;
}
function drawTable(ctx, im, scale, dark) {
  const tb = im.tb, L = tableLayout(im), sc = scale;
  ctx.save();
  ctx.translate(im.x * sc, im.y * sc);
  const W2 = im.w * sc;
  if (tb.zebra) { ctx.fillStyle = dark ? 'rgba(255,255,255,0.06)' : 'rgba(0,0,0,0.045)'; L.rowY.forEach((y, r) => { if (r % 2 === (tb.head ? 0 : 1) && !(tb.head && r === 0)) ctx.fillRect(0, y * sc, W2, L.rowH[r] * sc); }); }
  if (tb.head && tb.rows.length) { ctx.fillStyle = tb.hf || TABLE_HEAD; ctx.fillRect(0, 0, W2, L.rowH[0] * sc); }
  // lines
  ctx.strokeStyle = inkColor(tb.bc || TABLE_LINES, dark);
  ctx.lineWidth = Math.max(1, 1.2 * sc);
  ctx.beginPath();
  ctx.rect(0, 0, W2, L.h * sc);
  for (let r = 1; r < L.rowY.length; r++) { ctx.moveTo(0, L.rowY[r] * sc); ctx.lineTo(W2, L.rowY[r] * sc); }
  for (let c = 1; c < L.n; c++) { ctx.moveTo(L.colX[c] * sc, 0); ctx.lineTo(L.colX[c] * sc, L.h * sc); }
  ctx.stroke();
  if (tb.head && tb.rows.length > 1) { ctx.lineWidth = Math.max(1.5, 2.2 * sc); ctx.beginPath(); ctx.moveTo(0, L.rowY[1] * sc); ctx.lineTo(W2, L.rowY[1] * sc); ctx.stroke(); }
  // words
  ctx.textBaseline = 'top';
  const ink = inkColor(tb.c || TABLE_INK, dark);
  L.cells.forEach((row, r) => {
    const head = tb.head && r === 0;
    ctx.font = tableFont(tb, head, sc);
    ctx.fillStyle = head ? inkColor(tb.c || TABLE_INK, false) : ink;
    row.forEach((lines, c) => {
      const raw = String(tb.rows[r][c] == null ? '' : tb.rows[r][c]);
      const al = tb.al === 'auto' || !tb.al ? (!head && isNumberText(raw) ? 'right' : 'left') : tb.al;
      lines.forEach((line, i) => {
        const lw = ctx.measureText(line).width;
        const x0 = L.colX[c] * sc + L.pad * sc;
        const x = al === 'right' ? (L.colX[c] + L.colW[c] - L.pad) * sc - lw : al === 'center' ? (L.colX[c] + L.colW[c] / 2) * sc - lw / 2 : x0;
        ctx.fillText(line, x, (L.rowY[r] + L.pad + i * L.lh + (L.lh - tb.s * 1.15) / 2 + tb.s * 0.15) * sc);
      });
    });
  });
  ctx.restore();
}
function tableAt(pv, x, y) {
  return (pv.page.images || []).slice().reverse().find((im) => im.tb && x >= im.x && x <= im.x + im.w && y >= im.y && y <= im.y + tableLayout(im).h);
}
function cellAt(im, x, y) {
  const L = tableLayout(im);
  let r = L.rowY.length - 1, c = L.n - 1;
  for (let i = 0; i < L.rowY.length; i++) if (y - im.y < L.rowY[i] + L.rowH[i]) { r = i; break; }
  for (let i = 0; i < L.n; i++) if (x - im.x < L.colX[i] + L.colW[i]) { c = i; break; }
  return [Math.max(0, r), Math.max(0, c)];
}

// ---- writing in a table: a box over the cell; Tab and Enter go on to the next one

let tableEdit = null;      // { pv, im (the copy being changed), orig, snap, r, c, ta }
function startCell(pv, im, r, c) {
  if (tableEdit && tableEdit.im !== im) finishTable();
  if (!tableEdit) {
    const snap = snapshot({ kind: 'page', idx: pageIdx(pv.page) });
    const copy = JSON.parse(JSON.stringify(im));
    pv.page.images = pv.page.images.map((x) => (x === im ? copy : x));
    tableEdit = { pv, im: copy, orig: im, snap, r, c, ta: null };
    panelOpen = true;          // the table's menu (rows, columns) starts open; Text or × hides it
    im = copy;
  }
  const te = tableEdit;
  if (te.ta) { clearTimeout(tableFrame); tableFrame = 0; tableLayout(im); paintPage(pv); }     // the cell left behind, drawn
  te.r = Math.max(0, Math.min(r, im.tb.rows.length - 1));
  te.c = Math.max(0, Math.min(c, tableLayout(im).n - 1));
  if (!te.ta) {
    const ta = el('textarea', { class: 'cellEdit', rows: 1, spellcheck: 'true', 'aria-label': 'Cell' });
    ta.addEventListener('input', () => { if (!tableEdit) return; tableEdit.im.tb.rows[tableEdit.r][tableEdit.c] = ta.value; tableChanged(); if (window.kb) kb.changed(); });
    ta.addEventListener('keydown', (e) => {
      const t = tableEdit;
      if (!t) return;
      const rows = t.im.tb.rows, n = tableLayout(t.im).n;
      if (e.key === 'Escape') { e.preventDefault(); finishTable(); }
      else if (e.key === 'Tab') {
        e.preventDefault();
        let { r, c } = t;
        if (e.shiftKey) { c--; if (c < 0) { c = n - 1; r = Math.max(0, r - 1); } }
        else { c++; if (c >= n) { c = 0; r++; if (r >= rows.length) { rows.push(new Array(n).fill('')); tableChanged(true); } } }
        moveCell(r, c);
      } else if (e.key === 'Enter' && !e.shiftKey && !e.altKey) {
        e.preventDefault();
        let r = t.r + 1;
        if (r >= rows.length) { rows.push(new Array(n).fill('')); tableChanged(true); }
        moveCell(r, t.c);
      }
    });
    ta.addEventListener('focus', () => { if (tableEdit && tableEdit.away) { panelOpen = false; writerBack(false); buildToolbar(); } });
    te.ta = ta;
    pv.div.append(ta);
  }
  placeCell();
  if (window.kb) kb.prep(te.ta);
  te.ta.focus();          // in the tap: the iPad opens the keyboard
  try { te.ta.setSelectionRange(te.ta.value.length, te.ta.value.length); } catch (e) { /* */ }
  buildToolbar();
  if (window.kb) kb.open();
}
function moveCell(r, c) { if (tableEdit) startCell(tableEdit.pv, tableEdit.im, r, c); }
function placeCell() {
  const { pv, im, r, c, ta } = tableEdit;
  const L = tableLayout(im), k = pv.div.clientWidth / W, tb = im.tb;
  ta.value = String(tb.rows[r][c] == null ? '' : tb.rows[r][c]);
  Object.assign(ta.style, {
    left: (im.x + L.colX[c]) * k + 'px', top: (im.y + L.rowY[r]) * k + 'px', width: L.colW[c] * k + 'px', minHeight: L.rowH[r] * k + 'px',
    font: tableFont(tb, tb.head && r === 0, k), lineHeight: L.lh * k + 'px', padding: L.pad * k + 'px',
    textAlign: tb.al === 'auto' || !tb.al ? 'left' : tb.al, color: tb.c || TABLE_INK,
  });
  ta.style.height = 'auto';
  ta.style.height = Math.max(L.rowH[r] * k, ta.scrollHeight) + 'px';
}
let tableFrame = 0;
function tableChanged(now) {
  if (!tableEdit) return;
  const go = () => { tableFrame = 0; if (!tableEdit) return; tableLayout(tableEdit.im); paintPage(tableEdit.pv); const v = tableEdit.ta.value, s0 = tableEdit.ta.selectionStart; placeCell(); if (tableEdit.ta.value === v) try { tableEdit.ta.setSelectionRange(s0, s0); } catch (e) { /* */ } };
  if (now) { go(); return; }
  if (!tableFrame) tableFrame = setTimeout(go, 120);
}
function finishTable() {
  if (!tableEdit) return;
  const { pv, im, orig, snap, ta } = tableEdit;
  tableEdit = null;
  clearTimeout(tableFrame); tableFrame = 0;
  ta.remove();
  if (window.kb) kb.close(ta.value);
  if (JSON.stringify(im) !== JSON.stringify(orig)) { pushSnap(snap); tableLayout(im); changed(); }
  else pv.page.images = pv.page.images.map((x) => (x === im ? orig : x));
  paintPage(pv);
  if (current) buildToolbar();
}
// what the table's menu does to it
function tableAct(kind, v) {
  const t = tableEdit;
  if (!t) return;
  const tb = t.im.tb, rows = tb.rows, n = tableLayout(t.im).n;
  let { r, c } = t;
  const cols = normCols(tb.cols, n);
  switch (kind) {
    case 'rowAbove': rows.splice(r, 0, new Array(n).fill('')); break;
    case 'rowBelow': rows.splice(r + 1, 0, new Array(n).fill('')); r++; break;
    case 'delRow': if (rows.length > 1) { rows.splice(r, 1); r = Math.min(r, rows.length - 1); } break;
    case 'colLeft': case 'colRight': {
      const at = kind === 'colLeft' ? c : c + 1;
      for (const row of rows) { while (row.length < n) row.push(''); row.splice(at, 0, ''); }
      cols.splice(at, 0, 1 / (n + 1));
      tb.cols = normCols(cols, n + 1);
      c = at;
      break;
    }
    case 'delCol':
      if (n > 1) { for (const row of rows) row.splice(c, 1); cols.splice(c, 1); tb.cols = normCols(cols, n - 1); c = Math.min(c, n - 2); }
      break;
    case 'wider': case 'narrower': {
      const d = kind === 'wider' ? 0.04 : -0.04;
      cols[c] = Math.max(0.03, cols[c] + d);
      tb.cols = normCols(cols, n);
      break;
    }
    case 'even': tb.cols = new Array(n).fill(1 / n); break;
    case 'fit': tb.cols = autoCols(tb, t.im.w); break;
    case 'head': tb.head = !tb.head; break;
    case 'zebra': tb.zebra = !tb.zebra; break;
    case 'al': tb.al = v; break;
    case 's': tb.s = Math.max(8, Math.min(60, v)); break;
    case 'f': tb.f = v; break;
    case 'c': tb.c = v; break;
    case 'bc': tb.bc = v; break;
    case 'hf': tb.hf = v || 'rgba(0,0,0,0)'; break;
    case 'sortUp': case 'sortDown': {
      const head = tb.head ? rows.slice(0, 1) : [], body = tb.head ? rows.slice(1) : rows.slice();
      const num = body.every((row) => !String(row[c] || '').trim() || isNumberText(String(row[c])));
      const key = (row) => (num ? parseFloat(String(row[c] || '').replace(/[^\d.-]/g, '')) || 0 : String(row[c] || '').toLowerCase());
      body.sort((a, b) => (key(a) < key(b) ? -1 : key(a) > key(b) ? 1 : 0) * (kind === 'sortUp' ? 1 : -1));
      tb.rows = head.concat(body);
      break;
    }
    case 'total': {
      const body = tb.head ? rows.slice(1) : rows;
      const tot = new Array(n).fill('');
      for (let k = 0; k < n; k++) {
        const nums = body.map((row) => String(row[k] || '').trim()).filter((x) => x && isNumberText(x)).map((x) => parseFloat(x.replace(/[^\d.-]/g, '')));
        if (nums.length) tot[k] = String(Math.round(nums.reduce((a, b) => a + b, 0) * 1e6) / 1e6);
      }
      if (!tot[0]) tot[0] = 'Total';
      rows.push(tot); r = rows.length - 1;
      break;
    }
    case 'csv': shareOrDownload([new File([tableCsv(tb)], 'Table.csv', { type: 'text/csv' })], 'Table', false); return;
    case 'xlsx': exportXlsx([{ name: 'Table', tb }], (current && current.title) || 'Table'); return;
    case 'delete': {
      const { pv, im, snap } = t;
      tableEdit = null; t.ta.remove();
      pv.page.images = pv.page.images.filter((x) => x !== im);
      pushSnap(snap); changed(); paintPage(pv); buildToolbar();
      return;
    }
    default: break;
  }
  t.r = r; t.c = c;
  tableChanged(true);
  startCell(t.pv, t.im, r, c);
}
async function insertTableDialog() {
  commitText();
  const rows = el('input', { type: 'number', min: 1, max: 60, value: 4, 'aria-label': 'Rows' });
  const cols = el('input', { type: 'number', min: 1, max: 12, value: 3, 'aria-label': 'Columns' });
  let head = true;
  const ok = await modal('Table', (b, close) => b.append(
    el('div', { class: 'row' }, el('label', {}, 'Rows', rows), el('label', {}, 'Columns', cols)),
    el('label', { class: 'switch' }, el('input', { type: 'checkbox', checked: true, onchange: (e) => { head = e.target.checked; } }), 'The first row is a header'),
    el('p', { class: 'small' }, 'Tap a cell with the Text tool to write in it; Tab and Return go to the next one. Its menu adds rows and columns, sorts, adds totals and exports to Excel.'),
    buttonsRow(button('Cancel', () => close(null)), button('Insert', () => close('ok'), 'primary'))));
  if (ok !== 'ok') return;
  const nr = Math.max(1, Math.min(60, parseInt(rows.value, 10) || 4)), nc = Math.max(1, Math.min(12, parseInt(cols.value, 10) || 3));
  placeNewTable(Array.from({ length: nr }, () => new Array(nc).fill('')), { head, cols: new Array(nc).fill(1 / nc) });
}
function placeNewTable(rows, opts) {
  const here = visibleIndex(), pv = pageViews[here];
  const r = pv.div.getBoundingClientRect(), box = $('pages').getBoundingClientRect();
  let y = Math.max(40, Math.min(ph(pv.page) - 200, ((box.top + box.height / 4) - r.top) / r.height * ph(pv.page)));
  const im = makeTable(60, y, W - 120, rows, opts);
  // below what is already there (text, pictures, tables, writing), if it fits on the page
  const taken = pv.page.texts.map((t) => [t.y - padOf(t), t.y + textHeight(t) + padOf(t)])
    .concat(pv.page.images.map((x) => [x.y, x.y + (x.tb ? tableLayout(x).h : x.h)]))
    .concat(pv.page.strokes.filter((st) => st.b).map((st) => [st.b[1], st.b[3]]));
  for (let i = 0; i < 200; i++) {
    const hit = taken.find(([a, b]) => a < y + im.h + 10 && b > y - 10);
    if (!hit) break;
    y = hit[1] + 24;
  }
  if (y + im.h <= ph(pv.page) - 20) im.y = y;
  pushUndo({ kind: 'page', idx: here });
  pv.page.images.push(im);
  changed(); paintPage(pv);
  if (prefs.tool !== 'text') chooseTool('text');
  toast('Tap a cell to write in it');
  return im;
}
async function insertTableFile() {
  const files = await pickFiles('.xlsx,.xlsm,.csv,.tsv,text/csv,application/vnd.openxmlformats-officedocument.spreadsheetml.sheet', false);
  if (!files.length) return;
  try {
    const sheets = await sheetsFromFile(files[0]);
    const s = sheets.find((x) => x.rows.length) || sheets[0];
    if (!s || !s.rows.length) { toast('There is nothing in it'); return; }
    if (s.rows.length > 40) { toast('A big table: it goes on pages of its own'); await addPagesFromSheets(sheets); return; }
    placeNewTable(s.rows, { head: true });
  } catch (e) { toast('Couldn’t read it: ' + e.message, 6000); }
}
async function addPagesFromSheets(sheets) {
  const pages = pagesFromBlocks(sheetBlocks(sheets));
  if (!pages.length) return;
  const here = visibleIndex();
  pushUndo({ kind: 'pages' });
  current.pages.splice(here + 1, 0, ...pages);
  changed(); buildPages();
  pageViews[here + 1].div.scrollIntoView({ block: 'start' });
}

// ---- Excel and CSV in ---------------------------------------------------------------------------

// [{ name, rows: [[text]] }]
async function sheetsFromFile(file) {
  if (/\.(csv|tsv|txt)$/i.test(file.name) || /csv|tab-separated|text\/plain/.test(file.type)) return [{ name: file.name.replace(/\.[^.]+$/, ''), rows: parseCsv(await file.text()) }];
  return readXlsx(await file.arrayBuffer());
}
function parseCsv(text) {
  text = text.replace(/^﻿/, '');
  const first = text.split(/\r?\n/, 1)[0] || '';
  const count = (ch) => first.split(ch).length - 1;
  const sep = [['\t', count('\t')], [';', count(';')], [',', count(',')]].sort((a, b) => b[1] - a[1])[0][0];
  const rows = [];
  let row = [], cell = '', q = false;
  for (let i = 0; i < text.length; i++) {
    const ch = text[i];
    if (q) {
      if (ch === '"') { if (text[i + 1] === '"') { cell += '"'; i++; } else q = false; } else cell += ch;
    } else if (ch === '"' && cell === '') q = true;
    else if (ch === sep) { row.push(cell); cell = ''; }
    else if (ch === '\n' || ch === '\r') { if (ch === '\r' && text[i + 1] === '\n') i++; row.push(cell); rows.push(row); row = []; cell = ''; }
    else cell += ch;
  }
  if (cell || row.length) { row.push(cell); rows.push(row); }
  return trimRows(rows);
}
function trimRows(rows) {
  while (rows.length && rows[rows.length - 1].every((x) => !String(x).trim())) rows.pop();
  let n = 0;
  for (const r of rows) for (let i = r.length - 1; i >= 0; i--) if (String(r[i]).trim()) { n = Math.max(n, i + 1); break; }
  return rows.map((r) => Array.from({ length: n }, (_, i) => (r[i] == null ? '' : String(r[i]))));
}
const colIndex = (ref) => { let n = 0; for (const ch of ref.replace(/\d+$/, '').toUpperCase()) n = n * 26 + ch.charCodeAt(0) - 64; return n - 1; };
const colName = (i) => { let s = ''; i++; while (i) { const m = (i - 1) % 26; s = String.fromCharCode(65 + m) + s; i = Math.floor((i - 1) / 26); } return s; };
async function readXlsx(buf) {
  const z = await unzipFile(buf);
  const wb = parseXml(await z.text('xl/workbook.xml'));
  const rels = relsOf(await z.text('xl/_rels/workbook.xml.rels'), 'xl/');
  const shared = byTag(parseXml(await z.text('xl/sharedStrings.xml')), 'si').map((si) => byTag(si, 't').filter((t) => !byTag(si, 'rPh').some((ph) => ph.contains(t))).map((t) => t.textContent).join(''));
  // which cell styles are dates
  const st = parseXml(await z.text('xl/styles.xml'));
  const custom = new Map(byTag(st, 'numFmt').map((f) => [f.getAttribute('numFmtId'), f.getAttribute('formatCode') || '']));
  const xfs = kids(byTag(st, 'cellXfs')[0], 'xf').map((x) => x.getAttribute('numFmtId') || '0');
  const isDateFmt = (id) => { const n = +id; if ((n >= 14 && n <= 22) || (n >= 45 && n <= 47)) return true; const code = (custom.get(id) || '').replace(/"[^"]*"|\[[^\]]*\]/g, ''); return /[dmyhs]/i.test(code) && !/^[#0.,%\s]*$/.test(code); };
  const date1904 = (byTag(wb, 'workbookPr')[0] || { getAttribute: () => null }).getAttribute('date1904') === '1';
  const sheets = [];
  for (const sh of byTag(wb, 'sheet')) {
    const path = rels.get(attr(sh, 'id'));
    if (!path) continue;
    const doc = parseXml(await z.text(path));
    const rows = [];
    for (const rowEl of byTag(doc, 'row')) {
      const ri = (parseInt(rowEl.getAttribute('r'), 10) || rows.length + 1) - 1;
      if (ri > 5000) break;
      const row = rows[ri] = rows[ri] || [];
      let next = 0;
      for (const c of kids(rowEl, 'c')) {
        const ref = c.getAttribute('r');
        const ci = ref ? colIndex(ref) : next;
        next = ci + 1;
        if (ci > 60) continue;
        const t = c.getAttribute('t'), v = kid(c, 'v'), s = c.getAttribute('s');
        let val = '';
        if (t === 's') val = shared[parseInt(v && v.textContent, 10)] || '';
        else if (t === 'inlineStr') val = byTag(c, 't').map((x) => x.textContent).join('');
        else if (t === 'b') val = v && v.textContent === '1' ? 'TRUE' : 'FALSE';
        else if ((!v || !v.textContent) && kid(c, 'f')) val = '=' + kid(c, 'f').textContent;      // a formula never calculated
        else if (t === 'str' || t === 'e') val = v ? v.textContent : '';
        else if (v) {
          const num = parseFloat(v.textContent);
          if (!isNaN(num) && s != null && isDateFmt(xfs[+s])) {
            const ms = (num - (date1904 ? -1462 : 25569)) * 86400000;
            const d = new Date(Math.round(ms));
            val = num % 1 ? d.toISOString().slice(0, 16).replace('T', ' ') : d.toISOString().slice(0, 10);
          } else val = isNaN(num) ? v.textContent : String(Number(num.toPrecision(12)));
        }
        row[ci] = val;
      }
    }
    for (let i = 0; i < rows.length; i++) if (!rows[i]) rows[i] = [];
    sheets.push({ name: sh.getAttribute('name') || 'Sheet', rows: trimRows(rows) });
  }
  return sheets;
}
function sheetBlocks(sheets) {
  const blocks = [];
  sheets.filter((s) => s.rows.length).forEach((s, i) => {
    if (i) blocks.push({ type: 'break' });
    if (sheets.length > 1) blocks.push({ type: 'para', box: { s: 30, b: true, f: 'fraunces' }, runs: [{ t: s.name }] });
    blocks.push({ type: 'table', rows: s.rows, head: true });
  });
  return blocks;
}

// ---- pages from blocks (paragraphs, pictures and tables, top to bottom, onto as many pages as needed)

function pagesFromBlocks(blocks) {
  const M = 60, CW = W - 2 * M, BOTTOM = H - 60;
  const pages = [];
  let page = null, y = M;
  const fresh = () => { page = newPage('blank', 'white'); pages.push(page); y = M; };
  fresh();
  for (const b of blocks) {
    if (b.type === 'break') { if (page.texts.length || page.images.length) fresh(); continue; }
    if (b.type === 'gap') { y += b.h; if (y > BOTTOM) fresh(); continue; }
    if (b.type === 'para') {
      const ind = Math.min(CW / 2, b.indent || 0);
      const t = Object.assign({ id: uid(), x: M + ind, y: 0, w: CW - ind, v: '', s: 20, c: '#111111', f: 'sans', pd: 0, al: 'left', ls: '' }, b.box);
      setRuns(t, b.runs);
      if (!t.v.trim()) { y += t.s * 1.2; continue; }
      const h = textHeight(t);
      if (y + h > BOTTOM && y > M) fresh();
      t.y = y;
      page.texts.push(t);
      y += h + (b.after != null ? b.after : t.s * 0.55);
    } else if (b.type === 'image') {
      let w = Math.min(CW, b.w), h = b.h * w / b.w;
      if (h > BOTTOM - M) { h = BOTTOM - M; w = b.w * h / b.h; }
      if (y + h > BOTTOM && y > M) fresh();
      page.images.push({ id: uid(), x: M + (b.al === 'center' ? (CW - w) / 2 : b.al === 'right' ? CW - w : 0), y, w, h, a: b.a });
      y += h + 14;
    } else if (b.type === 'table') {
      const all = trimRows(b.rows);
      if (!all.length) continue;
      const proto = makeTable(M, 0, CW, all.slice(0, 200), Object.assign({ head: !!b.head }, b.opts || {}));
      const opts = Object.assign({}, proto.tb, { rows: undefined });
      delete opts.rows;
      // each row's height once, then as many rows as fit on each page (the header again on the next)
      const heights = [];
      const probe = { id: 'x', x: 0, y: 0, w: CW, h: 0, tb: Object.assign({}, opts, { head: false }) };
      const headProbe = { id: 'y', x: 0, y: 0, w: CW, h: 0, tb: Object.assign({}, opts, { head: true }) };
      for (let i = 0; i < all.length; i++) {
        const isHead = b.head && i === 0;
        const p = isHead ? headProbe : probe;
        p.tb.rows = [all[i]];
        heights.push(tableLayout(p).h);
      }
      const rows = all.slice(), hh = b.head ? heights[0] : 0;
      const head = b.head ? rows.shift() : null;
      const hs = b.head ? heights.slice(1) : heights.slice();
      let first = true;
      while (first || rows.length) {
        first = false;
        let used = hh, fit = 0;
        while (fit < rows.length && (y + used + hs[fit] <= BOTTOM || (fit === 0 && y === M))) { used += hs[fit]; fit++; }
        if (!fit && rows.length) { fresh(); first = true; continue; }
        const part = rows.splice(0, fit);
        hs.splice(0, fit);
        const im = makeTable(M, y, CW, (head ? [head] : []).concat(part), Object.assign({}, opts, { head: !!head }));
        page.images.push(im);
        y += im.h + 18;
        if (rows.length) fresh();
      }
    }
  }
  return pages.filter((p, i) => i === 0 || p.texts.length || p.images.length);
}

// ---- Word in --------------------------------------------------------------------------------------

const PT = 1 / 0.595;     // page units in a point (a page is 1000 units across an A4's 595 points)
const HIGHLIGHTS_WORD = { yellow: '#fff59d', green: '#c8f7c5', cyan: '#bde0ff', magenta: '#ffc9de', blue: '#9ec5ff', red: '#ffb3b3', darkBlue: '#9fa8da', darkCyan: '#80cbc4', darkGreen: '#a5d6a7', darkMagenta: '#ce93d8', darkRed: '#ef9a9a', darkYellow: '#fff176', lightGray: '#e0e0e0', darkGray: '#bdbdbd', black: '#9e9e9e' };
function fontKey(name) {
  const n = (name || '').toLowerCase();
  if (!n) return null;
  if (/courier|consolas|mono|menlo|code/.test(n)) return 'mono';
  if (/georgia|times|cambria|garamond|minion|serif|book antiqua|baskerville/.test(n)) return /palatino|book/.test(n) ? 'book' : 'serif';
  if (/comic|segoe print|bradley|hand/.test(n)) return 'hand';
  if (/narrow|condensed/.test(n)) return 'condensed';
  if (/didot|bodoni/.test(n)) return 'didot';
  return 'sans';
}
const onOff = (e) => !!e && !/^(false|0|off|none)$/i.test(attr(e, 'val') || 'true');
// a run's look from Word's run properties (rPr)
function wordLook(rPr, into) {
  const l = into || {};
  if (!rPr) return l;
  for (const e of rPr.children) {
    const v = attr(e, 'val');
    switch (e.localName) {
      case 'b': l.b = onOff(e); break;
      case 'i': l.i = onOff(e); break;
      case 'u': l.u = !!v ? v !== 'none' : true; break;
      case 'strike': case 'dstrike': l.st = onOff(e); break;
      case 'caps': l.caps = onOff(e); break;
      case 'color': if (v && v !== 'auto' && /^[0-9a-f]{6}$/i.test(v)) l.c = '#' + v.toLowerCase(); break;
      case 'sz': if (v) l.s = Math.round(parseInt(v, 10) / 2 * PT * 10) / 10; break;
      case 'highlight': if (v && HIGHLIGHTS_WORD[v]) l.hl = HIGHLIGHTS_WORD[v]; break;
      case 'shd': { const f = attr(e, 'fill'); if (f && /^[0-9a-f]{6}$/i.test(f) && f.toLowerCase() !== 'ffffff') l.hl = '#' + f.toLowerCase(); break; }
      case 'vertAlign': l.va = v === 'superscript' ? 'sup' : v === 'subscript' ? 'sub' : ''; break;
      case 'rFonts': { const k = fontKey(attr(e, 'ascii') || attr(e, 'hAnsi')); if (k) l.f = k; break; }
      default: break;
    }
  }
  return l;
}
async function pagesFromDocx(file) {
  const z = await unzipFile(await file.arrayBuffer());
  const xmlText = await z.text('word/document.xml');
  if (!xmlText) throw new Error('it isn’t a Word document');
  const doc = parseXml(xmlText);
  const rels = relsOf(await z.text('word/_rels/document.xml.rels'), 'word/');
  // styles: their looks (following basedOn), headings, the normal size
  const sx = parseXml(await z.text('word/styles.xml'));
  const styles = new Map();
  for (const s of byTag(sx, 'style')) styles.set(attr(s, 'styleId'), s);
  const defaults = wordLook(byTag(byTag(sx, 'rPrDefault')[0], 'rPr')[0], { s: 11 * PT });
  const styleLook = (id, depth = 0) => {
    const s = styles.get(id);
    if (!s || depth > 6) return {};
    const base = attr(kid(s, 'basedOn'), 'val');
    const l = Object.assign({}, base ? styleLook(base, depth + 1) : {});
    wordLook(kid(s, 'rPr'), l);
    const jc = attr(kid(kid(s, 'pPr'), 'jc'), 'val');
    if (jc) l.jc = jc;
    const np = kid(kid(s, 'pPr'), 'numPr');          // a list style (List Bullet, List Number...)
    if (np) { l.numId = attr(kid(np, 'numId'), 'val') || l.numId; l.ilvl = attr(kid(np, 'ilvl'), 'val') || l.ilvl || '0'; }
    const name = (attr(kid(s, 'name'), 'val') || id || '').toLowerCase();
    const m = name.match(/^heading\s*(\d)/);
    if (m) l.heading = +m[1]; else if (name === 'title') l.heading = 0; else if (name === 'subtitle') l.heading = 7;
    return l;
  };
  const normalId = [...styles.keys()].find((k) => attr(styles.get(k), 'default') === '1' && attr(styles.get(k), 'type') === 'paragraph') || 'Normal';
  const normal = Object.assign({}, defaults, styleLook(normalId));
  normal.s = Math.round(normal.s * 10) / 10;
  const HEAD_SIZE = { 0: 26, 1: 20, 2: 16, 3: 14, 4: 12.5, 5: 12, 6: 11, 7: 15 };
  // lists: bullet or number per list and level
  const nx = parseXml(await z.text('word/numbering.xml'));
  const abstract = new Map(byTag(nx, 'abstractNum').map((a) => [attr(a, 'abstractNumId'), a]));
  const listKind = (numId, ilvl) => {
    const num = byTag(nx, 'num').find((n) => attr(n, 'numId') === numId);
    const a = num && abstract.get(attr(kid(num, 'abstractNumId'), 'val'));
    const lvl = a && kids(a, 'lvl').find((l) => attr(l, 'ilvl') === String(ilvl || 0));
    const fmt = lvl && attr(kid(lvl, 'numFmt'), 'val');
    return !fmt || fmt === 'bullet' || fmt === 'none' ? 'bullet' : 'number';
  };
  const blocks = [];
  let imgNo = 0;
  const picture = async (node) => {
    const blip = byTag(node, 'blip')[0] || byTag(node, 'imagedata')[0];
    const id = blip && (attr(blip, 'embed') || attr(blip, 'id'));
    const path = id && rels.get(id);
    if (!path) return null;
    const type = mimeOf(path);
    if (!type || /tiff/.test(type)) return null;           // emf/wmf/tiff: browsers can't draw them
    const data = await z.read(path);
    if (!data) return null;
    const ext = byTag(node, 'extent')[0];
    let w = 0, h = 0;
    if (ext) { w = parseInt(ext.getAttribute('cx'), 10) / 12700 * PT; h = parseInt(ext.getAttribute('cy'), 10) / 12700 * PT; }
    const a = await pictureAsset(new File([data], 'picture' + (++imgNo) + '.' + path.split('.').pop(), { type }), 1800);
    if (!w || !h) { w = Math.min(W - 120, a.w); h = w * a.h2 / a.w; }
    return { type: 'image', a: a.h, w, h };
  };
  // the runs of a paragraph (pictures and page breaks come out as their own blocks)
  const paragraph = async (p, out) => {
    const pPr = kid(p, 'pPr');
    const sid = attr(kid(pPr, 'pStyle'), 'val') || normalId;
    const own = styleLook(sid);
    const sl = Object.assign({}, normal, own);
    const heading = sl.heading;
    if (heading != null && (own.s == null || own.s === normal.s)) sl.s = (HEAD_SIZE[heading] || 12) * PT;
    sl.s = Math.round(sl.s * 10) / 10;
    if (heading != null && heading !== 7 && sl.b == null) sl.b = true;
    const jc = attr(kid(pPr, 'jc'), 'val') || sl.jc;
    const al = jc === 'center' ? 'center' : (jc === 'right' || jc === 'end') ? 'right' : (jc === 'both' || jc === 'distribute') ? 'justify' : 'left';
    const numPr = kid(pPr, 'numPr');
    const numId = (numPr && attr(kid(numPr, 'numId'), 'val')) || own.numId;
    const ilvl = (numPr && attr(kid(numPr, 'ilvl'), 'val')) || own.ilvl || '0';
    const ls = numId && numId !== '0' ? listKind(numId, ilvl) : '';
    const ind = kid(pPr, 'ind');
    const indent = Math.min(300, Math.max(0, parseInt((ind && (attr(ind, 'left') || attr(ind, 'start'))) || '0', 10) / 20 * PT - (ls ? 18 * PT : 0)) + (ls ? (parseInt(ilvl || '0', 10)) * 24 : 0));
    const sp = kid(pPr, 'spacing');
    const after = sp && attr(sp, 'after') != null ? parseInt(attr(sp, 'after'), 10) / 20 * PT : null;
    const box = { s: Math.round(sl.s * 10) / 10, b: !!sl.b, i: !!sl.i, u: !!sl.u, c: sl.c || '#111111', f: sl.f || (heading != null ? 'fraunces' : 'sans'), al, ls };
    if (heading != null && !sl.c) box.c = '#1b2a4a';
    let runs = [];
    const flush = () => { out.push({ type: 'para', box, runs, indent, after, list: ls ? numId + ':' + (ilvl || 0) + ':' + ls : null }); runs = []; };
    const runsOfNode = async (node) => {
      for (const ch of node.children) {
        const n = ch.localName;
        if (n === 'r') {
          const rs = attr(kid(kid(ch, 'rPr'), 'rStyle'), 'val');
          const look = wordLook(kid(ch, 'rPr'), Object.assign({}, sl, rs ? styleLook(rs) : {}));
          const own = {};
          for (const k of ['b', 'i', 'u', 'st', 'c', 's', 'f', 'hl', 'va']) if (look[k] != null && look[k] !== box[k] && look[k] !== '') own[k] = look[k];
          for (const rc of ch.children) {
            const rn = rc.localName;
            if (rn === 't') runs.push(Object.assign({ t: look.caps ? rc.textContent.toUpperCase() : rc.textContent }, own));
            else if (rn === 'tab') runs.push(Object.assign({ t: '    ' }, own));
            else if (rn === 'br' || rn === 'cr') {
              if (attr(rc, 'type') === 'page') { flush(); out.push({ type: 'break' }); } else runs.push(Object.assign({ t: '\n' }, own));
            } else if (rn === 'drawing' || rn === 'pict' || rn === 'object') {
              const pic = await picture(rc).catch(() => null);
              if (pic) { if (runs.length) flush(); pic.al = al; out.push(pic); }
            } else if (rn === 'noBreakHyphen') runs.push(Object.assign({ t: '-' }, own));
            else if (rn === 'sym') runs.push(Object.assign({ t: '•' }, own));
          }
        } else if (['hyperlink', 'ins', 'smartTag', 'fldSimple', 'sdt', 'sdtContent', 'customXml', 'moveTo', 'bdo', 'dir'].includes(n)) await runsOfNode(ch);
      }
    };
    await runsOfNode(p);
    flush();
  };
  const table = (tbl) => {
    const rows = [];
    let headRow = false;
    kids(tbl, 'tr').forEach((tr, i) => {
      if (i === 0 && byTag(kid(tr, 'trPr'), 'tblHeader').length) headRow = true;
      const row = [];
      for (const tc of kids(tr, 'tc')) {
        const span = parseInt(attr(byTag(kid(tc, 'tcPr'), 'gridSpan')[0], 'val') || '1', 10);
        const text = byTag(tc, 'p').map((p) => byTag(p, 't').map((t) => t.textContent).join('')).join('\n');
        row.push(text);
        for (let k = 1; k < span; k++) row.push('');
      }
      rows.push(row);
    });
    // a bold first row is a header too
    const first = kids(tbl, 'tr')[0];
    if (first && !headRow) { const rs = byTag(first, 'r').filter((r) => byTag(r, 't').length); headRow = rs.length > 0 && rs.every((r) => onOff(byTag(kid(r, 'rPr'), 'b')[0])); }
    const grid = byTag(kid(tbl, 'tblGrid'), 'gridCol').map((g) => parseInt(attr(g, 'w') || '0', 10)).filter((x) => x > 0);
    const n = Math.max(0, ...rows.map((r) => r.length));
    const opts = { s: Math.round(normal.s * 0.95 * 10) / 10 };
    if (grid.length === n && n) { const sum = grid.reduce((a, b) => a + b, 0); opts.cols = grid.map((g) => g / sum); }
    return { type: 'table', rows, head: headRow, opts };
  };
  const walk = async (container) => {
    for (const node of container.children) {
      const n = node.localName;
      if (n === 'p') await paragraph(node, blocks);
      else if (n === 'tbl') blocks.push(table(node));
      else if (n === 'sdt') await walk(kid(node, 'sdtContent') || node);
      else if (n === 'customXml' || n === 'sdtContent') await walk(node);
    }
  };
  const body = byTag(doc, 'body')[0];
  if (!body) throw new Error('it has no text');
  await walk(body);
  // list items next to each other: one box, so the numbers count on
  const merged = [];
  for (const b of blocks) {
    const last = merged[merged.length - 1];
    if (b.type === 'para' && b.list && last && last.type === 'para' && last.list === b.list && b.runs.length) {
      last.runs = last.runs.concat([{ t: '\n' }], b.runs);
      continue;
    }
    merged.push(b);
  }
  return pagesFromBlocks(merged);
}

// ---- plain text and Markdown in ---------------------------------------------------------------------

function textBlocks(text, markdown) {
  const blocks = [];
  const inline = (s) => {
    if (!markdown) return [{ t: s }];
    const runs = [];
    const re = /(\*\*|__)(.+?)\1|(\*|_)(.+?)\3|`([^`]+)`|~~(.+?)~~/g;
    let at = 0, m;
    while ((m = re.exec(s))) {
      if (m.index > at) runs.push({ t: s.slice(at, m.index) });
      if (m[2]) runs.push({ t: m[2], b: true });
      else if (m[4]) runs.push({ t: m[4], i: true });
      else if (m[5]) runs.push({ t: m[5], f: 'mono', hl: '#eceeef' });
      else if (m[6]) runs.push({ t: m[6], st: true });
      at = re.lastIndex;
    }
    if (at < s.length) runs.push({ t: s.slice(at) });
    return runs;
  };
  const lines = text.replace(/\r\n?/g, '\n').split('\n');
  let para = [], list = null, items = [];
  const flushPara = () => { if (para.length) blocks.push({ type: 'para', box: {}, runs: inline(para.join(' ')) }); para = []; };
  const flushList = () => {
    if (items.length) { const runs = []; items.forEach((it, i) => { if (i) runs.push({ t: '\n' }); runs.push(...inline(it)); }); blocks.push({ type: 'para', box: { ls: list }, runs }); }
    items = []; list = null;
  };
  for (const raw of lines) {
    const line = raw.replace(/\s+$/, '');
    const h = markdown && line.match(/^(#{1,6})\s+(.*)$/);
    const li = markdown && line.match(/^\s*([-*+]|\d+[.)])\s+(.*)$/);
    if (!line.trim()) { flushPara(); flushList(); continue; }
    if (h) { flushPara(); flushList(); blocks.push({ type: 'para', box: { s: [0, 40, 32, 27, 24, 22, 20][h[1].length], b: true, f: 'fraunces' }, runs: inline(h[2]) }); continue; }
    if (li) {
      flushPara();
      const kind = /\d/.test(li[1]) ? 'number' : 'bullet';
      if (list && list !== kind) flushList();
      list = kind; items.push(li[2]);
      continue;
    }
    flushList();
    if (markdown) para.push(line); else { para.push(line); flushPara(); }
  }
  flushPara(); flushList();
  return blocks;
}

// pages from a Word, Excel, CSV or text file (null: not one of those)
async function officePages(f) {
  const name = f.name || '', type = f.type || '';
  if (/\.docx$/i.test(name) || /wordprocessingml/.test(type)) { toast('Reading “' + name + '”…', 60000); return pagesFromDocx(f); }
  if (/\.xls[xm]$/i.test(name) || /spreadsheetml/.test(type)) { toast('Reading “' + name + '”…', 60000); return pagesFromBlocks(sheetBlocks(await readXlsx(await f.arrayBuffer()))); }
  if (/\.(csv|tsv)$/i.test(name) || /csv|tab-separated/.test(type)) return pagesFromBlocks(sheetBlocks([{ name, rows: parseCsv(await f.text()) }]));
  if (/\.(md|markdown)$/i.test(name) || /markdown/.test(type)) return pagesFromBlocks(textBlocks(await f.text(), true));
  if (/\.txt$/i.test(name) || /^text\/plain/.test(type)) return pagesFromBlocks(textBlocks(await f.text(), false));
  if (/\.(doc|xls|ppt|pptx|odt|ods|pages|numbers)$/i.test(name)) throw new Error('save it as .docx (Word) or .xlsx (Excel) first, then send that');
  // a zip without a name: look inside
  const head = new Uint8Array(await f.slice(0, 4).arrayBuffer());
  if (head[0] === 0x50 && head[1] === 0x4b) {
    const z = await unzipFile(await f.arrayBuffer());
    if (z.names.includes('word/document.xml')) return pagesFromDocx(f);
    if (z.names.includes('xl/workbook.xml')) return pagesFromBlocks(sheetBlocks(await readXlsx(await f.arrayBuffer())));
  }
  return null;
}
const OFFICE_ACCEPT = '.docx,.xlsx,.xlsm,.csv,.tsv,.txt,.md,application/vnd.openxmlformats-officedocument.wordprocessingml.document,application/vnd.openxmlformats-officedocument.spreadsheetml.sheet,text/csv,text/plain,text/markdown';

// ---- out: CSV, Excel, Word tables, SVG -------------------------------------------------------------

function tableCsv(tb) {
  const q = (v) => (/[",\n;]/.test(v) ? '"' + v.replace(/"/g, '""') + '"' : v);
  return '﻿' + tb.rows.map((r) => r.map((v) => q(String(v == null ? '' : v))).join(',')).join('\r\n') + '\r\n';
}
// [{ name, tb }] -> an .xlsx (one sheet each; numbers as numbers, the header bold and filled)
async function exportXlsx(sheets, title) {
  const enc = new TextEncoder(), X = xmlEsc;
  const used = new Set();
  const names = sheets.map((s, i) => {
    let n = String(s.name || 'Sheet ' + (i + 1)).replace(/[[\]:*?/\\]/g, ' ').slice(0, 31).trim() || 'Sheet ' + (i + 1);
    let k = 2;
    while (used.has(n.toLowerCase())) n = n.slice(0, 27) + ' ' + k++;
    used.add(n.toLowerCase());
    return n;
  });
  const files = [];
  sheets.forEach((s, i) => {
    const tb = s.tb, n = Math.max(1, ...tb.rows.map((r) => r.length));
    const fr = normCols(tb.cols, n);
    const cols = fr.map((f, c) => `<col min="${c + 1}" max="${c + 1}" width="${Math.max(8, Math.min(80, Math.round(f * 110)))}" customWidth="1"/>`).join('');
    const rows = tb.rows.map((row, r) => {
      const head = tb.head && r === 0;
      const cells = row.map((v, c) => {
        const ref = colName(c) + (r + 1), str = String(v == null ? '' : v);
        const num = !head && /^\s*-?\d+(\.\d+)?([eE][-+]?\d+)?\s*$/.test(str);
        if (!str) return head ? `<c r="${ref}" s="1"/>` : '';
        return num ? `<c r="${ref}" s="2"><v>${str.trim()}</v></c>` : `<c r="${ref}" t="inlineStr" s="${head ? 1 : 2}"><is><t xml:space="preserve">${X(str)}</t></is></c>`;
      }).join('');
      return `<row r="${r + 1}">${cells}</row>`;
    }).join('');
    const pane = tb.head ? '<sheetViews><sheetView workbookViewId="0"><pane ySplit="1" topLeftCell="A2" activePane="bottomLeft" state="frozen"/></sheetView></sheetViews>' : '';
    files.push({ name: `xl/worksheets/sheet${i + 1}.xml`, data: enc.encode(`<?xml version="1.0" encoding="UTF-8" standalone="yes"?><worksheet xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main">${pane}<cols>${cols}</cols><sheetData>${rows}</sheetData></worksheet>`) });
  });
  const hex = (c) => (/^#[0-9a-f]{6}$/i.test(c || '') ? 'FF' + c.slice(1).toUpperCase() : 'FFE9E2D2');
  const fill = hex(sheets[0] && sheets[0].tb.hf);
  const styles = `<?xml version="1.0" encoding="UTF-8" standalone="yes"?><styleSheet xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main"><fonts count="2"><font><sz val="11"/><name val="Calibri"/></font><font><b/><sz val="11"/><name val="Calibri"/></font></fonts><fills count="3"><fill><patternFill patternType="none"/></fill><fill><patternFill patternType="gray125"/></fill><fill><patternFill patternType="solid"><fgColor rgb="${fill}"/></patternFill></fill></fills><borders count="2"><border/><border><left style="thin"><color rgb="FFB0A890"/></left><right style="thin"><color rgb="FFB0A890"/></right><top style="thin"><color rgb="FFB0A890"/></top><bottom style="thin"><color rgb="FFB0A890"/></bottom></border></borders><cellStyleXfs count="1"><xf/></cellStyleXfs><cellXfs count="3"><xf/><xf fontId="1" fillId="2" borderId="1" applyFont="1" applyFill="1" applyBorder="1"/><xf borderId="1" applyBorder="1"><alignment wrapText="1" vertical="top"/></xf></cellXfs><cellStyles count="1"><cellStyle name="Normal" xfId="0" builtinId="0"/></cellStyles></styleSheet>`;
  const sheetList = names.map((n, i) => `<sheet name="${X(n)}" sheetId="${i + 1}" r:id="rId${i + 1}"/>`).join('');
  files.push(
    { name: '[Content_Types].xml', data: enc.encode(`<?xml version="1.0" encoding="UTF-8" standalone="yes"?><Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types"><Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/><Default Extension="xml" ContentType="application/xml"/><Override PartName="/xl/workbook.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.sheet.main+xml"/><Override PartName="/xl/styles.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.styles+xml"/>${sheets.map((s, i) => `<Override PartName="/xl/worksheets/sheet${i + 1}.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.worksheet+xml"/>`).join('')}</Types>`) },
    { name: '_rels/.rels', data: enc.encode('<?xml version="1.0" encoding="UTF-8" standalone="yes"?><Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"><Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/officeDocument" Target="xl/workbook.xml"/></Relationships>') },
    { name: 'xl/workbook.xml', data: enc.encode(`<?xml version="1.0" encoding="UTF-8" standalone="yes"?><workbook xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main" xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships"><sheets>${sheetList}</sheets></workbook>`) },
    { name: 'xl/_rels/workbook.xml.rels', data: enc.encode(`<?xml version="1.0" encoding="UTF-8" standalone="yes"?><Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">${sheets.map((s, i) => `<Relationship Id="rId${i + 1}" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/worksheet" Target="worksheets/sheet${i + 1}.xml"/>`).join('')}<Relationship Id="rId${sheets.length + 1}" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/styles" Target="styles.xml"/></Relationships>`) },
    { name: 'xl/styles.xml', data: enc.encode(styles) });
  const blob = zip(files.reverse());
  await shareOrDownload([new File([blob], (title || 'Tables').replace(/[\\/:*?"<>|]/g, '-') + '.xlsx', { type: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet' })], title, false);
}
async function exportTablesXlsx(nb) {
  const sheets = [];
  nb.pages.forEach((p, i) => (p.images || []).filter(isTable).forEach((im, k, all) => sheets.push({ name: 'Page ' + (i + 1) + (all.length > 1 ? ' (' + (k + 1) + ')' : ''), tb: im.tb })));
  if (!sheets.length) { toast('There are no tables in this notebook (Insert → Table)'); return; }
  await exportXlsx(sheets, nb.title);
}
function docxTable(im) {
  const tb = im.tb, n = Math.max(1, ...tb.rows.map((r) => r.length)), fr = normCols(tb.cols, n);
  const tw = 9360;    // 6.5 inches in twentieths of a point
  const fill = /^#[0-9a-f]{6}$/i.test(tb.hf || '') ? tb.hf.slice(1) : 'E9E2D2';
  const b = (side) => `<w:${side} w:val="single" w:sz="4" w:space="0" w:color="8A8170"/>`;
  const rows = tb.rows.map((row, r) => {
    const head = tb.head && r === 0;
    return `<w:tr>${head ? '<w:trPr><w:tblHeader/></w:trPr>' : ''}${Array.from({ length: n }, (_, c) => {
      const lines = String(row[c] == null ? '' : row[c]).split('\n');
      return `<w:tc><w:tcPr><w:tcW w:w="${Math.round(fr[c] * tw)}" w:type="dxa"/>${head ? `<w:shd w:val="clear" w:color="auto" w:fill="${fill}"/>` : ''}</w:tcPr>${lines.map((l) => `<w:p><w:r>${head ? '<w:rPr><w:b/></w:rPr>' : ''}<w:t xml:space="preserve">${xmlEsc(l)}</w:t></w:r></w:p>`).join('')}</w:tc>`;
    }).join('')}</w:tr>`;
  }).join('');
  return `<w:tbl><w:tblPr><w:tblW w:w="${tw}" w:type="dxa"/><w:tblBorders>${b('top')}${b('left')}${b('bottom')}${b('right')}${b('insideH')}${b('insideV')}</w:tblBorders></w:tblPr><w:tblGrid>${fr.map((f) => `<w:gridCol w:w="${Math.round(f * tw)}"/>`).join('')}</w:tblGrid>${rows}</w:tbl><w:p/>`;
}
function svgTable(im) {
  const tb = im.tb, L = tableLayout(im), out = [];
  if (tb.head && tb.rows.length) out.push(`<rect x="${im.x}" y="${im.y}" width="${im.w}" height="${L.rowH[0]}" fill="${tb.hf || TABLE_HEAD}"/>`);
  let d = `M${im.x} ${im.y}h${im.w}v${L.h}h${-im.w}z`;
  for (let r = 1; r < L.rowY.length; r++) d += `M${im.x} ${im.y + L.rowY[r]}h${im.w}`;
  for (let c = 1; c < L.n; c++) d += `M${im.x + L.colX[c]} ${im.y}v${L.h}`;
  out.push(`<path d="${d}" fill="none" stroke="${tb.bc || TABLE_LINES}" stroke-width="1.2"/>`);
  const fam = xmlEsc((FONTS[tb.f] || FONTS.sans).css);
  L.cells.forEach((row, r) => row.forEach((lines, c) => {
    const raw = String(tb.rows[r][c] == null ? '' : tb.rows[r][c]);
    const head = tb.head && r === 0;
    const al = tb.al === 'auto' || !tb.al ? (!head && isNumberText(raw) ? 'right' : 'left') : tb.al;
    const x = al === 'right' ? im.x + L.colX[c] + L.colW[c] - L.pad : al === 'center' ? im.x + L.colX[c] + L.colW[c] / 2 : im.x + L.colX[c] + L.pad;
    lines.forEach((line, i) => { if (line) out.push(`<text x="${x}" y="${im.y + L.rowY[r] + L.pad + i * L.lh + tb.s * 0.95}" font-family="${fam}" font-size="${tb.s}" fill="${tb.c || TABLE_INK}"${head ? ' font-weight="700"' : ''} text-anchor="${al === 'right' ? 'end' : al === 'center' ? 'middle' : 'start'}" xml:space="preserve">${xmlEsc(line)}</text>`); });
  }));
  return out.join('\n');
}
