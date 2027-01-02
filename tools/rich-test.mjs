import path from 'node:path';
import { setTimeout as sleep } from 'node:timers/promises';

export async function verifyRich({ page, reset, check, root }) {
  const settings = async patch => {
    await page.evaluate(async patch => {
      const plugin = app.plugins.plugins['effie-compatible'];
      Object.assign(plugin.settings, patch);
      await plugin.saveSettings();
    }, patch);
    await sleep(120);
  };
  await page.waitForFunction(() => !!app.metadataCache.getFirstLinkpathDest('Other', 'Test.md') && !!app.metadataCache.getFirstLinkpathDest('rich-pic.png', 'Test.md'), undefined, { timeout: 10000 });
  const text = () => page.evaluate(() => app.workspace.activeLeaf.view.editor.getValue());
  const state = () => page.evaluate(() => {
    const cm = app.workspace.activeLeaf.view.editor.cm;
    const q = selector => [...cm.contentDOM.querySelectorAll(selector)];
    return {
      lines: [...cm.contentDOM.querySelectorAll('.cm-line')].map(line => line.textContent),
      links: q('a.effie-rich-link').map(a => ({ text: a.textContent, internal: a.classList.contains('internal-link'), external: a.classList.contains('external-link'), unresolved: a.classList.contains('is-unresolved'), href: a.getAttribute('href'), title: a.title })),
      images: q('.effie-image-embed img.effie-image').map(image => ({ alt: image.alt, src: image.getAttribute('src'), natural: image.naturalWidth, width: Math.round(image.getBoundingClientRect().width), display: getComputedStyle(image).display }))
    };
  });
  const doc = '# 链接与图片\n\n外部 [外部链接](https://example.com "提示") 与内部 [内部](Other.md) 以及 [[Other|别名链接]]、[[Other]] 和 [[不存在]]。\n\n自动 <https://example.org> 与 https://bare.example/path。\n\n![示例图片](rich-pic.png)\n\n![[rich-pic.png]]\n\n![[rich-pic.png|60]]\n\n![缺失](missing.png)\n\n`[代码](https://example.com) ![[rich-pic.png]]`\n\nend';
  await settings({ visibleSyntax: true, colorTheme: 'host', typewriter: false });
  await reset(doc);
  await sleep(300);
  const initial = await state();
  check('rich links render only their text', initial.lines[2], '外部 外部链接 与内部 内部 以及 别名链接、Other 和 不存在。');
  check('autolinks and bare URLs render with their own text', initial.lines[4], '自动 https://example.org 与 https://bare.example/path。');
  check('rich images replace their Markdown source', [initial.lines[6], initial.lines[8], initial.lines[10]], ['', '', '']);
  check('missing images and inline code keep their source', [initial.lines[12], initial.lines[14]], ['![缺失](missing.png)', '`[代码](https://example.com) ![[rich-pic.png]]`']);
  check('rendering links and images never rewrites the document', await text(), doc);
  check('link widgets carry destination, title and resolution state', initial.links, [
    { text: '外部链接', internal: false, external: true, unresolved: false, href: 'https://example.com', title: '提示' },
    { text: '内部', internal: true, external: false, unresolved: false, href: 'Other.md', title: '' },
    { text: '别名链接', internal: true, external: false, unresolved: false, href: 'Other', title: '' },
    { text: 'Other', internal: true, external: false, unresolved: false, href: 'Other', title: '' },
    { text: '不存在', internal: true, external: false, unresolved: true, href: '不存在', title: '' },
    { text: 'https://example.org', internal: false, external: true, unresolved: false, href: 'https://example.org', title: 'https://example.org' },
    { text: 'https://bare.example/path', internal: false, external: true, unresolved: false, href: 'https://bare.example/path', title: 'https://bare.example/path' }
  ]);
  check('image widgets load vault images with wiki sizing', initial.images.map(image => [image.alt, image.natural, image.display, image.width]), [
    ['示例图片', 1, 'block', 1], ['rich-pic.png', 1, 'block', 1], ['rich-pic.png', 1, 'block', 60]
  ]);
  check('image widgets use Obsidian resource URLs', initial.images.every(image => image.src.startsWith('app://')), true);

  // Caret inside a token reveals editable source, leaving restores the widget.
  await page.evaluate(() => {
    const editor = app.workspace.activeLeaf.view.editor;
    editor.setCursor(editor.offsetToPos(editor.getValue().indexOf('外部链接') + 2));
    editor.focus();
  });
  await sleep(200);
  const inside = await state();
  check('caret inside a link reveals its Markdown source', [inside.links.length, inside.lines[2].includes('[外部链接](https://example.com "提示")')], [6, true]);
  await page.evaluate(() => { const editor = app.workspace.activeLeaf.view.editor; editor.setCursor(editor.offsetToPos(editor.getValue().length)); });
  await sleep(200);
  check('moving the caret away restores the link widget', (await state()).links.length, 7);

  // Right-click reveals the source at the clicked token for editing.
  await page.locator('a.effie-rich-link', { hasText: '内部' }).first().click({ button: 'right' });
  await sleep(250);
  const right = await state();
  check('right-clicking a link reveals its Markdown source', [right.links.length, right.lines[2].includes('[内部](Other.md)')], [6, true]);
  check('right-clicking a link focuses the editor', await page.evaluate(() => app.workspace.activeLeaf.view.editor.cm.hasFocus), true);
  await page.evaluate(() => { const editor = app.workspace.activeLeaf.view.editor; editor.setCursor(editor.offsetToPos(editor.getValue().length)); });
  await sleep(200);

  // Alt+click is the keyboard-friendly edit gesture for links.
  await page.locator('a.effie-rich-link', { hasText: '内部' }).first().click({ modifiers: ['Alt'] });
  await sleep(250);
  check('Alt+click reveals link source without navigating', [await page.evaluate(() => app.workspace.getActiveFile()?.path), (await state()).lines[2].includes('[内部](Other.md)')], ['Test.md', true]);
  await page.evaluate(() => { const editor = app.workspace.activeLeaf.view.editor; editor.setCursor(editor.offsetToPos(editor.getValue().length)); });
  await sleep(200);

  // Clicking a rendered link or wikilink opens the note.
  await page.locator('a.effie-rich-link', { hasText: '内部' }).first().click();
  await sleep(700);
  check('clicking an internal link opens its note', await page.evaluate(() => app.workspace.getActiveFile()?.path), 'Other.md');
  await page.evaluate(async () => { await app.workspace.getLeaf(false).openFile(app.vault.getAbstractFileByPath('Test.md')); });
  await sleep(700);
  await page.locator('a.effie-rich-link', { hasText: '别名链接' }).first().click();
  await sleep(700);
  check('clicking a wikilink alias opens its note', await page.evaluate(() => app.workspace.getActiveFile()?.path), 'Other.md');
  await page.evaluate(async () => { await app.workspace.getLeaf(false).openFile(app.vault.getAbstractFileByPath('Test.md')); });
  await sleep(700);

  // Right-click on an image reveals the raw embed.
  await page.locator('.effie-image-embed').first().click({ button: 'right', force: true });
  await sleep(250);
  const imageRight = await state();
  check('right-clicking an image reveals its Markdown source', [imageRight.images.length, imageRight.lines[6]], [2, '![示例图片](rich-pic.png)']);
  await page.evaluate(() => { const editor = app.workspace.activeLeaf.view.editor; editor.setCursor(editor.offsetToPos(editor.getValue().length)); });
  await sleep(200);

  // Protected regions never become widgets.
  await reset('---\nimage: "![prop](rich-pic.png)"\n---\n\n```md\n[x](Other.md) ![[rich-pic.png]]\n```\n\n$[m](Other.md)$ %% [c](Other.md) %%\n\n\\[esc](Other.md)');
  await sleep(250);
  const protectedState = await state();
  check('links and images in properties, code, math, comments and escapes stay source', [protectedState.links.length, protectedState.images.length], [0, 0]);
  await reset(doc);
  await settings({ visibleSyntax: false });
  await sleep(250);
  const off = await state();
  check('turning visible mode off removes rich link and image widgets', [off.links.length, off.images.length], [0, 0]);
  check('documents are unchanged after toggling rich rendering', await text(), doc);
  await page.screenshot({ path: path.join(root, 'rich-inline.png') });
  await settings({ visibleSyntax: false, colorTheme: 'host', typewriter: false });
}

export async function verifyMathAndTables({ page, reset, check, root }) {
  const settings = async patch => {
    await page.evaluate(async patch => {
      const plugin = app.plugins.plugins['effie-compatible'];
      Object.assign(plugin.settings, patch);
      await plugin.saveSettings();
    }, patch);
    await sleep(120);
  };
  const text = () => page.evaluate(() => app.workspace.activeLeaf.view.editor.getValue());
  const state = () => page.evaluate(() => {
    const view = app.workspace.activeLeaf.view;
    const cm = view.editor.cm;
    const q = selector => [...cm.contentDOM.querySelectorAll(selector)];
    return {
      lines: q('.cm-line').map(line => line.textContent),
      tables: q('.effie-table-widget table').map(table => ({
        head: [...table.querySelectorAll('thead th')].map(cell => ({ text: cell.textContent, align: cell.getAttribute('align') })),
        rows: [...table.querySelectorAll('tbody tr')].map(row => [...row.querySelectorAll('td')].map(cell => cell.textContent)),
        strong: [...table.querySelectorAll('tbody strong')].map(el => el.textContent),
        code: [...table.querySelectorAll('tbody code')].map(el => el.textContent),
        links: [...table.querySelectorAll('tbody a')].map(el => el.textContent)
      })),
      inlineMath: q('.effie-math-inline').map(el => ({
        display: el.querySelector('mjx-container')?.getAttribute('display') ?? null,
        width: Math.round(el.getBoundingClientRect().width),
        height: Math.round(el.getBoundingClientRect().height)
      })),
      blockMath: q('.effie-math-block').map(el => ({
        display: el.querySelector('mjx-container')?.getAttribute('display') ?? null,
        width: Math.round(el.getBoundingClientRect().width),
        height: Math.round(el.getBoundingClientRect().height)
      })),
      cursor: view.editor.posToOffset(view.editor.getCursor())
    };
  });
  const moveToEnd = async () => {
    await page.evaluate(() => {
      const editor = app.workspace.activeLeaf.view.editor;
      editor.setCursor(editor.offsetToPos(editor.getValue().length));
    });
    await sleep(250);
  };
  const doc = [
    '# 表格与公式',
    '',
    '行内公式 $a^2 + b^2 = c^2$ 结束。',
    '',
    '$$',
    '\\int_0^1 x^2 \\, dx = \\frac{1}{3}',
    '$$',
    '',
    '| 列 A | 列 B | 列 C |',
    '|:---|:---:|---:|',
    '| 1 | **粗** | `代码` |',
    '| x | [链接](https://example.com) | 3 |',
    '',
    '价格 $5 和 $10 不是公式，转义 \\$y\\$。',
    '',
    '```md',
    '| a | b |',
    '|---|---|',
    '| 1 | 2 |',
    '$$',
    'x',
    '$$',
    '```',
    '',
    'end'
  ].join('\n');
  await settings({ visibleSyntax: true, colorTheme: 'host', typewriter: false });
  await reset(doc);
  await page.waitForSelector('.effie-table-widget table', { timeout: 8000 });
  await sleep(500);
  const initial = await state();
  check('tables render as native HTML tables with alignment', initial.tables.map(table => table.head), [
    [{ text: '列 A', align: 'left' }, { text: '列 B', align: 'center' }, { text: '列 C', align: 'right' }]
  ]);
  check('table body rows, inline formatting and links render', initial.tables.map(table => [table.rows, table.strong, table.code, table.links]), [
    [[['1', '粗', '代码'], ['x', '链接', '3']], ['粗'], ['代码'], ['链接']]
  ]);
  check('table source is replaced instead of shown as text', initial.lines.some(line => line.includes('| 列 A |')), false);
  check('inline math renders with MathJax at readable size', initial.inlineMath.length === 1 && initial.inlineMath[0].display === null && initial.inlineMath[0].width > 20 && initial.inlineMath[0].height > 10, true);
  check('display math on its own lines renders as a centered block', initial.blockMath.length === 1 && initial.blockMath[0].display === 'true' && initial.blockMath[0].height > 20, true);
  check('display math source lines are replaced by the block widget', initial.lines.some(line => line.includes('\\int_0^1')), false);
  check('currency, escaped dollars and fenced examples stay literal', [
    initial.lines.includes('价格 $5 和 $10 不是公式，转义 \\$y\\$。'),
    initial.lines.includes('| a | b |'),
    initial.lines.includes('$$'),
    initial.lines.includes('x')
  ], [true, true, true, true]);
  check('rendering tables and math never rewrites the document', await text(), doc);

  // Caret inside inline math reveals its source; leaving restores the formula.
  await page.evaluate(() => {
    const editor = app.workspace.activeLeaf.view.editor;
    editor.setCursor(editor.offsetToPos(editor.getValue().indexOf('a^2') + 1));
    editor.focus();
  });
  await sleep(250);
  const insideMath = await state();
  check('caret inside inline math reveals its LaTeX source', [insideMath.inlineMath.length, insideMath.lines.some(line => line.includes('$a^2 + b^2 = c^2$')), insideMath.blockMath.length], [0, true, 1]);
  await moveToEnd();
  check('moving the caret away restores the inline math widget', (await state()).inlineMath.length, 1);

  // Clicking a table cell keeps the rendered table and edits that cell in place.
  await page.locator('.effie-table-widget tbody td', { hasText: '粗' }).first().click();
  await sleep(300);
  const tableClick = await state();
  const cellEditor = await page.evaluate(() => document.querySelector('.effie-table-cell-editor')?.textContent ?? null);
  check('clicking a table cell keeps the table rendered', [tableClick.tables.length, tableClick.lines.includes('| 列 A | 列 B | 列 C |')], [1, false]);
  check('clicking a table cell opens an in-place cell editor', cellEditor, '**粗**');
  await page.locator('.effie-table-cell-editor').fill('**粗体**');
  await page.locator('.effie-table-cell-editor').press('Enter');
  await sleep(300);
  const tableEdited = await state();
  const editedDoc = doc.replace('| 1 | **粗** | `代码` |', '| 1 | **粗体** | `代码` |');
  check('editing a cell writes back its Markdown keeping the table rendered',
    [tableEdited.tables.length, await text(), tableEdited.tables[0].rows[0][1]],
    [1, editedDoc, '粗体']);

  // Escape cancels without revealing the source, and re-clicking the active cell keeps typing.
  await page.locator('.effie-table-widget tbody td', { hasText: '粗体' }).first().click();
  await page.locator('.effie-table-cell-editor').fill('临时改动');
  await page.locator('.effie-table-cell-editor').press('Escape');
  await sleep(250);
  const escaped = await state();
  check('Escape cancels cell editing while keeping the table rendered',
    [escaped.tables.length, await text(), escaped.tables[0].rows[0][1]], [1, editedDoc, '粗体']);
  await page.locator('.effie-table-widget tbody td', { hasText: '粗体' }).first().click();
  await page.locator('.effie-table-cell-editor').fill('**未提交**');
  await page.locator('.effie-table-cell-editor').first().click();
  await sleep(120);
  check('re-clicking the active cell keeps in-progress text',
    await page.locator('.effie-table-cell-editor').textContent(), '**未提交**');
  await page.locator('.effie-table-cell-editor').press('Escape');
  await sleep(120);
  await moveToEnd();
  await page.waitForSelector('.effie-table-widget table', { timeout: 5000 });

  // Right-clicking another cell reveals the source at that cell.
  await page.locator('.effie-table-widget tbody td', { hasText: /^3$/ }).first().click({ button: 'right' });
  await sleep(300);
  const tableRight = await state();
  check('right-clicking a table cell reveals and focuses its source', [tableRight.tables.length, tableRight.cursor, await page.evaluate(() => app.workspace.activeLeaf.view.editor.cm.hasFocus)], [0, (await text()).indexOf('| 3 |') + 2, true]);
  await moveToEnd();
  await page.waitForSelector('.effie-table-widget table', { timeout: 5000 });

  // Right-clicking display math reveals the $$ block.
  await page.locator('.effie-math-block').first().click({ button: 'right', force: true });
  await sleep(300);
  const mathRight = await state();
  check('right-clicking display math reveals its $$ source', [mathRight.blockMath.length, mathRight.cursor, mathRight.lines.some(line => line.includes('\\int_0^1'))], [0, doc.indexOf('$$'), true]);
  await moveToEnd();
  await page.waitForSelector('.effie-math-block', { timeout: 5000 });
  await page.screenshot({ path: path.join(root, 'rich-math-table.png') });

  // Left-clicking display math also reveals its source for editing.
  await page.locator('.effie-math-block').first().click({ force: true });
  await sleep(300);
  const mathClick = await state();
  check('clicking display math reveals its $$ source', [mathClick.blockMath.length, mathClick.cursor, mathClick.lines.some(line => line.includes('\\int_0^1'))], [0, doc.indexOf('$$'), true]);
  await moveToEnd();
  await page.waitForSelector('.effie-math-block', { timeout: 5000 });

  await settings({ visibleSyntax: false });
  await sleep(300);
  const off = await state();
  check('turning visible mode off removes table and math widgets', [off.tables.length, off.inlineMath.length, off.blockMath.length], [0, 0, 0]);
  check('documents are unchanged after toggling table and math rendering', await text(), editedDoc);
  await settings({ visibleSyntax: false, colorTheme: 'host', typewriter: false });
}
