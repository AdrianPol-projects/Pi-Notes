// Pi Notes Math: the page. Solve (typed or scanned, with steps), Graph, Calculator, Converter.
(function () {
  'use strict';
  const $ = (id) => document.getElementById(id);
  function el(tag, attrs, ...kids) {
    const e = document.createElement(tag);
    for (const [k, v] of Object.entries(attrs || {})) {
      if (v == null || v === false) continue;
      if (k === 'class') e.className = v;
      else if (k === 'text') e.textContent = v;
      else if (k.startsWith('on')) e.addEventListener(k.slice(2), v);
      else e.setAttribute(k, v === true ? '' : v);
    }
    for (const k of kids.flat()) if (k != null && k !== false) e.append(k.nodeType ? k : document.createTextNode(String(k)));
    return e;
  }
  const button = (label, fn, cls, attrs) => el('button', Object.assign({ class: cls || '', type: 'button', onclick: fn }, attrs || {}), label);
  let toastT = 0;
  function toast(msg, ms) { const t = $('toast'); t.textContent = msg; t.hidden = false; clearTimeout(toastT); toastT = setTimeout(() => { t.hidden = true; }, ms || 2600); }
  const store = {
    get(k, d) { try { const v = localStorage.getItem('pinotes.math.' + k); return v == null ? d : JSON.parse(v); } catch (e) { return d; } },
    set(k, v) { try { localStorage.setItem('pinotes.math.' + k, JSON.stringify(v)); } catch (e) { /* */ } },
  };
  function katexInto(node, tex, display) {
    try { katex.render(String(tex || ''), node, { throwOnError: false, displayMode: !!display, strict: 'ignore', trust: false, output: 'html' }); }
    catch (e) { node.textContent = tex; }
    return node;
  }
  const K = (tex, display, cls) => katexInto(el(display ? 'div' : 'span', { class: cls || '' }), tex, display);
  // the bigger libraries come when they are first needed
  const loaded = {};
  function need(name) {
    const src = { nerdamer: 'lib/math/nerdamer.min.js', mathsteps: 'lib/math/mathsteps.min.js', tesseract: 'lib/math/ocr/tesseract.min.js' }[name];
    if (!loaded[name]) loaded[name] = new Promise((res, rej) => { const s = el('script', { src: src + '?v=20261209g' }); s.onload = res; s.onerror = () => { loaded[name] = null; rej(new Error('Couldn’t load ' + name + ' (offline?)')); }; document.head.append(s); });
    return loaded[name];
  }

  // inside the floating calculator of a notebook: no header (the window has its own tabs)
  let framed = false;
  try { framed = window.parent !== window && window.parent.location.origin === location.origin; } catch (e) { framed = false; }
  if (framed) document.body.classList.add('embed');

  // ---- tabs ------------------------------------------------------------------------------------------
  const TABS = ['solve', 'graph', 'calc', 'units'];
  let tab = null;
  function showTab(t) {
    if (!TABS.includes(t)) t = 'solve';
    tab = t;
    for (const b of document.querySelectorAll('.mathTabs .libTab')) { b.classList.toggle('on', b.dataset.tab === t); b.setAttribute('aria-selected', String(b.dataset.tab === t)); }
    for (const x of TABS) $(x + 'View').hidden = x !== t;
    document.body.dataset.tab = t;
    if (location.hash !== '#' + t) history.replaceState(null, '', '#' + t);
    if (!framed) store.set('tab', t);
    if (t === 'graph') graphUI.show();
    if (t === 'calc') calcUI.show();
    if (t === 'units') unitsUI.show();
    if (t === 'solve' && !(framed && matchMedia('(pointer: coarse)').matches)) setTimeout(() => $('problem').focus({ preventScroll: true }), 50);
  }
  for (const b of document.querySelectorAll('.mathTabs .libTab')) b.addEventListener('click', () => showTab(b.dataset.tab));
  window.addEventListener('hashchange', () => { const t = location.hash.slice(1); if (TABS.includes(t) && t !== tab) showTab(t); });

  // ---- solve ---------------------------------------------------------------------------------------------
  const problem = $('problem');
  const EXAMPLES = ['2x + 3 = 7', 'x^2 - 5x + 6 = 0', '2x^2 + 3x - 4 = 0', 'x + y = 3; x - y = 1', '1/2 + 2/3 * 3/4', 'derivative of x^2 sin(x)', 'integrate x e^x', '∫ x^2 dx from 0 to 3',
    'limit sin(x)/x as x -> 0', 'sin(x) = 1/2', 'x^2 - 4 > 0', 'factor x^3 - 8', 'y = x^2 - 4x + 3', '15% of 80', 'prime factorization of 360', '4, 8, 15, 16, 23, 42', '[[2, 1], [1, 3]]', '5 km to mi'];
  const MATH_KEYS = [['x', 'x'], ['y', 'y'], ['x²', '^2'], ['xʸ', '^'], ['√', 'sqrt('], ['π', 'π'], ['(', '('], [')', ')'], ['÷', '/'], ['×', '*'], ['=', ' = '], ['<', ' < '], ['>', ' > '],
    ['sin', 'sin('], ['cos', 'cos('], ['tan', 'tan('], ['ln', 'ln('], ['log', 'log('], ['e', 'e'], ['|x|', '|'], ['d/dx', 'derivative of '], ['∫', 'integrate '], ['lim', 'limit  as x -> 0'], [';', '; ']];
  function insertAt(input, text) {
    const a = input.selectionStart ?? input.value.length, b = input.selectionEnd ?? a;
    input.value = input.value.slice(0, a) + text + input.value.slice(b);
    let caret = a + text.length;
    if (text === 'limit  as x -> 0') caret = a + 6;
    input.setSelectionRange(caret, caret);
    input.dispatchEvent(new Event('input'));
    input.focus({ preventScroll: true });
  }
  $('mathKeys').append(...MATH_KEYS.map(([l, t]) => { const b = button(l, () => insertAt(problem, t), 'mk'); b.addEventListener('pointerdown', (e) => e.preventDefault()); return b; }));
  // a number pad for quick typing (on a tablet it stands in for the keyboard)
  const SOLVE_PAD = [
    ['7', '7'], ['8', '8'], ['9', '9'], ['÷', '/'], ['(', '('], [')', ')'], ['⌫', 'back'],
    ['4', '4'], ['5', '5'], ['6', '6'], ['×', '*'], ['x', 'x'], ['y', 'y'], ['AC', 'clear'],
    ['1', '1'], ['2', '2'], ['3', '3'], ['−', '-'], ['x²', '^2'], ['√', 'sqrt('], ['π', 'π'],
    ['0', '0'], ['.', '.'], ['=', ' = '], ['+', '+'], ['xʸ', '^'], ['◀', 'left'], ['▶', 'right'],
  ];
  function padKey(v) {
    const a = problem.selectionStart ?? problem.value.length, b = problem.selectionEnd ?? a;
    const put = (val, caret) => { problem.value = val; problem.setSelectionRange(caret, caret); problem.dispatchEvent(new Event('input')); problem.focus({ preventScroll: true }); };
    if (v === 'back') { if (a !== b) put(problem.value.slice(0, a) + problem.value.slice(b), a); else if (a > 0) put(problem.value.slice(0, a - 1) + problem.value.slice(a), a - 1); return; }
    if (v === 'clear') { put('', 0); $('answer').replaceChildren(); return; }
    if (v === 'left') { const c = Math.max(0, a - 1); problem.setSelectionRange(c, c); problem.focus({ preventScroll: true }); return; }
    if (v === 'right') { const c = Math.min(problem.value.length, b + 1); problem.setSelectionRange(c, c); problem.focus({ preventScroll: true }); return; }
    insertAt(problem, v);
  }
  $('solvePad').append(...SOLVE_PAD.map(([l, v]) => {
    const b = button(l, () => padKey(v), 'sk' + (/^[0-9.]$/.test(v) ? ' num' : '') + (['/', '*', '-', '+', ' = '].includes(v) ? ' op' : '') + (v === 'back' || v === 'clear' ? ' del' : ''), { 'aria-label': { back: 'Delete', clear: 'Clear', left: 'Move left', right: 'Move right' }[v] || null });
    b.addEventListener('pointerdown', (e) => e.preventDefault());
    return b;
  }));
  const touchy = matchMedia('(pointer: coarse)').matches;
  function setPad(on) {
    store.set('pad', on);
    $('solvePad').hidden = !on;
    $('padBtn').classList.toggle('on', on);
    $('padBtn').setAttribute('aria-pressed', String(on));
    // with the pad on, a tap in the box doesn't bring up the keyboard
    if (touchy) {
      if (on) problem.setAttribute('inputmode', 'none'); else problem.removeAttribute('inputmode');
      if (document.activeElement === problem) { problem.blur(); problem.focus({ preventScroll: true }); }
    }
  }
  $('padBtn').addEventListener('pointerdown', (e) => e.preventDefault());
  $('padBtn').addEventListener('click', () => setPad($('solvePad').hidden));
  setPad(!!store.get('pad', false));
  $('examples').append(el('span', { class: 'small' }, 'Examples:'), ...EXAMPLES.map((x) => button(x, () => { problem.value = x; grow(); preview(); runSolve(); }, 'chip')));
  function grow() { problem.style.height = 'auto'; problem.style.height = Math.min(160, problem.scrollHeight) + 'px'; }
  let pvT = 0;
  function preview() {
    clearTimeout(pvT);
    pvT = setTimeout(() => {
      const v = problem.value.trim(), box = $('preview');
      if (!v) { box.replaceChildren(); return; }
      try {
        const parts = MathEngine.splitTop(v, ';\n');
        const texs = parts.map((p) => {
          const s = MathEngine.norm(p.replace(/^(derivative of|d\/dx|differentiate|integrate|integral of|limit|lim|factor|expand|simplify|solve)\s+/i, ''));
          const c = MathEngine.comparatorOf(s);
          if (c) return MathEngine.tex(s.slice(0, c.i)) + ' ' + ({ '=': '=', '<': '<', '>': '>', '<=': '\\le', '>=': '\\ge', '!=': '\\ne' })[c.op] + ' ' + MathEngine.tex(s.slice(c.i + c.len));
          return MathEngine.tex(s.replace(/\s+(as|from|to|wrt)\b.*$/, ''));
        });
        box.replaceChildren(K(texs.join(' ,\\quad '), false));
      } catch (e) { box.replaceChildren(el('span', { class: 'small' }, '…')); }
    }, 120);
  }
  problem.addEventListener('input', () => { grow(); preview(); });
  problem.addEventListener('keydown', (e) => { if (e.key === 'Enter' && !e.shiftKey) { e.preventDefault(); runSolve(); } });
  $('solveBtn').addEventListener('click', () => runSolve());

  let solving = 0;
  async function runSolve(text) {
    const q = (text != null ? text : problem.value).trim();
    if (!q) { problem.focus(); return; }
    if (text != null) { problem.value = q; grow(); preview(); }
    const ticket = ++solving;
    const box = $('answer');
    box.replaceChildren(el('div', { class: 'card2 working' }, 'Working it out…'));
    try { await Promise.all([need('nerdamer'), need('mathsteps')]); } catch (e) { /* steps and exact forms may be missing; the rest still works */ }
    let r;
    try { r = await MathEngine.solve(q); } catch (e) { r = { kind: 'error', title: 'Not understood', input: '', results: [], steps: [], alts: [], error: 'That couldn’t be worked out: ' + String(e.message || e).replace(/\(char \d+\)/, '') }; }
    if (ticket !== solving) return;
    $('examples').hidden = true;
    renderAnswer(r, q);
    addHistory(q);
  }
  let lastAnswer = null;
  function renderAnswer(r, q) {
    lastAnswer = r && r.results && r.results.length ? { q, r } : null;
    const box = $('answer');
    box.replaceChildren();
    if (!r) return;
    const head = el('div', { class: 'card2 ansHead' }, el('div', { class: 'ansTitle' }, r.title || ''), r.input ? K(r.input, true, 'ansInput') : null);
    box.append(head);
    if (r.error) box.append(el('div', { class: 'card2 ansError' }, r.error));
    if (r.results.length) {
      const res = el('div', { class: 'card2 ansResult' });
      for (const x of r.results) {
        res.append(el('div', { class: 'resLabel' }, x.label), K(x.tex, true, 'resTex'));
        if (x.approx) res.append(el('div', { class: 'approx' }, '≈ ' + x.approx));
      }
      res.append(el('div', { class: 'ansTools' }, button('Copy', () => copyText(r.results.map((x) => x.text || x.tex).join('\n')), 'flat small'), button('Copy LaTeX', () => copyText(r.results.map((x) => x.tex).join('\n')), 'flat small')));
      box.append(res);
    }
    if (r.table) {
      const t = el('table', { class: 'ansTable' });
      for (const [k, v] of r.table) t.append(el('tr', {}, el('th', {}, k), el('td', {}, v)));
      box.append(el('div', { class: 'card2' }, t));
    }
    if (r.steps && r.steps.length) box.append(stepsCard(r.steps));
    if (r.plot && r.plot.exprs && r.plot.exprs.length) box.append(plotCard(r.plot));
    if (r.alts && r.alts.length) {
      const a = el('div', { class: 'card2 alts' }, el('h3', {}, 'More about it'));
      for (const x of r.alts) {
        const row = el('div', { class: 'altRow' + (x.ask ? ' go' : '') }, el('div', { class: 'resLabel' }, x.label), K(x.tex, false, 'altTex'));
        if (x.ask) { row.append(el('span', { class: 'altGo', 'aria-hidden': 'true' }, 'Steps ›')); row.addEventListener('click', () => { runSolve(x.ask); window.scrollTo({ top: 0, behavior: 'smooth' }); }); }
        a.append(row);
      }
      box.append(a);
    }
  }
  // the steps, one after another; "more detail" opens the smaller ones inside a step
  function stepsCard(steps) {
    const card = el('div', { class: 'card2 steps' });
    const list = el('ol', { class: 'stepList' });
    const many = steps.length > 7;
    let shown = many ? 1 : steps.length;
    const paint = () => {
      list.replaceChildren();
      steps.slice(0, shown).forEach((s, i) => {
        const li = el('li', { class: 'step' + (s.small ? ' small' : '') + (s.depth ? ' d' + Math.min(3, s.depth) : '') });
        li.append(el('div', { class: 'stepText' }, s.text || ''));
        if (s.tex) li.append(K(s.tex, true, 'stepTex'));
        if (s.sub && s.sub.length > 1) {
          const inner = el('ol', { class: 'subSteps', hidden: true });
          for (const u of s.sub) inner.append(el('li', {}, el('div', { class: 'stepText' }, u.text), u.tex ? K(u.tex, true, 'stepTex') : null));
          const t = button('▸ More detail', () => { inner.hidden = !inner.hidden; t.textContent = inner.hidden ? '▸ More detail' : '▾ Less detail'; }, 'flat small more');
          li.append(t, inner);
        }
        list.append(li);
        if (i === shown - 1 && i > 0 && many) li.scrollIntoView({ block: 'nearest', behavior: 'smooth' });
      });
      ctrl.replaceChildren();
      if (shown < steps.length) ctrl.append(button('Next step', () => { shown++; paint(); }, 'primary'), button('All steps', () => { shown = steps.length; paint(); }, 'flat'));
      else if (many) ctrl.append(button('Hide steps', () => { shown = 1; paint(); }, 'flat'));
    };
    const ctrl = el('div', { class: 'stepCtrl' });
    card.append(el('h3', {}, 'Steps'), list, ctrl);
    paint();
    return card;
  }
  function plotCard(plot) {
    const cv = el('canvas', { class: 'miniPlot' });
    const card = el('div', { class: 'card2 plotCard' }, el('h3', {}, 'Graph'), el('div', { class: 'miniWrap' }, cv),
      el('div', { class: 'row' }, button('Open in Graph', () => {
        const list = plot.exprs.map((t, i) => ({ id: uid(), text: t.replace(/\btheta\b/g, 'θ'), color: MathGraph.COLORS[i % MathGraph.COLORS.length] }));
        graphUI.load(list);
        showTab('graph');
      }, 'flat')));
    requestAnimationFrame(() => {
      const g = new MathGraph(cv, {});
      g.setExprs(plot.exprs.map((t, i) => ({ id: 'p' + i, text: t, color: MathGraph.COLORS[i % MathGraph.COLORS.length] })));
      g.home();
      if (plot.shade) { /* the area is drawn as an inequality in the list */ }
    });
    return card;
  }
  async function copyText(t) { try { await navigator.clipboard.writeText(t); toast('Copied'); } catch (e) { toast('Copying isn’t allowed here'); } }
  function addHistory(q) {
    const h = store.get('history', []).filter((x) => x !== q);
    h.unshift(q);
    store.set('history', h.slice(0, 30));
    paintHistory();
  }
  function paintHistory() {
    const h = store.get('history', []);
    const box = $('history');
    box.replaceChildren();
    if (!h.length) return;
    box.append(el('div', { class: 'histHead' }, el('h3', {}, 'Recent'), button('Clear', () => { store.set('history', []); paintHistory(); }, 'flat small')));
    for (const q of h) {
      const b = button('', () => { runSolve(q); window.scrollTo({ top: 0, behavior: 'smooth' }); }, 'histItem');
      try { const s = MathEngine.norm(q); const c = MathEngine.comparatorOf(s); if (/^[\x20-\x7e]*$/.test(q) && !/[a-z]{4,}/i.test(q.replace(/sin|cos|tan|sqrt|log|ln/g, ''))) katexInto(b, c ? MathEngine.tex(s.slice(0, c.i)) + c.op.replace('<=', '\\le').replace('>=', '\\ge') + MathEngine.tex(s.slice(c.i + c.len)) : MathEngine.tex(s)); else b.textContent = q; } catch (e) { b.textContent = q; }
      box.append(b);
    }
  }

  // ---- scan: a photo or a picture of a problem, read with OCR (tesseract.js, all on this device) ------
  const pick = el('input', { type: 'file', accept: 'image/*', hidden: true });
  document.body.append(pick);
  $('scanBtn').addEventListener('click', () => { pick.value = ''; pick.click(); });
  pick.addEventListener('change', () => { if (pick.files && pick.files[0]) cropDialog(pick.files[0]); });
  function cropDialog(file) {
    const back = el('div', { class: 'modalBack' });
    const box = el('div', { class: 'modal wide scanBox', role: 'dialog', 'aria-modal': 'true' });
    const cv = el('canvas', { class: 'scanCanvas' });
    const status = el('p', { class: 'small' }, 'Drag a box round the problem (one problem works best), then Read it.');
    const close = () => back.remove();
    let img, rect = null, drag = null, scale = 1;
    const read = button('Read it', () => doRead(), 'primary');
    box.append(el('h2', {}, 'Scan a problem'), status, el('div', { class: 'scanWrap' }, cv),
      el('div', { class: 'buttons' }, button('Cancel', close), button('Whole picture', () => { rect = null; paint(); }), read));
    back.append(box);
    document.body.append(back);
    const paint = () => {
      const ctx = cv.getContext('2d');
      ctx.drawImage(img, 0, 0, cv.width, cv.height);
      if (rect) {
        const [x, y, w, h] = norm(rect);
        ctx.fillStyle = 'rgba(0,0,0,.45)';
        ctx.fillRect(0, 0, cv.width, y); ctx.fillRect(0, y + h, cv.width, cv.height - y - h); ctx.fillRect(0, y, x, h); ctx.fillRect(x + w, y, cv.width - x - w, h);
        ctx.strokeStyle = '#4c7dff'; ctx.lineWidth = 3; ctx.strokeRect(x, y, w, h);
      }
    };
    const norm = ([x0, y0, x1, y1]) => [Math.min(x0, x1), Math.min(y0, y1), Math.abs(x1 - x0), Math.abs(y1 - y0)];
    createImageBitmap(file).then((b) => {
      img = b;
      const maxW = Math.min(900, window.innerWidth - 60), maxH = window.innerHeight * 0.55;
      scale = Math.min(maxW / b.width, maxH / b.height, 1);
      cv.width = Math.round(b.width * scale); cv.height = Math.round(b.height * scale);
      paint();
    }).catch(() => { status.textContent = 'That picture couldn’t be opened.'; read.disabled = true; });
    const at = (e) => { const r = cv.getBoundingClientRect(); return [(e.clientX - r.left) * cv.width / r.width, (e.clientY - r.top) * cv.height / r.height]; };
    cv.style.touchAction = 'none';
    cv.addEventListener('pointerdown', (e) => { cv.setPointerCapture(e.pointerId); const p = at(e); drag = p; rect = [p[0], p[1], p[0], p[1]]; paint(); });
    cv.addEventListener('pointermove', (e) => { if (!drag) return; const p = at(e); rect = [drag[0], drag[1], p[0], p[1]]; paint(); });
    cv.addEventListener('pointerup', () => { drag = null; if (rect) { const [, , w, h] = norm(rect); if (w < 12 || h < 8) { rect = null; paint(); } } });
    async function doRead() {
      if (!img) return;
      read.disabled = true;
      status.textContent = 'Getting the reader ready (the first time takes a little while)…';
      try {
        await need('tesseract');
        const [x, y, w, h] = rect ? norm(rect).map((v) => v / scale) : [0, 0, img.width, img.height];
        // bigger, grey and with more contrast: it reads better
        const k = Math.max(1, Math.min(3, 1400 / w));
        const c2 = el('canvas', { width: Math.round(w * k), height: Math.round(h * k) });
        const x2 = c2.getContext('2d');
        x2.filter = 'grayscale(1) contrast(1.6)';
        x2.fillStyle = '#fff'; x2.fillRect(0, 0, c2.width, c2.height);
        x2.drawImage(img, x, y, w, h, 0, 0, c2.width, c2.height);
        const worker = await ocrWorker((p) => { status.textContent = p; });
        status.textContent = 'Reading…';
        const { data } = await worker.recognize(c2);
        const text = ocrToMath(data.text || '');
        if (!text) { status.textContent = 'Nothing could be read. Try a sharper picture, or a box round just the problem.'; read.disabled = false; return; }
        close();
        problem.value = text; grow(); preview();
        toast('Check what was read, then Solve', 4000);
        problem.focus();
      } catch (e) { status.textContent = 'The reader didn’t work: ' + (e.message || e); read.disabled = false; }
    }
  }
  let ocrP = null;
  function ocrWorker(onStatus) {
    if (!ocrP) {
      ocrP = Tesseract.createWorker('eng', 1, {
        workerPath: new URL('lib/math/ocr/worker.min.js', location.href).href,
        corePath: new URL('lib/math/ocr/', location.href).href,
        langPath: new URL('lib/math/ocr/', location.href).href,
        workerBlobURL: false, cacheMethod: 'write',
        logger: (m) => { if (m && m.status && onStatus) onStatus((m.status[0].toUpperCase() + m.status.slice(1)) + (m.progress ? ' ' + Math.round(m.progress * 100) + '%' : '') + '…'); },
      }).then(async (w) => {
        await w.setParameters({ tessedit_pageseg_mode: '6', preserve_interword_spaces: '0' });
        return w;
      }).catch((e) => { ocrP = null; throw e; });
    }
    return ocrP;
  }
  // what OCR reads, as something to solve
  function ocrToMath(t) {
    let lines = t.split(/\n+/).map((l) => l.trim()).filter(Boolean);
    lines = lines.map((l) => l
      .replace(/[“”"'`’‘]/g, '').replace(/[—–−]/g, '-').replace(/×/g, '*').replace(/÷/g, '/').replace(/[{\[]/g, '(').replace(/[}\]]/g, ')')
      .replace(/\bX\b/g, 'x').replace(/(\d)\s*[oO](?=\d)/g, '$10').replace(/(?<=\d)[lI](?=\d)/g, '1').replace(/\bl(?=\d)/g, '1')
      .replace(/\b([xyzt])(\d)\b/g, '$1^$2')         // x2 is x squared (the small 2 is read as a 2)
      .replace(/\s*=\s*/g, ' = ').replace(/\s+/g, ' ').trim())
      .filter((l) => /[0-9a-z]/i.test(l));
    if (lines.length > 1 && lines.every((l) => /=/.test(l))) return lines.join('; ');
    return lines.join(' ');
  }

  // ---- graph -------------------------------------------------------------------------------------------
  let idN = 0;
  const uid = () => 'e' + Date.now().toString(36) + (idN++);
  const graphUI = {
    g: null, list: [], focused: null,
    show() {
      if (!this.g) this.init();
      requestAnimationFrame(() => { this.g.resize(); this.g.draw(); });
    },
    init() {
      this.list = store.get('graph', null) || [{ id: uid(), text: 'y = x^2', color: MathGraph.COLORS[0] }, { id: uid(), text: 'y = sin(x)', color: MathGraph.COLORS[1] }];
      this.g = new MathGraph($('graphCanvas'), {
        onItems: (items) => this.status(items),
        onSelect: (id) => { for (const r of document.querySelectorAll('.exprRow')) r.classList.toggle('sel', r.dataset.id === id); },
        onView: (v) => store.set('graphView', v),
      });
      const v = store.get('graphView', null);
      this.paintList();
      this.g.setExprs(this.list);
      if (v && v.ppu) { this.g.view = v; this.g.draw(); } else this.g.home();
      $('addExpr').addEventListener('click', () => { const e = { id: uid(), text: '', color: MathGraph.COLORS[this.list.length % MathGraph.COLORS.length] }; this.list.push(e); this.paintList(); this.editRow(e.id); });
      $('clearExprs').addEventListener('click', () => { if (!confirm('Clear all the expressions?')) return; this.list = [{ id: uid(), text: '', color: MathGraph.COLORS[0] }]; this.changed(); this.paintList(); this.editRow(this.list[0].id); });
      $('zoomIn').addEventListener('click', () => this.g.zoomAt(1.5, this.g.w / 2, this.g.h / 2));
      $('zoomOut').addEventListener('click', () => this.g.zoomAt(1 / 1.5, this.g.w / 2, this.g.h / 2));
      $('zoomHome').addEventListener('click', () => this.g.home());
      $('savePng').addEventListener('click', async () => { const b = await this.g.toBlob(2); const a = el('a', { href: URL.createObjectURL(b), download: 'Graph.png' }); document.body.append(a); a.click(); a.remove(); });
    },
    load(list) { if (!this.g) { store.set('graph', list); store.set('graphView', null); return; } this.list = list; this.paintList(); this.changed(); this.g.home(); },
    changed() { store.set('graph', this.list); if (this.g) this.g.setExprs(this.list); },
    paintList() {
      const box = $('exprList');
      box.replaceChildren(...this.list.map((e, i) => this.row(e, i)));
      if (this.g) this.status(this.g.items);
    },
    row(e, i) {
      const r = el('div', { class: 'exprRow', 'data-id': e.id });
      const dot = button('', () => { e.hidden = !e.hidden; dot.classList.toggle('off', !!e.hidden); this.changed(); }, 'exprDot' + (e.hidden ? ' off' : ''), { title: 'Show or hide', 'aria-label': 'Show or hide' });
      dot.style.setProperty('--c', e.color);
      dot.addEventListener('contextmenu', (ev) => { ev.preventDefault(); this.recolor(e, dot); });
      const input = el('input', { class: 'exprIn', value: e.text, spellcheck: 'false', autocapitalize: 'off', autocomplete: 'off', 'aria-label': 'Expression ' + (i + 1), placeholder: 'y = …' });
      const shown = el('div', { class: 'exprShown' });
      const paintShown = () => { const t = e.text.trim(); if (!t) { shown.replaceChildren(el('span', { class: 'small' }, 'Type an expression')); return; } try { shown.replaceChildren(K(exprTex(t), false)); } catch (err) { shown.textContent = t; } };
      paintShown();
      let tm = 0;
      input.addEventListener('input', () => { e.text = input.value; clearTimeout(tm); tm = setTimeout(() => { this.changed(); }, 140); });
      input.addEventListener('focus', () => { r.classList.add('editing'); this.focused = e.id; this.g.selected = e.id; this.g.draw(); });
      input.addEventListener('blur', () => { r.classList.remove('editing'); paintShown(); this.changed(); });
      input.addEventListener('keydown', (ev) => {
        if (ev.key === 'Enter') { ev.preventDefault(); const k = this.list.indexOf(e); if (k === this.list.length - 1) $('addExpr').click(); else this.editRow(this.list[k + 1].id); }
        if (ev.key === 'Backspace' && !input.value && this.list.length > 1) { ev.preventDefault(); const k = this.list.indexOf(e); this.list.splice(k, 1); this.changed(); this.paintList(); this.editRow(this.list[Math.max(0, k - 1)].id); }
      });
      shown.addEventListener('click', () => this.editRow(e.id));
      const del = button('×', () => { this.list = this.list.filter((x) => x !== e); if (!this.list.length) this.list.push({ id: uid(), text: '', color: MathGraph.COLORS[0] }); this.changed(); this.paintList(); }, 'icon small exprDel', { 'aria-label': 'Delete' });
      const extra = el('div', { class: 'exprExtra' });
      r.append(dot, el('div', { class: 'exprMain' }, shown, input, extra), del);
      return r;
    },
    editRow(id) { const r = document.querySelector('.exprRow[data-id="' + id + '"] .exprIn'); if (r) { r.closest('.exprRow').classList.add('editing'); r.focus(); r.setSelectionRange(r.value.length, r.value.length); } },
    recolor(e, dot) { const k = MathGraph.COLORS.indexOf(e.color); e.color = MathGraph.COLORS[(k + 1) % MathGraph.COLORS.length]; dot.style.setProperty('--c', e.color); this.changed(); },
    // under each row: its error, its value, or its slider
    status(items) {
      for (const it of items || []) {
        const row = document.querySelector('.exprRow[data-id="' + it.id + '"]');
        if (!row) continue;
        const ex = row.querySelector('.exprExtra');
        const e = this.list.find((x) => x.id === it.id);
        ex.replaceChildren();
        row.classList.toggle('bad', it.kind === 'error');
        if (it.kind === 'error') {
          ex.append(el('span', { class: 'exprErr' }, '⚠︎ ' + it.error));
          if (it.missing) for (const v of it.missing) ex.append(button('add slider: ' + v, () => { const k = this.list.indexOf(e); this.list.splice(k, 0, { id: uid(), text: v + ' = 1', color: '#888' }); this.changed(); this.paintList(); }, 'chip small'));
        } else if (it.kind === 'value') ex.append(el('span', { class: 'exprVal' }, '= ' + (Number.isFinite(it.value) ? MathEngine.fmtNum(it.value, 10) : 'undefined')));
        else if (it.kind === 'slider' && it.isNumber) {
          const range = el('input', { type: 'range', min: it.min, max: it.max, step: it.step || (it.max - it.min) / 200, value: it.value, 'aria-label': it.name });
          const lo = el('input', { class: 'sl', value: it.min, 'aria-label': 'Smallest' }), hi = el('input', { class: 'sl', value: it.max, 'aria-label': 'Largest' });
          let playing = null;
          const set = (v) => { const r = Number(v.toPrecision(6)); e.text = it.name + ' = ' + r; row.querySelector('.exprIn').value = e.text; row.querySelector('.exprShown').replaceChildren(K(exprTex(e.text), false)); store.set('graph', this.list); this.g.setExprs(this.list); };
          range.addEventListener('input', () => set(Number(range.value)));
          lo.addEventListener('change', () => { e.min = Number(lo.value); range.min = e.min; this.changed(); });
          hi.addEventListener('change', () => { e.max = Number(hi.value); range.max = e.max; this.changed(); });
          const play = button('▶︎', () => {
            if (playing) { cancelAnimationFrame(playing); playing = null; play.textContent = '▶︎'; return; }
            play.textContent = '❚❚';
            let dir = 1, last = performance.now();
            const tick = (now) => {
              if (!row.isConnected) return;
              let v = Number(range.value) + dir * (it.max - it.min) * (now - last) / 4000; last = now;
              if (v > it.max) { v = it.max; dir = -1; } if (v < it.min) { v = it.min; dir = 1; }
              range.value = v; set(v);
              playing = requestAnimationFrame(tick);
            };
            playing = requestAnimationFrame(tick);
          }, 'icon small', { 'aria-label': 'Play' });
          ex.append(el('div', { class: 'slider' }, play, lo, range, hi));
        }
      }
    },
  };
  function exprTex(t) {
    let s = t, conds = [];
    let mm;
    while ((mm = /\{([^{}]*)\}\s*$/.exec(s))) { conds.unshift(mm[1]); s = s.slice(0, mm.index).trim(); }
    const n = MathEngine.norm(s, new Set(['f', 'g', 'h']));
    const c = MathEngine.comparatorOf(n);
    const side = (q) => (/^\(.*\)$/.test(q.trim()) && MathEngine.splitTop(q.trim().slice(1, -1), ',').length === 2 ? '\\left(' + MathEngine.splitTop(q.trim().slice(1, -1), ',').map((p) => MathEngine.tex(p)).join(',\\ ') + '\\right)' : MathEngine.tex(q));
    let out = c ? side(n.slice(0, c.i)) + ' ' + ({ '=': '=', '<': '<', '>': '>', '<=': '\\le', '>=': '\\ge', '!=': '\\ne' })[c.op] + ' ' + side(n.slice(c.i + c.len)) : side(n);
    if (conds.length) out += '\\quad\\left\\{' + conds.map((q) => q.replace(/<=/g, '\\le ').replace(/>=/g, '\\ge ').replace(/θ/g, '\\theta ')).join(',\\ ') + '\\right\\}';
    return out.replace(/theta/g, '\\theta').replace(/\\\\theta/g, '\\theta');
  }

  // ---- calculator ------------------------------------------------------------------------------------
  const calcUI = {
    deg: store.get('deg', false), inv: false, ans: 0, fracMode: false, ready: false,
    show() { if (!this.ready) this.init(); setTimeout(() => $('calcIn').focus({ preventScroll: true }), 30); },
    init() {
      this.ready = true;
      const input = $('calcIn');
      // on a phone or tablet the keys below are the keyboard
      if (!matchMedia('(pointer: coarse)').matches) input.removeAttribute('inputmode');
      // two fixed blocks, the same on every screen: the functions (5 across) and a number pad (4 across)
      const SCI = [
        ['deg', 'rad'], ['inv', 'inv'], ['sin', 'sin('], ['cos', 'cos('], ['tan', 'tan('],
        ['ln', 'ln('], ['log', 'log('], ['√', 'sqrt('], ['x²', '^2'], ['xʸ', '^'],
        ['(', '('], [')', ')'], ['π', 'π'], ['e', 'e'], ['n!', '!'],
        ['1/x', '1/('], ['|x|', 'abs('], ['×10ˣ', '*10^'], ['ans', 'ans'], ['a/b', 'frac'],
      ];
      const PAD = [
        ['AC', 'clear'], ['⌫', 'back'], ['%', '%'], ['÷', '/'],
        ['7', '7'], ['8', '8'], ['9', '9'], ['×', '*'],
        ['4', '4'], ['5', '5'], ['6', '6'], ['−', '-'],
        ['1', '1'], ['2', '2'], ['3', '3'], ['+', '+'],
        ['0', '0'], ['.', '.'], ['=', 'eq'],
      ];
      const keys = $('calcKeys');
      const block = (list, cls) => {
        const g = el('div', { class: cls });
        for (const [l, v] of list) {
          const b = button(l, () => this.key(v), 'ck' + (/^[0-9.]$/.test(v) ? ' num' : '') + (['/', '*', '-', '+'].includes(v) ? ' op' : '') + (v === 'eq' ? ' eq' : '') + (v === 'clear' || v === 'back' ? ' del' : '') + (v === 'rad' || v === 'inv' ? ' mode' : '') + (v === '0' ? ' zero' : ''), { 'data-v': v, 'aria-label': { back: 'Delete', clear: 'Clear', eq: 'Equals', frac: 'Fraction or decimal', rad: 'Degrees or radians', inv: 'Inverse functions' }[v] || null });
          b.addEventListener('pointerdown', (e) => e.preventDefault());
          g.append(b);
        }
        return g;
      };
      keys.append(block(SCI, 'sciKeys'), block(PAD, 'padKeys'));
      input.addEventListener('input', () => this.live());
      input.addEventListener('keydown', (e) => { if (e.key === 'Enter') { e.preventDefault(); this.key('eq'); } else if (e.key === 'Escape') this.key('clear'); });
      this.paintModes();
      this.paintTape();
    },
    scope() {
      const r = this.deg ? Math.PI / 180 : 1;
      return { ans: this.ans, sin: (x) => Math.sin(x * r), cos: (x) => Math.cos(x * r), tan: (x) => Math.tan(x * r), asin: (x) => Math.asin(x) / r, acos: (x) => Math.acos(x) / r, atan: (x) => Math.atan(x) / r };
    },
    calc(s) {
      const n = MathEngine.norm(s.replace(/(\d+(?:\.\d+)?)%/g, '($1/100)')).replace(/(\d|\))!/g, '$1!');
      const v = math.evaluate(n, this.scope());
      return typeof v === 'number' ? v : v && v.re != null ? v : Number(v);
    },
    show2(v) {
      if (typeof v !== 'number') return math.format(v, { precision: 12 });
      if (this.fracMode) { const e = MathEngine.exactForm(v); if (e) return e.text; }
      return MathEngine.fmtNum(v, 12);
    },
    live() {
      const s = $('calcIn').value.trim();
      if (!s) { $('calcOut').textContent = ''; return; }
      try { const v = this.calc(s); $('calcOut').textContent = '= ' + this.show2(v); $('calcOut').classList.remove('bad'); } catch (e) { $('calcOut').textContent = ''; }
    },
    key(v) {
      const input = $('calcIn');
      if (v === 'rad') { this.deg = !this.deg; store.set('deg', this.deg); this.paintModes(); this.live(); return; }
      if (v === 'inv') { this.inv = !this.inv; this.paintModes(); return; }
      if (v === 'frac') { this.fracMode = !this.fracMode; this.paintModes(); this.live(); this.paintTape(); return; }
      if (v === 'clear') { input.value = ''; this.live(); return; }
      if (v === 'back') { const a = input.selectionStart ?? input.value.length; if (a > 0) { input.value = input.value.slice(0, a - 1) + input.value.slice(input.selectionEnd ?? a); input.setSelectionRange(a - 1, a - 1); } this.live(); return; }
      if (v === 'eq') {
        const s = input.value.trim();
        if (!s) return;
        try {
          const r = this.calc(s);
          this.ans = typeof r === 'number' ? r : this.ans;
          const tape = store.get('tape', []);
          tape.push([s, typeof r === 'number' ? r : math.format(r, { precision: 12 })]);
          store.set('tape', tape.slice(-60));
          input.value = typeof r === 'number' ? MathEngine.fmtNum(r, 12) : math.format(r, { precision: 12 });
          this.paintTape(); this.live();
        } catch (e) { $('calcOut').textContent = 'Error: ' + String(e.message || e).replace(/\(char \d+\)/, ''); $('calcOut').classList.add('bad'); }
        return;
      }
      if (this.inv && /^(sin|cos|tan)\($/.test(v)) v = 'a' + v;
      if (this.inv && v === 'ln(') v = 'e^(';
      if (this.inv && v === 'log(') v = '10^(';
      if (this.inv && v === 'sqrt(') v = '^(1/3)';
      if (this.inv) { this.inv = false; this.paintModes(); }
      // a new number after a result starts again; an operator goes on from it
      insertAt(input, v);
      this.live();
    },
    paintModes() {
      const k = $('calcKeys');
      const d = k.querySelector('[data-v="rad"]'); if (d) d.textContent = this.deg ? 'deg' : 'rad';
      const i = k.querySelector('[data-v="inv"]'); if (i) i.classList.toggle('on', this.inv);
      const f = k.querySelector('[data-v="frac"]'); if (f) f.classList.toggle('on', this.fracMode);
      const map = { 'sin(': ['sin', 'sin⁻¹'], 'cos(': ['cos', 'cos⁻¹'], 'tan(': ['tan', 'tan⁻¹'], 'ln(': ['ln', 'eˣ'], 'log(': ['log', '10ˣ'], 'sqrt(': ['√', '∛'] };
      for (const [v, [a, b]] of Object.entries(map)) { const x = k.querySelector('[data-v="' + v + '"]'); if (x) x.textContent = this.inv ? b : a; }
      $('calcMode').textContent = this.deg ? 'DEG' : 'RAD';
    },
    paintTape() {
      const t = $('tape');
      const list = store.get('tape', []);
      t.replaceChildren(...list.slice(-30).map(([q, r]) => {
        const b = button('', () => { insertAt($('calcIn'), String(typeof r === 'number' ? MathEngine.fmtNum(r, 12) : r)); this.live(); }, 'tapeRow');
        b.append(el('span', { class: 'tq' }, q), el('span', { class: 'tr' }, '= ' + (typeof r === 'number' ? this.show2(r) : r)));
        return b;
      }));
      if (list.length) t.append(button('Clear history', () => { store.set('tape', []); this.paintTape(); }, 'flat small'));
      t.scrollTop = t.scrollHeight;
    },
  };

  // ---- converter ---------------------------------------------------------------------------------------
  const UNITS = {
    Length: [['m', 'metre'], ['km', 'kilometre'], ['cm', 'centimetre'], ['mm', 'millimetre'], ['um', 'micrometre'], ['nm', 'nanometre'], ['mi', 'mile'], ['yd', 'yard'], ['ft', 'foot'], ['in', 'inch'], ['nauticalMile', 'nautical mile'], ['lightyear', 'light year'], ['au', 'astronomical unit']],
    Weight: [['kg', 'kilogram'], ['g', 'gram'], ['mg', 'milligram'], ['tonne', 'tonne'], ['lb', 'pound'], ['oz', 'ounce'], ['stone', 'stone'], ['ton', 'US ton'], ['ct', 'carat']],
    Temperature: [['degC', '°C Celsius'], ['degF', '°F Fahrenheit'], ['K', 'K Kelvin'], ['degR', '°R Rankine']],
    Area: [['m2', 'square metre'], ['km2', 'square kilometre'], ['cm2', 'square centimetre'], ['mm2', 'square millimetre'], ['hectare', 'hectare'], ['are', 'are'], ['acre', 'acre'], ['mi2', 'square mile'], ['yd2', 'square yard'], ['ft2', 'square foot'], ['in2', 'square inch']],
    Volume: [['L', 'litre'], ['mL', 'millilitre'], ['cL', 'centilitre'], ['dL', 'decilitre'], ['m3', 'cubic metre'], ['cm3', 'cubic centimetre'], ['gal', 'gallon (US)'], ['qt', 'quart (US)'], ['pt', 'pint (US)'], ['cup', 'cup (US)'], ['floz', 'fluid ounce (US)'], ['tablespoon', 'tablespoon'], ['teaspoon', 'teaspoon'], ['ft3', 'cubic foot'], ['in3', 'cubic inch']],
    Speed: [['m/s', 'metres per second'], ['km/h', 'kilometres per hour'], ['mi/h', 'miles per hour'], ['knot', 'knot'], ['ft/s', 'feet per second']],
    Time: [['s', 'second'], ['ms', 'millisecond'], ['us', 'microsecond'], ['min', 'minute'], ['h', 'hour'], ['day', 'day'], ['week', 'week'], ['month', 'month'], ['year', 'year'], ['decade', 'decade'], ['century', 'century']],
    Data: [['b', 'bit'], ['B', 'byte'], ['kB', 'kilobyte'], ['MB', 'megabyte'], ['GB', 'gigabyte'], ['TB', 'terabyte'], ['KiB', 'kibibyte'], ['MiB', 'mebibyte'], ['GiB', 'gibibyte'], ['TiB', 'tebibyte'], ['Mb', 'megabit'], ['Gb', 'gigabit']],
    Energy: [['J', 'joule'], ['kJ', 'kilojoule'], ['cal', 'calorie'], ['kcal', 'kilocalorie'], ['Wh', 'watt hour'], ['kWh', 'kilowatt hour'], ['eV', 'electronvolt'], ['BTU', 'BTU']],
    Pressure: [['Pa', 'pascal'], ['kPa', 'kilopascal'], ['bar', 'bar'], ['mbar', 'millibar'], ['atm', 'atmosphere'], ['psi', 'psi'], ['mmHg', 'mmHg'], ['torr', 'torr']],
    Power: [['W', 'watt'], ['kW', 'kilowatt'], ['MW', 'megawatt'], ['hp', 'horsepower'], ['BTU/h', 'BTU per hour']],
    Angle: [['deg', 'degree'], ['rad', 'radian'], ['grad', 'gradian'], ['cycle', 'turn'], ['arcmin', 'arcminute'], ['arcsec', 'arcsecond']],
    Frequency: [['Hz', 'hertz'], ['kHz', 'kilohertz'], ['MHz', 'megahertz'], ['GHz', 'gigahertz'], ['rpm', 'per minute (rpm)']],
    'Fuel use': null,
    'Number bases': null,
  };
  const unitsUI = {
    cat: store.get('unitCat', 'Length'), ready: false,
    show() { if (!this.ready) this.init(); this.paint(); },
    init() {
      this.ready = true;
      // only the units this math.js knows
      for (const [c, list] of Object.entries(UNITS)) if (list) UNITS[c] = list.filter(([u]) => { try { math.unit(1, u); return true; } catch (e) { return u === 'rpm'; } });
      try { math.createUnit('rpm', '1/min'); } catch (e) { /* */ }
      if (location.hash === '#units') this.cat = this.cat || 'Length';
    },
    paint() {
      const cats = $('unitCats');
      cats.replaceChildren(...Object.keys(UNITS).map((c) => button(c, () => { this.cat = c; store.set('unitCat', c); this.paint(); }, 'chip' + (c === this.cat ? ' on' : ''))));
      const box = $('unitBox');
      box.replaceChildren();
      if (this.cat === 'Number bases') { this.bases(box); return; }
      if (this.cat === 'Fuel use') { this.fuel(box); return; }
      const list = UNITS[this.cat] || [];
      const st = store.get('unit.' + this.cat, { v: '1', a: list[0][0], b: (list[1] || list[0])[0] });
      const v = el('input', { class: 'uval', value: st.v, inputmode: 'decimal', 'aria-label': 'Value' });
      const sel = (cur) => { const s = el('select', {}); for (const [u, name] of list) s.append(el('option', { value: u, selected: u === cur }, name + ' (' + u.replace('deg', '°').replace('2', '²').replace('3', '³') + ')')); return s; };
      const a = sel(st.a), b = sel(st.b);
      const out = el('div', { class: 'uout' });
      const table = el('table', { class: 'ansTable utable' });
      const conv = () => {
        const val = Number(String(v.value).replace(',', '.'));
        store.set('unit.' + this.cat, { v: v.value, a: a.value, b: b.value });
        if (!Number.isFinite(val)) { out.textContent = '—'; table.replaceChildren(); return; }
        const to = (u) => { try { return math.unit(val, a.value).toNumber(u); } catch (e) { return NaN; } };
        out.textContent = MathEngine.fmtNum(to(b.value), 10) + ' ' + b.selectedOptions[0].textContent.replace(/\s*\(.*\)$/, '');
        table.replaceChildren(...list.map(([u, name]) => el('tr', { class: u === b.value ? 'on' : '' }, el('th', {}, name), el('td', {}, MathEngine.fmtNum(to(u), 10)))));
      };
      v.addEventListener('input', conv); a.addEventListener('change', conv); b.addEventListener('change', conv);
      const swap = button('⇅', () => { const t = a.value; a.value = b.value; b.value = t; conv(); }, 'icon swap', { title: 'Swap', 'aria-label': 'Swap' });
      box.append(el('div', { class: 'urow' }, v, a), el('div', { class: 'urow mid' }, swap), el('div', { class: 'urow' }, out, b), table);
      conv();
    },
    fuel(box) {
      const v = el('input', { class: 'uval', value: store.get('fuel', '6.5'), inputmode: 'decimal' });
      const out = el('table', { class: 'ansTable utable' });
      const kinds = [['l100', 'litres per 100 km'], ['kml', 'km per litre'], ['mpg', 'miles per gallon (US)'], ['mpguk', 'miles per gallon (UK)']];
      const from = el('select', {}, ...kinds.map(([k, n]) => el('option', { value: k }, n)));
      const conv = () => {
        store.set('fuel', v.value);
        const x = Number(v.value.replace(',', '.'));
        const l100 = from.value === 'l100' ? x : from.value === 'kml' ? 100 / x : from.value === 'mpg' ? 235.214583 / x : 282.480936 / x;
        const vals = { l100, kml: 100 / l100, mpg: 235.214583 / l100, mpguk: 282.480936 / l100 };
        out.replaceChildren(...kinds.map(([k, n]) => el('tr', {}, el('th', {}, n), el('td', {}, Number.isFinite(vals[k]) ? MathEngine.fmtNum(vals[k], 6) : '—'))));
      };
      v.addEventListener('input', conv); from.addEventListener('change', conv);
      box.append(el('div', { class: 'urow' }, v, from), out);
      conv();
    },
    bases(box) {
      const st = store.get('bases', { v: '255', base: 10 });
      const v = el('input', { class: 'uval mono', value: st.v, autocapitalize: 'off', spellcheck: 'false' });
      const base = el('select', {}, ...[[2, 'binary (2)'], [8, 'octal (8)'], [10, 'decimal (10)'], [16, 'hexadecimal (16)'], [36, 'base 36']].map(([b, n]) => el('option', { value: b, selected: b === st.base }, n)));
      const out = el('table', { class: 'ansTable utable' });
      const conv = () => {
        const b = Number(base.value);
        store.set('bases', { v: v.value, base: b });
        let n = null;
        try {
          const s = v.value.trim().toLowerCase().replace(/^0[xbo]/, '').replace(/[\s_]/g, '');
          const neg = s.startsWith('-');
          const digits = neg ? s.slice(1) : s;
          if (!digits) throw new Error('empty');
          n = 0n;
          for (const ch of digits) { const d = parseInt(ch, 36); if (!(d < b)) throw new Error('digit'); n = n * BigInt(b) + BigInt(d); }
          if (neg) n = -n;
        } catch (e) { n = null; }
        out.replaceChildren(...[[2, 'Binary'], [8, 'Octal'], [10, 'Decimal'], [16, 'Hexadecimal'], [36, 'Base 36']].map(([bb, name]) => el('tr', {}, el('th', {}, name), el('td', { class: 'mono' }, n == null ? '—' : group(n.toString(bb).toUpperCase(), bb)))));
        if (n != null && n >= 0n && n < 1114112n) out.append(el('tr', {}, el('th', {}, 'Character'), el('td', {}, n > 31n ? String.fromCodePoint(Number(n)) : '(control)')));
      };
      const group = (s, b) => (b === 2 ? s.replace(/\B(?=(\d{4})+(?!\d))/g, ' ') : b === 10 ? s.replace(/\B(?=(\d{3})+(?!\d))/g, ' ') : s);
      v.addEventListener('input', conv); base.addEventListener('change', conv);
      box.append(el('div', { class: 'urow' }, v, base), out);
      conv();
    },
  };

  // ---- start -----------------------------------------------------------------------------------------------
  paintHistory();
  const first = location.hash.slice(1);
  showTab(TABS.includes(first) ? first : store.get('tab', 'solve'));
  // the bigger libraries, while nothing else is going on
  (window.requestIdleCallback || ((f) => setTimeout(f, 1500)))(() => { need('nerdamer').catch(() => {}); need('mathsteps').catch(() => {}); });
  // LaTeX as plain text for a page: \frac{1}{2} → 1/2, x_{1} → x₁, \sqrt{2} → √(2)
  function texPlain(t) {
    let s = String(t || '');
    const SUB = { 0: '₀', 1: '₁', 2: '₂', 3: '₃', 4: '₄', 5: '₅', 6: '₆', 7: '₇', 8: '₈', 9: '₉' };
    for (let i = 0; i < 6; i++) s = s.replace(/\\[dt]?frac\{([^{}]*)\}\{([^{}]*)\}/g, (m, a, b) => (/^[\w.]+$/.test(a) ? a : '(' + a + ')') + '/' + (/^[\w.]+$/.test(b) ? b : '(' + b + ')')).replace(/\\sqrt\{([^{}]*)\}/g, '√($1)').replace(/\\text\{([^{}]*)\}/g, '$1');
    s = s.replace(/_\{(\d+)\}/g, (m, d) => d.replace(/\d/g, (c) => SUB[c])).replace(/\^\{([^{}]*)\}/g, '^($1)').replace(/\^\(([\w.]+)\)/g, '^$1')
      .replace(/\\left|\\right/g, '').replace(/\\quad|\\qquad|\\,|\\;|\\ /g, ' ').replace(/\\cdot|\\times/g, '·').replace(/\\le/g, '≤').replace(/\\ge/g, '≥').replace(/\\ne/g, '≠')
      .replace(/\\pi/g, 'π').replace(/\\theta/g, 'θ').replace(/\\infty/g, '∞').replace(/\\in/g, '∈').replace(/\\cup/g, '∪').replace(/\\pm/g, '±').replace(/\\(\w+)/g, '$1').replace(/[{}]/g, '').replace(/\s+/g, ' ');
    return s.trim();
  }
  // what a notebook puts on its page from here: the calculation or the problem with its answer
  function forPage() {
    if (tab === 'calc') {
      const s = $('calcIn').value.trim();
      if (!s) return '';
      const tape = store.get('tape', []), last = tape[tape.length - 1];
      if (last && s === (typeof last[1] === 'number' ? MathEngine.fmtNum(last[1], 12) : String(last[1]))) return last[0] + ' = ' + (typeof last[1] === 'number' ? calcUI.show2(last[1]) : last[1]);
      const out = $('calcOut').textContent.trim();
      return out && !$('calcOut').classList.contains('bad') ? s + ' ' + out : s;
    }
    if (tab === 'solve') {
      if (!lastAnswer) return problem.value.trim();
      const lines = lastAnswer.r.results.map((x) => (x.label ? x.label + ': ' : '') + (x.text || texPlain(x.tex)) + (x.approx && !x.text ? '  (≈ ' + x.approx + ')' : ''));
      return [lastAnswer.q].concat(lines).join('\n');
    }
    return '';
  }
  window.mathUI = { runSolve, graphUI, calcUI, unitsUI, ocrToMath, showTab, forPage, tab: () => tab };
})();
