import assert from 'node:assert/strict';
import test from 'node:test';
import { structuralBlocks } from '../src/blocks';

const summary = (text: string) => structuralBlocks(text).map(block => ({
  kind: block.kind, source: text.slice(block.from, block.to),
  ...(block.kind === 'task' ? { checked: block.checked, label: block.label, prefix: block.prefix ? text.slice(block.prefix.from, block.prefix.to) : undefined } : {})
}));

test('horizontal rules and list markers are parsed as structure, not rewritten', () => {
  const text = '# Heading\n\n---\n\n- first\n* second\n+ third';
  assert.deepEqual(summary(text), [
    { kind: 'rule', source: '---' }, { kind: 'bullet', source: '-' },
    { kind: 'bullet', source: '*' }, { kind: 'bullet', source: '+' }
  ]);
});

test('tasks cover unchecked, lowercase and uppercase checked status', () => {
  const text = '- [ ] open\n- [x] done\n- [X] also done';
  assert.deepEqual(summary(text), [
    { kind: 'task', source: '[ ]', checked: false, label: 'open', prefix: '- ' },
    { kind: 'task', source: '[x]', checked: true, label: 'done', prefix: '- ' },
    { kind: 'task', source: '[X]', checked: true, label: 'also done', prefix: '- ' }
  ]);
  for (const block of structuralBlocks(text)) {
    assert.equal(block.kind, 'task');
    if (block.kind === 'task') assert.equal(block.checkFrom, block.from + 1);
  }
});

test('nested and quoted tasks remain separate from their parent list item', () => {
  const text = '- parent\n  - [ ] child\n\n> - [ ] quoted';
  assert.deepEqual(summary(text), [
    { kind: 'bullet', source: '-' },
    { kind: 'task', source: '[ ]', checked: false, label: 'child', prefix: '- ' },
    { kind: 'task', source: '[ ]', checked: false, label: 'quoted', prefix: '- ' }
  ]);
});

test('ordered tasks retain their numeric prefix', () => {
  const text = '1. [ ] first\n2. [x] second';
  assert.deepEqual(summary(text), [
    { kind: 'task', source: '[ ]', checked: false, label: 'first', prefix: undefined },
    { kind: 'task', source: '[x]', checked: true, label: 'second', prefix: undefined }
  ]);
});

test('empty tasks with a Markdown separator space are supported', () => {
  assert.deepEqual(summary('- [ ] '), [{ kind: 'task', source: '[ ]', checked: false, label: '', prefix: '- ' }]);
});

for (const [name, text] of [
  ['fenced code', '```md\n---\n- [ ] code\n```'],
  ['indented code', '    ---\n    - [ ] code'],
  ['frontmatter', '---\nitems:\n  - [ ] value\n---'],
  ['open frontmatter', '---\n- [ ] value'],
  ['hidden comments', '%%\n---\n- [ ] hidden\n%%'],
  ['block math', '$$\n---\n- [ ] formula\n$$'],
  ['HTML block', '<div>\n---\n- [ ] html\n</div>'],
  ['escapes and inline code', '\\---\n\n\\- [ ] literal\n\n`- [ ] code`'],
  ['setext heading', 'A heading\n---'],
  ['ordinary punctuation', 'a --- b\n\n-not a list']
]) {
  test(`structural widgets do not reinterpret ${name}`, () => assert.deepEqual(structuralBlocks(text), []));
}

test('standard thematic-break variants and quoted rules are recognized', () => {
  const text = '# Demo\n\n***\n\n___\n\n- - -\n\n> ---';
  assert.deepEqual(structuralBlocks(text).map(block => block.kind), ['rule', 'rule', 'rule', 'rule']);
});

test('multiline task prefixes never replace a line break', () => {
  for (const text of ['-\n  [ ] task', '> -\n>   [ ] task']) {
    const blocks = structuralBlocks(text);
    assert.deepEqual(blocks.map(block => block.kind), ['bullet', 'task']);
    for (const block of blocks) {
      assert.equal(text.slice(block.from, block.to).includes('\n'), false);
      if (block.kind === 'task') assert.equal(block.prefix, undefined);
    }
  }
});

test('task coordinates and labels preserve Unicode and multiline source', () => {
  const text = '序言😀\n\n- [ ] 任务😀 **内容**\n  续行';
  const [task] = structuralBlocks(text);
  assert.equal(task.kind, 'task');
  if (task.kind !== 'task') return;
  assert.equal(text[task.checkFrom], ' ');
  assert.equal(task.label, '任务😀 **内容**');
  const changed = text.slice(0, task.checkFrom) + 'x' + text.slice(task.checkFrom + 1);
  assert.equal(changed, '序言😀\n\n- [x] 任务😀 **内容**\n  续行');
});
