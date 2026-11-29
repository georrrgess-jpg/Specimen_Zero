import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createMatch, Match, replayActions, runPlan, createTestBay } from '../../src/sim/index.js';
import { applyMatchResult, defaultSave } from '../../src/state/save.js';
import { SENSIBLE_PLAN, WEAK_PLAN, playToPhase, ticks } from './helpers.js';

const json = (m) => JSON.stringify(m.snapshot());

test('determinism: same actions ⇒ identical state', () => {
  const a = createMatch({ missionId: 'bay_2', matchId: 'det' });
  const b = createMatch({ missionId: 'bay_2', matchId: 'det' });
  runPlan(a, SENSIBLE_PLAN, { onTick: (m) => m.drainEvents() });
  runPlan(b, SENSIBLE_PLAN, { onTick: (m) => m.drainEvents() });
  assert.equal(json(a), json(b));
  // action log replay reproduces the run
  const r = replayActions(a.state.actionLog, { missionId: 'bay_2', matchId: 'det' }, a.state.tick);
  assert.equal(json(r), json(a));
});

test('snapshot/restore mid-wave continues identically', () => {
  const m = createMatch({ missionId: 'bay_2', matchId: 'snap' });
  m.placeTower({ padId: 'p2', towerId: 'cryo' });
  m.placeTower({ padId: 'p6', towerId: 'bolt' });
  m.startWave();
  ticks(m, 400);
  const snap = m.snapshot();
  const r = Match.restore(snap);
  ticks(m, 900); ticks(r, 900);
  assert.equal(json(m), json(r));
  // the snapshot itself is a detached copy
  snap.boards[0].credits = 99999;
  assert.notEqual(m.state.boards[0].credits, 99999);
});

test('waveStartSnapshot → Practice replays the failed wave; Reset restores it; nothing saved', () => {
  const m = createMatch({ missionId: 'bay_2', matchId: 'loss-1' });
  runPlan(m, WEAK_PLAN, { onTick: (x) => x.drainEvents() });
  assert.equal(m.phase, 'lost');
  const failedWave = m.state.wave;
  const ws = m.waveStartSnapshot;
  assert.equal(ws.wave, failedWave - 1);
  assert.equal(ws.phase, 'intermission');

  const p = m.createPractice();
  assert.equal(p.view().mode, 'practice');
  const pv = p.view().boards[0];
  assert.equal(pv.credits, ws.boards[0].credits);
  assert.equal(pv.lives, ws.boards[0].lives);
  assert.deepEqual(pv.towers.map((t) => [t.padId, t.towerId, t.branch]), ws.boards[0].towers.map((t) => [t.padId, t.towerId, t.branch]));
  // fix the weakness: add a mortar, then start the recorded wave
  p.placeTower({ padId: 'p5', towerId: 'mortar' }).ok || p.placeTower({ padId: 'p7', towerId: 'bolt' });
  assert.equal(p.startWave().wave, failedWave);
  playToPhase(p, ['won', 'lost']);
  assert.equal(p.view().outcome.practice, true);
  // Reset → same start-of-wave state again
  p.resetTestBay();
  assert.equal(p.view().phase, 'intermission');
  assert.equal(p.view().boards[0].credits, ws.boards[0].credits);
  assert.equal(p.view().boards[0].towers.length, ws.boards[0].towers.length);
  // practice never touches the save
  const save = defaultSave();
  const res = applyMatchResult(save, p.result());
  assert.equal(res.applied, false);
  assert.deepEqual(res.save, save);
});

test('debrief: wave reached, costliest creature, ledger, leak positions', () => {
  const m = createMatch({ missionId: 'bay_2', matchId: 'deb' });
  runPlan(m, WEAK_PLAN, { onTick: (x) => x.drainEvents() });
  const d = m.debrief();
  assert.equal(d.waveReached, m.state.wave);
  assert.ok(d.costliest && d.costliest.lives > 0);
  const sum = Object.values(d.lifeLossByWave).reduce((a, n) => a + n, 0);
  assert.ok(sum >= 20); // ledger records each leak's full life cost (the last one may overshoot 0)
  assert.ok(d.leaks.every((l) => typeof l.x === 'number' && l.wave >= 1));
  // costliest is the max for the failed wave
  const per = {};
  for (const l of d.leaks.filter((x) => x.wave === d.waveReached)) per[l.creature] = (per[l.creature] || 0) + l.lives;
  assert.equal(d.costliest.lives, Math.max(...Object.values(per)));
  assert.ok(Array.isArray(d.lastPositions));
});

test('debrief tie-break: earliest leak wins', () => {
  const m = createMatch({ missionId: 'bay_2', matchId: 'tie' });
  m.state.wave = 4;
  m.state.boards[0].ledger.push(
    { wave: 4, creature: 'splitjaw', lives: 2, tick: 100, x: 0, y: 0 },
    { wave: 4, creature: 'skitter', lives: 1, tick: 50, x: 0, y: 0 },
    { wave: 4, creature: 'skitter', lives: 1, tick: 120, x: 0, y: 0 },
  );
  assert.deepEqual(m.debrief().costliest, { creature: 'skitter', lives: 2 });
});

test('Test Bay: isolated state, budget, presets, reset; awards nothing', () => {
  const tb = createTestBay({ presetId: 'frozen_splitjaws' });
  const v = tb.view();
  assert.equal(v.phase, 'testbay');
  assert.equal(v.boards[0].credits, 400);
  assert.equal(v.boards[0].towers.length, 2);
  assert.equal(tb.startWave().reason, 'wrong_phase');
  tb.spawnPreset();
  tb.spawnPack({ type: 'skitter', count: 3 });
  assert.equal(tb.placeTower({ padId: 'p5', towerId: 'mortar' }).ok, true);
  const evs = [];
  for (let i = 0; i < 30 * 40; i++) { tb.tick(); evs.push(...tb.drainEvents()); }
  assert.ok(evs.some((e) => e.type === 'enemyDied'));
  assert.equal(evs.filter((e) => e.type === 'speciesSeen' || e.type === 'featProgress').length, 0);
  assert.equal(tb.phase, 'testbay'); // never ends
  tb.resetTestBay();
  assert.equal(tb.view().boards[0].credits, 400);
  assert.equal(tb.view().boards[0].towers.length, 2);
  assert.equal(tb.view().boards[0].enemies.length, 0);
  assert.equal(tb.result().practice, true);
  assert.equal(applyMatchResult(defaultSave(), tb.result()).applied, false);
  assert.throws(() => createTestBay({ presetId: 'failed_wave' }));
});
