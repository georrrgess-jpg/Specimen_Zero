// RENDER lane e2e: screenshots of scripted scenarios, hit-test accuracy at several viewports,
// frame-time + sim cost during the densest wave. Usage:
//   node tests/e2e/render.mjs            (all)     node tests/e2e/render.mjs shots|hits|perf
import { createRequire } from 'node:module';
import { mkdirSync, writeFileSync } from 'node:fs';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
import { start } from '../../tools/serve.mjs';

const require = createRequire('/opt/node22/lib/node_modules/');
const { chromium } = require('playwright');
const root = join(dirname(fileURLToPath(import.meta.url)), '..', '..');
const outDir = join(root, 'shots', 'render');
mkdirSync(outDir, { recursive: true });

const only = process.argv[2] || 'all';
const PORT = 8000 + Math.floor(Math.random() * 900) + 100;
const server = await start(PORT);
const base = `http://localhost:${PORT}/render-dev.html`;
const browser = await chromium.launch();
const errors = [];
const failures = [];
const report = { shots: [], hits: [], perf: [], intrusions: {} };

async function open(vp, query, dpr = 1) {
  const ctx = await browser.newContext({ viewport: vp, deviceScaleFactor: dpr, hasTouch: false });
  const page = await ctx.newPage();
  page.on('console', (m) => { if (m.type() === 'error') errors.push(`[${vp.width}x${vp.height} ${query}] ${m.text()}`); });
  page.on('pageerror', (e) => errors.push(`[${vp.width}x${vp.height} ${query}] pageerror ${e.message}`));
  await page.goto(`${base}?${query}`);
  await page.waitForFunction(() => window.__sz && window.__sz.ready, null, { timeout: 60000 });
  return { ctx, page };
}

const SHOT_VPS = [{ width: 844, height: 390 }, { width: 1280, height: 720 }, { width: 2340, height: 1080 }];
const SCENARIOS = ['frozen_split', 'upgrade', 'titan', 'dense', 'armed'];

if (only === 'all' || only === 'shots') {
  for (const vp of SHOT_VPS) {
    for (const sc of SCENARIOS) {
      const { ctx, page } = await open(vp, `capture=${sc}`, vp.width < 1000 ? 2 : 1);
      await page.waitForTimeout(150);
      const file = join(outDir, `${sc}_${vp.width}x${vp.height}.png`);
      await page.screenshot({ path: file });
      report.shots.push(file.replace(root + '/', ''));
      if (sc === 'armed') report.intrusions[`${vp.width}x${vp.height}`] = await page.evaluate(() => window.__sz.intrusions);
      await ctx.close();
    }
  }
}

if (only === 'all' || only === 'shots') {
  // reduced-flash variant of the signature moment
  const { ctx, page } = await open({ width: 844, height: 390 }, 'capture=frozen_split&reduced=1', 2);
  const file = join(outDir, 'frozen_split_reduced_844x390.png');
  await page.screenshot({ path: file }); report.shots.push(file.replace(root + '/', ''));
  await ctx.close();
}

if (only === 'all' || only === 'hits') {
  for (const vp of [{ width: 640, height: 360 }, ...SHOT_VPS]) {
    const { ctx, page } = await open(vp, 'capture=armed');
    const pads = await page.evaluate(() => {
      const R = window.__sz.renderer;
      return R.padsForHit().map((p) => {
        const s = R.padScreen(p.id);
        const cr = R.canvas.getBoundingClientRect();
        const pt = { x: cr.left + s.x, y: cr.top + s.y };
        const body = p.towerUid != null ? { x: pt.x, y: pt.y - 0.7 * R.layout.scale } : null;
        const top = document.elementFromPoint(pt.x, pt.y);
        return { id: p.id, towerUid: p.towerUid, pt, body, covered: top && top !== R.canvas ? (top.closest('[id]')?.id || top.tagName) : null };
      });
    });
    let ok = 0, covered = [];
    for (const p of pads) {
      if (p.covered) { covered.push(`${p.id}(${p.covered})`); continue; }
      for (const [label, pt] of [['centre', p.pt], ['body', p.body], ['offset', { x: p.pt.x + 14, y: p.pt.y + 10 }]]) {
        if (!pt) continue;
        await page.evaluate(() => { window.__sz.taps.length = 0; window.__sz.state.armed = null; window.__sz.state.selected = null; });
        await page.mouse.click(pt.x, pt.y);
        await page.waitForTimeout(260); // dedupe window
        const tap = await page.evaluate(() => window.__sz.taps[0] || null);
        const want = p.towerUid != null ? { kind: 'tower', uid: p.towerUid } : { kind: 'pad', padId: p.id };
        const good = tap && tap.kind === want.kind && (want.kind === 'tower' ? tap.uid === want.uid : tap.padId === want.padId);
        if (good) ok++; else failures.push(`hit ${vp.width}x${vp.height} ${p.id} ${label}: got ${JSON.stringify(tap)} want ${JSON.stringify(want)}`);
      }
    }
    // a drag must not tap; double-fire guard: one click → one tap
    await page.evaluate(() => { window.__sz.taps.length = 0; });
    const p0 = pads.find((p) => !p.covered);
    await page.mouse.move(p0.pt.x, p0.pt.y); await page.mouse.down(); await page.mouse.move(p0.pt.x + 40, p0.pt.y + 30, { steps: 4 }); await page.mouse.up();
    const dragTaps = await page.evaluate(() => window.__sz.taps.length);
    if (dragTaps) failures.push(`drag produced ${dragTaps} taps at ${vp.width}x${vp.height}`);
    report.hits.push({ viewport: `${vp.width}x${vp.height}`, pads: pads.length, passed: ok, coveredByHud: covered });
    await ctx.close();
  }
}

function stats(arr) {
  const a = [...arr].sort((x, y) => x - y);
  const avg = a.reduce((s, x) => s + x, 0) / Math.max(1, a.length);
  return { n: a.length, avg: +avg.toFixed(2), p95: +(a[Math.floor(a.length * 0.95)] || 0).toFixed(2), max: +(a[a.length - 1] || 0).toFixed(2) };
}

if (only === 'all' || only === 'perf') {
  for (const [vp, dpr, query, secs] of [
    [{ width: 844, height: 390 }, 3, 'skipTo=7&plan=dense&auto=1&speed=1', 16],
    [{ width: 2340, height: 1080 }, 1, 'skipTo=7&plan=dense&auto=1&speed=1', 16],
    [{ width: 844, height: 390 }, 3, 'capture=stress', 10],
  ]) {
    const { ctx, page } = await open(vp, query, dpr);
    await page.evaluate(() => { const p = window.__sz.perf; p.render.length = p.sim.length = p.frameDt.length = p.enemies.length = 0; });
    await page.waitForTimeout(secs * 1000);
    const p = await page.evaluate(() => {
      const P = window.__sz.perf;
      return { render: P.render.slice(), sim: P.sim.slice(), frameDt: P.frameDt.slice(), enemies: P.enemies.slice(), dpr: window.__sz.renderer.layout.dpr, particles: window.__sz.renderer.fx.particleCount };
    });
    const busy = p.render.filter((_, i) => p.enemies[i] >= Math.max(...p.enemies) * 0.6);
    report.perf.push({
      viewport: `${vp.width}x${vp.height}@${dpr} (canvas dpr ${p.dpr})`, run: query,
      maxEnemies: Math.max(...p.enemies), drawMs: stats(p.render), drawMsBusiest: stats(busy), simMsPerFrame: stats(p.sim), frameIntervalMs: stats(p.frameDt),
    });
    const shot = join(outDir, `perf_${query.split('&')[0].replace('=', '_')}_${vp.width}x${vp.height}.png`);
    await page.screenshot({ path: shot });
    report.shots.push(shot.replace(root + '/', ''));
    await ctx.close();
  }
}

await browser.close();
server.close();
report.consoleErrors = errors;
report.failures = failures;
writeFileSync(join(outDir, 'report.json'), JSON.stringify(report, null, 2));
console.log(JSON.stringify({ ...report, shots: report.shots.length }, null, 2));
if (errors.length) failures.push(`${errors.length} console errors`);
if (failures.length) { console.error('FAIL\n' + failures.join('\n')); process.exit(1); }
console.log('PASS');
