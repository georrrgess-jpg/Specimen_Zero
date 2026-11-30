// Smoke test for the web build: serves dist/ statically (no project-root fallback), loads the game in
// headless Chromium, checks the boot flag, manifest + icons + music files resolve, registers the service
// worker, then reloads OFFLINE and checks the app still boots from cache.   npm run build:web && npm run smoke:dist
import { createServer } from 'node:http';
import { readFile, stat } from 'node:fs/promises';
import { extname, join, normalize } from 'node:path';
import { fileURLToPath } from 'node:url';
import { createRequire } from 'node:module';

const require = createRequire('/opt/node22/lib/node_modules/');
const { chromium } = require('playwright');
const dist = join(fileURLToPath(import.meta.url), '..', '..', process.argv[2] || 'dist');
const types = { '.html': 'text/html', '.js': 'text/javascript', '.css': 'text/css', '.json': 'application/json', '.png': 'image/png', '.webp': 'image/webp', '.woff2': 'font/woff2', '.ogg': 'audio/ogg', '.mp3': 'audio/mpeg', '.webmanifest': 'application/manifest+json' };
const server = createServer(async (req, res) => {
  try {
    let p = normalize(decodeURIComponent(new URL(req.url, 'http://x').pathname)).replace(/^(\.\.[/\\])+/, '');
    let f = join(dist, p);
    if ((await stat(f).catch(() => null))?.isDirectory()) f = join(f, 'index.html');
    const body = await readFile(f);
    res.writeHead(200, { 'Content-Type': types[extname(f)] || 'application/octet-stream' }); res.end(body);
  } catch { res.writeHead(404); res.end('nf'); }
});
await new Promise((r) => server.listen(0, r));
const base = `http://localhost:${server.address().port}/`;
const fails = []; const check = (ok, msg) => { console.log(`${ok ? 'PASS' : 'FAIL'}  ${msg}`); if (!ok) fails.push(msg); };

const browser = await chromium.launch({ args: ['--autoplay-policy=no-user-gesture-required'] });
const ctx = await browser.newContext({ viewport: { width: 844, height: 390 }, hasTouch: true });
const page = await ctx.newPage();
const errors = [], missing = [];
page.on('pageerror', (e) => errors.push(String(e)));
page.on('response', (r) => { if (r.status() >= 400) missing.push(`${r.status()} ${r.url().replace(base, '')}`); });
await page.goto(base + 'index.html?sw=1', { waitUntil: 'load' });
await page.waitForSelector('body[data-ready="1"]', { timeout: 15000 }).then(() => check(true, 'boots (body[data-ready])'), () => check(false, 'boots (body[data-ready])'));
check(errors.length === 0, `no page errors ${errors.join(' | ')}`);
const mani = await page.evaluate(async () => { const m = await (await fetch('manifest.webmanifest')).json(); return Promise.all(m.icons.map(async (i) => [i.src, (await fetch(i.src)).status])); });
check(mani.every(([, s]) => s === 200), `manifest icons resolve: ${mani.map(([s, c]) => `${s}=${c}`).join(', ')}`);
const mus = await page.evaluate(async () => Promise.all(['menu', 'battle', 'boss'].flatMap((n) => ['ogg', 'mp3'].map(async (e) => [`${n}.${e}`, (await fetch(`assets/audio/${n}.${e}`)).status]))));
check(mus.every(([, s]) => s === 200), 'music files resolve (6)');
const swOk = await page.evaluate(async () => { const r = await navigator.serviceWorker.ready; return !!r.active; }).catch(() => false);
check(swOk, 'service worker active');
await page.waitForTimeout(2500); // let the precache finish
await page.reload({ waitUntil: 'load' }); await page.waitForTimeout(500); // be controlled by the SW
await ctx.setOffline(true);
await page.goto(base + 'index.html', { waitUntil: 'load' });
await page.waitForSelector('body[data-ready="1"]', { timeout: 15000 }).then(() => check(true, 'boots OFFLINE from service-worker cache'), () => check(false, 'boots OFFLINE from service-worker cache'));
const cached = await page.evaluate(async () => (await (await caches.open((await caches.keys())[0])).keys()).length);
console.log(`cache entries: ${cached}`);
if (missing.length) console.log('HTTP >= 400 responses:', [...new Set(missing)].join(', '));
await browser.close(); server.close();
process.exit(fails.length ? 1 : 0);
