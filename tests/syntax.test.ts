import assert from 'node:assert/strict';
import { test } from 'node:test';
import { applyEdits, clearFormatting, commentMarkerRoles, conversionEdits, DEFAULT_CONVERSION, findPairs } from '../src/syntax';

const convert = (text: string) => applyEdits(text, conversionEdits(text, [{ from: 0, to: text.length }]));

test('Effie guide syntax maps to native Markdown while comments remain byte-for-byte', () => {
  assert.equal(convert('给文字加::标注::、++评论++和 **粗体**。'), '给文字加==标注==、++评论++和 **粗体**。');
  assert.equal(convert('%% 注释一\n%% 注释二'), '> [!note] 注释\n> 注释一\n> 注释二');
  assert.equal(convert('`` #include <stdio.h>\n`` int main() {\n``     return 0;\n`` }'), '```\n#include <stdio.h>\nint main() {\n    return 0;\n}\n```');
});

test('typed annotation and code prefixes provide a cursor inside the new block', () => {
  const code = conversionEdits('`` ', [{ from: 2, to: 3 }], DEFAULT_CONVERSION, true)[0];
  assert.equal(code.insert, '```\n\n```');
  assert.equal(code.cursor, 4);
  const note = conversionEdits('%% ', [{ from: 2, to: 3 }], DEFAULT_CONVERSION, true)[0];
  assert.equal(note.insert, '> [!note] 注释\n> ');
  assert.equal(note.cursor, note.insert.length);
});

test('existing Effie blocks are not converted by an ordinary character typed in their body', () => {
  assert.deepEqual(conversionEdits('%% old text', [{ from: 10, to: 11 }], DEFAULT_CONVERSION, true), []);
  assert.deepEqual(conversionEdits('`` old text', [{ from: 10, to: 11 }], DEFAULT_CONVERSION, true), []);
});

for (const sample of [
  '`::literal:: ++literal++`',
  '```js\n::literal:: ++literal++\n%% comment\n`` code\n```',
  '~~~\n::literal:: ++literal++\n~~~',
  '> ```\n> ::literal:: ++literal++\n> ```',
  '- ```\n  ::literal:: ++literal++\n  ```',
  '    ::literal:: ++literal++',
  '---\nkey: ::literal:: ++literal++\n---',
  '\\::literal:: \\++literal++',
  '[::literal:: ++literal++](https://example.com/::test::)',
  'https://example.com/::literal::/++literal++',
  '[[::literal:: ++literal++]]',
  '$::literal:: ++literal++$',
  '$$\n::literal:: ++literal++\n$$',
  '%%\n::literal:: ++literal++\n%%',
  '%% ::literal:: ++literal++ %%',
  '<div>\n::literal:: ++literal++\n</div>'
]) {
  test(`protected Markdown remains unchanged: ${JSON.stringify(sample)}`, () => {
    assert.equal(convert(sample), sample);
    assert.equal(findPairs(sample, '++').length, 0);
  });
}

test('open frontmatter and unclosed native comments stay protected', () => {
  assert.equal(convert('---\nx: ::literal::'), '---\nx: ::literal::');
  assert.equal(convert('%%\n::literal::'), '%%\n::literal::');
});

test('indented list items remain supported', () => {
  assert.equal(convert('- root\n    - ::child:: ++comment++'), '- root\n    - ==child== ++comment++');
  assert.equal(findPairs('- root\n    - ::child:: ++comment++', '++').length, 1);
});

test('literal punctuation, unclosed and crossed spans are preserved', () => {
  for (const value of ['C++ and std::value::', ':::literal:::', '::unclosed', '++unclosed', ':: ++', '::highlight ++ crossed:: comment++']) {
    assert.equal(convert(value), value);
  }
});

test('highlight conversion preserves outer whitespace and ambiguous equals', () => {
  assert.equal(convert(':: padded ::'), ' ==padded== ');
  assert.equal(convert('::a==b::'), '::a==b::');
  assert.equal(convert(':: ::'), ':: ::');
});

test('conversion only touches the requested span', () => {
  const text = '::first::\n::second::';
  const edits = conversionEdits(text, [{ from: 10, to: text.length }]);
  assert.equal(applyEdits(text, edits), '::first::\n==second==');
});

test('individual conversion switches are respected', () => {
  const text = '::highlight::\n%% note\n`` code';
  assert.equal(applyEdits(text, conversionEdits(text, [{ from: 0, to: text.length }], {
    ...DEFAULT_CONVERSION, highlights: false, annotations: false, codeBlocks: false
  })), text);
  const hidden = '%% ::native hidden::';
  assert.equal(applyEdits(hidden, conversionEdits(hidden, [{ from: 0, to: hidden.length }], {
    ...DEFAULT_CONVERSION, annotations: false
  })), hidden);
});

test('generated fences are longer than any backticks in the code', () => {
  assert.equal(convert('`` print("```")'), '````\nprint("```")\n````');
});

test('source marker roles retain Markdown escapes in reading view', () => {
  assert.deepEqual(commentMarkerRoles('\\++literal++ and ++**styled** comment++'), ['literal', 'literal', 'open', 'close']);
  assert.deepEqual(commentMarkerRoles('C++ and ++note++ `++code++`'), ['literal', 'open', 'close']);
});

test('highlights inside converted annotations use native syntax, inline code remains literal', () => {
  assert.equal(convert('%% ::标注:: 和 `::代码::` ++评论++'), '> [!note] 注释\n> ==标注== 和 `::代码::` ++评论++');
});

test('clear formatting removes parsed delimiters but keeps words, escapes and code content', () => {
  assert.equal(clearFormatting('# 标题\n**粗体** 与 *斜体* ~~删除~~ ==标注== ++评论++ `a*b`'), '标题\n粗体 与 斜体 删除 标注 评论 a*b');
  assert.equal(clearFormatting('2*3 \\*literal\\* [link](https://example.com)'), '2*3 \\*literal\\* [link](https://example.com)');
});
