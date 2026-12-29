import { GFM, parser } from '@lezer/markdown';

export interface Span { from: number; to: number }
export interface Pair extends Span { bodyFrom: number; bodyTo: number }
export interface Edit extends Span { insert: string; cursor?: number }
export interface ConversionOptions {
  highlights: boolean;
  annotations: boolean;
  codeBlocks: boolean;
  noteTitle: string;
}
export const DEFAULT_CONVERSION: ConversionOptions = {
  highlights: true, annotations: true, codeBlocks: true, noteTitle: '注释'
};

export const markdown = parser.configure(GFM);
const excluded = /^(?:FencedCode|CodeBlock|InlineCode|Link|Image|Autolink|URL|HTMLBlock|HTMLTag)$/;

export function escaped(text: string, pos: number): boolean {
  let slashes = 0;
  while (pos > 0 && text[--pos] === '\\') slashes++;
  return slashes % 2 === 1;
}

export function overlaps(a: Span, b: Span): boolean {
  return a.from < b.to && b.from < a.to;
}

export function linesOf(text: string): (Span & { text: string })[] {
  let from = 0;
  return text.split('\n').map(line => {
    const result = { from, to: from + line.length, text: line };
    from += line.length + 1;
    return result;
  });
}

/** CommonMark/GFM parsing plus Obsidian's frontmatter, comments, math and wikilinks. */
export function protectedSpans(text: string, effieBlocks = false, effieAnnotations = effieBlocks, parsed = markdown.parse(text)): Span[] {
  const spans: Span[] = [];
  parsed.iterate({ enter(node) {
    if (excluded.test(node.name)) {
      // Two-backtick Effie prefixes can look like a multi-line inline code span.
      if (effieBlocks && node.name === 'InlineCode' && /(?:^|\n)[ \t]*`` /.test(text.slice(Math.max(0, node.from - 4), node.from + 3))) return;
      spans.push({ from: node.from, to: node.to });
      return false;
    }
    return undefined;
  } });
  const front = /^(?:\uFEFF)?---\r?\n[\s\S]*?(?:\n(?:---|\.\.\.)(?:\r?\n|$)|$)/.exec(text);
  if (front) spans.push({ from: 0, to: front[0].length });
  const contains = (pos: number) => spans.some(s => pos >= s.from && pos < s.to);
  const extra = /%%|\$\$|(?<!\$)\$(?!\$)|!?\[\[|(?:https?:\/\/|mailto:)[^\s<>]+/g;
  let match: RegExpExecArray | null;
  while ((match = extra.exec(text))) {
    const from = match.index;
    if (contains(from) || escaped(text, from)) continue;
    const token = match[0];
    if (token === '%%' && effieAnnotations) {
      const lineStart = text.lastIndexOf('\n', from - 1) + 1;
      const lineEnd = text.indexOf('\n', from);
      const rest = text.slice(from + 2, lineEnd < 0 ? text.length : lineEnd);
      if (/^[ \t]*$/.test(text.slice(lineStart, from)) && rest.startsWith(' ') && !rest.includes('%%')) continue;
    }
    let to: number;
    if (token.startsWith('http') || token.startsWith('mailto:')) to = from + token.length;
    else {
      const closing = token.endsWith('[[') ? ']]' : token;
      let end = text.indexOf(closing, from + token.length);
      while (end >= 0 && escaped(text, end)) end = text.indexOf(closing, end + closing.length);
      if (end < 0) {
        if (token !== '%%' && token !== '$$') continue;
        to = text.length;
      } else {
        if (token === '$' && text.slice(from, end).includes('\n')) continue;
        to = end + closing.length;
      }
    }
    spans.push({ from, to });
    extra.lastIndex = to;
  }
  return spans.sort((a, b) => a.from - b.from || a.to - b.to);
}

export function findPairs(text: string, marker: '::' | '++' | '==', protectedRanges = protectedSpans(text)): Pair[] {
  const result: Pair[] = [];
  const blocked = (from: number) => protectedRanges.some(s => overlaps({ from, to: from + 2 }, s));
  for (const line of linesOf(text)) {
    let pos = line.from;
    while (pos < line.to) {
      const from = text.indexOf(marker, pos);
      if (from < 0 || from >= line.to) break;
      pos = from + 2;
      if (escaped(text, from) || blocked(from) || /[A-Za-z0-9_]/.test(text[from - 1] ?? '') || text[from - 1] === marker[0] || text[from + 2] === marker[0]) continue;
      let end = text.indexOf(marker, pos);
      while (end >= 0 && end < line.to && (escaped(text, end) || blocked(end) || text[end - 1] === marker[0] || text[end + 2] === marker[0])) end = text.indexOf(marker, end + 2);
      if (end < 0 || end >= line.to || !text.slice(pos, end).trim()) continue;
      const body = text.slice(pos, end);
      const other = marker === '::' ? /\+\+/g : /::/g;
      if ((body.match(other)?.length ?? 0) % 2) { pos = end + 2; continue; }
      result.push({ from, to: end + 2, bodyFrom: pos, bodyTo: end });
      pos = end + 2;
    }
  }
  return result;
}

/** Changes only the requested ranges; opening a note never normalizes existing text. */
export function conversionEdits(text: string, ranges: Span[], options: ConversionOptions = DEFAULT_CONVERSION, typing = false): Edit[] {
  const edits: Edit[] = [];
  const protectedRanges = protectedSpans(text, options.codeBlocks, options.annotations);
  const affected = (span: Span) => ranges.some(r => overlaps(span, r) || (r.from === r.to && r.from >= span.from && r.from <= span.to));
  const blocked = (span: Span) => protectedRanges.some(s => overlaps(span, s));
  const lines = linesOf(text);
  for (let i = 0; i < lines.length; i++) {
    const line = lines[i];
    const code = /^([ \t]*)`` (.*)$/.exec(line.text);
    const annotation = /^([ \t]*)%% (.*)$/.exec(line.text);
    if (code && (!typing || code[2] === '') && options.codeBlocks && affected(line) && !blocked({ from: line.from, to: line.from + code[1].length + 2 })) {
      const bodies = [code[2]];
      let end = i;
      if (!typing) {
        while (end + 1 < lines.length) {
          const next = /^([ \t]*)`` (.*)$/.exec(lines[end + 1].text);
          if (!next || next[1] !== code[1] || !affected(lines[end + 1])) break;
          bodies.push(next[2]);
          end++;
        }
      }
      const ticks = '`'.repeat(Math.max(3, ...Array.from(bodies.join('\n').matchAll(/`+/g), m => m[0].length + 1)));
      const indent = code[1];
      edits.push({ from: line.from, to: lines[end].to,
        insert: [ticks, ...bodies, ticks].map(s => indent + s).join('\n'),
        cursor: typing ? indent.length + ticks.length + 1 + indent.length : undefined });
      i = end;
    } else if (annotation && (!typing || annotation[2] === '') && options.annotations && affected(line) && !annotation[2].includes('%%') && !blocked({ from: line.from, to: line.from + annotation[1].length + 2 })) {
      const indent = annotation[1];
      const bodies = [annotation[2]];
      let end = i;
      if (!typing) {
        while (end + 1 < lines.length) {
          const next = /^([ \t]*)%% (.*)$/.exec(lines[end + 1].text);
          if (!next || next[1] !== indent || next[2].includes('%%') || !affected(lines[end + 1])) break;
          bodies.push(next[2]);
          end++;
        }
      }
      const header = `${indent}> [!note] ${options.noteTitle}\n`;
      const noteBody = bodies.join('\n');
      const convertedBody = options.highlights ? applyEdits(noteBody, conversionEdits(noteBody, [{ from: 0, to: noteBody.length }], { ...options, annotations: false, codeBlocks: false })) : noteBody;
      edits.push({ from: line.from, to: lines[end].to, insert: header + convertedBody.split('\n').map(s => `${indent}> ${s}`).join('\n'),
        cursor: typing ? header.length + indent.length + 2 : undefined });
      i = end;
    }
  }
  if (options.highlights) {
    for (const pair of findPairs(text, '::', protectedRanges)) {
      if (!affected(pair) || edits.some(e => overlaps(e, pair))) continue;
      const body = text.slice(pair.bodyFrom, pair.bodyTo);
      // A literal == inside the content cannot be represented unambiguously as a highlight.
      if (body.includes('==')) continue;
      const leading = body.match(/^\s*/)?.[0] ?? '';
      const trailing = body.match(/\s*$/)?.[0] ?? '';
      edits.push({ from: pair.from, to: pair.to, insert: `${leading}==${body.trim()}==${trailing}` });
    }
  }
  return edits.sort((a, b) => a.from - b.from);
}

export function applyEdits(text: string, edits: Edit[]): string {
  for (const edit of [...edits].sort((a, b) => b.from - a.from)) text = text.slice(0, edit.from) + edit.insert + text.slice(edit.to);
  return text;
}

export function clearFormatting(text: string): string {
  const edits: Edit[] = [];
  const protectedRanges = protectedSpans(text);
  markdown.parse(text).iterate({ enter(node) {
    if (/^(EmphasisMark|StrikethroughMark|HeaderMark|ListMark|QuoteMark)$/.test(node.name)
      && !protectedRanges.some(s => overlaps(s, node))) {
      const includeSpace = /^(HeaderMark|ListMark|QuoteMark)$/.test(node.name) && text[node.to] === ' ';
      edits.push({ from: node.from, to: node.to + (includeSpace ? 1 : 0), insert: '' });
    } else if (node.name === 'CodeMark' && node.node.parent?.name === 'InlineCode') {
      edits.push({ from: node.from, to: node.to, insert: '' });
    }
    return undefined;
  } });
  for (const marker of ['::', '++', '=='] as const) {
    for (const pair of findPairs(text, marker, protectedRanges)) {
      edits.push({ from: pair.from, to: pair.bodyFrom, insert: '' }, { from: pair.bodyTo, to: pair.to, insert: '' });
    }
  }
  return applyEdits(text, edits);
}

/** Match rendered ++ tokens to the source, so Markdown escapes stay literal. */
export function commentMarkerRoles(text: string): ('open' | 'close' | 'literal')[] {
  const protectedRanges = protectedSpans(text);
  const pairs = findPairs(text, '++', protectedRanges);
  const roles: ('open' | 'close' | 'literal')[] = [];
  for (const match of text.matchAll(/\+\+/g)) {
    const pos = match.index;
    if (protectedRanges.some(s => pos >= s.from && pos < s.to)) continue;
    roles.push(pairs.some(p => p.from === pos) ? 'open' : pairs.some(p => p.bodyTo === pos) ? 'close' : 'literal');
  }
  return roles;
}
