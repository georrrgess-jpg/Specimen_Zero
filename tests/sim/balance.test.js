// Balance regression (deterministic: fixed builds and seeds). Guards the build-diversity goals:
// stacking one tower type loses (or barely survives), Cryo+Bolt+Mortar mixes clear, frozen-Splitjaw
// play pays off, training stays gentle, and Vs Bot is roughly even. Numbers: README §9.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createMatch, runPlan } from '../../src/sim/index.js';
import { ROUTES } from '../../src/content/routes.js';
import { MISSIONS } from '../../src/content/missions.js';
import { archetypePlan, sensiblePlanFor, duelPlayerPolicy, ARCHETYPES } from './helpers.js';

const SEEDS = [1, 2, 3, 4];
function play(missionId, arch, seed) {
  const m = createMatch({ missionId, matchId: `${missionId}-${arch}-${seed}` });
  runPlan(m, archetypePlan(ROUTES[MISSIONS[missionId].route], arch, seed), { onTick: (x) => x.drainEvents() });
  const b = m.state.boards[0];
  return { won: m.phase === 'won', lives: m.phase === 'won' ? b.lives : 0, wave: m.state.wave, frozenSJ: b.stats.frozenKills.splitjaw || 0 };
}

for (const missionId of ['bay_2', 'hydro_3', 'ext_3']) {
  test(`${missionId}: build diversity`, (t) => {
    const r = {};
    for (const a of Object.keys(ARCHETYPES)) r[a] = SEEDS.map((s) => play(missionId, a, s));
    const fmt = (a) => r[a].map((x) => (x.won ? 'W' + x.lives : 'L' + x.wave)).join(',');
    t.diagnostic(Object.keys(r).map((a) => `${a} ${fmt(a)}`).join(' | '));
    const avg = (a) => r[a].reduce((n, x) => n + x.lives, 0) / SEEDS.length;
    // mono stacks: lose in waves 5–8, or barely survive
    assert.equal(r.monoBolt.filter((x) => x.won).length, 0, 'mono-Bolt never clears');
    for (const x of r.monoBolt) assert.ok(x.wave >= 5, 'mono-Bolt falls in waves 5–8');
    assert.ok(r.monoMortar.filter((x) => x.won).length <= 1, 'mono-Mortar rarely clears');
    for (const x of r.monoMortar) assert.ok(x.won ? x.lives <= 6 : x.wave >= 5, 'mono-Mortar: late loss or a narrow win');
    // the balanced mix clears most runs and beats the Cryo-less pair on average
    assert.ok(r.mix1.filter((x) => x.won).length >= 3, 'Cryo+Bolt+Mortar clears');
    assert.ok(avg('mix1') > avg('boltMortar'), 'adding a Cryo Jet beats another damage tower');
    assert.ok(avg('mix1') > avg('monoBolt') && avg('mix1') > avg('monoMortar'));
    // frozen-Splitjaw play happens only with Cryo
    assert.ok(r.mix1.every((x) => x.frozenSJ > 0));
    assert.ok(r.boltMortar.every((x) => x.frozenSJ === 0));
  });
}

test('bay_1 stays gentle: every archetype clears flawlessly', () => {
  for (const a of Object.keys(ARCHETYPES)) {
    const x = play('bay_1', a, 1);
    assert.equal(x.won, true, a);
    assert.equal(x.lives, 20, a);
  }
});

test('match length: balanced bay_2 clear takes 5–7 min with a 6 s decision pause', () => {
  const m = createMatch({ missionId: 'bay_2', matchId: 'len' });
  runPlan(m, sensiblePlanFor(ROUTES.specimen_bay), { pause: 6, onTick: (x) => x.drainEvents() });
  const min = m.state.tick / 1800;
  assert.equal(m.phase, 'won');
  assert.ok(min >= 5 && min <= 7, `${min.toFixed(2)} min`);
});

test('Vs Bot on bay_2 over 30 seeds: player ≈ 40–57%, bot ≈ 30–47%, draws ≤ 15%', (t) => {
  const plan = sensiblePlanFor(ROUTES.specimen_bay);
  const tally = { won: 0, lost: 0, draw: 0 };
  let sends = 0, upgrades = 0;
  for (let seed = 1; seed <= 30; seed++) {
    const m = createMatch({ missionId: 'bay_2', mode: 'duel', seed, matchId: 'bal' + seed });
    runPlan(m, plan, { maxTicks: 30 * 60 * 20, onTick: (x) => { x.drainEvents(); duelPlayerPolicy(x); } });
    tally[m.phase]++;
    sends += m.state.bot.sends;
    upgrades += m.state.boards[1].towers.filter((tw) => tw.branch).length;
  }
  t.diagnostic(`player ${tally.won} / bot ${tally.lost} / draw ${tally.draw}; bot avg ${(sends / 30).toFixed(1)} sends, ${(upgrades / 30).toFixed(1)} upgrades`);
  assert.ok(tally.won >= 12 && tally.won <= 17, `player wins ${tally.won}`);
  assert.ok(tally.lost >= 9 && tally.lost <= 14, `bot wins ${tally.lost}`);
  assert.ok(tally.draw <= 4, `draws ${tally.draw}`);
  assert.ok(sends / 30 >= 3, 'bot sends');
  assert.ok(upgrades / 30 >= 1.5, 'bot upgrades');
});
