import fs from 'node:fs/promises';
import path from 'node:path';
import { createHash } from 'node:crypto';
import { fileURLToPath } from 'node:url';
import { parseAst } from 'rollup/parseAst';

const repository = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const problems = [], notices = [];
const requireThat = (condition, message) => { if (!condition) problems.push(message); };
const sha256 = value => createHash('sha256').update(value).digest('hex');
const manifest = JSON.parse(await fs.readFile(path.join(repository, 'simverse.game.json'), 'utf8'));
requireThat(manifest.schemaVersion === 1 && manifest.enabled === true, 'The root SimVerse manifest must use enabled schemaVersion 1');
requireThat(manifest.source?.type === 'directory' && manifest.source.root === 'dist' && manifest.source.entry === 'index.html', 'SimVerse must import the ready-built dist/index.html directory');
const output = path.join(repository, 'dist');

async function walk(directory) {
  const result = [];
  for (const entry of await fs.readdir(directory, { withFileTypes: true })) {
    const target = path.join(directory, entry.name);
    requireThat(!entry.isSymbolicLink(), `Studio cannot import a symlink: ${target}`);
    if (entry.isDirectory()) result.push(...await walk(target));
    else if (entry.isFile()) result.push(target);
  }
  return result;
}
const files = await walk(output), paths = new Set(files.map(file => path.relative(output, file).split(path.sep).join('/')));
requireThat(paths.has('index.html'), 'Missing dist/index.html');
requireThat(files.length <= 512, `Studio directory packages allow at most 512 files; found ${files.length}`);
requireThat(!files.some(file => file.endsWith('.map')), 'Do not ship source maps in the Studio package');
let totalBytes = 0;

function localReference(from, raw) {
  const value = raw.trim().replace(/[?#].*$/, '');
  if (!value || /^(data:|blob:|#)/i.test(value)) return;
  if (/^(https?:|\/\/)/i.test(value)) { problems.push(`${from} loads an external asset: ${value}`); return; }
  if (/^[a-z]+:/i.test(value)) { problems.push(`${from} loads an unsupported asset URL: ${value}`); return; }
  const resolved = value.startsWith('/') ? value.slice(1) : path.posix.normalize(path.posix.join(path.posix.dirname(from), value));
  requireThat(!resolved.startsWith('../') && paths.has(decodeURIComponent(resolved)), `${from} references a missing packaged asset: ${value}`);
}

function moduleReferences(from, source) {
  // Match the host's literal-local module contract using Vite's installed
  // parser; a regex cannot distinguish executable imports from string content.
  const pending = [parseAst(source)];
  while (pending.length) {
    const node = pending.pop();
    if (!node || typeof node !== 'object') continue;
    if (['ImportDeclaration', 'ExportNamedDeclaration', 'ExportAllDeclaration', 'ImportExpression'].includes(node.type) && node.source) {
      const reference = node.source.type === 'Literal' && typeof node.source.value === 'string' ? node.source.value : null;
      requireThat(reference !== null, `${from} contains a nonliteral dynamic import unsupported by Studio`);
      if (reference !== null) {
        requireThat(/^(?:\.{1,2}\/|\/)/.test(reference), `${from} contains a bare or external module import unsupported by Studio: ${reference}`);
        localReference(from, reference);
      }
    }
    for (const value of Object.values(node)) {
      if (Array.isArray(value)) pending.push(...value);
      else if (value && typeof value === 'object') pending.push(value);
    }
  }
}

for (const file of files) {
  const relative = path.relative(output, file).split(path.sep).join('/'), bytes = await fs.readFile(file);
  totalBytes += bytes.length;
  requireThat(bytes.length <= 16 * 1024 * 1024, `Asset exceeds the normal Studio 16 MiB file limit: ${relative}`);
  if (/\.(html|css|js)$/.test(file)) {
    const source = bytes.toString('utf8');
    if (file.endsWith('.html')) {
      for (const match of source.matchAll(/<(?:script|img|video|source)\b[^>]*\bsrc\s*=\s*["']([^"']+)["']/gi)) localReference(relative, match[1]);
      for (const match of source.matchAll(/<link\b[^>]*\bhref\s*=\s*["']([^"']+)["']/gi)) localReference(relative, match[1]);
      requireThat(!/https?:\/\/[^"'\s]*(?:cdn|googleapis|gstatic)/i.test(source), 'Entry HTML depends on a remote CDN');
      requireThat(!/<link\b[^>]*\brel=["']modulepreload["']/i.test(source), 'Disable Vite modulePreload: Studio rewrites static imports but does not rewrite preload hints');
    } else if (file.endsWith('.css')) {
      for (const match of source.matchAll(/url\(\s*["']?([^"')]+)["']?\s*\)/gi)) localReference(relative, match[1]);
      requireThat(!/@import\b/i.test(source), `${relative} contains a CSS @import unsupported by Studio; bundle CSS first`);
    } else if (!relative.endsWith('sw.js')) {
      try { moduleReferences(relative, source); }
      catch (error) { problems.push(`${relative} cannot be parsed as a JavaScript module: ${error.message}`); }
      requireThat(!/\bfetch\(\s*["']https?:\/\//.test(source), `${relative} fetches a runtime network dependency`);
    }
  }
}
requireThat(totalBytes <= 64 * 1024 * 1024, 'Package exceeds 64 MiB; review Studio import limits before delivery');
requireThat(files.some(file => file.endsWith('.woff2')), 'No bundled fonts found');

const propsPath = path.join(output, 'assets/breakfast-props.glb');
try {
  const bytes = await fs.readFile(propsPath);
  requireThat(bytes.readUInt32LE(0) === 0x46546c67 && bytes.readUInt32LE(4) === 2, 'Breakfast props are not a valid glTF 2 GLB');
  requireThat(bytes.readUInt32LE(8) === bytes.length, 'Breakfast GLB size header is invalid');
  const jsonSize = bytes.readUInt32LE(12), gltf = JSON.parse(bytes.subarray(20, 20 + jsonSize).toString('utf8').trim());
  const names = new Set((gltf.nodes || []).map(node => node.name));
  const anchors = ['Egg.Support', 'Grip.Pan.L', 'Pan.FoodSurface', 'Grip.Plate.Underside.R', 'Plate.Center', 'Ticket.Pinch', 'Grip.Turner.R', 'Turner.LeadingEdge', 'Turner.Support'];
  for (const anchor of anchors) requireThat(names.has(anchor), `Missing production contact anchor: ${anchor}`);
  for (const image of gltf.images || []) requireThat(image.bufferView !== undefined || image.uri?.startsWith('data:'), 'Breakfast GLB must contain its own ticket textures');
  requireThat((gltf.images || []).length >= 2, 'Both illustrated order-ticket faces must be embedded');
  notices.push(`Breakfast GLB: ${anchors.length} production contact anchors, ${(gltf.images || []).length} embedded images`);
} catch (error) { problems.push(`Breakfast GLB check failed: ${error.message}`); }
requireThat(paths.has('assets/morning-counter-scene.glb'), 'Missing exported café scene');

try {
  const offline = JSON.parse(await fs.readFile(path.join(output, 'offline-manifest.json'), 'utf8'));
  const worker = await fs.readFile(path.join(output, 'sw.js'), 'utf8');
  requireThat(!worker.includes('__BUILD_ID__') && worker.includes(offline.build), 'Service worker was not generated for this build');
  const expected = [...paths].filter(value => value !== 'sw.js' && value !== 'offline-manifest.json').sort();
  requireThat(JSON.stringify(offline.assets.map(a => a.path.replace(/^\.\//, '')).sort()) === JSON.stringify(expected), 'Offline manifest does not cover exactly this build');
  for (const asset of offline.assets) {
    const bytes = await fs.readFile(path.join(output, asset.path));
    requireThat(bytes.length === asset.bytes && sha256(bytes) === asset.sha256, `Offline digest mismatch: ${asset.path}`);
  }
  notices.push(`Offline snapshot: ${offline.assets.length} assets with matching SHA-256 digests`);
} catch (error) { problems.push(`Offline package check failed: ${error.message}`); }

for (const notice of notices) console.log(notice);
console.log(`Studio package: ${files.length} files, ${(totalBytes / 1024 / 1024).toFixed(2)} MiB`);
if (problems.length) { for (const problem of problems) console.error(`FAIL: ${problem}`); process.exitCode = 1; }
else console.log('Package validation passed: local assets, models, fonts, manifest, and offline snapshot');
