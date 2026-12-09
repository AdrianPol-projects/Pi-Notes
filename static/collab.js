'use strict';
// Pi Notes: what Sheets and Documents share. One shared Yjs document per file, kept on the Pi (the same rooms,
// links, people and history as presentations), a copy on this device for working offline.
// Nothing here puts anyone's words into HTML: every element is made with el() and textContent.

const LOCAL = { local: true };
const KEY_STORE = 'pinotes.key';
const $ = (id) => document.getElementById(id);
const clamp = (v, a, b) => Math.max(a, Math.min(b, v));
const uid = () => (crypto.randomUUID ? crypto.randomUUID().replace(/-/g, '').slice(0, 12) : Math.random().toString(36).slice(2, 14));
const PAGE_KIND = document.body.dataset.kind;             // 'sheet' or 'doc'
const KIND_WORD = PAGE_KIND === 'sheet' ? 'sheet' : 'document';
const KIND_PAGE = { slides: '/slides.html', design: '/design', sheet: '/sheets', doc: '/docs' };

function el(tag, attrs, ...kids) {
  const e = document.createElement(tag);
  if (attrs) {
    for (const [k, v] of Object.entries(attrs)) {
      if (v == null || v === false) continue;
      if (k === 'class') e.className = v;
      else if (k === 'text') e.textContent = v;
      else if (k === 'style' && typeof v === 'object') Object.assign(e.style, v);
      else if (k.startsWith('on') && typeof v === 'function') e.addEventListener(k.slice(2), v);
      else if (k === 'value') e.value = v;
      else if (k === 'checked' || k === 'disabled' || k === 'hidden' || k === 'selected' || k === 'multiple') e[k] = !!v;
      else if (/^[a-z][a-z0-9-]*$/i.test(k) && !/^on/i.test(k) && k !== 'srcdoc') e.setAttribute(k, v === true ? '' : String(v));
    }
  }
  for (const k of kids.flat()) if (k != null && k !== false) e.append(k instanceof Node ? k : String(k));
  return e;
}
function button(label, onclick, cls, attrs) {
  const b = el('button', Object.assign({ type: 'button', class: cls || '' }, attrs || {}), label);
  if (onclick) b.addEventListener('click', onclick);
  return b;
}
let toastTimer = 0;
function toast(msg, ms) {
  const t = $('toast');
  t.textContent = msg;
  t.hidden = false;
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => { t.hidden = true; }, ms || 2600);
}
function modal(o) {
  const back = el('div', { class: 'modalBack' });
  const box = el('div', { class: 'modal' + (o.wide ? ' wide' : '') + (o.cls ? ' ' + o.cls : ''), role: 'dialog', 'aria-modal': 'true' });
  if (o.title) box.append(el('h2', { text: o.title }));
  const body = el('div', { class: 'body' }, o.body || []);
  box.append(body);
  let closed = false;
  const close = () => {
    if (closed) return;
    closed = true;
    back.remove();
    document.removeEventListener('keydown', onKey, true);
    if (o.onclose) o.onclose();
  };
  if (o.buttons && o.buttons.length) {
    const row = el('div', { class: 'buttons' });
    for (const [label, fn, cls] of o.buttons) row.append(button(label, async () => { const r = fn ? await fn() : undefined; if (r !== false) close(); }, cls || ''));
    body.append(row);
  }
  back.append(box);
  back.addEventListener('pointerdown', (e) => { if (e.target === back && !o.sticky) close(); });
  const onKey = (e) => {
    if (e.key === 'Escape') { e.stopPropagation(); close(); }
    else if (e.key === 'Enter' && o.enter && !(e.target instanceof HTMLTextAreaElement)) { e.preventDefault(); e.stopPropagation(); Promise.resolve(o.enter()).then((r) => { if (r !== false) close(); }); }
  };
  document.addEventListener('keydown', onKey, true);
  document.body.append(back);
  const first = box.querySelector('input, select, textarea');
  if (first && o.focus !== false) setTimeout(() => { first.focus(); if (first.select && first.type === 'text') first.select(); }, 30);
  return { close, box, body };
}
function ask(title, label, value, opts) {
  return new Promise((resolve) => {
    const input = el('input', { type: (opts && opts.type) || 'text', value: value || '', maxlength: (opts && opts.max) || 200 });
    let done = false;
    const ok = () => { done = true; resolve(input.value); };
    modal({ title, body: [el('label', {}, label || '', input)], enter: ok, buttons: [['Cancel', null], [(opts && opts.ok) || 'OK', ok, 'primary']], onclose: () => { if (!done) resolve(null); } });
  });
}
function confirmBox(title, text, ok, danger) {
  return new Promise((resolve) => {
    let done = false;
    modal({ title, body: [el('p', { text })], buttons: [['Cancel', null], [ok || 'OK', () => { done = true; resolve(true); }, danger ? 'dangerCloth' : 'primary']], onclose: () => { if (!done) resolve(false); } });
  });
}
function download(blob, name) {
  const a = el('a', { href: URL.createObjectURL(blob), download: name });
  document.body.append(a); a.click(); a.remove();
  setTimeout(() => URL.revokeObjectURL(a.href), 60000);
}
async function shareOrDownload(file) {
  if (navigator.canShare && /iPad|iPhone|Macintosh/.test(navigator.userAgent) && 'ontouchend' in document) {
    try { if (navigator.canShare({ files: [file] })) { await navigator.share({ files: [file], title: file.name }); return; } } catch (e) { if (e.name === 'AbortError') return; }
  }
  download(file, file.name);
}
const fileSafe = (s) => String(s || 'Untitled').replace(/[\\/:*?"<>|]+/g, '-').trim().slice(0, 120) || 'Untitled';
function pickFiles(accept, multiple) {
  return new Promise((resolve) => {
    const i = el('input', { type: 'file', accept, hidden: true, multiple: !!multiple });
    i.addEventListener('change', () => { resolve([...(i.files || [])]); i.remove(); });
    i.addEventListener('cancel', () => { resolve([]); i.remove(); });
    document.body.append(i);
    i.click();
  });
}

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
const isMac = /Mac|iPad|iPhone/.test(navigator.platform) || /Mac OS/.test(navigator.userAgent);
const modKey = (e) => (isMac ? e.metaKey : e.ctrlKey);
const K = (k) => (isMac ? k.replace(/Mod\+/g, '⌘').replace(/Shift\+/g, '⇧').replace(/Alt\+/g, '⌥') : k.replace(/Mod\+/g, 'Ctrl+'));

// a colour: a row of common ones, the ones used lately, and any
const SWATCHES = ['#000000', '#434343', '#666666', '#999999', '#cccccc', '#ffffff', '#c00000', '#ff0000', '#ff9900', '#ffd966', '#ffff00', '#93c47d',
  '#00b050', '#00b0f0', '#2747b8', '#0b5394', '#674ea7', '#c27ba0', '#f4cccc', '#fce5cd', '#fff2cc', '#d9ead3', '#d0e0e3', '#cfe2f3', '#d9d2e9', '#ead1dc'];
function colorPop(anchor, current, onPick, opts) {
  opts = opts || {};
  const grid = el('div', { class: 'swatches' });
  let recent = [];
  try { recent = JSON.parse(localStorage.getItem('pinotes.collab.colors') || '[]'); } catch (e) { recent = []; }
  const pick = (c) => {
    closeMenu();
    if (c) { recent = [c, ...recent.filter((x) => x !== c)].slice(0, 8); try { localStorage.setItem('pinotes.collab.colors', JSON.stringify(recent)); } catch (e) { /* */ } }
    onPick(c);
  };
  const sw = (c) => { const b = button('', () => pick(c), 'sw' + (c === current ? ' on' : ''), { 'aria-label': c, title: c }); b.style.background = c; return b; };
  if (opts.none) grid.append(button('∅', () => pick(null), 'sw none', { title: opts.none, 'aria-label': opts.none }));
  for (const c of SWATCHES) grid.append(sw(c));
  const any = el('input', { type: 'color', value: /^#[0-9a-f]{6}$/i.test(current || '') ? current : '#2747b8' });
  any.addEventListener('change', () => pick(any.value));
  openMenu(anchor, [{ node: grid }, recent.length ? { node: el('div', { class: 'swatches' }, ...recent.map(sw)) } : null, { node: el('label', { class: 'anyColor' }, 'Any colour ', any) }]);
}

// ---- who is this -----------------------------------------------------------------------------------
const PRES = { token: null, pid: null, role: null, key: '', me: null };
{
  const m = /^\/s\/([A-Za-z0-9_-]{20,64})\/?$/.exec(location.pathname);
  if (m) PRES.token = m[1];
  else PRES.pid = (location.hash.match(/^#([A-Za-z0-9_-]{6,64})/) || [])[1] || null;
  try { PRES.key = localStorage.getItem(KEY_STORE) || ''; } catch (e) { PRES.key = ''; }
  try { PRES.me = JSON.parse(localStorage.getItem('pinotes.account') || 'null'); } catch (e) { PRES.me = null; }
  if (PRES.token) { try { PRES.pid = localStorage.getItem('pinotes.share.' + PRES.token) || null; } catch (e) { /* */ } }
}
const isOwner = () => !PRES.token;
const isPresOwner = () => PRES.role === 'owner';
const canEdit = () => PRES.role !== 'view' && PRES.role != null;
const authHeaders = () => ({ Authorization: 'Bearer ' + (PRES.token || PRES.key) });
const presApi = (path) => '/api/pres/' + encodeURIComponent(PRES.pid) + path;
async function api(path, opts) {
  const r = await fetch(path, Object.assign({}, opts, { headers: Object.assign({ 'Content-Type': 'application/json' }, authHeaders(), (opts && opts.headers) || {}) }));
  if (!r.ok) throw new Error((await r.text().catch(() => '')) || 'The Pi said no (' + r.status + ')');
  const t = r.headers.get('Content-Type') || '';
  return t.includes('json') ? r.json() : r;
}
const PEOPLE_COLORS = ['#e8590c', '#2f9e44', '#1971c2', '#c2255c', '#6741d9', '#0c8599', '#e67700', '#5c940d', '#d6336c', '#3b5bdb'];
const myColor = (() => { try { let c = localStorage.getItem('pinotes.collab.color'); if (!c) { c = PEOPLE_COLORS[Math.floor(Math.random() * PEOPLE_COLORS.length)]; localStorage.setItem('pinotes.collab.color', c); } return c; } catch (e) { return PEOPLE_COLORS[0]; } })();

// ---- the document ----------------------------------------------------------------------------------
const doc = new Y.Doc();
const meta = doc.getMap('meta');
const aw = new YAwareness.Awareness(doc);
const change = (fn) => doc.transact(fn, LOCAL);
let idb = null;
function attachLocalCopy() {
  if (idb || !PRES.pid) return;
  try { idb = new YIndexedDB('pinotes-pres-' + PRES.pid, doc); } catch (e) { idb = null; }
}
const hooks = { synced: [], role: [], people: [] };

// ---- the connection to the Pi ------------------------------------------------------------------
const net = { ws: null, state: 'connecting', synced: false, fatal: null, retry: 1000, timer: 0, everSynced: false };
function wsUrl() { return (location.protocol === 'https:' ? 'wss://' : 'ws://') + location.host + '/api/ws'; }
function connect() {
  if (net.fatal || (net.ws && net.ws.readyState <= 1)) return;
  if (!PRES.token && (!PRES.pid || !PRES.key)) { fatal(!PRES.key ? 'key' : 'nopres'); return; }
  clearTimeout(net.timer);
  let ws;
  try { ws = new WebSocket(wsUrl()); } catch (e) { scheduleReconnect(); return; }
  ws.binaryType = 'arraybuffer';
  net.ws = ws;
  setNetState('connecting');
  ws.onopen = () => ws.send(JSON.stringify(PRES.token ? Object.assign({ t: 'auth', token: PRES.token }, PRES.key ? { key: PRES.key } : {}) : { t: 'auth', key: PRES.key, pres: PRES.pid }));
  ws.onmessage = (e) => {
    if (typeof e.data === 'string') { onControl(JSON.parse(e.data)); return; }
    const data = new Uint8Array(e.data);
    const dec = lib0.decoding.createDecoder(data);
    const kind = lib0.decoding.readVarUint(dec);
    if (kind === 0) {
      const enc = lib0.encoding.createEncoder();
      lib0.encoding.writeVarUint(enc, 0);
      const st = YSync.readSyncMessage(dec, enc, doc, net);
      if (lib0.encoding.length(enc) > 1 && canEdit()) send(lib0.encoding.toUint8Array(enc));
      if (st === YSync.messageYjsSyncStep2 && !net.synced) onSynced();
    } else if (kind === 1) YAwareness.applyAwarenessUpdate(aw, lib0.decoding.readVarUint8Array(dec), net);
  };
  ws.onclose = (e) => {
    if (net.ws !== ws) return;
    net.ws = null; net.synced = false;
    if (e.code === 4401 || e.code === 4403 || e.code === 4404) { if (!net.fatal) fatal(e.code === 4404 ? 'gone' : e.code === 4403 ? 'link-off' : 'link'); return; }
    if (e.code === 4429) net.retry = 60000;
    setNetState('offline');
    scheduleReconnect();
  };
  ws.onerror = () => { /* onclose follows */ };
}
function scheduleReconnect() {
  if (net.fatal) return;
  clearTimeout(net.timer);
  net.timer = setTimeout(connect, net.retry);
  net.retry = Math.min(20000, net.retry * 1.7);
}
function send(bytes) { if (net.ws && net.ws.readyState === 1) { net.ws.send(bytes); return true; } return false; }
function onControl(m) {
  if (m.t === 'hello') {
    PRES.role = m.role;
    if (m.me) { PRES.me = m.me; try { localStorage.setItem('pinotes.account', JSON.stringify(m.me)); } catch (e) { /* */ } }
    aw.setLocalStateField('user', { name: (m.me && m.me.name) || 'Guest', color: (m.me && m.me.color) || myColor });
    if (PRES.token && m.pres) { PRES.pid = m.pres; try { localStorage.setItem('pinotes.share.' + PRES.token, m.pres); } catch (e) { /* */ } }
    attachLocalCopy();
    net.retry = 1000;
    const enc = lib0.encoding.createEncoder();
    lib0.encoding.writeVarUint(enc, 0);
    YSync.writeSyncStep1(enc, doc);
    send(lib0.encoding.toUint8Array(enc));
    sendAwareness([doc.clientID]);
    roleChanged();
    if (m.full) toast('This ' + KIND_WORD + ' is full: it can’t grow any more', 6000);
  } else if (m.t === 'error') {
    if (m.error === 'wait') { net.retry = 60000; return; }
    fatal(m.error);
  } else if (m.t === 'full') toast('This ' + KIND_WORD + ' is full: the change wasn’t kept', 5000);
  else if (m.t === 'role') {
    const was = PRES.role;
    PRES.role = m.role;
    roleChanged();
    if (was !== m.role) toast(m.role === 'view' ? 'You can only look at this now' : m.role === 'owner' ? 'This is yours now' : 'You can edit this now', 5000);
  }
}
function onSynced() {
  const k = meta.get('kind') || 'slides';
  if (k !== PAGE_KIND && !PRES.token && KIND_PAGE[k]) { location.replace(KIND_PAGE[k] + location.hash); return; }
  net.synced = true;
  const first = !net.everSynced;
  net.everSynced = true;
  setNetState('online');
  for (const f of hooks.synced) f(first);
  if (first) afterOpen();
}
function sendAwareness(ids) {
  const enc = lib0.encoding.createEncoder();
  lib0.encoding.writeVarUint(enc, 1);
  lib0.encoding.writeVarUint8Array(enc, YAwareness.encodeAwarenessUpdate(aw, ids));
  send(lib0.encoding.toUint8Array(enc));
}
doc.on('update', (u, origin) => {
  if (origin === net || !canEdit()) return;
  const enc = lib0.encoding.createEncoder();
  lib0.encoding.writeVarUint(enc, 0);
  YSync.writeUpdate(enc, u);
  if (send(lib0.encoding.toUint8Array(enc))) { setNetState('saving'); clearTimeout(net.savedT); net.savedT = setTimeout(() => net.ws && setNetState('online'), 700); }
  else if (!net.fatal) setNetState(navigator.onLine === false ? 'offline' : 'connecting');
  thumbSoon();
});
aw.on('update', ({ added, updated, removed }, origin) => {
  if (origin === 'local' || origin === 'leave') sendAwareness(added.concat(updated, removed));
  peopleChanged();
});
window.addEventListener('online', () => { net.retry = 1000; connect(); });
document.addEventListener('visibilitychange', () => { if (document.visibilityState === 'visible' && !net.ws) { net.retry = 1000; connect(); } else if (document.visibilityState === 'hidden') saveThumbNow(true); });
window.addEventListener('pagehide', () => { YAwareness.removeAwarenessStates(aw, [doc.clientID], 'leave'); });

function setNetState(s) {
  net.state = s;
  const e = $('sync');
  if (!e) return;
  e.textContent = { connecting: 'Connecting…', online: PRES.role === 'view' ? 'View only' : 'Saved on the Pi', saving: 'Saving…', offline: canEdit() ? 'Offline · kept on this device' : 'Offline' }[s] || s;
  e.className = 'sync ' + s;
}
function fatal(kind) {
  net.fatal = kind;
  if (net.ws) try { net.ws.close(); } catch (e) { /* */ }
  const msg = {
    link: ['This link doesn’t work', 'Ask the person who shared it for a new link.'],
    'link-off': ['This link was turned off', 'The owner stopped this link. Ask them for a new one.'],
    gone: ['This ' + KIND_WORD + ' was deleted', 'It isn’t on the Pi any more.'],
    key: ['Open Pi Notes first', 'This device doesn’t have the Pi Notes key yet. Open Pi Notes, enter the key, then open this again.'],
    nopres: ['Nothing chosen', 'Open it from the Pi Notes library (Tools).'],
    noaccess: ['You haven’t been added to this one', 'Ask its owner to add you (Share › People), or to send you a link.'],
  }[kind] || ['Something went wrong', String(kind)];
  if (PRES.token && (kind === 'link' || kind === 'link-off' || kind === 'gone')) {
    try { localStorage.removeItem('pinotes.share.' + PRES.token); } catch (e) { /* */ }
    if (PRES.pid) { try { indexedDB.deleteDatabase('pinotes-pres-' + PRES.pid); } catch (e) { /* */ } }
  }
  const box = $('fatal');
  box.replaceChildren(el('div', { class: 'fatalBox' }, el('h1', { text: msg[0] }), el('p', { text: msg[1] }), isOwner() ? el('a', { href: '/', class: 'buttonLink' }, 'Open Pi Notes') : null));
  box.hidden = false;
}
function roleChanged() {
  const ed = canEdit();
  document.body.classList.toggle('viewer', !ed);
  const vo = $('viewOnly'); if (vo) vo.hidden = ed;
  $('titleInput').readOnly = !ed;
  $('shareBtn').hidden = !isPresOwner();
  $('backBtn').hidden = !isOwner();
  titleChanged();
  for (const f of hooks.role) f();
}

// ---- the title, the people here, sharing -----------------------------------------------------------
const docTitle = () => String(meta.get('title') || (PAGE_KIND === 'sheet' ? 'Untitled sheet' : 'Untitled document'));
function titleChanged() {
  const ti = $('titleInput');
  if (ti && document.activeElement !== ti) ti.value = docTitle();
  document.title = docTitle() + (PAGE_KIND === 'sheet' ? ' · Sheets' : ' · Documents');
}
meta.observe(() => titleChanged());
{
  const ti = $('titleInput');
  ti.addEventListener('change', () => { const v = ti.value.trim().slice(0, 200); if (!canEdit()) return; if (v) change(() => meta.set('title', v)); else ti.value = docTitle(); });
  ti.addEventListener('keydown', (e) => { if (e.key === 'Enter') { e.preventDefault(); ti.blur(); } });
  $('shareBtn').addEventListener('click', () => shareDialog());
  $('backBtn').addEventListener('click', () => backToLibrary());
}
function peopleChanged() {
  const box = $('people');
  if (!box) return;
  const seen = [];
  aw.getStates().forEach((st, id) => { if (id !== doc.clientID && st.user) seen.push(Object.assign({ id }, st.user, { at: st.at })); });
  box.replaceChildren(...seen.slice(0, 6).map((u) => el('span', { class: 'pAvatar', title: u.name, style: { background: u.color } }, (u.name || '?').trim().slice(0, 1).toUpperCase())));
  for (const f of hooks.people) f(seen);
}
const linkOf = (token) => location.origin + '/s/' + token;
async function shareDialog() {
  if (!isPresOwner()) { modal({ title: 'Working together', body: [el('p', { text: 'Everyone with this ' + KIND_WORD + ' open sees the same thing, and every change shows up for the others straight away. Only its owner shares it.' })], buttons: [['OK', null, 'primary']] }); return; }
  let st, mem = null;
  try { st = await api(presApi('/share')); } catch (e) { toast(e.message, 5000); return; }
  try { mem = await api(presApi('/members')); } catch (e) { mem = null; }
  const body = el('div');
  const setMember = async (id, role) => { try { mem = await api(presApi('/members'), { method: 'PUT', body: JSON.stringify({ set: { [id]: role } }) }); draw(); } catch (e) { toast(e.message, 5000); } };
  const av = (u) => el('span', { class: 'pAvatar', style: { background: u.color }, text: (u.name || '?').trim().slice(0, 1).toUpperCase() });
  const draw = () => {
    body.replaceChildren();
    if (mem) {
      const card = el('div', { class: 'card' }, el('h3', { text: 'People' }), el('p', { class: 'hint', text: 'People with their own Pi Notes key find it in their library (Tools).' }));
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
      }
      body.append(card);
    }
    for (const [kind, title, what] of [['edit', 'Can edit', 'They can change everything in it.'], ['view', 'Can look', 'They see it change live, but can’t change it.']]) {
      const tok = st[kind];
      const card = el('div', { class: 'card' }, el('h3', { text: title }), el('p', { class: 'hint', text: what }));
      if (tok) {
        const inp = el('input', { type: 'text', value: linkOf(tok), readonly: true });
        inp.addEventListener('focus', () => inp.select());
        card.append(el('div', { class: 'linkRow' }, inp, button('Copy', async () => { try { await navigator.clipboard.writeText(inp.value); toast('Link copied'); } catch (e) { inp.select(); document.execCommand('copy'); toast('Link copied'); } }, 'primary')));
        card.append(el('div', { class: 'iconRow' },
          navigator.share ? button('Send…', () => navigator.share({ title: docTitle(), url: inp.value }).catch(() => {})) : null,
          button('New link', async () => { if (!await confirmBox('Make a new link?', 'The old link stops working at once.', 'New link')) return; st = await api(presApi('/share'), { method: 'POST', body: JSON.stringify({ kind, action: 'new' }) }); draw(); }),
          button('Turn off', async () => { st = await api(presApi('/share'), { method: 'POST', body: JSON.stringify({ kind, action: 'off' }) }); draw(); }, 'danger')));
      } else card.append(button('Make a link', async () => { try { st = await api(presApi('/share'), { method: 'POST', body: JSON.stringify({ kind, action: 'new' }) }); draw(); } catch (e) { toast(e.message); } }, 'primary'));
      body.append(card);
    }
    body.append(el('p', { class: 'hint', text: 'A link opens only this ' + KIND_WORD + ': never your notebooks or your other files. No key needed.' }));
  };
  draw();
  modal({ title: 'Share “' + docTitle() + '”', body: [body], buttons: [['Done', null, 'primary']], wide: true });
}

// ---- the library's picture of it -----------------------------------------------------------------------
let thumbT = 0, thumbSent = '';
const collab = { thumb: null };            // the page sets collab.thumb() -> a canvas
function thumbSoon() { clearTimeout(thumbT); thumbT = setTimeout(() => saveThumbNow(), 5000); }
async function saveThumbNow(keepalive) {
  if (!isOwner() || !canEdit() || !net.synced || !collab.thumb) return;
  clearTimeout(thumbT);
  let c;
  try { c = collab.thumb(); } catch (e) { return; }
  if (!c) return;
  const b = await new Promise((res) => c.toBlob(res, 'image/jpeg', 0.8));
  if (!b) return;
  const sig = String(b.size);
  if (sig === thumbSent) return;
  try { const r = await fetch(presApi('/thumb'), { method: 'PUT', headers: authHeaders(), body: b, keepalive: !!keepalive && b.size < 60000 }); if (r.ok) thumbSent = sig; } catch (e) { /* later */ }
}
async function backToLibrary() {
  await Promise.race([saveThumbNow(true), new Promise((r) => setTimeout(r, 1500))]);
  location.href = '/';
}

// ---- arriving from the library: a file to bring in, or the share dialog ------------------------------
function handoffTake(pid) {
  return new Promise((resolve) => {
    let rq;
    try { rq = indexedDB.open('pinotes-handoff', 1); } catch (e) { resolve(null); return; }
    rq.onupgradeneeded = () => rq.result.createObjectStore('files');
    rq.onerror = () => resolve(null);
    rq.onsuccess = () => {
      try {
        const tx = rq.result.transaction('files', 'readwrite');
        const st = tx.objectStore('files');
        const g = st.get(pid);
        g.onsuccess = () => { if (g.result) st.delete(pid); };
        tx.oncomplete = () => { rq.result.close(); resolve(g.result || null); };
        tx.onerror = () => resolve(null);
      } catch (e) { resolve(null); }
    };
  });
}
async function afterOpen() {
  const extra = (location.hash.match(/^#[A-Za-z0-9_-]{6,64}:(\w+)/) || [])[1];
  if (extra && PRES.pid) history.replaceState(null, '', location.pathname + location.search + '#' + PRES.pid);
  if (isOwner() && PRES.pid && typeof collab.importFile === 'function') {
    const h = await handoffTake(PRES.pid);
    if (h && h.blob && Date.now() - (h.at || 0) < 3600e3) await collab.importFile(new File([h.blob], h.name || 'file', { type: h.type || h.blob.type || '' }));
  }
  if (extra === 'share') shareDialog();
}
// a copy of it as it is now, in this person's own library
async function copyToMine() {
  try {
    const p = await api('/api/pres', { method: 'POST', headers: PRES.key ? { Authorization: 'Bearer ' + PRES.key } : {}, body: JSON.stringify({ title: docTitle() + ' (copy)', copy: PRES.pid, token: PRES.token || undefined }) });
    toast('Copied: it’s in your library');
    location.href = KIND_PAGE[PAGE_KIND] + '#' + p.id;
    location.reload();
  } catch (e) { toast(e.message, 5000); }
}
function startCollab() {
  if (PRES.token) document.body.classList.add('byLink');
  if (!PRES.token) attachLocalCopy();
  connect();
}
