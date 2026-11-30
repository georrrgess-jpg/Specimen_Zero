// Render harness (render-dev.html). Real sim + renderer + input + audio, click-to-place, autoplay,
// and ?capture=<scenario> to freeze at scripted situations for screenshots / perf.
//   ?capture=frozen_split|upgrade|titan|dense|armed|stress   ?auto=0|1   ?speed=1|2|4   ?mission=bay_2
//   ?reduced=1 (reduced flash)   ?nohud=1   ?dashes=center
import { createMatch, createTestBay, DT } from '../sim/index.js';
import { TOWERS } from '../content/towers.js';
import { createBoardView } from './index.js';
import { PlanPlayer, DEMO_PLAN } from './devplay.js';

const q = new URLSearchParams(location.search);
const scenario = q.get('capture') || 'live';
if (q.get('nohud') === '1') document.documentElement.classList.add('nohud');

const $ = (id) => document.getElementById(id);
const host = $('board-host');
const state = { armed: null, preview: null, selected: null, speed: +(q.get('speed') || 1), auto: q.get('auto') !== '0', paused: false, showRanges: false };
const perf = { render: [], sim: [], frameDt: [], enemies: [] };
const taps = [];
window.__sz = { ready: false, perf, taps, state };

let match = scenario === 'stress' ? createTestBay({ routeId: 'specimen_bay', budget: 9999 }) : createMatch({ missionId: q.get('mission') || 'bay_2' });
let player = new PlanPlayer(match, DEMO_PLAN);

const bv = createBoardView(host, {
  match,
  options: { reducedFlash: q.get('reduced') === '1', laneDashes: q.get('dashes') || 'edges', hudSelectors: { top: ['#hud-top'] } },
  onPadTap: (padId) => { taps.push({ kind: 'pad', padId }); onPad(padId); },
  onTowerTap: (uid) => { taps.push({ kind: 'tower', uid }); onTower(uid); },
  onBackgroundTap: () => { taps.push({ kind: 'background' }); state.armed = null; state.preview = null; state.selected = null; syncUi(); },
});
const { renderer, input, audio } = bv;
// rival-preview style schematic (miniMode) drawn from the same live state
const mini = createBoardView($('mini'), { match, audio: false, miniMode: true, options: { miniMode: true, autoDpr: false } });
Object.assign(window.__sz, { renderer, input, audio, get match() { return match; } });

// ---------------------------------------------------------------- HUD stubs
const tray = $('hud-tray');
for (const id of ['cryo', 'bolt', 'mortar']) {
  const b = document.createElement('button');
  b.className = 'card'; b.dataset.tower = id;
  b.innerHTML = `<img src="assets/towers/${id}.png" alt=""><span>${TOWERS[id].name.toUpperCase()}<br><small>◈ ${TOWERS[id].cost}</small></span>`;
  b.addEventListener('click', () => { state.armed = state.armed === id ? null : id; state.preview = null; state.selected = null; audio.play('tick'); syncUi(); });
  tray.append(b);
}
const rail = $('hud-rail');
function railHtml() {
  const v = match.view(), b = v.boards[0];
  const sel = state.selected != null ? b.towers.find((t) => t.uid === state.selected) : null;
  let h = `<button id="b-start" class="${['deploy', 'intermission'].includes(v.phase) ? 'hot' : ''}">START WAVE</button>
    <div class="row"><button id="b-auto">${state.auto ? 'AUTO ✓' : 'AUTO'}</button><button id="b-speed">×${state.speed}</button></div>
    <div class="row"><button id="b-rng">${state.showRanges ? 'RANGES ✓' : 'RANGES'}</button><button id="b-flash">${renderer.opt.reducedFlash ? 'LOW FLASH ✓' : 'LOW FLASH'}</button></div>
    <div class="row"><button id="b-pause">${state.paused ? 'RESUME' : 'PAUSE'}</button><button id="b-snd">SOUND</button></div>`;
  if (sel) {
    const def = TOWERS[sel.towerId];
    h += `<h4>${def.name.toUpperCase()}</h4>`;
    if (!sel.branch) for (const [bid, br] of Object.entries(def.branches)) h += `<button data-up="${bid}">${br.name.toUpperCase()} ◈${def.upgradeCost}</button>`;
    else h += `<div>${def.branches[sel.branch]?.name}</div>`;
  }
  if (state.armed && state.preview) h += `<h4>PLACE ${state.armed.toUpperCase()}?</h4><button id="b-place" class="hot">CONFIRM ◈${TOWERS[state.armed].cost}</button>`;
  h += `<div id="log"></div>`;
  return h;
}
let railSig = '';
function syncUi(force) {
  const v = match.view();
  const sig = [v.phase, state.selected, state.armed, state.preview, state.auto, state.speed, state.showRanges, state.paused, renderer.opt.reducedFlash, v.boards[0].towers.map((t) => t.branch).join()].join('|');
  if (sig !== railSig || force) {
    railSig = sig; rail.innerHTML = railHtml();
    rail.querySelector('#b-start').onclick = () => match.startWave();
    rail.querySelector('#b-auto').onclick = () => { state.auto = !state.auto; player.enabled = state.auto; syncUi(); };
    rail.querySelector('#b-speed').onclick = () => { state.speed = state.speed === 1 ? 2 : state.speed === 2 ? 4 : 1; syncUi(); };
    rail.querySelector('#b-rng').onclick = () => { state.showRanges = !state.showRanges; syncUi(); };
    rail.querySelector('#b-flash').onclick = () => { renderer.setOptions({ reducedFlash: !renderer.opt.reducedFlash }); syncUi(); };
    rail.querySelector('#b-pause').onclick = () => { state.paused = !state.paused; syncUi(); };
    rail.querySelector('#b-snd').onclick = () => { audio.unlock(); audio.startAmbient(); audio.play('horn'); };
    const pl = rail.querySelector('#b-place'); if (pl) pl.onclick = () => onPad(state.preview);
    for (const b of rail.querySelectorAll('[data-up]')) b.onclick = () => { const r = match.upgradeTower({ towerUid: state.selected, branch: b.dataset.up }); if (!r.ok) audio.play('deny'); syncUi(true); };
  }
  for (const c of tray.children) c.classList.toggle('on', c.dataset.tower === state.armed);
  renderer.setUiState({ armedTower: state.armed, previewPadId: state.preview, selectedTowerUid: state.selected, showRanges: state.showRanges });
}

function onPad(padId) {
  if (!state.armed) { state.selected = null; syncUi(); return; }
  if (state.preview !== padId) { state.preview = padId; audio.play('tick'); syncUi(); return; }
  const r = match.placeTower({ padId, towerId: state.armed });
  if (!r.ok) audio.play('deny');
  else { state.armed = null; state.preview = null; }
  syncUi(true);
}
function onTower(uid) { state.armed = null; state.preview = null; state.selected = state.selected === uid ? null : uid; audio.play('tick'); syncUi(); }

function hudText(v) {
  const b = v.boards[0];
  $('t-wave').textContent = `WAVE ${v.wave.current}/${v.wave.total || 8}  ${v.phase.toUpperCase()}`;
  $('t-lives').textContent = `♥ ${b.lives}/${b.maxLives}`;
  $('t-cred').textContent = `◈ ${b.credits}`;
}

// ---------------------------------------------------------------- live loop
function pump(evs) {
  if (!evs.length) return;
  renderer.handleEvents(evs);
  for (const e of evs) audio.handleEvent(e, 0);
}
let last = 0, frameNo = 0;
function loop(t) {
  const dt = last ? Math.min(0.1, (t - last) / 1000) : 1 / 60; last = t;
  if (!state.paused && window.__sz.live !== false) {
    const s0 = performance.now();
    if (state.auto) player.update(dt * state.speed);
    window.__sz.onFrame?.();
    match.step(dt, state.speed);
    perf.sim.push(performance.now() - s0);
    pump(match.drainEvents());
  }
  const r0 = performance.now();
  renderer.frame(t);
  if ((frameNo & 1) === 0) mini.renderer.frame(t);
  perf.render.push(performance.now() - r0);
  perf.frameDt.push(dt * 1000);
  perf.enemies.push(renderer.view?.boards?.[0]?.enemies?.length || 0);
  for (const k of ['render', 'sim', 'frameDt', 'enemies']) if (perf[k].length > 4000) perf[k].splice(0, 2000);
  if ((frameNo++ & 15) === 0 && renderer.view) {
    hudText(renderer.view); syncUi();
    const n = Math.min(60, perf.render.length);
    const avg = perf.render.slice(-n).reduce((a, x) => a + x, 0) / Math.max(1, n);
    $('t-perf').textContent = `${renderer.view.boards[0].enemies.length} foes · draw ${avg.toFixed(1)} ms · dpr ${renderer.layout?.dpr}`;
  }
  requestAnimationFrame(loop);
}

// ---------------------------------------------------------------- capture scenarios
const PLANS = {};
const LEAN_PLAN = { build: [{ padId: 'p2', towerId: 'cryo' }, { padId: 'p6', towerId: 'bolt' }, { padId: 'p5', towerId: 'mortar' }], contracts: { 3: 'A', 6: 'B' } };
const SHOWCASE_PLAN = { build: [{ padId: 'p5', towerId: 'cryo' }, { padId: 'p6', towerId: 'bolt' }, { padId: 'p2', towerId: 'mortar' }], contracts: { 3: 'A', 6: 'A' } };
const DENSE_PLAN = { build: [{ padId: 'p6', towerId: 'cryo' }, { padId: 'p7', towerId: 'bolt' }, { padId: 'p5', towerId: 'mortar' }], contracts: { 3: 'A', 6: 'A' } };
let scenarioPlan = { dense: DENSE_PLAN, showcase: SHOWCASE_PLAN }[q.get('plan')] || DEMO_PLAN;
function freshPlayMatch() {
  match = createMatch({ missionId: q.get('mission') || 'bay_2' });
  player = new PlanPlayer(match, scenarioPlan, { pause: 1.2 });
  renderer.setMatch(match); mini.renderer.setMatch(match);
}
/** Headless fast-forward until pred(match, eventsThisTick) → returns tick, or -1. */
function findTick(pred, maxTicks = 30 * 60 * 25) {
  freshPlayMatch();
  for (let i = 0; i < maxTicks; i++) {
    player.update(DT); match.tick();
    const evs = match.drainEvents();
    if (pred(match, evs)) return match.state.tick;
    if (['won', 'lost', 'draw'].includes(match.phase)) return -1;
  }
  return -1;
}
/** Replay to `tick`, rendering the last `liveTicks` ticks (so beams/tracers/fx are mid-flight), then hold fx `settle` s. */
function replayTo(tick, { liveTicks = 24, settle = 0.1, alpha = 0.5 } = {}) {
  freshPlayMatch();
  let t = 1000;
  while (match.state.tick < tick) {
    player.update(DT); match.tick();
    const evs = match.drainEvents();
    if (match.state.tick > tick - liveTicks) { pump(evs); t += DT * 1000; renderer.frame(t, { alpha: 1 }); }
  }
  for (let k = 0; k < Math.round(settle * 60); k++) { t += 1000 / 60; renderer.frame(t, { alpha }); }
  return t;
}

const SCENARIOS = {
  frozen_split() {
    // a split-preventing kill in open view (below the top strip) with other specimens on the lane
    scenarioPlan = SHOWCASE_PLAN;
    const hit = (minY, minE) => (m, evs) => evs.some((e) => e.type === 'enemyDied' && e.frozen && e.splitSuppressed && e.y > minY) && m.state.boards[0].enemies.length >= minE;
    let T = -1;
    for (const [y, n] of [[3.5, 5], [3.5, 3], [2.6, 2], [0, 0]]) { T = findTick(hit(y, n)); if (T >= 0) break; }
    return replayTo(T, { settle: 0.13 });
  },
  upgrade() {
    const T = findTick((m) => m.state.wave === 4 && m.phase === 'combat' && m.view().wave.time > 6.5 && m.view().boards[0].enemies.some((e) => e.frozen));
    const t = replayTo(T, { settle: 0.05 });
    const cryo = match.view().boards[0].towers.find((x) => x.towerId === 'cryo');
    state.selected = cryo?.uid ?? null; syncUi(true);
    return t;
  },
  titan() {
    const T = findTick((m) => m.view().boards[0].enemies.some((e) => e.type === 'breach_titan' && e.coreOpen && m.view().wave.time > 0));
    return replayTo(T + 20, { settle: 0.05 });
  },
  dense() {
    // the busiest tick of the busiest wave (most live enemies)
    scenarioPlan = DENSE_PLAN; // fewer towers → the busiest moment of a real wave
    let best = { n: -1, tick: 0 };
    freshPlayMatch();
    for (let i = 0; i < 30 * 60 * 25 && !['won', 'lost', 'draw'].includes(match.phase); i++) {
      player.update(DT); match.tick(); match.drainEvents();
      const n = match.state.boards[0].enemies.length;
      if (n > best.n) best = { n, tick: match.state.tick };
    }
    window.__sz.denseTick = best;
    return replayTo(best.tick, { settle: 0.03 });
  },
  armed() {
    const T = findTick((m) => m.phase === 'intermission' && m.state.wave === 2);
    const t = replayTo(T, { settle: 0.2 });
    state.armed = 'mortar'; state.preview = 'p7'; syncUi(true);
    return t;
  },
  stress() {
    // Test Bay: towers + a big mixed pack for a worst-case frame-time check
    // 40 specimens spread along the lane, topped up every frame, with 6 towers firing
    match = createTestBay({ routeId: 'specimen_bay', budget: 99999 });
    renderer.setMatch(match); mini.renderer.setMatch(match);
    for (const [padId, towerId] of [['p2', 'cryo'], ['p6', 'bolt'], ['p5', 'mortar'], ['p3', 'bolt'], ['p7', 'cryo'], ['p1', 'mortar']]) match.placeTower({ padId, towerId });
    const mix = ['skitter', 'hull_crawler', 'splitjaw', 'skitter', 'splitjaw_offspring', 'hull_crawler', 'splitjaw', 'skitter'];
    let k = 0;
    const top = () => {
      const n = match.state.boards[0].enemies.length;
      for (let i = n; i < 40; i++) match.debugSpawn({ type: mix[k++ % mix.length], dist: n === 0 ? i * 0.75 : Math.random() * 3 });
      if (!match.state.boards[0].enemies.some((e) => e.type === 'breach_titan')) match.debugSpawn({ type: 'breach_titan', dist: 8 });
    };
    top();
    window.__sz.onFrame = top;
    return 0;
  },
};

async function boot() {
  syncUi(true);
  await bv.renderer.assets.settled(6000);
  if (document.fonts?.ready) await document.fonts.ready;
  renderer.resize();
  if (scenario !== 'live' && SCENARIOS[scenario]) {
    window.__sz.live = false;
    let t = 0;
    try { t = SCENARIOS[scenario](); } catch (e) { console.error('scenario failed', e); }
    if (scenario === 'stress') { window.__sz.live = true; player.enabled = false; state.auto = false; requestAnimationFrame(loop); }
    else { renderer.frame(t + 16, { alpha: 0.5 }); mini.renderer.frame(t + 16, { alpha: 0.5 }); hudText(match.view()); syncUi(true); }
    window.__sz.frameAt = (dtMs) => { t += dtMs; renderer.frame(t, { alpha: 0.5 }); };
  } else {
    const skip = +(q.get('skipTo') || 0);
    if (skip > 1) { // fast-forward (headless) to the start of wave N, then play live
      const T = findTick((m) => m.state.wave === skip && m.phase === 'combat');
      replayTo(T, { liveTicks: 0, settle: 0 });
      perf.render.length = perf.sim.length = perf.frameDt.length = perf.enemies.length = 0;
    }
    player.enabled = state.auto;
    requestAnimationFrame(loop);
  }
  window.__sz.intrusions = renderer.intrusions;
  window.__sz.ready = true;
}
boot();
