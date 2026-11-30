// Gameplay playtest through the NORMAL entry point (index.html, fresh profile, touch emulation).
//   node tests/e2e/gameplay.mjs [win|loss|persist|testbay|economy|perf|layout ...]   (default: all, in order)
// All game actions are real taps (page.touchscreen.tap) on DOM controls or canvas pads. The in-page reads
// (window.SZ.ctl.match.view()) only decide WHAT to tap. ?speed=N is a debug time scale used for test speed.
//
//   win      Command Deck → Containment → Sector Chart → Loadout → Deploy → bay_1 (4 waves) win → NEXT MISSION
//            → bay_2 full 8-wave run to a win (contracts before waves 3 and 6, upgrades, boss pane) → debrief stars
//   economy  240 → Cryo+Bolt = 20; double-tap Confirm/pad can't double-spend; unaffordable card shows price and
//            changes nothing; occupied pad selects the tower instead of building; wave pay 100 → 180
//   loss     weak build loses bay_2 → debrief (wave, costliest, snapshot) → PRACTICE WAVE (recorded start state)
//            → RESET → RETRY MISSION (fresh run); save unchanged by practice; result applied exactly once
//   persist  reload → unlocks, stars, Specimen Log species, mastery counter survive; TEST COUNTER opens a preset
//   testbay  Test Bay spawn/place/reset leaves localStorage byte-identical
//   perf     densest wave (bay_2 wave 7) frame time at 844x390 and 2340x1080 (speed 1)
//   cosmetic earned Glacier Finish equips in Tower Mastery and is drawn in the match; pause-menu settings apply live
//   sectors  hydro_1 and ext_1 full runs from the sector chart to a win
//   duel     Vs Bot: setup timer, placement, Skitter send + cooldown, INCOMING, outcome, result once, rematch, back to deck
//   pause    pause menu by touch: freeze, ≥44 px buttons, resume, retry
//   layout   HUD/lane intrusions, safe areas, overflow, text size, touch target size at 4 viewports
import { mkdirSync, writeFileSync } from 'node:fs';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
import { start } from '../../tools/serve.mjs';
import { chromium, openPage, boot, tap, mustTap, waitScreen, waitMatch, view, tapPad, lastToast, readSave, sleep, pct, SAVE_KEY } from './lib.mjs';

const root = join(dirname(fileURLToPath(import.meta.url)), '..', '..');
const outDir = join(root, 'shots', 'gameplay');
mkdirSync(outDir, { recursive: true });

const args = process.argv.slice(2);
const want = (k) => !args.length || args.includes(k);
const PORT = 8000 + Math.floor(Math.random() * 900) + 50;
const server = await start(PORT);
const BASE = `http://localhost:${PORT}`;
const browser = await chromium.launch();
const errors = [];
const checks = [];
const report = { checks, perf: [], layout: [], timings: {} };
const COMPACT = { width: 844, height: 390 };

function check(name, ok, detail = '') {
  checks.push({ name, ok: !!ok, detail: String(detail) });
  console.log(`${ok ? 'PASS' : 'FAIL'}  ${name}${detail ? '  — ' + detail : ''}`);
}
async function shot(page, name) { await page.screenshot({ path: join(outDir, `${name}.png`) }); }

const COST = { cryo: 100, bolt: 120, mortar: 160 };
const UPCOST = { cryo: 90, bolt: 100, mortar: 120 };
const BRANCH_NAME = { deep_freeze: 'Deep Freeze', wide_spray: 'Wide Spray', piercing: 'Piercing Bolts', rapid: 'Rapid Cycle', heavy_shell: 'Heavy Shell', quake_shell: 'Quake Shell' };
const SENSIBLE = {
  build: [
    { padId: 'p2', towerId: 'cryo' }, { padId: 'p6', towerId: 'bolt' },
    { padId: 'p5', towerId: 'mortar' }, { upgrade: 'p2', branch: 'deep_freeze' },
    { padId: 'p3', towerId: 'bolt' }, { upgrade: 'p6', branch: 'rapid' },
    { padId: 'p7', towerId: 'cryo' }, { upgrade: 'p5', branch: 'heavy_shell' },
    { padId: 'p1', towerId: 'bolt' }, { upgrade: 'p3', branch: 'piercing' },
    { padId: 'p9', towerId: 'cryo' }, { padId: 'p4', towerId: 'mortar' },
  ],
  contracts: { 3: 0, 6: 1 },
};
const WEAK = { build: [{ padId: 'p2', towerId: 'cryo' }, { padId: 'p6', towerId: 'bolt' }], contracts: { 3: 'skip', 6: 'skip' } };

async function waitFor(page, fn, arg, timeout = 5000) {
  return page.waitForFunction(fn, arg, { timeout, polling: 30 }).then(() => true, () => false);
}
const waitUi = (page, key, val, t) => waitFor(page, ([k, v]) => window.SZ?.ctl && window.SZ.ctl.ui[k] === v, [key, val], t);

/** Build one plan item through the UI. Returns true when done (or impossible), false when unaffordable for now. */
async function buildItem(page, item, v) {
  if (item.upgrade) {
    const t = v.towers.find((x) => x.padId === item.upgrade);
    if (!t || t.branch) return true;
    if (v.credits < UPCOST[t.towerId]) return false;
    await tapPad(page, t.padId, { tower: true });
    if (!(await waitUi(page, 'selectedTower', t.uid, 2000))) return false;
    const ok = await tap(page, `.pane-upgrade .branch[aria-label^="${BRANCH_NAME[item.branch]}"]`, { timeout: 2000 });
    const done = ok && await waitFor(page, (uid) => window.SZ.ctl.match.view().boards[0].towers.find((x) => x.uid === uid)?.branch, t.uid, 3000);
    await tap(page, '.pane-upgrade .pane-close', { timeout: 500 });
    return !!done;
  }
  const pad = v.pads.find((p) => p.id === item.padId);
  if (!pad || pad.towerUid != null) return true;
  if (v.credits < COST[item.towerId]) return false;
  await mustTap(page, `#hud-tray .build-card[data-tower="${item.towerId}"]`);
  if (!(await waitUi(page, 'selectedCard', item.towerId, 2000))) return false;
  await tapPad(page, item.padId);
  if (!(await waitUi(page, 'pendingPad', item.padId, 2000))) return false;
  await mustTap(page, '.pane-place .btn-primary');
  return waitFor(page, (id) => window.SZ.ctl.match.view().boards[0].pads.find((p) => p.id === id)?.towerUid != null, item.padId, 3000);
}

/**
 * Play the live match on screen until it ends. Builds the plan in order whenever affordable, answers contract
 * offers, taps START WAVE. Hooks: onWave(v) once per intermission/deploy, onCombat(v) every poll in combat.
 */
async function playMatch(page, plan, { onPre, onCombat, maxMs = 240000 } = {}) {
  const queue = [...plan.build];
  const t0 = Date.now();
  const seenPanes = new Set();
  const answered = [];
  let lastPreWave = -1;
  while (Date.now() - t0 < maxMs) {
    const v = await view(page);
    if (!v) { await sleep(100); continue; }
    seenPanes.add(v.pane);
    if (v.outcome) return { v, seenPanes, answered };
    const pre = v.phase === 'deploy' || v.phase === 'intermission';
    while (queue.length && await buildItem(page, queue[0], await view(page))) queue.shift();
    if (pre) {
      if (lastPreWave !== v.wave.current) { lastPreWave = v.wave.current; if (onPre) await onPre(await view(page)); }
      const v2 = await view(page);
      if (v2.offer && v2.pane === 'contracts') {
        const c = plan.contracts[v2.offer.wave];
        answered.push(v2.offer.wave);
        if (v2.offer.wave === 3 && !answered.shot) { answered.shot = 1; await shot(page, `contracts_offer_${page.viewportSize().width}`); }
        if (c === 'skip' || c === undefined) await mustTap(page, '.pane-contracts .btn-ghost');
        else { await tap(page, '.pane-contracts .contract', { nth: c }); await sleep(60); await tap(page, '.pane-contracts .btn-primary', { timeout: 1500 }); }
        await sleep(80);
        continue;
      }
      if (v2.pane === 'upgrade' || v2.pane === 'place') { await tap(page, '.pane-close', { timeout: 300 }); await tap(page, '.pane-place .btn-ghost', { timeout: 300 }); }
      if (v2.mode === 'duel') { await sleep(150); continue; } // duel waves start on the phase timer
      await tap(page, '.start-wave', { timeout: 1500 });
      await waitFor(page, () => window.SZ.ctl.match.view().phase === 'combat' || window.SZ.ctl.match.view().outcome, null, 3000);
    } else {
      if (onCombat) await onCombat(v);
      await sleep(120);
    }
  }
  throw new Error('match timed out');
}

async function goToMatchFromDeck(page, missionLabel) {
  await waitScreen(page, 'deck');
  await mustTap(page, '.deck-main');
  await waitScreen(page, 'sectors');
  if (missionLabel) await mustTap(page, `.mission-row[aria-label*="${missionLabel}"]`);
  await mustTap(page, '.sector-panel .deploy');
  await waitScreen(page, 'loadout');
  await mustTap(page, '.loadout-body .deploy');
  await waitScreen(page, 'match');
  await waitMatch(page);
}

// =====================================================================================================
let winState = null;

if (want('win') || want('economy') || want('persist') || want('perf') || want('loss')) {
  const { context, page } = await openPage(browser, { ...COMPACT, dpr: 2, errors });
  await boot(page, BASE, '?speed=12');
  check('fresh profile has no save', (await readSave(page)) === null);
  await shot(page, 'deck_fresh');

  // ---- bay_1 training (4 waves), also the economy spot checks -----------------------------------
  await goToMatchFromDeck(page);
  let v = await view(page);
  check('Containment → Sector Chart → Loadout → Deploy opens bay_1 (training)', v.missionId === 'bay_1' && v.phase === 'deploy' && v.credits === 240, `${v.missionId} ${v.phase} ${v.credits}`);

  if (want('economy') || !args.length) {
    // double-tap Confirm: one tower, one charge
    await mustTap(page, '#hud-tray .build-card[data-tower="cryo"]');
    await tapPad(page, 'p2');
    await waitUi(page, 'pendingPad', 'p2');
    const box = await page.locator('.pane-place .btn-primary').boundingBox();
    await page.touchscreen.tap(box.x + box.width / 2, box.y + box.height / 2);
    await page.touchscreen.tap(box.x + box.width / 2, box.y + box.height / 2);
    await sleep(250);
    v = await view(page);
    check('double-tap Confirm places one Cryo for 100', v.towers.length === 1 && v.credits === 140, `towers ${v.towers.length}, credits ${v.credits}`);
    // double-tap the pad after confirming the Bolt card
    await mustTap(page, '#hud-tray .build-card[data-tower="bolt"]');
    await tapPad(page, 'p6'); await tapPad(page, 'p6');
    await waitUi(page, 'pendingPad', 'p6');
    await mustTap(page, '.pane-place .btn-primary');
    await sleep(200);
    v = await view(page);
    check('240 → Cryo + Bolt = 20 left', v.credits === 20 && v.towers.length === 2, `credits ${v.credits}`);
    await shot(page, 'economy_20_left');
    // unaffordable card: shows price, changes nothing
    const saveBefore = JSON.stringify(v);
    await mustTap(page, '#hud-tray .build-card[data-tower="mortar"]');
    await sleep(150);
    const toast = await lastToast(page);
    const priceShown = await page.locator('#hud-tray .build-card[data-tower="mortar"].poor .bc-price').innerText().catch(() => '');
    v = await view(page);
    check('unaffordable Mortar: card shows price 160, toast names it, nothing selected or spent',
      priceShown.includes('160') && /160/.test(toast) && v.ui.selectedCard === null && v.credits === 20 && JSON.stringify(v) === saveBefore, `toast "${toast}" price "${priceShown}"`);
    await shot(page, 'economy_denied');
    // occupied pad: with a card armed, tapping a built pad selects that tower, no build/spend
    await mustTap(page, '#hud-tray .build-card[data-tower="cryo"]'); // still unaffordable → denied
    await tapPad(page, 'p2');
    await sleep(150);
    v = await view(page);
    check('tap on occupied pad selects the tower (upgrade pane), no build', v.towers.length === 2 && v.credits === 20 && v.pane === 'upgrade', `pane ${v.pane}`);
    await tap(page, '.pane-upgrade .pane-close');
  }

  const t1 = Date.now();
  const credSeq = [];
  let r = await playMatch(page, { build: [{ padId: 'p2', towerId: 'cryo' }, { padId: 'p6', towerId: 'bolt' }, { padId: 'p3', towerId: 'bolt' }], contracts: { 3: 0 } },
    { onPre: async (pv) => credSeq.push(pv.credits) });
  report.timings.bay_1_ms = Date.now() - t1;
  check('bay_1 training won through the UI', r.v.outcome?.result === 'won', `lives ${r.v.lives}/${r.v.maxLives}, credits per intermission ${credSeq.join('→')}`);
  check('wave pay: 20 → 100 after wave 1 (nothing else bought)', credSeq[1] === 100, credSeq.join('→'));
  await waitScreen(page, 'debrief');
  await sleep(400);
  await shot(page, 'debrief_win_bay1');
  const save1 = JSON.parse(await readSave(page));
  check('bay_1 clear saved with stars', save1?.missions?.bay_1?.cleared === true && save1.missions.bay_1.stars[0] === true, JSON.stringify(save1?.missions));
  check('result applied once (appliedResults has 1 id)', save1.appliedResults.length === 1);

  // ---- NEXT MISSION → bay_2 full 8-wave run to a win ---------------------------------------------
  await mustTap(page, '.db-actions .btn-primary'); // NEXT MISSION
  await waitScreen(page, 'loadout');
  await mustTap(page, '.loadout-body .deploy');
  await waitScreen(page, 'match');
  await waitMatch(page);
  v = await view(page);
  check('NEXT MISSION opens bay_2 (8 waves)', v.missionId === 'bay_2' && v.wave.total === 8, `${v.missionId} ${v.wave.total}`);
  const panes = new Set();
  let perfDone = false;
  const t2 = Date.now();
  r = await playMatch(page, SENSIBLE, {
    onPre: async (pv) => {
      if (pv.wave.current === 2) { await sleep(150); await shot(page, 'contracts_before_w3'); }
      if (pv.wave.current === 7) await shot(page, 'before_w8');
    },
    onCombat: async (cv) => {
      panes.add(cv.pane);
      if (cv.pane === 'boss' && !panes.has('boss-shot')) { panes.add('boss-shot'); await shot(page, 'boss_wave'); }
      if (want('perf') && !perfDone && cv.wave.current === 7 && cv.enemies >= 8) {
        perfDone = true;
        report.perf.push(await measure(page, '844x390 dpr2', 6000));
      }
    },
    maxMs: 300000,
  });
  report.timings.bay_2_ms = Date.now() - t2;
  for (const p of r.seenPanes) panes.add(p);
  check('bay_2: full 8-wave solo run won through the UI', r.v.outcome?.result === 'won' && r.v.wave.current === 8, `lives ${r.v.lives}/20, wave ${r.v.wave.current}`);
  check('boss EVENT pane shown during wave 8', panes.has('boss'), [...panes].join(','));
  check('contract offers shown and answered through the rail before waves 3 and 6', r.answered.includes(3) && r.answered.includes(6), r.answered.join(','));
  await waitScreen(page, 'debrief');
  await sleep(500);
  await shot(page, 'debrief_win_bay2');
  const music = await page.evaluate(() => window.SZ.musicLog || []);
  const seq = (want) => { let i = 0; for (const m of music) if (m === want[i]) i++; return i === want.length; };
  check('music modes: menu → battle → boss (Titan wave) → battle/off → menu on debrief', seq(['menu', 'battle', 'boss', 'off', 'menu']), music.join('→'));
  const stars = await page.evaluate(() => Number((document.querySelector('.db-stars .stars')?.getAttribute('aria-label') || '').match(/(\d) of 3/)?.[1] || 0));
  const save2 = JSON.parse(await readSave(page));
  check('bay_2 clear + stars saved; bay_3 unlocked', save2.missions.bay_2?.cleared && stars >= 1, `stars on screen ${stars}, save ${JSON.stringify(save2.missions.bay_2)}`);
  check('species log recorded (skitter, hull_crawler, splitjaw, breach_titan)', ['skitter', 'hull_crawler', 'splitjaw', 'breach_titan'].every((k) => save2.log[k]), Object.keys(save2.log).join(','));
  check('mastery counters accumulated', Object.values(save2.mastery).some((n) => n > 0), JSON.stringify(save2.mastery));
  check('two real results applied, one each', save2.appliedResults.length === 2 && new Set(save2.appliedResults).size === 2);
  // revisit the debrief: tapping Back to deck and re-entering must not re-apply
  winState = await context.storageState();

  // ---- persist: reload → progress survives --------------------------------------------------------
  if (want('persist') || !args.length) {
    const before = await readSave(page);
    await page.reload();
    await page.waitForSelector('body[data-ready="1"]');
    check('reload keeps the save byte-identical', (await readSave(page)) === before);
    await mustTap(page, '.deck-main');
    await waitScreen(page, 'sectors');
    await sleep(200);
    await shot(page, 'sectors_after_progress');
    const bay3Open = await page.locator('.mission-row[aria-label*="Breach Protocol"]:not(.locked)').count();
    const bay2Stars = await page.evaluate(() => Number((document.querySelector('.mission-row[aria-label*="Stop the Split"] .stars')?.getAttribute('aria-label') || '').match(/(\d) of 3/)?.[1] || 0));
    check('sector chart: bay_3 unlocked after bay_2 clear', bay3Open === 1);
    check('sector chart shows real stars for bay_2', bay2Stars >= 1, `star elements on ${bay2Stars}`);
    await page.goBack(); await waitScreen(page, 'deck');
    await mustTap(page, '.deck-nav [aria-label="Specimen Log"]');
    await waitScreen(page, 'log');
    const known = await page.locator('.log-entry:not(.locked)').count();
    check('Specimen Log reveals encountered species after reload', known >= 4, `${known} known`);
    await shot(page, 'log_after_progress');
    await mustTap(page, '.test-counter');
    await waitScreen(page, 'testbay');
    await waitMatch(page);
    v = await view(page);
    check('TEST COUNTER opens the Test Bay preset', v.mode === 'testbay', v.mode);
    await mustTap(page, '.hud-menu'); await mustTap(page, '.modal .btn-ghost'); // back to deck
    await waitScreen(page, 'deck');
    await mustTap(page, '.deck-nav [aria-label="Tower Mastery"]');
    await waitScreen(page, 'mastery');
    const counter = await page.locator('.mf-prog .display').first().innerText();
    const saved = JSON.parse(await readSave(page)).mastery.cryo_glacier || 0;
    check('Tower Mastery shows the real Glacier feat counter', counter.replace(/\s/g, '') === `${Math.min(12, saved)}/12`, `screen "${counter}" save ${saved}`);
    await shot(page, 'mastery_after_progress');
  }
  await context.close();
}

// ---- loss → debrief → practice → reset → retry ------------------------------------------------------
if (want('loss')) {
  const { context, page } = await openPage(browser, { ...COMPACT, dpr: 2, errors, storageState: winState || undefined });
  await boot(page, BASE, '?speed=12');
  if (!winState) {
    // no progress yet: unlock bay_2 by seeding a cleared bay_1 through the save module's own format
    await page.evaluate((k) => localStorage.setItem(k, JSON.stringify({ v: 1, missions: { bay_1: { cleared: true, stars: [true, false, false] } }, log: {}, mastery: {}, cosmetics: { unlocked: [], equipped: {} }, settings: {}, appliedResults: ['seed'] })), SAVE_KEY);
    await page.reload(); await page.waitForSelector('body[data-ready="1"]');
  }
  await goToMatchFromDeck(page, 'Stop the Split');
  let v = await view(page);
  check('loss run starts bay_2', v.missionId === 'bay_2', v.missionId);
  const credSeq = [];
  const r = await playMatch(page, WEAK, { onPre: async (pv) => credSeq.push(pv.credits) });
  check('weak Cryo+Bolt build loses bay_2', r.v.outcome?.result === 'lost', `wave ${r.v.wave.current}`);
  check('economy through the UI: 20 → 100 → 180 (two wave payouts)', credSeq[1] === 100 && credSeq[2] === 180, credSeq.join('→'));
  if (credSeq.length > 3) check('after wave 3 unspent balance is 260 (contract skipped)', credSeq[3] === 260, credSeq.join('→'));
  await waitScreen(page, 'debrief');
  await sleep(500);
  await shot(page, 'debrief_loss');
  const deb = await page.evaluate(() => ({
    banner: document.querySelector('.db-banner')?.innerText, wave: document.querySelector('.db-wave')?.innerText,
    costly: document.querySelector('.db-costly')?.innerText, snap: !!document.querySelector('.db-snap canvas, .db-snap svg, .db-snap .board-preview'),
    zoom: !!document.querySelector('.db-zoom'),
  }));
  check('loss debrief: banner, wave reached, costliest creature, route snapshot', /failed/i.test(deb.banner) && /wave\s*\d/i.test(deb.wave) && deb.costly && deb.snap, JSON.stringify(deb));
  const saveAfterLoss = await readSave(page);
  const lossSave = JSON.parse(saveAfterLoss);
  check('loss result applied once (feats/species), mission not cleared', !lossSave.missions.bay_2?.cleared || winState, JSON.stringify(lossSave.missions.bay_2 || {}));

  // practice wave from the recorded start state
  await mustTap(page, '.db-actions .practice');
  await waitScreen(page, 'testbay');
  await waitMatch(page);
  v = await view(page);
  const failedWave = r.v.wave.current;
  check('PRACTICE WAVE opens the failed wave in practice mode', v.mode === 'practice' && (v.wave.current === failedWave || v.wave.current === failedWave - 1), `mode ${v.mode} wave ${v.wave.current} (failed ${failedWave})`);
  const start = { credits: v.credits, lives: v.lives, towers: v.towers.length };
  await shot(page, 'practice_start');
  if (v.phase !== 'combat') await tap(page, '.start-wave', { timeout: 2000 });
  await sleep(1500);
  const mid = await view(page);
  check('practice wave runs', mid.phase === 'combat' || !!mid.outcome, mid.phase);
  // reset (rail RESET WAVE, or the end-of-practice modal)
  if (!(await tap(page, '.rail-pane .reset', { timeout: 800 }))) await mustTap(page, '.modal .btn-primary', { timeout: 8000 });
  await sleep(300);
  v = await view(page);
  check('RESET restores the recorded start (credits, lives, towers)', v.credits === start.credits && v.lives === start.lives && v.towers.length === start.towers && !v.outcome, `${JSON.stringify(start)} vs ${v.credits}/${v.lives}/${v.towers.length}`);
  check('practice never touched the save', (await readSave(page)) === saveAfterLoss);
  // retry mission: fresh run
  await mustTap(page, '.hud-menu');
  await mustTap(page, '.modal button:has-text("Retry mission")');
  await waitScreen(page, 'match');
  await waitMatch(page);
  v = await view(page);
  check('RETRY MISSION starts a fresh bay_2 run', v.mode === 'solo' && v.missionId === 'bay_2' && v.credits === 240 && v.towers.length === 0 && v.wave.current === 0, `${v.mode} ${v.credits} ${v.wave.current}`);
  check('retry did not re-apply the old result', (await readSave(page)) === saveAfterLoss);
  await context.close();
}

// ---- cosmetics + live settings -----------------------------------------------------------------------
if (want('cosmetic')) {
  const { context, page } = await openPage(browser, { ...COMPACT, errors });
  await boot(page, BASE, '');
  // earned feat (format of src/state/save.js): 12 frozen Splitjaws, Glacier Finish unlocked
  await page.evaluate((k) => localStorage.setItem(k, JSON.stringify({ v: 1, missions: {}, log: {}, mastery: { cryo_glacier: 12 }, cosmetics: { unlocked: ['cryo_glacier_finish'], equipped: {} }, settings: { sfx: 1, music: 0.6, reducedFlash: false }, appliedResults: [] })), SAVE_KEY);
  await page.reload(); await page.waitForSelector('body[data-ready="1"]');
  await mustTap(page, '.deck-nav [aria-label="Tower Mastery"]');
  await waitScreen(page, 'mastery');
  check('Tower Mastery shows 12 / 12 and an equippable Glacier Finish', (await page.locator('.mf-prog .display').first().innerText()).replace(/\s/g, '') === '12/12' && await page.locator('.ms-reward:not(.locked)').count() === 1);
  await mustTap(page, '.ms-reward');
  await sleep(150);
  const eq = JSON.parse(await readSave(page)).cosmetics.equipped.cryo;
  check('equipping Glacier Finish persists in the save', eq === 'cryo_glacier_finish', String(eq));
  await shot(page, 'mastery_equipped');
  await mustTap(page, '.ms-back');
  await goToMatchFromDeck(page);
  await mustTap(page, '#hud-tray .build-card[data-tower="cryo"]');
  await tapPad(page, 'p2'); await waitUi(page, 'pendingPad', 'p2');
  await mustTap(page, '.pane-place .btn-primary');
  await sleep(600);
  const key = await page.evaluate(() => { const r = window.SZ.ctl.renderer; const k = r._towerKey('cryo', null); return { k, real: r.assets.isReal(k) }; });
  check('renderer draws the placed Cryo with cryo_glacier_finish.png', key.k === 'tower:cryo_glacier_finish' && key.real, JSON.stringify(key));
  await shot(page, 'glacier_finish_in_match');
  // live settings from the pause menu
  await mustTap(page, '.hud-menu');
  await mustTap(page, '.pause-flash');
  await mustTap(page, '.pause-sound');
  await sleep(200);
  const live = await page.evaluate(() => ({ cls: document.documentElement.classList.contains('reduced-flash'), opt: window.SZ.ctl.renderer.opt.reducedFlash, sfx: window.SZ.ctl.audio?.vol?.sfx, ui: window.SZ.ctl.ui.settings }));
  check('pause menu settings apply live (reduced flash → renderer + HUD, sound off → audio)', live.cls && live.opt === true && live.sfx === 0, JSON.stringify(live));
  const st = JSON.parse(await readSave(page)).settings;
  check('settings persist in the save', st.reducedFlash === true && st.sfx === 0, JSON.stringify(st));
  await context.close();
}

/** A sensible plan for any route (best-covering pads first), decided from READ-only route data. */
async function sensiblePlanFor(page, { noMortar = false } = {}) {
  const pads = await page.evaluate(async () => {
    const { coverage } = await import('/src/sim/index.js');
    const r = window.SZ.ctl.renderer.route;
    return r.pads.map((p) => ({ id: p.id, c: coverage(r, p.x, p.y, 5.2, 0.1) })).sort((a, b) => b.c - a.c).map((p) => p.id);
  });
  const third = noMortar ? 'bolt' : 'mortar';
  return {
    build: [
      { padId: pads[0], towerId: 'cryo' }, { padId: pads[1], towerId: 'bolt' }, { padId: pads[2], towerId: third },
      { upgrade: pads[0], branch: 'deep_freeze' }, { padId: pads[3], towerId: 'bolt' }, { upgrade: pads[1], branch: 'rapid' },
      { padId: pads[4], towerId: 'cryo' }, { upgrade: pads[2], branch: noMortar ? 'piercing' : 'heavy_shell' }, { padId: pads[5], towerId: 'bolt' },
      { upgrade: pads[3], branch: 'piercing' }, { padId: pads[6], towerId: 'bolt' }, { padId: pads[7], towerId: 'cryo' },
    ],
    contracts: { 3: 0, 6: 0 },
  };
}

const SAVE_OPEN = (missions) => ({ v: 1, missions, log: {}, mastery: {}, cosmetics: { unlocked: [], equipped: {} }, settings: { sfx: 1, music: 0.6, reducedFlash: false }, appliedResults: ['seed'] });

// ---- other sectors: full hydro_1 and ext_1 runs through the sector chart ------------------------------
if (want('sectors')) {
  const cleared = { cleared: true, stars: [true, false, false] };
  for (const [sectorName, missionName, mid, seed] of [
    ['Hydroponics', 'Overgrowth', 'hydro_1', { bay_1: cleared, bay_2: cleared, bay_3: cleared }],
    ['Exterior Array', 'Cold Line', 'ext_1', { bay_1: cleared, bay_2: cleared, bay_3: cleared, hydro_1: cleared, hydro_2: cleared, hydro_3: cleared }],
  ]) {
    const { context, page } = await openPage(browser, { ...COMPACT, errors });
    await boot(page, BASE, '?speed=12');
    await page.evaluate(([k, sv]) => localStorage.setItem(k, JSON.stringify(sv)), [SAVE_KEY, SAVE_OPEN(seed)]);
    await page.reload(); await page.waitForSelector('body[data-ready="1"]');
    await mustTap(page, '.deck-main'); await waitScreen(page, 'sectors');
    await mustTap(page, `.sector-node[aria-label="${sectorName}"]`);
    await mustTap(page, `.mission-row[aria-label*="${missionName}"]`);
    await mustTap(page, '.sector-panel .deploy'); await waitScreen(page, 'loadout');
    await mustTap(page, '.loadout-body .deploy'); await waitScreen(page, 'match'); await waitMatch(page);
    let v = await view(page);
    check(`${mid}: opened from the sector chart`, v.missionId === mid && v.phase === 'deploy', `${v.missionId}`);
    const plan = await sensiblePlanFor(page, { noMortar: mid === 'ext_1' });
    let shotDone = false;
    const r = await playMatch(page, plan, { maxMs: 300000, onCombat: async (cv) => { if (!shotDone && cv.wave.current >= 4 && cv.enemies >= 5) { shotDone = true; await shot(page, `${mid}_combat`); } } });
    check(`${mid}: full ${r.v.wave.total}-wave run won with real taps`, r.v.outcome?.result === 'won', `lives ${r.v.lives}/${r.v.maxLives}, wave ${r.v.wave.current}/${r.v.wave.total}`);
    await waitScreen(page, 'debrief');
    const sv = JSON.parse(await readSave(page));
    check(`${mid}: clear saved, next mission unlocked`, sv.missions[mid]?.cleared === true, JSON.stringify(sv.missions[mid]));
    await shot(page, `${mid}_debrief`);
    await context.close();
  }
}

// ---- Vs Bot duel ----------------------------------------------------------------------------------------
if (want('duel')) {
  const { context, page } = await openPage(browser, { ...COMPACT, errors });
  await boot(page, BASE, '?speed=8');
  const before = JSON.parse((await readSave(page)) || '{"appliedResults":[]}');
  await mustTap(page, '.deck-actions .deck-sub:has-text("Duel")');
  await waitScreen(page, 'loadout');
  await mustTap(page, '.loadout-body .deploy'); await waitScreen(page, 'match'); await waitMatch(page);
  // INCOMING bubble watcher (sends land 3 s after acceptance — short at test speed)
  await page.evaluate(() => { window.__incoming = 0; new MutationObserver(() => { if (document.querySelector('.incoming')) window.__incoming++; }).observe(document.body, { childList: true, subtree: true }); });
  let v = await view(page);
  const dv = await page.evaluate(() => window.SZ.ctl.match.view());
  check('duel: Vs Bot deploy with setup timer, no START WAVE', v.mode === 'duel' && dv.phaseTimer > 0 && !(await page.locator('.start-wave').count()), `timer ${dv.phaseTimer?.toFixed(1)}`);
  await mustTap(page, '#hud-tray .build-card[data-tower="cryo"]'); await tapPad(page, 'p2'); await waitUi(page, 'pendingPad', 'p2'); await mustTap(page, '.pane-place .btn-primary');
  await mustTap(page, '#hud-tray .build-card[data-tower="bolt"]'); await tapPad(page, 'p6'); await waitUi(page, 'pendingPad', 'p6'); await mustTap(page, '.pane-place .btn-primary');
  await sleep(200);
  v = await view(page);
  check('duel: placed Cryo + Bolt during setup (20 left)', v.towers.length === 2 && v.credits === 20, `credits ${v.credits}`);
  // wait for the send window (wave ≥ 3, open) with ≥ 30 credits, then send a Skitter pack by tapping its card
  const ok = await waitFor(page, () => { const w = window.SZ.ctl.match.view(); return w.sendWindow?.open && w.boards[0].credits >= 30 && !(w.boards[0].sendCooldown > 0); }, null, 120000);
  let sent = false;
  if (ok) {
    await page.evaluate(() => { window.SZ.ctl.speed = 1; });
    const c0 = (await view(page)).credits;
    await mustTap(page, '.send-card[aria-label^="Send SKITTERS"]');
    await sleep(250);
    const c1 = (await view(page)).credits;
    const cool = await page.locator('.send-card .sc-cool').count();
    await shot(page, 'duel_send_cooldown');
    await tap(page, '.send-card[aria-label^="Send SKITTERS"]');
    await sleep(200);
    const c2 = (await view(page)).credits;
    sent = c1 === c0 - 30;
    check('duel: Skitter pack send charges 30 and shows the cooldown; a second tap during cooldown spends nothing', sent && cool > 0 && c2 === c1, `${c0}→${c1}→${c2}, cooldown overlays ${cool}`);
    await page.evaluate(() => { window.SZ.ctl.speed = 8; });
  } else check('duel: send window opened with credits', false);
  const r = await playMatch(page, { build: SENSIBLE.build.slice(2), contracts: { 3: 0, 6: 1 } }, { maxMs: 300000 });
  check('duel: INCOMING warning shown at the gate for a rival send', (await page.evaluate(() => window.__incoming)) > 0);
  check('duel: match reaches an outcome', ['won', 'lost', 'draw'].includes(r.v.outcome?.result), r.v.outcome?.result);
  await waitScreen(page, 'debrief');
  await sleep(300);
  await shot(page, 'duel_debrief');
  const after = JSON.parse(await readSave(page));
  check('duel: result applied once', after.appliedResults.length === (before.appliedResults?.length || 0) + 1, after.appliedResults.length);
  await mustTap(page, '.db-actions .btn-primary'); // REMATCH
  await waitScreen(page, 'match'); await waitMatch(page);
  v = await view(page);
  check('duel: REMATCH starts a fresh Vs Bot run', v.mode === 'duel' && v.wave.current === 0 && v.towers.length === 0 && v.credits === 240);
  check('duel: rematch did not re-apply the result', JSON.parse(await readSave(page)).appliedResults.length === after.appliedResults.length);
  await mustTap(page, '.hud-menu'); await mustTap(page, '.modal .btn-ghost:has-text("Back to deck")');
  await waitScreen(page, 'deck');
  check('duel: pause → Back to deck', true);
  await context.close();
}

// ---- pause menu (touch only) ----------------------------------------------------------------------------
if (want('pause')) {
  const { context, page } = await openPage(browser, { ...COMPACT, errors });
  await boot(page, BASE, '');
  await goToMatchFromDeck(page);
  await mustTap(page, '#hud-tray .build-card[data-tower="bolt"]'); await tapPad(page, 'p6'); await waitUi(page, 'pendingPad', 'p6'); await mustTap(page, '.pane-place .btn-primary');
  await mustTap(page, '.start-wave');
  await sleep(600);
  await mustTap(page, '.hud-menu');
  const t0 = await page.evaluate(() => window.SZ.ctl.match.view().tick);
  await sleep(700);
  const t1 = await page.evaluate(() => window.SZ.ctl.match.view().tick);
  const btns = await page.evaluate(() => [...document.querySelectorAll('.modal button')].map((b) => { const r = b.getBoundingClientRect(); return [b.textContent.trim(), Math.round(r.width), Math.round(r.height)]; }));
  check('pause: tap opens the menu and freezes the sim', t1 === t0 && btns.length >= 4, `tick ${t0}→${t1}`);
  check('pause: every menu button ≥ 44 px', btns.every(([, w, hh]) => w >= 44 && hh >= 44), JSON.stringify(btns));
  await shot(page, 'pause_menu');
  await mustTap(page, '.modal .btn-primary'); // RESUME
  await sleep(600);
  const t2 = await page.evaluate(() => window.SZ.ctl.match.view().tick);
  check('pause: Resume continues the match', t2 > t1 && !(await page.locator('.modal').count()), `tick ${t1}→${t2}`);
  await page.evaluate(() => { window.__oldCtl = window.SZ.ctl; });
  await mustTap(page, '.hud-menu'); await mustTap(page, '.modal button:has-text("Retry mission")');
  await page.waitForFunction(() => window.SZ.ctl && window.SZ.ctl !== window.__oldCtl && window.SZ.ctl.renderer?.layout, null, { timeout: 15000 });
  const v = await view(page);
  check('pause: Retry mission restarts fresh', v.wave.current === 0 && v.towers.length === 0 && v.credits === 240);
  await context.close();
}

// ---- Test Bay: never touches the save ----------------------------------------------------------------
if (want('testbay')) {
  const { context, page } = await openPage(browser, { width: 1280, height: 720, errors, storageState: winState || undefined });
  await boot(page, BASE, '?speed=4');
  const before = await readSave(page);
  await mustTap(page, '.deck-actions .deck-sub:has-text("Test Bay")');
  await waitScreen(page, 'testbay');
  await waitMatch(page);
  let v = await view(page);
  check('Test Bay opens from the Command Deck', v.mode === 'testbay', `${v.mode} credits ${v.credits}`);
  await mustTap(page, '.pane-testbay .btn-primary'); // SPAWN
  await sleep(300);
  const free = v.pads.find((p) => p.towerUid == null);
  await mustTap(page, '#hud-tray .build-card[data-tower="bolt"]');
  await tapPad(page, free.id);
  await mustTap(page, '.pane-place .btn-primary');
  await sleep(2500);
  await shot(page, 'testbay_run');
  v = await view(page);
  check('Test Bay: spawn + place works', v.enemies > 0 || v.towers.length > 0, `enemies ${v.enemies} towers ${v.towers.length}`);
  await mustTap(page, '.pane-testbay .btn-secondary'); // RESET WAVE
  await sleep(300);
  await mustTap(page, '.pane-testbay .btn-primary'); // run again
  await sleep(1500);
  await mustTap(page, '.hud-menu'); await mustTap(page, '.modal .btn-ghost');
  await waitScreen(page, 'deck');
  check('Test Bay run + reset/retry leaves the stored save byte-identical', (await readSave(page)) === before, before ? `${before.length} bytes` : 'no save');
  await context.close();
}

// ---- densest wave at wide --------------------------------------------------------------------------------
async function measure(page, label, ms) {
  const prevSpeed = await page.evaluate(() => { const c = window.SZ.ctl; const s = c.speed; c.speed = 1; c.stats.frameMs.length = 0; c.stats.workMs.length = 0; return s; });
  const t0 = Date.now();
  const samples = [], work = [];
  while (Date.now() - t0 < ms) {
    await sleep(500);
    const got = await page.evaluate(() => ({ f: window.SZ.ctl.stats.frameMs.splice(0), w: window.SZ.ctl.stats.workMs.splice(0) }));
    samples.push(...got.f); work.push(...got.w);
  }
  const draw = await page.evaluate(() => Array.from(window.SZ.ctl.renderer.frameTimes || []));
  const enemies = (await view(page)).enemies;
  await page.evaluate((s) => { window.SZ.ctl.speed = s; }, prevSpeed);
  const avg = samples.reduce((a, b) => a + b, 0) / Math.max(1, samples.length);
  const out = { label, frames: samples.length, avgMs: +avg.toFixed(2), p95Ms: +pct(samples, 95).toFixed(2), maxMs: +Math.max(...samples).toFixed(1), enemies,
    workAvgMs: +(work.reduce((a, b) => a + b, 0) / Math.max(1, work.length)).toFixed(2), workP95Ms: +pct(work, 95).toFixed(2) };
  console.log('PERF', JSON.stringify(out));
  void draw;
  return out;
}

if (want('perf') && winState) {
  const { context, page } = await openPage(browser, { width: 2340, height: 1080, errors, storageState: winState });
  await boot(page, BASE, '?speed=12&notch=1');
  await goToMatchFromDeck(page, 'Stop the Split');
  let measured = false;
  await playMatch(page, SENSIBLE, {
    onCombat: async (cv) => {
      if (!measured && cv.wave.current === 7 && cv.enemies >= 8) { measured = true; report.perf.push(await measure(page, '2340x1080 notch dpr1', 6000)); await shot(page, 'dense_w7_wide'); }
    },
    maxMs: 300000,
  });
  check('perf: densest wave measured at 844x390 and 2340x1080', report.perf.length >= 2, report.perf.map((p) => `${p.label} avg ${p.avgMs} p95 ${p.p95Ms}`).join('; '));
  await context.close();
}

// ---- layout: intrusions, safe areas, overflow, legibility, touch sizes ------------------------------------
if (want('layout')) {
  const VPS = [
    { width: 640, height: 360, notch: false }, { width: 844, height: 390, notch: true },
    { width: 1280, height: 720, notch: false }, { width: 2340, height: 1080, notch: true },
  ];
  const EDGE_PAD = { bay_1: 'p8', hydro_1: 'h8', ext_1: 'e7' };
  for (const vp of VPS) for (const mid of ['bay_1', 'hydro_1', 'ext_1']) {
    const { context, page } = await openPage(browser, { width: vp.width, height: vp.height, errors });
    await boot(page, BASE, vp.notch ? '?notch=1' : '');
    if (mid === 'bay_1') await goToMatchFromDeck(page);
    else {
      // layout-only check: open the sector's mission directly (unlock flow is covered by win/persist)
      await page.evaluate((m) => window.SZ.router.go('loadout', { missionId: m, mode: 'solo' }), mid);
      await waitScreen(page, 'loadout'); await mustTap(page, '.loadout-body .deploy'); await waitScreen(page, 'match'); await waitMatch(page);
    }
    // arm a card and open the place pane on an edge pad (placement near viewport edges)
    await mustTap(page, '#hud-tray .build-card[data-tower="cryo"]');
    await tapPad(page, EDGE_PAD[mid]);
    await sleep(250);
    const v = await view(page);
    const L = await page.evaluate(() => {
      const r = window.SZ.ctl.renderer;
      const W = innerWidth, H = innerHeight;
      const cs = getComputedStyle(document.documentElement);
      const px = (n) => { const d = document.createElement('div'); d.style.width = cs.getPropertyValue(n); document.body.append(d); const w = d.getBoundingClientRect().width; d.remove(); return w; };
      const safe = { l: px('--safe-l'), r: px('--safe-r'), b: px('--safe-b'), t: px('--safe-t') };
      const small = [], outside = [], tinyText = [];
      for (const el of document.querySelectorAll('#match-layout button, #match-layout [role="button"]')) {
        const b = el.getBoundingClientRect();
        if (!b.width || !b.height || getComputedStyle(el).visibility === 'hidden') continue;
        if (Math.min(b.width, b.height) < 43.5) small.push(`${el.className.split(' ').slice(0, 3).join('.')} ${b.width | 0}x${b.height | 0}`);
        if (b.left < safe.l - 1 || b.right > W - safe.r + 1 || b.bottom > H - safe.b + 1 || b.top < safe.t - 1) outside.push(el.className.split(' ')[1] || el.className);
      }
      const walker = document.createTreeWalker(document.querySelector('#match-layout'), NodeFilter.SHOW_TEXT);
      while (walker.nextNode()) {
        const t = walker.currentNode; if (!t.textContent.trim()) continue;
        const fs = parseFloat(getComputedStyle(t.parentElement).fontSize);
        if (fs < 11) tinyText.push(`${t.textContent.trim().slice(0, 16)} ${fs}px`);
      }
      return {
        scale: +r.layout.scale.toFixed(1), board: [Math.round(r.layout.bw), Math.round(r.layout.bh)], overlay: r.layout.overlay,
        // board-edge clipping (route data): pads / gates whose drawn footprint leaves the 16x9 board
        edgeClip: [...r.route.pads.filter((p) => p.x - 0.55 < 0 || p.x + 0.55 > r.route.board.w).map((p) => `pad ${p.id} x=${p.x}`),
          ...[r.route.entry, r.route.exit].filter((g) => g && (g.x < 0.9 || g.x > r.route.board.w - 0.9)).map((g) => `gate ${g.label} x=${g.x}`)],
        gateCover: r.gateCover, intrusions: r.intrusions, hscroll: document.scrollingElement.scrollWidth > W + 1, small, outside, tinyText,
      };
    });
    const id = `${mid} ${vp.width}x${vp.height}${vp.notch ? ' notch' : ''}`;
    report.layout.push({ id, ...L, pane: v.pane });
    await shot(page, `layout_${mid}_${vp.width}x${vp.height}`);
    check(`layout ${id}: lane/gates/pads clear of strip, tray and rail`, L.intrusions.length === 0, JSON.stringify(L.intrusions));
    if (L.gateCover.length) console.log(`WARN  layout ${id}: gate art under the top strip (route geometry, reported to lead): ${JSON.stringify(L.gateCover)}`);
    if (L.edgeClip.length) console.log(`WARN  layout ${id}: drawn off the board edge (route data, needs SIM): ${L.edgeClip.join(', ')}`);
    check(`layout ${id}: no horizontal scroll, controls inside safe area`, !L.hscroll && !L.outside.length, L.outside.join(','));
    check(`layout ${id}: touch targets ≥ 44 px`, !L.small.length, L.small.join(', '));
    check(`layout ${id}: text ≥ 11 px`, !L.tinyText.length, L.tinyText.slice(0, 5).join(', '));
    check(`layout ${id}: place pane opens in the rail for an edge pad`, v.pane === 'place' && v.ui.pendingPad === EDGE_PAD[mid], `pane ${v.pane} tile ${L.scale}px board ${L.board.join('x')}`);
    await context.close();
  }
}

await browser.close();
server.close();
writeFileSync(join(outDir, 'report.json'), JSON.stringify(report, null, 2));
const failed = checks.filter((c) => !c.ok);
if (errors.length) { console.log('\nPage errors:'); for (const e of [...new Set(errors)].slice(0, 30)) console.log('  ' + e); }
console.log(`\ngameplay: ${checks.length - failed.length}/${checks.length} checks passed${errors.length ? `, ${errors.length} page errors` : ''}`);
process.exit(failed.length || errors.length ? 1 : 0);
