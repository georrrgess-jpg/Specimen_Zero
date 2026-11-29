import { test } from 'node:test';
import assert from 'node:assert/strict';
import {
  SAVE_KEY, defaultSave, loadSave, writeSave, applyMatchResult, recordSpecies,
  isMissionUnlocked, isSectorUnlocked, equipCosmetic, normalizeSave, _resetMemoryStore,
} from '../../src/state/save.js';
import { createMatch, runPlan } from '../../src/sim/index.js';
import { SENSIBLE_PLAN, WEAK_PLAN } from './helpers.js';

function memStorage() {
  const m = new Map();
  return { getItem: (k) => (m.has(k) ? m.get(k) : null), setItem: (k, v) => m.set(k, String(v)), map: m };
}

const won = (over = {}) => ({
  resultId: 'r1', missionId: 'bay_2', mode: 'solo', practice: false, complete: true, won: true,
  stars: [true, false, true], species: ['skitter', 'breach_titan'], feats: { cryo_glacier: 5 }, ...over,
});

test('applyMatchResult is idempotent by resultId', () => {
  const a = applyMatchResult(defaultSave(), won());
  assert.equal(a.applied, true);
  assert.equal(a.newlyCleared, true);
  assert.deepEqual(a.newStars, [0, 2]);
  const b = applyMatchResult(a.save, won());
  assert.equal(b.applied, false);
  assert.deepEqual(b.save, a.save);
  assert.equal(b.save.mastery.cryo_glacier, 5);
});

test('stars are best-per-objective across clears', () => {
  let s = applyMatchResult(defaultSave(), won()).save;
  s = applyMatchResult(s, won({ resultId: 'r2', stars: [true, true, false] })).save;
  assert.deepEqual(s.missions.bay_2.stars, [true, true, true]);
  s = applyMatchResult(s, won({ resultId: 'r3', won: false, stars: [false, false, false] })).save;
  assert.deepEqual(s.missions.bay_2, { cleared: true, stars: [true, true, true] });
});

test('loss: species logged, mastery counted, no clear; practice ignored', () => {
  const loss = won({ resultId: 'L', won: false, stars: [false, false, false], species: ['splitjaw'], feats: { cryo_glacier: 3 } });
  const r = applyMatchResult(defaultSave(), loss);
  assert.equal(r.save.log.splitjaw, true);
  assert.equal(r.save.mastery.cryo_glacier, 3);
  assert.equal(r.save.missions.bay_2.cleared, false);
  // unfinished match: species still logged, nothing else
  const u = applyMatchResult(defaultSave(), { ...loss, resultId: 'U', complete: false });
  assert.equal(u.save.log.splitjaw, true);
  assert.equal(u.save.mastery.cryo_glacier, undefined);
  const p = applyMatchResult(defaultSave(), { ...won(), practice: true });
  assert.deepEqual(p.save, defaultSave());
  assert.deepEqual(recordSpecies(defaultSave(), ['skitter']).log, { skitter: true });
});

test('mastery: 12 frozen Splitjaws unlock cryo_glacier_finish once; equip', () => {
  let s = applyMatchResult(defaultSave(), won({ resultId: 'a', feats: { cryo_glacier: 7 } })).save;
  assert.deepEqual(s.cosmetics.unlocked, []);
  assert.equal(equipCosmetic(s, 'cryo', 'cryo_glacier_finish').ok, false);
  const r = applyMatchResult(s, won({ resultId: 'b', feats: { cryo_glacier: 5 } }));
  assert.deepEqual(r.unlockedCosmetics, ['cryo_glacier_finish']);
  s = applyMatchResult(r.save, won({ resultId: 'c', feats: { cryo_glacier: 5 } })).save;
  assert.deepEqual(s.cosmetics.unlocked, ['cryo_glacier_finish']);
  const e = equipCosmetic(s, 'cryo', 'cryo_glacier_finish');
  assert.equal(e.ok, true);
  assert.equal(e.save.cosmetics.equipped.cryo, 'cryo_glacier_finish');
  assert.equal(equipCosmetic(s, 'bolt', 'cryo_glacier_finish').ok, false);
});

test('unlocks: clearing n opens n+1; clearing the sector finale opens the next sector', () => {
  let s = defaultSave();
  assert.equal(isMissionUnlocked(s, 'bay_1'), true);
  assert.equal(isMissionUnlocked(s, 'bay_2'), false);
  assert.equal(isSectorUnlocked(s, 'hydroponics'), false);
  s = applyMatchResult(s, won({ resultId: 'x1', missionId: 'bay_1' })).save;
  assert.equal(isMissionUnlocked(s, 'bay_2'), true);
  assert.equal(isMissionUnlocked(s, 'bay_3'), false);
  s = applyMatchResult(s, won({ resultId: 'x2', missionId: 'bay_2' })).save;
  assert.equal(isMissionUnlocked(s, 'bay_3'), true);
  assert.equal(isSectorUnlocked(s, 'hydroponics'), false);
  s = applyMatchResult(s, won({ resultId: 'x3', missionId: 'bay_3' })).save;
  assert.equal(isSectorUnlocked(s, 'hydroponics'), true);
  assert.equal(isSectorUnlocked(s, 'exterior_array'), false);
});

test('persistence: versioned key, unknown keys kept, corrupt/missing/throwing storage handled', () => {
  const st = memStorage();
  const s = applyMatchResult(defaultSave(), won()).save;
  s.futureFeature = { keep: true };
  s.settings.newToggle = 3;
  assert.equal(writeSave(s, st), true);
  assert.ok(st.map.has(SAVE_KEY));
  const back = loadSave(st);
  assert.deepEqual(back.futureFeature, { keep: true });
  assert.equal(back.settings.newToggle, 3);
  assert.equal(back.settings.music, 0.6);
  assert.deepEqual(back.missions.bay_2, s.missions.bay_2);
  // corrupt JSON → defaults
  st.setItem(SAVE_KEY, '{not json');
  assert.deepEqual(loadSave(st), defaultSave());
  // throwing storage → memory fallback
  _resetMemoryStore();
  const bad = { getItem() { throw new Error('denied'); }, setItem() { throw new Error('denied'); } };
  assert.equal(writeSave(s, bad), false);
  assert.deepEqual(loadSave(bad).missions, s.missions);
  // no storage at all (node) → defaults / memory
  assert.equal(writeSave(s, null), false);
  assert.ok(normalizeSave({ missions: { bay_1: { cleared: 1 } } }).missions.bay_1.stars.length === 3);
});

test('real match results round-trip into the save (win and loss)', () => {
  const w = createMatch({ missionId: 'bay_2', matchId: 'rt-win' });
  runPlan(w, SENSIBLE_PLAN, { onTick: (m) => m.drainEvents() });
  const l = createMatch({ missionId: 'bay_2', matchId: 'rt-loss' });
  runPlan(l, WEAK_PLAN, { onTick: (m) => m.drainEvents() });
  const rw = w.result();
  assert.equal(rw.won, true);
  assert.equal(rw.complete, true);
  assert.equal(rw.stars[0], true);
  let s = applyMatchResult(defaultSave(), l.result()).save;
  assert.equal(s.missions.bay_2.cleared, false);
  assert.ok(s.log.skitter && s.log.splitjaw);
  s = applyMatchResult(s, rw).save;
  s = applyMatchResult(s, rw).save; // retry result screen
  assert.equal(s.missions.bay_2.cleared, true);
  assert.equal(s.appliedResults.length, 2);
  assert.equal(s.log.breach_titan, true);
  const frozen = (rw.feats.cryo_glacier || 0) + (l.result().feats.cryo_glacier || 0);
  assert.equal(s.mastery.cryo_glacier || 0, frozen);
});
