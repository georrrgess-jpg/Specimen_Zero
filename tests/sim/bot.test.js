// Vs Bot duel: the bot drives board 1 through the public actions, inside tick()/step().
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createMatch, runPlan, replayActions, DT } from '../../src/sim/index.js';
import { RULES } from '../../src/content/rules.js';
import { defaultSave, applyMatchResult } from '../../src/state/save.js';
import { SENSIBLE_PLAN, playToPhase } from './helpers.js';

const json = (m) => JSON.stringify(m.snapshot());

function playDuel(seed = 1, matchId = 'duel') {
  const m = createMatch({ missionId: 'bay_2', mode: 'duel', seed, matchId });
  const evs = [];
  runPlan(m, SENSIBLE_PLAN, { maxTicks: 30 * 60 * 20, onTick: (x) => evs.push(...x.drainEvents()) });
  return { m, evs };
}

test('duel defaults to a bot on board 1 that builds during the 12 s setup with its own wallet', () => {
  const m = createMatch({ missionId: 'bay_2', mode: 'duel', matchId: 'b1' });
  const v0 = m.view();
  assert.equal(v0.botSide, 1);
  assert.deepEqual(v0.boards.map((b) => b.isBot), [false, true]);
  m.placeTower({ padId: 'p2', towerId: 'cryo' });
  for (let i = 0; i < 30; i++) m.step(DT);
  const v = m.view();
  assert.equal(v.phase, 'deploy');
  assert.equal(v.boards[0].credits, 140);
  assert.equal(v.boards[1].towers.map((t) => t.towerId).join(','), 'cryo,bolt');
  assert.equal(v.boards[1].credits, 20);
  const botActions = m.state.actionLog.filter((a) => a.bot);
  assert.ok(botActions.length >= 2 && botActions.every((a) => a.args.board === 1));
  assert.equal(m.startWave().reason, 'wrong_mode');
  for (let i = 0; i < 12 * 30; i++) m.tick();
  assert.equal(m.phase, 'combat');
});

test('bot vs scripted player: full duel to an outcome; bot sends only inside the rules', () => {
  const { m, evs } = playDuel(1, 'full');
  assert.ok(['won', 'lost', 'draw'].includes(m.phase));
  const o = m.view().outcome;
  const [a, b] = m.view().boards;
  if (o.reason === 'lives') assert.equal(o.winner, a.lives > b.lives ? 0 : 1);
  if (o.reason === 'equal_lives') assert.equal(a.lives, b.lives);
  const sends = evs.filter((e) => e.type === 'sendAccepted' && e.board === 1);
  assert.ok(sends.length > 0, 'bot sends');
  const starts = evs.filter((e) => e.type === 'waveStarted');
  for (let i = 0; i < sends.length; i++) {
    const s = sends[i];
    const wave = starts.filter((w) => w.tick <= s.tick).at(-1);
    assert.ok(wave.wave >= RULES.sendFromWave, 'window opens at wave 3');
    assert.ok((s.tick - wave.tick) / 30 <= RULES.sendWindowSeconds, 'inside the 24 s window');
    if (i > 0) assert.ok(s.tick - sends[i - 1].tick >= RULES.sendCooldown * 30, '8 s cooldown');
  }
  // receiver gets a 3 s warning naming the creature for every accepted send
  const warn = evs.filter((e) => e.type === 'sendIncoming' && e.board === 0);
  assert.equal(warn.length, sends.length);
  assert.ok(warn.every((w) => w.eta === 3 && ['skitter', 'hull_crawler'].includes(w.creature)));
  // both boards got the same scheduled groups at the same ticks
  const g = (bd) => evs.filter((e) => e.type === 'groupSpawned' && e.board === bd).map((e) => [e.tick, e.creature, e.count].join());
  assert.deepEqual(g(0), g(1));
  // same contract offers on both boards; settlements always in pairs on the same tick
  const offers = evs.filter((e) => e.type === 'contractOffered');
  assert.deepEqual(offers.filter((e) => e.board === 0).map((e) => e.id), offers.filter((e) => e.board === 1).map((e) => e.id));
  const settled = evs.filter((e) => e.type === 'waveSettled');
  for (let i = 0; i < settled.length; i += 2) assert.equal(settled[i].tick, settled[i + 1].tick);
});

test('bot is deterministic from the seed; snapshot/restore and action replay reproduce it', () => {
  const a = playDuel(3, 'seed').m;
  const b = playDuel(3, 'seed').m;
  assert.equal(json(a), json(b));
  const c = playDuel(4, 'seed').m;
  assert.notEqual(JSON.stringify(c.state.boards[1].towers.map((t) => t.padId)), JSON.stringify(a.state.boards[1].towers.map((t) => t.padId)));
  const r = replayActions(a.state.actionLog, { missionId: 'bay_2', mode: 'duel', seed: 3, matchId: 'seed' }, a.state.tick);
  assert.equal(json(r), json(a));
  // restore mid-match continues identically, bot included
  const m = createMatch({ missionId: 'bay_2', mode: 'duel', seed: 9, matchId: 'mid' });
  for (let i = 0; i < 30 * 70; i++) m.tick();
  const snap = m.snapshot();
  const n = createMatch({ missionId: 'bay_2', mode: 'duel', seed: 9, matchId: 'mid' }).constructor.restore(snap);
  for (let i = 0; i < 30 * 60; i++) { m.tick(); n.tick(); }
  assert.equal(json(m), json(n));
});

test('view exposes the rival board and send window state', () => {
  const m = createMatch({ missionId: 'bay_2', mode: 'duel', matchId: 'v', lives: 999 });
  while (!(m.state.wave === 3 && m.phase === 'combat')) { m.tick(); m.drainEvents(); }
  const v = m.view();
  assert.equal(v.sendWindow.open, true);
  assert.ok(v.sendWindow.closesIn > 23 && v.sendWindow.closesIn <= 24);
  for (const b of v.boards) {
    assert.equal(b.sendWindowOpen, true);
    assert.ok(Array.isArray(b.enemies) && Array.isArray(b.towers) && Array.isArray(b.pads) && Array.isArray(b.incoming));
    assert.equal(typeof b.sendCooldown, 'number');
  }
  while (m.state.waveTick < 24 * 30 + 1) m.tick();
  assert.equal(m.view().boards[0].sendWindowOpen, false);
  assert.equal(m.sendCreatures({ sendId: 'skitter_pack' }).reason, 'window_closed');
});

test('rematch: fresh run with the same settings and a new resultId', () => {
  const { m } = playDuel(5, 'first');
  const r = m.rematch('second');
  assert.equal(r.state.matchId, 'second');
  assert.equal(r.view().phase, 'deploy');
  assert.equal(r.view().mode, 'duel');
  assert.equal(r.state.seed, 5);
  assert.deepEqual(r.view().boards.map((b) => [b.credits, b.lives, b.towers.length]), [[240, 20, 0], [240, 20, 0]]);
  assert.notEqual(m.rematch().state.matchId, m.state.matchId);
  let s = applyMatchResult(defaultSave(), m.result()).save;
  s = applyMatchResult(s, m.result()).save;
  assert.equal(s.appliedResults.length, 1);
});

test('duel: higher lives after the last wave wins', () => {
  const m = createMatch({ missionId: 'test_duel', mode: 'duel', matchId: 'hl', botSide: null });
  for (const board of [0, 1]) m.placeTower({ board, padId: 'p2', towerId: 'bolt' });
  while (m.state.wave < 8) { playToPhase(m, ['combat']); if (m.state.wave < 8) playToPhase(m, 'intermission'); }
  m.state.boards[1].lives = 5;
  playToPhase(m, ['won', 'lost', 'draw']);
  assert.equal(m.view().outcome.reason, 'lives');
  assert.equal(m.view().outcome.winner, 0);
  assert.equal(m.phase, 'won');
});
