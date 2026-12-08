'use strict';
// Pi Notes slides: the editor's controls - the menus, the tool bar, the slide list, the side panel,
// the dialogs. (slides.js holds the document, the drawing area and the pointer; this file only calls
// into it, so it is loaded first and nothing here runs before the page has loaded.)

// ---- menus -------------------------------------------------------------------------------------
// an item: [label, fn, keys, disabled, checked] | '-' | { head } | { sub: label, items: () => [...] } | { node }
let menuOpen = null;
function closeMenu() {
  if (!menuOpen) return;
  menuOpen.pop.remove();
  if (menuOpen.anchor) menuOpen.anchor.classList.remove('open');
  document.removeEventListener('pointerdown', menuOpen.outside, true);
  document.removeEventListener('keydown', menuOpen.key, true);
  menuOpen = null;
}
function openMenu(anchor, items, opts) {
  closeMenu();
  opts = opts || {};
  const pop = el('div', { class: 'menuPop', role: 'menu' });
  const stack = [];
  const fill = (list, title) => {
    pop.replaceChildren();
    if (stack.length) pop.append(button('‹ ' + (title || 'Back'), () => { const prev = stack.pop(); fill(prev.list, prev.title); }, 'mi mback'));
    for (const it of list) {
      if (!it) continue;
      if (it === '-') { pop.append(el('div', { class: 'msep' })); continue; }
      if (it.head) { pop.append(el('div', { class: 'mhead', text: it.head })); continue; }
      if (it.node) { pop.append(it.node); continue; }
      if (it.sub) {
        const b = button('', () => { stack.push({ list, title }); fill(typeof it.items === 'function' ? it.items() : it.items, it.sub); }, 'mi', { role: 'menuitem', disabled: it.disabled || false });
        b.append(el('span', { class: 'chk' }), el('span', { text: it.sub }), el('span', { class: 'sub', text: '›' }));
        pop.append(b);
        continue;
      }
      const [label, fn, keys, disabled, checked, cls] = it;
      const b = button('', () => { closeMenu(); if (fn) fn(); }, 'mi' + (cls ? ' ' + cls : ''), { role: checked != null ? 'menuitemcheckbox' : 'menuitem', disabled: !!disabled, 'aria-checked': checked != null ? String(!!checked) : null });
      b.append(el('span', { class: 'chk', text: checked ? '✓' : '' }), el('span', { text: label }));
      if (keys) b.append(el('span', { class: 'k', text: keys }));
      pop.append(b);
    }
    place();
  };
  const place = () => {
    const r = anchor ? anchor.getBoundingClientRect() : { left: opts.x || 0, bottom: opts.y || 0, top: opts.y || 0 };
    pop.style.left = '0px'; pop.style.top = '0px';
    const w = pop.offsetWidth, h = pop.offsetHeight;
    let x = Math.min(r.left, window.innerWidth - w - 8), y = r.bottom + 4;
    if (y + h > window.innerHeight - 8) y = Math.max(8, (anchor ? r.top - h - 4 : window.innerHeight - h - 8));
    pop.style.left = Math.max(8, x) + 'px';
    pop.style.top = y + 'px';
  };
  document.body.append(pop);
  fill(typeof items === 'function' ? items() : items);
  if (anchor) anchor.classList.add('open');
  const outside = (e) => { if (!pop.contains(e.target) && !(anchor && anchor.contains(e.target))) closeMenu(); };
  const key = (e) => {
    if (e.key === 'Escape') { e.preventDefault(); e.stopPropagation(); closeMenu(); return; }
    if (e.key === 'ArrowDown' || e.key === 'ArrowUp') {
      e.preventDefault();
      const bs = [...pop.querySelectorAll('button.mi:not(:disabled)')];
      const i = bs.indexOf(document.activeElement);
      const n = e.key === 'ArrowDown' ? (i + 1) % bs.length : (i - 1 + bs.length) % bs.length;
      if (bs[n]) bs[n].focus();
    }
  };
  setTimeout(() => document.addEventListener('pointerdown', outside, true), 0);
  document.addEventListener('keydown', key, true);
  menuOpen = { pop, anchor, outside, key };
  return pop;
}
const K = (k) => (isMac ? k.replace(/Mod\+/g, '⌘').replace(/Shift\+/g, '⇧').replace(/Alt\+/g, '⌥') : k.replace(/Mod\+/g, 'Ctrl+'));

// ---- colours: the theme's, its tints, and any -----------------------------------------------
const STD_COLORS = ['#000000', '#404040', '#7f7f7f', '#bfbfbf', '#ffffff', '#c00000', '#ff0000', '#ffc000', '#ffff00', '#92d050', '#00b050', '#00b0f0', '#0070c0', '#002060', '#7030a0', '#e03181'];
function colorPop(anchor, current, onPick, opts) {
  opts = opts || {};
  closeMenu();
  const old = document.querySelector('.colorPop');
  if (old) old.remove();
  const th = theme();
  const pop = el('div', { class: 'colorPop' });
  const pick = (c) => { pop.remove(); document.removeEventListener('pointerdown', outside, true); onPick(c); };
  const sw = (c, title) => {
    const real = col(c, th);
    return button('', () => pick(c), current === c ? 'on' : '', { title: title || c, style: { background: real || 'transparent' }, 'aria-label': title || c });
  };
  if (opts.none) pop.append(button(opts.noneLabel || 'None', () => pick(null), 'flat'));
  pop.append(el('div', { class: 'lbl', text: 'Theme' }));
  const keys = ['@bg', '@text', '@light', '@dark', '@a1', '@a2', '@a3', '@a4', '@a5', '@a6'].slice(0, 8);
  const keys2 = ['@a1', '@a2', '@a3', '@a4', '@a5', '@a6', '@light', '@dark'];
  void keys;
  const row = el('div', { class: 'sw' });
  for (const k of ['@bg', '@text', '@a1', '@a2', '@a3', '@a4', '@a5', '@a6']) row.append(sw(k, { '@bg': 'Background', '@text': 'Text' }[k] || 'Accent ' + k.slice(2)));
  pop.append(row);
  const tints = el('div', { class: 'tints' });
  for (const t of ['+80', '+60', '+40', '-25', '-50']) for (const k of ['@bg', '@text', '@a1', '@a2', '@a3', '@a4', '@a5', '@a6']) tints.append(sw(k + t, k + ' ' + t));
  void keys2;
  pop.append(tints);
  pop.append(el('div', { class: 'lbl', text: 'Standard' }));
  const st = el('div', { class: 'sw' });
  for (const c of STD_COLORS) st.append(sw(c));
  pop.append(st);
  const recent = (prefs.recentColors || []).filter((c) => /^#[0-9a-f]{6}$/i.test(c));
  if (recent.length) {
    pop.append(el('div', { class: 'lbl', text: 'Recent' }));
    const rr = el('div', { class: 'sw' });
    for (const c of recent.slice(0, 8)) rr.append(sw(c));
    pop.append(rr);
  }
  const hex = el('input', { type: 'text', value: /^#/.test(current || '') ? current : col(current || '#000000', th) || '', maxlength: 7, 'aria-label': 'Colour code' });
  const picker = el('input', { type: 'color', value: /^#[0-9a-f]{6}$/i.test(hex.value) ? hex.value : '#000000', 'aria-label': 'Any colour' });
  const useHex = (v) => {
    if (!/^#[0-9a-f]{6}$/i.test(v)) return;
    v = v.toLowerCase();
    prefs.recentColors = [v].concat((prefs.recentColors || []).filter((c) => c !== v)).slice(0, 8); savePrefs();
    pick(v);
  };
  picker.addEventListener('change', () => useHex(picker.value));
  hex.addEventListener('keydown', (e) => { if (e.key === 'Enter') { e.preventDefault(); useHex(hex.value.startsWith('#') ? hex.value : '#' + hex.value); } });
  pop.append(el('div', { class: 'rowc' }, picker, hex, button('Use', () => useHex(hex.value.startsWith('#') ? hex.value : '#' + hex.value), 'flat')));
  document.body.append(pop);
  const r = anchor.getBoundingClientRect();
  pop.style.left = Math.max(8, Math.min(r.left, window.innerWidth - pop.offsetWidth - 8)) + 'px';
  let y = r.bottom + 4;
  if (y + pop.offsetHeight > window.innerHeight - 8) y = Math.max(8, r.top - pop.offsetHeight - 4);
  pop.style.top = y + 'px';
  const outside = (e) => { if (!pop.contains(e.target) && !anchor.contains(e.target)) { pop.remove(); document.removeEventListener('pointerdown', outside, true); } };
  setTimeout(() => document.addEventListener('pointerdown', outside, true), 0);
}
function colorButton(value, onPick, opts) {
  const b = button('', null, 'colorBtn' + (value ? '' : ' none'), { title: (opts && opts.title) || 'Colour', 'aria-label': (opts && opts.title) || 'Colour' });
  b.style.background = value ? col(value, theme()) || '#000' : '';
  b.addEventListener('click', () => colorPop(b, value, onPick, opts));
  return b;
}

// ---- text: what is being changed, and how it looks now ----------------------------------------
const TEXT_SIZES = [8, 9, 10, 11, 12, 14, 16, 18, 20, 24, 28, 32, 36, 40, 44, 48, 54, 60, 66, 72, 80, 96, 120, 144, 180, 240];
const BOX_OF = { bold: 'b', italic: 'i', font: 'f', size: 's', color: 'c', align: 'al', lh: 'lh', caps: 'caps' };
const BLOCK_FORMATS = new Set(['align', 'list', 'indent', 'lh', 'sb', 'sa']);
function textObjs() { return selected().filter((o) => (o.type === 'shape' && !o.lock) || o.type === 'table'); }
function textActive() { return !!editing || (canEdit() && textObjs().length > 0); }
// the look where the caret is (or of the first chosen box)
function currentLook() {
  const th = theme();
  if (editing) {
    const o = objOf(editing.id);
    let base = o ? textLook(o, th) : textLook({}, th);
    if (editing.kind === 'cell' && o) {
      const L = tableLayout(o, th);
      const c = L.rows[editing.cell[0]] && L.rows[editing.cell[0]].cells[editing.cell[1]];
      if (c) base = textLook(c.cellObj, th);
    }
    let f = {};
    try { f = editing.quill.getFormat(); } catch (e) { f = {}; }
    const one = (v) => (Array.isArray(v) ? v[0] : v);
    return {
      f: one(f.font) || base.f, s: parseFloat(one(f.size)) || base.s, c: one(f.color) || base.c, b: f.bold != null ? !!f.bold : base.b, i: f.italic != null ? !!f.italic : base.i,
      u: !!f.underline, st: !!f.strike, script: one(f.script) || null, hl: one(f.background) || null, al: one(f.align) || base.al, list: one(f.list) || null,
      lh: parseFloat(one(f.lh)) || base.lh, caps: one(f.caps) || base.caps, link: one(f.link) || null, indent: one(f.indent) || 0,
    };
  }
  const o = textObjs()[0];
  if (!o) return null;
  if (o.type === 'table') { const L = tableLook(o, th); return { f: th.bf, s: L.fs, c: '@text', b: false, i: false, al: 'left', lh: 1.2 }; }
  const L = textLook(o, th);
  const paras = paragraphs(o.text || []);
  const runs = paras.flatMap((p) => p.runs);
  const all = (k) => runs.length > 0 && runs.every((r) => r.a[k]);
  return Object.assign({}, L, { u: all('underline'), st: all('strike'), hl: null, list: paras[0] && paras[0].a.list || null, al: (paras[0] && paras[0].a.align) || L.al, script: null });
}
// change the text: the chosen words while writing, or whole boxes
function applyText(key, value) {
  if (!canEdit()) return;
  if (editing) {
    const q = editing.quill;
    const r = q.getSelection(true);
    if (key === 'size' && value != null) value = value + 'px';
    if (key === 'lh' && value != null) value = String(value);
    if (r && r.length === 0 && !BLOCK_FORMATS.has(key)) {
      // nothing chosen: the word the caret is in (like PowerPoint), else what is typed next
      const text = q.getText();
      let a = r.index, b = r.index;
      while (a > 0 && /[\p{L}\p{N}_'’-]/u.test(text[a - 1])) a--;
      while (b < text.length && /[\p{L}\p{N}_'’-]/u.test(text[b])) b++;
      if (b > a && a < r.index && b > r.index) { q.formatText(a, b - a, key, value, 'user'); }
      else q.format(key, value, 'user');
    } else q.format(key, value, 'user');
    autoGrow();
    refreshTextControls();
    return;
  }
  const objs = textObjs();
  if (!objs.length) return;
  if (BOX_OF[key] && key !== 'align') { setTextLook({ [BOX_OF[key]]: value }, objs); }
  else if (key === 'align') { setTextLook({ al: value || 'left' }, objs); setParaLook({ align: value && value !== 'left' ? value : null }, objs); }
  else if (BLOCK_FORMATS.has(key)) setParaLook({ [key]: value }, objs);
  else {
    change(() => {
      for (const o of objs) {
        const yt = objY(o.id).get('text');
        if (yt instanceof Y.Text && yt.length) yt.format(0, yt.length, { [key]: value });
        if (o.type === 'table') eachCell(o.id, (cell) => { const t = cell.get('text'); if (t instanceof Y.Text && t.length) t.format(0, t.length, { [key]: value }); });
      }
    });
  }
  if (o0IsTable(objs) && (key === 'bold' || key === 'italic' || key === 'color' || key === 'font')) {
    change(() => { for (const o of objs) if (o.type === 'table') eachCell(o.id, (cell) => { const t = cell.get('text'); if (t instanceof Y.Text && t.length) t.format(0, t.length, { [key]: value }); }); });
  }
  refreshTextControls();
}
const o0IsTable = (objs) => objs.some((o) => o.type === 'table');
function eachCell(id, fn) {
  const rows = objY(id) && objY(id).get('rows');
  if (!rows) return;
  rows.forEach((r, ri) => { const cells = r.get('cells'); if (cells) cells.forEach((c, ci) => fn(c, ri, ci)); });
}
function toggleText(key) {
  const L = currentLook();
  if (!L) return;
  const cur = { bold: L.b, italic: L.i, underline: L.u, strike: L.st }[key];
  applyText(key, cur ? (editing ? false : null) : true);
}
function stepSize(dir) {
  const L = currentLook();
  if (!L) return;
  const s = L.s;
  let n = dir > 0 ? TEXT_SIZES.find((v) => v > s + 0.01) : [...TEXT_SIZES].reverse().find((v) => v < s - 0.01);
  if (n == null) n = dir > 0 ? Math.round(s * 1.2) : Math.max(4, Math.round(s / 1.2));
  applyText('size', n);
}
function clearFormatting() {
  if (editing) {
    const q = editing.quill;
    const r = q.getSelection(true);
    if (r) q.removeFormat(r.length ? r.index : 0, r.length || q.getLength(), 'user');
    autoGrow();
    return;
  }
  const objs = textObjs().filter((o) => o.type === 'shape');
  change(() => {
    for (const o of objs) {
      const m = objY(o.id);
      const yt = m.get('text');
      if (yt instanceof Y.Text && yt.length) {
        const clear = {};
        for (const k of ['bold', 'italic', 'underline', 'strike', 'script', 'link', 'color', 'background', 'font', 'size', 'caps', 'align', 'list', 'indent', 'lh', 'sb', 'sa']) clear[k] = null;
        yt.format(0, yt.length, clear);
      }
      const td = Object.assign({}, m.get('td') || {});
      for (const k of ['f', 'b', 'i', 'c', 'caps']) delete td[k];
      m.set('td', td);
    }
  });
}
async function insertLink() {
  if (!editing) { toast('Choose some words in a text box first'); return; }
  const q = editing.quill;
  const r = q.getSelection(true);
  const L = currentLook();
  const url = await ask('Link', 'Web address (https://…)', (L && L.link) || 'https://');
  if (url == null) return;
  if (!editing) return;
  q.focus();
  const clean = url.trim();
  if (!clean || clean === 'https://') { q.formatText(r.index, r.length, 'link', false, 'user'); return; }
  if (!/^(https?:\/\/|mailto:)/i.test(clean)) { toast('Links start with https:// or mailto:'); return; }
  if (r.length) q.formatText(r.index, r.length, 'link', clean, 'user');
  else { q.insertText(r.index, clean, 'link', clean, 'user'); }
}
function insertTextAtCaret(t) {
  if (editing) { const q = editing.quill; const r = q.getSelection(true); q.insertText(r.index, t, 'user'); q.setSelection(r.index + t.length, 0, 'user'); autoGrow(); return; }
  const one = selected().length === 1 ? selected()[0] : null;
  if (one && one.type === 'shape') { startTextEdit(one.id, { at: 'end', type: t }); return; }
  const [W, H] = slideSize();
  const ids = addObjects([Object.assign(newTextBox(W / 2 - 150, H / 2 - 17, 300), { text: [{ insert: t + '\n' }] })]);
  if (ids[0]) startTextEdit(ids[0], { at: 'end' });
}
let textTbT = 0;
function textToolbarSoon() { clearTimeout(textTbT); textTbT = setTimeout(refreshTextControls, 60); }
// the keys for text while writing (the browser's own bold and italic would go round Quill)
function textShortcut(e) {
  const k = e.key.toLowerCase();
  if (k === 'b') { toggleText('bold'); return true; }
  if (k === 'i') { toggleText('italic'); return true; }
  if (k === 'u') { toggleText('underline'); return true; }
  if (k === 'k') { insertLink(); return true; }
  if (e.shiftKey && (k === '>' || k === '.')) { stepSize(1); return true; }
  if (e.shiftKey && (k === '<' || k === ',')) { stepSize(-1); return true; }
  if (e.shiftKey && k === 'x') { toggleText('strike'); return true; }
  if (k === 'l' && e.shiftKey) { applyText('list', currentLook().list === 'bullet' ? null : 'bullet'); return true; }
  if (k === 'e' && !e.shiftKey) { applyText('align', 'center'); return true; }
  if (k === 'l' && !e.shiftKey) { applyText('align', null); return true; }
  if (k === 'r' && !e.shiftKey) { applyText('align', 'right'); return true; }
  if (k === 'j' && !e.shiftKey) { applyText('align', 'justify'); return true; }
  return false;
}

// ---- the tool bar ------------------------------------------------------------------------------
const SHAPE_GROUPS = [
  ['Basic', ['rect', 'roundRect', 'snip1Rect', 'round2SameRect', 'ellipse', 'triangle', 'rtTriangle', 'diamond', 'parallelogram', 'trapezoid', 'pentagon', 'hexagon', 'heptagon', 'octagon', 'decagon', 'can', 'cube', 'bevel', 'frame', 'donut', 'noSmoking', 'blockArc', 'pie', 'teardrop', 'plaque', 'foldedCorner', 'wave', 'heart', 'lightningBolt', 'sun', 'moon', 'smileyFace', 'cloud', 'arc', 'bracketPair', 'bracePair']],
  ['Arrows', ['rightArrow', 'leftArrow', 'upArrow', 'downArrow', 'leftRightArrow', 'upDownArrow', 'chevron', 'homePlate', 'notchedRightArrow']],
  ['Stars and callouts', ['star4', 'star5', 'star6', 'star8', 'star12', 'star24', 'wedgeRectCallout', 'wedgeRoundRectCallout', 'wedgeEllipseCallout', 'cloudCallout']],
  ['Flowchart', ['flowChartProcess', 'flowChartAlternateProcess', 'flowChartDecision', 'flowChartTerminator', 'flowChartInputOutput', 'flowChartDocument', 'flowChartPredefinedProcess', 'flowChartManualInput', 'flowChartManualOperation', 'flowChartPreparation', 'flowChartConnector', 'flowChartOffpageConnector', 'flowChartMerge', 'flowChartExtract', 'flowChartDelay', 'flowChartMagneticDisk']],
  ['Maths', ['mathPlus', 'mathMinus', 'mathMultiply', 'mathDivide', 'mathEqual']],
];
const shapeName = (k) => k.replace(/^flowChart/, '').replace(/^math/, '').replace(/([a-z])([A-Z0-9])/g, '$1 $2').replace(/^./, (c) => c.toUpperCase()).replace('Rt ', 'Right ').replace('Snip1', 'Snipped').replace('Round2 Same', 'Round top');
const LINE_KINDS = [['line:plain:straight', 'Line'], ['line:arrow:straight', 'Arrow'], ['line:double:straight', 'Double arrow'], ['line:plain:elbow', 'Elbow connector'], ['line:arrow:elbow', 'Elbow arrow'], ['line:plain:curve', 'Curve'], ['line:arrow:curve', 'Curved arrow']];
const CHART_KINDS = [['column', 'Column'], ['bar', 'Bar'], ['line', 'Line'], ['area', 'Area'], ['step', 'Step line'], ['scatter', 'Scatter'], ['combo', 'Columns and lines'], ['waterfall', 'Waterfall'],
  ['pie', 'Pie'], ['doughnut', 'Doughnut'], ['polar', 'Polar area'], ['radar', 'Radar'], ['funnel', 'Funnel'], ['progress', 'Progress ring'], ['gauge', 'Gauge']];
function shapeIcon(kind, w, h) {
  const c = el('canvas', { width: (w || 30) * 2, height: (h || 24) * 2 });
  const ctx = c.getContext('2d');
  ctx.scale(2, 2);
  const W = (w || 30) - 6, H = (h || 24) - 6;
  ctx.translate(3, 3);
  const def = shapeDef(kind);
  const o = { w: W, h: H, shape: kind };
  const p = def.path(W, H, o);
  const fg = getComputedStyle(document.body).color;
  ctx.lineWidth = 1.3; ctx.strokeStyle = fg;
  if (!def.open) { ctx.fillStyle = 'rgba(39,71,184,.18)'; ctx.fill(p, def.evenodd ? 'evenodd' : 'nonzero'); }
  ctx.stroke(p);
  if (def.lines) ctx.stroke(def.lines(W, H, o));
  return c;
}
function shapeMenu(anchor, onPick) {
  const items = [];
  for (const [name, list] of SHAPE_GROUPS) {
    items.push({ head: name });
    const grid = el('div', { class: 'grid' });
    for (const k of list) grid.append(button(shapeIcon(k), () => { closeMenu(); onPick(k); }, '', { title: shapeName(k), 'aria-label': shapeName(k) }));
    items.push({ node: grid });
  }
  openMenu(anchor, items);
}
function tb(label, fn, opts) {
  opts = opts || {};
  const b = button('', fn, (opts.cls || '') + (opts.on ? ' on' : '') + (opts.drop ? ' drop' : ''), { title: opts.title || label, 'aria-label': opts.title || label, disabled: opts.disabled || false });
  if (opts.icon) b.append(icon(opts.icon, 19));
  if (opts.text) b.append(el('span', { class: 'tlabel', text: opts.text }));
  else if (!opts.icon) b.append(el('span', { class: 'tlabel', text: label }));
  if (opts.keepFocus) b.addEventListener('pointerdown', (e) => { if (editing) e.preventDefault(); });
  return b;
}
const vsep = () => el('span', { class: 'vsep' });
let tbT = 0;
function buildToolbar() {
  clearTimeout(tbT);
  tbT = setTimeout(buildToolbarNow, 0);
}
function buildToolbarNow() {
  const bar = $('toolbar');
  if (!bar) return;
  const ed = canEdit();
  const t = tool.split(':')[0];
  const x = [];
  x.push(tb('Undo', () => doUndo(), { icon: 'undo', title: 'Undo (' + K('Mod+Z') + ')', disabled: !ed || !undoMgr.undoStack.length, keepFocus: true }));
  x.push(tb('Redo', () => doRedo(), { icon: 'redo', title: 'Redo (' + K('Shift+Mod+Z') + ')', disabled: !ed || !undoMgr.redoStack.length, keepFocus: true }));
  x.push(vsep());
  if (ed) {
    const ns = tb('New slide', () => newSlide(nextLayout()), { icon: 'plus', text: 'Slide', title: 'New slide (' + K('Mod+M') + ')' });
    const nsd = tb('Layout', (e) => openMenu(e.currentTarget, layoutItems((k) => newSlide(k))), { cls: 'drop', text: ' ', title: 'New slide with a layout' });
    x.push(el('span', { class: 'grp' }, ns, nsd), vsep());
    x.push(tb('Select', () => setTool('select'), { icon: 'select', on: t === 'select', title: 'Select (V)' }));
    x.push(tb('Text box', () => setTool('text'), { icon: 'text', on: t === 'text', title: 'Text box (T)' }));
    x.push(tb('Shapes', (e) => shapeMenu(e.currentTarget, (k) => setTool('shape:' + k)), { icon: 'shape', on: t === 'shape', drop: true, title: 'Shapes (S): choose, then drag on the slide' }));
    x.push(tb('Lines', (e) => openMenu(e.currentTarget, LINE_KINDS.map(([k, n]) => [n, () => setTool(k), '', false, tool === k])), { icon: t === 'line' && /arrow|double/.test(tool) ? 'arrow' : 'line', on: t === 'line', drop: true, title: 'Lines and arrows (L)' }));
    x.push(tb('Picture', () => pickPictures(), { icon: 'image', title: 'Picture' }));
    x.push(tb('Table', () => setTool('table'), { icon: 'table', on: t === 'table', title: 'Table: drag on the slide, or tap' }));
    x.push(tb('Chart', (e) => openMenu(e.currentTarget, CHART_KINDS.map(([k, n]) => [n, () => insertChart(k)])), { icon: 'chart', drop: true, title: 'Chart' }));
    x.push(tb('Pen', () => setTool('pen'), { icon: 'pen', on: t === 'pen', title: 'Pen (P): draw on the slide' }));
    x.push(tb('Highlighter', () => setTool('hl'), { icon: 'marker', on: t === 'hl', title: 'Highlighter' }));
    x.push(tb('Eraser', () => setTool('eraser'), { icon: 'eraser', on: t === 'eraser', title: 'Eraser (for pen strokes)' }));
    if (t === 'pen' || t === 'hl') {
      const st = t === 'hl' ? prefs.hl : prefs.pen;
      x.push(colorButton(st.c, (c) => { st.c = c || st.c; savePrefs(); buildToolbar(); }, { title: 'Pen colour' }));
      const wsel = el('select', { 'aria-label': 'Pen width' }, (t === 'hl' ? [10, 14, 18, 24, 32] : [1, 2, 3, 5, 8, 12]).map((w) => el('option', { value: w, selected: st.w === w }, w + ' pt')));
      wsel.addEventListener('change', () => { st.w = +wsel.value; savePrefs(); });
      x.push(wsel);
    }
    x.push(vsep());
    // text
    const L = currentLook();
    const on = textActive() && L;
    const grp = el('span', { class: 'grp' + (on ? '' : ' off') });
    const fsel = el('select', { class: 'fontSel', 'aria-label': 'Font', title: 'Font' }, el('option', { value: '@head' }, 'Theme heading'), el('option', { value: '@body' }, 'Theme body'),
      FONT_LIST.map(([n]) => el('option', { value: n }, n)));
    if (L) { fsel.value = FONT_LIST.some(([n]) => n === L.f) ? L.f : ''; if (!fsel.value) fsel.append(el('option', { value: L.f, selected: true }, L.f)); }
    fsel.addEventListener('change', () => { const v = fsel.value; const th = theme(); applyText('font', editing ? (v === '@head' ? th.hf : v === '@body' ? th.bf : v) : v); });
    const size = el('input', { type: 'text', class: 'sizeBox', value: L ? String(Math.round(L.s * 10) / 10) : '', 'aria-label': 'Text size', inputmode: 'decimal' });
    size.addEventListener('change', () => { const v = parseFloat(size.value); if (v >= 1 && v <= 999) applyText('size', v); });
    size.addEventListener('keydown', (e) => { if (e.key === 'Enter') { e.preventDefault(); size.dispatchEvent(new Event('change')); if (editing) editing.quill.focus(); } });
    grp.append(fsel, size,
      tb('Bigger', () => stepSize(1), { text: 'A+', title: 'Bigger (' + K('Shift+Mod+>') + ')', keepFocus: true }),
      tb('Smaller', () => stepSize(-1), { text: 'A−', title: 'Smaller (' + K('Shift+Mod+<') + ')', keepFocus: true }),
      tb('Bold', () => toggleText('bold'), { icon: 'bold', on: L && L.b, title: 'Bold (' + K('Mod+B') + ')', keepFocus: true }),
      tb('Italic', () => toggleText('italic'), { icon: 'italic', on: L && L.i, title: 'Italic (' + K('Mod+I') + ')', keepFocus: true }),
      tb('Underline', () => toggleText('underline'), { icon: 'underline', on: L && L.u, title: 'Underline (' + K('Mod+U') + ')', keepFocus: true }),
      tb('Strikethrough', () => toggleText('strike'), { icon: 'strike', on: L && L.st, title: 'Strikethrough', keepFocus: true }));
    const cb = tb('Text colour', (e) => colorPop(e.currentTarget, L && L.c, (c) => applyText('color', c && editing ? col(c, theme()) : c), { none: false }), { icon: 'color', cls: 'swatchBtn', keepFocus: true });
    cb.append(el('span', { class: 'bar', style: { background: L ? col(L.c, theme()) || '#000' : 'transparent' } }));
    const hb = tb('Highlight', (e) => colorPop(e.currentTarget, L && L.hl, (c) => applyText('background', c ? col(c, theme()) : null), { none: true, noneLabel: 'No highlight' }), { icon: 'marker', cls: 'swatchBtn', keepFocus: true });
    hb.append(el('span', { class: 'bar', style: { background: L && L.hl ? L.hl : 'transparent' } }));
    grp.append(cb, hb);
    const al = L ? L.al || 'left' : 'left';
    grp.append(
      tb('Align left', () => applyText('align', null), { icon: 'alignL', on: on && al === 'left', keepFocus: true }),
      tb('Centre', () => applyText('align', 'center'), { icon: 'alignC', on: on && al === 'center', keepFocus: true }),
      tb('Align right', () => applyText('align', 'right'), { icon: 'alignR', on: on && al === 'right', keepFocus: true }),
      tb('Justify', () => applyText('align', 'justify'), { icon: 'alignJ', on: on && al === 'justify', keepFocus: true }),
      tb('Bullets', () => applyText('list', L && L.list === 'bullet' ? null : 'bullet'), { icon: 'bullets', on: L && L.list === 'bullet', keepFocus: true }),
      tb('Numbering', () => applyText('list', L && L.list === 'ordered' ? null : 'ordered'), { icon: 'numbers', on: L && L.list === 'ordered', keepFocus: true }),
      tb('Less indent', () => indentBy(-1), { text: '⇤', keepFocus: true }),
      tb('More indent', () => indentBy(1), { text: '⇥', keepFocus: true }),
      tb('Line spacing', (e) => openMenu(e.currentTarget, [1, 1.15, 1.2, 1.5, 2, 2.5, 3].map((v) => [String(v), () => applyText('lh', v), '', false, L && Math.abs((L.lh || 1.2) - v) < 0.01])), { text: '↕︎', drop: true, keepFocus: true }));
    x.push(grp, vsep());
    // shape look
    const objs = selected();
    const so = objs.filter((o) => o.type === 'shape' || o.type === 'chart' || o.type === 'image' || o.type === 'line');
    const g2 = el('span', { class: 'grp' + (so.length ? '' : ' off') });
    const f0 = so.find((o) => o.type !== 'line');
    const fill = f0 && f0.fill;
    const fb = tb('Fill', (e) => colorPop(e.currentTarget, fill && fill.t === 'solid' ? fill.c : null, (c) => setProps((o) => (o.type === 'line' ? {} : { fill: c ? { t: 'solid', c } : { t: 'none' } }), so), { none: true, noneLabel: 'No fill' }), { icon: 'fill', cls: 'swatchBtn' });
    fb.append(el('span', { class: 'bar', style: { background: fill && fill.t === 'solid' ? col(fill.c, theme()) : 'transparent' } }));
    const l0 = so[0] && so[0].line;
    const lb = tb('Outline', (e) => colorPop(e.currentTarget, l0 && !l0.none ? l0.c : null, (c) => setProps((o) => ({ line: c ? Object.assign({ w: 1 }, o.line && !o.line.none ? o.line : {}, { c, none: undefined }) : (o.type === 'line' ? o.line : { none: true }) }), so), { none: true, noneLabel: 'No outline' }), { icon: 'format', cls: 'swatchBtn' });
    lb.append(el('span', { class: 'bar', style: { background: l0 && !l0.none ? col(l0.c || '@text', theme()) : 'transparent' } }));
    const wb = tb('Line width', (e) => openMenu(e.currentTarget, [0.5, 0.75, 1, 1.5, 2.25, 3, 4.5, 6, 8, 12].map((w) => [w + ' pt', () => setProps((o) => ({ line: Object.assign({ c: '@text' }, o.line && !o.line.none ? o.line : {}, { w, none: undefined }) }), so), '', false, l0 && l0.w === w])), { text: '≡', drop: true });
    g2.append(fb, lb, wb);
    x.push(g2, vsep());
    x.push(tb('Arrange', (e) => openMenu(e.currentTarget, arrangeItems()), { icon: 'layers', drop: true, disabled: !objs.length }));
  } else {
    x.push(el('span', { class: 'tlabel', text: 'You can look, present and follow others; this link can’t change the slides.' }));
  }
  x.push(el('span', { class: 'grow' }));
  x.push(tb('Format panel', () => togglePanel(), { icon: 'format', on: prefs.panel, title: 'The side panel: format, arrange, animate, slide' }));
  bar.replaceChildren(...x);
}
function refreshTextControls() { buildToolbar(); if (prefs.panelTab === 'format') refreshPanelSoon(); }
function indentBy(d) {
  if (editing) {
    const L = currentLook();
    const cur = parseInt(L.indent, 10) || 0;
    const n = clamp(cur + d, 0, 8);
    applyText('indent', n || null);
    return;
  }
  const objs = textObjs().filter((o) => o.type === 'shape');
  change(() => {
    for (const o of objs) {
      const yt = objY(o.id).get('text');
      if (!(yt instanceof Y.Text)) continue;
      const str = yt.toString();
      let pos = 0;
      for (const op of yt.toDelta()) {
        const s = typeof op.insert === 'string' ? op.insert : ' ';
        for (let i = 0; i < s.length; i++) if (s[i] === '\n') { const cur = (op.attributes && op.attributes.indent) || 0; yt.format(pos + i, 1, { indent: clamp(cur + d, 0, 8) || null }); }
        pos += s.length;
      }
      void str;
    }
  });
}
function nextLayout() {
  const v = slideView(curId);
  if (!v) return 'content';
  return v.layout === 'title' ? 'content' : v.layout && LAYOUTS[v.layout] ? v.layout : 'content';
}
function layoutPicture(key, w) {
  const [W, H] = slideSize();
  const th = theme();
  const objs = layoutObjects(key).map((o) => Object.assign(o, { text: [] }));
  return slideCanvas({ bg: null, layout: key, objs }, { th, W, H, img: imgFor, hints: true, count: 1 }, w || 90);
}
function layoutItems(onPick) {
  const grid = el('div', { class: 'layoutGrid', style: { padding: '6px', width: '300px' } });
  for (const [k, L] of Object.entries(LAYOUTS)) grid.append(button([layoutPicture(k), el('span', { text: L.name })], () => { closeMenu(); onPick(k); }));
  return [{ node: grid }];
}
function toolShortcut(k) {
  if (!canEdit()) return false;
  const m = { v: 'select', t: 'text', s: 'shape:rect', l: 'line:plain:straight', a: 'line:arrow:straight', o: 'shape:ellipse', p: 'pen', h: 'hl', e: 'eraser' }[k.toLowerCase()];
  if (!m) return false;
  setTool(m);
  return true;
}

// ---- the menu bar -------------------------------------------------------------------------------
function arrangeItems() {
  const objs = selected();
  const n = objs.length, none = !n || !canEdit();
  const grouped = objs.some((o) => o.g);
  const locked = objs.some((o) => o.lock);
  return [
    { head: 'Order' },
    ['Bring to front', () => reorder('front'), K('Shift+Mod+]'), none],
    ['Bring forward', () => reorder('forward'), K('Mod+]'), none],
    ['Send backward', () => reorder('backward'), K('Mod+['), none],
    ['Send to back', () => reorder('back'), K('Shift+Mod+['), none],
    '-',
    { sub: 'Align', disabled: none, items: () => [
      ['Left', () => alignSel('left')], ['Centre', () => alignSel('center')], ['Right', () => alignSel('right')], '-',
      ['Top', () => alignSel('top')], ['Middle', () => alignSel('middle')], ['Bottom', () => alignSel('bottom')],
      '-', { head: n === 1 ? 'One thing: to the slide' : 'Several: to each other' }] },
    { sub: 'Centre on the slide', disabled: none, items: () => [['Both ways', () => centerOnSlide()], ['Across', () => centerOnSlide('h')], ['Up and down', () => centerOnSlide('v')]] },
    ['Spread out across', () => distribute('h'), '', n < 3 || !canEdit()],
    ['Spread out up and down', () => distribute('v'), '', n < 3 || !canEdit()],
    '-',
    ['Group', () => groupSel(), K('Mod+G'), n < 2 || !canEdit()],
    ['Ungroup', () => ungroupSel(), K('Shift+Mod+G'), !grouped || !canEdit()],
    '-',
    { sub: 'Turn and flip', disabled: none, items: () => [['Turn right 90°', () => rotateBy(90)], ['Turn left 90°', () => rotateBy(-90)], ['Turn 180°', () => rotateBy(180)], ['Straighten (0°)', () => setProps({ rot: null })], '-', ['Flip across', () => flipSel('h')], ['Flip up and down', () => flipSel('v')]] },
    [locked ? 'Unlock' : 'Lock (can’t be moved)', () => setProps({ lock: locked ? null : true }), K('Shift+Mod+L'), none],
    '-',
    ['Size and position…', () => { showPanel('arrange'); }, '', none],
  ];
}
function presentItems() {
  const others = people().filter((p) => !p.me);
  return [
    ['From the beginning', () => startShow(order()[0]), 'F5'],
    ['From this slide', () => startShow(curId), 'Shift+F5'],
    '-',
    ['Presenter view (notes, next slide, timer)', () => { prefs.presenter = !prefs.presenter; savePrefs(); }, '', false, !!prefs.presenter],
    ['Loop until Esc', () => { prefs.loop = !prefs.loop; savePrefs(); }, '', false, !!prefs.loop],
    ['Show hidden slides too', () => { prefs.showHidden = !prefs.showHidden; savePrefs(); }, '', false, !!prefs.showHidden],
    '-',
    { head: 'Everyone with the presentation open' },
    ['Let others follow me while I present', () => { prefs.broadcast = prefs.broadcast === false; savePrefs(); }, '', false, prefs.broadcast !== false],
    { sub: 'Follow someone', disabled: !others.length, items: () => others.map((p) => [p.name + (p.presenting ? ' (presenting)' : ''), () => startFollow(p.cid), '', false, following === p.cid]) },
    ['Stop following', () => stopFollow(), '', following == null],
  ];
}
function menuDefs() {
  const ed = canEdit(), own = isOwner();
  const objs = selected();
  const one = objs.length === 1 ? objs[0] : null;
  const v = slideView(curId);
  const io = typeof slidesIO !== 'undefined' ? slidesIO : null;
  return {
    File: () => [
      ['New presentation', () => newPresentation(), '', !canCreateHere()],
      [isPresOwner() ? 'Make a copy' : 'Save a copy as mine', () => copyPresentation(), '', !canCreateHere()],
      ['Rename…', () => renamePresentation(), '', !ed],
      '-',
      ['Share…', () => shareDialog(), '', !isPresOwner()],
      ['Version history…', () => versionsDialog(), '', !isPresOwner()],
      ['Keep a version now', () => keepVersion(), '', !isPresOwner()],
      '-',
      { sub: 'Import', disabled: !ed, items: () => [
        ['PowerPoint (.pptx)…', () => io && io.importPptx(), '', !io],
        ['PDF (each page a slide)…', () => io && io.importPdf(), '', !io],
        ['Pictures (each a slide)…', () => pickFiles('image/*', true).then((f) => f && picturesAsSlides(f))],
        ['Outline from text (.txt, .md)…', () => io && io.importOutline(), '', !io],
      ] },
      { sub: 'Download', items: () => [
        ['PowerPoint (.pptx)', () => io && io.exportPptx(), '', !io],
        ['PDF', () => io && io.exportPdf(), '', !io],
        ['PDF with speaker notes', () => io && io.exportPdf({ notes: true }), '', !io],
        ['PDF handouts (6 a page)', () => io && io.exportPdf({ handout: 6 }), '', !io],
        ['This slide as a picture (.png)', () => exportPng([curId])],
        ['Every slide as pictures (.zip)', () => io && io.exportPngs(), '', !io],
        ['Outline (.txt)', () => exportText(false)],
        ['Speaker notes (.txt)', () => exportText(true)],
      ] },
      '-',
      ['Slide size…', () => slideSizeDialog(), '', !ed],
      ['Header and footer…', () => footerDialog(), '', !ed],
      '-',
      ['Pi Notes library', () => backToLibrary(), '', !own],
      ['Delete this presentation…', () => deletePresentation(), '', !isPresOwner(), null, 'danger'],
    ],
    Edit: () => [
      ['Undo', () => doUndo(), K('Mod+Z'), !ed || !undoMgr.undoStack.length],
      ['Redo', () => doRedo(), K('Shift+Mod+Z'), !ed || !undoMgr.redoStack.length],
      '-',
      ['Cut', () => { copySelection(null, true); }, K('Mod+X'), !ed || !objs.length],
      ['Copy', () => { copySelection(null); toast('Copied'); }, K('Mod+C'), !objs.length],
      ['Paste', () => pasteClip(clipRead(null)), K('Mod+V'), !ed],
      ['Duplicate', () => duplicateSel(), K('Mod+D'), !ed || !objs.length],
      ['Delete', () => deleteSelection(), '⌫', !ed || !objs.length],
      '-',
      ['Select all', () => { const vv = slideView(curId); if (vv) select(vv.objs.map((o) => o.id)); }, K('Mod+A')],
      ['Select none', () => select([]), 'Esc', !objs.length],
      '-',
      ['Find and replace…', () => findDialog(), K('Mod+F')],
      '-',
      ['Edit the text', () => one && startTextEdit(one.id, { at: 'end' }), '↵', !ed || !one || one.type !== 'shape'],
    ],
    View: () => [
      ['Slide list', () => toggleList(), '', false, prefs.list],
      ['Side panel', () => togglePanel(), '', false, prefs.panel],
      ['Speaker notes', () => toggleNotes(), '', false, prefs.notes],
      '-',
      ['Grid', () => { prefs.grid = !prefs.grid; savePrefs(); requestRender(); }, K("Mod+'"), false, prefs.grid],
      ['Snap to the grid', () => { prefs.snap = !prefs.snap; savePrefs(); }, '', false, prefs.snap],
      ['Smart guides', () => { prefs.guides = !prefs.guides; savePrefs(); }, '', false, prefs.guides],
      { sub: 'Grid size', items: () => [5, 10, 20, 24, 40, 60].map((g) => [g + ' pt', () => { prefs.gridSize = g; savePrefs(); requestRender(); }, '', false, prefs.gridSize === g]) },
      '-',
      ['Others’ pointers and selections', () => { prefs.pointers = !prefs.pointers; savePrefs(); if (!prefs.pointers) aw.setLocalStateField('ptr', null); requestRender(true); }, '', false, prefs.pointers],
      '-',
      ['Zoom in', () => setZoom(zoom * 1.25), K('Mod++')],
      ['Zoom out', () => setZoom(zoom / 1.25), K('Mod+-')],
      ['Fit the slide', () => setZoom(0, true), K('Mod+0'), false, fitZoom],
      { sub: 'Zoom', items: () => [25, 50, 75, 100, 150, 200, 300].map((z) => [z + '%', () => setZoom(z / 100)]) },
      '-',
      ['Your name and colour…', () => askName(true)],
    ],
    Insert: () => [
      { sub: 'New slide', disabled: !ed, items: () => layoutItems((k) => newSlide(k)) },
      ['Duplicate slide', () => duplicateSlides(), K('Shift+Mod+D'), !ed],
      '-',
      ['Text box', () => setTool('text'), 'T', !ed],
      ['Picture…', () => pickPictures(), '', !ed],
      ['Picture as the background…', () => pickFiles('image/*').then((f) => f && insertPictures(f, null, true)), '', !ed],
      { sub: 'Shape', disabled: !ed, items: () => SHAPE_GROUPS.map(([g, list]) => ({ sub: g, items: () => list.map((k) => [shapeName(k), () => setTool('shape:' + k)]) })) },
      { sub: 'Line or arrow', disabled: !ed, items: () => LINE_KINDS.map(([k, n]) => [n, () => setTool(k)]) },
      ['Table…', () => insertTableDialog(null), '', !ed],
      { sub: 'Chart', disabled: !ed, items: () => CHART_KINDS.map(([k, n]) => [n, () => insertChart(k)]) },
      ['Pen drawing', () => setTool('pen'), 'P', !ed],
      '-',
      ['Link…', () => insertLink(), K('Mod+K'), !ed || !editing],
      { sub: 'Symbol', disabled: !ed, items: () => symbolItems() },
      ['Date', () => insertTextAtCaret(new Date().toLocaleDateString()), '', !ed],
      ['Time', () => insertTextAtCaret(new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })), '', !ed],
      ['Slide number', () => insertTextAtCaret(String(order().indexOf(curId) + 1)), '', !ed],
    ],
    Format: () => {
      const L = currentLook();
      const tOff = !ed || !textActive();
      return [
        ['Bold', () => toggleText('bold'), K('Mod+B'), tOff, L && L.b],
        ['Italic', () => toggleText('italic'), K('Mod+I'), tOff, L && L.i],
        ['Underline', () => toggleText('underline'), K('Mod+U'), tOff, L && L.u],
        ['Strikethrough', () => toggleText('strike'), K('Shift+Mod+X'), tOff, L && L.st],
        ['Superscript', () => applyText('script', L && L.script === 'super' ? null : 'super'), '', tOff, L && L.script === 'super'],
        ['Subscript', () => applyText('script', L && L.script === 'sub' ? null : 'sub'), '', tOff, L && L.script === 'sub'],
        { sub: 'Capitals', disabled: tOff, items: () => [['As typed', () => applyText('caps', null)], ['UPPER CASE', () => applyText('caps', 'uppercase')], ['lower case', () => applyText('caps', 'lowercase')], ['Each Word Capital', () => applyText('caps', 'capitalize')]] },
        '-',
        { sub: 'Font', disabled: tOff, items: () => [['Theme heading (' + theme().hf + ')', () => applyText('font', editing ? theme().hf : '@head')], ['Theme body (' + theme().bf + ')', () => applyText('font', editing ? theme().bf : '@body')], '-'].concat(FONT_LIST.map(([n]) => [n, () => applyText('font', n), '', false, L && L.f === n])) },
        { sub: 'Size', disabled: tOff, items: () => [['Bigger', () => stepSize(1), K('Shift+Mod+>')], ['Smaller', () => stepSize(-1), K('Shift+Mod+<')], '-'].concat(TEXT_SIZES.map((s) => [s + ' pt', () => applyText('size', s), '', false, L && L.s === s])) },
        ['Text colour…', () => colorPop($('toolbar'), L && L.c, (c) => applyText('color', c && editing ? col(c, theme()) : c)), '', tOff],
        ['Highlight…', () => colorPop($('toolbar'), L && L.hl, (c) => applyText('background', c ? col(c, theme()) : null), { none: true }), '', tOff],
        '-',
        { sub: 'Align', disabled: tOff, items: () => [['Left', () => applyText('align', null), K('Mod+L')], ['Centre', () => applyText('align', 'center'), K('Mod+E')], ['Right', () => applyText('align', 'right'), K('Mod+R')], ['Justify', () => applyText('align', 'justify'), K('Mod+J')]] },
        { sub: 'Lists', disabled: tOff, items: () => [['Bullets', () => applyText('list', 'bullet'), K('Shift+Mod+L')], ['Numbers', () => applyText('list', 'ordered')], ['Tick boxes', () => applyText('list', 'unchecked')], ['No list', () => applyText('list', null)], '-', ['More indent', () => indentBy(1), 'Tab'], ['Less indent', () => indentBy(-1), 'Shift+Tab']] },
        { sub: 'Line spacing', disabled: tOff, items: () => [1, 1.15, 1.2, 1.5, 2, 2.5, 3].map((v2) => [String(v2), () => applyText('lh', v2), '', false, L && Math.abs((L.lh || 1.2) - v2) < 0.01]) },
        { sub: 'Space between paragraphs', disabled: tOff, items: () => [['None', () => { applyText('sb', null); applyText('sa', null); }], ['Small (6 pt after)', () => applyText('sa', '6px')], ['Medium (12 pt after)', () => applyText('sa', '12px')], ['Large (24 pt after)', () => applyText('sa', '24px')], ['12 pt before', () => applyText('sb', '12px')]] },
        ['Clear formatting', () => clearFormatting(), K('Mod+\\'), tOff],
        '-',
        { sub: 'Text in the box', disabled: !ed || !one || one.type !== 'shape', items: () => [
          ['Top', () => setProps({ va: 'top' }), '', false, one && one.va === 'top'], ['Middle', () => setProps({ va: 'middle' }), '', false, one && (one.va || 'middle') === 'middle'], ['Bottom', () => setProps({ va: 'bottom' }), '', false, one && one.va === 'bottom'], '-',
          ['Shrink the text to fit', () => setProps({ fit: 'shrink' }), '', false, one && one.fit === 'shrink'], ['Grow the box to fit', () => setProps({ fit: 'grow' }), '', false, one && one.fit === 'grow'], ['Leave as it is', () => setProps({ fit: null }), '', false, one && !one.fit]] },
        { sub: 'Change the shape', disabled: !ed || !objs.some((o) => o.type === 'shape'), items: () => SHAPE_GROUPS.map(([g, list]) => ({ sub: g, items: () => list.map((k) => [shapeName(k), () => setProps((o) => (o.type === 'shape' ? { shape: k } : {}))]) })) },
        ['Shadow', () => setProps((o) => ({ shadow: o.shadow ? null : { b: 10, x: 3, y: 5, a: 0.3 } })), '', !ed || !objs.length, one && !!one.shadow],
        { sub: 'See-through', disabled: !ed || !objs.length, items: () => [1, 0.9, 0.75, 0.5, 0.25].map((op) => [Math.round((1 - op) * 100) + '%', () => setProps({ op: op === 1 ? null : op }), '', false, one && (one.op == null ? 1 : one.op) === op]) },
        { sub: 'Picture', disabled: !ed || !one || one.type !== 'image', items: () => [['Crop…', () => cropDialog(one.id)], ['Replace…', () => replacePicture(one.id)], ['Reset the size', () => resetPicture(one.id)], ['Alt text…', () => altTextDialog(one.id)], '-', ['Black and white', () => setProps({ fx: Object.assign({}, one.fx, { gray: one.fx && one.fx.gray ? null : 1 }) })], ['Sepia', () => setProps({ fx: Object.assign({}, one.fx, { sepia: one.fx && one.fx.sepia ? null : 1 }) })], ['No effects', () => setProps({ fx: null })]] },
        '-',
        ['Copy the look', () => copyLook(), K('Alt+Mod+C'), !one],
        ['Paste the look', () => pasteLook(), K('Alt+Mod+V'), !ed || !objs.length || !lookClip],
        ['Format panel', () => showPanel('format')],
      ];
    },
    Slide: () => [
      { sub: 'New slide', disabled: !ed, items: () => layoutItems((k) => newSlide(k)) },
      ['Duplicate', () => duplicateSlides(), K('Shift+Mod+D'), !ed],
      ['Delete', () => deleteSlides(), '', !ed || order().length < 2],
      [v && v.hidden ? 'Show this slide' : 'Hide this slide (skip when presenting)', () => toggleHidden(), '', !ed],
      '-',
      { sub: 'Layout', disabled: !ed, items: () => layoutItems((k) => applyLayout(k)) },
      ['Background…', () => showPanel('slide'), '', !ed],
      { sub: 'Transition', disabled: !ed, items: () => TRANSITIONS.map(([k, n]) => [n, () => setTransition({ k }), '', false, ((v && v.tr && v.tr.k) || 'none') === k]).concat(['-', ['Use on every slide', () => transitionToAll()]]) },
      { sub: 'Move on by itself', disabled: !ed, items: () => [0, 2, 3, 5, 8, 10, 15, 20, 30, 60].map((s) => [s ? 'After ' + s + ' seconds' : 'Only on a click', () => change(() => slideY(curId).set('adv', s || null)), '', false, ((v && v.adv) || 0) === s]) },
      '-',
      ['Move up', () => moveSlides(-1), K('Mod+↑'), !ed],
      ['Move down', () => moveSlides(1), K('Mod+↓'), !ed],
      ['Move to the start', () => moveSlides(-1e9), '', !ed],
      ['Move to the end', () => moveSlides(1e9), '', !ed],
      '-',
      { sub: 'Theme', disabled: !ed, items: () => Object.entries(THEMES).map(([k, t]) => [t.name, () => setTheme(k), '', false, (meta.get('theme') || 'paper') === k]) },
      ['Theme colours and fonts…', () => themeDialog(), '', !ed],
      [v && v.noDecor ? 'Show the theme’s shapes' : 'Hide the theme’s shapes on this slide', () => change(() => slideY(curId).set('noDecor', v && v.noDecor ? null : true)), '', !ed],
    ],
    Arrange: () => arrangeItems(),
    Present: () => presentItems(),
    Help: () => [
      ['Keyboard shortcuts', () => shortcutsDialog(), '?'],
      ['About sharing', () => aboutSharing()],
      ['About this editor', () => aboutDialog()],
    ],
  };
}
function buildMenubar() {
  const bar = $('menubar');
  bar.replaceChildren();
  for (const name of ['File', 'Edit', 'View', 'Insert', 'Format', 'Slide', 'Arrange', 'Present', 'Help']) {
    const b = button(name, () => { if (menuOpen && menuOpen.anchor === b) { closeMenu(); return; } openMenu(b, menuDefs()[name]); });
    b.addEventListener('pointerenter', () => { if (menuOpen && menuOpen.anchor && menuOpen.anchor.parentNode === bar && menuOpen.anchor !== b) openMenu(b, menuDefs()[name]); });
    b.addEventListener('pointerdown', (e) => { if (editing) e.preventDefault(); });
    bar.append(b);
  }
}
const SYMBOLS = [['Arrows', '→ ← ↑ ↓ ↔ ↕ ⇒ ⇐ ⇔ ↗ ↘ ↩ ↪ ➜'], ['Ticks and marks', '✓ ✔ ✗ ✘ • ◦ ▪ ■ □ ● ○ ◆ ◇ ★ ☆ ♥ ♦ ♣ ♠ ※ § ¶ † ‡'], ['Maths', '± × ÷ ≠ ≈ ≤ ≥ ∞ √ ∑ ∏ ∫ ∂ ∆ ∇ ∈ ∉ ⊂ ⊃ ∪ ∩ ∀ ∃ ¬ ∧ ∨ ° ′ ″ ½ ¼ ¾ ⅓ ² ³ ‰'], ['Greek', 'α β γ δ ε ζ η θ λ μ π ρ σ τ φ χ ψ ω Γ Δ Θ Λ Π Σ Φ Ψ Ω'], ['Money and marks', '€ £ ¥ ¢ $ ₿ © ® ™ … – — « » „ “ ” ‘ ’']];
function symbolItems() {
  return SYMBOLS.map(([name, s]) => {
    const grid = el('div', { class: 'grid', style: { gridTemplateColumns: 'repeat(8, 1fr)' } });
    for (const ch of s.split(' ')) grid.append(button(ch, () => { closeMenu(); insertTextAtCaret(ch); }, '', { style: { fontSize: '18px', fontWeight: '400' } }));
    return { sub: name, items: () => [{ node: grid }] };
  });
}
// the menus' keys (when not writing)
function menuShortcut(e) {
  const mod = modKey(e);
  const k = e.key;
  if (k === '?' && !mod) { shortcutsDialog(); return true; }
  if (!mod) return false;
  const lk = k.toLowerCase();
  if (lk === 'a') { const v = slideView(curId); if (v) select(v.objs.map((o) => o.id)); return true; }
  if (lk === 'f') { findDialog(); return true; }
  if (lk === 'p' && !e.shiftKey) { if (typeof slidesIO !== 'undefined') slidesIO.exportPdf(); return true; }
  if (lk === "'") { prefs.grid = !prefs.grid; savePrefs(); requestRender(); return true; }
  if (k === '=' || k === '+') { setZoom(zoom * 1.25); return true; }
  if (k === '-') { setZoom(zoom / 1.25); return true; }
  if (k === '0') { setZoom(0, true); return true; }
  if (!canEdit()) return false;
  if (lk === 'm') { newSlide(nextLayout()); return true; }
  if (lk === 'd' && e.shiftKey) { duplicateSlides(); return true; }
  if (lk === 'd') { if (sel.size) duplicateSel(); else duplicateSlides(); return true; }
  if (lk === 'g') { if (e.shiftKey) ungroupSel(); else groupSel(); return true; }
  if (lk === 'l' && e.shiftKey) { const lk2 = selected().some((o) => o.lock); setProps({ lock: lk2 ? null : true }); return true; }
  if (k === ']' || k === '}') { reorder(e.shiftKey ? 'front' : 'forward'); return true; }
  if (k === '[' || k === '{') { reorder(e.shiftKey ? 'back' : 'backward'); return true; }
  if (lk === 'b' || lk === 'i' || lk === 'u' || lk === 'e' || lk === 'r' || lk === 'j' || (lk === 'l' && !e.shiftKey) || k === '>' || k === '<' || (lk === 'x' && e.shiftKey)) { if (textObjs().length) { textShortcut(e); return true; } }
  if (k === '\\') { clearFormatting(); return true; }
  if (e.altKey && lk === 'c') { copyLook(); return true; }
  if (e.altKey && lk === 'v') { pasteLook(); return true; }
  if (k === 'ArrowUp') { moveSlides(e.shiftKey ? -1e9 : -1); return true; }
  if (k === 'ArrowDown') { moveSlides(e.shiftKey ? 1e9 : 1); return true; }
  return false;
}

// ---- small actions -----------------------------------------------------------------------------
function duplicateSel() {
  const objs = selected();
  if (!objs.length || !canEdit()) return;
  const groups = new Map();
  addObjects(objs.map((o) => { const c = JSON.parse(JSON.stringify(o)); c.id = uid(); c.x += 16; c.y += 16; if (c.g) { if (!groups.has(c.g)) groups.set(c.g, uid()); c.g = groups.get(c.g); } return c; }));
}
let lookClip = null;
const LOOK_KEYS = ['fill', 'line', 'shadow', 'op', 'td', 'va', 'rad', 'fx'];
function copyLook() { const o = selected()[0]; if (!o) return; lookClip = {}; for (const k of LOOK_KEYS) if (o[k] != null) lookClip[k] = JSON.parse(JSON.stringify(o[k])); toast('Look copied: choose something and paste it'); }
function pasteLook() { if (!lookClip) return; setProps((o) => { const p = {}; for (const k of LOOK_KEYS) p[k] = o.type === 'line' && (k === 'fill' || k === 'td') ? undefined : lookClip[k] != null ? lookClip[k] : null; return p; }); }
function duplicateSlides() {
  if (!canEdit()) return;
  const ids = chosenSlides();
  const all = order();
  const last = Math.max(...ids.map((id) => all.indexOf(id)));
  let first = null;
  change(() => {
    ids.forEach((id, i) => {
      const p = slidePlain(id, true);
      p.pos = posAfter(last + i);
      const nid = uid();
      if (!first) first = nid;
      slidesMap.set(nid, makeSlide(p));
      orderCache = null;
    });
  });
  if (first) goSlide(first);
}
function moveSlides(d) {
  if (!canEdit()) return;
  const ids = chosenSlides();
  const all = order();
  const rest = all.filter((id) => !ids.includes(id));
  const firstIdx = all.indexOf(ids[0]);
  let at = d <= -1e8 ? 0 : d >= 1e8 ? rest.length : clamp(firstIdx + (d < 0 ? -1 : 1), 0, rest.length);
  const out = rest.slice(0, at).concat(ids, rest.slice(at));
  change(() => out.forEach((id, i) => { if (slideY(id).get('pos') !== i + 1) slideY(id).set('pos', i + 1); }));
  orderCache = null;
  slideListChanged(true);
}
function toggleHidden() {
  const ids = chosenSlides();
  const hide = !slideView(ids[0]).hidden;
  change(() => ids.forEach((id) => slideY(id).set('hidden', hide || null)));
}
function applyLayout(key) {
  if (!canEdit()) return;
  const ids = chosenSlides();
  change(() => {
    for (const sid of ids) {
      const s = slideY(sid);
      const om = s.get('objs');
      const v = slideView(sid);
      const fresh = layoutObjects(key);
      const phs = v.objs.filter((o) => o.ph);
      const used = new Set();
      // the old boxes keep their words and move to the new layout's places
      for (const n of fresh) {
        const old = phs.find((o) => !used.has(o.id) && (o.ph === n.ph || (n.ph === 'ctrTitle' && o.ph === 'title') || (n.ph === 'title' && o.ph === 'ctrTitle') || (n.ph === 'sub' && o.ph === 'body') || (n.ph === 'body' && o.ph === 'sub')));
        if (old) { used.add(old.id); const m = om.get(old.id); for (const k of ['x', 'y', 'w', 'h', 'va', 'td', 'fit']) m.set(k, n[k]); m.set('ph', n.ph); }
        else om.set(n.id, makeObj(n));
      }
      // left-over empty boxes go; ones with words stay
      for (const o of phs) if (!used.has(o.id) && deltaEmpty(o.text)) om.delete(o.id);
      s.set('layout', key);
    }
  });
}
function setTransition(patch, ids) {
  ids = ids || chosenSlides();
  change(() => ids.forEach((id) => { const s = slideY(id); const tr = Object.assign({ k: 'none', d: 0.6 }, s.get('tr') || {}, patch); s.set('tr', tr.k === 'none' ? null : tr); }));
}
function transitionToAll() { const v = slideView(curId); const tr = v && v.tr; change(() => order().forEach((id) => slideY(id).set('tr', tr ? Object.assign({}, tr) : null))); toast('Every slide has this transition now'); }
function setTheme(k) {
  change(() => { meta.set('theme', k); meta.delete('themeX'); });
  viewsChangedAll();
}
function toggleList() { prefs.list = !prefs.list; savePrefs(); applyPanes(); }
function togglePanel() { prefs.panel = !prefs.panel; savePrefs(); applyPanes(); }
function toggleNotes() { prefs.notes = !prefs.notes; savePrefs(); applyPanes(); }
function showPanel(tab) { prefs.panel = true; if (tab) prefs.panelTab = tab; savePrefs(); applyPanes(); refreshPanel(); }
function applyPanes() {
  $('slideList').classList.toggle('hiddenList', !prefs.list);
  $('panel').classList.toggle('closed', !prefs.panel);
  $('notesWrap').classList.toggle('closed', !prefs.notes);
  $('notesWrap').style.height = clamp(prefs.notesH || 130, 60, 500) + 'px';
  $('notesToggle').classList.toggle('on', !!prefs.notes);
  if (prefs.panel) refreshPanel();
  buildToolbar();
  setTimeout(() => { if (fitZoom) layoutStage(); else requestRender(); }, 0);
}
function pickFiles(accept, multiple) {
  return new Promise((resolve) => {
    const inp = $('filePick');
    inp.value = '';
    inp.accept = accept || '';
    inp.multiple = !!multiple;
    inp.onchange = () => resolve(inp.files && inp.files.length ? [...inp.files] : null);
    inp.oncancel = () => resolve(null);
    inp.click();
  });
}
async function pickPictures(placeholderId) {
  if (!canEdit()) return;
  const files = await pickFiles('image/*', !placeholderId);
  if (files) insertPictures(files, placeholderId || null);
}
async function picturesAsSlides(files) {
  for (const f of files) {
    const id = newSlide('blank');
    if (!id) return;
    await insertPictures([f]);
    const v = slideView(id);
    const o = v && v.objs[0];
    if (o) {
      const [W, H] = slideSize();
      const k = Math.min(W / o.w, H / o.h);
      setProps({ x: round2((W - o.w * k) / 2), y: round2((H - o.h * k) / 2), w: round2(o.w * k), h: round2(o.h * k) }, [o]);
    }
  }
}
async function replacePicture(id) {
  const files = await pickFiles('image/*');
  if (!files) return;
  try {
    const p = await preparePicture(files[0]);
    const hash = await storePicture(p.bytes, p.type);
    const o = objOf(id);
    if (!o) return;
    const h = round2(o.w * p.h / p.w);
    setProps({ src: hash, iw: p.w, ih: p.h, crop: null, h }, [o]);
  } catch (e) { toast(e.message); }
}
function resetPicture(id) {
  const o = objOf(id);
  if (!o || !o.iw) return;
  const [W, H] = slideSize();
  const k = Math.min(1, W * 0.8 / o.iw, H * 0.8 / o.ih);
  setProps({ w: round2(o.iw * k), h: round2(o.ih * k), crop: null, rot: null, flipH: null, flipV: null, fx: null }, [o]);
}
async function altTextDialog(id) {
  const o = objOf(id);
  if (!o) return;
  const t = await ask('Alt text', 'What the picture shows (for screen readers and exports)', o.alt || '', { max: 500 });
  if (t != null) setProps({ alt: t.trim() || null }, [o]);
}
async function exportPng(ids) {
  if (typeof slidesIO !== 'undefined') await slidesIO.ensureImages(ids.map((id) => slideView(id)).filter(Boolean));
  const env = renderEnv({ hints: false });
  const all = order();
  for (const id of ids) {
    const c = slideCanvas(slideView(id), Object.assign({}, env, { index: all.indexOf(id) }), Math.max(1920, env.W * 2));
    c.toBlob((b) => b && download(b, fileSafe(presTitle()) + ' - slide ' + (all.indexOf(id) + 1) + '.png'), 'image/png');
  }
}
function exportText(notes) {
  const lines = [];
  order().forEach((id, i) => {
    const v = slideView(id);
    const objs = v.objs.slice().sort((a, b) => (a.ph === 'title' || a.ph === 'ctrTitle' ? -1 : 0) - (b.ph === 'title' || b.ph === 'ctrTitle' ? -1 : 0) || a.y - b.y || a.x - b.x);
    lines.push('Slide ' + (i + 1) + (v.hidden ? ' (hidden)' : ''));
    if (notes) { const n = notesText(id); lines.push(n ? n.toString().trim() || '(no notes)' : '(no notes)'); }
    else for (const o of objs) { if (o.text && !deltaEmpty(o.text)) lines.push(deltaText(o.text).split('\n').map((l, k) => (k === 0 ? '' : '  ') + l).join('\n')); else if (o.rows) lines.push(o.rows.map((r) => r.cells.map((c) => deltaText(c.text)).join('\t')).join('\n')); }
    lines.push('');
  });
  download(new Blob([lines.join('\n')], { type: 'text/plain;charset=utf-8' }), fileSafe(presTitle()) + (notes ? ' - notes' : ' - outline') + '.txt');
}

// ---- start: the page's parts ---------------------------------------------------------------------
function presTitle() { return String(meta.get('title') || 'Untitled presentation'); }
function buildUI() {
  buildMenubar();
  buildToolbar();
  const ov = $('overlay');
  ov.addEventListener('pointerdown', onPointerDown);
  ov.addEventListener('pointermove', onPointerMove);
  ov.addEventListener('pointerup', onPointerUp);
  ov.addEventListener('pointercancel', (e) => { touches.delete(e.pointerId); if (touches.size < 2) pinch = null; if (drag && drag.id === e.pointerId) cancelDrag(); });
  ov.addEventListener('pointerleave', (e) => { if (e.pointerType === 'mouse' && prefs.pointers) aw.setLocalStateField('ptr', null); });
  ov.addEventListener('contextmenu', (e) => { e.preventDefault(); objectMenu(e); });
  // ctrl/⌘ + wheel or a trackpad pinch: zoom
  $('stage').addEventListener('wheel', (e) => { if (e.ctrlKey || e.metaKey) { e.preventDefault(); setZoom(zoom * Math.exp(-e.deltaY * 0.01)); } }, { passive: false });
  if (window.ResizeObserver) new ResizeObserver(() => { if (fitZoom) layoutStage(); }).observe($('stage'));
  // files dropped on the slide
  const stage = $('stage');
  stage.addEventListener('dragover', (e) => { if (canEdit() && e.dataTransfer && [...e.dataTransfer.types].includes('Files')) { e.preventDefault(); stage.classList.add('dropping'); } });
  stage.addEventListener('dragleave', () => stage.classList.remove('dropping'));
  stage.addEventListener('drop', (e) => {
    stage.classList.remove('dropping');
    if (!canEdit() || !e.dataTransfer || !e.dataTransfer.files.length) return;
    e.preventDefault();
    const files = [...e.dataTransfer.files];
    const office = files.find((f) => /\.(pptx|pdf)$/i.test(f.name));
    if (office && typeof slidesIO !== 'undefined') { slidesIO.importFile(office); return; }
    insertPictures(files);
  });
  // the title
  const ti = $('titleInput');
  ti.addEventListener('change', () => { const v = ti.value.trim().slice(0, 200); if (!canEdit()) return; if (v) change(() => meta.set('title', v)); else ti.value = presTitle(); });
  ti.addEventListener('keydown', (e) => { if (e.key === 'Enter') { e.preventDefault(); ti.blur(); } if (e.key === 'Escape') { ti.value = presTitle(); ti.blur(); } });
  if (isOwner()) { $('backBtn').hidden = false; $('backBtn').addEventListener('click', () => backToLibrary()); }
  document.addEventListener('visibilitychange', () => { if (document.visibilityState === 'hidden' && thumbSaveT) saveThumbNow(true); });
  $('presentBtn').addEventListener('click', (e) => { if (e.shiftKey) startShow(curId); else openMenu($('presentBtn'), presentItems().slice(0, 2).concat(['-'], presentItems().slice(3))); });
  $('presentBtn').replaceChildren(el('span', { text: '▶︎' }), el('span', { class: 'lbl', text: 'Present' }));
  $('shareBtn').addEventListener('click', () => shareDialog());
  // the bottom bar
  $('zoomIn').addEventListener('click', () => setZoom(zoom * 1.25));
  $('zoomOut').addEventListener('click', () => setZoom(zoom / 1.25));
  $('zoomLabel').addEventListener('click', () => setZoom(0, true));
  $('notesToggle').addEventListener('click', () => toggleNotes());
  // the notes: drag the top edge
  const grip = $('notesGrip');
  grip.addEventListener('pointerdown', (e) => {
    e.preventDefault();
    const y0 = e.clientY, h0 = $('notesWrap').offsetHeight;
    grip.setPointerCapture(e.pointerId);
    const mv = (ev) => { prefs.notesH = clamp(h0 - (ev.clientY - y0), 60, Math.max(80, window.innerHeight * 0.6)); $('notesWrap').style.height = prefs.notesH + 'px'; };
    const up = () => { grip.removeEventListener('pointermove', mv); grip.removeEventListener('pointerup', up); savePrefs(); if (fitZoom) layoutStage(); };
    grip.addEventListener('pointermove', mv);
    grip.addEventListener('pointerup', up);
  });
  // the slide list
  const list = $('slideList');
  list.addEventListener('focusin', () => { slideListFocus = true; });
  list.addEventListener('focusout', () => { slideListFocus = false; });
  list.addEventListener('pointerdown', () => { slideListFocus = true; list.focus({ preventScroll: true }); });
  $('stage').addEventListener('pointerdown', () => { slideListFocus = false; }, true);
  if (window.innerWidth < 900 && prefs.panelAuto !== false) prefs.panel = false;
  applyPanes();
  undoMgr.on('stack-item-added', () => buildToolbar());
  undoMgr.on('stack-item-popped', () => buildToolbar());
  peopleChanged();
}
function roleChanged() {
  const ed = canEdit();
  document.body.classList.toggle('viewer', !ed);
  $('viewOnly').hidden = ed;
  $('titleInput').readOnly = !ed;
  $('shareBtn').hidden = !isPresOwner();
  titleChanged();
  buildToolbar();
  bindNotes();
  slideListChanged(true);
  refreshPanel();
}
function titleChanged() {
  const t = presTitle();
  const ti = $('titleInput');
  if (ti && document.activeElement !== ti) ti.value = t;
  document.title = t + ' · Slides';
}

// ---- the slide list ----------------------------------------------------------------------------------
const chosen = new Set();         // slides chosen in the list (besides the current one)
let listAnchor = null;
function chosenSlides() {
  const ids = order();
  const out = ids.filter((id) => chosen.has(id) || id === curId);
  return out.length ? out : [curId];
}
let listBuilt = '';
function slideListChanged(force) {
  const list = $('slideList');
  if (!list) return;
  const ids = order();
  for (const id of [...chosen]) if (!slidesMap.has(id)) chosen.delete(id);
  const key = ids.join(',') + '|' + ids.map((id) => (slideView(id) || {}).hidden ? 1 : 0).join('') + '|' + canEdit();
  if (force || key !== listBuilt) {
    listBuilt = key;
    const [W, H] = slideSize();
    const kids = [];
    ids.forEach((id, i) => {
      const v = slideView(id);
      let item = list.querySelector('.thumb[data-id="' + id + '"]');
      if (!item) {
        item = el('div', { class: 'thumb', 'data-id': id, role: 'button', 'aria-label': 'Slide ' + (i + 1) },
          el('span', { class: 'num' }), el('div', { class: 'pic' }, el('canvas'), el('div', { class: 'who' }), el('div', { class: 'badges' })));
        wireThumb(item);
        thumbDirty.add(id);
      }
      item.querySelector('.num').textContent = String(i + 1);
      item.setAttribute('aria-label', 'Slide ' + (i + 1));
      item.classList.toggle('hiddenSlide', !!(v && v.hidden));
      const c = item.querySelector('canvas');
      c.style.aspectRatio = W + ' / ' + H;
      kids.push(item);
    });
    const add = canEdit() ? button('+ New slide', () => newSlide(nextLayout(), ids.length - 1), 'addSlide') : null;
    list.replaceChildren(...kids, ...(add ? [add] : []));
  }
  for (const item of list.querySelectorAll('.thumb')) {
    const id = item.dataset.id;
    item.classList.toggle('cur', id === curId);
    item.classList.toggle('chosen', chosen.has(id));
    const v = slideView(id);
    const b = item.querySelector('.badges');
    const marks = [];
    if (v && v.anims.length) marks.push('★');
    if (v && v.tr) marks.push('⇢');
    const nt = notesText(id);
    if (nt && nt.length > 1) marks.push('✎');
    b.textContent = marks.join(' ');
  }
  updateThumbPeople();
  $('slideCount').textContent = 'Slide ' + (ids.indexOf(curId) + 1) + ' of ' + ids.length;
  const cur = list.querySelector('.thumb.cur');
  if (cur && force) { const r = cur.getBoundingClientRect(), lr = list.getBoundingClientRect(); if (r.top < lr.top || r.bottom > lr.bottom) cur.scrollIntoView({ block: 'nearest' }); }
  scheduleThumbs();
}
function updateThumbPeople() {
  const list = $('slideList');
  const where = new Map();
  aw.getStates().forEach((st, cid) => { if (cid === doc.clientID || !st || !st.user || !st.slide) return; if (!where.has(st.slide)) where.set(st.slide, []); where.get(st.slide).push(st.user.color || '#888'); });
  for (const item of list.querySelectorAll('.thumb')) {
    const who = item.querySelector('.who');
    who.replaceChildren(...(where.get(item.dataset.id) || []).slice(0, 5).map((c) => el('span', { style: { background: c } })));
  }
}
function drawThumbs() {
  const list = $('slideList');
  if (!list) return;
  const ids = order();
  const env = renderEnv({ hints: false });
  const t0 = performance.now();
  for (const item of list.querySelectorAll('.thumb')) {
    const id = item.dataset.id;
    if (!thumbDirty.has(id)) continue;
    const c = item.querySelector('canvas');
    const w = Math.round((c.clientWidth || 160) * Math.min(2, window.devicePixelRatio || 1));
    slideCanvas(slideView(id), Object.assign({}, env, { index: ids.indexOf(id) }), w, c);
    thumbDirty.delete(id);
    if (performance.now() - t0 > 40) { scheduleThumbs(); break; }   // the rest a moment later
  }
  saveThumbSoon();
}
// the first slide's picture is the presentation's cover in the library
let thumbSaveT = 0, thumbSent = '';
function saveThumbSoon() {
  if (!isOwner() || !canEdit() || !net.synced) return;
  clearTimeout(thumbSaveT);
  thumbSaveT = setTimeout(() => saveThumbNow(), 4000);
}
// the library's picture of the presentation: its first slide, pictures and all
async function saveThumbNow(keepalive) {
  if (!isOwner() || !canEdit() || !net.synced) return;
  clearTimeout(thumbSaveT);
  const first = order()[0];
  if (!first) return;
  const v = slideView(first);
  if (typeof slidesIO !== 'undefined') { try { await slidesIO.ensureImages([v]); } catch (e) { /* drawn without */ } }
  const c = slideCanvas(slideView(first) || v, renderEnv({ hints: false, index: 0 }), 360);
  const b = await new Promise((res) => c.toBlob(res, 'image/jpeg', 0.8));
  if (!b) return;
  const sig = String(b.size) + ':' + first;
  if (sig === thumbSent) return;
  try { const r = await fetch(presApi('/thumb'), { method: 'PUT', headers: authHeaders(), body: b, keepalive: !!keepalive && b.size < 60000 }); if (r.ok) thumbSent = sig; } catch (e) { /* later */ }
}
async function backToLibrary() {
  await Promise.race([saveThumbNow(true), new Promise((r) => setTimeout(r, 1500))]);
  location.href = '/';
}
// the page strip of a design runs across; the slide list runs down
const listAcross = () => document.body.classList.contains('design');
const along = (e) => (listAcross() ? e.clientX : e.clientY);
function wireThumb(item) {
  const id = () => item.dataset.id;
  let press = null;
  item.addEventListener('pointerdown', (e) => {
    if (e.button > 0) return;
    const sid = id();
    press = { x: e.clientY, y0: along(e), x0: e.clientX, t: Date.now(), drag: false, pid: e.pointerId, touch: e.pointerType === 'touch' };
    if (e.shiftKey && listAnchor) {
      const ids = order();
      const a = ids.indexOf(listAnchor), b = ids.indexOf(sid);
      chosen.clear();
      for (let i = Math.min(a, b); i <= Math.max(a, b); i++) chosen.add(ids[i]);
    } else if (e.metaKey || e.ctrlKey) {
      if (chosen.has(sid)) chosen.delete(sid); else { chosen.add(sid); if (curId) chosen.add(curId); }
    } else if (!chosen.has(sid)) { chosen.clear(); listAnchor = sid; }
    goSlide(sid);
    slideListChanged();
    if (!press.touch) try { item.setPointerCapture(e.pointerId); } catch (err) { /* */ }
    press.long = setTimeout(() => { if (press && !press.drag && press.touch) { press.longDone = true; slideMenu(item); } }, 550);
  });
  item.addEventListener('pointermove', (e) => {
    if (!press || e.pointerId !== press.pid || !canEdit()) return;
    const dy = along(e) - press.y0;
    if (!press.drag) {
      if (Math.abs(dy) < 8 || (press.touch && Date.now() - press.t < 350)) { if (press.touch && Math.abs(dy) > 8) { clearTimeout(press.long); press = null; } return; }
      press.drag = true;
      clearTimeout(press.long);
      try { item.setPointerCapture(e.pointerId); } catch (err) { /* */ }
      for (const sid of chosenSlides()) { const it = $('slideList').querySelector('.thumb[data-id="' + sid + '"]'); if (it) it.classList.add('dragging'); }
    }
    e.preventDefault();
    showDropLine(along(e));
    const lr = $('slideList').getBoundingClientRect();
    if (listAcross()) { if (e.clientX < lr.left + 30) $('slideList').scrollLeft -= 12; else if (e.clientX > lr.right - 30) $('slideList').scrollLeft += 12; }
    else if (e.clientY < lr.top + 30) $('slideList').scrollTop -= 12; else if (e.clientY > lr.bottom - 30) $('slideList').scrollTop += 12;
  });
  const end = (e) => {
    if (!press || e.pointerId !== press.pid) return;
    clearTimeout(press.long);
    const p = press;
    press = null;
    for (const it of $('slideList').querySelectorAll('.dragging')) it.classList.remove('dragging');
    const line = $('slideList').querySelector('.dropLine');
    if (p.drag && line && e.type === 'pointerup') {
      const before = line.dataset.before;
      line.remove();
      dropSlidesBefore(before || null);
    } else if (line) line.remove();
  };
  item.addEventListener('pointerup', end);
  item.addEventListener('pointercancel', end);
  item.addEventListener('contextmenu', (e) => { e.preventDefault(); if (!chosen.has(id()) && id() !== curId) { chosen.clear(); goSlide(id()); } slideMenu(item, e); });
  item.addEventListener('dblclick', () => { if (canEdit()) { const v = slideView(id()); const t = v && v.objs.find((o) => o.ph === 'title' || o.ph === 'ctrTitle'); if (t) startTextEdit(t.id, { at: 'end' }); } });
}
function showDropLine(y) {
  const list = $('slideList');
  let line = list.querySelector('.dropLine');
  if (!line) line = el('div', { class: 'dropLine' });
  const items = [...list.querySelectorAll('.thumb')];
  let before = null;
  for (const it of items) { const r = it.getBoundingClientRect(); if (listAcross() ? y < r.left + r.width / 2 : y < r.top + r.height / 2) { before = it; break; } }
  line.dataset.before = before ? before.dataset.id : '';
  if (before) list.insertBefore(line, before); else { const add = list.querySelector('.addSlide'); list.insertBefore(line, add || null); }
}
function dropSlidesBefore(beforeId) {
  const ids = chosenSlides();
  if (beforeId && ids.includes(beforeId)) return;
  const all = order();
  const rest = all.filter((id) => !ids.includes(id));
  const at = beforeId ? rest.indexOf(beforeId) : rest.length;
  const out = rest.slice(0, at).concat(ids, rest.slice(at));
  if (out.join() === all.join()) return;
  change(() => out.forEach((id, i) => { if (slideY(id).get('pos') !== i + 1) slideY(id).set('pos', i + 1); }));
  orderCache = null;
  slideListChanged(true);
}
function slideMenu(item, e) {
  const ed = canEdit();
  const v = slideView(item.dataset.id);
  const items = [
    ['New slide', () => newSlide(nextLayout()), K('Mod+M'), !ed],
    { sub: 'New slide with a layout', disabled: !ed, items: () => layoutItems((k) => newSlide(k)) },
    ['Duplicate', () => duplicateSlides(), K('Shift+Mod+D'), !ed],
    ['Delete', () => deleteSlides(), '⌫', !ed || order().length < 2, null, 'danger'],
    '-',
    ['Copy', () => { copySlides(null); toast('Copied'); }, K('Mod+C')],
    ['Cut', () => { copySlides(null); deleteSlides(); }, K('Mod+X'), !ed],
    ['Paste after this', () => pasteClip(clipRead(null)), K('Mod+V'), !ed],
    '-',
    [v && v.hidden ? 'Show the slide' : 'Hide the slide', () => toggleHidden(), '', !ed],
    { sub: 'Layout', disabled: !ed, items: () => layoutItems((k) => applyLayout(k)) },
    { sub: 'Transition', disabled: !ed, items: () => TRANSITIONS.map(([k, n]) => [n, () => setTransition({ k }), '', false, ((v && v.tr && v.tr.k) || 'none') === k]) },
    '-',
    ['Move up', () => moveSlides(-1), '', !ed], ['Move down', () => moveSlides(1), '', !ed],
    '-',
    ['Present from here', () => startShow(item.dataset.id)],
    ['Save as a picture', () => exportPng([item.dataset.id])],
  ];
  if (e) openMenu(null, items, { x: e.clientX, y: e.clientY }); else openMenu(item, items);
}
function objectMenu(e) {
  const [x, y] = toSlide(e);
  const hit = hitTop(x, y);
  if (hit && !sel.has(hit.id)) select([hit.id]);
  const objs = selected();
  const ed = canEdit();
  const one = objs.length === 1 ? objs[0] : null;
  const items = objs.length ? [
    ['Cut', () => copySelection(null, true), K('Mod+X'), !ed], ['Copy', () => { copySelection(null); toast('Copied'); }, K('Mod+C')], ['Paste', () => pasteClip(clipRead(null)), K('Mod+V'), !ed],
    ['Duplicate', () => duplicateSel(), K('Mod+D'), !ed], ['Delete', () => deleteSelection(), '⌫', !ed, null, 'danger'],
    '-',
    one && one.type === 'shape' ? ['Edit the text', () => startTextEdit(one.id, { at: 'end' }), '↵', !ed] : null,
    one && one.type === 'image' ? ['Crop…', () => cropDialog(one.id), '', !ed] : null,
    one && one.type === 'image' ? ['Replace the picture…', () => replacePicture(one.id), '', !ed] : null,
    one && one.type === 'chart' ? ['Edit the numbers…', () => chartDialog(one.id), '', !ed] : null,
    one && one.type === 'table' ? { sub: 'Table', disabled: !ed, items: () => tableItems(one.id, 0, 0) } : null,
    one && one.ph === 'pic' ? ['Add a picture…', () => pickPictures(one.id), '', !ed] : null,
    ...arrangeItems().filter((it) => it !== '-' || true).slice(0, 5),
    '-',
    ['Animate…', () => showPanel('animate'), '', !ed],
    ['Format…', () => showPanel('format')],
    ['Copy the look', () => copyLook()], ['Paste the look', () => pasteLook(), '', !ed || !lookClip],
  ] : [
    ['Paste', () => pasteClip(clipRead(null)), K('Mod+V'), !ed],
    ['Select all', () => { const v = slideView(curId); if (v) select(v.objs.map((o) => o.id)); }, K('Mod+A')],
    '-',
    { sub: 'Layout', disabled: !ed, items: () => layoutItems((k) => applyLayout(k)) },
    ['Background…', () => showPanel('slide'), '', !ed],
    ['Grid', () => { prefs.grid = !prefs.grid; savePrefs(); requestRender(); }, '', false, prefs.grid],
    '-',
    ['New slide', () => newSlide(nextLayout()), K('Mod+M'), !ed],
  ];
  openMenu(null, items, { x: e.clientX, y: e.clientY });
}

// ---- who is here -----------------------------------------------------------------------------------
function people() {
  const out = [];
  aw.getStates().forEach((st, cid) => {
    if (!st || !st.user) return;
    out.push({ cid, me: cid === doc.clientID, name: String(st.user.name || 'Someone').slice(0, 40), color: st.user.color || '#888', role: st.user.role || '', slide: st.slide, presenting: !!st.present });
  });
  out.sort((a, b) => (b.me - a.me) || (a.name < b.name ? -1 : 1));
  return out;
}
const initials = (n) => (String(n).trim().split(/\s+/).map((w) => w[0]).join('').slice(0, 2) || '?').toUpperCase();
let peopleT = 0;
function peopleChanged() {
  clearTimeout(peopleT);
  peopleT = setTimeout(() => {
    const box = $('people');
    if (!box) return;
    const ps = people();
    const shown = ps.slice(0, 6);
    box.replaceChildren(...shown.map((p) => {
      const b = button(initials(p.name), () => personMenu(p, b), 'avatar' + (p.me ? ' me' : '') + (following === p.cid ? ' following' : '') + (p.presenting ? ' presenting' : ''),
        { title: p.name + (p.me ? ' (you)' : '') + (p.role === 'view' ? ' · looking' : '') + (p.presenting ? ' · presenting' : ''), style: { background: p.color } });
      return b;
    }), ...(ps.length > 6 ? [button('+' + (ps.length - 6), (e) => openMenu(e.currentTarget, ps.slice(6).map((p) => [p.name, () => startFollow(p.cid)])), 'avatar more')] : []));
    updateThumbPeople();
  }, 50);
}
function personMenu(p, anchor) {
  if (p.me) { openMenu(anchor, [{ head: p.name + ' (you)' }, ['Change your name or colour…', () => askName(true)]]); return; }
  const n = order().indexOf(p.slide);
  openMenu(anchor, [
    { head: p.name + (p.role === 'view' ? ' · looking' : p.role === 'owner' ? ' · owner' : '') },
    ['Go to where they are' + (n >= 0 ? ' (slide ' + (n + 1) + ')' : ''), () => p.slide && goSlide(p.slide), '', n < 0],
    [following === p.cid ? 'Stop following' : 'Follow them', () => (following === p.cid ? stopFollow() : startFollow(p.cid))],
  ]);
}
function accountName() {
  return new Promise((resolve) => {
    const input = el('input', { type: 'text', value: PRES.me.name || '', maxlength: 40, placeholder: 'Your name' });
    const cols = el('div', { class: 'iconRow' });
    let color = PRES.me.color;
    const draw = () => cols.replaceChildren(...PEOPLE_COLORS.map((c) => button('', () => { color = c; draw(); }, 'colorBtn' + (c === color ? ' on' : ''), { style: { background: c, outline: c === color ? '2px solid var(--fg)' : '' }, 'aria-label': c })));
    draw();
    const ok = async () => {
      try {
        const r = await fetch('/api/me', { method: 'PATCH', headers: Object.assign({ 'Content-Type': 'application/json' }, keyHeaders()), body: JSON.stringify({ name: input.value.trim(), color }) });
        if (!r.ok) throw new Error(await r.text());
        PRES.me = await r.json();
        try { localStorage.setItem('pinotes.account', JSON.stringify(PRES.me)); } catch (e) { /* */ }
        aw.setLocalStateField('user', { name: PRES.me.name, color: PRES.me.color });
        peopleChanged();
      } catch (e) { toast('That didn’t work: ' + e.message, 5000); }
      resolve();
    };
    modal({ title: 'Your name', body: [el('p', { class: 'hint', text: 'It’s your Pi Notes name: everyone sees it next to what you do, in every presentation.' }), el('label', {}, 'Name', input), el('div', { class: 'lab hint', text: 'Your colour' }), cols],
      enter: ok, buttons: [['Cancel', null], ['OK', ok, 'primary']], onclose: () => resolve() });
  });
}
function askName(force) {
  // with a key: the account's own name and colour (kept on the Pi; everyone sees the change)
  if (PRES.key && PRES.me) return force ? accountName() : Promise.resolve();
  return new Promise((resolve) => {
    if (!force && prefs.name) { resolve(); return; }
    const input = el('input', { type: 'text', value: prefs.name || '', maxlength: 40, placeholder: 'Your name' });
    const cols = el('div', { class: 'iconRow' });
    let color = prefs.color;
    const draw = () => cols.replaceChildren(...PEOPLE_COLORS.map((c) => button('', () => { color = c; draw(); }, 'colorBtn' + (c === color ? ' on' : ''), { style: { background: c, outline: c === color ? '2px solid var(--fg)' : '' }, 'aria-label': c })));
    draw();
    const ok = () => {
      prefs.name = input.value.trim().slice(0, 40) || (isOwner() ? 'Owner' : 'Guest');
      prefs.color = color;
      savePrefs();
      aw.setLocalStateField('user', { name: prefs.name, color: prefs.color });
      peopleChanged();
      resolve();
    };
    modal({ title: force ? 'Your name' : 'Who are you?', sticky: !force, body: [el('p', { class: 'hint', text: 'Others working on this presentation see your name next to what you’re doing.' }), el('label', {}, 'Name', input), el('div', { class: 'lab hint', text: 'Your colour' }), cols],
      enter: ok, buttons: force ? [['Cancel', null], ['OK', ok, 'primary']] : [['OK', ok, 'primary']], onclose: () => resolve() });
  });
}

// ---- the side panel ------------------------------------------------------------------------------
let panelT = 0;
function refreshPanelSoon() { clearTimeout(panelT); panelT = setTimeout(refreshPanel, 120); }
function refreshPanel() {
  const p = $('panel');
  if (!p || !prefs.panel) return;
  // a field being typed in keeps its place
  const act = document.activeElement;
  if (act && p.contains(act) && (act.tagName === 'INPUT' || act.tagName === 'TEXTAREA') && act.type !== 'range' && act.type !== 'checkbox') return;
  const scroll = p.scrollTop;
  const tabs = el('div', { class: 'tabs', role: 'tablist' });
  for (const [k, n] of [['format', 'Format'], ['arrange', 'Arrange'], ['animate', 'Animate'], ['slide', 'Slide']]) {
    tabs.append(button(n, () => { prefs.panelTab = k; savePrefs(); refreshPanel(); }, prefs.panelTab === k ? 'on' : '', { role: 'tab', 'aria-selected': String(prefs.panelTab === k) }));
  }
  const body = el('div');
  try {
    if (prefs.panelTab === 'arrange') arrangePanel(body);
    else if (prefs.panelTab === 'animate') animatePanel(body);
    else if (prefs.panelTab === 'slide') slidePanel(body);
    else formatPanel(body);
  } catch (e) { body.append(el('p', { class: 'hint', text: 'Something went wrong: ' + e.message })); console.error(e); }
  p.replaceChildren(tabs, body);
  p.scrollTop = scroll;
}
const sec = (title, ...kids) => el('div', { class: 'sec' }, el('h3', {}, title), ...kids);
const row = (label, ...kids) => el('div', { class: 'row' }, label ? el('span', { class: 'lab', text: label }) : null, ...kids);
function seg(options, value, onPick) {
  return el('div', { class: 'seg' }, options.map(([v, label, title]) => button(label, () => onPick(v), v === value ? 'on' : '', { title: title || label })));
}
function slider(min, max, step, value, onInput, fmt) {
  const val = el('span', { class: 'val', text: fmt ? fmt(value) : String(value) });
  const r = el('input', { type: 'range', min, max, step, value });
  let started = false;
  r.addEventListener('input', () => { if (!started) { undoMgr.stopCapturing(); started = true; } val.textContent = fmt ? fmt(+r.value) : r.value; onInput(+r.value); });
  r.addEventListener('change', () => { started = false; undoMgr.stopCapturing(); });
  return [r, val];
}
function num(value, onSet, opts) {
  const i = el('input', { type: 'number', value: Math.round(value * 100) / 100, step: (opts && opts.step) || 1, min: opts && opts.min, max: opts && opts.max });
  i.addEventListener('change', () => { const v = parseFloat(i.value); if (isFinite(v)) onSet(v); });
  i.addEventListener('keydown', (e) => { if (e.key === 'Enter') { e.preventDefault(); i.blur(); } });
  return i;
}
function checkbox(label, value, onSet) {
  const c = el('input', { type: 'checkbox', checked: !!value });
  c.addEventListener('change', () => onSet(c.checked));
  return el('label', { class: 'check' }, c, label);
}
function fillEditor(fill, onSet, opts) {
  opts = opts || {};
  const f = fill || { t: 'none' };
  const out = [row('', seg([['none', 'None'], ['solid', 'Colour'], ['grad', 'Gradient']].concat(opts.picture ? [['img', 'Picture']] : []), f.t || 'solid', (t) => {
    if (t === 'none') onSet({ t: 'none' });
    else if (t === 'solid') onSet({ t: 'solid', c: f.c || f.c1 || '@a1' });
    else if (t === 'grad') onSet({ t: 'grad', c1: f.c || f.c1 || '@a1', c2: f.c2 || '@a1-50', a: 90 });
    else pickFiles('image/*').then(async (files) => { if (!files) return; try { const p = await preparePicture(files[0]); const h = await storePicture(p.bytes, p.type); onSet({ t: 'img', src: h, fit: 'cover' }); } catch (e) { toast(e.message); } });
  }))];
  if (f.t === 'solid' || !f.t) {
    out.push(row('Colour', colorButton(f.c, (c) => onSet(Object.assign({}, f, { t: 'solid', c: c || '#ffffff' })))));
    out.push(row('See-through', ...slider(0, 100, 5, Math.round((1 - (f.op != null ? f.op : 1)) * 100), (v) => onSet(Object.assign({}, f, { t: 'solid', op: v ? 1 - v / 100 : undefined })), (v) => v + '%')));
  } else if (f.t === 'grad') {
    out.push(row('From', colorButton(f.c1, (c) => onSet(Object.assign({}, f, { c1: c || '#ffffff' }))), el('span', { class: 'lab', text: 'to', style: { minWidth: '0' } }), colorButton(f.c2, (c) => onSet(Object.assign({}, f, { c2: c || '#000000' })))));
    out.push(row('Kind', seg([['linear', 'Straight'], ['radial', 'Round']], f.kind || 'linear', (k) => onSet(Object.assign({}, f, { kind: k === 'linear' ? undefined : k })))));
    if (f.kind !== 'radial') out.push(row('Angle', ...slider(0, 360, 15, f.a != null ? f.a : 90, (v) => onSet(Object.assign({}, f, { a: v })), (v) => v + '°')));
  } else if (f.t === 'img') {
    out.push(row('Fit', seg([['cover', 'Fill'], ['contain', 'Fit'], ['stretch', 'Stretch'], ['tile', 'Tile']], f.fit || 'cover', (fit) => onSet(Object.assign({}, f, { fit })))));
    if (opts.fade) out.push(row('Fade', ...slider(0, 90, 5, Math.round((1 - (f.op != null ? f.op : 1)) * 100), (v) => onSet(Object.assign({}, f, { op: v ? 1 - v / 100 : undefined })), (v) => v + '%')));
  }
  return out;
}
function lineEditor(line, onSet, isLine) {
  const l = line && !line.none ? line : null;
  const out = [];
  if (!isLine) out.push(row('', seg([['none', 'None'], ['solid', 'Line']], l ? 'solid' : 'none', (t) => onSet(t === 'none' ? { none: true } : Object.assign({ c: '@text', w: 1 }, line && !line.none ? line : {})))));
  if (l || isLine) {
    const L = l || { c: '@text', w: 1 };
    out.push(row('Colour', colorButton(L.c || '@text', (c) => onSet(Object.assign({}, L, { c: c || '@text' })))));
    out.push(row('Width', ...slider(0.25, 24, 0.25, L.w != null ? L.w : 1, (w) => onSet(Object.assign({}, L, { w })), (v) => v + ' pt')));
    const ds = el('select', {}, [['solid', 'Solid'], ['dash', 'Dashes'], ['dot', 'Dots'], ['dashdot', 'Dash dot'], ['longdash', 'Long dashes']].map(([v, n]) => el('option', { value: v, selected: (L.dash || 'solid') === v }, n)));
    ds.addEventListener('change', () => onSet(Object.assign({}, L, { dash: ds.value === 'solid' ? undefined : ds.value })));
    out.push(row('Dashes', ds));
    if (isLine) {
      const heads = [['none', 'None'], ['triangle', 'Arrow'], ['stealth', 'Sharp arrow'], ['arrow', 'Open arrow'], ['oval', 'Dot'], ['diamond', 'Diamond']];
      const hs = (k) => { const s = el('select', {}, heads.map(([v, n]) => el('option', { value: v, selected: (L[k] || 'none') === v }, n))); s.addEventListener('change', () => onSet(Object.assign({}, L, { [k]: s.value === 'none' ? undefined : s.value }))); return s; };
      out.push(row('Start', hs('head')), row('End', hs('tail')));
      out.push(row('Arrow size', seg([['s', 'S'], ['m', 'M'], ['l', 'L']], L.hs || 'm', (hs2) => onSet(Object.assign({}, L, { hs: hs2 === 'm' ? undefined : hs2 })))));
    } else {
      out.push(row('Corners', seg([['miter', 'Sharp'], ['round', 'Round']], L.join || 'round', (j) => onSet(Object.assign({}, L, { join: j === 'round' ? undefined : j })))));
    }
  }
  return out;
}
// a text effect: shadow, neon, outline… (o.tfx: { k, c, amt })
function textFxEditor(shapes) {
  const fx = shapes[0].tfx || {};
  const k = fx.k || 'none';
  const set = (p) => setProps((o) => { const n = Object.assign({}, o.tfx || {}, p); return { tfx: n.k && n.k !== 'none' ? n : null }; }, shapes);
  const grid = el('div', { class: 'fxGrid' });
  for (const [key, name] of TEXT_FX) {
    const c = el('canvas', { width: 120, height: 60 });
    const ctx = c.getContext('2d');
    ctx.scale(2, 2);
    const o = { id: 'p', type: 'shape', shape: 'rect', tb: true, x: 0, y: 0, w: 60, h: 30, text: [{ insert: 'Ag\n' }], td: { s: 20, b: true, c: key === 'hollow' || key === 'splice' ? '#1b2230' : '#2747b8', al: 'center' }, va: 'middle', tfx: key === 'none' ? null : { k: key } };
    try { drawObject(ctx, o, { th: theme(), px: 2 }); } catch (e) { /* */ }
    grid.append(button([c, el('span', { text: name })], () => set({ k: key }), k === key ? 'on' : ''));
  }
  const out = [grid];
  if (k !== 'none') {
    if (k !== 'lift' && k !== 'glitch') out.push(row('Colour', colorButton(fx.c || null, (c) => set({ c: c || undefined }), { none: true })));
    if (k === 'gradient') out.push(row('To', colorButton(fx.c2 || '@a2', (c) => set({ c2: c || undefined }))));
    if (k !== 'highlight' && k !== 'gradient') out.push(row('Strength', ...slider(0.2, 3, 0.1, fx.amt != null ? fx.amt : 1, (amt) => set({ amt }), (v) => Math.round(v * 100) + '%')));
  }
  return out;
}
function shadowEditor(objs) {
  const s = objs[0].shadow;
  const out = [checkbox('Shadow', !!s, (on) => setProps({ shadow: on ? { b: 10, x: 3, y: 5, a: 0.3 } : null }, objs))];
  if (s) {
    const S = typeof s === 'object' ? s : {};
    const upd = (p) => setProps({ shadow: Object.assign({}, S, p) }, objs);
    out.push(row('Colour', colorButton(S.c || '#000000', (c) => upd({ c: c || '#000000' }))));
    out.push(row('Softness', ...slider(0, 40, 1, S.b != null ? S.b : 8, (b) => upd({ b }))));
    out.push(row('Across', ...slider(-30, 30, 1, S.x != null ? S.x : 3, (x) => upd({ x }))));
    out.push(row('Down', ...slider(-30, 30, 1, S.y != null ? S.y : 4, (y) => upd({ y }))));
    out.push(row('Strength', ...slider(0, 100, 5, Math.round((S.a != null ? S.a : 0.35) * 100), (a) => upd({ a: a / 100 }), (v) => v + '%')));
  }
  return out;
}
function formatPanel(body) {
  const objs = selected();
  if (!canEdit()) { body.append(sec('Looking only', el('p', { class: 'hint', text: 'This link lets you look, present and follow, not change the slides.' }))); return; }
  if (!objs.length) {
    body.append(sec('Nothing chosen', el('p', { class: 'hint', text: 'Tap something on the slide to change how it looks, or change the whole slide here:' }),
      el('div', { class: 'iconRow' }, button('Background', () => showPanel('slide')), button('Theme', () => themeDialog()), button('Layout', (e) => openMenu(e.currentTarget, layoutItems((k) => applyLayout(k)))))));
    return;
  }
  const one = objs.length === 1 ? objs[0] : null;
  const shapes = objs.filter((o) => o.type === 'shape');
  const lines = objs.filter((o) => o.type === 'line');
  if (one && one.lock) body.append(sec('Locked', el('p', { class: 'hint', text: 'It can’t be moved or changed until it’s unlocked.' }), button('Unlock', () => setProps({ lock: null }))));
  if (shapes.length) {
    const s0 = shapes[0];
    body.append(sec('Fill', ...fillEditor(s0.fill, (fill) => setProps({ fill }, shapes), { picture: true })));
    body.append(sec('Outline', ...lineEditor(s0.line, (line) => setProps({ line }, shapes))));
    if (one && one.type === 'shape') {
      const def = shapeDef(one.shape);
      const extra = [];
      extra.push(row('Shape', button(shapeIcon(one.shape, 26, 20), (e) => shapeMenu(e.currentTarget, (k) => setProps({ shape: k }, shapes)), 'flat'), el('span', { class: 'hint', text: shapeName(one.shape || 'rect') })));
      if (def.adj === 'rad') extra.push(row('Roundness', ...slider(0, 50, 1, Math.round((one.rad != null ? one.rad : 0.1667) * 100), (v) => setProps({ rad: v / 100 }, shapes), (v) => v + '%')));
      body.append(sec('Shape', ...extra));
    }
  }
  if (lines.length) body.append(sec('Line', ...lineEditor(lines[0].line, (line) => setProps({ line }, lines), true),
    row('Kind', seg([['straight', 'Straight'], ['elbow', 'Elbow'], ['curve', 'Curve']], lines[0].conn || 'straight', (conn) => setProps({ conn }, lines)))));
  if (shapes.length || (one && one.type === 'table')) {
    const L = currentLook() || {};
    const t = [];
    t.push(row('Font', (() => { const s = el('select', {}, el('option', { value: '@head' }, 'Theme heading'), el('option', { value: '@body' }, 'Theme body'), FONT_LIST.map(([n]) => el('option', { value: n, selected: L.f === n }, n))); s.addEventListener('change', () => applyText('font', s.value)); return s; })()));
    t.push(row('Size', num(L.s || 20, (v) => applyText('size', clamp(v, 1, 999)), { min: 1, max: 999 }), button('A+', () => stepSize(1), 'flat'), button('A−', () => stepSize(-1), 'flat')));
    t.push(row('Colour', colorButton(L.c, (c) => applyText('color', c || '@text'))));
    if (shapes.length) {
      const s0 = shapes[0];
      t.push(row('In the box', seg([['top', 'Top'], ['middle', 'Middle'], ['bottom', 'Bottom']], s0.va || (s0.tb ? 'top' : 'middle'), (va) => setProps({ va }, shapes))));
      t.push(row('Too much text', seg([['', 'Spill'], ['shrink', 'Shrink'], ['grow', 'Grow box']], s0.fit || '', (fit) => setProps({ fit: fit || null }, shapes))));
      t.push(row('Capitals', seg([['', 'As typed'], ['uppercase', 'ABC'], ['lowercase', 'abc'], ['capitalize', 'Abc']], (s0.td && s0.td.caps) || '', (v) => setTextLook({ caps: v || null }, shapes))));
      const ins = insetOf(s0);
      t.push(row('Margins', ...slider(0, 60, 1, ins[0], (v) => setProps({ ins: [v, Math.max(0, v / 2), v, Math.max(0, v / 2)] }, shapes), (v) => v + ' pt')));
      t.push(row('Line spacing', ...slider(0.8, 3, 0.05, L.lh || 1.2, (v) => setTextLook({ lh: v }, shapes), (v) => v.toFixed(2))));
    }
    body.append(sec('Text', ...t));
    if (shapes.length) body.append(sec('Text effect', ...textFxEditor(shapes)));
  }
  const pics = objs.filter((o) => o.type === 'image');
  if (pics.length) {
    const p0 = pics[0];
    const fx = p0.fx || {};
    const upd = (k, v) => setProps((o) => ({ fx: Object.assign({}, o.fx || {}, { [k]: v || undefined }) }), pics);
    body.append(sec('Picture',
      el('div', { class: 'iconRow' }, button('Crop…', () => cropDialog(p0.id), '', { disabled: !one }), button('Replace…', () => replacePicture(p0.id), '', { disabled: !one }), button('Reset size', () => resetPicture(p0.id)), button('Alt text…', () => altTextDialog(p0.id), '', { disabled: !one })),
      row('Brightness', ...slider(-60, 60, 5, Math.round((fx.bright || 0) * 100), (v) => upd('bright', v / 100))),
      row('Contrast', ...slider(-60, 100, 5, Math.round((fx.contrast || 0) * 100), (v) => upd('contrast', v / 100))),
      row('Colour', ...slider(0, 200, 5, Math.round((fx.sat != null ? fx.sat : 1) * 100), (v) => upd('sat', v === 100 ? 0 : Math.max(0.001, v / 100)), (v) => v + '%')),
      row('Blur', ...slider(0, 20, 1, fx.blur || 0, (v) => upd('blur', v))),
      el('div', { class: 'iconRow' }, button('Black and white', () => upd('gray', fx.gray ? 0 : 1), fx.gray ? 'on' : ''), button('Sepia', () => upd('sepia', fx.sepia ? 0 : 1), fx.sepia ? 'on' : ''), button('Negative', () => upd('invert', fx.invert ? 0 : 1), fx.invert ? 'on' : ''), button('No effects', () => setProps({ fx: null }, pics))),
      row('Cut to', button(shapeIcon(p0.mask || 'rect', 26, 20), (e) => shapeMenu(e.currentTarget, (k) => setProps({ mask: k === 'rect' ? null : k }, pics)), 'flat'), button('No shape', () => setProps({ mask: null }, pics), 'flat')),
      row('Round corners', ...slider(0, 50, 1, Math.round((p0.rad || 0) * 100), (v) => setProps({ rad: v ? v / 100 : null }, pics), (v) => v + '%'))));
    body.append(sec('Border', ...lineEditor(p0.line, (line) => setProps({ line }, pics))));
  }
  const tables = objs.filter((o) => o.type === 'table');
  if (one && one.type === 'table') {
    const ts = one.ts || {};
    const upd = (p) => setProps({ ts: Object.assign({}, ts, p) }, [one]);
    body.append(sec('Table',
      checkbox('Header row', ts.head !== false, (v) => upd({ head: v ? undefined : false })), checkbox('Banded rows', ts.band !== false, (v) => upd({ band: v ? undefined : false })),
      checkbox('First column bold', !!ts.first, (v) => upd({ first: v || undefined })), checkbox('Total row bold', !!ts.last, (v) => upd({ last: v || undefined })),
      row('Colour', colorButton(ts.c || '@a1', (c) => upd({ c: c || undefined }))),
      row('Lines', colorButton(ts.bc || '@bg', (c) => upd({ bc: c || undefined })), ...slider(0, 6, 0.5, ts.bw != null ? ts.bw : 1, (bw) => upd({ bw }), (v) => v + ' pt')),
      row('Text size', num(ts.fs || 16, (v) => upd({ fs: clamp(v, 6, 200) }), { min: 6, max: 200 })),
      el('div', { class: 'iconRow' }, ...tableItems(one.id, editing && editing.kind === 'cell' ? editing.cell[0] : 0, editing && editing.kind === 'cell' ? editing.cell[1] : 0).filter((x) => Array.isArray(x)).map(([n, fn]) => button(n, fn)))));
  }
  void tables;
  const charts = objs.filter((o) => o.type === 'chart');
  if (one && one.type === 'chart') {
    const ch = one.chart || {};
    const upd = (p) => setProps({ chart: Object.assign({}, ch, p) }, [one]);
    const kind = el('select', {}, CHART_KINDS.map(([k, n]) => el('option', { value: k, selected: (ch.kind || 'column') === k }, n)));
    kind.addEventListener('change', () => upd({ kind: kind.value }));
    const title = el('input', { type: 'text', value: ch.title || '', placeholder: 'No title', maxlength: 200 });
    title.addEventListener('change', () => upd({ title: title.value.trim() || undefined }));
    const k0 = ch.kind || 'column';
    const axes = !['pie', 'doughnut', 'polar', 'funnel', 'radar', 'progress', 'gauge'].includes(k0);
    const lineish = ['line', 'area', 'step', 'scatter', 'combo'].includes(k0);
    const fmt = ch.fmt || {};
    const updFmt = (p) => upd({ fmt: Object.assign({}, fmt, p) });
    const txt = (val, ph, fn, w) => { const i = el('input', { type: 'text', value: val || '', placeholder: ph, maxlength: 200, style: w ? { width: w } : {} }); i.addEventListener('change', () => fn(i.value.trim() || undefined)); return i; };
    const pal = el('select', {}, CHART_PALETTE_NAMES.map(([k, n]) => el('option', { value: k, selected: (ch.palette || '') === k }, n)));
    pal.addEventListener('change', () => upd({ palette: pal.value || undefined }));
    const parts = [button('Edit the numbers…', () => chartDialog(one.id), 'primary'), row('Kind', kind), row('Title', title), row('Colours', pal),
      row('Key', seg([['bottom', 'Below'], ['right', 'Right'], ['top', 'Above'], ['left', 'Left'], ['none', 'None']], ch.legend || (['pie', 'doughnut', 'polar', 'funnel'].includes(k0) ? 'right' : 'bottom'), (legend) => upd({ legend }))),
      checkbox('Show the numbers', k0 === 'pie' || k0 === 'doughnut' || k0 === 'polar' || k0 === 'funnel' || k0 === 'waterfall' ? ch.values !== false : !!ch.values, (v) => upd({ values: v })),
      row('Text size', ...slider(8, 40, 1, ch.fs || 12, (fs) => upd({ fs }))),
      row('Text colour', colorButton(ch.tc || '@text', (c) => upd({ tc: c || undefined })))];
    if (k0 === 'pie' || k0 === 'doughnut') parts.push(checkbox('As percentages', !!ch.pct, (v) => upd({ pct: v || undefined })));
    if (k0 === 'doughnut' || k0 === 'progress') parts.push(row('Hole', ...slider(10, 90, 1, Math.round((ch.hole != null ? ch.hole : k0 === 'progress' ? 0.78 : 0.55) * 100), (v) => upd({ hole: v / 100 }), (v) => v + '%')));
    if (k0 === 'doughnut') parts.push(row('In the middle', txt(ch.center, 'Nothing', (v) => upd({ center: v }))));
    if (k0 === 'progress' || k0 === 'gauge') parts.push(row('Out of', num(ch.max || 100, (v) => upd({ max: Math.max(0.0001, v) }), { min: 0 })));
    if (axes) {
      parts.push(checkbox('Lines across', ch.grid !== false, (v) => upd({ grid: v ? undefined : false })), checkbox('Numbers along the side', ch.axes !== false, (v) => upd({ axes: v ? undefined : false })));
      if (['column', 'bar', 'area'].includes(k0)) parts.push(row('Stacked', seg([['', 'No'], ['1', 'Stacked'], ['percent', '100%']], ch.stacked === 'percent' ? 'percent' : ch.stacked ? '1' : '', (v) => upd({ stacked: v === 'percent' ? 'percent' : v ? true : undefined }))));
      if (['column', 'bar', 'combo', 'waterfall', 'funnel'].includes(k0)) parts.push(checkbox('Round corners', !!ch.rounded, (v) => upd({ rounded: v || undefined })));
      if (['column', 'bar', 'combo'].includes(k0)) parts.push(row('Gap', ...slider(0, 80, 5, Math.round((ch.gap != null ? ch.gap : 0.2) * 100), (v) => upd({ gap: v / 100 }), (v) => v + '%')));
      if (lineish) parts.push(checkbox('Smooth lines', !!ch.smooth, (v) => upd({ smooth: v || undefined })), checkbox('Dots on the line', ch.markers !== false, (v) => upd({ markers: v ? undefined : false })), row('Line width', ...slider(1, 10, 0.5, ch.lw || 2.5, (lw) => upd({ lw }))));
      parts.push(row('Across title', txt(ch.xTitle, 'None', (v) => upd({ xTitle: v }))), row('Up title', txt(ch.yTitle, 'None', (v) => upd({ yTitle: v }))));
    }
    parts.push(row('Numbers', txt(fmt.pre, 'Before ($)', (v) => updFmt({ pre: v }), '70px'), txt(fmt.suf, 'After (%)', (v) => updFmt({ suf: v }), '70px')),
      row('Decimals', seg([['', 'Auto'], ['0', '0'], ['1', '1'], ['2', '2']], fmt.dp != null ? String(fmt.dp) : '', (v) => updFmt({ dp: v === '' ? undefined : +v }))),
      checkbox('Thousands with commas', !!fmt.sep, (v) => updFmt({ sep: v || undefined })),
      row('Background', ...fillEditor(one.fill, (fill) => setProps({ fill }, [one])).slice(0, 2)));
    body.append(sec('Chart', ...parts));
  }
  void charts;
  const inks = objs.filter((o) => o.type === 'ink');
  if (inks.length) {
    const s0 = (inks[0].ink && inks[0].ink.s && inks[0].ink.s[0]) || {};
    const recolor = (c) => setProps((o) => ({ ink: Object.assign({}, o.ink, { s: (o.ink.s || []).map((s) => Object.assign({}, s, { c })) }) }), inks);
    const rewidth = (w) => setProps((o) => ({ ink: Object.assign({}, o.ink, { s: (o.ink.s || []).map((s) => Object.assign({}, s, { w })) }) }), inks);
    body.append(sec('Pen drawing', row('Colour', colorButton(s0.c || '#000000', (c) => c && recolor(c))), row('Width', ...slider(0.5, 40, 0.5, s0.w || 3, rewidth, (v) => v + ' pt'))));
  }
  if (objs.some((o) => o.type !== 'line')) body.append(sec('Shadow', ...shadowEditor(objs)));
  body.append(sec('See-through', row('', ...slider(0, 100, 5, Math.round((1 - (objs[0].op != null ? objs[0].op : 1)) * 100), (v) => setProps({ op: v ? 1 - v / 100 : null }), (v) => v + '%'))));
  if (one && (one.type === 'shape' || one.type === 'image')) {
    const link = el('input', { type: 'text', value: one.href || '', placeholder: 'https://… or slide number', maxlength: 500 });
    link.addEventListener('change', () => { const v = link.value.trim(); if (v && !/^(https?:\/\/|mailto:|#?\d+$)/i.test(v)) { toast('A web address (https://…) or a slide number'); return; } setProps({ href: v || null }, [one]); });
    body.append(sec('When clicked while presenting', link, el('p', { class: 'hint', text: 'A web address opens it; a slide number jumps there.' })));
  }
}
function arrangePanel(body) {
  const objs = selected();
  if (!objs.length) { body.append(sec('Arrange', el('p', { class: 'hint', text: 'Choose something on the slide to move, size, turn or line it up.' }))); return; }
  const ed = canEdit() && !objs.some((o) => o.lock);
  const f = frameOf(objs);
  const one = objs.length === 1 ? objs[0] : null;
  const setFrame = (p) => {
    const nf = Object.assign({}, f, p);
    if (one && one.type === 'line') { setProps({ x: nf.x, y: nf.y, w: one.w < 0 ? -nf.w : nf.w, h: one.h < 0 ? -nf.h : nf.h }, [one]); return; }
    const sx = nf.w / (f.w || 1), sy = nf.h / (f.h || 1);
    setProps((o) => ({ x: round2(nf.x + (o.x - f.x) * sx), y: round2(nf.y + (o.y - f.y) * sy), w: round2(o.w * sx), h: round2(o.h * sy) }), objs);
  };
  const keepRatio = !!prefs.keepRatio;
  const grid = el('div', { class: 'xyGrid' },
    'X', num(f.x, (v) => setFrame({ x: v })), 'Y', num(f.y, (v) => setFrame({ y: v })),
    'W', num(f.w, (v) => setFrame(keepRatio ? { w: v, h: f.h * v / (f.w || 1) } : { w: v }), { min: 1 }), 'H', num(f.h, (v) => setFrame(keepRatio ? { h: v, w: f.w * v / (f.h || 1) } : { h: v }), { min: 1 }));
  body.append(sec('Size and place (points)', grid, checkbox('Keep the shape (lock the ratio)', keepRatio, (v) => { prefs.keepRatio = v; savePrefs(); })));
  if (one && one.type !== 'line') body.append(sec('Turn', row('Angle', num(one.rot || 0, (v) => setProps({ rot: ((v % 360) + 360) % 360 || null }, [one])), el('span', { text: '°' })),
    el('div', { class: 'iconRow' }, button('↻ 90°', () => rotateBy(90)), button('↺ 90°', () => rotateBy(-90)), button('Flip ↔', () => flipSel('h')), button('Flip ↕', () => flipSel('v')))));
  body.append(sec('Line up', el('div', { class: 'iconRow' }, ...[['left', '⇤ Left'], ['center', '↔ Centre'], ['right', 'Right ⇥'], ['top', '⤒ Top'], ['middle', '↕ Middle'], ['bottom', 'Bottom ⤓']].map(([k, n]) => button(n, () => alignSel(k), '', { disabled: !ed }))),
    el('p', { class: 'hint', text: objs.length === 1 ? 'One thing lines up with the slide.' : 'Several things line up with each other.' }),
    el('div', { class: 'iconRow' }, button('Centre on the slide', () => centerOnSlide(), '', { disabled: !ed }), button('Spread across', () => distribute('h'), '', { disabled: !ed || objs.length < 3 }), button('Spread down', () => distribute('v'), '', { disabled: !ed || objs.length < 3 }))));
  body.append(sec('Order', el('div', { class: 'iconRow' }, button('To the front', () => reorder('front')), button('Forward', () => reorder('forward')), button('Backward', () => reorder('backward')), button('To the back', () => reorder('back')))));
  body.append(sec('Group and lock', el('div', { class: 'iconRow' }, button('Group', () => groupSel(), '', { disabled: objs.length < 2 }), button('Ungroup', () => ungroupSel(), '', { disabled: !objs.some((o) => o.g) }),
    button(objs.some((o) => o.lock) ? 'Unlock' : 'Lock', () => setProps({ lock: objs.some((o) => o.lock) ? null : true })))));
  // everything on the slide, top first: choose, hide, lock
  const v = slideView(curId);
  const list = el('div', { class: 'animList' });
  for (const o of v.objs.slice().reverse()) {
    const name = o.name || (o.ph ? ({ title: 'Title', ctrTitle: 'Title', sub: 'Subtitle', body: 'Text', pic: 'Picture box' }[o.ph]) : o.tb ? 'Text box' : o.type === 'shape' ? shapeName(o.shape || 'rect') : { image: 'Picture', line: 'Line', ink: 'Drawing', table: 'Table', chart: 'Chart' }[o.type] || o.type);
    const txt = o.text ? deltaText(o.text).slice(0, 30) : '';
    list.append(el('div', { class: 'anim' + (sel.has(o.id) ? ' cur' : '') }, el('div', { class: 'head', onclick: (e) => select([o.id], e.shiftKey || e.metaKey) },
      el('span', { text: name + (txt ? ': ' + txt : ''), style: { flex: '1', overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' } }),
      button(o.hidden ? '◌' : '●', (e) => { e.stopPropagation(); setProps({ hidden: o.hidden ? null : true }, [o]); }, 'icon small', { title: o.hidden ? 'Show' : 'Hide (stays on the slide, unseen)' }),
      button(o.lock ? '🔒︎' : '🔓︎', (e) => { e.stopPropagation(); setProps({ lock: o.lock ? null : true }, [o]); }, 'icon small', { title: o.lock ? 'Unlock' : 'Lock' }))));
  }
  body.append(sec('On this slide', list));
}
function animatePanel(body) {
  const v = slideView(curId);
  if (!v) return;
  const objs = selected();
  const ed = canEdit();
  const anims = v.anims;
  const add = (kind) => (e) => openMenu(e.currentTarget, EFFECTS[kind].map(([fx, n]) => [n, () => addAnim(objs, kind, fx)]));
  body.append(sec('Add an effect', objs.length ? el('div', { class: 'iconRow' },
    button('+ Entrance', add('in'), '', { disabled: !ed }), button('+ Emphasis', add('em'), '', { disabled: !ed }), button('+ Exit', add('out'), '', { disabled: !ed }), button('+ Loop', add('loop'), '', { disabled: !ed, title: 'Goes on and on while the slide shows' })) : el('p', { class: 'hint', text: 'Choose something on the slide, then add how it comes in, stands out or leaves.' }),
  el('div', { class: 'iconRow', style: { marginTop: '6px' } }, button('▶ Preview', () => previewAnims(), '', { disabled: !anims.length }), button('Present this slide', () => startShow(curId)))));
  const list = el('div', { class: 'animList' });
  const steps = animSteps(anims, new Set(v.objs.map((o) => o.id)));
  const stepOf = new Map();
  steps.forEach((s, i) => s.items.forEach((it) => stepOf.set(it.a.id, s.auto ? 0 : i + (steps[0] && steps[0].auto ? 0 : 1))));
  anims.forEach((a, i) => {
    const o = v.objs.find((x) => x.id === a.obj);
    if (!o) return;
    const name = (EFFECTS[a.kind] || []).find(([k]) => k === a.fx);
    const objName = o.text && !deltaEmpty(o.text) ? deltaText(o.text).slice(0, 24) : o.ph ? 'Placeholder' : o.type === 'shape' ? shapeName(o.shape || 'rect') : o.type;
    const open = prefs.openAnim === a.id;
    const card = el('div', { class: 'anim' + (sel.has(a.obj) ? ' cur' : '') });
    card.append(el('div', { class: 'head', onclick: () => { prefs.openAnim = open ? null : a.id; select([a.obj]); refreshPanel(); } },
      el('span', { class: 'n', text: a.trig === 'click' || !a.trig ? String(stepOf.get(a.id) || '') : '' }), el('span', { class: 'kind ' + a.kind }),
      el('span', { text: (name ? name[1] : a.fx) + ' · ' + objName, style: { flex: '1', overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' } }),
      button('↑', (e) => { e.stopPropagation(); moveAnim(i, -1); }, 'icon small', { disabled: !ed || i === 0, title: 'Earlier' }),
      button('↓', (e) => { e.stopPropagation(); moveAnim(i, 1); }, 'icon small', { disabled: !ed || i === anims.length - 1, title: 'Later' }),
      button('×', (e) => { e.stopPropagation(); removeAnim(a.id); }, 'icon small', { disabled: !ed, title: 'Remove' })));
    if (open && ed) {
      const upd = (p) => updateAnim(a.id, p);
      const fxSel = el('select', {}, EFFECTS[a.kind].map(([k, n]) => el('option', { value: k, selected: a.fx === k }, n)));
      fxSel.addEventListener('change', () => upd({ fx: fxSel.value }));
      card.append(row('Effect', fxSel));
      if (a.kind !== 'loop') card.append(row('Starts', seg([['click', 'On click'], ['with', 'With previous'], ['after', 'After previous']], a.trig || 'click', (trig) => upd({ trig }))));
      if (a.kind === 'loop') {
        card.append(row('Each round', ...slider(0.2, 6, 0.1, a.dur || 1.2, (dur) => upd({ dur }), (x) => x.toFixed(1) + ' s')));
        card.append(row('Strength', ...slider(0.2, 3, 0.1, a.amt != null ? a.amt : 1, (amt) => upd({ amt }), (x) => Math.round(x * 100) + '%')));
        list.append(card);
        return;
      }
      if (/fly|wipe|float|split|pan|drift|skate/.test(a.fx) || (a.kind === 'em' && a.fx === 'spin')) {
        const dirs = /pan|drift|skate/.test(a.fx) ? [['left', 'From left'], ['right', 'From right'], ['top', 'From above'], ['bottom', 'From below']] : a.fx === 'split' ? [['v', 'Across'], ['h', 'Up-down']] : a.fx === 'float' ? [['up', 'Up'], ['down', 'Down']] : a.fx === 'spin' ? [['cw', 'Clockwise'], ['ccw', 'Back']] : a.fx === 'wipe' ? [['left', 'From left'], ['right', 'From right'], ['up', 'From below'], ['down', 'From above']] : [['bottom', 'Below'], ['left', 'Left'], ['right', 'Right'], ['top', 'Above']];
        card.append(row('Direction', seg(dirs, a.dir || dirs[0][0], (dir) => upd({ dir }))));
      }
      card.append(row('Takes', ...slider(0.1, 5, 0.1, a.dur || 0.5, (dur) => upd({ dur }), (x) => x.toFixed(1) + ' s')));
      card.append(row('Wait first', ...slider(0, 10, 0.1, a.delay || 0, (delay) => upd({ delay: delay || undefined }), (x) => x.toFixed(1) + ' s')));
    }
    list.append(card);
  });
  body.append(sec('On this slide (' + anims.length + ')', anims.length ? list : el('p', { class: 'hint', text: 'No effects yet.' })));
}
function addAnim(objs, kind, fx) {
  change(() => {
    const an = slideY(curId).get('anims');
    an.push(objs.map((o, i) => ({ id: uid(), obj: o.id, kind, fx, trig: kind === 'loop' ? undefined : i === 0 ? 'click' : 'with', dur: kind === 'loop' ? 1.2 : fx === 'appear' || fx === 'disappear' ? 0 : fx === 'typewriter' ? 1.5 : 0.5, dir: fx === 'fly' ? 'bottom' : undefined })).map((a) => { if (a.trig === undefined) delete a.trig; if (a.dir === undefined) delete a.dir; return a; }));
  });
  const v = slideView(curId);
  prefs.openAnim = v.anims[v.anims.length - 1] && v.anims[v.anims.length - 1].id;
  refreshPanel();
}
function animIndex(id) { const an = slideY(curId).get('anims'); for (let i = 0; i < an.length; i++) if (an.get(i).id === id) return i; return -1; }
function updateAnim(id, patch) {
  change(() => { const an = slideY(curId).get('anims'); const i = animIndex(id); if (i < 0) return; const a = Object.assign({}, an.get(i), patch); for (const k of Object.keys(a)) if (a[k] === undefined) delete a[k]; an.delete(i, 1); an.insert(i, [a]); });
}
function removeAnim(id) { change(() => { const an = slideY(curId).get('anims'); const i = animIndex(id); if (i >= 0) an.delete(i, 1); }); }
function moveAnim(i, d) {
  change(() => { const an = slideY(curId).get('anims'); const j = i + d; if (j < 0 || j >= an.length) return; const a = an.get(i); an.delete(i, 1); an.insert(j, [a]); });
}
// play the slide's effects on the slide itself
let previewRaf = 0;
function previewAnims() {
  cancelAnimationFrame(previewRaf);
  const v = slideView(curId);
  const steps = animSteps(v.anims, new Set(v.objs.map((o) => o.id)));
  if (!steps.length) return;
  const [W, H] = slideSize();
  let i = 0, t0 = performance.now();
  const c = $('slideCanvas');
  const tick = (now) => {
    const t = (now - t0) / 1000;
    const st = animState(steps, v.objs, i, i, t, W, H);
    const ctx = c.getContext('2d');
    ctx.setTransform(1, 0, 0, 1, 0, 0); ctx.clearRect(0, 0, c.width, c.height);
    const k = zoom * dpr; ctx.setTransform(k, 0, 0, k, 0, 0);
    drawSlide(ctx, v, renderEnv({ anim: st, index: order().indexOf(curId), px: k }));
    if (t > steps[i].len + 0.4) { i++; t0 = now; if (i >= steps.length) { requestRender(); return; } }
    previewRaf = requestAnimationFrame(tick);
  };
  previewRaf = requestAnimationFrame(tick);
}
function slidePanel(body) {
  const v = slideView(curId);
  if (!v) return;
  const ed = canEdit();
  if (!ed) { body.append(sec('Slide ' + (order().indexOf(curId) + 1), el('p', { class: 'hint', text: 'Looking only.' }))); return; }
  const grid = el('div', { class: 'layoutGrid' });
  for (const [k, L] of Object.entries(LAYOUTS)) grid.append(button([layoutPicture(k, 80), el('span', { text: L.name })], () => applyLayout(k), v.layout === k ? 'on' : ''));
  body.append(sec('Layout', grid));
  const th = theme();
  const setBg = (bg) => change(() => chosenSlides().forEach((id) => slideY(id).set('bg', bg)));
  body.append(sec('Background', ...fillEditor(v.bg || th.bg, (bg) => setBg(bg && bg.t === 'none' ? { t: 'solid', c: '#ffffff' } : bg), { picture: true, fade: true }),
    el('div', { class: 'iconRow' }, button('Theme’s own', () => setBg(null), v.bg ? '' : 'on'), button('Use on every slide', () => { const bg = v.bg; change(() => order().forEach((id) => slideY(id).set('bg', bg ? JSON.parse(JSON.stringify(bg)) : null))); toast('Every slide has this background'); })),
    checkbox('The theme’s shapes', !v.noDecor, (on) => change(() => chosenSlides().forEach((id) => slideY(id).set('noDecor', on ? null : true))))));
  const tr = v.tr || { k: 'none' };
  const trSel = el('select', {}, TRANSITIONS.map(([k, n]) => el('option', { value: k, selected: tr.k === k }, n)));
  trSel.addEventListener('change', () => setTransition({ k: trSel.value }));
  const trBits = [row('Effect', trSel)];
  if (tr.k && tr.k !== 'none') {
    if (/push|wipe|cover|uncover|slide/.test(tr.k)) trBits.push(row('From', seg([['left', 'Right'], ['right', 'Left'], ['up', 'Below'], ['down', 'Above']], tr.dir || 'left', (dir) => setTransition({ dir }))));
    trBits.push(row('Takes', ...slider(0.2, 3, 0.1, tr.d || 0.6, (d) => setTransition({ d }), (x) => x.toFixed(1) + ' s')));
  }
  trBits.push(row('Move on', seg([['0', 'On click'], ['3', '3 s'], ['5', '5 s'], ['10', '10 s']], String(v.adv || 0), (s) => change(() => chosenSlides().forEach((id) => slideY(id).set('adv', +s || null))))));
  trBits.push(el('div', { class: 'iconRow' }, button('Use on every slide', () => transitionToAll()), button('▶ Try it', () => startShow(curId, { tryTransition: true }))));
  body.append(sec('Transition', ...trBits));
  const tgrid = el('div', { class: 'themeGrid' });
  const cur = meta.get('theme') || 'paper';
  for (const [k, t] of Object.entries(THEMES)) {
    const c = slideCanvas({ bg: null, layout: 'title', objs: layoutObjects('title').map((o, i) => Object.assign(o, { text: [{ insert: i ? 'Subtitle\n' : t.name + '\n' }] })) }, { th: t, W: 960, H: 540, img: imgFor, count: 1 }, 120);
    tgrid.append(button([c, el('span', { text: t.name })], () => setTheme(k), cur === k ? 'on' : ''));
  }
  body.append(sec('Theme', tgrid, button('Colours and fonts…', () => themeDialog())));
  body.append(sec('This slide', checkbox('Hidden (skipped when presenting)', v.hidden, () => toggleHidden())));
}

// ---- the presentation itself (the owner) -------------------------------------------------------------
async function api(path, opts) {
  const r = await fetch(path, Object.assign({}, opts, { headers: Object.assign({ 'Content-Type': 'application/json' }, authHeaders(), (opts && opts.headers) || {}) }));
  if (!r.ok) throw new Error((await r.text().catch(() => '')) || 'The Pi said no (' + r.status + ')');
  const t = r.headers.get('Content-Type') || '';
  return t.includes('json') ? r.json() : r;
}
async function newPresentation() {
  const t = await ask('New presentation', 'Title', 'Untitled presentation');
  if (t == null) return;
  try { const p = await api('/api/pres', { method: 'POST', headers: keyHeaders(), body: JSON.stringify({ title: t.trim() || 'Untitled presentation' }) }); location.href = '/slides.html#' + p.id; location.reload(); } catch (e) { toast(e.message, 5000); }
}
// a copy of it as it is now, in this person's own library (from a link too, with their key)
async function copyPresentation() {
  try {
    await flushUploads();
    const mine = isPresOwner();
    const p = await api('/api/pres', { method: 'POST', headers: keyHeaders(), body: JSON.stringify(Object.assign({ title: (mine ? 'Copy of ' : '') + presTitle(), copy: PRES.pid }, PRES.token ? { token: PRES.token } : {})) });
    toast(mine ? 'Copied: opening the copy…' : 'Saved as yours: opening your copy…');
    setTimeout(() => { location.href = (PAGE_KIND === 'design' ? '/design#' : '/slides.html#') + p.id; location.reload(); }, 600);
  } catch (e) { toast(e.message, 5000); }
}
async function renamePresentation() {
  const t = await ask('Rename', 'Title', presTitle());
  if (t == null || !t.trim()) return;
  change(() => meta.set('title', t.trim().slice(0, 200)));
}
async function deletePresentation() {
  if (!await confirmBox('Delete “' + presTitle() + '”?', 'It goes to the Pi Notes bin (it can be brought back from there), and its share links stop working.', 'Delete', true)) return;
  try { await api(presApi(''), { method: 'DELETE' }); location.href = '/'; } catch (e) { toast(e.message, 5000); }
}
async function keepVersion() {
  try { await api(presApi('/versions'), { method: 'POST' }); toast('Kept: it’s in the version history'); } catch (e) { toast(e.message, 5000); }
}
function linkOf(token) { return location.origin + '/s/' + token; }
async function shareDialog() {
  if (!isPresOwner()) { aboutSharing(); return; }
  let st, mem = null;
  try { st = await api(presApi('/share')); } catch (e) { toast(e.message, 5000); return; }
  try { mem = await api(presApi('/members')); } catch (e) { mem = null; }
  const body = el('div');
  const setMember = async (uid, role) => { try { mem = await api(presApi('/members'), { method: 'PUT', body: JSON.stringify({ set: { [uid]: role } }) }); draw(); } catch (e) { toast(e.message, 5000); } };
  const peopleCard = () => {
    const card = el('div', { class: 'card' }, el('h3', { text: 'People' }), el('p', { class: 'hint', text: 'People with their own Pi Notes key find it in their library. Everyone in it sees who is there and what they change, live.' }));
    const av = (u) => el('span', { class: 'pAvatar', style: { background: u.color }, text: (u.name || '?').trim().slice(0, 1).toUpperCase() });
    card.append(el('div', { class: 'memberRow' }, av(mem.owner), el('span', { class: 'grow', text: mem.owner.name }), el('span', { class: 'hint', text: 'owner' })));
    for (const m of mem.members) {
      const s = el('select', {}, el('option', { value: 'edit', text: 'Can edit' }), el('option', { value: 'view', text: 'Can look' }));
      s.value = m.role;
      s.addEventListener('change', () => setMember(m.id, s.value));
      card.append(el('div', { class: 'memberRow' }, av(m), el('span', { class: 'grow', text: m.name }), s, button('×', () => setMember(m.id, null), 'icon small', { 'aria-label': 'Take ' + m.name + ' out' })));
    }
    const inIt = new Set([mem.owner.id, ...mem.members.map((m) => m.id)]);
    const rest = mem.people.filter((x) => !inIt.has(x.id));
    if (rest.length) {
      const who = el('select', {}, ...rest.map((x) => el('option', { value: x.id, text: x.name })));
      const role = el('select', {}, el('option', { value: 'edit', text: 'Can edit' }), el('option', { value: 'view', text: 'Can look' }));
      card.append(el('div', { class: 'memberRow add' }, who, role, button('Add', () => setMember(who.value, role.value), 'primary')));
    } else if (mem.people.length <= 1) card.append(el('p', { class: 'hint', text: 'Nobody else has a key yet: the main key adds people in Pi Notes › Settings › People.' }));
    return card;
  };
  const draw = () => {
    body.replaceChildren(el('p', { class: 'hint', text: 'Anyone with a link opens only this presentation: never your notebooks or your other presentations. No key or account needed. Everyone sees the same slides change as they’re edited.' }));
    if (mem) body.prepend(peopleCard());
    for (const [kind, title, what] of [['edit', 'Can edit', 'They can change everything in this presentation and present it.'], ['view', 'Can look', 'They see it change live, can present it and follow others, but can’t change it.']]) {
      const tok = st[kind];
      const card = el('div', { class: 'card' }, el('h3', { text: title }), el('p', { class: 'hint', text: what }));
      if (tok) {
        const inp = el('input', { type: 'text', value: linkOf(tok), readonly: true });
        inp.addEventListener('focus', () => inp.select());
        card.append(el('div', { class: 'linkRow' }, inp, button('Copy', async () => { try { await navigator.clipboard.writeText(inp.value); toast('Link copied'); } catch (e) { inp.select(); document.execCommand('copy'); toast('Link copied'); } }, 'primary')));
        const shareBtn = navigator.share ? button('Send…', () => navigator.share({ title: presTitle(), url: inp.value }).catch(() => {})) : null;
        card.append(el('div', { class: 'iconRow', style: { marginTop: '8px' } }, shareBtn,
          button('New link', async () => { if (!await confirmBox('Make a new link?', 'The old link stops working at once; people using it are shown the door.', 'New link')) return; st = await api(presApi('/share'), { method: 'POST', body: JSON.stringify({ kind, action: 'new' }) }); draw(); }),
          button('Turn off', async () => { st = await api(presApi('/share'), { method: 'POST', body: JSON.stringify({ kind, action: 'off' }) }); draw(); }, 'danger')));
      } else card.append(button('Make a link', async () => { try { st = await api(presApi('/share'), { method: 'POST', body: JSON.stringify({ kind, action: 'new' }) }); draw(); } catch (e) { toast(e.message); } }, 'primary'));
      body.append(card);
    }
  };
  draw();
  modal({ title: 'Share “' + presTitle() + '”', body: [body], buttons: [['Done', null, 'primary']] });
}
function aboutSharing() {
  modal({ title: 'Working together', body: [
    el('p', { text: 'Everyone with this presentation open sees the same slides, and every change shows up for the others straight away.' }),
    el('p', { text: 'The coloured circles at the top are who’s here; tap one to go where they are or to follow them. While someone presents, you can follow along.' }),
    el('p', { text: isPresOwner() ? 'Share adds people by name and gives links: one to edit, one to look. A link opens only this presentation.' : canCreateHere() ? 'Only its owner shares it. You can keep a copy of it as it is now: File › Save a copy as mine.' : 'Only its owner shares it.' }),
  ], buttons: [['OK', null, 'primary']] });
}
function aboutDialog() {
  modal({ title: 'Slides', body: [el('p', { text: 'Part of Pi Notes, on your Raspberry Pi. Presentations are kept on the Pi (and a copy on each device that opens them, for working offline).' }),
    el('p', { class: 'hint', text: 'Uses Yjs, y-protocols, y-indexeddb, Quill, y-quill and quill-cursors (MIT/BSD).' })], buttons: [['OK', null, 'primary']] });
}
function shortcutsDialog() {
  const keys = [
    ['F5', 'Present from the start'], ['Shift+F5', 'Present from this slide'], [K('Mod+M'), 'New slide'], [K('Shift+Mod+D'), 'Duplicate the slide'],
    [K('Mod+Z') + ' / ' + K('Shift+Mod+Z'), 'Undo / redo'], [K('Mod+C') + ' ' + K('Mod+X') + ' ' + K('Mod+V'), 'Copy, cut, paste'], [K('Mod+D'), 'Duplicate'],
    [K('Mod+G') + ' / ' + K('Shift+Mod+G'), 'Group / ungroup'], [K('Mod+]') + ' ' + K('Mod+['), 'Forward / backward'], [K('Shift+Mod+L'), 'Lock'],
    ['Arrows', 'Nudge (Shift: 10 pt, Alt: half a point)'], ['Tab', 'Next thing on the slide'], ['Enter', 'Write in the chosen box'], ['Esc', 'Stop writing / choose nothing'],
    ['V T S O L A', 'Select, text, shape, oval, line, arrow'], ['P H E', 'Pen, highlighter, eraser'],
    [K('Mod+B') + ' ' + K('Mod+I') + ' ' + K('Mod+U'), 'Bold, italic, underline'], [K('Shift+Mod+>') + ' ' + K('Shift+Mod+<'), 'Bigger / smaller text'], [K('Mod+K'), 'Link'],
    [K('Mod+E') + ' ' + K('Mod+L') + ' ' + K('Mod+R'), 'Centre, left, right'], [K('Alt+Mod+C') + ' / ' + K('Alt+Mod+V'), 'Copy / paste the look'],
    [K('Mod+F'), 'Find and replace'], [K("Mod+'"), 'Grid'], [K('Mod++') + ' ' + K('Mod+-') + ' ' + K('Mod+0'), 'Zoom in, out, fit'],
    ['Shift while dragging', 'Straight lines, squares, keep the shape'], ['Alt while dragging', 'Drag a copy / size from the middle'],
    ['While presenting', '→ Space: next · ← back · B/W black/white · L laser · P pen · E erase marks · G all slides · T presenter view · number+Enter: go to · Esc: end'],
  ];
  modal({ title: 'Keyboard shortcuts', wide: true, body: [el('div', { class: 'keys' }, keys.flatMap(([k, d]) => [el('kbd', { text: k }), el('span', { text: d })]))], buttons: [['OK', null, 'primary']] });
}

// ---- versions -----------------------------------------------------------------------------------------
function plainOfSlide(s, id) {
  const objs = [];
  const om = s.get('objs');
  if (om) om.forEach((o, oid) => { if (o instanceof Y.Map) objs.push(objView(o, oid)); });
  const notes = s.get('notes');
  const anims = s.get('anims');
  const p = { id };
  s.forEach((v, k) => { if (!(v instanceof Y.AbstractType)) p[k] = v; });
  return Object.assign(p, { objs, notes: notes instanceof Y.Text ? notes.toDelta() : [], anims: anims instanceof Y.Array ? anims.toArray() : [] });
}
async function versionsDialog() {
  let list;
  try { list = (await api(presApi('/versions'))).versions; } catch (e) { toast(e.message, 5000); return; }
  const peek = el('div', { class: 'versionPeek' }, el('p', { class: 'hint', text: list.length ? 'Choose a version to look at it.' : 'No versions yet: the Pi keeps one every 20 minutes while the presentation changes.' }));
  const vl = el('div', { class: 'versionList' });
  let chosenDoc = null, chosenT = 0;
  const restoreBtn = button('Bring this version back', async () => {
    if (!chosenDoc) return false;
    if (!await confirmBox('Bring back the version from ' + new Date(chosenT).toLocaleString() + '?', 'The presentation becomes what it was then, for everyone. What it is now is kept as a version first, so this can be undone.', 'Bring it back')) return false;
    try { await api(presApi('/versions'), { method: 'POST' }); } catch (e) { toast(e.message); return false; }
    const om = chosenDoc.getMap('meta'), sm = chosenDoc.getMap('slides');
    change(() => {
      for (const id of [...slidesMap.keys()]) slidesMap.delete(id);
      sm.forEach((s, id) => { if (s instanceof Y.Map) slidesMap.set(id, makeSlide(plainOfSlide(s, id))); });
      for (const k of ['theme', 'themeX', 'size', 'footer', 'title']) { const v = om.get(k); if (v != null) meta.set(k, JSON.parse(JSON.stringify(v))); else meta.delete(k); }
    });
    orderCache = null;
    viewsChangedAll();
    afterLoad();
    toast('Brought back');
    return true;
  }, 'primary', { disabled: true });
  const show = async (v, b) => {
    for (const x of vl.children) x.classList.remove('on');
    b.classList.add('on');
    peek.replaceChildren(el('p', { class: 'hint', text: 'Loading…' }));
    try {
      const r = await fetch(presApi('/versions/' + v.t), { headers: authHeaders() });
      if (!r.ok) throw new Error('Not found');
      const d = new Y.Doc();
      Y.applyUpdate(d, new Uint8Array(await r.arrayBuffer()));
      chosenDoc = d; chosenT = v.t;
      const m = d.getMap('meta'), sm = d.getMap('slides');
      const th = themeOf({ theme: m.get('theme'), themeX: m.get('themeX') });
      const size = Array.isArray(m.get('size')) ? m.get('size') : [960, 540];
      const slides = [];
      sm.forEach((s, id) => { if (s instanceof Y.Map) slides.push(plainOfSlide(s, id)); });
      slides.sort((a, b2) => (a.pos || 0) - (b2.pos || 0));
      peek.replaceChildren(...slides.map((s, i) => slideCanvas(Object.assign({}, s, { objs: s.objs.sort((a, b2) => (a.z || 0) - (b2.z || 0)) }), { th, W: size[0], H: size[1], img: imgFor, index: i, count: slides.length }, 300)));
      if (!slides.length) peek.append(el('p', { class: 'hint', text: 'This version is empty.' }));
      restoreBtn.disabled = false;
    } catch (e) { peek.replaceChildren(el('p', { class: 'hint', text: 'It couldn’t be opened: ' + e.message })); }
  };
  for (const v of list) { const b = button(new Date(v.t).toLocaleString(), () => show(v, b)); vl.append(b); }
  modal({ title: 'Version history', cls: 'xwide', body: [el('div', { style: { display: 'grid', gridTemplateColumns: 'minmax(170px, 230px) 1fr', gap: '12px' } }, vl, peek)],
    buttons: [['Keep a version now', () => { keepVersion(); return true; }], ['Close', null], ['Bring it back', () => restoreBtn.click(), 'primary']] });
}

// ---- find and replace -------------------------------------------------------------------------------
function allTexts() {
  const out = [];
  order().forEach((sid, si) => {
    const s = slideY(sid);
    const om = s.get('objs');
    if (om) om.forEach((o, oid) => {
      const t = o.get('text');
      if (t instanceof Y.Text) out.push({ sid, si, oid, yt: t });
      const rows = o.get('rows');
      if (rows) rows.forEach((r) => { const cells = r.get('cells'); if (cells) cells.forEach((c) => { const ct = c.get('text'); if (ct instanceof Y.Text) out.push({ sid, si, oid, yt: ct }); }); });
    });
    const n = s.get('notes');
    if (n instanceof Y.Text) out.push({ sid, si, oid: null, yt: n, notes: true });
  });
  return out;
}
function findIn(str, q, cs, whole) {
  const hits = [];
  if (!q) return hits;
  const re = new RegExp((whole ? '(?<![\\p{L}\\p{N}_])' : '') + q.replace(/[.*+?^${}()|[\]\\]/g, '\\$&') + (whole ? '(?![\\p{L}\\p{N}_])' : ''), 'gu' + (cs ? '' : 'i'));
  let m;
  while ((m = re.exec(str))) { hits.push(m.index); if (m[0].length === 0) re.lastIndex++; }
  return hits;
}
function attrsAt(yt, index) {
  let pos = 0;
  for (const op of yt.toDelta()) { const len = typeof op.insert === 'string' ? op.insert.length : 1; if (index < pos + len) return op.attributes || null; pos += len; }
  return null;
}
function findDialog() {
  const q = el('input', { type: 'text', placeholder: 'Find', value: prefs.lastFind || '' });
  const r = el('input', { type: 'text', placeholder: 'Replace with' });
  const cs = el('input', { type: 'checkbox' }), whole = el('input', { type: 'checkbox' });
  const res = el('div', { class: 'versionList', style: { maxHeight: '36vh' } });
  let hits = [];
  const run = () => {
    prefs.lastFind = q.value; savePrefs();
    hits = [];
    for (const t of allTexts()) { const str = t.yt.toString(); for (const i of findIn(str, q.value, cs.checked, whole.checked)) hits.push(Object.assign({ i, str }, t)); }
    res.replaceChildren(el('p', { class: 'hint', text: q.value ? hits.length + ' found' : '' }), ...hits.slice(0, 200).map((h) => {
      const a = Math.max(0, h.i - 24), b2 = Math.min(h.str.length, h.i + q.value.length + 24);
      return button([el('span', { text: 'Slide ' + (h.si + 1) + (h.notes ? ' notes' : '') + ': ' }), el('span', { text: h.str.slice(a, h.i).replace(/\n/g, ' ') }), el('span', { class: 'findHit', text: h.str.substr(h.i, q.value.length) }), el('span', { text: h.str.slice(h.i + q.value.length, b2).replace(/\n/g, ' ') })],
        () => { goSlide(h.sid); if (h.oid) select([h.oid]); });
    }));
  };
  const replaceAll = () => {
    if (!q.value || !canEdit()) return false;
    let n = 0;
    change(() => {
      for (const t of allTexts()) {
        const idx = findIn(t.yt.toString(), q.value, cs.checked, whole.checked);
        for (let k = idx.length - 1; k >= 0; k--) {
          const at = attrsAt(t.yt, idx[k]);
          t.yt.delete(idx[k], q.value.length);
          if (r.value) t.yt.insert(idx[k], r.value, at || undefined);
          n++;
        }
      }
    });
    toast(n + ' replaced');
    run();
    return false;
  };
  q.addEventListener('input', run);
  cs.addEventListener('change', run); whole.addEventListener('change', run);
  run();
  modal({ title: 'Find and replace', wide: true, body: [el('label', {}, 'Find', q), canEdit() ? el('label', {}, 'Replace with', r) : null,
    el('div', { class: 'iconRow' }, el('label', { class: 'inline' }, cs, 'Match capitals'), el('label', { class: 'inline' }, whole, 'Whole words')), res],
    buttons: canEdit() ? [['Close', null], ['Replace all', replaceAll, 'primary']] : [['Close', null, 'primary']] });
}

// ---- slide size, footer, theme ---------------------------------------------------------------------
function slideSizeDialog() {
  const [W0, H0] = slideSize();
  const sel2 = el('select', {}, SLIDE_SIZES.map(([k, n, w, h]) => el('option', { value: k, selected: w === W0 && h === H0 }, n + ' · ' + w + '×' + h + ' pt')), el('option', { value: 'custom', selected: !SLIDE_SIZES.some(([, , w, h]) => w === W0 && h === H0) }, 'Your own…'));
  const wi = el('input', { type: 'number', value: W0, min: 100, max: 5000 }), hi = el('input', { type: 'number', value: H0, min: 100, max: 5000 });
  const custom = el('div', { class: 'iconRow' }, el('label', {}, 'Width (pt)', wi), el('label', {}, 'Height (pt)', hi));
  custom.hidden = sel2.value !== 'custom';
  sel2.addEventListener('change', () => { custom.hidden = sel2.value !== 'custom'; const s = SLIDE_SIZES.find(([k]) => k === sel2.value); if (s) { wi.value = s[2]; hi.value = s[3]; } });
  const scale = el('input', { type: 'checkbox', checked: true });
  modal({ title: 'Slide size', body: [el('label', {}, 'Size', sel2), custom, el('label', { class: 'inline' }, scale, 'Fit what’s on the slides to the new size')],
    buttons: [['Cancel', null], ['Change', () => {
      const W = clamp(Math.round(+wi.value), 100, 5000), H = clamp(Math.round(+hi.value), 100, 5000);
      if (W === W0 && H === H0) return;
      const kx = W / W0, ky = H / H0, k = Math.min(kx, ky), ox = (W - W0 * k) / 2, oy = (H - H0 * k) / 2;
      change(() => {
        meta.set('size', [W, H]);
        if (scale.checked) slidesMap.forEach((s) => { const om = s.get('objs'); if (om) om.forEach((o) => { for (const [key, f] of [['x', (v) => v * k + ox], ['y', (v) => v * k + oy], ['w', (v) => v * k], ['h', (v) => v * k]]) { const v = o.get(key); if (typeof v === 'number') o.set(key, round2(f(v))); } const td = o.get('td'); if (td && td.s) o.set('td', Object.assign({}, td, { s: round2(td.s * k) })); }); });
      });
      setZoom(0, true);
    }, 'primary']] });
}
function footerDialog() {
  const f = Object.assign({}, meta.get('footer') || {});
  const text = el('input', { type: 'text', value: f.text || '', maxlength: 200, placeholder: 'Words at the bottom of every slide' });
  const num2 = el('input', { type: 'checkbox', checked: !!f.num }), date = el('input', { type: 'checkbox', checked: !!f.date }), skip = el('input', { type: 'checkbox', checked: f.skipTitle !== false });
  const dateText = el('input', { type: 'text', value: f.dateText || '', placeholder: 'Today’s date (leave empty), or your own words', maxlength: 60 });
  modal({ title: 'Header and footer', body: [el('label', {}, 'Footer text', text), el('label', { class: 'inline' }, num2, 'Slide numbers'), el('label', { class: 'inline' }, date, 'Date'), el('label', {}, 'Date shown', dateText), el('label', { class: 'inline' }, skip, 'Not on title slides')],
    buttons: [['Cancel', null], ['Apply to all', () => change(() => meta.set('footer', { text: text.value.trim() || undefined, num: num2.checked || undefined, date: date.checked || undefined, dateText: dateText.value.trim() || undefined, skipTitle: skip.checked })), 'primary']] });
}
function themeDialog() {
  const base = THEMES[meta.get('theme')] || THEMES.paper;
  const x = JSON.parse(JSON.stringify(meta.get('themeX') || {}));
  const th = () => Object.assign({}, base, x, { a: x.a || base.a });
  const preview = el('div');
  const drawPreview = () => {
    const t = th();
    const objs = layoutObjects('content').map((o, i) => Object.assign(o, { text: [{ insert: i ? 'First point\n' : 'A title in ' + t.hf + '\n', attributes: i ? { list: 'bullet' } : undefined }] }));
    objs.push({ id: 'a', type: 'shape', shape: 'roundRect', x: 620, y: 300, w: 120, h: 70, fill: { t: 'solid', c: '@a1' }, z: 5 }, { id: 'b', type: 'shape', shape: 'ellipse', x: 760, y: 300, w: 90, h: 70, fill: { t: 'solid', c: '@a2' }, z: 6 });
    preview.replaceChildren(slideCanvas({ objs, layout: 'content' }, { th: t, W: 960, H: 540, img: imgFor, count: 1 }, 420));
  };
  const colorRow = (label, key, idx) => {
    const cur = idx != null ? th().a[idx] : th()[key];
    const b = el('input', { type: 'color', value: /^#[0-9a-f]{6}$/i.test(cur) ? cur : '#000000' });
    b.addEventListener('input', () => { if (idx != null) { x.a = (x.a || base.a).slice(); x.a[idx] = b.value; } else x[key] = b.value; drawPreview(); });
    return el('label', { class: 'inline' }, b, label);
  };
  const bgIn = el('input', { type: 'color', value: base.bg && base.bg.t === 'solid' && /^#/.test((x.bg || base.bg).c || '') ? (x.bg || base.bg).c : '#ffffff' });
  bgIn.addEventListener('input', () => { x.bg = { t: 'solid', c: bgIn.value }; drawPreview(); });
  const fontSel = (key) => { const s = el('select', {}, FONT_LIST.map(([n]) => el('option', { value: n, selected: th()[key] === n }, n))); s.addEventListener('change', () => { x[key] = s.value; drawPreview(); }); return s; };
  drawPreview();
  modal({ title: 'Theme colours and fonts', wide: true, body: [el('div', { style: { display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '14px' } },
    el('div', {}, el('label', { class: 'inline' }, bgIn, 'Background'), colorRow('Text', 'text'), colorRow('Titles', 'title'), colorRow('Light', 'light'), colorRow('Dark', 'dark'),
      ...[0, 1, 2, 3, 4, 5].map((i) => colorRow('Accent ' + (i + 1), null, i)), el('label', {}, 'Heading font', fontSel('hf')), el('label', {}, 'Body font', fontSel('bf'))), preview)],
  buttons: [['Theme’s own', () => { change(() => meta.delete('themeX')); }], ['Cancel', null], ['Apply', () => { change(() => meta.set('themeX', x)); }, 'primary']] });
}

// ---- tables -------------------------------------------------------------------------------------------
function insertTableDialog(rect) {
  if (!canEdit()) return;
  const grid = el('div', { style: { display: 'grid', gridTemplateColumns: 'repeat(10, 22px)', gap: '3px', margin: '8px 0' } });
  const label = el('p', { class: 'hint', text: 'Choose the size' });
  let m = null;
  const cells = [];
  for (let r = 0; r < 8; r++) for (let c = 0; c < 10; c++) {
    const b = el('div', { style: { width: '22px', height: '18px', border: '1px solid var(--border)', borderRadius: '3px', cursor: 'pointer' } });
    b.addEventListener('pointerenter', () => { label.textContent = (c + 1) + ' × ' + (r + 1); for (const x of cells) x.el.style.background = x.r <= r && x.c <= c ? 'var(--accent-soft)' : ''; });
    b.addEventListener('click', () => { m.close(); newTable(r + 1, c + 1, rect); });
    cells.push({ el: b, r, c });
    grid.append(b);
  }
  const ri = el('input', { type: 'number', value: 4, min: 1, max: 60 }), ci = el('input', { type: 'number', value: 3, min: 1, max: 20 });
  m = modal({ title: 'Table', body: [label, grid, el('div', { class: 'iconRow' }, el('label', {}, 'Columns', ci), el('label', {}, 'Rows', ri))],
    buttons: [['Cancel', null], ['Insert', () => newTable(clamp(+ri.value || 4, 1, 60), clamp(+ci.value || 3, 1, 20), rect), 'primary']] });
}
function newTable(rows, cols, rect) {
  const [W, H] = slideSize();
  const w = rect && rect.w > 40 ? rect.w : Math.min(W * 0.84, cols * 150);
  const x = rect && rect.w > 40 ? rect.x : (W - w) / 2, y = rect && rect.h > 20 ? rect.y : Math.max(20, H * 0.25);
  const plain = { type: 'table', x: round2(x), y: round2(y), w: round2(w), h: rows * 34, rows: Array.from({ length: rows }, () => ({ h: 0, cells: Array.from({ length: cols }, () => ({ text: [] })) })), cw: Array(cols).fill(round2(1 / cols * 10000) / 10000), ts: {} };
  const ids = addObjects([plain]);
  const o = objOf(ids[0]);
  if (o) { const L = tableLayout(o, theme()); change(() => objY(o.id).set('h', round2(L.h))); startCellEdit(o.id, 0, 0); }
}
function tableItems(id, r, c) {
  return [
    ['Row above', () => tableOp('rowAbove', id, r)], ['Row below', () => tableOp('rowBelow', id, r)], ['Column left', () => tableOp('colLeft', id, c)], ['Column right', () => tableOp('colRight', id, c)],
    '-', ['Delete the row', () => tableOp('delRow', id, r)], ['Delete the column', () => tableOp('delCol', id, c)],
    '-', ['Even columns', () => tableOp('evenCols', id)], ['Cell colour…', () => colorPop($('toolbar'), null, (col2) => tableOp('fill', id, r, c, col2), { none: true })],
    ['Delete the table', () => { select([id]); deleteSelection(); }],
  ];
}
function tableOp(op, id, r, c, val) {
  const m = objY(id);
  if (!m || !canEdit()) return;
  const rows = m.get('rows');
  if (!rows) return;
  const ncols = rows.length ? rows.get(0).get('cells').length : 0;
  const wasCell = editing && editing.kind === 'cell' && editing.id === id ? editing.cell.slice() : null;
  if (op !== 'fill') stopTextEdit(true);
  const newRow = () => { const rm = new Y.Map(); rm.set('h', 0); const cells = new Y.Array(); cells.push(Array.from({ length: ncols }, () => makeCell({}))); rm.set('cells', cells); return rm; };
  change(() => {
    if (op === 'rowAbove' || op === 'rowBelow') rows.insert(clamp((r || 0) + (op === 'rowBelow' ? 1 : 0), 0, rows.length), [newRow()]);
    else if (op === 'colLeft' || op === 'colRight') {
      const at = clamp((c || 0) + (op === 'colRight' ? 1 : 0), 0, ncols);
      rows.forEach((row2) => row2.get('cells').insert(at, [makeCell({})]));
      const cw = (m.get('cw') || Array(ncols).fill(1 / ncols)).slice();
      cw.splice(at, 0, 1 / (ncols + 1));
      const sum = cw.reduce((a, b) => a + b, 0);
      m.set('cw', cw.map((v) => Math.round(v / sum * 10000) / 10000));
    } else if (op === 'delRow') { if (rows.length > 1) rows.delete(clamp(r || 0, 0, rows.length - 1), 1); }
    else if (op === 'delCol') {
      if (ncols > 1) {
        const at = clamp(c || 0, 0, ncols - 1);
        rows.forEach((row2) => row2.get('cells').delete(at, 1));
        const cw = (m.get('cw') || Array(ncols).fill(1 / ncols)).slice();
        cw.splice(at, 1);
        const sum = cw.reduce((a, b) => a + b, 0);
        m.set('cw', cw.map((v) => Math.round(v / sum * 10000) / 10000));
      }
    } else if (op === 'evenCols') m.set('cw', Array(ncols).fill(Math.round(10000 / ncols) / 10000));
    else if (op === 'fill') { const cell = rows.get(r) && rows.get(r).get('cells').get(c); if (cell) { if (val) cell.set('fill', val); else cell.delete('fill'); } }
  });
  const o = objOf(id);
  if (o) { const L = tableLayout(o, theme()); if (Math.abs(L.h - o.h) > 0.5) change(() => objY(id).set('h', round2(L.h))); }
  if (op === 'rowBelow' && wasCell) startCellEdit(id, wasCell[0] + 1, wasCell[1]);
  else if (wasCell && op !== 'fill') { const o2 = objOf(id); if (o2 && o2.rows[wasCell[0]] && o2.rows[wasCell[0]].cells[wasCell[1]]) startCellEdit(id, wasCell[0], wasCell[1]); }
}

// ---- charts ------------------------------------------------------------------------------------------
function insertChart(kind, rect) {
  if (!canEdit()) return;
  const [W, H] = slideSize();
  const w = rect && rect.w > 60 ? rect.w : W * 0.6, h = rect && rect.h > 40 ? rect.h : H * 0.55;
  const chart = chartSample(kind);
  const ids = addObjects([{ type: 'chart', x: round2(rect && rect.w > 60 ? rect.x : (W - w) / 2), y: round2(rect && rect.h > 40 ? rect.y : (H - h) / 2 + 20), w: round2(w), h: round2(h), chart }]);
  if (ids[0]) chartDialog(ids[0]);
}
// what a new chart of a kind shows first
function chartSample(kind) {
  if (['pie', 'doughnut', 'polar', 'funnel'].includes(kind)) return kind === 'funnel' ? { kind, labels: ['Visits', 'Sign-ups', 'Trials', 'Paid'], series: [{ name: 'People', values: [1200, 640, 310, 140] }], legend: 'none' }
    : { kind, labels: ['North', 'South', 'East', 'West'], series: [{ name: 'Share', values: [38, 24, 22, 16] }], legend: 'right', values: true, pct: kind !== 'polar' };
  if (kind === 'progress') return { kind, labels: ['Done'], series: [{ name: 'Done', values: [72] }], max: 100, legend: 'none' };
  if (kind === 'gauge') return { kind, labels: ['Score'], series: [{ name: 'Score', values: [640] }], max: 1000, legend: 'none' };
  if (kind === 'waterfall') return { kind, labels: ['Start', 'Sales', 'Services', 'Costs', 'Tax', 'End'], series: [{ name: 'Cash', values: [120, 60, 25, -70, -18, 0] }], totals: [5], values: true, legend: 'none' };
  if (kind === 'scatter') return { kind, labels: ['1', '2', '3', '4', '5', '6'], series: [{ name: 'Measured', values: [2.1, 3.9, 6.2, 7.8, 10.1, 12.2] }], legend: 'none' };
  if (kind === 'radar') return { kind, labels: ['Speed', 'Power', 'Range', 'Comfort', 'Price'], series: [{ name: 'Model A', values: [8, 6, 7, 5, 6] }, { name: 'Model B', values: [6, 8, 5, 7, 8] }], legend: 'bottom' };
  return { kind, labels: ['Q1', 'Q2', 'Q3', 'Q4'], series: [{ name: 'This year', values: [42, 55, 61, 74] }, { name: 'Last year', values: [35, 41, 52, 58] }], legend: 'bottom' };
}
const CHART_PALETTE_NAMES = [['', 'Theme'], ['vivid', 'Vivid'], ['pastel', 'Pastel'], ['warm', 'Warm'], ['cool', 'Cool'], ['earth', 'Earth'], ['mono', 'Grey'], ['neon', 'Neon']];
function chartDialog(id) {
  const o = objOf(id);
  if (!o || !canEdit()) return;
  const ch = JSON.parse(JSON.stringify(o.chart || {}));
  let labels = (ch.labels || []).slice(), series = (ch.series || []).map((s) => Object.assign({}, s, { values: (s.values || []).slice() }));
  if (!series.length) series = [{ name: 'Series 1', values: labels.map(() => 0) }];
  const wrap = el('div', { class: 'dataGrid' });
  const draw = () => {
    const table = el('table');
    const head = el('tr', {}, el('td', {}, el('input', { type: 'text', value: '', disabled: true, 'aria-label': 'corner' })));
    series.forEach((s, j) => { const inp = el('input', { type: 'text', value: s.name || '', 'aria-label': 'Series name' }); inp.addEventListener('input', () => { s.name = inp.value; }); head.append(el('td', {}, inp)); });
    table.append(head);
    labels.forEach((lab, i) => {
      const tr = el('tr');
      const li = el('input', { type: 'text', value: lab, 'aria-label': 'Label' });
      li.addEventListener('input', () => { labels[i] = li.value; });
      tr.append(el('td', {}, li));
      series.forEach((s) => { const vi = el('input', { type: 'text', inputmode: 'decimal', value: s.values[i] != null ? String(s.values[i]) : '' }); vi.addEventListener('input', () => { const v = parseFloat(vi.value.replace(',', '.')); s.values[i] = isFinite(v) ? v : 0; }); tr.append(el('td', {}, vi)); });
      table.append(tr);
    });
    wrap.replaceChildren(table);
  };
  draw();
  const paste = el('textarea', { rows: 3, placeholder: 'Or paste cells from a spreadsheet here (with the labels in the first column and the names in the first row)' });
  paste.addEventListener('change', () => {
    const rows = paste.value.trim().split(/\r?\n/).map((l) => l.split(/\t|;|,(?=\s*-?\d)/));
    if (rows.length < 2) return;
    const names = rows[0].slice(1);
    labels = rows.slice(1).map((r) => r[0] || '');
    series = names.map((n, j) => ({ name: n.trim(), values: rows.slice(1).map((r) => parseFloat(String(r[j + 1] || '').replace(',', '.')) || 0) }));
    paste.value = '';
    draw();
  });
  modal({ title: 'The chart’s numbers', wide: true, body: [wrap, el('div', { class: 'iconRow', style: { marginTop: '8px' } },
    button('+ Row', () => { labels.push('New'); series.forEach((s) => s.values.push(0)); draw(); }), button('− Row', () => { if (labels.length > 1) { labels.pop(); series.forEach((s) => s.values.pop()); draw(); } }),
    button('+ Series', () => { series.push({ name: 'Series ' + (series.length + 1), values: labels.map(() => 0) }); draw(); }), button('− Series', () => { if (series.length > 1) { series.pop(); draw(); } })), paste],
  buttons: [['Cancel', null], ['Done', () => setProps({ chart: Object.assign({}, ch, { labels, series }) }, [objOf(id)].filter(Boolean)), 'primary']] });
}

// ---- crop ------------------------------------------------------------------------------------------
function cropDialog(id) {
  const o = objOf(id);
  if (!o || o.type !== 'image' || !canEdit()) return;
  const img = imgFor(o.src);
  if (!img) { toast('The picture is still loading'); return; }
  const c0 = Object.assign({ l: 0, r: 0, t: 0, b: 0 }, o.crop || {});
  const c = Object.assign({}, c0);
  const iw = img.naturalWidth, ih = img.naturalHeight;
  const cv = el('canvas');
  const maxW = Math.min(640, window.innerWidth - 80), maxH = window.innerHeight * 0.45;
  const k = Math.min(maxW / iw, maxH / ih);
  cv.width = Math.round(iw * k); cv.height = Math.round(ih * k);
  cv.style.cssText = 'display:block;margin:8px auto;touch-action:none;max-width:100%';
  const draw = () => {
    const x = cv.getContext('2d');
    x.clearRect(0, 0, cv.width, cv.height);
    x.globalAlpha = 0.35; x.drawImage(img, 0, 0, cv.width, cv.height); x.globalAlpha = 1;
    const sx = c.l * cv.width, sy = c.t * cv.height, sw = (1 - c.l - c.r) * cv.width, sh = (1 - c.t - c.b) * cv.height;
    x.drawImage(img, c.l * iw, c.t * ih, (1 - c.l - c.r) * iw, (1 - c.t - c.b) * ih, sx, sy, sw, sh);
    x.strokeStyle = '#fff'; x.lineWidth = 2; x.strokeRect(sx, sy, sw, sh);
    x.fillStyle = '#fff'; for (const [hx, hy] of [[sx, sy], [sx + sw, sy], [sx, sy + sh], [sx + sw, sy + sh]]) x.fillRect(hx - 5, hy - 5, 10, 10);
  };
  // drag a corner, an edge or the middle
  cv.addEventListener('pointerdown', (e) => {
    const r = cv.getBoundingClientRect();
    const px = (e.clientX - r.left) / r.width, py = (e.clientY - r.top) / r.height;
    const near = (a, b) => Math.abs(a - b) < 0.05;
    const grab = { l: near(px, c.l), r: near(px, 1 - c.r), t: near(py, c.t), b: near(py, 1 - c.b) };
    const move = !grab.l && !grab.r && !grab.t && !grab.b;
    const s = Object.assign({}, c), x0 = px, y0 = py;
    cv.setPointerCapture(e.pointerId);
    const mv = (ev) => {
      const dx = (ev.clientX - r.left) / r.width - x0, dy = (ev.clientY - r.top) / r.height - y0;
      if (move) { const w = 1 - s.l - s.r, h = 1 - s.t - s.b; c.l = clamp(s.l + dx, 0, 1 - w); c.r = 1 - w - c.l; c.t = clamp(s.t + dy, 0, 1 - h); c.b = 1 - h - c.t; }
      else {
        if (grab.l) c.l = clamp(s.l + dx, 0, 0.98 - c.r);
        if (grab.r) c.r = clamp(s.r - dx, 0, 0.98 - c.l);
        if (grab.t) c.t = clamp(s.t + dy, 0, 0.98 - c.b);
        if (grab.b) c.b = clamp(s.b - dy, 0, 0.98 - c.t);
      }
      draw();
    };
    const up = () => { cv.removeEventListener('pointermove', mv); cv.removeEventListener('pointerup', up); };
    cv.addEventListener('pointermove', mv); cv.addEventListener('pointerup', up);
  });
  const ratio = (rw, rh) => () => {
    if (!rw) { Object.assign(c, { l: 0, r: 0, t: 0, b: 0 }); draw(); return; }
    const ar = (rw / rh) / (iw / ih);
    if (ar < 1) { const w = ar; c.l = (1 - w) / 2; c.r = (1 - w) / 2; c.t = 0; c.b = 0; } else { const h = 1 / ar; c.t = (1 - h) / 2; c.b = (1 - h) / 2; c.l = 0; c.r = 0; }
    draw();
  };
  draw();
  modal({ title: 'Crop', wide: true, body: [el('p', { class: 'hint', text: 'Drag the corners or edges; drag the middle to move it.' }), cv,
    el('div', { class: 'iconRow' }, button('Whole picture', ratio(0)), button('Square', ratio(1, 1)), button('4:3', ratio(4, 3)), button('16:9', ratio(16, 9)), button('3:2', ratio(3, 2)), button('Portrait 3:4', ratio(3, 4)), button('Like the slide', ratio(...slideSize())))],
  buttons: [['Cancel', null], ['Crop', () => {
    const o2 = objOf(id);
    if (!o2) return;
    // the picture keeps its scale on the slide; the box grows or shrinks round its middle
    const kx = o2.w / ((1 - c0.l - c0.r) * iw), ky = o2.h / ((1 - c0.t - c0.b) * ih);
    const w = round2((1 - c.l - c.r) * iw * kx), h = round2((1 - c.t - c.b) * ih * ky);
    const cx = o2.x + o2.w / 2 + ((c.l - c.r) - (c0.l - c0.r)) / 2 * iw * kx, cy = o2.y + o2.h / 2 + ((c.t - c.b) - (c0.t - c0.b)) / 2 * ih * ky;
    const crop = c.l || c.r || c.t || c.b ? { l: round4(c.l), r: round4(c.r), t: round4(c.t), b: round4(c.b) } : null;
    setProps({ crop, x: round2(cx - w / 2), y: round2(cy - h / 2), w, h }, [o2]);
  }, 'primary']] });
}
const round4 = (v) => Math.round(v * 10000) / 10000;
