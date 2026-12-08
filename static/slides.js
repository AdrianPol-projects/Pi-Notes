'use strict';
// Pi Notes slides: the editor. A presentation is a shared Yjs document; everyone with it open edits
// the same document at the same time (the Pi passes the changes around and keeps them).
//
// Who opens it:
//   the owner: /slides.html#<id> (the Pi Notes key, from this device's Pi Notes)
//   a link:    /s/<token> (edit or view; this presentation only, never anything else)
//
// Safety: people with an edit link write things the owner's browser shows, on the owner's own site.
// So nothing here ever puts their words into HTML: every element is made with el() and textContent,
// and the page's Content-Security-Policy allows no inline or foreign scripts.

const LOCAL = { local: true };            // the origin of this device's own changes (undo follows them)
const KEY_STORE = 'pinotes.key';
const $ = (id) => document.getElementById(id);
const clamp = (v, a, b) => Math.max(a, Math.min(b, v));
const uid = () => (crypto.randomUUID ? crypto.randomUUID().replace(/-/g, '').slice(0, 12) : Math.random().toString(36).slice(2, 14));

// ---- elements (never innerHTML) -----------------------------------------------------------------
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
// line icons (drawn here; no outside files)
const ICONS = {
  select: 'M5 3l14 8-6 1.5L10 19z', text: 'M5 6V4h14v2M12 4v16M9 20h6', shape: 'M3 14h8v7H3zM17 7.5a4.5 4.5 0 1 1-9 0 4.5 4.5 0 0 1 9 0z', line: 'M4 20L20 4',
  arrow: 'M4 20L20 4M11 4h9v9', pen: 'M4 20l4-1L19 8l-3-3L5 16zM14 7l3 3', marker: 'M6 21h8M9 17l-3 4M7 17h6l5-12-4-2z', eraser: 'M8 20h12M4 15l9-9 6 6-7 7H8z',
  image: 'M4 5h16v14H4zM4 16l5-5 4 4 3-3 4 4M15.5 9.5a1.5 1.5 0 1 1-3 0 1.5 1.5 0 0 1 3 0z', table: 'M4 5h16v14H4zM4 10h16M4 15h16M10 5v14M15 5v14', chart: 'M5 20V10M10 20V4M15 20v-7M20 20v-4M3 20h18',
  undo: 'M9 14L4 9l5-5M4 9h10a6 6 0 0 1 0 12h-3', redo: 'M15 14l5-5-5-5M20 9H10a6 6 0 0 0 0 12h3', plus: 'M12 5v14M5 12h14', play: 'M7 4l13 8-13 8z', share: 'M16 6l-4-4-4 4M12 2v13M5 12v8h14v-8',
  people: 'M9 11a4 4 0 1 0 0-8 4 4 0 0 0 0 8zM2 21v-1a6 6 0 0 1 12 0v1M16 3.5a4 4 0 0 1 0 7.5M22 21v-1a6 6 0 0 0-4-5.6', format: 'M4 20h4L19 9l-4-4L4 16zM13 7l4 4', layers: 'M12 3l9 5-9 5-9-5zM3 13l9 5 9-5',
  spark: 'M12 3v4M12 17v4M3 12h4M17 12h4M6 6l2.5 2.5M15.5 15.5L18 18M6 18l2.5-2.5M15.5 8.5L18 6', notes: 'M5 4h14v16H5zM8 8h8M8 12h8M8 16h5', grid: 'M4 4h7v7H4zM13 4h7v7h-7zM4 13h7v7H4zM13 13h7v7h-7z',
  close: 'M6 6l12 12M18 6L6 18', back: 'M15 5l-7 7 7 7', more: 'M5 12h.01M12 12h.01M19 12h.01', zoomIn: 'M11 18a7 7 0 1 0 0-14 7 7 0 0 0 0 14zM21 21l-5-5M8 11h6M11 8v6', zoomOut: 'M11 18a7 7 0 1 0 0-14 7 7 0 0 0 0 14zM21 21l-5-5M8 11h6',
  laser: 'M12 12m-3 0a3 3 0 1 0 6 0 3 3 0 1 0-6 0M12 2v4M12 18v4M2 12h4M18 12h4', slide: 'M3 5h18v12H3zM8 21h8M12 17v4', eye: 'M2 12s4-7 10-7 10 7 10 7-4 7-10 7S2 12 2 12zM12 15a3 3 0 1 0 0-6 3 3 0 0 0 0 6z',
  bold: 'M7 5h6a3.5 3.5 0 0 1 0 7H7zM7 12h7a3.5 3.5 0 0 1 0 7H7z', italic: 'M10 5h8M6 19h8M14 5l-4 14', underline: 'M7 4v7a5 5 0 0 0 10 0V4M5 20h14', strike: 'M5 12h14M16 7a4 3 0 0 0-8 0c0 4 8 2 8 6a4 3 0 0 1-8 0',
  alignL: 'M4 6h16M4 10h10M4 14h16M4 18h10', alignC: 'M4 6h16M7 10h10M4 14h16M7 18h10', alignR: 'M4 6h16M10 10h10M4 14h16M10 18h10', alignJ: 'M4 6h16M4 10h16M4 14h16M4 18h16',
  bullets: 'M9 6h11M9 12h11M9 18h11M4.5 6h.01M4.5 12h.01M4.5 18h.01', numbers: 'M10 6h10M10 12h10M10 18h10M4 5l1-1v4M4 14a1 1 0 0 1 2 0c0 1-2 2-2 3h2', color: 'M5 20h14M8 16l4-11 4 11M9.5 12h5',
  fill: 'M5 11l7-7 7 7-7 7zM19 15s2 2.3 2 3.5a2 2 0 0 1-4 0c0-1.2 2-3.5 2-3.5z', lock: 'M6 11h12v9H6zM8 11V8a4 4 0 0 1 8 0v3', link: 'M10 14a4 4 0 0 0 6 0l3-3a4 4 0 0 0-6-6l-1 1M14 10a4 4 0 0 0-6 0l-3 3a4 4 0 0 0 6 6l1-1',
  hand: 'M8 13V5.5a1.5 1.5 0 0 1 3 0V12M11 11V4.5a1.5 1.5 0 0 1 3 0V12M14 11V6.5a1.5 1.5 0 0 1 3 0V15a6 6 0 0 1-6 6h-1a6 6 0 0 1-5-3l-2.5-4.5a1.5 1.5 0 0 1 2.6-1.5L8 14',
  copy: 'M8 8h12v12H8zM4 16V4h12', trash: 'M4 7h16M9 7V4h6v3M6 7l1 13h10l1-13', find: 'M11 18a7 7 0 1 0 0-14 7 7 0 0 0 0 14zM21 21l-5-5',
};
function icon(name, size) {
  const ns = 'http://www.w3.org/2000/svg';
  const s = document.createElementNS(ns, 'svg');
  s.setAttribute('viewBox', '0 0 24 24');
  s.setAttribute('width', size || 20); s.setAttribute('height', size || 20);
  s.setAttribute('class', 'ico');
  s.setAttribute('aria-hidden', 'true');
  const p = document.createElementNS(ns, 'path');
  p.setAttribute('d', ICONS[name] || ICONS.more);
  s.append(p);
  return s;
}

let toastTimer = 0;
function toast(msg, ms) {
  const t = $('toast');
  t.textContent = msg;
  t.hidden = false;
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => { t.hidden = true; }, ms || 2600);
}

// a dialog: { title, body: [nodes], buttons: [[label, fn -> false keeps it open, cls]], wide, onclose }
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
    for (const [label, fn, cls] of o.buttons) {
      row.append(button(label, async () => { const r = fn ? await fn() : undefined; if (r !== false) close(); }, cls || ''));
    }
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
    modal({ title, body: [el('label', {}, label || '', input)], enter: ok,
      buttons: [['Cancel', null], [(opts && opts.ok) || 'OK', ok, 'primary']], onclose: () => { if (!done) resolve(null); } });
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
const fileSafe = (s) => String(s || 'Presentation').replace(/[\\/:*?"<>|]+/g, '-').trim().slice(0, 120) || 'Presentation';

// ---- who is this -----------------------------------------------------------------------------------
const PRES = { token: null, pid: null, role: null, key: '', me: null };
{
  const m = /^\/s\/([A-Za-z0-9_-]{20,64})\/?$/.exec(location.pathname);
  if (m) PRES.token = m[1];
  else PRES.pid = (location.hash.match(/^#([A-Za-z0-9_-]{6,64})/) || [])[1] || null;
  // the key of this device (the main key or a person's own): on a link too, so they're there by their name
  try { PRES.key = localStorage.getItem(KEY_STORE) || ''; } catch (e) { PRES.key = ''; }
  try { PRES.me = JSON.parse(localStorage.getItem('pinotes.account') || 'null'); } catch (e) { PRES.me = null; }
  if (PRES.token) { try { PRES.pid = localStorage.getItem('pinotes.share.' + PRES.token) || null; } catch (e) { /* */ } }
}
const isOwner = () => !PRES.token;                       // came from the library (with a key), not by a link
const isPresOwner = () => PRES.role === 'owner';         // this presentation's owner (or the admin)
const canCreateHere = () => !!(PRES.key && PRES.me && (PRES.me.admin || (PRES.me.perms && PRES.me.perms.create)));
const keyHeaders = () => (PRES.key ? { Authorization: 'Bearer ' + PRES.key } : {});
const canEdit = () => PRES.role !== 'view' && PRES.role != null;
const authHeaders = () => ({ Authorization: 'Bearer ' + (PRES.token || PRES.key) });
const presApi = (path) => '/api/pres/' + encodeURIComponent(PRES.pid) + path;

const PREFS_STORE = 'pinotes.slides.prefs';
const prefs = Object.assign({ list: true, panel: true, notes: true, notesH: 130, grid: false, snap: false, gridSize: 20, guides: true, pointers: true,
  pen: { c: '#2747b8', w: 3 }, hl: { c: '#ffd43b', w: 18 }, name: '', color: '', panelTab: 'format', loop: false, presenter: false }, (() => { try { return JSON.parse(localStorage.getItem(PREFS_STORE)) || {}; } catch (e) { return {}; } })());
function savePrefs() { try { localStorage.setItem(PREFS_STORE, JSON.stringify(prefs)); } catch (e) { /* */ } }
const PEOPLE_COLORS = ['#e8590c', '#2f9e44', '#1971c2', '#c2255c', '#6741d9', '#0c8599', '#e67700', '#5c940d', '#d6336c', '#3b5bdb'];
if (!prefs.color) { prefs.color = PEOPLE_COLORS[Math.floor(Math.random() * PEOPLE_COLORS.length)]; savePrefs(); }

// ---- the document ----------------------------------------------------------------------------------
const doc = new Y.Doc();
const meta = doc.getMap('meta');
const slidesMap = doc.getMap('slides');
const aw = new YAwareness.Awareness(doc);
const undoMgr = new Y.UndoManager([slidesMap, meta], { trackedOrigins: new Set([LOCAL]), captureTimeout: 600 });
window.slidesHistory = { undo: () => doUndo(), redo: () => doRedo() };
const change = (fn) => doc.transact(fn, LOCAL);
let idb = null;
function attachLocalCopy() {
  if (idb || !PRES.pid) return;
  try { idb = new YIndexedDB('pinotes-pres-' + PRES.pid, doc); } catch (e) { idb = null; }
}

// ---- the connection to the Pi ------------------------------------------------------------------
const net = { ws: null, state: 'connecting', synced: false, fatal: null, retry: 1000, timer: 0, sentAt: 0, everSynced: false };
function wsUrl() { return (location.protocol === 'https:' ? 'wss://' : 'ws://') + location.host + '/api/ws'; }
function connect() {
  if (net.fatal || (net.ws && net.ws.readyState <= 1)) return;
  clearTimeout(net.timer);
  let ws;
  try { ws = new WebSocket(wsUrl()); } catch (e) { scheduleReconnect(); return; }
  ws.binaryType = 'arraybuffer';
  net.ws = ws;
  setNetState('connecting');
  ws.onopen = () => {
    ws.send(JSON.stringify(PRES.token ? Object.assign({ t: 'auth', token: PRES.token }, PRES.key ? { key: PRES.key } : {}) : { t: 'auth', key: PRES.key, pres: PRES.pid }));
  };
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
    } else if (kind === 1) {
      YAwareness.applyAwarenessUpdate(aw, lib0.decoding.readVarUint8Array(dec), net);
    }
  };
  ws.onclose = (e) => {
    if (net.ws !== ws) return;
    net.ws = null;
    net.synced = false;
    if (e.code === 4401 || e.code === 4403 || e.code === 4404) { if (!net.fatal) fatal(e.code === 4404 ? 'gone' : e.code === 4403 ? 'link-off' : 'link'); return; }
    if (e.code === 4429) { net.retry = 60000; }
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
function send(bytes) {
  if (net.ws && net.ws.readyState === 1) { net.ws.send(bytes); return true; }
  return false;
}
function onControl(m) {
  if (m.t === 'hello') {
    PRES.role = m.role;
    if (m.me) {
      PRES.me = m.me;
      try { localStorage.setItem('pinotes.account', JSON.stringify(m.me)); } catch (e) { /* */ }
      aw.setLocalStateField('user', { name: m.me.name, color: m.me.color });
    }
    if (PRES.token && m.pres) {
      if (PRES.pid && PRES.pid !== m.pres) { PRES.pid = m.pres; }
      PRES.pid = m.pres;
      try { localStorage.setItem('pinotes.share.' + PRES.token, m.pres); } catch (e) { /* */ }
    }
    attachLocalCopy();
    net.retry = 1000;
    const enc = lib0.encoding.createEncoder();
    lib0.encoding.writeVarUint(enc, 0);
    YSync.writeSyncStep1(enc, doc);
    send(lib0.encoding.toUint8Array(enc));
    sendAwareness([doc.clientID]);
    roleChanged();
    if (m.full) toast('This presentation is full: it can’t grow any more', 6000);
  } else if (m.t === 'error') {
    if (m.error === 'wait') { net.retry = 60000; return; }
    fatal(m.error);
  } else if (m.t === 'full') toast('This presentation is full: the change wasn’t kept', 5000);
  else if (m.t === 'role') {             // the owner changed what this person may do: it applies now
    const was = PRES.role;
    PRES.role = m.role;
    roleChanged();
    if (was !== m.role) toast(m.role === 'view' ? 'You can only look at this now' : m.role === 'owner' ? 'This is yours now' : 'You can edit this now', 5000);
  }
}
// a design opened on the slides page (or the other way round) moves to its own page
const PAGE_KIND = document.body && document.body.dataset.kind === 'design' ? 'design' : 'slides';
function kindCheck() {
  const k = meta.get('kind') === 'design' ? 'design' : 'slides';
  if (k === PAGE_KIND || PRES.token) return false;
  location.replace((k === 'design' ? '/design' : '/slides') + location.hash);
  return true;
}
function onSynced() {
  if (kindCheck()) return;
  net.synced = true;
  net.everSynced = true;
  setNetState('online');
  flushUploads();
  firstContent();
  if (!net.opened && typeof slidesIO !== 'undefined') { net.opened = true; slidesIO.afterOpen(); }
}
function sendAwareness(ids) {
  const enc = lib0.encoding.createEncoder();
  lib0.encoding.writeVarUint(enc, 1);
  lib0.encoding.writeVarUint8Array(enc, YAwareness.encodeAwarenessUpdate(aw, ids));
  send(lib0.encoding.toUint8Array(enc));
}
doc.on('update', (u, origin) => {
  if (origin === net) return;
  if (!canEdit()) return;
  const enc = lib0.encoding.createEncoder();
  lib0.encoding.writeVarUint(enc, 0);
  YSync.writeUpdate(enc, u);
  if (send(lib0.encoding.toUint8Array(enc))) { net.sentAt = Date.now(); setNetState('saving'); clearTimeout(net.savedT); net.savedT = setTimeout(() => net.ws && setNetState('online'), 700); }
  else if (!net.fatal) setNetState(navigator.onLine === false ? 'offline' : 'connecting');
});
aw.on('update', ({ added, updated, removed }, origin) => {
  if (origin !== 'local' && origin !== 'leave') return;
  sendAwareness(added.concat(updated, removed));
});
window.addEventListener('online', () => { net.retry = 1000; connect(); });
document.addEventListener('visibilitychange', () => { if (document.visibilityState === 'visible' && !net.ws) { net.retry = 1000; connect(); } });
window.addEventListener('pagehide', () => { YAwareness.removeAwarenessStates(aw, [doc.clientID], 'leave'); });

function setNetState(s) {
  net.state = s;
  const e = $('sync');
  if (!e) return;
  const label = {
    connecting: 'Connecting…', online: PRES.role === 'view' ? 'View only' : 'Saved on the Pi', saving: 'Saving…',
    offline: canEdit() ? 'Offline · kept on this device' : 'Offline',
  }[s] || s;
  e.textContent = label;
  e.className = 'sync ' + s;
}
function fatal(kind) {
  net.fatal = kind;
  if (net.ws) try { net.ws.close(); } catch (e) { /* */ }
  const msg = {
    link: ['This link doesn’t work', 'Ask the person who shared it for a new link.'],
    'link-off': ['This link was turned off', 'The presentation’s owner stopped this link. Ask them for a new one.'],
    gone: ['This presentation was deleted', 'It isn’t on the Pi any more.'],
    key: ['Open Pi Notes first', 'This device doesn’t have the Pi Notes key yet. Open Pi Notes, enter the key, then open the presentation again.'],
    nopres: ['No presentation chosen', 'Open a presentation from the Pi Notes library.'],
    noaccess: ['You haven’t been added to this one', 'Ask its owner to add you (in Share › People), or to send you a link.'],
  }[kind] || ['Something went wrong', String(kind)];
  if (PRES.token && (kind === 'link' || kind === 'link-off' || kind === 'gone')) {
    // the link is over: what this device kept of it goes too
    try { localStorage.removeItem('pinotes.share.' + PRES.token); } catch (e) { /* */ }
    if (PRES.pid) { try { indexedDB.deleteDatabase('pinotes-pres-' + PRES.pid); } catch (e) { /* */ } }
    if (idb) { try { idb.destroy(); } catch (e) { /* */ } }
  }
  const box = $('fatal');
  box.replaceChildren(el('div', { class: 'fatalBox' }, el('h1', { text: msg[0] }), el('p', { text: msg[1] }),
    isOwner() ? el('a', { href: '/', class: 'buttonLink' }, 'Open Pi Notes') : null));
  box.hidden = false;
}

// ---- reading the document --------------------------------------------------------------------------
const viewCache = new Map();
let orderCache = null;
function order() {
  if (!orderCache) {
    const list = [];
    slidesMap.forEach((s, id) => list.push([s.get('pos') || 0, id]));
    list.sort((a, b) => a[0] - b[0] || (a[1] < b[1] ? -1 : 1));
    orderCache = list.map((x) => x[1]);
  }
  return orderCache;
}
function cellView(c) {
  const v = {};
  c.forEach((val, k) => { v[k] = val instanceof Y.Text ? val.toDelta() : val instanceof Y.AbstractType ? val.toJSON() : val; });
  return v;
}
function objView(o, id) {
  const v = { id };
  o.forEach((val, k) => {
    if (val instanceof Y.Text) v[k] = val.toDelta();
    else if (k === 'rows' && val instanceof Y.Array) v.rows = val.toArray().map((r) => ({ h: r.get('h') || 0, cells: r.get('cells') ? r.get('cells').toArray().map(cellView) : [] }));
    else if (val instanceof Y.AbstractType) v[k] = val.toJSON();
    else v[k] = val;
  });
  v.id = id;
  if (v.x == null) v.x = 0;
  if (v.y == null) v.y = 0;
  if (v.w == null) v.w = 100;
  if (v.h == null) v.h = 50;
  return v;
}
function slideView(id) {
  let v = viewCache.get(id);
  if (v) return v;
  const s = slidesMap.get(id);
  if (!s) return null;
  const objs = [];
  const om = s.get('objs');
  if (om) om.forEach((o, oid) => { if (o instanceof Y.Map) objs.push(objView(o, oid)); });
  objs.sort((a, b) => (a.z || 0) - (b.z || 0) || (a.id < b.id ? -1 : 1));
  const anims = s.get('anims');
  v = { id, bg: s.get('bg') || null, layout: s.get('layout') || '', hidden: !!s.get('hidden'), tr: s.get('tr') || null, adv: s.get('adv') || 0,
    anims: anims instanceof Y.Array ? anims.toArray() : [], objs, pos: s.get('pos') || 0, noDecor: !!s.get('noDecor'), name: s.get('name') || '', dur: s.get('dur') || 0 };
  viewCache.set(id, v);
  return v;
}
function slideY(id) { return slidesMap.get(id) || null; }
function objsY(sid) { const s = slideY(sid || curId); return s ? s.get('objs') : null; }
function objY(id, sid) { const m = objsY(sid); return m ? m.get(id) : null; }
function objOf(id, sid) { const v = slideView(sid || curId); return v ? v.objs.find((o) => o.id === id) : null; }
function notesText(sid) { const s = slideY(sid); return s ? s.get('notes') : null; }
function slideSize() {
  const s = meta.get('size');
  return Array.isArray(s) && s[0] > 50 && s[1] > 50 ? s : [960, 540];
}
function theme() { return themeOf({ theme: meta.get('theme'), themeX: meta.get('themeX') }); }
function footerInfo() { return meta.get('footer') || null; }
function renderEnv(extra) {
  const [W, H] = slideSize();
  const ids = order();
  return Object.assign({ th: theme(), W, H, img: imgFor, footer: footerInfo(), count: ids.length }, extra || {});
}

// ---- writing to the document ---------------------------------------------------------------------
function makeText(delta) {
  const t = new Y.Text();
  if (Array.isArray(delta) && delta.length) t.applyDelta(delta, { sanitize: false });
  return t;
}
function makeObj(plain) {
  const m = new Y.Map();
  for (const [k, v] of Object.entries(plain)) {
    if (k === 'id' || v === undefined) continue;
    if (k === 'text') m.set('text', makeText(v));
    else if (k === 'rows') {
      const rows = new Y.Array();
      rows.push((v || []).map((r) => {
        const rm = new Y.Map();
        rm.set('h', r.h || 0);
        const cells = new Y.Array();
        cells.push((r.cells || []).map((c) => makeCell(c)));
        rm.set('cells', cells);
        return rm;
      }));
      m.set('rows', rows);
    } else m.set(k, v);
  }
  return m;
}
function makeCell(c) {
  const cm = new Y.Map();
  for (const [k, v] of Object.entries(c || {})) {
    if (k === 'text') continue;
    cm.set(k, v);
  }
  cm.set('text', makeText((c && c.text) || []));
  return cm;
}
function makeSlide(plain) {
  const s = new Y.Map();
  for (const [k, v] of Object.entries(plain)) {
    if (k === 'id' || k === 'objs' || k === 'notes' || k === 'anims' || v === undefined) continue;
    s.set(k, v);
  }
  const objs = new Y.Map();
  for (const o of plain.objs || []) objs.set(o.id || uid(), makeObj(o));
  s.set('objs', objs);
  s.set('notes', makeText(plain.notes || []));
  const anims = new Y.Array();
  if (plain.anims && plain.anims.length) anims.push(plain.anims.map((a) => Object.assign({}, a)));
  s.set('anims', anims);
  return s;
}
// a slide as plain data (copy, duplicate, export): its objects keep their ids unless fresh
function slidePlain(id, fresh) {
  const v = slideView(id);
  if (!v) return null;
  const ids = new Map();
  const objs = v.objs.map((o) => { const c = JSON.parse(JSON.stringify(o)); if (fresh) { const n = uid(); ids.set(o.id, n); c.id = n; } return c; });
  if (fresh) { const groups = new Map(); for (const o of objs) if (o.g) { if (!groups.has(o.g)) groups.set(o.g, uid()); o.g = groups.get(o.g); } }
  const anims = v.anims.map((a) => Object.assign({}, a, fresh ? { id: uid(), obj: ids.get(a.obj) || a.obj } : {}));
  const notes = notesText(id);
  return { id: fresh ? uid() : id, bg: v.bg, layout: v.layout, hidden: v.hidden || undefined, tr: v.tr, adv: v.adv || undefined, noDecor: v.noDecor || undefined, dur: v.dur || undefined, name: v.name || undefined, objs, anims, notes: notes ? notes.toDelta() : [] };
}
function posAfter(index) {
  const ids = order();
  const at = (i) => (slideY(ids[i]) ? slideY(ids[i]).get('pos') || 0 : 0);
  if (!ids.length) return 1;
  if (index < 0) return at(0) - 1;
  if (index >= ids.length - 1) return at(ids.length - 1) + 1;
  const a = at(index), b = at(index + 1);
  if (b - a < 1e-9) { renumber(); return posAfter(index); }
  return (a + b) / 2;
}
function renumber() {
  const ids = order();
  change(() => ids.forEach((id, i) => slideY(id).set('pos', i + 1)));
  orderCache = null;
}
function zTop(sid) {
  const v = slideView(sid || curId);
  return v && v.objs.length ? Math.max(...v.objs.map((o) => o.z || 0)) + 1 : 1;
}

// ---- layouts: the slides one can add ---------------------------------------------------------------
// boxes in parts of the slide; ph: what the box is for
const LAYOUTS = {
  title: { name: 'Title slide', objs: [{ ph: 'ctrTitle', x: 0.08, y: 0.24, w: 0.84, h: 0.28, td: { s: 54, al: 'center' }, va: 'bottom' }, { ph: 'sub', x: 0.15, y: 0.56, w: 0.7, h: 0.16, td: { s: 24, al: 'center', c: '@text' }, va: 'top' }] },
  content: { name: 'Title and content', objs: [{ ph: 'title', x: 0.06, y: 0.05, w: 0.88, h: 0.17, td: { s: 38 } }, { ph: 'body', x: 0.06, y: 0.25, w: 0.88, h: 0.67, td: { s: 22 }, va: 'top', list: 'bullet' }] },
  section: { name: 'Section header', objs: [{ ph: 'title', x: 0.08, y: 0.3, w: 0.84, h: 0.24, td: { s: 50 }, va: 'bottom' }, { ph: 'body', x: 0.08, y: 0.57, w: 0.84, h: 0.14, td: { s: 22 }, va: 'top' }] },
  two: { name: 'Two columns', objs: [{ ph: 'title', x: 0.06, y: 0.05, w: 0.88, h: 0.17, td: { s: 38 } }, { ph: 'body', x: 0.06, y: 0.25, w: 0.43, h: 0.67, td: { s: 20 }, va: 'top', list: 'bullet' }, { ph: 'body', x: 0.51, y: 0.25, w: 0.43, h: 0.67, td: { s: 20 }, va: 'top', list: 'bullet' }] },
  compare: { name: 'Comparison', objs: [{ ph: 'title', x: 0.06, y: 0.05, w: 0.88, h: 0.15, td: { s: 36 } }, { ph: 'body', x: 0.06, y: 0.22, w: 0.43, h: 0.09, td: { s: 22, b: true }, va: 'bottom' }, { ph: 'body', x: 0.06, y: 0.32, w: 0.43, h: 0.6, td: { s: 19 }, va: 'top', list: 'bullet' }, { ph: 'body', x: 0.51, y: 0.22, w: 0.43, h: 0.09, td: { s: 22, b: true }, va: 'bottom' }, { ph: 'body', x: 0.51, y: 0.32, w: 0.43, h: 0.6, td: { s: 19 }, va: 'top', list: 'bullet' }] },
  titleOnly: { name: 'Title only', objs: [{ ph: 'title', x: 0.06, y: 0.05, w: 0.88, h: 0.17, td: { s: 38 } }] },
  caption: { name: 'Picture with caption', objs: [{ ph: 'title', x: 0.06, y: 0.12, w: 0.34, h: 0.22, td: { s: 30 }, va: 'bottom' }, { ph: 'pic', x: 0.44, y: 0.08, w: 0.5, h: 0.84 }, { ph: 'body', x: 0.06, y: 0.37, w: 0.34, h: 0.5, td: { s: 17 }, va: 'top' }] },
  quote: { name: 'Quote', objs: [{ ph: 'body', x: 0.12, y: 0.2, w: 0.76, h: 0.42, td: { s: 34, i: true, al: 'center', f: '@head' }, va: 'middle' }, { ph: 'body', x: 0.12, y: 0.66, w: 0.76, h: 0.1, td: { s: 20, al: 'right', c: '@a1' }, va: 'top' }] },
  big: { name: 'Big number', objs: [{ ph: 'title', x: 0.1, y: 0.16, w: 0.8, h: 0.42, td: { s: 120, al: 'center', c: '@a1', b: true }, va: 'bottom' }, { ph: 'body', x: 0.15, y: 0.6, w: 0.7, h: 0.18, td: { s: 26, al: 'center' }, va: 'top' }] },
  agenda: { name: 'Agenda', objs: [{ ph: 'title', x: 0.06, y: 0.05, w: 0.88, h: 0.17, td: { s: 38 } }, { ph: 'body', x: 0.12, y: 0.25, w: 0.76, h: 0.67, td: { s: 26, lh: 1.5 }, va: 'top', list: 'ordered' }] },
  blank: { name: 'Blank', objs: [] },
};
function layoutObjects(key) {
  const L = LAYOUTS[key] || LAYOUTS.blank;
  const [W, H] = slideSize();
  return L.objs.map((p, i) => {
    const o = { id: uid(), type: 'shape', shape: 'rect', ph: p.ph, x: Math.round(p.x * W), y: Math.round(p.y * H), w: Math.round(p.w * W), h: Math.round(p.h * H), z: i + 1, td: Object.assign({}, p.td), va: p.va || 'middle', fit: 'shrink' };
    if (p.ph === 'pic') Object.assign(o, { line: { c: '@text', w: 1, dash: 'dash', op: 0.35 }, text: [], va: 'middle', td: { s: 16, al: 'center' } });
    else o.text = p.list ? [{ insert: '\n', attributes: { list: p.list } }] : [];
    return o;
  });
}
function newSlide(layout, afterIndex) {
  if (!canEdit()) return null;
  const ids = order();
  const at = afterIndex != null ? afterIndex : ids.indexOf(curId);
  const id = uid();
  change(() => slidesMap.set(id, makeSlide({ layout, pos: posAfter(at), objs: layoutObjects(layout) })));
  orderCache = null;
  goSlide(id);
  return id;
}
// a new, empty presentation gets its first slide (once: whoever comes first)
function firstContent() {
  if (!canEdit() || slidesMap.size || meta.get('init')) { afterLoad(); return; }
  change(() => {
    meta.set('init', doc.clientID);
    if (!meta.get('theme')) meta.set('theme', 'paper');
    if (!meta.get('size')) meta.set('size', [960, 540]);
    const id = uid();
    slidesMap.set(id, makeSlide({ layout: 'title', pos: 1, objs: layoutObjects('title') }));
  });
  undoMgr.clear();
  orderCache = null;
  afterLoad();
}

// ---- the current slide, the selection --------------------------------------------------------------
let curId = null;
const sel = new Set();
let tool = 'select';
function goSlide(id, keepFollow) {
  if (!id || !slidesMap.has(id)) return;
  if (!keepFollow && following && !showOn()) stopFollow();
  if (id !== curId) { stopTextEdit(); sel.clear(); }
  curId = id;
  aw.setLocalStateField('slide', id);
  aw.setLocalStateField('sel', []);
  bindNotes();
  requestRender();
  if (typeof slideListChanged === 'function') slideListChanged(true);
  if (typeof refreshPanel === 'function') refreshPanel();
}
function select(ids, add) {
  if (!add) sel.clear();
  const v = slideView(curId);
  if (!v) return;
  for (const id of [].concat(ids)) {
    const o = v.objs.find((x) => x.id === id);
    if (!o) continue;
    const group = o.g ? v.objs.filter((x) => x.g === o.g).map((x) => x.id) : [id];
    if (add && sel.has(id) && ids.length === 1) group.forEach((g) => sel.delete(g));
    else group.forEach((g) => sel.add(g));
  }
  selectionChanged();
}
function selectionChanged() {
  const v = slideView(curId);
  if (v) for (const id of [...sel]) if (!v.objs.some((o) => o.id === id)) sel.delete(id);
  aw.setLocalStateField('sel', [...sel]);
  requestRender();
  if (typeof refreshPanel === 'function') refreshPanel();
  if (typeof buildToolbar === 'function') buildToolbar();
}
function selected() {
  const v = slideView(curId);
  return v ? v.objs.filter((o) => sel.has(o.id)) : [];
}
function setTool(t) {
  if (tool === t) t = 'select';
  stopTextEdit();
  tool = t;
  penGroup = null;
  $('overlay').dataset.tool = t.split(':')[0];
  if (typeof buildToolbar === 'function') buildToolbar();
}

// ---- pictures -------------------------------------------------------------------------------------
const IDB_NAME = 'pinotes-slides';
let idbP = null;
function idbOpen() {
  if (!idbP) {
    idbP = new Promise((resolve, reject) => {
      const r = indexedDB.open(IDB_NAME, 1);
      r.onupgradeneeded = () => { r.result.createObjectStore('assets'); r.result.createObjectStore('pending'); };
      r.onsuccess = () => resolve(r.result);
      r.onerror = () => reject(r.error);
    });
  }
  return idbP;
}
async function idbDo(store, mode, fn) {
  const db = await idbOpen();
  return new Promise((resolve, reject) => {
    const t = db.transaction(store, mode);
    const r = fn(t.objectStore(store));
    t.oncomplete = () => resolve(r && 'result' in r ? r.result : undefined);
    t.onerror = () => reject(t.error);
  });
}
const idbGet = (store, k) => idbDo(store, 'readonly', (s) => s.get(k)).catch(() => null);
const idbPut = (store, k, v) => idbDo(store, 'readwrite', (s) => s.put(v, k)).catch(() => null);
const idbDel = (store, k) => idbDo(store, 'readwrite', (s) => s.delete(k)).catch(() => null);
const idbKeys = (store) => idbDo(store, 'readonly', (s) => s.getAllKeys()).catch(() => []);

function sniff(b) {
  if (b[0] === 0x89 && b[1] === 0x50) return 'image/png';
  if (b[0] === 0xff && b[1] === 0xd8) return 'image/jpeg';
  if (b[0] === 0x47 && b[1] === 0x49) return 'image/gif';
  if (b[0] === 0x52 && b[1] === 0x49 && b[8] === 0x57) return 'image/webp';
  return null;
}
const imgCache = new Map();
const imgTries = new Map();
function imgFor(hash) {
  if (!hash || !/^[0-9a-f]{64}$/.test(hash)) return null;
  let e = imgCache.get(hash);
  if (!e) {
    e = { img: null };
    imgCache.set(hash, e);
    e.p = assetBlob(hash).then(blobImage).then((img) => { e.img = img; viewsChangedAll(); }).catch(() => {
      // the person who added it may still be sending it: ask again a little later, then less often
      e.failed = true;
      const tries = (imgTries.get(hash) || 0) + 1;
      imgTries.set(hash, tries);
      if (tries <= 8) setTimeout(() => { if (imgCache.get(hash) === e) { imgCache.delete(hash); viewsChangedAll(); } }, Math.min(30000, 800 * 2 ** (tries - 1)));
    });
  }
  return e.img;
}
async function assetBlob(hash) {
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
function blobImage(blob) {
  return new Promise((resolve, reject) => {
    const url = URL.createObjectURL(blob);
    const img = new Image();
    img.onload = () => resolve(img);
    img.onerror = () => { URL.revokeObjectURL(url); reject(new Error('bad picture')); };
    img.src = url;
  });
}
async function sha256(buf) {
  const h = await crypto.subtle.digest('SHA-256', buf);
  return [...new Uint8Array(h)].map((b) => b.toString(16).padStart(2, '0')).join('');
}
// a picture file -> a sensible picture (PNG keeps see-through parts, the rest JPEG) and its name
async function preparePicture(file, maxSide) {
  const buf = new Uint8Array(await file.arrayBuffer());
  let type = sniff(buf);
  const big = buf.length > 2.5e6;
  let img;
  try { img = await blobImage(new Blob([buf], { type: file.type || type || 'image/png' })); } catch (e) { throw new Error('That picture can’t be read'); }
  const iw = img.naturalWidth, ih = img.naturalHeight;
  const max = maxSide || 2400;
  if (!type || big || Math.max(iw, ih) > max || type === 'image/gif' && false) {
    const k = Math.min(1, max / Math.max(iw, ih));
    const c = document.createElement('canvas');
    c.width = Math.max(1, Math.round(iw * k)); c.height = Math.max(1, Math.round(ih * k));
    const ctx = c.getContext('2d');
    const alpha = type === 'image/png' || type === 'image/webp' || type === 'image/gif' || /svg/.test(file.type);
    if (!alpha) { ctx.fillStyle = '#fff'; ctx.fillRect(0, 0, c.width, c.height); }
    ctx.drawImage(img, 0, 0, c.width, c.height);
    const out = await new Promise((r) => c.toBlob(r, alpha ? 'image/png' : 'image/jpeg', 0.9));
    const ob = new Uint8Array(await out.arrayBuffer());
    type = alpha ? 'image/png' : 'image/jpeg';
    URL.revokeObjectURL(img.src);
    return { bytes: ob, type, w: c.width, h: c.height };
  }
  URL.revokeObjectURL(img.src);
  return { bytes: buf, type, w: iw, h: ih };
}
// keep a picture here, send it to the Pi (now, or once there's a connection); -> its name
async function storePicture(bytes, type) {
  const hash = await sha256(bytes);
  const blob = new Blob([bytes], { type });
  await idbPut('assets', hash, blob);
  const e = imgCache.get(hash);
  if (!e || !e.img) { const img = await blobImage(blob); imgCache.set(hash, { img }); }
  await idbPut('pending', PRES.pid + '/' + hash, { pid: PRES.pid, hash });
  flushUploads();
  return hash;
}
let uploading = false;
async function flushUploads() {
  if (uploading || !canEdit() || !net.synced) return;
  uploading = true;
  try {
    for (const k of await idbKeys('pending')) {
      const [pid, hash] = String(k).split('/');
      if (pid !== PRES.pid) continue;
      const blob = await idbGet('assets', hash);
      if (!blob) { await idbDel('pending', k); continue; }
      try {
        const r = await fetch(presApi('/assets/' + hash), { method: 'PUT', headers: authHeaders(), body: blob });
        if (r.ok || r.status === 415 || r.status === 413 || r.status === 400) await idbDel('pending', k);
        if (r.status === 413) toast('This presentation has too many pictures', 5000);
      } catch (e) { break; }
    }
  } finally { uploading = false; }
}

// ---- drawing: the slide, the overlay ---------------------------------------------------------------
let zoom = 1, fitZoom = true, dpr = 1;
let raf = 0, needMain = true, needOverlay = true;
let editing = null;                       // { kind: obj|cell, id, quill, binding, host, cell: [r, c] }
let guides = [];                          // smart guides while moving: [{ x } | { y }]
let drag = null;
const thumbDirty = new Set();
function viewsChangedAll() {
  viewCache.clear();
  for (const id of order()) thumbDirty.add(id);
  requestRender();
  scheduleThumbs();
}
function requestRender(overlayOnly) {
  if (!overlayOnly) needMain = true;
  needOverlay = true;
  if (!raf) raf = requestAnimationFrame(frame);
}
function frame() {
  raf = 0;
  if (needMain) { needMain = false; renderMain(); }
  if (needOverlay) { needOverlay = false; renderOverlay(); }
}
function layoutStage() {
  const stage = $('stage');
  if (!stage) return;
  const [W, H] = slideSize();
  if (fitZoom) {
    const r = stage.getBoundingClientRect();
    zoom = clamp(Math.min((r.width - 48) / W, (r.height - 48) / H), 0.1, 6);
  }
  dpr = Math.min(3, window.devicePixelRatio || 1);
  const board = $('board');
  board.style.width = W * zoom + 'px';
  board.style.height = H * zoom + 'px';
  const c = $('slideCanvas');
  const pw = Math.round(W * zoom * dpr), ph = Math.round(H * zoom * dpr);
  if (c.width !== pw || c.height !== ph) { c.width = pw; c.height = ph; }
  c.style.width = W * zoom + 'px';
  c.style.height = H * zoom + 'px';
  const zl = $('zoomLabel');
  if (zl) zl.textContent = Math.round(zoom * 100) + '%';
  requestRender();
}
function setZoom(z, fit) {
  fitZoom = !!fit;
  if (!fit) zoom = clamp(z, 0.1, 6);
  stopTextEdit();
  layoutStage();
}
function renderMain() {
  const v = slideView(curId);
  const c = $('slideCanvas');
  if (!c) return;
  const ctx = c.getContext('2d');
  ctx.setTransform(1, 0, 0, 1, 0, 0);
  ctx.clearRect(0, 0, c.width, c.height);
  if (!v) return;
  const k = zoom * dpr;
  ctx.setTransform(k, 0, 0, k, 0, 0);
  const ids = order();
  drawSlide(ctx, v, renderEnv({ anim: typeof stageAnim === 'function' ? stageAnim(v) : null, hints: true, editing: editing && editing.kind === 'obj' ? editing.id : null, editCell: editing && editing.kind === 'cell' ? [editing.id, editing.cell[0], editing.cell[1]] : null, index: ids.indexOf(curId), px: k }));
  if (prefs.grid) {
    const [W, H] = slideSize();
    ctx.strokeStyle = 'rgba(39,71,184,.14)';
    ctx.lineWidth = 1 / k;
    ctx.beginPath();
    for (let x = prefs.gridSize; x < W; x += prefs.gridSize) { ctx.moveTo(x, 0); ctx.lineTo(x, H); }
    for (let y = prefs.gridSize; y < H; y += prefs.gridSize) { ctx.moveTo(0, y); ctx.lineTo(W, y); }
    ctx.stroke();
  }
}
// selection boxes, handles, others' selections and pointers, guides
function renderOverlay() {
  const ov = $('overlay');
  if (!ov) return;
  const keep = editing ? editing.host : null;
  for (const n of [...ov.children]) if (n !== keep && n.id !== 'inkLive') n.remove();
  const v = slideView(curId);
  if (!v) return;
  const z = zoom;
  // others
  if (prefs.pointers) {
    aw.getStates().forEach((st, cid) => {
      if (cid === doc.clientID || !st || st.slide !== curId || !st.user) return;
      const color = st.user.color || '#888';
      for (const id of st.sel || []) {
        const o = v.objs.find((x) => x.id === id);
        if (!o) continue;
        const b = objBounds(o);
        ov.append(el('div', { class: 'remoteSel', style: { left: b.x * z - 3 + 'px', top: b.y * z - 3 + 'px', width: (b.x2 - b.x) * z + 6 + 'px', height: (b.y2 - b.y) * z + 6 + 'px', borderColor: color } },
          el('span', { class: 'remoteTag', style: { background: color }, text: st.user.name || 'Someone' })));
      }
      if (Array.isArray(st.ptr)) {
        ov.append(el('div', { class: 'remotePtr', style: { left: st.ptr[0] * z + 'px', top: st.ptr[1] * z + 'px', color } }, icon('select', 18), el('span', { style: { background: color }, text: st.user.name || 'Someone' })));
      }
    });
  }
  // mine
  const objs = selected();
  if (objs.length && !(editing && editing.kind === 'cell')) {
    const one = objs.length === 1 ? objs[0] : null;
    const locked = objs.some((o) => o.lock);
    if (one && one.type === 'line') {
      ov.append(el('div', { class: 'lineSel' }));
      for (const [h, x, y] of [['p1', one.x, one.y], ['p2', one.x + one.w, one.y + one.h]]) {
        ov.append(el('div', { class: 'handle end' + (locked ? ' locked' : ''), 'data-h': h, style: { left: x * z + 'px', top: y * z + 'px' } }));
      }
    } else {
      const f = frameOf(objs);
      const box = el('div', { class: 'selBox' + (locked ? ' locked' : '') + (editing ? ' editing' : ''), style: { left: f.x * z + 'px', top: f.y * z + 'px', width: f.w * z + 'px', height: f.h * z + 'px', transform: f.rot ? `rotate(${f.rot}deg)` : '' } });
      if (!locked && !editing && canEdit()) {
        for (const h of ['nw', 'n', 'ne', 'e', 'se', 's', 'sw', 'w']) box.append(el('div', { class: 'handle ' + h, 'data-h': h }));
        box.append(el('div', { class: 'handle rot', 'data-h': 'rot' }));
        if (one && one.type === 'shape') {
          const def = shapeDef(one.shape);
          if (def.adj === 'rad') { const r = (one.rad != null ? one.rad : 0.1667) * Math.min(one.w, one.h); box.append(el('div', { class: 'handle adj', 'data-h': 'adj', style: { left: r * z + 'px', top: '0px' } })); }
          if (def.adj === 'tail') { const [tx, ty] = tailOf(one, one.w, one.h); box.append(el('div', { class: 'handle adj', 'data-h': 'adj', style: { left: tx * z + 'px', top: ty * z + 'px' } })); }
        }
        if (one && one.type === 'table') {
          const L = tableLayout(one, theme());
          L.xs.slice(1, -1).forEach((x, i) => box.append(el('div', { class: 'colGrip', 'data-h': 'col' + i, style: { left: x * z + 'px' } })));
        }
      }
      if (objs.length > 1) for (const o of objs) {
        const b = objBounds(o);
        ov.append(el('div', { class: 'subSel', style: { left: b.x * z + 'px', top: b.y * z + 'px', width: (b.x2 - b.x) * z + 'px', height: (b.y2 - b.y) * z + 'px' } }));
      }
      ov.append(box);
    }
  }
  if (drag && drag.kind === 'marquee' && drag.rect) {
    const r = drag.rect;
    ov.append(el('div', { class: 'marquee', style: { left: r.x * z + 'px', top: r.y * z + 'px', width: r.w * z + 'px', height: r.h * z + 'px' } }));
  }
  if (drag && drag.kind === 'create' && drag.rect) {
    const r = drag.rect;
    ov.append(el('div', { class: 'marquee create', style: { left: r.x * z + 'px', top: r.y * z + 'px', width: r.w * z + 'px', height: r.h * z + 'px' } }));
  }
  for (const g of guides) {
    if (g.x != null) ov.append(el('div', { class: 'guide v', style: { left: g.x * z + 'px' } }));
    else ov.append(el('div', { class: 'guide h', style: { top: g.y * z + 'px' } }));
  }
  if (editing) positionEditor();
}
// the box the selection's handles go round: one object turns with it; several: their bounds
function frameOf(objs) {
  if (objs.length === 1 && objs[0].type !== 'line') { const o = objs[0]; return { x: o.x, y: o.y, w: o.w, h: o.h, rot: o.rot || 0 }; }
  let x = Infinity, y = Infinity, x2 = -Infinity, y2 = -Infinity;
  for (const o of objs) { const b = objBounds(o); x = Math.min(x, b.x); y = Math.min(y, b.y); x2 = Math.max(x2, b.x2); y2 = Math.max(y2, b.y2); }
  return { x, y, w: x2 - x, h: y2 - y, rot: 0 };
}

// ---- the thumbnails (slide list) are drawn a moment after changes -----------------------------------
let thumbT = 0;
function scheduleThumbs() {
  clearTimeout(thumbT);
  thumbT = setTimeout(() => { if (typeof drawThumbs === 'function') drawThumbs(); }, 180);
}

// ---- changes from anyone ----------------------------------------------------------------------------
slidesMap.observeDeep((events) => {
  for (const ev of events) {
    if (ev.target === slidesMap) {
      ev.changes.keys.forEach((_, k) => { viewCache.delete(k); thumbDirty.add(k); });
      orderCache = null;
      continue;
    }
    const sid = ev.path[0];
    if (sid != null) {
      viewCache.delete(sid);
      thumbDirty.add(sid);
      if (ev.path.length === 1 && ev.changes && ev.changes.keys && ev.changes.keys.has('pos')) orderCache = null;
    }
  }
  if (curId && !slidesMap.has(curId)) {
    const ids = order();
    curId = null;
    if (ids.length) goSlide(ids[Math.min(ids.length - 1, lastIndex)]);
  }
  if (sel.size) {
    const v = slideView(curId);
    let gone = false;
    if (v) for (const id of [...sel]) if (!v.objs.some((o) => o.id === id)) { sel.delete(id); gone = true; }
    if (gone) selectionChanged();
  }
  if (editing && !editingStillThere()) stopTextEdit();
  requestRender();
  scheduleThumbs();
  if (typeof slideListChanged === 'function') slideListChanged();
  if (typeof refreshPanelSoon === 'function') refreshPanelSoon();
});
let lastIndex = 0;
meta.observe((ev) => {
  if (ev.keysChanged.has('size')) layoutStage();
  viewsChangedAll();
  if (typeof titleChanged === 'function') titleChanged();
  if (typeof refreshPanelSoon === 'function') refreshPanelSoon();
});
aw.on('change', ({ added, updated, removed }, origin) => {
  if (origin === 'local') return;
  requestRender(true);
  if (typeof peopleChanged === 'function') peopleChanged();
  followTick();
});

// ---- following someone ------------------------------------------------------------------------------
let following = null;
function startFollow(cid) {
  following = cid;
  const st = aw.getStates().get(cid);
  toast('Following ' + ((st && st.user && st.user.name) || 'them') + ' · move to stop', 3000);
  followTick();
  if (typeof peopleChanged === 'function') peopleChanged();
}
function stopFollow() {
  if (following == null) return;
  following = null;
  if (typeof peopleChanged === 'function') peopleChanged();
}
function followTick() {
  if (following == null) return;
  const st = aw.getStates().get(following);
  if (!st) { stopFollow(); return; }
  if (typeof showFollow === 'function' && showFollow(st)) return;
  if (st.slide && st.slide !== curId && slidesMap.has(st.slide)) goSlide(st.slide, true);
}
const showOn = () => typeof showActive === 'function' && showActive();

// ---- pointer: select, move, resize, turn, draw ------------------------------------------------------
function toSlide(e) {
  const r = $('overlay').getBoundingClientRect();
  return [(e.clientX - r.left) / zoom, (e.clientY - r.top) / zoom];
}
function hitTop(x, y) {
  const v = slideView(curId);
  if (!v) return null;
  const tol = 4 / zoom;
  for (let i = v.objs.length - 1; i >= 0; i--) {
    const o = v.objs[i];
    if (o.ph === 'pic' || !o.lock || true) if (hitObject(o, x, y, tol, theme())) return o;
  }
  return null;
}
let lastDown = { t: 0, x: 0, y: 0, id: null };
const touches = new Map();
let pinch = null;
let penGroup = null;
let pointerSent = 0;
function onPointerDown(e) {
  if (e.button > 0 && e.pointerType === 'mouse') return;
  const ov = $('overlay');
  if (e.pointerType === 'touch') {
    touches.set(e.pointerId, [e.clientX, e.clientY]);
    if (touches.size === 2) { startPinch(); if (drag) cancelDrag(); return; }
    if (touches.size > 2) return;
  }
  if (e.pointerType === 'pen') penSeen = true;
  const [x, y] = toSlide(e);
  const hEl = e.target.closest && e.target.closest('[data-h]');
  if (editing && editing.host.contains(e.target)) return;
  if (editing) stopTextEdit();
  if (!canEdit()) {
    const o = hitTop(x, y);
    select(o ? [o.id] : []);
    return;
  }
  ov.setPointerCapture(e.pointerId);
  const now = Date.now();
  const dbl = now - lastDown.t < 380 && Math.hypot(e.clientX - lastDown.x, e.clientY - lastDown.y) < 12;
  lastDown = { t: now, x: e.clientX, y: e.clientY };
  if (hEl) { startHandleDrag(hEl.dataset.h, x, y, e); return; }
  const t = tool.split(':');
  if (t[0] === 'pen' || t[0] === 'hl') { if (e.pointerType === 'touch' && penSeen) { startPan(e); return; } startInk(x, y, e); return; }
  if (t[0] === 'eraser') { drag = { kind: 'erase', id: e.pointerId }; undoMgr.stopCapturing(); eraseAt(x, y); return; }
  if (t[0] === 'shape' || t[0] === 'text' || t[0] === 'line' || t[0] === 'table' || t[0] === 'chart') {
    drag = { kind: 'create', what: t, x0: x, y0: y, rect: null, id: e.pointerId, shift: e.shiftKey };
    return;
  }
  const hit = hitTop(x, y);
  if (dbl && hit) {
    // stop the browser's own mouse-down from taking the focus back from the new editor
    e.preventDefault();
    openObject(hit, x, y, e);
    if (editing) { const q = editing.quill; setTimeout(() => { if (editing && editing.quill === q && !q.hasFocus()) q.focus(); }, 0); }
    return;
  }
  if (hit) {
    const was = sel.has(hit.id) && sel.size === 1;
    if (e.altKey && hit.g && !e.shiftKey) { sel.clear(); sel.add(hit.id); selectionChanged(); }
    else if (!sel.has(hit.id) || e.shiftKey) select([hit.id], e.shiftKey || e.metaKey || e.ctrlKey);
    if (!sel.has(hit.id)) return;
    startMove(x, y, e);
    if (drag && drag.kind === 'move') drag.wasSelected = was;
    return;
  }
  if (e.pointerType === 'touch' && stageScrolls()) { startPan(e); if (!e.shiftKey) select([]); return; }
  if (!e.shiftKey) select([]);
  drag = { kind: 'marquee', x0: x, y0: y, rect: null, id: e.pointerId, add: e.shiftKey };
}
let penSeen = false;
function stageScrolls() { const s = $('stage'); return s.scrollWidth > s.clientWidth + 2 || s.scrollHeight > s.clientHeight + 2; }
function startPan(e) { const s = $('stage'); drag = { kind: 'pan', id: e.pointerId, cx: e.clientX, cy: e.clientY, sx: s.scrollLeft, sy: s.scrollTop }; }
function startPinch() {
  const [a, b] = [...touches.values()];
  pinch = { d: Math.hypot(a[0] - b[0], a[1] - b[1]) || 1, z: zoom };
}
function snapshotSel() {
  const m = new Map();
  for (const o of selected()) m.set(o.id, JSON.parse(JSON.stringify(o)));
  return m;
}
function startMove(x, y, e) {
  if (selected().some((o) => o.lock)) return;
  undoMgr.stopCapturing();
  drag = { kind: 'move', x0: x, y0: y, orig: snapshotSel(), id: e.pointerId, moved: false, alt: e.altKey };
}
function startHandleDrag(h, x, y, e) {
  const objs = selected();
  if (!objs.length || objs.some((o) => o.lock)) return;
  undoMgr.stopCapturing();
  const f = frameOf(objs);
  drag = { kind: h === 'rot' ? 'rotate' : h === 'adj' ? 'adj' : h === 'p1' || h === 'p2' ? 'end' : h.startsWith('col') ? 'col' : 'resize', h, x0: x, y0: y, orig: snapshotSel(), frame: f, id: e.pointerId };
}
function onPointerMove(e) {
  if (e.pointerType === 'touch' && touches.has(e.pointerId)) {
    touches.set(e.pointerId, [e.clientX, e.clientY]);
    if (pinch && touches.size === 2) {
      const [a, b] = [...touches.values()];
      const d = Math.hypot(a[0] - b[0], a[1] - b[1]);
      setZoom(pinch.z * d / pinch.d);
      return;
    }
  }
  const [x, y] = toSlide(e);
  const now = Date.now();
  if (now - pointerSent > 60 && prefs.pointers && e.pointerType !== 'touch') {
    pointerSent = now;
    const [W, H] = slideSize();
    aw.setLocalStateField('ptr', x >= 0 && y >= 0 && x <= W && y <= H ? [Math.round(x), Math.round(y)] : null);
  }
  if (!drag || (drag.id != null && drag.id !== e.pointerId)) { hoverCursor(x, y, e); return; }
  const d = drag;
  if (d.kind === 'pan') { const s = $('stage'); s.scrollLeft = d.sx - (e.clientX - d.cx); s.scrollTop = d.sy - (e.clientY - d.cy); return; }
  if (d.kind === 'ink') { inkMove(e); return; }
  if (d.kind === 'erase') { eraseAt(x, y); return; }
  if (d.kind === 'marquee' || d.kind === 'create') {
    let w = x - d.x0, h = y - d.y0;
    if ((e.shiftKey || d.shift) && d.kind === 'create' && d.what[0] !== 'line') { const s = Math.max(Math.abs(w), Math.abs(h)); w = Math.sign(w || 1) * s; h = Math.sign(h || 1) * s; }
    if (d.kind === 'create' && d.what[0] === 'line') {
      if (e.shiftKey) { const a = Math.round(Math.atan2(h, w) / (Math.PI / 12)) * (Math.PI / 12), len = Math.hypot(w, h); w = Math.cos(a) * len; h = Math.sin(a) * len; }
      d.line = [d.x0, d.y0, w, h];
      d.rect = { x: Math.min(d.x0, d.x0 + w), y: Math.min(d.y0, d.y0 + h), w: Math.abs(w), h: Math.abs(h) };
      drawLinePreview(d);
    } else d.rect = { x: Math.min(d.x0, d.x0 + w), y: Math.min(d.y0, d.y0 + h), w: Math.abs(w), h: Math.abs(h) };
    requestRender(true);
    return;
  }
  d.pending = [x, y, e.shiftKey, e.altKey];
  if (!d.raf) d.raf = requestAnimationFrame(() => { d.raf = 0; if (drag === d && d.pending) applyDrag(d, ...d.pending); });
}
function hoverCursor(x, y, e) {
  const ov = $('overlay');
  if (tool !== 'select' || !canEdit()) return;
  const h = e.target.closest && e.target.closest('[data-h]');
  if (h) return;
  const o = hitTop(x, y);
  ov.style.cursor = o ? (o.lock ? 'default' : 'move') : '';
}
function applyDrag(d, x, y, shift, alt) {
  const dx = x - d.x0, dy = y - d.y0;
  if (d.kind === 'move') {
    if (!d.moved && Math.hypot(dx, dy) * zoom < 3) return;
    if (!d.moved && d.alt) duplicateForDrag(d);
    d.moved = true;
    let mx = dx, my = dy;
    if (shift) { if (Math.abs(dx) > Math.abs(dy)) my = 0; else mx = 0; }
    const objs = [...d.orig.values()];
    const f = frameOf(objs);
    const [sx, sy] = snapMove(f, mx, my, new Set(d.orig.keys()));
    mx += sx; my += sy;
    change(() => {
      for (const o of objs) {
        const m = objY(o.id);
        if (!m) continue;
        m.set('x', round2(o.x + mx));
        m.set('y', round2(o.y + my));
      }
    });
    return;
  }
  if (d.kind === 'resize') { resizeTo(d, x, y, shift, alt); return; }
  if (d.kind === 'rotate') {
    const f = d.frame, cx = f.x + f.w / 2, cy = f.y + f.h / 2;
    let a = (Math.atan2(y - cy, x - cx) - Math.atan2(d.y0 - cy, d.x0 - cx)) * 180 / Math.PI;
    const base = f.rot || 0;
    let target = base + a;
    if (shift) target = Math.round(target / 15) * 15;
    else { const near = Math.round(target / 90) * 90; if (Math.abs(target - near) < 3) target = near; }
    a = target - base;
    rotateSel(d, a);
    return;
  }
  if (d.kind === 'end') {
    const o = [...d.orig.values()][0];
    let px = x, py = y;
    const sx = d.h === 'p1' ? o.x + o.w : o.x, sy = d.h === 'p1' ? o.y + o.h : o.y;
    if (shift) { const a = Math.round(Math.atan2(py - sy, px - sx) / (Math.PI / 12)) * (Math.PI / 12), len = Math.hypot(px - sx, py - sy); px = sx + Math.cos(a) * len; py = sy + Math.sin(a) * len; }
    [px, py] = snapPoint(px, py, new Set([o.id]));
    change(() => {
      const m = objY(o.id);
      if (d.h === 'p1') { m.set('x', round2(px)); m.set('y', round2(py)); m.set('w', round2(sx - px)); m.set('h', round2(sy - py)); }
      else { m.set('w', round2(px - o.x)); m.set('h', round2(py - o.y)); }
    });
    return;
  }
  if (d.kind === 'adj') {
    const o = [...d.orig.values()][0];
    const [lx, ly] = toLocal(o, x, y);
    const def = shapeDef(o.shape);
    change(() => {
      const m = objY(o.id);
      if (def.adj === 'rad') m.set('rad', round2(clamp(lx / Math.min(o.w, o.h), 0, 0.5) * 1000) / 1000);
      else if (def.adj === 'tail') m.set('tail', [round2((lx - o.w / 2) / o.w * 1000) / 1000, round2((ly - o.h / 2) / o.h * 1000) / 1000]);
    });
    return;
  }
  if (d.kind === 'col') {
    const o = [...d.orig.values()][0];
    const i = parseInt(d.h.slice(3), 10);
    const [lx] = toLocal(o, x, y);
    const n = (o.rows && o.rows[0] && o.rows[0].cells.length) || 1;
    let cw = Array.isArray(o.cw) && o.cw.length === n ? o.cw.slice() : Array(n).fill(1 / n);
    const sum = cw.reduce((a, b) => a + b, 0);
    cw = cw.map((v) => v / sum);
    const left = cw.slice(0, i).reduce((a, b) => a + b, 0);
    const pair = cw[i] + cw[i + 1];
    const at = clamp(lx / o.w - left, 0.03, pair - 0.03);
    cw[i] = at; cw[i + 1] = pair - at;
    change(() => objY(o.id).set('cw', cw.map((v) => Math.round(v * 10000) / 10000)));
  }
}
const round2 = (v) => Math.round(v * 100) / 100;
function resizeTo(d, x, y, shift, alt) {
  const f = d.frame, h = d.h;
  const hx = h.includes('e') ? 1 : h.includes('w') ? -1 : 0, hy = h.includes('s') ? 1 : h.includes('n') ? -1 : 0;
  const objs = [...d.orig.values()];
  const one = objs.length === 1 ? objs[0] : null;
  const frameObj = { x: f.x, y: f.y, w: f.w, h: f.h, rot: f.rot };
  const [lx, ly] = toLocal(frameObj, x, y);
  let x0 = 0, x1 = f.w, y0 = 0, y1 = f.h;
  if (hx === 1) x1 = lx; else if (hx === -1) x0 = lx;
  if (hy === 1) y1 = ly; else if (hy === -1) y0 = ly;
  if (alt) { if (hx) { const c = f.w / 2, half = Math.abs((hx === 1 ? x1 : x0) - c); x0 = c - half; x1 = c + half; } if (hy) { const c = f.h / 2, half = Math.abs((hy === 1 ? y1 : y0) - c); y0 = c - half; y1 = c + half; } }
  const keep = shift !== !!(one && one.type === 'image' && hx && hy) || (objs.length > 1 && hx && hy && !shift ? false : false);
  if (keep && hx && hy) {
    const k = Math.max(Math.abs(x1 - x0) / f.w, Math.abs(y1 - y0) / f.h);
    const nw = f.w * k, nh = f.h * k;
    if (hx === 1) x1 = x0 + nw; else x0 = x1 - nw;
    if (hy === 1) y1 = y0 + nh; else y0 = y1 - nh;
    if (alt) { x0 = f.w / 2 - nw / 2; x1 = f.w / 2 + nw / 2; y0 = f.h / 2 - nh / 2; y1 = f.h / 2 + nh / 2; }
  }
  const minS = 4;
  if (x1 - x0 < minS) { if (hx === -1) x0 = x1 - minS; else x1 = x0 + minS; }
  if (y1 - y0 < minS) { if (hy === -1) y0 = y1 - minS; else y1 = y0 + minS; }
  const nw = x1 - x0, nh = y1 - y0;
  const a = (f.rot || 0) * Math.PI / 180;
  const lcx = (x0 + x1) / 2 - f.w / 2, lcy = (y0 + y1) / 2 - f.h / 2;
  const cx = f.x + f.w / 2 + lcx * Math.cos(a) - lcy * Math.sin(a), cy = f.y + f.h / 2 + lcx * Math.sin(a) + lcy * Math.cos(a);
  const nf = { x: cx - nw / 2, y: cy - nh / 2, w: nw, h: nh };
  change(() => {
    if (one) {
      const m = objY(one.id);
      m.set('x', round2(nf.x)); m.set('y', round2(nf.y)); m.set('w', round2(nf.w)); m.set('h', round2(nf.h));
      if (one.tb && hx && !hy) m.set('h', round2(Math.max(nf.h, textHeightFor(Object.assign({}, one, { w: nf.w }), theme()))));
      return;
    }
    const sx = nw / f.w, sy = nh / f.h;
    for (const o of objs) {
      const m = objY(o.id);
      if (!m) continue;
      m.set('x', round2(nf.x + (o.x - f.x) * sx));
      m.set('y', round2(nf.y + (o.y - f.y) * sy));
      m.set('w', round2(o.w * sx));
      m.set('h', round2(o.h * sy));
    }
  });
}
function rotateSel(d, a) {
  const f = d.frame, cx = f.x + f.w / 2, cy = f.y + f.h / 2;
  const r = a * Math.PI / 180, c = Math.cos(r), s = Math.sin(r);
  change(() => {
    for (const o of d.orig.values()) {
      const m = objY(o.id);
      if (!m) continue;
      if (o.type === 'line') {
        const p = [[o.x, o.y], [o.x + o.w, o.y + o.h]].map(([px, py]) => [cx + (px - cx) * c - (py - cy) * s, cy + (px - cx) * s + (py - cy) * c]);
        m.set('x', round2(p[0][0])); m.set('y', round2(p[0][1])); m.set('w', round2(p[1][0] - p[0][0])); m.set('h', round2(p[1][1] - p[0][1]));
        continue;
      }
      const ox = o.x + o.w / 2 - cx, oy = o.y + o.h / 2 - cy;
      const nx = cx + ox * c - oy * s, ny = cy + ox * s + oy * c;
      m.set('x', round2(nx - o.w / 2)); m.set('y', round2(ny - o.h / 2));
      let rot = ((o.rot || 0) + a) % 360;
      if (rot < 0) rot += 360;
      m.set('rot', round2(rot));
    }
  });
}
// smart guides: the moving box's edges and middle against the slide's and other objects'
function snapTargets(skip) {
  const [W, H] = slideSize();
  const xs = [0, W / 2, W], ys = [0, H / 2, H];
  const v = slideView(curId);
  for (const o of v ? v.objs : []) {
    if (skip.has(o.id)) continue;
    const b = objBounds(o);
    xs.push(b.x, (b.x + b.x2) / 2, b.x2);
    ys.push(b.y, (b.y + b.y2) / 2, b.y2);
  }
  return { xs, ys };
}
function snapMove(f, dx, dy, skip) {
  guides = [];
  if (prefs.snap) {
    const g = prefs.gridSize;
    return [Math.round((f.x + dx) / g) * g - (f.x + dx), Math.round((f.y + dy) / g) * g - (f.y + dy)];
  }
  if (!prefs.guides) return [0, 0];
  const { xs, ys } = snapTargets(skip);
  const tol = 6 / zoom;
  const best = (vals, targets) => {
    let b = null;
    for (const v of vals) for (const t of targets) { const d = t - v; if (Math.abs(d) <= tol && (!b || Math.abs(d) < Math.abs(b.d))) b = { d, t }; }
    return b;
  };
  const bx = best([f.x + dx, f.x + dx + f.w / 2, f.x + dx + f.w], xs);
  const by = best([f.y + dy, f.y + dy + f.h / 2, f.y + dy + f.h], ys);
  if (bx) guides.push({ x: bx.t });
  if (by) guides.push({ y: by.t });
  return [bx ? bx.d : 0, by ? by.d : 0];
}
function snapPoint(x, y, skip) {
  guides = [];
  if (prefs.snap) { const g = prefs.gridSize; return [Math.round(x / g) * g, Math.round(y / g) * g]; }
  if (!prefs.guides) return [x, y];
  const { xs, ys } = snapTargets(skip);
  const tol = 6 / zoom;
  let bx = null, by = null;
  for (const t of xs) if (Math.abs(t - x) <= tol && (!bx || Math.abs(t - x) < Math.abs(bx - x))) bx = t;
  for (const t of ys) if (Math.abs(t - y) <= tol && (!by || Math.abs(t - y) < Math.abs(by - y))) by = t;
  if (bx != null) guides.push({ x: bx });
  if (by != null) guides.push({ y: by });
  return [bx != null ? bx : x, by != null ? by : y];
}
function duplicateForDrag(d) {
  // alt-drag: the copies stay, the originals move
  const objs = [...d.orig.values()];
  const z = zTop();
  change(() => {
    const om = objsY();
    objs.forEach((o, i) => { const c = JSON.parse(JSON.stringify(o)); c.id = uid(); c.z = z + i; om.set(c.id, makeObj(c)); });
  });
}
function onPointerUp(e) {
  if (e.pointerType === 'touch') {
    touches.delete(e.pointerId);
    if (touches.size < 2) pinch = null;
  }
  const d = drag;
  if (!d || (d.id != null && d.id !== e.pointerId)) return;
  drag = null;
  if (d.raf) { cancelAnimationFrame(d.raf); if (d.pending) applyDrag(d, ...d.pending); }
  guides = [];
  if (d.kind === 'ink') { finishInk(d); return; }
  if (d.kind === 'move' && !d.moved) {
    // a tap on what was already selected: one object of several, or into its text
    const [x, y] = toSlide(e);
    const hit = hitTop(x, y);
    if (hit && sel.size > 1 && !e.shiftKey && !(hit.g && [...sel].every((id) => (objOf(id) || {}).g === hit.g))) select([hit.id]);
    else if (hit && sel.size === 1 && hit.text && (hit.ph || hit.tb) && e.pointerType !== 'mouse' && d.wasSelected) startTextEdit(hit.id, { x: e.clientX, y: e.clientY });
  }
  if (d.kind === 'move' || d.kind === 'resize' || d.kind === 'rotate' || d.kind === 'end' || d.kind === 'adj' || d.kind === 'col' || d.kind === 'erase') {
    undoMgr.stopCapturing();
    if (d.kind !== 'erase') afterGeometry();
  }
  if (d.kind === 'marquee' && d.rect) {
    const r = d.rect;
    const v = slideView(curId);
    const ids = v.objs.filter((o) => { const b = objBounds(o); return b.x >= r.x && b.y >= r.y && b.x2 <= r.x + r.w && b.y2 <= r.y + r.h; }).map((o) => o.id);
    select(ids, d.add);
  }
  if (d.kind === 'create') createFromDrag(d, e);
  requestRender(true);
}
function cancelDrag() { if (drag && drag.kind === 'ink') clearInkLive(); drag = null; guides = []; requestRender(true); }
// after moving or resizing: text boxes keep fitting their text; lines that were drawn stay put
function afterGeometry() {
  const th = theme();
  change(() => {
    for (const o of selected()) {
      if (o.tb && o.text) {
        const h = textHeightFor(o, th);
        if (Math.abs(h - o.h) > 0.5 && h > o.h) objY(o.id).set('h', round2(h));
      }
      if (o.type === 'table') {
        const L = tableLayout(o, th);
        if (Math.abs(L.h - o.h) > 0.5) objY(o.id).set('h', round2(L.h));
      }
    }
  });
}

// ---- making things ----------------------------------------------------------------------------------
function addObjects(plains, opts) {
  if (!canEdit() || !curId) return [];
  const z = zTop();
  const ids = [];
  change(() => {
    const om = objsY();
    plains.forEach((p, i) => {
      const id = p.id && !om.has(p.id) ? p.id : uid();
      ids.push(id);
      om.set(id, makeObj(Object.assign({}, p, { id, z: z + i })));
    });
  });
  if (!opts || opts.select !== false) select(ids);
  return ids;
}
function defaultShapeStyle(kind) {
  if (kind === 'text') return {};
  return { fill: { t: 'solid', c: '@a1' }, line: { c: '@a1-25', w: 1 }, td: { c: '#ffffff', al: 'center', s: 18 } };
}
function newShape(kind, rect) {
  const [W, H] = slideSize();
  const sq = /ellipse|star|sun|smiley|heart|donut|noSmoking|octagon|pentagon|hexagon|decagon|heptagon|flowChartConnector|mathPlus|mathMultiply|cube|can|teardrop|moon|cloud|pie/.test(kind);
  const w = rect && rect.w > 4 ? rect.w : sq ? 140 : 200, h = rect && rect.h > 4 ? rect.h : sq ? 140 : 120;
  const x = rect && rect.w > 4 ? rect.x : (rect ? rect.x - w / 2 : W / 2 - w / 2), y = rect && rect.h > 4 ? rect.y : (rect ? rect.y - h / 2 : H / 2 - h / 2);
  const o = Object.assign({ type: 'shape', shape: kind, x: round2(x), y: round2(y), w: round2(w), h: round2(h), text: [], va: 'middle' }, defaultShapeStyle(kind));
  if (/callout|Callout/.test(kind)) o.td = { c: '@text', al: 'center', s: 18 }, o.fill = { t: 'solid', c: '@light' }, o.line = { c: '@a1', w: 1.5 };
  if (SHAPES[kind] && SHAPES[kind].open) { o.fill = { t: 'none' }; o.line = { c: '@text', w: 2 }; }
  return o;
}
function newTextBox(x, y, w) {
  const [W] = slideSize();
  const width = w && w > 20 ? w : Math.min(360, W - x - 10);
  return { type: 'shape', shape: 'rect', tb: true, x: round2(x), y: round2(y), w: round2(Math.max(60, width)), h: 34, text: [], va: 'top', fit: 'grow', td: { s: 20 } };
}
function newLine(x, y, w, h, opts) {
  return Object.assign({ type: 'line', x: round2(x), y: round2(y), w: round2(w), h: round2(h), line: Object.assign({ c: '@text', w: 2 }, opts && opts.line), conn: (opts && opts.conn) || 'straight' }, {});
}
function createFromDrag(d, e) {
  const [kind, a, b] = d.what;
  const r = d.rect;
  const small = !r || r.w * zoom < 6 && r.h * zoom < 6;
  clearInkLive();
  let ids = [];
  if (kind === 'text') {
    ids = addObjects([newTextBox(d.x0, d.y0 - 17, small ? null : r.w)]);
    setTool('select');
    startTextEdit(ids[0], { at: 'end' });
    return;
  }
  if (kind === 'shape') ids = addObjects([newShape(a, small ? { x: d.x0, y: d.y0, w: 0, h: 0 } : r)]);
  if (kind === 'line') {
    const [x0, y0, w, h] = small ? [d.x0 - 80, d.y0, 160, 0] : d.line;
    const tail = a === 'arrow' || a === 'double' ? 'triangle' : 'none', head = a === 'double' ? 'triangle' : 'none';
    ids = addObjects([newLine(x0, y0, w, h, { conn: b || 'straight', line: { c: '@text', w: 2, tail, head } })]);
  }
  if (kind === 'table') { setTool('select'); if (typeof insertTableDialog === 'function') insertTableDialog(small ? null : r); return; }
  if (kind === 'chart') { setTool('select'); if (typeof insertChart === 'function') insertChart(a || 'column', small ? null : r); return; }
  if (!prefs.keepTool) setTool('select');
}
function drawLinePreview(d) {
  const c = inkLiveCanvas();
  const ctx = c.getContext('2d');
  ctx.setTransform(1, 0, 0, 1, 0, 0);
  ctx.clearRect(0, 0, c.width, c.height);
  ctx.setTransform(zoom * dpr, 0, 0, zoom * dpr, 0, 0);
  const [x0, y0, w, h] = d.line;
  const [kind, a, b] = d.what;
  drawLineObj(ctx, { x: x0, y: y0, w, h, conn: b || 'straight', line: { c: '@a1', w: 2, tail: a === 'arrow' || a === 'double' ? 'triangle' : 'none', head: a === 'double' ? 'triangle' : 'none' } }, theme());
}

// ---- ink: pen, highlighter, eraser -------------------------------------------------------------------
function inkLiveCanvas() {
  let c = $('inkLive');
  const [W, H] = slideSize();
  if (!c) { c = el('canvas', { id: 'inkLive' }); $('overlay').append(c); }
  const pw = Math.round(W * zoom * dpr), ph = Math.round(H * zoom * dpr);
  if (c.width !== pw || c.height !== ph) { c.width = pw; c.height = ph; c.style.width = W * zoom + 'px'; c.style.height = H * zoom + 'px'; }
  return c;
}
function clearInkLive() { const c = $('inkLive'); if (c) c.getContext('2d').clearRect(0, 0, c.width, c.height); }
function startInk(x, y, e) {
  const hl = tool === 'hl';
  const st = hl ? prefs.hl : prefs.pen;
  drag = { kind: 'ink', id: e.pointerId, hl, c: st.c, w: st.w, pts: [x, y, e.pointerType === 'pen' ? (e.pressure || 0.5) : 0.5] };
  inkDraw();
}
function inkMove(e) {
  const evs = e.getCoalescedEvents ? e.getCoalescedEvents() : [e];
  for (const ev of evs.length ? evs : [e]) {
    const [x, y] = toSlide(ev);
    const p = drag.pts;
    if (Math.hypot(x - p[p.length - 3], y - p[p.length - 2]) * zoom < 1.2) continue;
    p.push(round2(x), round2(y), ev.pointerType === 'pen' ? Math.round((ev.pressure || 0.5) * 100) / 100 : 0.5);
  }
  inkDraw();
}
function inkDraw() {
  const c = inkLiveCanvas();
  const ctx = c.getContext('2d');
  ctx.setTransform(1, 0, 0, 1, 0, 0);
  ctx.clearRect(0, 0, c.width, c.height);
  ctx.setTransform(zoom * dpr, 0, 0, zoom * dpr, 0, 0);
  const d = drag;
  drawInk(ctx, { x: 0, y: 0, w: 1, h: 1, ink: { ow: 1, oh: 1, s: [{ c: d.c, w: d.w, hl: d.hl, p: d.pts }] } }, theme());
}
// the end of a stroke: it becomes an ink object (one pen session's strokes are a group)
function finishInk(d) {
  clearInkLive();
  const p = d.pts;
  if (p.length < 3) return;
  let x0 = Infinity, y0 = Infinity, x1 = -Infinity, y1 = -Infinity;
  for (let i = 0; i < p.length; i += 3) { x0 = Math.min(x0, p[i]); y0 = Math.min(y0, p[i + 1]); x1 = Math.max(x1, p[i]); y1 = Math.max(y1, p[i + 1]); }
  const pad = d.w / 2 + 1;
  x0 -= pad; y0 -= pad; x1 += pad; y1 += pad;
  const w = Math.max(2, x1 - x0), h = Math.max(2, y1 - y0);
  const rel = [];
  for (let i = 0; i < p.length; i += 3) rel.push(round2(p[i] - x0), round2(p[i + 1] - y0), p[i + 2]);
  if (!penGroup) penGroup = uid();
  addObjects([{ type: 'ink', x: round2(x0), y: round2(y0), w: round2(w), h: round2(h), g: penGroup, ink: { ow: round2(w), oh: round2(h), s: [{ c: d.c, w: d.w, hl: d.hl || undefined, p: rel }] } }], { select: false });
}
function eraseAt(x, y) {
  const v = slideView(curId);
  if (!v) return;
  const hit = v.objs.filter((o) => o.type === 'ink' && hitObject(o, x, y, 6 / zoom, theme()));
  if (hit.length) change(() => { const om = objsY(); for (const o of hit) om.delete(o.id); });
}

// ---- opening an object (double click): its text, a cell, a chart's numbers, a picture ---------------
function openObject(o, x, y, e) {
  if (!canEdit() || o.lock) return;
  if (o.type === 'table') { const c = cellAt(o, x, y); if (c) startCellEdit(o.id, c[0], c[1]); return; }
  if (o.type === 'chart') { if (typeof chartDialog === 'function') chartDialog(o.id); return; }
  if (o.type === 'image') { if (typeof cropDialog === 'function') cropDialog(o.id); return; }
  if (o.ph === 'pic') { if (typeof pickPictures === 'function') pickPictures(o.id); return; }
  if (o.type === 'shape') startTextEdit(o.id, { x: e.clientX, y: e.clientY });
}
function cellAt(o, x, y) {
  const [lx, ly] = toLocal(o, x, y);
  const L = tableLayout(o, theme());
  for (let r = 0; r < L.rows.length; r++) {
    const row = L.rows[r];
    if (ly < row.y || ly > row.y + row.h) continue;
    for (let c = 0; c < row.cells.length; c++) if (lx >= row.cells[c].x && lx <= row.cells[c].x + row.cells[c].w) return [r, c];
  }
  return null;
}

// ---- writing text: Quill, on the shared text ----------------------------------------------------------
const QFORMATS = ['bold', 'italic', 'underline', 'strike', 'script', 'link', 'color', 'background', 'font', 'size', 'caps', 'align', 'list', 'indent', 'lh', 'sb', 'sa'];
function editingStillThere() {
  if (!editing) return false;
  const o = objOf(editing.id);
  if (!o) return false;
  if (editing.kind === 'cell') return !!(o.rows && o.rows[editing.cell[0]] && o.rows[editing.cell[0]].cells[editing.cell[1]]);
  return true;
}
function makeQuill(host, look, th, placeholder, bindings) {
  const q = new Quill(host, {
    formats: QFORMATS, placeholder: placeholder || '',
    modules: { toolbar: false, cursors: { hideDelayMs: 3000, transformOnTextChange: true }, keyboard: { bindings: Object.assign({ bold: false, italic: false, underline: false }, bindings || {}) }, clipboard: {} },
  });
  const root = q.root;
  root.style.fontFamily = fontCss(look.f);
  root.style.fontSize = look.s + 'px';
  root.style.color = col(look.c, th) || th.text;
  root.style.fontWeight = look.b ? '700' : '400';
  root.style.fontStyle = look.i ? 'italic' : 'normal';
  root.style.lineHeight = String(look.lh || 1.2);
  root.style.textAlign = look.al || 'left';
  root.style.textTransform = look.caps || 'none';
  root.style.setProperty('--link', col('@link', th) || '#2747b8');
  return q;
}
function startTextEdit(id, opts) {
  if (!canEdit()) return;
  opts = opts || {};
  const o = objOf(id);
  if (!o || o.type !== 'shape' || o.lock) return;
  stopTextEdit();
  const m = objY(id);
  if (!(m.get('text') instanceof Y.Text)) change(() => m.set('text', new Y.Text()));
  const yt = m.get('text');
  const th = theme();
  const host = el('div', { class: 'textHost' });
  const inner = el('div', { class: 'textInner' });
  const qel = el('div');
  inner.append(qel);
  host.append(inner);
  $('overlay').append(host);
  const look = textLook(o, th);
  const q = makeQuill(qel, look, th, o.ph ? hintFor(o) : '', {
    tab: { key: 'Tab', handler: (range, ctx) => { if (ctx.format && ctx.format.list) return true; q.insertText(range.index, '\t', 'user'); return false; } },
  });
  const binding = new QuillBinding(yt, q, aw);
  undoMgr.addTrackedOrigin(binding);
  editing = { kind: 'obj', id, quill: q, binding, host, inner };
  sel.clear(); sel.add(id);
  q.on('text-change', (dl, old, source) => { if (source === 'user') autoGrow(); });
  q.on('editor-change', () => { if (typeof textToolbarSoon === 'function') textToolbarSoon(); });
  q.root.addEventListener('keydown', (e) => {
    if (e.key === 'Escape') { e.preventDefault(); e.stopPropagation(); stopTextEdit(true); }
  });
  positionEditor();
  requestRender();
  q.focus();
  if (opts.at === 'end' || opts.x == null) q.setSelection(q.getLength() - 1, 0, 'user');
  else placeCaret(q, opts.x, opts.y);
  if (opts.select === 'all') q.setSelection(0, q.getLength() - 1, 'user');
  if (opts.type) { const r = q.getSelection(true); q.insertText(r.index, opts.type, 'user'); }
  aw.setLocalStateField('sel', [id]);
  if (typeof buildToolbar === 'function') buildToolbar();
  if (typeof refreshPanel === 'function') refreshPanel();
}
function placeCaret(q, x, y) {
  let range = null;
  if (document.caretRangeFromPoint) range = document.caretRangeFromPoint(x, y);
  else if (document.caretPositionFromPoint) { const p = document.caretPositionFromPoint(x, y); if (p) { range = document.createRange(); range.setStart(p.offsetNode, p.offset); } }
  if (range && q.root.contains(range.startContainer)) {
    const s = window.getSelection();
    s.removeAllRanges(); s.addRange(range);
    q.selection.update('user');
  } else q.setSelection(q.getLength() - 1, 0, 'user');
}
// the editor sits exactly where the slide draws the text
function positionEditor() {
  if (!editing) return;
  const o = objOf(editing.id);
  if (!o) return;
  const th = theme();
  const z = zoom;
  const host = editing.host, inner = editing.inner;
  if (editing.kind === 'cell') {
    const L = tableLayout(o, th);
    const row = L.rows[editing.cell[0]];
    const c = row && row.cells[editing.cell[1]];
    if (!c) return;
    Object.assign(host.style, { left: o.x * z + 'px', top: o.y * z + 'px', width: o.w * z + 'px', height: Math.max(o.h, L.h) * z + 'px', transform: o.rot ? `rotate(${o.rot}deg)` : '' });
    const va = c.cell.va || 'top';
    Object.assign(inner.style, { left: (c.x + 7.2) * z + 'px', top: (row.y + 3.6) * z + 'px', width: (c.w - 14.4) + 'px', height: (row.h - 7.2) + 'px', transform: `scale(${z})`, justifyContent: va === 'middle' ? 'center' : va === 'bottom' ? 'flex-end' : 'flex-start' });
    host.classList.add('cell');
    host.style.setProperty('--cellBox', `${c.x * z}px ${row.y * z}px ${c.w * z}px ${row.h * z}px`);
    if (!editing.ring) { editing.ring = el('div', { class: 'cellRing' }); host.append(editing.ring); }
    Object.assign(editing.ring.style, { left: c.x * z + 'px', top: row.y * z + 'px', width: c.w * z + 'px', height: row.h * z + 'px' });
    return;
  }
  const place = textPlace(o, th);
  if (!place) return;
  Object.assign(host.style, { left: o.x * z + 'px', top: o.y * z + 'px', width: o.w * z + 'px', height: o.h * z + 'px', transform: o.rot ? `rotate(${o.rot}deg)` : '' });
  const [x0, y0, x1, y1] = textBoxOf(o.shape);
  const ins = insetOf(o);
  const boxTop = y0 * o.h + ins[1], boxH = Math.max(4, (y1 - y0) * o.h - ins[1] - ins[3]);
  const s = place.scale || 1;
  const va = o.va || (o.tb ? 'top' : 'middle');
  Object.assign(inner.style, { left: place.x * z + 'px', top: boxTop * z + 'px', width: place.w / s + 'px', height: boxH / s + 'px', transform: `scale(${z * s})`, justifyContent: va === 'middle' ? 'center' : va === 'bottom' ? 'flex-end' : 'flex-start' });
}
function autoGrow() {
  if (!editing) return;
  const o = objOf(editing.id);
  if (!o) return;
  const th = theme();
  if (editing.kind === 'cell') {
    const L = tableLayout(o, th);
    if (Math.abs(L.h - o.h) > 0.5) change(() => objY(o.id).set('h', round2(L.h)));
  } else if (o.tb || o.fit === 'grow') {
    const h = textHeightFor(o, th);
    if (Math.abs(h - o.h) > 0.5 && (o.tb || h > o.h)) change(() => objY(o.id).set('h', round2(h)));
  }
  positionEditor();
  requestRender(true);
}
function stopTextEdit(keepSelection) {
  if (!editing) return;
  const ed = editing;
  editing = null;
  try { ed.binding.destroy(); } catch (e) { /* */ }
  undoMgr.trackedOrigins.delete(ed.binding);
  ed.host.remove();
  aw.setLocalStateField('cursor', null);
  // an empty text box goes away (like PowerPoint)
  const o = objOf(ed.id);
  if (ed.kind === 'obj' && o && o.tb && !o.ph && deltaEmpty(o.text)) {
    change(() => { const om = objsY(); if (om) om.delete(ed.id); });
    sel.delete(ed.id);
  } else if (keepSelection && o) { sel.clear(); sel.add(ed.id); }
  undoMgr.stopCapturing();
  selectionChanged();
  if (typeof buildToolbar === 'function') buildToolbar();
}
function startCellEdit(id, r, c) {
  const o = objOf(id);
  if (!o || !canEdit()) return;
  stopTextEdit();
  const m = objY(id);
  const rows = m.get('rows');
  const cell = rows && rows.get(r) && rows.get(r).get('cells').get(c);
  if (!cell) return;
  if (!(cell.get('text') instanceof Y.Text)) change(() => cell.set('text', new Y.Text()));
  const th = theme();
  const L = tableLayout(o, th);
  const lc = L.rows[r].cells[c];
  const host = el('div', { class: 'textHost' });
  const inner = el('div', { class: 'textInner' });
  const qel = el('div');
  inner.append(qel); host.append(inner);
  $('overlay').append(host);
  const look = textLook(lc.cellObj, th);
  const move = (dr, dc) => {
    const nrow = L.rows.length, ncol = L.ncols;
    let nr = r + dr, nc = c + dc;
    if (nc >= ncol) { nc = 0; nr++; }
    if (nc < 0) { nc = ncol - 1; nr--; }
    if (nr >= nrow && dr >= 0 && dc > 0) { if (typeof tableOp === 'function') tableOp('rowBelow', id, nrow - 1); nr = nrow; }
    if (nr < 0) return false;
    // at once, so the next key already lands in the new cell
    startCellEdit(id, Math.max(0, nr), nc);
    return false;
  };
  const q = makeQuill(qel, look, th, '', {
    tab: { key: 'Tab', handler: () => move(0, 1) },
    stab: { key: 'Tab', shiftKey: true, handler: () => move(0, -1) },
  });
  const binding = new QuillBinding(cell.get('text'), q, aw);
  undoMgr.addTrackedOrigin(binding);
  editing = { kind: 'cell', id, cell: [r, c], quill: q, binding, host, inner };
  sel.clear(); sel.add(id);
  q.on('text-change', (dl, old, source) => { if (source === 'user') autoGrow(); });
  q.on('editor-change', () => { if (typeof textToolbarSoon === 'function') textToolbarSoon(); });
  q.root.addEventListener('keydown', (e) => { if (e.key === 'Escape') { e.preventDefault(); e.stopPropagation(); stopTextEdit(true); } });
  positionEditor();
  requestRender();
  q.focus();
  q.setSelection(q.getLength() - 1, 0, 'user');
  if (typeof buildToolbar === 'function') buildToolbar();
  if (typeof refreshPanel === 'function') refreshPanel();
}

// ---- speaker notes: a Quill of their own ---------------------------------------------------------------
let notesEd = null;
function bindNotes() {
  const box = $('notesEditor');
  if (!box) return;
  if (notesEd) { try { notesEd.binding.destroy(); } catch (e) { /* */ } undoMgr.trackedOrigins.delete(notesEd.binding); notesEd = null; }
  box.replaceChildren();
  const yt = notesText(curId);
  if (!yt) return;
  const qel = el('div');
  box.append(qel);
  const q = new Quill(qel, { formats: ['bold', 'italic', 'underline', 'strike', 'list', 'indent', 'link', 'color'], placeholder: canEdit() ? 'Speaker notes: only you see them while presenting' : '', readOnly: !canEdit(), modules: { toolbar: false, keyboard: { bindings: {} } } });
  const binding = new QuillBinding(yt, q);
  undoMgr.addTrackedOrigin(binding);
  notesEd = { quill: q, binding };
}

// ---- undo, redo ----------------------------------------------------------------------------------------
function doUndo() { if (!canEdit()) return; const ed = editing; undoMgr.undo(); if (ed && !editingStillThere()) stopTextEdit(); requestRender(); }
function doRedo() { if (!canEdit()) return; undoMgr.redo(); requestRender(); }
undoMgr.on('stack-item-added', (e) => { e.stackItem.meta.set('slide', curId); });
undoMgr.on('stack-item-popped', (e) => { const s = e.stackItem.meta.get('slide'); if (s && s !== curId && slidesMap.has(s)) goSlide(s); });

// ---- object actions ----------------------------------------------------------------------------------
function deleteSelection() {
  if (!canEdit() || !sel.size) return;
  const ids = [...sel].filter((id) => !(objOf(id) || {}).lock);
  change(() => {
    const om = objsY();
    for (const id of ids) om.delete(id);
    const an = slideY(curId).get('anims');
    if (an) for (let i = an.length - 1; i >= 0; i--) if (ids.includes(an.get(i).obj)) an.delete(i, 1);
  });
  select([]);
}
function nudge(dx, dy) {
  if (!canEdit()) return;
  const objs = selected().filter((o) => !o.lock);
  if (!objs.length) return;
  change(() => { for (const o of objs) { const m = objY(o.id); m.set('x', round2(o.x + dx)); m.set('y', round2(o.y + dy)); } });
}
function setProps(patch, objs) {
  objs = objs || selected();
  if (!canEdit() || !objs.length) return;
  change(() => {
    for (const o of objs) {
      const m = objY(o.id);
      if (!m) continue;
      for (const [k, v] of Object.entries(typeof patch === 'function' ? patch(o) : patch)) {
        if (v === undefined || v === null) m.delete(k); else m.set(k, v);
      }
    }
  });
}
// a text look for whole boxes (no text being written): the box's own look, and the words lose theirs
const RUN_OF_BOX = { s: 'size', f: 'font', c: 'color', b: 'bold', i: 'italic' };
function setTextLook(patch, objs) {
  objs = (objs || selected()).filter((o) => o.type === 'shape' || o.type === 'table');
  if (!objs.length) return;
  change(() => {
    for (const o of objs) {
      const m = objY(o.id);
      if (o.type === 'table') {
        if (patch.s) { const ts = Object.assign({}, o.ts || {}, { fs: patch.s }); m.set('ts', ts); }
        continue;
      }
      const td = Object.assign({}, m.get('td') || {});
      for (const [k, v] of Object.entries(patch)) { if (v == null) delete td[k]; else td[k] = v; }
      m.set('td', td);
      const yt = m.get('text');
      if (yt instanceof Y.Text && yt.length) {
        const clear = {};
        for (const k of Object.keys(patch)) if (RUN_OF_BOX[k]) clear[RUN_OF_BOX[k]] = null;
        if (patch.al) clear.align = null;
        if (Object.keys(clear).length) yt.format(0, yt.length, clear);
      }
      if (o.tb) { const nv = objView(m, o.id); const h = textHeightFor(nv, theme()); if (h > nv.h || o.tb) m.set('h', round2(h)); }
    }
  });
}
// paragraph looks for whole boxes: on every paragraph's end
function setParaLook(patch, objs) {
  objs = (objs || selected()).filter((o) => o.type === 'shape');
  change(() => {
    for (const o of objs) {
      const yt = objY(o.id).get('text');
      if (!(yt instanceof Y.Text)) continue;
      const s = yt.toString();
      if (!s.endsWith('\n')) yt.insert(s.length, '\n');
      const str = yt.toString();
      for (let i = 0; i < str.length; i++) if (str[i] === '\n') yt.format(i, 1, patch);
    }
  });
}
function reorder(how) {
  const v = slideView(curId);
  if (!v || !sel.size) return;
  const list = v.objs.slice();
  const chosen = list.filter((o) => sel.has(o.id));
  let rest = list.filter((o) => !sel.has(o.id));
  let out;
  if (how === 'front') out = rest.concat(chosen);
  else if (how === 'back') out = chosen.concat(rest);
  else {
    out = list.slice();
    const idx = (o) => out.indexOf(o);
    const seq = how === 'forward' ? chosen.slice().reverse() : chosen;
    for (const o of seq) {
      const i = idx(o), j = how === 'forward' ? i + 1 : i - 1;
      if (j < 0 || j >= out.length || sel.has(out[j].id)) continue;
      out[i] = out[j]; out[j] = o;
    }
  }
  change(() => out.forEach((o, i) => { if ((o.z || 0) !== i + 1) objY(o.id).set('z', i + 1); }));
}
function groupSel() {
  const objs = selected();
  if (objs.length < 2) return;
  const g = uid();
  setProps({ g }, objs);
}
function ungroupSel() { setProps({ g: null }); }
function alignSel(how) {
  const objs = selected().filter((o) => !o.lock);
  if (!objs.length) return;
  const [W, H] = slideSize();
  const f = objs.length === 1 ? { x: 0, y: 0, w: W, h: H } : frameOf(objs);
  change(() => {
    for (const o of objs) {
      const b = objBounds(o);
      let dx = 0, dy = 0;
      if (how === 'left') dx = f.x - b.x;
      if (how === 'center') dx = f.x + f.w / 2 - (b.x + b.x2) / 2;
      if (how === 'right') dx = f.x + f.w - b.x2;
      if (how === 'top') dy = f.y - b.y;
      if (how === 'middle') dy = f.y + f.h / 2 - (b.y + b.y2) / 2;
      if (how === 'bottom') dy = f.y + f.h - b.y2;
      const m = objY(o.id);
      m.set('x', round2(o.x + dx)); m.set('y', round2(o.y + dy));
    }
  });
}
function centerOnSlide(how) {
  const objs = selected().filter((o) => !o.lock);
  if (!objs.length) return;
  const [W, H] = slideSize();
  const f = frameOf(objs);
  const dx = how !== 'v' ? W / 2 - (f.x + f.w / 2) : 0, dy = how !== 'h' ? H / 2 - (f.y + f.h / 2) : 0;
  change(() => { for (const o of objs) { const m = objY(o.id); m.set('x', round2(o.x + dx)); m.set('y', round2(o.y + dy)); } });
}
function distribute(axis) {
  const objs = selected().filter((o) => !o.lock);
  if (objs.length < 3) { toast('Choose three or more things to spread out'); return; }
  const items = objs.map((o) => ({ o, b: objBounds(o) })).sort((a, b) => (axis === 'h' ? a.b.x - b.b.x : a.b.y - b.b.y));
  const first = items[0].b, last = items[items.length - 1].b;
  const total = items.reduce((s, it) => s + (axis === 'h' ? it.b.x2 - it.b.x : it.b.y2 - it.b.y), 0);
  const span = axis === 'h' ? last.x2 - first.x : last.y2 - first.y;
  const gap = (span - total) / (items.length - 1);
  let at = axis === 'h' ? first.x : first.y;
  change(() => {
    for (const it of items) {
      const m = objY(it.o.id);
      if (axis === 'h') { m.set('x', round2(it.o.x + (at - it.b.x))); at += it.b.x2 - it.b.x + gap; }
      else { m.set('y', round2(it.o.y + (at - it.b.y))); at += it.b.y2 - it.b.y + gap; }
    }
  });
}
function flipSel(axis) {
  setProps((o) => (o.type === 'line' ? (axis === 'h' ? { x: o.x + o.w, w: -o.w } : { y: o.y + o.h, h: -o.h }) : (axis === 'h' ? { flipH: !o.flipH || null } : { flipV: !o.flipV || null })));
}
function rotateBy(a) { setProps((o) => (o.type === 'line' ? {} : { rot: (((o.rot || 0) + a) % 360 + 360) % 360 })); }

// ---- copy, cut, paste ---------------------------------------------------------------------------------
const CLIP_STORE = 'pinotes.slides.clip';
function clipWrite(data, text, e) {
  const id = uid();
  const clip = Object.assign({ id, at: Date.now(), from: PRES.pid, text: text || '' }, data);
  try { localStorage.setItem(CLIP_STORE, JSON.stringify(clip)); } catch (err) { toast('Too big to copy'); return; }
  if (e && e.clipboardData) {
    e.clipboardData.setData('text/plain', text || ' ');
    try { e.clipboardData.setData('application/x-pinotes-slides', id); } catch (err) { /* */ }
    e.preventDefault();
  } else if (navigator.clipboard && text) navigator.clipboard.writeText(text).catch(() => {});
}
function clipRead(e) {
  let clip = null;
  try { clip = JSON.parse(localStorage.getItem(CLIP_STORE)); } catch (err) { clip = null; }
  if (!clip) return null;
  if (e && e.clipboardData) {
    const id = e.clipboardData.getData('application/x-pinotes-slides');
    if (id) return id === clip.id ? clip : null;
    const t = e.clipboardData.getData('text/plain');
    if (t && t !== (clip.text || ' ')) return null;
  }
  return clip;
}
function objsText(objs) { return objs.map((o) => (o.text ? deltaText(o.text) : o.rows ? o.rows.map((r) => r.cells.map((c) => deltaText(c.text)).join('\t')).join('\n') : '')).filter(Boolean).join('\n\n'); }
function copySelection(e, cut) {
  const objs = selected();
  if (!objs.length) return false;
  const assets = [...new Set(objs.flatMap((o) => [o.src, o.fill && o.fill.src]).filter(Boolean))];
  const anims = slideView(curId).anims.filter((a) => sel.has(a.obj));
  clipWrite({ kind: 'objs', objs: JSON.parse(JSON.stringify(objs)), anims, assets }, objsText(objs), e);
  if (cut) deleteSelection();
  return true;
}
async function pasteClip(clip) {
  if (!canEdit() || !clip) return;
  if (clip.from && clip.from !== PRES.pid && clip.assets && clip.assets.length) await bringAssets(clip.assets, clip.from);
  if (clip.kind === 'objs') {
    const same = clip.objs.some((o) => objOf(o.id));
    const ids = new Map(), groups = new Map();
    const plains = clip.objs.map((o) => {
      const c = JSON.parse(JSON.stringify(o));
      const n = uid(); ids.set(o.id, n); c.id = n;
      if (c.g) { if (!groups.has(c.g)) groups.set(c.g, uid()); c.g = groups.get(c.g); }
      if (same) { c.x += 16; c.y += 16; }
      return c;
    });
    const added = addObjects(plains);
    if (clip.anims && clip.anims.length) change(() => { const an = slideY(curId).get('anims'); an.push(clip.anims.filter((a) => ids.has(a.obj)).map((a) => Object.assign({}, a, { id: uid(), obj: ids.get(a.obj) }))); });
    if (same) { clip.objs = plains; try { localStorage.setItem(CLIP_STORE, JSON.stringify(clip)); } catch (e) { /* */ } }
    return added;
  }
  if (clip.kind === 'slides') {
    const at = order().indexOf(curId);
    let last = null;
    change(() => {
      clip.slides.forEach((s, i) => {
        const p = JSON.parse(JSON.stringify(s));
        const fresh = freshIds(p);
        fresh.pos = posAfter(at + i);
        last = uid();
        slidesMap.set(last, makeSlide(fresh));
        orderCache = null;
      });
    });
    if (last) goSlide(last);
  }
  return null;
}
// a slide copied in: new ids for its objects (and their animations and groups)
function freshIds(p) {
  const ids = new Map(), groups = new Map();
  for (const o of p.objs || []) { const n = uid(); ids.set(o.id, n); o.id = n; if (o.g) { if (!groups.has(o.g)) groups.set(o.g, uid()); o.g = groups.get(o.g); } }
  p.anims = (p.anims || []).filter((a) => ids.has(a.obj)).map((a) => Object.assign({}, a, { id: uid(), obj: ids.get(a.obj) }));
  return p;
}
// pictures from another presentation: from this device's copy, or (the owner) from the Pi
async function bringAssets(hashes, fromPid) {
  for (const h of hashes) {
    let blob = await idbGet('assets', h);
    if (!blob && isOwner() && fromPid) {
      try { const r = await fetch('/api/pres/' + encodeURIComponent(fromPid) + '/assets/' + h, { headers: authHeaders() }); if (r.ok) { const b = new Uint8Array(await r.arrayBuffer()); const t = sniff(b); if (t) blob = new Blob([b], { type: t }); } } catch (e) { /* */ }
    }
    if (blob) { await idbPut('assets', h, blob); await idbPut('pending', PRES.pid + '/' + h, { pid: PRES.pid, hash: h }); }
  }
  flushUploads();
}
function inTextField(e) {
  const t = e.target;
  return t && (t.isContentEditable || t.tagName === 'INPUT' || t.tagName === 'TEXTAREA' || t.tagName === 'SELECT');
}
document.addEventListener('copy', (e) => { if (inTextField(e) || showOn()) return; if (slideListFocus) { copySlides(e); return; } copySelection(e); });
document.addEventListener('cut', (e) => { if (inTextField(e) || showOn() || !canEdit()) return; if (slideListFocus) { copySlides(e); deleteSlides(); return; } copySelection(e, true); });
document.addEventListener('paste', async (e) => {
  if (inTextField(e) || showOn() || !canEdit()) return;
  const files = [...(e.clipboardData ? e.clipboardData.files : [])].filter((f) => /^image\//.test(f.type));
  const clip = clipRead(e);
  e.preventDefault();
  if (clip) { await pasteClip(clip); return; }
  if (files.length) { insertPictures(files); return; }
  const text = e.clipboardData && e.clipboardData.getData('text/plain');
  if (text && text.trim()) {
    const [W] = slideSize();
    const tb = newTextBox(60, 60, W - 120);
    tb.text = [{ insert: text.replace(/\r\n?/g, '\n').slice(0, 20000) + '\n' }];
    const ids = addObjects([tb]);
    const o = objOf(ids[0]);
    if (o) change(() => objY(o.id).set('h', round2(textHeightFor(o, theme()))));
  }
});
let slideListFocus = false;
function copySlides(e) {
  const ids = typeof chosenSlides === 'function' ? chosenSlides() : [curId];
  const slides = ids.map((id) => slidePlain(id, false)).filter(Boolean);
  const assets = [...new Set(slides.flatMap((s) => s.objs.flatMap((o) => [o.src, o.fill && o.fill.src]).concat(s.bg && s.bg.src ? [s.bg.src] : [])).filter(Boolean))];
  clipWrite({ kind: 'slides', slides, assets }, slides.map((s) => s.objs.map((o) => (o.text ? deltaText(o.text) : '')).join('\n')).join('\n\n'), e);
}

// ---- pictures in ---------------------------------------------------------------------------------------
async function insertPictures(files, placeholderId, asBackground) {
  if (!canEdit()) return;
  const [W, H] = slideSize();
  const list = [...files].filter((f) => /^image\//.test(f.type) || /\.(png|jpe?g|gif|webp|heic|heif|svg)$/i.test(f.name || ''));
  if (!list.length) { toast('Those aren’t pictures'); return; }
  toast(list.length > 1 ? 'Adding ' + list.length + ' pictures…' : 'Adding the picture…', 20000);
  const plains = [];
  let n = 0;
  for (const f of list) {
    try {
      const p = await preparePicture(f);
      const hash = await storePicture(p.bytes, p.type);
      if (asBackground) { change(() => slideY(curId).set('bg', { t: 'img', src: hash, fit: 'cover' })); continue; }
      const ph = placeholderId ? objOf(placeholderId) : null;
      if (ph) {
        // fill the placeholder's box: the picture is cut to it
        const ar = p.w / p.h, br = ph.w / ph.h;
        const crop = ar > br ? { l: (1 - br / ar) / 2, r: (1 - br / ar) / 2 } : { t: (1 - ar / br) / 2, b: (1 - ar / br) / 2 };
        change(() => { const om = objsY(); om.delete(ph.id); om.set(ph.id, makeObj({ type: 'image', src: hash, x: ph.x, y: ph.y, w: ph.w, h: ph.h, z: ph.z, crop, iw: p.w, ih: p.h })); });
        select([ph.id]);
        continue;
      }
      const k = Math.min(1, (W * 0.7) / p.w, (H * 0.7) / p.h);
      const w = round2(p.w * k), h = round2(p.h * k);
      plains.push({ type: 'image', src: hash, x: round2((W - w) / 2 + n * 16), y: round2((H - h) / 2 + n * 16), w, h, iw: p.w, ih: p.h, alt: (f.name || '').replace(/\.[a-z0-9]+$/i, '').slice(0, 120) || undefined });
      n++;
    } catch (e) { toast(e.message || 'That picture can’t be read', 4000); }
  }
  if (plains.length) addObjects(plains);
  $('toast').hidden = true;
}

// ---- keyboard -----------------------------------------------------------------------------------------
const isMac = /Mac|iPad|iPhone/.test(navigator.platform) || /Mac OS/.test(navigator.userAgent);
const modKey = (e) => (isMac ? e.metaKey : e.ctrlKey);
document.addEventListener('keydown', (e) => {
  if (showOn()) return;
  if (document.querySelector('.modalBack')) return;
  const mod = modKey(e);
  const typing = inTextField(e);
  const k = e.key;
  if (mod && (k === 'z' || k === 'Z')) { if (!typing || editing) { e.preventDefault(); if (e.shiftKey) doRedo(); else doUndo(); } return; }
  if (mod && k === 'y') { if (!typing) { e.preventDefault(); doRedo(); } return; }
  if (k === 'F5' || (mod && k === 'Enter')) { e.preventDefault(); if (typeof startShow === 'function') startShow(e.shiftKey ? curId : order()[0]); return; }
  if (typing) {
    if (editing && mod && typeof textShortcut === 'function' && textShortcut(e)) e.preventDefault();
    return;
  }
  if (typeof menuShortcut === 'function' && menuShortcut(e)) { e.preventDefault(); return; }
  if (k === 'Escape') { if (drag) cancelDrag(); else if (tool !== 'select') setTool('select'); else if (sel.size) select([]); return; }
  if (slideListFocus && (k === 'Delete' || k === 'Backspace')) { e.preventDefault(); deleteSlides(); return; }
  if (slideListFocus && (k === 'ArrowDown' || k === 'ArrowUp')) { e.preventDefault(); stepSlide(k === 'ArrowDown' ? 1 : -1); return; }
  if (k === 'PageDown') { e.preventDefault(); stepSlide(1); return; }
  if (k === 'PageUp') { e.preventDefault(); stepSlide(-1); return; }
  if (!sel.size && (k === 'ArrowDown' || k === 'ArrowRight') && !mod) { e.preventDefault(); stepSlide(1); return; }
  if (!sel.size && (k === 'ArrowUp' || k === 'ArrowLeft') && !mod) { e.preventDefault(); stepSlide(-1); return; }
  if (!canEdit()) return;
  if (k === 'Delete' || k === 'Backspace') { e.preventDefault(); deleteSelection(); return; }
  if (k.startsWith('Arrow') && sel.size) {
    e.preventDefault();
    const s = e.shiftKey ? 10 : e.altKey ? 0.5 : 1;
    nudge(k === 'ArrowLeft' ? -s : k === 'ArrowRight' ? s : 0, k === 'ArrowUp' ? -s : k === 'ArrowDown' ? s : 0);
    clearTimeout(nudge.t); nudge.t = setTimeout(() => undoMgr.stopCapturing(), 700);
    return;
  }
  if (k === 'Tab' && !mod) {
    e.preventDefault();
    const v = slideView(curId);
    if (!v || !v.objs.length) return;
    const cur = selected()[0];
    const i = cur ? v.objs.findIndex((o) => o.id === cur.id) : -1;
    const n = (i + (e.shiftKey ? -1 : 1) + v.objs.length) % v.objs.length;
    select([v.objs[n].id]);
    return;
  }
  const one = sel.size === 1 ? selected()[0] : null;
  if (k === 'Enter' && one) {
    e.preventDefault();
    if (one.type === 'shape') startTextEdit(one.id, { at: 'end', select: 'all' });
    else if (one.type === 'table') startCellEdit(one.id, 0, 0);
    else if (one.type === 'chart' && typeof chartDialog === 'function') chartDialog(one.id);
    return;
  }
  // typing with one shape chosen writes into it
  if (one && one.type === 'shape' && !mod && !e.altKey && k.length === 1 && k !== ' ') {
    e.preventDefault();
    startTextEdit(one.id, { at: 'end', type: k });
    return;
  }
  if (!mod && !e.altKey && k.length === 1 && typeof toolShortcut === 'function' && toolShortcut(k)) e.preventDefault();
});
function stepSlide(d) {
  const ids = order();
  const i = ids.indexOf(curId);
  const n = clamp(i + d, 0, ids.length - 1);
  if (n !== i) goSlide(ids[n]);
}
function deleteSlides(ids) {
  if (!canEdit()) return;
  ids = ids || (typeof chosenSlides === 'function' ? chosenSlides() : [curId]);
  const all = order();
  if (ids.length >= all.length) { toast('A presentation keeps at least one slide'); return; }
  const at = all.indexOf(ids[0]);
  change(() => { for (const id of ids) slidesMap.delete(id); });
  orderCache = null;
  const left = order();
  goSlide(left[Math.min(Math.max(0, at), left.length - 1)]);
}

// ---- start -------------------------------------------------------------------------------------------
function afterLoad() {
  const ids = order();
  if (!curId && ids.length) goSlide(ids[0]);
  if (typeof slideListChanged === 'function') slideListChanged(true);
  layoutStage();
}
async function boot() {
  if (!PRES.token) {
    if (!PRES.key) { fatal('key'); return; }
    if (!PRES.pid) { fatal('nopres'); return; }
  }
  if (typeof buildUI === 'function') buildUI();
  attachLocalCopy();
  if (idb) {
    idb.whenSynced.then(() => { if (!net.synced && slidesMap.size) afterLoad(); }).catch(() => {});
  }
  const me = PRES.key && PRES.me;          // a key: there by the account's name (the Pi says so too)
  aw.setLocalState({ user: me ? { name: me.name, color: me.color } : { name: prefs.name || (isOwner() ? 'Owner' : 'Guest'), color: prefs.color }, slide: null, sel: [] });
  if (PRES.token && !me && !prefs.name && typeof askName === 'function') await askName();
  connect();
  window.addEventListener('resize', () => { if (fitZoom) layoutStage(); });
  try { await document.fonts.ready; viewsChangedAll(); } catch (e) { /* */ }
  document.fonts && document.fonts.addEventListener && document.fonts.addEventListener('loadingdone', () => { measureCache.clear(); metricCache.clear(); viewsChangedAll(); });
}
window.addEventListener('DOMContentLoaded', boot);
