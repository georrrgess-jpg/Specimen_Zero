// Smoke test for the Artifact build under an emulated host: skeleton wrapper + strict CSP + sandboxed iframe.
//   npm run build:artifact && node tools/test-artifact.mjs
import { createServer } from 'node:http';
import { readFile, stat } from 'node:fs/promises';
import { createRequire } from 'node:module';
import { extname, join, normalize } from 'node:path';
import { fileURLToPath } from 'node:url';

const { chromium } = createRequire('/opt/node22/lib/node_modules/')('playwright');
const dir = join(fileURLToPath(import.meta.url), '..', '..', 'artifact-build');
const types = { '.html': 'text/html', '.js': 'text/javascript', '.css': 'text/css', '.json': 'application/json', '.png': 'image/png',
  '.webp': 'image/webp', '.woff2': 'font/woff2', '.ogg': 'audio/ogg', '.mp3': 'audio/mpeg' };
const CSP = "default-src 'none'; script-src 'self' 'unsafe-inline' https://cdnjs.cloudflare.com; style-src 'self' 'unsafe-inline' https://fonts.googleapis.com; " +
  "font-src 'self' data: https://fonts.gstatic.com; img-src 'self' data: blob:; media-src 'self' blob: data:; connect-src 'self'; worker-src 'self' blob:";

const skeleton = (frag) => `<!doctype html><html><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1,viewport-fit=cover">
<style>:root{color-scheme:light;padding-top:env(safe-area-inset-top,0px);padding-bottom:env(safe-area-inset-bottom,0px)}body{margin:0;font:14px system-ui}[hidden]{display:none!important}img{max-width:100%}</style></head><body>${frag}</body></html>`;

const server = createServer(async (req, res) => {
  try {
    let p = normalize(decodeURIComponent(new URL(req.url, 'http://x').pathname)).replace(/^(\.\.[/\\])+/, '');
    if (p === '/' || p === '/index.html') {
      const frag = await readFile(join(dir, 'index.html'), 'utf8');
      res.writeHead(200, { 'Content-Type': 'text/html', 'Content-Security-Policy': CSP }); return res.end(skeleton(frag));
    }
    if (p === '/framed.html') { // same page inside a sandboxed iframe (storage additionally forced to throw in the second run)
      res.writeHead(200, { 'Content-Type': 'text/html' });
      return res.end('<!doctype html><body style="margin:0"><iframe id="f" src="/" sandbox="allow-scripts allow-same-origin" style="border:0;width:100vw;height:100vh"></iframe>');
    }
    const f = join(dir, p);
    if (!(await stat(f).catch(() => null))?.isFile()) { res.writeHead(404); return res.end('nf'); }
    res.writeHead(200, { 'Content-Type': types[extname(f)] || 'application/octet-stream', 'Content-Security-Policy': CSP });
    res.end(await readFile(f));
  } catch { res.writeHead(500); res.end('err'); }
});
await new Promise((r) => server.listen(8123, r));

const browser = await chromium.launch();
let failures = 0;
async function run(label, url, frameSel, blockStorage) {
  const ctx = await browser.newContext({ viewport: { width: 844, height: 390 }, hasTouch: true, isMobile: true });
  if (blockStorage) await ctx.addInitScript(() => { for (const k of ['localStorage','sessionStorage']) Object.defineProperty(window, k, { get() { throw new DOMException('blocked','SecurityError'); } }); });
  const page = await ctx.newPage();
  const errs = [];
  page.on('pageerror', (e) => errs.push('pageerror: ' + e.message));
  page.on('console', (m) => { if (m.type() === 'error') errs.push('console: ' + m.text()); });
  page.on('requestfailed', (r) => errs.push('requestfailed: ' + r.url()));
  await page.goto(url, { waitUntil: 'load' });
  const root = frameSel ? page.frameLocator(frameSel) : page;
  await root.locator('text=CONTAINMENT').first().waitFor({ timeout: 15000 });
  await root.locator('text=CONTAINMENT').first().tap();
  await page.waitForTimeout(800);
  await page.screenshot({ path: join(dir, '..', 'shots', `artifact_${label}.png`) });
  const ok = errs.filter((e) => !/serviceWorker|SW |sw\.js|manifest|favicon|Failed to load resource.*(404|blocked)/i.test(e));
  console.log(`${ok.length ? 'FAIL' : 'PASS'}  ${label}${ok.length ? '\n   ' + ok.join('\n   ') : ''}`);
  if (ok.length) failures++;
  await ctx.close();
}
await run('csp', 'http://localhost:8123/');
await run('sandboxed-frame', 'http://localhost:8123/framed.html', '#f');
await run('storage-blocked', 'http://localhost:8123/', null, true);
await browser.close(); server.close();
process.exit(failures ? 1 : 0);
