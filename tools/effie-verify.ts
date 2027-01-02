/** Independent verification of a generated .effie archive. */
import { readFileSync } from 'node:fs';
import { readEffie } from '../src/effie/container';
if (typeof (globalThis as { window?: unknown }).window === 'undefined') {
  (globalThis as { window?: unknown }).window = globalThis;
}

const target = process.argv[2];
if (!target) throw new Error('Usage: tsx tools/effie-verify.ts <file.effie>');
const doc = await readEffie(new Uint8Array(readFileSync(target)));
const includeText = process.argv.includes('--text');
console.log(JSON.stringify({
  sheets: doc.sheets.length,
  lengths: doc.sheets.map(sheet => sheet.content.length),
  hasImage: doc.sheets.some(sheet => sheet.content.includes('![img:')),
  hasTable: doc.sheets.some(sheet => sheet.content.includes('![tbl:')),
  assets: [...doc.assets.keys()].sort(),
  warnings: doc.warnings,
  ...(includeText ? { texts: doc.sheets.map(sheet => sheet.content) } : {})
}));
