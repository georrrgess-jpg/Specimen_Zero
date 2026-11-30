// Runs a live Match (src/sim) under the HUD: fixed-step loop, UI selection state, action dispatch,
// event fan-out, pause menu, practice end-of-run, and hand-off to the debrief. The HUD stays a pure view.
//
// Each frame: step the sim, drain events ONCE, then hand the same array to the renderer (visual fx),
// audio (inside mountBoard), the HUD/toasts and haptics (here). Nothing else drains the match.
//
// Board renderer contract (RENDER lane, src/render/index.js), falls back to BoardPreview:
//   export function mountBoard(host, { route, match, getUi, onPadTap(padId), onTowerTap(uid), onEmptyTap() })
//     -> { render(view, ui, events), destroy(), renderer, audio? }
// The renderer owns the canvas inside #board-host, hit-tests pads/towers, and draws range rings / ghosts
// from `ui` (selectedCard, pendingPad, selectedTower). It never calls sim actions itself.
//
// Debug/test only: ?speed=N (time scale, 1..24) on the page URL. window.SZ.ctl exposes this controller
// so Playwright can READ match.view(); all actions in tests still go through real taps.

import { h, onTap } from './dom.js';
import { BoardPreview } from './boardPreview.js';
import { setMusic } from './musicMode.js';
import { Data, progress, applyMatchResult, recordSpecies, setSetting } from './data.js';

const REASONS = {
  insufficient_funds: 'Not enough credits', pad_occupied: 'Pad occupied', wrong_phase: 'Not now',
  window_closed: 'Send window closed', cooldown: 'Send recharging', already_upgraded: 'Already upgraded',
  already_answered: 'Already chosen', no_offer: 'No contract offer',
};
const HAPTIC = { towerPlaced: 12, towerUpgraded: 18, leak: [25, 40, 25], coreOpened: 40, deny: 20 };

let rendererModule; // cached dynamic import (null = unavailable)
async function loadRenderer() {
  if (rendererModule !== undefined) return rendererModule;
  try { rendererModule = await import('../render/index.js'); } catch (e) { console.warn('renderer unavailable', e); rendererModule = null; }
  if (rendererModule && typeof rendererModule.mountBoard !== 'function') rendererModule = null;
  return rendererModule;
}

function debugSpeed(ctx) {
  const q = ctx?.query || new URLSearchParams(location.search);
  const v = Number(q.get?.('speed'));
  return Number.isFinite(v) && v > 0 ? Math.min(24, v) : 1;
}

export class MatchController {
  constructor({ ctx, hud, match, screenEl, missionId, mode, presetId }) {
    Object.assign(this, { ctx, hud, match, screenEl, missionId, mode, presetId });
    const p = progress();
    this.ui = {
      boardIndex: 0, selectedCard: null, pendingPad: null, selectedTower: null, toasts: [],
      equipped: p.equipped, settings: p.settings, presetId, sendCooldownMax: 8,
    };
    this.real = mode === 'solo' || mode === 'duel';
    this.paused = false;
    this.ended = false;
    this.last = 0;
    this.raf = 0;
    this.speed = debugSpeed(ctx);
    this.stats = { frames: 0, frameMs: [], workMs: [] };
  }

  async start() {
    if (this.destroyed) return;
    const route = Data.routes[this.match.view().routeId] || Data.routes.specimen_bay;
    const mod = await loadRenderer();
    if (this.destroyed) return;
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
    this.audio = this.board.audio || mod?.getAudio?.() || null;
    this.audio?.setVolumes?.({ sfx: this.ui.settings.sfx, music: this.ui.settings.music });
    try { this.audio?.startAmbient?.(); } catch { /* audio is optional */ }
    setMusic(this.match.view().boards[0]?.enemies?.some((e) => e.type === 'breach_titan') ? 'boss' : 'battle');
    this.hud.setHandlers(this.handlers());
    this.onSettings = (e) => { this.ui.settings = { ...e.detail }; this.audio?.setVolumes?.({ sfx: e.detail.sfx, music: e.detail.music }); };
    window.addEventListener('sz:settings', this.onSettings);
    this.onVis = () => { if (document.hidden && !this.ended) this.pause(true); };
    document.addEventListener('visibilitychange', this.onVis);
    window.SZ = { ...(window.SZ || {}), ctl: this };
    this.raf = requestAnimationFrame(this.frame);
  }

  get renderer() { return this.board?.renderer || null; }

  frame = (now) => {
    if (this.destroyed) return;
    const dt = Math.min(0.25, this.last ? (now - this.last) / 1000 : 0);
    if (this.last) { this.stats.frames++; this.stats.frameMs.push(now - this.last); if (this.stats.frameMs.length > 600) this.stats.frameMs.shift(); }
    this.last = now;
    const w0 = performance.now();
    if (!this.paused && !this.ended) this.match.step(dt, this.speed);
    const events = this.match.drainEvents();
    for (const e of events) this.onEvent(e);
    const view = this.match.view();
    if (view.nextWave) this.lastNextWave = view.nextWave;
    // trail of enemy positions (every 6 ticks, last ~12 s) so the debrief can show where the defense broke
    if (view.phase === 'combat' && view.tick - (this.trailTick ?? -99) >= 6) {
      this.trailTick = view.tick;
      const b0 = view.boards[this.ui.boardIndex];
      (this.trail ||= []).push({ tick: view.tick, wave: view.wave.current, enemies: b0.enemies.map((e) => ({ uid: e.uid, type: e.type, x: e.x, y: e.y, prevX: e.x, prevY: e.y, angle: e.angle, frac: e.frac, hp: e.hp, maxHp: e.maxHp, frozen: e.frozen, freezeLeft: e.freezeLeft, chilled: false, coreOpen: e.coreOpen })) });
      if (this.trail.length > 60) this.trail.shift();
    }
    this.view = view;
    this.board.render(view, this.ui, events);
    this.hud.update(view, this.ui);
    this.stats.workMs.push(performance.now() - w0); // sim + render + HUD cost of this frame
    if (this.stats.workMs.length > 600) this.stats.workMs.shift();
    if (!this.ended && view.outcome) this.finish(view);
    this.raf = requestAnimationFrame(this.frame);
  };

  toast(text, kind = 'cyan') { this.hud.toast(text, kind); }

  haptic(kind) {
    if (this.ui.settings?.haptics === false) return;
    try { navigator.vibrate?.(HAPTIC[kind] || 10); } catch { /* unsupported */ }
  }

  onEvent(e) {
    if (e.board != null && e.board !== this.ui.boardIndex) return;
    switch (e.type) {
      // SPLIT PREVENTED, CORE OPEN and INCOMING are drawn in the lane by the renderer (pages 4, 7, 8).
      case 'speciesSeen': if (this.real) recordSpecies([e.creature]); break;
      case 'waveStarted': {
        if (this.mode !== 'testbay') this.waveBanner(e);
        const boss = this.lastNextWave?.wave === e.wave && this.lastNextWave.groups.some((g) => Data.creatures[g.type]?.boss || g.type === 'breach_titan');
        setMusic(boss ? 'boss' : 'battle');
        break;
      }
      case 'waveSettled': setMusic('battle'); break;
      case 'contractAccepted': this.toast('Contract accepted', 'amber'); break;
      case 'contractCompleted': this.toast(`Contract complete +${e.reward ?? 30}`, 'amber'); break;
      case 'contractFailed': if (e.reason !== 'base_lost') this.toast('Contract failed', 'amber'); break;
      case 'waveSettled': if (e.income) this.toast(`Wave clear +${e.income + (e.contractPaid || 0)}`, 'amber'); break;
      case 'towerPlaced': this.haptic('towerPlaced'); break;
      case 'towerUpgraded': this.haptic('towerUpgraded'); break;
      case 'leak': this.haptic('leak'); this.hud.pulse(e.lives >= 4 ? 'red' : 'amber'); break;
      case 'coreOpened': this.haptic('coreOpened'); break;
      case 'featProgress': {
        const f = Data.feats[e.feat];
        if (f && this.real) {
          const total = (progress().feats[e.feat] || 0) + e.count;
          if (total === f.target) this.toast(`${f.name} earned`, 'amber');
        }
        break;
      }
      default:
    }
  }

  /** "WAVE 3 · 2 SPLITJAWS": the wave's headline creature (boss > splitjaw > crawler > skitter). */
  waveBanner(e) {
    const groups = this.lastNextWave?.wave === e.wave ? this.lastNextWave.groups : [];
    const counts = new Map();
    for (const g of groups) counts.set(g.type, (counts.get(g.type) || 0) + g.count);
    const rank = ['breach_titan', 'splitjaw', 'hull_crawler', 'skitter'];
    const head = rank.find((t) => counts.has(t)) || [...counts.keys()][0];
    let sub = '';
    if (head) {
      const n = counts.get(head), name = Data.creatures[head]?.name || head;
      sub = `${n} ${n > 1 && !/s$/.test(name) ? name + 's' : name}`.toUpperCase();
    }
    const last = e.wave === e.total;
    this.hud.banner(`${last ? 'Final wave' : 'Wave'} ${e.wave}`, sub, head === 'breach_titan' || last ? 'amber' : 'cyan');
  }

  deny(reason, extra = '') {
    this.haptic('deny');
    try { this.audio?.play?.('deny'); } catch { /* optional */ }
    this.toast(`${REASONS[reason] || String(reason).replace(/_/g, ' ')}${extra}`, 'amber');
  }

  act(name, args) {
    const fn = this.match[name];
    if (typeof fn !== 'function') return { ok: false, reason: 'unsupported' };
    const r = fn.call(this.match, { board: this.ui.boardIndex, ...args });
    if (!r?.ok && r?.reason) this.deny(r.reason);
    return r || { ok: false };
  }

  clearSel() { this.ui.selectedCard = null; this.ui.pendingPad = null; this.ui.selectedTower = null; }

  tapPad(padId) {
    if (this.ended && !this.isPractice()) return null;
    const pad = this.view?.boards?.[this.ui.boardIndex]?.pads?.find((p) => p.id === padId);
    if (pad?.towerUid != null) return this.tapTower(pad.towerUid);
    if (!this.ui.selectedCard) { this.toast('Pick a tower card first'); return null; }
    this.ui.pendingPad = padId;
    this.ui.selectedTower = null;
    this.ui.cardRange = Data.towers[this.ui.selectedCard]?.range;
    return null;
  }

  tapTower(uid) {
    this.ui.selectedCard = null; this.ui.pendingPad = null;
    this.ui.selectedTower = this.ui.selectedTower === uid ? null : uid;
  }

  isPractice() { return this.mode === 'testbay' || this.mode === 'practice'; }

  handlers() {
    return {
      onSelectCard: (id) => { this.ui.selectedCard = id; this.ui.selectedTower = null; this.ui.cardRange = Data.towers[id]?.range; if (!id) this.ui.pendingPad = null; },
      onPlaceTower: (towerId, padId) => {
        // stale double taps on Confirm arrive after the selection cleared: ignore them (no second spend attempt)
        if (!padId || padId !== this.ui.pendingPad || towerId !== this.ui.selectedCard) return;
        if (this.act('placeTower', { towerId, padId }).ok) this.clearSel();
      },
      onCancel: () => { this.ui.pendingPad = null; },
      onCloseTower: () => { this.ui.selectedTower = null; },
      onUpgrade: (towerUid, branch) => { this.act('upgradeTower', { towerUid, branch }); },
      onAcceptContract: (choice) => { this.act('acceptContract', { choice }); },
      onSkipContract: () => { this.act('skipContract', {}); },
      onStartWave: () => { this.clearSel(); const r = this.match.startWave(); if (!r?.ok && r?.reason) this.deny(r.reason); },
      onSend: (sendId) => { if (this.act('sendCreatures', { sendId }).ok) this.toast('Sent', 'amber'); },
      onSpawn: (type, count) => { this.act('spawnPack', { type, count }); },
      onResetTestBay: () => this.resetPractice(),
      onDenied: (reason, towerId) => {
        const cost = towerId && Data.towers[towerId]?.cost;
        this.deny(reason, reason === 'insufficient_funds' && cost ? ` · ${Data.towers[towerId].name} ${cost}` : '');
      },
      onMenu: () => this.pause(true),
      onRivalPreview: () => {},
    };
  }

  resetPractice() {
    this.clearSel();
    const r = this.act('resetTestBay', {});
    if (r.ok) { this.ended = false; this.closeModal(); this.paused = false; }
  }

  closeModal() { this.modal?.remove(); this.modal = null; }

  retryMission() {
    this.closeModal();
    this.ctx.go('match', { missionId: this.missionId, mode: this.mode === 'duel' ? 'duel' : 'solo' }, { replace: true });
  }

  pause(on) {
    if (on && this.modal) return;
    this.paused = on;
    if (!on) { this.closeModal(); return; }
    const practice = this.isPractice();
    const resume = h('button.cf.btn.btn-primary.btn-lg', { type: 'button', 'data-autofocus': true }, 'Resume');
    const reset = practice ? h('button.cf.btn.btn-secondary', { type: 'button' }, 'Reset wave') : null;
    const retry = this.missionId && this.mode !== 'testbay' ? h('button.cf.btn.btn-secondary', { type: 'button' }, 'Retry mission') : null;
    const deck = h('button.cf.btn.btn-ghost', { type: 'button' }, 'Back to deck');
    onTap(resume, () => this.pause(false));
    if (reset) onTap(reset, () => this.resetPractice());
    if (retry) onTap(retry, () => this.retryMission());
    onTap(deck, () => this.ctx.router.home());
    // quick settings, applied live (renderer/audio/HUD listen to sz:settings)
    const st = this.ui.settings || {};
    const sound = h('button.cf.btn.btn-ghost.btn-sm.pause-sound', { type: 'button', 'aria-pressed': String((st.sfx ?? 1) > 0) }, (st.sfx ?? 1) > 0 ? 'Sound on' : 'Sound off');
    const flash = h('button.cf.btn.btn-ghost.btn-sm.pause-flash', { type: 'button', 'aria-pressed': String(!!st.reducedFlash) }, st.reducedFlash ? 'Reduced flash on' : 'Reduced flash off');
    onTap(sound, () => { const on = (this.ui.settings.sfx ?? 1) > 0; if (on) this._sfx = this.ui.settings.sfx; setSetting('sfx', on ? 0 : (this._sfx || 1)); this.closeModal(); this.pause(true); });
    onTap(flash, () => { setSetting('reducedFlash', !this.ui.settings.reducedFlash); this.closeModal(); this.pause(true); });
    this.showModal('Paused', null, [resume, reset, retry, deck]);
    this.modal.querySelector('.modal').append(h('div.row.pause-settings', sound, flash));
    resume.focus();
  }

  showModal(title, body, buttons, cls = 'cyan') {
    this.closeModal();
    this.modal = h('div.modal-backdrop', { role: 'dialog', 'aria-modal': 'true', 'aria-label': title },
      h(`div.cf.panel.${cls}.modal`, h('h2.display.modal-title', title), body ? h('p.modal-body', body) : null, h('div.row', buttons.filter(Boolean))));
    this.screenEl.append(this.modal);
  }

  finish(view) {
    this.ended = true;
    this.clearSel();
    const m = this.match;
    if (this.isPractice()) {
      // practice / Test Bay never reach the save; offer Reset (same snapshot), a fresh Retry, or the deck
      const won = view.outcome?.result === 'won';
      const reset = h('button.cf.btn.btn-primary.btn-lg', { type: 'button', 'data-autofocus': true }, 'Reset wave');
      const retry = this.missionId ? h('button.cf.btn.btn-threat', { type: 'button' }, 'Retry mission') : null;
      const deck = h('button.cf.btn.btn-ghost', { type: 'button' }, 'Back to deck');
      onTap(reset, () => this.resetPractice());
      if (retry) onTap(retry, () => this.retryMission());
      onTap(deck, () => this.ctx.router.home());
      setTimeout(() => {
        if (!this.ended || this.destroyed) return;
        this.showModal(won ? 'Wave held' : 'Breach', won ? 'Practice complete. No credits or mastery are awarded.' : 'The wave broke through. Reset and try another setup.', [reset, retry, deck], won ? 'cyan' : 'amber');
      }, 900);
      return;
    }
    let result = null, debrief = null;
    try { result = m.result?.(); } catch { /* ignore */ }
    try { debrief = m.debrief?.(); } catch { /* ignore */ }
    // the moment ~1.2 s before the costliest creature's last leak in the failed wave (enemies still on the lane)
    let trail = null;
    if (debrief?.leaks?.length && this.trail?.length) {
      const inWave = debrief.leaks.filter((l) => l.wave === debrief.waveReached);
      const key = inWave.filter((l) => l.creature === debrief.costliest?.creature).pop() || inWave.pop() || debrief.leaks.at(-1);
      const want = key.tick - 36;
      const snap = [...this.trail].reverse().find((t) => t.tick <= want && t.enemies.length) || this.trail.find((t) => t.enemies.length);
      if (snap) trail = snap.enemies;
    }
    let applied = null;
    if (result && this.real) applied = applyMatchResult(result);
    try { this.audio?.stopAmbient?.(); } catch { /* optional */ }
    setMusic('off'); // the outcome stinger plays clean; the debrief screen switches to menu music
    setTimeout(() => {
      if (this.destroyed) return;
      this.ctx.go('debrief', { mode: this.mode, missionId: this.missionId, result, debrief, applied, trail, match: m }, { replace: true });
    }, 1400);
  }

  destroy() {
    this.destroyed = true;
    cancelAnimationFrame(this.raf);
    this.ended = true;
    document.removeEventListener('visibilitychange', this.onVis);
    window.removeEventListener('sz:settings', this.onSettings);
    try { this.audio?.stopAmbient?.(); } catch { /* optional */ }
    this.board?.destroy?.();
    this.modal?.remove();
    if (window.SZ?.ctl === this) window.SZ.ctl = null;
  }
}
