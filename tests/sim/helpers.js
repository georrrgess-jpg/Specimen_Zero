// Shared test fixtures: a straight test route, small test missions, scripted plans.
import { registerRoute } from '../../src/content/routes.js';
import { registerWaveSet } from '../../src/content/waves.js';
import { registerMission, SECTORS } from '../../src/content/missions.js';
import { CONTRACT_OFFERS } from '../../src/content/contracts.js';
import { createTestBay, createMatch, DT, coverage } from '../../src/sim/index.js';

// Straight line along y=5, 40 tiles. Pads at known x, 1.5 tiles off the lane.
export const LINE = registerRoute({
  id: 'test_line', sector: 'test', theme: 'test', name: 'Test Line',
  board: { w: 40, h: 10 },
  path: [[0, 5], [40, 5]],
  laneWidth: 0.95,
  entry: { x: 0, y: 5, label: 'IN' }, exit: { x: 40, y: 5, label: 'OUT' },
  pads: [
    { id: 'a', x: 10, y: 6.5 }, { id: 'b', x: 10, y: 3.5 }, { id: 'c', x: 12, y: 6.5 },
    { id: 'd', x: 20, y: 6.5 }, { id: 'e', x: 30, y: 6.5 }, { id: 'f', x: 38, y: 6.5 },
    { id: 'g', x: 38, y: 3.5 }, { id: 'h', x: 5, y: 6.5 },
  ],
  flagAt: 0.65,
  coreSections: [[0.30, 0.43], [0.68, 0.81]],
  landmarks: [],
});

/** Sandbox on the test line with a large budget. */
export function lab(budget = 100000) {
  return createTestBay({ routeId: 'test_line', budget });
}

export function ticks(m, n) {
  for (let i = 0; i < n; i++) m.tick();
}

export function events(m, type) {
  return m.drainEvents().filter((e) => !type || e.type === type);
}

/** Tick until predicate(match, events) is true; returns the events seen. Throws after max ticks. */
export function tickUntil(m, pred, max = 30 * 600) {
  const seen = [];
  for (let i = 0; i < max; i++) {
    m.tick();
    const ev = m.drainEvents();
    seen.push(...ev);
    if (pred(m, ev)) return seen;
  }
  throw new Error('tickUntil: condition not met');
}

export function playToPhase(m, phases, max = 30 * 600) {
  const set = new Set([].concat(phases));
  for (let i = 0; i < max && !set.has(m.phase); i++) {
    if (['won', 'lost', 'draw'].includes(m.phase)) throw new Error(`playToPhase: match ended (${m.phase}) before ${[...set]}`);
    m.tick(); m.drainEvents();
  }
  return m.phase;
}

// Test missions (registered into the live registries; each test file runs in its own process).
registerWaveSet('test_tiny', Array.from({ length: 8 }, (_, i) => ({
  // wave 3: four single-skitter groups so the wave stays open through the 24 s send window
  groups: i === 2 ? [0, 1, 2, 3].map(() => ({ type: 'skitter', count: 1 })) : [{ type: 'skitter', count: 1 }],
})));
CONTRACT_OFFERS.test_c3 = {
  id: 'test_c3',
  choices: [
    { id: 'test_c3_a', kind: 'kill_before_flag', creature: 'skitter', count: 2, text: 'Defeat 2 Skitters before the flag' },
    { id: 'test_c3_b', kind: 'kill_frozen', creature: 'skitter', count: 1, text: 'Defeat 1 frozen Skitter' },
  ],
};
SECTORS.test = { id: 'test', name: 'Test', order: 99, missions: ['test_duel', 'test_line_m'], finale: null, next: null };
registerMission({
  id: 'test_duel', sector: 'test', name: 'Test Duel', order: 1, route: 'specimen_bay', waveSet: 'test_tiny',
  contracts: { 3: 'test_c3' }, objective: { kind: 'kill', creature: 'skitter', count: 1 },
});
registerWaveSet('test_line_waves', [
  { groups: [{ type: 'skitter', count: 2 }] },
  { groups: [{ type: 'splitjaw', count: 1 }] },
  { groups: [{ type: 'skitter', count: 3 }] },
]);
registerMission({
  id: 'test_line_m', sector: 'test', name: 'Line', order: 2, route: 'test_line', waveSet: 'test_line_waves',
  contracts: { 3: 'test_c3' }, objective: { kind: 'kill', creature: 'skitter', count: 1 },
});

export { createMatch, DT };

// Scripted strategies for Specimen Bay (bay_2).
export const SENSIBLE_PLAN = {
  build: [
    { padId: 'p2', towerId: 'cryo' }, { padId: 'p6', towerId: 'bolt' },
    { padId: 'p5', towerId: 'mortar' }, { upgrade: 'p2', branch: 'deep_freeze' },
    { padId: 'p3', towerId: 'bolt' }, { upgrade: 'p6', branch: 'rapid' },
    { padId: 'p7', towerId: 'cryo' }, { upgrade: 'p5', branch: 'heavy_shell' },
    { padId: 'p1', towerId: 'bolt' }, { upgrade: 'p3', branch: 'piercing' },
  ],
  contracts: { 3: 'A', 6: 'B' },
};
export const WEAK_PLAN = {
  build: [{ padId: 'p2', towerId: 'cryo' }, { padId: 'p6', towerId: 'bolt' }],
  contracts: { 3: 'skip', 6: 'skip' },
};

/** Generic sensible build for any route: best-covering pads, Cryo+Bolt first, then Mortar and upgrades. */
export function sensiblePlanFor(route, { noMortar = false } = {}) {
  const pads = route.pads
    .map((p) => ({ id: p.id, c: coverage(route, p.x, p.y, 5.2, 0.1) }))
    .sort((a, b) => b.c - a.c || (a.id < b.id ? -1 : 1))
    .map((p) => p.id);
  const third = noMortar ? 'bolt' : 'mortar';
  return {
    build: [
      { padId: pads[0], towerId: 'cryo' }, { padId: pads[1], towerId: 'bolt' },
      { padId: pads[2], towerId: third }, { upgrade: pads[0], branch: 'deep_freeze' },
      { padId: pads[3], towerId: 'bolt' }, { upgrade: pads[1], branch: 'rapid' },
      { padId: pads[4], towerId: 'cryo' }, { upgrade: pads[2], branch: noMortar ? 'piercing' : 'heavy_shell' },
      { padId: pads[5], towerId: 'bolt' }, { upgrade: pads[3], branch: 'piercing' },
      { upgrade: pads[4], branch: 'wide_spray' }, { upgrade: pads[5], branch: 'rapid' },
    ],
    contracts: { 3: 'A', 6: 'B' },
  };
}
export function weakPlanFor(route) {
  const best = sensiblePlanFor(route).build[1].padId;
  return { build: [{ padId: best, towerId: 'bolt' }] };
}

// Build archetypes for balance regression tests (same generator as the tuning sweeps in README §9).
const ARCH_BRANCHES = { cryo: ['deep_freeze', 'wide_spray'], bolt: ['piercing', 'rapid'], mortar: ['heavy_shell', 'quake_shell'] };
export const ARCHETYPES = {
  monoBolt: ['bolt', 'bolt', 'bolt', 'bolt', 'bolt', 'bolt', 'bolt'],
  monoMortar: ['mortar', 'mortar', 'mortar', 'mortar', 'mortar', 'mortar'],
  boltMortar: ['bolt', 'bolt', 'mortar', 'bolt', 'bolt', 'mortar', 'bolt'],
  cryoBolt: ['cryo', 'bolt', 'bolt', 'cryo', 'bolt', 'bolt', 'bolt'],
  mix1: ['cryo', 'bolt', 'mortar', 'bolt', 'bolt', 'mortar', 'bolt'],
  mix2: ['cryo', 'bolt', 'mortar', 'bolt', 'cryo', 'mortar', 'bolt'],
};
/** Deterministic archetype build: coverage-ranked pads lightly shuffled by `seed`, upgrades as credits allow. */
export function archetypePlan(route, arch, seed = 1, upgrades = true) {
  let s = seed * 9301 + 49297;
  const rnd = () => ((s = (s * 1103515245 + 12345) % 2147483648) / 2147483648);
  const pads = route.pads
    .map((p) => [p.id, coverage(route, p.x, p.y, 5.2, 0.1)])
    .sort((a, b) => b[1] - a[1])
    .map((x) => x[0])
    .slice(0, 8);
  for (let i = 0; i < pads.length - 1; i++) if (rnd() < 0.4) [pads[i], pads[i + 1]] = [pads[i + 1], pads[i]];
  const order = ARCHETYPES[arch];
  const build = [];
  order.forEach((t, i) => {
    build.push({ padId: pads[i], towerId: t });
    if (upgrades && i >= 2) build.push({ upgrade: pads[i - 2], branch: ARCH_BRANCHES[order[i - 2]][rnd() < 0.5 ? 0 : 1] });
  });
  return { build, contracts: { 3: rnd() < 0.5 ? 'A' : 'B', 6: rnd() < 0.5 ? 'A' : 'B' } };
}

/** Duel player policy used in balance tests: sends a Skitter pack whenever affordable with a 60-credit cushion. */
export function duelPlayerPolicy(m) {
  const b = m.state.boards[0];
  if (m.sendWindowOpen() && b.sendCooldown <= 0 && b.towers.length >= 3 && b.credits >= 90) m.sendCreatures({ board: 0, sendId: 'skitter_pack' });
}
