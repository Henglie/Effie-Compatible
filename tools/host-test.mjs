// Runs only against a new temporary vault and a separate Obsidian user-data directory.
import assert from 'node:assert/strict';
import { spawn, execFileSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import { copyFile, mkdir, mkdtemp, readFile, writeFile } from 'node:fs/promises';
import { createRequire } from 'node:module';
import path from 'node:path';
import { setTimeout as sleep } from 'node:timers/promises';
import { benchmarkWriting, verifyWriting } from './writing-test.mjs';
import { verifyBlocks } from './block-test.mjs';
import { verifyRich, verifyMathAndTables } from './rich-test.mjs';
import { verifyEffieDocuments } from './effie-test.mjs';

const [executable, playwrightPath, tempParent] = process.argv.slice(2);
if (!executable || !playwrightPath || !tempParent) throw new Error('Usage: node tools/host-test.mjs <Obsidian executable> <Playwright module> <existing temp parent>');
const require = createRequire(import.meta.url);
const { chromium } = require(playwrightPath);
const root = await mkdtemp(path.join(tempParent, 'effie-host-'));
const vault = path.join(root, '测试 Vault');
const profile = path.join(root, 'profile');
const plugins = path.join(vault, '.obsidian', 'plugins', 'effie-compatible');
await mkdir(plugins, { recursive: true });
await mkdir(profile);
for (const file of ['main.js', 'manifest.json', 'styles.css']) await copyFile(file, path.join(plugins, file));
await writeFile(path.join(plugins, 'data.json'), JSON.stringify({ language: 'en' }));
await writeFile(path.join(vault, '.obsidian', 'community-plugins.json'), '["effie-compatible"]');
await writeFile(path.join(vault, '.obsidian', 'app.json'), JSON.stringify({ livePreview: true }));
await writeFile(path.join(vault, 'Test.md'), 'Test');
await writeFile(path.join(vault, 'Other.md'), '# Other\n\nother note');
await writeFile(path.join(vault, 'rich-pic.png'), Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==', 'base64'));
await copyFile(path.join(process.cwd(), 'Effie资料', 'Effie 上手指南.effie'), path.join(vault, 'Effie 上手指南.effie'));
const probeEffie = path.join(root, 'probe.effie');
const tsxCli = path.join(process.cwd(), 'node_modules', 'tsx', 'dist', 'cli.mjs');
execFileSync(process.execPath, [tsxCli, 'tools/effie-probe.ts', probeEffie], { stdio: 'ignore' });
await copyFile(probeEffie, path.join(vault, 'Probe.effie'));
await writeFile(path.join(profile, 'obsidian.json'), JSON.stringify({ vaults: { effietest: { path: vault, ts: Date.now(), open: true } } }));
const child = spawn(executable, [`--user-data-dir=${profile}`, '--remote-debugging-port=0', '--disable-backgrounding-occluded-windows', '--disable-renderer-backgrounding', '--disable-background-timer-throttling'], { stdio: 'ignore' });
let browser;
const results = [];
try {
  let port;
  for (let i = 0; i < 80; i++) {
    try { port = (await readFile(path.join(profile, 'DevToolsActivePort'), 'utf8')).split('\n')[0]; break; }
    catch { await sleep(250); }
  }
  if (!port) throw new Error(`No debugging endpoint. Temporary profile: ${root}`);
  browser = await chromium.connectOverCDP(`http://127.0.0.1:${port}`);
  const page = browser.contexts()[0].pages()[0];
  await page.bringToFront();
  await page.waitForFunction(() => window.app?.plugins?.plugins && app.workspace?.layoutReady, undefined, { timeout: 30000 });
  const trust = page.getByRole('button', { name: /信任仓库作者并启用插件|Trust author and enable plugins/i });
  if (await trust.count()) await trust.click();
  const errors = [];
  page.on('pageerror', error => errors.push(error?.stack || String(error)));
  page.on('console', message => { if (message.type() === 'error') { errors.push(message.text()); console.error(message.text()); } });
  await page.evaluate(async () => {
    await app.plugins.setEnable(true);
    await app.plugins.loadManifests();
    await app.plugins.enablePlugin('effie-compatible');
    await app.workspace.getLeaf(false).openFile(app.vault.getAbstractFileByPath('Test.md'));
  });
  await page.waitForSelector('.cm-editor');
  await page.waitForFunction(() => !!app.plugins.plugins['effie-compatible'], undefined, { timeout: 15000 }).catch(async error => {
    console.error(await page.evaluate(() => ({ load: app.plugins.loadPlugin.toString(), enable: app.plugins.enablePlugin.toString(), keys: Object.keys(app.plugins), path: app.vault.adapter.basePath })));
    throw error;
  });
  const state = () => page.evaluate(() => {
    const view = app.workspace.activeLeaf.view;
    return { text: view.editor.getValue(), cursor: view.editor.getCursor() };
  });
  const reset = async text => {
    await page.evaluate(text => {
      const editor = app.workspace.activeLeaf.view.editor;
      editor.setValue(text);
      editor.setCursor(editor.offsetToPos(text.length));
      editor.focus();
    }, text);
    await sleep(80);
    await page.locator('.workspace-leaf.mod-active .cm-content[contenteditable="true"]').first().focus();
  };
  console.log('Test evidence:', root);
  const check = (name, actual, expected) => { assert.deepEqual(actual, expected, name); results.push(name); };
  check('plugin loaded', await page.evaluate(() => ({ loaded: !!app.plugins.plugins['effie-compatible'], manifest: !!app.plugins.manifests['effie-compatible'] })), { loaded: true, manifest: true });
  await reset('');
  await page.keyboard.type('::标注::');
  check('typed highlight converts', (await state()).text, '==标注==');
  await reset('::undo:');
  await sleep(600);
  await page.keyboard.type(':');
  check('conversion closes a highlight', (await state()).text, '==undo==');
  await page.keyboard.press('Control+z');
  check('undo restores the original input in one step', (await state()).text, '::undo:');
  await page.evaluate(() => app.workspace.activeLeaf.view.editor.redo());
  check('redo preserves the converted result', (await state()).text, '==undo==');
  await reset('');
  await page.keyboard.type('%% ');
  check('typed annotation is visible callout', (await state()).text, '> [!note] Note\n> ');
  await page.keyboard.type('visible');
  check('annotation cursor stays in body', (await state()).text, '> [!note] Note\n> visible');
  await reset('');
  await page.keyboard.type('`` ');
  await page.keyboard.type('code');
  check('typed private code creates fence and places cursor', (await state()).text, '```\ncode\n```');
  await reset('```\n');
  await page.keyboard.type('::literal:: ++code++');
  check('code is protected during typing', (await state()).text, '```\n::literal:: ++code++');
  await reset('original ::untouched:: ++comment++');
  check('programmatic load does not rewrite existing source', (await state()).text, 'original ::untouched:: ++comment++');
  const paste = async text => page.evaluate(text => {
    const dt = new DataTransfer();
    dt.setData('text/plain', text);
    app.workspace.activeLeaf.view.editor.cm.contentDOM.dispatchEvent(new ClipboardEvent('paste', { clipboardData: dt, bubbles: true, cancelable: true }));
  }, text);
  await reset('');
  await paste('::pasted:: ++kept++');
  check('paste conversion is disabled by default', (await state()).text, '::pasted:: ++kept++');
  await page.evaluate(async () => {
    const plugin = app.plugins.plugins['effie-compatible'];
    plugin.settings.convertPaste = true;
    await plugin.saveSettings();
  });
  await reset('');
  await paste('::pasted:: ++kept++\n%% note\n`` code');
  check('opt-in paste uses native Markdown and preserves comments', (await state()).text, '==pasted== ++kept++\n> [!note] Note\n> note\n```\ncode\n```');
  await reset('');
  await page.evaluate(() => {
    const cm = app.workspace.activeLeaf.view.editor.cm;
    cm.contentDOM.dispatchEvent(new CompositionEvent('compositionstart', { bubbles: true }));
  });
  await page.keyboard.insertText('::组合输入::');
  await page.evaluate(() => app.workspace.activeLeaf.view.editor.cm.contentDOM.dispatchEvent(new CompositionEvent('compositionend', { bubbles: true })));
  await sleep(120);
  check('composition-end path converts the committed text', (await state()).text, '==组合输入==');
  await reset('');
  await page.keyboard.type('/');
  // Newer Obsidian versions use a separate native popover document.
  await page.waitForFunction(() => {
    const suggest = app.plugins.plugins['effie-compatible'].slashSuggest;
    return suggest.isOpen && suggest.suggestEl.querySelectorAll('.suggestion-item').length > 0;
  });
  check('slash menu appears', await page.evaluate(() => app.plugins.plugins['effie-compatible'].slashSuggest.suggestEl.getBoundingClientRect().height > 0), true);
  await page.keyboard.press('Escape');
  check('dismissing slash menu preserves the literal slash', (await state()).text, '/');
  await reset('word');
  await page.keyboard.press('Control+a');
  await page.keyboard.press('Control+d');
  check('shortcut preset is enabled by default', (await state()).text, '~~word~~');
  await reset('word');
  await page.keyboard.press('Control+a');
  await page.evaluate(async () => {
    const plugin = app.plugins.plugins['effie-compatible'];
    plugin.settings.shortcutPreset = false;
    await plugin.saveSettings();
  });
  await page.keyboard.press('Control+d');
  const nativeD = (await state()).text;
  check('turning the preset off restores native behavior', nativeD, 'word');
  await reset('word');
  await page.evaluate(async () => {
    const plugin = app.plugins.plugins['effie-compatible'];
    plugin.settings.shortcutPreset = true;
    await plugin.saveSettings();
  });
  await page.keyboard.press('Control+a');
  await page.keyboard.press('Control+d');
  check('re-enabled Effie shortcut overrides native binding', (await state()).text, '~~word~~');
  await page.keyboard.press('Control+d');
  check('format command toggles selected content', (await state()).text, 'word');
  await reset('undo');
  await sleep(600);
  await page.keyboard.type(' redo');
  await page.keyboard.press('Control+z');
  await page.keyboard.press('Control+Shift+Z');
  check('preset provides Effie redo shortcut', (await state()).text, 'undo redo');
  await reset('word');
  await page.keyboard.press('Control+a');
  await page.evaluate(async () => {
    const plugin = app.plugins.plugins['effie-compatible'];
    plugin.settings.disabledShortcuts = ['strike'];
    await plugin.saveSettings();
  });
  await page.keyboard.press('Control+d');
  check('disabling an individual shortcut restores native behavior', (await state()).text, nativeD);
  await reset('');
  await page.keyboard.press('Control+t');
  check('table shortcut takes priority over native new tab', (await state()).text.startsWith('|'), true);
  await reset('one two');
  await page.evaluate(() => {
    const editor = app.workspace.activeLeaf.view.editor;
    editor.setSelections([{ anchor: { line: 0, ch: 0 }, head: { line: 0, ch: 3 } }, { anchor: { line: 0, ch: 4 }, head: { line: 0, ch: 7 } }]);
    app.plugins.plugins['effie-compatible'].execute('comment', editor);
  });
  check('formatting supports multiple selections', (await state()).text, '++one++ ++two++');
  await reset('**bold**');
  await page.keyboard.press('Control+a');
  await page.keyboard.press('Control+i');
  check('italic preserves existing bold formatting', (await state()).text, '***bold***');
  await page.keyboard.press('Control+i');
  check('toggling italic leaves bold intact', (await state()).text, '**bold**');
  await reset('**bold** ==mark== ++comment++');
  await page.keyboard.press('Control+a');
  await page.keyboard.press('Control+l');
  check('clear-formatting shortcut matches Effie Ctrl+L', (await state()).text, 'bold mark comment');
  await reset('');
  await page.keyboard.press('Control+k');
  check('link shortcut matches Effie Ctrl+K', (await state()).text, '[](https://)');
  await reset('');
  await page.keyboard.press('Control+Shift+Alt+f');
  check('footnote command inserts a native reference and definition', (await state()).text, '[^1]\n\n[^1]: ');
  await reset('typing');
  await page.evaluate(async () => {
    const plugin = app.plugins.plugins['effie-compatible'];
    plugin.settings.typewriter = true;
    await plugin.saveSettings();
  });
  await page.keyboard.type('writer');
  await sleep(150);
  check('typewriter mode is active in the editor', await page.locator('.cm-editor').evaluate(el => el.classList.contains('effie-typewriter')), true);
  await page.evaluate(async () => {
    const plugin = app.plugins.plugins['effie-compatible'];
    plugin.settings.typewriter = false;
    await plugin.saveSettings();
  });
  await verifyWriting({ page, reset, check, root });
  await verifyBlocks({ page, reset, check, root });
  await verifyRich({ page, reset, check, root, vault });
  await verifyMathAndTables({ page, reset, check, root });
  await verifyEffieDocuments({ page, check, root, vault });
  const typingPerformance = await benchmarkWriting({ page, reset });
  await reset('++live++\n\nend');
  check('Live Preview comment decoration', await page.locator('.cm-editor .effie-comment').textContent(), 'live');
  await reset('++plain++ and ++**bold** comment++ and \\++literal++\n\n`++code++`');
  await page.evaluate(async () => {
    const view = app.workspace.activeLeaf.view;
    await view.setState({ mode: 'preview' }, { history: false });
  });
  await page.waitForSelector('.markdown-preview-view .effie-comment');
  const rendered = await page.locator('.markdown-preview-view .effie-comment').allTextContents();
  check('reading comments support nested Markdown and preserve escaped/code literals', rendered, ['plain', 'bold comment']);
  check('nested bold remains formatted', await page.locator('.effie-comment strong').textContent(), 'bold');
  await page.screenshot({ path: path.join(root, 'reading.png') });
  await page.evaluate(async () => {
    const plugin = app.plugins.plugins['effie-compatible'];
    plugin.settings.language = 'zh';
    await plugin.saveSettings();
    await app.setting.open();
    await app.setting.openTabById('effie-compatible');
  });
  await page.waitForFunction(() => app.setting.activeTab?.containerEl.textContent.includes('Effie 快捷键预设'));
  check('native settings render in Chinese', await page.evaluate(() => app.setting.activeTab.containerEl.textContent.includes('Effie 快捷键预设')), true);
  check('command labels follow the selected language', await page.evaluate(() => app.commands.commands['effie-compatible:comment'].name.includes('评论')), true);
  await page.evaluate(() => app.setting.close());
  await page.evaluate(async () => {
    const view = app.workspace.activeLeaf.view;
    await view.setState({ mode: 'source' }, { history: false });
    await app.plugins.disablePlugin('effie-compatible');
  });
  check('unload removes plugin', await page.evaluate(() => !!app.plugins.plugins['effie-compatible']), false);
  check('unload removes editor decorations', await page.locator('.cm-editor .effie-comment').count(), 0);
  await page.evaluate(async () => { await app.plugins.enablePlugin('effie-compatible'); });
  check('settings survive reload', await page.evaluate(() => {
    const settings = app.plugins.plugins['effie-compatible'].settings;
    return { preset: settings.shortcutPreset, disabled: settings.disabledShortcuts, language: settings.language };
  }), { preset: true, disabled: ['strike'], language: 'zh' });
  check('no plugin runtime errors', errors, []);
  const metadata = await page.evaluate(() => ({ app: app.appVersion ?? 'see userAgent', userAgent: navigator.userAgent, pluginVersion: app.plugins.plugins['effie-compatible'].manifest.version }));
  const sha = createHash('sha256').update(await readFile('main.js')).digest('hex');
  const stylesSha = createHash('sha256').update(await readFile('styles.css')).digest('hex');
  const report = { root, metadata, sha256: sha, stylesSha256: stylesSha, typingPerformance, results, errors };
  await writeFile(path.join(root, 'report.json'), JSON.stringify(report, null, 2));
  console.log(JSON.stringify(report, null, 2));
} catch (error) {
  const page = browser?.contexts()[0]?.pages()[0];
  const diagnostic = await page?.evaluate(() => {
    const view = app.workspace.activeLeaf?.view;
    return { state: view?.getState(), html: view?.contentEl?.innerHTML };
  }).catch(() => null);
  await writeFile(path.join(root, 'failure.json'), JSON.stringify({ error: String(error), results, diagnostic }, null, 2));
  await page?.screenshot({ path: path.join(root, 'failure.png') }).catch(() => {});
  throw error;
} finally {
  await browser?.close();
  if (child.pid) {
    try { execFileSync('taskkill', ['/PID', String(child.pid), '/T', '/F'], { stdio: 'ignore' }); } catch { /* already exited */ }
  }
}
