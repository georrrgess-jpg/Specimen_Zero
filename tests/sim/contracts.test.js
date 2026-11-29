import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createMatch } from '../../src/sim/index.js';
import { playToPhase, tickUntil } from './helpers.js';

// test_line_m: 3 waves on a 40-tile straight line, contract offer before wave 3 (flag at 26 tiles).
function toWave3(opts = {}) {
  const m = createMatch({ missionId: 'test_line_m', matchId: 'c', ...opts });
  m.placeTower({ padId: 'h', towerId: 'bolt' });
  m.placeTower({ padId: 'd', towerId: 'cryo' });
  m.startWave(); playToPhase(m, 'intermission');
  m.startWave(); playToPhase(m, 'intermission');
  return m;
}

test('offer appears before wave 3, expires unanswered at Start Wave', () => {
  const m = toWave3();
  const ev = m.drainEvents();
  assert.ok(m.view().boards[0].contract.offer);
  m.startWave();
  const exp = m.drainEvents().find((e) => e.type === 'contractSkipped');
  assert.equal(exp.expired, true);
  assert.equal(m.view().boards[0].contract.offer, null);
  assert.equal(m.view().boards[0].contract.active, null);
  void ev;
});

test('kill_before_flag: strictly before flagAt × length; only scheduled creatures of that wave', () => {
  const m = toWave3();
  m.acceptContract({ choice: 'A' }); // 2 skitters before the flag
  m.startWave();
  // freeze test enemies in place so their position is exact; pad 'e' (x=30) bolt reaches 26
  m.state.boards[0].credits += 120;
  m.placeTower({ padId: 'e', towerId: 'bolt' });
  m.state.boards[0].pending = []; // remove the scheduled pack; inject controlled ones
  const flag = 0.65 * 40;
  m.debugSpawn({ type: 'skitter', dist: flag, hp: 0.1, frozen: 5, origin: 'scheduled', wave: 3 });      // exactly at flag: no
  m.debugSpawn({ type: 'skitter', dist: flag - 0.5, hp: 0.1, frozen: 5, origin: 'spawned', wave: 3 });  // not scheduled: no
  m.debugSpawn({ type: 'skitter', dist: flag - 0.5, hp: 0.1, frozen: 5, origin: 'scheduled', wave: 2 }); // other wave: no
  m.debugSpawn({ type: 'skitter', dist: flag - 0.01, hp: 0.1, frozen: 5, origin: 'scheduled', wave: 3 }); // yes
  const evs = tickUntil(m, (mm) => mm.phase !== 'combat');
  assert.equal(evs.filter((e) => e.type === 'contractProgress').length, 1);
  assert.equal(evs.find((e) => e.type === 'contractFailed').reason, 'incomplete');
  assert.equal(evs.find((e) => e.type === 'waveSettled').contractPaid, 0);
});

test('kill_frozen counts only frozen-at-death kills; pays once at settlement', () => {
  const m = toWave3();
  m.acceptContract({ choice: 'B' }); // 1 frozen skitter
  m.startWave();
  m.state.boards[0].pending = [];
  m.debugSpawn({ type: 'skitter', dist: 5, hp: 0.1, origin: 'scheduled', wave: 3 });             // unfrozen kill
  m.debugSpawn({ type: 'skitter', dist: 6, hp: 0.1, frozen: 2, origin: 'scheduled', wave: 3 });  // frozen kill
  const credits = m.view().boards[0].credits;
  const evs = tickUntil(m, (mm) => mm.phase !== 'combat');
  assert.equal(evs.filter((e) => e.type === 'contractProgress').length, 1);
  assert.equal(evs.filter((e) => e.type === 'contractCompleted').length, 1);
  const settled = evs.find((e) => e.type === 'waveSettled');
  assert.equal(settled.contractPaid, 30);
  assert.equal(m.view().boards[0].credits, credits + 30); // final wave: no wave income, contract still paid once
  assert.equal(m.phase, 'won');
  assert.equal(m.result().stars[0], true);
});

test('a base loss before settlement ends the contract opportunity', () => {
  const m = createMatch({ missionId: 'test_line_m', matchId: 'cl', lives: 3 });
  m.placeTower({ padId: 'h', towerId: 'bolt' });
  m.startWave(); playToPhase(m, 'intermission');
  m.startWave(); playToPhase(m, 'intermission');
  m.acceptContract({ choice: 'A' });
  // remove the tower's effect: sell isn't a feature, so disable firing
  m.state.boards[0].towers = [];
  m.startWave();
  m.debugSpawn({ type: 'skitter', dist: 5, hp: 0.1, frozen: 0.2, origin: 'scheduled', wave: 3 });
  const evs = tickUntil(m, (mm) => mm.phase !== 'combat');
  assert.equal(m.phase, 'lost');
  assert.equal(evs.find((e) => e.type === 'contractFailed').reason, 'base_lost');
  assert.equal(evs.filter((e) => e.type === 'waveSettled').length, 0);
});

test('contract is locked once the wave starts', () => {
  const m = toWave3();
  m.acceptContract({ choice: 'A' });
  m.startWave();
  assert.equal(m.skipContract().reason, 'no_offer');
  assert.equal(m.acceptContract({ choice: 'B' }).reason, 'no_offer');
  assert.equal(m.view().boards[0].contract.active.id, 'test_c3_a');
});
