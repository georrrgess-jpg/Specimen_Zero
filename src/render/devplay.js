// Incremental scripted player for the render harness (same plan format as src/sim/autoplay.js,
// but driven per frame so the match can be watched in real time).

export const DEMO_PLAN = {
  build: [
    { padId: 'p2', towerId: 'cryo' }, { padId: 'p6', towerId: 'bolt' },
    { padId: 'p5', towerId: 'mortar' }, { upgrade: 'p2', branch: 'deep_freeze' },
    { padId: 'p3', towerId: 'bolt' }, { upgrade: 'p6', branch: 'rapid' },
    { padId: 'p7', towerId: 'cryo' }, { upgrade: 'p5', branch: 'heavy_shell' },
    { padId: 'p1', towerId: 'bolt' }, { upgrade: 'p3', branch: 'piercing' },
  ],
  contracts: { 3: 'A', 6: 'B' },
};

export class PlanPlayer {
  constructor(match, plan = DEMO_PLAN, { board = 0, pause = 1.2 } = {}) {
    this.m = match; this.board = board; this.pause = pause;
    this.queue = [...(plan.build || [])];
    this.contracts = plan.contracts || {};
    this.idle = 0; this.lastTry = -99;
    this.enabled = true;
  }

  tryBuild() {
    const m = this.m, board = this.board;
    while (this.queue.length) {
      const item = this.queue[0];
      let r;
      if (item.upgrade) {
        const t = m.state.boards[board].towers.find((x) => x.padId === item.upgrade);
        if (!t) { this.queue.shift(); continue; }
        r = m.upgradeTower({ board, towerUid: t.uid, branch: item.branch });
      } else r = m.placeTower({ board, padId: item.padId, towerId: item.towerId });
      if (r.ok || r.reason !== 'insufficient_funds') { this.queue.shift(); if (r.ok) return r; } else break;
    }
    return null;
  }

  /** Call once per frame with real dt (s). Builds at most one item per call so placements read. */
  update(dt) {
    if (!this.enabled) return;
    const m = this.m, ph = m.phase;
    if (ph === 'deploy' || ph === 'intermission') {
      this.tryBuild();
      const next = m.state.wave + 1;
      const c = this.contracts[next];
      if (c === 'skip') m.skipContract({ board: this.board });
      else if (c) m.acceptContract({ board: this.board, choice: c });
      this.idle += dt;
      if (this.idle >= this.pause) { m.startWave(); this.idle = 0; }
    } else if (ph === 'combat') {
      if (m.state.tick - this.lastTry >= 15) { this.lastTry = m.state.tick; this.tryBuild(); }
    }
  }
}
