'use strict';
// Pi Notes typing: the suggestion bar (word completions and corrections, the answer to a sum after "=", molar
// masses), autocorrect, numbers written the English or Czech way, and a scientific keyboard (off by default;
// with it on the system keyboard stays away, and one key brings it back). Loaded after app.js; it uses its
// helpers (el, button, modal, prefs, editing, tableEdit, typeInEditor, editorSel, setEditorSel, readEditor...).

prefs.typing = Object.assign({
  lang: /^cs|^sk/i.test(navigator.language || '') ? 'cs' : 'en',
  keyboard: false,       // the scientific keyboard
  suggest: true,         // the suggestion bar
  autocorrect: true,     // fixes a misspelt word when a space follows (on the scientific keyboard)
  angles: 'deg',
}, prefs.typing);
const TY = prefs.typing;
const KB_VER = '20261209e';

// ---- numbers: 1,234.5 (English) or 1 234,5 (Czech) ------------------------------------------------

const LOCALE = { en: 'en-US', cs: 'cs-CZ' };
const SUP = { 0: '⁰', 1: '¹', 2: '²', 3: '³', 4: '⁴', 5: '⁵', 6: '⁶', 7: '⁷', 8: '⁸', 9: '⁹', '+': '⁺', '-': '⁻', '=': '⁼', '(': '⁽', ')': '⁾', n: 'ⁿ', i: 'ⁱ', x: 'ˣ', a: 'ᵃ', b: 'ᵇ', c: 'ᶜ', d: 'ᵈ', e: 'ᵉ', k: 'ᵏ', m: 'ᵐ', o: 'ᵒ', t: 'ᵗ', y: 'ʸ' };
const SUB = { 0: '₀', 1: '₁', 2: '₂', 3: '₃', 4: '₄', 5: '₅', 6: '₆', 7: '₇', 8: '₈', 9: '₉', '+': '₊', '-': '₋', '=': '₌', '(': '₍', ')': '₎', a: 'ₐ', e: 'ₑ', o: 'ₒ', x: 'ₓ', h: 'ₕ', k: 'ₖ', l: 'ₗ', m: 'ₘ', n: 'ₙ', p: 'ₚ', s: 'ₛ', t: 'ₜ', i: 'ᵢ', r: 'ᵣ', u: 'ᵤ', v: 'ᵥ', j: 'ⱼ' };
const SUPBACK = {}; for (const [k, v] of Object.entries(SUP)) SUPBACK[v] = k;
const SUBBACK = {}; for (const [k, v] of Object.entries(SUB)) SUBBACK[v] = k;

function fmtNum(v, lang) {
  const loc = LOCALE[lang || TY.lang] || 'en-US';
  if (!isFinite(v)) return null;
  const a = Math.abs(v);
  if (a !== 0 && (a >= 1e13 || a < 1e-6)) {           // 1.234·10⁻⁷
    const [m, ex] = v.toExponential(6).split('e');
    const mant = new Intl.NumberFormat(loc, { maximumSignificantDigits: 7 }).format(parseFloat(m));
    return mant + ((lang || TY.lang) === 'cs' ? '·10' : '×10') + String(parseInt(ex, 10)).split('').map((c) => SUP[c] || c).join('');
  }
  return new Intl.NumberFormat(loc, { maximumSignificantDigits: 10 }).format(v);
}

// ---- the calculator: what is before "=" (numbers the way the language writes them) -------------------

const FNS = { sin: 1, cos: 1, tan: 1, tg: 1, cot: 1, cotg: 1, asin: 1, acos: 1, atan: 1, arcsin: 1, arccos: 1, arctan: 1, arctg: 1, ln: 1, log: 1, sqrt: 1, cbrt: 1, abs: 1, exp: 1 };
function calc(src, lang) {
  lang = lang || TY.lang;
  let s = src.replace(/[−–—]/g, '-').replace(/[×⋅∙*]/g, '*').replace(/[÷:]/g, '/').replace(/[   ]/g, ' ');
  if (lang !== 'cs') s = s.replace(/·/g, '*');
  s = s.replace(/[⁰¹²³⁴⁵⁶⁷⁸⁹⁻⁺]+/g, (m) => '^(' + [...m].map((c) => SUPBACK[c]).join('') + ')');
  const toks = [];
  let i = 0, ops = 0, rational = true;
  while (i < s.length) {
    const c = s[i], rest = s.slice(i);
    if (c === ' ') { i++; continue; }
    let m;
    if (lang === 'cs') m = rest.match(/^\d{1,3}(?: \d{3})+(?:,\d+)?(?![\d])/) || rest.match(/^\d*,\d+/) || rest.match(/^\d+\.\d+/) || rest.match(/^\d+/);
    else m = rest.match(/^\d{1,3}(?:,\d{3})+(?:\.\d+)?(?![\d,])/) || rest.match(/^\d*\.\d+/) || rest.match(/^\d+/);
    if (m && /\d/.test(m[0])) {
      let t = m[0];
      t = lang === 'cs' ? t.replace(/ /g, '').replace(',', '.') : t.replace(/,/g, '');
      toks.push({ t: 'n', v: parseFloat(t) }); i += m[0].length; continue;
    }
    if (lang === 'cs' && c === '.') { toks.push({ t: 'op', v: '*' }); i++; continue; }   // 2 . 3: times
    if (lang === 'cs' && c === '·') { toks.push({ t: 'op', v: '*' }); i++; continue; }
    if ('+-*/^'.includes(c)) { toks.push({ t: 'op', v: c }); i++; continue; }
    if (c === '(' || c === '[') { toks.push({ t: '(' }); i++; continue; }
    if (c === ')' || c === ']') { toks.push({ t: ')' }); i++; continue; }
    if (c === '%' || c === '!') { toks.push({ t: 'pf', v: c }); i++; continue; }
    if (c === '√') { toks.push({ t: 'f', v: 'sqrt' }); i++; continue; }
    if (c === '∛') { toks.push({ t: 'f', v: 'cbrt' }); i++; continue; }
    if (c === 'π') { toks.push({ t: 'n', v: Math.PI, irr: 1 }); i++; continue; }
    m = rest.match(/^[a-zA-Z]+/);
    if (m) {
      const w = m[0].toLowerCase();
      if (FNS[w]) toks.push({ t: 'f', v: w });
      else if (w === 'pi') toks.push({ t: 'n', v: Math.PI, irr: 1 });
      else if (w === 'e') toks.push({ t: 'n', v: Math.E, irr: 1 });
      else return null;
      i += m[0].length; continue;
    }
    return null;
  }
  if (!toks.length) return null;
  let p = 0;
  const peek = () => toks[p];
  const deg = TY.angles !== 'rad', D = Math.PI / 180;
  const apply = (f, x) => {
    ops++; rational = false;
    switch (f) {
      case 'sin': return Math.sin(deg ? x * D : x);
      case 'cos': return Math.cos(deg ? x * D : x);
      case 'tan': case 'tg': return Math.tan(deg ? x * D : x);
      case 'cot': case 'cotg': return 1 / Math.tan(deg ? x * D : x);
      case 'asin': case 'arcsin': return Math.asin(x) / (deg ? D : 1);
      case 'acos': case 'arccos': return Math.acos(x) / (deg ? D : 1);
      case 'atan': case 'arctan': case 'arctg': return Math.atan(x) / (deg ? D : 1);
      case 'ln': return Math.log(x);
      case 'log': return Math.log10(x);
      case 'sqrt': return Math.sqrt(x);
      case 'cbrt': return Math.cbrt(x);
      case 'abs': return Math.abs(x);
      case 'exp': return Math.exp(x);
    }
    return NaN;
  };
  function primary() {
    const t = peek();
    if (!t) throw 0;
    if (t.t === 'n') { p++; if (t.irr) rational = false; return t.v; }
    if (t.t === '(') { p++; const v = expr(); if (!peek() || peek().t !== ')') throw 0; p++; return v; }
    if (t.t === 'f') { p++; return apply(t.v, power()); }
    throw 0;
  }
  function postfix() {
    let v = primary();
    while (peek() && peek().t === 'pf') {
      const f = toks[p++].v; ops++;
      if (f === '%') v /= 100;
      else { if (v < 0 || v > 170 || !Number.isInteger(v)) throw 0; let r = 1; for (let k = 2; k <= v; k++) r *= k; v = r; }
    }
    return v;
  }
  function power() {
    const b = postfix();
    if (peek() && peek().t === 'op' && peek().v === '^') { p++; ops++; const e = unary(); if (!Number.isInteger(e)) rational = false; return Math.pow(b, e); }
    return b;
  }
  function unary() {
    const t = peek();
    if (t && t.t === 'op' && (t.v === '-' || t.v === '+')) { p++; const v = unary(); return t.v === '-' ? -v : v; }
    return power();
  }
  function term() {
    let v = unary();
    for (;;) {
      const t = peek();
      if (t && t.t === 'op' && (t.v === '*' || t.v === '/')) { p++; ops++; const r = unary(); v = t.v === '*' ? v * r : v / r; continue; }
      const prev = toks[p - 1];
      if (t && (t.t === '(' || t.t === 'f' || (t.t === 'n' && t.irr) || (t.t === 'n' && prev && prev.t === ')'))) { ops++; v *= unary(); continue; }   // 2π, 3(4+1)
      return v;
    }
  }
  function expr() {
    let v = term();
    while (peek() && peek().t === 'op' && (peek().v === '+' || peek().v === '-')) { const o = toks[p++].v; ops++; const r = term(); v = o === '+' ? v + r : v - r; }
    return v;
  }
  try {
    const v = expr();
    if (p !== toks.length || !ops || !isFinite(v)) return null;
    return { v, rational };
  } catch (e) { return null; }
}
// a fraction close enough to be exact (denominator up to 10 000)
function asFraction(v) {
  if (!isFinite(v) || Number.isInteger(v)) return null;
  let h1 = 1, h0 = 0, k1 = 0, k0 = 1, x = v;
  for (let n = 0; n < 24; n++) {
    const a = Math.floor(x);
    [h1, h0] = [a * h1 + h0, h1]; [k1, k0] = [a * k1 + k0, k1];
    if (k1 > 10000) return null;
    if (Math.abs(v - h1 / k1) < 1e-9 * Math.max(1, Math.abs(v))) return [h1, k1];
    x = 1 / (x - a);
    if (!isFinite(x)) break;
  }
  return null;
}

// ---- molar masses: M(H₂O)= gives 18,02 g/mol; Mr(...)= without the unit -------------------------------

const ATOMS = {};
('H 1.008 He 4.0026 Li 6.94 Be 9.0122 B 10.81 C 12.011 N 14.007 O 15.999 F 18.998 Ne 20.180 Na 22.990 Mg 24.305 Al 26.982 Si 28.085 ' +
 'P 30.974 S 32.06 Cl 35.45 Ar 39.948 K 39.098 Ca 40.078 Sc 44.956 Ti 47.867 V 50.942 Cr 51.996 Mn 54.938 Fe 55.845 Co 58.933 ' +
 'Ni 58.693 Cu 63.546 Zn 65.38 Ga 69.723 Ge 72.630 As 74.922 Se 78.971 Br 79.904 Kr 83.798 Rb 85.468 Sr 87.62 Y 88.906 Zr 91.224 ' +
 'Nb 92.906 Mo 95.95 Tc 98 Ru 101.07 Rh 102.91 Pd 106.42 Ag 107.87 Cd 112.41 In 114.82 Sn 118.71 Sb 121.76 Te 127.60 I 126.90 ' +
 'Xe 131.29 Cs 132.91 Ba 137.33 La 138.91 Ce 140.12 Pr 140.91 Nd 144.24 Pm 145 Sm 150.36 Eu 151.96 Gd 157.25 Tb 158.93 Dy 162.50 ' +
 'Ho 164.93 Er 167.26 Tm 168.93 Yb 173.05 Lu 174.97 Hf 178.49 Ta 180.95 W 183.84 Re 186.21 Os 190.23 Ir 192.22 Pt 195.08 Au 196.97 ' +
 'Hg 200.59 Tl 204.38 Pb 207.2 Bi 208.98 Po 209 At 210 Rn 222 Fr 223 Ra 226 Ac 227 Th 232.04 Pa 231.04 U 238.03 Np 237 Pu 244 ' +
 'Am 243 Cm 247 Bk 247 Cf 251 Es 252 Fm 257 Md 258 No 259 Lr 266 Rf 267 Db 268 Sg 269 Bh 270 Hs 277 Mt 278 Ds 281 Rg 282 Cn 285 ' +
 'Nh 286 Fl 289 Mc 290 Lv 293 Ts 294 Og 294').split(' ').forEach((x, i, a) => { if (i % 2 === 0) ATOMS[x] = parseFloat(a[i + 1]); });
function molarMass(formula) {
  let s = formula.replace(/[₀-₉]/g, (c) => SUBBACK[c]).replace(/[⁰¹²³⁴⁵⁶⁷⁸⁹⁺⁻]/g, '').replace(/\s+/g, '');
  const parts = s.split(/[·•*.]/);                     // CuSO4·5H2O
  let total = 0;
  for (let part of parts) {
    let k = 1;
    const m = part.match(/^(\d+)(.*)$/);
    if (m) { k = parseInt(m[1], 10); part = m[2]; }
    let i = 0;
    const group = () => {
      let sum = 0;
      while (i < part.length) {
        const c = part[i];
        if (c === '(' || c === '[') { i++; const g = group(); if (part[i] !== ')' && part[i] !== ']') throw 0; i++; sum += g * count(); continue; }
        if (c === ')' || c === ']') return sum;
        const el2 = part.slice(i).match(/^[A-Z][a-z]?/);
        if (!el2 || ATOMS[el2[0]] == null) throw 0;
        i += el2[0].length;
        sum += ATOMS[el2[0]] * count();
      }
      return sum;
    };
    const count = () => { const n = part.slice(i).match(/^\d+/); if (!n) return 1; i += n[0].length; return parseInt(n[0], 10); };
    try { const g = group(); if (i !== part.length || !g) return null; total += k * g; } catch (e) { return null; }
  }
  return total || null;
}

// ---- words: the language's most used words, and the words you wrote ------------------------------------

const dict = { lang: null, words: [], plain: [], rank: new Map(), loading: null };
const LEARN = 'pinotes.learned';
let learned = (() => { try { return JSON.parse(localStorage.getItem(LEARN)) || {}; } catch (e) { return {}; } })();
const stripAcc = (w) => w.normalize('NFD').replace(/[̀-ͯ]/g, '');
function loadDict() {
  const lang = TY.lang;
  if (dict.lang === lang || (dict.loading && dict.loading.lang === lang)) return dict.loading ? dict.loading.p : Promise.resolve();
  const p = fetch('words/' + lang + '.txt?v=' + KB_VER).then((r) => (r.ok ? r.text() : '')).then((txt) => {
    if (TY.lang !== lang) return;
    dict.words = txt.split('\n').filter(Boolean);
    dict.plain = dict.words.map(stripAcc);
    dict.rank = new Map(dict.words.map((w, i) => [w, i]));
    dict.lang = lang; dict.loading = null;
    kb.changed();
  }).catch(() => { dict.loading = null; });
  dict.loading = { lang, p };
  return p;
}
function learn(text) {
  const words = (text || '').toLowerCase().match(/[\p{L}][\p{L}'’]{2,}/gu);
  if (!words) return;
  for (const w of words) learned[w] = (learned[w] || 0) + 1;
  const keys = Object.keys(learned);
  if (keys.length > 5000) { keys.sort((a, b) => learned[a] - learned[b]); for (const k of keys.slice(0, keys.length - 4000)) delete learned[k]; }
  try { localStorage.setItem(LEARN, JSON.stringify(learned)); } catch (e) { /* */ }
}
const isKnown = (w) => { const l = w.toLowerCase(); return dict.rank.has(l) || !!learned[l]; };
function completions(prefix, n) {
  const p = prefix.toLowerCase(), ps = stripAcc(p), out = [];
  const add = (w) => { if (w !== p && !out.includes(w)) out.push(w); };
  const mine = Object.keys(learned).filter((w) => w.startsWith(p) && w.length > p.length).sort((a, b) => learned[b] - learned[a]);
  for (const w of mine.slice(0, 2)) add(w);
  for (let i = 0; i < dict.words.length && out.length < n; i++) {
    const w = dict.words[i];
    if (w.length > p.length && (w.startsWith(p) || (p === ps && dict.plain[i].startsWith(ps)))) add(w);
  }
  return out.slice(0, n);
}
// optimal string alignment distance (a swap counts once), stopping early above max
function editDist(a, b, max) {
  if (Math.abs(a.length - b.length) > max) return max + 1;
  const d = [];
  for (let i = 0; i <= a.length; i++) { d[i] = [i]; }
  for (let j = 0; j <= b.length; j++) d[0][j] = j;
  for (let i = 1; i <= a.length; i++) {
    let best = Infinity;
    for (let j = 1; j <= b.length; j++) {
      const c = a[i - 1] === b[j - 1] ? 0 : 1;
      let v = Math.min(d[i - 1][j] + 1, d[i][j - 1] + 1, d[i - 1][j - 1] + c);
      if (i > 1 && j > 1 && a[i - 1] === b[j - 2] && a[i - 2] === b[j - 1]) v = Math.min(v, d[i - 2][j - 2] + 1);
      d[i][j] = v; if (v < best) best = v;
    }
    if (best > max) return max + 1;
  }
  return d[a.length][b.length];
}
const swapOnce = (a, b) => { for (let i = 0; i < a.length - 1; i++) if (a[i] !== b[i]) return a[i] === b[i + 1] && a[i + 1] === b[i] && a.slice(i + 2) === b.slice(i + 2); return false; };
// the likeliest words meant: the same without accents first, then one (or two, if long) letters off
function corrections(word) {
  const w = word.toLowerCase(), ws = stripAcc(w), max = w.length >= 7 ? 2 : 1, found = [];
  for (let i = 0; i < dict.words.length; i++) {
    const c = dict.words[i];
    if (Math.abs(c.length - w.length) > max) continue;
    if (c[0] !== w[0] && dict.plain[i][0] !== ws[0] && c[1] !== w[1]) continue;
    const pc = dict.plain[i];
    let dd = pc === ws && c !== w ? 0.5 : editDist(ws, pc, max) + (pc === c ? 0 : 0.1);
    if (dd >= 1 && dd < 1.5 && pc.length === ws.length + 1 && /(.)\1/.test(pc) && pc.replace(/(.)\1/, '$1') === ws) dd = 0.7;   // helo: hello (one of a double left out)
    else if (dd >= 1 && dd < 1.5 && pc.length === ws.length && swapOnce(ws, pc)) dd = 0.8;                                        // teh: the
    if (dd <= max) found.push([dd, i, c]);
    if (found.length > 300) break;
  }
  found.sort((a, b) => a[0] - b[0] || a[1] - b[1]);
  return found.slice(0, 3).map((f) => ({ w: f[2], d: f[0] }));
}
function caseLike(typed, w) {
  if (typed.length > 1 && typed === typed.toUpperCase() && typed !== typed.toLowerCase()) return w.toUpperCase();
  if (typed[0] && typed[0] !== typed[0].toLowerCase()) return w[0].toUpperCase() + w.slice(1);
  return w;
}

// ---- where the typing goes: the text box being written, or the table cell ------------------------------

function target() {
  if (typeof editing !== 'undefined' && editing && editing.ta) return { kind: 'text', el: editing.ta };
  if (typeof tableEdit !== 'undefined' && tableEdit && tableEdit.ta) return { kind: 'cell', el: tableEdit.ta };
  return null;
}
function tgtState() {
  const tg = target();
  if (!tg) return null;
  if (tg.kind === 'text') {
    readEditor();
    const v = editing.t.v, s = editorSel() || [v.length, v.length];
    return { tg, v, a: s[0], b: s[1] };
  }
  const ta = tg.el;
  return { tg, v: ta.value, a: ta.selectionStart, b: ta.selectionEnd };
}
function tgtReplace(a, b, text) {
  const tg = target();
  if (!tg) return;
  if (tg.kind === 'text') { setEditorSel(a, b); typeInEditor(text); }
  else { tg.el.setRangeText(text, a, b, 'end'); tg.el.dispatchEvent(new Event('input')); }
}
function tgtCaret(pos) {
  const tg = target();
  if (!tg) return;
  if (tg.kind === 'text') setEditorSel(pos, pos); else tg.el.setSelectionRange(pos, pos);
}

// ---- the suggestion bar -------------------------------------------------------------------------------

const bar = el('div', { id: 'suggestBar', class: 'suggestBar', hidden: true, role: 'toolbar', 'aria-label': 'Suggestions' });
const keysEl = el('div', { id: 'sciKb', class: 'sciKb', hidden: true, role: 'group', 'aria-label': 'Scientific keyboard' });
const dock = el('div', { class: 'typingDock', hidden: true }, bar, keysEl);
document.body.append(dock);
let lastAuto = null;          // an autocorrection just made: { at, from, to } (backspace takes it back)
let systemKb = false;         // the system keyboard asked for, for this box

const sugBtn = (content, cls, title, act) => {
  const b = el('button', { type: 'button', class: 'sug ' + (cls || ''), title: title || '' }, content);
  b.addEventListener('pointerdown', (e) => { e.preventDefault(); act(); });
  return b;
};
function suggestions() {
  const st = tgtState();
  if (!st) return [];
  const before = st.v.slice(Math.max(0, st.a - 160), st.a);
  const out = [];
  // a sum, then "=": its answer (and the fraction, when it is one)
  const eq = before.match(/=\s*$/);
  if (eq) {
    const head = before.slice(0, before.length - eq[0].length);
    const mm = head.match(/\b(Mr|M)\s*\(\s*([^()=]*(?:\([^()]*\)[^()=]*)*)\)\s*$/);
    if (mm) {
      const m = molarMass(mm[2]);
      if (m) out.push({ text: fmtNum(Math.round(m * 100) / 100) + (mm[1] === 'M' ? ' g/mol' : ''), kind: 'calc' });
    }
    if (!out.length) {
      // the longest piece before "=" that is a sum
      const allowed = head.match(/[0-9\s.,:;+\-−–×·⋅*÷/^()[\]√∛π%!⁰¹²³⁴⁵⁶⁷⁸⁹⁻⁺a-zA-Z]*$/);
      const tail = allowed ? allowed[0] : '';
      for (let i = 0; i < tail.length; i++) {
        if (i && /[0-9a-zA-Z]/.test(tail[i - 1]) && /[0-9a-zA-Z]/.test(tail[i])) continue;      // not from the middle of a number or word
        const r = calc(tail.slice(i));
        if (!r) continue;
        out.push({ text: fmtNum(r.v), kind: 'calc' });
        const fr = r.rational && asFraction(r.v);
        if (fr) {
          const f = fr[0] + '/' + fr[1];
          if (tail.slice(i).replace(/\s/g, '') !== f) out.push({ text: f, kind: 'calc' });
        }
        break;
      }
    }
    return out;
  }
  // a word being written: corrections and completions
  const wm = before.match(/[\p{L}'’]+$/u);
  if (wm && dict.lang === TY.lang) {
    const w = wm[0];
    if (!isKnown(w) && w.length > 1) {
      const c = corrections(w);
      if (c.length) {
        out.push({ text: '“' + w + '”', kind: 'keep', w });
        for (const x of c) out.push({ text: caseLike(w, x.w), kind: 'word', w, fix: true });
      }
    }
    const comp = completions(w, 3);
    if (out.length + comp.length > 4) out.length = Math.max(out.length ? 3 : 0, 4 - comp.length);   // room for a completion or two
    for (const x of comp) if (out.length < 4 && !out.some((o) => o.text.toLowerCase() === x)) out.push({ text: caseLike(w, x), kind: 'word', w });
  } else if (!dict.lang || dict.lang !== TY.lang) loadDict();
  return out.slice(0, 4);
}
function pick(s) {
  const st = tgtState();
  if (!st) return;
  if (s.kind === 'calc') { tgtReplace(st.a, st.b, s.text); }
  else if (s.kind === 'word' || s.kind === 'keep') {
    const start = st.a - s.w.length;
    const next = st.v[st.a];
    const word = s.kind === 'keep' ? s.w : s.text;
    if (s.kind === 'keep') learn(s.w + ' ' + s.w);           // asked to keep it: it is a word now
    tgtReplace(start, st.a, word + (next && /\s/.test(next) ? '' : ' '));
  }
  lastAuto = null;
  kb.changed();
}
function renderBar() {
  const tg = target();
  const items = tg && TY.suggest ? suggestions() : [];
  // nothing to offer: no bar over the page (with the keyboard on, just a small button to bring it back)
  if (!tg || (!items.length && !TY.keyboard)) { bar.hidden = true; return; }
  const compact = !items.length && keysEl.hidden;
  bar.classList.toggle('compact', compact);
  bar.replaceChildren(
    compact ? '' : sugBtn(TY.lang === 'cs' ? 'CZ' : 'EN', 'lang', 'Language: words and numbers (tap to switch)', () => { TY.lang = TY.lang === 'cs' ? 'en' : 'cs'; savePrefs(); loadDict(); buildKeys(); kb.changed(); }),
    el('div', { class: 'sugs' }, ...items.map((s) => sugBtn(s.kind === 'calc' ? '= ' + s.text : s.text, s.kind + (s.fix ? ' fix' : ''), '', () => pick(s)))),
    TY.keyboard ? sugBtn(keysEl.hidden ? '⌨︎ Σ' : '⌄', 'kbToggle', keysEl.hidden ? 'The scientific keyboard' : 'Hide the keyboard', () => toggleKeys()) : '');
  bar.hidden = false;
}

// ---- the scientific keyboard ----------------------------------------------------------------------------

const kbs = { tab: 'abc', shift: 0, sup: false, sub: false, autoSub: true };     // shift: 0 off, 1 once, 2 locked
const LETTERS = {
  en: ['qwertyuiop', 'asdfghjkl', 'zxcvbnm'],
  cs: ['ěščřžýáíéúů', 'qwertzuiop', 'asdfghjkl', 'yxcvbnm'],
};
const MUL = () => (TY.lang === 'cs' ? '·' : '×'), DIV = () => (TY.lang === 'cs' ? ':' : '÷'), DEC = () => (TY.lang === 'cs' ? ',' : '.');
const TABS = [['abc', 'ABC'], ['num', '123'], ['math', '∑ Math'], ['sym', '∈ Sets'], ['greek', 'αβγ'], ['chem', '⚗︎ Chem']];
function layout() {
  const T = kbs.tab;
  if (T === 'abc') {
    const rows = LETTERS[TY.lang] || LETTERS.en;
    return rows.map((r, i) => {
      const keys = [...r];
      if (i === rows.length - 1) return [{ k: 'shift', l: '⇧', w: 1.5 }, ...keys, { k: 'bs', l: '⌫', w: 1.5 }];
      return keys;
    });
  }
  if (T === 'num') return [
    [...'1234567890'],
    ['-', '/', ':', ';', '(', ')', '€', '$', '&', '@', TY.lang === 'cs' ? '„' : '“'],
    ['.', ',', '?', '!', "'", '#', '%', '*', '+', '=', { k: 'bs', l: '⌫', w: 1.5 }],
  ];
  if (T === 'math') return [
    ['7', '8', '9', DIV(), '√', '∛', '(', ')', '[', ']', '|'],
    ['4', '5', '6', MUL(), { k: 'sup', l: 'xⁿ', on: kbs.sup }, { k: 'sub', l: 'xₙ', on: kbs.sub }, 'π', '∞', '°', '%', '!'],
    ['1', '2', '3', '−', '±', '≈', '≠', '≤', '≥', '<', '>'],
    ['0', DEC(), '=', '+', 'x', 'y', 'n', '∑', '∫', '∂', { k: 'bs', l: '⌫', w: 1.5 }],
  ];
  if (T === 'sym') return [
    ['∈', '∉', '⊂', '⊆', '∪', '∩', '∅', 'ℕ', 'ℤ', 'ℚ', 'ℝ'],
    ['∀', '∃', '¬', '∧', '∨', '⇒', '⇔', '→', '←', '↔', '∝'],
    ['∠', '⊥', '∥', '△', '′', '″', '½', '⅓', '¼', '¾', '‰'],
    ['Δ', '∇', '·', '×', '÷', '≡', '≅', '∼', '⌀', 'ℏ', { k: 'bs', l: '⌫', w: 1.5 }],
  ];
  if (T === 'greek') {
    const lo = ['αβγδεζηθικ', 'λμνξοπρστυ', 'φχψωϑϕς'];
    const up = ['ΑΒΓΔΕΖΗΘΙΚ', 'ΛΜΝΞΟΠΡΣΤΥ', 'ΦΧΨΩ'];
    const rows = (kbs.shift ? up : lo).map((r) => [...r]);
    rows[2] = [{ k: 'shift', l: '⇧', w: 1.5 }, ...rows[2], { k: 'bs', l: '⌫', w: 1.5 }];
    return rows;
  }
  // chemistry: numbers after an element become small (H₂O) unless "auto ₂" is off
  return [
    ['H', 'C', 'N', 'O', 'S', 'P', 'Cl', 'Na', 'K', 'Ca', 'Mg', 'Fe'],
    ['Cu', 'Zn', 'Al', 'Ag', 'Br', 'I', 'F', 'Mn', 'Cr', 'Ba', 'Pb', 'Si'],
    ['1', '2', '3', '4', '5', '6', '7', '8', '9', '0', '(', ')'],
    ['→', '⇌', '↑', '↓', '+', '·', '⁺', '⁻', '²⁺', '³⁺', '²⁻', 'e⁻'],
    [{ k: 'autosub', l: 'auto ₂', on: kbs.autoSub, w: 1.5 }, '[', ']', '°C', 'Δ', 'ΔH', 'hν', 'aq', '(s)', '(l)', '(g)', { k: 'bs', l: '⌫', w: 1.5 }],
  ];
}
function buildKeys() {
  keysEl.replaceChildren();
  const tabs = el('div', { class: 'kRow tabs' });
  for (const [k, l] of TABS) tabs.append(el('button', { type: 'button', class: 'k tab' + (kbs.tab === k ? ' on' : ''), 'data-k': 'tab:' + k }, l));
  tabs.append(el('button', { type: 'button', class: 'k tab sys', 'data-k': 'system', title: 'The system keyboard' }, '⌨︎'),
    el('button', { type: 'button', class: 'k tab', 'data-k': 'hide', title: 'Hide' }, '⌄'));
  keysEl.append(tabs);
  for (const r of layout()) {
    const row = el('div', { class: 'kRow' });
    for (const key of r) {
      const o = typeof key === 'string' ? { k: key, l: key } : key;
      let label = o.l;
      if (kbs.tab === 'abc' && o.k.length === 1 && kbs.shift) label = o.k.toUpperCase();
      const b = el('button', { type: 'button', class: 'k' + (o.k.length > 1 && !/^[^a-z]/.test(o.k) ? ' fn' : '') + (o.on ? ' on' : '') + (o.k === 'shift' && kbs.shift ? ' on' + (kbs.shift === 2 ? ' lock' : '') : ''), 'data-k': o.k });
      b.style.flexGrow = o.w || 1;
      b.textContent = label;
      row.append(b);
    }
    keysEl.append(row);
  }
  const bottom = el('div', { class: 'kRow' });
  for (const [k, l, w] of [['tab:' + (kbs.tab === 'abc' ? 'num' : 'abc'), kbs.tab === 'abc' ? '123' : 'ABC', 1.3], ['left', '←', 1], ['right', '→', 1], [' ', TY.lang === 'cs' ? 'mezera' : 'space', 5], [DEC() === ',' ? ',' : '.', DEC() === ',' ? ',' : '.', 1], ['enter', '⏎', 1.6]]) {
    const b = el('button', { type: 'button', class: 'k' + (k.length > 1 ? ' fn' : '') + (k === ' ' ? ' space' : ''), 'data-k': k }, l);
    b.style.flexGrow = w;
    bottom.append(b);
  }
  keysEl.append(bottom);
}
// what a key types (small numbers and letters in xⁿ / xₙ, and after an element in chemistry)
function typed(k) {
  if (kbs.tab === 'abc' && k.length === 1 && kbs.shift) k = k.toUpperCase();
  if (kbs.sup) return [...k].map((c) => SUP[c] || c).join('');
  if (kbs.sub) return [...k].map((c) => SUB[c] || c).join('');
  if (kbs.tab === 'chem' && kbs.autoSub && /^\d$/.test(k)) {
    const st = tgtState();
    const prev = st ? st.v[st.a - 1] || '' : '';
    if (/[A-Za-z)\]₀-₉]/.test(prev)) return SUB[k];
  }
  if (k === '"' || k === '“' || k === '„') {            // quotes the language's way
    const st = tgtState(), prev = st ? st.v[st.a - 1] || '' : '';
    const open = !prev || /[\s([{]/.test(prev);
    return TY.lang === 'cs' ? (open ? '„' : '“') : (open ? '“' : '”');
  }
  return k;
}
function press(k) {
  const st = tgtState();
  if (!st) return;
  if (k.startsWith('tab:')) { kbs.tab = k.slice(4); kbs.shift = 0; buildKeys(); return; }
  if (k === 'shift') { kbs.shift = kbs.shift ? (kbs.shiftAt && performance.now() - kbs.shiftAt < 350 ? 2 : 0) : 1; kbs.shiftAt = performance.now(); buildKeys(); return; }
  if (k === 'sup') { kbs.sup = !kbs.sup; kbs.sub = false; buildKeys(); return; }
  if (k === 'sub') { kbs.sub = !kbs.sub; kbs.sup = false; buildKeys(); return; }
  if (k === 'autosub') { kbs.autoSub = !kbs.autoSub; buildKeys(); return; }
  if (k === 'hide') { toggleKeys(false); return; }
  if (k === 'left' || k === 'right') { const p = k === 'left' ? Math.max(0, st.a - (st.a === st.b ? 1 : 0)) : Math.min(st.v.length, st.b + (st.a === st.b ? 1 : 0)); tgtCaret(p); kb.changed(); return; }
  if (k === 'bs') {
    if (lastAuto && lastAuto.at === st.a && st.a === st.b) {       // right after an autocorrection: back to what was typed
      const { from, to } = lastAuto; lastAuto = null;
      tgtReplace(st.a - to.length, st.a, from); kb.changed(); return;
    }
    lastAuto = null;
    if (st.a !== st.b) tgtReplace(st.a, st.b, '');
    else if (st.a > 0) { const c = st.v.charCodeAt(st.a - 1); const n = c >= 0xdc00 && c <= 0xdfff ? 2 : 1; tgtReplace(st.a - n, st.a, ''); }
    kb.changed(); return;
  }
  if (k === 'enter') {
    lastAuto = null;
    if (st.tg.kind === 'text') typeInEditor('\n');
    else st.tg.el.dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter', bubbles: true, cancelable: true }));
    if (kbs.shift === 1) { kbs.shift = 0; buildKeys(); }
    kb.changed(); return;
  }
  const text = typed(k === '−' ? '−' : k);
  // a space or a stop after a misspelt word: the likeliest word instead (backspace undoes it)
  if (TY.autocorrect && /^[\s.,!?;:]$/.test(text) && st.a === st.b && dict.lang === TY.lang) {
    const wm = st.v.slice(0, st.a).match(/(^|[^\p{L}'’\d])([\p{L}'’]{3,})$/u);
    if (wm && !isKnown(wm[2]) && /^\p{Lu}?\p{Ll}+$/u.test(wm[2])) {
      const c = corrections(wm[2])[0];
      if (c && c.d <= 1) {
        const to = caseLike(wm[2], c.w);
        tgtReplace(st.a - wm[2].length, st.a, to + text);
        lastAuto = { at: st.a - wm[2].length + to.length + text.length, from: wm[2] + text, to: to + text };
        afterType(); return;
      }
    }
  }
  lastAuto = null;
  // capital after a full stop, at the start (ABC keys)
  tgtReplace(st.a, st.b, text);
  afterType();
}
function afterType() {
  if (kbs.shift === 1) { kbs.shift = 0; buildKeys(); }
  autoShift();
  kb.changed();
}
function autoShift() {
  if (kbs.tab !== 'abc' || kbs.shift === 2) return;
  const st = tgtState();
  if (!st) return;
  const want = /(^|[.!?]\s+|\n)$/.test(st.v.slice(0, st.a)) ? 1 : 0;
  if (want !== kbs.shift) { kbs.shift = want; buildKeys(); }
}
// keys act on touch (no waiting for the finger to lift), never taking the focus from the text; ⌫ repeats
let repeatT = 0;
keysEl.addEventListener('touchstart', (e) => { if (e.cancelable) e.preventDefault(); }, { passive: false });
keysEl.addEventListener('mousedown', (e) => e.preventDefault());
keysEl.addEventListener('pointerdown', (e) => {
  const b = e.target.closest('[data-k]');
  e.preventDefault();
  if (!b) return;
  const k = b.dataset.k;
  b.classList.add('down');
  setTimeout(() => b.classList.remove('down'), 120);
  if (k === 'system') return;                 // on lifting: the system keyboard needs a real tap
  press(k);
  if (k === 'bs') {
    clearTimeout(repeatT);
    const rep = (ms) => { repeatT = setTimeout(() => { press('bs'); rep(60); }, ms); };
    rep(420);
  }
});
const stopRepeat = () => { clearTimeout(repeatT); repeatT = 0; };
keysEl.addEventListener('pointerup', (e) => {
  stopRepeat();
  const b = e.target.closest('[data-k]');
  if (b && b.dataset.k === 'system') useSystemKeyboard();
});
keysEl.addEventListener('pointercancel', stopRepeat);
keysEl.addEventListener('pointerleave', stopRepeat);

function useSystemKeyboard() {
  const tg = target();
  if (!tg) return;
  systemKb = true;
  tg.el.removeAttribute('inputmode');
  showKeys(false);
  tg.el.blur(); tg.el.focus();               // in the tap: the system keyboard comes up
  renderBar();
}
function toggleKeys(on) {
  const tg = target();
  if (!tg) return;
  const show = on == null ? keysEl.hidden : on;
  systemKb = !show;
  if (show) { tg.el.setAttribute('inputmode', 'none'); tg.el.blur(); tg.el.focus(); }
  showKeys(show);
  renderBar();
}
function showKeys(show) {
  keysEl.hidden = !show;
  if (show) { buildKeys(); autoShift(); }
  place();
}
// the dock: at the bottom, over the system keyboard when that is up
function place() {
  dock.hidden = bar.hidden && keysEl.hidden;
  const vv = window.visualViewport;
  const lift = keysEl.hidden && vv ? Math.max(0, window.innerHeight - (vv.height + vv.offsetTop)) : 0;
  dock.style.bottom = lift + 'px';
  const h = dock.hidden ? 0 : dock.offsetHeight;
  document.body.classList.toggle('kbOpen', !keysEl.hidden);
  document.documentElement.style.setProperty('--kbh', h + 'px');
  // the text being written stays above the dock
  const tg = target();
  if (tg && h) {
    const box = tg.el.getBoundingClientRect(), top = window.innerHeight - h - lift;
    if (box.bottom > top - 8) { const p = $('pages'); if (p) p.scrollTop += box.bottom - top + 40; }
  }
}
if (window.visualViewport) { visualViewport.addEventListener('resize', () => { if (!dock.hidden) place(); }); visualViewport.addEventListener('scroll', () => { if (!dock.hidden) place(); }); }

// ---- what app.js calls -----------------------------------------------------------------------------------

let barFrame = 0;
const kb = {
  // a box or a cell is about to take the focus: with the scientific keyboard, the system one stays away
  prep(elm) { if (TY.keyboard && !systemKb) elm.setAttribute('inputmode', 'none'); else elm.removeAttribute('inputmode'); },
  open() {
    if (!TY.suggest && !TY.keyboard) return;
    loadDict();
    showKeys(TY.keyboard && !systemKb);
    renderBar(); place();
  },
  changed() {
    if (!target()) return;
    if (!barFrame) barFrame = requestAnimationFrame(() => { barFrame = 0; renderBar(); place(); });
  },
  away() { bar.hidden = true; keysEl.hidden = true; place(); },          // the text menu is open: the keys step aside
  close(text) {
    learn(text);
    setTimeout(() => {           // the next box may open straight away (a tap on another one)
      if (target()) return;
      systemKb = false; lastAuto = null;
      bar.hidden = true; keysEl.hidden = true; place();
    }, 0);
  },
};
window.kb = kb;
document.addEventListener('selectionchange', () => { if (target() && !dock.hidden) kb.changed(); });

// ---- settings: Settings › Keyboard, suggestions and numbers ---------------------------------------------

async function typingDialog() {
  const example = el('p', { class: 'small' });
  const fix = () => { example.textContent = (TY.lang === 'cs' ? 'Čísla: ' : 'Numbers: ') + fmtNum(1234567.891, TY.lang) + ' · ' + fmtNum(0.5, TY.lang) + ' · 17/8 = ' + fmtNum(2.125, TY.lang); };
  fix();
  const chk = (key, text) => { const i = el('input', { type: 'checkbox', checked: !!TY[key] }); i.addEventListener('change', () => { TY[key] = i.checked; }); return el('label', { class: 'check' }, i, text); };
  await modal('Keyboard, suggestions and numbers', (b, close) => b.append(
    el('h3', {}, 'Language'),
    choiceRow([['en', 'English: 1,234.5'], ['cs', 'Čeština: 1 234,5']], TY.lang, (v) => { TY.lang = v; fix(); }),
    example,
    el('p', { class: 'small' }, 'The words suggested, the numbers in answers (decimal point or comma, how thousands are split), and the keyboard’s letters, × or ·, ÷ or :, and quotes.'),
    chk('suggest', 'The suggestion bar: word completions and corrections, and the answer after “=” (17/8= gives 2.125; M(H₂O)= gives 18.02 g/mol)'),
    chk('keyboard', 'The scientific keyboard (maths, sets, Greek, chemistry) instead of the system keyboard. Its ⌨︎ key brings the system keyboard back.'),
    chk('autocorrect', 'Autocorrect on the scientific keyboard (backspace right after takes it back)'),
    el('h3', {}, 'Angles in sin, cos, tan'),
    choiceRow([['deg', 'Degrees'], ['rad', 'Radians']], TY.angles, (v) => { TY.angles = v; }),
    buttonsRow(button('Done', () => close('ok'), 'primary'))));
  savePrefs();
  dict.lang = dict.lang === TY.lang ? dict.lang : null;
  if (target()) { kb.prep(target().el); kb.open(); }
}
window.typingDialog = typingDialog;
// the calculator and the rest, for anything else that wants them
window.piCalc = { calc, fmtNum, asFraction, molarMass };
