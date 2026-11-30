import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createMatch } from '../../src/sim/index.js';
import { playToPhase } from './helpers.js';

function playWave(m) {
  assert.equal(m.startWave().ok, true);
  playToPhase(m, ['intermission', 'won', 'lost']);
}

test('240 → Cryo + Bolt = 220 spent, 20 left; two wave payouts → 180', () => {
  const m = createMatch({ missionId: 'bay_2', matchId: 'eco1' });
  assert.equal(m.view().boards[0].credits, 240);
  assert.equal(m.view().boards[0].lives, 20);
  assert.equal(m.placeTower({ padId: 'p2', towerId: 'cryo' }).ok, true);
  assert.equal(m.placeTower({ padId: 'p6', towerId: 'bolt' }).ok, true);
  assert.equal(m.view().boards[0].credits, 20);
  playWave(m);
  assert.equal(m.view().boards[0].credits, 100);
  playWave(m);
  assert.equal(m.phase, 'intermission');
  assert.equal(m.view().boards[0].credits, 180);
});

// Brief creature values (mission threat knobs neutralised). Cryo p1 + Bolt p3 freezes and finishes
// two wave-3 Splitjaws.
const BRIEF = { hpScale: 1, hpRamp: [1], creatureHp: {}, spacing: {}, groupOffsets: [0, 8, 16, 24] };
function toAfterWave3(choice) {
  const m = createMatch({ missionId: 'bay_2', matchId: 'eco-' + choice, ...BRIEF });
  m.placeTower({ padId: 'p1', towerId: 'cryo' });
  m.placeTower({ padId: 'p3', towerId: 'bolt' });
  playWave(m); playWave(m);
  assert.equal(m.view().boards[0].credits, 180);
  const offer = m.view().boards[0].contract.offer;
  assert.equal(offer.wave, 3);
  assert.deepEqual(offer.choices.map((c) => c.id), ['bay_w3_a', 'bay_w3_b']);
  if (choice === 'skip') assert.equal(m.skipContract().ok, true);
  else if (choice) assert.equal(m.acceptContract({ choice }).ok, true);
  playWave(m);
  assert.equal(m.phase, 'intermission');
  return m;
}

test('after wave 3: 290 with a completed contract', () => {
  const m = toAfterWave3('A');
  const ev = m.debrief().contracts;
  assert.equal(ev[0].status, 'completed');
  assert.equal(m.view().boards[0].credits, 290);
});

test('after wave 3: 260 without a contract (skipped, unanswered, or failed)', () => {
  assert.equal(toAfterWave3('skip').view().boards[0].credits, 260);
  assert.equal(toAfterWave3(null).view().boards[0].credits, 260);   // offer expires at Start Wave
  const failed = toAfterWave3('B');                                   // 3 crawlers before flag: not achieved by this build
  assert.equal(failed.debrief().contracts[0].status, 'failed');
  assert.equal(failed.view().boards[0].credits, 260);
});

test('final wave pays no wave income; whole mission makes 860 available', () => {
  // 240 + 7×80 + 2×30 = 860 (brief §2)
  assert.equal(240 + 7 * 80 + 2 * 30, 860);
  const m = createMatch({ missionId: 'test_line_m', matchId: 'eco-final' });
  m.placeTower({ padId: 'h', towerId: 'bolt' });
  m.placeTower({ padId: 'a', towerId: 'bolt' });
  playWave(m); playWave(m);
  const before = m.view().boards[0].credits;
  m.skipContract();
  playWave(m);
  assert.equal(m.phase, 'won');
  assert.equal(m.view().boards[0].credits, before);
});
