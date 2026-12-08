// Pi Notes Design: a Canva-like page built on the slides engine (slides.js, slides-ui.js, slides-render.js).
// Pages are slides; on a design every page plays like a short film: each effect has a start and a length on
// the page's timeline (anims[].start/dur), effects can loop, and the whole design downloads as a video or a GIF.
// This file runs after slides.js: it replaces some of the slides page's functions (by assigning to them) and
// adds the rail of elements, templates, the timeline and the player.

// ---- the look of a fresh design ---------------------------------------------------------------------
THEMES.studio = { name: 'Studio', bg: { t: 'solid', c: '#ffffff' }, text: '#1d1d1f', title: '#1d1d1f', light: '#f1f3f5', dark: '#1d1d1f',
  a: ['#7048e8', '#f03e3e', '#fab005', '#12b886', '#1c7ed6', '#e64980'], hf: 'Avenir Next', bf: 'Avenir Next' };
const DESIGN_SIZES = [
  ['Social media', [['igPost', 'Instagram post', 1080, 1080], ['igPortrait', 'Instagram portrait', 1080, 1350], ['story', 'Story or reel', 1080, 1920], ['fbPost', 'Facebook post', 1200, 630],
    ['xPost', 'X post', 1600, 900], ['liPost', 'LinkedIn post', 1200, 627], ['pin', 'Pinterest pin', 1000, 1500], ['ytThumb', 'YouTube thumbnail', 1280, 720], ['ytBanner', 'YouTube banner', 2560, 1440], ['fbCover', 'Facebook cover', 1640, 624]]],
  ['Video', [['video', 'Video (1080p)', 1920, 1080], ['video720', 'Video (720p)', 1280, 720], ['videoV', 'Vertical video', 1080, 1920], ['videoSq', 'Square video', 1080, 1080]]],
  ['Print', [['a4', 'A4 portrait', 794, 1123], ['a4l', 'A4 landscape', 1123, 794], ['a3', 'Poster (A3)', 1123, 1587], ['letter', 'US Letter', 816, 1056], ['a5', 'Flyer (A5)', 559, 794],
    ['card', 'Business card', 1050, 600], ['postcard', 'Postcard', 1800, 1200], ['invite', 'Invitation', 1500, 2100], ['cert', 'Certificate', 1123, 794]]],
  ['Other', [['pres', 'Presentation (16:9)', 1920, 1080], ['pres43', 'Presentation (4:3)', 1024, 768], ['logo', 'Logo', 500, 500], ['banner', 'Web banner', 1200, 300], ['email', 'Email header', 1200, 400],
    ['info', 'Infographic', 800, 2000], ['desktop', 'Desktop wallpaper', 1920, 1080], ['phone', 'Phone wallpaper', 1080, 2340]]],
];
const sizeName = (W, H) => { for (const [, list] of DESIGN_SIZES) for (const [, n, w, h] of list) if (w === W && h === H) return n; return Math.round(W) + ' × ' + Math.round(H) + ' px'; };
const PALETTES = [
  ['Grape', ['#7048e8', '#e64980', '#fab005', '#12b886', '#1d1d1f', '#ffffff']], ['Sunset', ['#ff7e5f', '#feb47b', '#7a1f5c', '#2b1a12', '#fff1e6', '#ffd166']],
  ['Ocean', ['#0f4c81', '#11998e', '#8ecae6', '#ffd166', '#f2fbff', '#023047']], ['Forest', ['#2d6a4f', '#95a849', '#d4a373', '#f3f1e7', '#1f3a22', '#b5651d']],
  ['Candy', ['#ff99c8', '#fcf6bd', '#d0f4de', '#a9def9', '#e4c1f9', '#3a2630']], ['Neon', ['#ff00a0', '#00f0ff', '#faff00', '#7cff00', '#0b0b12', '#ffffff']],
  ['Earth', ['#606c38', '#283618', '#fefae0', '#dda15e', '#bc6c25', '#8d6e63']], ['Mono', ['#000000', '#333333', '#777777', '#bbbbbb', '#eeeeee', '#ffffff']],
  ['Retro', ['#c1440e', '#e9a23b', '#2a6f97', '#5c8001', '#f4ecd8', '#3d2c1e']], ['Berry', ['#5f0f40', '#9a031e', '#fb8b24', '#e36414', '#0f4c5c', '#fff8f0']],
];
const GRADIENTS = [
  ['#7048e8', '#e64980', 135], ['#ff7e5f', '#feb47b', 160], ['#0f4c81', '#11998e', 120], ['#1c2233', '#0d1018', 135], ['#f6d365', '#fda085', 120], ['#a1c4fd', '#c2e9fb', 180],
  ['#fbc2eb', '#a6c1ee', 135], ['#43e97b', '#38f9d7', 120], ['#fa709a', '#fee140', 135], ['#30cfd0', '#330867', 160], ['#ff0844', '#ffb199', 90], ['#0ba360', '#3cba92', 150],
  ['#4facfe', '#00f2fe', 90], ['#f093fb', '#f5576c', 135], ['#000000', '#434343', 180], ['#e0c3fc', '#8ec5fc', 135], ['#ffecd2', '#fcb69f', 180], ['#2b5876', '#4e4376', 135],
];
const SOLIDS = ['#ffffff', '#f8f9fa', '#f1f3f5', '#dee2e6', '#adb5bd', '#495057', '#212529', '#000000', '#fff5f5', '#ffe3e3', '#ff8787', '#f03e3e', '#c92a2a', '#fff0f6', '#f783ac', '#d6336c',
  '#f3f0ff', '#9775fa', '#7048e8', '#5f3dc4', '#e7f5ff', '#74c0fc', '#1c7ed6', '#1864ab', '#e6fcf5', '#63e6be', '#0ca678', '#087f5b', '#fff9db', '#ffe066', '#fab005', '#e67700',
  '#fff4e6', '#ffa94d', '#f76707', '#d9480f', '#f4ecd8', '#d4a373', '#8d6e63', '#3d2c1e'];
const STICKERS = '😀 😂 😍 🥳 😎 🤩 😇 🤔 😴 😱 🥺 😡 👍 👏 🙌 🙏 💪 👋 ✌️ 🤝 ❤️ 🧡 💛 💚 💙 💜 🖤 💖 ✨ ⭐ 🌟 💫 🔥 💥 🎉 🎊 🎈 🎁 🏆 🥇 🎯 🚀 💡 📌 📣 💬 ✅ ❌ ⚡ 🌈 ☀️ 🌙 ☁️ ❄️ 🌸 🌻 🌿 🍀 🍕 🍔 🍩 🍰 ☕ 🍹 🎵 🎸 🎮 📷 🎬 📚 ✏️ 💼 💰 💎 🛒 🏠 🌍 ✈️ 🚗 🐶 🐱 🦊 🐼 🦄 🐝 🦋'.split(' ');
const FONT_PAIRS = [
  ['Fraunces', 'Avenir Next'], ['Impact', 'Helvetica Neue'], ['Didot', 'Gill Sans'], ['Futura', 'Georgia'], ['Rockwell', 'Trebuchet MS'], ['Baskerville', 'Optima'],
  ['Snell Roundhand', 'Palatino'], ['Copperplate', 'Avenir Next'], ['Marker Felt', 'Noteworthy'], ['American Typewriter', 'Courier New'], ['Chalkboard SE', 'Comic Sans MS'], ['Papyrus', 'Times New Roman'],
];

// ---- making things for a design ----------------------------------------------------------------------
const dM = () => { const [W, H] = slideSize(); return Math.min(W, H); };
// a text box: x, y, w, h in parts of the page; s in parts of the page's short side
function dText(text, x, y, w, h, td, extra) {
  const [W, H] = slideSize(), M = Math.min(W, H);
  const t = Object.assign({}, td || {});
  t.s = Math.max(6, Math.round((t.s || 0.05) * M * 10) / 10);
  return Object.assign({ type: 'shape', shape: 'rect', tb: true, x: round2(x * W), y: round2(y * H), w: round2(w * W), h: round2(h * H), text: [{ insert: text + '\n' }], td: t, va: 'middle', fit: 'shrink', fill: { t: 'none' }, line: { none: true } }, extra || {});
}
function dShape(shape, x, y, w, h, fill, extra) {
  const [W, H] = slideSize();
  return Object.assign({ type: 'shape', shape, x: round2(x * W), y: round2(y * H), w: round2(w * W), h: round2(h * H), text: [], va: 'middle', fill: typeof fill === 'string' ? { t: 'solid', c: fill } : fill || { t: 'solid', c: '@a1' }, line: { none: true } }, extra || {});
}
const dGrad = (c1, c2, a, kind) => ({ t: 'grad', c1, c2, a: a == null ? 135 : a, kind });

// ---- built-in templates: (page size) -> { bg, objs, preset (page animation), anims (more) } ------------------
const TEMPLATES = [
  ['launch', 'Bold launch', () => ({ bg: dGrad('#5f3dc4', '#e64980', 135), preset: 'rise', objs: [
    dShape('ellipse', 0.62, -0.18, 0.6, 0.6, { t: 'solid', c: '#ffffff', op: 0.08 }), dShape('ellipse', -0.2, 0.7, 0.5, 0.5, { t: 'solid', c: '#ffffff', op: 0.06 }),
    dText('NEW', 0.08, 0.18, 0.84, 0.1, { s: 0.05, b: true, c: '#ffe066', al: 'left', f: 'Avenir Next' }),
    dText('Launch Day', 0.08, 0.28, 0.84, 0.22, { s: 0.15, b: true, c: '#ffffff', al: 'left', f: 'Avenir Next', lh: 1 }),
    dText('Something big is here. Be the first to try it.', 0.08, 0.52, 0.7, 0.12, { s: 0.04, c: '#f3f0ff', al: 'left' }),
    dShape('roundRect', 0.08, 0.72, 0.36, 0.1, '#ffffff', { rad: 0.5, text: [{ insert: 'Shop now →\n' }], td: { s: Math.round(dM() * 0.04), b: true, c: '#5f3dc4', al: 'center' } })] })],
  ['quote', 'Quote', () => ({ bg: { t: 'solid', c: '#f4ecd8' }, preset: 'ascend', objs: [
    dText('“', 0.06, 0.04, 0.3, 0.3, { s: 0.32, c: '#c1440e', f: 'Fraunces', b: true, al: 'left' }),
    dText('Creativity is intelligence having fun.', 0.1, 0.28, 0.8, 0.36, { s: 0.085, f: 'Fraunces', i: true, c: '#3d2c1e', al: 'left', lh: 1.15 }),
    dShape('rect', 0.1, 0.7, 0.08, 0.008, '#c1440e'),
    dText('Albert Einstein', 0.1, 0.73, 0.8, 0.08, { s: 0.04, c: '#3d2c1e', al: 'left', b: true })] })],
  ['stat', 'Big number', () => ({ bg: { t: 'solid', c: '#0b1424' }, preset: 'pop', objs: [
    dText('87%', 0.08, 0.12, 0.84, 0.36, { s: 0.26, b: true, c: '#fca311', al: 'center', f: 'Futura' }),
    dText('of people remember a story better than a list of facts', 0.12, 0.5, 0.76, 0.16, { s: 0.045, c: '#e5e9f0', al: 'center' }),
    { type: 'chart', x: round2(slideSize()[0] * 0.38), y: round2(slideSize()[1] * 0.7), w: round2(dM() * 0.24), h: round2(dM() * 0.24), chart: { kind: 'progress', labels: [''], series: [{ name: 'Share', values: [87], c: '#fca311' }], max: 100, legend: 'none', tc: '#e5e9f0' } }] })],
  ['sale', 'Big sale', () => ({ bg: { t: 'solid', c: '#ffe066' }, preset: 'stomp', objs: [
    dText('SUMMER', 0.06, 0.08, 0.88, 0.12, { s: 0.09, b: true, c: '#212529', al: 'center', f: 'Impact' }),
    dShape('star24', 0.25, 0.24, 0.5, 0.5, '#f03e3e', { text: [{ insert: '50%\nOFF\n' }], td: { s: Math.round(dM() * 0.1), b: true, c: '#ffffff', al: 'center', f: 'Impact', lh: 0.95 } }),
    dText('This weekend only · in store and online', 0.08, 0.8, 0.84, 0.08, { s: 0.04, c: '#212529', al: 'center', b: true })], loops: [[2, 'pulse']] })],
  ['event', 'Event poster', () => ({ bg: dGrad('#1c2233', '#3a0ca3', 160), preset: 'drift', objs: [
    dShape('ellipse', 0.55, 0.05, 0.5, 0.5, dGrad('#f72585', '#7209b7', 135), { op: 0.85 }), dShape('ellipse', -0.1, 0.62, 0.36, 0.36, dGrad('#4cc9f0', '#4361ee', 135), { op: 0.8 }),
    dText('LIVE MUSIC', 0.08, 0.36, 0.84, 0.06, { s: 0.045, c: '#4cc9f0', b: true, al: 'left' }),
    dText('Night Sounds Festival', 0.08, 0.42, 0.84, 0.24, { s: 0.11, b: true, c: '#ffffff', al: 'left', lh: 1 }),
    dText('Saturday 14 June · 7 pm\nCity Park Stage', 0.08, 0.68, 0.84, 0.14, { s: 0.04, c: '#e0e0ff', al: 'left' })], loops: [[0, 'float'], [1, 'float']] })],
  ['neon', 'Neon sign', () => ({ bg: { t: 'solid', c: '#0b0b12' }, preset: 'neon', objs: [
    dText('OPEN', 0.1, 0.22, 0.8, 0.3, { s: 0.22, b: true, c: '#ff00a0', al: 'center', f: 'Futura' }, { tfx: { k: 'neon', amt: 1.2 } }),
    dText('late night coffee', 0.1, 0.55, 0.8, 0.14, { s: 0.08, c: '#00f0ff', al: 'center', f: 'Snell Roundhand' }, { tfx: { k: 'neon' } })], loops: [[0, 'flicker']] })],
  ['minimal', 'Minimal', () => ({ bg: { t: 'solid', c: '#ffffff' }, preset: 'fade', objs: [
    dShape('rect', 0.1, 0.42, 0.06, 0.006, '#212529'),
    dText('Less, but better.', 0.1, 0.2, 0.8, 0.2, { s: 0.09, c: '#212529', al: 'left', f: 'Didot' }),
    dText('A short line that says what this is about.', 0.1, 0.46, 0.7, 0.12, { s: 0.035, c: '#868e96', al: 'left' })] })],
  ['report', 'Chart report', () => {
    const [W, H] = slideSize();
    return { bg: { t: 'solid', c: '#f8f9fa' }, preset: 'rise', objs: [
      dText('Sales are growing', 0.06, 0.05, 0.88, 0.12, { s: 0.07, b: true, c: '#212529', al: 'left' }),
      dText('Up 41% on last year, led by the North', 0.06, 0.16, 0.88, 0.07, { s: 0.035, c: '#495057', al: 'left' }),
      { type: 'chart', x: round2(W * 0.06), y: round2(H * 0.27), w: round2(W * 0.88), h: round2(H * 0.66), chart: { kind: 'column', labels: ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun'], series: [{ name: 'This year', values: [42, 55, 61, 74, 82, 96] }, { name: 'Last year', values: [35, 41, 52, 50, 61, 68] }], rounded: true, values: true, palette: 'vivid', fs: Math.round(Math.min(W, H) * 0.022), legend: 'top' } }] };
  }],
  ['dash', 'Dashboard', () => {
    const [W, H] = slideSize();
    const card = (x, kind, val, label, c) => [dShape('roundRect', x, 0.25, 0.28, 0.6, '#ffffff', { rad: 0.08, shadow: { b: 18, x: 0, y: 6, a: 0.12 } }),
      { type: 'chart', x: round2(W * (x + 0.02)), y: round2(H * 0.29), w: round2(W * 0.24), h: round2(H * 0.4), chart: Object.assign({ kind, labels: [label], series: [{ name: label, values: [val], c }], max: kind === 'gauge' ? 1000 : 100, legend: 'none', fs: Math.round(Math.min(W, H) * 0.025) }, kind === 'doughnut' ? { labels: ['Yes', 'No'], series: [{ name: label, values: [val, 100 - val], colors: [c, '#e9ecef'] }], values: false, center: val + '%' } : {}) },
      dText(label, x, 0.72, 0.28, 0.08, { s: 0.035, b: true, c: '#495057', al: 'center' })];
    return { bg: { t: 'solid', c: '#f1f3f5' }, preset: 'pop', objs: [dText('This month', 0.06, 0.05, 0.88, 0.14, { s: 0.07, b: true, c: '#212529', al: 'left' }),
      ...card(0.05, 'progress', 72, 'Goal reached', '#7048e8'), ...card(0.36, 'doughnut', 64, 'Happy customers', '#12b886'), ...card(0.67, 'gauge', 640, 'Orders', '#f76707')] };
  }],
  ['thanks', 'Thank you', () => ({ bg: dGrad('#fbc2eb', '#a6c1ee', 135), preset: 'breathe', objs: [
    dText('Thank you', 0.08, 0.28, 0.84, 0.3, { s: 0.16, c: '#5f0f40', al: 'center', f: 'Snell Roundhand' }),
    dText('for being part of this', 0.1, 0.58, 0.8, 0.1, { s: 0.045, c: '#5f0f40', al: 'center' }),
    dShape('heart', 0.44, 0.72, 0.12, 0.12, '#e64980')], loops: [[2, 'heartbeat']] })],
  ['soon', 'Coming soon', () => ({ bg: { t: 'solid', c: '#111111' }, preset: 'typewriter', objs: [
    dText('Coming soon', 0.08, 0.32, 0.84, 0.2, { s: 0.13, b: true, c: '#ffffff', al: 'center', f: 'Courier New' }),
    dText('12 · 06', 0.1, 0.56, 0.8, 0.1, { s: 0.06, c: '#fab005', al: 'center', f: 'Courier New' })] })],
  ['photo', 'Photo and name', () => ({ bg: dGrad('#43e97b', '#38f9d7', 120), preset: 'pop', objs: [
    dShape('ellipse', 0.3, 0.1, 0.4, 0.4 * slideSize()[0] / slideSize()[1], '#ffffff', { op: 0.9, ph: 'pic', text: [{ insert: 'Your photo\n' }], td: { s: Math.round(dM() * 0.035), c: '#087f5b', al: 'center' } }),
    dText('Alex Morgan', 0.08, 0.6, 0.84, 0.12, { s: 0.08, b: true, c: '#0b3d2e', al: 'center' }),
    dText('Designer · Pi Notes', 0.1, 0.72, 0.8, 0.08, { s: 0.04, c: '#0b3d2e', al: 'center' })] })],
  ['list', 'Top 3', () => ({ bg: { t: 'solid', c: '#fff4e6' }, preset: 'words', objs: [
    dText('3 things to try today', 0.08, 0.06, 0.84, 0.16, { s: 0.075, b: true, c: '#d9480f', al: 'left' }),
    ...[0, 1, 2].map((i) => dShape('ellipse', 0.08, 0.28 + i * 0.22, 0.1 * slideSize()[1] / slideSize()[0], 0.1, '#f76707', { text: [{ insert: (i + 1) + '\n' }], td: { s: Math.round(dM() * 0.05), b: true, c: '#ffffff', al: 'center' } })),
    ...['Go outside for ten minutes', 'Write one line in a journal', 'Call a friend'].map((t, i) => dText(t, 0.24, 0.28 + i * 0.22, 0.68, 0.1, { s: 0.05, c: '#3d2c1e', al: 'left' }))] })],
  ['waves', 'Gradient waves', () => ({ bg: { t: 'solid', c: '#e7f5ff' }, preset: 'pan', objs: [
    dShape('wave', -0.1, 0.62, 1.2, 0.3, dGrad('#4facfe', '#00f2fe', 90), { op: 0.7 }), dShape('wave', -0.1, 0.74, 1.2, 0.3, dGrad('#1c7ed6', '#4facfe', 90), { flipH: true }),
    dText('Ride the wave', 0.08, 0.2, 0.84, 0.18, { s: 0.11, b: true, c: '#1864ab', al: 'center' }),
    dText('A fresh start for the summer', 0.1, 0.4, 0.8, 0.08, { s: 0.045, c: '#1c7ed6', al: 'center' })] })],
  ['glitch', 'Glitch title', () => ({ bg: { t: 'solid', c: '#0d0d0d' }, preset: 'blur', objs: [
    dText('GAME OVER', 0.06, 0.3, 0.88, 0.24, { s: 0.15, b: true, c: '#ffffff', al: 'center', f: 'Impact' }, { tfx: { k: 'glitch', amt: 1.5 } }),
    dText('press start to play again', 0.1, 0.58, 0.8, 0.08, { s: 0.04, c: '#7cff00', al: 'center', f: 'Courier New' })], loops: [[0, 'shake'], [1, 'blink']] })],
  ['menu', 'Café menu', () => ({ bg: { t: 'solid', c: '#283618' }, preset: 'ascend', objs: [
    dText('Menu', 0.1, 0.05, 0.8, 0.14, { s: 0.1, c: '#fefae0', al: 'center', f: 'Snell Roundhand' }),
    dShape('rect', 0.35, 0.2, 0.3, 0.004, '#dda15e'),
    dText('Flat white  3.20\nCappuccino  3.40\nIced latte  3.80\nMatcha  4.00\nCroissant  2.60', 0.15, 0.25, 0.7, 0.6, { s: 0.05, c: '#fefae0', al: 'center', lh: 1.6, f: 'Palatino' })] })],
];
function templatePlain(key) {
  const T = TEMPLATES.find((t) => t[0] === key);
  if (!T) return null;
  const r = T[2]();
  const objs = r.objs.map((o, i) => Object.assign({ id: uid(), z: i + 1 }, o));
  let anims = r.preset ? pagePreset(r.preset, objs, { stagger: 0.18 }) : [];
  for (const [i, fx] of r.loops || []) if (objs[i]) anims.push({ obj: objs[i].id, kind: 'loop', fx, start: 1, dur: fx === 'float' ? 3 : 1.2 });
  anims = anims.map((a) => Object.assign({ id: uid() }, a));
  return { bg: r.bg, objs, anims, noDecor: true };
}
function templateCanvas(key, width) {
  const p = templatePlain(key);
  const [W, H] = slideSize();
  return slideCanvas({ bg: p.bg, objs: p.objs, noDecor: true }, { th: theme(), W, H, img: imgFor, count: 1 }, width);
}
// put a template on the page (an empty page takes it; otherwise it becomes a new page after this one)
function useTemplate(key) {
  if (!canEdit()) return;
  const p = templatePlain(key);
  if (!p) return;
  const v = slideView(curId);
  if (v && !v.objs.length) {
    change(() => {
      const s = slideY(curId);
      s.set('bg', p.bg); s.set('noDecor', true);
      const om = s.get('objs');
      for (const o of p.objs) om.set(o.id, makeObj(o));
      const an = s.get('anims');
      if (an.length) an.delete(0, an.length);
      an.push(p.anims);
    });
    select([]);
  } else {
    const id = uid();
    change(() => slidesMap.set(id, makeSlide(Object.assign({ pos: posAfter(order().indexOf(curId)) }, p))));
    orderCache = null;
    goSlide(id);
  }
  tlTime(null);
  toast('Template added · press ▶ on the timeline to see it move');
}

// ---- the first page of a new design, new pages ------------------------------------------------------
firstContent = function () {
  if (!canEdit() || slidesMap.size || meta.get('init')) { afterLoad(); return; }
  change(() => {
    meta.set('init', doc.clientID);
    if (!meta.get('theme')) meta.set('theme', 'studio');
    if (!meta.get('size')) meta.set('size', [1080, 1080]);
    slidesMap.set(uid(), makeSlide({ layout: 'blank', pos: 1, objs: [], noDecor: true, bg: { t: 'solid', c: '#ffffff' } }));
  });
  undoMgr.clear();
  orderCache = null;
  afterLoad();
};
newSlide = function (layout, afterIndex) {
  if (!canEdit()) return null;
  const ids = order();
  const at = afterIndex != null ? afterIndex : ids.indexOf(curId);
  const id = uid();
  const v = slideView(curId);
  change(() => slidesMap.set(id, makeSlide({ layout: 'blank', pos: posAfter(at), objs: [], noDecor: true, bg: v && v.bg && v.bg.t !== 'img' ? v.bg : { t: 'solid', c: '#ffffff' } })));
  orderCache = null;
  goSlide(id);
  return id;
};
nextLayout = function () { return 'blank'; };
presTitle = function () { return String(meta.get('title') || 'Untitled design'); };
titleChanged = function () {
  const t = presTitle();
  const ti = $('titleInput');
  if (ti && document.activeElement !== ti) ti.value = t;
  document.title = t + ' · Design';
  const [W, H] = slideSize();
  const st = $('sizeTag');
  if (st) st.textContent = sizeName(W, H);
};
newPresentation = async function () { newDesignDialog(); };
startShow = function (id) { playDesign(Math.max(0, order().indexOf(id || order()[0]))); };

// ---- pictures cut to the frame they are dropped in ------------------------------------------------------
{
  const base = insertPictures;
  insertPictures = async function (files, placeholderId, asBackground) {
    const ph = placeholderId ? objOf(placeholderId) : null;
    const shape = ph && ph.type === 'shape' && ph.shape && ph.shape !== 'rect' ? ph.shape : null;
    const anims = ph ? (slideView(curId).anims || []).filter((a) => a.obj === ph.id) : [];
    await base(files, placeholderId, asBackground);
    if (ph && objY(ph.id) && objY(ph.id).get('type') === 'image') {
      change(() => { const m = objY(ph.id); if (shape) m.set('mask', shape); if (ph.rad) m.set('rad', ph.rad); });
      void anims;
    }
  };
}

// ---- the menus ----------------------------------------------------------------------------------------------
{
  const baseDefs = menuDefs;
  menuDefs = function () {
    const d = baseDefs();
    const ed = canEdit(), own = isOwner();
    const io = typeof slidesIO !== 'undefined' ? slidesIO : null;
    const file = d.File;
    d.File = () => [
      ['New design…', () => newDesignDialog(), '', !canCreateHere()],
      [isPresOwner() ? 'Make a copy' : 'Save a copy as mine', () => copyPresentation(), '', !canCreateHere()],
      ['Rename…', () => renamePresentation(), '', !ed],
      '-',
      ['Share…', () => shareDialog(), '', !isPresOwner()],
      ['Version history…', () => versionsDialog(), '', !isPresOwner()],
      ['Keep a version now', () => keepVersion(), '', !isPresOwner()],
      '-',
      { sub: 'Import', disabled: !ed, items: () => [
        ['Pictures…', () => pickPictures()],
        ['Pictures, each a new page…', () => pickFiles('image/*', true).then((f) => f && picturesAsSlides(f))],
        ['PowerPoint (.pptx) as pages…', () => io && io.importPptx(), '', !io],
        ['PDF, each page a page…', () => io && io.importPdf(), '', !io],
      ] },
      { sub: 'Download', items: () => downloadItems() },
      '-',
      ['Resize…', () => resizeDialog(), '', !ed],
      '-',
      ['Pi Notes library', () => backToLibrary(), '', !own],
      ['Delete this design…', () => deletePresentation(), '', !isPresOwner(), null, 'danger'],
    ];
    void file;
    const view = d.View;
    d.View = () => [
      ['Timeline', () => { prefs.dTl = prefs.dTl === false; savePrefs(); applyDesignPanes(); }, '', false, prefs.dTl !== false],
      ['Pages', () => { prefs.dPages = prefs.dPages === false; savePrefs(); applyDesignPanes(); }, '', false, prefs.dPages !== false],
      ['Side drawer', () => openDrawer(prefs.drawer ? null : 'templates'), '', false, !!prefs.drawer],
      ['Format panel', () => togglePanel(), '', false, prefs.panel],
      '-',
    ].concat(view().filter((it) => !Array.isArray(it) || !/Slide list|Side panel|Speaker notes/.test(it[0])));
    d.Insert = () => [
      ['Page', () => newSlide('blank'), K('Mod+M'), !ed],
      ['Duplicate page', () => duplicateSlides(), K('Shift+Mod+D'), !ed],
      { sub: 'Page from a template', disabled: !ed, items: () => TEMPLATES.map(([k, n]) => [n, () => useTemplate(k)]) },
      '-',
      { sub: 'Text', disabled: !ed, items: () => TEXT_KINDS.map(([k, n]) => [n, () => addText(k)]) },
      ['Text box (draw it)', () => setTool('text'), 'T', !ed],
      ['Picture…', () => pickPictures(), '', !ed],
      ['Picture as the background…', () => pickFiles('image/*').then((f) => f && insertPictures(f, null, true)), '', !ed],
      { sub: 'Shape', disabled: !ed, items: () => SHAPE_GROUPS.map(([g, list]) => ({ sub: g, items: () => list.map((k) => [shapeName(k), () => addShape(k)]) })) },
      { sub: 'Line or arrow', disabled: !ed, items: () => LINE_KINDS.map(([k, n]) => [n, () => setTool(k)]) },
      { sub: 'Frame for a picture', disabled: !ed, items: () => FRAMES.map(([k, n]) => [n, () => addFrame(k)]) },
      { sub: 'Sticker', disabled: !ed, items: () => [{ node: stickerGrid(true) }] },
      { sub: 'Chart', disabled: !ed, items: () => CHART_KINDS.map(([k, n]) => [n, () => insertChart(k)]) },
      ['Table…', () => insertTableDialog(null), '', !ed],
      ['Pen drawing', () => setTool('pen'), 'P', !ed],
      '-',
      { sub: 'Symbol', disabled: !ed, items: () => symbolItems() },
      ['Date', () => insertTextAtCaret(new Date().toLocaleDateString()), '', !ed],
    ];
    d.Page = () => {
      const v = slideView(curId);
      return [
        ['New page', () => newSlide('blank'), K('Mod+M'), !ed],
        ['Duplicate', () => duplicateSlides(), K('Shift+Mod+D'), !ed],
        ['Delete', () => deleteSlides(), '', !ed || order().length < 2],
        '-',
        ['Background…', () => openDrawer('background'), '', !ed],
        ['Page length…', () => pageLengthDialog(), '', !ed],
        { sub: 'Animate the page', disabled: !ed, items: () => PAGE_PRESETS.map(([k, n]) => [n, () => applyPreset(k)]) },
        { sub: 'Transition to this page', disabled: !ed, items: () => TRANSITIONS.map(([k, n]) => [n, () => setTransition({ k }), '', false, ((v && v.tr && v.tr.k) || 'none') === k]).concat(['-', ['Use on every page', () => transitionToAll()]]) },
        ['Clear the page’s animations', () => clearAnims(curId), '', !ed || !(v && v.anims.length)],
        '-',
        ['Move left', () => moveSlides(-1), '', !ed], ['Move right', () => moveSlides(1), '', !ed],
        '-',
        { sub: 'Colours for charts and new shapes', disabled: !ed, items: () => PALETTES.map(([n, cs]) => [n, () => setPalette(cs)]) },
      ];
    };
    d.Animate = () => {
      const objs = selected();
      return [
        ['▶ Play this page', () => tlPlay(), 'Space'],
        ['▶ Play the design', () => playDesign(0), 'F5'],
        ['▶ Play from this page', () => playDesign(order().indexOf(curId))],
        '-',
        { sub: 'Animate the page', disabled: !ed, items: () => PAGE_PRESETS.map(([k, n]) => [n, () => applyPreset(k)]) },
        { sub: 'Bring in the chosen', disabled: !ed || !objs.length, items: () => EFFECTS.in.map(([k, n]) => [n, () => addEffect('in', k)]) },
        { sub: 'Make the chosen stand out', disabled: !ed || !objs.length, items: () => EFFECTS.em.map(([k, n]) => [n, () => addEffect('em', k)]) },
        { sub: 'Take the chosen away', disabled: !ed || !objs.length, items: () => EFFECTS.out.map(([k, n]) => [n, () => addEffect('out', k)]) },
        { sub: 'Loop the chosen', disabled: !ed || !objs.length, items: () => EFFECTS.loop.map(([k, n]) => [n, () => addEffect('loop', k)]) },
        '-',
        ['Animation panel', () => showPanel('animate')],
        ['Clear the chosen’s animations', () => clearAnims(curId, objs.map((o) => o.id)), '', !ed || !objs.length],
        ['Clear the page’s animations', () => clearAnims(curId), '', !ed],
        ['Clear every page’s animations', () => order().forEach((id) => clearAnims(id)), '', !ed],
        '-',
        ['Loop when playing', () => { prefs.dLoop = !prefs.dLoop; savePrefs(); }, '', false, !!prefs.dLoop],
      ];
    };
    d.Help = () => [
      ['Keyboard shortcuts', () => shortcutsDialog(), '?'],
      ['About sharing', () => aboutSharing()],
      ['About Design', () => modal({ title: 'Design', body: [el('p', { text: 'Make posts, posters, stories and short videos. Every page has a timeline: things come in, stand out, loop and leave when you say. Play it, share the link so others can work on it with you at the same time, or download it as a video, a GIF, pictures or a PDF.' }), el('p', { class: 'hint', text: 'Video and GIF making use gifenc and mp4-muxer (MIT licence).' })], buttons: [['OK', null, 'primary']] })],
    ];
    return d;
  };
  buildMenubar = function () {
    const bar = $('menubar');
    bar.replaceChildren();
    for (const name of ['File', 'Edit', 'View', 'Insert', 'Format', 'Page', 'Arrange', 'Animate', 'Help']) {
      const b = button(name, () => { if (menuOpen && menuOpen.anchor === b) { closeMenu(); return; } openMenu(b, menuDefs()[name]()); });
      b.addEventListener('pointerenter', () => { if (menuOpen && menuOpen.anchor && menuOpen.anchor.parentNode === bar && menuOpen.anchor !== b) openMenu(b, menuDefs()[name]()); });
      b.addEventListener('pointerdown', (e) => { if (editing) e.preventDefault(); });
      bar.append(b);
    }
  };
}

// ---- adding things --------------------------------------------------------------------------------------------
const TEXT_KINDS = [['heading', 'Heading'], ['sub', 'Subheading'], ['body', 'Body text'], ['small', 'Small print'], ['quote', 'Quote'], ['list', 'List']];
function addText(kind, extra) {
  if (!canEdit()) return null;
  const [W, H] = slideSize(), M = Math.min(W, H);
  const k = { heading: [0.1, true, '@head'], sub: [0.06, true, '@head'], body: [0.04, false, '@body'], small: [0.028, false, '@body'], quote: [0.06, false, 'Fraunces'], list: [0.04, false, '@body'] }[kind] || [0.04, false, '@body'];
  const s = Math.round(M * k[0]);
  const text = { heading: 'Add a heading', sub: 'Add a subheading', body: 'Add a little bit of body text', small: 'Small print', quote: '“A quote worth sharing”', list: 'First thing\nSecond thing\nThird thing' }[kind] || 'Text';
  const lines = text.split('\n');
  const delta = kind === 'list' ? lines.flatMap((l) => [{ insert: l }, { insert: '\n', attributes: { list: 'bullet' } }]) : [{ insert: text + '\n' }];
  const w = Math.min(W * 0.8, Math.max(s * 6, measure(fontString({ f: fontOf(k[2]), s, b: k[1] }), lines[0]) + s));
  const h = s * 1.3 * lines.length + 8;
  const o = Object.assign({ type: 'shape', shape: 'rect', tb: true, x: round2((W - w) / 2), y: round2((H - h) / 2), w: round2(w), h: round2(h), text: delta, va: 'top', fit: 'grow',
    td: { s, b: k[1] || undefined, f: k[2], i: kind === 'quote' || undefined, al: kind === 'list' ? 'left' : 'center' } }, extra || {});
  if (!(extra && extra.td && extra.td.c) && pageIsDark()) o.td.c = '#ffffff';
  const ids = addObjects([o]);
  setTool('select');
  return ids[0];
}
// a dark page gets white text: the background's colour (or a gradient's middle)
function pageIsDark() {
  const v = slideView(curId);
  if (!v) return false;
  const th = theme();
  const f = v.bg || th.bg || {};
  let c = f.t === 'grad' || f.c1 ? mixColor(col(f.c1 || '#ffffff', th) || '#ffffff', col(f.c2 || f.c1 || '#ffffff', th) || '#ffffff', 0.5) : col(f.c || '@bg', th);
  if (!/^#[0-9a-f]{6}$/i.test(c || '')) return false;
  return luminance(c) < 0.2;
}
const fontOf = (f) => (f === '@head' ? theme().hf : f === '@body' ? theme().bf : f);
function addShape(kind) {
  if (!canEdit()) return;
  const [W, H] = slideSize(), M = Math.min(W, H);
  const o = newShape(kind, null);
  const k = (M * 0.3) / Math.max(o.w, o.h);
  o.w = round2(o.w * k); o.h = round2(o.h * k); o.x = round2((W - o.w) / 2); o.y = round2((H - o.h) / 2);
  o.line = { none: true };
  if (SHAPES[kind] && SHAPES[kind].open) o.line = { c: '@text', w: Math.max(2, M / 200) };
  if (o.td) o.td.s = Math.round(M * 0.04);
  addObjects([o]);
  setTool('select');
}
const FRAMES = [['rect', 'Square'], ['roundRect', 'Rounded'], ['ellipse', 'Circle'], ['hexagon', 'Hexagon'], ['star5', 'Star'], ['heart', 'Heart'], ['triangle', 'Triangle'], ['diamond', 'Diamond'], ['cloud', 'Cloud'], ['teardrop', 'Drop'], ['octagon', 'Octagon'], ['round2SameRect', 'Arch']];
function addFrame(kind) {
  if (!canEdit()) return;
  const [W, H] = slideSize(), M = Math.min(W, H);
  const s = M * 0.45;
  addObjects([{ type: 'shape', shape: kind, ph: 'pic', x: round2((W - s) / 2), y: round2((H - s) / 2), w: round2(s), h: round2(s), fill: { t: 'solid', c: '#dee2e6' }, line: { none: true },
    text: [{ insert: 'Double-click to add a picture\n' }], td: { s: Math.round(M * 0.025), c: '#495057', al: 'center' }, va: 'middle' }]);
  toast('A frame: double-click it (or drop a picture on it) to fill it');
}
function addSticker(ch) {
  if (!canEdit()) return;
  const [W, H] = slideSize(), M = Math.min(W, H);
  const s = Math.round(M * 0.16);
  addObjects([{ type: 'shape', shape: 'rect', tb: true, x: round2((W - s * 1.4) / 2), y: round2((H - s * 1.4) / 2), w: round2(s * 1.4), h: round2(s * 1.4), text: [{ insert: ch + '\n' }], td: { s, al: 'center' }, va: 'middle', fill: { t: 'none' }, line: { none: true } }]);
}
function stickerGrid(inMenu) {
  const g = el('div', { class: 'stickerGrid' });
  for (const s of STICKERS) g.append(button(s, () => { if (inMenu) closeMenu(); addSticker(s); }, 'sticker', { title: 'Add ' + s }));
  return g;
}
function addBlob(fill) {
  if (!canEdit()) return;
  const [W, H] = slideSize(), M = Math.min(W, H);
  const s = M * 0.5;
  addObjects([{ type: 'shape', shape: 'ellipse', x: round2((W - s) / 2), y: round2((H - s) / 2), w: round2(s), h: round2(s), fill, line: { none: true }, op: 0.85, text: [] }]);
}
// the theme's six colours, used by charts and new shapes
function setPalette(cs) {
  if (!canEdit()) return;
  change(() => meta.set('themeX', Object.assign({}, meta.get('themeX') || {}, { a: cs.slice(0, 6) })));
  viewsChangedAll();
  toast('Colours changed');
}

// ---- animations on the timeline ---------------------------------------------------------------------------------
// the page's effects (a plain copy); writing them back replaces the whole list
function pageAnims(sid) { const v = slideView(sid || curId); return v ? v.anims.map((a) => Object.assign({}, a)) : []; }
function setPageAnims(sid, list) {
  change(() => {
    const an = slideY(sid).get('anims');
    if (an.length) an.delete(0, an.length);
    an.push(list.map((a) => { const c = Object.assign({}, a); for (const k of Object.keys(c)) if (c[k] === undefined || c[k] === null) delete c[k]; return c; }));
  });
}
function applyPreset(fx, sid, opts) {
  if (!canEdit()) return;
  sid = sid || curId;
  const v = slideView(sid);
  if (!v) return;
  opts = Object.assign({ stagger: prefs.dStagger != null ? prefs.dStagger : 0.15, dur: prefs.dPresetDur || null }, opts || {});
  const keep = v.anims.filter((a) => !a.preset);
  const fresh = fx === 'none' ? [] : pagePreset(fx, v.objs, opts).map((a) => Object.assign({ id: uid() }, a));
  setPageAnims(sid, fresh.concat(keep));
  if (sid === curId) { tlTime(0); tlPlay(); }
}
function addEffect(kind, fx, objs) {
  if (!canEdit()) return;
  objs = objs || selected();
  if (!objs.length) { toast('Choose something on the page first'); return; }
  const list = pageAnims();
  const at = tl.t != null ? tl.t : 0;
  const len = pageLen(slideView(curId));
  objs.forEach((o, i) => {
    // one entrance and one exit per thing: a new one replaces the old
    if (kind === 'in' || kind === 'out' || kind === 'loop') for (let j = list.length - 1; j >= 0; j--) if (list[j].obj === o.id && list[j].kind === kind) list.splice(j, 1);
    const dur = kind === 'loop' ? (fx === 'float' || fx === 'rotate' ? 3 : 1.2) : fx === 'typewriter' ? 1.6 : kind === 'em' ? 0.8 : 0.7;
    const start = kind === 'out' ? Math.max(0, len - dur - 0.2) : kind === 'loop' ? Math.max(0, at) : Math.max(0, Math.min(len - 0.2, at + i * 0.12));
    list.push({ id: uid(), obj: o.id, kind, fx, start: Math.round(start * 100) / 100, dur, dir: /fly|pan|drift|skate/.test(fx) ? (fx === 'fly' ? 'bottom' : 'left') : undefined });
  });
  setPageAnims(curId, list);
  prefs.openAnim = list[list.length - 1].id;
  showPanel('animate');
  tlPreviewAround(kind === 'out' ? Math.max(0, len - 1.5) : at);
}
function clearAnims(sid, objIds) {
  if (!canEdit()) return;
  const list = pageAnims(sid).filter((a) => objIds && !objIds.includes(a.obj));
  setPageAnims(sid, list);
}
function updateDAnim(id, patch) {
  const list = pageAnims();
  const a = list.find((x) => x.id === id);
  if (!a) return;
  Object.assign(a, patch);
  setPageAnims(curId, list);
}
function removeDAnim(id) { setPageAnims(curId, pageAnims().filter((a) => a.id !== id)); }
// how long a page plays (seconds)
function pageLen(v) {
  if (!v) return 5;
  if (v.dur) return v.dur;
  return Math.max(5, Math.ceil((timelineLength(v.anims) + 1) * 2) / 2);
}
function pageLengthDialog() {
  const v = slideView(curId);
  ask('Page length', 'Seconds this page shows when it plays', String(pageLen(v)), { ok: 'Set' }).then((s) => {
    if (s == null) return;
    const n = parseFloat(String(s).replace(',', '.'));
    if (!(n > 0.2 && n <= 600)) { toast('Between 0.2 and 600 seconds'); return; }
    change(() => slideY(curId).set('dur', Math.round(n * 10) / 10));
  });
}

// ---- the rail on the left, and its drawer -----------------------------------------------------------------------
const RAIL = [
  ['templates', 'Templates', 'M4 4h7v9H4zM13 4h7v5h-7zM13 11h7v9h-7zM4 15h7v5H4z'],
  ['elements', 'Elements', 'M3 14h8v7H3zM17 7.5a4.5 4.5 0 1 1-9 0 4.5 4.5 0 0 1 9 0zM14 21l3.5-7 3.5 7z'],
  ['text', 'Text', 'M5 6V4h14v2M12 4v16M9 20h6'],
  ['uploads', 'Uploads', 'M12 16V4M7 9l5-5 5 5M4 16v4h16v-4'],
  ['charts', 'Charts', 'M5 20V10M10 20V4M15 20v-7M20 20v-4M3 20h18'],
  ['background', 'Background', 'M4 4h16v16H4zM4 15l5-5 4 4 3-3 4 4'],
  ['animate', 'Animate', 'M5 12a7 7 0 0 1 12-5M19 12a7 7 0 0 1-12 5M17 3v4h-4M7 21v-4h4'],
  ['layers', 'Layers', 'M12 3l9 5-9 5-9-5zM3 13l9 5 9-5'],
  ['resize', 'Resize', 'M4 9V4h5M20 15v5h-5M4 4l7 7M20 20l-7-7'],
];
function buildRail() {
  const r = $('rail');
  r.replaceChildren(...RAIL.map(([k, n, d]) => {
    const svg = document.createElementNS('http://www.w3.org/2000/svg', 'svg');
    svg.setAttribute('viewBox', '0 0 24 24'); svg.setAttribute('width', '22'); svg.setAttribute('height', '22'); svg.setAttribute('class', 'ico');
    const p = document.createElementNS('http://www.w3.org/2000/svg', 'path'); p.setAttribute('d', d); svg.append(p);
    const b = button([svg, el('span', { text: n })], () => openDrawer(prefs.drawer === k ? null : k), 'railBtn' + (prefs.drawer === k ? ' on' : ''), { 'data-k': k, title: n });
    return b;
  }));
}
function openDrawer(k) {
  prefs.drawer = k;
  savePrefs();
  buildRail();
  refreshDrawer();
  setTimeout(() => { if (fitZoom) layoutStage(); }, 0);
}
let drawerT = 0;
function refreshDrawerSoon() { clearTimeout(drawerT); drawerT = setTimeout(refreshDrawer, 150); }
function refreshDrawer() {
  const d = $('drawer');
  if (!d) return;
  d.classList.toggle('closed', !prefs.drawer);
  if (!prefs.drawer) { d.replaceChildren(); return; }
  const act = document.activeElement;
  if (act && d.contains(act) && (act.tagName === 'INPUT' || act.tagName === 'TEXTAREA') && act.type !== 'range' && act.type !== 'checkbox') return;
  const scroll = d.scrollTop;
  const name = (RAIL.find((x) => x[0] === prefs.drawer) || [])[1] || '';
  const body = el('div', { class: 'dBody' });
  try {
    ({ templates: drawTemplates, elements: drawElements, text: drawText, uploads: drawUploads, charts: drawCharts, background: drawBackgrounds, animate: drawAnimate, layers: drawLayers, resize: drawResize }[prefs.drawer] || (() => {}))(body);
  } catch (e) { body.append(el('p', { class: 'hint', text: 'Something went wrong: ' + e.message })); console.error(e); }
  d.replaceChildren(el('div', { class: 'dHead' }, el('h2', { text: name }), button('×', () => openDrawer(null), 'icon small', { title: 'Close', 'aria-label': 'Close' })), body);
  d.scrollTop = scroll;
}
const dSec = (title, ...kids) => el('div', { class: 'dSec' }, title ? el('h3', { text: title }) : null, ...kids);
const tileGrid = (cls) => el('div', { class: 'tiles ' + (cls || '') });
const noEdit = (body) => { if (canEdit()) return false; body.append(el('p', { class: 'hint', text: 'This link can only look at the design.' })); return true; };

function drawTemplates(body) {
  if (noEdit(body)) return;
  body.append(el('p', { class: 'hint', text: 'A template fills an empty page, or comes in as a new page. Each one moves: press ▶ to see.' }));
  const g = tileGrid('tpl');
  const [W, H] = slideSize();
  const tw = W >= H ? 132 : Math.round(132 * W / H);
  for (const [k, n] of TEMPLATES) {
    let c;
    try { c = templateCanvas(k, tw); } catch (e) { c = el('div'); }
    g.append(button([c, el('span', { text: n })], () => useTemplate(k), 'tile'));
  }
  body.append(dSec('', g));
  const pages = tileGrid('tpl');
  body.append(dSec('Start again', el('div', { class: 'iconRow' }, button('+ Empty page', () => newSlide('blank')), button('Duplicate this page', () => duplicateSlides()))));
  void pages;
}
function drawElements(body) {
  if (noEdit(body)) return;
  const search = el('input', { type: 'search', placeholder: 'Search shapes, stickers…', class: 'dSearch', value: prefs.dSearch || '' });
  const out = el('div');
  const draw = () => {
    const q = (search.value || '').trim().toLowerCase();
    prefs.dSearch = q;
    out.replaceChildren();
    for (const [g, list] of SHAPE_GROUPS) {
      const hits = list.filter((k) => !q || shapeName(k).toLowerCase().includes(q) || g.toLowerCase().includes(q));
      if (!hits.length) continue;
      const grid = tileGrid('shapes');
      for (const k of hits) grid.append(button(shapeIcon(k, 34, 28), () => addShape(k), 'tile', { title: shapeName(k) }));
      out.append(dSec(g, grid));
    }
    if (!q || 'lines arrows connector'.includes(q)) {
      const lg = tileGrid('shapes');
      for (const [k, n] of LINE_KINDS) lg.append(button(el('span', { class: 'lineIco', text: /double/.test(k) ? '⟷' : /arrow/.test(k) ? (/curve/.test(k) ? '⤻' : /elbow/.test(k) ? '↳' : '→') : /curve/.test(k) ? '∿' : /elbow/.test(k) ? '⌐' : '—' }), () => setTool(k), 'tile', { title: n + ': drag on the page' }));
      out.append(dSec('Lines and arrows', lg));
    }
    if (!q || 'frames pictures photo'.includes(q)) {
      const fg = tileGrid('shapes');
      for (const [k, n] of FRAMES) fg.append(button(shapeIcon(k, 34, 28), () => addFrame(k), 'tile frame', { title: n + ' frame' }));
      out.append(dSec('Frames for pictures', fg));
    }
    if (!q || 'gradients blobs'.includes(q)) {
      const bg = tileGrid('swatches');
      for (const [a, b, ang] of GRADIENTS.slice(0, 12)) bg.append(button('', () => addBlob(dGrad(a, b, ang)), 'swatch round', { style: { background: `linear-gradient(${ang}deg, ${a}, ${b})` }, title: 'A gradient blob' }));
      out.append(dSec('Gradient blobs', bg));
    }
    const st = STICKERS.filter(() => !q || 'stickers emoji'.includes(q));
    if (st.length) out.append(dSec('Stickers', stickerGrid(false)));
    if (!q || 'table'.includes(q)) out.append(dSec('Tables', el('div', { class: 'iconRow' }, button('Table…', () => insertTableDialog(null)))));
    if (!q || 'draw pen'.includes(q)) out.append(dSec('Draw', el('div', { class: 'iconRow' }, button('Pen', () => setTool('pen')), button('Highlighter', () => setTool('hl')), button('Eraser', () => setTool('eraser')))));
  };
  search.addEventListener('input', draw);
  body.append(search, out);
  draw();
}
function drawText(body) {
  if (noEdit(body)) return;
  const [W, H] = slideSize(), M = Math.min(W, H);
  body.append(button('T  Add a text box', () => addText('body'), 'primary wide'));
  const kinds = el('div', { class: 'textKinds' });
  kinds.append(button('Add a heading', () => addText('heading'), 'tk h'), button('Add a subheading', () => addText('sub'), 'tk s'), button('Add a little bit of body text', () => addText('body'), 'tk b'),
    button('Small print', () => addText('small'), 'tk x'), button('“A quote”', () => addText('quote'), 'tk q'), button('• A list', () => addText('list'), 'tk b'));
  body.append(dSec('', kinds));
  // styled text: a heading with an effect (or the effect on the chosen text)
  const g = tileGrid('fx');
  const looks = [['neon', 'Neon', '#ff00a0', '#0b0b12'], ['hollow', 'Hollow', '#212529'], ['outline', 'Outline', '#ffe066', null, { c: '#212529' }], ['splice', 'Splice', '#7048e8'], ['echo', 'Echo', '#e64980'],
    ['glitch', 'Glitch', '#ffffff', '#111111'], ['shadow', 'Shadow', '#1c7ed6'], ['lift', 'Lift', '#212529'], ['highlight', 'Background', '#212529', null, { c: '#ffe066' }], ['gradient', 'Gradient', '#7048e8', null, { c: '#7048e8', c2: '#e64980' }]];
  for (const [k, n, c, bg, more] of looks) {
    const cv = el('canvas', { width: 220, height: 90 });
    const ctx = cv.getContext('2d');
    ctx.fillStyle = bg || '#f8f9fa'; ctx.fillRect(0, 0, 220, 90);
    try { drawObject(ctx, { id: 'p', type: 'shape', shape: 'rect', tb: true, x: 0, y: 0, w: 220, h: 90, text: [{ insert: n + '\n' }], td: { s: 34, b: true, c, al: 'center', f: 'Avenir Next' }, va: 'middle', tfx: Object.assign({ k }, more || {}) }, { th: theme(), px: 1 }); } catch (e) { /* */ }
    g.append(button([cv], () => {
      const shapes = selected().filter((o) => o.type === 'shape' && o.text);
      if (shapes.length) setProps({ tfx: Object.assign({ k }, more || {}) }, shapes);
      else addText('heading', { tfx: Object.assign({ k }, more || {}), td: { s: Math.round(M * 0.1), b: true, c, f: 'Avenir Next', al: 'center' } });
      if (bg && !shapes.length) { const v = slideView(curId); const b0 = v && v.bg; if (!b0 || (b0.t === 'solid' && luminance(col(b0.c, theme()) || '#ffffff') > 0.5)) toast('Tip: ' + n + ' looks best on a dark background'); }
    }, 'tile', { title: n }));
  }
  body.append(dSec('Text effects', el('p', { class: 'hint', text: 'Adds a heading with the effect, or puts it on the chosen text.' }), g));
  // font pairs
  const pg = el('div', { class: 'pairs' });
  for (const [h, b] of FONT_PAIRS) {
    pg.append(button([el('span', { class: 'ph', text: h, style: { fontFamily: fontCss(h) } }), el('span', { class: 'pb', text: b, style: { fontFamily: fontCss(b) } })], () => {
      const s1 = Math.round(M * 0.09), s2 = Math.round(M * 0.04);
      const w = W * 0.7;
      addObjects([
        { type: 'shape', shape: 'rect', tb: true, x: round2((W - w) / 2), y: round2(H * 0.38), w: round2(w), h: round2(s1 * 1.3), text: [{ insert: 'Your heading\n' }], td: { s: s1, f: h, b: true, al: 'center' }, va: 'top', fit: 'grow' },
        { type: 'shape', shape: 'rect', tb: true, x: round2((W - w) / 2), y: round2(H * 0.38 + s1 * 1.45), w: round2(w), h: round2(s2 * 1.4), text: [{ insert: 'A line to go with it\n' }], td: { s: s2, f: b, al: 'center' }, va: 'top', fit: 'grow' }]);
    }, 'pair'));
  }
  body.append(dSec('Font pairs', pg));
  // every font: puts it on the chosen text, or adds text in it
  const fl = el('div', { class: 'fontList' });
  for (const [n] of FONT_LIST) fl.append(button(n, () => { const shapes = selected().filter((o) => o.type === 'shape'); if (shapes.length || editing) applyText('font', n); else addText('body', { td: { s: Math.round(M * 0.05), f: n, al: 'center' } }); }, 'fontItem', { style: { fontFamily: fontCss(n) } }));
  body.append(dSec('Fonts', fl));
}
function drawUploads(body) {
  if (noEdit(body)) return;
  body.append(button('Upload pictures', () => pickPictures(), 'primary wide'), el('p', { class: 'hint', text: 'Or drop pictures on the page. Drop one on a frame to fill it.' }));
  const seen = new Map();
  for (const id of order()) {
    const v = slideView(id);
    for (const o of v.objs) if (o.type === 'image' && o.src && !seen.has(o.src)) seen.set(o.src, o);
    if (v.bg && v.bg.t === 'img' && v.bg.src && !seen.has(v.bg.src)) seen.set(v.bg.src, { src: v.bg.src, iw: 0, ih: 0 });
  }
  const g = tileGrid('pics');
  for (const [src, o] of seen) {
    const c = el('canvas', { width: 160, height: 120 });
    const paint = () => { const img = imgFor(src); const ctx = c.getContext('2d'); ctx.fillStyle = '#e9ecef'; ctx.fillRect(0, 0, 160, 120); if (img) drawCover(ctx, img, 160, 120, 'cover'); };
    paint();
    setTimeout(paint, 800);
    g.append(button([c], (e) => openMenu(e.currentTarget, [
      ['Add to the page', () => { const [W, H] = slideSize(); const iw = o.iw || 800, ih = o.ih || 600; const k = Math.min(W * 0.6 / iw, H * 0.6 / ih); addObjects([{ type: 'image', src, x: round2((W - iw * k) / 2), y: round2((H - ih * k) / 2), w: round2(iw * k), h: round2(ih * k), iw: o.iw, ih: o.ih }]); }],
      ['Use as the background', () => change(() => slideY(curId).set('bg', { t: 'img', src, fit: 'cover' }))],
      ['Fill the chosen shape with it', () => setProps({ fill: { t: 'img', src, fit: 'cover' } }, selected().filter((x) => x.type === 'shape')), '', !selected().some((x) => x.type === 'shape')],
    ]), 'tile'));
  }
  body.append(dSec(seen.size ? 'In this design' : '', seen.size ? g : el('p', { class: 'hint', text: 'Pictures you add show here, to use again.' })));
}
function drawCharts(body) {
  if (noEdit(body)) return;
  const one = selected().length === 1 && selected()[0].type === 'chart' ? selected()[0] : null;
  const g = tileGrid('charts');
  for (const [k, n] of CHART_KINDS) {
    const c = el('canvas', { width: 180, height: 130 });
    const ctx = c.getContext('2d');
    ctx.fillStyle = '#ffffff'; ctx.fillRect(0, 0, 180, 130);
    try { drawChart(ctx, { w: 180, h: 130, chart: Object.assign(chartSample(k), { legend: 'none', values: false, fs: 9, axes: false }) }, theme(), 1); } catch (e) { /* */ }
    g.append(button([c, el('span', { text: n })], () => { if (one) setProps({ chart: Object.assign({}, one.chart, { kind: k }) }, [one]); else insertChartD(k); }, 'tile' + (one && (one.chart.kind || 'column') === k ? ' on' : ''), { title: one ? 'Change to ' + n : 'Add a ' + n.toLowerCase() + ' chart' }));
  }
  body.append(dSec(one ? 'Change the kind' : 'Add a chart', g));
  if (!one) { body.append(el('p', { class: 'hint', text: 'Choose a chart on the page to type in its numbers here.' })); return; }
  body.append(dSec('The numbers', chartGrid(one)));
  body.append(dSec('Colours', el('div', { class: 'iconRow' }, CHART_PALETTE_NAMES.map(([k, n]) => button(n, () => setProps({ chart: Object.assign({}, one.chart, { palette: k || undefined }) }, [one]), ((one.chart.palette || '') === k ? 'on' : ''))))));
  body.append(dSec('', el('div', { class: 'iconRow' }, button('More chart options…', () => showPanel('format')), button('Make it grow in', () => addEffect('in', 'build', [one])))));
}
// a chart's numbers as a little spreadsheet that changes the chart as you type
function chartGrid(o) {
  const ch = o.chart || {};
  const single = ch.kind === 'progress' || ch.kind === 'gauge';
  let labels = (ch.labels || []).slice(), series = (ch.series || []).map((s) => Object.assign({}, s, { values: (s.values || []).slice() }));
  if (!series.length) series = [{ name: 'Series 1', values: labels.map(() => 0) }];
  const save = () => { const cur = objOf(o.id); if (cur) setProps({ chart: Object.assign({}, cur.chart, { labels: labels.slice(), series: series.map((s) => Object.assign({}, s, { values: s.values.slice() })) }) }, [cur]); };
  let saveT = 0;
  const soon = () => { clearTimeout(saveT); saveT = setTimeout(save, 250); };
  const wrap = el('div', { class: 'dataGrid dGrid' });
  const draw = () => {
    const table = el('table');
    const head = el('tr', {}, el('th', {}, ''));
    series.forEach((s, j) => {
      const inp = el('input', { type: 'text', value: s.name || '', 'aria-label': 'Series name' });
      inp.addEventListener('input', () => { s.name = inp.value; soon(); });
      const del = series.length > 1 ? button('×', () => { series.splice(j, 1); draw(); save(); }, 'icon small', { title: 'Remove this series' }) : null;
      const cb = colorButton(s.c || null, (c) => { s.c = c || undefined; draw(); save(); }, { none: true, noneLabel: 'Chart colours' });
      head.append(el('th', {}, el('div', { class: 'sh' }, cb, inp, del)));
    });
    table.append(head);
    labels.forEach((lab, i) => {
      const tr = el('tr');
      const li = el('input', { type: 'text', value: lab, 'aria-label': 'Label' });
      li.addEventListener('input', () => { labels[i] = li.value; soon(); });
      const del = labels.length > 1 ? button('×', () => { labels.splice(i, 1); series.forEach((s) => s.values.splice(i, 1)); draw(); save(); }, 'icon small', { title: 'Remove this row' }) : null;
      tr.append(el('td', {}, el('div', { class: 'sh' }, del, li)));
      series.forEach((s) => {
        const vi = el('input', { type: 'text', inputmode: 'decimal', value: s.values[i] != null ? String(s.values[i]) : '' });
        vi.addEventListener('input', () => { const v = parseFloat(vi.value.replace(',', '.')); s.values[i] = isFinite(v) ? v : 0; soon(); });
        vi.addEventListener('keydown', (e) => { if (e.key === 'Enter') { e.preventDefault(); const rows = wrap.querySelectorAll('tr'); const nx = rows[i + 2] && rows[i + 2].querySelectorAll('input')[series.indexOf(s) + 1]; if (nx) nx.focus(); } });
        tr.append(el('td', {}, vi));
      });
      table.append(tr);
    });
    wrap.replaceChildren(table);
  };
  draw();
  const paste = el('textarea', { rows: 2, placeholder: 'Paste cells from a spreadsheet: labels in the first column, names in the first row' });
  paste.addEventListener('change', () => {
    const rows = paste.value.trim().split(/\r?\n/).map((l) => l.split(/\t|;|,(?=\s*-?\d)/));
    if (rows.length < 2) return;
    const names = rows[0].slice(1);
    labels = rows.slice(1).map((r) => (r[0] || '').trim());
    series = names.map((n, j) => ({ name: n.trim(), values: rows.slice(1).map((r) => parseFloat(String(r[j + 1] || '').replace(',', '.')) || 0) }));
    paste.value = '';
    draw(); save();
  });
  return el('div', {}, wrap, single ? null : el('div', { class: 'iconRow', style: { marginTop: '6px' } },
    button('+ Row', () => { labels.push('New'); series.forEach((s) => s.values.push(0)); draw(); save(); }),
    button('+ Series', () => { series.push({ name: 'Series ' + (series.length + 1), values: labels.map(() => 0) }); draw(); save(); }),
    button('Sort ↓', () => { const idx = labels.map((_, i) => i).sort((a, b) => (series[0].values[b] || 0) - (series[0].values[a] || 0)); labels = idx.map((i) => labels[i]); series.forEach((s) => { s.values = idx.map((i) => s.values[i]); }); draw(); save(); }),
    button('Swap rows and series', () => { const nl = series.map((s) => s.name); const ns = labels.map((l, i) => ({ name: l, values: series.map((s) => s.values[i] || 0) })); labels = nl; series = ns; draw(); save(); })), single ? null : paste);
}
function insertChartD(kind) {
  const [W, H] = slideSize(), M = Math.min(W, H);
  const w = Math.min(W * 0.8, M * 0.9), h = Math.min(H * 0.6, w * 0.7);
  const chart = Object.assign(chartSample(kind), { fs: Math.round(M * 0.022) });
  const ids = addObjects([{ type: 'chart', x: round2((W - w) / 2), y: round2((H - h) / 2), w: round2(w), h: round2(h), chart }]);
  if (ids[0]) { openDrawer('charts'); }
}
function drawBackgrounds(body) {
  if (noEdit(body)) return;
  const v = slideView(curId);
  const setBg = (bg) => change(() => { slideY(curId).set('bg', bg); slideY(curId).set('noDecor', true); });
  const sw = tileGrid('swatches');
  for (const c of SOLIDS) sw.append(button('', () => setBg({ t: 'solid', c }), 'swatch', { style: { background: c }, title: c }));
  sw.append(colorButton(v && v.bg && v.bg.t === 'solid' ? v.bg.c : null, (c) => c && setBg({ t: 'solid', c }), { title: 'Any colour' }));
  body.append(dSec('Colours', sw));
  const gg = tileGrid('swatches');
  for (const [a, b, ang] of GRADIENTS) gg.append(button('', () => setBg(dGrad(a, b, ang)), 'swatch', { style: { background: `linear-gradient(${ang}deg, ${a}, ${b})` } }));
  for (const [a, b] of GRADIENTS.slice(0, 6)) gg.append(button('', () => setBg(dGrad(a, b, 0, 'radial')), 'swatch', { style: { background: `radial-gradient(${a}, ${b})` }, title: 'Round gradient' }));
  body.append(dSec('Gradients', gg));
  const bits = [el('div', { class: 'iconRow' }, button('Picture…', () => pickFiles('image/*').then((f) => f && insertPictures(f, null, true))), button('Use on every page', () => { const bg = v && v.bg; change(() => order().forEach((id) => { slideY(id).set('bg', bg); slideY(id).set('noDecor', true); })); toast('Every page has this background'); }))];
  if (v && v.bg && v.bg.t === 'img') {
    const fx = v.bg.fx || {};
    const upd = (p) => setBg(Object.assign({}, v.bg, p));
    bits.push(row('See-through', ...slider(0, 90, 5, Math.round((1 - (v.bg.op != null ? v.bg.op : 1)) * 100), (x) => upd({ op: x ? 1 - x / 100 : undefined }), (x) => x + '%')),
      row('Blur', ...slider(0, 30, 1, fx.blur || 0, (x) => upd({ fx: Object.assign({}, fx, { blur: x || undefined }) }))),
      row('Brightness', ...slider(-60, 60, 5, Math.round((fx.bright || 0) * 100), (x) => upd({ fx: Object.assign({}, fx, { bright: x / 100 || undefined }) }))),
      el('div', { class: 'iconRow' }, button('Black and white', () => upd({ fx: Object.assign({}, fx, { gray: fx.gray ? undefined : 1 }) }), fx.gray ? 'on' : ''), button('Fit inside', () => upd({ fit: v.bg.fit === 'contain' ? 'cover' : 'contain' }), v.bg.fit === 'contain' ? 'on' : '')));
  }
  body.append(dSec('Picture', ...bits));
  const pg = el('div', { class: 'palettes' });
  for (const [n, cs] of PALETTES) pg.append(button([el('span', { class: 'pal' }, cs.map((c) => el('i', { style: { background: c } }))), el('span', { text: n })], () => setPalette(cs), 'palette'));
  body.append(dSec('Colour sets (charts, new shapes)', pg));
}
function drawAnimate(body) {
  const v = slideView(curId);
  if (!v) return;
  const ed = canEdit();
  body.append(el('div', { class: 'iconRow' }, button('▶ Play this page', () => { tlTime(0); tlPlay(); }, 'primary'), button('▶ Play all', () => playDesign(order().indexOf(curId)))));
  const g = tileGrid('presets');
  const cur = (v.anims.find((a) => a.preset) || {}).fx;
  for (const [k, n] of PAGE_PRESETS) g.append(button([presetIcon(k), el('span', { text: n })], () => applyPreset(k), 'tile' + (cur === k || (k === 'none' && !cur) ? ' on' : ''), { disabled: !ed }));
  body.append(dSec('Animate the page', el('p', { class: 'hint', text: 'Everything on the page comes in one after another.' }), g,
    row('One after another', ...slider(0, 1, 0.05, prefs.dStagger != null ? prefs.dStagger : 0.15, (x) => { prefs.dStagger = x; savePrefs(); }, (x) => x.toFixed(2) + ' s')),
    row('Each takes', ...slider(0.2, 3, 0.1, prefs.dPresetDur || 0.7, (x) => { prefs.dPresetDur = x; savePrefs(); }, (x) => x.toFixed(1) + ' s')),
    el('div', { class: 'iconRow' }, button('Again with these timings', () => cur && applyPreset(cur), '', { disabled: !ed || !cur }), button('On every page', () => { if (!cur) return; order().forEach((id) => applyPreset(cur, id)); toast('Every page animates the same way'); }, '', { disabled: !ed || !cur }))));
  const objs = selected();
  if (objs.length) {
    const tabs = [['in', 'In'], ['em', 'Stand out'], ['out', 'Out'], ['loop', 'Loop']];
    const k = prefs.dFxKind || 'in';
    const eg = tileGrid('presets small');
    for (const [fx, n] of EFFECTS[k]) eg.append(button([el('span', { text: n.replace(/ \((text|charts)\)/, '') })], () => addEffect(k, fx), 'tile', { disabled: !ed, title: n }));
    body.append(dSec('Animate the chosen (' + objs.length + ')', seg(tabs, k, (x) => { prefs.dFxKind = x; savePrefs(); refreshDrawer(); }), eg,
      el('p', { class: 'hint', text: 'It starts where the timeline’s playhead is. Drag its bar on the timeline to move it.' })));
  } else body.append(dSec('Animate one thing', el('p', { class: 'hint', text: 'Choose something on the page to give it its own way in, out, or a loop.' })));
  // the page's transition
  const tr = v.tr || {};
  const tg = tileGrid('presets small');
  for (const [k2, n] of TRANSITIONS) tg.append(button([el('span', { text: n })], () => setTransition({ k: k2 }), 'tile' + ((tr.k || 'none') === k2 ? ' on' : ''), { disabled: !ed }));
  body.append(dSec('Into this page', tg, tr.k && tr.k !== 'none' ? row('Takes', ...slider(0.2, 3, 0.1, tr.d || 0.6, (d) => setTransition({ d }), (x) => x.toFixed(1) + ' s')) : null));
  body.append(dSec('Page length', row('Seconds', num(pageLen(v), (n) => { if (n > 0.2 && n <= 600) change(() => slideY(curId).set('dur', Math.round(n * 10) / 10)); }, { min: 0.5, max: 600, step: 0.5 }),
    button('Fit the animations', () => change(() => slideY(curId).set('dur', null)), 'flat', { disabled: !ed || !v.dur }))));
}
// a little picture of what a page animation does
function presetIcon(k) {
  const c = el('canvas', { width: 64, height: 40 });
  const ctx = c.getContext('2d');
  ctx.fillStyle = '#f1f3f5'; ctx.fillRect(0, 0, 64, 40);
  const st = effectState({ kind: 'in', fx: k, dur: 1 }, { id: 'x', type: 'shape', x: 14, y: 10, w: 36, h: 20, text: [{ insert: 'Aa\n' }] }, 0.55, 64, 40);
  ctx.save();
  ctx.globalAlpha = st.hide ? 0.15 : st.a != null ? Math.max(0.15, st.a) : 1;
  ctx.translate(32 + (st.dx || 0) * 0.3, 20 + (st.dy || 0) * 0.3);
  if (st.rot) ctx.rotate(st.rot * Math.PI / 180);
  const sc = st.sc != null ? st.sc : 1;
  ctx.scale(sc * (st.sx != null ? st.sx : 1), sc);
  ctx.fillStyle = '#7048e8';
  ctx.fillRect(-18, -10, 36, 20);
  ctx.restore();
  return c;
}
function drawLayers(body) {
  const v = slideView(curId);
  if (!v) return;
  const ed = canEdit();
  const list = el('div', { class: 'layers' });
  const objs = v.objs.slice().reverse();
  if (!objs.length) list.append(el('p', { class: 'hint', text: 'Nothing on this page yet.' }));
  objs.forEach((o, i) => {
    const name = objLabel(o);
    const c = el('canvas', { width: 64, height: 40 });
    const ctx = c.getContext('2d');
    const b = objBounds(o);
    const k = Math.min(60 / Math.max(1, b.x2 - b.x), 36 / Math.max(1, b.y2 - b.y));
    ctx.translate(32 - (b.x + b.x2) / 2 * k, 20 - (b.y + b.y2) / 2 * k);
    ctx.scale(k, k);
    try { drawObject(ctx, Object.assign({}, o, { hidden: false }), renderEnv({ px: k })); } catch (e) { /* */ }
    const item = el('div', { class: 'layer' + (sel.has(o.id) ? ' cur' : '') + (o.hidden ? ' off' : '') });
    item.append(c, el('span', { class: 'ln', text: name }),
      button(o.hidden ? '◌' : '👁', (e) => { e.stopPropagation(); setProps({ hidden: o.hidden ? null : true }, [o]); }, 'icon small', { title: o.hidden ? 'Show' : 'Hide', disabled: !ed }),
      button(o.lock ? '🔒' : '🔓', (e) => { e.stopPropagation(); setProps({ lock: o.lock ? null : true }, [o]); }, 'icon small', { title: o.lock ? 'Unlock' : 'Lock', disabled: !ed }),
      button('↑', (e) => { e.stopPropagation(); select([o.id]); reorder('forward'); }, 'icon small', { title: 'Up a layer', disabled: !ed || i === 0 }),
      button('↓', (e) => { e.stopPropagation(); select([o.id]); reorder('backward'); }, 'icon small', { title: 'Down a layer', disabled: !ed || i === objs.length - 1 }));
    item.addEventListener('click', (e) => { if (e.shiftKey || e.metaKey || e.ctrlKey) { const s = new Set(sel); if (s.has(o.id)) s.delete(o.id); else s.add(o.id); select([...s]); } else select([o.id]); });
    item.addEventListener('dblclick', () => { if (ed && o.type === 'shape') startTextEdit(o.id, { at: 'end' }); });
    list.append(item);
  });
  body.append(dSec('On this page, top first', list), dSec('', el('div', { class: 'iconRow' },
    button('Group', () => groupSel(), '', { disabled: !ed || selected().length < 2 }), button('Ungroup', () => ungroupSel(), '', { disabled: !ed || !selected().some((o) => o.g) }),
    button('Select all', () => select(v.objs.map((o) => o.id))), button('Show all', () => setProps({ hidden: null }, v.objs.filter((o) => o.hidden)), '', { disabled: !ed || !v.objs.some((o) => o.hidden) }))));
}
const objLabel = (o) => (o.text && !deltaEmpty(o.text) ? deltaText(o.text).trim().slice(0, 28) : o.ph === 'pic' ? 'Frame' : o.type === 'shape' ? shapeName(o.shape || 'rect') : o.type === 'chart' ? 'Chart: ' + ((CHART_KINDS.find((k) => k[0] === (o.chart && o.chart.kind)) || [])[1] || 'Column') : o.type === 'image' ? 'Picture' : o.type === 'ink' ? 'Drawing' : o.type === 'line' ? 'Line' : o.type === 'table' ? 'Table' : o.type);
function drawResize(body) {
  const [W, H] = slideSize();
  body.append(el('p', { class: 'hint', text: 'Now: ' + sizeName(W, H) + ' (' + Math.round(W) + ' × ' + Math.round(H) + ')' }));
  if (noEdit(body)) return;
  const scale = el('input', { type: 'checkbox', checked: prefs.dScale !== false });
  scale.addEventListener('change', () => { prefs.dScale = scale.checked; savePrefs(); });
  body.append(el('label', { class: 'check' }, scale, 'Move and size everything to fit'));
  for (const [g, list] of DESIGN_SIZES) {
    const box = el('div', { class: 'sizes' });
    for (const [, n, w, h] of list) box.append(button([sizeBox(w, h), el('span', { class: 'sn', text: n }), el('span', { class: 'sd', text: w + ' × ' + h })], () => resizeDesign(w, h, prefs.dScale !== false), 'sizeItem' + (w === W && h === H ? ' on' : '')));
    body.append(dSec(g, box));
  }
  const wI = el('input', { type: 'number', value: Math.round(W), min: 50, max: 8000 }), hI = el('input', { type: 'number', value: Math.round(H), min: 50, max: 8000 });
  body.append(dSec('Your own size', row('', wI, el('span', { text: '×' }), hI, el('span', { text: 'px' }), button('Resize', () => { const w = +wI.value, h = +hI.value; if (w >= 50 && h >= 50 && w <= 8000 && h <= 8000) resizeDesign(w, h, prefs.dScale !== false); else toast('From 50 to 8000 pixels'); }, 'primary'))));
}
function sizeBox(w, h) { const k = 26 / Math.max(w, h); return el('span', { class: 'sizeBox2' }, el('i', { style: { width: Math.max(4, w * k) + 'px', height: Math.max(4, h * k) + 'px' } })); }
function resizeDialog() { openDrawer('resize'); }
// a new size for the whole design; everything moves and grows with it (text sizes too)
function resizeDesign(nw, nh, scaleContent) {
  if (!canEdit()) return;
  const [W, H] = slideSize();
  if (nw === W && nh === H) return;
  const kx = nw / W, ky = nh / H, k = Math.min(kx, ky);
  change(() => {
    meta.set('size', [nw, nh]);
    if (!scaleContent) return;
    for (const sid of order()) {
      const om = slideY(sid).get('objs');
      om.forEach((m) => {
        const x = m.get('x') || 0, y = m.get('y') || 0, w = m.get('w') || 100, h = m.get('h') || 50;
        if (m.get('type') === 'line') { m.set('x', round2(x * kx)); m.set('y', round2(y * ky)); m.set('w', round2(w * kx)); m.set('h', round2(h * ky)); return; }
        const cx = (x + w / 2) * kx, cy = (y + h / 2) * ky;
        m.set('w', round2(w * k)); m.set('h', round2(h * k)); m.set('x', round2(cx - w * k / 2)); m.set('y', round2(cy - h * k / 2));
        const td = m.get('td');
        if (td && td.s) m.set('td', Object.assign({}, td, { s: Math.round(td.s * k * 10) / 10 }));
        const ch = m.get('chart');
        if (ch && ch.fs) m.set('chart', Object.assign({}, ch, { fs: Math.round(ch.fs * k * 10) / 10 }));
        const t = m.get('text');
        if (t instanceof Y.Text) {
          let at = 0;
          for (const op of t.toDelta()) {
            const n = typeof op.insert === 'string' ? op.insert.length : 1;
            if (op.attributes && op.attributes.size) { const s = parseFloat(op.attributes.size); if (s) t.format(at, n, { size: Math.round(s * k * 10) / 10 + 'px' }); }
            at += n;
          }
        }
        const ink = m.get('ink');
        if (ink && ink.s) m.set('ink', Object.assign({}, ink, { s: ink.s.map((s) => Object.assign({}, s, { w: (s.w || 3) * k })) }));
      });
    }
  });
  viewsChangedAll();
  setZoom(0, true);
  titleChanged();
  refreshDrawer();
  toast('Now ' + sizeName(nw, nh));
}

// ---- the timeline under the page -----------------------------------------------------------------------------
const tl = { t: null, playing: false, raf: 0, t0: 0, from: 0, until: null, built: '' };
// the look of the page at the playhead (null: as it is, for editing)
function stageAnim(v) {
  if (tl.t == null || !v || v.id !== curId) return null;
  const [W, H] = slideSize();
  return timelineState(v.anims, v.objs, tl.t, W, H);
}
function tlTime(t) {
  tl.t = t;
  requestRender();
  tlHead();
}
function tlStop(keep) {
  tl.playing = false;
  cancelAnimationFrame(tl.raf);
  if (!keep) tl.t = null;
  requestRender();
  tlHead();
  tlBar();
}
function tlPlay(from, until) {
  if (tl.playing && from == null) { tlStop(true); return; }
  const v = slideView(curId);
  const len = pageLen(v);
  stopTextEdit();
  tl.t = from != null ? from : tl.t == null || tl.t >= len - 0.02 ? 0 : tl.t;
  tl.until = until != null ? Math.min(len, until) : null;
  tl.playing = true;
  tl.from = tl.t;
  tl.t0 = performance.now();
  tlBar();
  cancelAnimationFrame(tl.raf);
  const tick = (now) => {
    if (!tl.playing) return;
    const end = tl.until != null ? tl.until : pageLen(slideView(curId));
    tl.t = tl.from + (now - tl.t0) / 1000;
    if (tl.t >= end) {
      if (prefs.dLoopPage && tl.until == null) { tl.from = 0; tl.t0 = now; tl.t = 0; }
      else { tl.t = end; tlStop(tl.until == null); if (tl.until != null) { tl.until = null; tlTime(null); } return; }
    }
    requestRender();
    tlHead();
    tl.raf = requestAnimationFrame(tick);
  };
  tl.raf = requestAnimationFrame(tick);
}
// play a moment around a new effect, then back to editing
function tlPreviewAround(t) { tlPlay(Math.max(0, t - 0.2), t + 2); }
const fmtT = (s) => { s = Math.max(0, s || 0); const m = Math.floor(s / 60); return m + ':' + (s - m * 60).toFixed(1).padStart(4, '0'); };
function tlBar() {
  const bar = $('tlBar');
  if (!bar) return;
  const v = slideView(curId);
  const len = pageLen(v);
  const ed = canEdit();
  const ids = order();
  const lenIn = el('input', { type: 'number', min: 0.5, max: 600, step: 0.5, value: len, class: 'lenBox', title: 'How long this page plays (seconds)', disabled: !ed });
  lenIn.addEventListener('change', () => { const n = parseFloat(lenIn.value); if (n > 0.2 && n <= 600) change(() => slideY(curId).set('dur', Math.round(n * 10) / 10)); });
  lenIn.addEventListener('keydown', (e) => { if (e.key === 'Enter') { e.preventDefault(); lenIn.blur(); } });
  bar.replaceChildren(
    button(tl.playing ? '❚❚' : '▶', () => tlPlay(), 'icon playBtn', { title: tl.playing ? 'Pause (Space)' : 'Play this page (Space)', 'aria-label': tl.playing ? 'Pause' : 'Play' }),
    button('⏮', () => { tlStop(true); tlTime(0); }, 'icon small', { title: 'To the start' }),
    el('span', { class: 'tlTime', id: 'tlTimeLabel', text: (tl.t == null ? '—' : fmtT(tl.t)) + ' / ' + fmtT(len) }),
    el('span', { class: 'vsep' }),
    el('span', { class: 'tlLab', text: 'Page ' + (ids.indexOf(curId) + 1) + ' of ' + ids.length }),
    el('label', { class: 'tlLab' }, lenIn, ' s'),
    button('Animate ▾', (e) => openMenu(e.currentTarget, PAGE_PRESETS.map(([k, n]) => [n, () => applyPreset(k)])), 'flat', { disabled: !ed, title: 'Animate everything on the page' }),
    button('+ Effect ▾', (e) => openMenu(e.currentTarget, [['in', 'Coming in'], ['em', 'Standing out'], ['out', 'Leaving'], ['loop', 'Looping']].map(([k, n]) => ({ sub: n, items: () => EFFECTS[k].map(([fx, m]) => [m, () => addEffect(k, fx)]) }))), 'flat', { disabled: !ed || !selected().length, title: 'An effect for the chosen, at the playhead' }),
    el('span', { class: 'grow' }),
    button('⟲', () => { prefs.dLoopPage = !prefs.dLoopPage; savePrefs(); tlBar(); }, 'icon small' + (prefs.dLoopPage ? ' on' : ''), { title: 'Play this page over and over' }),
    button('Tracks', () => { prefs.dTl = prefs.dTl === false; savePrefs(); applyDesignPanes(); }, 'flat' + (prefs.dTl !== false ? ' on' : ''), { title: 'Show the effects of each thing' }),
    button('Pages', () => { prefs.dPages = prefs.dPages === false; savePrefs(); applyDesignPanes(); }, 'flat' + (prefs.dPages !== false ? ' on' : '')),
    button('▶ All', () => playDesign(0), 'flat', { title: 'Play the whole design (F5)' }));
}
function tlHead() {
  const lab = $('tlTimeLabel');
  const v = slideView(curId);
  const len = pageLen(v);
  if (lab) lab.textContent = (tl.t == null ? '—' : fmtT(tl.t)) + ' / ' + fmtT(len);
  const head = document.querySelector('#tlBody .tlHead');
  if (head) { head.style.left = (tl.t == null ? 0 : Math.min(1, tl.t / len) * 100) + '%'; head.classList.toggle('off', tl.t == null); }
}
let tlT = 0;
function tlBuildSoon() { clearTimeout(tlT); tlT = setTimeout(tlBuild, 60); }
const KIND_NAMES = { in: 'In', em: 'Stand out', out: 'Out', loop: 'Loop' };
function tlBuild() {
  tlBar();
  const body = $('tlBody');
  if (!body || prefs.dTl === false) { if (body) body.replaceChildren(); return; }
  const v = slideView(curId);
  if (!v) return;
  const len = pageLen(v);
  const ed = canEdit();
  const pct = (s) => (Math.max(0, Math.min(len, s)) / len * 100) + '%';
  // the ruler: a mark each second (or more apart on long pages)
  const ruler = el('div', { class: 'tlRuler' });
  const step = len <= 12 ? 1 : len <= 30 ? 2 : len <= 90 ? 5 : 15;
  for (let s = 0; s <= len + 1e-6; s += step) ruler.append(el('span', { class: 'tick', style: { left: pct(s) }, text: s + 's' }));
  const names = el('div', { class: 'tlNames' }, el('div', { class: 'tlNameHead', text: v.objs.length ? 'On the page' : '' }));
  const tracks = el('div', { class: 'tlTracks' }, ruler);
  const rows = v.objs.slice().reverse();
  for (const o of rows) {
    const mine = v.anims.filter((a) => a.obj === o.id);
    const nm = el('div', { class: 'tlName' + (sel.has(o.id) ? ' cur' : ''), title: objLabel(o) }, el('span', { text: objLabel(o) }));
    nm.addEventListener('click', () => select([o.id]));
    names.append(nm);
    const tr = el('div', { class: 'tlTrack' + (sel.has(o.id) ? ' cur' : '') });
    tr.addEventListener('pointerdown', (e) => { if (e.target === tr) select([o.id]); });
    for (const a of mine) {
      const start = a.start || 0;
      const instant = (a.kind === 'in' && a.fx === 'appear') || (a.kind === 'out' && a.fx === 'disappear');
      const dur = a.kind === 'loop' ? (a.end != null ? a.end : len) - start : instant ? 0.1 : Math.max(0.05, a.dur || 0.6);
      const name = ((EFFECTS[a.kind] || []).find(([k]) => k === a.fx) || [0, a.fx])[1];
      const b = el('div', { class: 'tlFx ' + a.kind + (prefs.openAnim === a.id ? ' open' : ''), style: { left: pct(start), width: 'max(10px, ' + (Math.min(dur, len - start) / len * 100) + '%)' }, title: KIND_NAMES[a.kind] + ': ' + name + ' · ' + start.toFixed(1) + ' s' },
        el('span', { text: name.replace(/ \((text|charts)\)/, '') }), ed ? el('i', { class: 'grip' }) : null);
      if (ed) tlDragFx(b, a, len, tracks);
      b.addEventListener('dblclick', () => { prefs.openAnim = a.id; select([o.id]); showPanel('animate'); });
      tr.append(b);
    }
    tracks.append(tr);
  }
  if (!rows.length) tracks.append(el('p', { class: 'hint', text: 'Add something to the page, then animate it here.' }));
  const head = el('div', { class: 'tlHead' + (tl.t == null ? ' off' : ''), style: { left: tl.t == null ? '0%' : pct(tl.t) } });
  tracks.append(head);
  // scrub: drag on the ruler
  ruler.addEventListener('pointerdown', (e) => {
    e.preventDefault();
    if (tl.playing) tlStop(true);
    ruler.setPointerCapture(e.pointerId);
    const at = (ev) => { const r = ruler.getBoundingClientRect(); tlTime(Math.max(0, Math.min(len, (ev.clientX - r.left) / r.width * len))); };
    at(e);
    const mv = (ev) => at(ev);
    const up = () => { ruler.removeEventListener('pointermove', mv); ruler.removeEventListener('pointerup', up); };
    ruler.addEventListener('pointermove', mv);
    ruler.addEventListener('pointerup', up);
  });
  body.replaceChildren(names, tracks);
}
// an effect's bar: drag it to move it, drag its right end to make it longer
function tlDragFx(b, a, len, tracks) {
  b.addEventListener('pointerdown', (e) => {
    if (e.button > 0) return;
    e.preventDefault(); e.stopPropagation();
    select([a.obj]);
    prefs.openAnim = a.id;
    const grip = e.target.classList.contains('grip');
    const r = tracks.getBoundingClientRect();
    const x0 = e.clientX, s0 = a.start || 0, d0 = a.kind === 'loop' ? (a.end != null ? a.end : len) - s0 : Math.max(0.05, a.dur || 0.6);
    b.setPointerCapture(e.pointerId);
    let moved = false, patch = null;
    const snap = (s) => Math.round(s * 10) / 10;
    const mv = (ev) => {
      const ds = (ev.clientX - x0) / r.width * len;
      if (Math.abs(ev.clientX - x0) > 3) moved = true;
      if (!moved) return;
      if (grip) {
        const nd = Math.max(0.1, snap(d0 + ds));
        patch = a.kind === 'loop' ? { end: Math.min(len, snap(s0 + nd)) } : { dur: Math.min(nd, 30) };
        b.style.width = (Math.min(nd, len - s0) / len * 100) + '%';
      } else {
        const ns = Math.max(0, Math.min(len - 0.1, snap(s0 + ds)));
        patch = { start: ns };
        if (a.kind === 'loop' && a.end != null) patch.end = Math.min(len, snap(a.end + (ns - s0)));
        b.style.left = (ns / len * 100) + '%';
        tlTime(ns);
      }
    };
    const up = () => {
      b.removeEventListener('pointermove', mv); b.removeEventListener('pointerup', up); b.removeEventListener('pointercancel', up);
      if (moved && patch) updateDAnim(a.id, Object.assign(patch, { preset: undefined }));
      else { showPanel('animate'); tlBuildSoon(); }
    };
    b.addEventListener('pointermove', mv); b.addEventListener('pointerup', up); b.addEventListener('pointercancel', up);
  });
}

// ---- the side panel: the Animate tab is about the timeline ---------------------------------------------------
refreshPanel = function () {
  const p = $('panel');
  if (!p || !prefs.panel) return;
  const act = document.activeElement;
  if (act && p.contains(act) && (act.tagName === 'INPUT' || act.tagName === 'TEXTAREA') && act.type !== 'range' && act.type !== 'checkbox') return;
  const scroll = p.scrollTop;
  const tabs = el('div', { class: 'tabs', role: 'tablist' });
  for (const [k, n] of [['format', 'Format'], ['arrange', 'Position'], ['animate', 'Animate'], ['slide', 'Page']]) {
    tabs.append(button(n, () => { prefs.panelTab = k; savePrefs(); refreshPanel(); }, prefs.panelTab === k ? 'on' : '', { role: 'tab', 'aria-selected': String(prefs.panelTab === k) }));
  }
  const body = el('div');
  try {
    if (prefs.panelTab === 'arrange') arrangePanel(body);
    else if (prefs.panelTab === 'animate') animatePanel(body);
    else if (prefs.panelTab === 'slide') pagePanel(body);
    else formatPanel(body);
  } catch (e) { body.append(el('p', { class: 'hint', text: 'Something went wrong: ' + e.message })); console.error(e); }
  p.replaceChildren(tabs, body);
  p.scrollTop = scroll;
};
{
  const baseRefresh = refreshPanel;
  refreshPanel = function () {
    baseRefresh();
    if (['charts', 'layers', 'animate', 'background', 'uploads'].includes(prefs.drawer)) refreshDrawerSoon();
    tlBuildSoon();
  };
  const baseList = slideListChanged;
  let lastPage = null;
  slideListChanged = function (force) {
    baseList(force);
    if (curId !== lastPage) { lastPage = curId; if (tl.playing) tlStop(); else if (tl.t != null) tlTime(null); }
    for (const item of $('slideList').querySelectorAll('.thumb')) {
      const v = slideView(item.dataset.id);
      let d = item.querySelector('.dur');
      if (!d) { d = el('span', { class: 'dur' }); item.querySelector('.pic').append(d); }
      d.textContent = pageLen(v) + 's';
    }
    const add = $('slideList').querySelector('.addSlide');
    if (add) add.textContent = '+';
    tlBuildSoon();
  };
}
function pagePanel(body) {
  const v = slideView(curId);
  if (!v) return;
  if (!canEdit()) { body.append(sec('Looking only', el('p', { class: 'hint', text: 'This link can look and play, not change the design.' }))); return; }
  body.append(sec('Background', ...fillEditor(v.bg || theme().bg, (bg) => change(() => { slideY(curId).set('bg', bg); slideY(curId).set('noDecor', true); }), { picture: true }), button('More backgrounds…', () => openDrawer('background'), 'flat')));
  body.append(sec('Page', row('Length', num(pageLen(v), (n) => { if (n > 0.2 && n <= 600) change(() => slideY(curId).set('dur', Math.round(n * 10) / 10)); }, { min: 0.5, max: 600, step: 0.5 }), el('span', { text: 'seconds' })),
    row('Name', (() => { const i = el('input', { type: 'text', value: v.name || '', placeholder: 'Page ' + (order().indexOf(curId) + 1), maxlength: 80 }); i.addEventListener('change', () => change(() => slideY(curId).set('name', i.value.trim() || null))); return i; })()),
    el('div', { class: 'iconRow' }, button('Duplicate', () => duplicateSlides()), button('Delete', () => deleteSlides(), 'danger', { disabled: order().length < 2 }), button('Resize the design…', () => openDrawer('resize')))));
  const tr = v.tr || {};
  const trSel = el('select', {}, TRANSITIONS.map(([k, n]) => el('option', { value: k, selected: (tr.k || 'none') === k }, n)));
  trSel.addEventListener('change', () => setTransition({ k: trSel.value }));
  const bits = [row('Effect', trSel)];
  if (tr.k && tr.k !== 'none') {
    if (/push|wipe|cover|uncover|slide/.test(tr.k)) bits.push(row('From', seg([['left', 'Right'], ['right', 'Left'], ['up', 'Below'], ['down', 'Above']], tr.dir || 'left', (dir) => setTransition({ dir }))));
    bits.push(row('Takes', ...slider(0.2, 3, 0.1, tr.d || 0.6, (d) => setTransition({ d }), (x) => x.toFixed(1) + ' s')));
  }
  bits.push(button('Use on every page', () => transitionToAll()));
  body.append(sec('Into this page', ...bits));
  body.append(sec('The whole design', row('Size', el('span', { text: sizeName(...slideSize()) }), button('Resize…', () => openDrawer('resize'), 'flat')),
    el('div', { class: 'iconRow' }, button('Colour sets…', () => openDrawer('background')), button('Download…', () => downloadDialog()))));
}
animatePanel = function (body) {
  const v = slideView(curId);
  if (!v) return;
  const ed = canEdit();
  const len = pageLen(v);
  const objs = selected();
  body.append(sec('Play', el('div', { class: 'iconRow' }, button(tl.playing ? '❚❚ Pause' : '▶ This page', () => tlPlay(), 'primary'), button('▶ Everything', () => playDesign(order().indexOf(curId)))),
    el('p', { class: 'hint', text: 'Page length ' + len + ' s. Drag the bars on the timeline under the page to change when things happen.' })));
  if (ed) body.append(sec('Add an effect' + (objs.length ? ' to the chosen' : ''), objs.length ? el('div', { class: 'iconRow' },
    ...[['in', '+ In'], ['em', '+ Stand out'], ['out', '+ Out'], ['loop', '+ Loop']].map(([k, n]) => button(n, (e) => openMenu(e.currentTarget, EFFECTS[k].map(([fx, m]) => [m, () => addEffect(k, fx)]))))) : el('p', { class: 'hint', text: 'Choose something on the page first, or animate the whole page from the timeline’s Animate menu.' })));
  const list = el('div', { class: 'animList' });
  const anims = v.anims.slice().sort((a, b) => (a.start || 0) - (b.start || 0));
  const shown = objs.length ? anims.filter((a) => objs.some((o) => o.id === a.obj)) : anims;
  for (const a of shown) {
    const o = v.objs.find((x) => x.id === a.obj);
    if (!o) continue;
    const name = ((EFFECTS[a.kind] || []).find(([k]) => k === a.fx) || [0, a.fx])[1];
    const open = prefs.openAnim === a.id;
    const card = el('div', { class: 'anim' + (sel.has(a.obj) ? ' cur' : '') });
    card.append(el('div', { class: 'head', onclick: () => { prefs.openAnim = open ? null : a.id; refreshPanel(); } },
      el('span', { class: 'n', text: (a.start || 0).toFixed(1) + 's' }), el('span', { class: 'kind ' + a.kind }),
      el('span', { text: name + ' · ' + objLabel(o), style: { flex: '1', overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' } }),
      button('▶', (e) => { e.stopPropagation(); tlPreviewAround(a.start || 0); }, 'icon small', { title: 'Play this moment' }),
      button('×', (e) => { e.stopPropagation(); removeDAnim(a.id); }, 'icon small', { disabled: !ed, title: 'Remove' })));
    if (open && ed) {
      const upd = (p) => updateDAnim(a.id, Object.assign(p, { preset: undefined }));
      const kindSel = el('select', {}, Object.entries(KIND_NAMES).map(([k, n]) => el('option', { value: k, selected: a.kind === k }, n)));
      kindSel.addEventListener('change', () => { const k = kindSel.value; upd({ kind: k, fx: EFFECTS[k].some(([f]) => f === a.fx) ? a.fx : EFFECTS[k][1][0] }); });
      const fxSel = el('select', {}, EFFECTS[a.kind].map(([k, n]) => el('option', { value: k, selected: a.fx === k }, n)));
      fxSel.addEventListener('change', () => upd({ fx: fxSel.value }));
      card.append(row('Kind', kindSel), row('Effect', fxSel),
        row('Starts at', ...slider(0, Math.max(0.1, len - 0.1), 0.1, a.start || 0, (start) => upd({ start }), (x) => x.toFixed(1) + ' s')));
      if (a.kind === 'loop') {
        card.append(row('Each round', ...slider(0.2, 6, 0.1, a.dur || 1.2, (dur) => upd({ dur }), (x) => x.toFixed(1) + ' s')),
          row('Strength', ...slider(0.2, 3, 0.1, a.amt != null ? a.amt : 1, (amt) => upd({ amt }), (x) => Math.round(x * 100) + '%')),
          row('Stops at', ...slider(0.2, len, 0.1, a.end != null ? a.end : len, (end) => upd({ end: end >= len - 0.05 ? undefined : end }), (x) => x >= len - 0.05 ? 'the end' : x.toFixed(1) + ' s')));
      } else card.append(row('Takes', ...slider(0.1, 6, 0.1, a.dur || 0.6, (dur) => upd({ dur }), (x) => x.toFixed(1) + ' s')));
      if (/fly|wipe|pan|drift|skate|float|split/.test(a.fx) || (a.fx === 'spin' && a.kind !== 'in') || a.fx === 'rotate') {
        const dirs = a.fx === 'split' ? [['v', 'Across'], ['h', 'Up-down']] : a.fx === 'float' ? [['up', 'Up'], ['down', 'Down']] : a.fx === 'spin' || a.fx === 'rotate' ? [['cw', 'Clockwise'], ['ccw', 'Back']] : a.fx === 'wipe' ? [['left', 'Left'], ['right', 'Right'], ['up', 'Below'], ['down', 'Above']] : [['left', 'Left'], ['right', 'Right'], ['top', 'Above'], ['bottom', 'Below']];
        card.append(row('From', seg(dirs, a.dir || dirs[0][0], (dir) => upd({ dir }))));
      }
      if (o.type === 'chart' && a.kind === 'in') card.append(checkbox('The chart grows as it comes in', a.build !== false, (x) => upd({ build: x ? undefined : false })));
    }
    list.append(card);
  }
  body.append(sec((objs.length ? 'The chosen’s effects' : 'This page’s effects') + ' (' + shown.length + ')', shown.length ? list : el('p', { class: 'hint', text: 'No effects yet.' }),
    ed && shown.length ? button(objs.length ? 'Remove the chosen’s effects' : 'Remove all of this page’s effects', () => clearAnims(curId, objs.length ? objs.map((o) => o.id) : null), 'flat danger') : null));
};

// ---- the whole design as one film: pages one after another, each with its timeline ---------------------------
// a page's place in the film: [{ id, v, start, len, tr }]
function filmPlan(fromIndex) {
  const out = [];
  let at = 0;
  order().slice(fromIndex || 0).forEach((id) => {
    const v = slideView(id);
    if (!v || v.hidden) return;
    const len = pageLen(v);
    out.push({ id, v, start: at, len, tr: out.length && v.tr && v.tr.k && v.tr.k !== 'none' ? v.tr : null });
    at += len;
  });
  return { pages: out, total: at };
}
// draw the film at time T (seconds) onto ctx (a canvas of any size); opts.transparent leaves out backgrounds
function drawFilm(ctx, plan, T, opts) {
  opts = opts || {};
  const [W, H] = slideSize();
  const cw = ctx.canvas.width, ch = ctx.canvas.height;
  let i = plan.pages.findIndex((p) => T < p.start + p.len);
  if (i < 0) i = plan.pages.length - 1;
  const p = plan.pages[i];
  if (!p) return;
  const t = Math.max(0, T - p.start);
  const page = (c, pg, tt) => {
    const cx = c.getContext('2d');
    const k = c.width / W;
    cx.setTransform(1, 0, 0, 1, 0, 0);
    cx.clearRect(0, 0, c.width, c.height);
    cx.setTransform(k, 0, 0, k, 0, 0);
    const anim = timelineState(pg.v.anims, pg.v.objs, tt, W, H);
    const env = renderEnv({ hints: false, px: k, anim, index: order().indexOf(pg.id) });
    if (opts.transparent) { for (const o of pg.v.objs) drawObject(cx, o, env); } else drawSlide(cx, pg.v, env);
  };
  const d = p.tr ? Math.min(p.tr.d || 0.6, p.len) : 0;
  if (p.tr && t < d && i > 0) {
    const a = filmScratch(0, cw, ch), b = filmScratch(1, cw, ch);
    page(a, plan.pages[i - 1], plan.pages[i - 1].len);
    page(b, p, t);
    ctx.setTransform(1, 0, 0, 1, 0, 0);
    drawTransition(ctx, p.tr.k, p.tr.dir, a, b, t / d, cw, ch);
  } else {
    page(ctx.canvas, p, t);
  }
}
const filmCanvases = [];
function filmScratch(n, w, h) {
  let c = filmCanvases[n];
  if (!c) c = filmCanvases[n] = document.createElement('canvas');
  if (c.width !== w || c.height !== h) { c.width = w; c.height = h; }
  return c;
}
function designImages() {
  const out = new Set();
  for (const id of order()) { const v = slideView(id); if (v.bg && v.bg.src) out.add(v.bg.src); for (const o of v.objs) { if (o.src) out.add(o.src); if (o.fill && o.fill.src) out.add(o.fill.src); } }
  return [...out];
}
async function imagesReady() { if (typeof slidesIO !== 'undefined' && slidesIO.ensureImages) await slidesIO.ensureImages(designImages()); }

// ---- playing it full screen ----------------------------------------------------------------------------------
let player = null;
async function playDesign(fromIndex) {
  closePlayer();
  tlStop();
  stopTextEdit();
  await imagesReady();
  const box = $('player');
  const canvas = el('canvas');
  const bar = el('div', { class: 'pBar' });
  box.replaceChildren(canvas, bar);
  box.hidden = false;
  player = { box, canvas, bar, plan: filmPlan(fromIndex), T: 0, t0: performance.now(), paused: false, raf: 0 };
  try { if (box.requestFullscreen && !document.fullscreenElement) await box.requestFullscreen(); } catch (e) { /* the window is enough */ }
  const fit = () => {
    if (!player) return;
    const [W, H] = slideSize();
    const r = box.getBoundingClientRect();
    const k = Math.min(r.width / W, (r.height) / H);
    const d = Math.min(2, window.devicePixelRatio || 1);
    canvas.width = Math.round(W * k * d); canvas.height = Math.round(H * k * d);
    canvas.style.width = W * k + 'px'; canvas.style.height = H * k + 'px';
  };
  fit();
  player.fit = fit;
  window.addEventListener('resize', fit);
  const prog = el('input', { type: 'range', min: 0, max: player.plan.total, step: 0.01, value: 0, class: 'pProg', 'aria-label': 'Where in the design' });
  prog.addEventListener('input', () => { player.T = +prog.value; player.t0 = performance.now() - player.T * 1000; if (player.paused) paint(); });
  const time = el('span', { class: 'pTime' });
  const pp = button('❚❚', () => togglePause(), 'icon', { 'aria-label': 'Pause' });
  bar.append(button('⏮', () => jump(-1), 'icon', { title: 'Page before' }), pp, button('⏭', () => jump(1), 'icon', { title: 'Next page' }), prog, time,
    button('⟲', (e) => { prefs.dLoop = !prefs.dLoop; savePrefs(); e.currentTarget.classList.toggle('on', !!prefs.dLoop); }, 'icon' + (prefs.dLoop ? ' on' : ''), { title: 'Loop' }),
    button('✕', () => closePlayer(), 'icon', { title: 'Close (Esc)' }));
  const paint = () => {
    const ctx = canvas.getContext('2d');
    drawFilm(ctx, player.plan, Math.min(player.T, player.plan.total - 0.0001));
    prog.value = player.T;
    time.textContent = fmtT(player.T) + ' / ' + fmtT(player.plan.total);
  };
  const togglePause = () => {
    player.paused = !player.paused;
    if (!player.paused) { if (player.T >= player.plan.total - 0.01) player.T = 0; player.t0 = performance.now() - player.T * 1000; tick(performance.now()); }
    pp.textContent = player.paused ? '▶' : '❚❚';
  };
  const jump = (d) => {
    const pages = player.plan.pages;
    let i = pages.findIndex((p) => player.T < p.start + p.len);
    if (i < 0) i = pages.length - 1;
    const n = d < 0 && player.T - pages[i].start > 0.6 ? i : Math.max(0, Math.min(pages.length - 1, i + d));
    player.T = pages[n].start + 0.001;
    player.t0 = performance.now() - player.T * 1000;
    paint();
  };
  const tick = (now) => {
    if (!player || player.paused) return;
    player.T = (now - player.t0) / 1000;
    if (player.T >= player.plan.total) {
      if (prefs.dLoop) { player.T = 0; player.t0 = now; }
      else { player.T = player.plan.total; paint(); player.paused = true; pp.textContent = '▶'; return; }
    }
    paint();
    player.raf = requestAnimationFrame(tick);
  };
  player.key = (e) => {
    if (e.key === 'Escape') { e.preventDefault(); closePlayer(); }
    else if (e.key === ' ' || e.key === 'k') { e.preventDefault(); togglePause(); }
    else if (e.key === 'ArrowRight' || e.key === 'PageDown') { e.preventDefault(); jump(1); }
    else if (e.key === 'ArrowLeft' || e.key === 'PageUp') { e.preventDefault(); jump(-1); }
  };
  document.addEventListener('keydown', player.key, true);
  canvas.addEventListener('click', () => togglePause());
  let hideT = 0;
  const wake = () => { box.classList.add('awake'); clearTimeout(hideT); hideT = setTimeout(() => box.classList.remove('awake'), 2200); };
  box.addEventListener('pointermove', wake);
  wake();
  player.onFs = () => { if (!document.fullscreenElement && player && player.wasFs) closePlayer(); if (document.fullscreenElement) player.wasFs = true; setTimeout(fit, 50); };
  document.addEventListener('fullscreenchange', player.onFs);
  aw.setLocalStateField('present', true);
  player.raf = requestAnimationFrame(tick);
}
function closePlayer() {
  if (!player) return;
  const p = player;
  player = null;
  cancelAnimationFrame(p.raf);
  document.removeEventListener('keydown', p.key, true);
  document.removeEventListener('fullscreenchange', p.onFs);
  window.removeEventListener('resize', p.fit);
  p.box.hidden = true;
  p.box.replaceChildren();
  aw.setLocalStateField('present', null);
  if (document.fullscreenElement) document.exitFullscreen().catch(() => {});
}

// ---- downloads: pictures, PDF, video, GIF ------------------------------------------------------------------------
function loadVideoLib() {
  if (window.VideoLib) return Promise.resolve(window.VideoLib);
  return new Promise((res, rej) => {
    const s = el('script', { src: '/lib/video-lib.min.js?v=20261208d' });
    s.onload = () => (window.VideoLib ? res(window.VideoLib) : rej(new Error('The video maker didn’t load')));
    s.onerror = () => rej(new Error('The video maker didn’t load (are you offline?)'));
    document.head.append(s);
  });
}
const designName = () => fileSafe(presTitle() || 'Design');
const DL_KINDS = [['png', 'PNG picture', 'Sharp pictures, can be see-through'], ['jpg', 'JPG picture', 'Small pictures for sharing'], ['pdf', 'PDF', 'For printing and sending'],
  ['mp4', 'MP4 video', 'Plays everywhere, with all the animations'], ['webm', 'WebM video', 'Made while it plays, in real time'], ['gif', 'GIF', 'A looping animation without sound'], ['pptx', 'PowerPoint', 'Each page a slide (no timeline)']];
function downloadItems() { return DL_KINDS.map(([k, n]) => [n + '…', () => downloadDialog(k)]); }
function downloadDialog(kind) {
  const st = Object.assign({ kind: kind || prefs.dlKind || 'png', pages: 'all', scale: 1, fps: 30, gifFps: 12, gifW: 480, quality: 'high', transparent: false, loop: true }, prefs.dl || {}, kind ? { kind } : {});
  const body = el('div', { class: 'dlBox' });
  const est = () => { const plan = st.pages === 'this' ? filmPlan(order().indexOf(curId)) : filmPlan(0); const tot = st.pages === 'this' ? (plan.pages[0] ? plan.pages[0].len : 0) : plan.total; return tot; };
  const draw = () => {
    const kinds = el('div', { class: 'dlKinds' }, DL_KINDS.map(([k, n, d]) => button([el('b', { text: n }), el('span', { text: d })], () => { st.kind = k; draw(); }, 'dlKind' + (st.kind === k ? ' on' : ''))));
    const parts = [kinds];
    const [W, H] = slideSize();
    parts.push(row('Pages', seg([['all', 'All pages (' + order().length + ')'], ['this', 'This page']], st.pages, (v) => { st.pages = v; draw(); })));
    if (['png', 'jpg', 'mp4', 'webm'].includes(st.kind)) parts.push(row('Size', seg([[0.5, '½×'], [1, '1×'], [2, '2×']].map(([k, n]) => [String(k), n + ' (' + Math.round(W * k) + '×' + Math.round(H * k) + ')']), String(st.scale), (v) => { st.scale = +v; draw(); })));
    if (st.kind === 'png') parts.push(checkbox('See-through background', st.transparent, (v) => { st.transparent = v; }));
    if (st.kind === 'mp4' || st.kind === 'webm') parts.push(row('Frames a second', seg([['24', '24'], ['30', '30'], ['60', '60']], String(st.fps), (v) => { st.fps = +v; draw(); })), row('Quality', seg([['std', 'Standard'], ['high', 'High'], ['max', 'Best']], st.quality, (v) => { st.quality = v; draw(); })));
    if (st.kind === 'gif') parts.push(row('Width', seg([['320', '320'], ['480', '480'], ['640', '640'], ['800', '800'], ['1080', '1080']], String(st.gifW), (v) => { st.gifW = +v; draw(); })), row('Frames a second', seg([['8', '8'], ['12', '12'], ['15', '15'], ['20', '20'], ['25', '25']], String(st.gifFps), (v) => { st.gifFps = +v; draw(); })), checkbox('Loop for ever', st.loop, (v) => { st.loop = v; }));
    if (['mp4', 'webm', 'gif'].includes(st.kind)) parts.push(el('p', { class: 'hint', text: 'Length: ' + fmtT(est()) + (st.kind === 'webm' ? ' (it takes that long to make)' : '') }));
    if (st.kind === 'pptx') parts.push(el('p', { class: 'hint', text: 'Each page becomes a slide with its final look; the timeline doesn’t carry over.' }));
    body.replaceChildren(...parts);
  };
  draw();
  modal({ title: 'Download', wide: true, body: [body], buttons: [['Cancel', null], ['Download', () => { prefs.dlKind = st.kind; prefs.dl = Object.assign({}, st, { kind: undefined }); savePrefs(); runDownload(st); }, 'primary']] });
}
function progressBox(title) {
  const bar = el('progress', { max: 1, value: 0 });
  const label = el('p', { class: 'hint', text: 'Getting ready…' });
  const p = { cancelled: false };
  const m = modal({ title, body: [bar, label], sticky: true, buttons: [['Stop', () => { p.cancelled = true; }]], onclose: () => { p.cancelled = true; } });
  p.set = (f, text) => { bar.value = f; if (text) label.textContent = text; };
  p.close = () => { p.done = true; m.close(); };
  return p;
}
const nextFrame = () => new Promise((r) => setTimeout(r, 0));
const even = (n) => Math.max(2, Math.round(n / 2) * 2);
async function runDownload(st) {
  const fromThis = st.pages === 'this';
  try {
    if (st.kind === 'pdf') { if (fromThis) { toast('The PDF has every page'); } await slidesIO.exportPdf(); return; }
    if (st.kind === 'pptx') { await slidesIO.exportPptx(); return; }
    if (st.kind === 'png' || st.kind === 'jpg') { await exportPictures(st, fromThis); return; }
    if (st.kind === 'gif') { await exportGif(st, fromThis); return; }
    if (st.kind === 'mp4') { await exportMp4(st, fromThis); return; }
    if (st.kind === 'webm') { await exportWebm(st, fromThis); return; }
  } catch (e) { console.error(e); toast(e.message || String(e), 6000); }
}
function planFor(fromThis) {
  if (!fromThis) return filmPlan(0);
  const p = filmPlan(order().indexOf(curId));
  p.pages = p.pages.slice(0, 1);
  if (p.pages[0]) p.pages[0].tr = null;
  p.total = p.pages[0] ? p.pages[0].len : 0;
  return p;
}
async function exportPictures(st, fromThis) {
  await imagesReady();
  const [W, H] = slideSize();
  const ids = fromThis ? [curId] : order();
  const files = [];
  const c = document.createElement('canvas');
  c.width = Math.round(W * st.scale); c.height = Math.round(H * st.scale);
  for (const id of ids) {
    const v = slideView(id);
    const ctx = c.getContext('2d');
    ctx.setTransform(1, 0, 0, 1, 0, 0);
    ctx.clearRect(0, 0, c.width, c.height);
    if (st.kind === 'jpg') { ctx.fillStyle = '#ffffff'; ctx.fillRect(0, 0, c.width, c.height); }
    ctx.setTransform(st.scale, 0, 0, st.scale, 0, 0);
    const env = renderEnv({ hints: false, px: st.scale, index: order().indexOf(id) });
    if (st.transparent && st.kind === 'png') { for (const o of v.objs) drawObject(ctx, o, env); } else drawSlide(ctx, v, env);
    const blob = await new Promise((r) => c.toBlob(r, st.kind === 'jpg' ? 'image/jpeg' : 'image/png', 0.92));
    files.push([designName() + (ids.length > 1 ? ' - ' + (order().indexOf(id) + 1) : '') + '.' + st.kind, blob]);
  }
  if (files.length === 1) { await shareOrDownload(new File([files[0][1]], files[0][0], { type: files[0][1].type })); return; }
  const zip = await zipFiles(files);
  await shareOrDownload(new File([zip], designName() + '.zip', { type: 'application/zip' }));
}
// a plain (stored) zip of [name, blob] pairs
async function zipFiles(files) {
  const crcT = new Uint32Array(256);
  for (let n = 0; n < 256; n++) { let c = n; for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1; crcT[n] = c >>> 0; }
  const crc = (b) => { let c = 0xffffffff; for (let i = 0; i < b.length; i++) c = crcT[(c ^ b[i]) & 255] ^ (c >>> 8); return (c ^ 0xffffffff) >>> 0; };
  const parts = [], dir = [];
  let off = 0;
  const enc = new TextEncoder();
  const now = new Date();
  const dosT = (now.getHours() << 11) | (now.getMinutes() << 5) | (now.getSeconds() >> 1);
  const dosD = ((now.getFullYear() - 1980) << 9) | ((now.getMonth() + 1) << 5) | now.getDate();
  for (const [name, blob] of files) {
    const data = new Uint8Array(await blob.arrayBuffer());
    const nm = enc.encode(name);
    const c = crc(data);
    const h = new DataView(new ArrayBuffer(30));
    h.setUint32(0, 0x04034b50, true); h.setUint16(4, 20, true); h.setUint16(6, 0x0800, true); h.setUint16(10, dosT, true); h.setUint16(12, dosD, true); h.setUint32(14, c, true); h.setUint32(18, data.length, true); h.setUint32(22, data.length, true); h.setUint16(26, nm.length, true);
    parts.push(new Uint8Array(h.buffer), nm, data);
    const d = new DataView(new ArrayBuffer(46));
    d.setUint32(0, 0x02014b50, true); d.setUint16(4, 20, true); d.setUint16(6, 20, true); d.setUint16(8, 0x0800, true); d.setUint16(12, dosT, true); d.setUint16(14, dosD, true); d.setUint32(16, c, true); d.setUint32(20, data.length, true); d.setUint32(24, data.length, true); d.setUint16(28, nm.length, true); d.setUint32(42, off, true);
    dir.push(new Uint8Array(d.buffer), nm);
    off += 30 + nm.length + data.length;
  }
  const dsize = dir.reduce((a, b) => a + b.length, 0);
  const e = new DataView(new ArrayBuffer(22));
  e.setUint32(0, 0x06054b50, true); e.setUint16(8, files.length, true); e.setUint16(10, files.length, true); e.setUint32(12, dsize, true); e.setUint32(16, off, true);
  return new Blob([...parts, ...dir, new Uint8Array(e.buffer)], { type: 'application/zip' });
}
async function exportGif(st, fromThis) {
  const lib = await loadVideoLib();
  await imagesReady();
  const plan = planFor(fromThis);
  const [W, H] = slideSize();
  const w = Math.max(16, Math.round(Math.min(st.gifW, W)));
  const h = Math.max(16, Math.round(w * H / W));
  const fps = st.gifFps;
  const frames = Math.max(1, Math.round(plan.total * fps));
  const c = document.createElement('canvas'); c.width = w; c.height = h;
  const ctx = c.getContext('2d', { willReadFrequently: true });
  const gif = lib.GIFEncoder();
  const pb = progressBox('Making the GIF');
  const cs = (i) => Math.round(i * 100 / fps);      // GIF delays are in 1/100 s: keep the sum right
  for (let i = 0; i < frames; i++) {
    const delay = (cs(i + 1) - cs(i)) * 10;
    if (pb.cancelled) { toast('Stopped'); return; }
    ctx.setTransform(1, 0, 0, 1, 0, 0);
    ctx.fillStyle = '#ffffff'; ctx.fillRect(0, 0, w, h);
    drawFilm(ctx, plan, i / fps);
    const data = ctx.getImageData(0, 0, w, h).data;
    const palette = lib.quantize(data, 256);
    const index = lib.applyPalette(data, palette);
    gif.writeFrame(index, w, h, { palette, delay, repeat: st.loop ? 0 : -1 });
    if (i % 3 === 0) { pb.set(i / frames, 'Frame ' + (i + 1) + ' of ' + frames); await nextFrame(); }
  }
  gif.finish();
  pb.close();
  await shareOrDownload(new File([gif.bytes()], designName() + '.gif', { type: 'image/gif' }));
}
const BITRATE = { std: 0.08, high: 0.16, max: 0.32 };      // bits per pixel per frame
async function exportMp4(st, fromThis) {
  if (!('VideoEncoder' in window) || !('VideoFrame' in window)) { toast('This browser can’t make MP4s; making a WebM instead', 5000); return exportWebm(st, fromThis); }
  const lib = await loadVideoLib();
  await imagesReady();
  const plan = planFor(fromThis);
  const [W, H] = slideSize();
  let w = even(W * st.scale), h = even(H * st.scale);
  const big = Math.max(w, h);
  if (big > 3840) { const k = 3840 / big; w = even(w * k); h = even(h * k); }
  const fps = st.fps;
  const bitrate = Math.round(Math.min(60e6, Math.max(1e6, w * h * fps * BITRATE[st.quality || 'high'])));
  const tries = [['avc', 'avc1.640034'], ['avc', 'avc1.640033'], ['avc', 'avc1.4d0033'], ['avc', 'avc1.42e033'], ['avc', 'avc1.640028'], ['avc', 'avc1.42e028'], ['avc', 'avc1.42e01f'],
    ['vp9', 'vp09.00.40.08'], ['vp9', 'vp09.00.31.08'], ['av1', 'av01.0.08M.08'], ['av1', 'av01.0.05M.08']];
  let pick = null;
  for (const [kind, codec] of tries) {
    const cfg = { codec, width: w, height: h, bitrate, framerate: fps };
    if (kind === 'avc') cfg.avc = { format: 'avc' };
    try { const s = await VideoEncoder.isConfigSupported(cfg); if (s.supported) { pick = [kind, cfg]; break; } } catch (e) { /* the next */ }
  }
  if (!pick) { toast('This browser can’t make MP4s; making a WebM instead', 5000); return exportWebm(st, fromThis); }
  const muxer = new lib.Muxer({ target: new lib.ArrayBufferTarget(), video: { codec: pick[0], width: w, height: h, frameRate: fps }, fastStart: 'in-memory', firstTimestampBehavior: 'offset' });
  let failed = null;
  const enc = new VideoEncoder({ output: (chunk, meta) => muxer.addVideoChunk(chunk, meta), error: (e) => { failed = e; } });
  enc.configure(pick[1]);
  const c = document.createElement('canvas'); c.width = w; c.height = h;
  const ctx = c.getContext('2d');
  const frames = Math.max(1, Math.round(plan.total * fps));
  const pb = progressBox('Making the video');
  for (let i = 0; i < frames; i++) {
    if (pb.cancelled || failed) break;
    ctx.setTransform(1, 0, 0, 1, 0, 0);
    ctx.fillStyle = '#000'; ctx.fillRect(0, 0, w, h);
    drawFilm(ctx, plan, i / fps);
    const fr = new VideoFrame(c, { timestamp: Math.round(i * 1e6 / fps), duration: Math.round(1e6 / fps) });
    enc.encode(fr, { keyFrame: i % (fps * 2) === 0 });
    fr.close();
    while (enc.encodeQueueSize > 6 && !failed) await new Promise((r) => setTimeout(r, 4));
    if (i % 4 === 0) { pb.set(i / frames, 'Frame ' + (i + 1) + ' of ' + frames); await nextFrame(); }
  }
  if (pb.cancelled) { try { enc.close(); } catch (e) { /* */ } toast('Stopped'); return; }
  if (failed) { pb.close(); throw failed; }
  pb.set(1, 'Finishing…');
  await enc.flush();
  enc.close();
  muxer.finalize();
  pb.close();
  const blob = new Blob([muxer.target.buffer], { type: 'video/mp4' });
  await shareOrDownload(new File([blob], designName() + '.mp4', { type: 'video/mp4' }));
  if (pick[0] !== 'avc') toast('Made with ' + pick[0].toUpperCase() + ' (this browser has no H.264): some old players may not open it', 6000);
}
// a WebM recorded while the film plays (works where WebCodecs doesn't)
async function exportWebm(st, fromThis) {
  if (!window.MediaRecorder || !HTMLCanvasElement.prototype.captureStream) { toast('This browser can’t record videos'); return; }
  await imagesReady();
  const plan = planFor(fromThis);
  const [W, H] = slideSize();
  const w = even(W * st.scale), h = even(H * st.scale);
  const c = document.createElement('canvas'); c.width = w; c.height = h;
  const ctx = c.getContext('2d');
  const fps = st.fps || 30;
  const stream = c.captureStream(fps);
  const type = ['video/webm;codecs=vp9', 'video/webm;codecs=vp8', 'video/webm', 'video/mp4'].find((t) => MediaRecorder.isTypeSupported(t));
  if (!type) { toast('This browser can’t record videos'); return; }
  const rec = new MediaRecorder(stream, { mimeType: type, videoBitsPerSecond: Math.round(Math.min(40e6, w * h * fps * BITRATE[st.quality || 'high'])) });
  const chunks = [];
  rec.ondataavailable = (e) => { if (e.data && e.data.size) chunks.push(e.data); };
  const done = new Promise((r) => { rec.onstop = r; });
  const pb = progressBox('Recording the video');
  ctx.fillStyle = '#000'; ctx.fillRect(0, 0, w, h);
  drawFilm(ctx, plan, 0);
  rec.start(500);
  const t0 = performance.now();
  await new Promise((resolve) => {
    const tick = () => {
      const T = (performance.now() - t0) / 1000;
      if (pb.cancelled || T >= plan.total) { resolve(); return; }
      ctx.setTransform(1, 0, 0, 1, 0, 0);
      ctx.fillStyle = '#000'; ctx.fillRect(0, 0, w, h);
      drawFilm(ctx, plan, T);
      pb.set(T / plan.total, fmtT(T) + ' of ' + fmtT(plan.total));
      requestAnimationFrame(tick);
    };
    tick();
  });
  rec.stop();
  await done;
  const cancelled = pb.cancelled;
  if (!pb.done) pb.close();
  if (cancelled && performance.now() - t0 < plan.total * 1000 - 100) { toast('Stopped'); return; }
  const ext = /mp4/.test(type) ? 'mp4' : 'webm';
  await shareOrDownload(new File(chunks, designName() + '.' + ext, { type: type.split(';')[0] }));
}

// ---- a new design (from the File menu) -----------------------------------------------------------------------
function newDesignDialog() {
  const body = el('div', { class: 'newDesign' });
  for (const [g, list] of DESIGN_SIZES) {
    const box = el('div', { class: 'sizes' });
    for (const [, n, w, h] of list) box.append(button([sizeBox(w, h), el('span', { class: 'sn', text: n }), el('span', { class: 'sd', text: w + ' × ' + h })], () => { m.close(); createDesign(n, w, h); }, 'sizeItem'));
    body.append(el('h3', { text: g }), box);
  }
  const m = modal({ title: 'New design', wide: true, body: [body], buttons: [['Cancel', null]] });
}
async function createDesign(name, w, h) {
  try {
    const p = await api('/api/pres', { method: 'POST', headers: keyHeaders(), body: JSON.stringify({ title: 'Untitled ' + name.toLowerCase(), kind: 'design', size: [w, h] }) });
    location.href = '/design#' + p.id;
    location.reload();
  } catch (e) { toast(e.message, 5000); }
}

// ---- putting the page together ------------------------------------------------------------------------------
{
  const baseUI = buildUI;
  buildUI = function () {
    if (!prefs.dInit) { prefs.dInit = 1; prefs.drawer = 'templates'; prefs.panel = window.innerWidth > 1200; prefs.panelTab = 'format'; savePrefs(); }
    prefs.list = true; prefs.notes = false;
    baseUI();
    buildRail();
    refreshDrawer();
    // Play: the whole design, as a film
    const pb = $('presentBtn');
    const nb = pb.cloneNode(false);
    pb.replaceWith(nb);
    nb.replaceChildren(el('span', { text: '▶︎' }), el('span', { class: 'lbl', text: 'Play' }));
    nb.addEventListener('click', () => playDesign(0));
    $('downloadBtn').addEventListener('click', () => downloadDialog());
    $('resizeBtn').addEventListener('click', () => openDrawer('resize'));
    if (isOwner()) $('backBtn').title = 'Pi Notes library';
    // editing shows the page as it is; the timeline's playhead lets go
    $('stage').addEventListener('pointerdown', () => { if (tl.playing) tlStop(); else if (tl.t != null) tlTime(null); }, true);
    // a picture dropped on a frame fills it
    $('stage').addEventListener('drop', (e) => {
      if (!canEdit() || !e.dataTransfer || !e.dataTransfer.files.length) return;
      const files = [...e.dataTransfer.files].filter((f) => /^image\//.test(f.type));
      if (!files.length) return;
      const [x, y] = toSlide(e);
      const hit = hitTop(x, y);
      if (hit && hit.ph === 'pic') { e.preventDefault(); e.stopPropagation(); $('stage').classList.remove('dropping'); insertPictures(files.slice(0, 1), hit.id); }
    }, true);
    document.addEventListener('keydown', (e) => {
      if (inTextField(e) || editing || $('player').hidden === false || document.querySelector('.modalBack')) return;
      if (e.key === ' ' && !e.metaKey && !e.ctrlKey) { e.preventDefault(); tlPlay(); }
    });
    applyDesignPanes();
    titleChanged();
  };
  const baseTb = buildToolbarNow;
  buildToolbarNow = function () {
    baseTb();
    const bar = $('toolbar');
    if (!bar || !canEdit()) return;
    // "New slide" becomes "+ Page"; the design's own buttons go before the panel switch
    const ns = bar.querySelector('button[aria-label^="New slide"]');
    if (ns && ns.parentNode && ns.parentNode.classList.contains('grp')) ns.parentNode.replaceWith(tb('Add a page', () => newSlide('blank'), { icon: 'plus', text: 'Page', title: 'Add a page (' + K('Mod+M') + ')' }));
    const grow = bar.querySelector('.grow');
    const objs = selected();
    const extra = [];
    extra.push(tb('Animate', () => { openDrawer('animate'); }, { icon: 'spark', text: 'Animate', on: prefs.drawer === 'animate', title: 'Animate the page or the chosen' }));
    if (objs.some((o) => o.type === 'shape' && o.text)) extra.push(tb('Text effects', (e) => openMenu(e.currentTarget, TEXT_FX.map(([k, n]) => [n, () => setProps((o) => (o.type === 'shape' ? { tfx: k === 'none' ? null : Object.assign({}, o.tfx || {}, { k }) } : {}), objs), '', false, ((objs[0].tfx || {}).k || 'none') === k])), { text: 'Effects', drop: true }));
    if (objs.length === 1 && objs[0].type === 'chart') extra.push(tb('Chart data', () => openDrawer('charts'), { icon: 'chart', text: 'Data' }));
    extra.push(tb('Position', (e) => openMenu(e.currentTarget, arrangeItems()), { icon: 'layers', text: 'Position', drop: true, disabled: !objs.length }));
    if (grow) for (const x of extra) bar.insertBefore(x, grow);
  };
}
function applyDesignPanes() {
  const t = $('timeline');
  if (!t) return;
  t.classList.toggle('noTracks', prefs.dTl === false);
  t.classList.toggle('noPages', prefs.dPages === false);
  tlBuild();
  setTimeout(() => { if (fitZoom) layoutStage(); else requestRender(); }, 0);
}
applyPanes = (function (base) {
  return function () {
    prefs.list = true; prefs.notes = false;
    base();
    applyDesignPanes();
  };
})(applyPanes);
{
  const baseRole = roleChanged;
  roleChanged = function () { baseRole(); buildRail(); refreshDrawer(); tlBuild(); };
  const baseFormat = formatPanel;
  formatPanel = function (body) {
    if (!selected().length && canEdit()) {
      body.append(sec('Nothing chosen', el('p', { class: 'hint', text: 'Tap something on the page to change how it looks. Or add something from the left:' }),
        el('div', { class: 'iconRow' }, button('Templates', () => openDrawer('templates')), button('Text', () => openDrawer('text')), button('Elements', () => openDrawer('elements')), button('Charts', () => openDrawer('charts')), button('Background', () => openDrawer('background')))));
      return;
    }
    baseFormat(body);
  };
  const baseList2 = slideListChanged;
  slideListChanged = function (force) {
    baseList2(force);
    const ids = order();
    const sc = $('slideCount');
    if (sc) sc.textContent = 'Page ' + (ids.indexOf(curId) + 1) + ' of ' + ids.length + ' · ' + fmtT(filmPlan(0).total);
  };
}
