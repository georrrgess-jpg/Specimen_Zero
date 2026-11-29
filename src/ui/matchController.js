// Runs a live Match (src/sim) under the HUD: fixed-step loop, UI selection state, action dispatch,
// event toasts, pause menu, and hand-off to the debrief. The HUD stays a pure view.
//
// Board renderer contract (RENDER lane, src/render/index.js), all optional — falls back to BoardPreview:
//   export function mountBoard(host, { route, match, getUi, onPadTap(padId), onTowerTap(uid), onEmptyTap() })
//     -> { render(view, ui, events), destroy() }
// The renderer owns the canvas inside #board-host, hit-tests pads/towers, and draws range rings / ghosts
// from `ui` (selectedCard, pendingPad, selectedTower). It must not call sim actions itself.

import { h, onTap } from './dom.js';
import { BoardPreview } from './boardPreview.js';
import { Data, progress, applyMatchResult } from './data.js';

const REASONS = {
  insufficient_funds: 'Not enough credits', pad_occupied: 'Pad occupied', wrong_phase: 'Not now',
  window_closed: 'Send window closed', cooldown: 'Send recharging', already_upgraded: 'Already upgraded',
  already_answered: 'Already chosen', no_offer: 'No contract offer',
};

let rendererModule; // cached dynamic import (null = unavailable)
async function loadRenderer() {
  if (rendererModule !== undefined) return rendererModule;
  try { rendererModule = await import('../render/index.js'); } catch { rendererModule = null; }
  if (rendererModule && typeof rendererModule.mountBoard !== 'function') rendererModule = null;
  return rendererModule;
}

export class MatchController {
  constructor({ ctx, hud, match, screenEl, missionId, mode, presetId }) {
    Object.assign(this, { ctx, hud, match, screenEl, missionId, mode, presetId });
    this.ui = { boardIndex: 0, selectedCard: null, pendingPad: null, selectedTower: null, toasts: [], equipped: progress().equipped, presetId, sendCooldownMax: 8 };
    this.paused = false;
    this.ended = false;
    this.toastSeq = 0;
    this.last = 0;
    this.raf = 0;
  }

  async start() {
    const route = Data.routes[this.match.view().routeId] || Data.routes.specimen_bay;
    const mod = await loadRenderer();
    const cb = {
      route, match: this.match, getUi: () => this.ui,
      onPadTap: (id) => this.tapPad(id), onTowerTap: (uid) => this.tapTower(uid), onEmptyTap: () => this.clearSel(),
    };
    try {
      this.board = mod ? mod.mountBoard(this.hud.boardHost, cb) : null;
    } catch (e) {
      console.warn('renderer failed, using fallback board', e);
      this.board = null;
    }
    if (!this.board) {
      const bp = new BoardPreview(route, { onPad: cb.onPadTap, onTower: cb.onTowerTap });
      this.hud.boardHost.append(bp.el);
      this.board = { render: (v, ui) => bp.update(v, ui), destroy: () => bp.destroy() };
    }
    this.hud.setHandlers(this.handlers());
    this.frame(performance.now());
    this.onVis = () => { if (document.hidden && !this.ended) this.pause(true); };
    document.addEventListener('visibilitychange', this.onVis);
  }

  frame = (now) => {
    const dt = Math.min(0.25, this.last ? (now - this.last) / 1000 : 0);
    this.last = now;
    if (!this.paused && !this.ended) this.match.step(dt);
    const events = this.match.drainEvents();
    for (const e of events) this.onEvent(e);
    const view = this.match.view();
    this.view = view;
    this.board.render(view, this.ui, events);
    this.hud.update(view, this.ui);
    if (!this.ended && view.outcome) this.finish(view);
    this.raf = requestAnimationFrame(this.frame);
  };

  toast(text, kind = 'cyan') { this.hud.toast(text, kind); }

  onEvent(e) {
    if (e.board != null && e.board !== this.ui.boardIndex) return;
    switch (e.type) {
      case 'enemyDied': if (e.splitSuppressed) this.toast('Split prevented'); break;
      case 'contractCompleted': this.toast(`Contract complete +${e.reward ?? 30}`, 'amber'); break;
      case 'waveSettled': if (e.income) this.toast(`Wave clear +${e.income + (e.contractPaid || 0)}`, 'amber'); break;
      case 'coreOpened': this.toast('Core open', 'amber'); break;
      default:
    }
  }

  act(name, args) {
    const fn = this.match[name];
    if (typeof fn !== 'function') return { ok: false, reason: 'unsupported' };
    const r = fn.call(this.match, { board: this.ui.boardIndex, ...args });
    if (!r?.ok && r?.reason) this.toast(REASONS[r.reason] || r.reason.replace(/_/g, ' '), 'amber');
    return r || { ok: false };
  }

  clearSel() { this.ui.selectedCard = null; this.ui.pendingPad = null; this.ui.selectedTower = null; }

  tapPad(padId) {
    const pad = this.view?.boards?.[this.ui.boardIndex]?.pads?.find((p) => p.id === padId);
    if (pad?.towerUid != null) return this.tapTower(pad.towerUid);
    if (!this.ui.selectedCard) { this.toast('Pick a tower first'); return null; }
    this.ui.pendingPad = padId;
    this.ui.selectedTower = null;
    this.ui.cardRange = Data.towers[this.ui.selectedCard]?.range;
    return null;
  }

  tapTower(uid) {
    this.ui.selectedCard = null; this.ui.pendingPad = null;
    this.ui.selectedTower = this.ui.selectedTower === uid ? null : uid;
  }

  handlers() {
    return {
      onSelectCard: (id) => { this.ui.selectedCard = id; this.ui.selectedTower = null; this.ui.cardRange = Data.towers[id]?.range; if (!id) this.ui.pendingPad = null; },
      onPlaceTower: (towerId, padId) => { if (this.act('placeTower', { towerId, padId }).ok) this.clearSel(); },
      onCancel: () => { this.ui.pendingPad = null; },
      onCloseTower: () => { this.ui.selectedTower = null; },
      onUpgrade: (towerUid, branch) => { this.act('upgradeTower', { towerUid, branch }); },
      onAcceptContract: (choice) => { this.act('acceptContract', { choice }); },
      onSkipContract: () => { this.act('skipContract', {}); },
      onStartWave: () => { this.clearSel(); const r = this.match.startWave(); if (!r?.ok && r?.reason) this.toast(REASONS[r.reason] || r.reason, 'amber'); },
      onSend: (sendId) => { if (this.act('sendCreatures', { sendId }).ok) this.toast('Sent', 'amber'); },
      onSpawn: (type, count) => { this.act('spawnPack', { type, count }); },
      onResetTestBay: () => { this.clearSel(); this.act('resetTestBay', {}); },
      onDenied: (reason) => { this.toast(REASONS[reason] || 'Not available', 'amber'); },
      onMenu: () => this.pause(true),
      onRivalPreview: () => {},
    };
  }

  pause(on) {
    if (on && this.modal) return;
    this.paused = on;
    if (!on) { this.modal?.remove(); this.modal = null; return; }
    const practice = this.mode === 'testbay' || this.mode === 'practice';
    const resume = h('button.cf.btn.btn-primary.btn-lg', { type: 'button', 'data-autofocus': true }, 'Resume');
    const retry = practice ? null : h('button.cf.btn.btn-secondary', { type: 'button' }, 'Retry mission');
    const deck = h('button.cf.btn.btn-ghost', { type: 'button' }, 'Back to deck');
    onTap(resume, () => this.pause(false));
    if (retry) onTap(retry, () => { this.pause(false); this.ctx.go('match', { missionId: this.missionId, mode: this.mode }, { replace: true }); });
    onTap(deck, () => this.ctx.router.home());
    this.modal = h('div.modal-backdrop', { role: 'dialog', 'aria-modal': 'true', 'aria-label': 'Paused' },
      h('div.cf.panel.cyan.modal', h('h2.display.modal-title', 'Paused'), h('div.row', resume, retry, deck)));
    this.screenEl.append(this.modal);
    resume.focus();
  }

  finish(view) {
    this.ended = true;
    const m = this.match;
    let result = null, debrief = null;
    try { result = m.result?.(); } catch { /* ignore */ }
    try { debrief = m.debrief?.(); } catch { /* ignore */ }
    if (result && !result.practice && this.mode !== 'testbay') applyMatchResult(result);
    const practice = view.mode === 'practice';
    setTimeout(() => {
      if (practice) { this.toast('Practice complete'); return; }
      this.ctx.go('debrief', { mode: this.mode, missionId: this.missionId, result, debrief, match: m }, { replace: true });
    }, 1400);
  }

  destroy() {
    cancelAnimationFrame(this.raf);
    this.ended = true;
    document.removeEventListener('visibilitychange', this.onVis);
    this.board?.destroy?.();
    this.modal?.remove();
  }
}
