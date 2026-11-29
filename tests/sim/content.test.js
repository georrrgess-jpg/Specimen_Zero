import { test } from 'node:test';
import assert from 'node:assert/strict';
import { validateContent } from '../../src/content/validate.js';
import { ROUTES, routeLength, pointAt, fractionAt, distanceToPath } from '../../src/content/routes.js';
import { WAVE_SETS } from '../../src/content/waves.js';
import { TOWERS } from '../../src/content/towers.js';
import { CREATURES } from '../../src/content/creatures.js';
import { MISSIONS } from '../../src/content/missions.js';

test('content cross-references validate', () => {
  assert.deepEqual(validateContent(), []);
});

test('Specimen Bay route: ~32 tiles, serpentine legs 6–10 tiles, pads clear of the lane', () => {
  const r = ROUTES.specimen_bay;
  const L = routeLength(r);
  assert.ok(L > 30 && L < 34, `length ${L}`);
  // three straight legs: top (→), middle (←), bottom (→)
  const legs = [];
  for (let i = 1; i < r.path.length; i++) {
    const [ax, ay] = r.path[i - 1], [bx, by] = r.path[i];
    if (ay === by && Math.abs(bx - ax) > 5) legs.push({ dir: Math.sign(bx - ax), len: Math.abs(bx - ax), y: ay });
  }
  assert.deepEqual(legs.map((l) => l.dir), [1, -1, 1]);
  for (const l of legs) assert.ok(l.len >= 6 && l.len <= 10, `leg ${l.len}`);
  assert.ok(legs[0].y < legs[1].y && legs[1].y < legs[2].y);
  assert.ok(r.pads.length >= 9 && r.pads.length <= 10);
  for (const p of r.pads) assert.ok(distanceToPath(r, p.x, p.y) >= 1.3, p.id);
  // entry top-left, exit bottom-right
  assert.ok(r.entry.x < r.board.w / 3 && r.entry.y < r.board.h / 3);
  assert.ok(r.exit.x > r.board.w * 2 / 3 && r.exit.y > r.board.h * 2 / 3);
});

test('route helpers', () => {
  const r = ROUTES.specimen_bay;
  const L = routeLength(r);
  assert.deepEqual([pointAt(r, 0).x, pointAt(r, 0).y], r.path[0]);
  const end = pointAt(r, L + 5);
  assert.deepEqual([end.x, end.y], r.path[r.path.length - 1]);
  assert.equal(fractionAt(r, L / 2), 0.5);
  assert.equal(distanceToPath(r, r.path[3][0], r.path[3][1]), 0);
});

test('Specimen Bay waves match the brief table exactly', () => {
  const fmt = (w) => w.groups.map((g) => `${g.count} ${g.type}`).join(' / ');
  assert.deepEqual(WAVE_SETS.bay_full.map(fmt), [
    '3 skitter / 4 skitter / 4 skitter',
    '4 skitter / 2 hull_crawler / 5 skitter',
    '2 splitjaw / 3 hull_crawler / 2 splitjaw / 4 skitter',
    '6 skitter / 2 splitjaw / 5 skitter',
    '3 hull_crawler / 2 splitjaw / 3 hull_crawler / 5 skitter',
    '5 skitter / 3 splitjaw / 3 hull_crawler / 5 skitter',
    '6 skitter / 4 hull_crawler / 3 splitjaw / 6 skitter',
    '2 hull_crawler / 1 breach_titan / 5 skitter / 2 splitjaw',
  ]);
  assert.equal(WAVE_SETS.bay_training.length, 4);
  for (const w of WAVE_SETS.bay_training) for (const g of w.groups) assert.ok(['skitter', 'hull_crawler'].includes(g.type));
});

test('brief numbers in content', () => {
  assert.equal(TOWERS.cryo.cost, 100); assert.equal(TOWERS.bolt.cost, 120); assert.equal(TOWERS.mortar.cost, 160);
  assert.equal(TOWERS.cryo.upgradeCost, 90); assert.equal(TOWERS.bolt.upgradeCost, 100); assert.equal(TOWERS.mortar.upgradeCost, 120);
  assert.equal(TOWERS.bolt.branches['bolt.rapid'].attack.interval, 0.34);
  assert.equal(TOWERS.cryo.branches['cryo.deep_freeze'].attack.freezeDuration, 1.6);
  assert.equal(TOWERS.mortar.branches['mortar.heavy_shell'].attack.radius, 2.0);
  assert.equal(CREATURES.breach_titan.hp, 340); assert.equal(CREATURES.breach_titan.lives, 8);
  assert.equal(CREATURES.hull_crawler.armor, 0.4);
  assert.deepEqual(Object.keys(MISSIONS).filter((k) => k.startsWith('bay_')), ['bay_1', 'bay_2', 'bay_3']);
});
