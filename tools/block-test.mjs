import path from 'node:path';
import { setTimeout as sleep } from 'node:timers/promises';

export async function verifyBlocks({ page, reset, check, root }) {
  const settings = async patch => {
    await page.evaluate(async patch => {
      const plugin = app.plugins.plugins['effie-compatible'];
      Object.assign(plugin.settings, patch);
      await plugin.saveSettings();
    }, patch);
    await sleep(120);
  };
  const text = () => page.evaluate(() => app.workspace.activeLeaf.view.editor.getValue());
  const count = () => page.evaluate(() => {
    const cm = app.workspace.activeLeaf.view.editor.cm;
    return { rules: cm.contentDOM.querySelectorAll('hr.effie-rule').length,
      bullets: cm.contentDOM.querySelectorAll('.effie-list-bullet').length,
      tasks: cm.contentDOM.querySelectorAll('input.effie-task-checkbox').length };
  });
  const initial = '# Mixed Markdown\n\n**bold** _italic_ ~~strike~~ ==mark== ++comment++\n\n---\n\n- first item\n- second item\n  - nested item\n\n- [ ] first task\n- [x] completed task\n\n1. [ ] ordered task\n2. [X] ordered done\n\n> - [ ] quoted task\n\nend';
  await settings({ visibleSyntax: true, colorTheme: 'ayu-dark', typewriter: false });
  await reset(initial);
  check('mixed mode renders separators, bullets and task controls', await count(), { rules: 1, bullets: 3, tasks: 5 });
  check('rendering structural Markdown never rewrites the document', await text(), initial);
  check('mixed task controls reflect empty, x and X status', await page.locator('input.effie-task-checkbox').evaluateAll(inputs => inputs.map(input => input.checked)), [false, true, false, true, false]);
  check('horizontal rule fills its line rather than showing literal dashes', await page.locator('hr.effie-rule').evaluate(rule => rule.getBoundingClientRect().width > 200), true);
  check('inline Markdown markers remain visible alongside structural widgets', await page.evaluate(() => {
    const content = app.workspace.activeLeaf.view.editor.cm.contentDOM;
    return [...content.querySelectorAll('.cm-line')].some(line => line.textContent === '**bold** _italic_ ~~strike~~ ==mark== ++comment++');
  }), true);
  check('task controls have localized accessible names', await page.locator('input.effie-task-checkbox').first().getAttribute('aria-label'), 'Mark task complete: first task');
  await page.screenshot({ path: path.join(root, 'mixed-markdown.png') });
  const first = page.locator('input.effie-task-checkbox').first();
  await first.click();
  const checked = initial.replace('- [ ] first task', '- [x] first task');
  check('clicking a mixed-mode task changes only its Markdown status character', await text(), checked);
  check('checked task control updates without a stale checked state', await first.isChecked(), true);
  check('checked task updates the accessible action', await first.getAttribute('aria-label'), 'Mark task incomplete: first task');
  await page.evaluate(() => app.workspace.activeLeaf.view.editor.undo());
  check('task click is undoable', await text(), initial);
  await page.evaluate(() => app.workspace.activeLeaf.view.editor.redo());
  check('task click can be redone', await text(), checked);
  await first.focus();
  await page.keyboard.press('Space');
  check('keyboard Space toggles the focused task off', await text(), initial);
  check('task focus survives a checked-state update', await first.evaluate(input => input.ownerDocument.activeElement === input), true);
  await page.keyboard.press('Space');
  check('keyboard Space can toggle the same task again', await text(), checked);

  await page.evaluate(() => app.workspace.activeLeaf.view.editor.replaceRange('Inserted above\n\n', { line: 0, ch: 0 }));
  await sleep(100);
  const shifted = 'Inserted above\n\n' + checked;
  await page.locator('input.effie-task-checkbox').last().click();
  check('task click resolves the current document position after earlier text is inserted', await text(), shifted.replace('> - [ ] quoted task', '> - [x] quoted task'));
  await page.locator('input.effie-task-checkbox').nth(2).click();
  check('ordered task clicks preserve their numeric list prefix', (await text()).includes('1. [x] ordered task'), true);
  const geometry = async pos => {
    await page.evaluate(pos => {
      const editor = app.workspace.activeLeaf.view.editor;
      editor.setCursor(editor.offsetToPos(pos));
      editor.focus();
    }, pos);
    await sleep(80);
    return page.evaluate(() => {
      const editor = app.workspace.activeLeaf.view.editor;
      const cm = editor.cm;
      const rect = cm.coordsAtPos(editor.getValue().indexOf('first task'));
      return { left: rect.left, top: rect.top + cm.scrollDOM.scrollTop,
        tasks: cm.contentDOM.querySelectorAll('input.effie-task-checkbox').length,
        rules: cm.contentDOM.querySelectorAll('hr.effie-rule').length };
    });
  };
  const current = await text();
  const baseline = await geometry(current.length);
  const atMarker = await geometry(current.indexOf('[x] first task') + 1);
  const inRule = await geometry(current.indexOf('---') + 1);
  check('structural widgets stay visible and fixed when the cursor enters their source ranges', [atMarker, inRule].every(value => value.tasks === 5 && value.rules === 1 && Math.abs(value.left - baseline.left) < 0.5 && Math.abs(value.top - baseline.top) < 0.5), true);
  await settings({ visibleSyntax: false });
  check('turning mixed mode off removes only its own widgets', await count(), { rules: 0, bullets: 0, tasks: 0 });
  await settings({ visibleSyntax: true });
  check('turning mixed mode back on restores structural widgets', await count(), { rules: 1, bullets: 3, tasks: 5 });

  const protectedText = '---\nitems:\n  - [ ] attribute\n---\n\n```md\n---\n- [ ] code\n```\n\n%%\n---\n- [ ] hidden\n%%\n\n$$\n---\n- [ ] math\n$$\n\n\\- [ ] escaped\n\nSetext heading\n---\n\nend';
  await reset(protectedText);
  check('no structural widgets appear inside properties, code, comments, math, escapes or setext headings', await count(), { rules: 0, bullets: 0, tasks: 0 });
  check('protected structural-looking source is byte-for-byte preserved', await text(), protectedText);
  await reset('# Multiline tasks\n\n-\n  [ ] task\n\n> -\n>   [ ] quoted\n\nend');
  check('multiline task prefixes render without illegal newline-spanning replacements', await count(), { rules: 0, bullets: 2, tasks: 2 });
  await page.locator('input.effie-task-checkbox').last().click();
  check('multiline task clicks preserve quote prefixes and line breaks', (await text()).includes('> -\n>   [x] quoted'), true);
  await reset(initial);
  await page.evaluate(async () => { await app.plugins.disablePlugin('effie-compatible'); });
  check('unloading mixed mode removes task, rule and bullet widgets', await count(), { rules: 0, bullets: 0, tasks: 0 });
  await page.evaluate(async () => { await app.plugins.enablePlugin('effie-compatible'); });
  await sleep(150);
  check('structural widgets return after plugin reload', await count(), { rules: 1, bullets: 3, tasks: 5 });
  await settings({ typewriter: true });
  await reset('- [ ] top task\n\n' + Array.from({ length: 60 }, (_, i) => `Line ${i + 1}`).join('\n'));
  await page.evaluate(() => { app.workspace.activeLeaf.view.editor.cm.scrollDOM.scrollTop = 0; });
  await sleep(150);
  const before = await page.evaluate(() => app.workspace.activeLeaf.view.editor.cm.scrollDOM.scrollTop);
  await page.locator('input.effie-task-checkbox').first().click();
  await sleep(150);
  const after = await page.evaluate(() => app.workspace.activeLeaf.view.editor.cm.scrollDOM.scrollTop);
  check('clicking a task does not make typewriter mode jump back to a distant caret', Math.abs(after - before) < 3, true);
  check('task click still updates source while typewriter is on', (await text()).startsWith('- [x] top task'), true);
  await settings({ visibleSyntax: false, colorTheme: 'host', typewriter: false });
}
