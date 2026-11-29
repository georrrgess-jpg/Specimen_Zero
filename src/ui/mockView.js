// Mock `match.view()` objects (shape = src/sim/README.md §3) for the dev gallery / screenshot tests.
// mockView(state) -> { view, ui }  where `ui` is the controller-owned UI selection state the HUD also reads.

import { Data } from './data.js';
import { routePoints, pointAt } from './minimap.js';

let uidc = 1;
function enemy(route, type, frac, extra = {}) {
  const p = pointAt(routePoints(route), frac);
  const c = Data.creatures[type] || { hp: 10 };
  return { uid: uidc++, type, origin: 'scheduled', x: p.x, y: p.y, prevX: p.x, prevY: p.y, angle: 0, dist: 0, frac, hp: c.hp, maxHp: c.hp, frozen: false, freezeLeft: 0, chilled: false, chillProgress: 0, thawImmune: 0, slow: 0, coreOpen: false, ...extra };
}

function board(route, { lives = 20, credits = 130, towers = [], enemies = [], contract = null, sendCooldown = 0, incoming = [] } = {}) {
  const pads = (route.pads || []).map((p) => ({ id: p.id, x: p.x, y: p.y, towerUid: towers.find((t) => t.padId === p.id)?.uid ?? null }));
  return {
    index: 0, lives, maxLives: 20, credits,
    towers: towers.map((t) => {
      const pad = route.pads.find((p) => p.id === t.padId);
      return { branch: null, targets: [], cooldown: 0, range: Data.towers[t.towerId]?.range ?? 4, x: pad.x, y: pad.y, ...t };
    }),
    pads, enemies, shells: [],
    contract: contract || { offer: null, active: null },
    sendCooldown, incoming,
    stats: { leaks: 0, livesLost: 20 - lives, kills: 0, frozenKills: 0, splitsPrevented: 0 },
  };
}

const T = (uid, towerId, padId, branch = null) => ({ uid, towerId, padId, branch });

export function mockView(state = 'combat') {
  const route = Data.routes.specimen_bay;
  uidc = 100;
  const base = {
    tick: 2400, time: 80, mode: 'solo', phase: 'combat', missionId: 'bay_2', routeId: 'specimen_bay',
    wave: { current: 3, total: 8, time: 12, nextGroupIn: 4 },
    outcome: null,
    nextWave: { wave: 4, groups: [{ type: 'skitter', count: 6 }, { type: 'splitjaw', count: 2 }, { type: 'skitter', count: 5 }] },
    phaseTimer: null,
  };
  const towers3 = [T(1, 'bolt', 'p1'), T(2, 'cryo', 'p2'), T(3, 'mortar', 'p4')];
  const ui = { selectedCard: null, pendingPad: null, selectedTower: null, toasts: [] };
  let view;
  switch (state) {
    case 'deploy':
      view = { ...base, phase: 'deploy', wave: { current: 0, total: 8, time: 0, nextGroupIn: null },
        nextWave: { wave: 1, groups: [{ type: 'skitter', count: 3 }, { type: 'skitter', count: 4 }, { type: 'skitter', count: 4 }] },
        boards: [board(route, { credits: 240 })] };
      break;
    case 'place':
      view = { ...base, phase: 'intermission', boards: [board(route, { credits: 240, towers: [T(2, 'cryo', 'p2')] })] };
      ui.selectedCard = 'bolt'; ui.pendingPad = 'p3';
      break;
    case 'denied':
      view = { ...base, boards: [board(route, { credits: 90, towers: towers3 })] };
      ui.deniedCard = 'mortar';
      break;
    case 'upgrade':
      view = { ...base, wave: { current: 4, total: 8, time: 10, nextGroupIn: 6 }, boards: [board(route, {
        credits: 130, towers: towers3,
        enemies: [enemy(route, 'hull_crawler', 0.12), enemy(route, 'splitjaw', 0.24), enemy(route, 'splitjaw', 0.34, { frozen: true, freezeLeft: 0.6 }), enemy(route, 'splitjaw_offspring', 0.62), enemy(route, 'hull_crawler', 0.8)],
      })] };
      ui.selectedTower = 2;
      break;
    case 'upgraded':
      view = { ...base, boards: [board(route, { credits: 40, towers: [T(1, 'bolt', 'p1'), T(2, 'cryo', 'p2', 'cryo.deep_freeze'), T(3, 'mortar', 'p4')] })] };
      ui.selectedTower = 2;
      break;
    case 'contracts': {
      const offer = { wave: 3, answered: false, choices: (Data.offers.bay_w3?.choices || [
        { id: 'bay_w3_a', kind: 'kill_frozen', creature: 'splitjaw', count: 2, text: 'Defeat 2 frozen Splitjaws' },
        { id: 'bay_w3_b', kind: 'kill_before_flag', creature: 'hull_crawler', count: 3, text: 'Defeat 3 Hull Crawlers before the flag' },
      ]) };
      view = { ...base, phase: 'intermission', wave: { current: 2, total: 8, time: 0, nextGroupIn: null },
        nextWave: { wave: 3, groups: [{ type: 'splitjaw', count: 2 }, { type: 'hull_crawler', count: 3 }, { type: 'splitjaw', count: 2 }, { type: 'skitter', count: 4 }] },
        boards: [board(route, { credits: 180, towers: towers3, contract: { offer, active: null } })] };
      break;
    }
    case 'contract-active':
      view = { ...base, boards: [board(route, { credits: 180, towers: towers3, enemies: [enemy(route, 'splitjaw', 0.3), enemy(route, 'hull_crawler', 0.1)],
        contract: { offer: null, active: { wave: 3, id: 'bay_w3_a', kind: 'kill_frozen', creature: 'splitjaw', count: 2, progress: 1, status: 'active', reward: 30 } } })] };
      break;
    case 'boss':
      view = { ...base, wave: { current: 8, total: 8, time: 30, nextGroupIn: null }, nextWave: null, boards: [board(route, {
        lives: 14, credits: 210, towers: [T(1, 'bolt', 'p1', 'bolt.piercing'), T(2, 'cryo', 'p2'), T(3, 'mortar', 'p4', 'mortar.heavy_shell'), T(4, 'bolt', 'p5')],
        enemies: [enemy(route, 'breach_titan', 0.36, { hp: 250, maxHp: 340, coreOpen: true }), enemy(route, 'hull_crawler', 0.1), enemy(route, 'hull_crawler', 0.16), enemy(route, 'splitjaw', 0.7), enemy(route, 'skitter', 0.55), enemy(route, 'skitter', 0.6)],
      })] };
      break;
    case 'duel': {
      const me = board(route, { credits: 160, towers: [T(1, 'bolt', 'p1'), T(2, 'cryo', 'p2'), T(3, 'mortar', 'p4')], sendCooldown: 0,
        incoming: [{ type: 'hull_crawler', count: 1, eta: 3 }],
        enemies: [enemy(route, 'hull_crawler', 0.05, { origin: 'send' }), enemy(route, 'splitjaw', 0.3, { frozen: true })] });
      const rival = { ...board(route, { credits: 120, towers: [T(11, 'cryo', 'p3'), T(12, 'bolt', 'p5')], sendCooldown: 3 }), index: 1,
        enemies: [enemy(route, 'skitter', 0.2), enemy(route, 'skitter', 0.25), enemy(route, 'splitjaw', 0.5)] };
      me.sendCooldown = 0;
      view = { ...base, mode: 'duel', wave: { current: 6, total: 8, time: 9, nextGroupIn: 7 }, boards: [me, rival] };
      ui.sendCooldownMax = 8;
      break;
    }
    case 'duel-cooldown': {
      const v = mockView('duel').view;
      v.boards[0].sendCooldown = 5.2; v.boards[0].credits = 40; v.boards[0].incoming = [];
      view = v;
      ui.sendCooldownMax = 8;
      break;
    }
    case 'testbay':
      view = { ...base, mode: 'testbay', phase: 'testbay', wave: { current: 0, total: 0, time: 0, nextGroupIn: null }, nextWave: null,
        boards: [board(route, { credits: 400, towers: [T(1, 'bolt', 'p1'), T(2, 'cryo', 'p2'), T(3, 'mortar', 'p4')], enemies: [enemy(route, 'splitjaw', 0.42)] })] };
      ui.presetId = 'frozen_splitjaws';
      break;
    case 'practice':
      view = { ...base, mode: 'practice', phase: 'deploy', wave: { current: 6, total: 8, time: 0, nextGroupIn: null },
        nextWave: { wave: 6, groups: [{ type: 'skitter', count: 5 }, { type: 'splitjaw', count: 3 }, { type: 'hull_crawler', count: 3 }, { type: 'skitter', count: 5 }] },
        boards: [board(route, { lives: 9, credits: 70, towers: towers3 })] };
      break;
    case 'combat':
    default:
      view = { ...base, boards: [board(route, {
        credits: 130, towers: towers3,
        enemies: [enemy(route, 'hull_crawler', 0.1), enemy(route, 'splitjaw', 0.36, { frozen: true, freezeLeft: 0.4 }), enemy(route, 'splitjaw_offspring', 0.7), enemy(route, 'splitjaw_offspring', 0.74)],
      })] };
      ui.toasts = [{ id: 1, text: 'Split prevented', kind: 'cyan' }];
      break;
  }
  return { view, ui };
}

/** Mock debrief/result for the debrief screen. kind: 'loss' | 'win' | 'duel-win' | 'duel-loss' | 'draw' */
export function mockDebrief(kind = 'loss') {
  const route = Data.routes.specimen_bay;
  const pts = routePoints(route);
  const leakAt = pointAt(pts, 0.6);
  if (kind === 'win') {
    return { mode: 'solo', missionId: 'bay_2', result: { won: true, outcome: { result: 'won' }, stars: [true, false, true], waveReached: 8, livesLeft: 14, species: ['breach_titan'] },
      debrief: { waveReached: 8, livesLeft: 14, costliest: null, leaks: [], lastPositions: [] } };
  }
  if (kind.startsWith('duel') || kind === 'draw') {
    const res = kind === 'draw' ? 'draw' : (kind === 'duel-win' ? 'won' : 'lost');
    return { mode: 'duel', missionId: 'bay_2', result: { won: res === 'won', outcome: { result: res, winner: res === 'won' ? 0 : res === 'lost' ? 1 : null }, waveReached: 7, livesLeft: res === 'lost' ? 0 : 6, species: [] },
      debrief: { waveReached: 7, livesLeft: 6, rivalLives: res === 'draw' ? 6 : (res === 'won' ? 0 : 4), costliest: { creature: 'hull_crawler', lives: 6 }, leaks: [], lastPositions: [] } };
  }
  return { mode: 'solo', missionId: 'bay_2', result: { won: false, outcome: { result: 'lost' }, stars: [false, false, false], waveReached: 6, livesLeft: 0, species: ['splitjaw_offspring'] },
    debrief: { waveReached: 6, livesLeft: 0, costliest: { creature: 'splitjaw_offspring', lives: 3 },
      leaks: [{ wave: 6, creature: 'splitjaw_offspring', lives: 1, tick: 100, x: leakAt.x, y: leakAt.y }],
      lastPositions: [{ type: 'splitjaw_offspring', ...pointAt(pts, 0.55), frac: 0.55 }, { type: 'splitjaw_offspring', ...pointAt(pts, 0.6), frac: 0.6 }] } };
}
