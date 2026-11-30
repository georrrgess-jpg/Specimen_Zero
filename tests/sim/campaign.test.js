// All sectors: route rules, headless wins/losses per mission, objectives, unlock chain, mastery feats.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createMatch, runPlan, routeLength, distanceToPath } from '../../src/sim/index.js';
import { ROUTES, PLAYABLE } from '../../src/content/routes.js';
import { MISSIONS, SECTORS } from '../../src/content/missions.js';
import { WAVE_SETS } from '../../src/content/waves.js';
import { FEATS } from '../../src/content/mastery.js';
import { defaultSave, applyMatchResult, isMissionUnlocked, isSectorUnlocked } from '../../src/state/save.js';
import { sensiblePlanFor, weakPlanFor } from './helpers.js';

const CAMPAIGN = ['bay_1', 'bay_2', 'bay_3', 'hydro_1', 'hydro_2', 'hydro_3', 'ext_1', 'ext_2', 'ext_3'];
const quiet = { onTick: (m) => m.drainEvents() };

test('every real route: 30–36 tiles, ~10 pads ≥1.3 from the lane, lane and pads inside the playable area', () => {
  for (const id of ['specimen_bay', 'hydroponics', 'exterior_array']) {
    const r = ROUTES[id];
    const L = routeLength(r);
    assert.ok(L >= 30 && L <= 36, `${id} length ${L}`);
    assert.ok(r.pads.length >= 9 && r.pads.length <= 10, id);
    assert.deepEqual(r.board, { w: 16, h: 9 });
    const inside = (x, y) => x >= PLAYABLE.xMin && x <= PLAYABLE.xMax && y >= PLAYABLE.yMin && y <= PLAYABLE.yMax;
    for (const [x, y] of r.path) assert.ok(inside(x, y), `${id} path (${x},${y})`);
    for (const p of r.pads) {
      assert.ok(inside(p.x, p.y), `${id} pad ${p.id}`);
      assert.ok(distanceToPath(r, p.x, p.y) >= 1.3, `${id} pad ${p.id} clearance`);
    }
  }
  for (const id of ['specimen_bay', 'hydroponics', 'exterior_array']) {
    const r = ROUTES[id];
    for (const p of r.pads) assert.ok(p.x >= 0.9, `${id} pad ${p.id} x ≥ 0.9`);
    assert.ok(r.entry.x >= 1.2 && r.exit.x >= 1.2, `${id} entry/exit x ≥ 1.2`);
    for (const lm of r.landmarks.filter((l) => l.type.startsWith('gate_'))) {
      assert.ok(lm.x >= 1.2 && lm.x - lm.w / 2 >= 0 && lm.x + lm.w / 2 <= r.board.w, `${id} ${lm.type} on board`);
    }
  }
  assert.equal(ROUTES.hydroponics.entry.label, 'ARRIVALS');
  assert.ok(ROUTES.exterior_array.exit.x < 3 && ROUTES.exterior_array.exit.y > 6, 'Exterior exit lower-left');
});

test('three missions per sector, finales have 8 waves, wave sets are distinct', () => {
  for (const s of ['specimen_bay', 'hydroponics', 'exterior_array']) {
    assert.equal(SECTORS[s].missions.length, 3);
    assert.equal(WAVE_SETS[MISSIONS[SECTORS[s].finale].waveSet].length, 8);
    for (const id of SECTORS[s].missions) assert.ok(WAVE_SETS[MISSIONS[id].waveSet].length <= 8);
  }
  const sets = CAMPAIGN.filter((id) => !id.startsWith('bay_')).map((id) => MISSIONS[id].waveSet);
  assert.equal(new Set(sets).size, 6);
});

for (const id of CAMPAIGN) {
  test(`${id}: sensible build wins, single Bolt ${id === 'bay_1' ? 'also wins (training)' : 'loses'}`, () => {
    const route = ROUTES[MISSIONS[id].route];
    const win = createMatch({ missionId: id, matchId: `${id}-w` });
    runPlan(win, sensiblePlanFor(route), quiet);
    assert.equal(win.phase, 'won', `${id} sensible`);
    assert.ok(win.result().stars[0]);
    const weak = createMatch({ missionId: id, matchId: `${id}-l` });
    runPlan(weak, weakPlanFor(route), quiet);
    assert.equal(weak.phase, id === 'bay_1' ? 'won' : 'lost', `${id} weak`);
  });
}

test('authored objectives: no_tower and min_lives', () => {
  const route = ROUTES.exterior_array;
  const a = createMatch({ missionId: 'ext_1', matchId: 'nm' });
  runPlan(a, sensiblePlanFor(route, { noMortar: true }), quiet);
  assert.equal(a.phase, 'won');
  assert.equal(a.result().stars[2], true);
  const b = createMatch({ missionId: 'ext_1', matchId: 'wm' });
  runPlan(b, sensiblePlanFor(route), quiet);
  assert.equal(b.phase, 'won');
  assert.equal(b.result().stars[2], false, 'built a Mortar');
  const c = createMatch({ missionId: 'ext_2', matchId: 'ml' });
  runPlan(c, sensiblePlanFor(route), quiet);
  assert.equal(c.result().stars[2], c.view().boards[0].lives >= 12);
});

test('unlock chain across sectors: bay_3 → hydro_1, hydro_3 → ext_1', () => {
  let s = defaultSave();
  const clear = (missionId) => { s = applyMatchResult(s, { resultId: 'u-' + missionId, missionId, complete: true, won: true, practice: false, stars: [true, false, false] }).save; };
  for (const id of CAMPAIGN) assert.equal(isMissionUnlocked(s, id), id === 'bay_1', id);
  clear('bay_1'); clear('bay_2');
  assert.equal(isMissionUnlocked(s, 'hydro_1'), false);
  clear('bay_3');
  assert.equal(isSectorUnlocked(s, 'hydroponics'), true);
  assert.equal(isMissionUnlocked(s, 'hydro_1'), true);
  assert.equal(isMissionUnlocked(s, 'hydro_2'), false);
  clear('hydro_1'); clear('hydro_2');
  assert.equal(isMissionUnlocked(s, 'ext_1'), false);
  clear('hydro_3');
  assert.equal(isMissionUnlocked(s, 'ext_1'), true);
  clear('ext_1');
  assert.equal(isMissionUnlocked(s, 'ext_2'), true);
  assert.equal(isMissionUnlocked(s, 'ext_3'), false);
});

test('mastery feats: one per tower, counted from events, unlock cosmetics via the save', () => {
  assert.deepEqual(Object.values(FEATS).map((f) => f.tower).sort(), ['bolt', 'cryo', 'mortar']);
  const m = createMatch({ missionId: 'hydro_1', matchId: 'feats' });
  const seen = {};
  runPlan(m, sensiblePlanFor(ROUTES.hydroponics), { onTick: (x) => { for (const e of x.drainEvents()) if (e.type === 'featProgress') seen[e.feat] = e.count; } });
  const feats = m.result().feats;
  assert.ok(feats.bolt_marksman > 0 && feats.mortar_quake > 0, JSON.stringify(feats));
  assert.deepEqual(seen, feats);
  let s = defaultSave();
  for (let i = 0; i < 10; i++) s = applyMatchResult(s, { ...m.result(), resultId: 'feat-' + i }).save;
  for (const f of Object.values(FEATS)) {
    if (s.mastery[f.id] >= f.target) assert.ok(s.cosmetics.unlocked.includes(f.reward), f.id);
  }
  assert.ok(s.cosmetics.unlocked.includes('bolt_arc_finish'));
});
