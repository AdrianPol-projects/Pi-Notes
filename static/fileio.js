'use strict';
// Pi Notes: zip files in and out (Excel and Word files are zip files of XML), for Sheets and Documents.

async function unzipFile(buf) {
  const u8 = new Uint8Array(buf), dv = new DataView(u8.buffer, u8.byteOffset, u8.byteLength);
  let end = -1;
  for (let i = u8.length - 22; i >= Math.max(0, u8.length - 65557); i--) if (dv.getUint32(i, true) === 0x06054b50) { end = i; break; }
  if (end < 0) throw new Error('it isn’t a Word or Excel file');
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
    if (en.usize > 300e6) throw new Error('a part of it is too big');
    const start = en.at + 30 + dv.getUint16(en.at + 26, true) + dv.getUint16(en.at + 28, true);
    const data = u8.subarray(start, start + en.csize);
    if (en.method === 0) return data;
    if (en.method !== 8) throw new Error('it is packed in a way Pi Notes can’t open');
    if (typeof DecompressionStream === 'undefined') throw new Error('this browser can’t unpack it (an iPadOS update helps)');
    const out = new Blob([data]).stream().pipeThrough(new DecompressionStream('deflate-raw'));
    return new Uint8Array(await new Response(out).arrayBuffer());
  };
  const text = async (name) => { const d = await read(name); return d ? new TextDecoder().decode(d) : null; };
  return { names: [...entries.keys()], read, text };
}
const parseXml = (s) => new DOMParser().parseFromString(s || '<x/>', 'application/xml');
const byTag = (node, name) => (node ? [...node.getElementsByTagNameNS('*', name)] : []);
const kid = (node, name) => (node ? [...node.children].find((c) => c.localName === name) : null);
const kids = (node, name) => (node ? [...node.children].filter((c) => c.localName === name) : []);
const attr = (node, name) => {
  if (!node) return null;
  for (const a of node.attributes) if (a.localName === name) return a.value;
  return null;
};
function relsOf(text, base) {      // Id -> path inside the zip
  const m = new Map();
  for (const r of byTag(parseXml(text), 'Relationship')) {
    let t = r.getAttribute('Target') || '';
    if (r.getAttribute('TargetMode') === 'External') continue;
    t = t.startsWith('/') ? t.slice(1) : base + t;
    const parts = [];
    for (const seg of t.split('/')) { if (seg === '..') parts.pop(); else if (seg !== '.') parts.push(seg); }
    m.set(r.getAttribute('Id'), parts.join('/'));
  }
  return m;
}

const crcTable = (() => { const t = new Uint32Array(256); for (let n = 0; n < 256; n++) { let c = n; for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1; t[n] = c >>> 0; } return t; })();
function crc32(b) { let c = 0xffffffff; for (let i = 0; i < b.length; i++) c = crcTable[(c ^ b[i]) & 255] ^ (c >>> 8); return (c ^ 0xffffffff) >>> 0; }
function zip(files) {          // [{ name, data: Uint8Array }], stored (no compression): a valid .zip/.docx
  const enc = new TextEncoder(), parts = [], central = [];
  let off = 0;
  const u16 = (v) => [v & 255, (v >> 8) & 255], u32 = (v) => [v & 255, (v >> 8) & 255, (v >> 16) & 255, (v >>> 24) & 255];
  for (const f of files) {
    const name = enc.encode(f.name), crc = crc32(f.data), n = f.data.length;
    const head = new Uint8Array([...u32(0x04034b50), ...u16(20), ...u16(0), ...u16(0), ...u16(0), ...u16(0), ...u32(crc), ...u32(n), ...u32(n), ...u16(name.length), ...u16(0)]);
    parts.push(head, name, f.data);
    central.push(new Uint8Array([...u32(0x02014b50), ...u16(20), ...u16(20), ...u16(0), ...u16(0), ...u16(0), ...u16(0), ...u32(crc), ...u32(n), ...u32(n), ...u16(name.length), ...u16(0), ...u16(0), ...u16(0), ...u16(0), ...u32(0), ...u32(off)]), name);
    off += head.length + name.length + n;
  }
  const csize = central.reduce((a, b) => a + b.length, 0);
  const end = new Uint8Array([...u32(0x06054b50), ...u16(0), ...u16(0), ...u16(files.length), ...u16(files.length), ...u32(csize), ...u32(off), ...u16(0)]);
  return new Blob([...parts, ...central, end]);
}
const xmlEsc = (x) => String(x).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
const colName = (i) => { let s = ''; i++; while (i) { const m = (i - 1) % 26; s = String.fromCharCode(65 + m) + s; i = Math.floor((i - 1) / 26); } return s; };
const colIndex = (ref) => { let n = 0; for (const ch of ref.replace(/\d+$/, '').replace(/\$/g, '').toUpperCase()) n = n * 26 + ch.charCodeAt(0) - 64; return n - 1; };
