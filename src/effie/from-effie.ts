/** Effie source text -> Obsidian Markdown, with asset planning for embedded media. */
import {
  type AssetRecord, base64ToUtf8, escapeLabel, posixRelative,
  safeUrl, sha256Hex, unpackTable, basename
} from './shared';

// Effie image bodies may contain brackets in the display name before the `?WxH?` size segment.
const OBJECT = /!\[img:([^\r\n]*?\?\d+x\d+\?[^\]\r\n]*|[^\]\r\n]*)\]|!\[(lnk|tbl):([^\]\r\n]*)\]/g;
function objectParts(match: RegExpExecArray): [string, string] {
  return match[1] !== undefined ? ['img', match[1]] : [match[2], match[3]];
}
const PRIVATE_CODE = /^(?<indent>[ \t]*)``(?: (?<body>.*)|$)/;
const ANNOTATION = /^(?<indent>[ \t]*)%%(?: (?<body>.*)|$)/;
const FENCE = /^( {0,3})(`{3,}|~{3,})([^\n]*)$/;
const QUOTE_FENCE = /^(?<prefix>(?: {0,3}> ?)+)(?<ticks>`{3,}|~{3,})(?<info>[^\n]*)$/;
const LIST_FENCE = /^(?<prefix>\s*(?:[-+*]|\d+[.)]) +)(?<ticks>`{3,}|~{3,})(?<info>[^\n]*)$/;
const PROTECTED_START = /!\[[a-z]+:|\\[\s\S]|`+|(?:https?:\/\/|mailto:)[^\s<>]+|!?\[(?:\\.|[^\]\\]\n])*\]\((?:\\.|[^\\)\n])*\)/g;

interface Ctx {
  assets: Map<string, AssetRecord>;
  resolveImage: (name: string, parts: string[], record: AssetRecord | undefined) => string | null;
  notePath: string;
  warnings: string[];
  line: number;
  counts: Record<string, number>;
}

interface TableNode {
  type?: string;
  text?: string;
  marks?: { type?: string }[];
  content?: TableNode[];
  attrs?: Record<string, unknown>;
}

export interface EffieToMarkdownOptions {
  notePath: string;
  attachmentDir: string;
  /** Override image URL resolution (for read-only preview with Blob URLs). */
  resolveImage?: (name: string, parts: string[], record: AssetRecord | undefined) => string | null;
}

export interface EffieToMarkdownResult {
  markdown: string;
  assets: AssetRecord[];
  warnings: string[];
}

function warn(ctx: Ctx, code: string, detail?: string): void {
  ctx.warnings.push(`第 ${ctx.line} 行：${code}${detail ? '（' + detail + '）' : ''}`);
  ctx.counts[code] = (ctx.counts[code] ?? 0) + 1;
}

function count(ctx: Ctx, code: string): void {
  ctx.counts[code] = (ctx.counts[code] ?? 0) + 1;
}

async function objectMark(type: string, body: string, ctx: Ctx): Promise<string> {
  if (type === 'img') {
    const parts = body.split('?');
    const name = parts[0];
    const record = ctx.assets.get(name);
    if (!record) {
      warn(ctx, '缺失图片', name);
      return `![img:${body}]`;
    }
    const url = ctx.resolveImage(name, parts, record);
    if (!url) {
      warn(ctx, '图片无法解析', name);
      return `![img:${body}]`;
    }
    const label = parts[1] ? basename(parts[1]) : name;
    count(ctx, 'images');
    // The resolver returns a ready Markdown URL (relative path or data URL); do not encode twice.
    return `![${escapeLabel(label)}](${url})`;
  }
  if (type === 'lnk') {
    let parts: string[];
    try { parts = body.split('?').map(base64ToUtf8); }
    catch { warn(ctx, '链接编码损坏'); return `![lnk:${body}]`; }
    if (parts.length !== 2 && parts.length !== 3) {
      warn(ctx, '未知链接字段数');
      return `![lnk:${body}]`;
    }
    const [label, url] = parts;
    const title = parts[2] ?? '';
    const scheme = /^([a-z][a-z0-9+.-]*):/i.exec(url)?.[1]?.toLowerCase() ?? '';
    if (!['http', 'https', 'mailto', 'tel', 'obsidian', 'effie'].includes(scheme)) {
      warn(ctx, '非标准链接目标');
      return `${escapeLabel(label)}〔原链接目标：${escapeLabel(url)}〕`;
    }
    const suffix = title ? ` "${title.replace(/\\/g, '\\\\').replace(/"/g, '\\"').replace(/\r?\n/g, ' ')}"` : '';
    count(ctx, 'links');
    return `[${escapeLabel(label)}](${safeUrl(url)}${suffix})`;
  }
  if (type === 'tbl') {
    let tree: unknown;
    try { tree = await unpackTable(body); }
    catch { warn(ctx, '表格解码失败'); return `![tbl:${body}]`; }
    count(ctx, 'tables');
    return renderTable(tree, ctx);
  }
  warn(ctx, '未知 Effie 对象', type);
  return `![${type}:${body}]`;
}

function renderCell(node: TableNode, ctx: Ctx, htmlMode = false): string {
  const typ = node.type;
  const children = node.content ?? [];
  if (typ === 'text') {
    let value = htmlMode ? escapeHtml(node.text ?? '') : (node.text ?? '');
    for (const mark of node.marks ?? []) {
      const tags: Record<string, [string, string]> = {
        bold: ['strong', '**'], strong: ['strong', '**'], italic: ['em', '*'], em: ['em', '*'],
        strike: ['del', '~~'], code: ['code', '`'], highlight: ['mark', '==']
      };
      const entry = tags[mark.type ?? ''];
      if (!entry) { warn(ctx, '不支持的表格文字标记', mark.type); continue; }
      value = htmlMode ? `<${entry[0]}>${value}</${entry[0]}>` : entry[1] + value + entry[1];
    }
    return value;
  }
  if (typ === 'hardBreak' || typ === 'hard_break') return '<br>';
  if (typ === 'paragraph') return children.map(c => renderCell(c, ctx, htmlMode)).join('');
  if (typ === 'cell' || typ === 'header' || typ === 'tableCell' || typ === 'tableHeader') {
    return children.map(c => renderCell(c, ctx, htmlMode)).join('<br>');
  }
  warn(ctx, '不支持的表格节点', typ ?? 'unknown');
  return children.map(c => renderCell(c, ctx, htmlMode)).join('');
}

function escapeHtml(value: string): string {
  return value.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
}

function renderTable(tree: unknown, ctx: Ctx): string {
  if (!tree || typeof tree !== 'object') return '〔Effie 空表格〕';
  const doc = tree as TableNode;
  if (doc.type !== 'doc' || (doc.content?.length ?? 0) !== 1) return '〔Effie 空表格〕';
  const table = doc.content![0];
  if (table.type !== 'table') return '〔Effie 空表格〕';
  const rows = table.content ?? [];
  if (!rows.length) return '〔Effie 空表格〕';
  const cells = rows.map(row => row.content ?? []);
  const cols = cells[0].length;
  const headers = ['header', 'tableHeader'];
  const simple = cols > 0 && cells.every(row => row.length === cols)
    && cells[0].every(cell => headers.includes(cell.type ?? ''))
    && cells.slice(1).every(row => row.every(cell => !headers.includes(cell.type ?? '')))
    && cells.every(row => row.every(cell =>
      Number(cell.attrs?.colspan ?? 1) === 1 && Number(cell.attrs?.rowspan ?? 1) === 1));
  if (simple) {
    const lines: string[] = [];
    cells.forEach((row, index) => {
      lines.push('| ' + row.map(cell => renderCell(cell, ctx).replace(/\|/g, '\\|').replace(/\r?\n/g, '<br>')).join(' | ') + ' |');
      if (index === 0) lines.push('| ' + row.map(() => '---').join(' | ') + ' |');
    });
    count(ctx, 'markdown_tables');
    return lines.join('\n');
  }
  const lines = ['<table>'];
  for (const row of cells) {
    lines.push('<tr>');
    for (const cell of row) {
      const tag = headers.includes(cell.type ?? '') ? 'th' : 'td';
      let attrs = '';
      for (const key of ['colspan', 'rowspan']) {
        const value = Number(cell.attrs?.[key] ?? 1);
        if (Number.isInteger(value) && value > 1 && value <= 10000) attrs += ` ${key}="${value}"`;
      }
      lines.push(`<${tag}${attrs}>${renderCell(cell, ctx, true)}</${tag}>`);
    }
    lines.push('</tr>');
  }
  lines.push('</table>');
  count(ctx, 'html_tables');
  return lines.join('\n');
}

function isWordChar(ch: string | undefined): boolean {
  return !!ch && /[\w]/.test(ch) && ch.charCodeAt(0) < 128;
}

function privatePairs(text: string, ctx: Ctx): string {
  const out: string[] = [];
  let i = 0;
  while (i < text.length) {
    const mark = text.slice(i, i + 2);
    const previous = i ? text[i - 1] : ' ';
    if ((mark !== '::' && mark !== '++') || isWordChar(previous)) {
      out.push(text[i]);
      i++;
      continue;
    }
    const end = text.indexOf(mark, i + 2);
    if (end < 0 || end === i + 2) { out.push(mark); i += 2; continue; }
    const body = text.slice(i + 2, end);
    const other = mark === '::' ? '++' : '::';
    const crossed = body.split(other).length - 1;
    if (crossed % 2) {
      warn(ctx, '交叉标记保留原文');
      out.push(text.slice(i, end + 2));
      i = end + 2;
      continue;
    }
    const converted = privatePairs(body, ctx);
    if (mark === '::') {
      const left = converted.length - converted.trimStart().length;
      const right = converted.length - converted.trimEnd().length;
      const core = converted.trim();
      if (!core) { out.push(text.slice(i, end + 2)); i = end + 2; continue; }
      if (core.includes('==')) {
        warn(ctx, '标注内包含等号');
        out.push('〔标注：' + converted + '〕');
      } else {
        out.push(converted.slice(0, left) + '==' + core + '==' + (right ? converted.slice(converted.length - right) : ''));
      }
      count(ctx, 'highlights');
    } else {
      out.push('〔评论：' + converted + '〕');
      count(ctx, 'comments');
    }
    i = end + 2;
  }
  return out.join('');
}

function isPunctuation(ch: string): boolean {
  const code = ch.codePointAt(0) ?? 0;
  return (code >= 0x2000 && code <= 0x206f) || (code >= 0x3000 && code <= 0x303f)
    || (code >= 0xff00 && code <= 0xff0f) || /[!"#$%&'()*+,\-./:;<=>?@\[\\\]^_`{|}~]/.test(ch);
}

function strongBoundaries(text: string, ctx: Ctx): string {
  return text.replace(/\*\*([^*\n]+?)\*\*/g, (match, body: string, offset: number) => {
    const before = text[offset ? offset - 1 : 0] ?? ' ';
    const after = text[offset + match.length] ?? ' ';
    const left = !!body && isPunctuation(body[0]) && !/\s/.test(before) && !isPunctuation(before);
    const right = !!body && isPunctuation(body[body.length - 1]) && !/\s/.test(after) && !isPunctuation(after);
    count(ctx, 'strong_boundary_spaces');
    return (left ? ' ' : '') + match + (right ? ' ' : '');
  });
}

/** Find a run of backticks with exactly `count` characters (iOS-safe replacement for lookbehinds). */
function findClosingTicks(text: string, from: number, count: number): number {
  let pos = from;
  while (pos < text.length) {
    if (text[pos] !== '`') { pos++; continue; }
    let end = pos;
    while (end < text.length && text[end] === '`') end++;
    if (end - pos === count) return pos;
    pos = end;
  }
  return -1;
}

async function inline(text: string, ctx: Ctx): Promise<string> {
  if (text.includes('\ue000') || text.includes('\ue001')) throw new Error('Input contains reserved sentinel');
  const protectedParts: string[] = [];
  const protect = (value: string) => '\ue000' + (protectedParts.push(value) - 1) + '\ue001';
  const result: string[] = [];
  let i = 0;
  while (i < text.length) {
    PROTECTED_START.lastIndex = i;
    const token = PROTECTED_START.exec(text);
    if (!token) { result.push(text.slice(i)); break; }
    result.push(text.slice(i, token.index));
    i = token.index;
    const rest = text.slice(i);
    OBJECT.lastIndex = 0;
    const obj = OBJECT.exec(rest);
    if (obj && obj.index === 0) {
      const [type, body] = objectParts(obj);
      result.push(protect(await objectMark(type, body, ctx)));
      i += obj[0].length;
      continue;
    }
    if (token[0].startsWith('![') && token[0].endsWith(':')) {
      warn(ctx, 'Effie 对象格式损坏');
      result.push(token[0]);
      i += token[0].length;
      continue;
    }
    if (text[i] === '\\' && i + 1 < text.length) {
      result.push(protect(text.slice(i, i + 2)));
      i += 2;
      continue;
    }
    if (text[i] === '`') {
      const ticks = /^`+/.exec(rest)![0];
      const close = findClosingTicks(text, i + ticks.length, ticks.length);
      if (close >= 0) {
        const stop = close + ticks.length;
        const code = await replaceObjectsInCode(text.slice(i, stop), ctx);
        result.push(protect(code));
        i = stop;
        continue;
      }
      result.push(ticks);
      i += ticks.length;
      continue;
    }
    result.push(protect(token[0]));
    i += token[0].length;
  }
  const transformed = strongBoundaries(privatePairs(result.join(''), ctx), ctx);
  return transformed.replace(/\ue000(\d+)\ue001/g, (_, index: string) => protectedParts[Number(index)] ?? '');
}

async function replaceObjectsInCode(code: string, ctx: Ctx): Promise<string> {
  const parts: string[] = [];
  let last = 0;
  for (const match of code.matchAll(OBJECT)) {
    const index = match.index ?? 0;
    parts.push(code.slice(last, index));
    const [type, body] = objectParts(match);
    parts.push(await objectMark(type, body, ctx));
    last = index + match[0].length;
  }
  parts.push(code.slice(last));
  return parts.join('');
}

function lineKind(line: string): string {
  if (!line.trim()) return 'blank';
  if (/^ {0,3}#{1,6}\s/.test(line)) return 'heading';
  if (/^ {0,3}(?:-{3,}|\*{3,}|_{3,})\s*$/.test(line)) return 'rule';
  if (/^\s*(?:[-+*]|\d+[.)])\s/.test(line)) return 'list';
  if (/^\s*>/.test(line)) return 'quote';
  if (line.trimStart().startsWith('|')) return 'table';
  return 'text';
}

export async function effieToMarkdown(
  content: string,
  assets: Map<string, Uint8Array>,
  options: EffieToMarkdownOptions
): Promise<EffieToMarkdownResult> {
  const assetRecords: AssetRecord[] = [];
  const assetMap = new Map<string, AssetRecord>();
  const warnings: string[] = [];
  for (const [name, data] of assets) {
    const hash = await sha256Hex(data);
    const ext = /^\.[a-z0-9]{1,10}$/i.test(name.slice(name.lastIndexOf('.'))) ? name.slice(name.lastIndexOf('.')) : '.bin';
    const targetPath = `${options.attachmentDir.replace(/^\/+|\/+$/g, '')}/${hash}${ext}`;
    const record: AssetRecord = { name, data, targetPath, source: name };
    assetRecords.push(record);
    assetMap.set(name, record);
  }
  const dir = options.notePath.split('/').slice(0, -1).join('/');
  const defaultResolve = (_name: string, _parts: string[], record?: AssetRecord): string | null =>
    record ? safeUrl(posixRelative(dir, record.targetPath)) : null;
  const ctx: Ctx = {
    assets: assetMap,
    resolveImage: (name, parts, record) => options.resolveImage
      ? options.resolveImage(name, parts, record) : defaultResolve(name, parts, record),
    notePath: options.notePath,
    warnings,
    line: 1,
    counts: {}
  };
  const lines = content.replace(/\r\n?/g, '\n').split('\n');
  const blocks: [string, string][] = [];
  let i = 0;
  while (i < lines.length) {
    ctx.line = i + 1;
    let line = lines[i];
    const privateCode = PRIVATE_CODE.exec(line);
    const annotation = ANNOTATION.exec(line);
    const fence = FENCE.exec(line);
    const quoteFence = QUOTE_FENCE.exec(line);
    const listFence = LIST_FENCE.exec(line);
    if (privateCode) {
      const code: string[] = [];
      const indent = (privateCode.groups?.indent ?? '').replace(/\t/g, '    ');
      while (i < lines.length) {
        const match = PRIVATE_CODE.exec(lines[i]);
        if (!match || (match.groups?.indent ?? '').replace(/\t/g, '    ') !== indent) break;
        ctx.line = i + 1;
        code.push(await replaceObjectsInCode(match.groups?.body ?? '', ctx));
        i++;
      }
      const longest = Math.max(2, ...[...code.join('\n').matchAll(/`+/g)].map(m => m[0].length));
      const token = '`'.repeat(longest + 1);
      blocks.push(['code', [token, ...code.map(v => indent + v), token].join('\n')]);
      count(ctx, 'private_code_blocks');
      continue;
    }
    if (quoteFence) {
      const start = i;
      const token = quoteFence.groups?.ticks ?? '```';
      const prefix = quoteFence.groups?.prefix ?? '';
      i++;
      while (i < lines.length && lines[i].startsWith(prefix)) {
        const body = lines[i].slice(prefix.length);
        i++;
        if (new RegExp('^' + token[0] + '{' + token.length + ',}\\s*$').test(body)) break;
      }
      blocks.push(['code', await replaceObjectsInCode(lines.slice(start, i).join('\n'), ctx)]);
      count(ctx, 'standard_code_blocks');
      continue;
    }
    if (listFence) {
      const token = listFence.groups?.ticks ?? '```';
      const prefix = listFence.groups?.prefix ?? '';
      const indent = prefix.replace(/\t/g, '    ').length;
      let end = i + 1;
      let close: number | null = null;
      while (end < lines.length) {
        const expanded = lines[end].replace(/\t/g, '    ');
        if (expanded.trim() && expanded.length - expanded.trimStart().length < indent) break;
        if (new RegExp('^ {' + indent + ',}' + token[0] + '{' + token.length + ',}\\s*$').test(expanded)) {
          close = end + 1;
          break;
        }
        end++;
      }
      if (close !== null) {
        blocks.push(['code', await replaceObjectsInCode(lines.slice(i, close).join('\n'), ctx)]);
        count(ctx, 'standard_code_blocks');
        i = close;
        continue;
      }
      if (!(listFence.groups?.info ?? '').trim()) {
        blocks.push(['list', prefix + '\\' + token]);
        i++;
        continue;
      }
    }
    if (fence) {
      const token = fence[2];
      const start = i;
      i++;
      while (i < lines.length && !new RegExp('^ {0,3}' + token[0] + '{' + token.length + ',}\\s*$').test(lines[i])) i++;
      let block: string;
      if (i < lines.length) { i++; block = lines.slice(start, i).join('\n'); }
      else { block = lines.slice(start, i).join('\n') + '\n' + token; warn(ctx, '未闭合代码围栏已补全'); }
      blocks.push(['code', await replaceObjectsInCode(block, ctx)]);
      count(ctx, 'standard_code_blocks');
      continue;
    }
    if (annotation) {
      const note = ['> [!note] 注释'];
      while (i < lines.length) {
        const match = ANNOTATION.exec(lines[i]);
        if (!match) break;
        ctx.line = i + 1;
        note.push('> ' + await inline(match.groups?.body ?? '', ctx));
        count(ctx, 'annotation_lines');
        i++;
      }
      blocks.push(['annotation', note.join('\n')]);
      count(ctx, 'annotation_blocks');
      continue;
    }
    const tabs = /^\t+/.exec(line);
    if (tabs && /^\t*(?:[-+*]|\d+[.)])\s/.test(line)) {
      line = '    '.repeat(tabs[0].length) + line.slice(tabs[0].length);
      count(ctx, 'outline_indents');
    }
    let typ = lineKind(line);
    const transformed = await inline(line, ctx);
    OBJECT.lastIndex = 0;
    if (line.trim().startsWith('![tbl:') && OBJECT.test(line.trim())) typ = 'table_object';
    OBJECT.lastIndex = 0;
    blocks.push([typ, transformed]);
    i++;
  }
  const out: string[] = [];
  for (let index = 0; index < blocks.length; index++) {
    const [typ, text] = blocks[index];
    const previous = index ? blocks[index - 1][0] : 'blank';
    const following = index + 1 < blocks.length ? blocks[index + 1][0] : 'blank';
    if (previous !== 'blank' && typ !== 'blank' && (
      previous !== typ || ['heading', 'rule', 'code', 'annotation', 'table_object'].includes(typ)
      || (typ === 'table' && !text.trimStart().startsWith('|'))
    )) out.push('');
    let value = text;
    if ((typ === 'text' || typ === 'quote') && following === typ && value.trim()) {
      if (!value.endsWith('  ') && !value.endsWith('\\')) value += '  ';
    }
    out.push(value);
  }
  return { markdown: out.join('\n').replace(/\n+$/, '') + '\n', assets: assetRecords, warnings };
}
