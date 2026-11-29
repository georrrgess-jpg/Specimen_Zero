import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createMatch } from '../../src/sim/index.js';
import { playToPhase } from './helpers.js';

const fresh = () => createMatch({ missionId: 'bay_2', matchId: 'act' });

test('insufficient funds leaves board and balance untouched', () => {
  const m = fresh();
  m.placeTower({ padId: 'p1', towerId: 'mortar' }); // 80 left
  m.drainEvents();
  const before = JSON.stringify(m.snapshot());
  const r = m.placeTower({ padId: 'p2', towerId: 'bolt' });
  assert.deepEqual([r.ok, r.reason, r.cost], [false, 'insufficient_funds', 120]);
  const u = m.upgradeTower({ towerUid: m.view().boards[0].towers[0].uid, branch: 'heavy_shell' });
  assert.deepEqual([u.ok, u.reason], [false, 'insufficient_funds']);
  assert.equal(JSON.stringify(m.snapshot()), before);
  assert.deepEqual(m.drainEvents(), []);
});

test('occupied pad and repeated taps cannot spend twice', () => {
  const m = fresh();
  const a = m.placeTower({ padId: 'p3', towerId: 'cryo' });
  const b = m.placeTower({ padId: 'p3', towerId: 'cryo' });
  const c = m.placeTower({ padId: 'p3', towerId: 'bolt' });
  assert.equal(a.ok, true);
  assert.deepEqual([b.ok, b.reason, c.reason], [false, 'pad_occupied', 'pad_occupied']);
  assert.equal(m.view().boards[0].credits, 140);
  assert.equal(m.view().boards[0].towers.length, 1);
  const up1 = m.upgradeTower({ towerUid: a.tower.uid, branch: 'cryo.deep_freeze' });
  const up2 = m.upgradeTower({ towerUid: a.tower.uid, branch: 'cryo.deep_freeze' });
  const up3 = m.upgradeTower({ towerUid: a.tower.uid, branch: 'wide_spray' });
  assert.equal(up1.ok, true);
  assert.deepEqual([up2.reason, up3.reason], ['already_upgraded', 'already_upgraded']);
  assert.equal(m.view().boards[0].credits, 50);
  assert.equal(m.view().boards[0].towers[0].branch, 'cryo.deep_freeze');
});

test('bad input is rejected without side effects', () => {
  const m = fresh();
  assert.equal(m.placeTower({ padId: 'nope', towerId: 'cryo' }).reason, 'unknown_pad');
  assert.equal(m.placeTower({ padId: 'p1', towerId: 'laser' }).reason, 'unknown_tower');
  assert.equal(m.upgradeTower({ towerUid: 'T99', branch: 'rapid' }).reason, 'unknown_tower');
  const t = m.placeTower({ padId: 'p1', towerId: 'bolt' }).tower;
  assert.equal(m.upgradeTower({ towerUid: t.uid, branch: 'deep_freeze' }).reason, 'unknown_branch');
  assert.equal(m.acceptContract({ choice: 'A' }).reason, 'no_offer');
  assert.equal(m.view().boards[0].credits, 120);
});

test('startWave is phase-gated and idempotent', () => {
  const m = fresh();
  assert.equal(m.view().phase, 'deploy');
  assert.equal(m.startWave().ok, true);
  assert.deepEqual(m.startWave(), { ok: false, reason: 'wrong_phase' });
  assert.equal(m.view().wave.current, 1);
  // building during combat is allowed
  assert.equal(m.placeTower({ padId: 'p6', towerId: 'bolt' }).ok, true);
  playToPhase(m, ['intermission', 'lost']);
});

test('contract accept/skip: atomic and answered once', () => {
  const m = createMatch({ missionId: 'test_line_m', matchId: 'act-c' });
  m.placeTower({ padId: 'h', towerId: 'bolt' });
  m.startWave(); playToPhase(m, 'intermission');
  m.startWave(); playToPhase(m, 'intermission');
  assert.ok(m.view().boards[0].contract.offer);
  assert.equal(m.acceptContract({ choice: 7 }).reason, 'bad_choice');
  assert.equal(m.acceptContract({ choice: 'A' }).ok, true);
  assert.equal(m.acceptContract({ choice: 'B' }).reason, 'already_answered');
  assert.equal(m.skipContract().reason, 'already_answered');
  assert.equal(m.view().boards[0].contract.active.id, 'test_c3_a');
  assert.equal(m.view().boards[0].contract.active.status, 'pending');
  m.startWave();
  assert.equal(m.view().boards[0].contract.active.status, 'active'); // locked for the wave
});

test('no actions after the match ends', () => {
  const m = fresh();
  while (m.phase !== 'lost') { m.startWave(); playToPhase(m, ['intermission', 'lost']); }
  assert.equal(m.phase, 'lost');
  assert.equal(m.placeTower({ padId: 'p1', towerId: 'cryo' }).reason, 'wrong_phase');
  assert.equal(m.startWave().reason, 'wrong_phase');
});
