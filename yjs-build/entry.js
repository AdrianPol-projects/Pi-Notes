// Pi Notes slides: the libraries the slides page uses, as one file (all MIT or BSD):
// Yjs, y-protocols, y-indexeddb (Kevin Jahns), Quill (Slab, Jason Chen), y-quill, quill-cursors (Reedsy).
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
import IndentClass from 'quill/formats/indent';
import { ColorStyle } from 'quill/formats/color';
import { BackgroundStyle } from 'quill/formats/background';
import { StyleAttributor, Scope } from 'parchment';
import { QuillBinding } from 'y-quill';
import QuillCursors from 'quill-cursors';

// undo and redo belong to the whole presentation (Y.UndoManager in slides.js), not to one text box
class SharedHistory {
  constructor(quill) {
    this.quill = quill;
    const call = (name) => () => { if (window.slidesHistory) window.slidesHistory[name](); return false; };
    quill.keyboard.addBinding({ key: 'z', shortKey: true }, call('undo'));
    quill.keyboard.addBinding({ key: 'z', shortKey: true, shiftKey: true }, call('redo'));
    quill.keyboard.addBinding({ key: 'y', shortKey: true }, call('redo'));
    quill.root.addEventListener('beforeinput', (e) => {
      if (e.inputType === 'historyUndo' || e.inputType === 'historyRedo') { e.preventDefault(); call(e.inputType === 'historyUndo' ? 'undo' : 'redo')(); }
    });
  }
  cutoff() {}
  clear() {}
  undo() { if (window.slidesHistory) window.slidesHistory.undo(); }
  redo() { if (window.slidesHistory) window.slidesHistory.redo(); }
}

// text looks are kept as the CSS values themselves (sizes in slide points, written as px)
// fonts are kept by name ("Avenir Next"); the page shows them with fallbacks (window.slidesFontCss)
class FontAttributor extends StyleAttributor {
  add(node, value) {
    if (!this.canAdd(node, value)) return false;
    node.style.fontFamily = window.slidesFontCss ? window.slidesFontCss(value) : value;
    return true;
  }
  value(node) {
    const v = node.style.fontFamily || '';
    const first = v.split(',')[0].trim().replace(/^["']|["']$/g, '');
    return this.canAdd(node, first) ? first : '';
  }
}
const inline = (name, prop, whitelist) => new StyleAttributor(name, prop, { scope: Scope.INLINE, whitelist });
const block = (name, prop, whitelist) => new StyleAttributor(name, prop, { scope: Scope.BLOCK, whitelist });
Quill.register({
  'formats/bold': Bold, 'formats/italic': Italic, 'formats/underline': Underline, 'formats/strike': Strike,
  'formats/script': Script, 'formats/link': Link, 'formats/list': List, 'formats/indent': IndentClass,
  'formats/color': ColorStyle, 'formats/background': BackgroundStyle,
  'formats/font': new FontAttributor('font', 'font-family', { scope: Scope.INLINE }),
  'formats/size': inline('size', 'font-size'),
  'formats/caps': inline('caps', 'text-transform', ['uppercase', 'lowercase', 'capitalize']),
  'formats/align': block('align', 'text-align', ['right', 'center', 'justify']),
  'formats/lh': block('lh', 'line-height'),
  'formats/sb': block('sb', 'margin-top'),
  'formats/sa': block('sa', 'margin-bottom'),
  'modules/cursors': QuillCursors,
  'modules/history': SharedHistory,
}, true);
Link.PROTOCOL_WHITELIST = ['http', 'https', 'mailto'];

window.Y = Y;
window.YAwareness = awarenessProtocol;
window.YSync = syncProtocol;
window.lib0 = { encoding, decoding };
window.YIndexedDB = IndexeddbPersistence;
window.Quill = Quill;
window.QuillBinding = QuillBinding;
