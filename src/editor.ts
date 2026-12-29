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

export function editorDecorations(getSettings: () => Settings, getOptions: () => ConversionOptions, onModeChange: () => void): Extension {
  return ViewPlugin.fromClass(class {
    decorations: DecorationSet = Decoration.none;
    private frame: number | null = null;
    private modeFrame: number | null = null;
    private parsedDoc: EditorState['doc'] | null = null;
    private pairs: ReturnType<typeof findPairs> = [];
    private resize: ResizeObserver;
    private centerRequested = false;
    private destroyed = false;
    constructor(private view: EditorView) {
      this.resize = new ResizeObserver(() => this.measureTypewriter(false));
      this.resize.observe(view.scrollDOM);
      this.build();
      this.syncMode();
      this.measureTypewriter(true);
    }
    update(update: ViewUpdate): void {
      if (update.docChanged || update.selectionSet || update.viewportChanged) this.build();
      this.syncMode();
      if (update.selectionSet || (update.docChanged && update.transactions.some(tr => !tr.isUserEvent('input.effie-task')))) this.measureTypewriter(true);
    }
    private syncMode(): void {
      if (!getSettings().visibleSyntax || !this.view.state.field(editorLivePreviewField, false) || this.modeFrame !== null) return;
      this.modeFrame = this.view.dom.ownerDocument.defaultView!.requestAnimationFrame(() => {
        this.modeFrame = null;
        if (getSettings().visibleSyntax) onModeChange();
      });
    }
    private measureTypewriter(center: boolean): void {
      if (this.destroyed || !getSettings().typewriter) return;
      this.centerRequested ||= center;
      this.view.requestMeasure({
        key: this,
        read: view => {
          const padding = view.scrollDOM.clientHeight / 2;
          const previous = parseFloat(view.dom.ownerDocument.defaultView!.getComputedStyle(view.contentDOM).paddingTop) || 0;
          const cursor = this.centerRequested ? view.coordsAtPos(view.state.selection.main.head) : null;
          const scroller = view.scrollDOM.getBoundingClientRect();
          return { padding, top: cursor ? view.scrollDOM.scrollTop + (cursor.top + cursor.bottom - scroller.top - scroller.bottom) / 2 + padding - previous : null };
        },
        write: measure => {
          this.centerRequested = false;
          if (this.destroyed || !getSettings().typewriter) return;
          this.view.dom.style.setProperty('--effie-typewriter-padding', `${measure.padding}px`);
          if (measure.top !== null) this.view.scrollDOM.scrollTop = Math.max(0, measure.top);
        }
      });
    }
    build(): void {
      this.view.dom.classList.toggle('effie-typewriter', getSettings().typewriter);
      const stable = getSettings().visibleSyntax;
      if (!getSettings().renderComments || (!stable && !this.view.state.field(editorLivePreviewField, false))) {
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
        if (stable) {
          marks.push(Decoration.mark({ class: 'effie-comment-marker' }).range(pair.from, pair.bodyFrom));
          marks.push(Decoration.mark({ class: 'effie-comment-marker' }).range(pair.bodyTo, pair.to));
        } else if (!editing) {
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
      this.destroyed = true;
      this.resize.disconnect();
      if (this.frame !== null) this.view.dom.ownerDocument.defaultView!.cancelAnimationFrame(this.frame);
      if (this.modeFrame !== null) this.view.dom.ownerDocument.defaultView!.cancelAnimationFrame(this.modeFrame);
      this.view.dom.classList.remove('effie-typewriter');
      this.view.dom.style.removeProperty('--effie-typewriter-padding');
    }
  }, {
    decorations: plugin => plugin.decorations,
    eventHandlers: { compositionend() { this.compositionEnd(); return false; } }
  });
}

export function shortcutExtension(bindings: { key: string; run: (view: EditorView) => boolean }[]): Extension {
  return Prec.highest(keymap.of(bindings));
}
