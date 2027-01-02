/** Cross-check helper: writes a synthetic .effie container for independent Python validation. */
import { writeFileSync } from 'node:fs';
import { writeEffie } from '../src/effie/container';
if (typeof (globalThis as { window?: unknown }).window === 'undefined') {
  (globalThis as { window?: unknown }).window = globalThis;
}

const target = process.argv[2];
if (!target) throw new Error('Usage: tsx tools/effie-probe.ts <output.effie>');
const large = '长文本段落：' + 'Effie 兼容测试内容。'.repeat(900);
const bytes = await writeEffie([
  { content: '# 标题\n\n::标注:: 与 ![img:pic.png?图片.png?120x80]', folder: '', folderName: '' },
  { content: large, folder: '2', folderName: '资料' }
], new Map([
  ['pic.png', Uint8Array.from([137, 80, 78, 71, 13, 10, 26, 10, 1, 2, 3, 4])],
  ['large.bin', Uint8Array.from({ length: 30000 }, (_, i) => i & 0xff)]
]));
writeFileSync(target, bytes);
console.log('written', target, bytes.length);
