'use strict';
// Pi Notes Documents: a word processor kept on the Pi and shared live (like Word or Google Docs).
// The shared document (Yjs): text = the writing (Quill's rich text), meta = title, kind, page { size, margin }.
// Pictures are kept on the Pi by their SHA-256 name (the same store as presentations), and on this device.

const ytext = doc.getText('text');
const Delta = Quill.import('delta');
const FONTS = [
  ['Default', '-apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, Helvetica, Arial, sans-serif'],
  ['Georgia', 'Georgia, "Times New Roman", serif'], ['Times New Roman', '"Times New Roman", Times, serif'], ['Fraunces', 'Fraunces, Georgia, serif'],
  ['Arial', 'Arial, Helvetica, sans-serif'], ['Helvetica', '"Helvetica Neue", Helvetica, Arial, sans-serif'], ['Verdana', 'Verdana, Geneva, sans-serif'],
  ['Garamond', 'Garamond, "EB Garamond", Georgia, serif'], ['Courier New', '"Courier New", Courier, monospace'], ['Menlo', 'Menlo, Consolas, ui-monospace, monospace'],
  ['Comic Sans MS', '"Comic Sans MS", "Comic Neue", "Chalkboard SE", cursive'], ['Avenir Next', '"Avenir Next", Avenir, "Segoe UI", sans-serif'],
];
window.docsFontCss = (name) => (FONTS.find((f) => f[0] === name) || [name, '"' + String(name).replace(/["\\]/g, '') + '", sans-serif'])[1];
const SIZES = ['8pt', '9pt', '10pt', '11pt', '12pt', '14pt', '16pt', '18pt', '20pt', '24pt', '28pt', '36pt', '48pt', '72pt'];
const PAGE_SIZES = { a4: ['A4', 794, 1123], letter: ['Letter', 816, 1056], a5: ['A5', 559, 794], legal: ['Legal', 816, 1344] };
const MARGINS = { normal: ['Normal (2.5 cm)', 96], narrow: ['Narrow (1.3 cm)', 48], wide: ['Wide (3.8 cm)', 144] };
const pageSetup = () => Object.assign({ size: /en-US/i.test(navigator.language) ? 'letter' : 'a4', margin: 'normal' }, meta.get('page') || {});

// ---- pictures: kept here (IndexedDB) and on the Pi ---------------------------------------------------
const picUrls = new Map();
let picDb = null;
function picStore() {
  if (picDb) return picDb;
  picDb = new Promise((resolve) => {
    let rq;
    try { rq = indexedDB.open('pinotes-doc-assets', 1); } catch (e) { resolve(null); return; }
    rq.onupgradeneeded = () => { rq.result.createObjectStore('assets'); rq.result.createObjectStore('pending'); };
    rq.onsuccess = () => resolve(rq.result);
    rq.onerror = () => resolve(null);
  });
  return picDb;
}
async function idbDo(store, mode, fn) {
  const db = await picStore();
  if (!db) return null;
  return new Promise((resolve) => {
    try {
      const tx = db.transaction(store, mode);
      const rq = fn(tx.objectStore(store));
      tx.oncomplete = () => resolve(rq ? rq.result : null);
      tx.onerror = () => resolve(null);
    } catch (e) { resolve(null); }
  });
}
const idbGet = (s, k) => idbDo(s, 'readonly', (st) => st.get(k));
const idbPut = (s, k, v) => idbDo(s, 'readwrite', (st) => st.put(v, k));
const idbDel = (s, k) => idbDo(s, 'readwrite', (st) => st.delete(k));
const idbKeys = (s) => idbDo(s, 'readonly', (st) => st.getAllKeys());
function sniff(b) {
  if (b[0] === 0x89 && b[1] === 0x50) return 'image/png';
  if (b[0] === 0xff && b[1] === 0xd8) return 'image/jpeg';
  if (b[0] === 0x47 && b[1] === 0x49) return 'image/gif';
  if (b[8] === 0x57 && b[9] === 0x45 && b[10] === 0x42 && b[11] === 0x50) return 'image/webp';
  return '';
}
async function sha256(buf) {
  const h = await crypto.subtle.digest('SHA-256', buf);
  return [...new Uint8Array(h)].map((b) => b.toString(16).padStart(2, '0')).join('');
}
async function picBlob(hash) {
  let blob = await idbGet('assets', hash);
  if (blob) return blob;
  if (!PRES.pid) throw new Error('not yet');
  const r = await fetch(presApi('/assets/' + hash), { headers: authHeaders() });
  if (!r.ok) throw new Error('No picture ' + r.status);
  const buf = new Uint8Array(await r.arrayBuffer());
  const type = sniff(buf);
  if (!type) throw new Error('Not a picture');
  blob = new Blob([buf], { type });
  idbPut('assets', hash, blob);
  return blob;
}
async function picUrl(hash) {
  if (picUrls.has(hash)) return picUrls.get(hash);
  const p = picBlob(hash).then((b) => URL.createObjectURL(b));
  picUrls.set(hash, p);
  p.catch(() => picUrls.delete(hash));
  return p;
}
// Quill makes a picture's element; this fills it in (tries again later while offline)
window.docsPicture = (node, img) => {
  const h = node.getAttribute('data-h');
  if (!h) return;
  let tries = 0;
  const load = () => picUrl(h).then((u) => { img.src = u; }).catch(() => { if (++tries < 10) setTimeout(load, Math.min(30000, 400 * 2 ** tries)); });
  load();
};
async function blobImage(blob) {
  return new Promise((resolve, reject) => {
    const url = URL.createObjectURL(blob);
    const img = new Image();
    img.onload = () => resolve(img);
    img.onerror = () => { URL.revokeObjectURL(url); reject(new Error('That picture can’t be read')); };
    img.src = url;
  });
}
// a picture file -> PNG (when it has see-through parts) or JPEG, at most 2000 px across
async function preparePicture(blob) {
  const buf = new Uint8Array(await blob.arrayBuffer());
  let type = sniff(buf);
  const img = await blobImage(new Blob([buf], { type: blob.type || type || 'image/png' }));
  const iw = img.naturalWidth, ih = img.naturalHeight;
  if (!type || buf.length > 2.5e6 || Math.max(iw, ih) > 2000) {
    const k = Math.min(1, 2000 / Math.max(iw, ih));
    const c = document.createElement('canvas');
    c.width = Math.max(1, Math.round(iw * k)); c.height = Math.max(1, Math.round(ih * k));
    const x = c.getContext('2d');
    const alpha = type === 'image/png' || type === 'image/webp' || type === 'image/gif' || /svg/.test(blob.type);
    if (!alpha) { x.fillStyle = '#fff'; x.fillRect(0, 0, c.width, c.height); }
    x.drawImage(img, 0, 0, c.width, c.height);
    const out = await new Promise((r) => c.toBlob(r, alpha ? 'image/png' : 'image/jpeg', 0.88));
    URL.revokeObjectURL(img.src);
    return { bytes: new Uint8Array(await out.arrayBuffer()), type: alpha ? 'image/png' : 'image/jpeg', w: c.width, h: c.height };
  }
  URL.revokeObjectURL(img.src);
  return { bytes: buf, type, w: iw, h: ih };
}
async function storePicture(blob) {
  const p = await preparePicture(blob);
  const hash = await sha256(p.bytes);
  const b = new Blob([p.bytes], { type: p.type });
  await idbPut('assets', hash, b);
  picUrls.set(hash, Promise.resolve(URL.createObjectURL(b)));
  await idbPut('pending', PRES.pid + '/' + hash, 1);
  flushUploads();
  return { hash, w: p.w, h: p.h };
}
let uploading = false;
async function flushUploads() {
  if (uploading || !canEdit() || !net.synced) return;
  uploading = true;
  try {
    for (const k of (await idbKeys('pending')) || []) {
      const [pid, hash] = String(k).split('/');
      if (pid !== PRES.pid) continue;
      const blob = await idbGet('assets', hash);
      if (!blob) { await idbDel('pending', k); continue; }
      try {
        const r = await fetch(presApi('/assets/' + hash), { method: 'PUT', headers: authHeaders(), body: blob });
        if (r.ok || r.status === 415 || r.status === 413 || r.status === 400) await idbDel('pending', k);
        if (r.status === 413) toast('This document has too many pictures', 5000);
      } catch (e) { break; }
    }
  } finally { uploading = false; }
}

// ---- the editor ----------------------------------------------------------------------------------
const quill = new Quill($('editor'), {
  placeholder: 'Start writing…',
  modules: {
    toolbar: false, table: true, cursors: { hideDelayMs: 4000, transformOnTextChange: true }, history: {},
    keyboard: { bindings: {
      tableTab: { key: 'Tab', format: ['table'], handler: (range) => { const [cell] = quill.getLine(range.index); const next = cell && cell.next; if (next) quill.setSelection(next.offset(quill.scroll), 0, 'user'); else { tableModule().insertRowBelow(); } return false; } },
      header1: { key: '1', shortKey: true, altKey: true, handler: () => { blockStyle('h1'); return false; } },
      header2: { key: '2', shortKey: true, altKey: true, handler: () => { blockStyle('h2'); return false; } },
      header3: { key: '3', shortKey: true, altKey: true, handler: () => { blockStyle('h3'); return false; } },
      normal: { key: '0', shortKey: true, altKey: true, handler: () => { blockStyle('p'); return false; } },
      link: { key: 'k', shortKey: true, handler: () => { linkDialog(); return false; } },
      bullets: { key: '8', shortKey: true, shiftKey: true, handler: () => { toggleList('bullet'); return false; } },
      numbers: { key: '7', shortKey: true, shiftKey: true, handler: () => { toggleList('ordered'); return false; } },
      strike: { key: 'x', shortKey: true, shiftKey: true, handler: () => { toggleFormat('strike'); return false; } },
      clear: { key: '\\', shortKey: true, handler: () => { clearFormatting(); return false; } },
      mdHeader: shortcutBinding(/^#{1,4}$/, (at, p) => quill.formatLine(at, 1, 'header', p.length, 'user')),
      mdQuote: shortcutBinding(/^>$/, (at) => quill.formatLine(at, 1, 'blockquote', true, 'user')),
      mdLine: shortcutBinding(/^(---|\*\*\*)$/, (at) => { quill.insertEmbed(at, 'divider', true, 'user'); quill.setSelection(at + 1, 0, 'user'); }),
    } },
  },
});
const tableModule = () => quill.getModule('table');
const binding = new QuillBinding(ytext, quill, aw);
const undoMgr = new Y.UndoManager(ytext, { trackedOrigins: new Set([binding, LOCAL]), captureTimeout: 600 });
window.docsHistory = { undo: () => undoMgr.undo(), redo: () => undoMgr.redo() };
quill.enable(false);

// ---- what the toolbar does ------------------------------------------------------------------------
let lastRange = { index: 0, length: 0 };
quill.on('selection-change', (r) => { if (r) lastRange = r; refreshToolbar(); placeBars(); });
quill.on('text-change', (delta, old, source) => {
  refreshToolbar();
  wordsSoon();
  outlineSoon();
  placeBars();
});
const range = () => quill.getSelection() || lastRange;
function fmt(name, value) {
  if (!canEdit()) return;
  const r = range();
  quill.focus();
  quill.setSelection(r, 'silent');
  quill.format(name, value, 'user');
  refreshToolbar();
}
function toggleFormat(name) { const f = quill.getFormat(range()); fmt(name, !f[name]); }
function toggleList(kind) { const f = quill.getFormat(range()); fmt('list', f.list === kind ? false : kind); }
function blockStyle(s) {
  const r = range();
  quill.setSelection(r, 'silent');
  const set = (h, q, c) => { quill.formatLine(r.index, Math.max(1, r.length), { header: h || false, blockquote: !!q, 'code-block': c || false }, 'user'); };
  if (s === 'p') set(false);
  else if (/^h\d$/.test(s)) set(+s[1]);
  else if (s === 'title') { set(1); quill.formatText(r.index, 0, {}, 'user'); }
  else if (s === 'quote') set(false, true);
  else if (s === 'code') set(false, false, 'plain');
  refreshToolbar();
  quill.focus();
}
function clearFormatting() {
  const r = range();
  if (!r) return;
  if (r.length) quill.removeFormat(r.index, r.length, 'user');
  else { const f = quill.getFormat(r); for (const k of Object.keys(f)) if (!['header', 'list', 'blockquote', 'code-block', 'align', 'indent', 'table'].includes(k)) quill.format(k, false, 'user'); }
  refreshToolbar();
}
function indent(d) {
  const r = range();
  const f = quill.getFormat(r);
  const v = (f.indent || 0) + d;
  quill.formatLine(r.index, Math.max(1, r.length), 'indent', v > 0 ? Math.min(8, v) : false, 'user');
}
// typing "# " starts a heading, "> " a quote, "---" a line (Quill itself does "- ", "1. ", "[] " lists)
function shortcutBinding(prefix, apply) {
  return {
    key: ' ', shiftKey: null, collapsed: true, format: { 'code-block': false, blockquote: false, table: false, list: false, header: false }, prefix,
    handler(r, ctx) {
      const [line, offset] = quill.getLine(r.index);
      if (!line || offset > ctx.prefix.length) return true;
      const start = r.index - offset;
      quill.deleteText(start, ctx.prefix.length, 'user');
      apply(start, ctx.prefix.trim());
      return false;
    },
  };
}
// ---- the tool bar ---------------------------------------------------------------------------------
const tbEls = {};
function tbBtn(label, fn, title, cls) {
  const b = button(label, fn, cls || '', { title, 'aria-label': title });
  b.addEventListener('pointerdown', (e) => e.preventDefault());       // the writing keeps its place
  return b;
}
const STYLE_NAMES = [['p', 'Normal text'], ['title', 'Title'], ['h1', 'Heading 1'], ['h2', 'Heading 2'], ['h3', 'Heading 3'], ['h4', 'Heading 4'], ['quote', 'Quote'], ['code', 'Code']];
function buildToolbar() {
  const bar = $('toolbar');
  const sep = () => el('span', { class: 'tsep' });
  const style = el('select', { title: 'Style', 'aria-label': 'Style' }, ...STYLE_NAMES.filter(([k]) => k !== 'title').map(([k, n]) => el('option', { value: k, text: n })));
  style.addEventListener('change', () => blockStyle(style.value));
  const font = el('select', { title: 'Font', 'aria-label': 'Font', class: 'fontSel' }, ...FONTS.map(([n]) => el('option', { value: n, text: n })));
  font.addEventListener('change', () => fmt('font', font.value === 'Default' ? false : font.value));
  const size = el('select', { title: 'Text size', 'aria-label': 'Text size' }, ...SIZES.map((s) => el('option', { value: s, text: s.replace('pt', '') })));
  size.addEventListener('change', () => fmt('size', size.value === '11pt' ? false : size.value));
  const colorBtn = (label, prop, title, def) => {
    const i = el('i');
    const b = tbBtn('', (e) => colorPop(e.currentTarget, quill.getFormat(range())[prop], (c) => fmt(prop, c || false), { none: prop === 'background' ? 'No highlight' : 'Automatic' }), title, 'colorBtn');
    b.append(el('span', { text: label }), i);
    i.style.background = def;
    return [b, i];
  };
  const [tc, tci] = colorBtn('A', 'color', 'Text colour', '#1b2230');
  const [hl, hli] = colorBtn('✎', 'background', 'Highlight', '#fff176');
  Object.assign(tbEls, {
    undo: tbBtn('↶', () => undoMgr.undo(), 'Undo'), redo: tbBtn('↷', () => undoMgr.redo(), 'Redo'), style, font, size, tci, hli,
    bold: tbBtn('B', () => toggleFormat('bold'), 'Bold', 'tb'), italic: tbBtn('I', () => toggleFormat('italic'), 'Italic', 'ti'),
    underline: tbBtn('U', () => toggleFormat('underline'), 'Underline', 'tu'), strike: tbBtn('S', () => toggleFormat('strike'), 'Strikethrough', 'ts'),
    left: tbBtn('⟸', () => fmt('align', false), 'Align left'), center: tbBtn('≡', () => fmt('align', 'center'), 'Centre'), right: tbBtn('⟹', () => fmt('align', 'right'), 'Align right'), justify: tbBtn('☰', () => fmt('align', 'justify'), 'Justify'),
    bullet: tbBtn('•', () => toggleList('bullet'), 'Bullets'), ordered: tbBtn('1.', () => toggleList('ordered'), 'Numbering'), check: tbBtn('☑', () => { const f = quill.getFormat(range()); fmt('list', f.list === 'checked' || f.list === 'unchecked' ? false : 'unchecked'); }, 'To-do list'),
    link: tbBtn('🔗', () => linkDialog(), 'Link'),
  });
  bar.replaceChildren(
    tbEls.undo, tbEls.redo, sep(), style, font, size, sep(),
    tbEls.bold, tbEls.italic, tbEls.underline, tbEls.strike, tc, hl, tbBtn('x²', () => { const f = quill.getFormat(range()); fmt('script', f.script === 'super' ? false : 'super'); }, 'Superscript'),
    tbBtn('x₂', () => { const f = quill.getFormat(range()); fmt('script', f.script === 'sub' ? false : 'sub'); }, 'Subscript'), sep(),
    tbEls.left, tbEls.center, tbEls.right, tbEls.justify, sep(),
    tbEls.bullet, tbEls.ordered, tbEls.check, tbBtn('⇤', () => indent(-1), 'Less indent'), tbBtn('⇥', () => indent(1), 'More indent'), sep(),
    tbEls.link, tbBtn('🖼', () => insertPicture(), 'Picture'), tbBtn('▦', (e) => tablePicker(e.currentTarget), 'Table'), tbBtn('―', () => insertEmbed('divider'), 'Line'),
    tbBtn('⌫', () => clearFormatting(), 'Clear formatting'),
  );
  refreshToolbar();
}
function refreshToolbar() {
  if (!tbEls.bold) return;
  let f = {};
  try { f = quill.getFormat(range()); } catch (e) { f = {}; }
  for (const k of ['bold', 'italic', 'underline', 'strike']) tbEls[k].classList.toggle('on', !!f[k]);
  tbEls.left.classList.toggle('on', !f.align);
  tbEls.center.classList.toggle('on', f.align === 'center');
  tbEls.right.classList.toggle('on', f.align === 'right');
  tbEls.justify.classList.toggle('on', f.align === 'justify');
  tbEls.bullet.classList.toggle('on', f.list === 'bullet');
  tbEls.ordered.classList.toggle('on', f.list === 'ordered');
  tbEls.check.classList.toggle('on', f.list === 'checked' || f.list === 'unchecked');
  tbEls.link.classList.toggle('on', !!f.link);
  tbEls.style.value = f.header ? 'h' + f.header : f.blockquote ? 'quote' : f['code-block'] ? 'code' : 'p';
  tbEls.font.value = typeof f.font === 'string' ? f.font : 'Default';
  tbEls.size.value = typeof f.size === 'string' && SIZES.includes(f.size) ? f.size : '11pt';
  tbEls.tci.style.background = typeof f.color === 'string' ? f.color : '#1b2230';
  tbEls.hli.style.background = typeof f.background === 'string' ? f.background : '#fff176';
  tbEls.undo.disabled = !undoMgr.undoStack.length;
  tbEls.redo.disabled = !undoMgr.redoStack.length;
}
undoMgr.on('stack-item-added', refreshToolbar);
undoMgr.on('stack-item-popped', refreshToolbar);

// ---- links, pictures, tables, lines --------------------------------------------------------------
function linkDialog() {
  if (!canEdit()) return;
  const r = range();
  const f = quill.getFormat(r);
  let text = r.length ? quill.getText(r.index, r.length) : '';
  let at = r;
  if (!r.length && f.link) {          // the whole link the cursor is in
    const [leaf, off] = quill.getLeaf(r.index);
    if (leaf) { const idx = r.index - off; at = { index: idx, length: leaf.length() }; text = quill.getText(idx, leaf.length()); }
  }
  const t = el('input', { type: 'text', value: text, placeholder: 'What it says' });
  const u = el('input', { type: 'url', value: typeof f.link === 'string' ? f.link : '', placeholder: 'https://…' });
  const ok = () => {
    let url = u.value.trim();
    if (url && !/^(https?:|mailto:|tel:)/i.test(url)) url = (/^[^\s@]+@[^\s@]+$/.test(url) ? 'mailto:' : 'https://') + url;
    const words = t.value || url;
    if (!url) { if (at.length) quill.formatText(at.index, at.length, 'link', false, 'user'); return; }
    if (at.length) quill.deleteText(at.index, at.length, 'user');
    quill.insertText(at.index, words, Object.assign({}, quill.getFormat(at.index), { link: url }), 'user');
    quill.setSelection(at.index + words.length, 0, 'user');
  };
  modal({ title: f.link ? 'Change the link' : 'Add a link', enter: ok, body: [el('label', {}, 'Text', t), el('label', {}, 'Link to', u)],
    buttons: [f.link ? ['Remove link', () => { quill.formatText(at.index, at.length, 'link', false, 'user'); }, 'danger'] : null, ['Cancel', null], ['OK', ok, 'primary']].filter(Boolean), focus: false });
  setTimeout(() => (text ? u : t).focus(), 30);
}
async function insertPicture(files) {
  if (!canEdit()) return;
  files = files || await pickFiles('image/*', true);
  if (!files.length) return;
  const at = range().index;
  let i = at;
  for (const f of files) {
    try {
      const p = await storePicture(f);
      const page = PAGE_SIZES[pageSetup().size], m = MARGINS[pageSetup().margin][1];
      const w = Math.min(p.w, page[1] - 2 * m);
      quill.insertEmbed(i, 'picture', { h: p.hash, w: Math.round(w) }, 'user');
      i++;
    } catch (e) { toast(e.message, 5000); }
  }
  quill.setSelection(i, 0, 'user');
}
function insertEmbed(kind) {
  if (!canEdit()) return;
  const r = range();
  quill.insertEmbed(r.index, kind, true, 'user');
  quill.setSelection(r.index + 1, 0, 'user');
}
function tablePicker(anchor) {
  if (!canEdit()) return;
  const grid = el('div', { class: 'tablePick' });
  const label = el('div', { class: 'mhead', text: 'Table' });
  for (let r = 1; r <= 8; r++) for (let c = 1; c <= 8; c++) {
    const b = button('', () => { closeMenu(); insertTable(r, c); }, 'tp');
    b.dataset.r = r; b.dataset.c = c;
    b.addEventListener('pointerenter', () => { label.textContent = c + ' × ' + r; for (const x of grid.children) x.classList.toggle('on', +x.dataset.r <= r && +x.dataset.c <= c); });
    grid.append(b);
  }
  openMenu(anchor, [{ node: label }, { node: grid }]);
}
function insertTable(rows, cols) {
  const r = range();
  quill.setSelection(r.index, 0, 'silent');
  if (quill.getFormat(r).table) { toast('A table can’t go inside a table'); return; }
  // on a line of its own
  const [line, off] = quill.getLine(r.index);
  if (line && line.length() > 1) { quill.insertText(r.index + (line.length() - 1 - off), '\n', 'user'); quill.setSelection(r.index + (line.length() - off), 0, 'silent'); }
  tableModule().insertTable(rows, cols);
}
function inTable() { try { return !!quill.getFormat(range()).table; } catch (e) { return false; } }
const tableItems = () => {
  const t = tableModule();
  return [['Row above', () => t.insertRowAbove()], ['Row below', () => t.insertRowBelow()], ['Column left', () => t.insertColumnLeft()], ['Column right', () => t.insertColumnRight()], '-',
    ['Delete row', () => t.deleteRow()], ['Delete column', () => t.deleteColumn()], ['Delete table', () => t.deleteTable(), null, false, false, 'danger']];
};

// small bars by a picture or a table
let picSel = null;
$('editor').addEventListener('click', (e) => {
  const p = e.target.closest('.docPic');
  if (p && canEdit()) {
    picSel = p;
    const blot = Quill.find(p);
    if (blot) quill.setSelection(quill.getIndex(blot), 1, 'user');
    placeBars();
  } else if (picSel) { picSel = null; placeBars(); }
});
function placeBars() {
  const pb = $('picBar'), tb = $('tableBar');
  if (picSel && !document.contains(picSel)) picSel = null;
  document.querySelectorAll('.docPic.on').forEach((x) => x.classList.remove('on'));
  if (picSel && canEdit()) {
    picSel.classList.add('on');
    const r = picSel.getBoundingClientRect();
    const blot = Quill.find(picSel);
    const v = blot ? blot.constructor.value(picSel) : {};
    const set = (patch) => {
      const b = Quill.find(picSel);
      if (!b) return;
      const idx = quill.getIndex(b);
      const nv = Object.assign({}, b.constructor.value(picSel), patch);
      quill.deleteText(idx, 1, 'user');
      quill.insertEmbed(idx, 'picture', nv, 'user');
      quill.setSelection(idx, 1, 'user');
      picSel = quill.getLeaf(idx + 1)[0] && quill.getLeaf(idx + 1)[0].domNode && quill.getLeaf(idx + 1)[0].domNode.closest ? quill.getLeaf(idx + 1)[0].domNode.closest('.docPic') : null;
      setTimeout(placeBars, 0);
    };
    const full = $('page').clientWidth - 2 * MARGINS[pageSetup().margin][1] / 1;
    pb.replaceChildren(
      ...[['¼', 0.25], ['½', 0.5], ['¾', 0.75], ['Full', 1]].map(([n, k]) => button(n, () => set({ w: Math.round(full / zoom * k) }), 'flat')),
      el('span', { class: 'tsep' }),
      button('Delete', () => { const b = Quill.find(picSel); if (b) quill.deleteText(quill.getIndex(b), 1, 'user'); picSel = null; placeBars(); }, 'flat danger'));
    void v;
    pb.hidden = false;
    pb.style.left = clamp(r.left + r.width / 2 - pb.offsetWidth / 2, 8, window.innerWidth - pb.offsetWidth - 8) + 'px';
    pb.style.top = Math.max(60, r.top - pb.offsetHeight - 8) + 'px';
  } else pb.hidden = true;
  if (inTable() && canEdit() && quill.hasFocus()) {
    const b = quill.getBounds(range().index);
    const er = quill.root.getBoundingClientRect();
    tb.replaceChildren(button('▦ Table ▾', (e) => openMenu(e.currentTarget, tableItems()), 'flat'));
    tb.hidden = false;
    tb.style.left = clamp(er.left + b.left, 8, window.innerWidth - tb.offsetWidth - 8) + 'px';
    tb.style.top = Math.max(60, er.top + b.top - tb.offsetHeight - 6) + 'px';
  } else tb.hidden = true;
}
$('desk').addEventListener('scroll', () => placeBars(), { passive: true });

// ---- words, outline, zoom ---------------------------------------------------------------------------
let wordsT = 0;
function wordsSoon() { clearTimeout(wordsT); wordsT = setTimeout(countWords, 300); }
function countWords() {
  const t = quill.getText();
  const r = quill.getSelection();
  const part = r && r.length ? quill.getText(r.index, r.length) : null;
  const n = (s) => (s.match(/[\p{L}\p{N}][\p{L}\p{N}'’-]*/gu) || []).length;
  $('words').textContent = (part ? n(part) + ' of ' : '') + n(t).toLocaleString() + ' words · ' + Math.max(1, Math.round(n(t) / 230)) + ' min read';
}
quill.on('selection-change', () => wordsSoon());
let outlineT = 0;
function outlineSoon() { if ($('outline').hidden) return; clearTimeout(outlineT); outlineT = setTimeout(drawOutline, 400); }
function drawOutline() {
  const box = $('outline');
  const items = [];
  for (const line of quill.getLines()) {
    const f = line.formats ? line.formats() : {};
    if (f.header) items.push({ level: f.header, text: line.domNode.textContent.trim(), line });
  }
  box.replaceChildren(el('div', { class: 'mhead', text: 'Outline' }), ...(items.length ? items.map((it) => {
    const b = button(it.text || '(empty heading)', () => { const idx = quill.getIndex(it.line); quill.setSelection(idx, 0, 'user'); it.line.domNode.scrollIntoView({ block: 'center', behavior: 'smooth' }); }, 'outItem l' + it.level);
    return b;
  }) : [el('p', { class: 'hint', text: 'Headings show here. Choose “Heading 1” in the style list, or type “# ” at the start of a line.' })]));
}
$('outlineBtn').addEventListener('click', () => { const o = $('outline'); o.hidden = !o.hidden; $('outlineBtn').classList.toggle('on', !o.hidden); drawOutline(); });
let zoom = 1;
function setZoom(z) {
  zoom = clamp(Math.round(z * 100) / 100, 0.5, 2);
  $('page').style.zoom = String(zoom);
  $('zoomLabel').textContent = Math.round(zoom * 100) + '%';
}
$('zoomIn').addEventListener('click', () => setZoom(zoom + 0.1));
$('zoomOut').addEventListener('click', () => setZoom(zoom - 0.1));
$('zoomLabel').addEventListener('click', () => setZoom(1));
function applyPage() {
  const p = pageSetup();
  const [, w] = PAGE_SIZES[p.size] || PAGE_SIZES.a4;
  const m = (MARGINS[p.margin] || MARGINS.normal)[1];
  const page = $('page');
  page.style.setProperty('--pw', w + 'px');
  page.style.setProperty('--pm', m + 'px');
  let css = document.getElementById('printPage');
  if (!css) { css = el('style', { id: 'printPage' }); document.head.append(css); }
  css.textContent = '@page { size: ' + (p.size === 'a4' ? 'A4' : p.size === 'a5' ? 'A5' : p.size === 'legal' ? 'legal' : 'letter') + '; margin: ' + (m / 96 * 2.54).toFixed(2) + 'cm; }';
}
meta.observe(() => applyPage());
function pageDialog() {
  const p = pageSetup();
  const size = el('select', {}, ...Object.entries(PAGE_SIZES).map(([k, v]) => el('option', { value: k, text: v[0], selected: k === p.size })));
  const margin = el('select', {}, ...Object.entries(MARGINS).map(([k, v]) => el('option', { value: k, text: v[0], selected: k === p.margin })));
  modal({ title: 'Page', body: [el('label', {}, 'Paper', size), el('label', {}, 'Margins', margin)],
    buttons: [['Cancel', null], ['OK', () => change(() => meta.set('page', { size: size.value, margin: margin.value })), 'primary']] });
}

// ---- find and replace ----------------------------------------------------------------------------
function findDialog(replace) {
  const what = el('input', { type: 'text', placeholder: 'Find' });
  const repl = el('input', { type: 'text', placeholder: 'Replace with' });
  const caseB = el('input', { type: 'checkbox' }), wholeB = el('input', { type: 'checkbox' });
  const info = el('p', { class: 'hint' });
  const r0 = quill.getSelection();
  if (r0 && r0.length && r0.length < 80) what.value = quill.getText(r0.index, r0.length);
  const re = () => {
    const q = what.value.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
    return q ? new RegExp(wholeB.checked ? '(?<![\\p{L}\\p{N}])' + q + '(?![\\p{L}\\p{N}])' : q, 'gu' + (caseB.checked ? '' : 'i')) : null;
  };
  const all = () => { const r = re(); if (!r) return []; const t = quill.getText(); const out = []; let m; while ((m = r.exec(t))) { out.push([m.index, m[0].length]); if (!m[0].length) r.lastIndex++; } return out; };
  const next = () => {
    const m = all();
    if (!m.length) { info.textContent = 'Not found'; return; }
    const cur0 = (quill.getSelection() || lastRange).index + ((quill.getSelection() || lastRange).length ? 1 : 0);
    let i = m.findIndex(([a]) => a >= cur0);
    if (i < 0) i = 0;
    quill.setSelection(m[i][0], m[i][1], 'user');
    const b = quill.getBounds(m[i][0]);
    $('desk').scrollTop += b.top - $('desk').clientHeight / 2 + quill.root.getBoundingClientRect().top - $('desk').getBoundingClientRect().top;
    info.textContent = (i + 1) + ' of ' + m.length;
  };
  const replaceOne = () => {
    const s = quill.getSelection();
    const m = all();
    if (s && m.some(([a, l]) => a === s.index && l === s.length)) { const f = quill.getFormat(s.index, 1); quill.deleteText(s.index, s.length, 'user'); quill.insertText(s.index, repl.value, f, 'user'); }
    next();
  };
  const replaceAll = () => {
    const m = all().reverse();
    for (const [a, l] of m) { const f = quill.getFormat(a, 1); quill.deleteText(a, l, 'user'); quill.insertText(a, repl.value, f, 'user'); }
    info.textContent = m.length ? 'Replaced ' + m.length : 'Not found';
  };
  modal({ title: replace ? 'Find and replace' : 'Find', enter: () => { next(); return false; },
    body: [what, replace ? repl : null, el('div', { class: 'checks' }, el('label', { class: 'inline' }, caseB, 'Match case'), el('label', { class: 'inline' }, wholeB, 'Whole words')), info],
    buttons: [['Done', null], replace && canEdit() ? ['Replace all', () => { replaceAll(); return false; }] : null, replace && canEdit() ? ['Replace', () => { replaceOne(); return false; }] : null, ['Find next', () => { next(); return false; }, 'primary']].filter(Boolean) });
}

// ---- the menus ------------------------------------------------------------------------------------
const MENUS = [
  ['File', () => [
    ['Bring in a file (Word, Markdown, text, web page)…', () => importPick(), null, !canEdit()], '-',
    { sub: 'Download', items: () => [['Word (.docx)', () => exportDocx()], ['PDF (print)', () => printDoc()], ['Markdown (.md)', () => exportText('md')], ['Web page (.html)', () => exportText('html')], ['Plain text (.txt)', () => exportText('txt')]] },
    ['Print or save as PDF', () => printDoc(), K('Mod+P')], ['Page setup…', () => pageDialog(), null, !canEdit()], '-',
    isPresOwner() ? ['Share…', () => shareDialog()] : null,
    !isPresOwner() && PRES.me ? ['Make a copy in my library', () => copyToMine()] : null,
    isOwner() ? ['Back to Pi Notes', () => backToLibrary()] : null,
  ]],
  ['Edit', () => [
    ['Undo', () => undoMgr.undo(), K('Mod+Z'), !undoMgr.undoStack.length], ['Redo', () => undoMgr.redo(), K('Mod+Shift+Z'), !undoMgr.redoStack.length], '-',
    ['Select all', () => quill.setSelection(0, quill.getLength(), 'user'), K('Mod+A')], '-',
    ['Find', () => findDialog(false), K('Mod+F')], ['Find and replace', () => findDialog(true), K('Mod+H'), !canEdit()],
  ]],
  ['Insert', () => [
    ['Picture…', () => insertPicture(), null, !canEdit()], { sub: 'Table', items: () => [1, 2, 3, 4, 5, 6].map((r) => ({ sub: r + ' row' + (r > 1 ? 's' : ''), items: () => [1, 2, 3, 4, 5, 6].map((c) => [c + ' column' + (c > 1 ? 's' : ''), () => insertTable(r, c)]) })), disabled: !canEdit() },
    ['Link…', () => linkDialog(), K('Mod+K'), !canEdit()], ['Line across', () => insertEmbed('divider'), null, !canEdit()], ['Page break', () => insertEmbed('pagebreak'), null, !canEdit()], '-',
    ['Today’s date', () => { const r = range(); const s = new Date().toLocaleDateString(undefined, { day: 'numeric', month: 'long', year: 'numeric' }); quill.insertText(r.index, s, 'user'); quill.setSelection(r.index + s.length, 0, 'user'); }, null, !canEdit()],
    { sub: 'Symbol', items: () => [['— dash', () => typeIn('—')], ['• bullet', () => typeIn('•')], ['© copyright', () => typeIn('©')], ['€ euro', () => typeIn('€')], ['° degree', () => typeIn('°')], ['± plus-minus', () => typeIn('±')], ['× times', () => typeIn('×')], ['→ arrow', () => typeIn('→')], ['✓ tick', () => typeIn('✓')]], disabled: !canEdit() },
    ['Table of contents', () => insertToc(), null, !canEdit()],
  ]],
  ['Format', () => [
    { sub: 'Style', items: () => STYLE_NAMES.map(([k, n]) => [n, () => blockStyle(k)]) },
    ['Bold', () => toggleFormat('bold'), K('Mod+B')], ['Italic', () => toggleFormat('italic'), K('Mod+I')], ['Underline', () => toggleFormat('underline'), K('Mod+U')], ['Strikethrough', () => toggleFormat('strike'), K('Mod+Shift+X')],
    { sub: 'Line spacing', items: () => [['Single', () => fmt('lh', false)], ['1.15', () => fmt('lh', '1.15')], ['1.5', () => fmt('lh', '1.5')], ['Double', () => fmt('lh', '2')]] },
    { sub: 'Space after paragraphs', items: () => [['None', () => fmt('sa', '0px')], ['Small', () => fmt('sa', '6px')], ['Normal', () => fmt('sa', false)], ['Large', () => fmt('sa', '24px')]] },
    { sub: 'Capitals', items: () => [['UPPER CASE', () => changeCase('upper')], ['lower case', () => changeCase('lower')], ['Title Case', () => changeCase('title')], ['Sentence case', () => changeCase('sentence')]] },
    '-', ['Clear formatting', () => clearFormatting(), K('Mod+\\')],
  ]],
  ['View', () => [
    ['Outline', () => $('outlineBtn').click(), null, false, !$('outline').hidden],
    { sub: 'Zoom', items: () => [50, 75, 90, 100, 125, 150, 200].map((z) => [z + '%', () => setZoom(z / 100), null, false, Math.round(zoom * 100) === z]) },
    ['Word count', () => { countWords(); toast($('words').textContent, 4000); }],
  ]],
];
function typeIn(s) { const r = range(); quill.insertText(r.index, s, quill.getFormat(r), 'user'); quill.setSelection(r.index + s.length, 0, 'user'); }
function changeCase(kind) {
  const r = range();
  if (!r.length) { toast('Choose some words first'); return; }
  const t = quill.getText(r.index, r.length);
  const out = kind === 'upper' ? t.toUpperCase() : kind === 'lower' ? t.toLowerCase() : kind === 'title' ? t.toLowerCase().replace(/(^|[\s(“"-])(\p{L})/gu, (m, a, b) => a + b.toUpperCase()) : t.toLowerCase().replace(/(^\s*|[.!?]\s+)(\p{L})/gu, (m, a, b) => a + b.toUpperCase());
  // letter by letter, so each keeps its own look
  const contents = quill.getContents(r.index, r.length);
  let i = 0;
  const ops = contents.ops.map((op) => { if (typeof op.insert !== 'string') { i += 1; return op; } const s = out.slice(i, i + op.insert.length); i += op.insert.length; return Object.assign({}, op, { insert: s }); });
  quill.updateContents(new Delta().retain(r.index).delete(r.length).concat(new Delta(ops)), 'user');
  quill.setSelection(r, 'silent');
}
function insertToc() {
  const items = [];
  for (const line of quill.getLines()) { const f = line.formats ? line.formats() : {}; if (f.header && f.header <= 3) items.push([f.header, line.domNode.textContent.trim()]); }
  if (!items.length) { toast('Add some headings first (Heading 1, 2, 3)'); return; }
  const r = range();
  let d = new Delta().retain(r.index).insert('Contents', { bold: true, size: '14pt' }).insert('\n');
  for (const [lvl, text] of items) d = d.insert(text).insert('\n', lvl > 1 ? { indent: lvl - 1 } : {});
  quill.updateContents(d, 'user');
}
function buildMenubar() {
  $('menubar').replaceChildren(...MENUS.map(([name, items]) => button(name, (e) => openMenu(e.currentTarget, items().filter((x) => x !== null)))));
}
document.addEventListener('keydown', (e) => {
  if (document.querySelector('.modalBack')) return;
  const mod = modKey(e);
  if (!mod || e.altKey) return;
  const k = e.key.toLowerCase();
  if (k === 'f' || k === 'h') { e.preventDefault(); findDialog(k === 'h'); }
  else if (k === 'p') { e.preventDefault(); printDoc(); }
  else if (k === 's') { e.preventDefault(); toast(net.state === 'online' || net.state === 'saving' ? 'It saves by itself: it’s on the Pi' : 'It saves by itself: kept on this device until the Pi is back'); }
});
// pictures dropped or pasted in
quill.root.addEventListener('drop', (e) => {
  const files = [...((e.dataTransfer && e.dataTransfer.files) || [])].filter((f) => /^image\//.test(f.type));
  if (!files.length || !canEdit()) return;
  e.preventDefault();
  const r = document.caretRangeFromPoint ? document.caretRangeFromPoint(e.clientX, e.clientY) : null;
  if (r) { const blot = Quill.find(r.startContainer, true); if (blot) quill.setSelection(quill.getIndex(blot) + r.startOffset, 0, 'silent'); }
  insertPicture(files);
}, true);
quill.root.addEventListener('paste', (e) => {
  const files = [...((e.clipboardData && e.clipboardData.files) || [])].filter((f) => /^image\//.test(f.type));
  if (!files.length || !canEdit()) return;
  e.preventDefault();
  e.stopPropagation();
  insertPicture(files);
}, true);

// ---- the writing as lines (for files out) ----------------------------------------------------------
// -> [{ ops: [{ insert, attributes }], attrs }] ; embeds are ops whose insert is an object
function docLines(delta) {
  const lines = [];
  let ops = [];
  for (const op of (delta || quill.getContents()).ops) {
    if (typeof op.insert !== 'string') { ops.push(op); continue; }
    const parts = op.insert.split('\n');
    parts.forEach((part, i) => {
      if (part) ops.push({ insert: part, attributes: op.attributes });
      if (i < parts.length - 1) { lines.push({ ops, attrs: op.attributes || {} }); ops = []; }
    });
  }
  if (ops.length) lines.push({ ops, attrs: {} });
  return lines;
}
// a line's attributes as one of: { table rows } groups
function groupTables(lines) {
  const out = [];
  for (const ln of lines) {
    if (ln.attrs.table) {
      const last = out[out.length - 1];
      let t = last && last.table ? last : null;
      if (!t) { t = { table: true, rows: [] }; out.push(t); }
      let row = t.rows[t.rows.length - 1];
      if (!row || row.id !== ln.attrs.table) { row = { id: ln.attrs.table, cells: [] }; t.rows.push(row); }
      row.cells.push(ln);
    } else out.push(ln);
  }
  return out;
}
const ptOf = (s) => { const m = /^([\d.]+)pt$/.exec(s || ''); return m ? +m[1] : null; };

// ---- Word (.docx) out ---------------------------------------------------------------------------------
async function exportDocx() {
  const enc = new TextEncoder(), X = xmlEsc;
  const rels = [], media = [];
  const relId = (type, target, external) => { const id = 'rId' + (rels.length + 10); rels.push({ id, type, target, external }); return id; };
  const p0 = pageSetup();
  const [, pw, ph] = PAGE_SIZES[p0.size] || PAGE_SIZES.a4;
  const pm = (MARGINS[p0.margin] || MARGINS.normal)[1];
  const contentW = pw - 2 * pm;
  // the pictures' sizes and bytes first
  const pics = new Map();
  for (const op of quill.getContents().ops) {
    const v = op.insert && op.insert.picture;
    if (!v || !v.h || pics.has(v.h)) continue;
    try {
      const blob = await picBlob(v.h);
      const img = await blobImage(blob);
      pics.set(v.h, { blob, w: img.naturalWidth, h: img.naturalHeight, type: blob.type });
      URL.revokeObjectURL(img.src);
    } catch (e) { /* left out */ }
  }
  let picN = 0;
  const run = (text, a) => {
    a = a || {};
    const pr = [];
    if (a.font) pr.push('<w:rFonts w:ascii="' + X(a.font) + '" w:hAnsi="' + X(a.font) + '" w:cs="' + X(a.font) + '"/>');
    else if (a.code) pr.push('<w:rFonts w:ascii="Courier New" w:hAnsi="Courier New"/>');
    if (a.bold) pr.push('<w:b/>');
    if (a.italic) pr.push('<w:i/>');
    if (a.strike) pr.push('<w:strike/>');
    if (a.color && /^#[0-9a-f]{6}$/i.test(a.color)) pr.push('<w:color w:val="' + a.color.slice(1) + '"/>');
    else if (a.link) pr.push('<w:color w:val="2747B8"/>');
    if (ptOf(a.size)) pr.push('<w:sz w:val="' + Math.round(ptOf(a.size) * 2) + '"/><w:szCs w:val="' + Math.round(ptOf(a.size) * 2) + '"/>');
    if (a.underline || a.link) pr.push('<w:u w:val="single"/>');
    if (a.background && /^#[0-9a-f]{6}$/i.test(a.background)) pr.push('<w:shd w:val="clear" w:color="auto" w:fill="' + a.background.slice(1) + '"/>');
    if (a.script) pr.push('<w:vertAlign w:val="' + (a.script === 'super' ? 'superscript' : 'subscript') + '"/>');
    const rPr = pr.length ? '<w:rPr>' + pr.join('') + '</w:rPr>' : '';
    const parts = String(text).split('\t');
    return parts.map((t, i) => (i ? '<w:r>' + rPr + '<w:tab/></w:r>' : '') + (t ? '<w:r>' + rPr + '<w:t xml:space="preserve">' + X(t) + '</w:t></w:r>' : '')).join('');
  };
  const picXml = (v) => {
    const p = pics.get(v.h);
    if (!p) return '';
    const ext = p.type === 'image/png' ? 'png' : p.type === 'image/gif' ? 'gif' : 'jpeg';
    const name = 'image' + (++picN) + '.' + ext;
    media.push({ name: 'word/media/' + name, blob: p.blob });
    const rid = relId('http://schemas.openxmlformats.org/officeDocument/2006/relationships/image', 'media/' + name);
    const w = Math.min(v.w || p.w, contentW), h = w * p.h / p.w;
    const cx = Math.round(w * 9525), cy = Math.round(h * 9525);
    return '<w:r><w:drawing><wp:inline distT="0" distB="0" distL="0" distR="0"><wp:extent cx="' + cx + '" cy="' + cy + '"/><wp:docPr id="' + picN + '" name="Picture ' + picN + '"/>' +
      '<a:graphic xmlns:a="http://schemas.openxmlformats.org/drawingml/2006/main"><a:graphicData uri="http://schemas.openxmlformats.org/drawingml/2006/picture"><pic:pic xmlns:pic="http://schemas.openxmlformats.org/drawingml/2006/picture">' +
      '<pic:nvPicPr><pic:cNvPr id="' + picN + '" name="' + name + '"/><pic:cNvPicPr/></pic:nvPicPr><pic:blipFill><a:blip r:embed="' + rid + '"/><a:stretch><a:fillRect/></a:stretch></pic:blipFill>' +
      '<pic:spPr><a:xfrm><a:off x="0" y="0"/><a:ext cx="' + cx + '" cy="' + cy + '"/></a:xfrm><a:prstGeom prst="rect"><a:avLst/></a:prstGeom></pic:spPr></pic:pic></a:graphicData></a:graphic></wp:inline></w:drawing></w:r>';
  };
  const runsOf = (ops) => ops.map((op) => {
    if (typeof op.insert === 'string') {
      const a = op.attributes || {};
      if (a.link && /^(https?:|mailto:|tel:)/i.test(a.link)) {
        const rid = relId('http://schemas.openxmlformats.org/officeDocument/2006/relationships/hyperlink', a.link, true);
        return '<w:hyperlink r:id="' + rid + '">' + run(op.insert, a) + '</w:hyperlink>';
      }
      return run(op.insert, a);
    }
    if (op.insert.picture) return picXml(op.insert.picture);
    return '';
  }).join('');
  // numbering: each list gets its own number (so each numbered list starts at 1)
  const nums = [];
  let listRun = null;
  const para = (ln, inCell) => {
    const a = ln.attrs, pr = [];
    const only = ln.ops.length === 1 && typeof ln.ops[0].insert === 'object' ? ln.ops[0].insert : null;
    if (only && only.divider) return '<w:p><w:pPr><w:pBdr><w:bottom w:val="single" w:sz="8" w:space="1" w:color="B7B2A6"/></w:pBdr></w:pPr></w:p>';
    if (only && only.pagebreak) return '<w:p><w:r><w:br w:type="page"/></w:r></w:p>';
    if (a.header) pr.push('<w:pStyle w:val="Heading' + Math.min(4, a.header) + '"/>');
    else if (a.blockquote) pr.push('<w:pStyle w:val="Quote"/>');
    else if (a['code-block']) pr.push('<w:pStyle w:val="Code"/>');
    let prefix = '';
    if (a.list) {
      const ordered = a.list === 'ordered';
      if (!listRun || listRun.ordered !== ordered) { listRun = { ordered, id: nums.length + 1 }; nums.push(ordered ? 2 : 1); }
      pr.push('<w:numPr><w:ilvl w:val="' + Math.min(8, a.indent || 0) + '"/><w:numId w:val="' + listRun.id + '"/></w:numPr>');
      if (a.list === 'checked') prefix = '☑ ';
      if (a.list === 'unchecked') prefix = '☐ ';
    } else {
      listRun = null;
      if (a.indent) pr.push('<w:ind w:left="' + a.indent * 720 + '"/>');
    }
    const sp = [];
    if (a.lh) sp.push('w:line="' + Math.round(parseFloat(a.lh) * 240) + '" w:lineRule="auto"');
    if (a.sa) sp.push('w:after="' + Math.round(parseFloat(a.sa) * 15) + '"');
    if (inCell) sp.push('w:after="0"');
    if (sp.length) pr.push('<w:spacing ' + sp.join(' ') + '/>');
    if (a.align) pr.push('<w:jc w:val="' + (a.align === 'justify' ? 'both' : a.align) + '"/>');
    return '<w:p>' + (pr.length ? '<w:pPr>' + pr.join('') + '</w:pPr>' : '') + (prefix ? run(prefix) : '') + runsOf(ln.ops) + '</w:p>';
  };
  const body = groupTables(docLines()).map((b) => {
    if (!b.table) return para(b);
    listRun = null;
    const ncol = Math.max(...b.rows.map((r) => r.cells.length));
    const cw = Math.round(contentW * 15 / ncol);
    return '<w:tbl><w:tblPr><w:tblStyle w:val="TableGrid"/><w:tblW w:w="' + cw * ncol + '" w:type="dxa"/><w:tblBorders>' + ['top', 'left', 'bottom', 'right', 'insideH', 'insideV'].map((s) => '<w:' + s + ' w:val="single" w:sz="4" w:space="0" w:color="B7B2A6"/>').join('') + '</w:tblBorders></w:tblPr>' +
      '<w:tblGrid>' + Array.from({ length: ncol }, () => '<w:gridCol w:w="' + cw + '"/>').join('') + '</w:tblGrid>' +
      b.rows.map((r) => '<w:tr>' + Array.from({ length: ncol }, (_, i) => '<w:tc><w:tcPr><w:tcW w:w="' + cw + '" w:type="dxa"/></w:tcPr>' + (r.cells[i] ? para(r.cells[i], true) : '<w:p/>') + '</w:tc>').join('') + '</w:tr>').join('') + '</w:tbl>';
  }).join('');
  const sect = '<w:sectPr><w:pgSz w:w="' + pw * 15 + '" w:h="' + ph * 15 + '"/><w:pgMar w:top="' + pm * 15 + '" w:right="' + pm * 15 + '" w:bottom="' + pm * 15 + '" w:left="' + pm * 15 + '" w:header="708" w:footer="708" w:gutter="0"/></w:sectPr>';
  const NS = 'xmlns:w="http://schemas.openxmlformats.org/wordprocessingml/2006/main" xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships" xmlns:wp="http://schemas.openxmlformats.org/drawingml/2006/wordprocessingDrawing"';
  const document = '<?xml version="1.0" encoding="UTF-8" standalone="yes"?><w:document ' + NS + '><w:body>' + body + sect + '</w:body></w:document>';
  const heading = (n, sz, extra) => '<w:style w:type="paragraph" w:styleId="Heading' + n + '"><w:name w:val="heading ' + n + '"/><w:basedOn w:val="Normal"/><w:next w:val="Normal"/><w:qFormat/><w:pPr><w:keepNext/><w:spacing w:before="' + (n === 1 ? 360 : 240) + '" w:after="120"/><w:outlineLvl w:val="' + (n - 1) + '"/></w:pPr><w:rPr><w:b/><w:sz w:val="' + sz + '"/>' + (extra || '') + '</w:rPr></w:style>';
  const styles = '<?xml version="1.0" encoding="UTF-8" standalone="yes"?><w:styles xmlns:w="http://schemas.openxmlformats.org/wordprocessingml/2006/main">' +
    '<w:docDefaults><w:rPrDefault><w:rPr><w:rFonts w:ascii="Calibri" w:hAnsi="Calibri" w:eastAsia="Calibri" w:cs="Calibri"/><w:sz w:val="22"/><w:szCs w:val="22"/><w:lang w:val="en-GB"/></w:rPr></w:rPrDefault><w:pPrDefault><w:pPr><w:spacing w:after="160" w:line="276" w:lineRule="auto"/></w:pPr></w:pPrDefault></w:docDefaults>' +
    '<w:style w:type="paragraph" w:default="1" w:styleId="Normal"><w:name w:val="Normal"/><w:qFormat/></w:style>' +
    heading(1, 40, '<w:rFonts w:ascii="Georgia" w:hAnsi="Georgia"/>') + heading(2, 32, '<w:rFonts w:ascii="Georgia" w:hAnsi="Georgia"/>') + heading(3, 26) + heading(4, 24) +
    '<w:style w:type="paragraph" w:styleId="Quote"><w:name w:val="Quote"/><w:basedOn w:val="Normal"/><w:qFormat/><w:pPr><w:pBdr><w:left w:val="single" w:sz="18" w:space="8" w:color="B7B2A6"/></w:pBdr><w:ind w:left="360"/></w:pPr><w:rPr><w:i/><w:color w:val="5A6070"/></w:rPr></w:style>' +
    '<w:style w:type="paragraph" w:styleId="Code"><w:name w:val="Code"/><w:basedOn w:val="Normal"/><w:pPr><w:spacing w:after="0" w:line="240" w:lineRule="auto"/><w:shd w:val="clear" w:color="auto" w:fill="F3F1EC"/></w:pPr><w:rPr><w:rFonts w:ascii="Courier New" w:hAnsi="Courier New"/><w:sz w:val="20"/></w:rPr></w:style>' +
    '<w:style w:type="table" w:styleId="TableGrid"><w:name w:val="Table Grid"/><w:tblPr><w:tblCellMar><w:left w:w="108" w:type="dxa"/><w:right w:w="108" w:type="dxa"/></w:tblCellMar></w:tblPr></w:style></w:styles>';
  const lvls = (ordered) => Array.from({ length: 9 }, (_, i) => '<w:lvl w:ilvl="' + i + '"><w:start w:val="1"/><w:numFmt w:val="' + (ordered ? ['decimal', 'lowerLetter', 'lowerRoman'][i % 3] : 'bullet') + '"/><w:lvlText w:val="' + (ordered ? '%' + (i + 1) + '.' : ['•', '◦', '▪'][i % 3]) + '"/><w:lvlJc w:val="left"/><w:pPr><w:ind w:left="' + (720 * (i + 1)) + '" w:hanging="360"/></w:pPr></w:lvl>').join('');
  const numbering = '<?xml version="1.0" encoding="UTF-8" standalone="yes"?><w:numbering xmlns:w="http://schemas.openxmlformats.org/wordprocessingml/2006/main">' +
    '<w:abstractNum w:abstractNumId="1"><w:multiLevelType w:val="hybridMultilevel"/>' + lvls(false) + '</w:abstractNum><w:abstractNum w:abstractNumId="2"><w:multiLevelType w:val="hybridMultilevel"/>' + lvls(true) + '</w:abstractNum>' +
    nums.map((a, i) => '<w:num w:numId="' + (i + 1) + '"><w:abstractNumId w:val="' + a + '"/>' + (a === 2 ? '<w:lvlOverride w:ilvl="0"><w:startOverride w:val="1"/></w:lvlOverride>' : '') + '</w:num>').join('') + '</w:numbering>';
  const docRels = '<?xml version="1.0" encoding="UTF-8" standalone="yes"?><Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">' +
    '<Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/styles" Target="styles.xml"/><Relationship Id="rId2" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/numbering" Target="numbering.xml"/>' +
    rels.map((r) => '<Relationship Id="' + r.id + '" Type="' + r.type + '" Target="' + X(r.target) + '"' + (r.external ? ' TargetMode="External"' : '') + '/>').join('') + '</Relationships>';
  const files = [
    { name: '[Content_Types].xml', data: enc.encode('<?xml version="1.0" encoding="UTF-8" standalone="yes"?><Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types"><Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/><Default Extension="xml" ContentType="application/xml"/><Default Extension="png" ContentType="image/png"/><Default Extension="jpeg" ContentType="image/jpeg"/><Default Extension="gif" ContentType="image/gif"/><Override PartName="/word/document.xml" ContentType="application/vnd.openxmlformats-officedocument.wordprocessingml.document.main+xml"/><Override PartName="/word/styles.xml" ContentType="application/vnd.openxmlformats-officedocument.wordprocessingml.styles+xml"/><Override PartName="/word/numbering.xml" ContentType="application/vnd.openxmlformats-officedocument.wordprocessingml.numbering+xml"/><Override PartName="/docProps/core.xml" ContentType="application/vnd.openxmlformats-package.core-properties+xml"/></Types>') },
    { name: '_rels/.rels', data: enc.encode('<?xml version="1.0" encoding="UTF-8" standalone="yes"?><Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"><Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/officeDocument" Target="word/document.xml"/><Relationship Id="rId2" Type="http://schemas.openxmlformats.org/package/2006/relationships/metadata/core-properties" Target="docProps/core.xml"/></Relationships>') },
    { name: 'docProps/core.xml', data: enc.encode('<?xml version="1.0" encoding="UTF-8" standalone="yes"?><cp:coreProperties xmlns:cp="http://schemas.openxmlformats.org/package/2006/metadata/core-properties" xmlns:dc="http://purl.org/dc/elements/1.1/" xmlns:dcterms="http://purl.org/dc/terms/" xmlns:xsi="http://www.w3.org/2001/XMLSchema-instance"><dc:title>' + X(docTitle()) + '</dc:title><dcterms:modified xsi:type="dcterms:W3CDTF">' + new Date().toISOString().replace(/\.\d+Z$/, 'Z') + '</dcterms:modified></cp:coreProperties>') },
    { name: 'word/document.xml', data: enc.encode(document) },
    { name: 'word/styles.xml', data: enc.encode(styles) },
    { name: 'word/numbering.xml', data: enc.encode(numbering) },
    { name: 'word/_rels/document.xml.rels', data: enc.encode(docRels) },
  ];
  for (const m of media) files.push({ name: m.name, data: new Uint8Array(await m.blob.arrayBuffer()) });
  const blob = zip(files);
  await shareOrDownload(new File([blob], fileSafe(docTitle()) + '.docx', { type: 'application/vnd.openxmlformats-officedocument.wordprocessingml.document' }));
}

// ---- Markdown, web page, text out ------------------------------------------------------------------
function toMarkdown() {
  const inl = (ops) => ops.map((op) => {
    if (typeof op.insert !== 'string') return op.insert.picture ? '![picture]()' : '';
    const a = op.attributes || {};
    let t = op.insert.replace(/([*_`[\]\\])/g, '\\$1');
    if (a.code) t = '`' + op.insert + '`';
    if (a.bold) t = '**' + t + '**';
    if (a.italic) t = '*' + t + '*';
    if (a.strike) t = '~~' + t + '~~';
    if (a.link) t = '[' + t + '](' + a.link + ')';
    return t;
  }).join('');
  const out = [];
  let inCode = false, n = 0;
  for (const b of groupTables(docLines())) {
    if (b.table) {
      const rows = b.rows.map((r) => '| ' + r.cells.map((c) => inl(c.ops).replace(/\|/g, '\\|')).join(' | ') + ' |');
      const ncol = Math.max(...b.rows.map((r) => r.cells.length));
      out.push(rows[0], '|' + ' --- |'.repeat(ncol), ...rows.slice(1), '');
      continue;
    }
    const a = b.attrs;
    const only = b.ops.length === 1 && typeof b.ops[0].insert === 'object' ? b.ops[0].insert : null;
    if (a['code-block']) { if (!inCode) { out.push('```'); inCode = true; } out.push(b.ops.map((o) => o.insert).join('')); continue; }
    if (inCode) { out.push('```', ''); inCode = false; }
    if (only && only.divider) { out.push('---', ''); continue; }
    if (only && only.pagebreak) { out.push('', '<div style="page-break-after: always"></div>', ''); continue; }
    const ind = '  '.repeat(a.indent || 0);
    if (a.list) {
      n = a.list === 'ordered' ? n + 1 : 0;
      out.push(ind + (a.list === 'ordered' ? n + '. ' : a.list === 'checked' ? '- [x] ' : a.list === 'unchecked' ? '- [ ] ' : '- ') + inl(b.ops));
      continue;
    }
    if (out.length && /^(\s*[-\d])/.test(out[out.length - 1] || '') && !a.list) out.push('');
    n = 0;
    if (a.header) out.push('#'.repeat(a.header) + ' ' + inl(b.ops), '');
    else if (a.blockquote) out.push('> ' + inl(b.ops), '');
    else out.push(inl(b.ops), '');
  }
  if (inCode) out.push('```');
  return out.join('\n').replace(/\n{3,}/g, '\n\n').trim() + '\n';
}
async function toHtml() {
  const html = quill.getSemanticHTML();
  const holder = document.createElement('div');
  holder.innerHTML = html;           // our own editor's output, then cleaned below; it is only written to a file
  for (const s of holder.querySelectorAll('script, style, iframe, object')) s.remove();
  for (const span of holder.querySelectorAll('.docPic')) {
    const h = span.getAttribute('data-h');
    const img = document.createElement('img');
    try { const b = await picBlob(h); img.src = await new Promise((r) => { const fr = new FileReader(); fr.onload = () => r(fr.result); fr.readAsDataURL(b); }); } catch (e) { /* left out */ }
    if (span.getAttribute('data-w')) img.style.width = span.getAttribute('data-w') + 'px';
    img.style.maxWidth = '100%';
    span.replaceWith(img);
  }
  return '<!doctype html>\n<html><head><meta charset="utf-8"><title>' + xmlEsc(docTitle()) + '</title><style>body{max-width:760px;margin:40px auto;padding:0 20px;font:16px/1.55 -apple-system,"Segoe UI",Roboto,Helvetica,Arial,sans-serif;color:#1b2230}h1,h2{font-family:Georgia,serif}blockquote{border-left:4px solid #ccc;margin:0;padding-left:14px;color:#555}pre{background:#f3f1ec;padding:8px}table{border-collapse:collapse}td{border:1px solid #bbb;padding:4px 8px}hr{border:none;border-top:1px solid #ccc}</style></head><body>\n' + holder.innerHTML + '\n</body></html>\n';
}
async function exportText(kind) {
  const name = fileSafe(docTitle());
  if (kind === 'md') await shareOrDownload(new File([toMarkdown()], name + '.md', { type: 'text/markdown' }));
  else if (kind === 'html') await shareOrDownload(new File([await toHtml()], name + '.html', { type: 'text/html' }));
  else await shareOrDownload(new File([quill.getText()], name + '.txt', { type: 'text/plain' }));
}
function printDoc() {
  quill.blur();
  setTimeout(() => window.print(), 50);
}

// ---- files in: Word, Markdown, web pages, text -------------------------------------------------------
async function deltaFromDocx(file) {
  const z = await unzipFile(await file.arrayBuffer());
  const xml = await z.text('word/document.xml');
  if (!xml) throw new Error('it isn’t a Word document (.docx)');
  const d = parseXml(xml);
  const rels = relsOf(await z.text('word/_rels/document.xml.rels'), 'word/');
  const relTargets = new Map(byTag(parseXml(await z.text('word/_rels/document.xml.rels')), 'Relationship').map((r) => [r.getAttribute('Id'), r.getAttribute('Target') || '']));
  // style ids -> names ("heading 1", "Title", "Quote"); list numbers -> bullet or numbered
  const st = parseXml(await z.text('word/styles.xml'));
  const styleName = new Map(byTag(st, 'style').map((s) => [s.getAttribute('w:styleId') || attr(s, 'styleId'), (attr(kid(s, 'name'), 'val') || '').toLowerCase()]));
  const nb = parseXml(await z.text('word/numbering.xml'));
  const absFmt = new Map(byTag(nb, 'abstractNum').map((a) => [attr(a, 'abstractNumId'), new Map(kids(a, 'lvl').map((l) => [attr(l, 'ilvl'), attr(kid(l, 'numFmt'), 'val')]))]));
  const numAbs = new Map(byTag(nb, 'num').map((n) => [attr(n, 'numId'), attr(kid(n, 'abstractNumId'), 'val')]));
  const listKind = (numId, ilvl) => { const f = (absFmt.get(numAbs.get(numId)) || new Map()).get(String(ilvl || 0)); return f === 'bullet' || f === 'none' || !f ? 'bullet' : 'ordered'; };
  const delta = new Delta();
  const picCache = new Map();
  const runLook = (rPr) => {
    const a = {};
    if (!rPr) return a;
    for (const e of rPr.children) {
      const v = attr(e, 'val');
      const on = !/^(false|0|off|none)$/i.test(v || 'true');
      switch (e.localName) {
        case 'b': if (on) a.bold = true; break;
        case 'i': if (on) a.italic = true; break;
        case 'u': if (v !== 'none') a.underline = true; break;
        case 'strike': case 'dstrike': if (on) a.strike = true; break;
        case 'color': if (v && /^[0-9a-f]{6}$/i.test(v) && v !== '000000') a.color = '#' + v.toLowerCase(); break;
        case 'sz': if (v) { const pt = Math.round(+v / 2); if (pt !== 11) a.size = pt + 'pt'; } break;
        case 'highlight': if (v && v !== 'none') a.background = ({ yellow: '#fff176', green: '#c8f7c5', cyan: '#bde0ff', magenta: '#ffc9de', blue: '#9ec5ff', red: '#ffb3b3', lightGray: '#e0e0e0', darkGray: '#bdbdbd' })[v] || '#fff176'; break;
        case 'shd': { const f = attr(e, 'fill'); if (f && /^[0-9a-f]{6}$/i.test(f) && !/^ffffff$/i.test(f)) a.background = '#' + f.toLowerCase(); break; }
        case 'vertAlign': if (v === 'superscript') a.script = 'super'; else if (v === 'subscript') a.script = 'sub'; break;
        case 'rFonts': { const f = attr(e, 'ascii') || attr(e, 'hAnsi'); if (f && !/^(calibri|aptos|arial)$/i.test(f)) a.font = f; break; }
        default: break;
      }
    }
    return a;
  };
  const picture = async (dr) => {
    const blip = byTag(dr, 'blip')[0];
    const rid = blip && (blip.getAttribute('r:embed') || attr(blip, 'embed'));
    const path = rid && rels.get(rid);
    if (!path) return null;
    if (picCache.has(path)) return picCache.get(path);
    const bytes = await z.read(path);
    if (!bytes) return null;
    const type = sniff(bytes);
    if (!type) return null;
    const ext = byTag(dr, 'extent')[0];
    const w = ext ? Math.round(+ext.getAttribute('cx') / 9525) : null;
    try {
      const p = await storePicture(new Blob([bytes], { type }));
      const v = { h: p.hash, w: w || Math.min(p.w, 640) };
      picCache.set(path, v);
      return v;
    } catch (e) { return null; }
  };
  // the runs of a paragraph (and its links) into the delta
  const inlines = async (p, into, base) => {
    for (const ch of p.children) {
      if (ch.localName === 'r') {
        const look = Object.assign({}, base || {}, runLook(kid(ch, 'rPr')));
        for (const x of ch.children) {
          if (x.localName === 't') { if (x.textContent) into.insert(x.textContent, Object.keys(look).length ? look : undefined); }
          else if (x.localName === 'tab') into.insert('\t', Object.keys(look).length ? look : undefined);
          else if (x.localName === 'br') { if (attr(x, 'type') === 'page') into.pageBreak = true; else into.insert('\n'); }
          else if (x.localName === 'drawing' || x.localName === 'pict') { const v = await picture(x); if (v) into.insert({ picture: v }); }
          else if (x.localName === 'sym') { const c = parseInt(attr(x, 'char') || '', 16); if (c) into.insert(String.fromCharCode(c > 0xf000 ? c - 0xf000 : c)); }
        }
      } else if (ch.localName === 'hyperlink') {
        const rid = ch.getAttribute('r:id') || attr(ch, 'id');
        const url = rid ? relTargets.get(rid) : null;
        await inlines(ch, into, url && /^(https?:|mailto:|tel:)/i.test(url) ? Object.assign({}, base || {}, { link: url }) : base);
      } else if (ch.localName === 'ins' || ch.localName === 'smartTag' || ch.localName === 'sdt' || ch.localName === 'sdtContent' || ch.localName === 'fldSimple') await inlines(ch, into, base);
    }
  };
  const lineAttrs = (p) => {
    const pPr = kid(p, 'pPr');
    const a = {};
    if (!pPr) return a;
    const sid = attr(kid(pPr, 'pStyle'), 'val');
    const name = (styleName.get(sid) || sid || '').toLowerCase();
    let m;
    if ((m = /heading\s*(\d)/.exec(name))) a.header = Math.min(4, +m[1]);
    else if (name === 'title') a.header = 1;
    else if (name === 'subtitle') a.header = 2;
    else if (/quote/.test(name)) a.blockquote = true;
    else if (/code|html preformatted/.test(name)) a['code-block'] = 'plain';
    const np = kid(pPr, 'numPr');
    if (np) {
      const id = attr(kid(np, 'numId'), 'val'), lvl = +(attr(kid(np, 'ilvl'), 'val') || 0);
      if (id && id !== '0') { a.list = listKind(id, lvl); if (lvl) a.indent = Math.min(8, lvl); }
    } else {
      const ind = kid(pPr, 'ind');
      const left = ind ? +(attr(ind, 'left') || attr(ind, 'start') || 0) : 0;
      if (left >= 600) a.indent = Math.min(8, Math.round(left / 720));
    }
    const jc = attr(kid(pPr, 'jc'), 'val');
    if (jc === 'center') a.align = 'center'; else if (jc === 'right' || jc === 'end') a.align = 'right'; else if (jc === 'both') a.align = 'justify';
    return a;
  };
  const paragraph = async (p, extra) => {
    const line = new Delta();
    await inlines(p, line);
    const a = Object.assign(lineAttrs(p), extra || {});
    for (const op of line.ops) delta.push(op);
    delta.insert('\n', Object.keys(a).length ? a : undefined);
    if (line.pageBreak) { delta.insert({ pagebreak: true }); }
  };
  let rowN = 0;
  const block = async (node) => {
    for (const ch of node.children) {
      if (ch.localName === 'p') await paragraph(ch);
      else if (ch.localName === 'tbl') {
        for (const tr of kids(ch, 'tr')) {
          const rowId = 'row-' + Math.random().toString(36).slice(2, 6) + (rowN++);
          for (const tc of kids(tr, 'tc')) {
            const cell = new Delta();
            const ps = kids(tc, 'p');
            for (let i = 0; i < ps.length; i++) { if (i) cell.insert(' '); await inlines(ps[i], cell); }
            for (const op of cell.ops) if (typeof op.insert !== 'string' || !op.insert.includes('\n')) delta.push(op); else delta.insert(op.insert.replace(/\n/g, ' '), op.attributes);
            delta.insert('\n', { table: rowId });
          }
        }
      } else if (ch.localName === 'sdt') { const c = kid(ch, 'sdtContent'); if (c) await block(c); }
    }
  };
  const bodyEl = byTag(d, 'body')[0];
  if (bodyEl) await block(bodyEl);
  return delta;
}
function deltaFromMarkdown(md) {
  const delta = new Delta();
  const inline = (s, base) => {
    const re = /(\*\*|__)(.+?)\1|(\*|_)(.+?)\3|~~(.+?)~~|`([^`]+)`|!\[[^\]]*\]\([^)]*\)|\[([^\]]+)\]\(([^)\s]+)[^)]*\)|\\([*_`[\]\\#>~-])/g;
    let last = 0, m;
    const put = (t, a) => { if (t) delta.insert(t, a && Object.keys(a).length ? a : undefined); };
    while ((m = re.exec(s))) {
      put(s.slice(last, m.index), base);
      if (m[2]) inlineInto(m[2], Object.assign({}, base, { bold: true }));
      else if (m[4]) inlineInto(m[4], Object.assign({}, base, { italic: true }));
      else if (m[5]) inlineInto(m[5], Object.assign({}, base, { strike: true }));
      else if (m[6]) put(m[6], Object.assign({}, base, { code: true }));
      else if (m[7]) put(m[7], Object.assign({}, base, /^(https?:|mailto:)/i.test(m[8]) ? { link: m[8] } : {}));
      else if (m[9]) put(m[9], base);
      last = re.lastIndex;
    }
    put(s.slice(last), base);
  };
  const inlineInto = (s, base) => inline(s, base);
  const lines = md.replace(/\r\n?/g, '\n').split('\n');
  let code = false, rowN = 0;
  for (let i = 0; i < lines.length; i++) {
    const ln = lines[i];
    if (/^\s*```/.test(ln)) { code = !code; continue; }
    if (code) { delta.insert(ln); delta.insert('\n', { 'code-block': 'plain' }); continue; }
    let m;
    if (/^\s*$/.test(ln)) continue;
    if ((m = /^(#{1,6})\s+(.*?)\s*#*$/.exec(ln))) { inline(m[2]); delta.insert('\n', { header: Math.min(4, m[1].length) }); continue; }
    if (/^\s*([-*_])(\s*\1){2,}\s*$/.test(ln)) { delta.insert({ divider: true }); continue; }
    if ((m = /^(\s*)[-*+]\s+\[([ xX])\]\s+(.*)$/.exec(ln))) { inline(m[3]); delta.insert('\n', Object.assign({ list: m[2] === ' ' ? 'unchecked' : 'checked' }, m[1].length >= 2 ? { indent: Math.min(8, Math.floor(m[1].length / 2)) } : {})); continue; }
    if ((m = /^(\s*)[-*+]\s+(.*)$/.exec(ln))) { inline(m[2]); delta.insert('\n', Object.assign({ list: 'bullet' }, m[1].length >= 2 ? { indent: Math.min(8, Math.floor(m[1].length / 2)) } : {})); continue; }
    if ((m = /^(\s*)\d+[.)]\s+(.*)$/.exec(ln))) { inline(m[2]); delta.insert('\n', Object.assign({ list: 'ordered' }, m[1].length >= 2 ? { indent: Math.min(8, Math.floor(m[1].length / 2)) } : {})); continue; }
    if ((m = /^>\s?(.*)$/.exec(ln))) { inline(m[1]); delta.insert('\n', { blockquote: true }); continue; }
    if (/^\s*\|.*\|\s*$/.test(ln)) {
      if (/^\s*\|[\s:|-]+\|\s*$/.test(ln)) continue;
      const rowId = 'row-md' + (rowN++);
      for (const c of ln.trim().replace(/^\||\|$/g, '').split(/(?<!\\)\|/)) { inline(c.trim().replace(/\\\|/g, '|')); delta.insert('\n', { table: rowId }); }
      continue;
    }
    // a paragraph: following plain lines join it
    let text = ln.trim();
    while (i + 1 < lines.length && lines[i + 1].trim() && !/^(#{1,6}\s|\s*[-*+]\s|\s*\d+[.)]\s|>|\s*```|\s*\|)/.test(lines[i + 1])) { i++; text += ' ' + lines[i].trim(); }
    inline(text);
    delta.insert('\n');
  }
  return delta;
}
async function importFile(file) {
  if (!canEdit()) return;
  const name = (file.name || '').toLowerCase();
  let d;
  try {
    if (/\.docx$/.test(name) || /wordprocessingml/.test(file.type)) d = await deltaFromDocx(file);
    else if (/\.(md|markdown)$/.test(name) || /markdown/.test(file.type)) d = deltaFromMarkdown(await file.text());
    else if (/\.html?$/.test(name) || /html/.test(file.type)) d = quill.clipboard.convert({ html: await file.text() });
    else if (/\.(txt|text)$/.test(name) || /^text\//.test(file.type)) d = new Delta().insert((await file.text()).replace(/\r\n?/g, '\n'));
    else if (/\.(doc|odt|pages|rtf)$/.test(name)) throw new Error('save it as .docx (Word) first, then bring that in');
    else throw new Error('Documents can bring in Word (.docx), Markdown, web pages and text');
  } catch (e) { toast('Couldn’t open it: ' + e.message, 6000); return; }
  const empty = quill.getLength() <= 1;
  const at = empty ? 0 : range().index;
  quill.updateContents(new Delta().retain(at).concat(d), 'user');
  if (empty && (!meta.get('title') || meta.get('title') === 'Untitled document')) change(() => meta.set('title', file.name.replace(/\.[^.]+$/, '').slice(0, 200)));
  toast('Brought in “' + file.name + '”');
}
collab.importFile = importFile;
async function importPick() {
  const files = await pickFiles('.docx,.md,.markdown,.txt,.html,.htm,application/vnd.openxmlformats-officedocument.wordprocessingml.document,text/markdown,text/plain,text/html', false);
  if (files[0]) importFile(files[0]);
}

// ---- the library's picture of it: the top of the first page -----------------------------------------
collab.thumb = () => {
  const W = 480, H = 300, M = 40;
  const c = document.createElement('canvas');
  c.width = W; c.height = H;
  const x = c.getContext('2d');
  x.fillStyle = '#e9e5dc'; x.fillRect(0, 0, W, H);
  x.fillStyle = '#ffffff'; x.fillRect(60, 14, W - 120, H);
  x.textBaseline = 'top';
  let y = 14 + M * 0.8;
  const left = 60 + M * 0.8, width = W - 120 - M * 1.6;
  for (const ln of docLines()) {
    if (y > H) break;
    const a = ln.attrs;
    const text = ln.ops.map((o) => (typeof o.insert === 'string' ? o.insert : '')).join('');
    const pic = ln.ops.find((o) => o.insert && o.insert.picture);
    if (pic) { x.fillStyle = '#d6dbe6'; x.fillRect(left, y, Math.min(width, 140), 70); y += 76; }
    const size = a.header ? [0, 17, 14, 12, 11][a.header] : 8.5;
    x.font = (a.header ? '700 ' : '400 ') + size + 'px ' + (a.header && a.header <= 2 ? 'Georgia, serif' : '-apple-system, "Segoe UI", Roboto, sans-serif');
    x.fillStyle = a.blockquote ? '#5a6070' : '#1b2230';
    const indent = (a.list ? 10 : 0) + (a.indent || 0) * 12;
    if (a.list) x.fillText(a.list === 'ordered' ? '1.' : '•', left + indent - 10, y);
    const words = text.split(/(\s+)/);
    let line = '';
    for (const w of words) {
      if (x.measureText(line + w).width > width - indent && line) { x.fillText(line, left + indent, y); y += size * 1.35; line = w.trimStart(); if (y > H) break; }
      else line += w;
    }
    if (line.trim()) { x.fillText(line, left + indent, y); y += size * 1.35; }
    y += a.header ? 6 : 4;
  }
  return c;
};

// ---- start --------------------------------------------------------------------------------------------
function roleUpdate() { quill.enable(canEdit()); buildMenubar(); placeBars(); }
hooks.role.push(roleUpdate);
hooks.synced.push((first) => { roleUpdate(); applyPage(); countWords(); if (first) { flushUploads(); if (canEdit() && quill.getLength() <= 1) quill.focus(); } });
buildToolbar();
buildMenubar();
applyPage();
startCollab();
if (idb && idb.whenSynced) idb.whenSynced.then(() => { applyPage(); countWords(); });
