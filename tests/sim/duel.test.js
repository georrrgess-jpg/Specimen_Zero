// Duel rules on the shared N-board sim (Phase 2 will add the bot + UI on top).
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createMatch } from '../../src/sim/index.js';
import { playToPhase, tickUntil } from './helpers.js';

function duel(opts = {}) {
  const m = createMatch({ missionId: 'test_duel', mode: 'duel', matchId: 'd', botSide: null, ...opts });
  for (const board of [0, 1]) {
    m.placeTower({ board, padId: 'p2', towerId: 'bolt' });
  }
  return m;
}

test('duel: 12 s deploy then auto wave; 8 s intermissions; separate wallets', () => {
  const m = duel();
  assert.equal(m.view().boards.length, 2);
  assert.equal(m.view().phase, 'deploy');
  for (let i = 0; i < 359; i++) m.tick();
  assert.equal(m.phase, 'deploy');
  m.tick();
  assert.equal(m.phase, 'combat');
  playToPhase(m, 'intermission');
  const t = m.state.tick;
  playToPhase(m, 'combat');
  assert.equal(m.state.tick - t, 240);
  assert.deepEqual(m.view().boards.map((b) => b.credits), [120 + 80, 120 + 80]);
});

test('duel sends: window from wave 3, cost, 8 s cooldown across waves, 3 s warning', () => {
  const m = duel();
  playToPhase(m, 'combat');
  assert.equal(m.sendCreatures({ board: 0, sendId: 'skitter_pack' }).reason, 'window_closed'); // wave 1
  while (m.state.wave < 3) { playToPhase(m, 'intermission'); playToPhase(m, 'combat'); }
  m.drainEvents();
  const before = m.view().boards[0].credits;
  const r = m.sendCreatures({ board: 0, sendId: 'skitter_pack' });
  assert.equal(r.ok, true);
  assert.equal(m.view().boards[0].credits, before - 30);
  assert.equal(m.sendCreatures({ board: 0, sendId: 'crawler_send' }).reason, 'cooldown');
  const inc = m.drainEvents().find((e) => e.type === 'sendIncoming');
  assert.deepEqual([inc.board, inc.creature, inc.count, inc.eta], [1, 'skitter', 4, 3]);
  assert.equal(m.view().boards[1].incoming[0].count, 4);
  const t0 = m.state.tick;
  const evs = tickUntil(m, (_, ev) => ev.some((e) => e.type === 'enemySpawned' && e.origin === 'send'));
  const first = evs.find((e) => e.type === 'enemySpawned' && e.origin === 'send');
  assert.equal(first.board, 1);
  assert.equal(first.tick - t0 - 1, 90); // first tick after acceptance starts at wave clock T; entry at T + 3 s
  // cooldown keeps running; ready after 8 s total
  for (let i = 0; i < 240 - 91 - 1; i++) m.tick();
  assert.ok(m.view().boards[0].sendCooldown > 0);
  m.tick();
  assert.equal(m.view().boards[0].sendCooldown, 0);
});

test('duel: accepted late send resolves before either side advances', () => {
  const m = duel();
  while (m.state.wave < 3) { playToPhase(m, 'combat'); if (m.state.wave < 3) playToPhase(m, 'intermission'); }
  // send at 23.9 s of wave 3
  while (m.phase === 'combat' && m.state.waveTick < Math.round(23.9 * 30)) m.tick();
  assert.equal(m.phase, 'combat');
  m.drainEvents();
  const r = m.sendCreatures({ board: 1, sendId: 'crawler_send' });
  assert.equal(r.ok, true);
  const tSend = m.state.tick;
  const evs = tickUntil(m, (mm) => mm.phase !== 'combat');
  const settled = evs.filter((e) => e.type === 'waveSettled');
  assert.equal(settled.length, 2, 'both boards settle together');
  const crawlerGone = evs.find((e) => (e.type === 'enemyDied' || e.type === 'leak') && e.creature === 'hull_crawler');
  assert.ok(crawlerGone, 'sent crawler resolved');
  assert.ok(settled[0].tick >= crawlerGone.tick);
  assert.ok(settled[0].tick > tSend + 90);
  assert.equal(m.sendCreatures({ board: 1, sendId: 'skitter_pack' }).reason, 'wrong_phase');
});

test('duel: rival-sent creatures earn zero contract points', () => {
  const m = duel();
  while (m.state.wave < 2) { playToPhase(m, 'combat'); playToPhase(m, 'intermission'); }
  playToPhase(m, 'intermission');
  assert.ok(m.view().boards[0].contract.offer, 'same offer on both boards');
  assert.ok(m.view().boards[1].contract.offer);
  m.acceptContract({ board: 0, choice: 'A' }); // 2 skitters before the flag
  assert.equal(m.startWave().reason, 'wrong_mode'); // duel waves start on the 8 s timer
  playToPhase(m, 'combat');
  m.state.boards[0].pending = []; // no scheduled creatures on board 0 this wave
  m.sendCreatures({ board: 1, sendId: 'skitter_pack' });
  m.drainEvents();
  const evs = tickUntil(m, (mm) => mm.phase !== 'combat');
  const sentKills = evs.filter((e) => e.type === 'enemyDied' && e.board === 0 && e.origin === 'send');
  assert.equal(sentKills.length, 4);
  assert.equal(evs.filter((e) => e.type === 'contractProgress').length, 0);
  assert.equal(evs.find((e) => e.type === 'contractFailed' && e.board === 0).reason, 'incomplete');
});

test('duel outcomes: both at zero on the same tick → draw; one at zero → other wins', () => {
  const d = createMatch({ missionId: 'bay_2', mode: 'duel', matchId: 'dz', lives: 1, botSide: null });
  playToPhase(d, ['won', 'lost', 'draw']);
  assert.equal(d.phase, 'draw');
  assert.equal(d.view().outcome.reason, 'both_zero');

  const w = createMatch({ missionId: 'bay_2', mode: 'duel', matchId: 'dw', lives: 1, botSide: null });
  w.placeTower({ board: 0, padId: 'p2', towerId: 'bolt' });
  w.placeTower({ board: 0, padId: 'p6', towerId: 'cryo' });
  playToPhase(w, ['won', 'lost', 'draw']);
  assert.equal(w.view().outcome.winner, 0);
  assert.equal(w.phase, 'won');
});

test('duel: equal lives after the last wave → draw', () => {
  const m = duel();
  playToPhase(m, ['won', 'lost', 'draw'], 30 * 60 * 10);
  assert.equal(m.view().boards[0].lives, m.view().boards[1].lives);
  assert.equal(m.phase, 'draw');
  assert.equal(m.view().outcome.reason, 'equal_lives');
});
