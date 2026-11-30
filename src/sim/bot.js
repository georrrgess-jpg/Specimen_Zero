// Vs Bot opponent. Drives one board through the SAME public actions as a human (prices, cooldowns,
// send window, warnings all enforced by Match). Deterministic: all choices come from a seeded RNG whose
// state lives in match.s.bot, so snapshot/restore and replays reproduce the bot exactly.
// Behaviour numbers live in src/content/bots.js (profile chosen by mission.duel.bot, default 'standard').
//
//   - build list: profile tower order on the best-covering pads (coverage ranking, lightly shuffled by
//     the seed), each new tower followed by an upgrade of an earlier one (branches picked by the seed)
//   - answers contract offers (usually accepts a random choice)
//   - in the 24 s send window of waves 3–8, once its core defence stands: sends when the rival lane is
//     already busy (or as a late send near the window's end), keeping a credit reserve for its build

import { coverage } from './route.js';
import { TOWERS } from '../content/towers.js';
import { SENDS } from '../content/sends.js';
import { RULES } from '../content/rules.js';
import { getBotProfile } from '../content/bots.js';

const THINK_EVERY = 15; // ticks (0.5 s)

export function createBotState(seed, side, profileId = 'standard') {
  return { side, profile: profileId, rng: (seed >>> 0) || 1, nextThink: 0, plan: null, step: 0, sends: 0 };
}

// mulberry32
function rand(bot) {
  bot.rng = (bot.rng + 0x6D2B79F5) >>> 0;
  let t = bot.rng;
  t = Math.imul(t ^ (t >>> 15), t | 1);
  t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
  return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
}

function makePlan(match, bot, prof) {
  const route = match.route;
  const pads = route.pads
    .map((p) => ({ id: p.id, score: coverage(route, p.x, p.y, TOWERS.bolt.range, 0.1) }))
    .sort((a, b) => b.score - a.score || (a.id < b.id ? -1 : 1))
    .map((p) => p.id);
  for (let i = 0; i < pads.length - 1; i++) if (rand(bot) < prof.padShuffle) [pads[i], pads[i + 1]] = [pads[i + 1], pads[i]];
  const branch = (towerId) => {
    const keys = Object.keys(TOWERS[towerId].branches);
    const pref = prof.preferred && prof.preferred[towerId];
    if (pref && rand(bot) < prof.smartBranch) return pref;
    return keys[rand(bot) < 0.5 ? 0 : 1];
  };
  const order = prof.build.slice(0, pads.length);
  const plan = [];
  order.forEach((towerId, i) => {
    plan.push({ padId: pads[i], towerId });
    if (i >= 2) plan.push({ upgrade: pads[i - 2], branch: branch(order[i - 2]) });
  });
  for (let i = Math.max(0, order.length - 2); i < order.length; i++) plan.push({ upgrade: pads[i], branch: branch(order[i]) });
  return plan;
}

function nextCost(match, bot, b) {
  const item = bot.plan[bot.step];
  if (!item) return 0;
  if (item.upgrade) {
    const t = b.towers.find((x) => x.padId === item.upgrade);
    return t ? TOWERS[t.towerId].upgradeCost : 0;
  }
  return TOWERS[item.towerId].cost;
}

/** Called by Match#tick before the tick resolves. */
export function botThink(match) {
  const s = match.s;
  const bot = s.bot;
  if (!bot || s.tick < bot.nextThink) return;
  bot.nextThink = s.tick + THINK_EVERY;
  const prof = getBotProfile(bot.profile);
  const board = bot.side;
  const b = s.boards[board];
  const rival = s.boards[1 - board];
  if (!bot.plan) bot.plan = makePlan(match, bot, prof);

  if (b.contract.offer) {
    if (rand(bot) < prof.contractSkip) match.skipContract({ board });
    else match.acceptContract({ board, choice: rand(bot) < 0.5 ? 0 : 1 });
  }

  // Sends first (a successful roll spends before building), then build in order.
  if (bot.sendCountWave !== s.wave) { bot.sendCountWave = s.wave; bot.wavesSends = 0; }
  if (match.sendWindowOpen() && b.towers.length >= prof.minTowers && b.sendCooldown <= 0 && bot.wavesSends < prof.maxSendsPerWave) trySend(match, bot, prof, b, rival, board);

  // Build in order; stop at the first unaffordable item. From wave 3 on it holds back `sendSavings`
  // until it has sent once in the current wave, so it can afford to pressure the rival in the window.
  const sendWave = s.phase === 'combat' ? s.wave : s.wave + 1;
  const windowAhead = s.phase !== 'combat' || match.sendWindowOpen(); // released once this wave's window closes
  const hold = windowAhead && sendWave >= RULES.sendFromWave && bot.sentWave !== sendWave && b.towers.length >= prof.minTowers ? prof.sendSavings : 0;
  while (bot.step < bot.plan.length) {
    if (b.credits - nextCost(match, bot, b) < hold) break;
    const item = bot.plan[bot.step];
    let r;
    if (item.upgrade) {
      const t = b.towers.find((x) => x.padId === item.upgrade);
      if (!t) { bot.step++; continue; }
      r = match.upgradeTower({ board, towerUid: t.uid, branch: item.branch });
    } else {
      r = match.placeTower({ board, padId: item.padId, towerId: item.towerId });
    }
    if (r.ok || r.reason !== 'insufficient_funds') bot.step++;
    if (!r.ok) break;
  }
}

function trySend(match, bot, prof, b, rival, board) {
  const s = match.s;
  const late = s.waveTick * (1 / RULES.tickRate) > RULES.sendWindowSeconds - 4;
  const busy = rival.enemies.length + rival.pending.length >= prof.pressureSend;
  if (!(busy || late) || rand(bot) >= prof.sendChance) return;
  const send = rand(bot) < prof.crawlerShare ? SENDS.crawler_send : SENDS.skitter_pack;
  const reserve = bot.step >= bot.plan.length ? 0 : prof.sendReserve;
  if (b.credits - send.cost < reserve) return;
  const r = match.sendCreatures({ board, sendId: send.id });
  if (r.ok) { bot.sends += 1; bot.wavesSends += 1; bot.sentWave = s.wave; }
}
