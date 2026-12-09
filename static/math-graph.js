// Pi Notes Math: the graph. Functions, x = g(y), implicit curves, inequalities, parametric and polar curves,
// points, sliders and domain limits {x > 0}; zeros, turning points and crossings on a tap; pan, pinch and wheel zoom.
(function (G) {
  'use strict';
  const COLORS = ['#c74440', '#2d70b3', '#388c46', '#6042a6', '#fa7e19', '#1b2230', '#c2255c', '#0c8599'];
  const RESERVED = new Set(['x', 'y', 't', 'theta', 'r', 'e', 'pi', 'i']);
  const E = () => G.MathEngine;
  const M = () => G.math;

  function niceStep(raw) {
    const p = Math.pow(10, Math.floor(Math.log10(raw))), f = raw / p;
    return (f < 1.5 ? 1 : f < 3.5 ? 2 : f < 7.5 ? 5 : 10) * p;
  }
  function fmt(v, step) {
    if (Math.abs(v) < step * 1e-6) return '0';
    const d = Math.max(0, -Math.floor(Math.log10(step) + 1e-9));
    const a = Math.abs(v);
    if (a >= 1e6 || (a < 1e-4 && a > 0)) return v.toExponential(1).replace('e+', 'e');
    return v.toFixed(Math.min(10, d)).replace('-', '−');
  }
  const short = (v) => { if (!Number.isFinite(v)) return '—'; const s = Math.abs(v) < 1e-10 ? '0' : String(Number(v.toPrecision(6))); return s.replace('-', '−'); };

  class MathGraph {
    constructor(canvas, opts) {
      this.c = canvas;
      this.ctx = canvas.getContext('2d');
      this.opts = opts || {};
      this.view = { cx: 0, cy: 0, ppu: 40 };
      this.exprs = [];
      this.items = [];
      this.scope = {};
      this.selected = null;
      this.marks = [];          // points of interest on screen
      this.label = null;        // { x, y, color, text } shown
      this.trace = null;
      this.ptrs = new Map();
      this.dpr = 1;
      this.raf = 0;
      this.bind();
      this.resize();
      if (G.ResizeObserver) { this.ro = new ResizeObserver(() => { this.resize(); this.draw(); }); this.ro.observe(canvas); }
    }
    resize() {
      const r = this.c.getBoundingClientRect();
      this.w = Math.max(10, r.width); this.h = Math.max(10, r.height);
      this.dpr = Math.min(3, G.devicePixelRatio || 1);
      this.c.width = Math.round(this.w * this.dpr); this.c.height = Math.round(this.h * this.dpr);
    }
    // world <-> screen
    sx(x) { return this.w / 2 + (x - this.view.cx) * this.view.ppu; }
    sy(y) { return this.h / 2 - (y - this.view.cy) * this.view.ppu; }
    wx(px) { return this.view.cx + (px - this.w / 2) / this.view.ppu; }
    wy(py) { return this.view.cy - (py - this.h / 2) / this.view.ppu; }
    home() { this.view = { cx: 0, cy: 0, ppu: Math.max(this.w * 0.8, this.h) / 24 }; this.draw(); this.changed(); }
    zoomAt(f, px, py) {
      const x = this.wx(px), y = this.wy(py);
      this.view.ppu = Math.max(1e-4, Math.min(1e7, this.view.ppu * f));
      this.view.cx = x - (px - this.w / 2) / this.view.ppu;
      this.view.cy = y + (py - this.h / 2) / this.view.ppu;
      this.draw(); this.changed();
    }
    changed() { if (this.opts.onView) this.opts.onView(this.view); }

    // ---- the expressions -----------------------------------------------------------------------------
    setExprs(list) {
      this.exprs = list;
      this.compile();
      this.draw();
    }
    compile() {
      const m = M(), En = E();
      const scope = {};
      const items = [];
      const fnNames = new Set();
      for (const e of this.exprs) { const mm = /^\s*([a-zA-Z])\s*\(\s*([a-z]+)\s*\)\s*=/.exec(e.text || ''); if (mm) fnNames.add(mm[1]); }
      // constants and functions first (in their order), so the others can use them
      const pending = [];
      for (const e of this.exprs) {
        const it = { id: e.id, color: e.color, hidden: !!e.hidden, kind: 'empty', text: e.text || '' };
        items.push(it);
        let t = (e.text || '').trim();
        if (!t) continue;
        // {x > 0} limits at the end
        const conds = [];
        let mm;
        while ((mm = /\{([^{}]*)\}\s*$/.exec(t))) { conds.unshift(mm[1]); t = t.slice(0, mm.index).trim(); }
        it.conds = conds;
        try {
          let s = En.norm(t, fnNames);
          s = s.replace(/\bθ\b/g, 'theta');
          if ((mm = /^\s*([a-zA-Z])\s*\(\s*([a-z]+)\s*\)\s*=\s*(.+)$/.exec(s))) {
            it.kind = 'define'; it.name = mm[1]; it.param = mm[2]; it.body = m.parse(mm[3]);
            const f = (body, param) => { const code = body.compile(); return (v) => { const sc = Object.assign({}, scope); sc[param] = v; return num(code.evaluate(sc)); }; };
            scope[it.name] = f(it.body, it.param);
            if (it.param === 'x') { it.plot = 'fx'; it.node = it.body; }
            continue;
          }
          if ((mm = /^\s*([a-zA-Z]\w*)\s*=\s*(.+)$/.exec(s)) && !RESERVED.has(mm[1]) && !fnNames.has(mm[1])) {
            const rhs = m.parse(mm[2]);
            const free = En.varsOf(rhs).filter((v) => !(v in scope));
            if (!free.length) {
              const v = num(rhs.compile().evaluate(Object.assign({}, scope)));
              it.kind = 'slider'; it.name = mm[1]; it.value = v;
              it.min = e.min != null ? e.min : Math.min(-10, Math.floor(v)); it.max = e.max != null ? e.max : Math.max(10, Math.ceil(v)); it.step = e.step || 0;
              it.isNumber = /^\s*-?[\d.]+\s*$/.test(mm[2]);
              scope[it.name] = v;
              continue;
            }
          }
          pending.push([it, s]);
        } catch (err) { it.kind = 'error'; it.error = cleanErr(err); }
      }
      for (const [it, s] of pending) {
        try { this.compileOne(it, s, scope); } catch (err) { it.kind = 'error'; it.error = cleanErr(err); }
      }
      this.scope = scope;
      this.items = items;
      if (this.opts.onItems) this.opts.onItems(items);
    }
    compileOne(it, s, scope) {
      const m = M(), En = E();
      const known = (v) => v in scope || RESERVED.has(v);
      const missing = (node) => En.varsOf(node).filter((v) => !known(v));
      const cmp = En.comparatorOf(s);
      it.condFns = (it.conds || []).map((c) => condFn(c, scope)).filter(Boolean);
      it.range = null;
      for (const c of it.conds || []) { const r = /^\s*(-?[\w.*/+\-() ]+?)\s*<=?\s*(t|theta)\s*<=?\s*(-?[\w.*/+\-() ]+?)\s*$/.exec(En.norm(c)); if (r) it.range = [num(m.evaluate(r[1], Object.assign({}, scope))), num(m.evaluate(r[3], Object.assign({}, scope)))]; }
      const fail = (node) => { const miss = missing(node); if (miss.length) { it.kind = 'error'; it.missing = miss; it.error = 'Not known yet: ' + miss.join(', '); return true; } return false; };
      // a point, points, or a parametric curve
      if (/^\(/.test(s) && !cmp) {
        const parts = En.splitTop(s, ',');
        const pts = [];
        let param = null;
        for (const p of parts.length > 1 && parts.every((q) => /^\(.*\)$/.test(q)) ? parts : [s]) {
          const inner = En.splitTop(p.replace(/^\(|\)$/g, ''), ',');
          if (inner.length !== 2) throw new Error('A point needs two numbers: (x, y)');
          const nx = m.parse(inner[0]), ny = m.parse(inner[1]);
          const vs = [...new Set([...En.varsOf(nx), ...En.varsOf(ny)])].filter((v) => !(v in scope));
          if (vs.length === 1 && (vs[0] === 't' || vs[0] === 'theta')) { param = { x: nx.compile(), y: ny.compile(), v: vs[0], node: [nx, ny] }; break; }
          if (fail(nx) || fail(ny)) return;
          pts.push([num(nx.compile().evaluate(Object.assign({}, scope))), num(ny.compile().evaluate(Object.assign({}, scope)))]);
        }
        if (param) { it.kind = 'param'; it.fx = param.x; it.fy = param.y; it.pv = param.v; return; }
        it.kind = 'points'; it.pts = pts; return;
      }
      if (!cmp) {
        const node = m.parse(s);
        const vs = En.varsOf(node).filter((v) => !(v in scope));
        if (vs.length === 0) { it.kind = 'value'; it.value = num(node.compile().evaluate(Object.assign({}, scope))); return; }
        if (fail(node)) return;
        if (vs.every((v) => v === 'x')) { it.kind = 'fx'; it.node = node; it.code = node.compile(); return; }
        if (vs.every((v) => v === 'x' || v === 'y')) { it.kind = 'implicit'; it.code = node.compile(); it.op = '='; it.zeroIsExpr = true; return; }
        throw new Error('Use x (and y) in a graph');
      }
      const lhs = s.slice(0, cmp.i).trim(), rhs = s.slice(cmp.i + cmp.len).trim();
      const L = m.parse(lhs), R = m.parse(rhs);
      if (fail(L) || fail(R)) return;
      const dep = (n, v) => En.varsOf(n).includes(v);
      const only = (n, v) => En.varsOf(n).filter((q) => !(q in scope)).every((q) => q === v);
      it.op = cmp.op;
      if (lhs === 'y' && only(R, 'x')) { it.kind = cmp.op === '=' ? 'fx' : 'yineq'; it.node = R; it.code = R.compile(); return; }
      if (rhs === 'y' && only(L, 'x')) { it.kind = cmp.op === '=' ? 'fx' : 'yineq'; it.op = flip(cmp.op); it.node = L; it.code = L.compile(); return; }
      if (lhs === 'x' && only(R, 'y') && cmp.op === '=') { it.kind = 'fy'; it.code = R.compile(); return; }
      if (lhs === 'r' && only(R, 'theta') && cmp.op === '=') { it.kind = 'polar'; it.code = R.compile(); return; }
      const diff = m.parse('(' + lhs + ') - (' + rhs + ')');
      if (!dep(diff, 'x') && !dep(diff, 'y')) { it.kind = 'value'; it.value = NaN; return; }
      it.kind = cmp.op === '=' ? 'implicit' : 'ineq';
      it.code = diff.compile();
    }

    // ---- drawing ----------------------------------------------------------------------------------------
    draw() {
      if (this.raf) return;
      this.raf = requestAnimationFrame(() => { this.raf = 0; this.paint(); });
    }
    paint() {
      const ctx = this.ctx, w = this.w, h = this.h;
      ctx.setTransform(this.dpr, 0, 0, this.dpr, 0, 0);
      const dark = G.matchMedia && G.matchMedia('(prefers-color-scheme: dark)').matches && !this.opts.light;
      this.colors = dark ? { bg: '#1e1c19', minor: 'rgba(255,255,255,.05)', major: 'rgba(255,255,255,.12)', axis: 'rgba(255,255,255,.75)', text: '#cfc8bb', halo: '#1e1c19' }
        : { bg: '#ffffff', minor: 'rgba(0,0,0,.05)', major: 'rgba(0,0,0,.13)', axis: 'rgba(0,0,0,.8)', text: '#444', halo: '#ffffff' };
      ctx.fillStyle = this.colors.bg; ctx.fillRect(0, 0, w, h);
      this.grid();
      this.marks = [];
      this.samples = new Map();
      for (const it of this.items) { if (it.hidden) continue; try { this.drawItem(it); } catch (e) { /* a bad one doesn't stop the rest */ } }
      this.findMarks();
      this.drawMarks();
    }
    grid() {
      const ctx = this.ctx, w = this.w, h = this.h, C = this.colors, ppu = this.view.ppu;
      const step = niceStep(90 / ppu), minor = step / (String(step / Math.pow(10, Math.floor(Math.log10(step)))).startsWith('2') ? 4 : 5);
      const x0 = this.wx(0), x1 = this.wx(w), y0 = this.wy(h), y1 = this.wy(0);
      ctx.lineWidth = 1;
      const lines = (st, col) => {
        ctx.strokeStyle = col; ctx.beginPath();
        for (let x = Math.ceil(x0 / st) * st; x <= x1; x += st) { const p = Math.round(this.sx(x)) + 0.5; ctx.moveTo(p, 0); ctx.lineTo(p, h); }
        for (let y = Math.ceil(y0 / st) * st; y <= y1; y += st) { const p = Math.round(this.sy(y)) + 0.5; ctx.moveTo(0, p); ctx.lineTo(w, p); }
        ctx.stroke();
      };
      if (minor * ppu > 6) lines(minor, C.minor);
      lines(step, C.major);
      // axes
      ctx.strokeStyle = C.axis; ctx.lineWidth = 1.4; ctx.beginPath();
      const ax = this.sx(0), ay = this.sy(0);
      if (ax >= 0 && ax <= w) { ctx.moveTo(ax, 0); ctx.lineTo(ax, h); }
      if (ay >= 0 && ay <= h) { ctx.moveTo(0, ay); ctx.lineTo(w, ay); }
      ctx.stroke();
      // numbers
      ctx.font = '12px -apple-system, system-ui, sans-serif'; ctx.fillStyle = C.text;
      const ly = Math.min(h - 6, Math.max(14, ay + 15)), lx = Math.min(w - 6, Math.max(6, ax - 6));
      ctx.textAlign = 'center'; ctx.textBaseline = 'alphabetic';
      for (let x = Math.ceil(x0 / step) * step; x <= x1; x += step) {
        if (Math.abs(x) < step / 2) continue;
        const p = this.sx(x), s = fmt(x, step);
        this.halo(s, p, ly);
      }
      ctx.textAlign = ax - 6 < 30 ? 'left' : 'right'; ctx.textBaseline = 'middle';
      const lx2 = ax - 6 < 30 ? Math.max(6, ax + 6) : lx;
      for (let y = Math.ceil(y0 / step) * step; y <= y1; y += step) {
        if (Math.abs(y) < step / 2) continue;
        this.halo(fmt(y, step), lx2, this.sy(y));
      }
      if (ax >= 0 && ax <= w && ay >= 0 && ay <= h) { ctx.textAlign = 'right'; ctx.textBaseline = 'alphabetic'; this.halo('0', ax - 5, ay + 14); }
    }
    halo(s, x, y) { const ctx = this.ctx; ctx.save(); ctx.lineWidth = 3; ctx.strokeStyle = this.colors.halo; ctx.strokeText(s, x, y); ctx.restore(); ctx.fillText(s, x, y); }
    scopeWith(o) { return Object.assign({}, this.scope, o); }
    okConds(it, x, y) { for (const f of it.condFns || []) if (!f(x, y)) return false; return true; }
    drawItem(it) {
      const ctx = this.ctx, w = this.w, h = this.h;
      const col = it.color || COLORS[0];
      ctx.strokeStyle = col; ctx.fillStyle = col; ctx.lineWidth = it.id === this.selected ? 3.4 : 2.6; ctx.lineJoin = 'round'; ctx.lineCap = 'round';
      ctx.setLineDash([]);
      if (it.kind === 'fx' || it.kind === 'yineq' || (it.kind === 'define' && it.plot === 'fx')) {
        const code = it.code || (it.code = it.node.compile());
        const sc = this.scopeWith({});
        const n = Math.ceil(w), ys = new Float64Array(n + 1), xs = new Float64Array(n + 1);
        for (let i = 0; i <= n; i++) {
          const x = this.wx(i);
          sc.x = x;
          let y = num(code.evaluate(sc));
          if (!this.okConds(it, x, y)) y = NaN;
          xs[i] = x; ys[i] = y;
        }
        this.samples.set(it.id, { xs, ys, it });
        if (it.kind === 'yineq') {
          const above = it.op === '>' || it.op === '>=';
          ctx.save(); ctx.globalAlpha = 0.22; ctx.beginPath();
          for (let i = 0; i <= n; i++) { if (!Number.isFinite(ys[i])) continue; const py = this.sy(ys[i]); ctx.rect(i, above ? 0 : py, 1.2, above ? Math.max(0, py) : Math.max(0, h - py)); }
          ctx.fill(); ctx.restore();
          if (it.op === '<' || it.op === '>') ctx.setLineDash([8, 6]);
        }
        this.polyline(xs, ys, (i) => i, h);
        ctx.setLineDash([]);
        return;
      }
      if (it.kind === 'fy') {
        const sc = this.scopeWith({}), n = Math.ceil(h);
        ctx.beginPath(); let pen = false, last = null;
        for (let j = 0; j <= n; j++) {
          const y = this.wy(j); sc.y = y;
          const x = num(it.code.evaluate(sc));
          if (!Number.isFinite(x) || !this.okConds(it, x, y)) { pen = false; continue; }
          const px = this.sx(x);
          if (pen && Math.abs(px - last) > w * 2) pen = false;
          if (pen) ctx.lineTo(px, j); else ctx.moveTo(px, j);
          pen = true; last = px;
        }
        ctx.stroke(); return;
      }
      if (it.kind === 'param' || it.kind === 'polar') {
        const [t0, t1] = it.range || (it.kind === 'polar' ? [0, 2 * Math.PI] : [0, 2 * Math.PI]);
        const n = 2400, sc = this.scopeWith({});
        ctx.beginPath(); let pen = false, lp = null;
        for (let k = 0; k <= n; k++) {
          const t = t0 + (t1 - t0) * k / n;
          let x, y;
          if (it.kind === 'polar') { sc.theta = t; const r = num(it.code.evaluate(sc)); x = r * Math.cos(t); y = r * Math.sin(t); }
          else { sc[it.pv] = t; x = num(it.fx.evaluate(sc)); y = num(it.fy.evaluate(sc)); }
          if (!Number.isFinite(x) || !Number.isFinite(y) || !this.okConds(it, x, y)) { pen = false; continue; }
          const px = this.sx(x), py = this.sy(y);
          if (pen && lp && Math.hypot(px - lp[0], py - lp[1]) > Math.max(w, h)) pen = false;
          if (pen) ctx.lineTo(px, py); else ctx.moveTo(px, py);
          pen = true; lp = [px, py];
        }
        ctx.stroke(); return;
      }
      if (it.kind === 'points') {
        for (const [x, y] of it.pts) {
          const px = this.sx(x), py = this.sy(y);
          ctx.beginPath(); ctx.arc(px, py, 5.5, 0, Math.PI * 2); ctx.fill();
          this.marks.push({ x, y, px, py, color: col, text: '(' + short(x) + ', ' + short(y) + ')', own: it.id, point: true });
        }
        return;
      }
      if (it.kind === 'implicit' || it.kind === 'ineq') {
        const cell = Math.max(3, Math.min(8, Math.round(Math.sqrt(w * h / 22000))));
        const nx = Math.ceil(w / cell) + 1, ny = Math.ceil(h / cell) + 1;
        const V = new Float64Array(nx * ny), sc = this.scopeWith({});
        for (let j = 0; j < ny; j++) for (let i = 0; i < nx; i++) {
          sc.x = this.wx(i * cell); sc.y = this.wy(j * cell);
          let v = num(it.code.evaluate(sc));
          if (!this.okConds(it, sc.x, sc.y)) v = NaN;
          V[j * nx + i] = v;
        }
        if (it.kind === 'ineq') {
          const want = it.op === '>' || it.op === '>=' ? 1 : -1;
          ctx.save(); ctx.globalAlpha = 0.22; ctx.beginPath();
          for (let j = 0; j < ny - 1; j++) for (let i = 0; i < nx - 1; i++) {
            const v = (V[j * nx + i] + V[j * nx + i + 1] + V[(j + 1) * nx + i] + V[(j + 1) * nx + i + 1]) / 4;
            if (Number.isFinite(v) && Math.sign(v) === want) ctx.rect(i * cell, j * cell, cell + 0.4, cell + 0.4);
          }
          ctx.fill(); ctx.restore();
          if (it.op === '<' || it.op === '>') ctx.setLineDash([8, 6]);
        }
        ctx.beginPath();
        const lerp = (a, b) => a / (a - b);
        for (let j = 0; j < ny - 1; j++) for (let i = 0; i < nx - 1; i++) {
          const a = V[j * nx + i], b = V[j * nx + i + 1], c = V[(j + 1) * nx + i + 1], d = V[(j + 1) * nx + i];
          if (!(Number.isFinite(a) && Number.isFinite(b) && Number.isFinite(c) && Number.isFinite(d))) continue;
          const pts = [];
          const X = i * cell, Y = j * cell;
          if ((a > 0) !== (b > 0)) pts.push([X + cell * lerp(a, b), Y]);
          if ((b > 0) !== (c > 0)) pts.push([X + cell, Y + cell * lerp(b, c)]);
          if ((d > 0) !== (c > 0)) pts.push([X + cell * lerp(d, c), Y + cell]);
          if ((a > 0) !== (d > 0)) pts.push([X, Y + cell * lerp(a, d)]);
          if (pts.length < 2) continue;
          // a pole (1/x = 0 changes sign without a curve): the middle is far from zero
          const big = Math.max(Math.abs(a), Math.abs(b), Math.abs(c), Math.abs(d));
          sc.x = this.wx(X + cell / 2); sc.y = this.wy(Y + cell / 2);
          const mid = Math.abs(num(it.code.evaluate(sc)));
          if (!(mid <= big * 1.5)) continue;
          ctx.moveTo(pts[0][0], pts[0][1]); ctx.lineTo(pts[1][0], pts[1][1]);
          if (pts.length === 4) { ctx.moveTo(pts[2][0], pts[2][1]); ctx.lineTo(pts[3][0], pts[3][1]); }
        }
        ctx.stroke(); ctx.setLineDash([]);
      }
    }
    polyline(xs, ys, pxOf, h) {
      const ctx = this.ctx;
      ctx.beginPath();
      let pen = false, prev = NaN;
      for (let i = 0; i < ys.length; i++) {
        const y = ys[i];
        if (!Number.isFinite(y)) { pen = false; prev = NaN; continue; }
        let py = this.sy(y);
        if (pen && Number.isFinite(prev)) {
          // a jump through an asymptote (tan x, 1/x): lift the pen
          if (Math.abs(py - prev) > h * 1.5 && ((py < 0 && prev > h) || (py > h && prev < 0) || Math.abs(py - prev) > h * 4)) pen = false;
        }
        py = Math.max(-h * 3, Math.min(h * 4, py));
        if (pen) ctx.lineTo(pxOf(i), py); else ctx.moveTo(pxOf(i), py);
        pen = true; prev = py;
      }
      ctx.stroke();
    }
    // zeros, turning points, where it crosses the y-axis, and where curves cross: for the chosen curve
    findMarks() {
      const sel = this.selected;
      const list = [...this.samples.values()];
      const refine = (f, a, b) => { let fa = f(a); for (let k = 0; k < 60; k++) { const mm = (a + b) / 2, fm = f(mm); if (!Number.isFinite(fm)) return NaN; if ((fa > 0) === (fm > 0)) { a = mm; fa = fm; } else b = mm; } return (a + b) / 2; };
      for (const S of list) {
        const it = S.it;
        if (it.kind === 'yineq') continue;
        if (it.id !== sel && list.length > 1) continue;
        const f = (x) => num(it.code.evaluate(this.scopeWith({ x })));
        const { xs, ys } = S;
        const col = it.color;
        for (let i = 1; i < ys.length; i++) {
          const a = ys[i - 1], b = ys[i];
          if (!Number.isFinite(a) || !Number.isFinite(b)) continue;
          if ((a > 0) !== (b > 0) || b === 0) {
            const x = b === 0 ? xs[i] : refine(f, xs[i - 1], xs[i]);
            if (Number.isFinite(x) && Math.abs(f(x)) < 1e-6 * Math.max(1, Math.abs(a) + Math.abs(b))) this.mark(x, 0, col, it.id, 'zero');
          }
          if (i >= 2) {
            const p = ys[i - 2];
            if (Number.isFinite(p) && ((b - a) > 0) !== ((a - p) > 0) && Math.abs(b - a) < this.h / this.view.ppu) {
              // the turning point between i-2 and i
              const d = (x) => (f(x + 1e-6) - f(x - 1e-6));
              const x = refine(d, xs[i - 2], xs[i]);
              if (Number.isFinite(x)) { const y = f(x); if (Number.isFinite(y)) this.mark(x, y, col, it.id, (b - a) > 0 ? 'min' : 'max'); }
            }
          }
        }
        const y0 = f(0);
        if (Number.isFinite(y0) && this.okConds(it, 0, y0)) this.mark(0, y0, col, it.id, 'y-intercept');
        // crossings with the other curves
        for (const T of list) {
          if (T === S) continue;
          const g = (x) => num(T.it.code.evaluate(this.scopeWith({ x })));
          for (let i = 1; i < ys.length; i++) {
            const a = ys[i - 1] - T.ys[i - 1], b = ys[i] - T.ys[i];
            if (!Number.isFinite(a) || !Number.isFinite(b) || (a > 0) === (b > 0)) continue;
            const x = refine((x) => f(x) - g(x), xs[i - 1], xs[i]);
            const y = f(x);
            if (Number.isFinite(y) && Math.abs(y - g(x)) < 1e-6 * Math.max(1, Math.abs(y))) this.mark(x, y, '#555', it.id, 'crossing');
          }
        }
      }
    }
    mark(x, y, color, own, what) {
      const px = this.sx(x), py = this.sy(y);
      if (px < -10 || px > this.w + 10 || py < -10 || py > this.h + 10) return;
      if (this.marks.some((m) => Math.hypot(m.px - px, m.py - py) < 2)) return;
      const clean = (v) => (Math.abs(v) < 1e-9 ? 0 : Math.abs(v - Math.round(v)) < 1e-9 ? Math.round(v) : v);
      this.marks.push({ x: clean(x), y: clean(y), px, py, color, own, what, text: '(' + short(clean(x)) + ', ' + short(clean(y)) + ')' });
    }
    drawMarks() {
      const ctx = this.ctx;
      for (const m of this.marks) {
        if (m.point) continue;
        ctx.beginPath(); ctx.arc(m.px, m.py, 4.5, 0, Math.PI * 2);
        ctx.fillStyle = this.colors.bg; ctx.fill();
        ctx.lineWidth = 2; ctx.strokeStyle = '#888'; ctx.stroke();
      }
      const L = this.trace || this.label;
      if (L) {
        const px = this.sx(L.x), py = this.sy(L.y);
        ctx.beginPath(); ctx.arc(px, py, 6, 0, Math.PI * 2); ctx.fillStyle = L.color || '#333'; ctx.fill();
        ctx.lineWidth = 2; ctx.strokeStyle = this.colors.bg; ctx.stroke();
        const text = L.text + (L.what ? '  ' + ({ zero: 'zero', min: 'minimum', max: 'maximum', 'y-intercept': 'y-intercept', crossing: 'crossing' }[L.what] || '') : '');
        ctx.font = '600 13px -apple-system, system-ui, sans-serif';
        const tw = ctx.measureText(text).width + 16;
        let bx = px + 10, by = py - 34;
        if (bx + tw > this.w - 4) bx = px - 10 - tw;
        if (by < 4) by = py + 12;
        ctx.fillStyle = this.colors.bg; ctx.strokeStyle = 'rgba(0,0,0,.25)'; ctx.lineWidth = 1;
        roundRect(ctx, bx, by, tw, 24, 7); ctx.fill(); ctx.stroke();
        ctx.fillStyle = this.colors.text; ctx.textAlign = 'left'; ctx.textBaseline = 'middle'; ctx.fillText(text, bx + 8, by + 12);
      }
    }

    // ---- touch, pencil, mouse ----------------------------------------------------------------------------------
    bind() {
      const c = this.c;
      c.style.touchAction = 'none';
      c.addEventListener('pointerdown', (e) => this.down(e));
      c.addEventListener('pointermove', (e) => this.move(e));
      c.addEventListener('pointerup', (e) => this.up(e));
      c.addEventListener('pointercancel', (e) => this.up(e));
      c.addEventListener('wheel', (e) => {
        e.preventDefault();
        const r = c.getBoundingClientRect();
        const k = e.ctrlKey ? 0.01 : 0.0016;
        this.zoomAt(Math.exp(-e.deltaY * k), e.clientX - r.left, e.clientY - r.top);
      }, { passive: false });
      c.addEventListener('gesturestart', (e) => e.preventDefault());
    }
    pos(e) { const r = this.c.getBoundingClientRect(); return [e.clientX - r.left, e.clientY - r.top]; }
    nearCurve(px, py) {
      let best = null, bd = 16;
      for (const S of this.samples ? this.samples.values() : []) {
        if (S.it.kind === 'yineq' && false) continue;
        for (let i = Math.max(0, Math.floor(px) - 14); i <= Math.min(S.ys.length - 1, Math.ceil(px) + 14); i++) {
          const y = S.ys[i];
          if (!Number.isFinite(y)) continue;
          const d = Math.hypot(i - px, this.sy(y) - py);
          if (d < bd) { bd = d; best = S; }
        }
      }
      return best;
    }
    down(e) {
      this.c.setPointerCapture(e.pointerId);
      const [px, py] = this.pos(e);
      this.ptrs.set(e.pointerId, [px, py]);
      if (this.ptrs.size === 2) { this.trace = null; this.pinch = { d: this.dist(), mid: this.mid(), view: Object.assign({}, this.view) }; this.drag = null; return; }
      if (this.ptrs.size > 2) return;
      const m = this.marks.find((q) => Math.hypot(q.px - px, q.py - py) < 14);
      if (m) { this.label = this.label && this.label.x === m.x && this.label.y === m.y ? null : m; this.trace = null; this.draw(); this.drag = { px, py, view: Object.assign({}, this.view), moved: false, tapMark: true }; return; }
      const S = this.nearCurve(px, py);
      if (S) {
        this.selected = S.it.id;
        if (this.opts.onSelect) this.opts.onSelect(S.it.id);
        this.traceAt(S, px);
        this.drag = { trace: S };
        return;
      }
      this.drag = { px, py, view: Object.assign({}, this.view), moved: false };
    }
    traceAt(S, px) {
      const x = this.wx(px), y = num(S.it.code.evaluate(this.scopeWith({ x })));
      if (!Number.isFinite(y)) return;
      // snap onto a mark close by
      const m = this.marks.find((q) => q.own === S.it.id && Math.abs(q.px - px) < 8);
      this.trace = m ? Object.assign({}, m) : { x, y, color: S.it.color, text: '(' + short(x) + ', ' + short(y) + ')' };
      this.label = null;
      this.draw();
    }
    move(e) {
      if (!this.ptrs.has(e.pointerId)) return;
      const [px, py] = this.pos(e);
      this.ptrs.set(e.pointerId, [px, py]);
      if (this.pinch && this.ptrs.size >= 2) {
        const p = this.pinch, d = this.dist(), mid = this.mid();
        const f = d / Math.max(1, p.d);
        this.view.ppu = Math.max(1e-4, Math.min(1e7, p.view.ppu * f));
        const wxm = p.view.cx + (p.mid[0] - this.w / 2) / p.view.ppu, wym = p.view.cy - (p.mid[1] - this.h / 2) / p.view.ppu;
        this.view.cx = wxm - (mid[0] - this.w / 2) / this.view.ppu;
        this.view.cy = wym + (mid[1] - this.h / 2) / this.view.ppu;
        this.draw(); return;
      }
      const d = this.drag;
      if (!d) return;
      if (d.trace) { this.traceAt(d.trace, px); return; }
      if (!d.moved && Math.hypot(px - d.px, py - d.py) < 4) return;
      d.moved = true;
      this.view.cx = d.view.cx - (px - d.px) / this.view.ppu;
      this.view.cy = d.view.cy + (py - d.py) / this.view.ppu;
      this.draw();
    }
    up(e) {
      this.ptrs.delete(e.pointerId);
      if (this.ptrs.size < 2 && this.pinch) { this.pinch = null; this.changed(); const left = [...this.ptrs.values()][0]; if (left) this.drag = { px: left[0], py: left[1], view: Object.assign({}, this.view), moved: true }; return; }
      const d = this.drag;
      this.drag = null;
      if (!d) return;
      if (d.trace) { this.label = this.trace && this.trace.what ? this.trace : null; this.trace = null; this.draw(); return; }
      if (d.moved) { this.changed(); return; }
      if (!d.tapMark) { this.label = null; if (this.selected != null) { this.selected = null; if (this.opts.onSelect) this.opts.onSelect(null); } this.draw(); }
    }
    dist() { const [a, b] = [...this.ptrs.values()]; return Math.hypot(a[0] - b[0], a[1] - b[1]); }
    mid() { const [a, b] = [...this.ptrs.values()]; return [(a[0] + b[0]) / 2, (a[1] + b[1]) / 2]; }
    toBlob(scale) {
      const k = scale || 2;
      const out = document.createElement('canvas');
      out.width = Math.round(this.w * k); out.height = Math.round(this.h * k);
      const keep = [this.c, this.ctx, this.dpr];
      this.ctx = out.getContext('2d'); this.dpr = k; this.c = out;
      this.paint();
      [this.c, this.ctx, this.dpr] = keep;
      return new Promise((res) => out.toBlob(res, 'image/png'));
    }
  }
  function roundRect(ctx, x, y, w, h, r) { ctx.beginPath(); ctx.moveTo(x + r, y); ctx.arcTo(x + w, y, x + w, y + h, r); ctx.arcTo(x + w, y + h, x, y + h, r); ctx.arcTo(x, y + h, x, y, r); ctx.arcTo(x, y, x + w, y, r); ctx.closePath(); }
  function num(v) {
    if (typeof v === 'number') return v;
    if (v == null) return NaN;
    if (typeof v === 'boolean') return v ? 1 : 0;
    if (v.re != null) return Math.abs(v.im) < 1e-12 ? v.re : NaN;
    if (typeof v.valueOf === 'function') { const n = Number(v.valueOf()); return n; }
    return Number(v);
  }
  function flip(op) { return { '<': '>', '>': '<', '<=': '>=', '>=': '<=' }[op] || op; }
  function cleanErr(e) { return String(e && e.message || e).replace(/\(char \d+\)/, '').replace(/Undefined symbol (\w+)/, 'Not known yet: $1'); }
  // {x > 0}, {0 < x < 3}, {y < 2}
  function condFn(c, scope) {
    const m = M(), s = E().norm(c);
    if (/\b(t|theta)\b/.test(s)) return null;
    const parts = [];
    let rest = s, mm;
    const re = /(<=|>=|<|>)/g;
    const toks = s.split(re).map((q) => q.trim());
    if (toks.length < 3) { try { const code = m.parse(s).compile(); return (x, y) => !!code.evaluate(Object.assign({}, scope, { x, y })); } catch (e) { return null; } }
    for (let i = 0; i + 2 < toks.length; i += 2) parts.push([toks[i], toks[i + 1], toks[i + 2]]);
    const codes = parts.map(([a, op, b]) => [m.parse(a).compile(), op, m.parse(b).compile()]);
    void rest; void mm;
    return (x, y) => {
      const sc = Object.assign({}, scope, { x, y });
      for (const [a, op, b] of codes) {
        const va = num(a.evaluate(sc)), vb = num(b.evaluate(sc));
        if (!(op === '<' ? va < vb : op === '>' ? va > vb : op === '<=' ? va <= vb : va >= vb)) return false;
      }
      return true;
    };
  }
  MathGraph.COLORS = COLORS;
  G.MathGraph = MathGraph;
})(typeof window !== 'undefined' ? window : globalThis);
