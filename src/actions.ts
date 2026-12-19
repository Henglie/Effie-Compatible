import { Editor, FuzzySuggestModal, Modal, type App, type TFile } from 'obsidian';
import type { MessageKey } from './i18n';
import { clearFormatting } from './syntax';

export interface Action { id: MessageKey; key?: string }
export const ACTIONS: Action[] = [
  { id: 'redo', key: 'Mod-Shift-z' },
  { id: 'bold', key: 'Mod-b' }, { id: 'italic', key: 'Mod-i' },
  { id: 'highlight', key: 'Mod-Shift-m' }, { id: 'strike', key: 'Mod-d' },
  { id: 'comment', key: 'Mod-Alt-m' }, { id: 'inlineCode', key: 'Mod-Shift-c' },
  { id: 'codeBlock', key: 'Mod-Alt-c' }, { id: 'annotation', key: 'Mod-Shift-5' },
  { id: 'quote', key: 'Mod-q' }, { id: 'bullet', key: 'Mod-Shift-7' },
  { id: 'ordered', key: 'Mod-Shift-8' },
  ...Array.from({ length: 6 }, (_, i) => ({ id: `heading${i + 1}` as MessageKey, key: `Shift-Alt-${i + 1}` })),
  { id: 'table', key: 'Mod-t' }, { id: 'link', key: 'Mod-k' }, { id: 'image', key: 'Mod-m' },
  { id: 'clearFormatting', key: 'Mod-l' },
  { id: 'footnote', key: 'Mod-Shift-Alt-f' }, { id: 'timestamp', key: 'F5' }, { id: 'rule' },
  { id: 'fold', key: 'Mod-/' }, { id: 'leftSidebar', key: 'Mod-1' },
  { id: 'rightSidebar', key: 'Mod-2' }, { id: 'statistics', key: 'Mod-6' },
  { id: 'typewriter', key: 'Mod-7' }
];
export type Translate = (key: MessageKey) => string;

export class TextModal extends Modal {
  constructor(app: App, private title: string, private text: string, private closeText: string) { super(app); }
  onOpen(): void {
    this.titleEl.setText(this.title);
    this.contentEl.createDiv({ text: this.text, cls: 'effie-help' });
    this.contentEl.createEl('button', { text: this.closeText }).addEventListener('click', () => this.close());
  }
  onClose(): void { this.contentEl.empty(); }
}

class ImageModal extends FuzzySuggestModal<TFile> {
  private readonly document: string;
  private readonly sourceFile: TFile | null;
  private readonly from;
  private readonly to;
  constructor(app: App, private editor: Editor, title: string) {
    super(app);
    this.setPlaceholder(title);
    this.document = editor.getValue();
    this.sourceFile = app.workspace.getActiveFile();
    this.from = editor.getCursor('from');
    this.to = editor.getCursor('to');
  }
  getItems(): TFile[] { return this.app.vault.getFiles().filter(file => /^(avif|bmp|gif|jpeg|jpg|png|svg|webp)$/i.test(file.extension)); }
  getItemText(file: TFile): string { return file.path; }
  onChooseItem(file: TFile): void {
    if (this.editor.getValue() !== this.document || this.app.workspace.getActiveFile() !== this.sourceFile) return;
    const source = this.sourceFile?.path ?? '';
    this.editor.replaceRange('!' + this.app.fileManager.generateMarkdownLink(file, source), this.from, this.to);
    this.editor.focus();
  }
}

export function wrap(editor: Editor, left: string, right = left): void {
  const ranges = editor.listSelections();
  const changes = ranges.map(range => {
    const from = before(range.anchor, range.head) ? range.anchor : range.head;
    const to = before(range.anchor, range.head) ? range.head : range.anchor;
    const text = editor.getRange(from, to);
    const isItalic = left === '*' && right === '*';
    const oddRuns = (before: string, after: string) => (before.match(/\*+$/)?.[0].length ?? 0) % 2 === 1 && (after.match(/^\*+/)?.[0].length ?? 0) % 2 === 1;
    const outsideFrom = editor.offsetToPos(Math.max(0, editor.posToOffset(from) - left.length));
    const outsideTo = editor.offsetToPos(editor.posToOffset(to) + right.length);
    if (text.startsWith(left) && text.endsWith(right) && text.length >= left.length + right.length
      && (!isItalic || oddRuns(text.match(/^\*+/)?.[0] ?? '', text.match(/\*+$/)?.[0] ?? ''))) {
      return { from, to, text: text.slice(left.length, text.length - right.length), start: editor.posToOffset(from), select: text.length - left.length - right.length, inside: 0 };
    }
    const document = editor.getValue();
    if (editor.getRange(outsideFrom, from) === left && editor.getRange(to, outsideTo) === right
      && (!isItalic || oddRuns(document.slice(0, editor.posToOffset(from)), document.slice(editor.posToOffset(to))))) {
      return { from: outsideFrom, to: outsideTo, text, start: editor.posToOffset(outsideFrom), select: text.length, inside: 0 };
    }
    return { from, to, text: left + text + right, start: editor.posToOffset(from), select: text.length, inside: left.length };
  }).sort((a, b) => editor.posToOffset(a.from) - editor.posToOffset(b.from));
  // Build the final selections against the new text, preserving multi-cursor editing.
  let delta = 0;
  const selections = changes.map(c => {
    const start = c.start + delta + c.inside;
    delta += c.text.length - (editor.posToOffset(c.to) - editor.posToOffset(c.from));
    return { start, end: start + c.select };
  });
  editor.transaction({ changes: changes.map(({ from, to, text }) => ({ from, to, text })) });
  editor.setSelections(selections.map(s => ({ anchor: editor.offsetToPos(s.start), head: editor.offsetToPos(s.end) })));
}

function before(a: { line: number; ch: number }, b: { line: number; ch: number }): boolean {
  return a.line < b.line || (a.line === b.line && a.ch <= b.ch);
}

export function prefixLines(editor: Editor, kind: string): void {
  const selected = new Set<number>();
  for (const range of editor.listSelections()) {
    const from = before(range.anchor, range.head) ? range.anchor : range.head;
    const to = before(range.anchor, range.head) ? range.head : range.anchor;
    for (let line = from.line; line <= to.line - (to.ch === 0 && to.line > from.line ? 1 : 0); line++) selected.add(line);
  }
  const lines = [...selected].sort((a, b) => a - b);
  const prefixFor = (index: number) => kind === 'ordered' ? `${index + 1}. ` : kind;
  const matcher = kind === 'ordered' ? /^\d+[.)] / : kind === '- ' ? /^[-+*] / : kind.startsWith('#') ? /^#{1,6} / : /^> /;
  const allHave = lines.every(line => {
    const body = editor.getLine(line).trimStart();
    return kind.startsWith('#') ? body.startsWith(kind) : matcher.test(body);
  });
  editor.transaction({ changes: lines.map((line, index) => {
    const text = editor.getLine(line);
    const indent = text.match(/^[ \t]*/)?.[0] ?? '';
    const body = text.slice(indent.length);
    const existing = matcher.exec(body)?.[0] ?? '';
    return { from: { line, ch: indent.length }, to: { line, ch: indent.length + existing.length }, text: allHave ? '' : prefixFor(index) };
  }) });
}

export function block(editor: Editor, content: string, cursorOffset?: number): void {
  const from = editor.getCursor('from');
  const to = editor.getCursor('to');
  const beforeText = editor.getLine(from.line).slice(0, from.ch);
  const afterText = editor.getLine(to.line).slice(to.ch);
  const prefix = beforeText ? '\n\n' : '';
  const suffix = afterText ? '\n\n' : '';
  const start = editor.posToOffset(from) + prefix.length;
  editor.replaceSelection(prefix + content + suffix);
  if (cursorOffset !== undefined) editor.setCursor(editor.offsetToPos(start + cursorOffset));
}

export function runAction(id: MessageKey, editor: Editor, app: App, t: Translate, toggleTypewriter: () => void): void {
  const wraps: Partial<Record<MessageKey, string>> = { bold: '**', italic: '*', highlight: '==', strike: '~~', comment: '++' };
  const marker = wraps[id];
  if (marker) { wrap(editor, marker); return; }
  if (/^heading[1-6]$/.test(id)) { prefixLines(editor, '#'.repeat(Number(id.slice(-1))) + ' '); return; }
  switch (id) {
    case 'redo': editor.redo(); break;
    case 'inlineCode': {
      const text = editor.getSelection();
      const max = Math.max(0, ...Array.from(text.matchAll(/`+/g), m => m[0].length));
      const ticks = '`'.repeat(max + 1);
      const pad = text.startsWith('`') || text.endsWith('`') || (text.startsWith(' ') && text.endsWith(' ')) ? ' ' : '';
      wrap(editor, ticks + pad, pad + ticks);
      break;
    }
    case 'bullet': prefixLines(editor, '- '); break;
    case 'ordered': prefixLines(editor, 'ordered'); break;
    case 'quote': prefixLines(editor, '> '); break;
    case 'codeBlock': {
      const text = editor.getSelection();
      const ticks = '`'.repeat(Math.max(3, ...Array.from(text.matchAll(/`+/g), m => m[0].length + 1)));
      block(editor, `${ticks}\n${text}\n${ticks}`, ticks.length + 1);
      break;
    }
    case 'annotation': {
      const title = `> [!note] ${t('noteTitle')}\n`;
      const text = editor.getSelection().split('\n').map(line => '> ' + line).join('\n');
      block(editor, title + text, title.length + 2);
      break;
    }
    case 'table': block(editor, `| ${t('header')} | ${t('header')} |\n| --- | --- |\n|  |  |`, 2); break;
    case 'rule': block(editor, '---\n'); break;
    case 'link': wrap(editor, '[', '](https://)'); break;
    case 'image': new ImageModal(app, editor, t('image')).open(); break;
    case 'clearFormatting': if (editor.somethingSelected()) editor.replaceSelection(clearFormatting(editor.getSelection())); break;
    case 'footnote': {
      let n = 1;
      while (editor.getValue().includes(`[^${n}]`)) n++;
      const pos = editor.getCursor('from');
      const offset = editor.posToOffset(pos);
      const label = `[^${n}]`;
      editor.transaction({ changes: [
        { from: pos, to: editor.getCursor('to'), text: label },
        { from: { line: editor.lastLine(), ch: editor.getLine(editor.lastLine()).length }, text: `\n\n${label}: ` }
      ] });
      editor.setCursor(editor.offsetToPos(offset + label.length));
      break;
    }
    case 'timestamp': {
      const d = new Date();
      const pad = (n: number) => String(n).padStart(2, '0');
      editor.replaceSelection(`${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())} ${pad(d.getHours())}:${pad(d.getMinutes())}`);
      break;
    }
    case 'leftSidebar': {
      const side = app.workspace.leftSplit;
      if (side.collapsed) side.expand(); else side.collapse();
      break;
    }
    case 'rightSidebar': {
      const side = app.workspace.rightSplit;
      if (side.collapsed) side.expand(); else side.collapse();
      break;
    }
    case 'statistics': {
      const selection = editor.getSelection();
      const text = selection || editor.getValue();
      const cjk = text.match(/[\u3040-\u30ff\u3400-\u9fff\uac00-\ud7af]/g)?.length ?? 0;
      const words = text.replace(/[\u3040-\u30ff\u3400-\u9fff\uac00-\ud7af]/g, ' ').match(/[\p{L}\p{N}]+(?:['’-][\p{L}\p{N}]+)*/gu)?.length ?? 0;
      new TextModal(app, t('statisticsTitle'), `${selection ? t('selected') : t('document')}\n${t('chars')}: ${Array.from(text.replace(/\s/g, '')).length}\n${t('words')}: ${cjk + words}\n${t('paragraphs')}: ${text.split('\n').filter(s => s.trim()).length}`, t('close')).open();
      break;
    }
    case 'typewriter': toggleTypewriter(); break;
    case 'fold': editor.exec('toggleFold'); break;
  }
}
