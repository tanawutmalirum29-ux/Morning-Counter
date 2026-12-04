import fs from 'node:fs/promises';
import path from 'node:path';
import { createHash } from 'node:crypto';
import { fileURLToPath } from 'node:url';

const repository = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const output = path.join(repository, 'dist');
const sha256 = value => createHash('sha256').update(value).digest('hex');

async function walk(directory) {
  const result = [];
  for (const entry of await fs.readdir(directory, { withFileTypes: true })) {
    const target = path.join(directory, entry.name);
    if (entry.isSymbolicLink()) throw new Error(`Symlink is not a distributable game asset: ${target}`);
    if (entry.isDirectory()) result.push(...await walk(target));
    else if (entry.isFile()) result.push(target);
  }
  return result;
}

const files = (await walk(output)).filter(file => !['sw.js', 'offline-manifest.json'].includes(path.relative(output, file)) && !file.endsWith('.map')).sort();
const entries = [];
for (const file of files) {
  const bytes = await fs.readFile(file);
  entries.push({ path: './' + path.relative(output, file).split(path.sep).join('/'), sha256: sha256(bytes), bytes: bytes.length });
}
if (!entries.some(entry => entry.path === './index.html')) throw new Error('Build the game before generating its offline snapshot');
const build = sha256(JSON.stringify(entries)).slice(0, 20);
const template = await fs.readFile(path.join(repository, 'public/sw.js'), 'utf8');
if (!template.includes('__BUILD_ID__') || !template.includes('/*__PRECACHE__*/ []')) throw new Error('Service worker template markers are missing');
const worker = template.replace('__BUILD_ID__', build).replace('/*__PRECACHE__*/ []', JSON.stringify(entries));
await fs.writeFile(path.join(output, 'sw.js'), worker);
await fs.writeFile(path.join(output, 'offline-manifest.json'), JSON.stringify({ schemaVersion: 1, build, totalBytes: entries.reduce((n, entry) => n + entry.bytes, 0), assets: entries }, null, 2) + '\n');
console.log(`Offline package: ${entries.length} verified assets, ${(entries.reduce((n, entry) => n + entry.bytes, 0) / 1024 / 1024).toFixed(2)} MiB, build ${build}`);
