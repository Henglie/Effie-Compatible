/** Obsidian Markdown -> Effie source text, packing vault images into `media/`. */
import { type AssetRecord, basename, gzipToBase64, safeComponent, utf8ToBase64 } from './shared';

export interface ImageResolution {
  name: string;
  displayName: string;
  size?: string;
  data: Uint8Array;
}

export interface MarkdownToEffieOptions {
  resolveImage: (src: string, alt: string) => ImageResolution | null | Promise<ImageResolution | null>;
  /** Media already stored in the archive: identical bytes reuse their name, different bytes never collide. */
  existingAssets?: Map<string, Uint8Array>;
}

export interface MarkdownToEffieResult {
  content: string;
  assets: AssetRecord[];
  warnings: string[];
}

interface TableNode {
  type: string;
  text?: string;
  marks?: { type: string }[];
  content?: TableNode[];
  attrs?: Record<string, unknown>;
}

const SAFE_SCHEMES = new Set(['http', 'https', 'mailto', 'tel', 'obsidian', 'effie']);
const IMAGE_SIZE = /^(\d+)(?:x(\d+))?$/i;

function isSafeUrl(url: string): boolean {
  return SAFE_SCHEMES.has(/^([a-z][a-z0-9+.-]*):/i.exec(url)?.[1]?.toLowerCase() ?? '');
}

function decodeEntities(value: string): string {
  return value.replace(/&amp;/g, '&').replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&quot;/g, '"');
}

function splitCells(line: string): string[] {
  let trimmed = line.trim();
  if (trimmed.startsWith('|')) trimmed = trimmed.slice(1);
  if (trimmed.endsWith('|') && !trimmed.endsWith('\\|')) trimmed = trimmed.slice(0, -1);
  const cells: string[] = [];
  let current = '';
  for (let i = 0; i < trimmed.length; i++) {
    if (trimmed[i] === '\\' && trimmed[i + 1] === '|') { current += '\\|'; i++; continue; }
    if (trimmed[i] === '|') { cells.push(current.trim().replace(/\\\|/g, '|')); current = ''; continue; }
    current += trimmed[i];
  }
  cells.push(current.trim().replace(/\\\|/g, '|'));
  return cells;
}

function isDelimiter(line: string): boolean {
  return /^\s*\|?[ :|\-]+\|?\s*$/.test(line) && line.includes('-');
}

function parseInlineNodes(text: string): TableNode[] {
  const token = /(\*\*[^*\n]+\*\*|~~[^~\n]+~~|==[^=\n]+==|`[^`\n]+`|\*[^*\n]+\*|_[^_\n]+_)/g;
  const nodes: TableNode[] = [];
  let last = 0;
  for (const match of text.matchAll(token)) {
    const index = match.index ?? 0;
    if (index > last) nodes.push({ type: 'text', text: text.slice(last, index) });
    const raw = match[0];
    let mark = '';
    let body = raw;
    if (raw.startsWith('**')) { mark = 'bold'; body = raw.slice(2, -2); }
    else if (raw.startsWith('~~')) { mark = 'strike'; body = raw.slice(2, -2); }
    else if (raw.startsWith('==')) { mark = 'highlight'; body = raw.slice(2, -2); }
    else if (raw.startsWith('`')) { mark = 'code'; body = raw.slice(1, -1); }
    else { mark = 'italic'; body = raw.slice(1, -1); }
    if (body) nodes.push({ type: 'text', text: body, marks: [{ type: mark }] });
    else nodes.push({ type: 'text', text: raw });
    last = index + raw.length;
  }
  if (last < text.length) nodes.push({ type: 'text', text: text.slice(last) });
  return nodes;
}

async function tableTree(rows: string[][], warnings: string[], line: number): Promise<string> {
  const cols = rows[0].length;
  const tableRows: TableNode[] = rows.map((cells, index) => ({
    type: 'row',
    content: Array.from({ length: cols }, (_, col) => {
      const text = cells[col] ?? '';
      if (cells[col] === undefined && index > 0) warnings.push(`第 ${line} 行：表格缺少单元格已补空`);
      if (cells[col] !== undefined && col >= cols) warnings.push(`第 ${line} 行：表格多余单元格已忽略`);
      return {
        type: index === 0 ? 'header' : 'cell',
        content: [{ type: 'paragraph', content: parseInlineNodes(text) }]
      };
    })
  }));
  const tree: TableNode = { type: 'doc', content: [{ type: 'table', content: tableRows }] };
  return gzipToBase64(JSON.stringify(tree));
}

export async function markdownToEffie(
  markdown: string,
  options: MarkdownToEffieOptions
): Promise<MarkdownToEffieResult> {
  const assets: AssetRecord[] = [];
  const usedNames = new Set<string>();
  const archived = options.existingAssets ?? new Map<string, Uint8Array>();
  const sameBytes = (a: Uint8Array, b: Uint8Array): boolean =>
    a.length === b.length && a.every((byte, index) => byte === b[index]);
  const warnings: string[] = [];
  const text = markdown.replace(/\r\n?/g, '\n');
  const lines = text.split('\n');
  const out: string[] = [];
  let i = 0;

  const reserveName = (suggested: string, data: Uint8Array): string | null => {
    for (const [archivedName, archivedData] of archived) {
      if (sameBytes(archivedData, data)) return archivedName;
    }
    const existing = assets.find(asset => sameBytes(asset.data, data));
    if (existing) return existing.name;
    let name = safeComponent(suggested);
    if (name.includes('?') || name.includes('/')) name = 'image.png';
    if (!name) name = 'image.png';
    let candidate = name;
    let suffix = 2;
    const clashes = (value: string) => usedNames.has(value.toLowerCase())
      || [...archived.keys()].some(key => key.toLowerCase() === value.toLowerCase());
    while (clashes(candidate)) {
      const dot = name.lastIndexOf('.');
      candidate = dot > 0 ? `${name.slice(0, dot)}-${suffix}${name.slice(dot)}` : `${name}-${suffix}`;
      suffix++;
    }
    usedNames.add(candidate.toLowerCase());
    assets.push({ name: candidate, data, targetPath: `media/${candidate}`, source: candidate });
    return candidate;
  };

  // Protect code, math, escapes and existing Effie private objects with sentinels.
  const protectedParts: string[] = [];
  const protect = (value: string): string => '\ue000' + (protectedParts.push(value) - 1) + '\ue001';
  const restore = (value: string): string => value.replace(/\ue000(\d+)\ue001/g, (_, index: string) => protectedParts[Number(index)] ?? '');

  const inline = async (line: string): Promise<string> => {
    const scan = /!\[(?:img|lnk|tbl):[^\]\n]*\]|\\[\s\S]|`[^`\n]+`|\$\$[^$\n]+\$\$|\$[^$\n]+\$/g;
    const result: string[] = [];
    let pos = 0;
    while (pos < line.length) {
      scan.lastIndex = pos;
      const match = scan.exec(line);
      const end = match ? match.index : line.length;
      result.push(await transformSegment(line.slice(pos, end)));
      if (!match) break;
      result.push(match[0].startsWith('![') ? match[0] : protect(match[0]));
      pos = match.index + match[0].length;
    }
    return restore(result.join(''));
  };

  const transformSegment = async (segment: string): Promise<string> => {
    const scan = /!\[([^\]\n]*)\]\(([^)\s]+)(?:\s+"([^"]*)")?\)|!\[\[([^\[\]\n]+)\]\]|\[([^\]\n]+)\]\(([^)\s]+)(?:\s+"([^"]*)")?\)|〔评论：([^〕]+)〕|==([^=\n]+)==/g;
    let out = '';
    let pos = 0;
    for (const match of segment.matchAll(scan)) {
      const index = match.index ?? 0;
      out += segment.slice(pos, index);
      const full = match[0];
      if (match[5] !== undefined && index > 0 && segment[index - 1] === '!') {
        out += full;
        pos = index + full.length;
        continue;
      }
      if (match[1] !== undefined) {
        const alt = match[1];
        const src = match[2];
        const resolved = await options.resolveImage(decodeEntities(src), alt);
        if (!resolved) { warnings.push(`外部或缺失图片保留原样：${src}`); out += full; }
        else {
          const name = reserveName(resolved.name, resolved.data);
          const display = safeComponent(resolved.displayName || basename(resolved.name)).replace(/\?/g, '_');
          out += name ? `![img:${name}?${display}${resolved.size ? '?' + resolved.size : ''}]` : full;
        }
      } else if (match[4] !== undefined) {
        const inner = match[4];
        const pipe = inner.indexOf('|');
        const target = (pipe >= 0 ? inner.slice(0, pipe) : inner).trim();
        const info = (pipe >= 0 ? inner.slice(pipe + 1) : '').trim();
        const size = IMAGE_SIZE.exec(info);
        const resolved = await options.resolveImage(target, size ? '' : info);
        if (!resolved) { warnings.push(`缺失图片保留原样：${target}`); out += full; }
        else {
          if (size) resolved.size = size[0];
          const name = reserveName(resolved.name, resolved.data);
          const display = safeComponent(resolved.displayName || basename(target)).replace(/\?/g, '_');
          out += name ? `![img:${name}?${display}${resolved.size ? '?' + resolved.size : ''}]` : full;
        }
      } else if (match[5] !== undefined) {
        const destination = decodeEntities(match[6]);
        if (!isSafeUrl(destination)) { warnings.push(`非标准链接保留原样：${destination}`); out += full; }
        else {
          const fields = [utf8ToBase64(match[5]), utf8ToBase64(destination)];
          if (match[7]) fields.push(utf8ToBase64(match[7]));
          out += `![lnk:${fields.join('?')}]`;
        }
      } else if (match[8] !== undefined) out += `++${match[8]}++`;
      else if (match[9] !== undefined) out += `::${match[9]}::`;
      pos = index + full.length;
    }
    return out + segment.slice(pos);
  };

  while (i < lines.length) {
    const line = lines[i];
    if (i === 0 && line.trim() === '---') {
      let end = i + 1;
      while (end < lines.length && lines[end].trim() !== '---' && lines[end].trim() !== '...') end++;
      if (end < lines.length) {
        out.push(...lines.slice(i, end + 1));
        i = end + 1;
        continue;
      }
    }
    const fence = /^ {0,3}(`{3,}|~{3,})([^\n]*)$/.exec(line);
    if (fence) {
      const token = fence[1];
      const close = new RegExp('^ {0,3}' + token[0] + '{' + token.length + ',}\\s*$');
      let end = i + 1;
      while (end < lines.length && !close.test(lines[end])) end++;
      if (end < lines.length) {
        for (let k = i + 1; k < end; k++) out.push('`` ' + lines[k]);
        i = end + 1;
      } else {
        out.push(...lines.slice(i));
        i = lines.length;
      }
      continue;
    }
    if (/^ {0,3}> \[![a-z]+\]\s*/.test(line)) {
      const body: string[] = [];
      while (i < lines.length && /^ {0,3}> /.test(lines[i])) {
        const content = /^ {0,3}> \[![a-z]+\]\s*/.test(lines[i])
          ? lines[i].replace(/^ {0,3}> \[![a-z]+\]\s*/, '')
          : lines[i].replace(/^ {0,3}> ?/, '');
        body.push(await inline(content));
        i++;
      }
      out.push(...body.map(v => '%% ' + v));
      continue;
    }
    if (line.trimStart().startsWith('|') && i + 1 < lines.length && isDelimiter(lines[i + 1])) {
      const startLine = i + 1;
      const rows = [splitCells(line)];
      i += 2;
      while (i < lines.length && lines[i].trimStart().startsWith('|')) {
        rows.push(splitCells(lines[i]));
        i++;
      }
      if (rows.some(row => row.some(cell => /!\[[^\]]*\]\([^)]+\)|!\[\[[^\[\]]+\]\]/.test(cell)))) {
        warnings.push(`第 ${startLine} 行：Effie 私有表格不支持单元格内嵌图片，图片语法已保留在单元格文本中`);
      }
      try {
        out.push('![tbl:' + await tableTree(rows, warnings, startLine) + ']');
      } catch (error) {
        warnings.push(`第 ${i} 行：表格编码失败，保留原样（${error instanceof Error ? error.message : '未知错误'}）`);
        out.push(...rows.map(row => '| ' + row.join(' | ') + ' |'));
      }
      continue;
    }
    out.push(await inline(line));
    i++;
  }
  return { content: out.join('\n'), assets, warnings };
}
