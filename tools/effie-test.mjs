// Host-side verification for .effie view and two-way conversion with images.
import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import path from 'node:path';
import { setTimeout as sleep } from 'node:timers/promises';

export async function verifyEffieDocuments({ page, check, root, vault }) {
  const tsxCli = path.join(process.cwd(), 'node_modules', 'tsx', 'dist', 'cli.mjs');
  const guide = 'Effie 上手指南.effie';
  await page.evaluate(async name => {
    const file = app.vault.getAbstractFileByPath(name);
    await app.workspace.getLeaf(false).openFile(file);
  }, guide);
  await page.waitForSelector('.effie-document-view', { timeout: 10000 });
  await sleep(300);
  const view = await page.evaluate(() => ({
    title: document.querySelector('.effie-document-title')?.textContent ?? '',
    body: document.querySelector('.effie-document-body')?.textContent ?? '',
    button: document.querySelector('.effie-document-actions button')?.textContent ?? ''
  }));
  check('effie view opens and renders decoded Markdown', [
    view.title, view.body.includes('Effie 上手指南'), view.body.includes('文件夹加锁'), view.button.includes('Markdown')
  ], [guide.replace('.effie', ''), true, true, true]);

  await page.evaluate(async name => {
    const plugin = app.plugins.plugins['effie-compatible'];
    await plugin.effie.convertEffieToMarkdown(app.vault.getAbstractFileByPath(name));
  }, guide);
  await sleep(400);
  const converted = await page.evaluate(async () => {
    const file = app.vault.getAbstractFileByPath('Effie 上手指南.md');
    return file ? await app.vault.read(file) : null;
  });
  check('converting .effie writes native Markdown with decoded tables and comments', [
    converted?.includes('==主菜单=='), converted?.includes('> [!note] 注释'),
    converted?.includes('| 文件夹加锁 |'), converted?.includes('![tbl:')
  ], [true, true, true, false]);

  const probeName = 'Probe.effie';
  await page.evaluate(async name => {
    const plugin = app.plugins.plugins['effie-compatible'];
    await plugin.effie.convertEffieToMarkdown(app.vault.getAbstractFileByPath(name));
  }, probeName);
  await sleep(400);
  const imageConvert = await page.evaluate(async () => {
    const files = app.vault.getFiles().map(file => file.path);
    const md = await app.vault.read(app.vault.getAbstractFileByPath('Probe.md'));
    return { files, md };
  });
  const attachment = imageConvert.files.filter(file => file.startsWith('_attachments/effie/') && file.endsWith('.png'));
  check('images from .effie media are extracted into the attachment folder', attachment.length, 1);
  check('Markdown references the extracted image by relative path',
    imageConvert.md.includes('![图片.png](_attachments/effie/') && !imageConvert.md.includes('![img:'), true);
  check('multi-sheet .effie exports each sheet',
    imageConvert.files.includes('Probe~2.md') && imageConvert.md.includes('# 标题'), true);

  await page.evaluate(async () => {
    await app.vault.create('Export.md', [
      '# 导出', '', '![图标](rich-pic.png)', '', '| 名称 | 值 |', '|---|---|', '| **粗** | 1 |'
    ].join('\n'));
  });
  await page.evaluate(async () => {
    const plugin = app.plugins.plugins['effie-compatible'];
    await plugin.effie.convertMarkdownToEffie(app.vault.getAbstractFileByPath('Export.md'));
  });
  await sleep(400);
  const exported = path.join(vault, 'Export.effie');
  const summary = JSON.parse(execFileSync(process.execPath, [tsxCli, 'tools/effie-verify.ts', exported], { encoding: 'utf8' }));
  assert.deepEqual(summary, {
    sheets: 1, lengths: [summary.lengths[0]], hasImage: true, hasTable: true,
    assets: ['rich-pic.png'], warnings: []
  }, 'exported .effie contains packed image and encoded table');
  check('Markdown exports to a valid .effie with packed image and table', summary.hasImage && summary.hasTable && summary.assets[0] === 'rich-pic.png', true);
  void root;
}
