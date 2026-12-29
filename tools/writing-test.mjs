import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import path from 'node:path';
import { setTimeout as sleep } from 'node:timers/promises';

export async function verifyWriting({ page, reset, check, root }) {
  const settings = async patch => {
    await page.evaluate(async patch => {
      const plugin = app.plugins.plugins['effie-compatible'];
      Object.assign(plugin.settings, patch);
      await plugin.saveSettings();
    }, patch);
    await sleep(100);
  };
  const sourceMode = () => page.evaluate(() => app.workspace.activeLeaf.view.getState().source);
  const rgb = hex => `rgb(${[1, 3, 5].map(i => parseInt(hex.slice(i, i + 2), 16)).join(', ')})`;
  const colors = () => page.evaluate(() => {
    const root = app.workspace.activeLeaf.view.contentEl;
    const pick = selector => {
      const element = root.querySelector(selector);
      if (!element) throw new Error(`Missing styled token: ${selector}. DOM: ${root.querySelector('.cm-content')?.innerHTML}`);
      return getComputedStyle(element).color;
    };
    return {
      background: getComputedStyle(root.querySelector('.cm-scroller')).backgroundColor,
      bold: pick('.cm-strong:not(.cm-formatting)'),
      italic: pick('.cm-em:not(.cm-formatting)'),
      strike: pick('.cm-strikethrough:not(.cm-formatting)'),
      mark: pick('.cm-highlight:not(.cm-formatting)'),
      comment: pick('.effie-comment')
    };
  });
  check('new appearance options preserve defaults', await page.evaluate(() => {
    const s = app.plugins.plugins['effie-compatible'].settings;
    return { visibleSyntax: s.visibleSyntax, colorTheme: s.colorTheme };
  }), { visibleSyntax: false, colorTheme: 'host' });
  const originalMode = await sourceMode();
  const text = '# Heading\n\n**bold** _italic_ ~~strike~~ ==mark== ++comment++\n\n- item\n\n[link](https://example.com)\n\n`**literal** ++code++`\n\n%% ++hidden++ %%\n\nend';
  await reset(text);
  await settings({ visibleSyntax: true, colorTheme: 'light' });
  check('visible Markdown uses native Source mode', await sourceMode(), true);
  check('appearance changes never rewrite Markdown', await page.evaluate(() => app.workspace.activeLeaf.view.editor.getValue()), text);
  check('all syntax remains visible without host replacement widgets', await page.evaluate(() => {
    const root = app.workspace.activeLeaf.view.contentEl;
    return {
      line: root.querySelectorAll('.cm-line')[2].textContent,
      widgets: root.querySelectorAll('.cm-line')[2].querySelectorAll('.cm-widgetBuffer').length,
      comment: root.querySelector('.effie-comment').textContent,
      markers: [...root.querySelectorAll('.effie-comment-marker')].map(el => el.textContent)
    };
  }), { line: '**bold** _italic_ ~~strike~~ ==mark== ++comment++', widgets: 0, comment: 'comment', markers: ['++', '++'] });
  check('code and native hidden comments are not styled as Effie comments', await page.locator('.cm-editor .effie-comment').allTextContents(), ['comment']);
  check('bold italic and strikethrough keep their visual effects', await page.evaluate(() => {
    const root = app.workspace.activeLeaf.view.contentEl;
    const style = selector => getComputedStyle(root.querySelector(selector));
    return {
      bold: parseInt(style('.cm-strong:not(.cm-formatting)').fontWeight, 10) >= 600,
      italic: style('.cm-em:not(.cm-formatting)').fontStyle === 'italic',
      strike: style('.cm-strikethrough:not(.cm-formatting)').textDecorationLine.includes('line-through')
    };
  }), { bold: true, italic: true, strike: true });
  const geometry = async position => {
    await page.evaluate(position => {
      const editor = app.workspace.activeLeaf.view.editor;
      editor.setCursor(editor.offsetToPos(position));
      editor.focus();
    }, position);
    await sleep(80);
    return page.evaluate(() => {
      const view = app.workspace.activeLeaf.view;
      const cm = view.editor.cm;
      const pos = view.editor.getValue().indexOf(' _italic_');
      const rect = cm.coordsAtPos(pos);
      return { left: rect.left, top: rect.top + cm.scrollDOM.scrollTop, line: cm.contentDOM.querySelectorAll('.cm-line')[2].textContent };
    });
  };
  const outside = await geometry(text.length);
  const inside = await geometry(text.indexOf('bold') + 2);
  const again = await geometry(text.indexOf('comment') + 2);
  check('moving the caret through formatted text never hides tokens or shifts line geometry',
    [inside, again].every(value => value.line === outside.line && Math.abs(value.left - outside.left) < 0.5 && Math.abs(value.top - outside.top) < 0.5), true);

  await page.evaluate(async () => {
    const view = app.workspace.activeLeaf.view;
    await view.setState({ ...view.getState(), source: false }, { history: false });
  });
  await sleep(150);
  check('native Live Preview switches cannot silently hide tokens while visible mode is on', await sourceMode(), true);
  await reset('');
  await page.keyboard.type('::visible::');
  check('input conversion still works in visible Markdown mode', await page.evaluate(() => app.workspace.activeLeaf.view.editor.getValue()), '==visible==');
  await reset(text);
  const palettes = JSON.parse(await readFile(new URL('../src/palettes.json', import.meta.url), 'utf8'));
  for (const [id, palette] of Object.entries(palettes)) {
    await settings({ colorTheme: id });
    check(`actual editor applies ${id} semantic colors`, await colors(), {
      background: rgb(palette.background), bold: rgb(palette.bold_text), italic: rgb(palette.italic_text),
      strike: rgb(palette.delete_text), mark: rgb(palette.marked_text), comment: rgb(palette.comment_text)
    });
  }
  await settings({ colorTheme: 'light' });
  await geometry(text.length);
  await page.screenshot({ path: path.join(root, 'visible-markdown-light.png') });
  await settings({ colorTheme: 'dark' });
  await page.screenshot({ path: path.join(root, 'visible-markdown-dark.png') });
  const originalDark = await page.evaluate(() => document.body.classList.contains('theme-dark'));
  await settings({ colorTheme: 'auto' });
  for (const dark of [false, true]) {
    await page.evaluate(dark => {
      document.body.classList.toggle('theme-dark', dark);
      document.body.classList.toggle('theme-light', !dark);
    }, dark);
    await sleep(150);
    check(`automatic palette follows host ${dark ? 'dark' : 'light'} changes`, (await colors()).background, rgb(palettes[dark ? 'dark' : 'light'].background));
  }
  await page.evaluate(dark => {
    document.body.classList.toggle('theme-dark', dark);
    document.body.classList.toggle('theme-light', !dark);
  }, originalDark);
  await settings({ colorTheme: 'light' });
  await page.evaluate(async () => {
    const view = app.workspace.activeLeaf.view;
    await view.setState({ ...view.getState(), mode: 'preview' }, { history: false });
  });
  await sleep(150);
  check('visible syntax never forces Reading view into editing', await page.evaluate(() => app.workspace.activeLeaf.view.getMode()), 'preview');
  check('Reading view uses semantic colors too', await page.evaluate(() => {
    const root = app.workspace.activeLeaf.view.contentEl.querySelector('.markdown-preview-view');
    return ['strong', 'em', 'del', 'mark', '.effie-comment'].map(selector => getComputedStyle(root.querySelector(selector)).color);
  }), [palettes.light.bold_text, palettes.light.italic_text, palettes.light.delete_text, palettes.light.marked_text, palettes.light.comment_text].map(rgb));
  await page.evaluate(async () => {
    const view = app.workspace.activeLeaf.view;
    await view.setState({ ...view.getState(), mode: 'source' }, { history: false });
  });
  await settings({ visibleSyntax: false, colorTheme: 'host' });
  check('disabling visible Markdown restores the previous editor mode', await sourceMode(), originalMode);
  check('host theme removes all palette overrides', await page.evaluate(() => {
    const root = app.workspace.activeLeaf.view.contentEl;
    return { class: root.classList.contains('effie-colors'), value: root.style.getPropertyValue('--effie-bold-text') };
  }), { class: false, value: '' });
  await settings({ colorTheme: 'light' });
  check('palette works independently in normal Live Preview', {
    source: await sourceMode(), colors: await colors()
  }, {
    source: originalMode, colors: {
      background: rgb(palettes.light.background), bold: rgb(palettes.light.bold_text), italic: rgb(palettes.light.italic_text),
      strike: rgb(palettes.light.delete_text), mark: rgb(palettes.light.marked_text), comment: rgb(palettes.light.comment_text)
    }
  });
  await settings({ colorTheme: 'host' });
  await page.evaluate(() => app.commands.executeCommandById('effie-compatible:visible-syntax'));
  await page.waitForFunction(() => app.plugins.plugins['effie-compatible'].settings.visibleSyntax && app.workspace.activeLeaf.view.getState().source === true);
  await page.evaluate(() => app.commands.executeCommandById('effie-compatible:visible-syntax'));
  await page.waitForFunction(() => !app.plugins.plugins['effie-compatible'].settings.visibleSyntax && app.workspace.activeLeaf.view.getState().source === false);
  check('visible Markdown command toggles on and restores the host mode', await sourceMode(), originalMode);
  await page.evaluate(async () => {
    const view = app.workspace.activeLeaf.view;
    await view.setState({ ...view.getState(), source: true }, { history: false });
  });
  await settings({ visibleSyntax: true });
  await settings({ visibleSyntax: false });
  check('an originally selected Source mode is preserved', await sourceMode(), true);
  await page.evaluate(async () => {
    const view = app.workspace.activeLeaf.view;
    await view.setState({ ...view.getState(), source: false }, { history: false });
  });
  await settings({ visibleSyntax: true, colorTheme: 'nord' });
  const split = await page.evaluate(async () => {
    const primary = app.workspace.activeLeaf;
    const leaf = app.workspace.getLeaf('split');
    await leaf.openFile(app.vault.getAbstractFileByPath('Test.md'));
    window.effieTestPrimary = primary;
    window.effieTestSplit = leaf;
    return true;
  });
  assert.ok(split);
  await sleep(200);
  check('new split editors receive visible syntax and palette', await page.evaluate(() => ({
    source: window.effieTestSplit.view.getState().source,
    palette: window.effieTestSplit.view.contentEl.style.getPropertyValue('--effie-bold-text')
  })), { source: true, palette: palettes.nord.bold_text });
  await page.evaluate(() => {
    window.effieTestSplit.detach();
    app.workspace.setActiveLeaf(window.effieTestPrimary, { focus: true });
    delete window.effieTestSplit;
    delete window.effieTestPrimary;
  });
  await settings({ typewriter: true });
  await reset(Array.from({ length: 55 }, (_, i) => `Line ${i + 1} **bold** ++comment++`).join('\n'));
  await page.keyboard.type(' centered');
  await sleep(250);
  const centered = () => page.evaluate(() => {
    const cm = app.workspace.activeLeaf.view.editor.cm;
    const cursor = cm.coordsAtPos(cm.state.selection.main.head);
    const scroll = cm.scrollDOM.getBoundingClientRect();
    return {
      distance: Math.abs((cursor.top + cursor.bottom - scroll.top - scroll.bottom) / 2),
      padding: parseFloat(getComputedStyle(cm.contentDOM).paddingTop),
      height: cm.scrollDOM.clientHeight
    };
  });
  let measure = await centered();
  check('typewriter centers actual typed text', measure.distance < 3, true);
  check('typewriter padding follows pane height', Math.abs(measure.padding - measure.height / 2) < 1, true);
  await page.keyboard.press('Control+Home');
  await sleep(200);
  measure = await centered();
  check('typewriter centers keyboard navigation at the first line', measure.distance < 3, true);
  await page.evaluate(() => { app.workspace.activeLeaf.view.editor.cm.scrollDOM.style.maxHeight = '260px'; });
  await sleep(200);
  await page.keyboard.press('ArrowDown');
  await sleep(150);
  measure = await centered();
  check('typewriter recomputes padding and center after a pane resize', Math.abs(measure.padding - measure.height / 2) < 1 && measure.distance < 3, true);
  await page.evaluate(() => { app.workspace.activeLeaf.view.editor.cm.scrollDOM.style.maxHeight = ''; });
  await settings({ typewriter: false });
  check('disabling typewriter removes editor class and inline padding', await page.evaluate(() => {
    const cm = app.workspace.activeLeaf.view.editor.cm;
    return { enabled: cm.dom.classList.contains('effie-typewriter'), padding: cm.dom.style.getPropertyValue('--effie-typewriter-padding') };
  }), { enabled: false, padding: '' });
  await reset('undo');
  await sleep(600);
  await page.keyboard.type(' edit');
  await settings({ visibleSyntax: false, colorTheme: 'host' });
  await page.keyboard.press('Control+z');
  check('appearance switches preserve edit undo history', await page.evaluate(() => app.workspace.activeLeaf.view.editor.getValue()), 'undo');
  await reset(text);
  await settings({ visibleSyntax: true, colorTheme: 'light', typewriter: true });
  await page.evaluate(async () => { await app.plugins.disablePlugin('effie-compatible'); });
  await sleep(120);
  check('unloading restores mode and removes all appearance overrides', await page.evaluate(() => {
    const view = app.workspace.activeLeaf.view;
    const cm = view.editor.cm;
    return { source: view.getState().source, classes: [...view.contentEl.classList].filter(c => c.startsWith('effie-')), variable: view.contentEl.style.getPropertyValue('--effie-background'), typewriter: cm.dom.classList.contains('effie-typewriter'), padding: cm.dom.style.getPropertyValue('--effie-typewriter-padding') };
  }), { source: false, classes: [], variable: '', typewriter: false, padding: '' });
  await page.evaluate(async () => { await app.plugins.enablePlugin('effie-compatible'); });
  await sleep(150);
  check('visible Markdown and palette settings survive plugin reload', await page.evaluate(() => {
    const view = app.workspace.activeLeaf.view;
    const settings = app.plugins.plugins['effie-compatible'].settings;
    return { enabled: settings.visibleSyntax, colorTheme: settings.colorTheme, source: view.getState().source };
  }), { enabled: true, colorTheme: 'light', source: true });
  await settings({ visibleSyntax: false, colorTheme: 'host', typewriter: false });
}

export async function benchmarkWriting({ page, reset }) {
  const saved = await page.evaluate(() => {
    const s = app.plugins.plugins['effie-compatible'].settings;
    return { visibleSyntax: s.visibleSyntax, colorTheme: s.colorTheme, typewriter: s.typewriter };
  });
  const document = Array.from({ length: 400 }, (_, i) => `${i % 7 === 0 ? '- [ ] ' : i % 5 === 0 ? '- ' : ''}Line ${i + 1} **bold** _italic_ ~~strike~~ ==mark== ++comment++`).join('\n');
  const input = 'writing benchmark 0123456789';
  const results = [];
  try {
    for (const [name, patch] of [
      ['host-default', { visibleSyntax: false, colorTheme: 'host', typewriter: false }],
      ['visible-light', { visibleSyntax: true, colorTheme: 'light', typewriter: false }],
      ['visible-light-typewriter', { visibleSyntax: true, colorTheme: 'light', typewriter: true }]
    ]) {
      await page.evaluate(async patch => {
        const plugin = app.plugins.plugins['effie-compatible'];
        Object.assign(plugin.settings, patch);
        await plugin.saveSettings();
      }, patch);
      const samples = [];
      for (let i = 0; i < 3; i++) {
        await reset(document);
        const start = performance.now();
        await page.keyboard.type(input);
        await page.evaluate(() => new Promise(resolve => requestAnimationFrame(resolve)));
        samples.push(Math.round((performance.now() - start) * 100) / 100);
      }
      const ordered = [...samples].sort((a, b) => a - b);
      results.push({ name, lines: 400, documentChars: document.length, inputChars: input.length, samplesMs: samples, medianMsPerChar: Math.round(ordered[1] / input.length * 100) / 100 });
    }
  } finally {
    await page.evaluate(async saved => {
      const plugin = app.plugins.plugins['effie-compatible'];
      Object.assign(plugin.settings, saved);
      await plugin.saveSettings();
    }, saved);
  }
  return { method: 'Playwright keyboard.type wall-clock through the next animation frame; includes CDP/driver overhead; same host and document, three samples per mode', results };
}
