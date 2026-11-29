// Full headless 8-wave playthroughs (scripted win + loss), match length, and sim cost on the densest wave.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createMatch, runPlan } from '../../src/sim/index.js';
import { SENSIBLE_PLAN, WEAK_PLAN } from './helpers.js';

const DECISION_PAUSE = 10; // s a player spends in each deploy/intermission (match-length estimate)

test('sensible Cryo+Bolt+Mortar defence wins Specimen Bay (bay_2) narrowly, in 5–7 minutes', (t) => {
  const m = createMatch({ missionId: 'bay_2', matchId: 'pt-win' });
  const seen = new Set();
  runPlan(m, SENSIBLE_PLAN, { pause: DECISION_PAUSE, onTick: (x) => { for (const e of x.drainEvents()) seen.add(e.type); } });
  const v = m.view();
  const d = m.debrief();
  const minutes = m.state.tick / 30 / 60;
  t.diagnostic(`win: lives ${v.boards[0].lives}/20, ledger ${JSON.stringify(d.lifeLossByWave)}, ${minutes.toFixed(2)} min, credits left ${v.boards[0].credits}, contracts ${d.contracts.map((c) => c.status)}`);
  assert.equal(v.phase, 'won');
  assert.equal(v.wave.current, 8);
  assert.ok(v.boards[0].lives < 20 && v.boards[0].lives >= 1, 'narrow, not flawless');
  assert.ok(minutes >= 5 && minutes <= 7, `match length ${minutes.toFixed(2)} min`);
  for (const ev of ['towerPlaced', 'towerUpgraded', 'shotFired', 'mortarLaunched', 'mortarImpact', 'frozen', 'thawed', 'split',
    'enemyDied', 'leak', 'coreOpened', 'coreClosed', 'waveSettled', 'contractOffered', 'contractAccepted', 'speciesSeen', 'featProgress', 'outcome']) {
    assert.ok(seen.has(ev), `event ${ev} emitted`);
  }
});

test('weak defence (Cryo+Bolt only) loses Specimen Bay', (t) => {
  const m = createMatch({ missionId: 'bay_2', matchId: 'pt-loss' });
  runPlan(m, WEAK_PLAN, { onTick: (x) => x.drainEvents() });
  const d = m.debrief();
  t.diagnostic(`loss: wave ${d.waveReached}, costliest ${JSON.stringify(d.costliest)}, ledger ${JSON.stringify(d.lifeLossByWave)}`);
  assert.equal(m.phase, 'lost');
  assert.ok(d.waveReached >= 3 && d.waveReached < 8, `fails mid-mission (wave ${d.waveReached})`);
  assert.equal(m.result().won, false);
});

test('training (bay_1) is clearable with a single Bolt; finale (bay_3, 12 lives) clearable by the sensible plan', () => {
  const a = createMatch({ missionId: 'bay_1', matchId: 'pt-train' });
  runPlan(a, { build: [{ padId: 'p6', towerId: 'bolt' }] }, { onTick: (x) => x.drainEvents() });
  assert.equal(a.phase, 'won');
  const b = createMatch({ missionId: 'bay_3', matchId: 'pt-fin' });
  runPlan(b, SENSIBLE_PLAN, { onTick: (x) => x.drainEvents() });
  assert.equal(b.phase, 'won');
  assert.ok(b.view().boards[0].lives <= 12);
});

test('densest wave sim cost per tick', (t) => {
  const m = createMatch({ missionId: 'bay_2', matchId: 'perf' });
  // waves 7 (19 scheduled + up to 6 offspring) and 8 (Titan) are the densest
  runPlan(m, SENSIBLE_PLAN, { onTick: (x) => x.drainEvents(), until: (x) => x.state.wave === 7 && x.phase === 'combat' });
  assert.equal(m.state.wave, 7);
  let n = 0, total = 0, worst = 0, peak = 0;
  while (m.phase === 'combat') {
    const t0 = process.hrtime.bigint();
    m.tick();
    const dt = Number(process.hrtime.bigint() - t0) / 1e6;
    m.drainEvents();
    total += dt; worst = Math.max(worst, dt); n++;
    peak = Math.max(peak, m.state.boards[0].enemies.length);
  }
  let vTotal = 0;
  for (let i = 0; i < 200; i++) { const t0 = process.hrtime.bigint(); m.view(); vTotal += Number(process.hrtime.bigint() - t0) / 1e6; }
  t.diagnostic(`wave 7: ${n} ticks, avg ${(total / n * 1000).toFixed(1)} µs/tick, worst ${worst.toFixed(3)} ms, peak ${peak} enemies, view() ${(vTotal / 200 * 1000).toFixed(1)} µs`);
  assert.ok(total / n < 1, 'avg tick under 1 ms (budget 33 ms)');
});

test('stress: densest wave fully alive with every pad built (worst-case tick cost)', (t) => {
  const m = createMatch({ missionId: 'bay_2', matchId: 'stress', lives: 999, hpScale: 50 });
  m.state.boards[0].credits = 1e6;
  const kinds = ['cryo', 'bolt', 'mortar'];
  m.route.pads.forEach((p, i) => m.placeTower({ padId: p.id, towerId: kinds[i % 3] }));
  m.state.wave = 6; m.state.phase = 'intermission';
  m.startWave(); // wave 7: 19 creatures, nothing dies → all on the board at once
  let n = 0, total = 0, worst = 0, peak = 0;
  while (m.phase === 'combat' && n < 30 * 60) {
    const t0 = process.hrtime.bigint();
    m.tick();
    const dt = Number(process.hrtime.bigint() - t0) / 1e6;
    m.drainEvents();
    total += dt; worst = Math.max(worst, dt); n++;
    peak = Math.max(peak, m.state.boards[0].enemies.length);
  }
  t.diagnostic(`stress wave 7: ${n} ticks, avg ${(total / n * 1000).toFixed(1)} µs/tick, worst ${worst.toFixed(3)} ms, peak ${peak} enemies, 10 towers`);
  assert.ok(peak >= 12); // fast skitters leak before the last groups enter
  assert.ok(total / n < 2);
});
