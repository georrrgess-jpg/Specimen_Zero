// UI screenshot + layout lint for every gallery screen at three landscape sizes.
//   node tests/e2e/screens.mjs [filter]
// Writes shots/ui/<screen>__<viewport>.png. Fails on: console/page errors (missing optional art 404s under
// /assets/ are allowed), horizontal overflow, interactive controls smaller than 44 css px or outside the
// viewport/safe area. Also checks the portrait "rotate device" overlay.
import { createRequire } from 'node:module';
import { mkdirSync } from 'node:fs';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
import { start } from '../../tools/serve.mjs';
import { GALLERY } from '../../src/ui/screens/gallery.js';

const require = createRequire('/opt/node22/lib/node_modules/');
const { chromium } = require('playwright');

const root = join(dirname(fileURLToPath(import.meta.url)), '..', '..');
const outDir = join(root, 'shots', 'ui');
mkdirSync(outDir, { recursive: true });

const VIEWPORTS = [
  { id: 'compact', width: 844, height: 390, notch: false },
  { id: 'hd', width: 1280, height: 720, notch: false },
  { id: 'wide', width: 2340, height: 1080, notch: true }, // html.notch-sim: 44px left / 34px right / 21px bottom insets
];
const filter = process.argv[2] || '';
const PORT = 8000 + Math.floor(Math.random() * 900);

const server = await start(PORT);
const browser = await chromium.launch();
const failures = [];
let count = 0;

function slug(q) { return q.replace(/&state=|&kind=/, '-').replace(/[^a-z0-9-]/gi, '_'); }

for (const vp of VIEWPORTS) {
  const context = await browser.newContext({ viewport: { width: vp.width, height: vp.height }, deviceScaleFactor: 1, hasTouch: true, isMobile: false });
  for (const [q, label] of GALLERY) {
    if (filter && !q.includes(filter)) continue;
    const page = await context.newPage();
    const errors = [];
    page.on('console', (m) => {
      if (m.type() !== 'error') return;
      const url = m.location()?.url || '';
      if (/Failed to load resource/.test(m.text()) && /\/assets\//.test(url)) return; // optional art probe
      errors.push(`console: ${m.text()} @ ${url}`);
    });
    page.on('pageerror', (e) => errors.push(`pageerror: ${e.message}`));
    const url = `http://localhost:${PORT}/index.html?screen=${q}&mock=1${vp.notch ? '&notch=1' : ''}`;
    await page.goto(url, { waitUntil: 'networkidle' });
    await page.waitForSelector('body[data-ready="1"]', { timeout: 8000 });
    await page.evaluate(() => document.fonts.ready);
    await page.waitForTimeout(250);
    const lint = await page.evaluate(() => {
      const issues = [];
      const W = innerWidth, H = innerHeight;
      const doc = document.scrollingElement;
      if (doc.scrollWidth > W + 1) issues.push(`horizontal overflow: scrollWidth ${doc.scrollWidth} > ${W}`);
      const cs = getComputedStyle(document.documentElement);
      const px = (v) => parseFloat(v) || 0;
      const probe = document.createElement('div');
      probe.style.cssText = 'position:fixed;left:var(--safe-l);right:var(--safe-r);top:var(--safe-t);bottom:var(--safe-b);pointer-events:none';
      document.body.append(probe);
      const safe = probe.getBoundingClientRect();
      probe.remove();
      const controls = document.querySelectorAll('#app button, #app a[href], #app input, #app [role="switch"], #app [role="option"]');
      for (const el of controls) {
        const r = el.getBoundingClientRect();
        const st = getComputedStyle(el);
        if (r.width === 0 || r.height === 0 || st.visibility === 'hidden' || st.display === 'none') continue;
        if (el.closest('.gallery')) continue;
        const name = (el.getAttribute('aria-label') || el.textContent || el.className).trim().slice(0, 40);
        if (r.width < 43.5 || r.height < 43.5) issues.push(`small control (${Math.round(r.width)}x${Math.round(r.height)}): ${name}`);
        if (r.right > W + 1 || r.left < -1 || r.bottom > H + 1 || r.top < -1) issues.push(`control off-screen: ${name}`);
        else if (!el.closest('#board-host') && (r.left < safe.left - 1 || r.right > safe.right + 1 || r.bottom > safe.bottom + 1)) issues.push(`control in unsafe area: ${name} [${Math.round(r.left)},${Math.round(r.right)}] safe [${Math.round(safe.left)},${Math.round(safe.right)}]`);
      }
      void cs; void px;
      return issues;
    });
    const file = join(outDir, `${slug(q)}__${vp.id}.png`);
    await page.screenshot({ path: file });
    count++;
    const all = [...errors, ...lint];
    if (all.length) failures.push({ screen: q, vp: vp.id, issues: all });
    await page.close();
  }
  await context.close();
}

// Portrait viewport must show the rotate overlay and hide the app.
{
  const context = await browser.newContext({ viewport: { width: 390, height: 844 }, hasTouch: true });
  const page = await context.newPage();
  await page.goto(`http://localhost:${PORT}/index.html?mock=1`, { waitUntil: 'networkidle' });
  const shown = await page.evaluate(() => getComputedStyle(document.getElementById('rotate')).display !== 'none');
  await page.screenshot({ path: join(outDir, 'rotate__portrait.png') });
  if (!shown) failures.push({ screen: 'rotate', vp: 'portrait', issues: ['rotate overlay not shown in portrait'] });
  await context.close();
}

await browser.close();
server.close();

console.log(`captured ${count} screenshots -> ${outDir}`);
if (failures.length) {
  for (const f of failures) console.log(`FAIL ${f.screen} @ ${f.vp}\n  - ${f.issues.join('\n  - ')}`);
  console.log(`${failures.length} screen/viewport combos failed`);
  process.exit(1);
}
console.log('all screens passed');
