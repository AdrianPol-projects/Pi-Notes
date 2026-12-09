// Pi Notes Documents: the libraries the documents page uses, as one file (all MIT or BSD):
// Yjs, y-protocols, y-indexeddb (Kevin Jahns), Quill 2 with its formats and tables (Slab, Jason Chen),
// y-quill, quill-cursors (Reedsy). Built with: npx esbuild docs-entry.js --bundle --minify --format=iife --outfile=../static/lib/docs-lib.min.js
import * as Y from 'yjs';
import * as awarenessProtocol from 'y-protocols/awareness';
import * as syncProtocol from 'y-protocols/sync';
import * as encoding from 'lib0/encoding';
import * as decoding from 'lib0/decoding';
import { IndexeddbPersistence } from 'y-indexeddb';
import Quill from 'quill/core';
import Bold from 'quill/formats/bold';
import Italic from 'quill/formats/italic';
import Underline from 'quill/formats/underline';
import Strike from 'quill/formats/strike';
import Script from 'quill/formats/script';
import Link from 'quill/formats/link';
import List from 'quill/formats/list';
import Header from 'quill/formats/header';
import Blockquote from 'quill/formats/blockquote';
import CodeBlock, { CodeBlockContainer, Code } from 'quill/formats/code';
import IndentClass from 'quill/formats/indent';
import { ColorStyle } from 'quill/formats/color';
import { BackgroundStyle } from 'quill/formats/background';
import { AlignStyle } from 'quill/formats/align';
import { TableCell, TableRow, TableBody, TableContainer } from 'quill/formats/table';
import Table from 'quill/modules/table';
import { StyleAttributor, Scope } from 'parchment';
import { QuillBinding } from 'y-quill';
import QuillCursors from 'quill-cursors';

// undo and redo belong to the whole document (Y.UndoManager in docs.js)
class SharedHistory {
  constructor(quill) {
    this.quill = quill;
    const call = (name) => () => { if (window.docsHistory) window.docsHistory[name](); return false; };
    quill.keyboard.addBinding({ key: 'z', shortKey: true }, call('undo'));
    quill.keyboard.addBinding({ key: 'z', shortKey: true, shiftKey: true }, call('redo'));
    quill.keyboard.addBinding({ key: 'y', shortKey: true }, call('redo'));
    quill.root.addEventListener('beforeinput', (e) => {
      if (e.inputType === 'historyUndo' || e.inputType === 'historyRedo') { e.preventDefault(); call(e.inputType === 'historyUndo' ? 'undo' : 'redo')(); }
    });
  }
  cutoff() {}
  clear() {}
  undo() { if (window.docsHistory) window.docsHistory.undo(); }
  redo() { if (window.docsHistory) window.docsHistory.redo(); }
}

const Embed = Quill.import('blots/embed');
const BlockEmbed = Quill.import('blots/block/embed');
// a picture kept on the Pi by its SHA-256 name: the page fetches it (with the key) and shows it
class Picture extends Embed {
  static create(value) {
    const node = super.create();
    const v = typeof value === 'object' && value ? value : { h: String(value || '') };
    node.setAttribute('data-h', /^[0-9a-f]{64}$/.test(v.h || '') ? v.h : '');
    if (v.w) node.setAttribute('data-w', String(Math.max(16, Math.min(2000, +v.w || 0))));
    if (v.al) node.setAttribute('data-al', ['left', 'center', 'right'].includes(v.al) ? v.al : 'center');
    const img = document.createElement('img');
    img.setAttribute('alt', '');
    if (v.w) img.style.width = Math.max(16, Math.min(2000, +v.w || 0)) + 'px';
    node.appendChild(img);
    if (window.docsPicture) window.docsPicture(node, img);
    return node;
  }
  static value(node) {
    const v = { h: node.getAttribute('data-h') || '' };
    if (node.getAttribute('data-w')) v.w = +node.getAttribute('data-w');
    if (node.getAttribute('data-al')) v.al = node.getAttribute('data-al');
    return v;
  }
}
Picture.blotName = 'picture';
Picture.tagName = 'SPAN';
Picture.className = 'docPic';
class Divider extends BlockEmbed {}
Divider.blotName = 'divider';
Divider.tagName = 'HR';
class PageBreak extends BlockEmbed {
  static create() { const n = super.create(); n.setAttribute('contenteditable', 'false'); return n; }
}
PageBreak.blotName = 'pagebreak';
PageBreak.tagName = 'DIV';
PageBreak.className = 'pageBreak';

// fonts are kept by name; sizes as CSS values (pt)
const inline = (name, prop, whitelist) => new StyleAttributor(name, prop, { scope: Scope.INLINE, whitelist });
const block = (name, prop, whitelist) => new StyleAttributor(name, prop, { scope: Scope.BLOCK, whitelist });
class FontAttributor extends StyleAttributor {
  add(node, value) {
    if (!this.canAdd(node, value)) return false;
    node.style.fontFamily = window.docsFontCss ? window.docsFontCss(value) : value;
    return true;
  }
  value(node) {
    const v = node.style.fontFamily || '';
    const first = v.split(',')[0].trim().replace(/^["']|["']$/g, '');
    return this.canAdd(node, first) ? first : '';
  }
}
Quill.register({
  'formats/bold': Bold, 'formats/italic': Italic, 'formats/underline': Underline, 'formats/strike': Strike,
  'formats/script': Script, 'formats/link': Link, 'formats/list': List, 'formats/indent': IndentClass,
  'formats/header': Header, 'formats/blockquote': Blockquote, 'formats/code-block': CodeBlock, 'formats/code-block-container': CodeBlockContainer, 'formats/code': Code,
  'formats/color': ColorStyle, 'formats/background': BackgroundStyle, 'formats/align': AlignStyle,
  'formats/font': new FontAttributor('font', 'font-family', { scope: Scope.INLINE }),
  'formats/size': inline('size', 'font-size'),
  'formats/lh': block('lh', 'line-height'),
  'formats/sa': block('sa', 'margin-bottom'),
  'formats/table': TableCell, 'formats/table-row': TableRow, 'formats/table-body': TableBody, 'formats/table-container': TableContainer,
  'formats/picture': Picture, 'formats/divider': Divider, 'formats/pagebreak': PageBreak,
  'modules/table': Table,
  'modules/cursors': QuillCursors,
  'modules/history': SharedHistory,
}, true);
Link.PROTOCOL_WHITELIST = ['http', 'https', 'mailto', 'tel'];

window.Y = Y;
window.YAwareness = awarenessProtocol;
window.YSync = syncProtocol;
window.lib0 = { encoding, decoding };
window.YIndexedDB = IndexeddbPersistence;
window.Quill = Quill;
window.QuillBinding = QuillBinding;
