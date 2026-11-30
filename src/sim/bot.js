// Vs Bot opponent. Drives one board through the SAME public actions as a human (prices, cooldowns,
// send window, warnings all enforced by Match). Deterministic: all choices come from a seeded RNG whose
// state lives in match.s.bot, so snapshot/restore and replays reproduce the bot exactly.
//
// Behaviour (simple on purpose):
//   - build list: Cryo + Bolt first, then Mortar, then alternate upgrades / extra towers, on the
//     best-covering pads (route coverage ranking, lightly shuffled by the seed)
//   - answers contract offers with a random choice
//   - in the 24 s send window of waves 3–8: once its first three towers stand, sends a Skitter pack
//     or a Hull Crawler when credits and the 8 s cooldown allow (probabilistic, so it also keeps building)

import { coverage } from './route.js';
import { TOWERS } from '../content/towers.js';
import { SENDS } from '../content/sends.js';

const THINK_EVERY = 15; // ticks (0.5 s)

export function createBotState(seed, side) {
  return { side, rng: (seed >>> 0) || 1, nextThink: 0, plan: null, step: 0, sends: 0 };
}

// mulberry32
function rand(bot) {
  bot.rng = (bot.rng + 0x6D2B79F5) >>> 0;
  let t = bot.rng;
  t = Math.imul(t ^ (t >>> 15), t | 1);
  t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
  return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
}

function makePlan(match, bot) {
  const route = match.route;
  const ranked = route.pads
    .map((p) => ({ id: p.id, score: coverage(route, p.x, p.y, TOWERS.bolt.range, 0.1) }))
    .sort((a, b) => b.score - a.score || (a.id < b.id ? -1 : 1))
    .map((p) => p.id);
  const top = ranked.slice(0, 7);
  for (let i = 0; i < top.length - 1; i++) if (rand(bot) < 0.35) [top[i], top[i + 1]] = [top[i + 1], top[i]];
  const branch = (towerId) => {
    const keys = Object.keys(TOWERS[towerId].branches);
    return keys[rand(bot) < 0.5 ? 0 : 1];
  };
  const order = ['cryo', 'bolt', 'mortar', 'bolt', rand(bot) < 0.5 ? 'cryo' : 'mortar', 'bolt', 'cryo'];
  const plan = [];
  order.forEach((towerId, i) => {
    plan.push({ padId: top[i], towerId });
    if (i >= 2) plan.push({ upgrade: top[i - 2], branch: branch(order[i - 2]) });
  });
  return plan;
}

/** Called by Match#tick before the tick resolves. */
export function botThink(match) {
  const s = match.s;
  const bot = s.bot;
  if (!bot || s.tick < bot.nextThink) return;
  bot.nextThink = s.tick + THINK_EVERY;
  const board = bot.side;
  const b = s.boards[board];
  if (!bot.plan) bot.plan = makePlan(match, bot);

  if (b.contract.offer) {
    if (rand(bot) < 0.8) match.acceptContract({ board, choice: rand(bot) < 0.5 ? 0 : 1 });
    else match.skipContract({ board });
  }

  // Sends first (only inside the open window, after the core defence exists).
  const view = match.sendWindowOpen();
  if (view && b.towers.length >= 3 && b.sendCooldown <= 0 && rand(bot) < 0.5) {
    const crawler = rand(bot) < 0.4;
    const send = crawler ? SENDS.crawler_send : SENDS.skitter_pack;
    if (b.credits >= send.cost) {
      const r = match.sendCreatures({ board, sendId: send.id });
      if (r.ok) bot.sends += 1;
    }
  }

  // Build in order; stop at the first unaffordable item.
  while (bot.step < bot.plan.length) {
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
