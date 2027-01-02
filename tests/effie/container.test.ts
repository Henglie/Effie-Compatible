import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { readEffie, writeEffie, EFFIE_PASSWORD } from '../../src/effie/container';

// Node test runner has no `window`; the plugin runs in Obsidian's window context.
if (typeof (globalThis as { window?: unknown }).window === 'undefined') {
  (globalThis as { window?: unknown }).window = globalThis;
}

const SAMPLES = join(process.cwd(), 'Effie资料');
const NAMES = [
  'Effie 上手指南.effie',
  'Effie 快捷键速查表.effie',
  '欢迎使用 Effie.effie',
  '调整文稿样式.effie',
  '隐私与反馈.effie'
];

test('reads all bundled Effie samples and preserves their sheet content', async () => {
  const lengths: Record<string, number> = {};
  for (const name of NAMES) {
    const doc = await readEffie(new Uint8Array(readFileSync(join(SAMPLES, name))));
    assert.equal(doc.sheets.length, 1, name);
    assert.ok(doc.sheets[0].content.length > 100, name);
    assert.equal(doc.assets.size, 0, name);
    lengths[name] = doc.sheets[0].content.length;
  }
  assert.deepEqual(lengths, {
    'Effie 上手指南.effie': 2786,
    'Effie 快捷键速查表.effie': 10227,
    '欢迎使用 Effie.effie': 2336,
    '调整文稿样式.effie': 616,
    '隐私与反馈.effie': 310
  });
  const guide = await readEffie(new Uint8Array(readFileSync(join(SAMPLES, NAMES[0]))));
  assert.ok(guide.sheets[0].content.startsWith('# Effie 上手指南'));
  assert.ok(guide.sheets[0].content.includes('![tbl:'));
  assert.equal(guide.sheets[0].folderName, 'Effie 介绍');
  assert.equal(guide.sheets[0].guid, '17007251-7dbe-4cc2-a60d-74e31b561c02');
});

test('writes an NC/ZIP container that round-trips sheets and media', async () => {
  const large = '长文本段落：' + 'Effie 兼容测试内容。'.repeat(900);
  const sheets = [
    { content: '# 标题\n\n::标注:: 与 ![img:pic.png?图片.png?120x80]', folder: '', folderName: '' },
    { content: large, folder: '2', folderName: '资料' }
  ];
  const assets = new Map<string, Uint8Array>([
    ['pic.png', Uint8Array.from([137, 80, 78, 71, 13, 10, 26, 10, 1, 2, 3, 4])],
    ['large.bin', Uint8Array.from({ length: 30000 }, (_, i) => i & 0xff)]
  ]);
  const bytes = await writeEffie(sheets, assets);
  assert.equal(bytes[0], 0x4e);
  assert.equal(bytes[1], 0x43);
  assert.equal(bytes[2], 0x03);
  assert.equal(bytes[3], 0x04);
  const back = await readEffie(bytes);
  assert.deepEqual(back.warnings, []);
  assert.equal(back.sheets.length, 2);
  assert.equal(back.sheets[0].content, sheets[0].content);
  assert.equal(back.sheets[1].content, sheets[1].content);
  assert.equal(back.sheets[1].folderName, '资料');
  assert.deepEqual([...back.assets.keys()].sort(), ['large.bin', 'pic.png']);
  assert.deepEqual([...back.assets.get('pic.png')!], [...assets.get('pic.png')!]);
  assert.deepEqual([...back.assets.get('large.bin')!], [...assets.get('large.bin')!]);
  assert.equal(EFFIE_PASSWORD.length, 32);
});
