// Builds the claude.ai Artifact flavour of the game into artifact-build/ (a multi-file artifact).
//   npm run build:artifact
// The Artifact host wraps the entry page in its own <!doctype><head><body> skeleton, so the entry here is a
// fragment (title + stylesheet links + app markup + module script). Everything else ships as sibling files
// that the page loads by relative URL. Service worker + manifest are dropped (not available in the viewer).
import { spawnSync } from 'node:child_process';
import { readFile, writeFile, rm, readdir, stat, copyFile } from 'node:fs/promises';
import { join, relative, sep } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = join(fileURLToPath(import.meta.url), '..', '..');
const out = join(root, 'artifact-build');

const r = spawnSync(process.execPath, [join(root, 'tools', 'build-web.mjs'), 'artifact-build'], { stdio: 'inherit' });
if (r.status !== 0) process.exit(r.status ?? 1);

await rm(join(out, 'sw.js'), { force: true });
await rm(join(out, 'manifest.webmanifest'), { force: true });

await copyFile(join(root, 'assets', 'artifact', 'thumb.png'), join(out, 'thumb.png'));
let html = await readFile(join(out, 'index.html'), 'utf8');
const body = (html.match(/<body[^>]*>([\s\S]*?)<\/body>/i) || [])[1] ?? '';
const links = [...html.matchAll(/<link rel="stylesheet" href="([^"]+)">/g)].map((m) => `<link rel="stylesheet" href="${m[1]}">`);
const preloads = [...html.matchAll(/<link rel="preload"[^>]*>/g)].map((m) => m[0]);
const fragment = `<title>Specimen Zero</title>
<link rel="artifact-thumbnail" href="thumb.png">
<style>
  html, body { height: 100%; margin: 0; background: #101B29; color: #F2F6FA; overflow: hidden; }
  :root { color-scheme: dark; }
</style>
${links.join('\n')}
${preloads.join('\n')}
${body.trim()}
`;
await writeFile(join(out, 'index.html'), fragment);

async function walk(dir, acc = []) {
  for (const e of await readdir(dir, { withFileTypes: true })) {
    const p = join(dir, e.name);
    if (e.isDirectory()) await walk(p, acc); else acc.push(p);
  }
  return acc;
}
const files = (await walk(out)).map((p) => relative(out, p).split(sep).join('/')).sort();
let bytes = 0;
for (const f of files) bytes += (await stat(join(out, f))).size;
await writeFile(join(out, '.files.json'), JSON.stringify(files.filter((f) => f !== 'index.html'), null, 0));
console.log(`artifact-build: ${files.length} files, ${(bytes / 1048576).toFixed(1)} MB (limits: 255 files / 64 MB per publish, 16 MB per file)`);
