import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { readEffie } from '../../src/effie/container';
import { effieToMarkdown } from '../../src/effie/from-effie';
import { markdownToEffie } from '../../src/effie/to-effie';

if (typeof (globalThis as { window?: unknown }).window === 'undefined') {
  (globalThis as { window?: unknown }).window = globalThis;
}

const SAMPLES = join(process.cwd(), 'Effie资料');

test('converts bundled Effie samples to native Markdown', async () => {
  const doc = await readEffie(new Uint8Array(readFileSync(join(SAMPLES, 'Effie 上手指南.effie'))));
  const result = await effieToMarkdown(doc.sheets[0].content, doc.assets, {
    notePath: 'Effie导入/Effie 上手指南.md',
    attachmentDir: '_attachments'
  });
  assert.deepEqual(result.warnings, []);
  assert.ok(result.markdown.startsWith('# Effie 上手指南'));
  assert.ok(result.markdown.includes('顶部::主菜单::'.replace(/::主菜单::/, '==主菜单==')));
  assert.ok(result.markdown.includes('> [!note] 注释'));
  assert.ok(result.markdown.includes('〔评论：'));
  assert.ok(result.markdown.includes('| ') );
  assert.equal(result.markdown.includes('![tbl:'), false);
  assert.ok(result.markdown.includes('| 文件夹加锁 |'));
  const shortcuts = await readEffie(new Uint8Array(readFileSync(join(SAMPLES, 'Effie 快捷键速查表.effie'))));
  const tables = await effieToMarkdown(shortcuts.sheets[0].content, shortcuts.assets, {
    notePath: 'Effie导入/快捷键.md', attachmentDir: '_attachments'
  });
  assert.equal(tables.markdown.includes('![tbl:'), false);
  assert.equal((tables.markdown.match(/\| --- \|/g) ?? []).length >= 11, true);
});

test('plans deduplicated image assets and keeps relative Markdown links', async () => {
  const png = Uint8Array.from([137, 80, 78, 71, 13, 10, 26, 10]);
  const assets = new Map([['x.png', png], ['y.png', png]]);
  const result = await effieToMarkdown('![img:x.png?图[1].png?1x1?large]\n\n![img:y.png?示例.png?1x1?large]', assets, {
    notePath: 'Effie导入/归档/笔记.md',
    attachmentDir: '_attachments'
  });
  assert.deepEqual(result.warnings, []);
  assert.equal(result.assets.length, 2);
  assert.equal(result.assets[0].targetPath, result.assets[1].targetPath);
  assert.ok(result.markdown.includes('![图\\[1\\].png](../../_attachments/'));
  assert.equal(result.markdown.includes('?1x1?large'), false);
  const missing = await effieToMarkdown('![img:absent.png?示例.png?1x1?large]', new Map(), {
    notePath: '笔记.md', attachmentDir: '_attachments'
  });
  assert.equal(missing.markdown, '![img:absent.png?示例.png?1x1?large]\n');
  assert.equal(missing.warnings.length, 1);
});

test('converts Markdown back to Effie with packed images and round-trips', async () => {
  const png = Uint8Array.from([137, 80, 78, 71, 13, 10, 26, 10, 42]);
  const md = [
    '# 标题',
    '',
    '::标注:: 和 〔评论：意见〕',
    '',
    '> [!note] 注释',
    '> 第二行',
    '',
    '```js',
    'const a = 1;',
    '```',
    '',
    '| 名称 | 值 |',
    '|---|---|',
    '| **粗** | `代码` |',
    '',
    '![配图](pic.png)',
    '',
    '![[pic.png|300x200]]',
    '',
    '![外链](https://example.com/a.png)',
    '',
    '[官网](https://example.com)'
  ].join('\n');
  const back = await markdownToEffie(md, {
    resolveImage: src => src === 'pic.png' ? { name: 'pic.png', displayName: '配图.png', data: png } : null
  });
  assert.equal(back.assets.length, 1);
  assert.equal(back.assets[0].name, 'pic.png');
  assert.deepEqual([...back.assets[0].data], [...png]);
  assert.ok(back.content.includes('::标注::'));
  assert.ok(back.content.includes('++意见++'));
  assert.ok(back.content.includes('%% 注释\n%% 第二行'));
  assert.ok(back.content.includes('`` const a = 1;'));
  assert.ok(back.content.includes('![tbl:'));
  assert.ok(back.content.includes('![img:pic.png?配图.png]'));
  assert.ok(back.content.includes('![img:pic.png?配图.png?300x200]'));
  assert.ok(back.content.includes('![外链](https://example.com/a.png)'));
  assert.ok(back.content.includes('![lnk:'));
  assert.equal(back.warnings.length, 1);
  const assets = new Map(back.assets.map(asset => [asset.name, asset.data]));
  const roundTrip = await effieToMarkdown(back.content, assets, {
    notePath: '测试.md', attachmentDir: '_attachments'
  });
  assert.ok(roundTrip.markdown.includes('==标注=='));
  assert.ok(roundTrip.markdown.includes('〔评论：意见〕'));
  assert.ok(roundTrip.markdown.includes('| **粗** | `代码` |'));
  assert.ok(roundTrip.markdown.includes('![配图.png](_attachments/'));
  assert.ok(roundTrip.markdown.includes('[官网](https://example.com)'));
});

test('does not double-encode image URLs with spaces and keeps backticks in code', async () => {
  const png = Uint8Array.from([137, 80, 78, 71, 13, 10, 26, 10]);
  const assets = new Map([['my pic.png', png]]);
  const encoded = await effieToMarkdown('![img:my pic.png?图.png?1x1?large]', assets, {
    notePath: 'notes/测试.md', attachmentDir: '_attachments/my images',
    resolveImage: name => `_attachments/my%20images/${encodeURIComponent(name)}`
  });
  assert.equal(encoded.markdown, '![图.png](_attachments/my%20images/my%20pic.png)\n');
  const md = '```\nconst s = `hi`;\n```\n';
  const back = await markdownToEffie(md, { resolveImage: () => null });
  assert.equal(back.content, '`` const s = `hi`;\n');
  const round = await effieToMarkdown(back.content, new Map(), { notePath: '测试.md', attachmentDir: '_attachments' });
  assert.equal(round.markdown, md);
});

test('reuses archived media names and avoids collisions with new images', async () => {
  const oldBytes = Uint8Array.from([1, 2, 3]);
  const newBytes = Uint8Array.from([4, 5, 6]);
  const archived = new Map([['pic.png', oldBytes]]);
  const reused = await markdownToEffie('![图](media/pic.png)', {
    existingAssets: archived,
    resolveImage: src => src === 'media/pic.png'
      ? { name: 'pic.png', displayName: '图.png', data: oldBytes } : null
  });
  assert.equal(reused.assets.length, 0);
  assert.ok(reused.content.includes('![img:pic.png?图.png]'));
  const collision = await markdownToEffie('![新图](media/pic.png)', {
    existingAssets: archived,
    resolveImage: src => src === 'media/pic.png'
      ? { name: 'pic.png', displayName: '新图.png', data: newBytes } : null
  });
  assert.equal(collision.assets.length, 1);
  assert.equal(collision.assets[0].name, 'pic-2.png');
  assert.ok(collision.content.includes('![img:pic-2.png?新图.png]'));
});
