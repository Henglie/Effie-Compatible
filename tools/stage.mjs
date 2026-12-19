import { copyFile, mkdir, readFile, readdir, stat } from 'node:fs/promises';
import { createHash } from 'node:crypto';
import path from 'node:path';

const manifest = JSON.parse(await readFile('manifest.json', 'utf8'));
const pkg = JSON.parse(await readFile('package.json', 'utf8'));
const files = JSON.parse(await readFile('release-files.json', 'utf8')).plugin;
if (manifest.version !== pkg.version) throw new Error('Version mismatch');
if (!Array.isArray(files) || files.some(file => path.basename(file) !== file)) throw new Error('Invalid plugin file whitelist');
for (const file of files) await stat(file);
const target = path.join('build', manifest.id);
await mkdir(target, { recursive: true });
const existing = await readdir(target);
if (existing.some(file => !files.includes(file))) throw new Error(`Unexpected files in ${target}; preserve them before staging`);
for (const file of files) await copyFile(file, path.join(target, file));
const hashes = {};
for (const file of files) {
  const source = await readFile(file);
  const output = await readFile(path.join(target, file));
  if (!source.equals(output)) throw new Error(`Staging mismatch: ${file}`);
  hashes[file] = { bytes: output.length, sha256: createHash('sha256').update(output).digest('hex') };
}
const installed = JSON.parse(await readFile(path.join(target, 'manifest.json'), 'utf8'));
if (installed.version !== manifest.version) throw new Error('Staged manifest mismatch');
console.log(JSON.stringify({ target, version: installed.version, files: hashes }, null, 2));
