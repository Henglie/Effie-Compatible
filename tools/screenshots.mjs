// Captures the documentation screenshots against a new temporary vault and a separate Obsidian user-data directory.
// Usage: node tools/screenshots.mjs <Obsidian executable> <Playwright module> <existing temp parent> [output directory]
import assert from 'node:assert/strict';
import { spawn, execFileSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import { copyFile, mkdir, mkdtemp, readFile, writeFile } from 'node:fs/promises';
import { createRequire } from 'node:module';
import path from 'node:path';
import { setTimeout as sleep } from 'node:timers/promises';

const [executable, playwrightPath, tempParent, outputArg] = process.argv.slice(2);
if (!executable || !playwrightPath || !tempParent) throw new Error('Usage: node tools/screenshots.mjs <Obsidian executable> <Playwright module> <existing temp parent> [output directory]');
const require = createRequire(import.meta.url);
const { chromium } = require(playwrightPath);
const outputDir = path.resolve(outputArg ?? path.join('docs', 'screenshots'));
const root = await mkdtemp(path.join(tempParent, 'effie-shots-'));
const vault = path.join(root, 'Effie 兼容演示');
const profile = path.join(root, 'profile');
const plugins = path.join(vault, '.obsidian', 'plugins', 'effie-compatible');
await mkdir(plugins, { recursive: true });
await mkdir(profile, { recursive: true });
await mkdir(outputDir, { recursive: true });
for (const file of ['main.js', 'manifest.json', 'styles.css']) await copyFile(file, path.join(plugins, file));
await writeFile(path.join(plugins, 'data.json'), JSON.stringify({ language: 'zh' }));
await writeFile(path.join(vault, '.obsidian', 'community-plugins.json'), '["effie-compatible"]');
await writeFile(path.join(vault, '.obsidian', 'app.json'), JSON.stringify({ livePreview: true, readableLineLength: true, showInlineTitle: false }));
await writeFile(path.join(vault, '.obsidian', 'appearance.json'), JSON.stringify({ theme: 'moonstone', baseFontSize: 16 }));

const NOTE_MAIN = `# 写作语法演示

把重点写进双冒号里，例如 ==写作时双手不离开键盘==，松开后就是高亮。

在句子后面补一句 ++这句是给未来的自己的提醒++，它不会打断阅读。

> [!note] 注释
> 写到这里时查过资料，出处待补。

## 列表与代码

- 支持 **粗体**、*斜体*、~~删除线~~ 和 \`行内代码\`
- 行首输入两个反引号加空格，就能插入代码块

\`\`\`js
for (const line of draft.split('\\n')) {
  console.log(line.trim());
}
\`\`\`
`;
const NOTE_COMMENT = `# 编辑评论

把光标放进 ++正在编辑的评论++ 里，两个加号会重新出现，可以直接改字。

光标移开后，++这条评论++ 又会显示成评论样式。
`;
const NOTE_SLASH = `# 快捷标记

在行首输入 / 调出标记面板：
`;
const NOTE_EN = `# Writing with Effie syntax

Put a phrase between double colons and it becomes ==a native highlight== once you close the marker.

A ++quiet note for later++ can sit inside a sentence without breaking the flow.

> [!note] Note
> Two backticks and a space at the start of a line insert a fenced code block.

- **Bold**, *italic*, ~~strikethrough~~ and \`inline code\` stay native Markdown
`;
const NOTE_VISIBLE = `# 保留符号的样式编辑

**粗体保留星号**，_斜体保留下划线_，~~删除线保留波浪号~~。

==标注有高亮==，++评论也保留加号++。

光标在这些文字之间移动，符号始终可见。

- 配色、保留符号、打字机模式分别开关
- 文稿仍然保存为原生 Markdown

\`**代码中的符号保持原样**\`
`;
const NOTE_MIXED = `# 行内保留符号，结构正常显示

**粗体保留星号**，_斜体保留下划线_，==标注有高亮==。

---

- 普通列表项目
- 支持嵌套层级
  - 子列表项目

- [ ] 未完成任务
- [x] 已完成任务

++评论保留加号++，任务框可以直接点击。
`;
for (const [name, text] of [['写作语法演示.md', NOTE_MAIN], ['评论编辑演示.md', NOTE_COMMENT], ['快捷标记.md', NOTE_SLASH], ['Syntax demo.md', NOTE_EN], ['保留符号写作.md', NOTE_VISIBLE], ['混合编辑.md', NOTE_MIXED]]) {
  await writeFile(path.join(vault, name), text);
}
await writeFile(path.join(profile, 'obsidian.json'), JSON.stringify({ vaults: { effiedemo: { path: vault, ts: Date.now(), open: true } } }));

const child = spawn(executable, [`--user-data-dir=${profile}`, '--remote-debugging-port=0'], { stdio: 'ignore' });
let browser;
const shots = [];
const checks = [];
const errors = [];
const check = (name, actual, expected) => { assert.deepEqual(actual, expected, name); checks.push(name); };
const pngSize = buffer => ({ width: buffer.readUInt32BE(16), height: buffer.readUInt32BE(20) });

try {
  let port;
  for (let i = 0; i < 80; i++) {
    try { port = (await readFile(path.join(profile, 'DevToolsActivePort'), 'utf8')).split('\n')[0]; break; }
    catch { await sleep(250); }
  }
  if (!port) throw new Error(`No debugging endpoint. Temporary profile: ${root}`);
  browser = await chromium.connectOverCDP(`http://127.0.0.1:${port}`);
  const context = browser.contexts()[0];
  const page = context.pages().find(candidate => candidate.url().startsWith('app://obsidian.md'));
  if (!page) throw new Error('Main Obsidian page not found');
  page.on('pageerror', error => errors.push(String(error)));
  page.on('console', message => { if (message.type() === 'error') errors.push(message.text()); });
  await page.bringToFront();
  await page.waitForFunction(() => window.app?.plugins?.plugins && app.workspace?.layoutReady, undefined, { timeout: 30000 });
  const trust = page.getByRole('button', { name: /信任仓库作者并启用插件|Trust author and enable plugins/i });
  if (await trust.count()) await trust.click();
  await sleep(600);
  await page.evaluate(async () => {
    await app.plugins.setEnable(true);
    await app.plugins.loadManifests();
    if (!app.plugins.plugins['effie-compatible']) await app.plugins.enablePlugin('effie-compatible');
  });
  await page.waitForFunction(() => !!app.plugins.plugins['effie-compatible'], undefined, { timeout: 15000 });

  const content = () => page.locator('.workspace-leaf.mod-active .cm-content[contenteditable="true"]').first();
  const openNote = async name => {
    await page.evaluate(async name => { await app.workspace.getLeaf(false).openFile(app.vault.getAbstractFileByPath(name)); }, name);
    await page.waitForFunction(n => app.workspace.getActiveFile()?.name === n, name);
    await page.waitForSelector('.workspace-leaf.mod-active .cm-editor');
    await sleep(450);
  };
  const editorState = selector => page.evaluate(selector => {
    const element = document.querySelector(selector);
    return element ? element.textContent ?? '' : null;
  }, selector);
  const saveShot = async (fileName, buffer) => {
    const file = path.join(outputDir, fileName);
    await writeFile(file, buffer);
    const size = pngSize(buffer);
    shots.push({ file: fileName, width: size.width, height: size.height, bytes: buffer.length, sha256: createHash('sha256').update(buffer).digest('hex') });
    console.log(`captured ${fileName} ${size.width}x${size.height}`);
  };
  // Popovers, the settings modal and standalone modals can live in a separate Obsidian popout document on newer hosts.
  const pageWith = async (predicate, label, attempts = 30) => {
    for (let i = 0; i < attempts; i++) {
      for (const candidate of context.pages()) {
        try { if (await candidate.evaluate(predicate)) return candidate; } catch { /* page is navigating or closing */ }
      }
      await sleep(150);
    }
    throw new Error(`No page matched ${label}`);
  };
  const pngDataUrl = async (target, base64, overlayBase64, offsetX, offsetY) => target.evaluate(async ({ base, overlay, ox, oy }) => {
    const blobFrom = value => {
      const binary = atob(value);
      const bytes = new Uint8Array(binary.length);
      for (let i = 0; i < binary.length; i++) bytes[i] = binary.charCodeAt(i);
      return new Blob([bytes], { type: 'image/png' });
    };
    const [bottom, top] = await Promise.all([createImageBitmap(blobFrom(base)), createImageBitmap(blobFrom(overlay))]);
    const canvas = document.createElement('canvas');
    canvas.width = bottom.width;
    canvas.height = bottom.height;
    const graphics = canvas.getContext('2d');
    graphics.drawImage(bottom, 0, 0);
    graphics.drawImage(top, ox, oy);
    return canvas.toDataURL('image/png');
  }, { base: base64, overlay: overlayBase64, ox: offsetX, oy: offsetY });

  // 01 — Live Preview: native highlight, rendered comment pill, note callout and fenced code block.
  await openNote('写作语法演示.md');
  await page.waitForFunction(() => {
    const root = document.querySelector('.workspace-leaf.mod-active');
    return root?.querySelector('.cm-highlight')?.textContent.includes('写作时双手不离开键盘')
      && root.querySelector('.effie-comment')?.textContent.includes('这句是给未来的自己的提醒')
      && root.querySelector('.cm-callout .callout-title-inner')?.textContent.trim() === '注释'
      && root.querySelector('.cm-embed-block pre code, .HyperMD-codeblock') !== null;
  }, undefined, { timeout: 15000 });
  await content().focus();
  await page.keyboard.press('Control+End');
  await sleep(450);
  await saveShot('01-live-preview.png', await page.screenshot());

  // 02 — Editing a comment reveals its plus markers; the other comment on screen keeps its rendered style.
  await openNote('评论编辑演示.md');
  await page.waitForFunction(() => !!document.querySelector('.workspace-leaf.mod-active .effie-comment'));
  await page.evaluate(() => {
    const editor = app.workspace.activeLeaf.view.editor;
    const offset = editor.getValue().indexOf('正在编辑') + 1;
    editor.setCursor(editor.offsetToPos(offset));
    editor.focus();
  });
  await sleep(500);
  check('editing comment reveals its markers', await page.evaluate(() => document.querySelector('.workspace-leaf.mod-active .cm-content').innerText.includes('++正在编辑的评论++')), true);
  check('neighbouring comment stays rendered', await page.evaluate(() => !document.querySelector('.workspace-leaf.mod-active .cm-content').innerText.includes('++这条评论++')), true);
  await saveShot('02-comment-editing.png', await page.screenshot());

  // 03 — Slash menu: the editor is captured from the main window, the popover from its transparent popout document.
  await openNote('快捷标记.md');
  await content().focus();
  await page.keyboard.press('Control+End');
  await page.keyboard.press('Enter');
  await page.keyboard.type('/');
  const suggestPage = await pageWith(() => {
    const container = document.querySelector('.suggestion-container');
    return !!container && container.querySelectorAll('.suggestion-item').length > 3 && container.getBoundingClientRect().height > 0;
  }, 'slash suggestions');
  await sleep(350);
  const slashItems = await suggestPage.evaluate(() => [...document.querySelectorAll('.suggestion-container .suggestion-item')].map(item => item.textContent));
  check('slash menu lists formatting actions with key hints', slashItems.length >= 20 && slashItems.some(text => text.includes('粗体') && text.includes('Ctrl/Cmd-b')), true);
  const mainShot = await page.screenshot();
  await suggestPage.evaluate(() => {
    const style = document.createElement('style');
    style.id = 'effie-shot-popover-only';
    style.textContent = 'html,body{background:transparent!important} body>*:not(.suggestion-container){display:none!important}';
    document.head.appendChild(style);
  });
  await sleep(150);
  const popupShot = await suggestPage.screenshot({ omitBackground: true });
  await suggestPage.evaluate(() => document.getElementById('effie-shot-popover-only')?.remove());
  const mainSize = pngSize(mainShot);
  const popupSize = pngSize(popupShot);
  // Obsidian centers the popout document over the main window; the suggestion stays at its in-editor coordinates.
  const composed = await pngDataUrl(page, mainShot.toString('base64'), popupShot.toString('base64'), Math.round((mainSize.width - popupSize.width) / 2), Math.round((mainSize.height - popupSize.height) / 2));
  await saveShot('03-slash-menu.png', Buffer.from(composed.split(',')[1], 'base64'));
  await page.keyboard.press('Escape');
  await sleep(350);

  // 04 — Reading view: native mark, styled comment without markers, callout and code block.
  await openNote('写作语法演示.md');
  await page.evaluate(async () => { await app.workspace.activeLeaf.view.setState({ mode: 'preview' }, { history: false }); });
  await page.waitForSelector('.markdown-preview-view .effie-comment');
  await page.waitForFunction(() => {
    const view = document.querySelector('.markdown-preview-view');
    return view?.querySelector('mark')?.textContent.includes('写作时双手不离开键盘')
      && view.querySelector('.effie-comment')?.textContent === '这句是给未来的自己的提醒'
      && view.querySelector('.callout-title-inner')?.textContent.trim() === '注释'
      && view.querySelector('pre code')?.textContent.includes('draft.split');
  }, undefined, { timeout: 15000 });
  await page.evaluate(() => { document.querySelector('.markdown-preview-view').scrollTop = 0; });
  await sleep(350);
  await saveShot('04-reading-view.png', await page.screenshot());
  await page.evaluate(async () => { await app.workspace.activeLeaf.view.setState({ mode: 'source' }, { history: false }); });
  await page.waitForSelector('.workspace-leaf.mod-active .cm-editor');

  // 05 & 06 — Settings in its native popout document.
  await page.evaluate(async () => { await app.setting.open(); await app.setting.openTabById('effie-compatible'); });
  const settingsPage = await pageWith(() => {
    const modal = document.querySelector('.modal.mod-settings');
    if (!modal) return false;
    const rect = modal.getBoundingClientRect();
    const style = getComputedStyle(modal);
    return rect.height > 200 && style.display !== 'none' && style.visibility !== 'hidden' && modal.textContent.includes('Effie 快捷键预设');
  }, 'settings modal');
  await sleep(450);
  const settingsState = await settingsPage.evaluate(() => {
    const scroller = document.querySelector('.vertical-tab-content');
    const items = [...document.querySelectorAll('.vertical-tab-content .setting-item')];
    const rowFor = name => items.find(row => row.querySelector('.setting-item-name')?.textContent.trim() === name);
    const presetRow = rowFor('Effie 快捷键预设');
    const keyRows = items.filter(row => row.querySelector('.checkbox-container') && /Ctrl|Cmd|Shift|Alt|F5/.test(row.querySelector('.setting-item-description')?.textContent ?? ''));
    const toggles = Object.fromEntries(['标注转高亮', '注释转提示框', 'Effie 代码块', '转换粘贴内容', '渲染 Effie 评论', '斜杠标记面板', '打字机模式'].map(name => [name, rowFor(name)?.querySelector('.checkbox-container')?.classList.contains('is-enabled')]));
    return {
      scrollTop: scroller.scrollTop,
      toggles,
      presetEnabled: presetRow?.querySelector('.checkbox-container')?.classList.contains('is-enabled'),
      headingTop: (() => {
        const heading = [...document.querySelectorAll('.vertical-tab-content .setting-item-heading .setting-item-name')].find(node => node.textContent.trim() === 'Effie 快捷键预设');
        return heading ? heading.getBoundingClientRect().top - scroller.getBoundingClientRect().top + scroller.scrollTop : -1;
      })(),
      conversionTop: (() => {
        const heading = [...document.querySelectorAll('.vertical-tab-content .setting-item-heading .setting-item-name')].find(node => node.textContent.trim() === '输入转换');
        return heading ? heading.getBoundingClientRect().top - scroller.getBoundingClientRect().top + scroller.scrollTop : -1;
      })(),
      keyRowCount: keyRows.length,
      enabledKeyRows: keyRows.filter(row => row.querySelector('.checkbox-container').classList.contains('is-enabled')).length,
      buttons: [...document.querySelectorAll('.vertical-tab-content button')].map(button => button.textContent.trim()).filter(text => /全部|帮助|说明/.test(text)),
      hasGuideButton: [...document.querySelectorAll('.vertical-tab-content button')].some(button => button.textContent.includes('语法与快捷键说明'))
    };
  });
  check('settings defaults: conversion on, paste conversion off, shortcut preset on', settingsState.toggles, { '标注转高亮': true, '注释转提示框': true, 'Effie 代码块': true, '转换粘贴内容': false, '渲染 Effie 评论': true, '斜杠标记面板': true, '打字机模式': false });
  check('shortcut preset lists 29 enabled key bindings by default', [settingsState.presetEnabled, settingsState.keyRowCount, settingsState.enabledKeyRows], [true, 29, 29]);
  check('settings provide enable-all, disable-all and guide buttons', settingsState.buttons.includes('全部启用') && settingsState.buttons.includes('全部关闭') && settingsState.hasGuideButton, true);
  await settingsPage.evaluate(top => { document.querySelector('.vertical-tab-content').scrollTop = Math.max(0, top - 18); }, settingsState.conversionTop);
  await sleep(300);
  await saveShot('05-settings-conversion.png', await settingsPage.screenshot());
  await settingsPage.evaluate(headingTop => {
    const scroller = document.querySelector('.vertical-tab-content');
    scroller.scrollTop = Math.max(0, headingTop - 18);
  }, settingsState.headingTop);
  await sleep(350);
  await saveShot('06-settings-shortcuts.png', await settingsPage.screenshot());
  await page.evaluate(async () => { app.setting.close(); });
  await sleep(450);

  // 07 — Built-in help modal.
  await page.evaluate(() => app.plugins.plugins['effie-compatible'].showHelp());
  const helpPage = await pageWith(() => {
    const help = document.querySelector('.modal-container .effie-help');
    return !!help && help.getBoundingClientRect().height > 0 && help.closest('.modal-container').textContent.includes('语法与快捷键说明');
  }, 'help modal');
  await sleep(400);
  check('help modal explains syntax and private markers', await helpPage.evaluate(() => document.querySelector('.modal-container .effie-help').textContent.includes('::标注:: → ==标注==')), true);
  await saveShot('07-help-modal.png', await helpPage.screenshot());
  await page.evaluate(() => { const help = document.querySelector('.modal-container .effie-help'); help?.parentElement?.querySelector('button')?.click(); });
  await sleep(350);

  // 08 — English note in Live Preview after switching the plugin language to English.
  await page.evaluate(async () => {
    const plugin = app.plugins.plugins['effie-compatible'];
    plugin.settings.language = 'en';
    await plugin.saveSettings();
  });
  await openNote('Syntax demo.md');
  await page.waitForFunction(() => {
    const root = document.querySelector('.workspace-leaf.mod-active');
    return root?.querySelector('.cm-highlight')?.textContent.includes('a native highlight')
      && root.querySelector('.effie-comment')?.textContent.includes('quiet note for later')
      && root.querySelector('.cm-callout .callout-title-inner')?.textContent.trim() === 'Note';
  }, undefined, { timeout: 15000 });
  check('English UI labels follow the language setting', await page.evaluate(() => app.commands.commands['effie-compatible:highlight'].name.includes('Highlight')), true);
  await content().focus();
  await page.keyboard.press('Control+End');
  await sleep(450);
  await saveShot('08-syntax-english.png', await page.screenshot());

  await page.evaluate(async () => {
    const plugin = app.plugins.plugins['effie-compatible'];
    plugin.settings.language = 'zh';
    await plugin.saveSettings();
  });
  await openNote('保留符号写作.md');
  await page.evaluate(async () => { await app.setting.open(); await app.setting.openTabById('effie-compatible'); });
  const writingPage = await pageWith(() => !!document.querySelector('.modal.mod-settings')?.textContent.includes('写作外观'), 'writing appearance settings');
  await writingPage.evaluate(() => { document.querySelector('.vertical-tab-content').scrollTop = 0; });
  const row = label => writingPage.locator('.vertical-tab-content .setting-item').filter({ has: writingPage.getByText(label, { exact: true }) });
  await row('保留 Markdown 符号的样式编辑').locator('.checkbox-container').click();
  await row('文稿配色').locator('select:not([aria-hidden="true"])').selectOption('light');
  await page.waitForFunction(() => {
    const plugin = app.plugins.plugins['effie-compatible'];
    return plugin.settings.visibleSyntax && plugin.settings.colorTheme === 'light' && app.workspace.activeLeaf.view.getState().source === true;
  });
  check('native writing controls enable visible syntax and palette', await page.evaluate(() => ({
    enabled: app.plugins.plugins['effie-compatible'].settings.visibleSyntax,
    palette: app.plugins.plugins['effie-compatible'].settings.colorTheme,
    source: app.workspace.activeLeaf.view.getState().source
  })), { enabled: true, palette: 'light', source: true });
  await sleep(350);
  await saveShot('11-settings-writing.png', await writingPage.screenshot());
  await page.evaluate(() => app.setting.close());
  await content().focus();
  await page.keyboard.press('Control+End');
  await sleep(350);
  check('visible syntax screenshot preserves the complete source', await page.evaluate(() => app.workspace.activeLeaf.view.editor.getValue()), NOTE_VISIBLE);
  await saveShot('09-visible-markdown-light.png', await page.screenshot());
  await page.evaluate(async () => { await app.setting.open(); await app.setting.openTabById('effie-compatible'); });
  const darkPage = await pageWith(() => !!document.querySelector('.modal.mod-settings')?.textContent.includes('写作外观'), 'writing palette selector');
  await darkPage.locator('.vertical-tab-content .setting-item').filter({ has: darkPage.getByText('文稿配色', { exact: true }) }).locator('select:not([aria-hidden="true"])').selectOption('dark');
  await page.waitForFunction(() => app.plugins.plugins['effie-compatible'].settings.colorTheme === 'dark');
  await page.evaluate(() => app.setting.close());
  await sleep(350);
  await saveShot('10-visible-markdown-dark.png', await page.screenshot());

  await openNote('混合编辑.md');
  await page.evaluate(async () => {
    const plugin = app.plugins.plugins['effie-compatible'];
    plugin.settings.colorTheme = 'ayu-dark';
    await plugin.saveSettings();
    const editor = app.workspace.activeLeaf.view.editor;
    editor.setCursor(editor.offsetToPos(editor.getValue().length));
    editor.focus();
  });
  await sleep(300);
  check('mixed Markdown screenshot shows rules, nested bullets and clickable tasks', await page.evaluate(() => {
    const content = app.workspace.activeLeaf.view.editor.cm.contentDOM;
    return [content.querySelectorAll('hr.effie-rule').length, content.querySelectorAll('.effie-list-bullet').length, content.querySelectorAll('input.effie-task-checkbox').length];
  }), [1, 3, 2]);
  check('mixed Markdown screenshot preserves the original source', await page.evaluate(() => app.workspace.activeLeaf.view.editor.getValue()), NOTE_MIXED);
  await saveShot('12-mixed-markdown.png', await page.screenshot());
  await page.locator('.workspace-leaf.mod-active input.effie-task-checkbox').first().click();
  check('mixed screenshot task can actually update Markdown', await page.evaluate(() => app.workspace.activeLeaf.view.editor.getValue().includes('- [x] 未完成任务')), true);

  check('no page errors during capture', errors, []);
  const metadata = await page.evaluate(() => ({ userAgent: navigator.userAgent, language: app.plugins.plugins['effie-compatible'].settings.language }));
  const sourceSha = createHash('sha256').update(await readFile('main.js')).digest('hex');
  const stylesSha = createHash('sha256').update(await readFile('styles.css')).digest('hex');
  const report = { root, outputDir, metadata, sourceSha256: sourceSha, stylesSha256: stylesSha, checks, shots, errors };
  await writeFile(path.join(root, 'report.json'), JSON.stringify(report, null, 2));
  console.log(JSON.stringify({ ok: true, root, outputDir, checks: checks.length, shots }, null, 2));
} finally {
  await browser?.close();
  if (child.pid) {
    try { execFileSync('taskkill', ['/PID', String(child.pid), '/T', '/F'], { stdio: 'ignore' }); } catch { /* already exited */ }
  }
}
