// Cross-reference validation for all content. Returns an array of error strings (empty = valid).

import { RULES } from './rules.js';
import { TOWERS, STARTER_KIT } from './towers.js';
import { CREATURES } from './creatures.js';
import { ROUTES, PLAYABLE } from './routes.js';
import { distanceToPath, routeLength } from '../sim/route.js';
import { WAVE_SETS } from './waves.js';
import { MISSIONS, SECTORS, FIRST_MISSION } from './missions.js';
import { CONTRACT_OFFERS } from './contracts.js';
import { SENDS } from './sends.js';
import { FEATS, COSMETICS } from './mastery.js';
import { SPECIES_LOG } from './speciesLog.js';
import { TESTBAY_PRESETS } from './testbay.js';
import { BOT_PROFILES } from './bots.js';

const MIN_PAD_CLEARANCE = 1.3;
const OBJECTIVE_KINDS = new Set(['kill', 'kill_frozen', 'contracts', 'min_lives', 'no_tower']);
const MAX_WAVES = 8;
const inPlay = (x, y) => x >= PLAYABLE.xMin && x <= PLAYABLE.xMax && y >= PLAYABLE.yMin && y <= PLAYABLE.yMax;
const CONTRACT_KINDS = new Set(['kill_frozen', 'kill_before_flag']);

export function validateContent() {
  const errors = [];
  const err = (m) => errors.push(m);
  const keyed = (obj, name) => {
    for (const [k, v] of Object.entries(obj)) if (v.id !== undefined && v.id !== k) err(`${name}.${k}: id '${v.id}' != key`);
  };
  keyed(TOWERS, 'towers'); keyed(CREATURES, 'creatures'); keyed(ROUTES, 'routes'); keyed(MISSIONS, 'missions');
  keyed(CONTRACT_OFFERS, 'contracts'); keyed(SENDS, 'sends'); keyed(FEATS, 'feats'); keyed(COSMETICS, 'cosmetics');
  keyed(TESTBAY_PRESETS, 'testbay'); keyed(SECTORS, 'sectors');

  if (RULES.groupOffsets.length < 1) err('rules.groupOffsets empty');

  for (const id of STARTER_KIT) if (!TOWERS[id]) err(`starter kit: unknown tower ${id}`);
  for (const t of Object.values(TOWERS)) {
    if (!(t.cost > 0) || !(t.upgradeCost > 0) || !(t.range > 0)) err(`tower ${t.id}: bad cost/range`);
    const branches = Object.keys(t.branches || {});
    if (branches.length !== 2) err(`tower ${t.id}: needs exactly 2 branches`);
    for (const b of branches) {
      if (!b.startsWith(t.id + '.')) err(`tower ${t.id}: branch ${b} must be prefixed '${t.id}.'`);
      for (const k of Object.keys(t.branches[b].attack || {})) if (!(k in t.attack)) err(`tower ${t.id}: branch ${b} overrides unknown attack.${k}`);
    }
  }

  for (const c of Object.values(CREATURES)) {
    if (!(c.hp > 0) || !(c.speed > 0) || !(c.lives > 0)) err(`creature ${c.id}: bad hp/speed/lives`);
    if (c.armor < 0 || c.armor >= 1) err(`creature ${c.id}: armor must be in [0,1)`);
    if (c.splitOnDeath) {
      const child = CREATURES[c.splitOnDeath.into];
      if (!child) err(`creature ${c.id}: split into unknown ${c.splitOnDeath.into}`);
      else if (child.splitOnDeath) err(`creature ${c.id}: offspring must not split`);
    }
    if (!SPECIES_LOG[c.id]) err(`species log missing ${c.id}`);
  }

  for (const r of Object.values(ROUTES)) {
    if (!Array.isArray(r.path) || r.path.length < 2) { err(`route ${r.id}: path too short`); continue; }
    const real = r.sector !== 'test'; // test fixtures may use other board sizes
    for (const [x, y] of r.path) {
      if (x < 0 || y < 0 || x > r.board.w || y > r.board.h) err(`route ${r.id}: path point (${x},${y}) off board`);
      else if (real && !inPlay(x, y)) err(`route ${r.id}: path point (${x},${y}) outside playable area`);
    }
    const ids = new Set();
    for (const p of r.pads) {
      if (ids.has(p.id)) err(`route ${r.id}: duplicate pad ${p.id}`);
      ids.add(p.id);
      if (p.x < 0 || p.y < 0 || p.x > r.board.w || p.y > r.board.h) err(`route ${r.id}: pad ${p.id} off board`);
      else if (real && !inPlay(p.x, p.y)) err(`route ${r.id}: pad ${p.id} outside playable area`);
      const d = distanceToPath(r, p.x, p.y);
      if (d < MIN_PAD_CLEARANCE - 1e-9) err(`route ${r.id}: pad ${p.id} only ${d.toFixed(2)} tiles from path`);
    }
    if (real) {
      for (const end of ['entry', 'exit']) if (!(r[end].x >= PLAYABLE.gateXMin)) err(`route ${r.id}: ${end} x ${r[end].x} < ${PLAYABLE.gateXMin}`);
      for (const lm of r.landmarks || []) {
        if (!String(lm.type).startsWith('gate_')) continue;
        const hw = (lm.w || 0) / 2;
        if (lm.x < PLAYABLE.gateXMin || lm.x - hw < 0 || lm.x + hw > r.board.w) err(`route ${r.id}: ${lm.type} not fully on the board`);
      }
    }
    if (!(r.flagAt > 0 && r.flagAt < 1)) err(`route ${r.id}: flagAt out of range`);
    for (const [a, b] of r.coreSections || []) if (!(a >= 0 && b <= 1 && a < b)) err(`route ${r.id}: bad core section`);
    if (!(routeLength(r) > 0)) err(`route ${r.id}: zero length`);
  }

  for (const [id, set] of Object.entries(WAVE_SETS)) {
    set.forEach((w, i) => {
      if (w.groups.length > RULES.groupOffsets.length) err(`waves ${id}[${i + 1}]: more groups than groupOffsets`);
      for (const g of w.groups) {
        if (!CREATURES[g.type]) err(`waves ${id}[${i + 1}]: unknown creature ${g.type}`);
        if (!(g.count > 0)) err(`waves ${id}[${i + 1}]: bad count`);
      }
    });
  }

  for (const m of Object.values(MISSIONS)) {
    const route = ROUTES[m.route];
    const set = WAVE_SETS[m.waveSet];
    if (!route) err(`mission ${m.id}: unknown route ${m.route}`);
    if (!set) { err(`mission ${m.id}: unknown waveSet ${m.waveSet}`); continue; }
    if (set.length > MAX_WAVES) err(`mission ${m.id}: more than ${MAX_WAVES} waves`);
    if (m.finale && set.length !== MAX_WAVES) err(`mission ${m.id}: a sector finale has ${MAX_WAVES} waves`);
    if (route && m.sector !== 'test' && route.sector !== m.sector) err(`mission ${m.id}: route ${route.id} belongs to sector ${route.sector}`);
    if (!SECTORS[m.sector]) err(`mission ${m.id}: unknown sector ${m.sector}`);
    else if (!SECTORS[m.sector].missions.includes(m.id)) err(`mission ${m.id}: not listed in sector ${m.sector}`);
    for (const [waveStr, offerId] of Object.entries(m.contracts || {})) {
      const wave = Number(waveStr);
      const offer = CONTRACT_OFFERS[offerId];
      if (!offer) { err(`mission ${m.id}: unknown contract offer ${offerId}`); continue; }
      if (!(wave >= 2 && wave <= set.length)) { err(`mission ${m.id}: contract wave ${wave} out of range`); continue; }
      // Each authored wave must contain enough eligible scheduled enemies for either choice.
      for (const ch of offer.choices) {
        const n = set[wave - 1].groups.filter((g) => g.type === ch.creature).reduce((a, g) => a + g.count, 0);
        if (n < ch.count) err(`mission ${m.id}: wave ${wave} has ${n} ${ch.creature}, contract ${ch.id} needs ${ch.count}`);
      }
    }
    for (const [name, t] of [['threat', m.threat], ['duel', m.duel]]) {
      if (!t) continue;
      if (t.hpScale !== undefined && !(t.hpScale > 0)) err(`mission ${m.id}: ${name}.hpScale must be > 0`);
      if (t.hpRamp && !(Array.isArray(t.hpRamp) && t.hpRamp.every((x) => x > 0))) err(`mission ${m.id}: ${name}.hpRamp must be positive numbers`);
      for (const k of Object.keys(t.creatureHp || {})) if (!CREATURES[k]) err(`mission ${m.id}: ${name}.creatureHp unknown creature ${k}`);
      for (const [k, v] of Object.entries(t.spacing || {})) if (!CREATURES[k] || !(v > 0)) err(`mission ${m.id}: ${name}.spacing bad entry ${k}`);
      if (name === 'duel' && t.bot && !BOT_PROFILES[t.bot]) err(`mission ${m.id}: unknown bot profile ${t.bot}`);
      if (t.groupOffsets && !(t.groupOffsets.length >= 4 && t.groupOffsets.every((x, i, a) => i === 0 || x > a[i - 1]))) err(`mission ${m.id}: ${name}.groupOffsets must be increasing, ≥4 entries`);
    }
    const o = m.objective;
    if (!o || !OBJECTIVE_KINDS.has(o.kind)) err(`mission ${m.id}: bad objective`);
    else if (o.creature && !CREATURES[o.creature]) err(`mission ${m.id}: objective unknown creature`);
    else if (o.kind === 'no_tower' && !TOWERS[o.tower]) err(`mission ${m.id}: objective unknown tower`);
    else if (o.kind === 'kill' && o.creature && !set.some((w) => w.groups.some((g) => g.type === o.creature))) err(`mission ${m.id}: objective creature never spawns`);
  }

  for (const offer of Object.values(CONTRACT_OFFERS)) {
    if (offer.choices.length !== 2) err(`contract ${offer.id}: needs 2 choices`);
    for (const ch of offer.choices) {
      if (!CONTRACT_KINDS.has(ch.kind)) err(`contract ${ch.id}: unknown kind ${ch.kind}`);
      if (!CREATURES[ch.creature]) err(`contract ${ch.id}: unknown creature ${ch.creature}`);
    }
  }

  for (const s of Object.values(SECTORS)) {
    for (const mid of s.missions) if (!MISSIONS[mid]) err(`sector ${s.id}: unknown mission ${mid}`);
    if (s.finale && !s.missions.includes(s.finale)) err(`sector ${s.id}: finale not in missions`);
    if (s.next && !SECTORS[s.next]) err(`sector ${s.id}: unknown next sector ${s.next}`);
    for (const mid of s.missions) if (MISSIONS[mid] && MISSIONS[mid].sector !== s.id) err(`sector ${s.id}: mission ${mid} has sector ${MISSIONS[mid].sector}`);
    if (s.id !== 'test' && s.missions.length && !s.finale) err(`sector ${s.id}: missing finale`);
  }
  if (!MISSIONS[FIRST_MISSION]) err('FIRST_MISSION unknown');

  for (const s of Object.values(SENDS)) if (!CREATURES[s.creature]) err(`send ${s.id}: unknown creature`);
  for (const f of Object.values(FEATS)) {
    if (!TOWERS[f.tower]) err(`feat ${f.id}: unknown tower`);
    if (f.when.creature && !CREATURES[f.when.creature]) err(`feat ${f.id}: unknown creature`);
    if (f.when.killerTower && !TOWERS[f.when.killerTower]) err(`feat ${f.id}: unknown killerTower`);
    if (!['enemyDied', 'mortarImpact'].includes(f.when.event)) err(`feat ${f.id}: unknown event ${f.when.event}`);
    if (!COSMETICS[f.reward]) err(`feat ${f.id}: unknown reward ${f.reward}`);
  }
  for (const c of Object.values(COSMETICS)) if (!TOWERS[c.tower]) err(`cosmetic ${c.id}: unknown tower`);
  for (const e of Object.values(SPECIES_LOG)) {
    if (!CREATURES[e.creature]) err(`species log ${e.creature}: unknown creature`);
    if (!TESTBAY_PRESETS[e.preset]) err(`species log ${e.creature}: unknown preset ${e.preset}`);
  }
  for (const p of Object.values(TESTBAY_PRESETS)) {
    if (p.fromSnapshot) continue;
    const r = ROUTES[p.route];
    if (!r) { err(`preset ${p.id}: unknown route`); continue; }
    for (const t of p.towers) {
      if (!TOWERS[t.towerId]) err(`preset ${p.id}: unknown tower ${t.towerId}`);
      if (!r.pads.some((pd) => pd.id === t.padId)) err(`preset ${p.id}: unknown pad ${t.padId}`);
    }
    for (const k of p.packs) if (!CREATURES[k.type]) err(`preset ${p.id}: unknown creature ${k.type}`);
  }
  return errors;
}
