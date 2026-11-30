// Copies the shippable web files into dist/ (the Capacitor `webDir` and the folder to upload to any static host).
//   npm run build:web            -> dist/
//   node tools/build-web.mjs out -> out/
// Shipped: index.html, manifest.webmanifest, sw.js, css/, src/, assets/ (minus assets/raw, contact sheets,
// asset manifests). Not shipped: tests, tools, docs, shots, render-dev.html, node_modules, SPECIMEN_ZERO_HANDOFF.md.
import { cp, rm, mkdir, readFile, readdir, stat } from 'node:fs/promises';
import { join, relative, sep, basename } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = join(fileURLToPath(import.meta.url), '..', '..');
const out = join(root, process.argv[2] || 'dist');
if (out === root) throw new Error('refusing to use the project root as output');

const FILES = ['index.html', 'manifest.webmanifest', 'sw.js'];
const DIRS = ['css', 'src', 'assets'];
const skip = (src) => {
  const rel = relative(root, src).split(sep).join('/');
  if (rel === 'assets/raw' || rel.startsWith('assets/raw/')) return true;     // ungroomed generations (~90 MB)
  const b = basename(src);
  if (b === '.DS_Store' || /^_contact.*\.png$/.test(b)) return true;           // dev contact sheets
  if (/^assets\/MANIFEST_.*\.md$/.test(rel)) return true;                       // art/audio credits live in the repo
  return false;
};

async function walk(dir, acc = []) {
  for (const e of await readdir(dir, { withFileTypes: true })) {
    const p = join(dir, e.name);
    if (e.isDirectory()) await walk(p, acc); else acc.push(p);
  }
  return acc;
}

await rm(out, { recursive: true, force: true });
await mkdir(out, { recursive: true });
for (const f of FILES) await cp(join(root, f), join(out, f));
for (const d of DIRS) await cp(join(root, d), join(out, d), { recursive: true, filter: (s) => !skip(s) });

// sanity: every file the service worker precaches must exist in the build
const sw = await readFile(join(out, 'sw.js'), 'utf8');
const shell = [...sw.slice(sw.indexOf('const SHELL'), sw.indexOf('];', sw.indexOf('const SHELL'))).matchAll(/'([^']+\.[a-z0-9]+)'/gi)].map((m) => m[1]);
const missing = [];
for (const f of shell) if (!(await stat(join(out, f)).catch(() => null))) missing.push(f);

const files = await walk(out);
let bytes = 0;
for (const f of files) bytes += (await stat(f)).size;
const mb = (bytes / 1048576).toFixed(1);
console.log(`dist: ${relative(root, out) || '.'}  ${files.length} files  ${mb} MB`);
if (missing.length) { console.error('WARNING: precached but missing from build:', missing.join(', ')); process.exitCode = 1; }
if (bytes > 25 * 1048576) console.warn('WARNING: build is larger than 25 MB, consider asset optimisation (see docs/EXPORT.md).');
