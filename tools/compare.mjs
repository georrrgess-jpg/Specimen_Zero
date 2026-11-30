// Side-by-side visual comparison: art-book reference (cropped to its artwork) | live game screenshot at the
// same height. Writes shots/compare/pNN_<name>.png (+ live-only shots/compare/live/*.png).
//   node tools/compare.mjs [filter] [--size=1280x720]
// The live captures come from the NORMAL entry point (index.html). To reach mid-match states quickly this
// TOOL fast-forwards the sim in-page with the scripted player (src/sim/autoplay.js runPlan) and seeds a
// progress save; real taps are used for UI selections (upgrade pane, contracts pane, log entries).
// Gameplay correctness through real taps is covered by tests/e2e/gameplay.mjs, not here.
import { execFileSync } from 'node:child_process';
import { mkdirSync } from 'node:fs';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
import { start } from './serve.mjs';
import { chromium, openPage, boot, mustTap, tap, waitScreen, waitMatch, tapPad, sleep, SAVE_KEY } from '../tests/e2e/lib.mjs';

const root = join(dirname(fileURLToPath(import.meta.url)), '..');
const outDir = join(root, 'shots', 'compare');
const liveDir = join(outDir, 'live');
mkdirSync(liveDir, { recursive: true });
const args = process.argv.slice(2);
const filter = args.find((a) => !a.startsWith('--')) || '';
const size = (args.find((a) => a.startsWith('--size=')) || '--size=1280x720').slice(7).split('x').map(Number);
const [VW, VH] = size;
// artwork rectangle inside the 1245x905 art-book page renders
const CROP = { x: 92, y: 122, w: 1061, h: 596 };

const PORT = 8000 + Math.floor(Math.random() * 900) + 77;
const server = await start(PORT);
const BASE = `http://localhost:${PORT}`;
const browser = await chromium.launch();
const errors = [];

const FULL_SAVE = {
  v: 1,
  missions: { bay_1: { cleared: true, stars: [true, true, true] }, bay_2: { cleared: true, stars: [true, false, true] }, bay_3: { cleared: false, stars: [false, false, false] } },
  log: { skitter: true, hull_crawler: true, splitjaw: true, splitjaw_offspring: true },
  mastery: { cryo_glacier: 8, bolt_marksman: 40 }, cosmetics: { unlocked: [], equipped: {} },
  settings: { sfx: 0, music: 0, reducedFlash: false, speed: 1 }, lastMission: 'bay_2', appliedResults: ['seed'],
};
const ALL_OPEN = { ...FULL_SAVE, missions: { ...FULL_SAVE.missions, bay_3: { cleared: true, stars: [true, false, false] }, hydro_1: { cleared: true, stars: [true, false, false] }, hydro_2: { cleared: true, stars: [true, false, false] }, hydro_3: { cleared: true, stars: [true, false, false] } } };

function compose(page, name, live) {
  const ref = join(root, 'docs', 'reference', `page-${String(page).padStart(2, '0')}.png`);
  const out = join(outDir, `p${String(page).padStart(2, '0')}_${name}.png`);
  const H = 596;
  execFileSync('convert', [
    '(', ref, '-crop', `${CROP.w}x${CROP.h}+${CROP.x}+${CROP.y}`, '+repage', '-resize', `x${H}`, ')',
    '(', live, '-resize', `x${H}`, ')',
    '-background', '#0A121C', '-splice', '0x0', '+smush', '12',
    '-gravity', 'North', '-background', '#0A121C', '-splice', '0x30',
    '-fill', '#BFCBD9', '-font', 'DejaVu-Sans-Bold', '-pointsize', '18', '-gravity', 'NorthWest',
    '-annotate', '+10+6', `reference p.${page}`, '-annotate', `+${Math.round(CROP.w * H / CROP.h) + 22}+6`, `live ${VW}x${VH} — ${name}`,
    out,
  ]);
  console.log('wrote', out.replace(root + '/', ''));
}

async function fresh(save, query = '') {
  const { context, page } = await openPage(browser, { width: VW, height: VH, errors });
  await boot(page, BASE, query);
  if (save) {
    await page.evaluate(([k, s]) => localStorage.setItem(k, JSON.stringify(s)), [SAVE_KEY, save]);
    await page.reload(); await page.waitForSelector('body[data-ready="1"]');
    await page.evaluate(() => document.fonts.ready);
  }
  return { context, page };
}
async function snap(page, name) { const f = join(liveDir, `${name}_${VW}x${VH}.png`); await sleep(350); await page.screenshot({ path: f }); return f; }

async function openMission(page, missionId, mode = 'solo') {
  await page.evaluate(([m, mode]) => window.SZ.router.go('loadout', { missionId: m, mode }), [missionId, mode]);
  await waitScreen(page, 'loadout');
  await mustTap(page, '.loadout-body .deploy');
  await waitScreen(page, 'match');
  await waitMatch(page);
}

/** Fast-forward the live match with the scripted player until `until` (a function body over m) holds. */
async function ff(page, untilSrc, { plan = 'auto', contracts = { 3: 'A', 6: 'B' } } = {}) {
  return page.evaluate(async ([untilSrc, plan, contracts]) => {
    const { runPlan, coverage } = await import('/src/sim/index.js');
    const m = window.SZ.ctl.match;
    const r = m.route || (await import('/src/content/routes.js')).getRoute(m.view().routeId);
    let build = plan;
    if (plan === 'auto' || plan === 'weak') {
      const pads = r.pads.map((p) => ({ id: p.id, c: coverage(r, p.x, p.y, 5.2, 0.1) })).sort((a, b) => b.c - a.c).map((p) => p.id);
      build = plan === 'weak'
        ? [{ padId: pads[0], towerId: 'cryo' }, { padId: pads[1], towerId: 'bolt' }]
        : [{ padId: pads[0], towerId: 'cryo' }, { padId: pads[1], towerId: 'bolt' }, { padId: pads[2], towerId: 'mortar' },
          { upgrade: pads[0], branch: 'deep_freeze' }, { padId: pads[3], towerId: 'bolt' }, { upgrade: pads[1], branch: 'rapid' },
          { padId: pads[4], towerId: 'cryo' }, { upgrade: pads[2], branch: 'heavy_shell' }, { padId: pads[5], towerId: 'bolt' }, { upgrade: pads[3], branch: 'piercing' }];
    }
    const until = new Function('m', `return (${untilSrc});`);
    runPlan(m, { build, contracts }, { until, onTick: (x) => x.drainEvents(), pause: 1 });
    return m.view().phase;
  }, [untilSrc, plan, contracts]);
}

const SHOTS = [
  ['deck', 1, async () => { const { context, page } = await fresh(FULL_SAVE); return { context, page, f: await snap(page, 'deck') }; }],
  ['sectors', 2, async () => {
    const { context, page } = await fresh(FULL_SAVE);
    await mustTap(page, '.deck-main'); await waitScreen(page, 'sectors');
    return { context, page, f: await snap(page, 'sectors') };
  }],
  ['loadout', 3, async () => {
    const { context, page } = await fresh(FULL_SAVE);
    await page.evaluate(() => window.SZ.router.go('loadout', { missionId: 'bay_2', mode: 'solo' })); await waitScreen(page, 'loadout');
    return { context, page, f: await snap(page, 'loadout') };
  }],
  ['combat', 4, async () => {
    const { context, page } = await fresh(FULL_SAVE);
    await openMission(page, 'bay_2');
    await ff(page, "m.state.wave === 3 && m.phase === 'combat' && m.state.boards[0].enemies.some((e) => e.type === 'splitjaw' && e.frozen > 0)");
    await sleep(120);
    const f = await snap(page, 'combat');
    // p5: select the Cryo Jet with a real tap → upgrade pane, range ring
    const cryo = await page.evaluate(() => window.SZ.ctl.match.view().boards[0].towers.find((t) => t.towerId === 'cryo' && !t.branch) || window.SZ.ctl.match.view().boards[0].towers.find((t) => t.towerId === 'cryo'));
    await tapPad(page, cryo.padId, { tower: true });
    await page.evaluate(() => { window.SZ.ctl.paused = true; });
    const f5 = await snap(page, 'upgrade');
    compose(5, 'upgrade', f5);
    return { context, page, f };
  }],
  ['contracts', 6, async () => {
    const { context, page } = await fresh(FULL_SAVE);
    await openMission(page, 'bay_2');
    await ff(page, "m.state.wave === 2 && m.phase === 'intermission'", { contracts: {} });
    await sleep(500);
    return { context, page, f: await snap(page, 'contracts') };
  }],
  ['boss', 7, async () => {
    const { context, page } = await fresh(FULL_SAVE);
    await openMission(page, 'bay_2');
    await ff(page, "m.state.wave === 8 && m.state.boards[0].enemies.some((e) => e.type === 'breach_titan' && e.coreOpen)");
    await sleep(200);
    return { context, page, f: await snap(page, 'boss') };
  }],
  ['duel', 8, async () => {
    const { context, page } = await fresh(FULL_SAVE);
    await openMission(page, 'bay_2', 'duel');
    await ff(page, "m.state.wave === 6 && m.phase === 'combat' && m.state.boards[0].enemies.length > 6");
    await sleep(300);
    return { context, page, f: await snap(page, 'duel') };
  }],
  ['log', 9, async () => {
    const { context, page } = await fresh(FULL_SAVE);
    await page.evaluate(() => window.SZ.router.go('log', { creature: 'splitjaw' })); await waitScreen(page, 'log');
    return { context, page, f: await snap(page, 'log') };
  }],
  ['testbay', 10, async () => {
    const { context, page } = await fresh(FULL_SAVE);
    await mustTap(page, '.deck-actions .deck-sub:has-text("Test Bay")'); await waitScreen(page, 'testbay'); await waitMatch(page);
    await mustTap(page, '.pane-testbay .btn-primary');
    await sleep(2600);
    return { context, page, f: await snap(page, 'testbay') };
  }],
  ['debrief_loss', 11, async () => {
    const { context, page } = await fresh(FULL_SAVE);
    await openMission(page, 'bay_2');
    // fast-forward close to the breach, then let the live controller play it out (records the lane trail)
    await ff(page, "m.state.boards[0].lives <= 6 || m.phase === 'lost'", { plan: 'weak', contracts: {} });
    await page.evaluate(() => { window.SZ.ctl.speed = 6; });
    await waitScreen(page, 'debrief', 90000);
    await sleep(1800);
    return { context, page, f: await snap(page, 'debrief_loss') };
  }],
  ['mastery', 12, async () => {
    const { context, page } = await fresh(FULL_SAVE);
    await page.evaluate(() => window.SZ.router.go('mastery')); await waitScreen(page, 'mastery');
    return { context, page, f: await snap(page, 'mastery') };
  }],
  ['hydroponics', 13, async () => {
    const { context, page } = await fresh(ALL_OPEN);
    await openMission(page, 'hydro_1');
    await ff(page, "m.state.wave === 4 && m.phase === 'combat' && m.state.boards[0].enemies.length >= 5");
    await sleep(300);
    return { context, page, f: await snap(page, 'hydroponics') };
  }],
  ['exterior_array', 14, async () => {
    const { context, page } = await fresh(ALL_OPEN);
    await openMission(page, 'ext_1');
    await ff(page, "m.state.wave === 5 && m.phase === 'combat' && m.state.boards[0].enemies.length >= 5");
    await sleep(300);
    return { context, page, f: await snap(page, 'exterior_array') };
  }],
];

let failed = 0;
for (const [name, pageNo, run] of SHOTS) {
  if (filter && !name.includes(filter)) continue;
  try {
    const { context, f } = await run();
    compose(pageNo, name, f);
    await context.close();
  } catch (e) { failed++; console.error('FAILED', name, e.message.split('\n')[0]); }
}
await browser.close();
server.close();
if (errors.length) console.log('page errors:\n  ' + [...new Set(errors)].join('\n  '));
process.exit(failed || errors.length ? 1 : 0);
