import { test } from 'node:test';
import assert from 'node:assert/strict';
import { lab, ticks, tickUntil } from './helpers.js';
import { TOWERS } from '../../src/content/towers.js';
import { clearTowerStatsCache } from '../../src/sim/index.js';

// Most mechanics below are checked with instant Bolt hits (brief); Bolt travel/overkill has its own test.
const BOLT_TRAVEL = TOWERS.bolt.attack.travel;
TOWERS.bolt.attack.travel = 0;
clearTowerStatsCache();

const close = (a, b, eps = 1e-9) => assert.ok(Math.abs(a - b) < eps, `${a} ≈ ${b}`);
const enemy = (m, uid) => m.state.boards[0].enemies.find((e) => e.uid === uid);

test('targeting: farthest along route, ties by spawn order', () => {
  const m = lab();
  const t = m.placeTower({ padId: 'd', towerId: 'bolt' }).tower; // x=20
  const a = m.debugSpawn({ type: 'hull_crawler', dist: 18 }).uid;
  const b = m.debugSpawn({ type: 'hull_crawler', dist: 21 }).uid;
  m.drainEvents();
  m.tick();
  let shots = m.drainEvents().filter((e) => e.type === 'shotFired');
  assert.equal(shots[0].target, b);
  // tie: same position → earlier spawn wins
  const m2 = lab();
  m2.placeTower({ padId: 'd', towerId: 'bolt' });
  const first = m2.debugSpawn({ type: 'hull_crawler', dist: 19 }).uid;
  m2.debugSpawn({ type: 'hull_crawler', dist: 19 });
  m2.drainEvents(); m2.tick();
  shots = m2.drainEvents().filter((e) => e.type === 'shotFired');
  assert.equal(shots[0].target, first);
  void a; void t;
});

test('armor math is multiplicative and precise; piercing ignores half', () => {
  const m = lab();
  const bolt = m.placeTower({ padId: 'd', towerId: 'bolt' }).tower;
  const c = m.debugSpawn({ type: 'hull_crawler', dist: 20 }).uid;
  m.tick();
  close(enemy(m, c).hp, 64 - 7 * 0.6);
  m.upgradeTower({ towerUid: bolt.uid, branch: 'piercing' });
  ticks(m, 14);
  close(enemy(m, c).hp, 64 - 4.2 - 7 * 0.8);
});

test('bolt cadence: 0.45 s base, 0.34 s rapid (long-run average)', () => {
  for (const [branch, interval] of [[null, 0.45], ['rapid', 0.34]]) {
    const m = lab();
    const t = m.placeTower({ padId: 'd', towerId: 'bolt' }).tower;
    if (branch) m.upgradeTower({ towerUid: t.uid, branch });
    m.debugSpawn({ type: 'breach_titan', dist: 20, hp: 1e9 });
    m.drainEvents();
    ticks(m, 30 * 30); // 30 s; titan walks 0.9 t/s → stays in range 5.2 for ~11 s, so freeze it in place
    const n = m.drainEvents().filter((e) => e.type === 'shotFired').length;
    assert.ok(n > 0);
    // Titan leaves range eventually; measure inside a controlled window instead
    const m2 = lab();
    const t2 = m2.placeTower({ padId: 'd', towerId: 'bolt' }).tower;
    if (branch) m2.upgradeTower({ towerUid: t2.uid, branch });
    m2.debugSpawn({ type: 'hull_crawler', dist: 16, hp: 1e9 });
    m2.drainEvents();
    ticks(m2, 300); // 10 s, crawler moves 9 tiles: 16 → 25, always within 5.2 of x=20
    const shots = m2.drainEvents().filter((e) => e.type === 'shotFired').length;
    assert.ok(Math.abs(shots - Math.ceil(10 / interval)) <= 1, `${branch}: ${shots} shots`);
  }
});

test('cryo: 0.9 s uninterrupted chill → 1.0 s freeze; Deep Freeze 1.6 s; 30% slow', () => {
  for (const [branch, dur] of [[null, 30], ['deep_freeze', 48]]) {
    const m = lab();
    const t = m.placeTower({ padId: 'a', towerId: 'cryo' }).tower;
    if (branch) m.upgradeTower({ towerUid: t.uid, branch });
    const u = m.debugSpawn({ type: 'hull_crawler', dist: 9 }).uid;
    m.drainEvents();
    let frozeAt = null, thawAt = null;
    for (let i = 1; i <= 120; i++) {
      m.tick();
      for (const e of m.drainEvents()) {
        if (e.type === 'frozen' && frozeAt === null) frozeAt = i;
        if (e.type === 'thawed' && thawAt === null) thawAt = i;
      }
      if (i === 5) close(enemy(m, u).slow, 0.3);
    }
    assert.equal(frozeAt, 27, '0.9 s = 27 ticks');
    assert.equal(thawAt - frozeAt, dur);
  }
});

test('cryo: frozen enemy does not move; Titan chilled 15% and never frozen', () => {
  const m = lab();
  m.placeTower({ padId: 'a', towerId: 'cryo' });
  const u = m.debugSpawn({ type: 'skitter', dist: 8 }).uid;
  tickUntil(m, (_, ev) => ev.some((e) => e.type === 'frozen'));
  const d0 = enemy(m, u).dist;
  ticks(m, 10);
  assert.equal(enemy(m, u).dist, d0);
  const t = lab();
  t.placeTower({ padId: 'a', towerId: 'cryo' });
  const ti = t.debugSpawn({ type: 'breach_titan', dist: 8 }).uid;
  t.drainEvents();
  ticks(t, 90);
  assert.equal(t.drainEvents().filter((e) => e.type === 'frozen').length, 0);
  close(enemy(t, ti).slow, 0.15);
});

test('cryo: multiple jets do not stack progress; longest freeze applies', () => {
  const m = lab();
  m.placeTower({ padId: 'a', towerId: 'cryo' });
  const deep = m.placeTower({ padId: 'b', towerId: 'cryo' }).tower;
  m.upgradeTower({ towerUid: deep.uid, branch: 'deep_freeze' });
  m.debugSpawn({ type: 'hull_crawler', dist: 9 });
  m.drainEvents();
  let frozeAt = null, dur = null;
  for (let i = 1; i <= 40 && frozeAt === null; i++) {
    m.tick();
    const f = m.drainEvents().find((e) => e.type === 'frozen');
    if (f) { frozeAt = i; dur = f.duration; }
  }
  assert.equal(frozeAt, 27);
  assert.equal(dur, 1.6);
});

test('cryo: losing contact resets unfinished progress', () => {
  const m = lab();
  m.placeTower({ padId: 'a', towerId: 'cryo' }); // base Jet chills the 2 farthest targets
  const a = m.debugSpawn({ type: 'hull_crawler', dist: 8 }).uid;
  ticks(m, 15);
  assert.ok(enemy(m, a).chillProgress > 0.49);
  m.debugSpawn({ type: 'hull_crawler', dist: 11 }); // two enemies farther along → jet switches off `a`
  m.debugSpawn({ type: 'hull_crawler', dist: 10.5 });
  m.tick();
  assert.equal(enemy(m, a).chillProgress, 0);
  assert.equal(enemy(m, a).chilled, false);
});

test('cryo: base Jet chills two targets', () => {
  const m = lab();
  m.placeTower({ padId: 'a', towerId: 'cryo' });
  for (const d of [8, 9, 10]) m.debugSpawn({ type: 'hull_crawler', dist: d });
  m.drainEvents();
  ticks(m, 27);
  assert.equal(m.drainEvents().filter((e) => e.type === 'frozen').length, 2);
});

test('shatter: hard-frozen creatures take ×frozenDamageTaken damage', async () => {
  const { RULES } = await import('../../src/content/rules.js');
  const m = lab();
  m.placeTower({ padId: 'd', towerId: 'bolt' });
  const u = m.debugSpawn({ type: 'hull_crawler', dist: 20, frozen: 5 }).uid;
  m.tick();
  close(enemy(m, u).hp, 64 - 7 * 0.6 * RULES.frozenDamageTaken);
});

test('Bolt travel: hits land after the flight time; stacked Bolts overkill a doomed target', () => {
  TOWERS.bolt.attack.travel = BOLT_TRAVEL;
  clearTowerStatsCache();
  try {
    const m = lab();
    m.placeTower({ padId: 'd', towerId: 'bolt' });
    const u = m.debugSpawn({ type: 'hull_crawler', dist: 20, frozen: 30, hp: 1000 }).uid;
    m.tick();
    assert.equal(enemy(m, u).hp, 1000);
    const flight = Math.round(BOLT_TRAVEL * 30);
    ticks(m, flight - 1);
    assert.equal(enemy(m, u).hp, 1000);
    m.tick();
    assert.ok(enemy(m, u).hp < 1000);
    // three Bolts fire at a 1-HP skitter on the same tick: one kill, two wasted shots
    const o = lab();
    for (const p of ['a', 'b', 'c']) o.placeTower({ padId: p, towerId: 'bolt' });
    o.debugSpawn({ type: 'skitter', dist: 11, hp: 1, frozen: 30 });
    o.drainEvents();
    ticks(o, flight + 2);
    const ev = o.drainEvents();
    assert.equal(ev.filter((e) => e.type === 'shotFired').length, 3);
    assert.equal(ev.filter((e) => e.type === 'hit').length, 1);
  } finally {
    TOWERS.bolt.attack.travel = 0;
    clearTowerStatsCache();
  }
});

test('cryo Wide Spray: three targets with independent freeze progress', () => {
  const m = lab();
  const t = m.placeTower({ padId: 'a', towerId: 'cryo' }).tower;
  m.upgradeTower({ towerUid: t.uid, branch: 'wide_spray' });
  for (const d of [8, 9, 10, 11]) m.debugSpawn({ type: 'hull_crawler', dist: d });
  m.drainEvents();
  ticks(m, 27);
  const frozen = m.drainEvents().filter((e) => e.type === 'frozen');
  assert.equal(frozen.length, 3);
});

test('thaw immunity: 2 s before hard freeze can build again (still slowed)', () => {
  const m = lab();
  m.placeTower({ padId: 'a', towerId: 'cryo' });
  const u = m.debugSpawn({ type: 'hull_crawler', dist: 8 }).uid;
  m.drainEvents();
  const log = [];
  for (let i = 1; i <= 200; i++) {
    m.tick();
    for (const e of m.drainEvents()) if (e.type === 'frozen' || e.type === 'thawed') log.push([e.type, i]);
    if (i === 70) { assert.ok(enemy(m, u).thawImmune > 0); close(enemy(m, u).slow, 0.3); assert.equal(enemy(m, u).chillProgress, 0); }
  }
  assert.deepEqual(log.slice(0, 3).map((x) => x[0]), ['frozen', 'thawed', 'frozen']);
  const thaw = log[1][1], refreeze = log[2][1];
  assert.equal(refreeze - thaw, 60 + 26); // 2 s immunity, then 0.9 s (27 ticks, first counted on the 60th)
});

test('Splitjaw: killed while frozen → zero offspring; slowed → two offspring next tick at its position', () => {
  // frozen kill
  const m = lab();
  m.placeTower({ padId: 'd', towerId: 'bolt' });
  const sj = m.debugSpawn({ type: 'splitjaw', dist: 20, hp: 1, frozen: 1.0 }).uid;
  m.drainEvents();
  m.tick();
  const died = m.drainEvents().find((e) => e.type === 'enemyDied');
  assert.equal(died.uid, sj);
  assert.equal(died.frozen, true);
  assert.equal(died.splitSuppressed, true);
  ticks(m, 3);
  assert.equal(m.drainEvents().filter((e) => e.type === 'split' || e.type === 'enemySpawned').length, 0);
  assert.equal(m.state.boards[0].enemies.length, 0);

  // slowed (chilled, not frozen) kill
  const s = lab();
  s.placeTower({ padId: 'a', towerId: 'cryo' });
  s.placeTower({ padId: 'c', towerId: 'bolt' });
  const p = s.debugSpawn({ type: 'splitjaw', dist: 10, hp: 1 }).uid;
  s.drainEvents();
  s.tick();
  let ev = s.drainEvents();
  const d = ev.find((e) => e.type === 'enemyDied');
  assert.equal(d.uid, p);
  assert.equal(d.frozen, false);
  assert.ok(ev.some((e) => e.type === 'chillStart'));
  assert.equal(ev.filter((e) => e.type === 'enemySpawned').length, 0, 'split happens on the next tick');
  const deathDist = 10 + 1.4 * 0.7 / 30;
  s.state.boards[0].towers.forEach((t) => { t.cd = 99; }); // hold fire to observe offspring
  s.tick();
  ev = s.drainEvents();
  const split = ev.find((e) => e.type === 'split');
  assert.equal(split.parentUid, p);
  assert.equal(split.children.length, 2);
  const kids = s.state.boards[0].enemies.filter((e) => e.type === 'splitjaw_offspring');
  assert.equal(kids.length, 2);
  for (const k of kids) assert.ok(Math.abs(k.dist - deathDist) < 0.2);

  // offspring never split
  for (const k of kids) { k.hp = 0.5; }
  s.state.boards[0].towers.forEach((t) => { t.cd = 0; });
  ticks(s, 30);
  assert.equal(s.drainEvents().filter((e) => e.type === 'split').length, 0);
});

test('Breach Titan: 75% reduction while core closed, full damage while open; core events', () => {
  const m = lab();
  m.placeTower({ padId: 'd', towerId: 'bolt' }); // x=20 → dist 20 = 50% (closed)
  const t = m.debugSpawn({ type: 'breach_titan', dist: 20 }).uid;
  m.tick();
  close(enemy(m, t).hp, 340 - 7 * 0.25);
  assert.equal(enemy(m, t).coreOpen, false);
  const o = lab();
  o.placeTower({ padId: 'e', towerId: 'bolt' }); // x=30 → 75% (open 68–81%)
  const u = o.debugSpawn({ type: 'breach_titan', dist: 30 }).uid;
  o.tick();
  assert.equal(enemy(o, u).coreOpen, true);
  close(enemy(o, u).hp, 340 - 7);
  // walks into and out of section 1 (30%–43% of 40 = 12–17.2 tiles)
  const w = lab();
  w.debugSpawn({ type: 'breach_titan', dist: 11.5 });
  const evs = tickUntil(w, (_, ev) => ev.some((e) => e.type === 'coreClosed'), 30 * 20);
  const opened = evs.find((e) => e.type === 'coreOpened');
  const closed = evs.find((e) => e.type === 'coreClosed');
  close((closed.tick - opened.tick) / 30, (17.2 - 12) / 0.9, 0.1);
});

test('Titan leak costs 8 lives; lethal hit on the gate tick saves the lives', () => {
  const m = lab();
  m.debugSpawn({ type: 'breach_titan', dist: 39.99 });
  m.tick();
  assert.equal(m.view().boards[0].lives, 12);
  const leak = m.drainEvents().find((e) => e.type === 'leak');
  assert.equal(leak.lives, 8);

  // gate tick: skitter reaches the gate this tick, bolt resolves first
  const g = lab();
  g.placeTower({ padId: 'f', towerId: 'bolt' });
  const u = g.debugSpawn({ type: 'skitter', dist: 39.95, hp: 1 }).uid;
  g.drainEvents();
  g.tick();
  const ev = g.drainEvents();
  const died = ev.find((e) => e.type === 'enemyDied');
  assert.equal(died && died.uid, u);
  assert.equal(ev.filter((e) => e.type === 'leak').length, 0);
  assert.equal(g.view().boards[0].lives, 20);
  // control: no tower → leak
  const c = lab();
  c.debugSpawn({ type: 'skitter', dist: 39.95, hp: 1 });
  c.tick();
  assert.equal(c.view().boards[0].lives, 19);
});

test('Mortar: aims at fire-time position, 0.35 s travel, 16 dmg in 1.4 radius; heavy 2.0; quake slows 20% for 1 s', () => {
  const m = lab();
  m.placeTower({ padId: 'd', towerId: 'mortar' });
  const a = m.debugSpawn({ type: 'hull_crawler', dist: 20, hp: 1000 }).uid;
  const near = m.debugSpawn({ type: 'hull_crawler', dist: 18.65, hp: 1000 }).uid; // 1.35 behind
  const far = m.debugSpawn({ type: 'hull_crawler', dist: 18.0, hp: 1000 }).uid;   // 2.0 behind
  m.drainEvents();
  m.tick();
  const launch = m.drainEvents().find((e) => e.type === 'mortarLaunched');
  assert.ok(launch);
  close(launch.x, enemy(m, a).x);
  let impact = null, n = 0;
  while (!impact) { m.tick(); n++; impact = m.drainEvents().find((e) => e.type === 'mortarImpact'); }
  assert.equal(n, 11, '0.35 s ≈ 11 ticks');
  assert.equal(impact.x, launch.x);
  close(enemy(m, a).hp, 1000 - 16 * 0.6);
  close(enemy(m, near).hp, 1000 - 16 * 0.6);
  assert.equal(enemy(m, far).hp, 1000);

  const h = lab();
  const ht = h.placeTower({ padId: 'd', towerId: 'mortar' }).tower;
  h.upgradeTower({ towerUid: ht.uid, branch: 'heavy_shell' });
  h.debugSpawn({ type: 'hull_crawler', dist: 20, hp: 1000 });
  const f2 = h.debugSpawn({ type: 'hull_crawler', dist: 18.1, hp: 1000 }).uid;
  ticks(h, 12);
  assert.ok(enemy(h, f2).hp < 1000);

  const q = lab();
  const qt = q.placeTower({ padId: 'd', towerId: 'mortar' }).tower;
  q.upgradeTower({ towerUid: qt.uid, branch: 'quake_shell' });
  const v = q.debugSpawn({ type: 'hull_crawler', dist: 20, hp: 1000 }).uid;
  ticks(q, 12);
  close(enemy(q, v).quakeSlow, 0.2);
  ticks(q, 30);
  assert.equal(enemy(q, v).quake, 0);
});

test('strongest slow wins (chill 30% over quake 20%)', () => {
  const m = lab();
  m.placeTower({ padId: 'a', towerId: 'cryo' });
  const u = m.debugSpawn({ type: 'hull_crawler', dist: 9, thawImmune: 2 }).uid;
  enemy(m, u).quake = 1; enemy(m, u).quakeSlow = 0.2;
  m.tick();
  close(enemy(m, u).slow, 0.3);
});
