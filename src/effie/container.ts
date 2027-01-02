/** Pure TypeScript reader/writer for Effie's NC/ZIP container and SQLite `sheet` database. */
export const EFFIE_PASSWORD = 'AC9BCAF194054BB988733BC5AE2C1631';
const MAX_MEMBER_BYTES = 256 * 1024 * 1024;
const PAGE_SIZE = 4096;
const SQLITE_MAGIC = 'SQLite format 3\0';
const SHEET_SQL = 'CREATE TABLE sheet (id INTEGER PRIMARY KEY ASC, content TEXT, folder, folder_name, create_time INTEGER, update_time INTEGER, rank INTEGER default 0, guid, version_content INTEGER, tags, notes, keywords, src)';
const COLUMNS = ['id', 'content', 'folder', 'folder_name', 'create_time', 'update_time', 'rank', 'guid', 'version_content', 'tags', 'notes', 'keywords', 'src'] as const;

export interface EffieSheet {
  content: string;
  folder: string;
  folderName: string;
  createTime?: number;
  updateTime?: number;
  rank?: number;
  guid?: string;
}

export interface EffieDocument {
  sheets: EffieSheet[];
  assets: Map<string, Uint8Array>;
  warnings: string[];
}

const CRC_TABLE = new Uint32Array(256);
for (let i = 0; i < 256; i++) {
  let c = i;
  for (let k = 0; k < 8; k++) c = (c & 1) ? (0xedb88320 ^ (c >>> 1)) : (c >>> 1);
  CRC_TABLE[i] = c >>> 0;
}

function crc32(data: Uint8Array): number {
  let c = 0xffffffff;
  for (let i = 0; i < data.length; i++) c = CRC_TABLE[(c ^ data[i]) & 0xff] ^ (c >>> 8);
  return (c ^ 0xffffffff) >>> 0;
}

class ZipCrypto {
  private k0 = 0x12345678;
  private k1 = 0x23456789;
  private k2 = 0x34567890;
  constructor(password: string) {
    for (let i = 0; i < password.length; i++) this.update(password.charCodeAt(i) & 0xff);
  }
  private update(byte: number): void {
    this.k0 = CRC_TABLE[(this.k0 ^ byte) & 0xff] ^ (this.k0 >>> 8);
    this.k1 = (Math.imul((this.k1 + (this.k0 & 0xff)) | 0, 134775813) + 1) | 0;
    this.k2 = CRC_TABLE[(this.k2 ^ (this.k1 >>> 24)) & 0xff] ^ (this.k2 >>> 8);
  }
  private byte(): number {
    const temp = (this.k2 | 2) & 0xffff;
    return (Math.imul(temp, temp ^ 1) >>> 8) & 0xff;
  }
  decrypt(input: Uint8Array, crc: number): Uint8Array {
    if (input.length < 12) throw new Error('Encrypted ZIP member is too short');
    const out = new Uint8Array(input.length - 12);
    for (let i = 0; i < input.length; i++) {
      const plain = input[i] ^ this.byte();
      this.update(plain);
      if (i === 11 && plain !== ((crc >>> 24) & 0xff)) {
        throw new Error('Effie archive password check failed');
      }
      if (i >= 12) out[i - 12] = plain;
    }
    return out;
  }
  encrypt(plain: Uint8Array, crc: number): Uint8Array {
    const out = new Uint8Array(plain.length + 12);
    const header = new Uint8Array(12);
    for (let i = 0; i < 11; i++) header[i] = Math.floor(Math.random() * 256) & 0xff;
    header[11] = (crc >>> 24) & 0xff;
    for (let i = 0; i < 12; i++) {
      out[i] = header[i] ^ this.byte();
      this.update(header[i]);
    }
    for (let i = 0; i < plain.length; i++) {
      const cipher = plain[i] ^ this.byte();
      this.update(plain[i]);
      out[i + 12] = cipher;
    }
    return out;
  }
}

type StreamCtor = new (format: string) => {
  readable: ReadableStream<Uint8Array>;
  writable: WritableStream<Uint8Array>;
};
function streams(): { inflate: StreamCtor; deflate: StreamCtor } {
  const g = globalThis as unknown as { DecompressionStream?: StreamCtor; CompressionStream?: StreamCtor };
  if (!g.DecompressionStream || !g.CompressionStream) throw new Error('Compression streams are unavailable');
  return { inflate: g.DecompressionStream, deflate: g.CompressionStream };
}

async function pipeStream(data: Uint8Array, ctor: StreamCtor, format: string): Promise<Uint8Array> {
  const stream = new ctor(format);
  const writer = stream.writable.getWriter();
  void writer.write(data).then(() => writer.close());
  const chunks: Uint8Array[] = [];
  const reader = stream.readable.getReader();
  let total = 0;
  for (;;) {
    const { done, value } = await reader.read();
    if (done) break;
    chunks.push(value);
    total += value.length;
  }
  const out = new Uint8Array(total);
  let offset = 0;
  for (const chunk of chunks) { out.set(chunk, offset); offset += chunk.length; }
  return out;
}

function u16(data: Uint8Array, pos: number): number {
  return data[pos] | (data[pos + 1] << 8);
}
function u32(data: Uint8Array, pos: number): number {
  return ((data[pos] | (data[pos + 1] << 8) | (data[pos + 2] << 16) | (data[pos + 3] << 24)) >>> 0);
}
function setU16(data: Uint8Array, pos: number, value: number): void {
  data[pos] = value & 0xff;
  data[pos + 1] = (value >>> 8) & 0xff;
}
function setU32(data: Uint8Array, pos: number, value: number): void {
  data[pos] = value & 0xff;
  data[pos + 1] = (value >>> 8) & 0xff;
  data[pos + 2] = (value >>> 16) & 0xff;
  data[pos + 3] = (value >>> 24) & 0xff;
}
function be16(data: Uint8Array, pos: number): number {
  return (data[pos] << 8) | data[pos + 1];
}
function be32(data: Uint8Array, pos: number): number {
  return ((data[pos] << 24) | (data[pos + 1] << 16) | (data[pos + 2] << 8) | data[pos + 3]) >>> 0;
}
function setBe16(data: Uint8Array, pos: number, value: number): void {
  data[pos] = (value >>> 8) & 0xff;
  data[pos + 1] = value & 0xff;
}
function setBe32(data: Uint8Array, pos: number, value: number): void {
  data[pos] = (value >>> 24) & 0xff;
  data[pos + 1] = (value >>> 16) & 0xff;
  data[pos + 2] = (value >>> 8) & 0xff;
  data[pos + 3] = value & 0xff;
}
function varint(data: Uint8Array, pos: number): [number, number] {
  let value = 0;
  for (let i = 0; i < 9; i++) {
    const byte = data[pos + i];
    if (byte === undefined) throw new Error('Truncated SQLite varint');
    if (i === 8) {
      value = value * 256 + byte;
      return [value, pos + 9];
    }
    value = value * 128 + (byte & 0x7f);
    if ((byte & 0x80) === 0) return [value, pos + i + 1];
  }
  throw new Error('Invalid SQLite varint');
}
function varintBytes(value: number): number[] {
  const out: number[] = [value & 0x7f];
  let v = Math.floor(value / 128);
  while (v > 0) {
    out.unshift((v & 0x7f) | 0x80);
    v = Math.floor(v / 128);
  }
  return out;
}

interface ZipEntry {
  name: string;
  method: number;
  crc: number;
  compressed: Uint8Array;
  uncompressed: number;
}

function safeMember(name: string): string {
  const clean = name.replace(/\\/g, '/');
  if (clean.startsWith('/') || clean.includes(':') || clean.split('/').includes('..')) {
    throw new Error(`Unsafe Effie archive member: ${name}`);
  }
  return clean;
}

function parseZip(raw: Uint8Array): ZipEntry[] {
  const bytes = raw[0] === 0x4e && raw[1] === 0x43 && raw[2] === 0x03 && raw[3] === 0x04
    ? Uint8Array.from([0x50, 0x4b, ...raw.subarray(2)]) : raw;
  let eocd = -1;
  for (let i = bytes.length - 22; i >= Math.max(0, bytes.length - 65558); i--) {
    if (u32(bytes, i) === 0x06054b50) { eocd = i; break; }
  }
  if (eocd < 0) throw new Error('Effie archive has no central directory');
  const count = u16(bytes, eocd + 10);
  const dirSize = u32(bytes, eocd + 12);
  const dirOffset = u32(bytes, eocd + 16);
  if (dirOffset + dirSize > bytes.length) throw new Error('Effie central directory out of range');
  const entries: ZipEntry[] = [];
  let pos = dirOffset;
  for (let i = 0; i < count; i++) {
    if (u32(bytes, pos) !== 0x02014b50) throw new Error('Invalid Effie central directory entry');
    const flags = u16(bytes, pos + 8);
    const method = u16(bytes, pos + 10);
    const crc = u32(bytes, pos + 16);
    const compSize = u32(bytes, pos + 20);
    const uncompSize = u32(bytes, pos + 24);
    const nameLen = u16(bytes, pos + 28);
    const extraLen = u16(bytes, pos + 30);
    const commentLen = u16(bytes, pos + 32);
    const local = u32(bytes, pos + 42);
    const name = safeMember(new TextDecoder().decode(bytes.subarray(pos + 46, pos + 46 + nameLen)));
    pos += 46 + nameLen + extraLen + commentLen;
    if (u32(bytes, local) !== 0x04034b50) throw new Error('Invalid Effie local header');
    const start = local + 30 + u16(bytes, local + 26) + u16(bytes, local + 28);
    const end = start + compSize;
    if (end > bytes.length || compSize > MAX_MEMBER_BYTES || uncompSize > MAX_MEMBER_BYTES) {
      throw new Error('Effie archive member exceeds size limit');
    }
    let compressed = bytes.subarray(start, end);
    if (flags & 1) compressed = new ZipCrypto(EFFIE_PASSWORD).decrypt(compressed, crc);
    entries.push({ name, method, crc, compressed, uncompressed: uncompSize });
  }
  return entries;
}

async function inflateEntry(entry: ZipEntry): Promise<Uint8Array> {
  let data = entry.compressed;
  if (entry.method === 8) data = await pipeStream(data, streams().inflate, 'deflate-raw');
  else if (entry.method !== 0) throw new Error(`Unsupported ZIP compression method ${entry.method}`);
  if (data.length !== entry.uncompressed || crc32(data) !== entry.crc) {
    throw new Error(`Effie archive CRC mismatch: ${entry.name}`);
  }
  return data;
}

function sqliteRecord(data: Uint8Array, offset: number, end: number, columns: string[]): Record<string, unknown> {
  const [headerLen, afterHeader] = varint(data, offset);
  const headerEnd = offset + headerLen;
  if (headerLen < afterHeader - offset || headerEnd > end) throw new Error('Invalid SQLite record header');
  const types: number[] = [];
  let pos = afterHeader;
  while (pos < headerEnd) {
    const [type, next] = varint(data, pos);
    types.push(type);
    pos = next;
  }
  if (types.length > columns.length) throw new Error('SQLite record has more columns than expected');
  const result: Record<string, unknown> = {};
  let body = headerEnd;
  for (let i = 0; i < types.length; i++) {
    const type = types[i];
    const name = columns[i];
    if (type === 0) { result[name] = null; continue; }
    if (type === 8) { result[name] = 0; continue; }
    if (type === 9) { result[name] = 1; continue; }
    let length = 0;
    if (type === 1) length = 1;
    else if (type === 2) length = 2;
    else if (type === 3) length = 3;
    else if (type === 4) length = 4;
    else if (type === 5) length = 6;
    else if (type === 6 || type === 7) length = 8;
    else if (type >= 12) length = Math.floor((type - 12) / 2);
    else throw new Error(`Unsupported SQLite serial type ${type}`);
    if (body + length > end) throw new Error('Truncated SQLite record');
    if (type >= 1 && type <= 6) {
      let value = 0;
      for (let k = 0; k < length; k++) value = value * 256 + data[body + k];
      result[name] = value;
    } else if (type === 7) {
      const view = new DataView(data.buffer, data.byteOffset + body, 8);
      result[name] = view.getFloat64(0, false);
    } else if (type % 2 === 1) {
      result[name] = new TextDecoder().decode(data.subarray(body, body + length));
    } else {
      result[name] = data.slice(body, body + length);
    }
    body += length;
  }
  return result;
}

function parseColumns(sql: string): string[] {
  const match = /CREATE\s+TABLE\s+(?:"[^"]+"|'[^']+'|\[[^\]]+\]|[^\s(]+)\s*\(([\s\S]*)\)/i.exec(sql);
  if (!match) throw new Error('Cannot parse SQLite sheet schema');
  const body = match[1];
  const out: string[] = [];
  let depth = 0;
  let quote = '';
  let current = '';
  for (let i = 0; i < body.length; i++) {
    const ch = body[i];
    if (quote) {
      if (ch === quote) quote = '';
      continue;
    }
    if (ch === '"' || ch === "'" || ch === '`') { quote = ch; continue; }
    if (ch === '(') depth++;
    else if (ch === ')') depth--;
    else if (ch === ',' && depth === 0) { out.push(current.trim()); current = ''; continue; }
    current += ch;
  }
  out.push(current.trim());
  return out.map(part => {
    const first = part.trim().match(/^(?:"([^"]+)"|'([^']+)'|\[([^\]]+)\]|([^\s(]+))/);
    return first ? (first[1] ?? first[2] ?? first[3] ?? first[4]) : '';
  }).filter(Boolean);
}

function pageSlice(db: Uint8Array, page: number, size: number): Uint8Array {
  return db.subarray((page - 1) * size, page * size);
}

function cellRanges(page: Uint8Array, isInterior: boolean, headerOffset = 0): { offset: number; end: number; left?: number }[] {
  const header = headerOffset + (isInterior ? 12 : 8);
  const count = be16(page, headerOffset + 3);
  const pointers: number[] = [];
  for (let i = 0; i < count; i++) pointers.push(be16(page, header + i * 2));
  const contentStart = count ? Math.min(...pointers) : page.length;
  return pointers.map(offset => {
    let pos = offset;
    let left: number | undefined;
    if (isInterior) {
      left = be32(page, pos);
      pos += 4;
    }
    const [payload, afterVarint] = varint(page, pos);
    void payload;
    const [, end] = varint(page, afterVarint);
    return { offset: pos, end: Math.min(end, contentStart), left };
  });
}

function readOverflow(db: Uint8Array, size: number, firstPage: number, needed: number): Uint8Array {
  const out = new Uint8Array(needed);
  const seen = new Set<number>();
  let page = firstPage;
  let offset = 0;
  while (offset < needed) {
    if (seen.has(page) || page < 1 || page * size > db.length) throw new Error('Invalid SQLite overflow page');
    seen.add(page);
    const slice = pageSlice(db, page, size);
    page = be32(slice, 0);
    const take = Math.min(needed - offset, size - 4);
    out.set(slice.subarray(4, 4 + take), offset);
    offset += take;
  }
  return out;
}

function readTable(db: Uint8Array, rootPage: number, size: number, columns: string[]): Record<string, unknown>[] {
  const rows: Record<string, unknown>[] = [];
  const seen = new Set<number>();
  const visit = (pageNo: number): void => {
    if (seen.has(pageNo)) throw new Error('SQLite page loop detected');
    seen.add(pageNo);
    if (pageNo < 1 || pageNo * size > db.length) throw new Error('Invalid SQLite page');
    const page = pageSlice(db, pageNo, size);
    const offset = pageNo === 1 ? 100 : 0;
    const type = page[offset];
    const usable = size;
    const maxLocal = usable - 35;
    const minLocal = Math.floor(((usable - 12) * 32) / 255) - 23;
    if (type === 0x05) {
      for (const cell of cellRanges(page, true, offset)) {
        if (cell.left) visit(cell.left);
      }
      visit(be32(page, offset + 8));
      return;
    }
    if (type !== 0x0d) throw new Error(`Unsupported SQLite b-tree page type ${type}`);
    for (const cell of cellRanges(page, false, offset)) {
      const [payloadSize, afterSize] = varint(page, cell.offset);
      const [, bodyStart] = varint(page, afterSize);
      let local = payloadSize;
      let overflowPage = 0;
      if (payloadSize > maxLocal) {
        local = minLocal + ((payloadSize - minLocal) % (usable - 4));
        if (local > maxLocal) local = minLocal;
        overflowPage = be32(page, bodyStart + local);
        local += 4;
      }
      if (bodyStart + local > page.length) throw new Error('Truncated SQLite cell');
      let payload: Uint8Array;
      if (payloadSize <= maxLocal) payload = page.subarray(bodyStart, bodyStart + payloadSize);
      else {
        const head = page.subarray(bodyStart, bodyStart + local - 4);
        const tail = readOverflow(db, size, overflowPage, payloadSize - (local - 4));
        payload = new Uint8Array(payloadSize);
        payload.set(head, 0);
        payload.set(tail, head.length);
      }
      rows.push(sqliteRecord(payload, 0, payload.length, columns));
    }
  };
  visit(rootPage);
  return rows;
}

function parseSqlite(db: Uint8Array): EffieSheet[] {
  if (db.length < 100 || new TextDecoder().decode(db.subarray(0, 16)) !== SQLITE_MAGIC) {
    throw new Error('Invalid Effie SQLite database');
  }
  const rawSize = be16(db, 16);
  const size = rawSize === 1 ? 65536 : rawSize;
  const master = readTable(db, 1, size, ['type', 'name', 'tbl_name', 'rootpage', 'sql']);
  const sheet = master.find(row => row.type === 'table' && row.name === 'sheet');
  if (!sheet || typeof sheet.sql !== 'string' || typeof sheet.rootpage !== 'number') {
    throw new Error('Effie database has no sheet table');
  }
  const columns = parseColumns(sheet.sql);
  const rows = readTable(db, sheet.rootpage, size, columns);
  const sheets: EffieSheet[] = [];
  for (const row of rows) {
    if (typeof row.content !== 'string') throw new Error('Effie sheet has non-text content');
    sheets.push({
      content: row.content,
      folder: typeof row.folder === 'string' ? row.folder : '',
      folderName: typeof row.folder_name === 'string' ? row.folder_name : '',
      createTime: typeof row.create_time === 'number' ? row.create_time : undefined,
      updateTime: typeof row.update_time === 'number' ? row.update_time : undefined,
      rank: typeof row.rank === 'number' ? row.rank : undefined,
      guid: typeof row.guid === 'string' ? row.guid : undefined
    });
  }
  return sheets;
}

export async function readEffie(bytes: Uint8Array): Promise<EffieDocument> {
  const warnings: string[] = [];
  if (bytes.length >= 16 && new TextDecoder().decode(bytes.subarray(0, 16)) === SQLITE_MAGIC) {
    return { sheets: parseSqlite(bytes), assets: new Map(), warnings };
  }
  const entries = parseZip(bytes);
  const assets = new Map<string, Uint8Array>();
  let database: Uint8Array | null = null;
  for (const entry of entries) {
    if (entry.name === 'effie_sheet.db') {
      if (database) throw new Error('Multiple Effie databases in archive');
      database = await inflateEntry(entry);
    } else if (entry.name.startsWith('media/') && entry.name.length > 6) {
      const name = entry.name.slice(6);
      if (name.includes('/') || name.includes('\\')) throw new Error(`Nested media path: ${entry.name}`);
      if (assets.has(name)) throw new Error(`Duplicate media asset: ${name}`);
      assets.set(name, await inflateEntry(entry));
    } else if (entry.name !== 'media' && entry.name.length > 0) {
      warnings.push(`Unsupported archive member: ${entry.name}`);
    }
  }
  if (!database) throw new Error('Effie archive has no effie_sheet.db');
  return { sheets: parseSqlite(database), assets, warnings };
}

function encodeRecord(values: unknown[], columns: readonly string[]): Uint8Array {
  const header: number[] = [];
  const body: Uint8Array[] = [];
  for (let i = 0; i < columns.length; i++) {
    const value = values[i];
    if (value === null || value === undefined) header.push(0);
    else if (typeof value === 'number') {
      if (Number.isInteger(value) && value >= 0) {
        if (value === 0) header.push(8);
        else if (value === 1) header.push(9);
        else if (value <= 0xff) { header.push(1); body.push(Uint8Array.of(value)); }
        else if (value <= 0xffff) { header.push(2); body.push(Uint8Array.of(value >> 8, value & 0xff)); }
        else if (value <= 0xffffff) { header.push(3); body.push(Uint8Array.of(value >> 16, (value >> 8) & 0xff, value & 0xff)); }
        else if (value <= 0xffffffff) { header.push(4); body.push(Uint8Array.of(value >>> 24, (value >>> 16) & 0xff, (value >>> 8) & 0xff, value & 0xff)); }
        else {
          const bytes: number[] = [];
          let v = value;
          for (let k = 0; k < 6; k++) { bytes.unshift(v & 0xff); v = Math.floor(v / 256); }
          header.push(5);
          body.push(Uint8Array.from(bytes));
        }
      } else {
        header.push(7);
        const buf = new Uint8Array(8);
        new DataView(buf.buffer).setFloat64(0, value, false);
        body.push(buf);
      }
    } else if (typeof value === 'string') {
      const bytes = new TextEncoder().encode(value);
      header.push(13 + bytes.length * 2);
      body.push(bytes);
    } else if (value instanceof Uint8Array) {
      header.push(12 + value.length * 2);
      body.push(value);
    } else throw new Error('Unsupported SQLite column value');
  }
  const serial = header.flatMap(varintBytes);
  let headerSize = serial.length + 1;
  for (let i = 0; i < 4; i++) {
    const next = serial.length + varintBytes(headerSize).length;
    if (next === headerSize) break;
    headerSize = next;
  }
  const headerBytes = Uint8Array.from([...varintBytes(headerSize), ...serial]);
  if (headerBytes.length !== headerSize) throw new Error('Invalid SQLite record header size');
  const total = headerBytes.length + body.reduce((sum, part) => sum + part.length, 0);
  const out = new Uint8Array(total);
  out.set(headerBytes, 0);
  let offset = headerBytes.length;
  for (const part of body) { out.set(part, offset); offset += part.length; }
  return out;
}

interface LeafCell {
  bytes: Uint8Array;
  overflowPtrOffset: number;
  chunks: Uint8Array[];
}

function buildSqlite(sheets: EffieSheet[]): Uint8Array {
  const size = PAGE_SIZE;
  const maxLocal = size - 35;
  const minLocal = Math.floor(((size - 12) * 32) / 255) - 23;
  const cells: LeafCell[] = [];
  for (let index = 0; index < sheets.length; index++) {
    const sheet = sheets[index];
    const payload = encodeRecord([
      index + 1, sheet.content, sheet.folder, sheet.folderName,
      sheet.createTime ?? null, sheet.updateTime ?? null, sheet.rank ?? null,
      sheet.guid ?? null, null, null, null, null, 'WORKER'
    ], COLUMNS);
    const rowid = varintBytes(index + 1);
    let local = payload.length;
    const chunks: Uint8Array[] = [];
    if (payload.length > maxLocal) {
      local = minLocal + ((payload.length - minLocal) % (size - 4));
      if (local > maxLocal) local = minLocal;
      const rest = payload.subarray(local);
      for (let offset = 0; offset < rest.length; offset += size - 4) {
        chunks.push(rest.subarray(offset, offset + size - 4));
      }
    }
    const cell = new Uint8Array(varintBytes(payload.length).length + rowid.length + local + (chunks.length ? 4 : 0));
    let p = 0;
    for (const b of varintBytes(payload.length)) cell[p++] = b;
    for (const b of rowid) cell[p++] = b;
    cell.set(payload.subarray(0, local), p);
    cells.push({ bytes: cell, overflowPtrOffset: chunks.length ? p + local : -1, chunks });
  }

  // Group cells into leaf B-tree pages (page 2 when there is one leaf, otherwise page 3 onward).
  const leaves: { bytes: Uint8Array[]; rowids: number[] }[] = [];
  let group: Uint8Array[] = [];
  let rowids: number[] = [];
  let used = 8;
  for (let i = 0; i < cells.length; i++) {
    const cell = cells[i];
    if (group.length && used + 2 + cell.bytes.length > size) {
      leaves.push({ bytes: group, rowids });
      group = []; rowids = []; used = 8;
    }
    group.push(cell.bytes);
    rowids.push(i + 1);
    used += 2 + cell.bytes.length;
  }
  if (group.length || !leaves.length) leaves.push({ bytes: group, rowids });
  const leafPages = leaves.map(leaf => flushLeaf(leaf.bytes, size));
  const singleLeaf = leafPages.length === 1;
  const firstLeafPage = singleLeaf ? 2 : 3;

  // Overflow pages follow all leaf pages; assign their numbers and backfill pointers.
  const overflowPages: Uint8Array[] = [];
  let nextPageNo = firstLeafPage + leafPages.length;
  for (const cell of cells) {
    if (!cell.chunks.length) continue;
    const first = nextPageNo;
    for (let i = 0; i < cell.chunks.length; i++) {
      const page = new Uint8Array(size);
      page.set(cell.chunks[i], 4);
      setBe32(page, 0, i + 1 < cell.chunks.length ? nextPageNo + 1 : 0);
      overflowPages.push(page);
      nextPageNo++;
    }
    setBe32(cell.bytes, cell.overflowPtrOffset, first);
  }
  // Rebuild leaf pages after backfilling overflow pointers.
  const rebuilt = leaves.map(leaf => flushLeaf(leaf.bytes, size));
  for (let i = 0; i < rebuilt.length; i++) leafPages[i] = rebuilt[i];

  const page1 = new Uint8Array(size);
  page1.set(new TextEncoder().encode(SQLITE_MAGIC), 0);
  page1[16] = (size >> 8) & 0xff;
  page1[17] = size & 0xff;
  page1[18] = 1; page1[19] = 1; page1[20] = 0;
  page1[21] = 64; page1[22] = 32; page1[23] = 32;
  setBe32(page1, 24, 1);
  setBe32(page1, 40, 1);
  setBe32(page1, 44, 4);
  setBe32(page1, 56, 1);
  page1[100] = 0x0d;
  setBe16(page1, 103, 1);
  const masterPayload = encodeRecord(['table', 'sheet', 'sheet', 2, SHEET_SQL], ['type', 'name', 'tbl_name', 'rootpage', 'sql']);
  const masterCell = Uint8Array.from([...varintBytes(masterPayload.length), ...varintBytes(1), ...masterPayload]);
  const masterContent = size - masterCell.length;
  setBe16(page1, 105, masterContent);
  setBe16(page1, 108, masterContent);
  page1.set(masterCell, masterContent);

  let page2: Uint8Array;
  if (singleLeaf) {
    page2 = leafPages[0];
  } else {
    page2 = new Uint8Array(size);
    page2[0] = 0x05;
    setBe16(page2, 3, leafPages.length - 1);
    setBe32(page2, 8, firstLeafPage + leafPages.length - 1);
    let cursor = size;
    for (let i = 0; i < leafPages.length - 1; i++) {
      const key = varintBytes(leaves[i].rowids[leaves[i].rowids.length - 1]);
      const cell = new Uint8Array(4 + key.length);
      setBe32(cell, 0, firstLeafPage + i);
      cell.set(key, 4);
      cursor -= cell.length;
      page2.set(cell, cursor);
      setBe16(page2, 12 + i * 2, cursor);
    }
    setBe16(page2, 5, cursor);
  }

  const all = [page1, page2, ...(singleLeaf ? [] : leafPages), ...overflowPages];
  const db = new Uint8Array(all.length * size);
  all.forEach((page, i) => db.set(page, i * size));
  setBe32(db, 28, all.length);
  return db;
}

function flushLeaf(cells: Uint8Array[], size: number): Uint8Array {
  const page = new Uint8Array(size);
  page[0] = 0x0d;
  setBe16(page, 3, cells.length);
  let cursor = size;
  for (let i = 0; i < cells.length; i++) {
    cursor -= cells[i].length;
    page.set(cells[i], cursor);
    setBe16(page, 8 + i * 2, cursor);
  }
  setBe16(page, 5, cursor);
  return page;
}

function writeZip(entries: { name: string; data: Uint8Array }[]): Uint8Array {
  const encoder = new TextEncoder();
  const localParts: Uint8Array[] = [];
  const centralParts: Uint8Array[] = [];
  let offset = 0;
  for (const entry of entries) {
    const name = encoder.encode(entry.name);
    const crc = crc32(entry.data);
    const encrypted = new ZipCrypto(EFFIE_PASSWORD).encrypt(entry.data, crc);
    const local = new Uint8Array(30 + name.length + encrypted.length);
    local.set([0x50, 0x4b, 0x03, 0x04], 0);
    setU16(local, 4, 20);
    setU16(local, 6, 0x0801);
    setU16(local, 8, 0);
    setU16(local, 10, 0);
    setU32(local, 14, crc);
    setU32(local, 18, encrypted.length);
    setU32(local, 22, entry.data.length);
    setU16(local, 26, name.length);
    local.set(name, 30);
    local.set(encrypted, 30 + name.length);
    if (offset === 0) {
      local[0] = 0x4e; // Effie NC signature replaces the leading 'PK'
      local[1] = 0x43;
    }
    localParts.push(local);

    const central = new Uint8Array(46 + name.length);
    central.set([0x50, 0x4b, 0x01, 0x02], 0);
    setU16(central, 4, 20);
    setU16(central, 6, 20);
    setU16(central, 8, 0x0801);
    setU16(central, 10, 0);
    setU32(central, 16, crc);
    setU32(central, 20, encrypted.length);
    setU32(central, 24, entry.data.length);
    setU16(central, 28, name.length);
    setU32(central, 42, offset);
    central.set(name, 46);
    centralParts.push(central);
    offset += local.length;
  }
  const centralSize = centralParts.reduce((sum, part) => sum + part.length, 0);
  const eocd = new Uint8Array(22);
  eocd.set([0x50, 0x4b, 0x05, 0x06], 0);
  setU16(eocd, 8, entries.length);
  setU16(eocd, 10, entries.length);
  setU32(eocd, 12, centralSize);
  setU32(eocd, 16, offset);
  const all = [...localParts, ...centralParts, eocd];
  const out = new Uint8Array(all.reduce((sum, part) => sum + part.length, 0));
  let pos = 0;
  for (const part of all) { out.set(part, pos); pos += part.length; }
  return out;
}

export async function writeEffie(sheets: EffieSheet[], assets: Map<string, Uint8Array>): Promise<Uint8Array> {
  if (!sheets.length) throw new Error('Effie document needs at least one sheet');
  const entries: { name: string; data: Uint8Array }[] = [
    { name: 'effie_sheet.db', data: buildSqlite(sheets) }
  ];
  for (const [name, data] of assets) {
    const clean = safeMember(name);
    if (clean.includes('/') || clean.includes('\\') || !clean) throw new Error(`Invalid media name: ${name}`);
    entries.push({ name: `media/${clean}`, data });
  }
  return writeZip(entries);
}
