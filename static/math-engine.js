// Pi Notes Math: what a typed (or scanned) problem is, its answer, and the steps to it.
// Uses math.js (parsing, numbers, units, derivatives), nerdamer (exact algebra: solve, factor, integrate, limits)
// and mathsteps (simplifying and linear equations step by step); the rest of the steps are worked out here.
(function (G) {
  'use strict';
  const M = () => G.math;
  const N = () => G.nerdamer;
  const MS = () => G.mathsteps;
  const VARS_PREF = ['x', 'y', 't', 'z', 'n', 'a', 'b', 'k', 'u', 'v', 'w', 'theta'];
  const CONSTS = new Set(['pi', 'e', 'i', 'Infinity', 'NaN', 'true', 'false', 'phi', 'tau']);
  const FUNCS = new Set(['sin', 'cos', 'tan', 'sec', 'csc', 'cot', 'asin', 'acos', 'atan', 'asec', 'acsc', 'acot', 'sinh', 'cosh', 'tanh', 'asinh', 'acosh', 'atanh',
    'exp', 'log', 'log10', 'log2', 'sqrt', 'cbrt', 'nthRoot', 'abs', 'floor', 'ceil', 'round', 'sign', 'factorial', 'gcd', 'lcm', 'mod', 'max', 'min', 'det', 'inv', 'transpose',
    'mean', 'median', 'std', 'variance', 'sum', 'prod', 'mode', 'combinations', 'permutations', 'nCr', 'nPr', 'atan2', 'hypot', 're', 'im', 'conj', 'arg', 'isPrime', 'random']);

  // ---- the typed text into math.js's language ----------------------------------------------------------
  function matchParen(s, i) {          // s[i] is '(' : where it closes
    let d = 0;
    for (let j = i; j < s.length; j++) { if (s[j] === '(') d++; else if (s[j] === ')') { d--; if (!d) return j; } }
    return -1;
  }
  function norm(s, fnNames) {
    s = String(s || '').trim();
    const R = [
      [/[×·∙⋅✕]/g, '*'], [/÷/g, '/'], [/[−–—]/g, '-'], [/π/g, 'pi'], [/[θϑ]/g, 'theta'], [/∞/g, 'Infinity'], [/≤|=</g, '<='], [/≥|=>/g, '>='], [/≠/g, '!='],
      [/\*\*/g, '^'], [/²/g, '^2'], [/³/g, '^3'], [/⁴/g, '^4'], [/⁵/g, '^5'], [/¹/g, '^1'], [/⁰/g, '^0'], [/½/g, '(1/2)'], [/¼/g, '(1/4)'], [/¾/g, '(3/4)'],
      [/∛\s*\(/g, 'cbrt('], [/√\s*\(/g, 'sqrt('], [/√\s*([0-9.]+[a-z]?|[a-z])/gi, 'sqrt($1)'], [/\bsqr\(/g, 'sqrt('], [/\barc(sin|cos|tan)\b/g, 'a$1'],
      [/\b(sin|cos|tan|sec|csc|cot)\s*-1\s*\(/g, 'a$1('], [/\btg\b/g, 'tan'], [/\bcotg\b/g, 'cot'], [/\bln\b/g, '__ln'], [/,(?=\d{3}\b)(?![^(]*\))/g, ','],
    ];
    for (const [a, b] of R) s = s.replace(a, b);
    // log_b(x) -> log(x, b); log(x) is the common (base 10) logarithm, ln the natural one
    s = s.replace(/\blog_\{?([0-9a-z.]+)\}?\s*\(/gi, (m, b) => '__logb' + b + '(');
    s = s.replace(/\blog\s*\(/g, 'log10(');
    s = s.replace(/__logb([0-9a-z.]+)\(/gi, (m, b) => '__LOGB[' + b + '](');
    let guard = 0;
    while (s.includes('__LOGB[') && guard++ < 20) {
      const i = s.indexOf('__LOGB['), j = s.indexOf(']', i), base = s.slice(i + 7, j), p = j + 1, q = matchParen(s, p);
      if (q < 0) break;
      s = s.slice(0, i) + 'log(' + s.slice(p + 1, q) + ', ' + base + ')' + s.slice(q + 1);
    }
    s = s.replace(/__ln/g, 'log');
    // sin^2(x) -> sin(x)^2
    guard = 0;
    let m;
    const powFn = /\b(sin|cos|tan|sec|csc|cot|sinh|cosh|tanh|log|log10)\s*\^\s*(\d+|\(\d+\))\s*\(/;
    while ((m = powFn.exec(s)) && guard++ < 20) {
      const p = m.index + m[0].length - 1, q = matchParen(s, p);
      if (q < 0) break;
      s = s.slice(0, m.index) + m[1] + s.slice(p, q + 1) + '^' + m[2] + s.slice(q + 1);
    }
    // sin x, sin 2x, cos theta -> sin(x)...
    s = s.replace(/\b(sin|cos|tan|sec|csc|cot|asin|acos|atan|sinh|cosh|tanh|log|log10|sqrt|exp)\s+(-?[0-9.]*\s*(?:theta|[a-z])(?![a-z(])|-?[0-9.]+(?![0-9.]*\s*[a-z(]))/g, '$1($2)');
    s = s.replace(/\b(sin|cos|tan|sec|csc|cot)(x|t|theta)\b/g, '$1($2)');
    // a single letter before ( is a product, not a function (unless it is one: f(x) after f(x) = ...)
    s = s.replace(/(^|[^a-zA-Z_0-9.])([a-zA-Z])\s*\(/g, (all, pre, v) => (fnNames && fnNames.has(v) ? all : pre + v + '*('));
    // e^x stays e^x; |x| -> abs(x)
    let k = 0;
    s = s.replace(/\|/g, () => (k++ % 2 === 0 ? 'abs(' : ')'));
    return s;
  }

  // ---- numbers and TeX ---------------------------------------------------------------------------------
  const isInt = (v) => Number.isFinite(v) && Math.abs(v - Math.round(v)) < 1e-9;
  function gcdI(a, b) { a = Math.abs(a); b = Math.abs(b); while (b) [a, b] = [b, a % b]; return a; }
  function frac(v) {           // a number as a Fraction (exact for the rational ones)
    if (v && typeof v === 'object' && 'n' in v && 'd' in v) return v;
    try { return M().fraction(Number.isInteger(v) ? v : Number(v.toPrecision(12))); } catch (e) { return null; }
  }
  function fnum(f) { return Number(f.s) * Number(f.n) / Number(f.d); }
  function texFrac(f) {
    f = frac(f);
    if (!f) return '?';
    const n = BigInt(f.n), d = BigInt(f.d), neg = Number(f.s) < 0 && n !== 0n;
    if (d === 1n) return (neg ? '-' : '') + n;
    return (neg ? '-' : '') + '\\frac{' + n + '}{' + d + '}';
  }
  function txtFrac(f) {
    f = frac(f);
    const n = BigInt(f.n), d = BigInt(f.d), neg = Number(f.s) < 0 && n !== 0n;
    return (neg ? '-' : '') + n + (d === 1n ? '' : '/' + d);
  }
  function fmtNum(v, digits) {
    if (typeof v !== 'number') return String(v);
    if (!Number.isFinite(v)) return v > 0 ? '∞' : v < 0 ? '−∞' : 'undefined';
    if (Math.abs(v) < 1e-12) return '0';
    const a = Math.abs(v);
    if (a >= 1e12 || a < 1e-6) return v.toExponential((digits || 10) - 1).replace(/\.?0+e/, 'e');
    return String(Number(v.toPrecision(digits || 12)));
  }
  function texNumber(v) {
    const s = fmtNum(v);
    const m = /^(-?[\d.]+)e([+-]\d+)$/.exec(s);
    return m ? m[1] + '\\times 10^{' + Number(m[2]) + '}' : s.replace('∞', '\\infty').replace('−', '-');
  }
  // a number as π times a simple fraction, if it is one
  function piForm(v) {
    if (!Number.isFinite(v)) return null;
    if (Math.abs(v) < 1e-12) return { tex: '0', text: '0' };
    const r = v / Math.PI;
    for (const d of [1, 2, 3, 4, 6, 8, 12]) {
      const n = Math.round(r * d);
      if (Math.abs(r * d - n) < 1e-9 && n !== 0) {
        const g = gcdI(n, d), nn = n / g, dd = d / g;
        const sign = nn < 0 ? '-' : '', an = Math.abs(nn);
        const num = (an === 1 ? '' : an) + '\\pi';
        return { tex: sign + (dd === 1 ? num : '\\frac{' + num + '}{' + dd + '}'), text: sign + (an === 1 ? '' : an) + 'π' + (dd === 1 ? '' : '/' + dd) };
      }
    }
    return null;
  }
  // a decimal as an exact form when it is a simple one: a fraction, k√m / q, or with π
  function exactForm(v) {
    if (!Number.isFinite(v)) return null;
    const f = frac(v);
    if (f && Number(f.d) <= 1000 && Math.abs(fnum(f) - v) < 1e-10) return { tex: texFrac(f), text: txtFrac(f) };
    const p = piForm(v);
    if (p) return p;
    if (v > 0 && v < 50) {          // ln of a simple number
      const q = frac(Math.exp(v));
      if (q && Number(q.d) <= 12 && Number(q.n) <= 10000 && Math.abs(Math.log(fnum(q)) - v) < 1e-11 && !(Number(q.d) === 1 && Number(q.n) === 1)) return { tex: '\\ln\\left(' + texFrac(q) + '\\right)', text: 'ln(' + txtFrac(q) + ')' };
    }
    for (const m of [2, 3, 5, 6, 7, 10, 11, 13, 15]) {
      const c = v / Math.sqrt(m), g = frac(c);
      if (g && Number(g.d) <= 24 && Math.abs(fnum(g) - c) < 1e-10) {
        const n = Number(g.n), d = Number(g.d), s = Number(g.s) < 0 ? '-' : '';
        const top = (n === 1 ? '' : n) + '\\sqrt{' + m + '}';
        return { tex: s + (d === 1 ? top : '\\frac{' + top + '}{' + d + '}'), text: s + (n === 1 ? '' : n) + '√' + m + (d === 1 ? '' : '/' + d) };
      }
    }
    return null;
  }
  function cleanTex(t) {
    return String(t).trim().replace(/~\s*/g, '').replace(/([{(]) (?=[a-zA-Z])/g, '$1').replace(/\\left\( (?=[a-zA-Z])/g, '\\left(').replace(/^ +/, '')
      .replace(/(\d)\s*\\cdot\s*(?=[a-zA-Z(]|\\(?:left|sin|cos|tan|ln|log|sqrt|pi|theta|sec|csc|cot|mathrm)\b)/g, '$1').replace(/\\mathrm\{(sin|cos|tan|sec|csc|cot|log|ln|exp|sinh|cosh|tanh|arcsin|arccos|arctan|abs)\}/g, '\\$1')
      .replace(/\\(sec|csc|cot)\b/g, '\\$1').replace(/\\cdot\s*(?=[a-z\\(])/g, (m) => m);
  }
  function tex(node) {
    try {
      if (typeof node === 'string') node = M().parse(node);
      return cleanTex(node.toTex({ parenthesis: 'auto', implicit: 'hide' })).replace(/\\mathrm\{theta\}|\\theta/g, '\\theta').replace(/\blog10\b/g, '\\log_{10}');
    } catch (e) { return String(node); }
  }
  function nTex(s) {           // nerdamer: exact form as TeX
    try { return cleanTex(N()(s).toTeX()).replace(/\\mathrm\{([a-z]+)\}/g, (m, f) => (FUNCS.has(f) || f === 'log' ? '\\' + (f === 'log' ? 'ln' : f) : m)).replace(/\\ln\b/g, '\\ln'); } catch (e) { return String(s); }
  }
  const str = (node) => node.toString({ implicit: 'show', parenthesis: 'auto' });

  // the variables of an expression (not constants, not function names)
  function varsOf(node) {
    const out = new Set();
    node.traverse((n, path, parent) => {
      if (n.type === 'SymbolNode' && !CONSTS.has(n.name) && !(parent && parent.type === 'FunctionNode' && parent.fn === n) && !(M()[n.name] && typeof M()[n.name] === 'function' && !(parent && parent.type !== 'FunctionNode')) ) out.add(n.name);
    });
    for (const n of [...out]) if (M()[n] && typeof M()[n] !== 'function' && n.length > 1) out.delete(n);
    return [...out];
  }
  function mainVar(vars) {
    for (const v of VARS_PREF) if (vars.includes(v)) return v;
    return vars.sort()[0];
  }
  const depends = (node, x) => { let d = false; node.traverse((n, p, parent) => { if (n.type === 'SymbolNode' && n.name === x && !(parent && parent.type === 'FunctionNode' && parent.fn === n)) d = true; }); return d; };
  function evalAt(node, scope) { try { const v = node.compile().evaluate(Object.assign({}, scope)); return typeof v === 'number' ? v : v && v.re != null && Math.abs(v.im) < 1e-12 ? v.re : (typeof v === 'object' && v && v.valueOf ? Number(v.valueOf()) : Number(v)); } catch (e) { return NaN; } }

  // a top-level split (outside brackets)
  function splitTop(s, seps) {
    const out = [];
    let d = 0, last = 0;
    for (let i = 0; i < s.length; i++) {
      const c = s[i];
      if ('([{'.includes(c)) d++;
      else if (')]}'.includes(c)) d--;
      else if (!d && seps.includes(c)) { out.push(s.slice(last, i)); last = i + 1; }
    }
    out.push(s.slice(last));
    return out.map((x) => x.trim()).filter(Boolean);
  }
  function comparatorOf(s) {
    let d = 0;
    for (let i = 0; i < s.length; i++) {
      const c = s[i];
      if ('([{'.includes(c)) d++;
      else if (')]}'.includes(c)) d--;
      else if (!d) {
        const two = s.slice(i, i + 2);
        if (two === '<=' || two === '>=' || two === '!=' || two === '==') return { op: two === '==' ? '=' : two, i, len: 2 };
        if (c === '=' || c === '<' || c === '>') return { op: c, i, len: 1 };
      }
    }
    return null;
  }
  const OPTEX = { '=': '=', '<': '<', '>': '>', '<=': '\\le', '>=': '\\ge', '!=': '\\ne' };

  // ---- steps -------------------------------------------------------------------------------------------
  const CHANGE = {
    SIMPLIFY_ARITHMETIC: 'Do the arithmetic', COLLECT_AND_COMBINE_LIKE_TERMS: 'Combine like terms', ADD_FRACTIONS: 'Add the fractions',
    ADD_EXPONENT_OF_ONE: 'Write the exponent 1', ADD_POLYNOMIAL_TERMS: 'Add the like terms', MULTIPLY_FRACTIONS: 'Multiply the fractions',
    COMMON_DENOMINATOR: 'Bring the fractions to a common denominator', MULTIPLY_DENOMINATORS: 'Multiply the denominators', MULTIPLY_NUMERATORS: 'Multiply the numerators',
    SIMPLIFY_FRACTION: 'Simplify the fraction', SIMPLIFY_LEFT_SIDE: 'Simplify the left side', SIMPLIFY_RIGHT_SIDE: 'Simplify the right side',
    SUBTRACT_FROM_BOTH_SIDES: 'Subtract from both sides', ADD_TO_BOTH_SIDES: 'Add to both sides', MULTIPLY_TO_BOTH_SIDES: 'Multiply both sides',
    DIVIDE_FROM_BOTH_SIDES: 'Divide both sides', MULTIPLY_BOTH_SIDES_BY_NEGATIVE_ONE: 'Multiply both sides by −1', MULTIPLY_BOTH_SIDES_BY_INVERSE_FRACTION: 'Multiply both sides by the reciprocal',
    SWAP_SIDES: 'Swap the sides', DISTRIBUTE: 'Distribute (multiply out the brackets)', REMOVE_UNNECESSARY_PARENS: 'Remove the brackets that aren’t needed',
    REARRANGE_COEFF: 'Put the number in front', ADD_NUMERATORS: 'Add the numerators', CANCEL_TERMS: 'Cancel', CANCEL_MINUSES: 'Two minuses make a plus',
    FIND_ROOTS: 'Find the roots', REDUCE_ZERO_NUMERATOR: 'Zero divided by anything is zero', SIMPLIFY_SIGNS: 'Simplify the signs', RESOLVE_DOUBLE_MINUS: 'Two minuses make a plus',
    MULTIPLY_BY_ZERO: 'Anything times zero is zero', REMOVE_MULTIPLYING_BY_ONE: 'Times one changes nothing', REMOVE_ADDING_ZERO: 'Adding zero changes nothing',
    DIVISION_BY_ONE: 'Divided by one changes nothing', MULTIPLY_POLYNOMIAL_TERMS: 'Multiply the terms (add the exponents)', NTH_ROOT_VALUE: 'Take the root',
    STATEMENT_IS_TRUE: 'The statement is always true', STATEMENT_IS_FALSE: 'The statement is never true', BREAK_UP_FRACTION: 'Split the fraction',
    CONVERT_INTEGER_TO_FRACTION: 'Write the whole number as a fraction', CONVERT_MIXED_NUMBER_TO_IMPROPER_FRACTION: 'Mixed number to an improper fraction',
    FACTOR_SYMBOL: 'Factor', SIMPLIFY_DIVISION: 'Simplify the division', REMOVE_EXPONENT_BY_ONE: 'An exponent of 1 changes nothing', REDUCE_EXPONENT_BY_ZERO: 'Anything to the power 0 is 1',
    ABSOLUTE_VALUE: 'Take the absolute value', NEGATIVE_TO_POSITIVE_EXPONENT: 'A negative exponent: a fraction', ADD_COEFFICIENT_OF_ONE: 'Write the coefficient 1',
    COLLECT_LIKE_TERMS: 'Collect like terms', GROUP_COEFFICIENTS: 'Group the numbers', MULTIPLY_COEFFICIENTS: 'Multiply the numbers', ADD_COEFFICIENT: 'Add the coefficients',
  };
  function changeText(t) {
    if (CHANGE[t]) return CHANGE[t];
    const s = String(t || 'Simplify').toLowerCase().replace(/_/g, ' ');
    return s[0].toUpperCase() + s.slice(1);
  }
  const stTex = (n) => cleanTex(n.toTex ? n.toTex() : String(n)).replace(/\\left\((\w)\\right\)/g, '$1');
  function msSimplifySteps(s) {
    let steps;
    try { steps = MS().simplifyExpression(s); } catch (e) { return null; }
    if (!steps || !steps.length) return null;
    const conv = (st) => ({ text: changeText(st.changeType), tex: stTex(st.newNode), sub: (st.substeps || []).map(conv) });
    return steps.map(conv);
  }
  function msEquationSteps(s) {
    let steps;
    try { steps = MS().solveEquation(s); } catch (e) { return null; }
    if (!steps || !steps.length) return null;
    const conv = (st) => ({ text: changeText(st.changeType), tex: st.newEquation ? cleanTex(st.newEquation.latex()) : '', sub: (st.substeps || []).map(conv) });
    return { steps: steps.map(conv), last: steps[steps.length - 1].newEquation };
  }
  // arithmetic, one operation at a time (brackets first, then powers, then × ÷, then + −)
  function arithmeticSteps(node) {
    const m = M(), steps = [];
    const evalExact = (n) => {
      try { const F = m.create(m.all, { number: 'Fraction' }); const v = F.evaluate(n.toString()); if (v && typeof v === 'object' && 'n' in v) return v; } catch (e) { /* */ }
      return null;
    };
    const constNode = (v) => {
      if (v && typeof v === 'object' && 'n' in v) { const s = txtFrac(v); return m.parse(Number(v.d) === 1 ? s : '(' + s + ')'); }
      return new m.ConstantNode(Number(fmtNum(v)));
    };
    const name = { '+': 'Add', '-': 'Subtract', '*': 'Multiply', '/': 'Divide', '^': 'Work out the power' };
    let cur = node;
    for (let guard = 0; guard < 40; guard++) {
      // the deepest operation whose parts are all numbers, in the usual order
      let best = null, bestRank = 99, bestDepth = -1;
      const rank = (n) => (n.type === 'FunctionNode' ? 0 : n.op === '^' ? 1 : n.op === '*' || n.op === '/' ? 2 : 3);
      cur.traverse((n, path, parent) => {
        if (!((n.type === 'OperatorNode' && n.args.length === 2) || n.type === 'FunctionNode')) return;
        const kids = n.args.map((a) => (a.type === 'ParenthesisNode' ? a.content : a));
        const num = (a) => a.type === 'ConstantNode' || (a.type === 'OperatorNode' && a.fn === 'unaryMinus' && a.args[0].type === 'ConstantNode');
        const fracNode = (a) => a.type === 'OperatorNode' && a.op === '/' && a.args.every((q) => q.type === 'ConstantNode' && Number.isInteger(q.value));
        if (n.op === '/' && fracNode(n) && !Number.isInteger(n.args[0].value / n.args[1].value)) return;     // a fraction stays one
        if (!kids.every((a) => num(a) || fracNode(a))) return;
        let depth = 0; for (let p = parent; p; p = null) depth++;
        const r = rank(n);
        if (r < bestRank || (r === bestRank && !best)) { best = n; bestRank = r; bestDepth = depth; }
      });
      if (!best) break;
      const target = best;
      const v = evalExact(target) || (() => { try { return target.evaluate(); } catch (e) { return null; } })();
      if (v == null || (typeof v === 'number' && !Number.isFinite(v))) break;
      const repl = constNode(v);
      cur = cur.transform((n) => (n === target ? repl : n));
      cur = cur.transform((n) => (n.type === 'ParenthesisNode' && (n.content.type === 'ConstantNode') ? n.content : n));
      steps.push({ text: target.type === 'FunctionNode' ? 'Work out ' + target.fn.name : name[target.op] || 'Work out', tex: tex(cur) });
      if (cur.type === 'ConstantNode' || (cur.type === 'OperatorNode' && cur.fn === 'unaryMinus' && cur.args[0].type === 'ConstantNode')) break;
    }
    return steps;
  }

  // ---- polynomials ---------------------------------------------------------------------------------------
  // coefficients (lowest power first) of a polynomial in x, or null
  function polyCoeffs(node, x) {
    const m = M();
    try {
      const vars = varsOf(node);
      if (vars.some((v) => v !== x)) return null;
      let bad = false;
      node.traverse((n) => { if (n.type === 'FunctionNode' && depends(n, x)) bad = true; if (n.type === 'OperatorNode' && n.op === '^' && depends(n.args[1], x)) bad = true; if (n.type === 'OperatorNode' && n.op === '/' && depends(n.args[1], x)) bad = true; });
      if (bad) return null;
      const r = m.rationalize(node, {}, true);
      if (!r.coefficients || r.variables.length > 1) return null;
      if (r.variables.length && r.variables[0] !== x) return null;
      return r.coefficients.map((c) => (typeof c === 'number' ? c : Number(c)));
    } catch (e) { return null; }
  }
  function polyTex(c, x) {        // c lowest first
    const parts = [];
    for (let k = c.length - 1; k >= 0; k--) {
      const f = frac(c[k]);
      if (!f || fnum(f) === 0) continue;
      const neg = fnum(f) < 0, a = frac(Math.abs(fnum(f)));
      const coef = k > 0 && fnum(a) === 1 ? '' : texFrac(a);
      const xs = k === 0 ? '' : k === 1 ? x : x + '^{' + k + '}';
      parts.push({ neg, t: coef + xs || '1' });
    }
    if (!parts.length) return '0';
    return parts.map((p, i) => (i === 0 ? (p.neg ? '-' : '') + p.t : (p.neg ? ' - ' : ' + ') + p.t)).join('');
  }
  function polyText(c, x) { return polyTex(c, x).replace(/\\frac\{(\d+)\}\{(\d+)\}/g, '$1/$2').replace(/\^\{(\d+)\}/g, '^$1'); }
  const xTex = (x) => (x === 'theta' ? '\\theta' : x);
  // √n = k√m
  function radical(n) {
    let k = 1, m = n;
    for (let p = 2; p * p <= m; p++) while (m % (p * p) === 0) { m /= p * p; k *= p; }
    return [k, m];
  }
  function quadSteps(a, b, c, x, steps) {
    const X = xTex(x);
    const F = M().fraction;
    const A = frac(a), B = frac(b), C = frac(c);
    const roots = [];
    const tx = (f) => texFrac(f);
    steps.push({ text: 'A quadratic: a' + 'x² + bx + c = 0 with', tex: 'a = ' + tx(A) + ',\\; b = ' + tx(B) + ',\\; c = ' + tx(C) });
    if (fnum(C) === 0) {
      steps.push({ text: 'Take ' + (x === 'theta' ? 'θ' : x) + ' out as a common factor', tex: X + '\\left(' + polyTex([B, A].map(fnum), x) + '\\right) = 0' });
      const r = B.div(A).neg();
      steps.push({ text: 'A product is zero when one of its factors is zero', tex: X + ' = 0 \\quad\\text{or}\\quad ' + polyTex([B, A].map(fnum), x) + ' = 0' });
      steps.push({ text: 'Solve the second one', tex: X + ' = ' + tx(r) });
      roots.push({ tex: '0', v: 0 }, { tex: tx(r), v: fnum(r) });
      return roots;
    }
    const D = B.mul(B).sub(A.mul(C).mul(4));
    steps.push({ text: 'Work out the discriminant', tex: '\\Delta = b^2 - 4ac = ' + '\\left(' + tx(B) + '\\right)^2 - 4\\cdot' + (fnum(A) < 0 ? '\\left(' + tx(A) + '\\right)' : tx(A)) + '\\cdot' + (fnum(C) < 0 ? '\\left(' + tx(C) + '\\right)' : tx(C)) + ' = ' + tx(D) });
    const dn = Number(D.n), dd = Number(D.d), neg = fnum(D) < 0;
    const twoA = A.mul(2);
    // √(n/d) = √(n·d)/d
    const [k, m] = radical(dn * dd);
    const rootD = F(k, dd);         // √|Δ| = rootD·√m
    if (fnum(D) === 0) {
      const r = B.neg().div(twoA);
      steps.push({ text: 'Δ = 0: one (double) root', tex: X + ' = \\frac{-b}{2a} = ' + tx(r) });
      roots.push({ tex: tx(r), v: fnum(r) });
      return roots;
    }
    steps.push({ text: neg ? 'Δ < 0: no real roots, two complex ones' : 'Δ > 0: two roots', tex: X + ' = \\frac{-b \\pm \\sqrt{\\Delta}}{2a} = \\frac{' + tx(B.neg()) + ' \\pm \\sqrt{' + tx(D.abs()) + '}' + (neg ? 'i' : '') + '}{' + tx(twoA) + '}' });
    if (m === 1 && !neg) {
      const r1 = B.neg().add(rootD).div(twoA), r2 = B.neg().sub(rootD).div(twoA);
      steps.push({ text: '√Δ = ' + txtFrac(rootD) + ', so', tex: X + '_1 = \\frac{' + tx(B.neg()) + ' + ' + tx(rootD) + '}{' + tx(twoA) + '} = ' + tx(r1) + ',\\quad ' + X + '_2 = \\frac{' + tx(B.neg()) + ' - ' + tx(rootD) + '}{' + tx(twoA) + '} = ' + tx(r2) });
      // the factored form too
      roots.push({ tex: tx(r1), v: fnum(r1) }, { tex: tx(r2), v: fnum(r2) });
      return roots;
    }
    const P = B.neg().div(twoA), Q = rootD.div(twoA).abs();
    const qTex = (() => { const n = Number(Q.n), d = Number(Q.d); const top = m === 1 ? (n === 1 && neg ? '' : String(n)) + (neg ? 'i' : '') : (n === 1 ? '' : n) + '\\sqrt{' + m + '}' + (neg ? 'i' : ''); return d === 1 ? top : '\\frac{' + top + '}{' + d + '}'; })();
    if (k !== 1 || dd !== 1) steps.push({ text: 'Simplify the root', tex: '\\sqrt{' + tx(D.abs()) + '} = ' + (k === 1 ? '' : k) + '\\sqrt{' + m + '}' + (dd === 1 ? '' : '/' + dd) });
    const pT = fnum(P) === 0 ? '' : tx(P);
    roots.push({ tex: (pT ? pT + ' + ' : '') + qTex, v: neg ? NaN : fnum(P) + fnum(Q) * Math.sqrt(m), im: neg ? fnum(Q) * Math.sqrt(m) : 0, re: fnum(P) },
      { tex: (pT ? pT + ' - ' : '-') + qTex, v: neg ? NaN : fnum(P) - fnum(Q) * Math.sqrt(m), im: neg ? -fnum(Q) * Math.sqrt(m) : 0, re: fnum(P) });
    steps.push({ text: 'So', tex: X + ' = ' + (pT ? pT : '') + ' \\pm ' + qTex });
    return roots;
  }
  // numeric roots of a polynomial (Durand–Kerner), complex too
  function polyRootsNumeric(c) {
    const n = c.length - 1;
    const an = c[n];
    const a = c.map((v) => v / an);
    let z = Array.from({ length: n }, (_, k) => ({ re: Math.cos(2 * Math.PI * k / n + 0.4) * 0.9, im: Math.sin(2 * Math.PI * k / n + 0.4) * 0.9 }));
    const mul = (p, q) => ({ re: p.re * q.re - p.im * q.im, im: p.re * q.im + p.im * q.re });
    const div = (p, q) => { const d = q.re * q.re + q.im * q.im || 1e-300; return { re: (p.re * q.re + p.im * q.im) / d, im: (p.im * q.re - p.re * q.im) / d }; };
    const ev = (x) => { let r = { re: 1, im: 0 }; for (let k = n - 1; k >= 0; k--) { r = mul(r, x); r.re += a[k]; } return r; };
    for (let it = 0; it < 500; it++) {
      let moved = 0;
      z = z.map((zi, i) => {
        let d = { re: 1, im: 0 };
        z.forEach((zj, j) => { if (i !== j) d = mul(d, { re: zi.re - zj.re, im: zi.im - zj.im }); });
        const step = div(ev(zi), d);
        moved = Math.max(moved, Math.hypot(step.re, step.im));
        return { re: zi.re - step.re, im: zi.im - step.im };
      });
      if (moved < 1e-14) break;
    }
    return z.map((r) => ({ re: Math.abs(r.re) < 1e-10 ? 0 : r.re, im: Math.abs(r.im) < 1e-9 ? 0 : r.im }));
  }
  function divisors(n) { n = Math.abs(n); const out = []; for (let i = 1; i * i <= n; i++) if (n % i === 0) { out.push(i); if (i * i !== n) out.push(n / i); } return out.sort((a, b) => a - b); }
  function polySolveSteps(c, x, steps) {
    const X = xTex(x);
    // whole-number coefficients
    let L = 1;
    for (const v of c) { const f = frac(v); if (f) L = L * Number(f.d) / gcdI(L, Number(f.d)); }
    let p = c.map((v) => Math.round(v * L));
    const roots = [];
    // x = 0 roots
    let z = 0;
    while (p.length > 1 && p[0] === 0) { p.shift(); z++; }
    if (z) { steps.push({ text: 'Take ' + (z === 1 ? x : x + '^' + z) + ' out as a common factor', tex: X + (z > 1 ? '^{' + z + '}' : '') + '\\left(' + polyTex(p, x) + '\\right) = 0' }); roots.push({ tex: '0', v: 0, mult: z }); }
    let guard = 0;
    while (p.length - 1 > 2 && guard++ < 10) {
      const a0 = p[0], an = p[p.length - 1];
      const cands = [];
      for (const q of divisors(an)) for (const r of divisors(a0)) for (const s of [1, -1]) { const v = s * r / q; if (!cands.some((w) => Math.abs(w - v) < 1e-12)) cands.push(v); }
      cands.sort((u, v) => Math.abs(u) - Math.abs(v));
      const evalP = (v) => p.reduceRight((acc, k) => acc * v + k, 0);
      const hit = cands.find((v) => Math.abs(evalP(v)) < 1e-9 * Math.max(1, Math.abs(an)));
      if (hit == null) break;
      const hf = frac(hit);
      steps.push({ text: 'Rational root test: try ± (divisors of ' + Math.abs(a0) + ') / (divisors of ' + Math.abs(an) + ')', tex: 'p\\left(' + texFrac(hf) + '\\right) = 0 \\;\\Rightarrow\\; \\left(' + X + (hit < 0 ? ' + ' + texFrac(frac(-hit)) : ' - ' + texFrac(hf)) + '\\right)\\text{ is a factor}' });
      // synthetic division
      const n = p.length - 1, out = new Array(n);
      let acc = 0;
      for (let k = n; k >= 1; k--) { acc = acc * hit + p[k]; out[k - 1] = acc; }
      p = out.map((v) => Number(v.toPrecision(15)));
      steps.push({ text: 'Divide by it (synthetic division)', tex: '\\left(' + X + (hit < 0 ? ' + ' + texFrac(frac(-hit)) : ' - ' + texFrac(hf)) + '\\right)\\left(' + polyTex(p, x) + '\\right) = 0' });
      roots.push({ tex: texFrac(hf), v: hit });
    }
    if (p.length - 1 === 2) roots.push(...quadSteps(p[2], p[1], p[0], x, steps));
    else if (p.length - 1 === 1) { const r = frac(-p[0] / p[1]); steps.push({ text: 'Solve the linear factor', tex: X + ' = ' + texFrac(r) }); roots.push({ tex: texFrac(r), v: fnum(r) }); }
    else if (p.length - 1 > 2) {
      steps.push({ text: 'No more rational roots: the rest numerically', tex: polyTex(p, x) + ' = 0' });
      for (const r of polyRootsNumeric(p)) roots.push(r.im ? { tex: fmtNum(r.re, 8) + (r.im < 0 ? ' - ' : ' + ') + fmtNum(Math.abs(r.im), 8) + 'i', v: NaN, re: r.re, im: r.im, approx: true } : { tex: fmtNum(r.re, 10), v: r.re, approx: true });
    }
    return roots;
  }

  // ---- numeric roots of any f(x) on an interval -----------------------------------------------------------
  function numericRoots(f, lo, hi, n) {
    n = n || 4000;
    const out = [];
    let px = lo, pv = f(lo);
    for (let i = 1; i <= n; i++) {
      const x = lo + (hi - lo) * i / n, v = f(x);
      if (Number.isFinite(v) && Number.isFinite(pv)) {
        if (v === 0) out.push(x);
        else if (pv * v < 0) {
          let a = px, b = x, fa = pv;
          for (let k = 0; k < 80; k++) { const mid = (a + b) / 2, fm = f(mid); if (!Number.isFinite(fm)) break; if (fa * fm <= 0) b = mid; else { a = mid; fa = fm; } }
          const r = (a + b) / 2;
          if (Math.abs(f(r)) < 1e-6 * Math.max(1, Math.abs(pv) + Math.abs(v))) out.push(r);        // not a jump (1/x)
        } else if (Math.abs(v) < 1e-10) out.push(x);
      }
      px = x; pv = v;
    }
    // touching roots (x²): small minima of |f|
    const dd = [];
    for (const r of out) if (!dd.some((q) => Math.abs(q - r) < 1e-7 * Math.max(1, Math.abs(r)))) dd.push(r);
    return dd.map((r) => (Math.abs(r - Math.round(r)) < 1e-9 ? Math.round(r) : r));
  }
  const isTrig = (node, x) => { let t = false; node.traverse((n) => { if (n.type === 'FunctionNode' && /^(a?)(sin|cos|tan|sec|csc|cot)$/.test(n.fn.name) && depends(n, x)) t = true; }); return t; };

  // ---- derivatives with the rules shown ---------------------------------------------------------------------
  function derivSteps(node, x, steps, depth) {
    const m = M();
    if (steps.length > 30) return;
    depth = depth || 0;
    const X = xTex(x);
    const D = (n) => '\\frac{d}{d' + X + '}\\left[' + tex(n) + '\\right]';
    const d = (n) => { try { return m.simplify(m.derivative(n, x)); } catch (e) { return null; } };
    const un = (n) => (n.type === 'ParenthesisNode' ? un(n.content) : n);
    node = un(node);
    if (!depends(node, x)) return;
    if (node.type === 'SymbolNode') return;
    const sub = [];
    const push = (text, t) => steps.push({ text, tex: t, depth });
    if (node.type === 'OperatorNode') {
      const [u, v] = node.args.map(un);
      if (node.fn === 'unaryMinus') { push('Constant multiple (−1)', D(node) + ' = -' + D(u)); sub.push(u); }
      else if (node.op === '+' || node.op === '-') {
        push(node.op === '+' ? 'Sum rule: differentiate each term' : 'Difference rule: differentiate each term', D(node) + ' = ' + D(u) + (node.op === '+' ? ' + ' : ' - ') + D(v));
        sub.push(u, v);
      } else if (node.op === '*') {
        if (!depends(u, x) || !depends(v, x)) {
          const [c, w] = depends(u, x) ? [v, u] : [u, v];
          push('Constant multiple: take ' + c.toString() + ' out', D(node) + ' = ' + tex(c) + '\\cdot' + D(w));
          sub.push(w);
        } else {
          push('Product rule: (uv)′ = u′v + uv′', D(node) + ' = ' + D(u) + '\\cdot\\left(' + tex(v) + '\\right) + \\left(' + tex(u) + '\\right)\\cdot' + D(v));
          sub.push(u, v);
        }
      } else if (node.op === '/') {
        if (!depends(v, x)) { push('Constant multiple: divide by ' + v.toString(), D(node) + ' = \\frac{1}{' + tex(v) + '}' + D(u)); sub.push(u); }
        else {
          push('Quotient rule: (u/v)′ = (u′v − uv′) / v²', D(node) + ' = \\frac{' + D(u) + '\\cdot\\left(' + tex(v) + '\\right) - \\left(' + tex(u) + '\\right)\\cdot' + D(v) + '}{\\left(' + tex(v) + '\\right)^2}');
          sub.push(u, v);
        }
      } else if (node.op === '^') {
        if (!depends(v, x)) {
          const inner = u.type === 'SymbolNode' && u.name === x;
          push(inner ? 'Power rule: (xⁿ)′ = n·xⁿ⁻¹' : 'Power rule with the chain rule: (uⁿ)′ = n·uⁿ⁻¹·u′',
            D(node) + ' = ' + powTex(v, u, m.simplify(new m.OperatorNode('-', 'subtract', [v, new m.ConstantNode(1)])), inner) + (inner ? '' : '\\cdot' + D(u)));
          if (!inner) sub.push(u);
        } else if (!depends(u, x)) {
          const isE = u.type === 'SymbolNode' && u.name === 'e';
          push(isE ? 'Exponential rule: (eᵘ)′ = eᵘ·u′' : 'Exponential rule: (aᵘ)′ = aᵘ·ln(a)·u′', D(node) + ' = ' + tex(node) + (isE ? '' : '\\ln\\left(' + tex(u) + '\\right)') + '\\cdot' + D(v));
          sub.push(v);
        } else {
          push('Both parts change: use logarithmic differentiation, (uᵛ)′ = uᵛ(v′·ln u + v·u′/u)', D(node) + ' = ' + tex(node) + '\\left(' + D(v) + '\\ln\\left(' + tex(u) + '\\right) + \\frac{' + tex(v) + '}{' + tex(u) + '}' + D(u) + '\\right)');
          sub.push(u, v);
        }
      }
    } else if (node.type === 'FunctionNode') {
      const f = node.fn.name, u = un(node.args[0]);
      const RULES = {
        sin: ['\\cos(u)', '(sin u)′ = cos u'], cos: ['-\\sin(u)', '(cos u)′ = −sin u'], tan: ['\\sec^2(u)', '(tan u)′ = sec² u'],
        sec: ['\\sec(u)\\tan(u)', '(sec u)′ = sec u tan u'], csc: ['-\\csc(u)\\cot(u)', '(csc u)′ = −csc u cot u'], cot: ['-\\csc^2(u)', '(cot u)′ = −csc² u'],
        exp: ['e^{u}', '(eᵘ)′ = eᵘ'], log: ['\\frac{1}{u}', '(ln u)′ = 1/u'], log10: ['\\frac{1}{u\\ln 10}', '(log₁₀ u)′ = 1/(u ln 10)'],
        sqrt: ['\\frac{1}{2\\sqrt{u}}', '(√u)′ = 1/(2√u)'], asin: ['\\frac{1}{\\sqrt{1-u^2}}', '(arcsin u)′ = 1/√(1−u²)'], acos: ['-\\frac{1}{\\sqrt{1-u^2}}', '(arccos u)′ = −1/√(1−u²)'],
        atan: ['\\frac{1}{1+u^2}', '(arctan u)′ = 1/(1+u²)'], sinh: ['\\cosh(u)', '(sinh u)′ = cosh u'], cosh: ['\\sinh(u)', '(cosh u)′ = sinh u'], tanh: ['1-\\tanh^2(u)', '(tanh u)′ = 1 − tanh² u'],
        abs: ['\\frac{u}{|u|}', '(|u|)′ = u/|u|'], cbrt: ['\\frac{1}{3\\sqrt[3]{u^2}}', '(∛u)′ = 1/(3∛u²)'],
      };
      const r = RULES[f];
      if (!r || node.args.length !== 1) return;
      const inner = u.type === 'SymbolNode' && u.name === x;
      const ut = inner ? X : '\\left(' + tex(u) + '\\right)';
      push(inner ? 'Known derivative: ' + r[1] : 'Chain rule with ' + r[1], D(node) + ' = ' + r[0].replace(/u/g, ut) + (inner ? '' : '\\cdot' + D(u)));
      if (!inner) sub.push(u);
    }
    const open = new Set();
    for (const s of sub) {
      if (!depends(s, x) || s.type === 'SymbolNode') continue;
      const at = steps.length;
      derivSteps(s, x, steps, depth + 1);
      const first = steps[at];
      if (first && /\\frac\{d\}\{d/.test(first.tex.split(' = ').slice(1).join(' = '))) open.add(s);
    }
    // the small results, as they come (for the parts that needed more than one rule)
    for (const s of sub) {
      if (!depends(s, x) || !open.has(s)) continue;
      const ds = d(s);
      if (ds && s.type !== 'SymbolNode' && depth < 3) steps.push({ text: 'So', tex: D(s) + ' = ' + tex(ds), depth: depth + 1, small: true });
    }
  }

  function powTex(n, base, e1, inner) {
    const ev = e1.type === 'ConstantNode' ? Number(e1.value) : NaN;
    const b = inner ? tex(base) : '\\left(' + tex(base) + '\\right)';
    const pw = ev === 1 ? b : ev === 0 ? '' : b + '^{' + tex(e1) + '}';
    return tex(n) + (pw ? (pw.startsWith('\\left') ? '' : '') + pw : '');
  }
  // ---- integrals with the rules shown ---------------------------------------------------------------------
  function integSteps(node, x, steps) {
    const m = M();
    const X = xTex(x);
    const I = (n) => '\\int ' + tex(n) + '\\, d' + X;
    const un = (n) => (n.type === 'ParenthesisNode' ? un(n.content) : n);
    const isX = (n) => n.type === 'SymbolNode' && n.name === x;
    const linear = (n) => { const c = polyCoeffs(n, x); return c && c.length === 2 && c[1] !== 0 ? c : null; };
    const C = (v) => new m.ConstantNode(v);
    // returns an antiderivative node, or null (it is then left to the algebra system)
    function go(n) {
      n = un(n);
      if (steps.length > 40) return null;
      if (!depends(n, x)) { steps.push({ text: 'A constant: ∫c dx = c·x', tex: I(n) + ' = ' + tex(n) + X }); return new m.OperatorNode('*', 'multiply', [n, new m.SymbolNode(x)]); }
      if (isX(n)) { steps.push({ text: 'Power rule', tex: I(n) + ' = \\frac{' + X + '^2}{2}' }); return m.parse(x + '^2/2'); }
      if (n.type === 'OperatorNode') {
        const [u, v] = n.args.map(un);
        if (n.fn === 'unaryMinus') { const r = go(u); return r && new m.OperatorNode('-', 'unaryMinus', [r]); }
        if (n.op === '+' || n.op === '-') {
          steps.push({ text: 'Integrate each term (sum rule)', tex: I(n) + ' = ' + I(u) + (n.op === '+' ? ' + ' : ' - ') + I(v) });
          const a = go(u), b = go(v);
          return a && b ? new m.OperatorNode(n.op, n.fn, [a, b]) : null;
        }
        if (n.op === '*' && (!depends(u, x) || !depends(v, x))) {
          const [c, w] = depends(u, x) ? [v, u] : [u, v];
          steps.push({ text: 'Take the constant ' + c.toString() + ' out', tex: I(n) + ' = ' + tex(c) + I(w) });
          const r = go(w);
          return r && new m.OperatorNode('*', 'multiply', [c, r]);
        }
        if (n.op === '/' && !depends(v, x)) {
          steps.push({ text: 'Take the constant 1/' + v.toString() + ' out', tex: I(n) + ' = \\frac{1}{' + tex(v) + '}' + I(u) });
          const r = go(u);
          return r && new m.OperatorNode('/', 'divide', [r, v]);
        }
        if (n.op === '/' && !depends(u, x)) {
          const L = linear(v);
          if (L) {
            steps.push({ text: '∫ 1/(ax+b) dx = ln|ax+b| / a', tex: I(n) + ' = ' + tex(u) + '\\cdot\\frac{\\ln\\left|' + tex(v) + '\\right|}{' + fmtNum(L[1]) + '}' });
            return m.parse('(' + u.toString() + ') * log(abs(' + v.toString() + ')) / ' + L[1]);
          }
          const vv = un(v);
          if (vv.type === 'OperatorNode' && vv.op === '^' && !depends(vv.args[1], x) && isX(un(vv.args[0]))) {
            return go(new m.OperatorNode('*', 'multiply', [u, m.parse(x + '^(-(' + vv.args[1].toString() + '))')]));
          }
        }
        if (n.op === '^' && !depends(v, x)) {
          const L = isX(u) ? [0, 1] : linear(u);
          const nv = evalAt(v, {});
          if (L && Number.isFinite(nv)) {
            if (Math.abs(nv + 1) < 1e-12) {
              steps.push({ text: '∫ 1/x dx = ln|x|', tex: I(n) + ' = \\ln\\left|' + tex(u) + '\\right|' + (L[1] !== 1 ? '/' + fmtNum(L[1]) : '') });
              return m.parse('log(abs(' + u.toString() + '))' + (L[1] !== 1 ? '/' + L[1] : ''));
            }
            const e1 = m.simplify(new m.OperatorNode('+', 'add', [v, C(1)]));
            steps.push({ text: isX(u) ? 'Power rule: ∫xⁿ dx = xⁿ⁺¹/(n+1)' : 'Power rule with a linear inside (u = ' + u.toString() + ')', tex: I(n) + ' = \\frac{\\left(' + tex(u) + '\\right)^{' + tex(e1) + '}}{' + tex(e1) + (L[1] !== 1 ? '\\cdot ' + fmtNum(L[1]) : '') + '}' });
            return new m.OperatorNode('/', 'divide', [new m.OperatorNode('^', 'pow', [new m.ParenthesisNode(u), e1]), L[1] !== 1 ? m.simplify(new m.OperatorNode('*', 'multiply', [e1, C(L[1])])) : e1]);
          }
        }
        if (n.op === '^' && !depends(u, x)) {
          const L = isX(v) ? [0, 1] : linear(v);
          if (L) {
            const isE = u.type === 'SymbolNode' && u.name === 'e';
            steps.push({ text: isE ? '∫eᵃˣ dx = eᵃˣ/a' : '∫aˣ dx = aˣ/ln a', tex: I(n) + ' = \\frac{' + tex(n) + '}{' + (isE ? '' : '\\ln ' + tex(u)) + (L[1] !== 1 ? (isE ? '' : '\\cdot ') + fmtNum(L[1]) : '') + (isE && L[1] === 1 ? '1' : '') + '}' });
            return m.parse('(' + n.toString() + ')/(' + (isE ? '1' : 'log(' + u.toString() + ')') + '*' + L[1] + ')');
          }
        }
        // a polynomial (a product of brackets): multiply it out first
        const pc = polyCoeffs(n, x);
        if (pc && (n.op === '*' || n.op === '^')) {
          const ex = m.parse(polyText(pc, x).replace(/([0-9)])([a-z])/g, '$1*$2'));
          steps.push({ text: 'Multiply out first', tex: I(n) + ' = ' + I(ex) });
          return go(ex);
        }
      }
      if (n.type === 'FunctionNode' && n.args.length === 1) {
        const f = n.fn.name, u = un(n.args[0]);
        const L = isX(u) ? [0, 1] : linear(u);
        const T = { sin: ['-cos(U)', '-\\cos'], cos: ['sin(U)', '\\sin'], exp: ['exp(U)', 'e^'], sqrt: null, tan: ['-log(abs(cos(U)))', '-\\ln|\\cos'], sinh: ['cosh(U)', '\\cosh'], cosh: ['sinh(U)', '\\sinh'] };
        if (L && f === 'sqrt') return go(m.parse('(' + u.toString() + ')^(1/2)'));
        if (L && T[f]) {
          const res = m.parse(T[f][0].replace(/U/g, u.toString()) + (L[1] !== 1 ? '/' + L[1] : ''));
          steps.push({ text: (isX(u) ? 'Known integral' : 'Known integral, with a linear inside (divide by ' + fmtNum(L[1]) + ')'), tex: I(n) + ' = ' + tex(res) });
          return res;
        }
        if (f === 'log' && isX(u)) { steps.push({ text: 'Integration by parts: ∫ln x dx = x ln x − x', tex: I(n) + ' = ' + X + '\\ln ' + X + ' - ' + X }); return m.parse(x + '*log(' + x + ')-' + x); }
      }
      return null;
    }
    return go(node);
  }

  // ---- the whole problem ----------------------------------------------------------------------------------------
  function result(o) { return Object.assign({ steps: [], results: [], alts: [], plot: null }, o); }
  const approxText = (v) => (typeof v === 'number' ? fmtNum(v, 10) : '');

  function solveEquation(lhs, rhs, op, x, raw) {
    const m = M();
    const X = xTex(x);
    const L = m.parse(lhs), R = m.parse(rhs);
    const diff = m.parse('(' + lhs + ') - (' + rhs + ')');
    const inputTex = tex(L) + ' ' + OPTEX[op] + ' ' + tex(R);
    const out = result({ kind: op === '=' ? 'equation' : 'inequality', title: op === '=' ? 'Solve for ' + (x === 'theta' ? 'θ' : x) : 'Solve the inequality for ' + x, input: inputTex, v: x });
    out.plot = { exprs: op === '=' ? ['y = ' + lhs.replace(new RegExp('\\b' + x + '\\b', 'g'), 'x'), 'y = ' + rhs.replace(new RegExp('\\b' + x + '\\b', 'g'), 'x')] : ['y ' + op + ' ' + '(' + lhs + ') - (' + rhs + ')'], v: x };
    if (x !== 'x' && op === '=') out.plot.exprs = ['y = ' + str(m.parse('(' + lhs + ') - (' + rhs + ')')).replace(new RegExp('\\b' + x + '\\b', 'g'), 'x')];
    let c = polyCoeffs(diff, x);
    if (c) while (c.length > 1 && Math.abs(c[c.length - 1]) < 1e-15) c.pop();
    const deg = c ? c.length - 1 : -1;
    // linear: mathsteps (it shows the moves on both sides)
    if (deg === 1 || (deg === 0 && op === '=')) {
      const ms = msEquationSteps(norm(raw).replace(/\btheta\b/g, 'theta'));
      if (ms && ms.steps.length) {
        out.steps = ms.steps;
        const last = ms.last;
        const ans = last ? cleanTex(last.latex()) : '';
        if (deg === 0) { out.results.push({ label: 'Answer', tex: ans, text: last.ascii() }); return out; }
        const v = -c[0] / c[1];
        out.results.push({ label: 'Answer', tex: ans, text: last.ascii(), approx: op === '=' ? approxText(v) : '' });
        if (op !== '=') out.results.push({ label: 'As an interval', tex: interval(op, c[1] > 0, v) });
        return out;
      }
      if (deg === 1) {
        const v = frac(-c[0] / c[1]);
        out.steps.push({ text: 'Move everything to one side', tex: polyTex(c, x) + ' ' + OPTEX[op] + ' 0' });
        out.steps.push({ text: 'Divide by ' + fmtNum(c[1]) + (c[1] < 0 && op !== '=' ? ' (dividing by a negative number turns the sign round)' : ''), tex: X + ' ' + OPTEX[flip(op, c[1] < 0)] + ' ' + texFrac(v) });
        out.results.push({ label: 'Answer', tex: X + ' ' + OPTEX[flip(op, c[1] < 0)] + ' ' + texFrac(v), approx: approxText(fnum(v)) });
        return out;
      }
      out.results.push({ label: 'Answer', tex: Math.abs(c[0]) < 1e-12 ? '\\text{true for every } ' + X : '\\text{no solution}' });
      return out;
    }
    if (deg >= 2) {
      out.steps.push({ text: 'Move everything to one side and tidy up', tex: polyTex(c, x) + ' ' + OPTEX[op] + ' 0' });
      const roots = deg === 2 ? quadSteps(c[2], c[1], c[0], x, out.steps) : polySolveSteps(c, x, out.steps);
      if (op === '=') {
        const real = roots.filter((r) => !r.im);
        const uniq = [];
        for (const r of roots) if (!uniq.some((u) => u.tex === r.tex)) uniq.push(r);
        out.results.push({ label: uniq.length > 1 ? 'Solutions' : 'Solution', tex: uniq.map((r, i) => X + (uniq.length > 1 ? '_{' + (i + 1) + '}' : '') + ' = ' + r.tex).join(',\\quad '),
          approx: real.some((r) => !isInt(r.v)) ? real.map((r) => (x === 'theta' ? 'θ' : x) + ' ≈ ' + fmtNum(r.v, 8)).join(', ') : '' });
        if (deg === 2 && real.length === 2 && real.every((r) => !/sqrt/.test(r.tex))) out.alts.push({ label: 'Factored', tex: factorTex(c, x) });
        return out;
      }
      // a sign chart
      const real = [...new Set(roots.filter((r) => !r.im && Number.isFinite(r.v)).map((r) => r.v))].sort((a, b) => a - b);
      const f = (v) => c.reduceRight((acc, k) => acc * v + k, 0);
      out.steps.push({ text: real.length ? 'The roots cut the line into pieces; test a point in each' : 'No real roots: the sign is the same everywhere', tex: real.length ? X + ' = ' + real.map((r) => exactTexOf(r)).join(',\\; ') : '' });
      const pts = [-Infinity, ...real, Infinity];
      const good = [];
      for (let i = 0; i < pts.length - 1; i++) {
        const a = pts[i], b = pts[i + 1];
        const t = !Number.isFinite(a) ? (Number.isFinite(b) ? b - 1 : 0) : !Number.isFinite(b) ? a + 1 : (a + b) / 2;
        const val = f(t);
        const ok = op === '<' || op === '<=' ? val < 0 : op === '>' || op === '>=' ? val > 0 : val !== 0;
        out.steps.push({ text: 'Test ' + (x) + ' = ' + fmtNum(t, 4) + ': the left side is ' + fmtNum(val, 4) + (ok ? ' ✓' : ' ✗'), tex: '' , small: true });
        if (ok) good.push([a, b]);
      }
      const closed = op === '<=' || op === '>=';
      const it = good.map(([a, b]) => (Number.isFinite(a) ? (closed ? '[' : '(') + exactTexOf(a) : '(-\\infty') + ', ' + (Number.isFinite(b) ? exactTexOf(b) + (closed ? ']' : ')') : '\\infty)'));
      out.results.push({ label: 'Answer', tex: it.length ? X + ' \\in ' + it.join(' \\cup ') : '\\text{no solution}' });
      return out;
    }
    // anything else: exact if the algebra system can, numeric otherwise
    const f = (v) => evalAt(diff, { [x]: v });
    const trig = isTrig(diff, x);
    if (op === '=') {
      const tr = trig && trigBasic(L, R, x, out);
      if (tr) return out;
      let exact = [];
      if (!trig) {
        try {
          const s = N().solve(str(L) + '=' + str(R), x).toString();
          exact = splitTop(s.replace(/^\[|\]$/g, ''), ',').filter((r) => r && !/i\b|\bi\*/.test(r));
          exact = exact.filter((r) => !/\d{6,}\/\d{6,}/.test(r));
          exact = exact.filter((r) => { const v = Number(N()(r).evaluate().text('decimals')); return Number.isFinite(v) && Math.abs(f(v)) < 1e-6 * Math.max(1, Math.abs(v)); });
        } catch (e) { exact = []; }
      }
      const lo = trig ? 0 : -50, hi = trig ? 2 * Math.PI : 50;
      const num = numericRoots(f, lo, hi, trig ? 6000 : 20000);
      out.steps.push({ text: 'Move everything to one side', tex: tex(diff) + ' = 0' });
      if (exact.length) {
        out.steps.push({ text: 'Solve with algebra', tex: exact.map((r) => X + ' = ' + nTex(r)).join(',\\quad ') });
        out.results.push({ label: exact.length > 1 ? 'Solutions' : 'Solution', tex: exact.map((r) => X + ' = ' + nTex(r)).join(',\\quad '), approx: exact.map((r) => { try { return (x === 'theta' ? 'θ' : x) + ' ≈ ' + fmtNum(Number(N()(r).evaluate().text('decimals')), 8); } catch (e) { return ''; } }).join(', ') });
      } else if (num.length) {
        out.steps.push({ text: trig ? 'Find where it is zero between 0 and 2π (it repeats after that)' : 'No exact way: find where it is zero (numerically, between −50 and 50)', tex: '' });
        out.results.push({ label: trig ? 'Solutions in [0, 2π)' : 'Solutions (numeric)', tex: num.slice(0, 12).map((r) => X + ' = ' + (exactForm(r) || { tex: fmtNum(r, 10) }).tex).join(',\\quad ') + (num.length > 12 ? ',\\;\\dots' : ''), approx: num.slice(0, 12).map((r) => fmtNum(r, 8)).join(', ') });
      } else out.results.push({ label: 'Answer', tex: '\\text{no real solution found}' });
      return out;
    }
    out.results.push({ label: 'Answer', tex: '\\text{(this kind of inequality is shown on the graph)}' });
    return out;
  }
  function flip(op, neg) { if (!neg) return op; return { '<': '>', '>': '<', '<=': '>=', '>=': '<=' }[op] || op; }
  function interval(op, pos, v) {
    const o = flip(op, !pos), e = exactTexOf(v);
    return o === '<' ? '(-\\infty, ' + e + ')' : o === '<=' ? '(-\\infty, ' + e + ']' : o === '>' ? '(' + e + ', \\infty)' : o === '>=' ? '[' + e + ', \\infty)' : '';
  }
  function exactTexOf(v) { const e = exactForm(v); return e ? e.tex : fmtNum(v, 8); }
  function factorTex(c, x) {
    try { return nTex(N()('factor(' + polyText(c, x).replace(/\\/g, '') + ')').toString()); } catch (e) { return ''; }
  }
  // sin(ax+b) = c and the like: the general solution
  function trigBasic(L, R, x, out) {
    const m = M(), un = (n) => (n.type === 'ParenthesisNode' ? un(n.content) : n);
    let l = un(L), r = un(R);
    if (depends(r, x) && !depends(l, x)) [l, r] = [r, l];
    if (depends(r, x)) return false;
    // k·f(u) = c → f(u) = c/k
    let k = 1;
    if (l.type === 'OperatorNode' && l.op === '*' && !depends(l.args[0], x)) { k = evalAt(l.args[0], {}); l = un(l.args[1]); }
    if (l.type !== 'FunctionNode' || !['sin', 'cos', 'tan'].includes(l.fn.name)) return false;
    const u = un(l.args[0]);
    const lin = polyCoeffs(u, x);
    if (!lin || lin.length !== 2) return false;
    const c = evalAt(r, {}) / k;
    if (!Number.isFinite(c)) return false;
    const f = l.fn.name, X = xTex(x), U = tex(u);
    out.steps.push({ text: k !== 1 ? 'Divide by ' + fmtNum(k) : 'The equation', tex: '\\' + f + '\\left(' + U + '\\right) = ' + exactTexOf(c) });
    if ((f === 'sin' || f === 'cos') && Math.abs(c) > 1) {
      out.steps.push({ text: f + ' is always between −1 and 1', tex: '' });
      out.results.push({ label: 'Answer', tex: '\\text{no real solution}' });
      return true;
    }
    const base = f === 'sin' ? Math.asin(c) : f === 'cos' ? Math.acos(c) : Math.atan(c);
    const bt = exactTexOf(base);
    const sols = f === 'sin' ? [[base, 2], [Math.PI - base, 2]] : f === 'cos' ? [[base, 2], [-base, 2]] : [[base, 1]];
    out.steps.push({ text: 'The basic angle', tex: '\\' + f + '^{-1}\\left(' + exactTexOf(c) + '\\right) = ' + bt });
    const per = (p) => (p === 2 ? '2\\pi k' : '\\pi k');
    const uniq = [];
    for (const [v, p] of sols) if (!uniq.some((q) => Math.abs(q[0] - v) < 1e-12)) uniq.push([v, p]);
    out.steps.push({ text: f === 'sin' ? 'sin is the same at θ and π − θ, every 2π' : f === 'cos' ? 'cos is the same at θ and −θ, every 2π' : 'tan repeats every π', tex: uniq.map(([v, p]) => U + ' = ' + exactTexOf(v) + ' + ' + per(p)).join(',\\quad ') });
    const [b0, a1] = lin;
    const solveFor = (v, p) => {
      if (a1 === 1 && b0 === 0) return X + ' = ' + exactTexOf(v) + ' + ' + per(p);
      const off = (v - b0) / a1, step = (p === 2 ? 2 : 1) / a1;
      const st = frac(step);
      const sT = st && Number(st.d) <= 24 ? (fnum(st) === 1 ? '' : texFrac(st).replace(/^\\frac\{(\d+)\}\{(\d+)\}$/, '\\frac{$1}{$2}')) : fmtNum(step, 6);
      return X + ' = ' + exactTexOf(off) + ' + ' + (sT === '-1' ? '-' : sT) + '\\pi k';
    };
    if (!(a1 === 1 && b0 === 0)) out.steps.push({ text: 'Solve for ' + x, tex: uniq.map(([v, p]) => solveFor(v, p)).join(',\\quad ') });
    out.results.push({ label: 'Solutions (k any whole number)', tex: uniq.map(([v, p]) => solveFor(v, p)).join(',\\quad ') });
    // the ones in [0, 2π)
    const fn = (v) => evalAt(L, { [x]: v }) - evalAt(R, { [x]: v });
    const inRange = numericRoots(fn, 0, 2 * Math.PI - 1e-9, 6000);
    if (inRange.length) out.results.push({ label: 'In [0, 2π)', tex: inRange.map((v) => exactTexOf(v)).join(',\\; '), approx: inRange.map((v) => fmtNum(v, 6)).join(', ') });
    return true;
  }

  function solveSystem(parts, raw) {
    const m = M();
    const eqs = parts.map((p) => { const c = comparatorOf(p); return { l: p.slice(0, c.i), r: p.slice(c.i + c.len) }; });
    const nodes = eqs.map((e) => m.parse('(' + e.l + ') - (' + e.r + ')'));
    const vars = [...new Set(nodes.flatMap(varsOf))].sort((a, b) => VARS_PREF.indexOf(a) - VARS_PREF.indexOf(b));
    const out = result({ kind: 'system', title: 'Solve the system for ' + vars.join(', '), input: '\\begin{cases}' + eqs.map((e) => tex(e.l) + ' = ' + tex(e.r)).join('\\\\') + '\\end{cases}' });
    // linear? the coefficients from the gradient
    const lin = nodes.every((n) => vars.every((v) => { const d = m.derivative(n, v); return !varsOf(d).length; }));
    if (lin && vars.length === eqs.length && vars.length <= 4) {
      const F = m.fraction;
      const A = nodes.map((n) => {
        const zero = Object.fromEntries(vars.map((v) => [v, 0]));
        const row = vars.map((v) => frac(evalAt(m.derivative(n, v), zero)));
        row.push(frac(-evalAt(n, zero)));
        return row;
      });
      const mt = () => '\\left[\\begin{array}{' + 'c'.repeat(vars.length) + '|c}' + A.map((r) => r.map(texFrac).join(' & ')).join('\\\\') + '\\end{array}\\right]';
      out.steps.push({ text: 'Write it as a matrix (the columns: ' + vars.join(', ') + ' | the numbers)', tex: mt() });
      const n = vars.length;
      for (let col = 0; col < n; col++) {
        let piv = A.findIndex((r, i) => i >= col && fnum(r[col]) !== 0);
        if (piv < 0) { out.results.push({ label: 'Answer', tex: '\\text{no single solution (dependent or inconsistent)}' }); return out; }
        if (piv !== col) { [A[piv], A[col]] = [A[col], A[piv]]; out.steps.push({ text: 'Swap rows ' + (col + 1) + ' and ' + (piv + 1), tex: mt() }); }
        const p = A[col][col];
        if (fnum(p) !== 1) { A[col] = A[col].map((v) => v.div(p)); out.steps.push({ text: 'Divide row ' + (col + 1) + ' by ' + txtFrac(p), tex: mt() }); }
        let did = [];
        for (let i = 0; i < n; i++) {
          if (i === col || fnum(A[i][col]) === 0) continue;
          const k = A[i][col];
          A[i] = A[i].map((v, j) => v.sub(k.mul(A[col][j])));
          did.push('R' + (i + 1) + ' − ' + (fnum(k) === 1 ? '' : txtFrac(k) + '·') + 'R' + (col + 1));
        }
        if (did.length) out.steps.push({ text: 'Clear the column: ' + did.join(', '), tex: mt() });
      }
      out.results.push({ label: 'Solution', tex: vars.map((v, i) => xTex(v) + ' = ' + texFrac(A[i][n])).join(',\\quad '), approx: vars.some((v, i) => Number(A[i][n].d) !== 1) ? vars.map((v, i) => v + ' ≈ ' + fmtNum(fnum(A[i][n]), 8)).join(', ') : '' });
      if (vars.length === 2 && vars.includes('x') && vars.includes('y')) out.plot = { exprs: eqs.map((e) => e.l + ' = ' + e.r) };
      return out;
    }
    try {
      const sol = N().solveEquations(eqs.map((e) => str(m.parse(e.l)) + '=' + str(m.parse(e.r))));
      const pairs = sol.map ? sol : [];
      out.steps.push({ text: 'Solve with algebra (substitution)', tex: '' });
      out.results.push({ label: 'Solution', tex: pairs.map((p) => xTex(p[0]) + ' = ' + nTex(String(p[1]))).join(',\\quad ') });
    } catch (e) { out.results.push({ label: 'Answer', tex: '\\text{this system is too hard to solve here}' }); }
    if (vars.length === 2 && vars.includes('x') && vars.includes('y')) out.plot = { exprs: eqs.map((e) => e.l + ' = ' + e.r) };
    return out;
  }

  function primeFactors(n) {
    const out = [], steps = [];
    let k = n;
    for (let p = 2; p * p <= k; p++) while (k % p === 0) { steps.push({ text: k + ' ÷ ' + p + ' = ' + k / p, tex: '' }); out.push(p); k /= p; }
    if (k > 1) { out.push(k); if (out.length > 1) steps.push({ text: k + ' is prime', tex: '' }); }
    return { out, steps };
  }
  function stats(list) {
    const m = M(), s = list.slice().sort((a, b) => a - b), n = s.length;
    const mean = m.mean(s), med = m.median(s);
    const q = (p) => { const i = (n - 1) * p, lo = Math.floor(i), hi = Math.ceil(i); return s[lo] + (s[hi] - s[lo]) * (i - lo); };
    const counts = new Map(); s.forEach((v) => counts.set(v, (counts.get(v) || 0) + 1));
    const top = Math.max(...counts.values());
    const modes = top > 1 ? [...counts].filter(([, c]) => c === top).map(([v]) => v) : [];
    const rows = [['Count', n], ['Sum', m.sum(s)], ['Mean', mean], ['Median', med], ['Mode', modes.length ? modes.join(', ') : 'none'], ['Smallest', s[0]], ['Largest', s[n - 1]], ['Range', s[n - 1] - s[0]],
      ['Lower quartile (Q1)', q(0.25)], ['Upper quartile (Q3)', q(0.75)], ['Standard deviation (population)', n ? m.std(s, 'uncorrected') : 0], ['Standard deviation (sample)', n > 1 ? m.std(s) : 0], ['Variance (sample)', n > 1 ? m.variance(s) : 0]];
    const out = result({ kind: 'stats', title: 'Statistics of ' + n + ' numbers', input: s.map((v) => fmtNum(v)).join(',\\; ') });
    out.table = rows.map(([k, v]) => [k, typeof v === 'number' ? fmtNum(v, 10) : String(v)]);
    out.steps.push({ text: 'Sort them', tex: s.map((v) => fmtNum(v)).join(',\\; ') }, { text: 'Mean: add them up and divide by how many', tex: '\\bar{x} = \\frac{' + fmtNum(m.sum(s)) + '}{' + n + '} = ' + fmtNum(mean, 10) },
      { text: n % 2 ? 'Median: the middle one' : 'Median: halfway between the two in the middle', tex: '\\tilde{x} = ' + fmtNum(med, 10) });
    out.results.push({ label: 'Mean', tex: fmtNum(mean, 10) });
    return out;
  }

  // y = f(x): what the function is like
  async function fnInfo(rhs) {
    const m = M(), node = m.parse(rhs);
    const o = await solve(rhs, { v: 'x' });
    o.kind = 'function'; o.title = 'The function'; o.input = 'y = ' + tex(node);
    o.steps = []; o.results = [];
    const c = polyCoeffs(node, 'x');
    if (c && c.length === 2) {
      o.results.push({ label: 'A straight line', tex: '\\text{slope } m = ' + exactTexOf(c[1]) + ',\\quad \\text{y-intercept } b = ' + exactTexOf(c[0]) });
      if (c[1] !== 0) o.results.push({ label: 'Crosses the x-axis at', tex: 'x = ' + exactTexOf(-c[0] / c[1]) });
    } else if (c && c.length === 3) {
      const [cc, b, a] = c, h = -b / (2 * a), k = cc - b * b / (4 * a);
      o.results.push({ label: 'A parabola', tex: '\\text{vertex } \\left(' + exactTexOf(h) + ',\\; ' + exactTexOf(k) + '\\right),\\quad \\text{opens ' + (a > 0 ? 'up' : 'down') + '}' });
      o.results.push({ label: 'Vertex form', tex: 'y = ' + (a === 1 ? '' : a === -1 ? '-' : exactTexOf(a)) + '\\left(x ' + (h < 0 ? '+ ' + exactTexOf(-h) : '- ' + exactTexOf(h)) + '\\right)^2 ' + (k < 0 ? '- ' + exactTexOf(-k) : '+ ' + exactTexOf(k)) });
      o.results.push({ label: 'y-intercept', tex: '(0,\\; ' + exactTexOf(cc) + ')' });
    } else {
      const y0 = evalAt(node, { x: 0 });
      if (Number.isFinite(y0)) o.results.push({ label: 'y-intercept', tex: '(0,\\; ' + exactTexOf(y0) + ')' });
    }
    return o;
  }
  // what kind of thing was typed, and the answer
  async function solve(input, opts) {
    opts = opts || {};
    const m = M();
    let raw = String(input || '').trim();
    if (!raw) return null;
    let low = raw.toLowerCase().replace(/\s+/g, ' ').trim();
    let mt;
    // number bases: 255 to hex, 0b1010 to decimal
    if ((mt = /^(0x[0-9a-f]+|0b[01]+|0o[0-7]+|\d+)\s+(?:to|in)\s+(hex|hexadecimal|bin|binary|oct|octal|dec|decimal)$/.exec(low))) {
      const v = BigInt(mt[1]);
      const base = /^h/.test(mt[2]) ? 16 : /^b/.test(mt[2]) ? 2 : /^o/.test(mt[2]) ? 8 : 10;
      const o = result({ kind: 'base', title: 'Number bases', input: '\\text{' + mt[1] + '}' });
      o.results.push({ label: 'In base ' + base, tex: '\\texttt{' + (base === 16 ? '0x' : base === 2 ? '0b' : base === 8 ? '0o' : '') + v.toString(base).toUpperCase() + '}' });
      o.table = [['Decimal', v.toString(10)], ['Hexadecimal', v.toString(16).toUpperCase()], ['Binary', v.toString(2)], ['Octal', v.toString(8)]];
      return o;
    }
    // 15% of 80, 80 + 15%
    if ((mt = /^([\d.]+)\s*%\s*of\s+(.+)$/.exec(low))) {
      const p = Number(mt[1]), w = evalAt(m.parse(norm(mt[2])), {});
      const o = result({ kind: 'percent', title: 'Percent of', input: mt[1] + '\\%\\text{ of }' + tex(norm(mt[2])) });
      o.steps.push({ text: 'Percent means “out of 100”', tex: mt[1] + '\\% = \\frac{' + mt[1] + '}{100} = ' + fmtNum(p / 100) }, { text: 'Multiply', tex: fmtNum(p / 100) + '\\times' + fmtNum(w) + ' = ' + fmtNum(p / 100 * w) });
      o.results.push({ label: 'Answer', tex: fmtNum(p / 100 * w) });
      return o;
    }
    if ((mt = /^([\d.]+) is what (?:percent|%) of ([\d.]+)\??$/.exec(low))) {
      const a = Number(mt[1]), b = Number(mt[2]);
      const o = result({ kind: 'percent', title: 'What percent', input: '\\frac{' + a + '}{' + b + '}' });
      o.steps.push({ text: 'Divide, then times 100', tex: '\\frac{' + a + '}{' + b + '}\\times 100 = ' + fmtNum(a / b * 100) + '\\%' });
      o.results.push({ label: 'Answer', tex: fmtNum(a / b * 100) + '\\%' });
      return o;
    }
    // prime factorisation
    if ((mt = /^(?:prime factori[sz]ation of|prime factors of|factori[sz]e|factor)\s+(\d+)$/.exec(low)) || /^\d{2,15}$/.test(low) && opts.primes) {
      const n = Number(mt ? mt[1] : low);
      const pf = primeFactors(n);
      const o = result({ kind: 'primes', title: 'Prime factorisation', input: String(n) });
      o.steps = pf.steps;
      const grouped = {}; pf.out.forEach((p) => { grouped[p] = (grouped[p] || 0) + 1; });
      o.results.push({ label: pf.out.length === 1 ? 'It is a prime number' : 'Prime factors', tex: Object.entries(grouped).map(([p, e]) => p + (e > 1 ? '^{' + e + '}' : '')).join(' \\cdot ') });
      o.table = [['Divisors', divisors(n).join(', ')]];
      return o;
    }
    // a list of numbers: statistics
    if ((mt = /^(?:stats|statistics|mean|average|median)\s*(?:of)?\s*[:(]?\s*([-\d.,;\s]+)\)?$/.exec(low)) || /^-?[\d.]+(\s*[,;]\s*-?[\d.]+){2,}$/.test(low)) {
      const list = (mt ? mt[1] : low).split(/[,;\s]+/).filter(Boolean).map(Number).filter(Number.isFinite);
      if (list.length) return stats(list);
    }
    // derivative
    if (((mt = /^(?:diff|derivative)\((.+),\s*([a-z])\)$/.exec(low)) && (mt = [mt[0], mt[2], mt[1]])) || (mt = /^(?:d\/d([a-z])|derivative of|derive|differentiate|diff)\s*(.+?)(?:\s+(?:with respect to|wrt)\s+([a-z]))?$/.exec(low))) {
      const expr = norm(mt[2].replace(/^of\s+/, '')), node = m.parse(expr);
      const x = mt[1] || mt[3] || mainVar(varsOf(node)) || 'x';
      const X = xTex(x);
      const o = result({ kind: 'derivative', title: 'Derivative', input: '\\frac{d}{d' + X + '}\\left[' + tex(node) + '\\right]' });
      let d;
      try { d = m.simplify(m.derivative(node, x)); } catch (e) { o.error = 'That can’t be differentiated here'; return o; }
      derivSteps(node, x, o.steps, 0);
      o.steps.push({ text: 'Put it together and simplify', tex: '\\frac{d}{d' + X + '}\\left[' + tex(node) + '\\right] = ' + tex(d) });
      o.results.push({ label: 'Derivative', tex: tex(d), text: d.toString() });
      try { const d2 = m.simplify(m.derivative(d, x)); o.alts.push({ label: 'Second derivative', tex: tex(d2) }); } catch (e) { /* */ }
      if (x === 'x' && varsOf(node).every((v) => v === 'x')) o.plot = { exprs: ['y = ' + expr, 'y = ' + str(d)] };
      return o;
    }
    // integral
    const ip = /^(?:integrate|integral of|integral|antiderivative of|∫)\s*(.+?)(?:\s*d([a-z]))?(?:\s+from\s+(.+?)\s+to\s+(.+))?$/.exec(low)
      || ((mt = /^∫_?\{?([^\s}^]+)\}?\^\{?([^\s}]+)\}?\s*(.+?)\s*d([a-z])$/.exec(low)) && [mt[0], mt[3], mt[4], mt[1], mt[2]]);
    if (ip) {
      const expr = norm(ip[1].replace(/^of\s+/, '').replace(/\s*d[a-z]$/, '')), node = m.parse(expr);
      const x = ip[2] || mainVar(varsOf(node)) || 'x';
      const X = xTex(x);
      const definite = ip[3] != null;
      const o = result({ kind: 'integral', title: definite ? 'Definite integral' : 'Integral', input: '\\int' + (definite ? '_{' + tex(norm(ip[3])) + '}^{' + tex(norm(ip[4])) + '}' : '') + ' ' + tex(node) + '\\, d' + X });
      let F = null;
      try { F = integSteps(node, x, o.steps); } catch (e) { F = null; }
      let Ft = null, Fs = null;
      if (F) {
        Fs = F.toString();
        try { const ns = N()(str(F)); Fs = ns.toString(); Ft = nTex(Fs); } catch (e) { try { F = m.simplify(F); } catch (e2) { /* */ } Ft = tex(F); Fs = F.toString(); }
      }
      else {
        o.steps = [];
        try { Fs = N()('integrate(' + str(node) + ', ' + x + ')').toString(); if (/integrate/.test(Fs)) Fs = null; } catch (e) { Fs = null; }
        if (Fs) { Ft = nTex(Fs); o.steps.push({ text: 'Integrate (by parts / substitution, with algebra)', tex: '\\int ' + tex(node) + '\\, d' + X + ' = ' + Ft }); }
      }
      if (Fs) {
        // check: differentiate back
        try { const back = m.simplify(m.derivative(m.parse(Fs.replace(/\*\*/g, '^')), x)); o.steps.push({ text: 'Check: differentiate the answer, it gives the function back', tex: '\\frac{d}{d' + X + '}\\left[' + Ft + '\\right] = ' + tex(back), small: true }); } catch (e) { /* */ }
      }
      if (!definite) {
        if (Fs) o.results.push({ label: 'Integral', tex: Ft + ' + C', text: Fs + ' + C' });
        else o.error = 'No formula found for this integral';
        if (x === 'x' && varsOf(node).every((v) => v === 'x')) o.plot = { exprs: ['y = ' + expr] };
        return o;
      }
      const a = evalAt(m.parse(norm(ip[3])), {}), b = evalAt(m.parse(norm(ip[4])), {});
      let val = NaN;
      if (Fs) {
        const Fn = m.parse(Fs.replace(/\*\*/g, '^'));
        const Fa = evalAt(Fn, { [x]: a }), Fb = evalAt(Fn, { [x]: b });
        if (Number.isFinite(Fa) && Number.isFinite(Fb)) {
          val = Fb - Fa;
          o.steps.push({ text: 'Fundamental theorem: F(b) − F(a)', tex: '\\left[' + Ft + '\\right]_{' + tex(norm(ip[3])) + '}^{' + tex(norm(ip[4])) + '} = ' + texNumber(Fb) + ' - \\left(' + texNumber(Fa) + '\\right) = ' + texNumber(val) });
        }
      }
      if (!Number.isFinite(val)) {     // Simpson's rule
        const f = (t) => evalAt(node, { [x]: t });
        const n = 2000, h = (b - a) / n;
        let s = f(a) + f(b);
        for (let i = 1; i < n; i++) s += f(a + i * h) * (i % 2 ? 4 : 2);
        val = s * h / 3;
        o.steps.push({ text: 'Worked out numerically (Simpson’s rule)', tex: '\\approx ' + texNumber(val) });
      }
      const ex = exactForm(val);
      o.results.push({ label: 'Value', tex: ex ? ex.tex : texNumber(val), approx: ex ? fmtNum(val, 10) : '' });
      if (x === 'x') o.plot = { exprs: ['y = ' + expr, (a < b ? a : b) + ' <= x <= ' + (a < b ? b : a) + ' {0 <= y <= ' + expr + '}'], shade: [a, b, expr] };
      return o;
    }
    // limit
    const lp = /^(?:limit|lim)\s*(?:of)?\s*(?:\(?\s*([a-z])\s*(?:->|→|to|approaches)\s*([^\s)]+)\s*\)?)?\s*(.+?)(?:\s+as\s+([a-z])\s*(?:->|→|to|approaches)\s*(\S+))?$/.exec(low);
    if (lp) {
      const x = lp[1] || lp[4] || 'x', at = norm(lp[2] || lp[5] || '0'), expr = norm(lp[3]);
      const node = m.parse(expr);
      const X = xTex(x);
      const o = result({ kind: 'limit', title: 'Limit', input: '\\lim_{' + X + ' \\to ' + tex(at).replace('Infinity', '\\infty') + '} ' + tex(node) });
      const av = evalAt(m.parse(at), {});
      const direct = Number.isFinite(av) ? evalAt(node, { [x]: av }) : NaN;
      if (Number.isFinite(direct)) o.steps.push({ text: 'Put ' + x + ' = ' + at + ' straight in', tex: tex(node.transform((n) => (n.type === 'SymbolNode' && n.name === x ? m.parse('(' + at + ')') : n))) + ' = ' + texNumber(direct) });
      else {
        let cur = node.type === 'ParenthesisNode' ? node.content : node;
        for (let k = 0; k < 3 && cur.type === 'OperatorNode' && cur.op === '/'; k++) {
          const [u, v] = cur.args;
          const nu = Number.isFinite(av) ? evalAt(u, { [x]: av }) : evalAt(u, { [x]: 1e8 }), nv = Number.isFinite(av) ? evalAt(v, { [x]: av }) : evalAt(v, { [x]: 1e8 });
          const zz = Math.abs(nu) < 1e-12 && Math.abs(nv) < 1e-12, ii = Math.abs(nu) > 1e6 && Math.abs(nv) > 1e6;
          if (!zz && !ii) break;
          o.steps.push({ text: (zz ? 'Putting it in gives 0/0' : 'It gives ∞/∞') + ': use L’Hôpital’s rule (differentiate the top and the bottom)', tex: '\\lim \\frac{' + tex(u) + '}{' + tex(v) + '} = \\lim \\frac{' + tex(m.simplify(m.derivative(u, x))) + '}{' + tex(m.simplify(m.derivative(v, x))) + '}' });
          cur = new m.OperatorNode('/', 'divide', [m.simplify(m.derivative(u, x)), m.simplify(m.derivative(v, x))]);
          const dv = Number.isFinite(av) ? evalAt(cur, { [x]: av }) : NaN;
          if (Number.isFinite(dv)) { o.steps.push({ text: 'Now put ' + x + ' = ' + at + ' in', tex: '= ' + texNumber(dv) }); break; }
        }
      }
      let ans = null;
      try { ans = N()('limit(' + str(node) + ', ' + x + ', ' + (/Infinity/.test(at) ? at.replace('Infinity', 'Infinity') : at) + ')').toString(); } catch (e) { ans = null; }
      if (ans != null && !/limit|undefined|NaN/.test(ans)) o.results.push({ label: 'Limit', tex: nTex(ans).replace(/Infinity/g, '\\infty'), approx: (() => { try { const v = Number(N()(ans).evaluate().text('decimals')); return Number.isFinite(v) && !isInt(v) ? fmtNum(v, 10) : ''; } catch (e) { return ''; } })() });
      else {
        const near = Number.isFinite(av) ? [evalAt(node, { [x]: av - 1e-7 }), evalAt(node, { [x]: av + 1e-7 })] : [evalAt(node, { [x]: 1e9 }), evalAt(node, { [x]: 1e9 })];
        if (Math.abs(near[0] - near[1]) < 1e-4 * Math.max(1, Math.abs(near[0]))) o.results.push({ label: 'Limit (numeric)', tex: (exactForm(near[1]) || { tex: texNumber(near[1]) }).tex });
        else o.results.push({ label: 'Limit', tex: '\\text{does not exist (left } ' + texNumber(near[0]) + '\\text{, right } ' + texNumber(near[1]) + ')' });
      }
      if (x === 'x') o.plot = { exprs: ['y = ' + expr] };
      return o;
    }
    // factor / expand / simplify
    if ((mt = /^(factor|factorise|factorize|expand|simplify|solve|evaluate|calculate|compute|what is)\s+(.+?)\??$/.exec(low))) {
      const cmd = mt[1];
      if (/^factor/.test(cmd) || cmd === 'expand') {
        const expr = norm(raw.replace(/^\s*\w+\s+/, ''));
        const node = m.parse(expr);
        const o = result({ kind: cmd, title: cmd === 'expand' ? 'Expand' : 'Factor', input: tex(node) });
        try {
          const r = N()((cmd === 'expand' ? 'expand(' : 'factor(') + str(node) + ')').toString();
          if (cmd === 'expand') { const ms = msSimplifySteps(str(node)); if (ms) o.steps = ms; }
          else {
            const x = mainVar(varsOf(node)) || 'x';
            const c = polyCoeffs(node, x);
            if (c && c.length === 3) {
              const sub = [];
              const roots = quadSteps(c[2], c[1], c[0], x, sub);
              o.steps.push({ text: 'Find where it is zero', tex: polyTex(c, x) + ' = 0' }, ...sub);
              if (roots.every((q) => !q.im)) o.steps.push({ text: 'Each root r gives a factor (' + x + ' − r)', tex: '' });
            }
          }
          o.results.push({ label: cmd === 'expand' ? 'Expanded' : 'Factored', tex: nTex(r), text: r });
        } catch (e) { o.error = 'That couldn’t be ' + (cmd === 'expand' ? 'expanded' : 'factored'); }
        return o;
      }
      raw = raw.replace(/^\s*(?:simplify|solve|evaluate|calculate|compute|what is)\s+/i, '').replace(/\?$/, '');
      low = raw.toLowerCase();
      if (cmd === 'solve' && (mt = /^(.+?)\s+for\s+([a-z])$/.exec(raw))) { opts.v = mt[2]; raw = mt[1]; }
    }
    // equations and systems
    const parts = splitTop(raw, ';\n').length > 1 ? splitTop(raw, ';\n') : splitTop(raw, ',').every((p) => comparatorOf(p)) && splitTop(raw, ',').length > 1 ? splitTop(raw, ',') : [raw];
    if (parts.length > 1 && parts.every((p) => comparatorOf(norm(p)))) return solveSystem(parts.map((p) => norm(p)), raw);
    const nr = norm(raw);
    const cmp = comparatorOf(nr);
    if (cmp && cmp.op !== '!=') {
      const lhs = nr.slice(0, cmp.i), rhs = nr.slice(cmp.i + cmp.len);
      const node = m.parse('(' + lhs + ') - (' + rhs + ')');
      const vars = varsOf(node);
      const x = opts.v && vars.includes(opts.v) ? opts.v : mainVar(vars);
      if (!x) {
        const l = evalAt(m.parse(lhs), {}), r = evalAt(m.parse(rhs), {});
        const truth = cmp.op === '=' ? Math.abs(l - r) < 1e-12 : cmp.op === '<' ? l < r : cmp.op === '>' ? l > r : cmp.op === '<=' ? l <= r : l >= r;
        const o = result({ kind: 'check', title: 'Is it true?', input: tex(lhs) + ' ' + OPTEX[cmp.op] + ' ' + tex(rhs) });
        o.steps.push({ text: 'Work out both sides', tex: texNumber(l) + ' ' + OPTEX[cmp.op] + ' ' + texNumber(r) });
        o.results.push({ label: 'Answer', tex: truth ? '\\text{True}' : '\\text{False}' });
        return o;
      }
      if (cmp.op === '=' && /^\s*y\s*$/.test(lhs) && !depends(m.parse(rhs), 'y') && varsOf(m.parse(rhs)).every((v) => v === 'x')) return fnInfo(rhs);
      if (vars.length > 1 && cmp.op === '=') {
        // solve for one variable in terms of the others
        const o = result({ kind: 'equation', title: 'Solve for ' + x, input: tex(lhs) + ' = ' + tex(rhs) });
        const c = polyCoeffs(node.transform((n) => n), x);
        try {
          const s = N().solve(str(m.parse(lhs)) + '=' + str(m.parse(rhs)), x).toString();
          const sols = splitTop(s.replace(/^\[|\]$/g, ''), ',');
          o.steps.push({ text: 'Get ' + x + ' on its own', tex: sols.map((r) => xTex(x) + ' = ' + nTex(r)).join(',\\quad ') });
          o.results.push({ label: 'Solution', tex: sols.map((r) => xTex(x) + ' = ' + nTex(r)).join(',\\quad ') });
        } catch (e) { o.error = 'That couldn’t be solved for ' + x; }
        if (vars.length === 2 && vars.includes('x') && vars.includes('y')) o.plot = { exprs: [lhs + ' = ' + rhs] };
        if (c) { /* */ }
        return o;
      }
      return solveEquation(lhs, rhs, cmp.op, x, raw);
    }
    // an expression
    let node;
    try { node = m.parse(nr); } catch (e) { const o = result({ kind: 'error', title: 'Not understood', input: '\\text{' + raw.replace(/[\\{}$&#^_%~]/g, '') + '}' }); o.error = 'That couldn’t be read: ' + e.message.replace(/\(char \d+\)/, ''); return o; }
    // matrices
    if (/^\s*\[/.test(nr)) {
      const o = result({ kind: 'matrix', title: 'Matrix', input: tex(node) });
      try {
        const v = node.evaluate();
        const isM = v && v.size;
        o.results.push({ label: 'Result', tex: tex(m.parse(m.format(v, { precision: 10 }))) });
        if (isM) {
          const sz = v.size();
          if (sz.length === 2 && sz[0] === sz[1]) {
            const det = m.det(v);
            o.alts.push({ label: 'Determinant', tex: texNumber(det) });
            if (Math.abs(det) > 1e-12) o.alts.push({ label: 'Inverse', tex: tex(m.parse(m.format(m.inv(v), { precision: 8 }))) });
            o.alts.push({ label: 'Transpose', tex: tex(m.parse(m.format(m.transpose(v)))) });
            try { const ev = m.eigs(v); o.alts.push({ label: 'Eigenvalues', tex: (ev.values.toArray ? ev.values.toArray() : ev.values).map((x) => (typeof x === 'number' ? texNumber(x) : tex(m.parse(m.format(x, { precision: 8 }))))).join(',\\; ') }); } catch (e) { /* */ }
          }
        }
      } catch (e) { o.error = e.message; }
      return o;
    }
    const vars = varsOf(node);
    // units: 5 km to mi, 3 ft + 2 in
    let unitVal = null;
    try { const v = node.evaluate(); if (v && v.type === 'Unit' || (v && v.constructor && v.constructor.name === 'Unit')) unitVal = v; } catch (e) { /* */ }
    if (unitVal) {
      const o = result({ kind: 'units', title: 'Units', input: tex(node) });
      o.results.push({ label: 'Result', tex: '\\text{' + unitVal.format({ precision: 10 }).replace(/[\\{}]/g, '') + '}' });
      try { o.alts.push({ label: 'In base units', tex: '\\text{' + unitVal.toSI().format({ precision: 10 }) + '}' }); } catch (e) { /* */ }
      return o;
    }
    if (!vars.length) {
      // arithmetic: exact and decimal, one operation at a time
      const o = result({ kind: 'arithmetic', title: 'Calculate', input: tex(node) });
      let exactS = null;
      try { exactS = N()(str(node)).toString(); } catch (e) { exactS = null; }
      let dec = NaN, cval = null;
      try { const v = node.evaluate(); if (typeof v === 'number') dec = v; else if (v && v.re != null) { cval = v; dec = Math.abs(v.im) < 1e-14 ? v.re : NaN; } else if (v && typeof v === 'object' && 'n' in v) dec = fnum(v); else if (v != null) dec = Number(v); } catch (e) { o.error = e.message; return o; }
      const ms = msSimplifySteps(str(node));
      const own = arithmeticSteps(node);
      o.steps = ms && (/\d\s*\/\s*\d/.test(str(node)) || !own.length) ? ms : own.length ? own : ms || [];
      if (cval && Math.abs(cval.im) >= 1e-14) {
        o.results.push({ label: 'Result', tex: tex(m.parse(m.format(cval, { precision: 12 }))) });
        o.alts.push({ label: 'Polar form', tex: texNumber(cval.abs()) + '\\, e^{' + texNumber(cval.arg()) + 'i}' });
        return o;
      }
      const exactTex = exactS && !/^-?[\d.]+$/.test(exactS) && exactS.length < 80 ? nTex(exactS) : null;
      if (exactTex && !/\./.test(exactS) && !isInt(dec)) o.results.push({ label: 'Exact', tex: exactTex, approx: fmtNum(dec, 12) });
      else {
        const ef = exactForm(dec);
        if (ef && /frac|sqrt|pi/.test(ef.tex)) o.results.push({ label: 'Exact', tex: ef.tex, approx: fmtNum(dec, 12) });
        else o.results.push({ label: 'Result', tex: texNumber(dec) });
      }
      if (isInt(dec) && Math.abs(dec) > 1 && Math.abs(dec) < 1e12) {
        const pf = primeFactors(Math.abs(Math.round(dec)));
        if (pf.out.length > 1) { const g = {}; pf.out.forEach((p) => { g[p] = (g[p] || 0) + 1; }); o.alts.push({ label: 'Prime factors', tex: Object.entries(g).map(([p, e]) => p + (e > 1 ? '^{' + e + '}' : '')).join('\\cdot') }); }
      }
      if (Number.isFinite(dec) && !isInt(dec)) { const f = frac(dec); if (f && Number(f.d) < 10000 && Math.abs(fnum(f) - dec) < 1e-12 && Number(f.n) > Number(f.d)) o.alts.push({ label: 'Mixed number', tex: (Number(f.s) < 0 ? '-' : '') + Math.floor(Number(f.n) / Number(f.d)) + '\\tfrac{' + (Number(f.n) % Number(f.d)) + '}{' + Number(f.d) + '}' }); }
      return o;
    }
    // an expression in a variable: simplify (steps), and what else there is to know about it
    const x = opts.v && vars.includes(opts.v) ? opts.v : mainVar(vars);
    const o = result({ kind: 'expression', title: 'Simplify', input: tex(node), v: x });
    const ms = msSimplifySteps(str(node));
    let simp;
    try { simp = m.simplify(node); } catch (e) { simp = node; }
    const samples = [0.37, 1.91, -2.3, 3.7, -0.61].map((t) => evalAt(node, Object.fromEntries(vars.map((v, i) => [v, t + i * 0.13]))));
    const constant = samples.every((v) => Number.isFinite(v) && Math.abs(v - samples[0]) < 1e-9 * Math.max(1, Math.abs(samples[0])));
    if (constant) {
      const ef = exactForm(samples[0]);
      o.steps.push({ text: 'It has the same value for every ' + x + ' (an identity)', tex: tex(node) + ' = ' + (ef ? ef.tex : texNumber(samples[0])) });
      o.results.push({ label: 'Simplified', tex: ef ? ef.tex : texNumber(samples[0]) });
      return o;
    }
    if (ms && ms.length) { o.steps = ms; o.results.push({ label: 'Simplified', tex: ms[ms.length - 1].tex }); }
    else o.results.push({ label: 'Simplified', tex: tex(simp) });
    try { const f = N()('factor(' + str(node) + ')').toString(); if (f && f.length < 200) o.alts.push({ label: 'Factored', tex: nTex(f) }); } catch (e) { /* */ }
    try { const e = N()('expand(' + str(node) + ')').toString(); if (e && e.length < 200) o.alts.push({ label: 'Expanded', tex: nTex(e) }); } catch (e) { /* */ }
    if (vars.length === 1) {
      try { o.alts.push({ label: 'Derivative', tex: tex(m.simplify(m.derivative(node, x))), ask: 'derivative of ' + raw }); } catch (e) { /* */ }
      try { const F = N()('integrate(' + str(node) + ', ' + x + ')').toString(); if (!/integrate/.test(F) && F.length < 200) o.alts.push({ label: 'Integral', tex: nTex(F) + ' + C', ask: 'integrate ' + raw }); } catch (e) { /* */ }
      const f = (v) => evalAt(node, { [x]: v });
      const roots = numericRoots(f, -50, 50, 8000).slice(0, 8);
      if (roots.length) o.alts.push({ label: 'Roots (where it is 0)', tex: roots.map((r) => xTex(x) + ' = ' + exactTexOf(r)).join(',\\; '), ask: raw + ' = 0' });
      if (x === 'x') o.plot = { exprs: ['y = ' + nr] };
      else o.plot = { exprs: ['y = ' + nr.replace(new RegExp('\\b' + x + '\\b', 'g'), 'x')] };
    }
    return o;
  }

  G.MathEngine = { solve, norm, tex, fmtNum, texNumber, exactForm, splitTop, comparatorOf, varsOf, matchParen, numericRoots, polyCoeffs };
})(typeof window !== 'undefined' ? window : globalThis);
