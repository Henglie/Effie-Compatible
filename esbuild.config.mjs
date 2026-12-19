import { context } from 'esbuild';
import { readFile } from 'node:fs/promises';

const manifest = JSON.parse(await readFile('manifest.json', 'utf8'));
const pkg = JSON.parse(await readFile('package.json', 'utf8'));
if (manifest.version !== pkg.version) throw new Error('Version mismatch: manifest.json / package.json');

const build = await context({
  entryPoints: ['src/main.ts'],
  bundle: true,
  external: ['obsidian', '@codemirror/*'],
  format: 'cjs',
  target: 'es2018',
  minify: !process.argv.includes('--watch'),
  sourcemap: process.argv.includes('--watch') ? 'inline' : false,
  outfile: 'main.js',
  banner: { js: '/* Effie Compatible | Copyright 2026 Henglie | Apache-2.0; see LICENSE and NOTICE */' },
  logLevel: 'info'
});
if (process.argv.includes('--watch')) await build.watch();
else {
  await build.rebuild();
  await build.dispose();
}
