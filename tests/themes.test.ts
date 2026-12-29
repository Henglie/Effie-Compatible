import assert from 'node:assert/strict';
import test from 'node:test';
import { isColorTheme, PALETTE_NAMES, paletteFor, type PaletteId } from '../src/themes';

const expected = {
  light: ['#fcfcfc', '#bd387d', '#dc9c0a', '#c4c2c2'],
  dark: ['#181a1b', '#ca8748', '#e8c05f', '#666666'],
  'solarized-light': ['#fdf6e3', '#c1467f', '#6d73bf', '#96a1a1'],
  'solarized-dark': ['#002b35', '#af3475', '#ad9757', '#4d5c60'],
  'summer-rain': ['#f3faf8', '#5570cb', '#fb8500', '#cbc7cc'],
  dracula: ['#232425', '#cb7932', '#d6bf54', '#818182'],
  'ayu-light': ['#fbfcfd', '#ff7e01', '#b68b04', '#a7acb0'],
  'ayu-dark': ['#263244', '#e1786f', '#f0c826', '#a7acb0'],
  'deep-sea': ['#eff0f1', '#117893', '#fd823f', '#a09d9c'],
  nord: ['#2e3440', '#9db787', '#b28dab', '#57647a']
};

for (const id of Object.keys(expected) as PaletteId[]) {
  test(`${id} matches native Effie 7.6.1 background / bold / italic / strikethrough constants`, () => {
    const colors = paletteFor(id, false)!;
    assert.deepEqual([colors.background, colors.bold_text, colors.italic_text, colors.delete_text], expected[id]);
    assert.equal(Object.keys(colors).length, 25);
    for (const value of Object.values(colors)) assert.match(value, /^#[0-9a-f]{6}$/);
    assert.equal(paletteFor(id, true), colors);
    assert.ok(PALETTE_NAMES[id]);
  });
}

test('host theme adds no palette, auto follows host brightness', () => {
  assert.equal(paletteFor('host', false), null);
  assert.equal(paletteFor('host', true), null);
  assert.equal(paletteFor('auto', false), paletteFor('light', false));
  assert.equal(paletteFor('auto', true), paletteFor('dark', true));
});

test('palette IDs reject invalid settings and object prototype keys', () => {
  for (const value of [undefined, null, true, 42, {}, '', 'constructor', '__proto__', 'toString', 'unknown']) assert.equal(isColorTheme(value), false);
  for (const value of ['host', 'auto', ...Object.keys(expected)]) assert.equal(isColorTheme(value), true);
});
