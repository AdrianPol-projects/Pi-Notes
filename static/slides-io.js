'use strict';
// Pi Notes slides: PowerPoint, PDF, pictures and outlines in and out.
// Everything lives inside slidesIO so nothing here clashes with the other slide scripts; it uses their
// helpers (order, slideView, theme, col, paragraphs, drawSlide, storePicture, change, toast...).

const slidesIO = (() => {
  // ---- small things ------------------------------------------------------------------------------
  const EMU = 12700;                                  // the slide's units are points: 1 pt = 12700 EMU
  const emu = (v) => Math.round((+v || 0) * EMU);
  const fromEmu = (v) => (parseFloat(v) || 0) / EMU;
  const r2 = (v) => Math.round(v * 100) / 100;
  const enc = new TextEncoder();
  const esc = (s) => String(s == null ? '' : s)
    .replace(/[\u0000-\u0008\u000b\u000c\u000e-\u001f￾￿]/g, '')
    .replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
  const NS = {
    a: 'http://schemas.openxmlformats.org/drawingml/2006/main',
    r: 'http://schemas.openxmlformats.org/officeDocument/2006/relationships',
    p: 'http://schemas.openxmlformats.org/presentationml/2006/main',
  };
  const XMLNS = `xmlns:a="${NS.a}" xmlns:r="${NS.r}" xmlns:p="${NS.p}"`;
  const HEAD = '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>\n';
  const REL = 'http://schemas.openxmlformats.org/officeDocument/2006/relationships/';
  const safeName = (s) => (typeof fileSafe === 'function' ? fileSafe(s) : String(s).replace(/[\\/:*?"<>|]+/g, ' ').trim() || 'Presentation');
  const title = () => (typeof presTitle === 'function' ? presTitle() : 'Presentation');
  const busy = (msg) => toast(msg, 60000);
  const done = () => { const t = $('toast'); if (t) t.hidden = true; };

  // ---- zip ---------------------------------------------------------------------------------------
  const CRC = (() => {
    const t = new Uint32Array(256);
    for (let n = 0; n < 256; n++) { let c = n; for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1; t[n] = c >>> 0; }
    return t;
  })();
  function crc32(b) { let c = 0xffffffff; for (let i = 0; i < b.length; i++) c = CRC[(c ^ b[i]) & 255] ^ (c >>> 8); return (c ^ 0xffffffff) >>> 0; }
  async function deflate(data) {
    if (typeof CompressionStream === 'undefined') return null;
    try {
      const s = new Blob([data]).stream().pipeThrough(new CompressionStream('deflate-raw'));
      return new Uint8Array(await new Response(s).arrayBuffer());
    } catch (e) { return null; }
  }
  // files: [{ name, data: string | Uint8Array }] -> a .zip Blob (packed when the browser can)
  async function makeZip(files, type) {
    const parts = [], central = [];
    let off = 0;
    const now = new Date();
    const dtime = (now.getHours() << 11) | (now.getMinutes() << 5) | (now.getSeconds() >> 1);
    const ddate = ((now.getFullYear() - 1980) << 9) | ((now.getMonth() + 1) << 5) | now.getDate();
    for (const f of files) {
      const data = typeof f.data === 'string' ? enc.encode(f.data) : f.data;
      const name = enc.encode(f.name);
      const crc = crc32(data);
      let body = data, method = 0;
      if (data.length > 200 && !/\.(png|jpe?g|gif)$/i.test(f.name)) { const d = await deflate(data); if (d && d.length < data.length) { body = d; method = 8; } }
      const h = new DataView(new ArrayBuffer(30));
      h.setUint32(0, 0x04034b50, true); h.setUint16(4, 20, true); h.setUint16(6, 0x0800, true); h.setUint16(8, method, true);
      h.setUint16(10, dtime, true); h.setUint16(12, ddate, true); h.setUint32(14, crc, true);
      h.setUint32(18, body.length, true); h.setUint32(22, data.length, true); h.setUint16(26, name.length, true);
      parts.push(new Uint8Array(h.buffer), name, body);
      const c = new DataView(new ArrayBuffer(46));
      c.setUint32(0, 0x02014b50, true); c.setUint16(4, 20, true); c.setUint16(6, 20, true); c.setUint16(8, 0x0800, true);
      c.setUint16(10, method, true); c.setUint16(12, dtime, true); c.setUint16(14, ddate, true); c.setUint32(16, crc, true);
      c.setUint32(20, body.length, true); c.setUint32(24, data.length, true); c.setUint16(28, name.length, true); c.setUint32(42, off, true);
      central.push(new Uint8Array(c.buffer), name);
      off += 30 + name.length + body.length;
    }
    const csize = central.reduce((a, b) => a + b.length, 0);
    const e = new DataView(new ArrayBuffer(22));
    e.setUint32(0, 0x06054b50, true); e.setUint16(8, files.length, true); e.setUint16(10, files.length, true);
    e.setUint32(12, csize, true); e.setUint32(16, off, true);
    return new Blob([...parts, ...central, new Uint8Array(e.buffer)], { type: type || 'application/zip' });
  }
  async function unzip(buf) {
    const u8 = new Uint8Array(buf), dv = new DataView(u8.buffer, u8.byteOffset, u8.byteLength);
    let end = -1;
    for (let i = u8.length - 22; i >= Math.max(0, u8.length - 65557); i--) if (dv.getUint32(i, true) === 0x06054b50) { end = i; break; }
    if (end < 0) throw new Error('That isn’t a PowerPoint file');
    const count = dv.getUint16(end + 10, true);
    let p = dv.getUint32(end + 16, true);
    const entries = new Map(), dec = new TextDecoder();
    for (let k = 0; k < count && p + 46 <= u8.length; k++) {
      if (dv.getUint32(p, true) !== 0x02014b50) break;
      const method = dv.getUint16(p + 10, true), csize = dv.getUint32(p + 20, true), usize = dv.getUint32(p + 24, true);
      const nl = dv.getUint16(p + 28, true), xl = dv.getUint16(p + 30, true), cl = dv.getUint16(p + 32, true), at = dv.getUint32(p + 42, true);
      entries.set(dec.decode(u8.subarray(p + 46, p + 46 + nl)), { method, csize, usize, at });
      p += 46 + nl + xl + cl;
    }
    const read = async (name) => {
      const en = entries.get(name);
      if (!en) return null;
      if (en.usize > 300e6) throw new Error('A part of that file is too big');
      const start = en.at + 30 + dv.getUint16(en.at + 26, true) + dv.getUint16(en.at + 28, true);
      const data = u8.subarray(start, start + en.csize);
      if (en.method === 0) return data;
      if (en.method !== 8) throw new Error('That file is packed in a way Pi Notes can’t open');
      if (typeof DecompressionStream === 'undefined') throw new Error('This browser can’t unpack it (an update helps)');
      const out = new Blob([data]).stream().pipeThrough(new DecompressionStream('deflate-raw'));
      return new Uint8Array(await new Response(out).arrayBuffer());
    };
    const text = async (name) => { const d = await read(name); return d ? dec.decode(d) : null; };
    return { names: [...entries.keys()], read, text };
  }
  const parseXml = (s) => new DOMParser().parseFromString(s || '<x/>', 'application/xml');
  const kid = (n, name) => (n ? [...n.children].find((c) => c.localName === name) || null : null);
  const kids = (n, name) => (n ? [...n.children].filter((c) => c.localName === name) : []);
  const deep = (n, name) => (n ? n.getElementsByTagNameNS('*', name)[0] || null : null);
  const deepAll = (n, name) => (n ? [...n.getElementsByTagNameNS('*', name)] : []);
  const path = (n, ...names) => { for (const nm of names) { n = kid(n, nm); if (!n) return null; } return n; };
  const at = (n, name) => (n ? n.getAttribute(name) : null);
  const rid = (n, name) => (n ? n.getAttributeNS(NS.r, name || 'id') || n.getAttribute('r:' + (name || 'id')) : null);
  const num = (v, d) => { const x = parseFloat(v); return Number.isFinite(x) ? x : d; };

  // ---- pictures ----------------------------------------------------------------------------------
  // wait for every picture the slides use, so drawings of them are complete
  function hashesOf(views) {
    const s = new Set();
    for (const v of views) {
      if (v.bg && v.bg.src) s.add(v.bg.src);
      for (const o of v.objs) { if (o.src) s.add(o.src); if (o.fill && o.fill.src) s.add(o.fill.src); }
    }
    return [...s];
  }
  async function ensureImages(hashes) {
    await Promise.all(hashes.map(async (h) => {
      imgFor(h);
      const e = imgCache.get(h);
      if (e && e.p) { try { await e.p; } catch (x) { /* drawn as missing */ } }
    }));
  }
  const canvasBlob = (c, type, q) => new Promise((res) => c.toBlob((b) => res(b), type || 'image/png', q));
  async function canvasBytes(c, type, q) { const b = await canvasBlob(c, type, q); return new Uint8Array(await b.arrayBuffer()); }
  function allViews() { return order().map((id, i) => ({ id, i, v: slideView(id) })).filter((x) => x.v); }
  function renderSlide(v, i, width, env) { return slideCanvas(v, Object.assign({}, env, { index: i }), width); }

  // ================================================================================================
  // PowerPoint out
  // ================================================================================================
  const hex = (h) => (h || '#000000').slice(1).toUpperCase();
  function clr(c, th, alpha) {
    const h = col(c, th);
    if (!h) return null;
    const a = alpha != null && alpha < 0.999 ? `<a:alpha val="${Math.round(Math.max(0, alpha) * 100000)}"/>` : '';
    return `<a:srgbClr val="${hex(h)}">${a}</a:srgbClr>`;
  }
  const solid = (c, th, alpha) => { const x = clr(c, th, alpha); return x ? `<a:solidFill>${x}</a:solidFill>` : '<a:noFill/>'; };
  function gradXml(fill, th, op) {
    const stops = [[0, fill.c1 || '#ffffff']];
    if (fill.mid) stops.push([50000, fill.mid]);
    stops.push([100000, fill.c2 || '#000000']);
    const gs = stops.map(([p, c]) => `<a:gs pos="${p}">${clr(c, th, op) || '<a:srgbClr val="FFFFFF"/>'}</a:gs>`).join('');
    const how = fill.kind === 'radial'
      ? '<a:path path="circle"><a:fillToRect l="50000" t="50000" r="50000" b="50000"/></a:path>'
      : `<a:lin ang="${Math.round((((fill.a != null ? fill.a : 90) - 90) % 360 + 360) % 360 * 60000)}" scaled="0"/>`;
    return `<a:gradFill rotWithShape="1"><a:gsLst>${gs}</a:gsLst>${how}</a:gradFill>`;
  }
  // the part of a picture to show so it covers a w x h box
  function coverRect(iw, ih, w, h) {
    if (!iw || !ih || !w || !h) return '';
    const ar = iw / ih, br = w / h;
    if (Math.abs(ar - br) < 0.001) return '';
    if (ar > br) { const cut = Math.round((1 - br / ar) / 2 * 100000); return `<a:srcRect l="${cut}" r="${cut}"/>`; }
    const cut = Math.round((1 - ar / br) / 2 * 100000);
    return `<a:srcRect t="${cut}" b="${cut}"/>`;
  }
  function fillXml(fill, th, op, X, w, h) {
    op = op != null ? op : 1;
    if (!fill || fill.t === 'none') return '<a:noFill/>';
    if (fill.t === 'grad') return gradXml(fill, th, op);
    if (fill.t === 'img') {
      const pic = X.picture(fill.src);
      if (!pic) return '<a:noFill/>';
      const fit = fill.fit || 'cover';
      const stretch = fit === 'tile' ? '<a:tile tx="0" ty="0" sx="100000" sy="100000" flip="none" algn="tl"/>' : '<a:stretch><a:fillRect/></a:stretch>';
      const src = fit === 'cover' ? coverRect(pic.w, pic.h, w, h) : '';
      const alpha = op < 0.999 ? `<a:alphaModFix amt="${Math.round(op * 100000)}"/>` : '';
      return `<a:blipFill dpi="0" rotWithShape="1"><a:blip r:embed="${pic.rid}">${alpha}</a:blip>${src}${stretch}</a:blipFill>`;
    }
    return solid(fill.c, th, (fill.op != null ? fill.op : 1) * op);
  }
  const DASH = { dash: 'dash', dot: 'sysDot', dashdot: 'dashDot', longdash: 'lgDash' };
  const ENDS = { arrow: 'arrow', triangle: 'triangle', stealth: 'stealth', oval: 'oval', diamond: 'diamond' };
  function lnXml(line, th, op, fallback) {
    if (!line) line = fallback;
    if (!line || line.none) return '<a:ln><a:noFill/></a:ln>';
    const w = line.w != null ? line.w : 1;
    const c = clr(line.c || '@text', th, (line.op != null ? line.op : 1) * (op != null ? op : 1));
    if (!c) return '<a:ln><a:noFill/></a:ln>';
    const size = { s: 'sm', m: 'med', l: 'lg' }[line.hs || 'm'] || 'med';
    const end = (tag, k) => (k && k !== 'none' ? `<a:${tag} type="${ENDS[k] || 'triangle'}" w="${size}" len="${size}"/>` : '');
    const join = line.join === 'miter' ? '<a:miter lim="800000"/>' : line.join === 'bevel' ? '<a:bevel/>' : '<a:round/>';
    return `<a:ln w="${emu(w)}" cap="rnd"><a:solidFill>${c}</a:solidFill>${DASH[line.dash] ? `<a:prstDash val="${DASH[line.dash]}"/>` : ''}${join}${end('headEnd', line.head)}${end('tailEnd', line.tail)}</a:ln>`;
  }
  function shadowXml(s, th) {
    if (!s) return '';
    const x = s.x != null ? s.x : 3, y = s.y != null ? s.y : 3;
    const dist = Math.hypot(x, y), dir = ((Math.atan2(y, x) * 180 / Math.PI) + 360) % 360;
    return `<a:effectLst><a:outerShdw blurRad="${emu(s.b != null ? s.b : 8)}" dist="${emu(dist)}" dir="${Math.round(dir * 60000)}" algn="ctr" rotWithShape="0">${clr(s.c || '#000000', th, s.a != null ? s.a : 0.35) || '<a:srgbClr val="000000"/>'}</a:outerShdw></a:effectLst>`;
  }
  const xfrmXml = (o, tag, x, y, w, h) => {
    const rot = o.rot ? ` rot="${Math.round(((o.rot % 360) + 360) % 360 * 60000)}"` : '';
    const flip = (o.flipH ? ' flipH="1"' : '') + (o.flipV ? ' flipV="1"' : '');
    return `<${tag}${rot}${flip}><a:off x="${emu(x != null ? x : o.x)}" y="${emu(y != null ? y : o.y)}"/><a:ext cx="${Math.max(1, emu(w != null ? w : o.w))}" cy="${Math.max(1, emu(h != null ? h : o.h))}"/></${tag}>`;
  };

  // text: a delta and the box's look -> <a:p> paragraphs
  function capsOf(v) { return v === 'uppercase' || v === 'all' ? 'all' : v === 'small' || v === 'small-caps' ? 'small' : null; }
  function rPrXml(a, look, th, X, tag, scale) {
    const size = (a.size ? parseFloat(a.size) : look.s) * (scale || 1);
    const at = [`lang="en-GB"`, `sz="${Math.max(100, Math.min(400000, Math.round(size * 100)))}"`];
    const b = a.bold != null ? !!a.bold : look.b, i = a.italic != null ? !!a.italic : look.i;
    at.push(`b="${b ? 1 : 0}"`, `i="${i ? 1 : 0}"`);
    if (a.underline) at.push('u="sng"');
    if (a.strike) at.push('strike="sngStrike"');
    if (a.script === 'super') at.push('baseline="30000"'); else if (a.script === 'sub') at.push('baseline="-25000"');
    const cp = capsOf(a.caps || look.caps);
    if (cp) at.push(`cap="${cp}"`);
    at.push('dirty="0"');
    let inner = '';
    const c = clr(a.color || look.c, th);
    if (c) inner += `<a:solidFill>${c}</a:solidFill>`;
    if (a.background) { const hl = clr(a.background, th); if (hl) inner += `<a:highlight>${hl}</a:highlight>`; }
    const f = a.font || look.f;
    if (f) inner += `<a:latin typeface="${esc(f)}"/><a:ea typeface="${esc(f)}"/><a:cs typeface="${esc(f)}"/>`;
    if (a.link && X) { const r = X.link(a.link); if (r) inner += `<a:hlinkClick r:id="${r}"/>`; }
    return `<${tag || 'a:rPr'} ${at.join(' ')}>${inner}</${tag || 'a:rPr'}>`;
  }
  const NUMS = ['arabicPeriod', 'alphaLcPeriod', 'romanLcPeriod'];
  function parasXml(delta, look, th, X, scale) {
    const out = [];
    for (const para of paragraphs(delta)) {
      const pa = para.a;
      const lvl = Math.max(0, Math.min(8, parseInt(pa.indent, 10) || 0));
      const s = look.s * (scale || 1);
      const at = [];
      const al = { center: 'ctr', right: 'r', justify: 'just' }[pa.align || look.al] || 'l';
      at.push(`algn="${al}"`);
      if (lvl) at.push(`lvl="${lvl}"`);
      let inner = '';
      const lh = parseFloat(pa.lh || look.lh || 0);
      if (lh) inner += `<a:lnSpc><a:spcPct val="${Math.round(lh / 1.2 * 100000)}"/></a:lnSpc>`;
      inner += `<a:spcBef><a:spcPts val="${Math.round((parseFloat(pa.sb) || 0) * 100)}"/></a:spcBef>`;
      if (pa.sa) inner += `<a:spcAft><a:spcPts val="${Math.round(parseFloat(pa.sa) * 100)}"/></a:spcAft>`;
      if (pa.list) {
        at.push(`marL="${emu(1.5 * s + lvl * 3 * s)}"`, `indent="${-emu(1.5 * s)}"`);
        if (pa.list === 'ordered') inner += `<a:buFontTx/><a:buAutoNum type="${NUMS[lvl % 3]}"/>`;
        else inner += `<a:buFont typeface="Arial"/><a:buChar char="${pa.list === 'checked' ? '☑' : pa.list === 'unchecked' ? '☐' : lvl % 2 ? '◦' : '•'}"/>`;
      } else {
        at.push(`marL="${emu(lvl * 3 * s)}"`, 'indent="0"');
        inner += '<a:buNone/>';
      }
      let runs = '';
      for (const r of para.runs) {
        // tabs and line breaks inside a run
        const bits = r.t.split('\u000b');
        bits.forEach((t, k) => {
          if (k) runs += `<a:br>${rPrXml(r.a, look, th, null, 'a:rPr', scale)}</a:br>`;
          if (t) runs += `<a:r>${rPrXml(r.a, look, th, X, 'a:rPr', scale)}<a:t>${esc(t)}</a:t></a:r>`;
        });
      }
      const endA = para.runs.length ? para.runs[para.runs.length - 1].a : {};
      out.push(`<a:p><a:pPr ${at.join(' ')}>${inner}</a:pPr>${runs}${rPrXml(endA, look, th, null, 'a:endParaRPr', scale)}</a:p>`);
    }
    return out.join('');
  }
  function bodyPrXml(o) {
    const ins = insetOf(o);
    const anchor = { top: 't', middle: 'ctr', bottom: 'b' }[o.va || (o.tb ? 'top' : 'middle')] || 'ctr';
    const fit = o.fit === 'shrink' ? '<a:normAutofit/>' : o.fit === 'grow' || o.tb ? '<a:spAutoFit/>' : '<a:noAutofit/>';
    return `<a:bodyPr wrap="square" lIns="${emu(ins[0])}" tIns="${emu(ins[1])}" rIns="${emu(ins[2])}" bIns="${emu(ins[3])}" rtlCol="0" anchor="${anchor}">${fit}</a:bodyPr>`;
  }

  // one object -> its PowerPoint XML (X: the slide being written: ids, pictures, links)
  function nvPr(X, name, o, extra) {
    const id = X.nextId();
    const descr = o.alt ? ` descr="${esc(o.alt)}"` : '';
    const hidden = o.hidden ? ' hidden="1"' : '';
    let link = '';
    if (o.href) { const r = X.objLink(o.href); if (r) link = r; }
    return `<p:cNvPr id="${id}" name="${esc(name)} ${id}"${descr}${hidden}>${link}</p:cNvPr>${extra || ''}`;
  }
  function phXml(o) {
    if (o.ph === 'title') return '<p:nvPr><p:ph type="title"/></p:nvPr>';
    if (o.ph === 'ctrTitle') return '<p:nvPr><p:ph type="ctrTitle"/></p:nvPr>';
    return '<p:nvPr/>';
  }
  function avXml(o) {
    if ((o.shape === 'roundRect' || o.shape === 'round2SameRect') && o.rad != null) return `<a:avLst><a:gd name="adj" fmla="val ${Math.round(o.rad * 100000)}"/></a:avLst>`;
    if (/Callout$/.test(o.shape || '') && Array.isArray(o.tail)) return `<a:avLst><a:gd name="adj1" fmla="val ${Math.round(o.tail[0] * 100000)}"/><a:gd name="adj2" fmla="val ${Math.round(o.tail[1] * 100000)}"/></a:avLst>`;
    return '<a:avLst/>';
  }
  function geomXml(o, kind) {
    const k = kind || o.shape || 'rect';
    if (k === 'custom' && Array.isArray(o.path)) {
      const W = 100000, H = 100000, pt = (x, y) => `<a:pt x="${Math.round(x * W)}" y="${Math.round(y * H)}"/>`;
      let d = '';
      for (const c of o.path) {
        const v = c.slice(1);
        if (c[0] === 'M') d += `<a:moveTo>${pt(v[0], v[1])}</a:moveTo>`;
        else if (c[0] === 'L') d += `<a:lnTo>${pt(v[0], v[1])}</a:lnTo>`;
        else if (c[0] === 'C') d += `<a:cubicBezTo>${pt(v[0], v[1])}${pt(v[2], v[3])}${pt(v[4], v[5])}</a:cubicBezTo>`;
        else if (c[0] === 'Q') d += `<a:quadBezTo>${pt(v[0], v[1])}${pt(v[2], v[3])}</a:quadBezTo>`;
        else if (c[0] === 'Z') d += '<a:close/>';
      }
      return `<a:custGeom><a:avLst/><a:gdLst/><a:ahLst/><a:cxnLst/><a:rect l="0" t="0" r="r" b="b"/><a:pathLst><a:path w="${W}" h="${H}">${d}</a:path></a:pathLst></a:custGeom>`;
    }
    return `<a:prstGeom prst="${esc(SHAPES[k] ? k : 'rect')}">${avXml(o)}</a:prstGeom>`;
  }
  function shapeXml(o, th, X) {
    const op = o.op != null ? o.op : 1;
    const def = shapeDef(o.shape);
    const look = textLook(o, th);
    const fill = def.open ? '<a:noFill/>' : fillXml(o.fill, th, op, X, o.w, o.h);
    const line = lnXml(o.line, th, op, def.open ? { c: '@text', w: 2 } : null);
    const tb = o.tb ? ' txBox="1"' : '';
    const text = `<p:txBody>${bodyPrXml(o)}<a:lstStyle/>${parasXml(o.text || [], look, th, X)}</p:txBody>`;
    return `<p:sp><p:nvSpPr>${nvPr(X, o.ph ? 'Title' : o.tb ? 'Text' : 'Shape', o)}<p:cNvSpPr${tb}/>${phXml(o)}</p:nvSpPr>`
      + `<p:spPr>${xfrmXml(o, 'a:xfrm')}${geomXml(o)}${fill}${line}${shadowXml(o.shadow, th)}</p:spPr>${text}</p:sp>`;
  }
  function lineXml(o, th, X) {
    const x = Math.min(o.x, o.x + o.w), y = Math.min(o.y, o.y + o.h);
    const g = { flipH: o.w < 0, flipV: o.h < 0 };
    const prst = o.conn === 'elbow' ? 'bentConnector3' : o.conn === 'curve' ? 'curvedConnector3' : 'straightConnector1';
    const line = Object.assign({ c: '@text', w: 2 }, o.line || {});
    return `<p:cxnSp><p:nvCxnSpPr>${nvPr(X, 'Line', o)}<p:cNvCxnSpPr/><p:nvPr/></p:nvCxnSpPr>`
      + `<p:spPr>${xfrmXml(g, 'a:xfrm', x, y, Math.abs(o.w), Math.abs(o.h))}<a:prstGeom prst="${prst}"><a:avLst/></a:prstGeom><a:noFill/>${lnXml(line, th, o.op)}${shadowXml(o.shadow, th)}</p:spPr></p:cxnSp>`;
  }
  function picXml(o, th, X, pic, box) {
    const b = box || o;
    const op = o.op != null ? o.op : 1;
    const crop = o.crop && !box ? `<a:srcRect${['l', 't', 'r', 'b'].map((k) => (o.crop[k] ? ` ${k}="${Math.round(o.crop[k] * 100000)}"` : '')).join('')}/>` : '';
    const alpha = op < 0.999 ? `<a:alphaModFix amt="${Math.round(op * 100000)}"/>` : '';
    const geom = box ? '<a:prstGeom prst="rect"><a:avLst/></a:prstGeom>'
      : o.mask ? geomXml(Object.assign({}, o, { shape: o.mask })) : o.rad ? `<a:prstGeom prst="roundRect"><a:avLst><a:gd name="adj" fmla="val ${Math.round(o.rad * 100000)}"/></a:avLst></a:prstGeom>` : '<a:prstGeom prst="rect"><a:avLst/></a:prstGeom>';
    const line = box ? '<a:ln><a:noFill/></a:ln>' : lnXml(o.line, th, op);
    return `<p:pic><p:nvPicPr>${nvPr(X, 'Picture', o)}<p:cNvPicPr><a:picLocks noChangeAspect="1"/></p:cNvPicPr><p:nvPr/></p:nvPicPr>`
      + `<p:blipFill><a:blip r:embed="${pic.rid}">${alpha}</a:blip>${crop}<a:stretch><a:fillRect/></a:stretch></p:blipFill>`
      + `<p:spPr>${xfrmXml(Object.assign({}, o, box ? { flipH: false, flipV: false } : {}), 'a:xfrm', b.x, b.y, b.w, b.h)}${geom}${line}${box ? '' : shadowXml(o.shadow, th)}</p:spPr></p:pic>`;
  }
  function tableXml(o, th, X) {
    const L = tableLayout(o, th);
    const look = L.look;
    const bw = look.bw > 0 && look.border ? emu(look.bw) : 0;
    const border = (tag, outer) => {
      const c = outer ? look.outer : look.border;
      const w = outer ? (look.outer ? emu(Math.max(1, look.bw)) : 0) : bw;
      return w && c ? `<a:${tag} w="${w}"><a:solidFill><a:srgbClr val="${hex(c)}"/></a:solidFill></a:${tag}>` : `<a:${tag} w="0"><a:noFill/></a:${tag}>`;
    };
    let rows = '';
    L.rows.forEach((row, ri) => {
      let cells = '';
      row.cells.forEach((c, ci) => {
        let fill = c.cell.fill ? col(c.cell.fill, th) : null;
        if (!fill) {
          if (c.headRow) fill = look.headFill;
          else if (c.lastRow) fill = col((o.ts && o.ts.c ? o.ts.c : '@a1') + '+60', th);
          else if (look.band && ri % 2 === (look.head ? 1 : 0)) fill = look.bandFill;
          else fill = look.plainFill || col((o.ts && o.ts.c ? o.ts.c : '@a1') + '+90', th);
        }
        const clook = textLook(c.cellObj, th);
        const anchor = { middle: 'ctr', bottom: 'b' }[c.cell.va] || 't';
        const lines = border('lnL', ci === 0) + border('lnR', ci === row.cells.length - 1) + border('lnT', ri === 0) + border('lnB', ri === L.rows.length - 1);
        cells += `<a:tc><a:txBody><a:bodyPr/><a:lstStyle/>${parasXml(c.cell.text || [], clook, th, X)}</a:txBody>`
          + `<a:tcPr marL="91440" marR="91440" marT="45720" marB="45720" anchor="${anchor}">${lines}${fill ? `<a:solidFill><a:srgbClr val="${hex(fill)}"/></a:solidFill>` : '<a:noFill/>'}</a:tcPr></a:tc>`;
      });
      rows += `<a:tr h="${emu(row.h)}">${cells}</a:tr>`;
    });
    const grid = L.xs.slice(1).map((x, i) => `<a:gridCol w="${emu(x - L.xs[i])}"/>`).join('');
    return `<p:graphicFrame><p:nvGraphicFramePr>${nvPr(X, 'Table', o)}<p:cNvGraphicFramePr><a:graphicFrameLocks noGrp="1"/></p:cNvGraphicFramePr><p:nvPr/></p:nvGraphicFramePr>`
      + `${xfrmXml({}, 'p:xfrm', o.x, o.y, o.w, L.h)}<a:graphic><a:graphicData uri="http://schemas.openxmlformats.org/drawingml/2006/table">`
      + `<a:tbl><a:tblPr firstRow="${look.head ? 1 : 0}" bandRow="${look.band ? 1 : 0}"/><a:tblGrid>${grid}</a:tblGrid>${rows}</a:tbl></a:graphicData></a:graphic></p:graphicFrame>`;
  }
  // charts and drawings go across as pictures of themselves
  function objectPicture(o, env) {
    const pad = o.shadow ? 24 : 4;
    const b = o.type === 'line' ? { x: Math.min(o.x, o.x + o.w), y: Math.min(o.y, o.y + o.h), w: Math.abs(o.w), h: Math.abs(o.h) } : { x: o.x, y: o.y, w: o.w, h: o.h };
    const k = Math.min(3, 2400 / Math.max(b.w + pad * 2, b.h + pad * 2, 1));
    const c = document.createElement('canvas');
    c.width = Math.max(1, Math.round((b.w + pad * 2) * k)); c.height = Math.max(1, Math.round((b.h + pad * 2) * k));
    const ctx = c.getContext('2d');
    ctx.setTransform(k, 0, 0, k, 0, 0);
    ctx.translate(pad - b.x, pad - b.y);
    drawObject(ctx, Object.assign({}, o, { rot: 0, hidden: false }), Object.assign({}, env, { px: k }));
    return { canvas: c, box: { x: b.x - pad, y: b.y - pad, w: b.w + pad * 2, h: b.h + pad * 2 } };
  }

  function themeXml(th, name) {
    const c = (k) => hex(col('@' + k, th) || '#000000');
    const fonts = (f) => `<a:latin typeface="${esc(f)}"/><a:ea typeface=""/><a:cs typeface=""/>`;
    return HEAD + `<a:theme xmlns:a="${NS.a}" name="${esc(name)}"><a:themeElements>`
      + `<a:clrScheme name="${esc(name)}"><a:dk1><a:srgbClr val="${c('text')}"/></a:dk1><a:lt1><a:srgbClr val="${c('bg')}"/></a:lt1>`
      + `<a:dk2><a:srgbClr val="${c('dark')}"/></a:dk2><a:lt2><a:srgbClr val="${c('light')}"/></a:lt2>`
      + [1, 2, 3, 4, 5, 6].map((i) => `<a:accent${i}><a:srgbClr val="${c('a' + i)}"/></a:accent${i}>`).join('')
      + `<a:hlink><a:srgbClr val="${c('link')}"/></a:hlink><a:folHlink><a:srgbClr val="${c('a5')}"/></a:folHlink></a:clrScheme>`
      + `<a:fontScheme name="${esc(name)}"><a:majorFont>${fonts(th.hf || 'Calibri Light')}</a:majorFont><a:minorFont>${fonts(th.bf || 'Calibri')}</a:minorFont></a:fontScheme>`
      + '<a:fmtScheme name="Office"><a:fillStyleLst><a:solidFill><a:schemeClr val="phClr"/></a:solidFill><a:solidFill><a:schemeClr val="phClr"/></a:solidFill><a:solidFill><a:schemeClr val="phClr"/></a:solidFill></a:fillStyleLst>'
      + '<a:lnStyleLst><a:ln w="6350"><a:solidFill><a:schemeClr val="phClr"/></a:solidFill></a:ln><a:ln w="12700"><a:solidFill><a:schemeClr val="phClr"/></a:solidFill></a:ln><a:ln w="19050"><a:solidFill><a:schemeClr val="phClr"/></a:solidFill></a:ln></a:lnStyleLst>'
      + '<a:effectStyleLst><a:effectStyle><a:effectLst/></a:effectStyle><a:effectStyle><a:effectLst/></a:effectStyle><a:effectStyle><a:effectLst/></a:effectStyle></a:effectStyleLst>'
      + '<a:bgFillStyleLst><a:solidFill><a:schemeClr val="phClr"/></a:solidFill><a:solidFill><a:schemeClr val="phClr"/></a:solidFill><a:solidFill><a:schemeClr val="phClr"/></a:solidFill></a:bgFillStyleLst></a:fmtScheme>'
      + '</a:themeElements><a:objectDefaults/><a:extraClrSchemeLst/></a:theme>';
  }
  const lvlStyle = (sz, extra) => `<a:lvl1pPr marL="0" indent="0" algn="l" defTabSz="914400">${extra || '<a:buNone/>'}<a:defRPr sz="${sz}" kern="1200"><a:solidFill><a:schemeClr val="tx1"/></a:solidFill><a:latin typeface="+mn-lt"/><a:ea typeface="+mn-ea"/><a:cs typeface="+mn-cs"/></a:defRPr></a:lvl1pPr>`;
  function bgXml(bg, th, X, W, H) {
    if (!bg) return '';
    let fill;
    if (bg.t === 'img') {
      const pic = X.picture(bg.src, bg.fx);
      if (!pic) return '';
      const fit = bg.fit || 'cover';
      const alpha = bg.op != null && bg.op < 1 ? `<a:alphaModFix amt="${Math.round(bg.op * 100000)}"/>` : '';
      fill = `<a:blipFill dpi="0" rotWithShape="1"><a:blip r:embed="${pic.rid}">${alpha}</a:blip>${fit === 'cover' ? coverRect(pic.w, pic.h, W, H) : ''}${fit === 'tile' ? '<a:tile tx="0" ty="0" sx="100000" sy="100000" flip="none" algn="tl"/>' : '<a:stretch><a:fillRect/></a:stretch>'}</a:blipFill>`;
    } else fill = fillXml(bg.t ? bg : { t: 'solid', c: '#ffffff' }, th, 1, X, W, H);
    return `<p:bg><p:bgPr>${fill}<a:effectLst/></p:bgPr></p:bg>`;
  }
  function decorXml(th, X, W, H) {
    if (!th.decor) return '';
    return th.decor.filter((d) => !d.only).map((d) => shapeXml({ type: 'shape', shape: d.s, x: d.x * W, y: d.y * H, w: d.w * W, h: d.h * H, op: d.op, fill: d.c === 'none' ? { t: 'none' } : { t: 'solid', c: d.c }, line: d.ln ? { c: d.ln, w: d.lw || 1 } : { none: true }, text: [] }, th, X)).join('');
  }
  const spTree = (inner) => `<p:spTree><p:nvGrpSpPr><p:cNvPr id="1" name=""/><p:cNvGrpSpPr/><p:nvPr/></p:nvGrpSpPr><p:grpSpPr><a:xfrm><a:off x="0" y="0"/><a:ext cx="0" cy="0"/><a:chOff x="0" y="0"/><a:chExt cx="0" cy="0"/></a:xfrm></p:grpSpPr>${inner}</p:spTree>`;
  const relsXml = (list) => HEAD + '<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">'
    + list.map((r) => `<Relationship Id="${r.id}" Type="${REL}${r.type}" Target="${esc(r.target)}"${r.ext ? ' TargetMode="External"' : ''}/>`).join('') + '</Relationships>';
  const TRANS_OUT = {
    fade: () => '<p:fade/>', fadeBlack: () => '<p:fade thruBlk="1"/>', push: (d) => `<p:push dir="${d}"/>`, wipe: (d) => `<p:wipe dir="${d}"/>`,
    cover: (d) => `<p:cover dir="${d}"/>`, slide: (d) => `<p:cover dir="${d}"/>`, uncover: (d) => `<p:pull dir="${d}"/>`, split: () => '<p:split orient="horz" dir="out"/>',
    zoom: () => '<p:zoom/>', circle: () => '<p:circle/>', clock: () => '<p:wheel spokes="1"/>', blinds: () => '<p:blinds dir="horz"/>', flip: () => '<p:fade/>', dissolve: () => '<p:dissolve/>',
  };
  function transitionXml(v) {
    const tr = v.tr || {};
    const make = TRANS_OUT[tr.k];
    if (!make && !v.adv) return '';
    const d = { left: 'l', right: 'r', up: 'u', down: 'd' }[tr.dir || 'left'] || 'l';
    const dur = tr.d || 0.6;
    const spd = dur < 0.6 ? 'fast' : dur < 1.2 ? 'med' : 'slow';
    const adv = v.adv ? ` advTm="${Math.round(v.adv * 1000)}"` : '';
    return `<p:transition spd="${spd}"${adv}>${make ? make(d) : ''}</p:transition>`;
  }
  function footerXml(info, v, i, th, X, W, H) {
    const f = info;
    if (!f || !(f.text || f.num || f.date) || (f.skipTitle && v.layout === 'title')) return '';
    const look = { f: th.bf, s: 12, c: '@text', b: false, i: false, al: 'left', lh: 1.2 };
    const box = (x, w, al, inner) => {
      const id = X.nextId();
      return `<p:sp><p:nvSpPr><p:cNvPr id="${id}" name="Footer ${id}"/><p:cNvSpPr txBox="1"/><p:nvPr/></p:nvSpPr><p:spPr><a:xfrm><a:off x="${emu(x)}" y="${emu(H - 32)}"/><a:ext cx="${emu(w)}" cy="${emu(20)}"/></a:xfrm><a:prstGeom prst="rect"><a:avLst/></a:prstGeom><a:noFill/></p:spPr>`
        + `<p:txBody><a:bodyPr wrap="square" lIns="0" tIns="0" rIns="0" bIns="0" anchor="ctr"><a:noAutofit/></a:bodyPr><a:lstStyle/><a:p><a:pPr algn="${al}"><a:buNone/></a:pPr>${inner}</a:p></p:txBody></p:sp>`;
    };
    const rpr = rPrXml({ color: '@text' }, look, th, null).replace('<a:solidFill><a:srgbClr', '<a:solidFill><a:srgbClr').replace(/<a:srgbClr val="([0-9A-F]{6})">/, '<a:srgbClr val="$1"><a:alpha val="70000"/>');
    let out = '';
    if (f.date) out += box(36, W * 0.3, 'l', `<a:r>${rpr}<a:t>${esc(f.dateText || new Date().toLocaleDateString())}</a:t></a:r>`);
    if (f.text) out += box(W * 0.25, W * 0.5, 'ctr', `<a:r>${rpr}<a:t>${esc(f.text)}</a:t></a:r>`);
    if (f.num) out += box(W - 36 - 120, 120, 'r', `<a:fld id="{B6F15528-21DE-4FAA-801E-634DDDAF4B2B}" type="slidenum">${rpr}<a:t>${i + 1}</a:t></a:fld>`);
    return out;
  }
  function notesXml(delta, X) {
    const look = { f: 'Calibri', s: 12, c: '#000000', b: false, i: false, al: 'left', lh: 1.2 };
    const th = theme();
    return HEAD + `<p:notes ${XMLNS}><p:cSld>${spTree(
      '<p:sp><p:nvSpPr><p:cNvPr id="2" name="Slide Image 1"/><p:cNvSpPr><a:spLocks noGrp="1" noRot="1" noChangeAspect="1"/></p:cNvSpPr><p:nvPr><p:ph type="sldImg"/></p:nvPr></p:nvSpPr><p:spPr/></p:sp>'
      + `<p:sp><p:nvSpPr><p:cNvPr id="3" name="Notes Placeholder 2"/><p:cNvSpPr><a:spLocks noGrp="1"/></p:cNvSpPr><p:nvPr><p:ph type="body" idx="1"/></p:nvPr></p:nvSpPr><p:spPr/><p:txBody><a:bodyPr/><a:lstStyle/>${parasXml(delta, look, th, X)}</p:txBody></p:sp>`)}</p:cSld><p:clrMapOvr><a:masterClrMapping/></p:clrMapOvr></p:notes>`;
  }
  function notesMasterXml() {
    const ph = (id, name, type, x, y, w, h) => `<p:sp><p:nvSpPr><p:cNvPr id="${id}" name="${name}"/><p:cNvSpPr><a:spLocks noGrp="1"/></p:cNvSpPr><p:nvPr><p:ph type="${type}"${type === 'body' ? ' idx="1"' : ''}/></p:nvPr></p:nvSpPr><p:spPr><a:xfrm><a:off x="${x}" y="${y}"/><a:ext cx="${w}" cy="${h}"/></a:xfrm><a:prstGeom prst="rect"><a:avLst/></a:prstGeom></p:spPr>${type === 'body' ? '<p:txBody><a:bodyPr/><a:lstStyle/><a:p><a:r><a:rPr lang="en-GB"/><a:t>Notes</a:t></a:r></a:p></p:txBody>' : ''}</p:sp>`;
    return HEAD + `<p:notesMaster ${XMLNS}><p:cSld><p:bg><p:bgRef idx="1001"><a:schemeClr val="bg1"/></p:bgRef></p:bg>${spTree(ph(2, 'Slide Image', 'sldImg', 685800, 1143000, 5486400, 3086100) + ph(3, 'Notes', 'body', 685800, 4400550, 5486400, 3600450))}</p:cSld>`
      + '<p:clrMap bg1="lt1" tx1="dk1" bg2="lt2" tx2="dk2" accent1="accent1" accent2="accent2" accent3="accent3" accent4="accent4" accent5="accent5" accent6="accent6" hlink="hlink" folHlink="folHlink"/>'
      + `<p:notesStyle>${lvlStyle(1200)}</p:notesStyle></p:notesMaster>`;
  }

  async function exportPptx() {
    const views = allViews();
    if (!views.length) { toast('There are no slides'); return; }
    busy('Making the PowerPoint file…');
    try {
      const th = theme();
      const [W, H] = slideSize();
      await ensureImages(hashesOf(views.map((x) => x.v)));
      const env = renderEnv({ hints: false });
      const files = [];
      const media = new Map();             // picture hash -> { path, w, h }
      let mediaN = 0;
      const addMedia = async (key, makeBytes) => {
        if (media.has(key)) return media.get(key);
        const m = await makeBytes();
        if (!m) { media.set(key, null); return null; }
        mediaN++;
        const ext = m.type === 'image/jpeg' ? 'jpeg' : m.type === 'image/gif' ? 'gif' : 'png';
        const e = { path: 'media/image' + mediaN + '.' + ext, w: m.w, h: m.h };
        files.push({ name: 'ppt/' + e.path, data: m.bytes });
        media.set(key, e);
        return e;
      };
      // a stored picture as bytes PowerPoint takes (PNG, JPEG or GIF), with its own effects already applied
      const pictureBytes = async (hash, fx) => {
        const e = imgCache.get(hash);
        const img = e && e.img;
        if (!img) return null;
        const hasFx = fx && Object.keys(fx).some((k) => fx[k]);
        if (!hasFx) {
          try {
            const blob = await assetBlob(hash);
            const type = blob.type;
            if (type === 'image/png' || type === 'image/jpeg' || type === 'image/gif') return { bytes: new Uint8Array(await blob.arrayBuffer()), type, w: img.naturalWidth, h: img.naturalHeight };
          } catch (x) { /* drawn below */ }
        }
        const src = hasFx ? filtered(img, fx, hash) : img;
        const c = document.createElement('canvas');
        c.width = src.naturalWidth || src.width; c.height = src.naturalHeight || src.height;
        c.getContext('2d').drawImage(src, 0, 0);
        return { bytes: await canvasBytes(c, 'image/png'), type: 'image/png', w: c.width, h: c.height };
      };
      const ctypes = new Set();
      const slideIds = [];
      const presRels = [{ id: 'rId1', type: 'slideMaster', target: 'slideMasters/slideMaster1.xml' }];
      // the master: the theme's background and decorations, and the title and text styles
      {
        let nextId = 1;
        const X = { nextId: () => ++nextId, picture: () => null, link: () => null, objLink: () => '' };
        const master = HEAD + `<p:sldMaster ${XMLNS}><p:cSld>${bgXml(th.bg, th, X, W, H)}${spTree(
          `<p:sp><p:nvSpPr><p:cNvPr id="${X.nextId()}" name="Title Placeholder"/><p:cNvSpPr><a:spLocks noGrp="1"/></p:cNvSpPr><p:nvPr><p:ph type="title"/></p:nvPr></p:nvSpPr><p:spPr><a:xfrm><a:off x="${emu(W * 0.06)}" y="${emu(H * 0.05)}"/><a:ext cx="${emu(W * 0.88)}" cy="${emu(H * 0.17)}"/></a:xfrm><a:prstGeom prst="rect"><a:avLst/></a:prstGeom></p:spPr><p:txBody><a:bodyPr anchor="ctr"><a:normAutofit/></a:bodyPr><a:lstStyle/><a:p><a:r><a:rPr lang="en-GB"/><a:t>Title</a:t></a:r></a:p></p:txBody></p:sp>`
          + `<p:sp><p:nvSpPr><p:cNvPr id="${X.nextId()}" name="Text Placeholder"/><p:cNvSpPr><a:spLocks noGrp="1"/></p:cNvSpPr><p:nvPr><p:ph type="body" idx="1"/></p:nvPr></p:nvSpPr><p:spPr><a:xfrm><a:off x="${emu(W * 0.06)}" y="${emu(H * 0.25)}"/><a:ext cx="${emu(W * 0.88)}" cy="${emu(H * 0.67)}"/></a:xfrm><a:prstGeom prst="rect"><a:avLst/></a:prstGeom></p:spPr><p:txBody><a:bodyPr><a:normAutofit/></a:bodyPr><a:lstStyle/><a:p><a:r><a:rPr lang="en-GB"/><a:t>Text</a:t></a:r></a:p></p:txBody></p:sp>`
          + decorXml(th, X, W, H))}</p:cSld>`
          + '<p:clrMap bg1="lt1" tx1="dk1" bg2="lt2" tx2="dk2" accent1="accent1" accent2="accent2" accent3="accent3" accent4="accent4" accent5="accent5" accent6="accent6" hlink="hlink" folHlink="folHlink"/>'
          + '<p:sldLayoutIdLst><p:sldLayoutId id="2147483649" r:id="rId1"/></p:sldLayoutIdLst>'
          + `<p:txStyles><p:titleStyle>${lvlStyle(4000).replace('+mn-lt', '+mj-lt').replace('+mn-ea', '+mj-ea').replace('+mn-cs', '+mj-cs')}</p:titleStyle>`
          + `<p:bodyStyle>${lvlStyle(2400, '<a:buFont typeface="Arial"/><a:buChar char="•"/>').replace('marL="0" indent="0"', 'marL="342900" indent="-342900"')}</p:bodyStyle><p:otherStyle>${lvlStyle(1800)}</p:otherStyle></p:txStyles></p:sldMaster>`;
        files.push({ name: 'ppt/slideMasters/slideMaster1.xml', data: master });
        files.push({ name: 'ppt/slideMasters/_rels/slideMaster1.xml.rels', data: relsXml([{ id: 'rId1', type: 'slideLayout', target: '../slideLayouts/slideLayout1.xml' }, { id: 'rId2', type: 'theme', target: '../theme/theme1.xml' }]) });
        files.push({ name: 'ppt/slideLayouts/slideLayout1.xml', data: HEAD + `<p:sldLayout ${XMLNS} type="blank" preserve="1"><p:cSld name="Blank">${spTree('')}</p:cSld><p:clrMapOvr><a:masterClrMapping/></p:clrMapOvr></p:sldLayout>` });
        files.push({ name: 'ppt/slideLayouts/_rels/slideLayout1.xml.rels', data: relsXml([{ id: 'rId1', type: 'slideMaster', target: '../slideMasters/slideMaster1.xml' }]) });
        files.push({ name: 'ppt/theme/theme1.xml', data: themeXml(th, th.name || 'Pi Notes') });
        files.push({ name: 'ppt/theme/theme2.xml', data: themeXml(THEMES.office, 'Office') });
        files.push({ name: 'ppt/notesMasters/notesMaster1.xml', data: notesMasterXml() });
        files.push({ name: 'ppt/notesMasters/_rels/notesMaster1.xml.rels', data: relsXml([{ id: 'rId1', type: 'theme', target: '../theme/theme2.xml' }]) });
      }
      const footer = footerInfo();
      for (let n = 0; n < views.length; n++) {
        const { id, i, v } = views[n];
        const sn = n + 1;
        if (n % 5 === 0) busy(`Making the PowerPoint file… slide ${sn} of ${views.length}`);
        const rels = [{ id: 'rId1', type: 'slideLayout', target: '../slideLayouts/slideLayout1.xml' }];
        const relFor = new Map();
        const addRel = (type, target, ext) => {
          const key = type + '|' + target;
          if (relFor.has(key)) return relFor.get(key);
          const r = 'rId' + (rels.length + 1);
          rels.push({ id: r, type, target, ext });
          relFor.set(key, r);
          return r;
        };
        // pictures are written before the slide's XML, which then only looks them up
        const pics = new Map();
        const needPic = async (hash, fx) => {
          const key = hash + (fx ? JSON.stringify(fx) : '');
          if (pics.has(key)) return;
          const m = await addMedia(key, () => pictureBytes(hash, fx));
          pics.set(key, m ? { rid: addRel('image', '../' + m.path), w: m.w, h: m.h } : null);
        };
        if (v.bg && v.bg.t === 'img') await needPic(v.bg.src, v.bg.fx);
        const extraPics = new Map();
        for (const o of v.objs) {
          if (o.type === 'image') await needPic(o.src, o.fx);
          if (o.fill && o.fill.t === 'img' && o.fill.src) await needPic(o.fill.src);
          if (o.type === 'chart' || o.type === 'ink') {
            const p = objectPicture(o, Object.assign({}, env, { index: i }));
            const m = await addMedia('obj:' + id + ':' + o.id, async () => ({ bytes: await canvasBytes(p.canvas), type: 'image/png', w: p.canvas.width, h: p.canvas.height }));
            if (m) extraPics.set(o.id, { pic: { rid: addRel('image', '../' + m.path), w: m.w, h: m.h }, box: p.box });
          }
        }
        let nextId = 1;
        const X = {
          nextId: () => ++nextId,
          picture: (hash, fx) => pics.get(hash + (fx ? JSON.stringify(fx) : '')) || null,
          link: (url) => (/^(https?:|mailto:)/i.test(url) ? addRel('hyperlink', url, true) : null),
          objLink: (href) => {
            const h = String(href);
            if (/^(https?:|mailto:)/i.test(h)) return `<a:hlinkClick r:id="${addRel('hyperlink', h, true)}"/>`;
            if (/^#?\d+$/.test(h)) {
              const k = parseInt(h.replace('#', ''), 10);
              if (k >= 1 && k <= views.length) return `<a:hlinkClick r:id="${addRel('slide', 'slide' + k + '.xml')}" action="ppaction://hlinksldjump"/>`;
            }
            return '';
          },
        };
        const one = (o) => {
          if (o.ph === 'pic' && deltaEmpty(o.text)) return '';
          if (o.type === 'line') return lineXml(o, th, X);
          if (o.type === 'image') { const p = X.picture(o.src, o.fx); return p ? picXml(o, th, X, p) : ''; }
          if (o.type === 'table') return tableXml(o, th, X);
          if (o.type === 'chart' || o.type === 'ink') { const e = extraPics.get(o.id); return e ? picXml(Object.assign({}, o, { crop: null }), th, X, e.pic, e.box) : ''; }
          return shapeXml(o, th, X);
        };
        // objects in drawing order; a group's members go together in a group
        const objs = v.objs.slice().sort((a, b) => (a.z || 0) - (b.z || 0));
        const doneG = new Set();
        let body = '';
        for (const o of objs) {
          if (o.g) {
            if (doneG.has(o.g)) continue;
            doneG.add(o.g);
            const members = objs.filter((m) => m.g === o.g);
            if (members.length > 1) {
              const bs = members.map((m) => objBounds(m));
              const x0 = Math.min(...bs.map((b) => b.x)), y0 = Math.min(...bs.map((b) => b.y));
              const x1 = Math.max(...bs.map((b) => b.x2)), y1 = Math.max(...bs.map((b) => b.y2));
              const gid = X.nextId();
              const box = `<a:off x="${emu(x0)}" y="${emu(y0)}"/><a:ext cx="${emu(x1 - x0)}" cy="${emu(y1 - y0)}"/>`;
              body += `<p:grpSp><p:nvGrpSpPr><p:cNvPr id="${gid}" name="Group ${gid}"/><p:cNvGrpSpPr/><p:nvPr/></p:nvGrpSpPr><p:grpSpPr><a:xfrm>${box}<a:chOff x="${emu(x0)}" y="${emu(y0)}"/><a:chExt cx="${emu(x1 - x0)}" cy="${emu(y1 - y0)}"/></a:xfrm></p:grpSpPr>${members.map(one).join('')}</p:grpSp>`;
              continue;
            }
          }
          body += one(o);
        }
        body += footerXml(footer, v, i, th, X, W, H);
        const notes = notesText(id);
        const nd = notes ? notes.toDelta() : [];
        const show = v.hidden ? ' show="0"' : '';
        const masterSp = v.noDecor ? ' showMasterSp="0"' : '';
        const xml = HEAD + `<p:sld ${XMLNS}${show}${masterSp}><p:cSld>${bgXml(v.bg, th, X, W, H)}${spTree(body)}</p:cSld><p:clrMapOvr><a:masterClrMapping/></p:clrMapOvr>${transitionXml(v)}</p:sld>`;
        const notesR = addRel('notesSlide', '../notesSlides/notesSlide' + sn + '.xml');
        files.push({ name: `ppt/slides/slide${sn}.xml`, data: xml });
        files.push({ name: `ppt/slides/_rels/slide${sn}.xml.rels`, data: relsXml(rels) });
        // the notes page (with its own links)
        const nrels = [{ id: 'rId1', type: 'notesMaster', target: '../notesMasters/notesMaster1.xml' }, { id: 'rId2', type: 'slide', target: '../slides/slide' + sn + '.xml' }];
        const NX = { nextId: () => 0, picture: () => null, objLink: () => '', link: (url) => { if (!/^(https?:|mailto:)/i.test(url)) return null; const r = 'rId' + (nrels.length + 1); nrels.push({ id: r, type: 'hyperlink', target: url, ext: true }); return r; } };
        files.push({ name: `ppt/notesSlides/notesSlide${sn}.xml`, data: notesXml(nd, NX) });
        files.push({ name: `ppt/notesSlides/_rels/notesSlide${sn}.xml.rels`, data: relsXml(nrels) });
        void notesR;
        const pr = 'rId' + (presRels.length + 1);
        presRels.push({ id: pr, type: 'slide', target: `slides/slide${sn}.xml` });
        slideIds.push(`<p:sldId id="${255 + sn}" r:id="${pr}"/>`);
        ctypes.add(sn);
      }
      const nmR = 'rId' + (presRels.length + 1);
      presRels.push({ id: nmR, type: 'notesMaster', target: 'notesMasters/notesMaster1.xml' });
      presRels.push({ id: 'rId' + (presRels.length + 1), type: 'theme', target: 'theme/theme1.xml' });
      presRels.push({ id: 'rId' + (presRels.length + 1), type: 'presProps', target: 'presProps.xml' });
      presRels.push({ id: 'rId' + (presRels.length + 1), type: 'viewProps', target: 'viewProps.xml' });
      presRels.push({ id: 'rId' + (presRels.length + 1), type: 'tableStyles', target: 'tableStyles.xml' });
      const cx = Math.max(914400, Math.min(51206400, emu(W))), cy = Math.max(914400, Math.min(51206400, emu(H)));
      files.push({ name: 'ppt/presentation.xml', data: HEAD + `<p:presentation ${XMLNS} saveSubsetFonts="1"><p:sldMasterIdLst><p:sldMasterId id="2147483648" r:id="rId1"/></p:sldMasterIdLst><p:notesMasterIdLst><p:notesMasterId r:id="${nmR}"/></p:notesMasterIdLst><p:sldIdLst>${slideIds.join('')}</p:sldIdLst><p:sldSz cx="${cx}" cy="${cy}"/><p:notesSz cx="6858000" cy="9144000"/><p:defaultTextStyle>${lvlStyle(1800)}</p:defaultTextStyle></p:presentation>` });
      files.push({ name: 'ppt/_rels/presentation.xml.rels', data: relsXml(presRels) });
      files.push({ name: 'ppt/presProps.xml', data: HEAD + `<p:presentationPr ${XMLNS}/>` });
      files.push({ name: 'ppt/viewProps.xml', data: HEAD + `<p:viewPr ${XMLNS}><p:normalViewPr><p:restoredLeft sz="15620"/><p:restoredTop sz="94660"/></p:normalViewPr><p:gridSpacing cx="76200" cy="76200"/></p:viewPr>` });
      files.push({ name: 'ppt/tableStyles.xml', data: HEAD + `<a:tblStyleLst xmlns:a="${NS.a}" def="{5C22544A-7EE6-4342-B048-85BDC9FD1C3A}"/>` });
      const iso = new Date().toISOString().replace(/\.\d+Z$/, 'Z');
      files.push({ name: 'docProps/core.xml', data: HEAD + `<cp:coreProperties xmlns:cp="http://schemas.openxmlformats.org/package/2006/metadata/core-properties" xmlns:dc="http://purl.org/dc/elements/1.1/" xmlns:dcterms="http://purl.org/dc/terms/" xmlns:xsi="http://www.w3.org/2001/XMLSchema-instance"><dc:title>${esc(title())}</dc:title><dc:creator>Pi Notes</dc:creator><dcterms:created xsi:type="dcterms:W3CDTF">${iso}</dcterms:created><dcterms:modified xsi:type="dcterms:W3CDTF">${iso}</dcterms:modified></cp:coreProperties>` });
      files.push({ name: 'docProps/app.xml', data: HEAD + `<Properties xmlns="http://schemas.openxmlformats.org/officeDocument/2006/extended-properties"><Application>Pi Notes</Application><Slides>${views.length}</Slides></Properties>` });
      files.push({ name: '_rels/.rels', data: relsXml([{ id: 'rId1', type: 'officeDocument', target: 'ppt/presentation.xml' }, { id: 'rId2', type: 'extended-properties', target: 'docProps/app.xml' }, { id: 'rId3', type: 'metadata/core-properties', target: 'docProps/core.xml' }]).replace(`${REL}metadata/core-properties`, 'http://schemas.openxmlformats.org/package/2006/relationships/metadata/core-properties') });
      const PML = 'application/vnd.openxmlformats-officedocument.presentationml.';
      const over = (p, t) => `<Override PartName="/${p}" ContentType="${t}"/>`;
      let ct = HEAD + '<Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types">'
        + '<Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/><Default Extension="xml" ContentType="application/xml"/>'
        + '<Default Extension="png" ContentType="image/png"/><Default Extension="jpeg" ContentType="image/jpeg"/><Default Extension="gif" ContentType="image/gif"/>'
        + over('ppt/presentation.xml', PML + 'presentation.main+xml')
        + over('ppt/slideMasters/slideMaster1.xml', PML + 'slideMaster+xml') + over('ppt/slideLayouts/slideLayout1.xml', PML + 'slideLayout+xml')
        + over('ppt/notesMasters/notesMaster1.xml', PML + 'notesMaster+xml')
        + over('ppt/theme/theme1.xml', 'application/vnd.openxmlformats-officedocument.theme+xml') + over('ppt/theme/theme2.xml', 'application/vnd.openxmlformats-officedocument.theme+xml')
        + over('ppt/presProps.xml', PML + 'presProps+xml') + over('ppt/viewProps.xml', PML + 'viewProps+xml') + over('ppt/tableStyles.xml', PML + 'tableStyles+xml')
        + over('docProps/core.xml', 'application/vnd.openxmlformats-package.core-properties+xml') + over('docProps/app.xml', 'application/vnd.openxmlformats-officedocument.extended-properties+xml');
      for (const sn of ctypes) ct += over(`ppt/slides/slide${sn}.xml`, PML + 'slide+xml') + over(`ppt/notesSlides/notesSlide${sn}.xml`, PML + 'notesSlide+xml');
      ct += '</Types>';
      files.unshift({ name: '[Content_Types].xml', data: ct });
      const blob = await makeZip(files, 'application/vnd.openxmlformats-officedocument.presentationml.presentation');
      done();
      download(blob, safeName(title()) + '.pptx');
    } catch (e) {
      console.error(e);
      toast('The PowerPoint file couldn’t be made: ' + (e.message || e), 6000);
    }
  }

  // ================================================================================================
  // PowerPoint in
  // ================================================================================================
  const PRESET = { black: '#000000', white: '#ffffff', red: '#ff0000', green: '#008000', blue: '#0000ff', yellow: '#ffff00', gray: '#808080', grey: '#808080', orange: '#ffa500', purple: '#800080', navy: '#000080', silver: '#c0c0c0', ltGray: '#d3d3d3', dkGray: '#a9a9a9', cyan: '#00ffff', magenta: '#ff00ff' };
  function rgbToHsl(r, g, b) {
    r /= 255; g /= 255; b /= 255;
    const mx = Math.max(r, g, b), mn = Math.min(r, g, b);
    let h = 0, s = 0;
    const l = (mx + mn) / 2;
    if (mx !== mn) {
      const d = mx - mn;
      s = l > 0.5 ? d / (2 - mx - mn) : d / (mx + mn);
      h = mx === r ? (g - b) / d + (g < b ? 6 : 0) : mx === g ? (b - r) / d + 2 : (r - g) / d + 4;
      h /= 6;
    }
    return [h, s, l];
  }
  function hslToRgb(h, s, l) {
    if (!s) return [l * 255, l * 255, l * 255];
    const f = (p, q, t) => { if (t < 0) t += 1; if (t > 1) t -= 1; if (t < 1 / 6) return p + (q - p) * 6 * t; if (t < 1 / 2) return q; if (t < 2 / 3) return p + (q - p) * (2 / 3 - t) * 6; return p; };
    const q = l < 0.5 ? l * (1 + s) : l + s - l * s, p = 2 * l - q;
    return [f(p, q, h + 1 / 3) * 255, f(p, q, h) * 255, f(p, q, h - 1 / 3) * 255];
  }
  // a colour element (srgbClr, schemeClr...) -> { c: '#rrggbb', a } or null
  function colorEl(el, C, ph) {
    if (!el) return null;
    let base = null;
    const v = at(el, 'val');
    switch (el.localName) {
      case 'srgbClr': base = /^[0-9a-f]{6}$/i.test(v || '') ? '#' + v.toLowerCase() : null; break;
      case 'sysClr': base = at(el, 'lastClr') ? '#' + at(el, 'lastClr').toLowerCase() : v === 'window' ? '#ffffff' : '#000000'; break;
      case 'prstClr': base = PRESET[v] || '#000000'; break;
      case 'scrgbClr': base = rgbHex(...['r', 'g', 'b'].map((k) => Math.pow(num(at(el, k), 0) / 100000, 1 / 2.2) * 255)); break;
      case 'hslClr': base = rgbHex(...hslToRgb(num(at(el, 'hue'), 0) / 21600000, num(at(el, 'sat'), 0) / 100000, num(at(el, 'lum'), 0) / 100000)); break;
      case 'schemeClr': {
        if (v === 'phClr') { base = ph ? ph.c : null; break; }
        const key = (C.map && C.map[v]) || v;
        base = C.scheme[key] || C.scheme[v] || null;
        break;
      }
      default: return null;
    }
    if (!base) return null;
    let [r, g, b] = hexRgb(base);
    let alpha = 1;
    for (const m of el.children) {
      const val = num(at(m, 'val'), 0) / 100000;
      switch (m.localName) {
        case 'alpha': alpha = val; break;
        case 'tint': r = 255 - (255 - r) * val; g = 255 - (255 - g) * val; b = 255 - (255 - b) * val; break;
        case 'shade': r *= val; g *= val; b *= val; break;
        case 'lumMod': case 'lumOff': case 'satMod': {
          const [h, s, l] = rgbToHsl(r, g, b);
          const nl = m.localName === 'lumMod' ? l * val : m.localName === 'lumOff' ? l + val : l;
          const ns = m.localName === 'satMod' ? Math.min(1, s * val) : s;
          [r, g, b] = hslToRgb(h, ns, Math.max(0, Math.min(1, nl)));
          break;
        }
        default:
      }
    }
    return { c: rgbHex(r, g, b), a: alpha };
  }
  const COLOR_TAGS = new Set(['srgbClr', 'schemeClr', 'sysClr', 'prstClr', 'scrgbClr', 'hslClr']);
  const colorIn = (n, C, ph) => (n ? colorEl([...n.children].find((c) => COLOR_TAGS.has(c.localName)), C, ph) : null);

  // fills: spPr's fill -> our fill (pictures are fetched later)
  function readFill(spPr, C, ph, R) {
    if (!spPr) return undefined;
    for (const f of spPr.children) {
      switch (f.localName) {
        case 'noFill': return { t: 'none' };
        case 'solidFill': { const c = colorIn(f, C, ph); return c ? (c.a < 0.999 ? { t: 'solid', c: c.c, op: r2(c.a) } : { t: 'solid', c: c.c }) : { t: 'none' }; }
        case 'gradFill': {
          const gs = deepAll(f, 'gs').map((g) => ({ p: num(at(g, 'pos'), 0), c: colorIn(g, C, ph) })).filter((g) => g.c).sort((x, y) => x.p - y.p);
          if (!gs.length) return { t: 'none' };
          if (gs.length === 1) return { t: 'solid', c: gs[0].c.c };
          const lin = kid(f, 'lin');
          const out = { t: 'grad', c1: gs[0].c.c, c2: gs[gs.length - 1].c.c, a: lin ? r2(num(at(lin, 'ang'), 0) / 60000 + 90) % 360 : 180 };
          if (gs.length > 2) out.mid = gs[Math.floor(gs.length / 2)].c.c;
          if (kid(f, 'path')) out.kind = 'radial';
          return out;
        }
        case 'blipFill': {
          const r = rid(kid(f, 'blip'), 'embed');
          const t = r && R && R.get(r);
          return t ? { t: 'img', pending: t.target, fit: kid(f, 'tile') ? 'tile' : 'stretch' } : { t: 'none' };
        }
        case 'pattFill': { const c = colorIn(kid(f, 'fgClr'), C, ph); return c ? { t: 'solid', c: c.c } : { t: 'none' }; }
        case 'grpFill': return { t: 'none' };
        default:
      }
    }
    return undefined;
  }
  const DASH_IN = { dash: 'dash', sysDash: 'dash', lgDash: 'longdash', lgDashDot: 'dashdot', lgDashDotDot: 'dashdot', dashDot: 'dashdot', sysDashDot: 'dashdot', sysDot: 'dot', dot: 'dot', sysDashDotDot: 'dashdot' };
  function readLine(ln, C, ph) {
    if (!ln) return undefined;
    if (kid(ln, 'noFill')) return { none: true };
    const sf = kid(ln, 'solidFill') || kid(ln, 'gradFill');
    const c = sf ? (sf.localName === 'solidFill' ? colorIn(sf, C, ph) : colorIn(deep(sf, 'gs'), C, ph)) : null;
    const out = {};
    if (c) { out.c = c.c; if (c.a < 0.999) out.op = r2(c.a); }
    if (at(ln, 'w')) out.w = r2(Math.max(0.25, fromEmu(at(ln, 'w'))));
    const d = kid(ln, 'prstDash');
    if (d && DASH_IN[at(d, 'val')]) out.dash = DASH_IN[at(d, 'val')];
    const end = (n) => { const t = at(n, 'type'); return t && t !== 'none' ? (t === 'arrow' ? 'arrow' : ENDS[t] || 'triangle') : null; };
    const he = kid(ln, 'headEnd'), te = kid(ln, 'tailEnd');
    if (he && end(he)) out.head = end(he);
    if (te && end(te)) out.tail = end(te);
    const sz = at(te, 'w') || at(he, 'w');
    if (sz) out.hs = { sm: 's', med: 'm', lg: 'l' }[sz] || 'm';
    if (kid(ln, 'miter')) out.join = 'miter'; else if (kid(ln, 'bevel')) out.join = 'bevel';
    if (!c && !Object.keys(out).length) return undefined;
    return out;
  }
  function readShadow(spPr, C) {
    const s = deep(kid(spPr, 'effectLst'), 'outerShdw');
    if (!s) return undefined;
    const c = colorIn(s, C) || { c: '#000000', a: 0.35 };
    const dist = fromEmu(at(s, 'dist') || 0), dir = num(at(s, 'dir'), 0) / 60000 * Math.PI / 180;
    return { c: c.c, a: r2(c.a), b: r2(fromEmu(at(s, 'blurRad') || 0)), x: r2(Math.cos(dir) * dist), y: r2(Math.sin(dir) * dist) };
  }

  // the levels of text style that apply to a shape, most particular first
  function lvlOf(list, lvl) { return list ? kid(list, 'lvl' + (lvl + 1) + 'pPr') : null; }
  function styleChain(lists, lvl) { return lists.map((l) => lvlOf(l, lvl)).filter(Boolean); }
  function firstAttr(chain, name) { for (const p of chain) { const v = at(p, name); if (v != null) return v; } return null; }
  function firstRpr(chain, name) { for (const p of chain) { const r = kid(p, 'defRPr'); const v = at(r, name); if (v != null) return v; } return null; }
  function firstKid(chain, name, inR) { for (const p of chain) { const n = inR ? kid(kid(p, 'defRPr'), name) : kid(p, name); if (n) return n; } return null; }

  // a txBody -> { delta, td, va, ins, fit }
  function readText(txBody, ctx, lists, C, kindHead, R) {
    if (!txBody) return null;
    const bodyPrs = [kid(txBody, 'bodyPr'), ...ctx.bodyPrs].filter(Boolean);
    const ba = (name) => { for (const b of bodyPrs) { const v = at(b, name); if (v != null) return v; } return null; };
    const anchor = ba('anchor');
    const va = anchor === 'ctr' ? 'middle' : anchor === 'b' ? 'bottom' : 'top';
    const ins = ['lIns', 'tIns', 'rIns', 'bIns'].map((k, i) => { const v = ba(k); return v != null ? r2(fromEmu(v)) : INSET[i]; });
    const bp = kid(txBody, 'bodyPr');
    let fit = 'none', fontScale = 1;
    const na = bodyPrs.map((b) => kid(b, 'normAutofit')).find(Boolean);
    if (na) { fit = 'shrink'; fontScale = num(at(na, 'fontScale'), 100000) / 100000; }
    else if (bodyPrs.map((b) => kid(b, 'spAutoFit')).find(Boolean)) fit = 'grow';
    void bp;
    const allLists = [kid(txBody, 'lstStyle'), ...lists];
    const fontName = (n) => {
      const t = at(n, 'typeface');
      if (!t) return null;
      if (t.startsWith('+mj')) return C.fonts.major;
      if (t.startsWith('+mn')) return C.fonts.minor;
      return t;
    };
    // the box's own look: what its first level says
    const ch0 = styleChain(allLists, 0);
    const k = ctx.k || 1;
    const baseS = r2(num(firstRpr(ch0, 'sz'), kindHead ? 4400 : 1800) / 100 * fontScale * k);
    const baseF = fontName(firstKid(ch0, 'latin', true)) || (kindHead ? C.fonts.major : C.fonts.minor);
    // the shape's own list style, then its style's font colour, then the inherited levels
    const own = styleChain([kid(txBody, 'lstStyle')], 0);
    const baseC = colorIn(firstKid(own, 'solidFill', true), C) || ctx.fontColor || colorIn(firstKid(ch0, 'solidFill', true), C) || { c: C.scheme.dk1 || '#000000' };
    const baseB = firstRpr(ch0, 'b') === '1', baseI = firstRpr(ch0, 'i') === '1';
    const algn = firstAttr(ch0, 'algn');
    const baseAl = { ctr: 'center', r: 'right', just: 'justify', dist: 'justify' }[algn] || 'left';
    const td = { s: Math.max(4, Math.round(baseS * 2) / 2), f: baseF, c: baseC.c, b: baseB || undefined, i: baseI || undefined, al: baseAl };
    const delta = [];
    const paras = kids(txBody, 'p');
    for (const p of paras) {
      const pPr = kid(p, 'pPr');
      const lvl = Math.max(0, Math.min(8, num(at(pPr, 'lvl'), 0)));
      const chain = [pPr, ...styleChain(allLists, lvl)].filter(Boolean);
      const pa = {};
      const al = { ctr: 'center', r: 'right', just: 'justify', dist: 'justify', l: 'left' }[firstAttr(chain, 'algn') || 'l'];
      if (al !== td.al) pa.align = al === 'left' ? 'left' : al;
      if (lvl) pa.indent = lvl;
      // bullets: the nearest level that says anything about them decides
      let list = null;
      for (const c of chain) {
        if (kid(c, 'buNone')) { list = null; break; }
        const bc = kid(c, 'buChar');
        if (bc) { const chr = at(bc, 'char'); list = chr === '☐' || chr === '□' ? 'unchecked' : chr === '☑' ? 'checked' : 'bullet'; break; }
        if (kid(c, 'buAutoNum')) { list = 'ordered'; break; }
        if (kid(c, 'buBlip')) { list = 'bullet'; break; }
      }
      const runsEls = [...p.children].filter((c) => c.localName === 'r' || c.localName === 'fld' || c.localName === 'br');
      const hasText = runsEls.some((r) => r.localName !== 'br' && (kid(r, 't') || {}).textContent);
      if (list && hasText) pa.list = list;
      const lnPct = kid(firstKid(chain, 'lnSpc'), 'spcPct');
      if (lnPct) { const lh = r2(num(at(lnPct, 'val'), 100000) / 100000 * 1.2); if (Math.abs(lh - 1.2) > 0.01) pa.lh = String(lh); }
      const sbP = kid(firstKid(chain, 'spcBef'), 'spcPts'), saP = kid(firstKid(chain, 'spcAft'), 'spcPts');
      if (sbP && num(at(sbP, 'val'), 0) > 0) pa.sb = String(r2(num(at(sbP, 'val'), 0) / 100 * k));
      if (saP && num(at(saP, 'val'), 0) > 0) pa.sa = String(r2(num(at(saP, 'val'), 0) / 100 * k));
      for (const r of runsEls) {
        if (r.localName === 'br') { delta.push({ insert: '\n', attributes: Object.keys(pa).length ? Object.assign({}, pa) : undefined }); continue; }
        const t = (kid(r, 't') || {}).textContent || '';
        if (!t) continue;
        const rPr = kid(r, 'rPr');
        const rc = [rPr, ...chain.map((c) => kid(c, 'defRPr'))].filter(Boolean);
        const ra = (name) => { for (const x of rc) { const v = at(x, name); if (v != null) return v; } return null; };
        const rk = (name) => { for (const x of rc) { const v = kid(x, name); if (v) return v; } return null; };
        const a = {};
        const sz = ra('sz');
        if (sz) { const s = Math.round(num(sz, 1800) / 100 * fontScale * k * 2) / 2; if (Math.abs(s - td.s) > 0.01) a.size = s + 'px'; }
        const b = ra('b') === '1' || ra('b') === 'true', i = ra('i') === '1' || ra('i') === 'true';
        if (b !== !!td.b) a.bold = b || false;
        if (i !== !!td.i) a.italic = i || false;
        const u = ra('u');
        if (u && u !== 'none') a.underline = true;
        const st = ra('strike');
        if (st && st !== 'noStrike') a.strike = true;
        const bl = num(ra('baseline'), 0);
        if (bl > 0) a.script = 'super'; else if (bl < 0) a.script = 'sub';
        const cap = ra('cap');
        if (cap === 'all') a.caps = 'uppercase';
        const f = fontName(rk('latin'));
        if (f && f !== td.f) a.font = f;
        const c = colorIn(rk('solidFill'), C);
        if (c && c.c !== td.c) a.color = c.c;
        const hl = colorIn(rk('highlight'), C);
        if (hl) a.background = hl.c;
        const hk = rk('hlinkClick');
        if (hk && R) { const t2 = R.get(rid(hk)); if (t2 && t2.ext && /^(https?:|mailto:)/i.test(t2.target)) a.link = t2.target; }
        for (const key of Object.keys(a)) if (a[key] === false && key !== 'bold' && key !== 'italic') delete a[key];
        delta.push(Object.keys(a).length ? { insert: t, attributes: a } : { insert: t });
      }
      delta.push(Object.keys(pa).length ? { insert: '\n', attributes: pa } : { insert: '\n' });
    }
    // drop a lone empty last paragraph mark's attributes clash: Quill wants the text to end in \n
    return { delta: delta.map((d) => (d.attributes ? d : { insert: d.insert })), td, va, ins, fit };
  }

  function resolvePath(dir, t) {
    if (!t) return null;
    if (t.startsWith('/')) return t.slice(1);
    const parts = (dir + t).split('/');
    const out = [];
    for (const p of parts) { if (p === '..') out.pop(); else if (p !== '.' && p !== '') out.push(p); }
    return out.join('/');
  }
  async function readPackage(buf) {
    const z = await unzip(buf);
    const xmlCache = new Map();
    const xml = async (p) => {
      if (!p) return null;
      if (xmlCache.has(p)) return xmlCache.get(p);
      const t = await z.text(p);
      const d = t ? parseXml(t) : null;
      xmlCache.set(p, d);
      return d;
    };
    const rels = async (p) => {
      const dir = p.replace(/[^/]*$/, '');
      const d = await xml(dir + '_rels/' + p.slice(dir.length) + '.rels');
      const m = new Map();
      for (const r of deepAll(d, 'Relationship')) {
        const ext = at(r, 'TargetMode') === 'External';
        m.set(at(r, 'Id'), { type: (at(r, 'Type') || '').replace(/^.*\//, ''), target: ext ? at(r, 'Target') : resolvePath(dir, at(r, 'Target')), ext });
      }
      return m;
    };
    return { z, xml, rels };
  }
  const relOfType = (R, type) => { for (const v of R.values()) if (v.type === type) return v.target; return null; };

  // placeholders: the slide's box takes what its layout and master say it lacks
  const phInfo = (sp) => { const ph = deep(kid(sp, 'nvSpPr') || kid(sp, 'nvPicPr') || kid(sp, 'nvGraphicFramePr'), 'ph'); return ph ? { type: at(ph, 'type') || 'body', idx: at(ph, 'idx') } : null; };
  const masterType = (t) => (t === 'ctrTitle' || t === 'title' ? 'title' : t === 'dt' || t === 'ftr' || t === 'sldNum' ? t : 'body');
  function findPh(tree, info, exactType) {
    if (!tree || !info) return null;
    const sps = [...deepAll(tree, 'sp'), ...deepAll(tree, 'pic')];
    let byIdx = null, byType = null;
    for (const sp of sps) {
      const p = phInfo(sp);
      if (!p) continue;
      if (info.idx != null && p.idx === info.idx) byIdx = byIdx || sp;
      const want = exactType ? info.type : masterType(info.type);
      const have = exactType ? p.type : masterType(p.type);
      if (have === want) byType = byType || sp;
    }
    return byIdx || byType;
  }
  const xfrmOf = (sp) => kid(kid(sp, 'spPr') || kid(sp, 'grpSpPr'), 'xfrm') || kid(sp, 'xfrm');

  async function importPptxBuffer(buf, name) {
    const pkg = await readPackage(buf);
    const rootRels = await pkg.rels('');
    const presPath = relOfType(rootRels, 'officeDocument') || 'ppt/presentation.xml';
    const pres = await pkg.xml(presPath);
    if (!pres || !deep(pres, 'presentation')) throw new Error('That isn’t a PowerPoint file');
    const presR = await pkg.rels(presPath);
    const sz = deep(pres, 'sldSz');
    const srcW = fromEmu(at(sz, 'cx') || 12192000), srcH = fromEmu(at(sz, 'cy') || 6858000);
    const slidePaths = deepAll(deep(pres, 'sldIdLst'), 'sldId').map((s) => presR.get(rid(s))).filter(Boolean).map((r) => r.target);
    if (!slidePaths.length) throw new Error('That file has no slides');
    const fresh = isFresh();
    let W, H;
    const tidy = (v) => (Math.abs(v - Math.round(v)) < 0.1 ? Math.round(v) : r2(v));
    if (fresh) { W = tidy(srcW); H = tidy(srcH); } else [W, H] = slideSize();
    const kx = W / srcW, ky = H / srcH, k = Math.min(kx, ky);
    const ox = (W - srcW * k) / 2, oy = (H - srcH * k) / 2;
    const P = (x, y) => [r2(ox + x * k), r2(oy + y * k)];
    const pictures = new Map();      // part path -> { hash, w, h } | null
    let missing = 0;
    const picture = async (p) => {
      if (!p) return null;
      if (pictures.has(p)) return pictures.get(p);
      let out = null;
      try {
        const bytes = await pkg.z.read(p);
        if (bytes && sniff(bytes)) {
          const pr = await preparePicture(new Blob([bytes], { type: sniff(bytes) }), 2400);
          const hash = await storePicture(pr.bytes, pr.type);
          out = { hash, w: pr.w, h: pr.h };
        } else missing++;
      } catch (e) { missing++; }
      pictures.set(p, out);
      return out;
    };
    const themeCache = new Map();
    const readTheme = async (path) => {
      if (themeCache.has(path)) return themeCache.get(path);
      const d = await pkg.xml(path);
      const scheme = {};
      const cs = deep(d, 'clrScheme');
      for (const c of cs ? [...cs.children] : []) { const v = colorEl([...c.children][0], { scheme: {} }); if (v) scheme[c.localName] = v.c; }
      const fonts = { major: at(deep(deep(d, 'majorFont'), 'latin'), 'typeface') || 'Calibri Light', minor: at(deep(deep(d, 'minorFont'), 'latin'), 'typeface') || 'Calibri' };
      const fmt = deep(d, 'fmtScheme');
      const t = { scheme, fonts, name: at(deep(d, 'theme'), 'name') || 'PowerPoint', fills: [...((kid(fmt, 'fillStyleLst') || { children: [] }).children)], bgFills: [...((kid(fmt, 'bgFillStyleLst') || { children: [] }).children)], lines: [...((kid(fmt, 'lnStyleLst') || { children: [] }).children)] };
      themeCache.set(path, t);
      return t;
    };
    const clrMapOf = (node) => { const m = {}; if (!node) return null; for (const a of node.attributes) m[a.name] = a.value; return m; };
    let deckTheme = null;
    const out = [];
    for (let n = 0; n < slidePaths.length; n++) {
      if (n % 3 === 0) busy(`Reading slide ${n + 1} of ${slidePaths.length}…`);
      const sp = slidePaths[n];
      const sld = await pkg.xml(sp);
      if (!sld) continue;
      const sR = await pkg.rels(sp);
      const layoutPath = relOfType(sR, 'slideLayout');
      const layout = await pkg.xml(layoutPath);
      const lR = layoutPath ? await pkg.rels(layoutPath) : new Map();
      const masterPath = relOfType(lR, 'slideMaster');
      const master = await pkg.xml(masterPath);
      const mR = masterPath ? await pkg.rels(masterPath) : new Map();
      const T = await readTheme(relOfType(mR, 'theme'));
      const map = Object.assign({}, clrMapOf(deep(master, 'clrMap')) || { bg1: 'lt1', tx1: 'dk1', bg2: 'lt2', tx2: 'dk2' });
      const over = deep(deep(sld, 'clrMapOvr'), 'overrideClrMapping') || deep(deep(layout, 'clrMapOvr'), 'overrideClrMapping');
      if (over) Object.assign(map, clrMapOf(over));
      const C = { scheme: T.scheme, map, fonts: T.fonts };
      if (!deckTheme) deckTheme = { T, C, master, mR };
      const txStyles = deep(master, 'txStyles');
      const titleStyle = kid(txStyles, 'titleStyle'), bodyStyle = kid(txStyles, 'bodyStyle'), otherStyle = kid(txStyles, 'otherStyle');
      const objs = [];
      let z = 0;
      const groupIds = new Map();
      // a shape tree's members -> our objects; tf maps the tree's coordinates to the slide's
      const walk = async (tree, tf, opts) => {
        for (const node of tree ? [...tree.children] : []) {
          const ln = node.localName;
          if (ln === 'grpSp') {
            const xf = xfrmOf(node);
            let t2 = tf;
            if (xf) {
              const off = kid(xf, 'off'), ext = kid(xf, 'ext'), cho = kid(xf, 'chOff'), che = kid(xf, 'chExt');
              const sx = num(at(che, 'cx'), 0) ? num(at(ext, 'cx'), 1) / num(at(che, 'cx'), 1) : 1, sy = num(at(che, 'cy'), 0) ? num(at(ext, 'cy'), 1) / num(at(che, 'cy'), 1) : 1;
              const ox2 = num(at(off, 'x'), 0), oy2 = num(at(off, 'y'), 0), cx2 = num(at(cho, 'x'), 0), cy2 = num(at(cho, 'y'), 0);
              t2 = { f: (x, y) => tf.f(ox2 + (x - cx2) * sx, oy2 + (y - cy2) * sy), s: [tf.s[0] * sx, tf.s[1] * sy] };
            }
            const g = opts.g || uid();
            await walk(node, t2, Object.assign({}, opts, { g, gsid: opts.gsid || at(deep(node, 'cNvPr'), 'id') }));
            continue;
          }
          if (ln === 'AlternateContent') { const ch = kid(node, 'Choice') || kid(node, 'Fallback'); if (ch) await walk(ch, tf, opts); continue; }
          if (!['sp', 'pic', 'cxnSp', 'graphicFrame'].includes(ln)) continue;
          const o = await convert(node, tf, opts);
          if (!o) continue;
          const list = Array.isArray(o) ? o : [o];
          const sid = at(deep(node, 'cNvPr'), 'id');
          for (const x of list) { x.id = uid(); x.z = ++z; if (opts.g) x.g = opts.g; if (opts.lock) x.lock = true; else { x._sid = sid; if (opts.gsid) x._gsid = opts.gsid; } objs.push(x); }
        }
      };
      const geomBox = (node, inherited) => {
        const xf = xfrmOf(node) || (inherited ? xfrmOf(inherited) : null);
        if (!xf) return null;
        const off = kid(xf, 'off'), ext = kid(xf, 'ext');
        if (!off || !ext) return null;
        return { x: num(at(off, 'x'), 0), y: num(at(off, 'y'), 0), w: num(at(ext, 'cx'), 0), h: num(at(ext, 'cy'), 0), rot: num(at(xf, 'rot'), 0) / 60000, flipH: at(xf, 'flipH') === '1', flipV: at(xf, 'flipV') === '1' };
      };
      const place = (b, tf) => {
        const [x0, y0] = tf.f(b.x, b.y);
        const w = b.w * tf.s[0], h = b.h * tf.s[1];
        const [x, y] = P(fromEmu(x0), fromEmu(y0));
        return { x, y, w: r2(fromEmu(w) * k), h: r2(fromEmu(h) * k) };
      };
      const convert = async (node, tf, opts) => {
        const nv = kid(node, 'nvSpPr') || kid(node, 'nvPicPr') || kid(node, 'nvCxnSpPr') || kid(node, 'nvGraphicFramePr');
        const cNvPr = kid(nv, 'cNvPr');
        const ph = phInfo(node);
        if (ph && opts.layer) return null;                       // a layout's or master's empty boxes aren't drawn
        if (ph && (ph.type === 'dt' || ph.type === 'ftr' || ph.type === 'sldNum') && !deep(node, 't')) return null;
        const lph = ph ? findPh(layout, ph, true) || findPh(layout, ph, false) : null;
        const mph = ph ? findPh(master, ph, false) : null;
        const b = geomBox(node) || (lph && geomBox(lph)) || (mph && geomBox(mph));
        if (!b) return null;
        const box = place(b, tf);
        const base = { x: box.x, y: box.y, w: Math.max(1, box.w), h: Math.max(1, box.h) };
        if (b.rot) base.rot = r2(b.rot);
        if (at(cNvPr, 'hidden') === '1') base.hidden = true;
        const hk = kid(cNvPr, 'hlinkClick');
        if (hk) {
          const t = sR.get(rid(hk));
          if (t && t.ext && /^(https?:|mailto:)/i.test(t.target)) base.href = t.target;
          else if (t && t.type === 'slide') { const k2 = slidePaths.indexOf(t.target); if (k2 >= 0) base.href = '#' + (k2 + 1); }
        }
        const R = opts.R || sR;
        const spPr = kid(node, 'spPr');
        const style = kid(node, 'style');
        const styleFill = () => { const fr = kid(style, 'fillRef'); if (!fr || at(fr, 'idx') === '0') return undefined; const c = colorIn(fr, C); return c ? { t: 'solid', c: c.c } : undefined; };
        const styleLine = () => { const lr = kid(style, 'lnRef'); if (!lr || at(lr, 'idx') === '0') return undefined; const c = colorIn(lr, C); const i = num(at(lr, 'idx'), 1); const tl = T.lines[i - 1]; return c ? { c: c.c, w: r2(tl && at(tl, 'w') ? fromEmu(at(tl, 'w')) : 0.75) } : undefined; };
        const fixFill = async (f) => {
          if (f && f.t === 'img') { const p = await picture(f.pending); return p ? { t: 'img', src: p.hash, fit: f.fit === 'tile' ? 'tile' : 'stretch' } : { t: 'none' }; }
          return f;
        };
        if (node.localName === 'pic') {
          const blip = deep(kid(node, 'blipFill'), 'blip');
          const t = blip && R.get(rid(blip, 'embed'));
          const p = t ? await picture(t.target) : null;
          if (!p) return null;
          const o = Object.assign(base, { type: 'image', src: p.hash, iw: p.w, ih: p.h });
          if (b.flipH) o.flipH = true;
          if (b.flipV) o.flipV = true;
          const sr = kid(kid(node, 'blipFill'), 'srcRect');
          if (sr) { const crop = {}; for (const s of ['l', 't', 'r', 'b']) { const v = num(at(sr, s), 0) / 100000; if (v) crop[s] = r2(v * 1000) / 1000; } if (Object.keys(crop).length) o.crop = crop; }
          if (deep(blip, 'grayscl')) o.fx = { gray: true };
          const am = deep(blip, 'alphaModFix');
          if (am) o.op = r2(num(at(am, 'amt'), 100000) / 100000);
          const prst = at(kid(spPr, 'prstGeom'), 'prst');
          if (prst && prst !== 'rect' && SHAPES[prst]) o.mask = prst;
          const line = readLine(kid(spPr, 'ln'), C);
          if (line && !line.none) o.line = line;
          const sh = readShadow(spPr, C);
          if (sh) o.shadow = sh;
          const d = at(cNvPr, 'descr');
          if (d) o.alt = d.slice(0, 300);
          return o;
        }
        if (node.localName === 'graphicFrame') {
          const gd = deep(node, 'graphicData');
          const uri = at(gd, 'uri') || '';
          if (/table$/.test(uri)) return readTable(deep(gd, 'tbl'), base, C, R);
          if (/chart$/.test(uri)) {
            const c = deep(gd, 'chart');
            const t = c && R.get(rid(c));
            const chart = t ? readChart(await pkg.xml(t.target), C) : null;
            return chart ? Object.assign(base, { type: 'chart', chart }) : null;
          }
          return null;
        }
        if (node.localName === 'cxnSp' || ['line', 'straightConnector1', 'bentConnector2', 'bentConnector3', 'bentConnector4', 'curvedConnector2', 'curvedConnector3', 'curvedConnector4'].includes(at(kid(spPr, 'prstGeom'), 'prst'))) {
          const prst = at(kid(spPr, 'prstGeom'), 'prst') || 'line';
          const line = Object.assign({ c: '#000000', w: 1 }, styleLine() || {}, readLine(kid(spPr, 'ln'), C) || {});
          if (line.none) return null;
          let x = base.x, y = base.y, w = base.w, h = base.h;
          if (b.flipH) { x += w; w = -w; }
          if (b.flipV) { y += h; h = -h; }
          if (base.rot) {
            // turn the ends about the middle
            const cx = base.x + base.w / 2, cy = base.y + base.h / 2, a = base.rot * Math.PI / 180;
            const rp = (px, py) => [cx + (px - cx) * Math.cos(a) - (py - cy) * Math.sin(a), cy + (px - cx) * Math.sin(a) + (py - cy) * Math.cos(a)];
            const [x1, y1] = rp(x, y), [x2, y2] = rp(x + w, y + h);
            x = x1; y = y1; w = x2 - x1; h = y2 - y1;
          }
          const o = { type: 'line', x: r2(x), y: r2(y), w: r2(w), h: r2(h), line };
          if (/^bent/.test(prst)) o.conn = 'elbow'; else if (/^curved/.test(prst)) o.conn = 'curve';
          if (base.hidden) o.hidden = true;
          const sh = readShadow(spPr, C);
          if (sh) o.shadow = sh;
          return o;
        }
        // a shape or a text box
        const geom = kid(spPr, 'prstGeom');
        let shape = at(geom, 'prst') || 'rect';
        const o = Object.assign(base, { type: 'shape' });
        const cust = kid(spPr, 'custGeom');
        if (cust) {
          const pth = readCustom(cust);
          if (pth) { shape = 'custom'; o.path = pth; } else shape = 'rect';
        } else if (!SHAPES[shape]) shape = /ellipse|oval|circle/i.test(shape) ? 'ellipse' : /round/i.test(shape) ? 'roundRect' : 'rect';
        o.shape = shape;
        const gds = deepAll(kid(geom, 'avLst'), 'gd');
        const gv = (nm) => { const g = gds.find((x) => at(x, 'name') === nm); const m = g && /val\s+(-?\d+)/.exec(at(g, 'fmla') || ''); return m ? +m[1] / 100000 : null; };
        if ((shape === 'roundRect' || shape === 'round2SameRect') && gv('adj') != null) o.rad = r2(gv('adj'));
        if (/Callout$/.test(shape) && gv('adj1') != null) o.tail = [r2(gv('adj1')), r2(gv('adj2') || 0)];
        if (b.flipH) o.flipH = true;
        if (b.flipV) o.flipV = true;
        const isTb = at(kid(nv, 'cNvSpPr'), 'txBox') === '1';
        if (isTb) o.tb = true;
        // the look: its own, else its placeholder's, else its style's
        let fill = readFill(spPr, C, null, R);
        if (fill === undefined && lph) fill = readFill(kid(lph, 'spPr'), C, null, opts.lR || lR);
        if (fill === undefined && mph) fill = readFill(kid(mph, 'spPr'), C, null, mR);
        if (fill === undefined) fill = ph || isTb ? { t: 'none' } : styleFill() || { t: 'none' };
        o.fill = await fixFill(fill);
        let line = readLine(kid(spPr, 'ln'), C);
        if (line === undefined && !ph && !isTb) line = styleLine();
        if (line && !line.none && !line.c) { const sl = styleLine(); line.c = sl ? sl.c : '#000000'; }
        o.line = line && !line.none ? line : { none: true };
        const sh = readShadow(spPr, C);
        if (sh) o.shadow = sh;
        // text
        const head = ph && (ph.type === 'title' || ph.type === 'ctrTitle');
        const lists = [];
        if (lph) lists.push(kid(kid(lph, 'txBody'), 'lstStyle'));
        if (mph) lists.push(kid(kid(mph, 'txBody'), 'lstStyle'));
        lists.push(head ? titleStyle : ph ? bodyStyle : otherStyle);
        const bodyPrs = [lph && kid(kid(lph, 'txBody'), 'bodyPr'), mph && kid(kid(mph, 'txBody'), 'bodyPr')].filter(Boolean);
        const fontRef = !ph && kid(style, 'fontRef');
        const tx = readText(kid(node, 'txBody'), { bodyPrs, k, fontColor: fontRef ? colorIn(fontRef, C) : null }, lists.filter(Boolean), C, head, R);
        if (tx) {
          o.text = tx.delta;
          o.td = tx.td;
          o.va = tx.va;
          if (tx.ins.some((v, i) => Math.abs(v - INSET[i]) > 0.05)) o.ins = tx.ins.map((v) => r2(v * k));
          o.fit = tx.fit === 'shrink' ? 'shrink' : tx.fit === 'grow' ? 'grow' : undefined;
        } else o.text = [];
        if (ph) o.ph = ph.type === 'ctrTitle' ? 'ctrTitle' : ph.type === 'title' ? 'title' : ph.type === 'subTitle' ? 'sub' : ph.type === 'pic' ? 'pic' : ph.type === 'body' || ph.type === 'obj' ? 'body' : undefined;
        if (o.ph === 'pic' && deltaEmpty(o.text)) o.line = { c: '@text', w: 1, dash: 'dash', op: 0.35 };
        if (!o.ph) delete o.ph;
        // a shape with nothing to show
        if (deltaEmpty(o.text) && o.fill.t === 'none' && o.line.none && !o.ph) return null;
        return o;
      };
      // the background: the slide's, else its layout's, else its master's
      const bgOf = async (doc, R) => {
        const bg = deep(deep(doc, 'cSld'), 'bg');
        if (!bg) return undefined;
        const bgPr = kid(bg, 'bgPr');
        if (bgPr) {
          const f = readFill(bgPr, C, null, R);
          if (f && f.t === 'img') { const p = await picture(f.pending); return p ? { t: 'img', src: p.hash, fit: f.fit === 'tile' ? 'tile' : 'cover' } : undefined; }
          return f && f.t !== 'none' ? f : undefined;
        }
        const ref = kid(bg, 'bgRef');
        if (ref) {
          const c = colorIn(ref, C);
          const i = num(at(ref, 'idx'), 0);
          const style = i >= 1001 ? T.bgFills[i - 1001] : T.fills[i - 1];
          if (style) {
            const wrap = { children: [style] };
            const f = readFill(wrap, C, c, R);
            if (f && f.t !== 'img' && f.t !== 'none') return f;
          }
          return c ? { t: 'solid', c: c.c } : undefined;
        }
        return undefined;
      };
      const bg = (await bgOf(sld, sR)) || (await bgOf(layout, lR)) || (await bgOf(master, mR)) || { t: 'solid', c: C.scheme[map.bg1 || 'lt1'] || '#ffffff' };
      const sldRoot = deep(sld, 'sld');
      const showMaster = at(sldRoot, 'showMasterSp') !== '0';
      const layoutShowsMaster = at(deep(layout, 'sldLayout'), 'showMasterSp') !== '0';
      const ident = { f: (x, y) => [x, y], s: [1, 1] };
      // what the master and layout draw on every slide comes first, locked in place
      if (showMaster) {
        if (layoutShowsMaster && master) await walk(deep(deep(master, 'cSld'), 'spTree'), ident, { layer: true, lock: true, R: mR });
        if (layout) await walk(deep(deep(layout, 'cSld'), 'spTree'), ident, { layer: true, lock: true, R: lR, lR });
      }
      await walk(deep(deep(sld, 'cSld'), 'spTree'), ident, {});
      // notes
      let notes = [];
      const notesPath = relOfType(sR, 'notesSlide');
      if (notesPath) {
        const nd = await pkg.xml(notesPath);
        const body = deepAll(nd, 'sp').find((s) => { const p = phInfo(s); return p && p.type === 'body'; });
        if (body) {
          const tx = readText(kid(body, 'txBody'), { bodyPrs: [], k: 1 }, [], C, false, null);
          if (tx && !deltaEmpty(tx.delta)) notes = tx.delta.map((d) => { if (!d.attributes) return d; const a = Object.assign({}, d.attributes); delete a.size; delete a.font; delete a.color; return Object.keys(a).length ? { insert: d.insert, attributes: a } : { insert: d.insert }; });
        }
      }
      // transition and timing
      const tr = deepAll(sld, 'transition')[0];
      let trans, adv;
      if (tr) {
        const kinds = { fade: 'fade', push: 'push', wipe: 'wipe', cover: 'cover', pull: 'uncover', split: 'split', zoom: 'zoom', circle: 'circle', wheel: 'clock', wheelReverse: 'clock', blinds: 'blinds', dissolve: 'dissolve', randomBar: 'dissolve', checker: 'dissolve', strips: 'wipe', newsflash: 'zoom', plus: 'zoom', diamond: 'circle', wedge: 'clock', comb: 'blinds', random: 'fade', cut: null, flip: 'flip', vortex: 'zoom', ripple: 'circle', glitter: 'dissolve', honeycomb: 'dissolve', shred: 'dissolve', switch: 'flip', gallery: 'push', cube: 'push', doors: 'split', window: 'split', ferris: 'push', conveyor: 'push', pan: 'push', reveal: 'fade', warp: 'zoom', flythrough: 'zoom', flash: 'fadeBlack', prism: 'push', morph: 'fade' };
        const ch = [...tr.children].find((c) => c.localName !== 'sndAc' && c.localName !== 'extLst');
        if (ch && kinds[ch.localName] !== undefined && kinds[ch.localName]) {
          trans = { k: ch.localName === 'fade' && at(ch, 'thruBlk') === '1' ? 'fadeBlack' : kinds[ch.localName] };
          const d = at(ch, 'dir');
          if (d) trans.dir = { l: 'left', r: 'right', u: 'up', d: 'down' }[d] || undefined;
          const dur = num(at(tr, 'dur') || at(deepAll(sld, 'transition').find((x) => at(x, 'dur')), 'dur'), 0);
          trans.d = dur ? r2(dur / 1000) : { fast: 0.4, med: 0.7, slow: 1.1 }[at(tr, 'spd') || 'med'] || 0.7;
        }
        if (at(tr, 'advTm')) adv = r2(num(at(tr, 'advTm'), 0) / 1000);
      }
      const hasCtr = objs.some((o) => o.ph === 'ctrTitle');
      const anims = readAnims(sld, objs);
      for (const o of objs) { delete o._sid; delete o._gsid; }
      out.push({ layout: hasCtr ? 'title' : 'blank', bg, objs, notes, tr: trans, adv: adv || undefined, hidden: at(sldRoot, 'show') === '0' || undefined, noDecor: true, anims });
    }
    // the deck's theme, for new slides made later
    let themeX = null;
    if (deckTheme) {
      const { T, C } = deckTheme;
      const s = (k2) => C.scheme[(C.map && C.map[k2]) || k2] || C.scheme[k2];
      const bg0 = out[0] && out[0].bg && out[0].bg.t !== 'img' ? out[0].bg : { t: 'solid', c: s('bg1') || '#ffffff' };
      themeX = { name: T.name, bg: bg0, text: s('tx1') || '#000000', title: s('tx1') || '#000000', light: s('bg2') || '#eeeeee', dark: s('tx2') || '#222222', a: [1, 2, 3, 4, 5, 6].map((i) => C.scheme['accent' + i] || '#4472c4'), hf: T.fonts.major, bf: T.fonts.minor, decor: [] };
      if (C.scheme.hlink) themeX.link = C.scheme.hlink;
    }
    let docTitle = null;
    try { const core = await pkg.xml('docProps/core.xml'); docTitle = (deep(core, 'title') || {}).textContent || null; } catch (e) { /* none */ }
    return { slides: out, W, H, fresh, themeX, title: (docTitle || '').trim() || String(name || '').replace(/\.[a-z0-9]+$/i, ''), missing };
  }
  // animations: the common entrance, emphasis and exit effects, in their order
  function readAnims(sld, objs) {
    const timing = deep(sld, 'timing');
    if (!timing) return [];
    // spids in the file -> our objects: by the order the file lists its shapes
    const ids = new Map();
    for (const o of objs) { if (o._sid && !ids.has(o._sid)) ids.set(o._sid, o.id); if (o._gsid && !ids.has(o._gsid)) ids.set(o._gsid, o.id); }
    const out = [];
    const FX = { 1: 'appear', 10: 'fade', 2: 'fly', 53: 'zoom', 22: 'wipe', 21: 'wheel', 23: 'zoom', 16: 'split', 26: 'bounce', 42: 'rise', 47: 'float', 55: 'zoom', 8: 'spin', 32: 'pulse', 9: 'teeter', 35: 'grow', 6: 'grow', 27: 'pulse' };
    for (const ctn of deepAll(timing, 'cTn')) {
      const cls = at(ctn, 'presetClass');
      if (!cls || !['entr', 'exit', 'emph'].includes(cls)) continue;
      const tgt = deep(ctn, 'spTgt');
      const obj = tgt && ids.get(at(tgt, 'spid'));
      if (!obj) continue;
      const kind = cls === 'entr' ? 'in' : cls === 'exit' ? 'out' : 'em';
      const fx = FX[num(at(ctn, 'presetID'), 0)] || (kind === 'em' ? 'pulse' : 'fade');
      const node = at(ctn, 'nodeType');
      const trig = node === 'withEffect' ? 'with' : node === 'afterEffect' ? 'after' : 'click';
      const sub = num(at(ctn, 'presetSubtype'), 0);
      const dir = { 1: 'top', 2: 'right', 4: 'bottom', 8: 'left' }[sub];
      const durN = deepAll(ctn, 'cTn').map((c) => num(at(c, 'dur'), 0)).filter((d) => d > 0);
      const a = { id: uid(), obj, kind, fx, trig, dur: r2((durN.length ? Math.max(...durN) : 500) / 1000) };
      if (fx === 'fly' && dir) a.dir = dir;
      out.push(a);
    }
    return EFFECTS ? out.filter((a) => EFFECTS[a.kind] ? EFFECTS[a.kind].some((e) => (Array.isArray(e) ? e[0] : e) === a.fx) : true) : out;
  }
  // a free shape: its first path, in parts of its box
  function readCustom(cust) {
    const p = deep(kid(cust, 'pathLst'), 'path');
    if (!p) return null;
    const pw = num(at(p, 'w'), 0), ph = num(at(p, 'h'), 0);
    const all = deepAll(kid(cust, 'pathLst'), 'pt');
    const W = pw || Math.max(1, ...all.map((x) => num(at(x, 'x'), 0))), H = ph || Math.max(1, ...all.map((x) => num(at(x, 'y'), 0)));
    const out = [];
    const pt = (n) => [r2(num(at(n, 'x'), 0) / W * 1000) / 1000, r2(num(at(n, 'y'), 0) / H * 1000) / 1000];
    for (const path of kids(kid(cust, 'pathLst'), 'path')) {
      for (const c of path.children) {
        const pts = kids(c, 'pt').map(pt);
        if (c.localName === 'moveTo' && pts[0]) out.push(['M', ...pts[0]]);
        else if (c.localName === 'lnTo' && pts[0]) out.push(['L', ...pts[0]]);
        else if (c.localName === 'cubicBezTo' && pts.length === 3) out.push(['C', ...pts[0], ...pts[1], ...pts[2]]);
        else if (c.localName === 'quadBezTo' && pts.length === 2) out.push(['Q', ...pts[0], ...pts[1]]);
        else if (c.localName === 'close') out.push(['Z']);
      }
      if (out.length > 4000) break;
    }
    return out.length > 1 ? out : null;
  }
  function readTable(tbl, base, C, R) {
    if (!tbl) return null;
    const cols = deepAll(kid(tbl, 'tblGrid'), 'gridCol').map((g) => num(at(g, 'w'), 0));
    const total = cols.reduce((a, b) => a + b, 0) || 1;
    const tblPr = kid(tbl, 'tblPr');
    const sizes = [];
    const rows = kids(tbl, 'tr').map((tr) => ({
      h: r2(fromEmu(at(tr, 'h') || 0)),
      cells: kids(tr, 'tc').map((tc) => {
        const tcPr = kid(tc, 'tcPr');
        const tx = readText(kid(tc, 'txBody'), { bodyPrs: [], k: 1 }, [], C, false, R);
        const cell = { text: tx ? tx.delta : [] };
        if (tx) sizes.push(tx.td.s);
        const f = readFill(tcPr, C, null, R);
        if (f && f.t === 'solid') cell.fill = f.c;
        const an = at(tcPr, 'anchor');
        if (an === 'ctr') cell.va = 'middle'; else if (an === 'b') cell.va = 'bottom';
        if (tx && tx.td.al && tx.td.al !== 'left') cell.al = tx.td.al;
        return cell;
      }),
    }));
    if (!rows.length) return null;
    const fs = sizes.length ? sizes.sort((a, b) => a - b)[Math.floor(sizes.length / 2)] : 16;
    return Object.assign(base, { type: 'table', rows, cw: cols.map((c) => r2(c / total * 1000) / 1000), ts: { head: at(tblPr, 'firstRow') === '1', band: at(tblPr, 'bandRow') === '1', fs } });
  }
  function readChart(doc, C) {
    if (!doc) return null;
    const plot = deep(doc, 'plotArea');
    if (!plot) return null;
    const kinds = { barChart: 'column', bar3DChart: 'column', lineChart: 'line', line3DChart: 'line', areaChart: 'area', area3DChart: 'area', pieChart: 'pie', pie3DChart: 'pie', ofPieChart: 'pie', doughnutChart: 'doughnut', scatterChart: 'scatter', bubbleChart: 'scatter', radarChart: 'line' };
    const typeEl = [...plot.children].find((c) => kinds[c.localName]);
    if (!typeEl) return null;
    let kind = kinds[typeEl.localName];
    if (kind === 'column' && at(kid(typeEl, 'barDir'), 'val') === 'bar') kind = 'bar';
    const vals = (n) => {
      const cache = deep(n, 'numCache') || deep(n, 'strCache') || deep(n, 'numLit') || deep(n, 'strLit');
      if (!cache) return [];
      const count = num(at(kid(cache, 'ptCount'), 'val'), 0);
      const out = Array(count).fill(null);
      for (const p of kids(cache, 'pt')) out[num(at(p, 'idx'), 0)] = (kid(p, 'v') || {}).textContent;
      return out;
    };
    let labels = [];
    const series = kids(typeEl, 'ser').map((s, i) => {
      const cat = kid(s, 'cat') || kid(s, 'xVal');
      if (cat && !labels.length) labels = vals(cat).map((v) => (v == null ? '' : String(v)));
      const v = vals(kid(s, 'val') || kid(s, 'yVal')).map((x) => num(x, 0));
      const name = vals(kid(s, 'tx')).join('') || (kid(s, 'tx') && deep(kid(s, 'tx'), 'v') ? deep(kid(s, 'tx'), 'v').textContent : '') || 'Series ' + (i + 1);
      const out = { name, values: v };
      const c = colorIn(kid(kid(s, 'spPr'), 'solidFill'), C);
      if (c && kind !== 'pie' && kind !== 'doughnut') out.c = c.c;
      return out;
    }).filter((s) => s.values.length);
    if (!series.length) return null;
    const n = Math.max(...series.map((s) => s.values.length));
    while (labels.length < n) labels.push(String(labels.length + 1));
    const chart = { kind, labels: labels.slice(0, n), series };
    const grouping = at(kid(typeEl, 'grouping'), 'val');
    if (grouping === 'stacked' || grouping === 'percentStacked') chart.stacked = true;
    const lg = deep(doc, 'legend');
    chart.legend = lg ? ({ r: 'right', t: 'top', l: 'right', b: 'bottom', tr: 'right' }[at(kid(lg, 'legendPos'), 'val')] || 'right') : 'none';
    const t = deep(doc, 'title');
    const tt = t ? deepAll(t, 't').map((x) => x.textContent).join('') : '';
    if (tt) chart.title = tt;
    const dl = deep(typeEl, 'dLbls');
    if (dl && at(kid(dl, 'showVal'), 'val') === '1') chart.values = true;
    return chart;
  }

  // ---- putting imported slides into the presentation ---------------------------------------------
  // a presentation with nothing in it yet takes the file's size and look
  function isFresh() {
    const ids = order();
    if (ids.length > 1) return false;
    if (!ids.length) return true;
    const v = slideView(ids[0]);
    return !!v && v.objs.every((o) => o.ph && deltaEmpty(o.text)) && !(notesText(ids[0]) && notesText(ids[0]).length);
  }
  function addSlides(r) {
    const plains = r.slides;
    if (!plains.length) return [];
    const ids = [];
    change(() => {
      if (r.fresh) {
        for (const id of order()) slidesMap.delete(id);
        if (r.W && r.H) meta.set('size', [r.W, r.H]);
        if (r.themeX) { meta.set('theme', 'office'); meta.set('themeX', r.themeX); }
        const t = String(meta.get('title') || '');
        if (r.title && (!t || /^untitled/i.test(t))) meta.set('title', r.title.slice(0, 200));
      }
      let pos = r.fresh ? 0 : (order().length ? Math.max(...order().map((id) => slideY(id).get('pos') || 0)) : 0);
      for (const p of plains) {
        const id = uid();
        p.pos = ++pos;
        slidesMap.set(id, makeSlide(p));
        ids.push(id);
      }
    });
    orderCache = null;
    if (ids[0]) goSlide(ids[0]);
    viewsChangedAll();
    return ids;
  }
  async function importPptxFile(file) {
    if (!canEdit()) return;
    busy('Opening ' + (file.name || 'the PowerPoint file') + '…');
    try {
      const r = await importPptxBuffer(await file.arrayBuffer(), file.name);
      const ids = addSlides(r);
      done();
      toast(`${ids.length} slide${ids.length === 1 ? '' : 's'} added from PowerPoint` + (r.missing ? ` (${r.missing} picture${r.missing === 1 ? '' : 's'} in a format Pi Notes can’t show were left out)` : ''), 5000);
    } catch (e) {
      console.error(e);
      done();
      toast('That PowerPoint file couldn’t be read: ' + (e.message || e), 6000);
    }
  }

  // ================================================================================================
  // PDF out: every page a picture (slides, slides with notes, or handouts)
  // ================================================================================================
  function pdfFromPages(pages) {       // pages: [{ w, h, jpeg: Uint8Array, iw, ih, links: [{ x, y, w, h, url }] }]
    const objs = [];
    const add = (s) => { objs.push(s); return objs.length; };
    const catalog = add(null), pagesObj = add(null);
    const kidsRefs = [];
    for (const p of pages) {
      const img = add({ stream: p.jpeg, dict: `/Type /XObject /Subtype /Image /Width ${p.iw} /Height ${p.ih} /ColorSpace /DeviceRGB /BitsPerComponent 8 /Filter /DCTDecode` });
      const content = enc.encode(`q ${p.w.toFixed(2)} 0 0 ${p.h.toFixed(2)} 0 0 cm /Im0 Do Q`);
      const cont = add({ stream: content, dict: '' });
      const annots = (p.links || []).map((l) => add(`<< /Type /Annot /Subtype /Link /Rect [${l.x.toFixed(2)} ${(p.h - l.y - l.h).toFixed(2)} ${(l.x + l.w).toFixed(2)} ${(p.h - l.y).toFixed(2)}] /Border [0 0 0] /A << /S /URI /URI (${String(l.url).replace(/[()\\]/g, (c) => '\\' + c).replace(/[^\x20-\x7e]/g, '')}) >> >>`));
      const page = add(`<< /Type /Page /Parent ${pagesObj} 0 R /MediaBox [0 0 ${p.w.toFixed(2)} ${p.h.toFixed(2)}] /Resources << /XObject << /Im0 ${img} 0 R >> >> /Contents ${cont} 0 R${annots.length ? ` /Annots [${annots.map((a) => a + ' 0 R').join(' ')}]` : ''} >>`);
      kidsRefs.push(page);
    }
    objs[catalog - 1] = `<< /Type /Catalog /Pages ${pagesObj} 0 R >>`;
    objs[pagesObj - 1] = `<< /Type /Pages /Kids [${kidsRefs.map((k) => k + ' 0 R').join(' ')}] /Count ${kidsRefs.length} >>`;
    const info = add(`<< /Title (${title().replace(/[()\\]/g, (c) => '\\' + c).replace(/[^\x20-\x7e]/g, '')}) /Producer (Pi Notes) >>`);
    const chunks = [enc.encode('%PDF-1.4\n%\xe2\xe3\xcf\xd3\n')];
    let off = chunks[0].length;
    const offsets = [];
    objs.forEach((o, i) => {
      offsets.push(off);
      let parts;
      if (o && o.stream) parts = [enc.encode(`${i + 1} 0 obj\n<< ${o.dict} /Length ${o.stream.length} >>\nstream\n`), o.stream, enc.encode('\nendstream\nendobj\n')];
      else parts = [enc.encode(`${i + 1} 0 obj\n${o}\nendobj\n`)];
      for (const p of parts) { chunks.push(p); off += p.length; }
    });
    const xref = [`xref\n0 ${objs.length + 1}\n0000000000 65535 f \n`, ...offsets.map((o) => String(o).padStart(10, '0') + ' 00000 n \n')].join('');
    chunks.push(enc.encode(xref + `trailer\n<< /Size ${objs.length + 1} /Root ${catalog} 0 R /Info ${info} 0 R >>\nstartxref\n${off}\n%%EOF\n`));
    return new Blob(chunks, { type: 'application/pdf' });
  }
  function wrapLines(ctx, text, width) {
    const out = [];
    for (const para of String(text).split('\n')) {
      if (!para.trim()) { out.push(''); continue; }
      let line = '';
      for (const word of para.split(/(\s+)/)) {
        const t = line + word;
        if (ctx.measureText(t).width > width && line.trim()) { out.push(line.trimEnd()); line = word.trimStart(); }
        else line = t;
      }
      if (line) out.push(line.trimEnd());
    }
    return out;
  }
  async function exportPdf(opts) {
    opts = opts || {};
    const views = allViews().filter((x) => !x.v.hidden);
    if (!views.length) { toast('There are no slides to show'); return; }
    busy('Making the PDF…');
    try {
      await ensureImages(hashesOf(views.map((x) => x.v)));
      const env = renderEnv({ hints: false });
      const [W, H] = slideSize();
      const pages = [];
      const linksOf = (v, x0, y0, k) => v.objs.filter((o) => o.href && /^(https?:|mailto:)/i.test(o.href) && !o.hidden).map((o) => { const b = objBounds(o); return { x: x0 + b.x * k, y: y0 + b.y * k, w: (b.x2 - b.x) * k, h: (b.y2 - b.y) * k, url: o.href }; });
      const jpeg = async (c) => ({ jpeg: await canvasBytes(c, 'image/jpeg', 0.9), iw: c.width, ih: c.height });
      if (opts.handout) {
        // portrait A4 pages, several slides each, with lines for writing beside them when there are three
        const per = opts.handout, PW = 595, PH = 842, S = 2.5;
        const cols = per === 1 ? 1 : 2, rows = Math.ceil(per / cols);
        for (let p = 0; p < views.length; p += per) {
          busy(`Making the PDF… page ${p / per + 1}`);
          const c = document.createElement('canvas');
          c.width = PW * S; c.height = PH * S;
          const ctx = c.getContext('2d');
          ctx.scale(S, S);
          ctx.fillStyle = '#ffffff'; ctx.fillRect(0, 0, PW, PH);
          ctx.fillStyle = '#555'; ctx.font = '400 9px "Avenir Next", Arial, sans-serif'; ctx.textBaseline = 'top';
          ctx.fillText(title(), 36, 20);
          ctx.textAlign = 'right'; ctx.fillText(String(p / per + 1), PW - 36, 20); ctx.textAlign = 'left';
          const cw = (PW - 72 - (cols - 1) * 24) / cols, chh = (PH - 80 - (rows - 1) * 20) / rows;
          const links = [];
          for (let j = 0; j < per && p + j < views.length; j++) {
            const { v, i } = views[p + j];
            const col2 = j % cols, row = Math.floor(j / cols);
            const k = Math.min(cw / W, chh / H);
            const x = 36 + col2 * (cw + 24) + (cw - W * k) / 2, y = 44 + row * (chh + 20) + (chh - H * k) / 2;
            const sc = renderSlide(v, i, Math.round(W * k * S), env);
            ctx.drawImage(sc, x, y, W * k, H * k);
            ctx.strokeStyle = '#bbb'; ctx.lineWidth = 0.5; ctx.strokeRect(x, y, W * k, H * k);
            links.push(...linksOf(v, x, y, k));
          }
          pages.push(Object.assign({ w: PW, h: PH, links }, await jpeg(c)));
        }
      } else if (opts.notes) {
        // a page per slide: the slide at the top, its notes below
        const PW = 595, PH = 842, S = 2.5;
        for (const { id, v, i } of views) {
          busy(`Making the PDF… slide ${i + 1}`);
          const c = document.createElement('canvas');
          c.width = PW * S; c.height = PH * S;
          const ctx = c.getContext('2d');
          ctx.scale(S, S);
          ctx.fillStyle = '#ffffff'; ctx.fillRect(0, 0, PW, PH);
          const k = Math.min((PW - 72) / W, (PH * 0.45) / H);
          const x = (PW - W * k) / 2, y = 40;
          ctx.drawImage(renderSlide(v, i, Math.round(W * k * S), env), x, y, W * k, H * k);
          ctx.strokeStyle = '#bbb'; ctx.lineWidth = 0.5; ctx.strokeRect(x, y, W * k, H * k);
          ctx.fillStyle = '#222'; ctx.font = '400 11px "Avenir Next", "Helvetica Neue", Arial, sans-serif'; ctx.textBaseline = 'top';
          const n = notesText(id);
          const lines = wrapLines(ctx, n ? n.toString().trim() : '', PW - 96);
          let ty = y + H * k + 28;
          for (const ln of lines) { if (ty > PH - 40) break; ctx.fillText(ln, 48, ty); ty += 15; }
          ctx.fillStyle = '#888'; ctx.font = '400 9px "Avenir Next", Arial, sans-serif'; ctx.textAlign = 'right';
          ctx.fillText(String(i + 1), PW - 36, PH - 28);
          pages.push(Object.assign({ w: PW, h: PH, links: linksOf(v, x, y, k) }, await jpeg(c)));
        }
      } else {
        const width = Math.min(2400, Math.max(1600, W * 2));
        for (const { v, i } of views) {
          if (i % 4 === 0) busy(`Making the PDF… slide ${i + 1} of ${views.length}`);
          const c = renderSlide(v, i, width, env);
          pages.push(Object.assign({ w: W, h: H, links: linksOf(v, 0, 0, 1) }, await jpeg(c)));
        }
      }
      const blob = pdfFromPages(pages);
      done();
      download(blob, safeName(title()) + (opts.notes ? ' - notes' : opts.handout ? ' - handouts' : '') + '.pdf');
    } catch (e) {
      console.error(e);
      toast('The PDF couldn’t be made: ' + (e.message || e), 6000);
    }
  }

  // every slide as a picture, in a .zip
  async function exportPngs() {
    const views = allViews();
    if (!views.length) return;
    busy('Drawing the slides…');
    try {
      await ensureImages(hashesOf(views.map((x) => x.v)));
      const env = renderEnv({ hints: false });
      const [W] = slideSize();
      const files = [];
      const pad = String(views.length).length;
      for (const { v, i } of views) {
        const c = renderSlide(v, i, Math.max(1920, W * 2), env);
        files.push({ name: `${safeName(title())} ${String(i + 1).padStart(pad, '0')}.png`, data: await canvasBytes(c, 'image/png') });
      }
      done();
      download(await makeZip(files), safeName(title()) + ' - slides.zip');
    } catch (e) { toast('The pictures couldn’t be made: ' + (e.message || e), 6000); }
  }

  // ================================================================================================
  // PDF in: each page becomes a slide with the page as its picture
  // ================================================================================================
  let pdfjs = null;
  function loadPdfJs() {
    if (!pdfjs) {
      pdfjs = new Promise((resolve, reject) => {
        if (window.pdfjsLib) { resolve(window.pdfjsLib); return; }
        const s = document.createElement('script');
        s.src = '/lib/pdf.min.js';
        s.onload = () => { if (!window.pdfjsLib) { reject(new Error('PDF reader missing')); return; } window.pdfjsLib.GlobalWorkerOptions.workerSrc = '/lib/pdf.worker.min.js'; resolve(window.pdfjsLib); };
        s.onerror = () => { pdfjs = null; reject(new Error('The PDF reader couldn’t be loaded')); };
        document.head.append(s);
      });
    }
    return pdfjs;
  }
  async function importPdfFile(file) {
    if (!canEdit()) return;
    busy('Opening ' + (file.name || 'the PDF') + '…');
    try {
      const lib = await loadPdfJs();
      const pdf = await lib.getDocument({ data: new Uint8Array(await file.arrayBuffer()), isEvalSupported: false }).promise;
      const n = Math.min(pdf.numPages, 300);
      const first = await pdf.getPage(1);
      const vp1 = first.getViewport({ scale: 1 });
      const fresh = isFresh();
      let W, H;
      if (fresh) {
        // the slide takes the page's shape, at a slide-like size
        const k = 960 / Math.max(vp1.width, vp1.height) * (vp1.width >= vp1.height ? 1 : 960 / 540 * 0.5625);
        W = r2(vp1.width * k); H = r2(vp1.height * k);
        if (vp1.width < vp1.height) { H = 960; W = r2(960 * vp1.width / vp1.height); }
        else { W = 960; H = r2(960 * vp1.height / vp1.width); }
      } else [W, H] = slideSize();
      const slides = [];
      for (let p = 1; p <= n; p++) {
        busy(`Reading page ${p} of ${n}…`);
        const page = p === 1 ? first : await pdf.getPage(p);
        const vp0 = page.getViewport({ scale: 1 });
        const scale = Math.min(4, 2000 / Math.max(vp0.width, vp0.height));
        const vp = page.getViewport({ scale });
        const c = document.createElement('canvas');
        c.width = Math.round(vp.width); c.height = Math.round(vp.height);
        const ctx = c.getContext('2d');
        ctx.fillStyle = '#ffffff'; ctx.fillRect(0, 0, c.width, c.height);
        await page.render({ canvasContext: ctx, viewport: vp }).promise;
        const bytes = await canvasBytes(c, 'image/jpeg', 0.88);
        const hash = await storePicture(bytes, 'image/jpeg');
        const k = Math.min(W / c.width, H / c.height);
        const w = r2(c.width * k), h = r2(c.height * k);
        // the page's words go into the notes, so they can be found and copied
        let words = '';
        try { const tc = await page.getTextContent(); words = tc.items.map((it) => it.str + (it.hasEOL ? '\n' : ' ')).join('').replace(/[ \t]+/g, ' ').replace(/\n{3,}/g, '\n\n').trim().slice(0, 20000); } catch (e) { /* no words */ }
        slides.push({ layout: 'blank', bg: { t: 'solid', c: '#ffffff' }, noDecor: true, objs: [{ id: uid(), type: 'image', src: hash, iw: c.width, ih: c.height, x: r2((W - w) / 2), y: r2((H - h) / 2), w, h, z: 1, alt: `Page ${p}` }], notes: words ? [{ insert: words + '\n' }] : [], anims: [] });
        page.cleanup();
      }
      const ids = addSlides({ slides, W, H, fresh, themeX: null, title: String(file.name || '').replace(/\.pdf$/i, '') });
      done();
      toast(`${ids.length} page${ids.length === 1 ? '' : 's'} added as slides` + (pdf.numPages > n ? ` (the first ${n})` : ''), 5000);
    } catch (e) {
      console.error(e);
      done();
      toast('That PDF couldn’t be read: ' + (e.message || e), 6000);
    }
  }

  // ================================================================================================
  // An outline: headings become slides, the lines under them their points
  // ================================================================================================
  function outlineSlides(text) {
    const lines = String(text).replace(/\r\n?/g, '\n').split('\n');
    const md = lines.some((l) => /^#{1,3}\s/.test(l));
    const out = [];
    let cur = null;
    const start = (t) => { cur = { title: t.trim(), points: [] }; out.push(cur); };
    for (const raw of lines) {
      if (/^\s*(---+|\*\*\*+)\s*$/.test(raw)) { cur = null; continue; }
      if (!raw.trim()) { if (!md && cur && cur.points.length) cur = null; continue; }
      const h = /^(#{1,3})\s+(.*)$/.exec(raw);
      if (h) { start(h[2]); continue; }
      const indent = raw.match(/^\s*/)[0].replace(/\t/g, '    ').length;
      const bullet = /^\s*([-*+•]|\d+[.)])\s+(.*)$/.exec(raw);
      if (!cur) { start(bullet ? bullet[2] : raw); continue; }
      if (!md && indent === 0 && !bullet && !cur.points.length && cur.title === '') { cur.title = raw.trim(); continue; }
      cur.points.push({ t: (bullet ? bullet[2] : raw.trim()).replace(/\*\*(.+?)\*\*/g, '$1'), lvl: Math.min(4, Math.floor(indent / 2)), num: bullet && /\d/.test(bullet[1]) });
    }
    return out.filter((s) => s.title || s.points.length);
  }
  async function importOutlineFile(file) {
    if (!canEdit()) return;
    try {
      const text = await file.text();
      const items = outlineSlides(text);
      if (!items.length) { toast('There’s no text in that file'); return; }
      const [W, H] = slideSize();
      const slides = items.map((s, n) => {
        const layout = n === 0 && !s.points.length ? 'title' : s.points.length ? 'content' : 'section';
        const objs = layoutObjects(layout);
        const tBox = objs.find((o) => o.ph === 'title' || o.ph === 'ctrTitle');
        if (tBox) tBox.text = [{ insert: s.title.replace(/^#+\s*/, '') + '\n' }];
        const body = objs.find((o) => o.ph === 'body' || o.ph === 'sub');
        if (body && s.points.length) {
          const minLvl = Math.min(...s.points.map((p) => p.lvl));
          body.text = s.points.flatMap((p) => [{ insert: p.t }, { insert: '\n', attributes: Object.assign({ list: p.num ? 'ordered' : 'bullet' }, p.lvl > minLvl ? { indent: p.lvl - minLvl } : {}) }]);
        }
        void W; void H;
        return { layout, objs, notes: [], anims: [] };
      });
      const ids = addSlides({ slides, fresh: isFresh(), title: items[0].title });
      toast(`${ids.length} slide${ids.length === 1 ? '' : 's'} made from the outline`, 4000);
    } catch (e) { toast('That file couldn’t be read: ' + (e.message || e), 5000); }
  }

  // ---- arriving from the Pi Notes library: a file to bring in, or something to do first ------------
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
    if (isOwner() && PRES.pid) {
      const h = await handoffTake(PRES.pid);
      if (h && h.blob && Date.now() - (h.at || 0) < 3600e3) await importFile(new File([h.blob], h.name || 'file', { type: h.type || h.blob.type || '' }));
    }
    if (extra === 'share' && typeof shareDialog === 'function') shareDialog();
    else if (extra === 'present' && typeof startShow === 'function') startShow(order()[0]);
    else if (extra === 'pptx') exportPptx();
  }

  // ---- the menu's entry points ---------------------------------------------------------------------
  const pick = (accept) => (typeof pickFiles === 'function' ? pickFiles(accept, false) : Promise.resolve(null));
  async function importFile(file) {
    if (!file) return;
    const n = (file.name || '').toLowerCase();
    if (/\.pptx$|\.potx$|\.ppsx$/.test(n)) return importPptxFile(file);
    if (/\.pdf$/.test(n) || file.type === 'application/pdf') return importPdfFile(file);
    if (/\.(txt|md|markdown)$/.test(n) || /^text\//.test(file.type)) return importOutlineFile(file);
    if (/^image\//.test(file.type) || /\.(png|jpe?g|gif|webp|heic|heif|svg)$/.test(n)) return insertPictures([file]);
    if (/\.ppt$/.test(n)) { toast('Old .ppt files can’t be opened: save it as .pptx in PowerPoint first', 6000); return; }
    toast('Pi Notes can’t open that kind of file here', 4000);
  }
  return {
    importPptx: async () => { const f = await pick('.pptx,.potx,.ppsx,application/vnd.openxmlformats-officedocument.presentationml.presentation'); if (f) importPptxFile(f[0]); },
    importPdf: async () => { const f = await pick('.pdf,application/pdf'); if (f) importPdfFile(f[0]); },
    importOutline: async () => { const f = await pick('.txt,.md,.markdown,text/plain,text/markdown'); if (f) importOutlineFile(f[0]); },
    importFile,
    afterOpen,
    exportPptx,
    exportPdf,
    exportPngs,
    // for tests and the library
    _readPptx: importPptxBuffer,
    _outline: outlineSlides,
    ensureImages: (views) => ensureImages(hashesOf(views)),
  };
})();
