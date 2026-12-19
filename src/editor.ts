import { EditorSelection, EditorState, Prec, Transaction, type Extension } from '@codemirror/state';
import { Decoration, EditorView, ViewPlugin, keymap, type DecorationSet, type ViewUpdate } from '@codemirror/view';
import { editorLivePreviewField } from 'obsidian';
import { conversionEdits, findPairs, protectedSpans, type ConversionOptions, type Edit, type Span } from './syntax';
import type { Settings } from './settings';

export function conversionSpec(state: EditorState, edits: Edit[]): { changes: Edit[]; selection: EditorSelection } {
  const changes = state.changes(edits);
  const selections = state.selection.ranges.map(range => {
    const at = range.empty ? edits.find(e => e.cursor !== undefined && range.head === e.to) : undefined;
    if (at) return EditorSelection.cursor(changes.mapPos(at.from, -1) + at.cursor!);
    return EditorSelection.range(changes.mapPos(range.anchor, 1), changes.mapPos(range.head, 1));
  });
  return { changes: edits, selection: EditorSelection.create(selections, state.selection.mainIndex) };
}

export function inputConversion(getSettings: () => Settings, getOptions: () => ConversionOptions): Extension {
  return EditorState.transactionFilter.of(tr => {
    const settings = getSettings();
    if (!tr.docChanged || tr.isUserEvent('input.type.compose') || (!tr.isUserEvent('input.type') && !(settings.convertPaste && tr.isUserEvent('input.paste')))) return tr;
    const ranges: Span[] = [];
    let relevant = false;
    tr.changes.iterChanges((_a, _b, from, to, inserted) => {
      ranges.push({ from, to });
      if (/[ :`]/.test(inserted.toString())) relevant = true;
    });
    if (!relevant) return tr;
    const text = tr.newDoc.toString();
    if (!text.includes('::') && !/^[ \t]*(%%|``) /m.test(text)) return tr;
    const edits = conversionEdits(text, ranges, getOptions(), tr.isUserEvent('input.type'));
    return edits.length ? [tr, { ...conversionSpec(tr.state, edits), sequential: true }] : tr;
  });
}

export function editorDecorations(getSettings: () => Settings, getOptions: () => ConversionOptions): Extension {
  return ViewPlugin.fromClass(class {
    decorations: DecorationSet = Decoration.none;
    private frame: number | null = null;
    private parsedDoc: EditorState['doc'] | null = null;
    private pairs: ReturnType<typeof findPairs> = [];
    constructor(private view: EditorView) { this.build(); }
    update(update: ViewUpdate): void {
      if (update.docChanged || update.selectionSet || update.viewportChanged) this.build();
      if (getSettings().typewriter && update.docChanged && update.transactions.some(tr => tr.isUserEvent('input.type'))) {
        this.view.requestMeasure({
          read: view => {
            const cursor = view.coordsAtPos(view.state.selection.main.head);
            if (!cursor) return null;
            const scroller = view.scrollDOM.getBoundingClientRect();
            return view.scrollDOM.scrollTop + (cursor.top + cursor.bottom - scroller.top - scroller.bottom) / 2;
          },
          write: top => {
            if (top !== null && getSettings().typewriter) this.view.scrollDOM.scrollTop = Math.max(0, top);
          }
        });
      }
    }
    build(): void {
      this.view.dom.classList.toggle('effie-typewriter', getSettings().typewriter);
      if (!getSettings().renderComments || !this.view.state.field(editorLivePreviewField, false)) {
        this.decorations = Decoration.none;
        return;
      }
      if (this.parsedDoc !== this.view.state.doc) {
        this.parsedDoc = this.view.state.doc;
        const text = this.parsedDoc.toString();
        this.pairs = text.includes('++') ? findPairs(text, '++', protectedSpans(text)) : [];
      }
      const marks = [];
      for (const pair of this.pairs) {
        if (!this.view.visibleRanges.some(r => pair.to >= r.from && pair.from <= r.to)) continue;
        const editing = this.view.state.selection.ranges.some(r => r.from <= pair.to && r.to >= pair.from);
        marks.push(Decoration.mark({ class: 'effie-comment' }).range(pair.bodyFrom, pair.bodyTo));
        if (!editing) {
          marks.push(Decoration.replace({}).range(pair.from, pair.bodyFrom));
          marks.push(Decoration.replace({}).range(pair.bodyTo, pair.to));
        }
      }
      this.decorations = Decoration.set(marks, true);
    }
    compositionEnd(): void {
      const win = this.view.dom.ownerDocument.defaultView!;
      if (this.frame !== null) win.cancelAnimationFrame(this.frame);
      this.frame = win.requestAnimationFrame(() => {
        this.frame = null;
        const ranges = this.view.state.selection.ranges.map(r => ({ from: r.from, to: r.to }));
        const edits = conversionEdits(this.view.state.doc.toString(), ranges, getOptions(), true);
        if (edits.length) this.view.dispatch({ ...conversionSpec(this.view.state, edits), annotations: Transaction.userEvent.of('input') });
      });
    }
    destroy(): void {
      if (this.frame !== null) this.view.dom.ownerDocument.defaultView!.cancelAnimationFrame(this.frame);
      this.view.dom.classList.remove('effie-typewriter');
    }
  }, {
    decorations: plugin => plugin.decorations,
    eventHandlers: { compositionend() { this.compositionEnd(); return false; } }
  });
}

export function shortcutExtension(bindings: { key: string; run: (view: EditorView) => boolean }[]): Extension {
  return Prec.highest(keymap.of(bindings));
}
