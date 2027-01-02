import { Component, MarkdownRenderer, editorInfoField, editorLivePreviewField, finishRenderMath, loadMathJax, renderMath, type App } from 'obsidian';
import { StateEffect, StateField, type EditorState, type Extension, type Range } from '@codemirror/state';
import { Decoration, EditorView, ViewPlugin, WidgetType, type DecorationSet, type ViewUpdate } from '@codemirror/view';
import { richBlocks, richSpans, type RichBlock, type RichSpan, type RichTable } from './rich';
import type { Span } from './syntax';

const IMAGE_EXT = /\.(?:png|jpe?g|gif|webp|svg|bmp|avif)$/i;
const EXTERNAL = /^(?:[a-z][a-z0-9+.-]*:|\/\/)/i;
const WINDOWS_DRIVE = /^[a-z]:[\\/]/i;
const mathReady = StateEffect.define<null>();
const blockCache = new WeakMap<object, RichBlock[]>();

function mathJaxReady(): boolean {
  const mathJax = (window as unknown as { MathJax?: { tex2chtml?: unknown } }).MathJax;
  return typeof mathJax?.tex2chtml === 'function';
}

function blocksFor(doc: EditorState['doc']): RichBlock[] {
  let blocks = blockCache.get(doc);
  if (!blocks) {
    blocks = richBlocks(doc.toString());
    blockCache.set(doc, blocks);
  }
  return blocks;
}

interface Host { app: App; sourcePath: string }

function resolveImage(app: App, url: string, sourcePath: string): string | null {
  if (/^(?:https?:|data:|app:|file:)/i.test(url)) return url;
  let linkpath = url;
  try { linkpath = decodeURIComponent(url); } catch { /* keep the literal path */ }
  const file = app.metadataCache.getFirstLinkpathDest(linkpath, sourcePath);
  return file ? app.vault.getResourcePath(file) : null;
}

function isExternal(url: string): boolean {
  return EXTERNAL.test(url) && !WINDOWS_DRIVE.test(url);
}

function reveal(view: EditorView, pos: number): void {
  view.dispatch({ selection: { anchor: pos } });
  view.focus();
}

class LinkWidget extends WidgetType {
  constructor(
    private host: Host,
    private from: number,
    private label: string,
    private target: string,
    private title: string | undefined,
    private internal: boolean,
    private unresolved: boolean
  ) { super(); }
  eq(other: LinkWidget): boolean {
    return this.from === other.from && this.label === other.label && this.target === other.target
      && this.title === other.title && this.internal === other.internal && this.unresolved === other.unresolved;
  }
  private open(event: MouseEvent, view: EditorView): void {
    const info = view.state.field(editorInfoField, false);
    const app = info?.app ?? this.host.app;
    if (this.internal) {
      const sourcePath = info?.file?.path ?? this.host.sourcePath;
      const newLeaf = event.ctrlKey || event.metaKey ? 'tab' : false;
      void app.workspace.openLinkText(this.target, sourcePath, newLeaf);
    } else {
      window.open(this.target, '_blank');
    }
  }
  toDOM(view: EditorView): HTMLElement {
    const cls = `effie-rich-link ${this.internal ? 'internal-link' : 'external-link'}${this.unresolved ? ' is-unresolved' : ''}`;
    const anchor = createEl('a', {
      cls,
      text: this.label,
      attr: { href: this.target, spellcheck: 'false', draggable: 'false', ...(this.internal ? { 'data-href': this.target } : {}) }
    });
    if (this.title) anchor.title = this.title;
    else if (!this.internal) anchor.title = this.target;
    anchor.addEventListener('mousedown', event => { event.stopPropagation(); if (event.button === 2) event.preventDefault(); });
    anchor.addEventListener('click', event => {
      event.preventDefault();
      event.stopPropagation();
      if (event.altKey) { reveal(view, this.from); return; }
      this.open(event, view);
    });
    anchor.addEventListener('contextmenu', event => {
      event.preventDefault();
      event.stopPropagation();
      reveal(view, this.from);
    });
    return anchor;
  }
}

class ImageWidget extends WidgetType {
  constructor(
    private from: number,
    private src: string,
    private alt: string,
    private title: string | undefined,
    private width?: number,
    private height?: number
  ) { super(); }
  eq(other: ImageWidget): boolean {
    return this.from === other.from && this.src === other.src && this.alt === other.alt
      && this.title === other.title && this.width === other.width && this.height === other.height;
  }
  toDOM(view: EditorView): HTMLElement {
    const wrapper = createSpan({ cls: 'effie-image-embed' });
    const image = createEl('img', { cls: 'effie-image', attr: { src: this.src, alt: this.alt, draggable: 'false' } });
    if (this.title) image.title = this.title;
    if (this.width) image.style.width = `${this.width}px`;
    if (this.height) image.style.height = `${this.height}px`;
    wrapper.appendChild(image);
    wrapper.addEventListener('mousedown', event => { event.stopPropagation(); if (event.button === 0 || event.button === 2) event.preventDefault(); });
    const edit = (event: Event) => { event.preventDefault(); event.stopPropagation(); reveal(view, this.from); };
    wrapper.addEventListener('click', edit);
    wrapper.addEventListener('contextmenu', edit);
    return wrapper;
  }
}

class MathWidget extends WidgetType {
  constructor(private from: number, private latex: string, private display: boolean, private block: boolean) { super(); }
  eq(other: MathWidget): boolean {
    return this.from === other.from && this.latex === other.latex && this.display === other.display && this.block === other.block;
  }
  toDOM(view: EditorView): HTMLElement {
    const doc = view.dom.ownerDocument;
    const wrapper = doc.createElement(this.block ? 'div' : 'span');
    wrapper.className = this.block ? 'effie-math-block' : `effie-math-inline${this.display ? ' is-display' : ''}`;
    wrapper.appendChild(renderMath(this.latex, this.display));
    void finishRenderMath();
    wrapper.addEventListener('mousedown', event => { const mouse = event as MouseEvent; if (mouse.button === 0 || mouse.button === 2) event.preventDefault(); });
    const edit = (event: Event) => { event.preventDefault(); event.stopPropagation(); reveal(view, this.from); };
    wrapper.addEventListener('click', edit);
    wrapper.addEventListener('contextmenu', edit);
    return wrapper;
  }
}

const tableComponents = new WeakMap<HTMLElement, Component>();
interface PendingCellEdit { view: EditorView; sourcePath: string; from: number; row: number; col: number; selectAll: boolean }
let pendingCellEdit: PendingCellEdit | null = null;

/** Keep a table cell's Markdown source valid as a single pipe-table cell. */
function cellText(value: string): string {
  let out = '';
  for (let i = 0; i < value.length; i++) {
    const ch = value[i];
    if (ch === '\r' || ch === '\n') out += ' ';
    else if (ch === '|' && (i === 0 || value[i - 1] !== '\\')) out += '\\|';
    else out += ch;
  }
  return out.trim();
}

class TableWidget extends WidgetType {
  private editing: HTMLElement | null = null;
  private editRange: Span | null = null;
  private editOriginal = '';
  private editNodes: Node[] = [];
  private finished = false;
  private wrapper: HTMLElement | null = null;
  private view: EditorView | null = null;
  constructor(private app: App, private sourcePath: string, private table: RichTable) { super(); }
  eq(other: TableWidget): boolean {
    return this.table.from === other.table.from && this.table.source === other.table.source && this.sourcePath === other.sourcePath;
  }
  private locate(target: EventTarget | null): number {
    const hit = this.cellAt(target);
    return hit ? this.table.rows[hit.row].cells[hit.col].from : this.table.from;
  }
  private cellAt(target: EventTarget | null): { el: HTMLTableCellElement; row: number; col: number } | null {
    const element = target instanceof Element ? target : null;
    const cell = element?.closest('th, td') as HTMLTableCellElement | null;
    if (!cell) return null;
    const rowEl = cell.closest('tr');
    const tableEl = cell.closest('table');
    const row = rowEl && tableEl ? Array.from(tableEl.querySelectorAll('tr')).indexOf(rowEl) : -1;
    if (row < 0 || row >= this.table.rows.length) return null;
    const col = cell.cellIndex;
    if (col < 0 || col >= this.table.rows[row].cells.length) return null;
    return { el: cell, row, col };
  }
  private restoreHTML(editor: HTMLElement | null = this.editing): void {
    if (editor?.parentElement && this.editNodes.length) {
      editor.parentElement.replaceChildren(...this.editNodes.map(node => node.cloneNode(true)));
    }
  }
  private commit(view: EditorView, moveTo?: { row: number; col: number }): boolean {
    if (!this.editing || !this.editRange) return false;
    const editor = this.editing;
    const range = this.editRange;
    const original = this.editOriginal;
    this.editing = null;
    this.editRange = null;
    this.finished = true;
    const value = cellText(editor.textContent ?? '');
    if (value !== original) {
      pendingCellEdit = moveTo ? { view, sourcePath: this.sourcePath, from: this.table.from, row: moveTo.row, col: moveTo.col, selectAll: false } : null;
      view.dispatch({ changes: { from: range.from, to: range.to, insert: value } });
      return true;
    } else if (moveTo) {
      this.restoreHTML(editor);
      const cell = this.wrapper?.querySelectorAll('tr')[moveTo.row]?.querySelectorAll('th, td')[moveTo.col] as HTMLTableCellElement | undefined;
      if (cell) this.enterEdit(view, cell, moveTo.row, moveTo.col);
    } else {
      this.restoreHTML(editor);
    }
    return false;
  }
  private cancel(): void {
    const editor = this.editing;
    this.editing = null;
    this.editRange = null;
    this.finished = true;
    this.restoreHTML(editor);
  }
  private enterEdit(view: EditorView, cell: HTMLTableCellElement, row: number, col: number, selectAll = false): void {
    if (this.editing?.parentElement === cell) return;
    const range = this.table.rows[row]?.cells[col];
    if (!range) return;
    if (this.editing) {
      const changed = this.commit(view);
      if (changed) {
        pendingCellEdit = { view, sourcePath: this.sourcePath, from: this.table.from, row, col, selectAll };
        return;
      }
    }
    this.view = view;
    const doc = view.dom.ownerDocument;
    const raw = view.state.doc.sliceString(range.from, range.to);
    this.editing = doc.createElement('span');
    this.editing.className = 'effie-table-cell-editor';
    this.editing.textContent = raw;
    try { (this.editing as HTMLElement & { contentEditable: string }).contentEditable = 'plaintext-only'; }
    catch { this.editing.setAttribute('contenteditable', 'true'); }
    this.editRange = range;
    this.editOriginal = raw;
    this.editNodes = Array.from(cell.childNodes, node => node.cloneNode(true));
    this.finished = false;
    cell.textContent = '';
    cell.appendChild(this.editing);
    const editor = this.editing;
    editor.addEventListener('keydown', event => {
      event.stopPropagation();
      if (event.key === 'Escape') {
        event.preventDefault();
        this.cancel();
      } else if (event.key === 'Enter' && !event.shiftKey) {
        event.preventDefault();
        const next = (row + 1 < this.table.rows.length && col < this.table.rows[row + 1].cells.length)
          ? { row: row + 1, col } : undefined;
        this.commit(view, next);
      } else if (event.key === 'Tab') {
        event.preventDefault();
        const count = this.table.rows[row].cells.length;
        const next = event.shiftKey
          ? (col > 0 ? { row, col: col - 1 } : (row > 0 ? { row: row - 1, col: this.table.rows[row - 1].cells.length - 1 } : undefined))
          : (col + 1 < count ? { row, col: col + 1 } : (row + 1 < this.table.rows.length ? { row: row + 1, col: 0 } : undefined));
        this.commit(view, next);
      }
    });
    editor.addEventListener('paste', event => {
      event.preventDefault();
      event.stopPropagation();
      const text = (event.clipboardData?.getData('text/plain') ?? '').replace(/[\r\n]+/g, ' ');
      const selection = doc.defaultView?.getSelection();
      if (!selection || !selection.rangeCount) return;
      const rangeObj = selection.getRangeAt(0);
      rangeObj.deleteContents();
      const node = doc.createTextNode(text);
      rangeObj.insertNode(node);
      selection.collapseToEnd();
    });
    editor.addEventListener('blur', () => { if (this.editing === editor && !this.finished) this.commit(view); });
    editor.focus();
    const selection = doc.defaultView?.getSelection();
    if (selection && editor.firstChild) {
      const caret = doc.createRange();
      if (selectAll) caret.selectNodeContents(editor);
      else caret.setStart(editor.firstChild, (editor.firstChild.textContent ?? '').length);
      caret.collapse(!selectAll);
      selection.removeAllRanges();
      selection.addRange(caret);
    }
  }
  toDOM(view: EditorView): HTMLElement {
    const doc = view.dom.ownerDocument;
    const wrapper = doc.createElement('div');
    this.wrapper = wrapper;
    wrapper.className = 'effie-table-widget';
    const body = doc.createElement('div');
    body.className = 'effie-table-body markdown-rendered';
    wrapper.appendChild(body);
    const component = new Component();
    component.load();
    tableComponents.set(wrapper, component);
    const pending = pendingCellEdit;
    const resume = pending && pending.view === view && pending.sourcePath === this.sourcePath && pending.from === this.table.from ? pending : null;
    if (resume) pendingCellEdit = null;
    void MarkdownRenderer.render(this.app, this.table.source, body, this.sourcePath, component)
      .then(() => {
        void finishRenderMath();
        if (resume) {
          const cell = wrapper.querySelectorAll('tr')[resume.row]?.querySelectorAll('th, td')[resume.col] as HTMLTableCellElement | undefined;
          if (cell) this.enterEdit(view, cell, resume.row, resume.col, resume.selectAll);
        }
      })
      .catch(() => { /* the widget may be destroyed while rendering */ });
    wrapper.addEventListener('mousedown', event => {
      if (event.button !== 0 && event.button !== 2) return;
      const target = event.target instanceof Element ? event.target : null;
      if (!target?.closest('a')) event.preventDefault();
    });
    wrapper.addEventListener('click', event => {
      const target = event.target instanceof Element ? event.target : null;
      const anchor = target?.closest('a');
      if (anchor) {
        event.preventDefault();
        event.stopPropagation();
        const href = anchor.getAttribute('data-href') ?? anchor.getAttribute('href') ?? '';
        if (!href) return;
        if (anchor.classList.contains('internal-link')) {
          const info = view.state.field(editorInfoField, false);
          const app = info?.app ?? this.app;
          void app.workspace.openLinkText(href, info?.file?.path ?? this.sourcePath, event.ctrlKey || event.metaKey ? 'tab' : false);
        } else if (/^(?:https?:|mailto:)/i.test(href)) {
          window.open(href, '_blank');
        }
        return;
      }
      event.preventDefault();
      event.stopPropagation();
      if (event.altKey) { reveal(view, this.locate(event.target)); return; }
      const hit = this.cellAt(event.target);
      if (hit) this.enterEdit(view, hit.el, hit.row, hit.col);
    });
    wrapper.addEventListener('contextmenu', event => {
      event.preventDefault();
      event.stopPropagation();
      if (this.editing) this.commit(view);
      reveal(view, this.locate(event.target));
    });
    return wrapper;
  }
  destroy(dom: HTMLElement): void {
    if (this.editing && this.view && this.editRange) {
      const view = this.view;
      const range = this.editRange;
      const value = cellText(this.editing.textContent ?? '');
      const original = this.editOriginal;
      this.editing = null;
      this.editRange = null;
      this.finished = true;
      if (value !== original && range.to <= view.state.doc.length
        && view.state.doc.sliceString(range.from, range.to) === original) {
        queueMicrotask(() => view.dispatch({ changes: { from: range.from, to: range.to, insert: value } }));
      }
    }
    tableComponents.get(dom)?.unload();
    tableComponents.delete(dom);
  }
}

function blockField(getSettings: () => { visibleSyntax: boolean }, getApp: () => App): StateField<DecorationSet> {
  const build = (state: EditorState): DecorationSet => {
    if (!getSettings().visibleSyntax || state.field(editorLivePreviewField, false) !== false) return Decoration.none;
    const blocks = blocksFor(state.doc);
    if (!blocks.length) return Decoration.none;
    const ready = mathJaxReady();
    const info = state.field(editorInfoField, false);
    const host: Host = { app: info?.app ?? getApp(), sourcePath: info?.file?.path ?? '' };
    const ranges = state.selection.ranges;
    const decos: Range<Decoration>[] = [];
    for (const block of blocks) {
      if (block.kind === 'math' && !ready) continue;
      if (ranges.some(range => range.from <= block.lineTo && range.to >= block.lineFrom)) continue;
      const widget = block.kind === 'table'
        ? new TableWidget(host.app, host.sourcePath, block)
        : new MathWidget(block.from, block.latex, true, true);
      decos.push(Decoration.replace({ widget, block: true }).range(block.lineFrom, block.lineTo));
    }
    return Decoration.set(decos, true);
  };
  return StateField.define<DecorationSet>({
    create: build,
    update(decos, tr) {
      if (tr.docChanged || tr.selection
        || tr.effects.some(effect => effect.is(mathReady))
        || tr.startState.field(editorLivePreviewField, false) !== tr.state.field(editorLivePreviewField, false)) return build(tr.state);
      return decos;
    },
    provide: field => EditorView.decorations.from(field)
  });
}

export function richInlineExtension(getSettings: () => { visibleSyntax: boolean }, getApp: () => App): Extension {
  const blocks = blockField(getSettings, getApp);
  const plugin = ViewPlugin.fromClass(class {
    decorations: DecorationSet = Decoration.none;
    private parsedDoc: EditorView['state']['doc'] | null = null;
    private spans: RichSpan[] = [];
    private loadingMath = false;
    private destroyed = false;
    constructor(private view: EditorView) { this.build(); }
    update(update: ViewUpdate): void {
      if (update.docChanged || update.selectionSet || update.viewportChanged
        || update.transactions.some(tr => tr.effects.some(effect => effect.is(mathReady)))
        || update.startState.field(editorLivePreviewField, false) !== update.state.field(editorLivePreviewField, false)) this.build();
    }
    destroy(): void { this.destroyed = true; }
    private requestMath(): void {
      if (this.loadingMath) return;
      this.loadingMath = true;
      void loadMathJax().then(() => {
        this.loadingMath = false;
        if (!this.destroyed) this.view.dispatch({ effects: mathReady.of(null) });
      }).catch(() => { this.loadingMath = false; });
    }
    private build(): void {
      if (!getSettings().visibleSyntax || this.view.state.field(editorLivePreviewField, false) !== false) {
        this.decorations = Decoration.none;
        return;
      }
      if (this.parsedDoc !== this.view.state.doc) {
        this.parsedDoc = this.view.state.doc;
        this.spans = richSpans(this.parsedDoc.toString());
      }
      const ready = mathJaxReady();
      const hasMath = blocksFor(this.parsedDoc!).some(block => block.kind === 'math') || this.spans.some(span => span.kind === 'math');
      if (hasMath && !ready) this.requestMath();
      const info = this.view.state.field(editorInfoField, false);
      const host: Host = { app: info?.app ?? getApp(), sourcePath: info?.file?.path ?? '' };
      const ranges = this.view.state.selection.ranges;
      const visible = (from: number, to: number) => this.view.visibleRanges.some(range => from <= range.to && to >= range.from);
      const editing = (from: number, to: number) => ranges.some(range => range.from <= to && range.to >= from);
      const blocks = blocksFor(this.parsedDoc!);
      const decos: Range<Decoration>[] = [];
      for (const span of this.spans) {
        if (span.kind === 'math' && !ready) continue;
        if (blocks.some(block => block.lineFrom <= span.to && span.from <= block.lineTo)) continue;
        if (!visible(span.from, span.to) || editing(span.from, span.to)) continue;
        const widget = this.widgetFor(span, host);
        if (widget) decos.push(Decoration.replace({ widget }).range(span.from, span.to));
      }
      this.decorations = Decoration.set(decos, true);
    }
    private widgetFor(span: RichSpan, host: Host): WidgetType | null {
      if (span.kind === 'math') return new MathWidget(span.from, span.latex, span.display, false);
      if (span.kind === 'link') {
        const external = isExternal(span.url);
        const unresolved = !external && !host.app.metadataCache.getFirstLinkpathDest(span.url.split('#')[0], host.sourcePath);
        return new LinkWidget(host, span.from, span.text || span.url, span.url, span.title, !external, unresolved);
      }
      if (span.kind === 'image') {
        const src = resolveImage(host.app, span.url, host.sourcePath);
        return src ? new ImageWidget(span.from, src, span.alt, span.title) : null;
      }
      const linktext = span.target + (span.subpath ? `#${span.subpath}` : '');
      if (!span.embed) {
        const unresolved = span.target ? !host.app.metadataCache.getFirstLinkpathDest(span.target, host.sourcePath) : false;
        return new LinkWidget(host, span.from, span.alias || linktext, linktext, undefined, true, unresolved);
      }
      if (!IMAGE_EXT.test(span.target)) return null;
      const file = host.app.metadataCache.getFirstLinkpathDest(span.target, host.sourcePath);
      if (!file) return null;
      return new ImageWidget(span.from, host.app.vault.getResourcePath(file), span.alias || span.target, undefined, span.width, span.height);
    }
  }, { decorations: value => value.decorations });
  return [
    blocks,
    plugin,
    // Inline tokens are atomic; block widgets are not, so arrow keys can move into them and reveal the source.
    EditorView.atomicRanges.of(view => view.plugin(plugin)?.decorations ?? Decoration.none)
  ];
}
