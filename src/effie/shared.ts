/** Shared helpers for Effie <-> Markdown conversion. */
export interface AssetRecord {
  name: string;
  data: Uint8Array;
  targetPath: string;
  source: string;
}

export interface ConversionOutput {
  text: string;
  assets: AssetRecord[];
  warnings: string[];
}

export function bytesToBase64(data: Uint8Array): string {
  let binary = '';
  const chunk = 0x8000;
  for (let i = 0; i < data.length; i += chunk) {
    binary += String.fromCharCode(...data.subarray(i, i + chunk));
  }
  return btoa(binary);
}

export function base64ToBytes(value: string): Uint8Array {
  const binary = atob(value);
  const out = new Uint8Array(binary.length);
  for (let i = 0; i < binary.length; i++) out[i] = binary.charCodeAt(i);
  return out;
}

export function utf8ToBase64(value: string): string {
  return bytesToBase64(new TextEncoder().encode(value));
}

export function base64ToUtf8(value: string): string {
  return new TextDecoder().decode(base64ToBytes(value));
}

type StreamCtor = new (format: string) => {
  readable: ReadableStream<Uint8Array>;
  writable: WritableStream<Uint8Array>;
};

async function pipeStream(data: Uint8Array, ctor: StreamCtor, format: string): Promise<Uint8Array<ArrayBufferLike>> {
  const stream = new ctor(format);
  const writer = stream.writable.getWriter();
  void writer.write(Uint8Array.from(data)).then(() => writer.close());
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

function streamCtors(): { inflate: StreamCtor; deflate: StreamCtor } {
  const g = globalThis as unknown as { DecompressionStream?: StreamCtor; CompressionStream?: StreamCtor };
  if (!g.DecompressionStream || !g.CompressionStream) throw new Error('Compression streams are unavailable');
  return { inflate: g.DecompressionStream, deflate: g.CompressionStream };
}

export async function gzipToBase64(value: string): Promise<string> {
  return bytesToBase64(await pipeStream(new TextEncoder().encode(value), streamCtors().deflate, 'gzip'));
}

export async function unpackTable(payload: string): Promise<unknown> {
  let data: Uint8Array = new TextEncoder().encode(payload);
  for (let i = 0; i < 5; i++) {
    const text = new TextDecoder().decode(data);
    if (text.trimStart().startsWith('{') || text.trimStart().startsWith('[')) {
      return JSON.parse(text.replace(/^\uFEFF/, ''));
    }
    if (data[0] === 0x1f && data[1] === 0x8b) data = await pipeStream(data, streamCtors().inflate, 'gzip');
    else data = base64ToBytes(text.trim());
  }
  throw new Error('Unknown Effie table encoding');
}

export function escapeLabel(text: string): string {
  return text.replace(/([\\\[\]*_`<>])/g, '\\$1').replace(/\r?\n/g, ' ');
}

export function safeUrl(value: string): string {
  return encodeURI(value).replace(/[!'()*]/g, ch => '%' + ch.charCodeAt(0).toString(16).toUpperCase());
}

export function safeComponent(value: string): string {
  const cleaned = value.replace(/[\x00-\x1f<>:"/\\|?*#\[\]^]/g, '_').replace(/[ .]+$/, '') || '未命名';
  return /^(CON|PRN|AUX|NUL|COM[1-9]|LPT[1-9])(?:\..*)?$/i.test(cleaned) ? '_' + cleaned : cleaned;
}

export async function sha256Hex(data: Uint8Array): Promise<string> {
  const digest = await crypto.subtle.digest('SHA-256', data as BufferSource);
  return [...new Uint8Array(digest)].map(b => b.toString(16).padStart(2, '0')).join('');
}

export async function sha256Text(data: Uint8Array): Promise<string> {
  return sha256Hex(data);
}

export function basename(path: string): string {
  return path.replace(/\\/g, '/').split('/').pop() ?? path;
}

export function posixRelative(fromDir: string, target: string): string {
  const from = fromDir.split('/').filter(Boolean);
  const to = target.split('/').filter(Boolean);
  let common = 0;
  while (common < from.length && common < to.length && from[common] === to[common]) common++;
  const up = from.slice(common).map(() => '..');
  return [...up, ...to.slice(common)].join('/') || target;
}
