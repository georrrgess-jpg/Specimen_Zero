import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createMatch } from '../../src/sim/index.js';
import { playToPhase, tickUntil } from './helpers.js';

test('pack spawning: groups open at 0/8/16/24 s, 0.6 s spacing', () => {
  // brief pacing (mission spacing/offset knobs neutralised; covered separately below)
  const m = createMatch({ missionId: 'bay_2', matchId: 'w', lives: 999, spacing: {}, groupOffsets: [0, 8, 16, 24] });
  m.startWave(); // waves 1–2, then check wave 3 (4 groups)
  playToPhase(m, ['intermission', 'lost']);
  m.startWave(); playToPhase(m, ['intermission', 'lost']);
  if (m.phase === 'lost') return assert.fail('lost too early');
  const t0 = m.state.tick;
  m.startWave();
  const seen = [];
  for (let i = 0; i < 30 * 26; i++) {
    m.tick();
    for (const e of m.drainEvents()) if (e.type === 'groupSpawned' || (e.type === 'enemySpawned' && e.origin === 'scheduled')) seen.push(e);
  }
  const groups = seen.filter((e) => e.type === 'groupSpawned');
  assert.deepEqual(groups.map((g) => g.creature), ['splitjaw', 'hull_crawler', 'splitjaw', 'skitter']);
  assert.deepEqual(groups.map((g) => (g.tick - t0 - 1) / 30), [0, 8, 16, 24]);
  const first = seen.filter((e) => e.type === 'enemySpawned').slice(0, 2).map((e) => e.tick);
  assert.equal(first[1] - first[0], 18); // 0.6 s
});

test('settlement waits for queued splits; income after settlement', () => {
  const m = createMatch({ missionId: 'test_line_m', matchId: 'settle' });
  m.placeTower({ padId: 'e', towerId: 'bolt' });
  m.startWave(); playToPhase(m, 'intermission');
  assert.equal(m.view().boards[0].credits, 120 + 80);
  m.startWave(); // wave 2: one splitjaw
  const evs = tickUntil(m, (_, ev) => ev.some((e) => e.type === 'enemyDied' && e.creature === 'splitjaw'));
  const death = evs.find((e) => e.type === 'enemyDied');
  assert.equal(death.frozen, false);
  assert.equal(m.state.boards[0].enemies.length, 0);
  assert.equal(m.phase, 'combat', 'split still queued → wave not settled');
  m.tick();
  assert.equal(m.state.boards[0].enemies.length, 2);
  const rest = tickUntil(m, (mm) => mm.phase !== 'combat');
  const settled = rest.find((e) => e.type === 'waveSettled');
  assert.equal(settled.income, 80);
  assert.equal(m.phase, 'intermission');
});

test('solo base at zero ends the match after the tick resolves', () => {
  const m = createMatch({ missionId: 'bay_2', matchId: 'zero', lives: 2 });
  m.startWave();
  const evs = tickUntil(m, (mm) => mm.phase !== 'combat');
  assert.equal(m.phase, 'lost');
  const leaks = evs.filter((e) => e.type === 'leak');
  assert.equal(leaks.at(-1).livesLeft, 0);
  assert.equal(evs.find((e) => e.type === 'outcome').result, 'lost');
  assert.equal(m.view().outcome.reason, 'base_zero');
});

test('next-wave preview and Titan flag', () => {
  const m = createMatch({ missionId: 'bay_2', matchId: 'prev' });
  const v = m.view();
  assert.equal(v.nextWave.wave, 1);
  assert.deepEqual(v.nextWave.groups, [{ type: 'skitter', count: 3 }, { type: 'skitter', count: 4 }, { type: 'skitter', count: 4 }]);
  m.state.wave = 7; m.state.phase = 'intermission';
  assert.equal(m.view().nextWave.boss, true);
});

test('mission pacing knobs: per-creature spacing and group offsets', () => {
  const m = createMatch({ missionId: 'bay_2', matchId: 'w2', lives: 999, spacing: { splitjaw: 1.6 }, groupOffsets: [0, 7, 14, 21] });
  m.state.wave = 2; m.state.phase = 'intermission';
  const t0 = m.state.tick;
  m.startWave();
  const seen = [];
  for (let i = 0; i < 30 * 23; i++) { m.tick(); seen.push(...m.drainEvents()); }
  const groups = seen.filter((e) => e.type === 'groupSpawned');
  assert.deepEqual(groups.map((g) => (g.tick - t0 - 1) / 30), [0, 7, 14, 21]);
  const sj = seen.filter((e) => e.type === 'enemySpawned' && e.creature === 'splitjaw').slice(0, 2);
  assert.equal(sj[1].tick - sj[0].tick, 48);
});

test('hpRamp and creatureHp scale spawned HP per wave and creature', () => {
  const m = createMatch({ missionId: 'bay_2', matchId: 'w3', hpScale: 2, hpRamp: [0.5, 1, 1.5], creatureHp: { skitter: 3 } });
  assert.equal(m._hpMult('skitter', 1), 2 * 0.5 * 3);
  assert.equal(m._hpMult('hull_crawler', 3), 2 * 1.5);
  assert.equal(m._hpMult('hull_crawler', 8), 2 * 1.5); // past the end → last entry
});
