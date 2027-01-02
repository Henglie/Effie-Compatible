/** Editable CodeMirror view for an .effie sheet shown as Markdown with inline media previews. */
import { EditorState, type Extension, type Range } from '@codemirror/state';
import { Decoration, EditorView, ViewPlugin, WidgetType, drawSelection, keymap, type DecorationSet, type ViewUpdate } from '@codemirror/view';
import { defaultKeymap, history, historyKeymap } from '@codemirror/commands';

const MIME: Record<string, string> = {
  png: 'image/png', jpg: 'image/jpeg', jpeg: 'image/jpeg', gif: 'image/gif',
  webp: 'image/webp', svg: 'image/svg+xml', bmp: 'image/bmp', avif: 'image/avif'
};
const IMAGE_LINE = /!\[([^\]\n]*)\]\(([^)\s]+)(?:\s+"[^"]*")?\)/g;

function mimeOf(name: string): string {
  return MIME[name.split('.').pop()?.toLowerCase() ?? ''] ?? 'application/octet-stream';
}

function toArrayBuffer(data: Uint8Array): ArrayBuffer {
  const copy = new Uint8Array(data.byteLength);
  copy.set(data);
  return copy.buffer;
}

class PreviewImageWidget extends WidgetType {
  constructor(private from: number, private url: string, private alt: string) { super(); }
  eq(other: PreviewImageWidget): boolean {
    return this.from === other.from && this.url === other.url && this.alt === other.alt;
  }
  toDOM(view: EditorView): HTMLElement {
    const wrapper = createSpan({ cls: 'effie-editor-image' });
    wrapper.appendChild(createEl('img', { attr: { src: this.url, alt: this.alt, draggable: 'false' } }));
    wrapper.addEventListener('mousedown', event => { event.preventDefault(); event.stopPropagation(); });
    wrapper.addEventListener('click', event => {
      event.preventDefault();
      event.stopPropagation();
      view.dispatch({ selection: { anchor: this.from } });
      view.focus();
    });
    return wrapper;
  }
}

function imagePreviews(resolve: (src: string) => string | null): Extension {
  const build = (view: EditorView): DecorationSet => {
    const decos: Range<Decoration>[] = [];
    let fenced = false;
    for (let lineNo = 1; lineNo <= view.state.doc.lines; lineNo++) {
      const line = view.state.doc.line(lineNo);
      if (/^ {0,3}(?:`{3,}|~{3,})/.test(line.text)) { fenced = !fenced; continue; }
      if (fenced) continue;
      const image = new RegExp(IMAGE_LINE.source, 'g');
      let match: RegExpExecArray | null;
      while ((match = image.exec(line.text))) {
        const from = line.from + match.index;
        const to = from + match[0].length;
        if (view.state.selection.ranges.some(range => range.from <= to && range.to >= from)) continue;
        const url = resolve(match[2]);
        if (!url) continue;
        decos.push(Decoration.replace({ widget: new PreviewImageWidget(from, url, match[1]) }).range(from, to));
      }
    }
    return Decoration.set(decos, true);
  };
  return ViewPlugin.fromClass(class {
    decorations: DecorationSet;
    constructor(view: EditorView) { this.decorations = build(view); }
    update(update: ViewUpdate): void {
      if (update.docChanged || update.selectionSet || update.viewportChanged) this.decorations = build(update.view);
    }
  }, { decorations: value => value.decorations });
}

export interface EffieEditorOptions {
  parent: HTMLElement;
  text: string;
  assets: Map<string, Uint8Array>;
  onChange: () => void;
  onSave: () => void;
}

export class EffieEditor {
  private view: EditorView;
  private urls = new Map<string, string>();
  private silent = false;
  constructor(options: EffieEditorOptions) {
    const resolve = (src: string): string | null => {
      let decoded = src;
      try { decoded = decodeURIComponent(src); } catch { /* keep literal */ }
      const name = decoded.startsWith('media/') ? decoded.slice(6) : decoded;
      const record = options.assets.get(name);
      return record ? this.urlFor(name, record) : null;
    };
    const extensions: Extension[] = [
      history(),
      drawSelection(),
      EditorView.lineWrapping,
      keymap.of([
        { key: 'Mod-s', preventDefault: true, run: () => { options.onSave(); return true; } },
        ...historyKeymap,
        ...defaultKeymap
      ]),
      imagePreviews(resolve),
      EditorView.updateListener.of(update => { if (update.docChanged && !this.silent) options.onChange(); }),
      EditorView.theme({
        '&': { backgroundColor: 'transparent', color: 'var(--text-normal)' },
        '.cm-scroller': { fontFamily: 'var(--font-text)', lineHeight: 'var(--line-height-normal, 1.6)' },
        '&.cm-focused': { outline: 'none' }
      }),
      EditorView.contentAttributes.of({ spellcheck: 'false', autocapitalize: 'off' })
    ];
    this.view = new EditorView({
      state: EditorState.create({ doc: options.text, extensions }),
      parent: options.parent
    });
  }
  private urlFor(name: string, data: Uint8Array): string {
    const existing = this.urls.get(name);
    if (existing) return existing;
    const url = URL.createObjectURL(new Blob([toArrayBuffer(data)], { type: mimeOf(name) }));
    this.urls.set(name, url);
    return url;
  }
  getText(): string { return this.view.state.doc.toString(); }
  setText(text: string): void {
    this.silent = true;
    this.view.dispatch({ changes: { from: 0, to: this.view.state.doc.length, insert: text } });
    this.silent = false;
  }
  focus(): void { this.view.focus(); }
  destroy(): void {
    this.view.destroy();
    for (const url of this.urls.values()) URL.revokeObjectURL(url);
    this.urls.clear();
  }
}
