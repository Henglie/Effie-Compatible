import palettes from './palettes.json';

export type PaletteId = keyof typeof palettes;
export type ColorTheme = 'host' | 'auto' | PaletteId;
export const PALETTE_NAMES: Record<PaletteId, string> = {
  light: 'Effie Light', dark: 'Effie Dark',
  'solarized-light': 'Solarized Light', 'solarized-dark': 'Solarized Dark',
  'summer-rain': 'Summer Rain', dracula: 'Dracula',
  'ayu-light': 'Ayu Light', 'ayu-dark': 'Ayu Dark', 'deep-sea': 'Deep Sea', nord: 'Nord'
};
export function isColorTheme(value: unknown): value is ColorTheme {
  return value === 'host' || value === 'auto' || (typeof value === 'string' && Object.hasOwnProperty.call(palettes, value));
}
export function paletteFor(theme: ColorTheme, dark: boolean): typeof palettes.light | null {
  return theme === 'host' ? null : palettes[theme === 'auto' ? (dark ? 'dark' : 'light') : theme];
}
