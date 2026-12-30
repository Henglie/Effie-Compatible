import assert from 'node:assert/strict';
import test from 'node:test';
import { mathSpans, richBlocks, richSpans, tableBlocks } from '../src/rich';

const summary = (text: string) => richSpans(text).map(span => {
  const source = text.slice(span.from, span.to);
  if (span.kind === 'link') return { kind: span.kind, source, text: span.text, url: span.url, title: span.title };
  if (span.kind === 'image') return { kind: span.kind, source, alt: span.alt, url: span.url, title: span.title };
  if (span.kind === 'math') return { kind: span.kind, source, latex: span.latex, display: span.display, block: span.block };
  return { kind: span.kind, source, embed: span.embed, target: span.target, subpath: span.subpath, alias: span.alias, width: span.width, height: span.height };
});

test('markdown links and images expose text, destination and optional title', () => {
  const text = 'see [外部链接](https://example.com "标题") and [内部](Test.md) and ![示例图片](pic.png "图题")';
  assert.deepEqual(summary(text), [
    { kind: 'link', source: '[外部链接](https://example.com "标题")', text: '外部链接', url: 'https://example.com', title: '标题' },
    { kind: 'link', source: '[内部](Test.md)', text: '内部', url: 'Test.md', title: undefined },
    { kind: 'image', source: '![示例图片](pic.png "图题")', alt: '示例图片', url: 'pic.png', title: '图题' }
  ]);
});

test('angle-bracket destinations and formatted link text are supported', () => {
  const text = '[**粗体** 文本](<a b.png>) and [](empty.md)';
  assert.deepEqual(summary(text), [
    { kind: 'link', source: '[**粗体** 文本](<a b.png>)', text: '**粗体** 文本', url: 'a b.png', title: undefined },
    { kind: 'link', source: '[](empty.md)', text: '', url: 'empty.md', title: undefined }
  ]);
});

test('wikilinks, aliases, headings and image embeds with size are parsed', () => {
  const text = '[[Note]] [[Note|别名]] [[Note#标题|带标题]] [[Note#标题]] ![[pic.png]] ![[pic.png|300]] ![[pic.png|320x200]]';
  assert.deepEqual(summary(text), [
    { kind: 'wiki', source: '[[Note]]', embed: false, target: 'Note', subpath: '', alias: '', width: undefined, height: undefined },
    { kind: 'wiki', source: '[[Note|别名]]', embed: false, target: 'Note', subpath: '', alias: '别名', width: undefined, height: undefined },
    { kind: 'wiki', source: '[[Note#标题|带标题]]', embed: false, target: 'Note', subpath: '标题', alias: '带标题', width: undefined, height: undefined },
    { kind: 'wiki', source: '[[Note#标题]]', embed: false, target: 'Note', subpath: '标题', alias: '', width: undefined, height: undefined },
    { kind: 'wiki', source: '![[pic.png]]', embed: true, target: 'pic.png', subpath: '', alias: '', width: undefined, height: undefined },
    { kind: 'wiki', source: '![[pic.png|300]]', embed: true, target: 'pic.png', subpath: '', alias: '', width: 300, height: undefined },
    { kind: 'wiki', source: '![[pic.png|320x200]]', embed: true, target: 'pic.png', subpath: '', alias: '', width: 320, height: 200 }
  ]);
});

test('code, inline code, properties, math, comments and escapes are never turned into links or images', () => {
  const text = [
    '---',
    'link: "[prop](https://example.com)"',
    '---',
    '',
    '`[code](https://example.com) ![[pic.png]]`',
    '',
    '```md',
    '[fence](https://example.com)',
    '```',
    '',
    '$[math](https://example.com)$',
    '',
    '%% [hidden](https://example.com) %%',
    '',
    '\\[escaped](not-a-url) \\![[pic.png]]'
  ].join('\n');
  assert.deepEqual(summary(text), [
    { kind: 'math', source: '$[math](https://example.com)$', latex: '[math](https://example.com)', display: false, block: false }
  ]);
});

test('reference links, images nested in links and unterminated wikilinks are skipped', () => {
  const text = '[ref][1] [![alt](pic.png)](https://example.com) [[open\n\n[1]: https://example.com';
  assert.deepEqual(summary(text), []);
});

test('links inside comments and bold formatting are still found', () => {
  const text = '++评论 [链接](https://example.com)++ **粗体 [链接](https://example.com)**';
  assert.deepEqual(summary(text).map(span => span.kind), ['link', 'link']);
});

test('angle-bracket autolinks and bare URLs become external links with their own text', () => {
  const text = '<https://a.example> <user@example.com> https://b.example/path?q=1 mailto:x@y.com www.example.com';
  assert.deepEqual(summary(text), [
    { kind: 'link', source: '<https://a.example>', text: 'https://a.example', url: 'https://a.example', title: undefined },
    { kind: 'link', source: '<user@example.com>', text: 'user@example.com', url: 'mailto:user@example.com', title: undefined },
    { kind: 'link', source: 'https://b.example/path?q=1', text: 'https://b.example/path?q=1', url: 'https://b.example/path?q=1', title: undefined },
    { kind: 'link', source: 'mailto:x@y.com', text: 'mailto:x@y.com', url: 'mailto:x@y.com', title: undefined },
    { kind: 'link', source: 'www.example.com', text: 'www.example.com', url: 'https://www.example.com', title: undefined }
  ]);
});

test('bare URLs leave trailing CJK punctuation outside the link', () => {
  const text = '见 https://b.example/path，然后看 https://c.example。';
  assert.deepEqual(summary(text), [
    { kind: 'link', source: 'https://b.example/path', text: 'https://b.example/path', url: 'https://b.example/path', title: undefined },
    { kind: 'link', source: 'https://c.example', text: 'https://c.example', url: 'https://c.example', title: undefined }
  ]);
});

test('URLs inside links, code, comments and reference definitions are not duplicated', () => {
  const text = '[text](https://inside.example) `https://code.example` %% https://comment.example %%\n\n[1]: https://ref.example';
  assert.deepEqual(summary(text), [{ kind: 'link', source: '[text](https://inside.example)', text: 'text', url: 'https://inside.example', title: undefined }]);
});

test('rich spans are sorted and never overlap', () => {
  const text = '[[A]] then [b](B.md) then ![c](c.png) and ![[d.png]]';
  const spans = richSpans(text);
  assert.equal(spans.length, 4);
  for (let i = 1; i < spans.length; i++) assert.ok(spans[i - 1].to <= spans[i].from);
});

test('inline and mid-line display math expose their LaTeX source', () => {
  const text = '行内 $a^2 + b^2 = c^2$ 与 $$x^2$$ 结束';
  assert.deepEqual(summary(text), [
    { kind: 'math', source: '$a^2 + b^2 = c^2$', latex: 'a^2 + b^2 = c^2', display: false, block: false },
    { kind: 'math', source: '$$x^2$$', latex: 'x^2', display: true, block: false }
  ]);
});

test('display math on its own lines becomes a block instead of an inline span', () => {
  const text = '前\n\n$$\n\\int_0^1 x^2 \\, dx = \\frac{1}{3}\n$$\n\n后';
  assert.deepEqual(summary(text), []);
  const blocks = richBlocks(text);
  assert.equal(blocks.length, 1);
  const block = blocks[0];
  assert.equal(block.kind, 'math');
  assert.equal(block.kind === 'math' ? block.latex : '', '\\int_0^1 x^2 \\, dx = \\frac{1}{3}');
  assert.equal(text.slice(block.lineFrom, block.lineTo), '$$\n\\int_0^1 x^2 \\, dx = \\frac{1}{3}\n$$');
});

test('currency, escaped dollars, unclosed delimiters and code are not math', () => {
  const text = '价格 $5 和 $10，公式 $x$，转义 \\$y\\$，代码 `$z$` 与 $$ 未闭合';
  assert.deepEqual(summary(text), [{ kind: 'math', source: '$x$', latex: 'x', display: false, block: false }]);
  assert.deepEqual(mathSpans('$a\nb$'), []);
  assert.deepEqual(mathSpans('$x$10'), []);
  assert.deepEqual(mathSpans('$ x$ 与 $x $'), []);
});

test('math inside properties, comments, links and fences stays literal', () => {
  const text = [
    '---',
    'formula: "$a$"',
    '---',
    '',
    '```tex',
    '$$x$$',
    '```',
    '',
    '%% $hidden$ %%',
    '',
    '[链接 $notmath$](https://example.com/$x$)'
  ].join('\n');
  assert.deepEqual(summary(text), [
    { kind: 'link', source: '[链接 $notmath$](https://example.com/$x$)', text: '链接 $notmath$', url: 'https://example.com/$x$', title: undefined }
  ]);
});

test('links inside inline math stay blocked and math inside comments is still found', () => {
  const text = '$[a](https://inside.example)$ 与 ++评论 $m$++';
  assert.deepEqual(summary(text), [
    { kind: 'math', source: '$[a](https://inside.example)$', latex: '[a](https://inside.example)', display: false, block: false },
    { kind: 'math', source: '$m$', latex: 'm', display: false, block: false }
  ]);
});

test('GFM tables expose source, alignment and cell ranges', () => {
  const text = '| 列 A | 列 B | 列 C |\n|:---|:---:|---:|\n| 1 | **粗** | `a` |\n| x \\| y | [链接](https://e.com) | 3 |';
  const tables = tableBlocks(text);
  assert.equal(tables.length, 1);
  const [table] = tables;
  assert.equal(table.source, text);
  assert.deepEqual(table.align, ['left', 'center', 'right']);
  assert.deepEqual(table.rows.map(row => row.cells.map(cell => text.slice(cell.from, cell.to))), [
    ['列 A', '列 B', '列 C'],
    ['1', '**粗**', '`a`'],
    ['x \\| y', '[链接](https://e.com)', '3']
  ]);
  assert.equal(table.lineFrom, 0);
  assert.equal(table.lineTo, text.length);
});

test('tables inside code, quotes or lists stay source; header-only tables still render', () => {
  assert.deepEqual(tableBlocks('```md\n| a | b |\n|---|---|\n| 1 | 2 |\n```'), []);
  assert.deepEqual(tableBlocks('> | a | b |\n> |---|---|\n> | 1 | 2 |'), []);
  assert.deepEqual(tableBlocks('- | a | b |\n  |---|---|\n  | 1 | 2 |'), []);
  assert.equal(tableBlocks('| a | b |\n| --- | --- |').length, 1);
  assert.equal(tableBlocks('a | b\n--- | ---\n1 | 2')[0]?.align.length, 2);
});

test('rich blocks list tables and display math in source order without overlap', () => {
  const text = '| a | b |\n|---|---|\n| 1 | 2 |\n\n$$\nx\n$$\n';
  const blocks = richBlocks(text);
  assert.deepEqual(blocks.map(block => block.kind), ['table', 'math']);
  assert.ok(blocks[0].lineTo < blocks[1].lineFrom);
});

test('overlapping rich spans keep the outer construct', () => {
  const text = '[[Note|$x$]] and $y$';
  assert.deepEqual(summary(text), [
    { kind: 'wiki', source: '[[Note|$x$]]', embed: false, target: 'Note', subpath: '', alias: '$x$', width: undefined, height: undefined },
    { kind: 'math', source: '$y$', latex: 'y', display: false, block: false }
  ]);
});
