import { escaped, markdown, overlaps, protectedSpans, type Span } from './syntax';

export interface RichLink extends Span {
  kind: 'link';
  text: string;
  url: string;
  title?: string;
}

export interface RichImage extends Span {
  kind: 'image';
  alt: string;
  url: string;
  title?: string;
}

export interface RichWiki extends Span {
  kind: 'wiki';
  embed: boolean;
  target: string;
  subpath: string;
  alias: string;
  width?: number;
  height?: number;
}

export interface RichMath extends Span {
  kind: 'math';
  latex: string;
  display: boolean;
  /** `$$…$$` that occupies whole lines: the editor replaces those lines with a block widget. */
  block: boolean;
  lineFrom?: number;
  lineTo?: number;
}

export interface RichTableRow {
  from: number;
  to: number;
  cells: Span[];
}

export interface RichTable extends Span {
  kind: 'table';
  source: string;
  align: ('left' | 'center' | 'right' | null)[];
  rows: RichTableRow[];
  lineFrom: number;
  lineTo: number;
}

export type RichSpan = RichLink | RichImage | RichWiki | RichMath;
export type RichBlock = RichTable | (RichMath & { block: true; lineFrom: number; lineTo: number });

const WIKI = /!?\[\[([^\[\]\n]+)\]\]/g;
const SIZE = /^(\d+)(?:x(\d+))?$/;
const CJK_PUNCTUATION = /[\u3000-\u303F\uFF01-\uFF0F\uFF1A-\uFF20\uFF3B-\uFF40\uFF5B-\uFF65]/;
const OPAQUE = /^(?:FencedCode|CodeBlock|InlineCode|HTMLBlock|HTMLTag|Link|Image|Autolink|URL)$/;
const ALIGN = /^(:?)-+(:?)$/;

function unquote(value: string): string {
  if (value.length >= 2 && /^["'(]/.test(value[0]) && /["')]$/.test(value[value.length - 1])) return value.slice(1, -1);
  return value;
}

function wikiSpan(text: string, from: number, to: number, inner: string): RichWiki | null {
  const pipe = inner.indexOf('|');
  const left = (pipe >= 0 ? inner.slice(0, pipe) : inner).trim();
  const right = pipe >= 0 ? inner.slice(pipe + 1).trim() : '';
  const hash = left.indexOf('#');
  const target = (hash >= 0 ? left.slice(0, hash) : left).trim();
  const subpath = hash >= 0 ? left.slice(hash + 1).trim() : '';
  if (!target && !subpath) return null;
  const embed = text[from] === '!';
  let alias = right;
  let width: number | undefined;
  let height: number | undefined;
  if (embed) {
    const size = SIZE.exec(right);
    if (size) { width = Number(size[1]); height = size[2] ? Number(size[2]) : undefined; alias = ''; }
  }
  return { kind: 'wiki', from, to, embed, target, subpath, alias, width, height };
}

/** Regions where `$` is literal text: code, HTML, link destinations, properties and hidden comments. */
function opaqueSpans(text: string, parsed: ReturnType<typeof markdown.parse>): Span[] {
  const spans: Span[] = [];
  parsed.iterate({ enter(node) {
    if (OPAQUE.test(node.name)) {
      spans.push({ from: node.from, to: node.to });
      return false;
    }
    return undefined;
  } });
  const front = /^(?:\uFEFF)?---\r?\n[\s\S]*?(?:\n(?:---|\.\.\.)(?:\r?\n|$)|$)/.exec(text);
  if (front) spans.push({ from: 0, to: front[0].length });
  const comments = /%%[\s\S]*?%%/g;
  let match: RegExpExecArray | null;
  while ((match = comments.exec(text))) {
    if (!escaped(text, match.index)) spans.push({ from: match.index, to: match.index + match[0].length });
  }
  return spans;
}

function mathSpan(text: string, from: number, to: number, latex: string, display: boolean): RichMath {
  const lineFrom = text.lastIndexOf('\n', from - 1) + 1;
  const breakAt = text.indexOf('\n', to);
  const lineTo = breakAt < 0 ? text.length : breakAt;
  const ownLines = display && !text.slice(lineFrom, from).trim() && !text.slice(to, lineTo).trim();
  return ownLines
    ? { kind: 'math', from, to, latex, display, block: true, lineFrom, lineTo }
    : { kind: 'math', from, to, latex, display, block: false };
}

/** Obsidian-style `$inline$` and `$$display$$` math, ignoring code, escapes, comments and currency. */
export function mathSpans(text: string, parsed = markdown.parse(text)): RichMath[] {
  const opaque = opaqueSpans(text, parsed);
  const hidden = (pos: number) => opaque.some(span => pos >= span.from && pos < span.to);
  const result: RichMath[] = [];
  let i = 0;
  while (i < text.length) {
    if (text[i] !== '$' || escaped(text, i) || hidden(i)) { i++; continue; }
    if (text[i + 1] === '$') {
      let end = text.indexOf('$$', i + 2);
      while (end >= 0 && (escaped(text, end) || hidden(end))) end = text.indexOf('$$', end + 2);
      if (end < 0) { i += 2; continue; }
      const latex = text.slice(i + 2, end).trim();
      if (latex) result.push(mathSpan(text, i, end + 2, latex, true));
      i = end + 2;
      continue;
    }
    const next = text[i + 1];
    if (next === undefined || /\s/.test(next)) { i++; continue; }
    let j = i + 1;
    let end = -1;
    while (j < text.length && text[j] !== '\n') {
      if (text[j] === '$' && !escaped(text, j) && !hidden(j)) {
        // Opening `$` has no leading space; closing `$` has no trailing space and no digit after it.
        if (!/\s/.test(text[j - 1]) && !/\d/.test(text[j + 1] ?? '')) end = j;
        break;
      }
      j++;
    }
    if (end < 0) { i++; continue; }
    const latex = text.slice(i + 1, end);
    if (latex.trim()) result.push(mathSpan(text, i, end + 1, latex, false));
    i = end + 1;
  }
  return result;
}

/** GFM tables that start at the beginning of a line (tables inside quotes or lists stay source). */
export function tableBlocks(text: string, parsed = markdown.parse(text)): RichTable[] {
  const tables: RichTable[] = [];
  parsed.iterate({ enter(node) {
    if (node.name !== 'Table') return undefined;
    const from = node.from;
    const to = node.to;
    const lineFrom = text.lastIndexOf('\n', from - 1) + 1;
    const breakAt = text.indexOf('\n', to);
    const lineTo = breakAt < 0 ? text.length : breakAt;
    if (text.slice(lineFrom, from).trim()) return false;
    const rows: RichTableRow[] = [];
    let delimiter = '';
    for (let child = node.node.firstChild; child; child = child.nextSibling) {
      if (child.name === 'TableDelimiter') { delimiter = text.slice(child.from, child.to); continue; }
      if (child.name !== 'TableHeader' && child.name !== 'TableRow') continue;
      const cells: Span[] = [];
      for (let cell = child.firstChild; cell; cell = cell.nextSibling) {
        if (cell.name === 'TableCell') cells.push({ from: cell.from, to: cell.to });
      }
      rows.push({ from: child.from, to: child.to, cells });
    }
    if (!rows.length || !delimiter.trim()) return false;
    const align = delimiter.trim().replace(/^\|/, '').replace(/\|$/, '').split('|').map(part => {
      const match = ALIGN.exec(part.trim());
      if (!match) return null;
      if (match[1] && match[2]) return 'center';
      if (match[1]) return 'left';
      if (match[2]) return 'right';
      return null;
    });
    const columns = rows[0].cells.length;
    while (align.length < columns) align.push(null);
    align.length = columns;
    tables.push({ kind: 'table', from, to, source: text.slice(lineFrom, lineTo), align, rows, lineFrom, lineTo });
    return false;
  } });
  return tables;
}

/** Inline links, images, wikilinks and inline math that visible-syntax mode can render as rich text. */
export function richSpans(text: string): RichSpan[] {
  const spans: RichSpan[] = [];
  const tree = markdown.parse(text);
  const guarded = protectedSpans(text, false, false, tree);
  const blocked = (span: Span) => guarded.some(g => overlaps(g, span) && !(g.from === span.from && g.to === span.to));
  tree.iterate({
    enter(node) {
      if (node.name === 'Autolink') {
        const raw = text.slice(node.from + 1, node.to - 1);
        const span = { from: node.from, to: node.to };
        if (raw && !escaped(text, node.from) && !blocked(span)) {
          const email = /^[^@\s<>]+@[^@\s<>]+$/.test(raw);
          spans.push({ kind: 'link', from: node.from, to: node.to, text: raw, url: email ? `mailto:${raw}` : raw });
        }
        return false;
      }
      if (node.name === 'URL') {
        if (node.node.parent?.name === 'LinkReference') return false;
        // GFM autolink literals swallow following CJK punctuation and prose; stop the link there.
        const cut = text.slice(node.from, node.to).search(CJK_PUNCTUATION);
        const end = cut < 0 ? node.to : node.from + cut;
        const raw = text.slice(node.from, end);
        const span = { from: node.from, to: end };
        const others = guarded.filter(g => !(g.from === node.from && g.to === node.to));
        if (raw && !escaped(text, node.from) && !others.some(g => overlaps(g, span))) {
          spans.push({ kind: 'link', from: node.from, to: end, text: raw, url: /^www\./i.test(raw) ? `https://${raw}` : raw });
        }
        return false;
      }
      if (node.name !== 'Link' && node.name !== 'Image') return undefined;
      const tree = node.node;
      const urlNode = tree.getChild('URL');
      const close = tree.getChildren('LinkMark').find(mark => text.slice(mark.from, mark.to) === ']');
      if (!urlNode || !close) return false;
      if (tree.getChild('Image')) return false;
      const span = { from: node.from, to: node.to };
      if (escaped(text, node.from) || blocked(span)) return false;
      let url = text.slice(urlNode.from, urlNode.to);
      if (url.startsWith('<') && url.endsWith('>')) url = url.slice(1, -1);
      if (!url) return false;
      const titleNode = tree.getChild('LinkTitle');
      const title = titleNode ? unquote(text.slice(titleNode.from, titleNode.to)) : undefined;
      const start = node.name === 'Image' ? node.from + 2 : node.from + 1;
      const content = text.slice(start, close.from);
      spans.push(node.name === 'Image'
        ? { kind: 'image', from: node.from, to: node.to, alt: content, url, title }
        : { kind: 'link', from: node.from, to: node.to, text: content, url, title });
      return false;
    }
  });
  for (const math of mathSpans(text, tree)) {
    if (!math.block) spans.push(math);
  }
  // The CommonMark parser reads the inner brackets of [[Note]] as shortcut links, so only
  // ranges that extend outside the wikilink (code, math, comments, properties) block it.
  const blockedWiki = (span: Span) => guarded.some(g => overlaps(g, span) && !(g.from >= span.from && g.to <= span.to));
  let match: RegExpExecArray | null;
  WIKI.lastIndex = 0;
  while ((match = WIKI.exec(text))) {
    const from = match.index;
    const to = from + match[0].length;
    if (escaped(text, from) || blockedWiki({ from, to })) continue;
    const span = wikiSpan(text, from, to, match[1]);
    if (span) spans.push(span);
  }
  // Keep the outermost span when two constructs overlap (e.g. math inside a wikilink alias).
  spans.sort((a, b) => a.from - b.from || b.to - a.to);
  const result: RichSpan[] = [];
  for (const span of spans) {
    if (!result.length || span.from >= result[result.length - 1].to) result.push(span);
  }
  return result;
}

/** Block-level rich content (tables and display math on their own lines), sorted by position. */
export function richBlocks(text: string): RichBlock[] {
  const parsed = markdown.parse(text);
  const blocks: RichBlock[] = [...tableBlocks(text, parsed), ...mathSpans(text, parsed).filter((m): m is RichMath & { block: true; lineFrom: number; lineTo: number } => m.block)];
  return blocks.sort((a, b) => a.from - b.from);
}
