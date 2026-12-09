'use strict';
// Pi Notes Sheets: a spreadsheet kept on the Pi and shared live (like Excel or Google Sheets).
// The shared document (Yjs):
//   order: [sheet id...]            sheets: { id: { name, cells: {"r:c": what was typed}, fmt: {"r:c": look},
//                                                    cw: {col: px}, rh: {row: px}, fr, fc (frozen), charts: {id: chart} } }
// The numbers come from HyperFormula (GPLv3), rebuilt from the shared document, so everyone sees the same.
// The grid is drawn on one canvas over a plain scrolling area, so scrolling is the device's own.

const DEF_W = 100, DEF_H = 24, HDR_W = 46, HDR_H = 24, FONT_PX = 13;
const order = doc.getArray('order');
const sheetsY = doc.getMap('sheets');
const FAMILY = '-apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, Helvetica, Arial, sans-serif';
const CUR_SYM = /en-US/i.test(navigator.language) ? '$' : /en-GB/i.test(navigator.language) ? '£' : '€';
const HF_CONFIG = {
  licenseKey: 'gpl-v3', precisionRounding: 10, smartRounding: true,
  dateFormats: ['DD/MM/YYYY', 'DD/MM/YY', 'YYYY-MM-DD', 'DD.MM.YYYY', 'DD.MM.YY', 'D.M.YYYY'],
  timeFormats: ['hh:mm', 'hh:mm:ss.sss'], currencySymbol: ['$', '€', '£', '¥'], useColumnIndex: false,
  maxRows: 100000, maxColumns: 2000,
};
const key = (r, c) => r + ':' + c;
const unkey = (k) => { const i = k.indexOf(':'); return [+k.slice(0, i), +k.slice(i + 1)]; };
const A1 = (r, c) => colName(c) + (r + 1);
const rangeA1 = (g) => (g.r1 === g.r2 && g.c1 === g.c2 ? A1(g.r1, g.c1) : A1(g.r1, g.c1) + ':' + A1(g.r2, g.c2));

// ---- where things are ----------------------------------------------------------------------------
let cur = null;                       // the sheet on screen
let Z = 1;                            // zoom
const sel = { r: 0, c: 0, r2: 0, c2: 0 };     // the active cell, and the other corner of the range
const rng = () => ({ r1: Math.min(sel.r, sel.r2), c1: Math.min(sel.c, sel.c2), r2: Math.max(sel.r, sel.r2), c2: Math.max(sel.c, sel.c2) });
const sh = (id) => sheetsY.get(id || cur);
const cellsOf = (id) => { const s = sh(id); return s && s.get('cells'); };
const fmtOf = (id) => { const s = sh(id); return s && s.get('fmt'); };
const rawAt = (r, c, id) => { const m = cellsOf(id); return (m && m.get(key(r, c))) || ''; };
const fmtAt = (r, c, id) => { const m = fmtOf(id); return (m && m.get(key(r, c))) || null; };
const sheetName = (id) => String((sh(id) && sh(id).get('name')) || 'Sheet');
const frozen = () => { const s = sh(); return { fr: (s && s.get('fr')) || 0, fc: (s && s.get('fc')) || 0 }; };

function newSheetMap(name) {
  const m = new Y.Map();
  m.set('name', name);
  for (const k of ['cells', 'fmt', 'cw', 'rh', 'charts']) m.set(k, new Y.Map());
  m.set('fr', 0); m.set('fc', 0);
  return m;
}
function freeName(base) {
  const names = new Set(order.toArray().map((id) => sheetName(id).toLowerCase()));
  if (!names.has(base.toLowerCase())) return base;
  let n = 2;
  while (names.has((base + ' ' + n).toLowerCase())) n++;
  return base + ' ' + n;
}
function addSheet(name, at) {
  const id = uid();
  change(() => {
    sheetsY.set(id, newSheetMap(freeName(name || 'Sheet' + (order.length + 1))));
    order.insert(at == null ? order.length : at, [id]);
  });
  return id;
}

// ---- the numbers (HyperFormula) ------------------------------------------------------------------
let hf = null;
const hfId = new Map();               // sheet id -> HyperFormula's sheet number
let used = new Map();                 // sheet id -> { r, c } the last row and column with anything in
function hfName(id, taken) {
  let n = sheetName(id).replace(/'/g, '’').slice(0, 80) || 'Sheet';
  while (taken.has(n.toLowerCase())) n += '_';
  taken.add(n.toLowerCase());
  return n;
}
function rebuild() {
  if (hf) { try { hf.destroy(); } catch (e) { /* */ } }
  hfId.clear();
  used = new Map();
  const content = {}, names = [], taken = new Set();
  for (const id of order.toArray()) {
    if (!sh(id)) continue;
    const name = hfName(id, taken);
    names.push([id, name]);
    const rows = [];
    let ur = -1, uc = -1;
    cellsOf(id).forEach((v, k) => {
      if (v === '' || v == null) return;
      const [r, c] = unkey(k);
      if (r > 100000 || c > 2000) return;
      (rows[r] = rows[r] || [])[c] = v;
      if (r > ur) ur = r;
      if (c > uc) uc = c;
    });
    for (let i = 0; i < rows.length; i++) { rows[i] = rows[i] || []; for (let j = 0; j < rows[i].length; j++) if (rows[i][j] === undefined) rows[i][j] = null; }
    content[name] = rows;
    used.set(id, { r: ur, c: uc });
  }
  try { hf = HyperFormula.buildFromSheets(content, HF_CONFIG); } catch (e) { console.error(e); hf = HyperFormula.buildEmpty(HF_CONFIG); }
  for (const [id, name] of names) { const n = hf.getSheetId(name); if (n != null) hfId.set(id, n); }
}
function hfSet(id, r, c, v) {
  const s = hfId.get(id);
  if (s == null) return;
  try { hf.setCellContents({ sheet: s, row: r, col: c }, v === '' ? null : v); } catch (e) { /* a bad formula shows as an error */ }
  const u = used.get(id) || { r: -1, c: -1 };
  if (v !== '' && v != null) { if (r > u.r) u.r = r; if (c > u.c) u.c = c; used.set(id, u); }
}
function valueAt(r, c, id) {
  const s = hfId.get(id || cur);
  if (s == null) return null;
  try { return hf.getCellValue({ sheet: s, row: r, col: c }); } catch (e) { return null; }
}
function typeAt(r, c, id) {
  const s = hfId.get(id || cur);
  if (s == null) return '';
  try { return hf.getCellValueDetailedType({ sheet: s, row: r, col: c }); } catch (e) { return ''; }
}
const isErr = (v) => v && typeof v === 'object' && 'value' in v && 'type' in v;

// the shared document changed: the numbers follow (a few cells at a time, or all again)
let rebuildPending = false;
sheetsY.observeDeep((events) => {
  let all = false;
  const sets = [];
  for (const ev of events) {
    const p = ev.path;
    if (p.length === 0) { all = true; break; }                                     // sheets added or gone
    if (p.length === 1) { if (ev.changes.keys.has('name') || ev.changes.keys.has('cells')) { all = true; break; } continue; }
    if (p.length === 2 && p[1] === 'cells') {
      if (ev.changes.keys.size > 400) { all = true; break; }
      ev.changes.keys.forEach((_, k) => sets.push([p[0], k]));
    }
  }
  if (all || rebuildPending) { rebuildPending = false; rebuild(); }
  else if (sets.length) {
    hf.batch(() => { for (const [id, k] of sets) { const [r, c] = unkey(k); hfSet(id, r, c, rawAt(r, c, id)); } });
  }
  if (!sh(cur)) cur = order.get(0) || null;
  layoutChanged();
});
order.observe(() => { rebuild(); if (!sh(cur)) cur = order.get(0) || null; drawTabs(); layoutChanged(); });

// ---- formulas moved with the cells (copy, fill, sort) ------------------------------------------
// every A1-style reference not fixed with $ moves dr rows and dc columns; ones off the sheet become #REF!
const REF_RE = /("(?:[^"]|"")*")|(?<![A-Za-z0-9_.$'])((?:'(?:[^']|'')+'|[A-Za-z_][A-Za-z0-9_.]*)!)?(\$?)([A-Za-z]{1,3})(\$?)(\d{1,7})(?![A-Za-z0-9_(!])/g;
const COLS_RE = /("(?:[^"]|"")*")|(?<![A-Za-z0-9_.$'])((?:'(?:[^']|'')+'|[A-Za-z_][A-Za-z0-9_.]*)!)?(\$?)([A-Za-z]{1,3}):(\$?)([A-Za-z]{1,3})(?![A-Za-z0-9_(])/g;
function shiftFormula(f, dr, dc) {
  if (typeof f !== 'string' || f[0] !== '=' || (!dr && !dc)) return f;
  let out = f.replace(REF_RE, (m, str, sheet, dcol, col, drow, row) => {
    if (str) return str;
    let ci = colIndex(col), ri = +row - 1;
    if (!dcol) ci += dc;
    if (!drow) ri += dr;
    if (ci < 0 || ri < 0) return (sheet || '') + '#REF!';
    return (sheet || '') + dcol + colName(ci) + drow + (ri + 1);
  });
  out = out.replace(COLS_RE, (m, str, sheet, d1, c1, d2, c2) => {
    if (str) return str;
    if (/^(TRUE|FALSE)$/i.test(c1)) return m;
    const a = colIndex(c1) + (d1 ? 0 : dc), b = colIndex(c2) + (d2 ? 0 : dc);
    if (a < 0 || b < 0) return (sheet || '') + '#REF!';
    return (sheet || '') + d1 + colName(a) + ':' + d2 + colName(b);
  });
  return out;
}

// ---- how a value looks ---------------------------------------------------------------------------
const NF_NAMES = [['auto', 'Automatic'], ['num', 'Number'], ['cur', 'Currency'], ['acc', 'Accounting'], ['pct', 'Percent'], ['sci', 'Scientific'],
  ['frac', 'Fraction'], ['date', 'Date'], ['time', 'Time'], ['dt', 'Date and time'], ['dur', 'Duration'], ['text', 'Plain text']];
const groupNum = (s) => { const [a, b] = s.split('.'); return a.replace(/\B(?=(\d{3})+(?!\d))/g, ',') + (b != null ? '.' + b : ''); };
function serialDate(v) { return new Date(Math.round((v - 25569) * 86400000)); }
const pad2 = (n) => String(n).padStart(2, '0');
function fmtDate(v) { const d = serialDate(v); return d.getUTCFullYear() + '-' + pad2(d.getUTCMonth() + 1) + '-' + pad2(d.getUTCDate()); }
function fmtTime(v, secs) { const t = Math.round(((v % 1) + 1) % 1 * 86400); const h = Math.floor(t / 3600) % 24, m = Math.floor(t / 60) % 60, s = t % 60; return h + ':' + pad2(m) + (secs || s ? ':' + pad2(s) : ''); }
function general(v) {
  if (!isFinite(v)) return v > 0 ? '∞' : v < 0 ? '-∞' : '#NUM!';
  if (Number.isInteger(v) && Math.abs(v) < 1e11) return String(v);
  const a = Math.abs(v);
  if (a !== 0 && (a < 1e-9 || a >= 1e11)) return v.toExponential(5).replace(/\.?0+e/, 'e').replace('e+', 'E+').replace('e-', 'E-');
  return String(Number(v.toPrecision(10)));
}
function fraction(v) {
  const sign = v < 0 ? '-' : '', a = Math.abs(v), w = Math.floor(a), f = a - w;
  if (f < 1e-9) return sign + w;
  let best = [0, 1], err = 1;
  for (let d = 1; d <= 99; d++) { const n = Math.round(f * d), e = Math.abs(f - n / d); if (e < err - 1e-12) { best = [n, d]; err = e; } }
  if (best[0] === 0) return sign + w;
  if (best[0] === best[1]) return sign + (w + 1);
  return sign + (w ? w + ' ' : '') + best[0] + '/' + best[1];
}
function symOf(raw) { const m = /[$€£¥]/.exec(raw || ''); return m ? m[0] : CUR_SYM; }
// -> { t: text, n: is a number (goes right), e: is an error }
function shown(r, c, id) {
  const raw = rawAt(r, c, id);
  const f = fmtAt(r, c, id) || {};
  if (f.nf === 'text' && raw && raw[0] !== '=') return { t: raw[0] === "'" ? raw.slice(1) : raw };
  if (raw === '') return { t: '' };
  const v = valueAt(r, c, id);
  if (v == null) return { t: '' };
  if (isErr(v)) return { t: v.value, e: true };
  if (typeof v === 'boolean') return { t: v ? 'TRUE' : 'FALSE', b: true };
  if (typeof v === 'string') return { t: v };
  let nf = f.nf || 'auto';
  if (nf === 'auto') {
    const t = typeAt(r, c, id);
    nf = t === 'NUMBER_PERCENT' ? 'pct' : t === 'NUMBER_CURRENCY' ? 'cur' : t === 'NUMBER_DATE' ? 'date' : t === 'NUMBER_TIME' ? 'time' : t === 'NUMBER_DATETIME' ? 'dt' : 'auto';
  }
  return { t: formatNum(v, nf, f, raw), n: true };
}
function formatNum(v, nf, f, raw) {
  const dp = f.dp != null ? f.dp : null;
  switch (nf) {
    case 'num': return groupNum(v.toFixed(dp != null ? dp : 2));
    case 'cur': case 'acc': {
      const s = f.sym || symOf(raw);
      const body = groupNum(Math.abs(v).toFixed(dp != null ? dp : 2));
      if (nf === 'acc' && v < 0) return '(' + s + body + ')';
      return (v < 0 ? '-' : '') + s + body;
    }
    case 'pct': return groupNum((v * 100).toFixed(dp != null ? dp : (Number.isInteger(Math.round(v * 1e8) / 1e6) ? 0 : 2))) + '%';
    case 'sci': return v.toExponential(dp != null ? dp : 2).replace('e+', 'E+').replace('e-', 'E-');
    case 'frac': return fraction(v);
    case 'date': return fmtDate(v);
    case 'time': return fmtTime(v);
    case 'dt': return fmtDate(v) + ' ' + fmtTime(v);
    case 'dur': { const t = Math.round(v * 86400); return Math.floor(t / 3600) + ':' + pad2(Math.floor(t / 60) % 60) + ':' + pad2(t % 60); }
    default: return dp != null ? groupNum(v.toFixed(dp)).replace(/,/g, f.sep ? ',' : '') : general(v);
  }
}
const fontOf = (f) => (f && f.i ? 'italic ' : '') + (f && f.b ? '700 ' : '400 ') + Math.round(((f && f.fs) || FONT_PX) * Z * 10) / 10 + 'px ' + (f && f.ff === 'serif' ? 'Georgia, serif' : f && f.ff === 'mono' ? 'ui-monospace, Menlo, monospace' : FAMILY);

// ---- sizes and positions -------------------------------------------------------------------------
let NR = 1000, NC = 26;
let colX = new Float64Array(NC + 1), rowY = new Float64Array(NR + 1);
const host = $('gridHost'), canvas = $('grid'), scroller = $('scroller'), sizer = $('sizer'), ed = $('cellEditor'), fx = $('fx'), nameBox = $('nameBox');
const ctx = canvas.getContext('2d');
const hw = () => HDR_W * Z, hh = () => HDR_H * Z;
function layoutChanged() {
  const s = sh();
  const u = used.get(cur) || { r: -1, c: -1 };
  let mr = u.r, mc = u.c;
  if (s) s.get('charts').forEach((ch) => { mr = Math.max(mr, Math.ceil((ch.y + ch.h) / DEF_H)); mc = Math.max(mc, Math.ceil((ch.x + ch.w) / DEF_W)); });
  NR = Math.max(NR, 1000, mr + 200, sel.r2 + 50, sel.r + 50);
  NC = Math.max(NC, 26, mc + 10, sel.c2 + 5, sel.c + 5);
  const cw = s && s.get('cw'), rh = s && s.get('rh');
  colX = new Float64Array(NC + 1);
  for (let c = 0; c < NC; c++) colX[c + 1] = colX[c] + ((cw && cw.get(String(c))) ?? DEF_W) * Z;
  rowY = new Float64Array(NR + 1);
  for (let r = 0; r < NR; r++) rowY[r + 1] = rowY[r] + ((rh && rh.get(String(r))) ?? DEF_H) * Z;
  sizer.style.width = (hw() + colX[NC] + 40) + 'px';
  sizer.style.height = (hh() + rowY[NR] + 40) + 'px';
  drawSoon();
  placeCharts();
  if (editing) placeEditor();
}
function grow(r, c) {
  if (r < NR - 30 && c < NC - 3) return;
  if (r >= NR - 30) NR = r + 300;
  if (c >= NC - 3) NC = c + 10;
  layoutChanged();
}
// a column or row from a position in the content (binary search)
function findIn(arr, n, v) { let lo = 0, hi = n - 1; while (lo < hi) { const m = (lo + hi + 1) >> 1; if (arr[m] <= v) lo = m; else hi = m - 1; } return lo; }
function screenX(c) { const { fc } = frozen(); return hw() + colX[c] - (c >= fc ? scroller.scrollLeft : 0); }
function screenY(r) { const { fr } = frozen(); return hh() + rowY[r] - (r >= fr ? scroller.scrollTop : 0); }
function colAt(x) { const { fc } = frozen(); const lx = x - hw(); if (lx < colX[fc]) return findIn(colX, NC, Math.max(0, lx)); return Math.max(fc, findIn(colX, NC, lx + scroller.scrollLeft)); }
function rowAt(y) { const { fr } = frozen(); const ly = y - hh(); if (ly < rowY[fr]) return findIn(rowY, NR, Math.max(0, ly)); return Math.max(fr, findIn(rowY, NR, ly + scroller.scrollTop)); }
function cellRect(r, c) { return { x: screenX(c), y: screenY(r), w: colX[c + 1] - colX[c], h: rowY[r + 1] - rowY[r] }; }
function scrollToCell(r, c) {
  const { fr, fc } = frozen();
  const W = scroller.clientWidth, H = scroller.clientHeight;
  if (c >= fc) {
    const left = colX[c] - colX[fc], right = hw() + colX[c + 1] - W;
    if (scroller.scrollLeft > left) scroller.scrollLeft = left;
    else if (scroller.scrollLeft < right) scroller.scrollLeft = Math.min(left, right);
  }
  if (r >= fr) {
    const top = rowY[r] - rowY[fr], bottom = hh() + rowY[r + 1] - H;
    if (scroller.scrollTop > top) scroller.scrollTop = top;
    else if (scroller.scrollTop < bottom) scroller.scrollTop = Math.min(top, bottom);
  }
}

// ---- drawing ---------------------------------------------------------------------------------------
let drawQueued = false;
function drawSoon() { if (!drawQueued) { drawQueued = true; requestAnimationFrame(() => { drawQueued = false; draw(); }); } }
scroller.addEventListener('scroll', () => {
  const r = rowAt(scroller.clientHeight), c = colAt(scroller.clientWidth);
  if (r > NR - 60 || c > NC - 5) { NR = Math.max(NR, r + 400); NC = Math.max(NC, c + 15); layoutChanged(); }
  draw();
  placeCharts();
  if (editing) placeEditor();
}, { passive: true });
new ResizeObserver(() => { layoutChanged(); draw(); }).observe(host);

const C = { grid: '#e2e0da', head: '#f4f2ed', headOn: '#dfe5f7', headText: '#5a6070', text: '#1b2230', paper: '#ffffff', sel: '#2747b8', selFill: 'rgba(39,71,184,.09)', err: '#c9452f' };
let showFormulas = false, showGrid = true;
function draw() {
  const dpr = window.devicePixelRatio || 1;
  const W = host.clientWidth, H = host.clientHeight;
  if (canvas.width !== Math.round(W * dpr) || canvas.height !== Math.round(H * dpr)) { canvas.width = Math.round(W * dpr); canvas.height = Math.round(H * dpr); canvas.style.width = W + 'px'; canvas.style.height = H + 'px'; }
  ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
  ctx.fillStyle = C.paper;
  ctx.fillRect(0, 0, W, H);
  if (!cur || !sh()) return;
  const { fr, fc } = frozen();
  const sx = scroller.scrollLeft, sy = scroller.scrollTop;
  const fw = colX[fc], fh = rowY[fr];
  // the four panes: frozen corner, frozen rows, frozen columns, the rest
  const c0 = Math.max(fc, findIn(colX, NC, sx + fw)), c1 = Math.min(NC - 1, findIn(colX, NC, sx + W - hw()));
  const r0 = Math.max(fr, findIn(rowY, NR, sy + fh)), r1 = Math.min(NR - 1, findIn(rowY, NR, sy + H - hh()));
  const panes = [];
  panes.push({ rs: r0, re: r1, cs: c0, ce: c1, x: hw() + fw, y: hh() + fh });
  if (fr) panes.push({ rs: 0, re: fr - 1, cs: c0, ce: c1, x: hw() + fw, y: hh() });
  if (fc) panes.push({ rs: r0, re: r1, cs: 0, ce: fc - 1, x: hw(), y: hh() + fh });
  if (fr && fc) panes.push({ rs: 0, re: fr - 1, cs: 0, ce: fc - 1, x: hw(), y: hh() });
  for (const p of panes) {
    ctx.save();
    ctx.beginPath(); ctx.rect(p.x, p.y, W - p.x, H - p.y); ctx.clip();
    drawCells(p, W);
    drawSelection(p);
    ctx.restore();
  }
  // the frozen lines
  ctx.fillStyle = '#b7b2a6';
  if (fr) ctx.fillRect(0, hh() + fh - 1, W, 2);
  if (fc) ctx.fillRect(hw() + fw - 1, 0, 2, H);
  drawHeaders(W, H, c0, c1, r0, r1);
}
function drawCells(p, W) {
  const cells = cellsOf(), fm = fmtOf();
  // fills
  for (let r = p.rs; r <= p.re; r++) {
    const y = screenY(r), h = rowY[r + 1] - rowY[r];
    for (let c = p.cs; c <= p.ce; c++) {
      const f = fm.get(key(r, c));
      if (f && f.bg) { ctx.fillStyle = f.bg; ctx.fillRect(screenX(c), y, colX[c + 1] - colX[c], h); }
    }
  }
  // the grid
  if (showGrid) {
    ctx.fillStyle = C.grid;
    for (let c = p.cs; c <= p.ce + 1; c++) ctx.fillRect(Math.round(screenX(c)) - 0.5, p.y, 1, screenY(p.re + 1) - p.y);
    for (let r = p.rs; r <= p.re + 1; r++) ctx.fillRect(p.x, Math.round(screenY(r)) - 0.5, screenX(p.ce + 1) - p.x, 1);
  }
  // what is in the cells; text runs on over empty cells to its right (and left, when centred or right)
  ctx.textBaseline = 'middle';
  for (let r = p.rs; r <= p.re; r++) {
    const y = screenY(r), h = rowY[r + 1] - rowY[r];
    // text from a cell left of the pane can run into it
    let cs = p.cs;
    while (cs > 0 && p.cs - cs < 6 && !cells.get(key(r, cs - 1))) cs--;
    if (cs > 0 && cells.get(key(r, cs - 1))) cs--;
    for (let c = cs; c <= p.ce; c++) {
      const raw = cells.get(key(r, c));
      if (!raw) continue;
      const f = fm.get(key(r, c)) || {};
      const s = showFormulas ? { t: raw } : shown(r, c);
      if (!s.t) continue;
      const x = screenX(c), w = colX[c + 1] - colX[c];
      ctx.font = fontOf(f);
      ctx.fillStyle = s.e ? C.err : f.c || C.text;
      const al = f.al || (s.n || s.b ? 'r' : s.e ? 'c' : 'l');
      const pad = 4 * Z;
      if (f.wr) { drawWrapped(s.t, x, y, w, h, al, f, pad); continue; }
      let tw = ctx.measureText(s.t).width;
      let text = s.t;
      if (s.n && tw > w - pad * 2 && !showFormulas) text = '#'.repeat(Math.max(1, Math.floor((w - pad * 2) / ctx.measureText('#').width)));
      tw = ctx.measureText(text).width;
      // how far it may run
      let left = x, right = x + w;
      if (tw > w - pad * 2 && !s.n) {
        if (al === 'l' || al === 'c') { let cc = c + 1; while (cc < NC && right - x < tw + pad * 2 && !cells.get(key(r, cc))) { right = screenX(cc) + colX[cc + 1] - colX[cc]; cc++; } }
        if (al === 'r' || al === 'c') { let cc = c - 1; while (cc >= 0 && right - left < tw + pad * 2 && !cells.get(key(r, cc))) { left = screenX(cc); cc--; } }
        if (right - left > w) {      // the empty cells it runs over: clear their grid lines under it
          ctx.fillStyle = f.bg || C.paper;
          if (!f.bg) ctx.fillRect(left + 1, y + 1, right - left - 2, h - 2);
          ctx.fillStyle = s.e ? C.err : f.c || C.text;
        }
      }
      const tx = al === 'r' ? right - pad - tw : al === 'c' ? (left + right) / 2 - tw / 2 : left + pad;
      const ty = f.va === 't' ? y + 4 * Z + ((f.fs || FONT_PX) * Z) / 2 : f.va === 'm' ? y + h / 2 : y + h - 4 * Z - ((f.fs || FONT_PX) * Z) / 2 + 1;
      const clipped = tw > right - left - pad;
      if (clipped) { ctx.save(); ctx.beginPath(); ctx.rect(left, y, right - left, h); ctx.clip(); }
      ctx.fillText(text, tx, ty);
      if (f.u || f.s) {
        const fs = (f.fs || FONT_PX) * Z;
        ctx.fillRect(tx, f.u ? ty + fs * 0.45 : ty, tw, Math.max(1, fs / 14));
        if (f.u && f.s) ctx.fillRect(tx, ty, tw, Math.max(1, fs / 14));
      }
      if (clipped) ctx.restore();
    }
  }
  // borders
  for (let r = p.rs; r <= p.re; r++) {
    for (let c = p.cs; c <= p.ce; c++) {
      const f = fm.get(key(r, c));
      if (!f || !f.bd) continue;
      const x = screenX(c), y = screenY(r), w = colX[c + 1] - colX[c], h = rowY[r + 1] - rowY[r];
      ctx.fillStyle = f.bc || '#1b2230';
      const t = Math.max(1, Math.round(Z * (f.bw || 1)));
      if (f.bd.includes('t')) ctx.fillRect(x - 0.5, y - 0.5, w + 1, t);
      if (f.bd.includes('b')) ctx.fillRect(x - 0.5, y + h - 0.5, w + 1, t);
      if (f.bd.includes('l')) ctx.fillRect(x - 0.5, y - 0.5, t, h + 1);
      if (f.bd.includes('r')) ctx.fillRect(x + w - 0.5, y - 0.5, t, h + 1);
    }
  }
}
function wrapLines(text, w) {
  const out = [];
  for (const para of String(text).split('\n')) {
    let line = '';
    for (const word of para.split(/(\s+)/)) {
      const t = line + word;
      if (line && ctx.measureText(t.trimEnd()).width > w) { out.push(line.trimEnd()); line = word.trimStart(); }
      else line = t;
    }
    out.push(line);
  }
  return out;
}
function drawWrapped(text, x, y, w, h, al, f, pad) {
  const lines = wrapLines(text, w - pad * 2);
  const lh = (f.fs || FONT_PX) * Z * 1.25;
  ctx.save(); ctx.beginPath(); ctx.rect(x, y, w, h); ctx.clip();
  let ty = f.va === 'b' ? y + h - pad - lh * (lines.length - 0.5) : f.va === 'm' ? y + h / 2 - lh * (lines.length - 1) / 2 : y + pad + lh / 2;
  for (const l of lines) {
    const tw = ctx.measureText(l).width;
    ctx.fillText(l, al === 'r' ? x + w - pad - tw : al === 'c' ? x + w / 2 - tw / 2 : x + pad, ty);
    ty += lh;
  }
  ctx.restore();
}
function drawSelection(p) {
  const g = rng();
  // other people's
  aw.getStates().forEach((st, cid) => {
    if (cid === doc.clientID || !st.cell || st.cell.s !== cur || !st.user) return;
    const q = st.cell;
    const a = cellRect(Math.min(q.r, q.r2), Math.min(q.c, q.c2)), b = cellRect(Math.max(q.r, q.r2), Math.max(q.c, q.c2));
    ctx.strokeStyle = st.user.color || '#e8590c'; ctx.lineWidth = 2;
    ctx.strokeRect(a.x + 1, a.y + 1, b.x + b.w - a.x - 2, b.y + b.h - a.y - 2);
    ctx.font = '600 ' + 10 * Math.max(1, Z) + 'px ' + FAMILY;
    const name = String(st.user.name || 'Guest').slice(0, 16), tw = ctx.measureText(name).width;
    ctx.fillStyle = st.user.color || '#e8590c';
    ctx.fillRect(a.x, a.y - 14, tw + 8, 14);
    ctx.fillStyle = '#fff'; ctx.textBaseline = 'middle';
    ctx.fillText(name, a.x + 4, a.y - 7);
  });
  if (!(g.r2 >= p.rs || g.r1 <= p.re)) return;
  const a = cellRect(g.r1, g.c1), b = cellRect(g.r2, g.c2);
  const x = a.x, y = a.y, w = b.x + b.w - a.x, h = b.y + b.h - a.y;
  if (g.r1 !== g.r2 || g.c1 !== g.c2) {
    const ac = cellRect(sel.r, sel.c);
    ctx.fillStyle = C.selFill;
    ctx.beginPath(); ctx.rect(x, y, w, h); ctx.rect(ac.x, ac.y, ac.w, ac.h); ctx.fill('evenodd');
  }
  if (pointing) {
    const pr = pointing.g, pa = cellRect(pr.r1, pr.c1), pb = cellRect(pr.r2, pr.c2);
    ctx.setLineDash([5, 3]); ctx.strokeStyle = '#e8590c'; ctx.lineWidth = 2;
    ctx.strokeRect(pa.x + 1, pa.y + 1, pb.x + pb.w - pa.x - 2, pb.y + pb.h - pa.y - 2);
    ctx.setLineDash([]);
  }
  if (copied && copied.id === cur && !editing) {
    const ca = cellRect(copied.r1, copied.c1), cb = cellRect(copied.r2, copied.c2);
    ctx.setLineDash([4, 3]); ctx.strokeStyle = C.sel; ctx.lineWidth = 1.5;
    ctx.strokeRect(ca.x + 1, ca.y + 1, cb.x + cb.w - ca.x - 2, cb.y + cb.h - ca.y - 2);
    ctx.setLineDash([]);
  }
  ctx.strokeStyle = C.sel; ctx.lineWidth = 2;
  ctx.strokeRect(x, y, w, h);
  if (fillDrag) {
    const fg = fillDrag.to, fa = cellRect(fg.r1, fg.c1), fb = cellRect(fg.r2, fg.c2);
    ctx.setLineDash([4, 3]); ctx.strokeStyle = '#555'; ctx.lineWidth = 1.5;
    ctx.strokeRect(fa.x, fa.y, fb.x + fb.w - fa.x, fb.y + fb.h - fa.y);
    ctx.setLineDash([]);
  }
  if (canEdit() && !editing) {   // the fill handle
    const s = 7 * Math.max(1, Z);
    ctx.fillStyle = C.sel; ctx.fillRect(x + w - s / 2, y + h - s / 2, s, s);
    ctx.fillStyle = C.paper; ctx.fillRect(x + w - s / 2 - 1, y + h - s / 2 - 1, s + 2, 1); ctx.fillRect(x + w - s / 2 - 1, y + h - s / 2 - 1, 1, s + 2);
  }
}
function drawHeaders(W, H, c0, c1, r0, r1) {
  const { fr, fc } = frozen();
  const g = rng();
  const font = '500 ' + 12 * Z + 'px ' + FAMILY;
  ctx.font = font; ctx.textBaseline = 'middle'; ctx.textAlign = 'center';
  // the column letters
  ctx.fillStyle = C.head; ctx.fillRect(0, 0, W, hh());
  const cols = []; for (let c = 0; c < fc; c++) cols.push(c); for (let c = c0; c <= c1; c++) cols.push(c);
  for (const c of cols) {
    const x = screenX(c), w = colX[c + 1] - colX[c];
    if (x + w < hw()) continue;
    if (c >= g.c1 && c <= g.c2) { ctx.fillStyle = g.r1 === 0 && g.r2 >= NR - 1 ? C.sel : C.headOn; ctx.fillRect(x, 0, w, hh()); }
    ctx.fillStyle = C.grid; ctx.fillRect(Math.round(x + w) - 0.5, 0, 1, hh());
    ctx.fillStyle = c >= g.c1 && c <= g.c2 && g.r1 === 0 && g.r2 >= NR - 1 ? '#fff' : C.headText;
    ctx.fillText(colName(c), x + w / 2, hh() / 2 + 1);
  }
  // the row numbers
  ctx.fillStyle = C.head; ctx.fillRect(0, hh(), hw(), H);
  const rows = []; for (let r = 0; r < fr; r++) rows.push(r); for (let r = r0; r <= r1; r++) rows.push(r);
  for (const r of rows) {
    const y = screenY(r), h = rowY[r + 1] - rowY[r];
    if (y + h < hh()) continue;
    if (r >= g.r1 && r <= g.r2) { ctx.fillStyle = g.c1 === 0 && g.c2 >= NC - 1 ? C.sel : C.headOn; ctx.fillRect(0, y, hw(), h); }
    ctx.fillStyle = C.grid; ctx.fillRect(0, Math.round(y + h) - 0.5, hw(), 1);
    ctx.fillStyle = r >= g.r1 && r <= g.r2 && g.c1 === 0 && g.c2 >= NC - 1 ? '#fff' : C.headText;
    ctx.fillText(String(r + 1), hw() / 2, y + h / 2 + 1);
  }
  ctx.fillStyle = C.head; ctx.fillRect(0, 0, hw(), hh());
  ctx.fillStyle = '#c9c4b8'; ctx.fillRect(hw() - 1, 0, 1, H); ctx.fillRect(0, hh() - 1, W, 1);
  // the corner: a small triangle, select all
  ctx.fillStyle = '#b7b2a6';
  ctx.beginPath(); ctx.moveTo(hw() - 4, hh() - 4); ctx.lineTo(hw() - 4, hh() - 14 * Z); ctx.lineTo(hw() - 14 * Z, hh() - 4); ctx.closePath(); ctx.fill();
  ctx.textAlign = 'left';
}

// ---- choosing cells -------------------------------------------------------------------------------
let editing = null;          // { r, c, id, orig, typed: started by typing (arrows then move on) }
let pointing = null;         // while writing a formula: the cells being pointed at { start, end, g }
let fillDrag = null, copied = null;
function select(r, c, r2, c2, keepScroll) {
  r = clamp(r, 0, 99999); c = clamp(c, 0, 1999);
  sel.r = r; sel.c = c; sel.r2 = r2 == null ? r : clamp(r2, 0, 99999); sel.c2 = c2 == null ? c : clamp(c2, 0, 1999);
  grow(Math.max(sel.r, sel.r2), Math.max(sel.c, sel.c2));
  if (!keepScroll) scrollToCell(sel.r2 === sel.r ? sel.r : sel.r2, sel.c2 === sel.c ? sel.c : sel.c2);
  selectionChanged();
}
function selectionChanged() {
  nameBox.value = rangeA1(rng());
  if (!editing) fx.value = rawAt(sel.r, sel.c);
  aw.setLocalStateField('cell', { s: cur, r: sel.r, c: sel.c, r2: sel.r2, c2: sel.c2 });
  updateStats();
  refreshToolbar();
  drawSoon();
}
function updateStats() {
  const g = rng();
  const n = (g.r2 - g.r1 + 1) * (g.c2 - g.c1 + 1);
  const box = $('stats');
  if (n < 2 || n > 200000) { box.textContent = ''; return; }
  let sum = 0, cnt = 0, nums = 0;
  const cells = cellsOf();
  if (!cells) return;
  cells.forEach((v, k) => {
    const [r, c] = unkey(k);
    if (r < g.r1 || r > g.r2 || c < g.c1 || c > g.c2 || v === '') return;
    cnt++;
    const x = valueAt(r, c);
    if (typeof x === 'number') { sum += x; nums++; }
  });
  box.textContent = nums ? 'Sum ' + general(Number(sum.toPrecision(12))) + ' · Average ' + general(Number((sum / nums).toPrecision(10))) + ' · Count ' + cnt : cnt ? 'Count ' + cnt : '';
}

// ---- writing in a cell ------------------------------------------------------------------------------
function startEdit(text, typed) {
  if (!canEdit() || !cur) return;
  const raw = rawAt(sel.r, sel.c);
  editing = { r: sel.r, c: sel.c, id: cur, orig: raw, typed: !!typed };
  sel.r2 = sel.r; sel.c2 = sel.c;
  ed.value = text != null ? text : raw;
  fx.value = ed.value;
  const f = fmtAt(sel.r, sel.c) || {};
  ed.style.font = fontOf(f);
  ed.style.color = f.c || C.text;
  ed.style.background = f.bg || C.paper;
  ed.style.textAlign = f.al === 'c' ? 'center' : f.al === 'r' ? 'right' : 'left';
  ed.classList.add('on');
  scrollToCell(sel.r, sel.c);
  placeEditor();
  if (document.activeElement !== fx) { ed.focus({ preventScroll: true }); ed.setSelectionRange(ed.value.length, ed.value.length); }
  drawSoon();
  fnHintUpdate();
}
function placeEditor() {
  if (!editing) return;
  if (editing.id !== cur) return;
  const rc = cellRect(editing.r, editing.c);
  const W = host.clientWidth;
  ed.style.left = rc.x + 'px';
  ed.style.top = rc.y + 'px';
  ed.style.minWidth = rc.w + 1 + 'px';
  ed.style.minHeight = rc.h + 1 + 'px';
  ed.style.maxWidth = Math.max(rc.w + 1, W - rc.x - 4) + 'px';
  ed.style.width = '0px';
  ed.style.width = Math.min(Math.max(rc.w + 1, ed.scrollWidth + 8), W - rc.x - 4) + 'px';
  ed.style.height = '0px';
  ed.style.height = Math.max(rc.h + 1, ed.scrollHeight) + 'px';
}
function commitEdit(dr, dc) {
  if (!editing) return;
  const { r, c, id, orig } = editing;
  let v = ed.value;
  if (v.startsWith('=')) v = closeParens(v);
  editing = null; pointing = null;
  ed.classList.remove('on');
  ed.value = '';
  $('fnHint').hidden = true;
  if (v !== orig && sh(id)) setCell(id, r, c, v);
  if (cur !== id) { cur = id; drawTabs(); layoutChanged(); }
  if (dr || dc) moveBy(dr, dc);
  else selectionChanged();
  if (!isTouch) scroller.focus({ preventScroll: true });
}
function cancelEdit() {
  if (!editing) return;
  editing = null; pointing = null;
  ed.classList.remove('on');
  ed.value = '';
  $('fnHint').hidden = true;
  selectionChanged();
}
function closeParens(f) {
  let depth = 0, inStr = false;
  for (const ch of f) { if (ch === '"') inStr = !inStr; else if (!inStr) { if (ch === '(') depth++; else if (ch === ')') depth--; } }
  return depth > 0 ? f + ')'.repeat(depth) : f;
}
function setCell(id, r, c, v) {
  change(() => {
    const m = cellsOf(id);
    if (v === '' || v == null) m.delete(key(r, c)); else m.set(key(r, c), String(v));
    // a typed percent, money or date keeps its look; a long text wraps when it has a line break
    if (typeof v === 'string' && v.includes('\n')) { const f = fmtAt(r, c, id) || {}; if (!f.wr) fmtOf(id).set(key(r, c), Object.assign({}, f, { wr: true })); }
  });
}
function moveBy(dr, dc) {
  select(sel.r + dr, sel.c + dc);
}
ed.addEventListener('input', () => { fx.value = ed.value; placeEditor(); fnHintUpdate(); if (!ed.value.startsWith('=')) pointing = null; });
fx.addEventListener('focus', () => {
  if (!canEdit()) { fx.blur(); return; }
  if (!editing) startEdit(null, false);
});
fx.addEventListener('input', () => { if (!editing) startEdit(fx.value, false); ed.value = fx.value; placeEditor(); fnHintUpdate(); });
fx.addEventListener('keydown', (e) => editKeys(e));
ed.addEventListener('keydown', (e) => editKeys(e));
function editKeys(e) {
  if (!editing) return;
  const hint = $('fnHint');
  if (!hint.hidden && (e.key === 'ArrowDown' || e.key === 'ArrowUp')) { e.preventDefault(); hintMove(e.key === 'ArrowDown' ? 1 : -1); return; }
  if (!hint.hidden && e.key === 'Tab') { e.preventDefault(); hintPick(); return; }
  if (e.key === 'Enter' && !e.altKey && !e.ctrlKey && !e.metaKey) { e.preventDefault(); commitEdit(e.shiftKey ? -1 : 1, 0); return; }
  if (e.key === 'Enter' && (e.altKey || e.ctrlKey || e.metaKey)) {
    e.preventDefault();
    const t = e.target, a = t.selectionStart, b = t.selectionEnd;
    t.value = t.value.slice(0, a) + '\n' + t.value.slice(b);
    t.setSelectionRange(a + 1, a + 1);
    t.dispatchEvent(new Event('input'));
    return;
  }
  if (e.key === 'Tab') { e.preventDefault(); commitEdit(0, e.shiftKey ? -1 : 1); return; }
  if (e.key === 'Escape') { e.preventDefault(); cancelEdit(); if (e.target === fx) fx.blur(); return; }
  if (editing.typed && e.target === ed && /^Arrow/.test(e.key) && !e.shiftKey && !ed.value.startsWith('=')) {
    e.preventDefault();
    commitEdit(e.key === 'ArrowDown' ? 1 : e.key === 'ArrowUp' ? -1 : 0, e.key === 'ArrowRight' ? 1 : e.key === 'ArrowLeft' ? -1 : 0);
  }
  if (e.key === 'F4' && ed.value.startsWith('=')) { e.preventDefault(); cycleDollar(e.target); }
}
// F4: A1 -> $A$1 -> A$1 -> $A1 -> A1 for the reference at the caret
function cycleDollar(t) {
  const pos = t.selectionStart, v = t.value;
  const re = /\$?[A-Z]{1,3}\$?\d+/gi;
  let m;
  while ((m = re.exec(v))) {
    if (pos >= m.index && pos <= m.index + m[0].length) {
      const bare = m[0].replace(/\$/g, ''), cm = /^[A-Z]+/i.exec(bare)[0], rm = bare.slice(cm.length);
      const states = [cm + rm, '$' + cm + '$' + rm, cm + '$' + rm, '$' + cm + rm];
      const i = states.indexOf(m[0]);
      const next = states[(i + 1) % 4];
      t.value = v.slice(0, m.index) + next + v.slice(m.index + m[0].length);
      t.setSelectionRange(m.index + next.length, m.index + next.length);
      t.dispatchEvent(new Event('input'));
      return;
    }
  }
}
// while writing a formula, tapping cells puts their names in
function canPoint() {
  if (!editing) return false;
  const t = document.activeElement === fx ? fx : ed;
  const v = t.value, pos = t.selectionStart;
  if (!v.startsWith('=')) return false;
  if (pointing && pos === pointing.end) return true;
  return /[=(,+\-*/^&<>:;\s]$/.test(v.slice(0, pos));
}
function pointAt(g, extend) {
  const t = document.activeElement === fx ? fx : ed;
  const id = editing.id;
  const ref = (cur !== id ? quoteSheet(sheetName(cur)) + '!' : '') + rangeA1(g);
  if (!pointing || !extend) {
    const pos = t.selectionStart;
    if (pointing && pos === pointing.end) pointing = { start: pointing.start, end: pointing.end, g };
    else pointing = { start: pos, end: pos, g };
  }
  pointing.g = g;
  t.value = t.value.slice(0, pointing.start) + ref + t.value.slice(pointing.end);
  pointing.end = pointing.start + ref.length;
  t.setSelectionRange(pointing.end, pointing.end);
  (t === fx ? ed : fx).value = t.value;
  placeEditor();
  drawSoon();
}
const quoteSheet = (n) => (/^[A-Za-z_][A-Za-z0-9_.]*$/.test(n) && !/^[A-Z]{1,3}\d+$/i.test(n) ? n : "'" + n.replace(/'/g, "''") + "'");

// ---- the functions list while writing a formula ------------------------------------------------
const FN_HELP = {
  SUM: ['SUM(number1, [number2], …)', 'Adds numbers or ranges'], AVERAGE: ['AVERAGE(number1, …)', 'The mean'], COUNT: ['COUNT(value1, …)', 'How many numbers'],
  COUNTA: ['COUNTA(value1, …)', 'How many cells are not empty'], MIN: ['MIN(number1, …)', 'The smallest'], MAX: ['MAX(number1, …)', 'The largest'],
  IF: ['IF(test, if true, [if false])', 'One of two values'], IFS: ['IFS(test1, value1, …)', 'The first value whose test is true'],
  IFERROR: ['IFERROR(value, if error)', 'A value, or another when it is an error'], AND: ['AND(test1, …)', 'TRUE when all are'], OR: ['OR(test1, …)', 'TRUE when any is'],
  VLOOKUP: ['VLOOKUP(search, range, column, [approximate])', 'Finds a row by its first column'], HLOOKUP: ['HLOOKUP(search, range, row, [approximate])', 'Finds a column by its first row'],
  XLOOKUP: ['XLOOKUP(search, look in, return, [if not found])', 'Finds and returns'], INDEX: ['INDEX(range, row, [column])', 'The value at a position'],
  MATCH: ['MATCH(search, range, [type])', 'The position of a value'], SUMIF: ['SUMIF(range, criterion, [sum range])', 'Adds where a test holds'],
  SUMIFS: ['SUMIFS(sum range, range1, criterion1, …)', 'Adds where all tests hold'], COUNTIF: ['COUNTIF(range, criterion)', 'Counts where a test holds'],
  COUNTIFS: ['COUNTIFS(range1, criterion1, …)', 'Counts where all tests hold'], AVERAGEIF: ['AVERAGEIF(range, criterion, [average range])', 'The mean where a test holds'],
  ROUND: ['ROUND(number, digits)', 'Rounds'], ROUNDUP: ['ROUNDUP(number, digits)', 'Rounds away from zero'], ROUNDDOWN: ['ROUNDDOWN(number, digits)', 'Rounds towards zero'],
  ABS: ['ABS(number)', 'Without its sign'], SQRT: ['SQRT(number)', 'Square root'], POWER: ['POWER(number, power)', 'A power'], MOD: ['MOD(number, divisor)', 'The remainder'],
  CONCATENATE: ['CONCATENATE(text1, …)', 'Joins texts'], CONCAT: ['CONCAT(text1, …)', 'Joins texts'], TEXTJOIN: ['TEXTJOIN(between, skip empty, text1, …)', 'Joins with a separator'],
  LEFT: ['LEFT(text, [count])', 'The first characters'], RIGHT: ['RIGHT(text, [count])', 'The last characters'], MID: ['MID(text, start, count)', 'Characters from the middle'],
  LEN: ['LEN(text)', 'How many characters'], UPPER: ['UPPER(text)', 'In capitals'], LOWER: ['LOWER(text)', 'In small letters'], PROPER: ['PROPER(text)', 'Each Word Capitalised'],
  TRIM: ['TRIM(text)', 'Without extra spaces'], SUBSTITUTE: ['SUBSTITUTE(text, old, new, [which])', 'Replaces text'], TEXT: ['TEXT(number, format)', 'A number as text'],
  TODAY: ['TODAY()', 'Today’s date'], NOW: ['NOW()', 'The date and time now'], DATE: ['DATE(year, month, day)', 'A date'], YEAR: ['YEAR(date)', 'The year'],
  MONTH: ['MONTH(date)', 'The month'], DAY: ['DAY(date)', 'The day of the month'], WEEKDAY: ['WEEKDAY(date, [type])', 'The day of the week'],
  DATEDIF: ['DATEDIF(start, end, unit)', 'Between two dates ("D", "M", "Y")'], NETWORKDAYS: ['NETWORKDAYS(start, end, [holidays])', 'Working days between'],
  EDATE: ['EDATE(date, months)', 'A date months later'], PMT: ['PMT(rate, periods, present value)', 'A loan’s payment'], FV: ['FV(rate, periods, payment, [pv])', 'Future value'],
  NPV: ['NPV(rate, value1, …)', 'Net present value'], RAND: ['RAND()', 'A random number 0–1'], RANDBETWEEN: ['RANDBETWEEN(low, high)', 'A random whole number'],
  MEDIAN: ['MEDIAN(number1, …)', 'The middle value'], MODE: ['MODE(number1, …)', 'The most common'], STDEV: ['STDEV(number1, …)', 'Standard deviation (sample)'],
  LARGE: ['LARGE(range, k)', 'The k-th largest'], SMALL: ['SMALL(range, k)', 'The k-th smallest'], RANK: ['RANK(number, range, [ascending])', 'Its place'],
  SUMPRODUCT: ['SUMPRODUCT(range1, range2, …)', 'Multiplies, then adds'], ISBLANK: ['ISBLANK(value)', 'TRUE when empty'], ISNUMBER: ['ISNUMBER(value)', 'TRUE for a number'],
  FILTER: ['FILTER(range, include)', 'The rows that pass'], SORT: ['SORT(range, [column], [ascending])', 'Sorted'], UNIQUE: ['UNIQUE(range)', 'Each value once'],
  PI: ['PI()', 'π'], SIN: ['SIN(angle in radians)', 'Sine'], COS: ['COS(angle)', 'Cosine'], LN: ['LN(number)', 'Natural logarithm'], LOG10: ['LOG10(number)', 'Logarithm base 10'],
  EXP: ['EXP(number)', 'e to a power'], INT: ['INT(number)', 'Rounds down to a whole number'], CEILING: ['CEILING(number, step)', 'Rounds up to a step'], FLOOR: ['FLOOR(number, step)', 'Rounds down to a step'],
};
let FN_NAMES = [];
try { FN_NAMES = HyperFormula.getRegisteredFunctionNames('enGB').slice().sort(); } catch (e) { FN_NAMES = Object.keys(FN_HELP).sort(); }
const FN_POPULAR = ['SUM', 'AVERAGE', 'IF', 'COUNT', 'MAX', 'MIN', 'VLOOKUP', 'XLOOKUP', 'COUNTIF', 'SUMIF', 'ROUND', 'TODAY', 'CONCATENATE', 'INDEX', 'MATCH', 'IFERROR'];
let hintList = [], hintAt = 0;
function fnHintUpdate() {
  const box = $('fnHint');
  const t = document.activeElement === fx ? fx : ed;
  const v = t.value, pos = t.selectionStart;
  if (!editing || !v.startsWith('=')) { box.hidden = true; return; }
  const before = v.slice(0, pos);
  const word = (/(?<![A-Za-z0-9_.$])([A-Za-z][A-Za-z0-9.]*)$/.exec(before) || [])[1];
  if (word && !/^[A-Z]{1,3}\d+$/i.test(word)) {
    const W = word.toUpperCase();
    hintList = FN_NAMES.filter((n) => n.startsWith(W)).sort((a, b) => (FN_POPULAR.indexOf(a) + 1 || 99) - (FN_POPULAR.indexOf(b) + 1 || 99) || a.localeCompare(b)).slice(0, 8);
    if (hintList.length && !(hintList.length === 1 && hintList[0] === W && before.endsWith('('))) {
      hintAt = 0;
      box.replaceChildren(...hintList.map((n, i) => {
        const b = button('', () => { hintAt = i; hintPick(); }, 'hintItem' + (i === 0 ? ' on' : ''));
        b.append(el('b', { text: n }), el('span', { text: (FN_HELP[n] || [])[1] || '' }));
        b.addEventListener('pointerdown', (e) => e.preventDefault());
        return b;
      }));
      placeHint();
      return;
    }
  }
  // inside a function's brackets: how to fill it in
  let depth = 0, inStr = false, fnName = null;
  for (let i = before.length - 1; i >= 0; i--) {
    const ch = before[i];
    if (ch === '"') inStr = !inStr;
    if (inStr) continue;
    if (ch === ')') depth++;
    else if (ch === '(') { if (depth === 0) { fnName = (/([A-Za-z][A-Za-z0-9.]*)$/.exec(before.slice(0, i)) || [])[1]; break; } depth--; }
  }
  const help = fnName && FN_HELP[fnName.toUpperCase()];
  if (help) { hintList = []; box.replaceChildren(el('div', { class: 'hintSig' }, el('b', { text: help[0] }), el('span', { text: help[1] }))); placeHint(); return; }
  box.hidden = true;
}
function placeHint() {
  const box = $('fnHint');
  box.hidden = false;
  if (document.activeElement === fx) { const r = fx.getBoundingClientRect(), hr = host.getBoundingClientRect(); box.style.left = Math.max(4, r.left - hr.left) + 'px'; box.style.top = '4px'; return; }
  const rc = cellRect(editing.r, editing.c);
  box.style.left = Math.min(rc.x, host.clientWidth - 280) + 'px';
  box.style.top = (rc.y + Math.max(rc.h, ed.offsetHeight) + 2) + 'px';
}
function hintMove(d) {
  if (!hintList.length) return;
  hintAt = (hintAt + d + hintList.length) % hintList.length;
  [...$('fnHint').children].forEach((b, i) => b.classList.toggle('on', i === hintAt));
}
function hintPick() {
  const name = hintList[hintAt];
  if (!name) return;
  const t = document.activeElement === fx ? fx : ed;
  const v = t.value, pos = t.selectionStart;
  const m = /([A-Za-z][A-Za-z0-9.]*)$/.exec(v.slice(0, pos));
  const start = pos - (m ? m[1].length : 0);
  const ins = name + '(';
  t.value = v.slice(0, start) + ins + v.slice(pos).replace(/^\(/, '');
  t.setSelectionRange(start + ins.length, start + ins.length);
  t.dispatchEvent(new Event('input'));
  t.focus();
}

// ---- pointer: choose, drag a range, fill, resize rows and columns -----------------------------------
const isTouch = matchMedia('(pointer: coarse)').matches;
let press = null, lastTap = { t: 0, r: -1, c: -1 };
function hitHeader(x, y) {
  if (y < hh() && x >= hw()) {
    const c = colAt(x), edge = screenX(c + 1), edge0 = screenX(c);
    const tol = isTouch ? 10 : 4;
    if (Math.abs(x - edge) <= tol) return { kind: 'colEdge', c };
    if (c > 0 && Math.abs(x - edge0) <= tol) return { kind: 'colEdge', c: c - 1 };
    return { kind: 'col', c };
  }
  if (x < hw() && y >= hh()) {
    const r = rowAt(y), edge = screenY(r + 1), edge0 = screenY(r);
    const tol = isTouch ? 8 : 3;
    if (Math.abs(y - edge) <= tol) return { kind: 'rowEdge', r };
    if (r > 0 && Math.abs(y - edge0) <= tol) return { kind: 'rowEdge', r: r - 1 };
    return { kind: 'row', r };
  }
  if (x < hw() && y < hh()) return { kind: 'all' };
  return null;
}
function nearFillHandle(x, y) {
  if (!canEdit() || editing) return false;
  const g = rng(), b = cellRect(g.r2, g.c2);
  const hx = b.x + b.w, hy = b.y + b.h, tol = isTouch ? 16 : 6;
  return Math.abs(x - hx) <= tol && Math.abs(y - hy) <= tol;
}
function local(e) { const r = host.getBoundingClientRect(); return { x: e.clientX - r.left, y: e.clientY - r.top }; }
scroller.addEventListener('pointerdown', (e) => {
  if (e.button > 0) return;
  closeMenu();
  const { x, y } = local(e);
  const hd = hitHeader(x, y);
  const touch = e.pointerType === 'touch';
  if (hd && (hd.kind === 'colEdge' || hd.kind === 'rowEdge') && canEdit()) {
    e.preventDefault();
    press = { kind: hd.kind, c: hd.c, r: hd.r, x, y, start: hd.kind === 'colEdge' ? colX[hd.c + 1] - colX[hd.c] : rowY[hd.r + 1] - rowY[hd.r], id: e.pointerId };
    scroller.setPointerCapture(e.pointerId);
    return;
  }
  if (nearFillHandle(x, y)) {
    e.preventDefault();
    press = { kind: 'fill', id: e.pointerId };
    fillDrag = { from: rng(), to: rng() };
    scroller.setPointerCapture(e.pointerId);
    return;
  }
  if (hd) {
    if (editing && !canPoint()) commitEdit(0, 0);
    if (hd.kind === 'all') { select(0, 0, NR - 1, NC - 1, true); sel.r = 0; sel.c = 0; return; }
    if (hd.kind === 'col') { const c0 = e.shiftKey ? sel.c : hd.c; select(0, c0, NR - 1, hd.c, true); }
    if (hd.kind === 'row') { const r0 = e.shiftKey ? sel.r : hd.r; select(r0, 0, hd.r, NC - 1, true); }
    if (!touch) { press = { kind: hd.kind, id: e.pointerId }; scroller.setPointerCapture(e.pointerId); }
    return;
  }
  const r = rowAt(y), c = colAt(x);
  if (editing && canPoint()) {
    e.preventDefault();
    pointAt({ r1: r, c1: c, r2: r, c2: c }, false);
    press = { kind: 'point', r, c, id: e.pointerId };
    scroller.setPointerCapture(e.pointerId);
    return;
  }
  if (touch) {
    // a finger scrolls; a tap chooses (on pointerup); holding still chooses a range by dragging
    press = { kind: 'touch', x, y, r, c, t: Date.now(), id: e.pointerId, moved: false };
    press.hold = setTimeout(() => {
      if (!press || press.moved) return;
      press.kind = 'range';
      if (editing) commitEdit(0, 0);
      select(r, c, r, c, true);
      if (navigator.vibrate) navigator.vibrate(8);
      scroller.style.touchAction = 'none';
    }, 420);
    return;
  }
  e.preventDefault();
  if (editing) commitEdit(0, 0);
  if (e.shiftKey) select(sel.r, sel.c, r, c, true);
  else select(r, c, r, c, true);
  press = { kind: 'range', id: e.pointerId };
  scroller.setPointerCapture(e.pointerId);
  scroller.focus({ preventScroll: true });
  const now = Date.now();
  if (now - lastTap.t < 400 && lastTap.r === r && lastTap.c === c && canEdit()) { startEdit(null, false); press = null; }
  lastTap = { t: now, r, c };
});
scroller.addEventListener('pointermove', (e) => {
  const { x, y } = local(e);
  if (!press) {
    if (e.pointerType === 'mouse') {
      const hd = hitHeader(x, y);
      scroller.style.cursor = hd && hd.kind === 'colEdge' ? 'col-resize' : hd && hd.kind === 'rowEdge' ? 'row-resize' : nearFillHandle(x, y) ? 'crosshair' : 'cell';
    }
    return;
  }
  if (press.id !== e.pointerId) return;
  if (press.kind === 'touch') { if (Math.hypot(x - press.x, y - press.y) > 8) { press.moved = true; clearTimeout(press.hold); } return; }
  if (press.kind === 'colEdge' || press.kind === 'rowEdge') {
    const d = press.kind === 'colEdge' ? x - press.x : y - press.y;
    press.size = Math.max(press.kind === 'colEdge' ? 16 : 12, press.start + d);
    // show it at once; it is kept when let go
    const s = sh(), map = s.get(press.kind === 'colEdge' ? 'cw' : 'rh');
    press.live = press.live || new Map();
    const idx = press.kind === 'colEdge' ? press.c : press.r;
    if (press.kind === 'colEdge') { const old = colX[idx + 1] - colX[idx]; const dd = press.size - old; for (let i = idx + 1; i <= NC; i++) colX[i] += dd; }
    else { const old = rowY[idx + 1] - rowY[idx]; const dd = press.size - old; for (let i = idx + 1; i <= NR; i++) rowY[i] += dd; }
    void map;
    draw();
    return;
  }
  autoScroll(x, y);
  const r = rowAt(y), c = colAt(x);
  if (press.kind === 'range') { if (r !== sel.r2 || c !== sel.c2) select(sel.r, sel.c, r, c, true); }
  else if (press.kind === 'col') { const c2 = colAt(x); if (c2 !== sel.c2) select(0, sel.c, NR - 1, c2, true); }
  else if (press.kind === 'row') { const r2 = rowAt(y); if (r2 !== sel.r2) select(sel.r, 0, r2, NC - 1, true); }
  else if (press.kind === 'point') { pointAt({ r1: Math.min(press.r, r), c1: Math.min(press.c, c), r2: Math.max(press.r, r), c2: Math.max(press.c, c) }, true); }
  else if (press.kind === 'fill') {
    const f = fillDrag.from;
    const down = r > f.r2 ? r - f.r2 : r < f.r1 ? r - f.r1 : 0, right = c > f.c2 ? c - f.c2 : c < f.c1 ? c - f.c1 : 0;
    if (Math.abs(down) >= Math.abs(right)) fillDrag.to = { r1: Math.min(f.r1, r), r2: Math.max(f.r2, r), c1: f.c1, c2: f.c2 };
    else fillDrag.to = { r1: f.r1, r2: f.r2, c1: Math.min(f.c1, c), c2: Math.max(f.c2, c) };
    drawSoon();
  }
});
let scrollTimer = 0;
function autoScroll(x, y) {
  clearInterval(scrollTimer);
  const W = host.clientWidth, H = host.clientHeight;
  const dx = x > W - 20 ? 20 : x < hw() + 4 && press && press.kind !== 'row' ? -20 : 0;
  const dy = y > H - 20 ? 20 : y < hh() + 4 && press && press.kind !== 'col' ? -20 : 0;
  if (dx || dy) scrollTimer = setInterval(() => { scroller.scrollLeft += dx; scroller.scrollTop += dy; }, 40);
}
function endPress(e) {
  clearInterval(scrollTimer);
  if (!press || press.id !== e.pointerId) return;
  const p = press;
  press = null;
  scroller.style.touchAction = '';
  clearTimeout(p.hold);
  if (p.kind === 'touch' && !p.moved && e.type === 'pointerup') {
    if (editing) commitEdit(0, 0);
    const now = Date.now();
    const again = (p.r === sel.r && p.c === sel.c && sel.r === sel.r2 && sel.c === sel.c2) || (now - lastTap.t < 400 && lastTap.r === p.r && lastTap.c === p.c);
    select(p.r, p.c, p.r, p.c, true);
    if (again && canEdit()) startEdit(null, false);
    lastTap = { t: now, r: p.r, c: p.c };
    return;
  }
  if ((p.kind === 'colEdge' || p.kind === 'rowEdge') && p.size != null) {
    const map = sh().get(p.kind === 'colEdge' ? 'cw' : 'rh');
    const idx = String(p.kind === 'colEdge' ? p.c : p.r);
    const g = rng();
    const whole = p.kind === 'colEdge' ? g.r1 === 0 && g.r2 >= NR - 1 && p.c >= g.c1 && p.c <= g.c2 : g.c1 === 0 && g.c2 >= NC - 1 && p.r >= g.r1 && p.r <= g.r2;
    const v = Math.round(p.size / Z);
    change(() => {
      if (whole) for (let i = p.kind === 'colEdge' ? g.c1 : g.r1; i <= (p.kind === 'colEdge' ? g.c2 : g.r2); i++) map.set(String(i), v);
      else map.set(idx, v);
    });
    return;
  }
  if (p.kind === 'colEdge' || p.kind === 'rowEdge') {     // a tap (or double tap) on the edge: fit it to what is in it
    const now = Date.now();
    if (now - (lastTap.edge || 0) < 400) autoFit(p.kind === 'colEdge' ? 'c' : 'r', p.kind === 'colEdge' ? p.c : p.r);
    lastTap.edge = now;
    return;
  }
  if (p.kind === 'fill' && fillDrag) {
    const f = fillDrag;
    fillDrag = null;
    if (f.to.r1 !== f.from.r1 || f.to.r2 !== f.from.r2 || f.to.c1 !== f.from.c1 || f.to.c2 !== f.from.c2) fillSeries(f.from, f.to);
    drawSoon();
  }
}
scroller.addEventListener('pointerup', endPress);
scroller.addEventListener('pointercancel', endPress);
scroller.addEventListener('dblclick', (e) => {
  const { x, y } = local(e);
  const hd = hitHeader(x, y);
  if (hd && hd.kind === 'colEdge') autoFit('c', hd.c);
  else if (hd && hd.kind === 'rowEdge') autoFit('r', hd.r);
});
scroller.addEventListener('contextmenu', (e) => {
  e.preventDefault();
  const { x, y } = local(e);
  const hd = hitHeader(x, y);
  if (!hd) {
    const r = rowAt(y), c = colAt(x), g = rng();
    if (r < g.r1 || r > g.r2 || c < g.c1 || c > g.c2) select(r, c, r, c, true);
  }
  openMenu(null, cellMenu(hd && hd.kind), { x: e.clientX, y: e.clientY });
});
function autoFit(kind, i) {
  if (!canEdit()) return;
  const cells = cellsOf();
  let best = 0;
  cells.forEach((v, k) => {
    const [r, c] = unkey(k);
    if ((kind === 'c' ? c : r) !== i) return;
    const f = fmtAt(r, c) || {};
    ctx.font = fontOf(Object.assign({}, f, {}));
    if (kind === 'c') best = Math.max(best, ctx.measureText(shown(r, c).t).width / Z + 12);
    else best = Math.max(best, (f.fs || FONT_PX) * 1.25 * (f.wr ? wrapLines(shown(r, c).t, (colX[c + 1] - colX[c]) - 8).length : String(shown(r, c).t).split('\n').length) + 8);
  });
  change(() => sh().get(kind === 'c' ? 'cw' : 'rh').set(String(i), Math.round(Math.max(kind === 'c' ? 40 : DEF_H, Math.min(kind === 'c' ? 600 : 400, best || (kind === 'c' ? DEF_W : DEF_H))))));
}

// ---- keys -----------------------------------------------------------------------------------------
function edgeJump(dr, dc) {
  // Ctrl+arrow: to the end of the run of filled cells, or the next filled one
  const cells = cellsOf();
  const has = (r, c) => !!cells.get(key(r, c));
  let r = sel.r2, c = sel.c2;
  const nr = () => r + dr, nc = () => c + dc;
  const inside = (rr, cc) => rr >= 0 && cc >= 0 && rr < Math.max(NR, 1) && cc < Math.max(NC, 1);
  if (!inside(nr(), nc())) return [r, c];
  if (has(r, c) && has(nr(), nc())) { while (inside(nr(), nc()) && has(nr(), nc())) { r = nr(); c = nc(); } return [r, c]; }
  r = nr(); c = nc();
  const u = used.get(cur) || { r: 0, c: 0 };
  while (inside(nr(), nc()) && !has(r, c) && (dr > 0 ? r <= u.r : dr < 0 ? r > 0 : dc > 0 ? c <= u.c : c > 0)) { r = nr(); c = nc(); }
  return [clamp(r, 0, NR - 1), clamp(c, 0, NC - 1)];
}
document.addEventListener('keydown', (e) => {
  if (document.querySelector('.modalBack') || document.querySelector('.menuPop')) return;
  const t = e.target;
  if (t === ed || t === fx) return;
  if (t && (t.tagName === 'INPUT' || t.tagName === 'TEXTAREA' || t.tagName === 'SELECT' || t.isContentEditable) && t !== scroller) return;
  const mod = modKey(e);
  if (mod && !e.altKey) {
    const k = e.key.toLowerCase();
    if (k === 'z') { e.preventDefault(); if (e.shiftKey) redo(); else undo(); return; }
    if (k === 'y') { e.preventDefault(); redo(); return; }
    if (k === 'b' || k === 'i' || k === 'u') { e.preventDefault(); toggleLook(k === 'u' ? 'u' : k); return; }
    if (k === 'a') { e.preventDefault(); select(0, 0, NR - 1, NC - 1, true); sel.r = 0; sel.c = 0; return; }
    if (k === 'f' || k === 'h') { e.preventDefault(); findDialog(k === 'h'); return; }
    if (k === 'p') { e.preventDefault(); printSheet(); return; }
    if (k === '`') { e.preventDefault(); showFormulas = !showFormulas; drawSoon(); return; }
    if (k === 'enter') return;
    if (/^arrow/.test(k)) {
      e.preventDefault();
      const [r, c] = edgeJump(k === 'arrowdown' ? 1 : k === 'arrowup' ? -1 : 0, k === 'arrowright' ? 1 : k === 'arrowleft' ? -1 : 0);
      if (e.shiftKey) select(sel.r, sel.c, r, c); else select(r, c);
      return;
    }
    if (k === 'home') { e.preventDefault(); select(0, 0); return; }
    if (k === 'end') { e.preventDefault(); const u = used.get(cur) || { r: 0, c: 0 }; select(Math.max(0, u.r), Math.max(0, u.c)); return; }
    if (k === ';') { e.preventDefault(); const d = new Date(); setCell(cur, sel.r, sel.c, d.getFullYear() + '-' + pad2(d.getMonth() + 1) + '-' + pad2(d.getDate())); selectionChanged(); return; }
    return;
  }
  const arrows = { ArrowDown: [1, 0], ArrowUp: [-1, 0], ArrowRight: [0, 1], ArrowLeft: [0, -1] };
  if (arrows[e.key]) {
    e.preventDefault();
    const [dr, dc] = arrows[e.key];
    if (e.shiftKey) select(sel.r, sel.c, sel.r2 + dr, sel.c2 + dc);
    else moveBy(dr, dc);
    return;
  }
  if (!cur) return;
  switch (e.key) {
    case 'Enter': e.preventDefault(); if (e.shiftKey) moveBy(-1, 0); else moveBy(1, 0); return;
    case 'Tab': e.preventDefault(); moveBy(0, e.shiftKey ? -1 : 1); return;
    case 'F2': e.preventDefault(); startEdit(null, false); return;
    case 'Delete': case 'Backspace': e.preventDefault(); clearRange(rng(), 'contents'); return;
    case 'Home': e.preventDefault(); select(sel.r, 0); return;
    case 'PageDown': case 'PageUp': {
      e.preventDefault();
      const rows = Math.max(1, Math.floor((host.clientHeight - hh()) / (DEF_H * Z)) - 1);
      moveBy(e.key === 'PageDown' ? rows : -rows, 0);
      return;
    }
    case 'Escape': if (copied) { copied = null; drawSoon(); } return;
    default: break;
  }
  if (e.key.length === 1 && !e.altKey && canEdit()) {
    // typing replaces what is in the cell
    e.preventDefault();
    startEdit(e.key, true);
  }
});
// a hardware keyboard with nothing focused types into the hidden editor: start writing
ed.addEventListener('beforeinput', () => { if (!editing && canEdit()) { startEdit('', true); } });

// ---- undo -----------------------------------------------------------------------------------------
const undoMgr = new Y.UndoManager([sheetsY, order], { trackedOrigins: new Set([LOCAL]), captureTimeout: 0 });
undoMgr.on('stack-item-added', (ev) => { ev.stackItem.meta.set('sel', { s: cur, r: sel.r, c: sel.c, r2: sel.r2, c2: sel.c2 }); refreshToolbar(); });
undoMgr.on('stack-item-popped', (ev) => {
  const s = ev.stackItem.meta.get('sel');
  if (s && sh(s.s)) { if (s.s !== cur) { cur = s.s; drawTabs(); layoutChanged(); } select(s.r, s.c, s.r2, s.c2); }
  refreshToolbar();
});
function undo() { if (editing) cancelEdit(); rebuildPending = true; undoMgr.undo(); rebuildPending = false; }
function redo() { if (editing) cancelEdit(); rebuildPending = true; undoMgr.redo(); rebuildPending = false; }

// ---- changing cells: contents and looks ---------------------------------------------------------
function eachInRange(g, fn, onlyFilled) {
  if (onlyFilled || (g.r2 - g.r1 + 1) * (g.c2 - g.c1 + 1) > 50000) {
    const seen = new Set();
    for (const m of [cellsOf(), fmtOf()]) m.forEach((v, k) => { if (seen.has(k)) return; seen.add(k); const [r, c] = unkey(k); if (r >= g.r1 && r <= g.r2 && c >= g.c1 && c <= g.c2) fn(r, c); });
    return;
  }
  for (let r = g.r1; r <= g.r2; r++) for (let c = g.c1; c <= g.c2; c++) fn(r, c);
}
function clearRange(g, what) {
  if (!canEdit()) return;
  change(() => eachInRange(g, (r, c) => {
    if (what !== 'formats') cellsOf().delete(key(r, c));
    if (what !== 'contents') fmtOf().delete(key(r, c));
  }, true));
}
// change the look of every chosen cell (a whole row or column: only cells with something in, and the empty ones of the range on screen)
function setLook(patch) {
  if (!canEdit() || !cur) return;
  const g = rng();
  const big = (g.r2 - g.r1 + 1) * (g.c2 - g.c1 + 1) > 20000;
  change(() => {
    const fm = fmtOf();
    const apply = (r, c) => {
      const k = key(r, c);
      const f = Object.assign({}, fm.get(k) || {}, typeof patch === 'function' ? patch(fm.get(k) || {}, r, c) : patch);
      for (const p of Object.keys(f)) if (f[p] == null || f[p] === false || f[p] === '') delete f[p];
      if (Object.keys(f).length) fm.set(k, f); else fm.delete(k);
    };
    if (big) {
      eachInRange(g, apply, true);
      const r2 = Math.min(g.r2, Math.max(g.r1 + 60, (used.get(cur) || { r: 0 }).r)), c2 = Math.min(g.c2, Math.max(g.c1 + 30, (used.get(cur) || { c: 0 }).c));
      for (let r = g.r1; r <= r2; r++) for (let c = g.c1; c <= c2; c++) if (!fm.get(key(r, c))) apply(r, c);
    } else eachInRange(g, apply);
  });
  if (editing) { const f = fmtAt(editing.r, editing.c) || {}; ed.style.font = fontOf(f); }
}
function toggleLook(p) {
  const f = fmtAt(sel.r, sel.c) || {};
  setLook({ [p]: !f[p] });
}
function bumpDecimals(d) {
  setLook((f, r, c) => {
    const s = shown(r, c);
    let dp = f.dp;
    if (dp == null) { const m = /\.(\d+)/.exec(String(s.t).replace(/[^\d.]/g, '')); dp = m ? m[1].length : 0; }
    return { dp: clamp(dp + d, 0, 10), nf: f.nf && f.nf !== 'auto' ? f.nf : (typeAt(r, c) === 'NUMBER_PERCENT' ? 'pct' : 'num') };
  });
}
function setBorders(kind) {
  const g = rng();
  setLook((f, r, c) => {
    if (kind === 'none') return { bd: null };
    const has = new Set((f.bd || '').split(''));
    const add = (x) => has.add(x);
    if (kind === 'all') ['t', 'b', 'l', 'r'].forEach(add);
    if (kind === 'out' || kind === 'top') { if (r === g.r1) add('t'); }
    if (kind === 'out' || kind === 'bottom') { if (r === g.r2) add('b'); }
    if (kind === 'out' || kind === 'left') { if (c === g.c1) add('l'); }
    if (kind === 'out' || kind === 'right') { if (c === g.c2) add('r'); }
    if (kind === 'thickBottom') { if (r === g.r2) add('b'); return { bd: [...has].join(''), bw: 2 }; }
    return { bd: [...has].join('') };
  });
}

// ---- rows and columns in and out ---------------------------------------------------------------
// HyperFormula moves the references in every formula; the shared document then gets the moved cells
function restructure(hfOp, moveFn, extra) {
  if (!canEdit()) return;
  const formulas = [];
  for (const id of order.toArray()) cellsOf(id).forEach((v, k) => { if (typeof v === 'string' && v[0] === '=') formulas.push([id, k]); });
  let ok = true;
  try { hfOp(); } catch (e) { ok = false; console.warn(e); }
  rebuildPending = true;
  change(() => {
    if (moveFn) moveFn();
    if (ok) for (const [id, k] of formulas) {
      let [r, c] = unkey(k);
      const at = id === cur && moveFn ? moveFn.pos(r, c) : [r, c];
      if (!at || hfId.get(id) == null) continue;
      [r, c] = at;
      let f;
      try { f = hf.getCellFormula({ sheet: hfId.get(id), row: r, col: c }); } catch (e) { f = null; }
      if (f && f !== rawAt(r, c, id)) cellsOf(id).set(key(r, c), f);
    }
    if (extra) extra();
  });
  rebuildPending = false;
  rebuild();
  layoutChanged();
  selectionChanged();
}
// move the current sheet's cells, looks, sizes: pos(r, c) -> [r, c] or null (gone)
function mover(axis, at, n) {
  const pos = (r, c) => {
    const v = axis === 'r' ? r : c;
    let nv = v;
    if (n > 0) { if (v >= at) nv = v + n; }
    else { if (v >= at && v < at - n) return null; if (v >= at - n) nv = v + n; }
    return axis === 'r' ? [nv, c] : [r, nv];
  };
  const fn = () => {
    for (const m of [cellsOf(), fmtOf()]) {
      const moves = [];
      m.forEach((v, k) => { const [r, c] = unkey(k); const p = pos(r, c); if (!p) moves.push([k, null, v]); else if (p[0] !== r || p[1] !== c) moves.push([k, key(p[0], p[1]), v]); });
      for (const [k] of moves) m.delete(k);
      for (const [, nk, v] of moves) if (nk) m.set(nk, v);
    }
    const sizes = sh().get(axis === 'r' ? 'rh' : 'cw');
    const sm = [];
    sizes.forEach((v, k) => { const i = +k; const p = axis === 'r' ? pos(i, 0) : pos(0, i); const ni = p ? (axis === 'r' ? p[0] : p[1]) : null; if (ni !== i) sm.push([k, ni, v]); });
    for (const [k] of sm) sizes.delete(k);
    for (const [, ni, v] of sm) if (ni != null) sizes.set(String(ni), v);
    const s = sh(), fk = axis === 'r' ? 'fr' : 'fc', fv = s.get(fk) || 0;
    if (fv > at) s.set(fk, Math.max(at, fv + n));
  };
  fn.pos = pos;
  return fn;
}
function insertRows(at, n) {
  const s = hfId.get(cur);
  restructure(() => { const h = hf.getSheetDimensions(s).height; if (at <= h) hf.addRows(s, [at, n]); }, mover('r', at, n));
}
function deleteRows(at, n) {
  const s = hfId.get(cur);
  restructure(() => { const h = hf.getSheetDimensions(s).height; if (at < h) hf.removeRows(s, [at, Math.min(n, h - at)]); }, mover('r', at, -n));
}
function insertCols(at, n) {
  const s = hfId.get(cur);
  restructure(() => { const w = hf.getSheetDimensions(s).width; if (at <= w) hf.addColumns(s, [at, n]); }, mover('c', at, n));
}
function deleteCols(at, n) {
  const s = hfId.get(cur);
  restructure(() => { const w = hf.getSheetDimensions(s).width; if (at < w) hf.removeColumns(s, [at, Math.min(n, w - at)]); }, mover('c', at, -n));
}
// insert cells and push the others down or right (and the opposite)
function shiftCells(dir) {
  const g = rng(), s = hfId.get(cur);
  const h = g.r2 - g.r1 + 1, w = g.c2 - g.c1 + 1;
  const inBand = (r, c) => (dir === 'down' || dir === 'up' ? c >= g.c1 && c <= g.c2 : r >= g.r1 && r <= g.r2);
  const pos = (r, c) => {
    if (!inBand(r, c)) return [r, c];
    if (dir === 'down') return r >= g.r1 ? [r + h, c] : [r, c];
    if (dir === 'right') return c >= g.c1 ? [r, c + w] : [r, c];
    if (dir === 'up') { if (r >= g.r1 && r <= g.r2) return null; return r > g.r2 ? [r - h, c] : [r, c]; }
    if (c >= g.c1 && c <= g.c2) return null;
    return c > g.c2 ? [r, c - w] : [r, c];
  };
  const fn = () => {
    for (const m of [cellsOf(), fmtOf()]) {
      const moves = [];
      m.forEach((v, k) => { const [r, c] = unkey(k); const p = pos(r, c); if (!p) moves.push([k, null, v]); else if (p[0] !== r || p[1] !== c) moves.push([k, key(p[0], p[1]), v]); });
      for (const [k] of moves) m.delete(k);
      for (const [, nk, v] of moves) if (nk) m.set(nk, v);
    }
  };
  fn.pos = pos;
  restructure(() => {
    const dims = hf.getSheetDimensions(s);
    const src = dir === 'down' ? { r1: g.r1, c1: g.c1, r2: Math.max(g.r1, dims.height - 1), c2: g.c2 } : dir === 'right' ? { r1: g.r1, c1: g.c1, r2: g.r2, c2: Math.max(g.c1, dims.width - 1) }
      : dir === 'up' ? { r1: g.r2 + 1, c1: g.c1, r2: Math.max(g.r2 + 1, dims.height - 1), c2: g.c2 } : { r1: g.r1, c1: g.c2 + 1, r2: g.r2, c2: Math.max(g.c2 + 1, dims.width - 1) };
    const to = dir === 'down' ? { r: g.r1 + h, c: g.c1 } : dir === 'right' ? { r: g.r1, c: g.c1 + w } : { r: g.r1, c: g.c1 };
    if (dir === 'up' || dir === 'left') hf.setCellContents({ sheet: s, row: g.r1, col: g.c1 }, Array.from({ length: h }, () => Array(w).fill(null)));
    if ((dir === 'down' && g.r1 < dims.height) || (dir === 'right' && g.c1 < dims.width) || dir === 'up' || dir === 'left') {
      hf.moveCells({ start: { sheet: s, row: src.r1, col: src.c1 }, end: { sheet: s, row: src.r2, col: src.c2 } }, { sheet: s, row: to.r, col: to.c });
    }
  }, fn);
}

// ---- copy, cut, paste ---------------------------------------------------------------------------
function rangeData(g) {
  const rows = [];
  for (let r = g.r1; r <= g.r2; r++) {
    const row = [];
    for (let c = g.c1; c <= g.c2; c++) row.push({ raw: rawAt(r, c), fmt: fmtAt(r, c), shown: shown(r, c).t });
    rows.push(row);
  }
  return rows;
}
function usedClip(g) {
  const u = used.get(cur) || { r: 0, c: 0 };
  return { r1: g.r1, c1: g.c1, r2: Math.min(g.r2, Math.max(g.r1, u.r)), c2: Math.min(g.c2, Math.max(g.c1, u.c)) };
}
const tsvCell = (s) => (/[\t\n"]/.test(s) ? '"' + s.replace(/"/g, '""') + '"' : s);
function copyRange(cut) {
  const g = usedClip(rng());
  const data = rangeData(g);
  const tsv = data.map((row) => row.map((x) => tsvCell(String(x.shown))).join('\t')).join('\n');
  const html = '<table>' + data.map((row) => '<tr>' + row.map((x) => '<td>' + xmlEsc(String(x.shown)) + '</td>').join('') + '</tr>').join('') + '</table>';
  copied = Object.assign({ id: cur, data, tsv, cut: !!cut }, g);
  drawSoon();
  return { tsv, html };
}
function pasteData(data, asValues) {
  if (!canEdit()) return;
  const g = rng();
  const h = data.length, w = Math.max(...data.map((r) => r.length));
  if (!h || !w) return;
  // one cell copied into a bigger range: into every cell; a range: once (or as many times as fit evenly)
  const reps = (n, m) => (m % n === 0 ? m / n : 1);
  const rr = reps(h, g.r2 - g.r1 + 1), rc = reps(w, g.c2 - g.c1 + 1);
  const src = copied && copied.data === data ? copied : null;
  change(() => {
    for (let i = 0; i < h * rr; i++) for (let j = 0; j < w * rc; j++) {
      const x = data[i % h][j % w];
      if (!x) continue;
      const r = g.r1 + i, c = g.c1 + j;
      let raw = x.raw;
      if (asValues) raw = x.shown != null ? String(x.shown) : raw;
      else if (src && raw && raw[0] === '=') raw = shiftFormula(raw, r - (src.r1 + (i % h)), c - (src.c1 + (j % w)));
      if (raw === '' || raw == null) cellsOf().delete(key(r, c)); else cellsOf().set(key(r, c), raw);
      if (!asValues && x.fmt !== undefined) { if (x.fmt) fmtOf().set(key(r, c), x.fmt); else fmtOf().delete(key(r, c)); }
    }
    if (src && src.cut && sh(src.id)) {
      for (let r = src.r1; r <= src.r2; r++) for (let c = src.c1; c <= src.c2; c++) {
        const inside = src.id === cur && r >= g.r1 && r < g.r1 + h && c >= g.c1 && c < g.c1 + w;
        if (!inside) { cellsOf(src.id).delete(key(r, c)); fmtOf(src.id).delete(key(r, c)); }
      }
    }
  });
  if (src && src.cut) copied = null;
  select(g.r1, g.c1, g.r1 + h * rr - 1, g.c1 + w * rc - 1, true);
}
function parseTsv(text) {
  text = text.replace(/\r\n?/g, '\n').replace(/\n$/, '');
  const rows = [[]];
  let i = 0, cell = '';
  const delim = text.includes('\t') ? '\t' : null;
  while (i < text.length) {
    const ch = text[i];
    if (ch === '"' && cell === '') {
      let j = i + 1, s = '';
      while (j < text.length) { if (text[j] === '"') { if (text[j + 1] === '"') { s += '"'; j += 2; continue; } break; } s += text[j++]; }
      if (j < text.length && (j + 1 >= text.length || text[j + 1] === delim || text[j + 1] === '\n')) { cell = s; i = j + 1; continue; }
    }
    if (delim && ch === delim) { rows[rows.length - 1].push(cell); cell = ''; i++; continue; }
    if (ch === '\n') { rows[rows.length - 1].push(cell); rows.push([]); cell = ''; i++; continue; }
    cell += ch; i++;
  }
  rows[rows.length - 1].push(cell);
  return rows.map((r) => r.map((v) => ({ raw: v.trim() === '' ? '' : v })));
}
document.addEventListener('copy', (e) => {
  if (editing || isTextField(e.target)) return;
  const { tsv, html } = copyRange(false);
  e.clipboardData.setData('text/plain', tsv);
  e.clipboardData.setData('text/html', html);
  e.preventDefault();
});
document.addEventListener('cut', (e) => {
  if (editing || isTextField(e.target) || !canEdit()) return;
  const { tsv, html } = copyRange(true);
  e.clipboardData.setData('text/plain', tsv);
  e.clipboardData.setData('text/html', html);
  e.preventDefault();
});
document.addEventListener('paste', (e) => {
  if (editing || isTextField(e.target) || !canEdit()) return;
  const text = e.clipboardData.getData('text/plain');
  e.preventDefault();
  if (copied && text.replace(/\r/g, '') === copied.tsv) pasteData(copied.data);
  else if (text) pasteData(parseTsv(text));
});
const isTextField = (t) => t && t !== scroller && (t.tagName === 'INPUT' || t.tagName === 'TEXTAREA' || t.isContentEditable);
async function menuCopy(cut) {
  const { tsv } = copyRange(cut);
  try { await navigator.clipboard.writeText(tsv); toast(cut ? 'Cut: paste it where it goes' : 'Copied'); } catch (e) { toast('Copied here: paste with the menu'); }
}
async function menuPaste(asValues) {
  let text = '';
  try { text = await navigator.clipboard.readText(); } catch (e) { text = ''; }
  if (copied && (!text || text.replace(/\r/g, '') === copied.tsv)) pasteData(copied.data, asValues);
  else if (text) pasteData(parseTsv(text), asValues);
  else toast('Nothing to paste (or the browser wouldn’t share the clipboard: use ⌘V)');
}

// ---- fill: drag the corner to continue a series ---------------------------------------------------
const SERIES = [
  ['Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday', 'Sunday'], ['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun'],
  ['January', 'February', 'March', 'April', 'May', 'June', 'July', 'August', 'September', 'October', 'November', 'December'],
  ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'], ['Q1', 'Q2', 'Q3', 'Q4'],
];
function fillSeries(from, to) {
  if (!canEdit()) return;
  const vertical = to.r1 !== from.r1 || to.r2 !== from.r2;
  const lines = vertical ? from.c2 - from.c1 + 1 : from.r2 - from.r1 + 1;
  const n = vertical ? from.r2 - from.r1 + 1 : from.c2 - from.c1 + 1;
  const forward = vertical ? to.r2 > from.r2 : to.c2 > from.c2;
  const count = vertical ? (to.r2 - to.r1 + 1) - n : (to.c2 - to.c1 + 1) - n;
  change(() => {
    for (let li = 0; li < lines; li++) {
      const at = (k) => (vertical ? [from.r1 + k, from.c1 + li] : [from.r1 + li, from.c1 + k]);
      const src = Array.from({ length: n }, (_, k) => { const [r, c] = at(k); return { r, c, raw: rawAt(r, c), fmt: fmtAt(r, c) }; });
      const nums = src.map((s) => (s.raw !== '' && s.raw[0] !== '=' && typeof valueAt(s.r, s.c) === 'number' ? valueAt(s.r, s.c) : null));
      const allNum = nums.every((x) => x != null);
      const isDate = allNum && ['NUMBER_DATE', 'NUMBER_DATETIME'].includes(typeAt(src[0].r, src[0].c));
      let step = null;
      if (allNum && n >= 2) step = (nums[n - 1] - nums[0]) / (n - 1);
      else if (allNum && isDate) step = 1;
      const named = src.map((s) => { for (const list of SERIES) { const i = list.findIndex((x) => x.toLowerCase() === s.raw.toLowerCase()); if (i >= 0) return [list, i]; } return null; });
      const textNum = src.map((s) => /^(.*?)(\d+)$/.exec(s.raw[0] === '=' ? '' : s.raw));
      for (let k = 1; k <= count; k++) {
        const idx = forward ? n - 1 + k : -k;           // where in the series
        const srcK = ((forward ? k - 1 : n - (k % n || n)) % n + n) % n;
        const s = src[forward ? srcK : (n - 1 - ((k - 1) % n))];
        const [r, c] = vertical ? [forward ? from.r2 + k : from.r1 - k, from.c1 + li] : [from.r1 + li, forward ? from.c2 + k : from.c1 - k];
        if (r < 0 || c < 0) continue;
        let raw = s.raw;
        if (step != null) {
          const v = nums[0] + step * idx;
          raw = isDate ? fmtDate(v) : String(Number(v.toPrecision(12)));
        } else if (named.every(Boolean) && n >= 1) {
          const [list, i0] = named[0];
          const stepN = n >= 2 ? (named[1][1] - named[0][1]) : 1;
          let t = list[((i0 + stepN * idx) % list.length + list.length) % list.length];
          if (s.raw === s.raw.toUpperCase()) t = t.toUpperCase(); else if (s.raw === s.raw.toLowerCase()) t = t.toLowerCase();
          raw = t;
        } else if (n === 1 && textNum[0] && !allNum) {
          raw = textNum[0][1] + String(Math.max(0, +textNum[0][2] + idx)).padStart(textNum[0][2].length, '0');
        } else if (raw && raw[0] === '=') raw = shiftFormula(raw, r - s.r, c - s.c);
        if (raw === '') cellsOf().delete(key(r, c)); else cellsOf().set(key(r, c), raw);
        if (s.fmt) fmtOf().set(key(r, c), s.fmt); else fmtOf().delete(key(r, c));
      }
    }
  });
  sel.r = to.r1; sel.c = to.c1; sel.r2 = to.r2; sel.c2 = to.c2;
  if (!forward) { sel.r = from.r1; sel.c = from.c1; }
  selectionChanged();
}

// ---- sort, find ---------------------------------------------------------------------------------
function dataRegion() {
  // the block of filled cells around the active one (what Excel sorts when one cell is chosen)
  const g = rng();
  if (g.r1 !== g.r2 || g.c1 !== g.c2) return usedClip(g);
  const cells = cellsOf();
  const has = (r, c) => !!cells.get(key(r, c));
  let r1 = sel.r, r2 = sel.r, c1 = sel.c, c2 = sel.c, grew = true;
  while (grew) {
    grew = false;
    const rowHas = (r) => { for (let c = c1; c <= c2; c++) if (has(r, c)) return true; return false; };
    const colHas = (c) => { for (let r = r1; r <= r2; r++) if (has(r, c)) return true; return false; };
    if (r1 > 0 && rowHas(r1 - 1)) { r1--; grew = true; }
    if (rowHas(r2 + 1)) { r2++; grew = true; }
    if (c1 > 0 && colHas(c1 - 1)) { c1--; grew = true; }
    if (colHas(c2 + 1)) { c2++; grew = true; }
  }
  return { r1, c1, r2, c2 };
}
function looksLikeHeader(g) {
  if (g.r2 <= g.r1) return false;
  let text = 0, numBelow = 0;
  for (let c = g.c1; c <= g.c2; c++) {
    const v = valueAt(g.r1, c);
    if (typeof v === 'string' && v) text++;
    if (typeof valueAt(g.r1 + 1, c) === 'number') numBelow++;
  }
  return text === g.c2 - g.c1 + 1 || (text > 0 && numBelow > 0);
}
function sortRange(desc, byCol, header) {
  if (!canEdit()) return;
  const g = dataRegion();
  const head = header == null ? looksLikeHeader(g) : header;
  const r1 = g.r1 + (head ? 1 : 0);
  if (r1 >= g.r2 + 0.5) return;
  const col = byCol == null ? sel.c : byCol;
  const rows = [];
  for (let r = r1; r <= g.r2; r++) rows.push({ r, v: valueAt(r, col), cells: Array.from({ length: g.c2 - g.c1 + 1 }, (_, j) => ({ raw: rawAt(r, g.c1 + j), fmt: fmtAt(r, g.c1 + j) })) });
  const rank = (v) => (v == null || v === '' ? 3 : typeof v === 'number' ? 0 : typeof v === 'string' ? 1 : isErr(v) ? 4 : 2);
  rows.sort((a, b) => {
    const ra = rank(a.v), rb = rank(b.v);
    if (ra !== rb) return ra - rb;           // empty cells stay at the end either way
    let d = 0;
    if (ra === 0) d = a.v - b.v;
    else if (ra === 1) d = a.v.localeCompare(b.v, undefined, { numeric: true, sensitivity: 'base' });
    else if (ra === 2) d = (a.v ? 1 : 0) - (b.v ? 1 : 0);
    return desc && ra < 3 ? -d : d;
  });
  change(() => rows.forEach((row, i) => {
    const r = r1 + i;
    row.cells.forEach((x, j) => {
      const c = g.c1 + j;
      let raw = x.raw;
      if (raw && raw[0] === '=') raw = shiftFormula(raw, r - row.r, 0);
      if (raw) cellsOf().set(key(r, c), raw); else cellsOf().delete(key(r, c));
      if (x.fmt) fmtOf().set(key(r, c), x.fmt); else fmtOf().delete(key(r, c));
    });
  }));
  toast('Sorted by column ' + colName(col) + (head ? ' (the first row stays: it’s the header)' : ''));
}
function sortDialog() {
  const g = dataRegion();
  const head = el('input', { type: 'checkbox', checked: looksLikeHeader(g) });
  const by = el('select');
  const fill = () => {
    by.replaceChildren(...Array.from({ length: g.c2 - g.c1 + 1 }, (_, j) => {
      const c = g.c1 + j, h = head.checked ? String(shown(g.r1, c).t || '') : '';
      return el('option', { value: c, text: 'Column ' + colName(c) + (h ? ' · ' + h.slice(0, 30) : ''), selected: c === sel.c });
    }));
  };
  head.addEventListener('change', fill);
  fill();
  const dir = el('select', {}, el('option', { value: 'a', text: 'A → Z, smallest first' }), el('option', { value: 'd', text: 'Z → A, largest first' }));
  modal({ title: 'Sort ' + rangeA1(g), body: [el('label', {}, 'Sort by', by), el('label', {}, 'Order', dir), el('label', { class: 'inline' }, head, 'The first row is a header')],
    buttons: [['Cancel', null], ['Sort', () => { select(g.r1, g.c1, g.r2, g.c2, true); sel.r = g.r1; sortRange(dir.value === 'd', +by.value, head.checked); }, 'primary']] });
}
function findDialog(replace) {
  const what = el('input', { type: 'text', placeholder: 'Find' });
  const repl = el('input', { type: 'text', placeholder: 'Replace with' });
  const caseB = el('input', { type: 'checkbox' }), wholeB = el('input', { type: 'checkbox' }), formB = el('input', { type: 'checkbox' }), allB = el('input', { type: 'checkbox' });
  const info = el('p', { class: 'hint' });
  const matches = () => {
    const q = what.value;
    if (!q) return [];
    const out = [];
    const ids = allB.checked ? order.toArray() : [cur];
    const norm = (s) => (caseB.checked ? s : s.toLowerCase());
    const qq = norm(q);
    for (const id of ids) {
      const list = [];
      cellsOf(id).forEach((v, k) => {
        const [r, c] = unkey(k);
        const text = formB.checked ? v : String(shown(r, c, id).t);
        const t = norm(text);
        if (wholeB.checked ? t === qq : t.includes(qq)) list.push({ id, r, c });
      });
      list.sort((a, b) => a.r - b.r || a.c - b.c);
      out.push(...list);
    }
    return out;
  };
  let at = -1;
  const next = () => {
    const m = matches();
    if (!m.length) { info.textContent = 'Not found'; return; }
    at = (at + 1) % m.length;
    const x = m[at];
    if (x.id !== cur) { cur = x.id; drawTabs(); layoutChanged(); }
    select(x.r, x.c);
    info.textContent = (at + 1) + ' of ' + m.length;
  };
  const replaceAll = () => {
    if (!canEdit()) return;
    const q = what.value;
    if (!q) return;
    const m = matches();
    const re = new RegExp(wholeB.checked ? '^' + q.replace(/[.*+?^${}()|[\]\\]/g, '\\$&') + '$' : q.replace(/[.*+?^${}()|[\]\\]/g, '\\$&'), caseB.checked ? 'g' : 'gi');
    let n = 0;
    change(() => { for (const x of m) { const raw = rawAt(x.r, x.c, x.id); const nv = raw.replace(re, () => repl.value); if (nv !== raw) { n++; if (nv) cellsOf(x.id).set(key(x.r, x.c), nv); else cellsOf(x.id).delete(key(x.r, x.c)); } } });
    info.textContent = n ? 'Replaced in ' + n + ' cell' + (n === 1 ? '' : 's') : 'Nothing to replace (it may only be in what a formula shows)';
  };
  what.addEventListener('input', () => { at = -1; info.textContent = ''; });
  modal({ title: replace ? 'Find and replace' : 'Find', enter: () => { next(); return false; },
    body: [what, replace ? repl : null, el('div', { class: 'checks' }, el('label', { class: 'inline' }, caseB, 'Match case'), el('label', { class: 'inline' }, wholeB, 'Whole cell'),
      el('label', { class: 'inline' }, formB, 'Look in formulas'), el('label', { class: 'inline' }, allB, 'All sheets')), info],
    buttons: [['Done', null], replace && canEdit() ? ['Replace all', () => { replaceAll(); return false; }] : null, ['Find next', () => { next(); return false; }, 'primary']].filter(Boolean) });
}
function freeze(rows, cols) {
  if (!canEdit()) return;
  change(() => { if (rows != null) sh().set('fr', rows); if (cols != null) sh().set('fc', cols); });
  scroller.scrollTop = 0; scroller.scrollLeft = 0;
}

// ---- the tool bar ---------------------------------------------------------------------------------
const tbEls = {};
function tbBtn(label, fn, title, cls) {
  const b = button(label, fn, cls || '', { title, 'aria-label': title });
  b.addEventListener('pointerdown', (e) => { if (editing) e.preventDefault(); });
  return b;
}
function buildToolbar() {
  const bar = $('toolbar');
  const sep = () => el('span', { class: 'tsep' });
  const nf = el('select', { title: 'Number format', 'aria-label': 'Number format' }, ...NF_NAMES.map(([k, n]) => el('option', { value: k, text: n })));
  nf.addEventListener('change', () => setLook({ nf: nf.value === 'auto' ? null : nf.value, dp: null }));
  const fs = el('select', { title: 'Text size', 'aria-label': 'Text size' }, ...[8, 9, 10, 11, 12, 13, 14, 16, 18, 20, 24, 28, 32, 40, 48].map((n) => el('option', { value: n, text: String(n) })));
  fs.addEventListener('change', () => setLook({ fs: +fs.value === FONT_PX ? null : +fs.value }));
  const ff = el('select', { title: 'Font', 'aria-label': 'Font' }, el('option', { value: '', text: 'Sans' }), el('option', { value: 'serif', text: 'Serif' }), el('option', { value: 'mono', text: 'Mono' }));
  ff.addEventListener('change', () => setLook({ ff: ff.value || null }));
  const colorBtn = (label, prop, title, def) => {
    const i = el('i');
    const b = tbBtn('', (e) => colorPop(e.currentTarget, (fmtAt(sel.r, sel.c) || {})[prop], (c) => setLook({ [prop]: c }), { none: prop === 'bg' ? 'No fill' : 'Automatic' }), title, 'colorBtn');
    b.append(el('span', { text: label }), i);
    i.style.background = def;
    return [b, i];
  };
  const [tc, tci] = colorBtn('A', 'c', 'Text colour', '#1b2230');
  const [bg, bgi] = colorBtn('◧', 'bg', 'Fill colour', '#ffe08a');
  Object.assign(tbEls, {
    undo: tbBtn('↶', undo, 'Undo'), redo: tbBtn('↷', redo, 'Redo'), nf, fs, ff,
    b: tbBtn('B', () => toggleLook('b'), 'Bold', 'tb'), i: tbBtn('I', () => toggleLook('i'), 'Italic', 'ti'), u: tbBtn('U', () => toggleLook('u'), 'Underline', 'tu'), s: tbBtn('S', () => toggleLook('s'), 'Strikethrough', 'ts'),
    al: tbBtn('⟸', null, 'Align left', 'al'), ac: tbBtn('≡', null, 'Centre', 'ac'), ar: tbBtn('⟹', null, 'Align right', 'ar'),
    wr: tbBtn('↵', () => toggleLook('wr'), 'Wrap text'), tci, bgi,
  });
  tbEls.al.addEventListener('click', () => setLook({ al: (fmtAt(sel.r, sel.c) || {}).al === 'l' ? null : 'l' }));
  tbEls.ac.addEventListener('click', () => setLook({ al: (fmtAt(sel.r, sel.c) || {}).al === 'c' ? null : 'c' }));
  tbEls.ar.addEventListener('click', () => setLook({ al: (fmtAt(sel.r, sel.c) || {}).al === 'r' ? null : 'r' }));
  bar.replaceChildren(
    tbEls.undo, tbEls.redo, sep(),
    tbBtn(CUR_SYM, () => setLook({ nf: 'cur', sym: CUR_SYM, dp: null }), 'Currency'), tbBtn('%', () => setLook({ nf: 'pct', dp: null }), 'Percent'),
    tbBtn('.0', () => bumpDecimals(-1), 'Fewer decimals', 'dec'), tbBtn('.00', () => bumpDecimals(1), 'More decimals', 'dec'), nf, sep(),
    ff, fs, tbEls.b, tbEls.i, tbEls.u, tbEls.s, tc, bg, sep(),
    tbEls.al, tbEls.ac, tbEls.ar, tbBtn('⇕', (e) => openMenu(e.currentTarget, [['Top', () => setLook({ va: 't' })], ['Middle', () => setLook({ va: 'm' })], ['Bottom', () => setLook({ va: null })]]), 'Up and down'),
    tbEls.wr, tbBtn('▦', (e) => openMenu(e.currentTarget, borderItems()), 'Borders'), sep(),
    tbBtn('Σ', (e) => openMenu(e.currentTarget, ['SUM', 'AVERAGE', 'COUNT', 'MAX', 'MIN'].map((f) => [f, () => autoSum(f)])), 'Quick totals'),
    tbBtn('ƒ', (e) => openMenu(e.currentTarget, functionItems()), 'Functions'),
    tbBtn('📊', (e) => openMenu(e.currentTarget, chartItems()), 'Chart'),
    tbBtn('A↓Z', () => sortRange(false), 'Sort A → Z'), tbBtn('Z↓A', () => sortRange(true), 'Sort Z → A'),
    tbBtn('❄︎', (e) => openMenu(e.currentTarget, freezeItems()), 'Freeze rows or columns'),
  );
  refreshToolbar();
}
function refreshToolbar() {
  if (!tbEls.b) return;
  const f = fmtAt(sel.r, sel.c) || {};
  for (const k of ['b', 'i', 'u', 's', 'wr']) tbEls[k].classList.toggle('on', !!f[k]);
  const s = shown(sel.r, sel.c);
  tbEls.al.classList.toggle('on', f.al === 'l');
  tbEls.ac.classList.toggle('on', f.al === 'c');
  tbEls.ar.classList.toggle('on', f.al === 'r');
  tbEls.nf.value = f.nf || 'auto';
  tbEls.fs.value = String(f.fs || FONT_PX);
  tbEls.ff.value = f.ff || '';
  tbEls.tci.style.background = f.c || '#1b2230';
  tbEls.bgi.style.background = f.bg || '#ffe08a';
  tbEls.undo.disabled = !undoMgr.undoStack.length;
  tbEls.redo.disabled = !undoMgr.redoStack.length;
  void s;
}
const borderItems = () => [['All borders', () => setBorders('all')], ['Outside', () => setBorders('out')], ['Top', () => setBorders('top')], ['Bottom', () => setBorders('bottom')],
  ['Left', () => setBorders('left')], ['Right', () => setBorders('right')], ['Thick bottom', () => setBorders('thickBottom')], '-', ['No borders', () => setBorders('none')],
  ['Border colour…', () => colorPop(null, null, (c) => setLook({ bc: c }), {})]];
const freezeItems = () => {
  const { fr, fc } = frozen();
  return [{ head: 'Rows' }, ['None', () => freeze(0, null), null, false, fr === 0], ['1 row', () => freeze(1, null), null, false, fr === 1], ['2 rows', () => freeze(2, null), null, false, fr === 2],
    ['Up to row ' + (sel.r + 1), () => freeze(sel.r + 1, null), null, sel.r > 20], { head: 'Columns' }, ['None', () => freeze(null, 0), null, false, fc === 0],
    ['1 column', () => freeze(null, 1), null, false, fc === 1], ['2 columns', () => freeze(null, 2), null, false, fc === 2], ['Up to column ' + colName(sel.c), () => freeze(null, sel.c + 1), null, sel.c > 10]];
};
function functionItems() {
  const groups = [
    ['Popular', FN_POPULAR],
    ['Maths', ['SUM', 'SUMIF', 'SUMIFS', 'SUMPRODUCT', 'ROUND', 'ROUNDUP', 'ROUNDDOWN', 'INT', 'ABS', 'SQRT', 'POWER', 'MOD', 'PI', 'RAND', 'RANDBETWEEN', 'CEILING', 'FLOOR', 'EXP', 'LN', 'LOG10', 'SIN', 'COS']],
    ['Statistics', ['AVERAGE', 'AVERAGEIF', 'MEDIAN', 'MODE', 'COUNT', 'COUNTA', 'COUNTIF', 'COUNTIFS', 'MIN', 'MAX', 'LARGE', 'SMALL', 'RANK', 'STDEV']],
    ['Logic', ['IF', 'IFS', 'IFERROR', 'AND', 'OR', 'ISBLANK', 'ISNUMBER']],
    ['Lookup', ['VLOOKUP', 'HLOOKUP', 'XLOOKUP', 'INDEX', 'MATCH', 'FILTER', 'SORT', 'UNIQUE']],
    ['Text', ['CONCATENATE', 'TEXTJOIN', 'LEFT', 'RIGHT', 'MID', 'LEN', 'UPPER', 'LOWER', 'PROPER', 'TRIM', 'SUBSTITUTE', 'TEXT']],
    ['Dates', ['TODAY', 'NOW', 'DATE', 'YEAR', 'MONTH', 'DAY', 'WEEKDAY', 'DATEDIF', 'NETWORKDAYS', 'EDATE']],
    ['Money', ['PMT', 'FV', 'NPV']],
  ];
  return [...groups.map(([g, list]) => ({ sub: g, items: () => list.filter((n) => FN_NAMES.includes(n)).map((n) => [n + ((FN_HELP[n] || [])[1] ? ' · ' + FN_HELP[n][1] : ''), () => insertFunction(n)]) })),
    { sub: 'All (' + FN_NAMES.length + ')', items: () => FN_NAMES.map((n) => [n, () => insertFunction(n)]) }];
}
function insertFunction(n) {
  if (!canEdit()) return;
  if (editing && ed.value.startsWith('=')) {
    const t = document.activeElement === fx ? fx : ed, pos = t.selectionStart;
    t.value = t.value.slice(0, pos) + n + '(' + t.value.slice(pos);
    t.setSelectionRange(pos + n.length + 1, pos + n.length + 1);
    t.dispatchEvent(new Event('input'));
    t.focus();
    return;
  }
  if (editing) commitEdit(0, 0);
  startEdit('=' + n + '(', false);
}
// Σ: a total under (or right of) the chosen numbers, or of the numbers above the chosen cell
function autoSum(fn) {
  if (!canEdit()) return;
  const g = rng();
  if (g.r1 === g.r2 && g.c1 === g.c2) {
    let r = g.r1 - 1;
    while (r >= 0 && typeof valueAt(r, g.c1) === 'number') r--;
    if (r === g.r1 - 1) {           // nothing above: the numbers to the left
      let c = g.c1 - 1;
      while (c >= 0 && typeof valueAt(g.r1, c) === 'number') c--;
      startEdit('=' + fn + '(' + (c < g.c1 - 1 ? A1(g.r1, c + 1) + ':' + A1(g.r1, g.c1 - 1) : '') + ')', false);
      return;
    }
    startEdit('=' + fn + '(' + A1(r + 1, g.c1) + ':' + A1(g.r1 - 1, g.c1) + ')', false);
    return;
  }
  change(() => {
    if (g.r2 > g.r1) for (let c = g.c1; c <= g.c2; c++) cellsOf().set(key(g.r2 + 1, c), '=' + fn + '(' + A1(g.r1, c) + ':' + A1(g.r2, c) + ')');
    else cellsOf().set(key(g.r1, g.c2 + 1), '=' + fn + '(' + A1(g.r1, g.c1) + ':' + A1(g.r1, g.c2) + ')');
  });
}

// ---- the menus ------------------------------------------------------------------------------------
const MENUS = [
  ['File', () => [
    ['New sheet', () => switchTo(addSheet()), null, !canEdit()],
    ['Bring in a file (Excel, CSV)…', () => importPick(), null, !canEdit()],
    '-',
    ['Download as Excel (.xlsx)', () => exportXlsx()],
    ['Download this sheet as CSV', () => exportCsv()],
    ['Print or save as PDF', () => printSheet(), K('Mod+P')],
    '-',
    isPresOwner() ? ['Share…', () => shareDialog()] : null,
    !isPresOwner() && PRES.me ? ['Make a copy in my library', () => copyToMine()] : null,
    isOwner() ? ['Back to Pi Notes', () => backToLibrary()] : null,
  ]],
  ['Edit', () => [
    ['Undo', undo, K('Mod+Z'), !undoMgr.undoStack.length], ['Redo', redo, K('Mod+Shift+Z'), !undoMgr.redoStack.length], '-',
    ['Cut', () => menuCopy(true), K('Mod+X'), !canEdit()], ['Copy', () => menuCopy(false), K('Mod+C')], ['Paste', () => menuPaste(false), K('Mod+V'), !canEdit()],
    ['Paste values only', () => menuPaste(true), null, !canEdit()], '-',
    ['Find', () => findDialog(false), K('Mod+F')], ['Find and replace', () => findDialog(true), K('Mod+H'), !canEdit()], '-',
    ['Clear contents', () => clearRange(rng(), 'contents'), 'Del', !canEdit()], ['Clear formatting', () => clearRange(rng(), 'formats'), null, !canEdit()], ['Clear all', () => clearRange(rng(), 'all'), null, !canEdit()], '-',
    ...deleteItems(),
  ]],
  ['View', () => [
    ['Show formulas', () => { showFormulas = !showFormulas; drawSoon(); }, K('Mod+`'), false, showFormulas],
    ['Grid lines', () => { showGrid = !showGrid; drawSoon(); }, null, false, showGrid], '-',
    { sub: 'Freeze', items: freezeItems },
    { sub: 'Zoom', items: () => [50, 75, 90, 100, 125, 150, 200].map((z) => [z + '%', () => setZoom(z / 100), null, false, Math.round(Z * 100) === z]) },
  ]],
  ['Insert', () => insertItems()],
  ['Format', () => [
    { sub: 'Number', items: () => NF_NAMES.map(([k, n]) => [n, () => setLook({ nf: k === 'auto' ? null : k, dp: null }), null, false, ((fmtAt(sel.r, sel.c) || {}).nf || 'auto') === k]) },
    ['Bold', () => toggleLook('b'), K('Mod+B')], ['Italic', () => toggleLook('i'), K('Mod+I')], ['Underline', () => toggleLook('u'), K('Mod+U')], ['Strikethrough', () => toggleLook('s')],
    { sub: 'Align', items: () => [['Left', () => setLook({ al: 'l' })], ['Centre', () => setLook({ al: 'c' })], ['Right', () => setLook({ al: 'r' })], ['Automatic', () => setLook({ al: null })], '-', ['Top', () => setLook({ va: 't' })], ['Middle', () => setLook({ va: 'm' })], ['Bottom', () => setLook({ va: null })]] },
    ['Wrap text', () => toggleLook('wr'), null, false, !!(fmtAt(sel.r, sel.c) || {}).wr],
    { sub: 'Borders', items: borderItems },
    ['Text colour…', () => colorPop(null, null, (c) => setLook({ c }), { none: 'Automatic' })], ['Fill colour…', () => colorPop(null, null, (c) => setLook({ bg: c }), { none: 'No fill' })], '-',
    ['Row height…', () => sizeDialog('r')], ['Column width…', () => sizeDialog('c')], ['Fit column width', () => { const g = rng(); for (let c = g.c1; c <= Math.min(g.c2, g.c1 + 50); c++) autoFit('c', c); }], '-',
    ['Clear formatting', () => clearRange(rng(), 'formats')],
  ]],
  ['Data', () => [
    ['Sort A → Z', () => sortRange(false)], ['Sort Z → A', () => sortRange(true)], ['Sort…', () => sortDialog()], '-',
    ['Remove duplicate rows', () => removeDuplicates()], ['Trim spaces', () => trimSpaces()], ['Split text into columns…', () => splitColumns()], '-',
    { sub: 'Freeze', items: freezeItems },
  ]],
];
function deleteItems() {
  const g = rng();
  const rows = g.r2 - g.r1 + 1, cols = g.c2 - g.c1 + 1;
  return [
    ['Delete ' + (rows > 1 ? rows + ' rows' : 'row ' + (g.r1 + 1)), () => deleteRows(g.r1, rows), null, !canEdit() || rows > 5000],
    ['Delete ' + (cols > 1 ? cols + ' columns' : 'column ' + colName(g.c1)), () => deleteCols(g.c1, cols), null, !canEdit() || cols > 500],
    ['Delete cells, move up', () => shiftCells('up'), null, !canEdit()], ['Delete cells, move left', () => shiftCells('left'), null, !canEdit()],
  ];
}
function insertItems() {
  const g = rng(), ed0 = !canEdit();
  const rows = Math.min(g.r2 - g.r1 + 1, 500), cols = Math.min(g.c2 - g.c1 + 1, 100);
  const nR = rows > 1 ? rows + ' rows' : 'Row', nC = cols > 1 ? cols + ' columns' : 'Column';
  return [
    [nR + ' above', () => insertRows(g.r1, rows), null, ed0], [nR + ' below', () => insertRows(g.r2 + 1, rows), null, ed0],
    [nC + ' left', () => insertCols(g.c1, cols), null, ed0], [nC + ' right', () => insertCols(g.c2 + 1, cols), null, ed0],
    ['Cells, move down', () => shiftCells('down'), null, ed0], ['Cells, move right', () => shiftCells('right'), null, ed0], '-',
    { sub: 'Chart', items: chartItems, disabled: ed0 }, { sub: 'Function', items: functionItems, disabled: ed0 },
    ['Today’s date', () => { const d = new Date(); setCell(cur, sel.r, sel.c, d.getFullYear() + '-' + pad2(d.getMonth() + 1) + '-' + pad2(d.getDate())); }, K('Mod+;'), ed0], '-',
    ['Sheet', () => switchTo(addSheet()), null, ed0],
  ];
}
function cellMenu(kind) {
  if (kind === 'col') return [...insertItems().slice(2, 4), '-', deleteItems()[1], '-', ['Column width…', () => sizeDialog('c')], ['Fit to what is in it', () => autoFit('c', sel.c)], ['Sort A → Z', () => sortRange(false)], ['Sort Z → A', () => sortRange(true)]];
  if (kind === 'row') return [...insertItems().slice(0, 2), '-', deleteItems()[0], '-', ['Row height…', () => sizeDialog('r')], ['Freeze up to here', () => freeze(sel.r2 + 1, null)]];
  return [['Cut', () => menuCopy(true), K('Mod+X'), !canEdit()], ['Copy', () => menuCopy(false), K('Mod+C')], ['Paste', () => menuPaste(false), K('Mod+V'), !canEdit()], ['Paste values only', () => menuPaste(true), null, !canEdit()], '-',
    { sub: 'Insert', items: insertItems, disabled: !canEdit() }, { sub: 'Delete', items: deleteItems, disabled: !canEdit() }, ['Clear contents', () => clearRange(rng(), 'contents'), 'Del', !canEdit()], '-',
    ['Sort A → Z', () => sortRange(false), null, !canEdit()], ['Sort Z → A', () => sortRange(true), null, !canEdit()], { sub: 'Chart', items: chartItems, disabled: !canEdit() }];
}
function buildMenubar() {
  const bar = $('menubar');
  bar.replaceChildren(...MENUS.map(([name, items]) => button(name, (e) => { if (editing) commitEdit(0, 0); openMenu(e.currentTarget, items().filter((x) => x !== null)); })));
}
function sizeDialog(kind) {
  const g = rng();
  const i0 = kind === 'c' ? g.c1 : g.r1;
  const cur0 = kind === 'c' ? (colX[i0 + 1] - colX[i0]) / Z : (rowY[i0 + 1] - rowY[i0]) / Z;
  ask(kind === 'c' ? 'Column width' : 'Row height', 'In pixels (' + (kind === 'c' ? DEF_W : DEF_H) + ' is the usual)', String(Math.round(cur0)), { type: 'number' }).then((v) => {
    const n = Math.round(+v);
    if (!v || !(n >= 8 && n <= 1000)) return;
    change(() => { const m = sh().get(kind === 'c' ? 'cw' : 'rh'); for (let i = i0; i <= (kind === 'c' ? g.c2 : g.r2) && i < i0 + 2000; i++) m.set(String(i), n); });
  });
}
function removeDuplicates() {
  if (!canEdit()) return;
  const g = dataRegion();
  const head = looksLikeHeader(g);
  const seen = new Set(), keep = [];
  for (let r = g.r1 + (head ? 1 : 0); r <= g.r2; r++) {
    const sig = JSON.stringify(Array.from({ length: g.c2 - g.c1 + 1 }, (_, j) => String(shown(r, g.c1 + j).t).trim().toLowerCase()));
    if (seen.has(sig)) continue;
    seen.add(sig);
    keep.push(r);
  }
  const start = g.r1 + (head ? 1 : 0), gone = (g.r2 - start + 1) - keep.length;
  if (!gone) { toast('No duplicate rows in ' + rangeA1(g)); return; }
  change(() => {
    const rows = keep.map((r) => Array.from({ length: g.c2 - g.c1 + 1 }, (_, j) => ({ raw: rawAt(r, g.c1 + j), fmt: fmtAt(r, g.c1 + j), from: r })));
    for (let r = start; r <= g.r2; r++) for (let c = g.c1; c <= g.c2; c++) { cellsOf().delete(key(r, c)); fmtOf().delete(key(r, c)); }
    rows.forEach((row, i) => row.forEach((x, j) => {
      const r = start + i, c = g.c1 + j;
      const raw = x.raw && x.raw[0] === '=' ? shiftFormula(x.raw, r - x.from, 0) : x.raw;
      if (raw) cellsOf().set(key(r, c), raw);
      if (x.fmt) fmtOf().set(key(r, c), x.fmt);
    }));
  });
  toast(gone + ' duplicate row' + (gone === 1 ? '' : 's') + ' removed');
}
function trimSpaces() {
  if (!canEdit()) return;
  const g = rng();
  let n = 0;
  change(() => eachInRange(g, (r, c) => { const v = rawAt(r, c); if (v && v[0] !== '=') { const t = v.replace(/\s+/g, ' ').trim(); if (t !== v) { n++; if (t) cellsOf().set(key(r, c), t); else cellsOf().delete(key(r, c)); } } }, true));
  toast(n ? 'Tidied ' + n + ' cell' + (n === 1 ? '' : 's') : 'Nothing to tidy');
}
function splitColumns() {
  if (!canEdit()) return;
  const g = rng();
  const sepSel = el('select', {}, ...[['auto', 'Work it out'], [',', 'Comma'], [';', 'Semicolon'], ['\t', 'Tab'], [' ', 'Space'], ['|', 'Bar |']].map(([v, n]) => el('option', { value: v, text: n })));
  modal({ title: 'Split text into columns', body: [el('p', { class: 'hint', text: 'Each cell in column ' + colName(g.c1) + ' is split into the columns to its right.' }), el('label', {}, 'Between the parts', sepSel)],
    buttons: [['Cancel', null], ['Split', () => {
      const r2 = Math.min(g.r2, (used.get(cur) || { r: g.r2 }).r);
      change(() => {
        for (let r = g.r1; r <= r2; r++) {
          const v = rawAt(r, g.c1);
          if (!v || v[0] === '=') continue;
          const s = sepSel.value === 'auto' ? ([',', ';', '\t', '|'].find((x) => v.includes(x)) || ' ') : sepSel.value;
          v.split(s).map((x) => x.trim()).forEach((part, j) => { if (part) cellsOf().set(key(r, g.c1 + j), part); else cellsOf().delete(key(r, g.c1 + j)); });
        }
      });
    }, 'primary']] });
}
function setZoom(z) {
  Z = clamp(Math.round(z * 100) / 100, 0.5, 2);
  $('zoomLabel').textContent = Math.round(Z * 100) + '%';
  layoutChanged();
  draw();
}
$('zoomIn').addEventListener('click', () => setZoom(Z + 0.1));
$('zoomOut').addEventListener('click', () => setZoom(Z - 0.1));
$('zoomLabel').addEventListener('click', () => setZoom(1));
nameBox.addEventListener('keydown', (e) => {
  if (e.key !== 'Enter') return;
  e.preventDefault();
  const m = /^\s*([A-Z]{1,3})(\d+)(?:\s*:\s*([A-Z]{1,3})(\d+))?\s*$/i.exec(nameBox.value);
  if (!m) { toast('Write a cell like B12, or a range like A1:C20'); return; }
  const r = +m[2] - 1, c = colIndex(m[1]);
  if (m[3]) select(r, c, +m[4] - 1, colIndex(m[3])); else select(r, c);
  nameBox.blur();
});
nameBox.addEventListener('focus', () => nameBox.select());

// ---- the sheets along the bottom ------------------------------------------------------------------
function switchTo(id) {
  if (!sh(id)) return;
  if (editing && !canPoint()) commitEdit(0, 0);
  cur = id;
  if (!editing) { sel.r = sel.c = sel.r2 = sel.c2 = 0; }
  scroller.scrollTop = 0; scroller.scrollLeft = 0;
  drawTabs();
  layoutChanged();
  selectionChanged();
}
function drawTabs() {
  const box = $('tabs');
  box.replaceChildren(...order.toArray().filter((id) => sh(id)).map((id) => {
    const b = button(sheetName(id), () => switchTo(id), 'tab' + (id === cur ? ' on' : ''), { role: 'tab', 'aria-selected': String(id === cur) });
    const color = sh(id).get('color');
    if (color) b.style.boxShadow = 'inset 0 -3px 0 ' + color;
    b.addEventListener('dblclick', () => renameSheet(id));
    b.addEventListener('contextmenu', (e) => { e.preventDefault(); openMenu(b, tabItems(id)); });
    let hold = 0;
    b.addEventListener('pointerdown', (e) => { if (e.pointerType === 'touch') hold = setTimeout(() => openMenu(b, tabItems(id)), 500); });
    b.addEventListener('pointerup', () => clearTimeout(hold));
    b.addEventListener('pointercancel', () => clearTimeout(hold));
    return b;
  }));
  const on = box.querySelector('.on');
  if (on) on.scrollIntoView({ block: 'nearest', inline: 'nearest' });
}
function tabItems(id) {
  const i = order.toArray().indexOf(id), ed0 = !canEdit();
  return [['Rename…', () => renameSheet(id), null, ed0], ['Duplicate', () => duplicateSheet(id), null, ed0], ['Tab colour…', () => colorPop(null, sh(id).get('color'), (c) => change(() => sh(id).set('color', c || null)), { none: 'None' }), null, ed0], '-',
    ['Move left', () => moveSheet(id, i - 1), null, ed0 || i <= 0], ['Move right', () => moveSheet(id, i + 1), null, ed0 || i >= order.length - 1], '-',
    ['Delete', () => deleteSheet(id), null, ed0 || order.length < 2, false, 'danger']];
}
$('addSheet').addEventListener('click', () => switchTo(addSheet()));
$('allSheets').addEventListener('click', (e) => openMenu(e.currentTarget, order.toArray().filter((id) => sh(id)).map((id) => [sheetName(id), () => switchTo(id), null, false, id === cur])));
async function renameSheet(id) {
  if (!canEdit()) return;
  const v = await ask('Rename sheet', 'Name', sheetName(id), { max: 80 });
  if (v == null) return;
  const name = v.replace(/[[\]:*?/\\]/g, ' ').trim().slice(0, 80);
  if (!name || name === sheetName(id)) return;
  if (order.toArray().some((x) => x !== id && sheetName(x).toLowerCase() === name.toLowerCase())) { toast('Another sheet already has that name'); return; }
  const s = hfId.get(id);
  restructure(() => hf.renameSheet(s, name.replace(/'/g, '’')), null, () => sh(id).set('name', name));
  drawTabs();
}
function duplicateSheet(id) {
  const src = sh(id), nid = uid();
  change(() => {
    const m = newSheetMap(freeName(sheetName(id) + ' copy'));
    sheetsY.set(nid, m);
    for (const k of ['cells', 'fmt', 'cw', 'rh', 'charts']) src.get(k).forEach((v, kk) => m.get(k).set(kk, k === 'charts' ? Object.assign({}, v, { id: uid() }) : v));
    m.set('fr', src.get('fr') || 0); m.set('fc', src.get('fc') || 0);
    order.insert(order.toArray().indexOf(id) + 1, [nid]);
  });
  switchTo(nid);
}
function moveSheet(id, to) {
  change(() => { const i = order.toArray().indexOf(id); if (i < 0) return; order.delete(i, 1); order.insert(clamp(to, 0, order.length), [id]); });
  drawTabs();
}
async function deleteSheet(id) {
  if (order.length < 2) return;
  if (!await confirmBox('Delete “' + sheetName(id) + '”?', 'Formulas on other sheets that use it will show #REF!. Undo brings it back.', 'Delete', true)) return;
  const s = hfId.get(id);
  restructure(() => hf.removeSheet(s), null, () => { const i = order.toArray().indexOf(id); if (i >= 0) order.delete(i, 1); sheetsY.delete(id); });
  if (cur === id) switchTo(order.get(0));
  drawTabs();
}

// ---- charts: drawn from a range, floating over the cells ------------------------------------------
const CHART_KINDS = [['column', 'Column'], ['bar', 'Bar'], ['line', 'Line'], ['area', 'Area'], ['scatter', 'Scatter'], ['combo', 'Columns and lines'], ['pie', 'Pie'], ['doughnut', 'Doughnut'], ['radar', 'Radar'], ['waterfall', 'Waterfall']];
const chartItems = () => CHART_KINDS.map(([k, n]) => [n, () => insertChart(k)]);
function parseRange(s) {
  const m = /^\s*(?:(?:'((?:[^']|'')+)'|([^!]+))!)?\$?([A-Z]{1,3})\$?(\d+)(?::\$?([A-Z]{1,3})\$?(\d+))?\s*$/i.exec(s || '');
  if (!m) return null;
  const sheet = m[1] != null ? m[1].replace(/''/g, "'") : m[2] || null;
  const r1 = +m[4] - 1, c1 = colIndex(m[3]), r2 = m[5] ? +m[6] - 1 : r1, c2 = m[5] ? colIndex(m[5]) : c1;
  return { sheet, r1: Math.min(r1, r2), c1: Math.min(c1, c2), r2: Math.max(r1, r2), c2: Math.max(c1, c2) };
}
function insertChart(kind) {
  if (!canEdit()) return;
  const g = dataRegion();
  if (g.r1 === g.r2 && g.c1 === g.c2 && !rawAt(g.r1, g.c1)) { toast('Choose the numbers for the chart first (with their labels)'); return; }
  const id = uid();
  const x = (colX[g.c2 + 1] / Z) + 24, y = rowY[g.r1] / Z;
  change(() => sh().get('charts').set(id, { id, kind, range: rangeA1(g), x, y, w: 460, h: 280, title: '', legend: '' }));
  chartSel = id;
  placeCharts();
}
function chartData(ch) {
  const g = parseRange(ch.range);
  if (!g) return { labels: [], series: [] };
  const sid = g.sheet ? order.toArray().find((id) => sheetName(id).toLowerCase() === g.sheet.toLowerCase()) || cur : chartSheetOf(ch) || cur;
  const v = (r, c) => valueAt(r, c, sid);
  const isNum = (x) => typeof x === 'number';
  // labels down the first column and names along the first row, when they are words
  const firstRowText = Array.from({ length: g.c2 - g.c1 + 1 }, (_, j) => v(g.r1, g.c1 + j)).some((x) => typeof x === 'string' && x !== '');
  const firstColText = Array.from({ length: g.r2 - g.r1 + 1 }, (_, i) => v(g.r1 + i, g.c1)).slice(firstRowText ? 1 : 0).some((x) => !isNum(x) && x != null);
  const r0 = g.r1 + (firstRowText ? 1 : 0), c0 = g.c1 + (firstColText ? 1 : 0);
  const labels = [];
  for (let r = r0; r <= g.r2; r++) labels.push(firstColText ? String(shown(r, g.c1, sid).t) : String(r - r0 + 1));
  const series = [];
  for (let c = c0; c <= g.c2; c++) {
    const values = [];
    for (let r = r0; r <= g.r2; r++) { const x = v(r, c); values.push(isNum(x) ? x : 0); }
    series.push({ name: firstRowText ? String(shown(g.r1, c, sid).t) : 'Series ' + (c - c0 + 1), values });
  }
  return { labels, series };
}
function chartSheetOf(ch) { for (const id of order.toArray()) if (sh(id) && sh(id).get('charts').get(ch.id)) return id; return null; }
let chartSel = null, chartDrag = null;
function placeCharts() {
  const layer = $('chartLayer');
  const s = sh();
  layer.style.left = hw() + 'px';
  layer.style.top = hh() + 'px';
  const want = new Map();
  if (s) s.get('charts').forEach((ch, id) => want.set(id, ch));
  for (const box of [...layer.children]) if (!want.has(box.dataset.id)) box.remove();
  for (const [id, ch] of want) {
    let box = layer.querySelector('[data-id="' + id + '"]');
    if (!box) {
      box = el('div', { class: 'chartBox', 'data-id': id }, el('canvas'), el('span', { class: 'chartGrip editOnly' }), button('⋯', () => chartDialog(id), 'chartMore editOnly', { 'aria-label': 'Chart settings' }));
      box.addEventListener('pointerdown', (e) => chartDown(e, id));
      box.addEventListener('dblclick', () => chartDialog(id));
      layer.append(box);
    }
    const d = chartDrag && chartDrag.id === id ? chartDrag.now : ch;
    box.style.left = d.x * Z - scroller.scrollLeft + 'px';
    box.style.top = d.y * Z - scroller.scrollTop + 'px';
    box.style.width = d.w * Z + 'px';
    box.style.height = d.h * Z + 'px';
    box.classList.toggle('on', chartSel === id);
  }
  drawChartsSoon();
}
let chartsQueued = 0;
function drawChartsSoon() { clearTimeout(chartsQueued); chartsQueued = setTimeout(drawCharts, 60); }
function drawCharts() {
  const s = sh();
  if (!s) return;
  const dpr = window.devicePixelRatio || 1;
  for (const box of $('chartLayer').children) {
    const ch = s.get('charts').get(box.dataset.id);
    if (!ch) continue;
    const cv = box.querySelector('canvas');
    const w = Math.max(40, box.clientWidth), h = Math.max(40, box.clientHeight);
    cv.width = Math.round(w * dpr); cv.height = Math.round(h * dpr);
    const c2 = cv.getContext('2d');
    renderChart(c2, ch, w, h, dpr);
  }
}
function renderChart(c2, ch, w, h, dpr) {
  c2.setTransform(dpr, 0, 0, dpr, 0, 0);
  c2.fillStyle = '#ffffff'; c2.fillRect(0, 0, w, h);
  const data = chartData(ch);
  const chart = { kind: ch.kind, labels: data.labels, series: ch.kind === 'pie' || ch.kind === 'doughnut' ? data.series.slice(0, 1) : data.series, title: ch.title || '', legend: ch.legend || undefined, grid: true, axes: true, fs: 12 * Z };
  try { drawChart(c2, { chart, w, h }, THEMES.office, 1); } catch (e) { c2.fillStyle = '#c9452f'; c2.font = '13px ' + FAMILY; c2.fillText('This chart can’t be drawn: ' + e.message, 8, 20); }
}
function chartDown(e, id) {
  if (e.target.closest('.chartMore')) return;
  e.stopPropagation();
  chartSel = id;
  if (editing) commitEdit(0, 0);
  placeCharts();
  if (!canEdit()) return;
  const ch = sh().get('charts').get(id);
  const grip = e.target.classList.contains('chartGrip');
  chartDrag = { id, grip, x: e.clientX, y: e.clientY, start: Object.assign({}, ch), now: Object.assign({}, ch), pid: e.pointerId };
  e.currentTarget.setPointerCapture(e.pointerId);
  e.preventDefault();
}
$('chartLayer').addEventListener('pointermove', (e) => {
  if (!chartDrag || chartDrag.pid !== e.pointerId) return;
  const dx = (e.clientX - chartDrag.x) / Z, dy = (e.clientY - chartDrag.y) / Z;
  const s0 = chartDrag.start;
  chartDrag.now = chartDrag.grip ? Object.assign({}, s0, { w: Math.max(160, s0.w + dx), h: Math.max(110, s0.h + dy) }) : Object.assign({}, s0, { x: Math.max(0, s0.x + dx), y: Math.max(0, s0.y + dy) });
  placeCharts();
});
const chartUp = (e) => {
  if (!chartDrag || chartDrag.pid !== e.pointerId) return;
  const d = chartDrag;
  chartDrag = null;
  if (d.now.x !== d.start.x || d.now.y !== d.start.y || d.now.w !== d.start.w || d.now.h !== d.start.h) {
    const n = { x: Math.round(d.now.x), y: Math.round(d.now.y), w: Math.round(d.now.w), h: Math.round(d.now.h) };
    change(() => { const m = sh().get('charts'); const ch = m.get(d.id); if (ch) m.set(d.id, Object.assign({}, ch, n)); });
  }
  placeCharts();
};
$('chartLayer').addEventListener('pointerup', chartUp);
$('chartLayer').addEventListener('pointercancel', chartUp);
document.addEventListener('pointerdown', (e) => { if (chartSel && !e.target.closest('.chartBox') && !e.target.closest('.menuPop') && !e.target.closest('.modalBack')) { chartSel = null; placeCharts(); } });
document.addEventListener('keydown', (e) => {
  if (!chartSel || !canEdit() || isTextField(e.target) || document.querySelector('.modalBack')) return;
  if (e.key === 'Delete' || e.key === 'Backspace') { e.preventDefault(); e.stopImmediatePropagation(); const id = chartSel; chartSel = null; change(() => sh().get('charts').delete(id)); }
}, true);
function chartDialog(id) {
  const m = sh().get('charts'), ch = m.get(id);
  if (!ch) return;
  if (!canEdit()) return;
  const kind = el('select', {}, ...CHART_KINDS.map(([k, n]) => el('option', { value: k, text: n, selected: k === ch.kind })));
  const title = el('input', { type: 'text', value: ch.title || '', placeholder: 'No title' });
  const range = el('input', { type: 'text', value: ch.range });
  const legend = el('select', {}, ...[['', 'Automatic'], ['bottom', 'Below'], ['top', 'Above'], ['right', 'Right'], ['none', 'None']].map(([k, n]) => el('option', { value: k, text: n, selected: k === (ch.legend || '') })));
  const save = () => {
    if (!parseRange(range.value)) { toast('The range should look like A1:C10'); return false; }
    change(() => m.set(id, Object.assign({}, ch, { kind: kind.value, title: title.value.slice(0, 120), range: range.value.trim().toUpperCase().replace(/^([^!]*!)/, (x) => x), legend: legend.value })));
  };
  modal({ title: 'Chart', enter: save, body: [el('label', {}, 'Kind', kind), el('label', {}, 'Title', title), el('label', {}, 'Data (labels in the first column, names in the first row)', range), el('label', {}, 'Key', legend)],
    buttons: [['Delete chart', () => { change(() => m.delete(id)); chartSel = null; }, 'danger'], ['Download picture', () => {
      const c = document.createElement('canvas'); c.width = ch.w * 2; c.height = ch.h * 2;
      const z = Z; Z = 1; renderChart(c.getContext('2d'), ch, ch.w, ch.h, 2); Z = z;
      c.toBlob((b) => b && download(b, fileSafe(ch.title || docTitle() + ' chart') + '.png'), 'image/png');
      return false;
    }], ['Cancel', null], ['Save', save, 'primary']] });
}

// ---- files in: Excel (.xlsx) and CSV ---------------------------------------------------------------
const NUMFMT_BUILTIN = { 1: '0', 2: '0.00', 3: '#,##0', 4: '#,##0.00', 9: '0%', 10: '0.00%', 11: '0.00E+00', 12: '# ?/?', 13: '# ??/??', 14: 'yyyy-mm-dd', 15: 'd-mmm-yy', 16: 'd-mmm', 17: 'mmm-yy',
  18: 'h:mm AM/PM', 19: 'h:mm:ss AM/PM', 20: 'h:mm', 21: 'h:mm:ss', 22: 'yyyy-mm-dd h:mm', 37: '#,##0 ;(#,##0)', 38: '#,##0 ;[Red](#,##0)', 39: '#,##0.00;(#,##0.00)', 40: '#,##0.00;[Red](#,##0.00)',
  44: '_("$"* #,##0.00_)', 45: 'mm:ss', 46: '[h]:mm:ss', 47: 'mmss.0', 48: '##0.0E+0', 49: '@' };
// an Excel number format -> ours { nf, dp, sym }
function nfFromCode(code) {
  if (!code || code === 'General') return {};
  const c = code.split(';')[0].replace(/"[^"]*"/g, (m) => (/[$€£¥]/.test(m) ? m : '')).replace(/\\./g, '').replace(/_./g, '').replace(/\[(?!\$)[^\]]*\]/g, '');
  const dpM = /0\.(0+)/.exec(c);
  const dp = dpM ? dpM[1].length : 0;
  if (c === '@') return { nf: 'text' };
  if (/\[h\]|\[mm\]/i.test(code)) return { nf: 'dur' };
  if (/[yd]/i.test(c) && /[hs]/i.test(c)) return { nf: 'dt' };
  if (/[yd]/i.test(c) || /m{3,}/i.test(c)) return { nf: 'date' };
  if (/h|s/i.test(c) && /:/.test(c)) return { nf: 'time' };
  if (/%/.test(c)) return { nf: 'pct', dp };
  if (/E[+-]/i.test(c)) return { nf: 'sci', dp };
  if (/\?\/\?/.test(c)) return { nf: 'frac' };
  const sym = (/[$€£¥]/.exec(c) || [])[0];
  if (sym) return { nf: /\*/.test(c) || /_\(/.test(code) ? 'acc' : 'cur', dp, sym };
  if (/[0#]/.test(c)) return { nf: 'num', dp, sep: /,/.test(c) };
  return {};
}
async function readWorkbook(file) {
  const name = (file.name || '').toLowerCase();
  if (/\.(csv|tsv|txt)$/.test(name) || /text\//.test(file.type)) {
    const text = await file.text();
    const first = text.split(/\r?\n/)[0] || '';
    const delim = name.endsWith('.tsv') || first.includes('\t') ? '\t' : (first.split(';').length > first.split(',').length ? ';' : ',');
    const rows = parseCsv(text.replace(/^﻿/, ''), delim);
    const cells = new Map();
    rows.forEach((row, r) => row.forEach((v, c) => { if (v !== '') cells.set(key(r, c), v); }));
    return [{ name: file.name.replace(/\.[^.]+$/, '').slice(0, 60) || 'Sheet1', cells, fmt: new Map(), cw: new Map(), rh: new Map(), fr: 0, fc: 0 }];
  }
  const z = await unzipFile(await file.arrayBuffer());
  const wbText = await z.text('xl/workbook.xml');
  if (!wbText) throw new Error('it isn’t an Excel file (.xlsx)');
  const wb = parseXml(wbText);
  const rels = relsOf(await z.text('xl/_rels/workbook.xml.rels'), 'xl/');
  const shared = byTag(parseXml(await z.text('xl/sharedStrings.xml')), 'si').map((si) => byTag(si, 't').filter((t) => !byTag(si, 'rPh').some((ph) => ph.contains(t))).map((t) => t.textContent).join(''));
  const st = parseXml(await z.text('xl/styles.xml'));
  const codes = new Map(byTag(st, 'numFmt').map((f) => [+f.getAttribute('numFmtId'), f.getAttribute('formatCode') || '']));
  const theme = ['FFFFFF', '000000', 'E7E6E6', '44546A', '4472C4', 'ED7D31', 'A5A5A5', 'FFC000', '5B9BD5', '70AD47'];
  const color = (e) => {
    if (!e) return null;
    const rgb = e.getAttribute('rgb');
    if (rgb && /^[0-9a-f]{8}$/i.test(rgb)) return '#' + rgb.slice(2).toLowerCase();
    if (rgb && /^[0-9a-f]{6}$/i.test(rgb)) return '#' + rgb.toLowerCase();
    const th = e.getAttribute('theme');
    if (th != null && theme[+th]) { let c = '#' + theme[+th].toLowerCase(); const tint = +(e.getAttribute('tint') || 0); if (tint) c = mixColor(c, tint > 0 ? '#ffffff' : '#000000', Math.abs(tint)); return c; }
    return null;
  };
  const fonts = kids(byTag(st, 'fonts')[0], 'font').map((f) => {
    const o = {};
    if (kid(f, 'b') && attr(kid(f, 'b'), 'val') !== '0') o.b = true;
    if (kid(f, 'i') && attr(kid(f, 'i'), 'val') !== '0') o.i = true;
    if (kid(f, 'u') && attr(kid(f, 'u'), 'val') !== 'none') o.u = true;
    if (kid(f, 'strike') && attr(kid(f, 'strike'), 'val') !== '0') o.s = true;
    const c = color(kid(f, 'color'));
    if (c && c !== '#000000') o.c = c;
    const sz = +(attr(kid(f, 'sz'), 'val') || 11);
    if (Math.abs(sz - 11) > 0.6) o.fs = Math.round(sz * 13 / 11 * 2) / 2;
    const fam = (attr(kid(f, 'name'), 'val') || '').toLowerCase();
    if (/courier|consolas|mono/.test(fam)) o.ff = 'mono'; else if (/times|georgia|cambria|garamond|serif/.test(fam)) o.ff = 'serif';
    return o;
  });
  const fills = kids(byTag(st, 'fills')[0], 'fill').map((f) => { const p = kid(f, 'patternFill'); if (!p || p.getAttribute('patternType') !== 'solid') return null; return color(kid(p, 'fgColor')); });
  const borders = kids(byTag(st, 'borders')[0], 'border').map((b) => {
    let s = '', bc = null, bw = 1;
    for (const [tag, ch] of [['top', 't'], ['bottom', 'b'], ['left', 'l'], ['right', 'r']]) {
      const e = kid(b, tag);
      const style = e && e.getAttribute('style');
      if (style && style !== 'none') { s += ch; bc = bc || color(kid(e, 'color')); if (/medium|thick|double/.test(style)) bw = 2; }
    }
    return s ? { bd: s, bc: bc && bc !== '#000000' ? bc : null, bw: bw > 1 ? bw : null } : null;
  });
  const xfs = kids(byTag(st, 'cellXfs')[0], 'xf').map((x) => {
    const o = Object.assign({}, fonts[+(x.getAttribute('fontId') || 0)] || {});
    const fill = fills[+(x.getAttribute('fillId') || 0)];
    if (fill) o.bg = fill;
    const bd = borders[+(x.getAttribute('borderId') || 0)];
    if (bd) { o.bd = bd.bd; if (bd.bc) o.bc = bd.bc; if (bd.bw) o.bw = bd.bw; }
    const id = +(x.getAttribute('numFmtId') || 0);
    Object.assign(o, nfFromCode(codes.get(id) || NUMFMT_BUILTIN[id]));
    if (o.nf === 'num' && !o.dp && !o.sep) delete o.nf;
    const al = kid(x, 'alignment');
    if (al) {
      const h = al.getAttribute('horizontal'), v = al.getAttribute('vertical');
      if (h === 'center' || h === 'centerContinuous') o.al = 'c'; else if (h === 'right') o.al = 'r'; else if (h === 'left') o.al = 'l';
      if (v === 'top') o.va = 't'; else if (v === 'center') o.va = 'm';
      if (al.getAttribute('wrapText') === '1' || al.getAttribute('wrapText') === 'true') o.wr = true;
    }
    for (const k of Object.keys(o)) if (o[k] == null) delete o[k];
    return o;
  });
  const out = [];
  for (const shEl of byTag(wb, 'sheet')) {
    const path = rels.get(attr(shEl, 'id'));
    if (!path) continue;
    const xml = await z.text(path);
    if (!xml) continue;
    const d = parseXml(xml);
    const cells = new Map(), fmt = new Map(), cw = new Map(), rh = new Map();
    const sharedF = new Map();
    let count = 0;
    for (const rowEl of byTag(d, 'row')) {
      const ri = (parseInt(rowEl.getAttribute('r'), 10) || 1) - 1;
      if (ri > 99999) break;
      const ht = rowEl.getAttribute('ht');
      if (ht && rowEl.getAttribute('customHeight') === '1') rh.set(String(ri), Math.round(+ht * 4 / 3));
      let next = 0;
      for (const c of kids(rowEl, 'c')) {
        const ref = c.getAttribute('r');
        const ci = ref ? colIndex(ref) : next;
        next = ci + 1;
        if (ci > 1999 || ++count > 400000) continue;
        const t = c.getAttribute('t'), v = kid(c, 'v'), fEl = kid(c, 'f'), s = c.getAttribute('s');
        const look = s != null ? xfs[+s] : null;
        if (look && Object.keys(look).length) fmt.set(key(ri, ci), look);
        let raw = '';
        if (fEl) {
          const si = fEl.getAttribute('si');
          if (fEl.getAttribute('t') === 'shared' && si != null) {
            if (fEl.textContent) sharedF.set(si, { f: fEl.textContent, r: ri, c: ci });
            const base = sharedF.get(si);
            if (base) raw = shiftFormula('=' + base.f, ri - base.r, ci - base.c);
          } else if (fEl.textContent) raw = '=' + fEl.textContent;
          if (raw) raw = raw.replace(/_xlfn\.|_xlws\./g, '');
        }
        if (!raw) {
          if (t === 's') raw = shared[parseInt(v && v.textContent, 10)] || '';
          else if (t === 'inlineStr') raw = byTag(c, 't').map((x) => x.textContent).join('');
          else if (t === 'b') raw = v && v.textContent === '1' ? 'TRUE' : 'FALSE';
          else if (t === 'str' || t === 'e') raw = v ? v.textContent : '';
          else if (v) raw = String(Number(parseFloat(v.textContent).toPrecision(15)));
          // words that look like numbers or formulas stay words
          if ((t === 's' || t === 'inlineStr' || t === 'str') && (/^[=+\-]/.test(raw) || (raw.trim() !== '' && !isNaN(Number(raw))))) raw = "'" + raw;
        }
        if (raw !== '') cells.set(key(ri, ci), raw);
      }
    }
    for (const col of byTag(d, 'col')) {
      const a = +col.getAttribute('min') - 1, b = Math.min(+col.getAttribute('max') - 1, a + 200), w = +col.getAttribute('width');
      if (w && col.getAttribute('customWidth') !== '0') for (let i = a; i <= b; i++) cw.set(String(i), Math.round(w * 7 + 5));
    }
    const pane = byTag(d, 'pane')[0];
    let fr = 0, fc = 0;
    if (pane && /frozen/.test(pane.getAttribute('state') || '')) { fr = +(pane.getAttribute('ySplit') || 0); fc = +(pane.getAttribute('xSplit') || 0); }
    out.push({ name: shEl.getAttribute('name') || 'Sheet', cells, fmt, cw, rh, fr: Math.min(fr, 50), fc: Math.min(fc, 20) });
  }
  return out;
}
function parseCsv(text, delim) {
  const rows = [];
  let row = [], cell = '', i = 0, q = false;
  while (i < text.length) {
    const ch = text[i];
    if (q) {
      if (ch === '"') { if (text[i + 1] === '"') { cell += '"'; i += 2; continue; } q = false; i++; continue; }
      cell += ch; i++; continue;
    }
    if (ch === '"' && cell === '') { q = true; i++; continue; }
    if (ch === delim) { row.push(cell); cell = ''; i++; continue; }
    if (ch === '\r') { i++; continue; }
    if (ch === '\n') { row.push(cell); rows.push(row); row = []; cell = ''; i++; if (rows.length > 100000) break; continue; }
    cell += ch; i++;
  }
  if (cell !== '' || row.length) { row.push(cell); rows.push(row); }
  return rows;
}
async function importFile(file) {
  if (!canEdit()) return;
  let books;
  try { books = await readWorkbook(file); } catch (e) { toast('Couldn’t open it: ' + e.message, 6000); return; }
  if (!books.length) { toast('There was nothing in it'); return; }
  const empty = order.length === 1 && cellsOf(order.get(0)).size === 0 && fmtOf(order.get(0)).size === 0;
  let first = null;
  rebuildPending = true;
  change(() => {
    if (empty) { const old = order.get(0); order.delete(0, 1); sheetsY.delete(old); }
    for (const b of books) {
      const id = uid();
      const m = newSheetMap(freeName(b.name.replace(/[[\]:*?/\\]/g, ' ').slice(0, 80) || 'Sheet'));
      sheetsY.set(id, m);
      b.cells.forEach((v, k) => m.get('cells').set(k, v));
      b.fmt.forEach((v, k) => { if (b.cells.has(k) || v.bg || v.bd) m.get('fmt').set(k, v); });
      b.cw.forEach((v, k) => m.get('cw').set(k, v));
      b.rh.forEach((v, k) => m.get('rh').set(k, v));
      m.set('fr', b.fr); m.set('fc', b.fc);
      order.push([id]);
      if (!first) first = id;
    }
    if (empty && (!meta.get('title') || meta.get('title') === 'Untitled sheet')) meta.set('title', file.name.replace(/\.[^.]+$/, '').slice(0, 200));
  });
  rebuildPending = false;
  rebuild();
  switchTo(first);
  toast('Brought in ' + books.length + ' sheet' + (books.length === 1 ? '' : 's'));
}
collab.importFile = importFile;
async function importPick() {
  const files = await pickFiles('.xlsx,.xlsm,.csv,.tsv,.txt,text/csv,application/vnd.openxmlformats-officedocument.spreadsheetml.sheet', false);
  if (files[0]) importFile(files[0]);
}

// ---- files out: Excel (.xlsx), CSV, print -----------------------------------------------------------
function codeFor(f, t) {
  let nf = f.nf;
  if (!nf || nf === 'auto') nf = t === 'NUMBER_PERCENT' ? 'pct' : t === 'NUMBER_CURRENCY' ? 'cur' : t === 'NUMBER_DATE' ? 'date' : t === 'NUMBER_TIME' ? 'time' : t === 'NUMBER_DATETIME' ? 'dt' : f.dp != null ? 'num0' : null;
  const dp = f.dp, zeros = (n) => (n ? '.' + '0'.repeat(n) : '');
  switch (nf) {
    case 'num': return '#,##0' + zeros(dp != null ? dp : 2);
    case 'num0': return '0' + zeros(dp);
    case 'cur': return '"' + (f.sym || CUR_SYM) + '"#,##0' + zeros(dp != null ? dp : 2);
    case 'acc': return '"' + (f.sym || CUR_SYM) + '"#,##0' + zeros(dp != null ? dp : 2) + ';("' + (f.sym || CUR_SYM) + '"#,##0' + zeros(dp != null ? dp : 2) + ')';
    case 'pct': return '0' + zeros(dp || 0) + '%';
    case 'sci': return '0' + zeros(dp != null ? dp : 2) + 'E+00';
    case 'frac': return '# ??/??';
    case 'date': return 'yyyy-mm-dd';
    case 'time': return 'h:mm';
    case 'dt': return 'yyyy-mm-dd h:mm';
    case 'dur': return '[h]:mm:ss';
    case 'text': return '@';
    default: return null;
  }
}
async function exportXlsx() {
  const enc = new TextEncoder(), X = xmlEsc;
  const fonts = ['<font><sz val="11"/><name val="Calibri"/></font>'], fills = ['<fill><patternFill patternType="none"/></fill>', '<fill><patternFill patternType="gray125"/></fill>'];
  const borders = ['<border><left/><right/><top/><bottom/><diagonal/></border>'], numFmts = [], xfs = ['<xf numFmtId="0" fontId="0" fillId="0" borderId="0" xfId="0"/>'];
  const idx = (list, s) => { let i = list.indexOf(s); if (i < 0) { list.push(s); i = list.length - 1; } return i; };
  const xfMap = new Map();
  const hex = (c) => 'FF' + String(c || '#000000').slice(1).toUpperCase();
  const styleOf = (f, t) => {
    const code = codeFor(f, t);
    const sig = JSON.stringify([f.b, f.i, f.u, f.s, f.c, f.fs, f.ff, f.bg, f.bd, f.bc, f.bw, f.al, f.va, f.wr, code]);
    if (sig === JSON.stringify([]) || sig === '[null,null,null,null,null,null,null,null,null,null,null,null,null,null,null]') return 0;
    if (xfMap.has(sig)) return xfMap.get(sig);
    const font = '<font>' + (f.b ? '<b/>' : '') + (f.i ? '<i/>' : '') + (f.s ? '<strike/>' : '') + (f.u ? '<u/>' : '') + '<sz val="' + Math.round((f.fs || FONT_PX) * 11 / 13 * 2) / 2 + '"/>' + (f.c ? '<color rgb="' + hex(f.c) + '"/>' : '') + '<name val="' + (f.ff === 'mono' ? 'Courier New' : f.ff === 'serif' ? 'Georgia' : 'Calibri') + '"/></font>';
    const fi = idx(fonts, font);
    const fl = f.bg ? idx(fills, '<fill><patternFill patternType="solid"><fgColor rgb="' + hex(f.bg) + '"/><bgColor indexed="64"/></patternFill></fill>') : 0;
    let bi = 0;
    if (f.bd) {
      const side = (k, tag) => (f.bd.includes(k) ? '<' + tag + ' style="' + (f.bw > 1 ? 'medium' : 'thin') + '"><color rgb="' + hex(f.bc || '#1b2230') + '"/></' + tag + '>' : '<' + tag + '/>');
      bi = idx(borders, '<border>' + side('l', 'left') + side('r', 'right') + side('t', 'top') + side('b', 'bottom') + '<diagonal/></border>');
    }
    let ni = 0;
    if (code) { const built = { '0': 1, '0.00': 2, '#,##0': 3, '#,##0.00': 4, '0%': 9, '0.00%': 10, '0.00E+00': 11, '# ??/??': 13, '@': 49 }[code]; ni = built != null ? built : 164 + idx(numFmts, code); }
    const align = f.al || f.va || f.wr ? '<alignment' + (f.al ? ' horizontal="' + { l: 'left', c: 'center', r: 'right' }[f.al] + '"' : '') + (f.va ? ' vertical="' + (f.va === 't' ? 'top' : 'center') + '"' : '') + (f.wr ? ' wrapText="1"' : '') + '/>' : '';
    const xf = '<xf numFmtId="' + ni + '" fontId="' + fi + '" fillId="' + fl + '" borderId="' + bi + '" xfId="0"' + (ni ? ' applyNumberFormat="1"' : '') + (fi ? ' applyFont="1"' : '') + (fl ? ' applyFill="1"' : '') + (bi ? ' applyBorder="1"' : '') + (align ? ' applyAlignment="1">' + align + '</xf>' : '/>');
    const i = idx(xfs, xf);
    xfMap.set(sig, i);
    return i;
  };
  const files = [], names = [], used0 = new Set();
  const ids = order.toArray().filter((id) => sh(id));
  ids.forEach((id, si) => {
    let n = sheetName(id).replace(/[[\]:*?/\\]/g, ' ').slice(0, 31).trim() || 'Sheet' + (si + 1);
    while (used0.has(n.toLowerCase())) n = n.slice(0, 28) + ' ' + (si + 1);
    used0.add(n.toLowerCase());
    names.push(n);
    const rows = new Map();
    const keys = new Set([...cellsOf(id).keys(), ...fmtOf(id).keys()]);
    for (const k of keys) { const [r, c] = unkey(k); if (!rows.has(r)) rows.set(r, []); rows.get(r).push(c); }
    const rh = sh(id).get('rh'), cw = sh(id).get('cw');
    const rowXml = [...rows.keys()].sort((a, b) => a - b).map((r) => {
      const cs = rows.get(r).sort((a, b) => a - b).map((c) => {
        const raw = rawAt(r, c, id), f = fmtAt(r, c, id) || {};
        const t = raw ? typeAt(r, c, id) : '';
        const s = styleOf(f, t);
        const ref = A1(r, c), sa = s ? ' s="' + s + '"' : '';
        if (!raw) return s ? '<c r="' + ref + '"' + sa + '/>' : '';
        const v = valueAt(r, c, id);
        if (raw[0] === '=') {
          const fx0 = '<f>' + X(raw.slice(1)) + '</f>';
          if (typeof v === 'number') return '<c r="' + ref + '"' + sa + '>' + fx0 + '<v>' + v + '</v></c>';
          if (typeof v === 'boolean') return '<c r="' + ref + '"' + sa + ' t="b">' + fx0 + '<v>' + (v ? 1 : 0) + '</v></c>';
          if (isErr(v)) return '<c r="' + ref + '"' + sa + ' t="e">' + fx0 + '<v>' + X(v.value) + '</v></c>';
          return '<c r="' + ref + '"' + sa + ' t="str">' + fx0 + '<v>' + X(v == null ? '' : v) + '</v></c>';
        }
        if (typeof v === 'number' && f.nf !== 'text') return '<c r="' + ref + '"' + sa + '><v>' + v + '</v></c>';
        if (typeof v === 'boolean') return '<c r="' + ref + '"' + sa + ' t="b"><v>' + (v ? 1 : 0) + '</v></c>';
        const text = raw[0] === "'" ? raw.slice(1) : raw;
        return '<c r="' + ref + '"' + sa + ' t="inlineStr"><is><t xml:space="preserve">' + X(text) + '</t></is></c>';
      }).join('');
      const h = rh.get(String(r));
      return '<row r="' + (r + 1) + '"' + (h ? ' ht="' + Math.round(h * 0.75 * 10) / 10 + '" customHeight="1"' : '') + '>' + cs + '</row>';
    }).join('');
    const cols = [...cw.keys()].map(Number).sort((a, b) => a - b).map((c) => '<col min="' + (c + 1) + '" max="' + (c + 1) + '" width="' + Math.max(1, Math.round((cw.get(String(c)) - 5) / 7 * 100) / 100) + '" customWidth="1"/>').join('');
    const fr = sh(id).get('fr') || 0, fc = sh(id).get('fc') || 0;
    const pane = fr || fc ? '<pane' + (fc ? ' xSplit="' + fc + '"' : '') + (fr ? ' ySplit="' + fr + '"' : '') + ' topLeftCell="' + A1(fr, fc) + '" activePane="' + (fr && fc ? 'bottomRight' : fr ? 'bottomLeft' : 'topRight') + '" state="frozen"/>' : '';
    files.push({ name: 'xl/worksheets/sheet' + (si + 1) + '.xml', data: enc.encode('<?xml version="1.0" encoding="UTF-8" standalone="yes"?><worksheet xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main" xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships"><sheetViews><sheetView workbookViewId="0"' + (si === 0 ? ' tabSelected="1"' : '') + '>' + pane + '</sheetView></sheetViews><sheetFormatPr defaultRowHeight="18"/>' + (cols ? '<cols>' + cols + '</cols>' : '') + '<sheetData>' + rowXml + '</sheetData></worksheet>') });
  });
  const styles = '<?xml version="1.0" encoding="UTF-8" standalone="yes"?><styleSheet xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main">' +
    (numFmts.length ? '<numFmts count="' + numFmts.length + '">' + numFmts.map((c, i) => '<numFmt numFmtId="' + (164 + i) + '" formatCode="' + X(c) + '"/>').join('') + '</numFmts>' : '') +
    '<fonts count="' + fonts.length + '">' + fonts.join('') + '</fonts><fills count="' + fills.length + '">' + fills.join('') + '</fills><borders count="' + borders.length + '">' + borders.join('') + '</borders>' +
    '<cellStyleXfs count="1"><xf numFmtId="0" fontId="0" fillId="0" borderId="0"/></cellStyleXfs><cellXfs count="' + xfs.length + '">' + xfs.join('') + '</cellXfs><cellStyles count="1"><cellStyle name="Normal" xfId="0" builtinId="0"/></cellStyles></styleSheet>';
  files.push(
    { name: '[Content_Types].xml', data: enc.encode('<?xml version="1.0" encoding="UTF-8" standalone="yes"?><Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types"><Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/><Default Extension="xml" ContentType="application/xml"/><Override PartName="/xl/workbook.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.sheet.main+xml"/><Override PartName="/xl/styles.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.styles+xml"/>' + ids.map((_, i) => '<Override PartName="/xl/worksheets/sheet' + (i + 1) + '.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.worksheet+xml"/>').join('') + '</Types>') },
    { name: '_rels/.rels', data: enc.encode('<?xml version="1.0" encoding="UTF-8" standalone="yes"?><Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"><Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/officeDocument" Target="xl/workbook.xml"/></Relationships>') },
    { name: 'xl/workbook.xml', data: enc.encode('<?xml version="1.0" encoding="UTF-8" standalone="yes"?><workbook xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main" xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships"><bookViews><workbookView/></bookViews><sheets>' + names.map((n, i) => '<sheet name="' + X(n) + '" sheetId="' + (i + 1) + '" r:id="rId' + (i + 1) + '"/>').join('') + '</sheets><calcPr calcId="191029" fullCalcOnLoad="1"/></workbook>') },
    { name: 'xl/_rels/workbook.xml.rels', data: enc.encode('<?xml version="1.0" encoding="UTF-8" standalone="yes"?><Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">' + ids.map((_, i) => '<Relationship Id="rId' + (i + 1) + '" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/worksheet" Target="worksheets/sheet' + (i + 1) + '.xml"/>').join('') + '<Relationship Id="rId' + (ids.length + 1) + '" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/styles" Target="styles.xml"/></Relationships>') },
    { name: 'xl/styles.xml', data: enc.encode(styles) });
  const blob = zip(files.reverse());
  await shareOrDownload(new File([blob], fileSafe(docTitle()) + '.xlsx', { type: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet' }));
}
function usedRect(id) {
  const u = used.get(id) || { r: -1, c: -1 };
  let r = u.r, c = u.c;
  fmtOf(id).forEach((f, k) => { if (f.bg || f.bd) { const [rr, cc] = unkey(k); r = Math.max(r, rr); c = Math.max(c, cc); } });
  return { r, c };
}
async function exportCsv() {
  const u = usedRect(cur);
  const q = (v) => (/[",\n\r]/.test(v) ? '"' + v.replace(/"/g, '""') + '"' : v);
  const lines = [];
  for (let r = 0; r <= u.r; r++) {
    const row = [];
    for (let c = 0; c <= u.c; c++) { const v = valueAt(r, c); const f = fmtAt(r, c) || {}; row.push(q(v == null ? '' : isErr(v) ? v.value : typeof v === 'number' && (f.nf === 'date' || f.nf === 'dt' || /DATE|TIME/.test(typeAt(r, c))) ? shown(r, c).t : String(v))); }
    lines.push(row.join(','));
  }
  await shareOrDownload(new File(['﻿' + lines.join('\r\n') + '\r\n'], fileSafe(docTitle() + (order.length > 1 ? ' - ' + sheetName(cur) : '')) + '.csv', { type: 'text/csv' }));
}
function printSheet() {
  const u = usedRect(cur);
  const area = $('printArea');
  if (u.r < 0) { toast('This sheet is empty'); return; }
  const table = el('table');
  const cols = el('colgroup');
  for (let c = 0; c <= u.c; c++) { const col = el('col'); col.style.width = (colX[c + 1] - colX[c]) / Z + 'px'; cols.append(col); }
  table.append(cols);
  for (let r = 0; r <= u.r; r++) {
    const tr = el('tr');
    for (let c = 0; c <= u.c; c++) {
      const s = shown(r, c), f = fmtAt(r, c) || {};
      const td = el('td', { text: s.t });
      const st = td.style;
      if (f.b) st.fontWeight = '700';
      if (f.i) st.fontStyle = 'italic';
      if (f.u || f.s) st.textDecoration = (f.u ? 'underline ' : '') + (f.s ? 'line-through' : '');
      if (f.c) st.color = f.c;
      if (f.bg) st.background = f.bg;
      if (f.fs) st.fontSize = f.fs + 'px';
      st.textAlign = f.al === 'c' ? 'center' : f.al === 'r' || (!f.al && (s.n || s.b)) ? 'right' : 'left';
      if (f.wr) st.whiteSpace = 'pre-wrap';
      if (f.bd) for (const [k, side] of [['t', 'Top'], ['b', 'Bottom'], ['l', 'Left'], ['r', 'Right']]) if (f.bd.includes(k)) st['border' + side] = (f.bw > 1 ? 2 : 1) + 'px solid ' + (f.bc || '#1b2230');
      tr.append(td);
    }
    table.append(tr);
  }
  area.replaceChildren(el('h1', { text: docTitle() + (order.length > 1 ? ' · ' + sheetName(cur) : '') }), table);
  if (!showGrid) area.classList.add('noGrid'); else area.classList.remove('noGrid');
  setTimeout(() => window.print(), 50);
}

// ---- the library's picture of it -----------------------------------------------------------------------
collab.thumb = () => {
  const id = order.get(0);
  if (!id || !sh(id)) return null;
  const W = 480, H = 300;
  const c = document.createElement('canvas');
  c.width = W; c.height = H;
  const x = c.getContext('2d');
  x.fillStyle = '#ffffff'; x.fillRect(0, 0, W, H);
  const cw = sh(id).get('cw'), rh = sh(id).get('rh');
  const zx = 1.5;
  let yy = 0;
  x.textBaseline = 'middle';
  for (let r = 0; r < 40 && yy < H; r++) {
    const h = ((rh.get(String(r))) ?? DEF_H) * zx;
    let xx = 0;
    for (let cc = 0; cc < 30 && xx < W; cc++) {
      const w = ((cw.get(String(cc))) ?? DEF_W) * zx;
      const f = fmtAt(r, cc, id) || {};
      if (f.bg) { x.fillStyle = f.bg; x.fillRect(xx, yy, w, h); }
      x.strokeStyle = '#e4e1d9'; x.lineWidth = 1; x.strokeRect(xx + 0.5, yy + 0.5, w, h);
      const s = rawAt(r, cc, id) ? shown(r, cc, id) : { t: '' };
      if (s.t) {
        x.font = (f.i ? 'italic ' : '') + (f.b ? '700 ' : '400 ') + Math.round((f.fs || FONT_PX) * zx) + 'px ' + FAMILY;
        x.fillStyle = s.e ? C.err : f.c || C.text;
        x.save(); x.beginPath(); x.rect(xx, yy, w, h); x.clip();
        const tw = x.measureText(s.t).width, al = f.al || (s.n ? 'r' : 'l');
        x.fillText(s.t, al === 'r' ? xx + w - 4 - tw : al === 'c' ? xx + w / 2 - tw / 2 : xx + 4, yy + h / 2);
        x.restore();
      }
      xx += w;
    }
    yy += h;
  }
  return c;
};

// ---- start --------------------------------------------------------------------------------------------
hooks.synced.push((first) => {
  if (first && !order.length && canEdit()) addSheet('Sheet1');
  if (!sh(cur)) cur = order.get(0) || null;
  rebuild();
  drawTabs();
  layoutChanged();
  if (first) select(0, 0);
});
hooks.role.push(() => { buildMenubar(); drawSoon(); placeCharts(); });
hooks.people.push(() => drawSoon());
undoMgr.on('stack-cleared', refreshToolbar);
doc.on('afterTransaction', () => { if (!editing) fx.value = rawAt(sel.r, sel.c); updateStatsSoon(); drawChartsSoon(); refreshToolbar(); });
let statsT = 0;
function updateStatsSoon() { clearTimeout(statsT); statsT = setTimeout(updateStats, 120); }
buildToolbar();
buildMenubar();
rebuild();
startCollab();
// what this device already has (its offline copy) shows at once, before the Pi answers
if (idb && idb.whenSynced) idb.whenSynced.then(() => { if (!sh(cur)) cur = order.get(0) || null; rebuild(); drawTabs(); layoutChanged(); if (!net.synced) selectionChanged(); });
