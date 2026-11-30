// Specimen Zero simulation core. Deterministic, DOM-free, fixed 1/30 s tick.
// All mutable state lives in the plain-JSON object `match.s` so snapshot/restore is a deep copy.
// See src/sim/README.md for the public contract (actions, view, events).

import { RULES } from '../content/rules.js';
import { TOWERS } from '../content/towers.js';
import { CREATURES } from '../content/creatures.js';
import { getRoute } from '../content/routes.js';
import { getWaveSet } from '../content/waves.js';
import { getMission } from '../content/missions.js';
import { getContractOffer } from '../content/contracts.js';
import { getSend } from '../content/sends.js';
import { FEATS } from '../content/mastery.js';
import { getPreset } from '../content/testbay.js';
import { routeLength, pointAt, fractionAt } from './route.js';
import { createBotState, botThink } from './bot.js';

export const TICK_RATE = RULES.tickRate;
export const DT = 1 / TICK_RATE;
const EPS = 1e-6;     // timer comparisons (float accumulation of DT)
const HP_EPS = 1e-9;  // death threshold — damage is never rounded
const MAX_TICKS_PER_STEP = 12;
const MAX_EVENTS = 20000;
const BUILD_PHASES = new Set(['deploy', 'combat', 'intermission', 'testbay']);
const FINAL_PHASES = new Set(['won', 'lost', 'draw']);
const REAL_MODES = new Set(['solo', 'duel']);

const clone = (o) => (typeof structuredClone === 'function' ? structuredClone(o) : JSON.parse(JSON.stringify(o)));

// ---------------------------------------------------------------- tower stats

const statsCache = new Map();
/** Tuning/tests only: call after mutating TOWERS data in-process. */
export function clearTowerStatsCache() { statsCache.clear(); }
export function towerStats(towerId, branch) {
  const key = towerId + '|' + (branch || '');
  let st = statsCache.get(key);
  if (!st) {
    const def = TOWERS[towerId];
    st = { ...def.attack, ...(branch ? def.branches[branch].attack : {}), range: def.range, kind: def.kind };
    statsCache.set(key, st);
  }
  return st;
}

function resolveBranch(def, branch) {
  if (!branch) return null;
  if (def.branches[branch]) return branch;
  const full = def.id + '.' + branch;
  return def.branches[full] ? full : null;
}

// ---------------------------------------------------------------- state init

function newBoard(index, lives, credits) {
  return {
    index,
    lives,
    maxLives: lives,
    credits,
    towers: [],
    enemies: [],
    shells: [],
    pending: [],   // { at, type, origin, wave, group, idx, count, from? } sorted by `at`
    splits: [],    // queued offspring { into, count, dist, parent, wave }
    contract: { offer: null, active: null, answeredWave: 0, history: [] },
    sendCooldown: 0,
    speciesSeen: {},
    feats: {},
    ledger: [],    // leaks { wave, creature, lives, tick, x, y, uid }
    stats: { kills: {}, frozenKills: {}, leaks: 0, livesLost: 0, splitsPrevented: 0, contractsCompleted: 0, spent: 0, earned: 0, built: {} },
  };
}

/**
 * Mission difficulty knobs (data in missions.js `threat`, overridden by `duel` in duel mode, then by opts):
 *   hpScale    × every creature's HP
 *   hpRamp     [w1, w2, …] extra × per wave (waves past the end reuse the last entry)
 *   creatureHp { [creatureId]: × }   e.g. tougher Splitjaw offspring
 *   spacing    { [creatureId]: s }   pack spacing override per creature (default RULES.packSpacing)
 *   groupOffsets [s, …]              group opening times (default RULES.groupOffsets)
 *   sendHpScale  × HP of creatures sent by a rival (duel; same for both sides)
 * Stored in state so snapshots/practice replay the exact numbers.
 */
function resolveThreat(mission, mode, opts) {
  const t = { ...((mission && mission.threat) || {}), ...((mode === 'duel' && mission && mission.duel) || {}) };
  return {
    hpScale: opts.hpScale ?? t.hpScale ?? 1,
    hpRamp: opts.hpRamp ?? t.hpRamp ?? null,
    creatureHp: opts.creatureHp ?? t.creatureHp ?? null,
    spacing: opts.spacing ?? t.spacing ?? null,
    groupOffsets: opts.groupOffsets ?? t.groupOffsets ?? null,
    sendHpScale: opts.sendHpScale ?? t.sendHpScale ?? 1,
  };
}

function initState(opts = {}) {
  const mode = opts.mode || 'solo';
  const mission = opts.missionId ? getMission(opts.missionId) : null;
  if (opts.missionId && !mission) throw new Error(`unknown mission ${opts.missionId}`);
  const routeId = mission ? mission.route : opts.routeId;
  if (!getRoute(routeId)) throw new Error(`unknown route ${routeId}`);
  const waveSetId = mission ? mission.waveSet : opts.waveSetId || null;
  const waves = waveSetId ? getWaveSet(waveSetId) : null;
  const lives = opts.lives ?? (mission && mission.startLives) ?? RULES.startLives;
  const credits = opts.budget ?? RULES.startCredits;
  const nBoards = mode === 'duel' ? 2 : 1;
  const seed = opts.seed ?? 1;
  const botSide = mode === 'duel' ? (opts.botSide === undefined ? 1 : opts.botSide) : null;
  const boards = [];
  for (let i = 0; i < nBoards; i++) boards.push(newBoard(i, lives, credits));
  return {
    v: 1,
    matchId: opts.matchId || defaultMatchId(),
    mode,
    missionId: mission ? mission.id : null,
    routeId,
    waveSetId,
    totalWaves: waves ? waves.length : 0,
    presetId: opts.presetId || null,
    ...resolveThreat(mission, mode, opts),
    seed,
    botSide,
    bot: botSide === null || botSide === undefined ? null : createBotState(seed * 7919 + 17, botSide, (mode === 'duel' && mission && mission.duel && mission.duel.bot) || opts.botProfile || 'standard'),
    // creation options (minus matchId), so rematch() starts a fresh run with the same settings
    opts: { missionId: opts.missionId, mode, routeId: opts.routeId, waveSetId: opts.waveSetId, lives: opts.lives,
      budget: opts.budget, hpScale: opts.hpScale, hpRamp: opts.hpRamp, creatureHp: opts.creatureHp, spacing: opts.spacing, groupOffsets: opts.groupOffsets, seed, botSide },
    tick: 0,
    waveTick: 0,
    wave: 0,
    phase: mode === 'testbay' ? 'testbay' : 'deploy',
    phaseTimer: mode === 'duel' ? RULES.duelDeploySeconds : null,
    nextEnemyUid: 1,
    nextTowerUid: 1,
    nextShellId: 1,
    outcome: null,
    lastPositions: null,
    actionLog: [],
    boards,
  };
}

function defaultMatchId() {
  // Metadata only (idempotent saving); never read by the rules.
  return 'm-' + Date.now().toString(36) + '-' + Math.floor(Math.random() * 1e9).toString(36);
}

// ---------------------------------------------------------------- Match

export class Match {
  constructor(state) {
    this.s = state;
    this.events = [];
    this.acc = 0;
    this.waveStartSnapshot = null; // captured at each startWave() in real modes
    this.baseSnapshot = null;      // testbay/practice reset target
    this._route = getRoute(state.routeId);
    this._L = routeLength(this._route);
  }

  // ------------------------------------------------ public helpers
  get state() { return this.s; }
  get route() { return this._route; }
  get routeLength() { return this._L; }
  get phase() { return this.s.phase; }

  static restore(snap) {
    const m = new Match(clone(snap));
    return m;
  }

  snapshot() {
    return clone(this.s);
  }

  drainEvents() {
    const e = this.events;
    this.events = [];
    return e;
  }

  emit(type, board, data) {
    const ev = { type, tick: this.s.tick };
    if (board !== null && board !== undefined) ev.board = board;
    if (data) Object.assign(ev, data);
    this.events.push(ev);
    if (this.events.length > MAX_EVENTS) this.events.splice(0, this.events.length - MAX_EVENTS);
  }

  isReal() { return REAL_MODES.has(this.s.mode); }

  /** Advance by real time; runs whole ticks only. Returns number of ticks run. */
  step(dtSeconds, speed = 1) {
    this.acc += Math.max(0, dtSeconds) * speed;
    let n = 0;
    while (this.acc >= DT - 1e-9 && n < MAX_TICKS_PER_STEP) {
      this.tick();
      this.acc -= DT;
      n++;
    }
    if (n === MAX_TICKS_PER_STEP && this.acc > DT) this.acc = 0; // avoid spiral of death
    return n;
  }

  _log(name, args) {
    const entry = { tick: this.s.tick, name, args: clone(args || {}) };
    if (this._botActing) entry.bot = true; // replays skip these: the bot re-decides deterministically
    this.s.actionLog.push(entry);
  }

  /** True while the shared send window is open (duel, combat, wave ≥ 3, first 24 s). */
  sendWindowOpen() {
    const s = this.s;
    return s.mode === 'duel' && s.phase === 'combat' && s.wave >= RULES.sendFromWave && s.waveTick * DT < RULES.sendWindowSeconds - EPS;
  }

  /** Fresh run with the same settings (new matchId unless given). */
  rematch(matchId) {
    return createMatch({ ...this.s.opts, matchId });
  }

  _board(i) {
    const b = this.s.boards[i ?? 0];
    return b || null;
  }

  // ------------------------------------------------ actions

  placeTower({ board = 0, padId, towerId } = {}) {
    const s = this.s;
    const b = this._board(board);
    if (!b) return { ok: false, reason: 'bad_board' };
    if (!BUILD_PHASES.has(s.phase)) return { ok: false, reason: 'wrong_phase' };
    const def = TOWERS[towerId];
    if (!def) return { ok: false, reason: 'unknown_tower' };
    const pad = this._route.pads.find((p) => p.id === padId);
    if (!pad) return { ok: false, reason: 'unknown_pad' };
    if (b.towers.some((t) => t.padId === padId)) return { ok: false, reason: 'pad_occupied' };
    if (b.credits < def.cost) return { ok: false, reason: 'insufficient_funds', cost: def.cost, credits: b.credits };
    const tower = {
      uid: 'T' + s.nextTowerUid++,
      towerId,
      padId,
      x: pad.x,
      y: pad.y,
      branch: null,
      cd: 0,
      targets: [],
      spent: def.cost,
    };
    b.credits -= def.cost;
    b.stats.spent += def.cost;
    b.towers.push(tower);
    b.stats.built[towerId] = (b.stats.built[towerId] || 0) + 1;
    this._log('placeTower', { board, padId, towerId });
    this.emit('towerPlaced', board, { uid: tower.uid, towerId, padId, x: pad.x, y: pad.y, cost: def.cost, credits: b.credits });
    return { ok: true, tower: { uid: tower.uid, towerId, padId }, credits: b.credits };
  }

  upgradeTower({ board = 0, towerUid, branch } = {}) {
    const s = this.s;
    const b = this._board(board);
    if (!b) return { ok: false, reason: 'bad_board' };
    if (!BUILD_PHASES.has(s.phase)) return { ok: false, reason: 'wrong_phase' };
    const t = b.towers.find((x) => x.uid === towerUid);
    if (!t) return { ok: false, reason: 'unknown_tower' };
    const def = TOWERS[t.towerId];
    const br = resolveBranch(def, branch);
    if (!br) return { ok: false, reason: 'unknown_branch' };
    if (t.branch) return { ok: false, reason: 'already_upgraded' };
    if (b.credits < def.upgradeCost) return { ok: false, reason: 'insufficient_funds', cost: def.upgradeCost, credits: b.credits };
    b.credits -= def.upgradeCost;
    b.stats.spent += def.upgradeCost;
    t.branch = br;
    t.spent += def.upgradeCost;
    this._log('upgradeTower', { board, towerUid, branch: br });
    this.emit('towerUpgraded', board, { uid: t.uid, towerId: t.towerId, branch: br, cost: def.upgradeCost, credits: b.credits });
    return { ok: true, tower: { uid: t.uid, towerId: t.towerId, branch: br }, credits: b.credits };
  }

  startWave() {
    const s = this.s;
    if (s.mode === 'duel') return { ok: false, reason: 'wrong_mode' }; // duel waves start on timers
    if (s.phase !== 'deploy' && s.phase !== 'intermission') return { ok: false, reason: 'wrong_phase' };
    if (s.wave >= s.totalWaves) return { ok: false, reason: 'no_more_waves' };
    this._log('startWave', {});
    this._startWave();
    return { ok: true, wave: s.wave };
  }

  acceptContract({ board = 0, choice } = {}) {
    const b = this._board(board);
    if (!b) return { ok: false, reason: 'bad_board' };
    const c = b.contract;
    if (!c.offer) return { ok: false, reason: c.answeredWave === this.s.wave + 1 && this.s.phase === 'intermission' ? 'already_answered' : 'no_offer' };
    if (this.s.phase !== 'intermission' && this.s.phase !== 'deploy') return { ok: false, reason: 'wrong_phase' };
    const idx = choice === 'A' || choice === 'a' ? 0 : choice === 'B' || choice === 'b' ? 1 : choice;
    const ch = c.offer.choices[idx];
    if (!ch) return { ok: false, reason: 'bad_choice' };
    c.active = { wave: c.offer.wave, id: ch.id, kind: ch.kind, creature: ch.creature, count: ch.count, text: ch.text, progress: 0, status: 'pending', reward: RULES.contractBonus };
    c.answeredWave = c.offer.wave;
    c.offer = null;
    this._log('acceptContract', { board, choice: idx });
    this.emit('contractAccepted', board, { wave: c.active.wave, id: ch.id });
    return { ok: true, contract: { ...c.active } };
  }

  skipContract({ board = 0 } = {}) {
    const b = this._board(board);
    if (!b) return { ok: false, reason: 'bad_board' };
    const c = b.contract;
    if (!c.offer) return { ok: false, reason: c.answeredWave === this.s.wave + 1 && this.s.phase === 'intermission' ? 'already_answered' : 'no_offer' };
    const wave = c.offer.wave;
    c.answeredWave = wave;
    c.offer = null;
    this._log('skipContract', { board });
    this.emit('contractSkipped', board, { wave });
    return { ok: true };
  }

  sendCreatures({ board = 0, sendId } = {}) {
    const s = this.s;
    if (s.mode !== 'duel') return { ok: false, reason: 'wrong_mode' };
    const b = this._board(board);
    if (!b) return { ok: false, reason: 'bad_board' };
    const send = getSend(sendId);
    if (!send) return { ok: false, reason: 'unknown_send' };
    if (s.phase !== 'combat') return { ok: false, reason: 'wrong_phase' };
    const time = s.waveTick * DT;
    if (!this.sendWindowOpen()) return { ok: false, reason: 'window_closed' };
    if (b.sendCooldown > EPS) return { ok: false, reason: 'cooldown', remaining: b.sendCooldown };
    if (b.credits < send.cost) return { ok: false, reason: 'insufficient_funds', cost: send.cost, credits: b.credits };
    const recv = s.boards[1 - board];
    b.credits -= send.cost;
    b.stats.spent += send.cost;
    b.sendCooldown = RULES.sendCooldown;
    const first = time + RULES.sendWarning;
    for (let k = 0; k < send.count; k++) {
      recv.pending.push({ at: first + k * RULES.packSpacing, type: send.creature, origin: 'send', wave: s.wave, group: -1, idx: k, count: send.count, from: board, sendId });
    }
    recv.pending.sort((a, c) => a.at - c.at); // stable
    this._log('sendCreatures', { board, sendId });
    this.emit('sendAccepted', board, { sendId, creature: send.creature, count: send.count, to: recv.index, credits: b.credits });
    this.emit('sendIncoming', recv.index, { sendId, creature: send.creature, count: send.count, from: board, eta: RULES.sendWarning });
    return { ok: true, credits: b.credits, eta: RULES.sendWarning };
  }

  /** Test Bay only: queue a pack at the entry (normal pack spacing). */
  spawnPack({ board = 0, type, count = 1 } = {}) {
    const s = this.s;
    if (s.mode !== 'testbay') return { ok: false, reason: 'wrong_mode' };
    if (!CREATURES[type]) return { ok: false, reason: 'unknown_creature' };
    const b = this._board(board);
    const time = s.waveTick * DT;
    const start = Math.max(time, b.pending.length ? b.pending[b.pending.length - 1].at + RULES.packSpacing : 0);
    for (let k = 0; k < count; k++) {
      b.pending.push({ at: start + k * RULES.packSpacing, type, origin: 'spawned', wave: 0, group: 0, idx: k, count });
    }
    this._log('spawnPack', { board, type, count });
    return { ok: true };
  }

  /**
   * Tests/dev tool: place one enemy directly on the route. Allowed in any running phase.
   * opts: { board, type, dist, origin='spawned', wave=current, hp, frozen, thawImmune }
   */
  debugSpawn({ board = 0, type, dist = 0, origin = 'spawned', wave, hp, frozen, thawImmune } = {}) {
    if (!CREATURES[type]) return { ok: false, reason: 'unknown_creature' };
    const b = this._board(board);
    if (!b) return { ok: false, reason: 'bad_board' };
    const e = this._spawnEnemy(b, type, origin, Math.min(this._L, Math.max(0, dist)), wave ?? this.s.wave, null);
    if (hp !== undefined) { e.hp = hp; e.maxHp = Math.max(e.maxHp, hp); }
    if (frozen) { e.frozen = frozen; e.freezeDur = frozen; }
    if (thawImmune) e.thawImmune = thawImmune;
    this._log('debugSpawn', { board, type, dist, origin, wave, hp, frozen, thawImmune });
    return { ok: true, uid: e.uid };
  }

  /** Test Bay: spawn the preset's packs. */
  spawnPreset() {
    const p = getPreset(this.s.presetId);
    if (!p || this.s.mode !== 'testbay') return { ok: false, reason: 'wrong_mode' };
    for (const k of p.packs) this.spawnPack({ type: k.type, count: k.count });
    return { ok: true };
  }

  /** Test Bay / Practice: restore the starting snapshot. */
  resetTestBay() {
    if (this.s.mode !== 'testbay' && this.s.mode !== 'practice') return { ok: false, reason: 'wrong_mode' };
    if (!this.baseSnapshot) return { ok: false, reason: 'no_snapshot' };
    this.s = clone(this.baseSnapshot);
    this.events = [];
    this.acc = 0;
    this.emit('phase', null, { phase: this.s.phase, reset: true });
    return { ok: true };
  }

  /** Failed-wave practice built from the last waveStartSnapshot. Never affects saves. */
  createPractice() {
    if (!this.waveStartSnapshot) return null;
    const st = clone(this.waveStartSnapshot);
    st.mode = 'practice';
    st.matchId = this.s.matchId + ':practice';
    st.outcome = null;
    st.actionLog = [];
    for (const b of st.boards) {
      b.contract = { offer: null, active: null, answeredWave: st.wave + 1, history: [] };
    }
    const p = new Match(st);
    p.baseSnapshot = clone(st);
    return p;
  }

  // ------------------------------------------------ wave lifecycle

  _startWave() {
    const s = this.s;
    if (this.isReal()) this.waveStartSnapshot = this.snapshot();
    // Unanswered offers expire; accepted contracts lock for this wave.
    for (const b of s.boards) {
      const c = b.contract;
      if (c.offer) {
        this.emit('contractSkipped', b.index, { wave: c.offer.wave, expired: true });
        c.answeredWave = c.offer.wave;
        c.offer = null;
      }
      if (c.active && c.active.status === 'pending') c.active.status = 'active';
    }
    s.wave += 1;
    s.waveTick = 0;
    s.phase = 'combat';
    s.phaseTimer = null;
    const wave = getWaveSet(s.waveSetId)[s.wave - 1];
    for (const b of s.boards) {
      b.pending = [];
      wave.groups.forEach((g, gi) => {
        const off = (s.groupOffsets || RULES.groupOffsets)[gi];
        const gap = g.spacing ?? (s.spacing && s.spacing[g.type]) ?? RULES.packSpacing;
        for (let k = 0; k < g.count; k++) {
          b.pending.push({ at: off + k * gap, type: g.type, origin: 'scheduled', wave: s.wave, group: gi, idx: k, count: g.count });
        }
      });
      b.pending.sort((a, c) => a.at - c.at);
    }
    this.emit('waveStarted', null, { wave: s.wave, total: s.totalWaves });
    this.emit('phase', null, { phase: 'combat' });
  }

  _settleWave() {
    const s = this.s;
    const isLast = s.wave >= s.totalWaves;
    for (const b of s.boards) {
      let paid = 0;
      const c = b.contract.active;
      if (c && c.wave === s.wave) {
        if (c.status === 'completed') {
          paid = c.reward;
          b.stats.contractsCompleted += 1;
        } else {
          c.status = 'failed';
          this.emit('contractFailed', b.index, { id: c.id, reason: 'incomplete' });
        }
        b.contract.history.push({ ...c, paid });
        b.contract.active = null;
      }
      const income = isLast || s.mode === 'practice' ? 0 : RULES.waveIncome;
      if (s.mode === 'practice') paid = 0;
      b.credits += income + paid;
      b.stats.earned += income + paid;
      b.shells = [];
      b.bolts = [];
      for (const t of b.towers) t.targets = [];
      this.emit('waveSettled', b.index, { wave: s.wave, income, contractPaid: paid, credits: b.credits });
    }
    if (s.mode === 'practice') {
      this._finish({ result: 'won', winner: 0, reason: 'practice_cleared', practice: true });
      return;
    }
    if (isLast) {
      if (s.mode === 'duel') {
        const [a, b] = s.boards;
        if (a.lives === b.lives) this._finish({ result: 'draw', winner: null, reason: 'equal_lives' });
        else this._finish({ result: 'won', winner: a.lives > b.lives ? 0 : 1, reason: 'lives' });
      } else {
        this._finish({ result: 'won', winner: 0, reason: 'survived' });
      }
      return;
    }
    s.phase = 'intermission';
    s.phaseTimer = s.mode === 'duel' ? RULES.duelIntermissionSeconds : null;
    this.emit('phase', null, { phase: 'intermission' });
    const mission = getMission(s.missionId);
    const offerId = mission && mission.contracts && mission.contracts[s.wave + 1];
    const offer = offerId && getContractOffer(offerId);
    if (offer) {
      for (const b of s.boards) {
        b.contract.offer = { wave: s.wave + 1, id: offer.id, choices: offer.choices.map((ch) => ({ ...ch, reward: RULES.contractBonus })) };
        this.emit('contractOffered', b.index, { wave: s.wave + 1, id: offer.id, choices: b.contract.offer.choices });
      }
    }
  }

  _finish(outcome) {
    const s = this.s;
    s.outcome = { ...outcome, tick: s.tick };
    s.phase = outcome.result === 'draw' ? 'draw' : (s.mode === 'duel' ? (outcome.winner === 0 ? 'won' : 'lost') : outcome.result);
    s.phaseTimer = null;
    this.emit('outcome', null, { ...s.outcome });
    this.emit('phase', null, { phase: s.phase });
  }

  // ------------------------------------------------ tick

  tick() {
    const s = this.s;
    if (FINAL_PHASES.has(s.phase)) return;
    if (s.bot) {
      this._botActing = true;
      try { botThink(this); } finally { this._botActing = false; }
    }
    s.tick += 1;
    for (const b of s.boards) if (b.sendCooldown > 0) b.sendCooldown = b.sendCooldown - DT <= EPS ? 0 : b.sendCooldown - DT;

    if (s.phase === 'deploy' || s.phase === 'intermission') {
      if (s.phaseTimer !== null) {
        s.phaseTimer -= DT;
        if (s.phaseTimer <= EPS) this._startWave();
      }
      return;
    }
    if (s.phase !== 'combat' && s.phase !== 'testbay') return;

    s.waveTick += 1;
    for (const b of s.boards) this._tickBoard(b);

    if (s.phase === 'testbay') return;

    // Outcome check across all boards together (after every board resolved this tick).
    const dead = s.boards.filter((b) => b.lives <= 0);
    if (dead.length) {
      s.lastPositions = s.boards.map((b) => b.enemies.map((e) => ({ uid: e.uid, type: e.type, x: e.x, y: e.y, frac: fractionAt(this._route, e.dist) })));
      for (const b of s.boards) {
        const c = b.contract.active;
        if (c && (c.status === 'active' || c.status === 'completed')) {
          c.status = 'failed';
          this.emit('contractFailed', b.index, { id: c.id, reason: 'base_lost' });
          b.contract.history.push({ ...c, paid: 0 });
          b.contract.active = null;
        }
      }
      if (s.mode === 'duel') {
        if (dead.length === s.boards.length) this._finish({ result: 'draw', winner: null, reason: 'both_zero' });
        else this._finish({ result: 'won', winner: dead[0].index === 0 ? 1 : 0, reason: 'base_zero' });
      } else {
        this._finish({ result: 'lost', winner: null, reason: 'base_zero', practice: s.mode === 'practice' || undefined });
      }
      return;
    }
    if (s.boards.every((b) => b.pending.length === 0 && b.splits.length === 0 && b.enemies.length === 0)) {
      this._settleWave();
    }
  }

  _spawnEnemy(b, type, origin, dist, wave, extra) {
    const s = this.s;
    const def = CREATURES[type];
    const p = pointAt(this._route, dist);
    const e = {
      uid: s.nextEnemyUid++,
      type,
      origin,
      wave,
      dist,
      x: p.x, y: p.y, prevX: p.x, prevY: p.y, angle: p.angle,
      hp: def.hp * this._hpMult(type, wave) * (origin === 'send' ? (s.sendHpScale ?? 1) : 1),
      maxHp: def.hp * this._hpMult(type, wave) * (origin === 'send' ? (s.sendHpScale ?? 1) : 1),
      alive: true,
      frozen: 0,
      freezeDur: 0,
      thawImmune: 0,
      chilled: false,
      chillSlow: 0,
      chillProgress: 0,
      quake: 0,
      quakeSlow: 0,
      slow: 0,
      coreOpen: false,
      ...extra,
    };
    if (def.routePhases === 'core') e.coreOpen = this._inCore(dist);
    b.enemies.push(e);
    if (this.isReal() && !b.speciesSeen[type]) {
      b.speciesSeen[type] = true;
      this.emit('speciesSeen', b.index, { creature: type });
    }
    this.emit('enemySpawned', b.index, { uid: e.uid, creature: type, origin, x: e.x, y: e.y });
    return e;
  }

  _hpMult(type, wave) {
    const s = this.s;
    const ramp = s.hpRamp && wave >= 1 ? (s.hpRamp[Math.min(wave, s.hpRamp.length) - 1] ?? 1) : 1;
    const per = (s.creatureHp && s.creatureHp[type]) ?? 1;
    return (s.hpScale ?? 1) * ramp * per;
  }

  _inCore(dist) {
    const f = fractionAt(this._route, dist);
    for (const [a, z] of this._route.coreSections || []) if (f >= a && f <= z) return true;
    return false;
  }

  _pickTargets(b, x, y, range, n, filter) {
    const r2 = (range + EPS) * (range + EPS);
    const list = [];
    for (const e of b.enemies) {
      if (!e.alive) continue;
      const dx = e.x - x, dy = e.y - y;
      if (dx * dx + dy * dy > r2) continue;
      if (filter && !filter(e)) continue;
      list.push(e);
    }
    list.sort((a, c) => (c.dist - a.dist) || (a.uid - c.uid));
    return n >= list.length ? list : list.slice(0, n);
  }

  _tickBoard(b) {
    const s = this.s;
    const route = this._route;
    const L = this._L;
    const time = (s.waveTick - 1) * DT; // wave clock at the start of this tick (first tick = 0 s)

    // 1. Spawns: queued splits (from last tick) then due entries.
    if (b.splits.length) {
      const splits = b.splits;
      b.splits = [];
      for (const sp of splits) {
        const kids = [];
        for (let k = 0; k < sp.count; k++) kids.push(this._spawnEnemy(b, sp.into, 'split', sp.dist, sp.wave, { parent: sp.parent }).uid);
        const p = pointAt(route, sp.dist);
        this.emit('split', b.index, { parentUid: sp.parent, creature: sp.into, children: kids, x: p.x, y: p.y });
      }
    }
    while (b.pending.length && b.pending[0].at <= time + EPS) {
      const en = b.pending.shift();
      if (en.idx === 0 && en.origin === 'scheduled') this.emit('groupSpawned', b.index, { wave: en.wave, group: en.group, creature: en.type, count: en.count });
      this._spawnEnemy(b, en.type, en.origin, 0, en.wave, en.from !== undefined ? { from: en.from } : null);
    }

    // 2. Statuses.
    for (const e of b.enemies) {
      e.prevX = e.x; e.prevY = e.y;
      if (e.frozen > 0) {
        e.frozen -= DT;
        if (e.frozen <= EPS) {
          e.frozen = 0;
          e.thawImmune = RULES.thawImmunity;
          this.emit('thawed', b.index, { uid: e.uid });
        }
      } else if (e.thawImmune > 0) {
        e.thawImmune -= DT;
        if (e.thawImmune <= EPS) e.thawImmune = 0;
      }
      if (e.quake > 0) {
        e.quake -= DT;
        if (e.quake <= EPS) { e.quake = 0; e.quakeSlow = 0; }
      }
    }
    // Cryo contact this tick (positions from end of last tick).
    let contacts = null;
    for (const t of b.towers) {
      const st = towerStats(t.towerId, t.branch);
      if (st.kind !== 'cryo') continue;
      const targets = this._pickTargets(b, t.x, t.y, st.range, st.maxTargets, (e) => e.frozen <= 0);
      t.targets = targets.map((e) => e.uid);
      for (const e of targets) {
        contacts = contacts || new Map();
        const c = contacts.get(e.uid);
        if (!c) contacts.set(e.uid, { dur: st.freezeDuration, after: st.freezeAfter, slow: st.slow, tower: t.uid });
        else { c.dur = Math.max(c.dur, st.freezeDuration); c.after = Math.min(c.after, st.freezeAfter); c.slow = Math.max(c.slow, st.slow); }
      }
    }
    for (const e of b.enemies) {
      const def = CREATURES[e.type];
      const c = contacts && contacts.get(e.uid);
      if (c) {
        if (!e.chilled) this.emit('chillStart', b.index, { uid: e.uid, towerUid: c.tower });
        e.chilled = true;
        e.chillSlow = c.slow * def.chillMultiplier;
        if (!def.freezeImmune && e.thawImmune <= 0) {
          e.chillProgress += DT; // multiple jets: same rate as one
          if (e.chillProgress >= c.after - EPS) {
            e.frozen = c.dur;
            e.freezeDur = c.dur;
            e.chillProgress = 0;
            e.chilled = false;
            e.chillSlow = 0;
            this.emit('frozen', b.index, { uid: e.uid, creature: e.type, duration: c.dur, x: e.x, y: e.y });
          }
        } else {
          e.chillProgress = 0;
        }
      } else if (e.chilled || e.chillProgress > 0) {
        e.chilled = false; // contact lost → unfinished progress resets
        e.chillSlow = 0;
        e.chillProgress = 0;
      }
      e.slow = e.frozen > 0 ? 1 : Math.max(e.chillSlow, e.quakeSlow);
    }

    // 3. Movement (+ route phases).
    for (const e of b.enemies) {
      const def = CREATURES[e.type];
      if (e.frozen <= 0) {
        e.dist = Math.min(L, e.dist + def.speed * (1 - e.slow) * DT);
        const p = pointAt(route, e.dist);
        e.x = p.x; e.y = p.y; e.angle = p.angle;
      }
      if (def.routePhases === 'core') {
        const open = this._inCore(e.dist);
        if (open !== e.coreOpen) {
          e.coreOpen = open;
          this.emit(open ? 'coreOpened' : 'coreClosed', b.index, { uid: e.uid, x: e.x, y: e.y });
        }
      }
    }

    // 4. Damage resolution at resulting positions: shells land, then towers fire (placement order).
    if (b.shells.length) {
      const keep = [];
      for (const sh of b.shells) {
        sh.left -= DT;
        if (sh.left > EPS) { keep.push(sh); continue; }
        const r2 = (sh.radius + EPS) * (sh.radius + EPS);
        const victims = b.enemies.filter((e) => e.alive && (e.x - sh.x) ** 2 + (e.y - sh.y) ** 2 <= r2);
        let kills = 0;
        for (const e of victims) {
          this._damage(b, e, sh.damage, 0, 'mortar', sh.tower);
          if (!e.alive && !e.leaked) kills++;
          if (e.alive && sh.quakeSlow > 0) {
            e.quake = Math.max(e.quake, sh.quakeDuration);
            e.quakeSlow = Math.max(e.quakeSlow, sh.quakeSlow);
          }
        }
        this.emit('mortarImpact', b.index, { shellId: sh.id, x: sh.x, y: sh.y, radius: sh.radius, hits: victims.length, kills, quake: sh.quakeSlow > 0 });
        this._feat(b, 'mortarImpact', { kills });
      }
      b.shells = keep;
    }
    if (b.bolts && b.bolts.length) {
      const keep = [];
      for (const bo of b.bolts) {
        bo.left -= DT;
        if (bo.left > EPS) { keep.push(bo); continue; }
        const e = b.enemies.find((x) => x.uid === bo.target);
        if (e && e.alive) this._damage(b, e, bo.damage, bo.pierce, 'bolt', bo.tower);
      }
      b.bolts = keep;
    }
    for (const t of b.towers) {
      const st = towerStats(t.towerId, t.branch);
      if (st.kind === 'cryo') continue;
      t.cd -= DT;
      if (t.cd > EPS) continue;
      const target = this._pickTargets(b, t.x, t.y, st.range, 1)[0];
      if (!target) { t.cd = 0; t.targets = []; continue; }
      t.targets = [target.uid];
      t.cd += st.interval;
      if (st.kind === 'bolt') {
        this.emit('shotFired', b.index, { towerUid: t.uid, towerId: t.towerId, target: target.uid, fromX: t.x, fromY: t.y, toX: target.x, toY: target.y, kind: 'bolt', travel: st.travel || 0 });
        if (st.travel > 0) {
          // In flight: lands on that target after `travel` s (towers don't track pending damage → overkill is possible).
          (b.bolts || (b.bolts = [])).push({ target: target.uid, left: st.travel, damage: st.damage, pierce: st.pierce, tower: t.uid });
        } else {
          this._damage(b, target, st.damage, st.pierce, 'bolt', t.uid);
        }
      } else if (st.kind === 'mortar') {
        const sh = {
          id: s.nextShellId++, tower: t.uid, fromX: t.x, fromY: t.y, x: target.x, y: target.y,
          left: st.travel, travel: st.travel, damage: st.damage, radius: st.radius,
          quakeSlow: st.quakeSlow, quakeDuration: st.quakeDuration,
        };
        b.shells.push(sh);
        this.emit('mortarLaunched', b.index, { towerUid: t.uid, shellId: sh.id, fromX: t.x, fromY: t.y, x: sh.x, y: sh.y, travel: st.travel });
      }
    }

    // 5. Leaks (after lethal hits).
    for (const e of b.enemies) {
      if (!e.alive || e.dist < L - EPS) continue;
      const def = CREATURES[e.type];
      e.alive = false;
      e.leaked = true;
      const cost = def.lives;
      b.lives = Math.max(0, b.lives - cost); // Test Bay: lives shown but never end the run
      b.stats.leaks += 1;
      b.stats.livesLost += cost;
      b.ledger.push({ wave: s.wave, creature: e.type, lives: cost, tick: s.tick, x: e.x, y: e.y, uid: e.uid, origin: e.origin });
      this.emit('leak', b.index, { uid: e.uid, creature: e.type, lives: cost, livesLeft: b.lives });
    }

    // 6. Cleanup.
    if (b.enemies.some((e) => !e.alive)) b.enemies = b.enemies.filter((e) => e.alive);
  }

  _damage(b, e, base, pierce, source, towerUid) {
    if (!e.alive) return;
    const def = CREATURES[e.type];
    let mult = 1 - def.armor * (1 - pierce);
    if (def.routePhases === 'core' && !e.coreOpen) mult *= def.coreClosedDamage;
    if (e.frozen > 0) mult *= RULES.frozenDamageTaken ?? 1; // shatter: "freeze, then finish"
    const amount = base * mult;
    e.hp -= amount;
    this.emit('hit', b.index, { uid: e.uid, creature: e.type, amount, hp: Math.max(0, e.hp), source, coreOpen: def.routePhases === 'core' ? e.coreOpen : undefined });
    if (e.hp <= HP_EPS) this._kill(b, e, towerUid);
  }

  _kill(b, e, towerUid) {
    const def = CREATURES[e.type];
    e.alive = false;
    e.hp = 0;
    const frozen = e.frozen > 0;
    const split = def.splitOnDeath;
    const splitSuppressed = !!split && frozen;
    if (split && !frozen) b.splits.push({ into: split.into, count: split.count, dist: e.dist, parent: e.uid, wave: e.wave });
    b.stats.kills[e.type] = (b.stats.kills[e.type] || 0) + 1;
    if (frozen) b.stats.frozenKills[e.type] = (b.stats.frozenKills[e.type] || 0) + 1;
    if (splitSuppressed) b.stats.splitsPrevented += 1;
    this.emit('enemyDied', b.index, { uid: e.uid, creature: e.type, origin: e.origin, x: e.x, y: e.y, frozen, splitSuppressed, killer: towerUid });

    // Contract progress: scheduled creatures of the contract's wave only.
    const c = b.contract.active;
    if (c && c.status === 'active' && e.origin === 'scheduled' && e.wave === c.wave && e.type === c.creature) {
      const ok = c.kind === 'kill_frozen' ? frozen : c.kind === 'kill_before_flag' ? e.dist < this._route.flagAt * this._L : false;
      if (ok) {
        c.progress += 1;
        this.emit('contractProgress', b.index, { id: c.id, progress: c.progress, count: c.count });
        if (c.progress >= c.count) {
          c.status = 'completed';
          this.emit('contractCompleted', b.index, { id: c.id, reward: c.reward });
        }
      }
    }
    const killer = towerUid ? b.towers.find((t) => t.uid === towerUid) : null;
    this._feat(b, 'enemyDied', { creature: e.type, frozen, killerTower: killer ? killer.towerId : null });
  }

  /** Mastery feats (real matches only). `when` fields are matched against the event facts. */
  _feat(b, event, facts) {
    if (!this.isReal()) return;
    for (const f of Object.values(FEATS)) {
      const w = f.when;
      if (w.event !== event) continue;
      if (w.creature && w.creature !== facts.creature) continue;
      if (w.frozen !== undefined && w.frozen !== facts.frozen) continue;
      if (w.killerTower && w.killerTower !== facts.killerTower) continue;
      if (w.minKills && !(facts.kills >= w.minKills)) continue;
      b.feats[f.id] = (b.feats[f.id] || 0) + 1;
      this.emit('featProgress', b.index, { feat: f.id, count: b.feats[f.id] });
    }
  }

  // ------------------------------------------------ read models

  view() {
    const s = this.s;
    const route = this._route;
    const L = this._L;
    const waves = s.waveSetId ? getWaveSet(s.waveSetId) : null;
    const time = s.waveTick * DT;
    let nextGroupIn = null;
    if (s.phase === 'combat' && waves) {
      const offs = (s.groupOffsets || RULES.groupOffsets).slice(0, waves[s.wave - 1].groups.length);
      const nxt = offs.find((o) => o > time + EPS);
      nextGroupIn = nxt === undefined ? null : nxt - time;
    }
    let nextWave = null;
    if (waves && s.wave < waves.length && !FINAL_PHASES.has(s.phase)) {
      const w = waves[s.wave];
      nextWave = { wave: s.wave + 1, groups: w.groups.map((g) => ({ type: g.type, count: g.count })), boss: w.groups.some((g) => CREATURES[g.type].boss) };
    }
    return {
      tick: s.tick,
      time: s.tick * DT,
      mode: s.mode,
      phase: s.phase,
      missionId: s.missionId,
      routeId: s.routeId,
      wave: { current: s.wave, total: s.totalWaves, time: s.phase === 'combat' ? time : 0, nextGroupIn },
      outcome: s.outcome ? { ...s.outcome } : null,
      nextWave,
      phaseTimer: s.phaseTimer,
      botSide: s.botSide,
      sendWindow: s.mode === 'duel' ? { open: this.sendWindowOpen(), fromWave: RULES.sendFromWave, closesIn: this.sendWindowOpen() ? RULES.sendWindowSeconds - time : 0 } : null,
      boards: s.boards.map((b) => ({
        index: b.index,
        isBot: s.botSide === b.index,
        sendWindowOpen: this.sendWindowOpen(),
        lives: b.lives,
        maxLives: b.maxLives,
        credits: b.credits,
        towers: b.towers.map((t) => {
          const st = towerStats(t.towerId, t.branch);
          return { uid: t.uid, towerId: t.towerId, padId: t.padId, branch: t.branch, x: t.x, y: t.y, range: st.range, targets: t.targets.slice(), cooldown: Math.max(0, t.cd) };
        }),
        pads: route.pads.map((p) => {
          const t = b.towers.find((x) => x.padId === p.id);
          return { id: p.id, x: p.x, y: p.y, towerUid: t ? t.uid : null };
        }),
        enemies: b.enemies.map((e) => ({
          uid: e.uid, type: e.type, origin: e.origin,
          x: e.x, y: e.y, prevX: e.prevX, prevY: e.prevY, angle: e.angle,
          dist: e.dist, frac: L > 0 ? e.dist / L : 0, hp: e.hp, maxHp: e.maxHp,
          frozen: e.frozen > 0, freezeLeft: e.frozen, chilled: e.chilled,
          chillProgress: Math.min(1, e.chillProgress / (TOWERS.cryo.attack.freezeAfter)),
          thawImmune: e.thawImmune, slow: e.slow, coreOpen: e.coreOpen,
        })),
        shells: b.shells.map((sh) => ({ id: sh.id, x: sh.x, y: sh.y, fromX: sh.fromX, fromY: sh.fromY, t: 1 - sh.left / sh.travel, radius: sh.radius })),
        contract: {
          offer: b.contract.offer ? { wave: b.contract.offer.wave, id: b.contract.offer.id, choices: b.contract.offer.choices.map((c) => ({ ...c })), answered: false } : null,
          active: b.contract.active ? { ...b.contract.active } : null,
        },
        sendCooldown: b.sendCooldown,
        incoming: incomingSummary(b, time),
        stats: {
          leaks: b.stats.leaks,
          livesLost: b.stats.livesLost,
          kills: Object.values(b.stats.kills).reduce((a, n) => a + n, 0),
          frozenKills: Object.values(b.stats.frozenKills).reduce((a, n) => a + n, 0),
          splitsPrevented: b.stats.splitsPrevented,
        },
      })),
    };
  }

  debrief(board = 0) {
    const s = this.s;
    const b = s.boards[board];
    const failedWave = s.wave;
    const inWave = b.ledger.filter((l) => l.wave === failedWave);
    const byType = new Map();
    for (const l of inWave) {
      const cur = byType.get(l.creature) || { creature: l.creature, lives: 0, first: l.tick, order: byType.size };
      cur.lives += l.lives;
      byType.set(l.creature, cur);
    }
    let costliest = null;
    for (const v of byType.values()) {
      if (!costliest || v.lives > costliest.lives || (v.lives === costliest.lives && v.first < costliest.first)) costliest = v;
    }
    const lifeLossByWave = {};
    for (const l of b.ledger) lifeLossByWave[l.wave] = (lifeLossByWave[l.wave] || 0) + l.lives;
    return {
      waveReached: s.wave,
      totalWaves: s.totalWaves,
      livesLeft: b.lives,
      outcome: s.outcome ? { ...s.outcome } : null,
      costliest: costliest ? { creature: costliest.creature, lives: costliest.lives } : null,
      lifeLossByWave,
      leaks: b.ledger.map((l) => ({ wave: l.wave, creature: l.creature, lives: l.lives, tick: l.tick, x: l.x, y: l.y })),
      lastPositions: s.lastPositions ? s.lastPositions[board] : b.enemies.map((e) => ({ uid: e.uid, type: e.type, x: e.x, y: e.y, frac: fractionAt(this._route, e.dist) })),
      stats: clone(b.stats),
      contracts: clone(b.contract.history),
    };
  }

  result(board = 0) {
    const s = this.s;
    const b = s.boards[board];
    const practice = !this.isReal();
    const complete = !!s.outcome;
    const won = complete && s.outcome.result === 'won' && s.outcome.winner === board;
    const mission = getMission(s.missionId);
    let objective = false;
    if (won && mission && mission.objective) {
      const o = mission.objective;
      if (o.kind === 'kill') objective = (b.stats.kills[o.creature] || 0) >= o.count;
      else if (o.kind === 'kill_frozen') objective = (b.stats.frozenKills[o.creature] || 0) >= o.count;
      else if (o.kind === 'contracts') objective = b.stats.contractsCompleted >= o.count;
      else if (o.kind === 'min_lives') objective = b.lives >= o.count;
      else if (o.kind === 'no_tower') objective = !(b.stats.built[o.tower] > 0);
    }
    return {
      resultId: s.matchId,
      missionId: s.missionId,
      mode: s.mode,
      practice,
      complete,
      won,
      outcome: s.outcome ? { ...s.outcome } : null,
      stars: won ? [true, b.lives === b.maxLives, objective] : [false, false, false],
      species: Object.keys(b.speciesSeen),
      feats: { ...b.feats },
      waveReached: s.wave,
      livesLeft: b.lives,
    };
  }
}

function incomingSummary(b, time) {
  const out = [];
  for (const en of b.pending) {
    if (en.origin !== 'send') continue;
    const last = out[out.length - 1];
    if (last && last.sendId === en.sendId && last.from === en.from && en.idx > 0) { last.count += 1; continue; }
    out.push({ type: en.type, count: 1, eta: Math.max(0, en.at - time), sendId: en.sendId, from: en.from });
  }
  return out;
}

// ---------------------------------------------------------------- factories

export function createMatch(opts = {}) {
  const m = new Match(initState(opts));
  if (m.s.mode === 'practice') m.baseSnapshot = m.snapshot();
  return m;
}

/** Test Bay sandbox: { presetId } or { routeId, budget }. Separate state; never saved. */
export function createTestBay(opts = {}) {
  const preset = opts.presetId ? getPreset(opts.presetId) : null;
  if (opts.presetId && (!preset || preset.fromSnapshot)) throw new Error(`bad test bay preset ${opts.presetId}`);
  const st = initState({
    mode: 'testbay',
    routeId: opts.routeId || (preset && preset.route) || 'specimen_bay',
    budget: opts.budget ?? (preset && preset.budget) ?? 400,
    presetId: preset ? preset.id : null,
    matchId: opts.matchId || 'testbay',
  });
  const m = new Match(st);
  if (preset) {
    for (const t of preset.towers) {
      // preset towers are free (part of the scenario)
      m.s.boards[0].credits += TOWERS[t.towerId].cost;
      m.placeTower({ padId: t.padId, towerId: t.towerId });
    }
    m.s.actionLog = [];
    m.drainEvents();
  }
  m.baseSnapshot = m.snapshot();
  return m;
}

/** Rebuild a match from an action log (deterministic replay). */
export function replayActions(log, opts, untilTick) {
  const m = createMatch(opts);
  let i = 0;
  const end = untilTick ?? (log.length ? log[log.length - 1].tick : 0);
  while (true) {
    while (i < log.length && log[i].tick === m.s.tick) {
      const a = log[i++];
      if (!a.bot) m[a.name](a.args);
    }
    if (m.s.tick >= end || FINAL_PHASES.has(m.s.phase)) break;
    m.tick();
  }
  return m;
}
