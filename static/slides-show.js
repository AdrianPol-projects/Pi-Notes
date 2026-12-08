'use strict';
// Pi Notes slides: presenting. The slides fill the screen; clicks and keys step through the effects and
// slides; a presenter view shows the notes, the next slide and a timer. Whoever presents can be followed
// by everyone else with the presentation open (their screens go along, slide by slide, effect by effect).

let show = null;
function showActive() { return !!show; }

function showList(startId) {
  return order().filter((id) => id === startId || prefs.showHidden || !slideView(id).hidden);
}
// start presenting: from a slide; opts: { follow: clientID, tryTransition }
function startShow(fromId, opts) {
  opts = opts || {};
  if (show) endShow();
  if (typeof stopTextEdit === 'function') stopTextEdit();
  closeMenu();
  const ids = showList(fromId);
  if (!ids.length) return;
  const root = $('show');
  const audience = el('div', { class: 'audience' });
  const screen = el('canvas', { class: 'screen' });
  const marks = el('canvas', { class: 'marks' });
  const laser = el('div', { class: 'laser', hidden: true });
  audience.append(screen, marks, laser);
  const bar = el('div', { class: 'bar' });
  root.replaceChildren(audience, bar);
  root.hidden = false;
  show = {
    root, audience, screen, marks, laser, bar, ids, idx: Math.max(0, ids.indexOf(fromId)), step: 0, steps: [], anim: null, trans: null, raf: 0,
    mode: 'next', penStrokes: new Map(), drawing: null, blank: null, follow: opts.follow != null ? opts.follow : null, started: Date.now(), paused: 0, pausedAt: 0,
    goto: '', gotoT: 0, advT: 0, presenter: !!prefs.presenter && window.innerWidth > 900 && opts.follow == null, notesSize: prefs.notesSize || 19, dirty: false,
    remoteLasers: new Map(),
  };
  buildShowBar();
  if (show.presenter) buildPresenter();
  try { if (document.documentElement.requestFullscreen && !document.fullscreenElement) document.documentElement.requestFullscreen().catch(() => {}); } catch (e) { /* */ }
  show.onKey = (e) => showKey(e);
  show.onResize = () => { sizeShow(); drawShowFrame(); };
  show.onDocChange = () => { show.dirty = true; scheduleShowRedraw(); };
  show.onFs = () => { if (show && !document.fullscreenElement && show.wasFs) endShow(); if (document.fullscreenElement) show.wasFs = true; };
  document.addEventListener('keydown', show.onKey, true);
  window.addEventListener('resize', show.onResize);
  document.addEventListener('fullscreenchange', show.onFs);
  doc.on('afterTransaction', show.onDocChange);
  wireShowPointer();
  sizeShow();
  if (opts.tryTransition) {
    // show the slide's transition: from the slide before it
    const prev = order()[order().indexOf(fromId) - 1];
    enterSlide(show.idx, { from: prev ? frameOf2(prev) : null });
  } else enterSlide(show.idx);
  broadcast();
  tipOnce();
}
function endShow() {
  if (!show) return;
  const s = show;
  show = null;
  cancelAnimationFrame(s.raf);
  clearTimeout(s.advT);
  document.removeEventListener('keydown', s.onKey, true);
  window.removeEventListener('resize', s.onResize);
  document.removeEventListener('fullscreenchange', s.onFs);
  doc.off('afterTransaction', s.onDocChange);
  s.root.hidden = true;
  s.root.replaceChildren();
  try { if (document.fullscreenElement && document.exitFullscreen) document.exitFullscreen().catch(() => {}); } catch (e) { /* */ }
  aw.setLocalStateField('present', null);
  const id = s.ids[s.idx];
  if (id && slidesMap.has(id) && s.follow == null) goSlide(id);
  if (s.follow != null && following === s.follow) stopFollow();
  requestRender();
}
function tipOnce() {
  if (prefs.showTipSeen || !show) return;
  prefs.showTipSeen = true; savePrefs();
  const tip = el('div', { class: 'tip', text: 'Tap or → for the next step · ← back · Esc ends · move the pointer down for the controls' });
  show.audience.append(tip);
  setTimeout(() => { tip.style.opacity = '0'; setTimeout(() => tip.remove(), 500); }, 3500);
}

// ---- sizes and drawing --------------------------------------------------------------------------
function sizeShow() {
  if (!show) return;
  const [W, H] = slideSize();
  const r = show.audience.getBoundingClientRect();
  const k = Math.min(r.width / W, r.height / H);
  const dprS = Math.min(3, window.devicePixelRatio || 1);
  const w = Math.max(1, Math.floor(W * k)), h = Math.max(1, Math.floor(H * k));
  for (const c of [show.screen, show.marks]) {
    c.width = Math.round(w * dprS); c.height = Math.round(h * dprS);
    c.style.width = w + 'px'; c.style.height = h + 'px';
  }
  show.marks.style.left = (r.width - w) / 2 + 'px';
  show.marks.style.top = (r.height - h) / 2 + 'px';
  show.k = k; show.dprS = dprS; show.w = w; show.h = h;
  drawMarks();
}
function showEnv(i) {
  return renderEnv({ hints: false, index: order().indexOf(show.ids[i]), px: show.k * show.dprS });
}
// the slide as it looks after `done` steps (and step `cur` at `time`)
function paintSlide(ctx, i, done, cur, time) {
  const id = show.ids[i];
  const v = slideView(id);
  if (!v) return;
  const [W, H] = slideSize();
  const steps = animSteps(v.anims, new Set(v.objs.map((o) => o.id)));
  const st = animState(steps, v.objs, done, cur, time || 0, W, H, v.anims, show.clock0 != null && i === show.idx ? (performance.now() - show.clock0) / 1000 : 0);
  ctx.save();
  ctx.setTransform(1, 0, 0, 1, 0, 0);
  ctx.fillStyle = '#000'; ctx.fillRect(0, 0, ctx.canvas.width, ctx.canvas.height);
  const k = ctx.canvas.width / W;
  ctx.setTransform(k, 0, 0, k, 0, 0);
  drawSlide(ctx, v, Object.assign(showEnv(i), { anim: st, px: k }));
  ctx.restore();
}
function offscreen() { const c = document.createElement('canvas'); c.width = show.screen.width; c.height = show.screen.height; return c; }
function frameOf2(id) {
  // a picture of another slide (all its steps done), for transitions
  const i = show.ids.indexOf(id);
  const c = offscreen();
  if (i >= 0) { const v = slideView(id); paintSlide(c.getContext('2d'), i, animSteps(v.anims, new Set(v.objs.map((o) => o.id))).length, null, 0); }
  else if (slidesMap.has(id)) {
    const v = slideView(id);
    const [W, H] = slideSize();
    const ctx = c.getContext('2d'); const k = c.width / W;
    ctx.setTransform(k, 0, 0, k, 0, 0);
    drawSlide(ctx, v, renderEnv({ hints: false, index: order().indexOf(id), px: k }));
  }
  return c;
}
function drawShowFrame() {
  if (!show) return;
  if (show.trans || show.anim) return;       // the running loop draws
  const ctx = show.screen.getContext('2d');
  paintSlide(ctx, show.idx, show.step, null, 0);
  if (show.presenter) updatePresenter();
}
let showRedrawT = 0;
function scheduleShowRedraw() {
  clearTimeout(showRedrawT);
  showRedrawT = setTimeout(() => {
    if (!show) return;
    // slides added, moved or deleted by someone else
    const cur = show.ids[show.idx];
    show.ids = showList(cur);
    let i = show.ids.indexOf(cur);
    if (i < 0) i = Math.min(show.idx, show.ids.length - 1);
    if (!show.ids.length) { endShow(); return; }
    show.idx = i;
    show.steps = curSteps();
    show.step = Math.min(show.step, show.steps.length);
    drawShowFrame();
    updateBar();
  }, 120);
}
function curSteps() {
  const v = slideView(show.ids[show.idx]);
  return v ? animSteps(v.anims, new Set(v.objs.map((o) => o.id))) : [];
}

// ---- moving through ---------------------------------------------------------------------------
function enterSlide(i, opts) {
  opts = opts || {};
  clearTimeout(show.advT);
  cancelAnimationFrame(show.raf);
  show.anim = null; show.trans = null;
  const from = opts.from || null;
  show.idx = i;
  show.steps = curSteps();
  show.step = opts.atEnd ? show.steps.length : 0;
  const v = slideView(show.ids[i]);
  const tr = v && v.tr;
  if (from && tr && tr.k && tr.k !== 'none' && !opts.instant) {
    const to = offscreen();
    paintSlide(to.getContext('2d'), i, show.step, null, 0);
    show.trans = { from, to, t0: performance.now(), d: Math.max(0.1, tr.d || 0.6), k: tr.k, dir: tr.dir };
    loop();
  } else {
    drawShowFrame();
    afterEnter();
  }
  drawMarks();
  updateBar();
  if (show.presenter) updatePresenter();
  broadcast();
}
function afterEnter() {
  // effects that go on and on while the slide shows
  show.clock0 = performance.now();
  loopRun();
  // a first step that starts by itself
  if (show.step === 0 && show.steps[0] && show.steps[0].auto) { playStep(); return; }
  scheduleAdvance();
}
function scheduleAdvance() {
  clearTimeout(show.advT);
  const v = slideView(show.ids[show.idx]);
  if (!v || !v.adv || show.follow != null) return;
  if (show.step < show.steps.length) { show.advT = setTimeout(() => showNext(), v.adv * 1000); return; }
  show.advT = setTimeout(() => showNext(), v.adv * 1000);
}
function loopRun() {
  cancelAnimationFrame(show.loopRaf);
  const v = slideView(show.ids[show.idx]);
  if (!v || !(v.anims || []).some((a) => a.kind === 'loop')) return;
  const id = show.ids[show.idx];
  const tick = () => {
    if (!show || show.ids[show.idx] !== id) return;
    if (!show.trans && !show.anim) paintSlide(show.screen.getContext('2d'), show.idx, show.step, null, 0);
    show.loopRaf = requestAnimationFrame(tick);
  };
  show.loopRaf = requestAnimationFrame(tick);
}
function playStep() {
  const s = show.steps[show.step];
  if (!s) return;
  show.anim = { n: show.step, t0: performance.now(), len: s.len };
  loop();
}
function loop() {
  cancelAnimationFrame(show.raf);
  const tick = (now) => {
    if (!show) return;
    const ctx = show.screen.getContext('2d');
    if (show.trans) {
      const T = show.trans;
      const p = (now - T.t0) / 1000 / T.d;
      ctx.setTransform(1, 0, 0, 1, 0, 0);
      drawTransition(ctx, T.k, T.dir, T.from, T.to, Math.min(1, p), show.screen.width, show.screen.height);
      if (p >= 1) { show.trans = null; drawShowFrame(); afterEnter(); return; }
    } else if (show.anim) {
      const A = show.anim;
      const t = (now - A.t0) / 1000;
      paintSlide(ctx, show.idx, A.n, A.n, t);
      if (t >= A.len) {
        show.anim = null;
        show.step = A.n + 1;
        drawShowFrame();
        updateBar();
        broadcast();
        // the next step starts by itself if it is all "with/after previous" (rare: only the first can be auto)
        scheduleAdvance();
        return;
      }
    } else return;
    show.raf = requestAnimationFrame(tick);
  };
  show.raf = requestAnimationFrame(tick);
}
function finishRunning() {
  // a click during an effect or a transition: it ends at once
  if (show.trans) { show.trans = null; cancelAnimationFrame(show.raf); drawShowFrame(); afterEnter(); return true; }
  if (show.anim) { show.step = show.anim.n + 1; show.anim = null; cancelAnimationFrame(show.raf); drawShowFrame(); updateBar(); broadcast(); scheduleAdvance(); return true; }
  return false;
}
function showNext() {
  if (!show) return;
  if (finishRunning()) return;
  if (show.blank) { setBlank(null); return; }
  if (show.step < show.steps.length) { playStep(); broadcast(); return; }
  if (show.idx < show.ids.length - 1) { const from = snapshotScreen(); enterSlide(show.idx + 1, { from }); return; }
  if (prefs.loop) { const from = snapshotScreen(); enterSlide(0, { from }); return; }
  endScreen();
}
function showPrev() {
  if (!show) return;
  if (show.endScreen) { show.endScreen.remove(); show.endScreen = null; return; }
  finishRunning();
  if (show.step > 0) { show.step--; drawShowFrame(); updateBar(); broadcast(); return; }
  if (show.idx > 0) enterSlide(show.idx - 1, { atEnd: true, instant: true });
}
function showGo(i, instant) {
  if (!show) return;
  i = clamp(i, 0, show.ids.length - 1);
  if (show.endScreen) { show.endScreen.remove(); show.endScreen = null; }
  const from = instant ? null : snapshotScreen();
  enterSlide(i, { from });
}
function snapshotScreen() { const c = offscreen(); c.getContext('2d').drawImage(show.screen, 0, 0); return c; }
function endScreen() {
  if (show.endScreen) { endShow(); return; }
  show.endScreen = el('div', { class: 'blank', style: { background: '#000', display: 'flex', alignItems: 'center', justifyContent: 'center', color: '#bbb', fontSize: '18px' } }, 'The end · tap or press a key to leave');
  show.audience.append(show.endScreen);
}
function setBlank(color) {
  if (show.blank) { show.blank.remove(); show.blank = null; }
  if (color) { show.blank = el('div', { class: 'blank', style: { background: color } }); show.audience.append(show.blank); }
  broadcast();
}

// ---- keys, taps, the pen and the laser -------------------------------------------------------------
function showKey(e) {
  if (!show) return;
  if (document.querySelector('.modalBack')) return;
  const k = e.key;
  e.stopPropagation();
  if (/^\d$/.test(k)) { show.goto += k; e.preventDefault(); gotoHint(); return; }
  if (k === 'Enter' && show.goto) { e.preventDefault(); const n = parseInt(show.goto, 10); show.goto = ''; gotoHint(); manual(); showGo(n - 1); return; }
  if (show.endScreen && k !== 'ArrowLeft' && k !== 'PageUp' && k !== 'Backspace') { e.preventDefault(); endShow(); return; }
  switch (k) {
    case 'ArrowRight': case 'ArrowDown': case 'PageDown': case ' ': case 'Enter': case 'n': case 'N': e.preventDefault(); manual(); showNext(); break;
    case 'ArrowLeft': case 'ArrowUp': case 'PageUp': case 'Backspace': case 'p': if (k === 'p' && !e.shiftKey) { e.preventDefault(); setShowMode(show.mode === 'pen' ? 'next' : 'pen'); break; } e.preventDefault(); manual(); showPrev(); break;
    case 'Home': e.preventDefault(); manual(); showGo(0, true); break;
    case 'End': e.preventDefault(); manual(); showGo(show.ids.length - 1, true); break;
    case 'Escape': e.preventDefault(); if (show.overview) toggleOverview(); else if (show.mode !== 'next') setShowMode('next'); else endShow(); break;
    case 'b': case 'B': case '.': e.preventDefault(); setBlank(show.blank && show.blank.style.background === 'rgb(0, 0, 0)' ? null : '#000'); break;
    case 'w': case 'W': case ',': e.preventDefault(); setBlank(show.blank && show.blank.style.background === 'rgb(255, 255, 255)' ? null : '#fff'); break;
    case 'l': case 'L': e.preventDefault(); setShowMode(show.mode === 'laser' ? 'next' : 'laser'); break;
    case 'P': e.preventDefault(); setShowMode(show.mode === 'pen' ? 'next' : 'pen'); break;
    case 'h': case 'H': e.preventDefault(); setShowMode(show.mode === 'hl' ? 'next' : 'hl'); break;
    case 'e': case 'E': e.preventDefault(); show.penStrokes.set(show.ids[show.idx], []); drawMarks(); break;
    case 'g': case 'G': case '-': e.preventDefault(); toggleOverview(); break;
    case 't': case 'T': e.preventDefault(); togglePresenter(); break;
    case 'a': case 'A': e.preventDefault(); show.bar.classList.toggle('on'); break;
    default: break;
  }
}
// moving by hand while following: stop following (stay in the show)
function manual() { if (show && show.follow != null) { show.follow = null; stopFollow(); const t = show.audience.querySelector('.followTag'); if (t) t.remove(); } }
function gotoHint() {
  let g = show.audience.querySelector('.goto');
  if (!show.goto) { if (g) g.remove(); return; }
  if (!g) { g = el('div', { class: 'goto' }); show.audience.append(g); }
  g.textContent = show.goto;
  clearTimeout(show.gotoT);
  show.gotoT = setTimeout(() => { show.goto = ''; gotoHint(); }, 2500);
}
function setShowMode(m) {
  show.mode = m;
  show.laser.hidden = m !== 'laser';
  show.audience.style.cursor = m === 'laser' ? 'none' : m === 'pen' || m === 'hl' ? 'crosshair' : '';
  if (m !== 'laser') sendLaser(null);
  updateBar();
}
function slidePoint(e) {
  const r = show.marks.getBoundingClientRect();
  const [W, H] = slideSize();
  return [(e.clientX - r.left) / r.width * W, (e.clientY - r.top) / r.height * H];
}
function wireShowPointer() {
  const a = show.audience;
  let down = null;
  a.addEventListener('pointerdown', (e) => {
    if (!show || e.target.closest('.bar') || e.target.closest('.overview')) return;
    if (show.endScreen) { endShow(); return; }
    if (e.button === 2) return;
    down = { x: e.clientX, y: e.clientY, t: Date.now(), id: e.pointerId };
    if (show.mode === 'pen' || show.mode === 'hl') {
      const [x, y] = slidePoint(e);
      show.drawing = { c: show.mode === 'hl' ? 'rgba(255,212,59,.45)' : '#e03131', w: show.mode === 'hl' ? 22 : 3.5, p: [x, y] };
      const sid = show.ids[show.idx];
      if (!show.penStrokes.has(sid)) show.penStrokes.set(sid, []);
      show.penStrokes.get(sid).push(show.drawing);
      try { a.setPointerCapture(e.pointerId); } catch (err) { /* */ }
    }
  });
  a.addEventListener('pointermove', (e) => {
    if (!show) return;
    const r = a.getBoundingClientRect();
    show.bar.classList.toggle('on', e.pointerType === 'mouse' && e.clientY > r.bottom - 90);
    if (show.mode === 'laser') {
      const ar = a.getBoundingClientRect();
      show.laser.style.left = e.clientX - ar.left + 'px';
      show.laser.style.top = e.clientY - ar.top + 'px';
      const [x, y] = slidePoint(e);
      sendLaser([Math.round(x), Math.round(y)]);
    }
    if (show.drawing && down && e.pointerId === down.id) {
      const [x, y] = slidePoint(e);
      show.drawing.p.push(x, y);
      drawMarks();
    }
  });
  a.addEventListener('pointerup', (e) => {
    if (!show || !down || e.pointerId !== down.id) return;
    const d = down;
    down = null;
    if (show.drawing) { show.drawing = null; return; }
    const dx = e.clientX - d.x, dy = e.clientY - d.y;
    if (Math.abs(dx) > 60 && Math.abs(dx) > Math.abs(dy) * 1.5) { manual(); if (dx < 0) showNext(); else showPrev(); return; }
    if (Math.hypot(dx, dy) > 12 || show.mode !== 'next') return;
    // a link on what was tapped
    if (clickLink(e)) return;
    const r = a.getBoundingClientRect();
    manual();
    if (e.pointerType === 'touch' && e.clientX < r.left + r.width * 0.25) showPrev(); else showNext();
  });
  a.addEventListener('contextmenu', (e) => { e.preventDefault(); manual(); showPrev(); });
  a.addEventListener('wheel', (e) => { if (Math.abs(e.deltaY) < 30) return; e.preventDefault(); manual(); if (e.deltaY > 0) showNext(); else showPrev(); }, { passive: false });
}
function clickLink(e) {
  const [x, y] = slidePoint(e);
  const v = slideView(show.ids[show.idx]);
  if (!v) return false;
  for (let i = v.objs.length - 1; i >= 0; i--) {
    const o = v.objs[i];
    if (!o.href || !hitObject(o, x, y, 2, theme())) continue;
    const h = String(o.href);
    if (/^#?\d+$/.test(h)) { const n = parseInt(h.replace('#', ''), 10); const id = order()[n - 1]; const j = show.ids.indexOf(id); if (j >= 0) showGo(j); return true; }
    if (/^(https?:|mailto:)/i.test(h)) { window.open(h, '_blank', 'noopener,noreferrer'); return true; }
  }
  return false;
}
function drawMarks() {
  if (!show) return;
  const c = show.marks;
  const ctx = c.getContext('2d');
  ctx.setTransform(1, 0, 0, 1, 0, 0);
  ctx.clearRect(0, 0, c.width, c.height);
  const [W] = slideSize();
  const k = c.width / W;
  ctx.setTransform(k, 0, 0, k, 0, 0);
  ctx.lineCap = 'round'; ctx.lineJoin = 'round';
  for (const s of show.penStrokes.get(show.ids[show.idx]) || []) {
    ctx.strokeStyle = s.c; ctx.lineWidth = s.w;
    ctx.beginPath();
    ctx.moveTo(s.p[0], s.p[1]);
    for (let i = 2; i < s.p.length; i += 2) ctx.lineTo(s.p[i], s.p[i + 1]);
    if (s.p.length === 2) ctx.lineTo(s.p[0] + 0.1, s.p[1]);
    ctx.stroke();
  }
}

// ---- the bar, the overview, the presenter view ------------------------------------------------------
function buildShowBar() {
  const b = show.bar;
  const mk = (label, fn, title, mode) => { const x = button(label, (e) => { e.stopPropagation(); fn(); }, mode && show.mode === mode ? 'on' : '', { title }); x.dataset.mode = mode || ''; return x; };
  b.replaceChildren(
    mk('‹', () => { manual(); showPrev(); }, 'Back (←)'),
    el('span', { class: 'count' }),
    mk('›', () => { manual(); showNext(); }, 'Next (→)'),
    mk('✎', () => setShowMode(show.mode === 'pen' ? 'next' : 'pen'), 'Pen (P)', 'pen'),
    mk('▮', () => setShowMode(show.mode === 'hl' ? 'next' : 'hl'), 'Highlighter (H)', 'hl'),
    mk('◉', () => setShowMode(show.mode === 'laser' ? 'next' : 'laser'), 'Laser pointer (L)', 'laser'),
    mk('⌫', () => { show.penStrokes.set(show.ids[show.idx], []); drawMarks(); }, 'Wipe the marks (E)'),
    mk('▦', () => toggleOverview(), 'All slides (G)'),
    mk('▤', () => togglePresenter(), 'Presenter view (T)'),
    mk('■', () => setBlank(show.blank ? null : '#000'), 'Black screen (B)'),
    mk('✕', () => endShow(), 'End (Esc)'));
  updateBar();
}
function updateBar() {
  if (!show) return;
  const c = show.bar.querySelector('.count');
  if (c) c.textContent = (show.idx + 1) + ' / ' + show.ids.length + (show.steps.length ? ' · ' + show.step + '/' + show.steps.length : '');
  for (const x of show.bar.querySelectorAll('button')) if (x.dataset.mode) x.classList.toggle('on', show.mode === x.dataset.mode);
  if (show.follow != null && !show.audience.querySelector('.followTag')) {
    const st = aw.getStates().get(show.follow);
    show.audience.append(el('div', { class: 'followTag', text: 'Following ' + ((st && st.user && st.user.name) || 'the presenter') + ' · use the arrows to go your own way' }));
  }
}
function toggleOverview() {
  if (show.overview) { show.overview.remove(); show.overview = null; return; }
  const ov = el('div', { class: 'overview' });
  const all = order();
  const env = renderEnv({ hints: false });
  all.forEach((id, i) => {
    const v = slideView(id);
    const j = show.ids.indexOf(id);
    const c = slideCanvas(v, Object.assign({}, env, { index: i }), 260);
    ov.append(button([c, el('span', { text: (i + 1) + (v.hidden ? ' (hidden)' : '') })], (e) => {
      e.stopPropagation();
      if (j < 0) { show.ids = order(); }
      manual();
      toggleOverview();
      showGo(show.ids.indexOf(id), true);
    }, (id === show.ids[show.idx] ? 'cur' : '') + (v.hidden ? ' hid' : '')));
  });
  show.overview = ov;
  show.root.append(ov);
}
function togglePresenter() {
  show.presenter = !show.presenter;
  prefs.presenter = show.presenter; savePrefs();
  const p = show.root.querySelector('.presenter');
  if (p) p.remove();
  if (show.presenter) buildPresenter();
  setTimeout(() => { sizeShow(); drawShowFrame(); }, 0);
}
function buildPresenter() {
  const p = el('div', { class: 'presenter' });
  const timer = el('span', { class: 't', text: '0:00' });
  const clock = el('span', { class: 'clock' });
  const pause = button('Pause', (e) => {
    e.stopPropagation();
    if (show.pausedAt) { show.paused += Date.now() - show.pausedAt; show.pausedAt = 0; pause.textContent = 'Pause'; } else { show.pausedAt = Date.now(); pause.textContent = 'Go on'; }
  });
  const reset = button('Reset', (e) => { e.stopPropagation(); show.started = Date.now(); show.paused = 0; if (show.pausedAt) show.pausedAt = Date.now(); });
  const next = el('div', { class: 'next' }, el('canvas'));
  const notes = el('div', { class: 'notes' });
  const size = el('div', { class: 'timer', style: { fontSize: '13px', gap: '6px' } }, el('span', { class: 'lbl', text: 'Notes' }),
    button('A−', (e) => { e.stopPropagation(); show.notesSize = Math.max(11, show.notesSize - 2); prefs.notesSize = show.notesSize; savePrefs(); notes.style.fontSize = show.notesSize + 'px'; }),
    button('A+', (e) => { e.stopPropagation(); show.notesSize = Math.min(48, show.notesSize + 2); prefs.notesSize = show.notesSize; savePrefs(); notes.style.fontSize = show.notesSize + 'px'; }));
  notes.style.fontSize = show.notesSize + 'px';
  p.append(el('div', { class: 'timer' }, timer, pause, reset, clock), el('div', { class: 'lbl', text: 'Next' }), next, size, notes);
  show.root.append(p);
  show.pres = { p, timer, clock, next: next.querySelector('canvas'), notes };
  const tick = () => {
    if (!show || !show.pres || show.pres.p !== p) return;
    const ms = (show.pausedAt || Date.now()) - show.started - show.paused;
    const s = Math.max(0, Math.floor(ms / 1000));
    timer.textContent = Math.floor(s / 3600) ? Math.floor(s / 3600) + ':' + String(Math.floor(s / 60) % 60).padStart(2, '0') + ':' + String(s % 60).padStart(2, '0') : Math.floor(s / 60) + ':' + String(s % 60).padStart(2, '0');
    clock.textContent = new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' });
    setTimeout(tick, 500);
  };
  tick();
  updatePresenter();
}
function updatePresenter() {
  if (!show || !show.pres || !show.root.contains(show.pres.p)) return;
  const P = show.pres;
  const nid = show.step < show.steps.length ? show.ids[show.idx] : show.ids[show.idx + 1];
  const cw = P.next.parentNode.clientWidth || 300;
  if (nid) {
    const v = slideView(nid);
    const env = renderEnv({ hints: false, index: order().indexOf(nid) });
    if (nid === show.ids[show.idx]) {
      // the next step of this slide
      const [W, H] = slideSize();
      const st = animState(show.steps, v.objs, show.step + 1, null, 0, W, H);
      slideCanvas(v, Object.assign(env, { anim: st }), cw * Math.min(2, window.devicePixelRatio || 1), P.next);
    } else slideCanvas(v, env, cw * Math.min(2, window.devicePixelRatio || 1), P.next);
    P.next.style.opacity = '1';
  } else { const x = P.next.getContext('2d'); x.clearRect(0, 0, P.next.width, P.next.height); P.next.style.opacity = '.3'; }
  const nt = notesText(show.ids[show.idx]);
  P.notes.textContent = nt ? nt.toString().trim() || '(No notes for this slide)' : '';
}

// ---- everyone else can follow -------------------------------------------------------------------------
function broadcast() {
  if (!show || prefs.broadcast === false || show.follow != null) { if (show && show.follow != null) return; aw.setLocalStateField('present', null); return; }
  aw.setLocalStateField('present', { slide: show.ids[show.idx], step: show.step, blank: show.blank ? show.blank.style.background : null, at: Date.now() });
  aw.setLocalStateField('slide', show.ids[show.idx]);
}
let laserSent = 0;
function sendLaser(p) {
  if (!show || prefs.broadcast === false || show.follow != null) return;
  const now = Date.now();
  if (p && now - laserSent < 50) return;
  laserSent = now;
  const cur = aw.getLocalState() && aw.getLocalState().present;
  if (cur) aw.setLocalStateField('present', Object.assign({}, cur, { laser: p }));
}
// called when the person being followed changes: true when the show took care of it
function showFollow(st) {
  if (following == null) return false;
  const pr = st && st.present;
  if (!pr) {
    if (show && show.follow === following) { endShow(); return true; }
    return false;
  }
  if (!slidesMap.has(pr.slide)) return true;
  if (!show) startShow(pr.slide, { follow: following });
  if (!show || show.follow == null) return true;
  let i = show.ids.indexOf(pr.slide);
  if (i < 0) { show.ids = order(); i = show.ids.indexOf(pr.slide); }
  if (i !== show.idx) {
    const from = Math.abs(i - show.idx) === 1 ? snapshotScreen() : null;
    enterSlide(i, { from });
    clearTimeout(show.advT);
  }
  if (pr.step > show.step) {
    // one step on: play it; more: jump
    if (pr.step === show.step + 1 && !show.anim && !show.trans) playStep();
    else { finishRunning(); show.step = Math.min(pr.step, show.steps.length); drawShowFrame(); }
  } else if (pr.step < show.step) { finishRunning(); show.step = pr.step; drawShowFrame(); }
  updateBar();
  if ((pr.blank || null) !== (show.blank ? show.blank.style.background : null)) { if (show.blank) { show.blank.remove(); show.blank = null; } if (pr.blank) { show.blank = el('div', { class: 'blank', style: { background: pr.blank } }); show.audience.append(show.blank); } }
  // their laser
  let dot = show.audience.querySelector('.laser.remote');
  if (pr.laser) {
    if (!dot) { dot = el('div', { class: 'laser remote' }); show.audience.append(dot); }
    const r = show.marks.getBoundingClientRect(), ar = show.audience.getBoundingClientRect();
    const [W, H] = slideSize();
    dot.style.left = r.left - ar.left + pr.laser[0] / W * r.width + 'px';
    dot.style.top = r.top - ar.top + pr.laser[1] / H * r.height + 'px';
  } else if (dot) dot.remove();
  return true;
}
