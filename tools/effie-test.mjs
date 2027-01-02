// Host-side verification for the editable .effie view and two-way conversion with images.
import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import path from 'node:path';
import { setTimeout as sleep } from 'node:timers/promises';

export async function verifyEffieDocuments({ page, check, root, vault }) {
  const tsxCli = path.join(process.cwd(), 'node_modules', 'tsx', 'dist', 'cli.mjs');
  const inspectEffie = file => JSON.parse(execFileSync(
    process.execPath, [tsxCli, 'tools/effie-verify.ts', file, '--text'], { encoding: 'utf8' }
  ));
  const openEffie = async name => {
    await page.evaluate(async name => {
      await app.workspace.getLeaf(false).openFile(app.vault.getAbstractFileByPath(name));
    }, name);
    await page.waitForSelector('.effie-document-view .effie-document-editor .cm-editor', { timeout: 10000 });
    await sleep(500);
  };
  const viewInfo = () => page.evaluate(() => {
    const leafView = app.workspace.activeLeaf.view;
    return {
      title: document.querySelector('.effie-document-title')?.textContent ?? '',
      text: leafView.editor?.getText?.() ?? '',
      saveButton: document.querySelector('.effie-save-button')?.textContent ?? '',
      convertButton: document.querySelector('.effie-convert-button')?.textContent ?? '',
      status: document.querySelector('.effie-document-status')?.textContent ?? ''
    };
  });

  const guide = 'Effie 上手指南.effie';
  await openEffie(guide);
  const view = await viewInfo();
  check('effie view opens as an editable Markdown editor', [
    view.title, view.text.includes('Effie 上手指南'), view.text.includes('| 文件夹加锁 |'),
    view.status, /Save/i.test(view.saveButton), /Markdown/i.test(view.convertButton)
  ], [guide.replace('.effie', ''), true, true, 'Saved', true, true]);

  await page.evaluate(async name => {
    const plugin = app.plugins.plugins['effie-compatible'];
    await plugin.effie.convertEffieToMarkdown(app.vault.getAbstractFileByPath(name));
  }, guide);
  await sleep(500);
  const converted = await page.evaluate(async () => {
    const file = app.vault.getAbstractFileByPath('Effie 上手指南.md');
    return file ? await app.vault.read(file) : null;
  });
  check('converting .effie writes native Markdown with decoded tables and comments', [
    converted?.includes('==主菜单=='), converted?.includes('> [!note] 注释'),
    converted?.includes('| 文件夹加锁 |'), converted?.includes('![tbl:')
  ], [true, true, true, false]);

  // Open the probe .effie: editable sheet with inline media preview.
  const probeFile = path.join(vault, 'Probe.effie');
  await openEffie('Probe.effie');
  const probeView = await page.evaluate(() => ({
    text: app.workspace.activeLeaf.view.editor?.getText?.() ?? '',
    images: [...document.querySelectorAll('.effie-editor-image img')].map(img => ({ src: img.getAttribute('src') ?? '', width: img.naturalWidth }))
  }));
  check('effie editor shows Markdown with media paths and rendered previews', [
    probeView.text.includes('# 标题'), probeView.text.includes('](media/pic.png)'),
    probeView.images.length, probeView.images[0]?.src.startsWith('blob:'), probeView.images[0]?.width
  ], [true, true, 1, true, 1]);

  // Typing triggers auto-save back into the container while keeping the second sheet and media.
  await page.locator('.effie-document-editor .cm-content').click();
  await page.keyboard.press('Control+End');
  await page.keyboard.type('\n\n编辑新增段落');
  await sleep(250);
  check('editing an .effie sheet marks it unsaved', await page.locator('.effie-document-status').textContent(), 'Unsaved');
  await sleep(1500);
  check('auto-save reports saved state', await page.locator('.effie-document-status').textContent(), 'Saved');
  const autoSaved = inspectEffie(probeFile);
  check('auto-save writes edits back to the .effie and preserves other sheets and media', [
    autoSaved.sheets, autoSaved.assets.includes('pic.png'), autoSaved.texts[0].includes('编辑新增段落'),
    autoSaved.texts.some(text => text.includes('![img:pic.png?图片.png')), autoSaved.texts[1].length > 1000
  ], [2, true, true, true, true]);

  // Ctrl+S saves immediately.
  await page.locator('.effie-document-editor .cm-content').click();
  await page.keyboard.press('Control+End');
  await page.keyboard.type('\n快捷保存');
  await page.keyboard.press('Control+s');
  await sleep(500);
  const hotkeySaved = inspectEffie(probeFile);
  check('Ctrl+S saves the .effie immediately', [hotkeySaved.texts[0].includes('快捷保存'), hotkeySaved.sheets], [true, 2]);

  // The view's convert button exports the edited state and extracts media images.
  await page.locator('.effie-convert-button').click();
  await sleep(900);
  const imageConvert = await page.evaluate(async () => {
    const files = app.vault.getFiles().map(file => file.path);
    const mdFile = app.vault.getAbstractFileByPath('Probe.md');
    return { files, md: mdFile ? await app.vault.read(mdFile) : '' };
  });
  const attachment = imageConvert.files.filter(file => file.startsWith('_attachments/effie/') && file.endsWith('.png'));
  check('images from .effie media are extracted into the attachment folder', attachment.length, 1);
  check('Markdown references the extracted image by relative path',
    imageConvert.md.includes('![图片.png](_attachments/effie/') && !imageConvert.md.includes('![img:'), true);
  check('conversion from the view includes the saved edits',
    imageConvert.md.includes('编辑新增段落') && imageConvert.md.includes('快捷保存'), true);
  check('multi-sheet .effie exports each sheet',
    imageConvert.files.includes('Probe~2.md') && imageConvert.md.includes('# 标题'), true);

  // Markdown -> .effie export packs vault images and keeps tables; the result opens editable too.
  await page.evaluate(async () => {
    await app.vault.create('Export.md', [
      '# 导出', '', '![图标](rich-pic.png)', '', '| 名称 | 值 |', '|---|---|', '| **粗** | 1 |'
    ].join('\n'));
  });
  await page.evaluate(async () => {
    const plugin = app.plugins.plugins['effie-compatible'];
    await plugin.effie.convertMarkdownToEffie(app.vault.getAbstractFileByPath('Export.md'));
  });
  await sleep(500);
  const exported = path.join(vault, 'Export.effie');
  const summary = inspectEffie(exported);
  const { texts: _texts, ...summaryKeys } = summary;
  assert.deepEqual(summaryKeys, {
    sheets: 1, lengths: [summary.lengths[0]], hasImage: true, hasTable: true,
    assets: ['rich-pic.png'], warnings: []
  }, 'exported .effie contains packed image and encoded table');
  check('Markdown exports to a valid .effie with packed image and table', summary.hasImage && summary.hasTable && summary.assets[0] === 'rich-pic.png', true);

  await openEffie('Export.effie');
  const exportView = await page.evaluate(() => ({
    text: app.workspace.activeLeaf.view.editor?.getText?.() ?? '',
    images: document.querySelectorAll('.effie-editor-image img').length
  }));
  check('exported .effie reopens as editable Markdown with table and image preview', [
    exportView.text.includes('| 名称 | 值 |'), exportView.text.includes('](media/rich-pic.png)'), exportView.images
  ], [true, true, 1]);

  // Back to a Markdown note for the remaining host checks.
  await page.evaluate(async () => {
    await app.workspace.getLeaf(false).openFile(app.vault.getAbstractFileByPath('Test.md'));
  });
  await sleep(300);
  void root;
}
