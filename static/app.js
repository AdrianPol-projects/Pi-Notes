// Pi Notes: handwritten notebooks that live on this device and on your Raspberry Pi.
// The idea of OwlLuna (github.com/owaisazmal/OwlLuna, MIT), made for the web so it runs anywhere.
//
// Storage: every notebook is kept in IndexedDB on this device (works offline). When the Pi can be
// reached, changed notebooks are sent to it and newer ones fetched (sync()). Each save names the
// server revision it was based on; if another device saved in between, this device's version is
// kept as a copy of the notebook, so nothing written is ever lost.
'use strict';

const W = 1000, H = 1414;                  // page units (A4 portrait)
const KEY_STORE = 'pinotes.key';
const PREFS_STORE = 'pinotes.prefs';
const COVERS = ['#3d5afe', '#e53935', '#43a047', '#fb8c00', '#8e24aa', '#00897b', '#5d4037', '#37474f', '#d81b60', '#fdd835'];
const INKS = ['#111111', '#1e4fd8', '#d32f2f', '#2e7d32', '#ef6c00', '#7b1fa2', '#ffffff', '#8d6e63'];
const HIGHLIGHTS = ['#ffeb3b', '#a5f36b', '#7fdcff', '#ff9ad5', '#ffb74d'];
const TEMPLATES = { blank: 'Blank', ruled: 'Ruled', grid: 'Grid', dotted: 'Dotted', cornell: 'Cornell' };
const PAPERS = { white: '#ffffff', cream: '#fbf6e9', dark: '#23262e' };
const WIDTHS = { pen: [2, 4, 7], marker: [1.5, 3, 5], pencil: [1.5, 3, 5], hl: [14, 22, 34], eraser: [12, 24, 48] };

const $ = (id) => document.getElementById(id);
const now = () => Date.now();
const uid = () => (crypto.randomUUID ? crypto.randomUUID().replace(/-/g, '') : Math.random().toString(36).slice(2) + now().toString(36));

// ---- preferences -------------------------------------------------------------------------------

const prefs = Object.assign({
  tool: 'pen', colors: { pen: INKS[0], marker: INKS[1], pencil: INKS[0], hl: HIGHLIGHTS[0] },
  widths: { pen: 1, marker: 1, pencil: 1, hl: 1, eraser: 1 }, fingerDraw: null, zoom: 1,
}, safeJSON(localStorage.getItem(PREFS_STORE)) || {});
function savePrefs() { try { localStorage.setItem(PREFS_STORE, JSON.stringify(prefs)); } catch (e) { /* private mode */ } }
function safeJSON(s) { try { return JSON.parse(s); } catch (e) { return null; } }
function getKey() { try { return localStorage.getItem(KEY_STORE) || ''; } catch (e) { return ''; } }
function setKey(k) { try { k ? localStorage.setItem(KEY_STORE, k) : localStorage.removeItem(KEY_STORE); } catch (e) { /* */ } }

// ---- IndexedDB -------------------------------------------------------------------------------------
// record: { id, nb, rev (server revision it is based on), dirty, deleted, updated }

let dbPromise;
function db() {
  if (!dbPromise) {
    dbPromise = new Promise((resolve, reject) => {
      const req = indexedDB.open('pinotes', 1);
      req.onupgradeneeded = () => req.result.createObjectStore('notebooks', { keyPath: 'id' });
      req.onsuccess = () => resolve(req.result);
      req.onerror = () => reject(req.error);
    });
  }
  return dbPromise;
}
async function tx(mode, fn) {
  const d = await db();
  return new Promise((resolve, reject) => {
    const t = d.transaction('notebooks', mode);
    const store = t.objectStore('notebooks');
    let result;
    Promise.resolve(fn(store)).then((r) => { result = r; });
    t.oncomplete = () => resolve(result);
    t.onerror = () => reject(t.error);
    t.onabort = () => reject(t.error);
  });
}
const reqP = (r) => new Promise((resolve, reject) => { r.onsuccess = () => resolve(r.result); r.onerror = () => reject(r.error); });
const dbAll = () => tx('readonly', (s) => reqP(s.getAll()));
const dbGet = (id) => tx('readonly', (s) => reqP(s.get(id)));
const dbPut = (rec) => tx('readwrite', (s) => reqP(s.put(rec)));
const dbDelete = (id) => tx('readwrite', (s) => reqP(s.delete(id)));

// ask the browser to keep our storage (Safari may otherwise clear it after weeks unused)
if (navigator.storage && navigator.storage.persist) navigator.storage.persist().catch(() => {});

// ---- notebooks -------------------------------------------------------------------------------------

function newPage(template, paper) {
  return { id: uid(), template: template || 'ruled', paper: paper || 'white', strokes: [], texts: [] };
}
function newNotebook(title, template, paper, cover) {
  const t = now();
  return { id: uid(), title: title || 'Notebook', created: t, updated: t, cover: cover || COVERS[0],
    template: template || 'ruled', paper: paper || 'white', pages: [newPage(template, paper)] };
}

// ---- sync with the Pi --------------------------------------------------------------------------

const sync = {
  state: 'idle', busy: false, again: false, timer: 0, lastOk: 0,
  setState(state, text) {
    this.state = state;
    for (const el of [$('syncStatus'), $('syncStatus2')]) if (el) el.textContent = text;
  },
};

async function api(method, path, body) {
  const res = await fetch(path, {
    method, cache: 'no-store',
    headers: Object.assign({ Authorization: 'Bearer ' + getKey() }, body ? { 'Content-Type': 'application/json' } : {}),
    body: body ? JSON.stringify(body) : undefined,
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

async function runSync() {
  if (!getKey()) { sync.setState('nokey', 'Not linked to the Pi'); return; }
  if (!navigator.onLine) { sync.setState('offline', 'Offline · saved here'); return; }
  if (sync.busy) { sync.again = true; return; }
  sync.busy = true;
  sync.setState('busy', 'Syncing…');
  try {
    await flushSave();
    const { notebooks: remote } = await api('GET', 'api/notebooks');
    const local = new Map((await dbAll()).map((r) => [r.id, r]));
    let changedShelf = false;
    for (const s of remote) {
      const rec = local.get(s.id);
      if (s.deleted) {
        // deleted on another device: gone here too, unless changed here since (then it comes back)
        if (rec && !rec.dirty && rec.rev <= s.rev) { await dbDelete(s.id); changedShelf = true; if (current && current.id === s.id) closeEditor(true); }
        continue;
      }
      if (!rec) {
        const nb = await api('GET', 'api/notebooks/' + s.id);
        await dbPut({ id: s.id, nb, rev: nb.rev, dirty: false, deleted: false, updated: nb.updated });
        changedShelf = true;
      } else if (!rec.dirty && rec.rev < s.rev) {
        const nb = await api('GET', 'api/notebooks/' + s.id);
        await dbPut({ id: s.id, nb, rev: nb.rev, dirty: false, deleted: false, updated: nb.updated });
        changedShelf = true;
        if (current && current.id === s.id) reloadCurrent(nb, rec.rev);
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
        const { rev } = await api('PUT', 'api/notebooks/' + rec.id, { baseRev: rec.rev || 0, notebook: rec.nb });
        // still the same version? (it may have changed while sending)
        const latest = await dbGet(rec.id);
        if (latest && latest.updated === rec.updated) { latest.dirty = false; latest.rev = rev; latest.nb.rev = rev; await dbPut(latest); }
        else if (latest) { latest.rev = rev; await dbPut(latest); }
        if (current && current.id === rec.id) currentRev = rev;
      } catch (e) {
        if (!e.conflict) throw e;
        await resolveConflict(rec);
        changedShelf = true;
      }
    }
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

// another device saved the notebook too: theirs stays, this device's becomes a copy
async function resolveConflict(rec) {
  const theirs = await api('GET', 'api/notebooks/' + rec.id).catch(() => null);
  const copy = JSON.parse(JSON.stringify(rec.nb));
  copy.id = uid();
  copy.title = rec.nb.title + ' (edited on ' + deviceName() + ')';
  copy.updated = now();
  await dbPut({ id: copy.id, nb: copy, rev: 0, dirty: true, deleted: false, updated: copy.updated });
  if (theirs) {
    await dbPut({ id: theirs.id, nb: theirs, rev: theirs.rev, dirty: false, deleted: false, updated: theirs.updated });
    if (current && current.id === rec.id) reloadCurrent(theirs, -1);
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
  if (document.visibilityState === 'visible') scheduleSync(300);
  else flushSave().then(() => runSync());
});
setInterval(() => { if (document.visibilityState === 'visible') runSync(); }, 30000);

// ---- views -------------------------------------------------------------------------------------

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

// a small modal: build(form) fills it; resolves with the button value
function dialog(build) {
  const d = $('dialog'), f = $('dialogForm');
  f.innerHTML = '';
  build(f);
  return new Promise((resolve) => {
    d.onclose = () => resolve(d.returnValue);
    d.returnValue = '';
    d.showModal();
  });
}
function el(tag, attrs, ...kids) {
  const e = document.createElement(tag);
  for (const [k, v] of Object.entries(attrs || {})) {
    if (k === 'class') e.className = v;
    else if (k.startsWith('on')) e.addEventListener(k.slice(2), v);
    else if (v === true) e.setAttribute(k, '');
    else if (v !== false && v != null) e.setAttribute(k, v);
  }
  for (const k of kids) if (k != null) e.append(k);
  return e;
}
const buttons = (...bs) => el('div', { class: 'buttons' }, ...bs);
const btn = (text, value, cls) => el('button', { value, class: cls || '' }, text);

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
  sync.setState(sync.state, $('syncStatus').textContent || '');
}

async function renderShelf() {
  const q = $('search').value.trim().toLowerCase();
  const recs = (await dbAll()).filter((r) => !r.deleted && (!q || (r.nb.title || '').toLowerCase().includes(q)));
  recs.sort((a, b) => (b.nb.updated || 0) - (a.nb.updated || 0));
  const shelf = $('shelf');
  shelf.innerHTML = '';
  $('emptyShelf').hidden = recs.length > 0 || !!q;
  for (const r of recs) {
    const nb = r.nb;
    const thumb = el('img', { alt: '' });
    pageThumbnail(nb, nb.pages[0], 160).then((url) => { thumb.src = url; });
    const menu = el('button', { 'aria-label': 'Notebook options', onclick: (e) => { e.stopPropagation(); notebookMenu(r); } }, '⋯');
    const card = el('div', { class: 'card', role: 'button', tabindex: '0' },
      el('div', { class: 'cover', style: 'background:' + (nb.cover || COVERS[0]) }, thumb),
      el('div', { class: 'cardTitle' }, nb.title || 'Notebook'),
      el('div', { class: 'cardMeta' }, el('span', {}, nb.pages.length + (nb.pages.length === 1 ? ' page' : ' pages') + (r.dirty ? ' · not synced' : '')), menu));
    card.addEventListener('click', () => openNotebook(r.id));
    card.addEventListener('keydown', (e) => { if (e.key === 'Enter') openNotebook(r.id); });
    shelf.append(card);
  }
}
$('search').addEventListener('input', () => renderShelf());

$('newNotebook').addEventListener('click', async () => {
  let template = 'ruled', paper = 'white', cover = COVERS[Math.floor(Math.random() * COVERS.length)];
  const title = el('input', { value: 'Notebook ' + new Date().toLocaleDateString(), 'aria-label': 'Title' });
  const tRow = el('div', { class: 'row' }), pRow = el('div', { class: 'row' }), cRow = el('div', { class: 'row' });
  const paint = () => {
    tRow.innerHTML = ''; pRow.innerHTML = ''; cRow.innerHTML = '';
    for (const t of Object.keys(TEMPLATES)) {
      const c = el('canvas', { width: 54, height: 70 });
      drawBackground(c.getContext('2d'), t, paper, 54 / W);
      tRow.append(el('button', { type: 'button', class: 'choice' + (t === template ? ' active' : ''), onclick: () => { template = t; paint(); } }, c, TEMPLATES[t]));
    }
    for (const p of Object.keys(PAPERS)) pRow.append(el('button', { type: 'button', class: 'choice' + (p === paper ? ' active' : ''), onclick: () => { paper = p; paint(); } }, p[0].toUpperCase() + p.slice(1)));
    for (const c of COVERS) cRow.append(el('button', { type: 'button', class: 'swatch' + (c === cover ? ' active' : ''), style: 'background:' + c, 'aria-label': 'Cover ' + c, onclick: () => { cover = c; paint(); } }));
  };
  paint();
  const r = await dialog((f) => f.append(el('h2', {}, 'New notebook'), el('label', {}, 'Title', title),
    el('label', {}, 'Paper', tRow), el('label', {}, 'Paper colour', pRow), el('label', {}, 'Cover', cRow),
    buttons(btn('Cancel', 'cancel'), btn('Create', 'ok', 'primary'))));
  if (r !== 'ok') return;
  const nb = newNotebook(title.value.trim() || 'Notebook', template, paper, cover);
  await dbPut({ id: nb.id, nb, rev: 0, dirty: true, deleted: false, updated: nb.updated });
  scheduleSync();
  openNotebook(nb.id);
});

async function notebookMenu(rec) {
  const r = await dialog((f) => f.append(el('h2', {}, rec.nb.title),
    el('div', { class: 'list' }, btn('Rename', 'rename'), btn('Change cover', 'cover'), btn('Duplicate', 'dup'), btn('Export pages as pictures', 'export'),
      btn('Delete…', 'delete', 'danger')), buttons(btn('Close', 'close'))));
  if (r === 'rename') {
    const t = el('input', { value: rec.nb.title });
    if (await dialog((f) => f.append(el('h2', {}, 'Rename'), t, buttons(btn('Cancel', 'c'), btn('Save', 'ok', 'primary')))) === 'ok') {
      rec.nb.title = t.value.trim() || rec.nb.title; await touchRecord(rec);
    }
  } else if (r === 'cover') {
    rec.nb.cover = COVERS[(COVERS.indexOf(rec.nb.cover) + 1) % COVERS.length]; await touchRecord(rec);
  } else if (r === 'dup') {
    const copy = JSON.parse(JSON.stringify(rec.nb));
    copy.id = uid(); copy.title += ' (copy)'; copy.created = copy.updated = now(); delete copy.rev;
    await dbPut({ id: copy.id, nb: copy, rev: 0, dirty: true, deleted: false, updated: copy.updated });
    scheduleSync();
  } else if (r === 'export') {
    await exportPages(rec.nb);
  } else if (r === 'delete') {
    if (await dialog((f) => f.append(el('h2', {}, 'Delete “' + rec.nb.title + '”?'),
      el('p', {}, 'It goes from every device. The Pi keeps a copy in its trash.'),
      buttons(btn('Cancel', 'c'), btn('Delete', 'ok', 'primary')))) === 'ok') {
      rec.deleted = true; rec.dirty = true; rec.updated = now(); await dbPut(rec); scheduleSync(200);
    }
  }
  renderShelf();
}
async function touchRecord(rec) {
  rec.nb.updated = rec.updated = now(); rec.dirty = true; await dbPut(rec); scheduleSync();
}

$('syncNow').addEventListener('click', () => runSync());
$('settingsBtn').addEventListener('click', () => settings());

async function settings() {
  const finger = el('input', { type: 'checkbox', checked: !!prefs.fingerDraw });
  const r = await dialog((f) => f.append(el('h2', {}, 'Settings'),
    el('label', { class: 'check' }, finger, 'Draw with a finger too (off: Apple Pencil writes, fingers scroll)'),
    el('p', { class: 'small' }, 'Linked to the Pi: ' + (getKey() ? 'yes' : 'no') + '. Last sync: ' + (sync.lastOk ? new Date(sync.lastOk).toLocaleString() : 'not yet') + '.'),
    el('p', { class: 'small' }, 'Add to the Home Screen (Safari: Share › Add to Home Screen) to use Pi Notes like an app, also offline.'),
    el('div', { class: 'list' }, btn(getKey() ? 'Change the key' : 'Enter the key', 'key'), btn('Forget the key on this device', 'forget', 'danger')),
    buttons(btn('Done', 'ok', 'primary'))));
  prefs.fingerDraw = finger.checked; savePrefs();
  if (r === 'key') show('keyView');
  if (r === 'forget') { setKey(''); sync.setState('nokey', 'Not linked to the Pi'); toast('The key is forgotten. Notes stay on this device.'); }
}

// ---- drawing pages -------------------------------------------------------------------------------

function drawBackground(ctx, template, paper, scale) {
  const w = W * scale, h = H * scale;
  const dark = paper === 'dark';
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

function strokeStyle(s, dark) {
  let c = s.c;
  if (dark && c === '#111111') c = '#f2f2f2';      // black ink shows on dark paper
  else if (!dark && c === '#ffffff') c = '#cccccc';
  return c;
}

// one stroke: pen widths follow the pressure; the others keep theirs
function drawStroke(ctx, s, scale, dark) {
  const p = s.p, n = p.length / 3;
  if (!n) return;
  ctx.save();
  ctx.lineCap = 'round'; ctx.lineJoin = 'round';
  ctx.strokeStyle = ctx.fillStyle = strokeStyle(s, dark);
  if (s.t === 'hl') { ctx.globalAlpha = dark ? 0.35 : 0.42; ctx.globalCompositeOperation = dark ? 'screen' : 'multiply'; }
  if (s.t === 'pencil') ctx.globalAlpha = 0.78;
  const width = (i) => {
    const pr = p[i * 3 + 2];
    if (s.t === 'pen') return s.w * (0.35 + 1.1 * pr) * scale;
    if (s.t === 'pencil') return s.w * (0.6 + 0.7 * pr) * scale;
    return s.w * scale;
  };
  if (n === 1) {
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

function drawText(ctx, t, scale, dark) {
  ctx.save();
  ctx.fillStyle = strokeStyle({ c: t.c }, dark);
  ctx.font = (t.s * scale) + 'px -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, sans-serif';
  ctx.textBaseline = 'top';
  const lh = t.s * 1.3 * scale;
  let y = t.y * scale;
  for (const para of String(t.v).split('\n')) {
    let line = '';
    for (const word of para.split(' ')) {
      const test = line ? line + ' ' + word : word;
      if (ctx.measureText(test).width > t.w * scale && line) { ctx.fillText(line, t.x * scale, y); y += lh; line = word; }
      else line = test;
    }
    ctx.fillText(line, t.x * scale, y); y += lh;
  }
  ctx.restore();
}

function renderPage(ctx, page, scale, skip) {
  const dark = page.paper === 'dark';
  drawBackground(ctx, page.template, page.paper, scale);
  // highlighter under the ink
  for (const s of page.strokes) if (s.t === 'hl' && !(skip && skip.has(s))) drawStroke(ctx, s, scale, dark);
  for (const s of page.strokes) if (s.t !== 'hl' && !(skip && skip.has(s))) drawStroke(ctx, s, scale, dark);
  for (const t of page.texts) if (!(skip && skip.has(t))) drawText(ctx, t, scale, dark);
}

async function pageThumbnail(nb, page, width) {
  const c = document.createElement('canvas');
  const scale = width / W;
  c.width = width; c.height = Math.round(H * scale);
  renderPage(c.getContext('2d'), page || newPage(nb.template, nb.paper), scale);
  return c.toDataURL('image/png');
}

async function exportPages(nb) {
  const files = [];
  for (let i = 0; i < nb.pages.length; i++) {
    const c = document.createElement('canvas');
    c.width = 1500; c.height = Math.round(H * 1.5);
    renderPage(c.getContext('2d'), nb.pages[i], 1.5);
    const blob = await new Promise((r) => c.toBlob(r, 'image/png'));
    files.push(new File([blob], (nb.title || 'Notebook') + ' - page ' + (i + 1) + '.png', { type: 'image/png' }));
  }
  if (navigator.canShare && navigator.canShare({ files })) {
    try { await navigator.share({ files, title: nb.title }); return; } catch (e) { if (e.name === 'AbortError') return; }
  }
  for (const f of files) {
    const a = el('a', { href: URL.createObjectURL(f), download: f.name });
    document.body.append(a); a.click(); a.remove();
  }
}

// ---- the editor ------------------------------------------------------------------------------------

let current = null;        // the open notebook
let currentRev = 0;
let pageViews = [];        // { page, div, base, live, scale, dirty, visible }
let undoStack = [], redoStack = [];
let selection = null;      // { pv, strokes:Set, texts:Set, box }
let saveTimer = 0, savePending = false;
let observer = null;

async function openNotebook(id) {
  const rec = await dbGet(id);
  if (!rec) return;
  current = rec.nb;
  currentRev = rec.rev;
  undoStack = []; redoStack = [];
  selection = null;
  $('nbTitle').value = current.title || '';
  show('editorView');
  buildToolbar();
  buildPages();
  updateUndoButtons();
}

function closeEditor(deleted) {
  flushSave();
  clearSelection();
  current = null;
  pageViews = [];
  $('pages').innerHTML = '';
  openLibrary();
  if (deleted) toast('That notebook was deleted on another device.');
}

// a newer version came from the Pi while it was open (no unsaved changes here)
function reloadCurrent(nb) {
  if (savePending) return;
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
window.addEventListener('pagehide', () => { flushSave(); });

// ---- toolbar

function buildToolbar() {
  for (const b of document.querySelectorAll('.tool')) {
    b.classList.toggle('active', b.dataset.tool === prefs.tool);
    b.onclick = () => { prefs.tool = b.dataset.tool; savePrefs(); clearSelection(); buildToolbar(); };
  }
  const tool = prefs.tool;
  const colors = $('colors'), widths = $('widths');
  colors.innerHTML = ''; widths.innerHTML = '';
  if (tool in prefs.colors) {
    for (const c of (tool === 'hl' ? HIGHLIGHTS : INKS)) {
      colors.append(el('button', { class: 'swatch' + (prefs.colors[tool] === c ? ' active' : ''), style: 'background:' + c, 'aria-label': 'Colour ' + c,
        onclick: () => { prefs.colors[tool] = c; savePrefs(); buildToolbar(); } }));
    }
  }
  if (tool in WIDTHS) {
    WIDTHS[tool].forEach((w, i) => {
      const d = Math.min(22, Math.max(4, tool === 'hl' || tool === 'eraser' ? w / 2 : w * 2));
      widths.append(el('button', { class: 'width' + (prefs.widths[tool] === i ? ' active' : ''), 'aria-label': 'Width ' + (i + 1),
        onclick: () => { prefs.widths[tool] = i; savePrefs(); buildToolbar(); } }, el('i', { style: `width:${d}px;height:${d}px` })));
    });
  }
  $('zoomLabel').textContent = Math.round(prefs.zoom * 100) + '%';
}
$('zoomIn').addEventListener('click', () => setZoom(prefs.zoom * 1.25));
$('zoomOut').addEventListener('click', () => setZoom(prefs.zoom / 1.25));
function setZoom(z) {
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
  pagesEl.append(el('button', { class: 'addPage', onclick: () => addPage(current.pages.length) }, '+ Add page'));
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
    const cssH = Math.round(cssW * H / W);
    pv.div.style.width = cssW + 'px';
    pv.div.style.height = cssH + 'px';
    pv.scale = cssW * dpr / W;
    for (const c of [pv.base, pv.live]) { c.width = Math.round(cssW * dpr); c.height = Math.round(cssH * dpr); }
    pv.dirty = true;
    if (pv.visible) paintPage(pv);
  }
  if (selection) showSelectionBox();
}
window.addEventListener('resize', () => { if (current) layoutPages(); });

function paintPage(pv, skip) {
  const ctx = pv.base.getContext('2d');
  ctx.setTransform(1, 0, 0, 1, 0, 0);
  renderPage(ctx, pv.page, pv.scale, skip);
  pv.dirty = false;
}
function repaint(pv) { if (pv.visible) paintPage(pv); else pv.dirty = true; }

async function addPage(at, template) {
  pushUndo({ kind: 'pages' });
  const last = current.pages[Math.max(0, at - 1)] || {};
  current.pages.splice(at, 0, newPage(template || last.template || current.template, last.paper || current.paper));
  changed();
  buildPages();
  const pv = pageViews[at];
  if (pv) pv.div.scrollIntoView({ behavior: 'smooth', block: 'start' });
}

// ---- undo / redo: a step remembers the page's strokes and texts (or the list of pages) before it

function snapshot(step) {
  if (step.kind === 'pages') return { kind: 'pages', pages: current.pages.slice() };
  const page = current.pages[step.idx];
  return { kind: 'page', idx: step.idx, id: page.id, strokes: page.strokes.slice(), texts: page.texts.map((t) => Object.assign({}, t)) };
}
function pushUndo(step) {
  undoStack.push(snapshot(step));
  if (undoStack.length > 100) undoStack.shift();
  redoStack = [];
  updateUndoButtons();
}
function restore(snap) {
  if (snap.kind === 'pages') { current.pages = snap.pages; buildPages(); return; }
  const page = current.pages.find((p) => p.id === snap.id);
  if (!page) return;
  page.strokes = snap.strokes; page.texts = snap.texts;
  const pv = pageViews.find((v) => v.page === page);
  if (pv) repaint(pv);
}
function undo() {
  const snap = undoStack.pop(); if (!snap) return;
  clearSelection();
  const idx = snap.kind === 'page' ? current.pages.findIndex((p) => p.id === snap.id) : 0;
  redoStack.push(snap.kind === 'pages' ? snapshot({ kind: 'pages' }) : snapshot({ kind: 'page', idx }));
  restore(snap); changed(); updateUndoButtons();
}
function redo() {
  const snap = redoStack.pop(); if (!snap) return;
  clearSelection();
  const idx = snap.kind === 'page' ? current.pages.findIndex((p) => p.id === snap.id) : 0;
  undoStack.push(snap.kind === 'pages' ? snapshot({ kind: 'pages' }) : snapshot({ kind: 'page', idx }));
  restore(snap); changed(); updateUndoButtons();
}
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
  return [(e.clientX - r.left) / r.width * W, (e.clientY - r.top) / r.height * H];
}

function attachInput(pv) {
  const live = pv.live;
  // iPad Safari: stop the Pencil (and drawing fingers) from scrolling the page
  live.addEventListener('touchstart', (e) => {
    const stylus = [...e.changedTouches].some((t) => t.touchType === 'stylus');
    if (stylus) { penSeen = true; e.preventDefault(); return; }
    if (fingerMayDraw() && e.touches.length === 1) e.preventDefault();
  }, { passive: false });
  live.addEventListener('touchmove', (e) => { if (activePointer) e.preventDefault(); }, { passive: false });

  live.addEventListener('pointerdown', (e) => {
    if (e.pointerType === 'pen') penSeen = true;
    if (e.pointerType === 'touch' && !fingerMayDraw()) return;
    if (e.button > 0 || activePointer) return;
    e.preventDefault();
    try { live.setPointerCapture(e.pointerId); } catch (err) { /* not capturable: the stroke still works */ }
    activePointer = { id: e.pointerId, pv, tool: prefs.tool, pts: [] };
    begin(activePointer, e);
  });
  live.addEventListener('pointermove', (e) => {
    if (!activePointer || activePointer.id !== e.pointerId) return;
    const evs = e.getCoalescedEvents ? e.getCoalescedEvents() : [e];
    for (const ce of (evs.length ? evs : [e])) move(activePointer, ce);
  });
  const finish = (e) => {
    if (!activePointer || activePointer.id !== e.pointerId) return;
    const a = activePointer; activePointer = null;
    end(a, e.type === 'pointercancel');
  };
  live.addEventListener('pointerup', finish);
  live.addEventListener('pointercancel', finish);
}

function pressure(e) {
  if (e.pointerType === 'mouse' || !e.pressure) return 0.5;
  return Math.min(1, e.pressure);
}

function begin(a, e) {
  const [x, y] = toPage(a.pv, e);
  a.last = [x, y];
  if (a.tool === 'text') { a.textAt = [x, y]; return; }
  if (a.tool === 'lasso') {
    if (selection && selection.pv === a.pv && insideBox(selection.box, x, y)) { a.moving = true; a.start = [x, y]; a.dx = 0; a.dy = 0; return; }
    clearSelection();
    a.pts.push(x, y);
    return;
  }
  if (a.tool === 'eraser') { pushUndo({ kind: 'page', idx: current.pages.indexOf(a.pv.page) }); a.erased = 0; eraseAt(a, x, y); return; }
  a.stroke = { t: a.tool, c: prefs.colors[a.tool] || INKS[0], w: WIDTHS[a.tool][prefs.widths[a.tool] || 0], p: [] };
  addPoint(a, x, y, pressure(e));
}

function move(a, e) {
  const [x, y] = toPage(a.pv, e);
  if (a.tool === 'text') return;
  if (a.tool === 'lasso') {
    if (a.moving) { a.dx = x - a.start[0]; a.dy = y - a.start[1]; drawMoving(a); return; }
    a.pts.push(x, y); drawLasso(a); return;
  }
  if (a.tool === 'eraser') { eraseAt(a, x, y); return; }
  if (Math.hypot(x - a.last[0], y - a.last[1]) < 0.6) return;
  addPoint(a, x, y, pressure(e));
}

function addPoint(a, x, y, pr) {
  const s = a.stroke;
  // smooth the pressure a little (it jumps on some pens)
  const n = s.p.length;
  const p = n ? s.p[n - 1] * 0.5 + pr * 0.5 : pr;
  s.p.push(Math.round(x * 10) / 10, Math.round(y * 10) / 10, Math.round(p * 100) / 100);
  a.last = [x, y];
  // draw the newest bit on the live layer
  const ctx = a.pv.live.getContext('2d');
  const k = s.p.length / 3;
  const tail = { t: s.t, c: s.c, w: s.w, p: s.p.slice(Math.max(0, (k - 3) * 3)) };
  if (s.t === 'hl') { ctx.clearRect(0, 0, a.pv.live.width, a.pv.live.height); drawStroke(ctx, s, a.pv.scale, a.pv.page.paper === 'dark'); }
  else drawStroke(ctx, tail, a.pv.scale, a.pv.page.paper === 'dark');
}

function end(a, cancelled) {
  const pv = a.pv;
  const ctx = pv.live.getContext('2d');
  if (a.tool === 'text') { if (!cancelled) textAt(pv, a.textAt[0], a.textAt[1]); return; }
  if (a.tool === 'eraser') {
    if (!a.erased) undoStack.pop();
    updateUndoButtons();
    if (a.erased) changed();
    return;
  }
  if (a.tool === 'lasso') {
    ctx.clearRect(0, 0, pv.live.width, pv.live.height);
    if (a.moving) { finishMove(a); return; }
    selectInLasso(pv, a.pts);
    return;
  }
  ctx.clearRect(0, 0, pv.live.width, pv.live.height);
  if (cancelled && a.stroke.p.length < 9) return;
  pushUndo({ kind: 'page', idx: current.pages.indexOf(pv.page) });
  pv.page.strokes.push(a.stroke);
  const bctx = pv.base.getContext('2d');
  if (a.stroke.t === 'hl') paintPage(pv); else drawStroke(bctx, a.stroke, pv.scale, pv.page.paper === 'dark');
  changed();
}

// whole strokes the eraser touches go
function eraseAt(a, x, y) {
  const r = WIDTHS.eraser[prefs.widths.eraser || 0] / 2;
  const page = a.pv.page;
  const keep = [];
  let removed = 0;
  for (const s of page.strokes) {
    let hit = false;
    const reach = r + s.w;
    for (let i = 0; i < s.p.length && !hit; i += 3) {
      const dx = s.p[i] - x, dy = s.p[i + 1] - y;
      if (dx * dx + dy * dy < reach * reach) hit = true;
    }
    if (!hit && s.p.length >= 6) {           // a fast stroke: check the segments too
      for (let i = 3; i < s.p.length && !hit; i += 3) hit = segDist(x, y, s.p[i - 3], s.p[i - 2], s.p[i], s.p[i + 1]) < reach;
    }
    if (hit) removed++; else keep.push(s);
  }
  if (removed) { page.strokes = keep; a.erased += removed; paintPage(a.pv); }
  // the eraser's circle
  const ctx = a.pv.live.getContext('2d');
  ctx.clearRect(0, 0, a.pv.live.width, a.pv.live.height);
  ctx.strokeStyle = 'rgba(120,120,120,0.8)'; ctx.lineWidth = 1.5;
  ctx.beginPath(); ctx.arc(x * a.pv.scale, y * a.pv.scale, r * a.pv.scale, 0, 7); ctx.stroke();
  clearTimeout(a.pv.eraseTimer);
  a.pv.eraseTimer = setTimeout(() => ctx.clearRect(0, 0, a.pv.live.width, a.pv.live.height), 250);
}
function segDist(px, py, ax, ay, bx, by) {
  const dx = bx - ax, dy = by - ay, l = dx * dx + dy * dy;
  let t = l ? ((px - ax) * dx + (py - ay) * dy) / l : 0;
  t = Math.max(0, Math.min(1, t));
  return Math.hypot(px - (ax + t * dx), py - (ay + t * dy));
}

// ---- lasso

function drawLasso(a) {
  const ctx = a.pv.live.getContext('2d'), sc = a.pv.scale;
  ctx.clearRect(0, 0, a.pv.live.width, a.pv.live.height);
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
  const strokes = new Set(), texts = new Set();
  for (const s of pv.page.strokes) {
    let inside = 0; const n = s.p.length / 3;
    for (let i = 0; i < s.p.length; i += 3) if (pointInPoly(s.p[i], s.p[i + 1], poly)) inside++;
    if (inside > n / 2) strokes.add(s);
  }
  for (const t of pv.page.texts) if (pointInPoly(t.x + 10, t.y + 10, poly)) texts.add(t);
  if (!strokes.size && !texts.size) return;
  selection = { pv, strokes, texts, box: null };
  showSelectionBox();
}
function selectionBounds() {
  let x0 = Infinity, y0 = Infinity, x1 = -Infinity, y1 = -Infinity;
  for (const s of selection.strokes) for (let i = 0; i < s.p.length; i += 3) {
    x0 = Math.min(x0, s.p[i] - s.w); y0 = Math.min(y0, s.p[i + 1] - s.w); x1 = Math.max(x1, s.p[i] + s.w); y1 = Math.max(y1, s.p[i + 1] + s.w);
  }
  for (const t of selection.texts) { x0 = Math.min(x0, t.x); y0 = Math.min(y0, t.y); x1 = Math.max(x1, t.x + t.w); y1 = Math.max(y1, t.y + t.s * 1.4); }
  return [x0 - 8, y0 - 8, x1 + 8, y1 + 8];
}
function insideBox(b, x, y) { return b && x >= b[0] && x <= b[2] && y >= b[1] && y <= b[3]; }
function showSelectionBox() {
  if (!selection) return;
  selection.box = selectionBounds();
  const pv = selection.pv, b = selection.box;
  if (!selection.el) { selection.el = el('div', { class: 'selBox' }); pv.div.append(selection.el); }
  const k = pv.div.clientWidth / W;
  Object.assign(selection.el.style, { left: b[0] * k + 'px', top: b[1] * k + 'px', width: (b[2] - b[0]) * k + 'px', height: (b[3] - b[1]) * k + 'px' });
  $('selectionBar').hidden = false;
}
function clearSelection() {
  if (selection && selection.el) selection.el.remove();
  selection = null;
  $('selectionBar').hidden = true;
}
function drawMoving(a) {
  const pv = a.pv, ctx = pv.live.getContext('2d'), sc = pv.scale, dark = pv.page.paper === 'dark';
  if (!a.lifted) { a.lifted = true; paintPage(pv, new Set([...selection.strokes, ...selection.texts])); }
  ctx.clearRect(0, 0, pv.live.width, pv.live.height);
  ctx.save(); ctx.translate(a.dx * sc, a.dy * sc);
  for (const s of selection.strokes) drawStroke(ctx, s, sc, dark);
  for (const t of selection.texts) drawText(ctx, t, sc, dark);
  ctx.restore();
  const k = pv.div.clientWidth / W, b = selection.box;
  selection.el.style.transform = `translate(${a.dx * k}px, ${a.dy * k}px)`;
}
function finishMove(a) {
  const pv = a.pv;
  selection.el.style.transform = '';
  if (Math.abs(a.dx) < 1 && Math.abs(a.dy) < 1) { paintPage(pv); return; }
  pushUndo({ kind: 'page', idx: current.pages.indexOf(pv.page) });
  replaceSelection((s) => { const p = s.p.slice(); for (let i = 0; i < p.length; i += 3) { p[i] += a.dx; p[i + 1] += a.dy; } return Object.assign({}, s, { p }); },
    (t) => Object.assign({}, t, { x: t.x + a.dx, y: t.y + a.dy }));
}
// selected strokes and texts are swapped for changed copies (undo keeps the old ones)
function replaceSelection(fs, ft) {
  const pv = selection.pv, page = pv.page;
  const ns = new Set(), nt = new Set();
  page.strokes = page.strokes.map((s) => { if (!selection.strokes.has(s)) return s; const c = fs(s); ns.add(c); return c; });
  page.texts = page.texts.map((t) => { if (!selection.texts.has(t)) return t; const c = ft(t); nt.add(c); return c; });
  selection.strokes = ns; selection.texts = nt;
  paintPage(pv); showSelectionBox(); changed();
}
function deleteSelection() {
  if (!selection) return;
  const pv = selection.pv;
  pushUndo({ kind: 'page', idx: current.pages.indexOf(pv.page) });
  pv.page.strokes = pv.page.strokes.filter((s) => !selection.strokes.has(s));
  pv.page.texts = pv.page.texts.filter((t) => !selection.texts.has(t));
  clearSelection(); paintPage(pv); changed();
}
$('selDelete').addEventListener('click', deleteSelection);
$('selDone').addEventListener('click', clearSelection);
$('selCopy').addEventListener('click', () => {
  if (!selection) return;
  const pv = selection.pv;
  pushUndo({ kind: 'page', idx: current.pages.indexOf(pv.page) });
  const ns = new Set(), nt = new Set();
  for (const s of selection.strokes) { const p = s.p.slice(); for (let i = 0; i < p.length; i += 3) { p[i] += 30; p[i + 1] += 30; } const c = Object.assign({}, s, { p }); pv.page.strokes.push(c); ns.add(c); }
  for (const t of selection.texts) { const c = Object.assign({}, t, { id: uid(), x: t.x + 30, y: t.y + 30 }); pv.page.texts.push(c); nt.add(c); }
  selection.strokes = ns; selection.texts = nt;
  paintPage(pv); showSelectionBox(); changed();
});
$('selColor').addEventListener('click', async () => {
  if (!selection) return;
  let pick = null;
  await dialog((f) => f.append(el('h2', {}, 'Colour'), el('div', { class: 'row' },
    ...INKS.concat(HIGHLIGHTS).map((c) => el('button', { value: c, class: 'swatch', style: 'background:' + c, 'aria-label': c, onclick: () => { pick = c; } }))),
  buttons(btn('Cancel', 'c'))));
  if (!pick || !selection) return;
  pushUndo({ kind: 'page', idx: current.pages.indexOf(selection.pv.page) });
  replaceSelection((s) => Object.assign({}, s, { c: pick }), (t) => Object.assign({}, t, { c: pick }));
});

// ---- text

function textAt(pv, x, y) {
  const page = pv.page;
  const hit = page.texts.find((t) => x >= t.x && x <= t.x + t.w && y >= t.y && y <= t.y + t.s * 1.3 * Math.max(1, String(t.v).split('\n').length));
  const k = pv.div.clientWidth / W;
  const t = hit || { id: uid(), x, y: y - 12, w: Math.min(600, W - x - 20), s: 28, c: prefs.colors.pen || INKS[0], v: '' };
  if (hit) paintPage(pv, new Set([hit]));
  const ta = el('textarea', { class: 'textEdit', rows: 2 });
  ta.value = t.v;
  Object.assign(ta.style, { left: t.x * k + 'px', top: t.y * k + 'px', width: Math.max(120, t.w * k) + 'px', fontSize: t.s * k + 'px', minHeight: t.s * 1.5 * k + 'px' });
  pv.div.append(ta);
  const grow = () => { ta.style.height = 'auto'; ta.style.height = ta.scrollHeight + 'px'; };
  ta.addEventListener('input', grow);
  setTimeout(() => { ta.focus(); grow(); }, 30);
  let done = false;
  const commit = () => {
    if (done) return; done = true;
    const v = ta.value.replace(/\s+$/, '');
    ta.remove();
    if (v === t.v) { paintPage(pv); return; }
    pushUndo({ kind: 'page', idx: current.pages.indexOf(page) });
    if (hit) page.texts = page.texts.filter((o) => o !== hit);
    if (v) page.texts.push(Object.assign({}, t, { v }));
    paintPage(pv); changed();
  };
  ta.addEventListener('blur', commit);
  ta.addEventListener('keydown', (e) => { if (e.key === 'Escape') { ta.value = t.v; ta.blur(); } });
}

// ---- pages menu and more

$('pagesBtn').addEventListener('click', async () => {
  const visible = pageViews.findIndex((pv) => pv.visible);
  let target = null, action = null;
  const thumbs = el('div', { class: 'thumbs' });
  current.pages.forEach((p, i) => {
    const img = el('img', { alt: 'Page ' + (i + 1) });
    pageThumbnail(current, p, 160).then((u) => { img.src = u; });
    thumbs.append(el('button', { class: 'thumb' + (i === visible ? ' current' : ''), value: 'go', onclick: () => { target = i; } }, img, 'Page ' + (i + 1)));
  });
  const tpl = el('select', {}, ...Object.entries(TEMPLATES).map(([k, v]) => el('option', { value: k }, v)));
  const r = await dialog((f) => f.append(el('h2', {}, 'Pages'), thumbs,
    el('label', {}, 'Paper for new pages', tpl),
    el('div', { class: 'row' }, btn('Add page after this one', 'add'), btn('Duplicate this page', 'dup'), btn('Delete this page', 'del', 'danger')),
    buttons(btn('Close', 'close'))));
  const here = Math.max(0, visible);
  if (r === 'go' && target != null) pageViews[target].div.scrollIntoView({ block: 'start' });
  else if (r === 'add') addPage(here + 1, tpl.value);
  else if (r === 'dup') {
    pushUndo({ kind: 'pages' });
    const copy = JSON.parse(JSON.stringify(current.pages[here])); copy.id = uid();
    current.pages.splice(here + 1, 0, copy); changed(); buildPages();
  } else if (r === 'del') {
    if (current.pages.length === 1) { toast('A notebook keeps at least one page'); return; }
    pushUndo({ kind: 'pages' });
    current.pages.splice(here, 1); changed(); buildPages();
    toast('Page deleted (Undo brings it back)');
  }
  void action;
});

$('moreBtn').addEventListener('click', async () => {
  const visible = Math.max(0, pageViews.findIndex((pv) => pv.visible));
  const r = await dialog((f) => f.append(el('h2', {}, current.title),
    el('div', { class: 'list' },
      btn('Change this page’s paper', 'paper'),
      btn('Export pages as pictures', 'export'),
      btn('Earlier versions (from the Pi)', 'versions'),
      btn('Settings', 'settings')),
    buttons(btn('Close', 'close'))));
  if (r === 'export') { await flushSave(); exportPages(current); }
  else if (r === 'settings') settings();
  else if (r === 'paper') {
    const page = current.pages[visible];
    let template = page.template, paper = page.paper;
    const tpl = el('select', {}, ...Object.entries(TEMPLATES).map(([k, v]) => el('option', { value: k, selected: k === template }, v)));
    const pap = el('select', {}, ...Object.keys(PAPERS).map((k) => el('option', { value: k, selected: k === paper }, k)));
    if (await dialog((f) => f.append(el('h2', {}, 'Paper of page ' + (visible + 1)), el('label', {}, 'Lines', tpl), el('label', {}, 'Colour', pap),
      buttons(btn('Cancel', 'c'), btn('Apply', 'ok', 'primary')))) === 'ok') {
      pushUndo({ kind: 'pages' });
      current.pages[visible] = Object.assign({}, page, { template: tpl.value, paper: pap.value });
      changed(); buildPages();
      pageViews[visible].div.scrollIntoView({ block: 'start' });
    }
  } else if (r === 'versions') versions();
});

async function versions() {
  if (!getKey() || !navigator.onLine) { toast('Earlier versions are on the Pi: connect first'); return; }
  let list;
  try { list = (await api('GET', 'api/notebooks/' + current.id + '/versions')).versions; } catch (e) { toast('The Pi can’t be reached'); return; }
  if (!list.length) { toast('No earlier versions yet'); return; }
  let pick = null;
  const r = await dialog((f) => f.append(el('h2', {}, 'Earlier versions'),
    el('p', { class: 'small' }, 'Opening one puts its pages back. Undo returns to what you have now.'),
    el('div', { class: 'list' }, ...list.slice(0, 40).map((v) => el('button', { value: 'open', onclick: () => { pick = v.rev; } },
      'Version ' + v.rev + ' · ' + new Date(v.saved * 1000).toLocaleString()))),
    buttons(btn('Close', 'close'))));
  if (r !== 'open' || pick == null) return;
  try {
    const old = await api('GET', 'api/notebooks/' + current.id + '/versions/' + pick);
    pushUndo({ kind: 'pages' });
    current.pages = old.pages; changed(); buildPages();
    toast('Version ' + pick + ' is back');
  } catch (e) { toast('Couldn’t load that version'); }
}

// ---- start -----------------------------------------------------------------------------------------

if ('serviceWorker' in navigator) {
  navigator.serviceWorker.register('sw.js').catch(() => {});
}

(async function start() {
  const recs = await dbAll().catch(() => []);
  if (!getKey() && !recs.length) show('keyView');
  else { openLibrary(); }
  if (getKey()) scheduleSync(200); else sync.setState('nokey', 'Not linked to the Pi');
})();
