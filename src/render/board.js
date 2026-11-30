// Board renderer: Canvas 2D, world in tiles, uniform scale (see layout.js).
//
//   const r = new BoardRenderer({ canvas, assets, options });
//   r.setMatch(match); r.setBoardIndex(0); r.setCosmetics(save.cosmetics);
//   r.setUiState({ armedTower, previewPadId, selectedTowerUid, showRanges });
//   r.handleEvents(match.drainEvents());   // controller fans events out (renderer + audio + HUD)
//   r.frame(performance.now());            // once per rAF
//
// options: { reducedFlash, effectsQuality (0..1), audio, miniMode, hud:{rail,top,tray}|'measure',
//            maxDpr, autoResize (ResizeObserver, default true), laneDashes:'edges'|'center',
//            splitCallout (default true), autoDpr (drop to 1.5 when slow, default true) }

import { computeLayout, measureHud, readSafeInsets, routeIntrusions, gateCover, MAX_DPR, WEAK_DPR } from './layout.js';
import { Fx, drawFx, C } from './fx.js';
import { PROP_FOR_LANDMARK } from './assets.js';
import { getRoute } from '../content/routes.js';
import { pointAt, routeLength } from '../sim/route.js';
import { TOWERS } from '../content/towers.js';

const DT = 1 / 30;
const PAD_W = 1.2;                 // tiles: drawn pad width (tower art pad = 50% of sprite)
// tiles: tower sprite canvas side. ×1.2 over the pad-matched size so the three silhouettes read at phone size
// (art book p.4: tower bases ≈1.5 tiles); hit-tests still use the pad.
const TOWER_SPRITE = PAD_W * 2.8;
const COL = {
  lane: '#BFCBD9', laneHi: '#DCE4EE', laneLo: '#9AA8B9', edge: '#1A2431', rim: '#6F7E91',
  cyan: '#54E4FF', amber: '#FFBA49', violet: '#9B6BE8', lime: '#B5F23D', navy: '#0C1622', hud: '#101B29',
  padGreen: '#6BF04A', red: '#FF4D5E',
};
// sprite canvas side (tiles), feet anchor y (fraction), hp bar width (tiles)
const CREATURE_DRAW = {
  skitter: { size: 1.75, foot: 0.8, bar: 0.6, shell: 'ice_shell_small', shellW: 1.45 },
  splitjaw_offspring: { size: 1.6, foot: 0.8, bar: 0.5, shell: 'ice_shell_small', shellW: 1.35 },
  splitjaw: { size: 2.5, foot: 0.8, bar: 0.8, shell: 'ice_shell', shellW: 2.35 },
  hull_crawler: { size: 2.45, foot: 0.8, bar: 0.9, shell: 'ice_shell', shellW: 2.3 },
  breach_titan: { size: 4.7, foot: 0.81, bar: 1.5, shell: null, shellW: 0 },
};
// muzzle offsets from pad centre (tiles) when facing right
const MUZZLE = {
  cryo: { x: 1.23, y: -1.2 }, bolt: { x: 1.1, y: -1.04 }, mortar: { x: 0.45, y: -1.98 },
};

const now = () => (typeof performance !== 'undefined' ? performance.now() : Date.now());
const clamp = (v, a, b) => (v < a ? a : v > b ? b : v);
const lerp = (a, b, t) => a + (b - a) * t;

function mkCanvas(w, h) { const c = document.createElement('canvas'); c.width = Math.max(1, w); c.height = Math.max(1, h); return c; }

/** Rounded-corner Path2D through a polyline (tile units). */
function roundedPath(pts, R = 0.9) {
  const p = new Path2D();
  if (!pts.length) return p;
  p.moveTo(pts[0][0], pts[0][1]);
  for (let i = 1; i < pts.length - 1; i++) {
    const a = pts[i - 1], b = pts[i], c = pts[i + 1];
    const l1 = Math.hypot(b[0] - a[0], b[1] - a[1]), l2 = Math.hypot(c[0] - b[0], c[1] - b[1]);
    const v1 = [(a[0] - b[0]) / l1, (a[1] - b[1]) / l1], v2 = [(c[0] - b[0]) / l2, (c[1] - b[1]) / l2];
    const cos = clamp(v1[0] * v2[0] + v1[1] * v2[1], -1, 1);
    const theta = Math.acos(cos);                 // interior angle
    const tanHalf = Math.tan(theta / 2);
    if (!isFinite(tanHalf) || tanHalf < 1e-3 || l1 < 1e-6 || l2 < 1e-6) { p.lineTo(b[0], b[1]); continue; }
    // tangent distance = r / tan(theta/2); keep it within half of each adjacent segment
    const r = Math.min(R, 0.5 * Math.min(l1, l2) * tanHalf);
    p.arcTo(b[0], b[1], c[0], c[1], r);
  }
  const z = pts[pts.length - 1];
  p.lineTo(z[0], z[1]);
  return p;
}

function extendPath(route) {
  // tuck the lane a little under both gates
  const pts = route.path.map((q) => [q[0], q[1]]);
  if (pts.length < 2) return pts;
  const [a, b] = pts, n = pts.length;
  const d0 = Math.hypot(b[0] - a[0], b[1] - a[1]) || 1;
  pts.unshift([a[0] - (b[0] - a[0]) / d0 * 0.35, a[1] - (b[1] - a[1]) / d0 * 0.35]);
  const y = pts[n], x = pts[n - 1];
  const d1 = Math.hypot(y[0] - x[0], y[1] - x[1]) || 1;
  pts.push([y[0] + (y[0] - x[0]) / d1 * 0.55, y[1] + (y[1] - x[1]) / d1 * 0.55]);
  return pts;
}

export class BoardRenderer {
  constructor({ canvas, assets, options = {} } = {}) {
    this.canvas = canvas;
    this.ctx = canvas.getContext('2d', { alpha: false });
    this.assets = assets;
    this.opt = { reducedFlash: false, effectsQuality: 1, miniMode: false, hud: null, maxDpr: MAX_DPR, autoResize: true,
      laneDashes: 'edges', splitCallout: true, autoDpr: true, incomingLabel: true, ...options };
    this.audio = this.opt.audio || null;
    this.fx = new Fx({ reducedFlash: this.opt.reducedFlash, effectsQuality: this.opt.effectsQuality });
    this.match = null; this.route = null; this.boardIndex = 0;
    this.cosmetics = { equipped: {} };
    this.ui = { armedTower: null, previewPadId: null, selectedTowerUid: null, showRanges: false, hoverPadId: null };
    this.view = null; this._vkey = '';
    this.layout = null;
    this.staticLayer = null; this._staticKey = '';
    this.towerFx = new Map();   // uid -> { facing, recoil, placedAt, lastShot }
    this.enemyFx = new Map();   // uid -> { facing, phase, lastHp, flash, x, y, seen }
    this.tracers = [];          // bolt tracers
    this.transients = [];       // crouches, callouts (anchored sprites)
    this.lastNow = 0;
    this.frameTimes = new Float32Array(120); this.frameIdx = 0;
    this.slowFrames = 0; this.dprCap = this.opt.maxDpr;
    this.stats = { lastFrameMs: 0 };
    if (this.opt.autoResize && typeof ResizeObserver !== 'undefined') {
      this.ro = new ResizeObserver(() => this.resize());
      this.ro.observe(canvas.parentElement || canvas);
    }
    this.resize();
  }

  destroy() { this.ro?.disconnect(); }

  // ------------------------------------------------------------------ public API
  setMatch(match) {
    this.match = match;
    this.route = match?.route || (match ? getRoute(match.view().routeId) : null);
    this.routeLen = this.route ? routeLength(this.route) : 0;
    this.towerFx.clear(); this.enemyFx.clear(); this.tracers.length = 0; this.transients.length = 0;
    this.fx.clear();
    this._vkey = ''; this._staticKey = '';
    this.assets?.preloadMatch(this.route, this.cosmetics?.equipped);
    this._refreshView(true);
    this._checkIntrusions();
  }

  setBoardIndex(i) { this.boardIndex = i | 0; this.towerFx.clear(); this.enemyFx.clear(); }
  setCosmetics(c) { this.cosmetics = c || { equipped: {} }; if (this.route) this.assets?.preloadMatch(this.route, this.cosmetics.equipped); }
  setUiState(s = {}) { Object.assign(this.ui, s); }
  setOptions(o = {}) {
    Object.assign(this.opt, o);
    this.fx.setOptions({ reducedFlash: this.opt.reducedFlash, effectsQuality: this.opt.effectsQuality });
    if (o.miniMode !== undefined || o.laneDashes !== undefined) this._staticKey = '';
  }
  invalidate() { this._vkey = ''; }

  resize() {
    const c = this.canvas;
    const vw = c.clientWidth || c.width, vh = c.clientHeight || c.height;
    if (!vw || !vh) return;
    const board = this.route?.board || { w: 16, h: 9 };
    let hud = this.opt.hud;
    if (this.opt.miniMode) hud = { rail: 0, top: 0, tray: 0 };
    else if (hud === 'measure' || !hud) hud = measureHud(c, this.opt.hudSelectors || {});
    let insets = this.opt.miniMode ? {} : (this.opt.insets || readSafeInsets());
    if (!this.opt.miniMode && !this.opt.insets && typeof window !== 'undefined') {
      // only the part of a safe-area inset that actually overlaps this canvas matters
      const r = c.getBoundingClientRect();
      const ov = (inset, gap) => Math.min(inset, Math.max(0, inset - gap));
      insets = {
        top: ov(insets.top, r.top), bottom: ov(insets.bottom, innerHeight - r.bottom),
        left: ov(insets.left, r.left), right: ov(insets.right, innerWidth - r.right),
      };
    }
    const dpr = typeof devicePixelRatio !== 'undefined' ? devicePixelRatio : 1;
    this.layout = computeLayout({ vw, vh, dpr, insets, board, hud, maxDpr: this.dprCap, playableW: this.opt.playableW || null });
    if (c.width !== this.layout.pxW || c.height !== this.layout.pxH) { c.width = this.layout.pxW; c.height = this.layout.pxH; }
    this._staticKey = '';
    this._checkIntrusions();
  }

  /** World(tile) → css px of the canvas. */
  worldToScreen(x, y) { const L = this.layout; return { x: L.ox + x * L.scale, y: L.oy + y * L.scale }; }
  screenToWorld(sx, sy) { const L = this.layout; return { x: (sx - L.ox) / L.scale, y: (sy - L.oy) / L.scale }; }
  /** Pads (with towerUid) of the current board, for BoardInput. */
  padsForHit() { return this._board()?.pads || this.route?.pads?.map((p) => ({ ...p, towerUid: null })) || []; }
  /** css px position of a pad (for HUD popovers / tests). */
  padScreen(padId) { const p = this.route?.pads.find((q) => q.id === padId); return p ? this.worldToScreen(p.x, p.y) : null; }
  towerScreen(uid) { const t = this._board()?.towers.find((q) => q.uid === uid); return t ? this.worldToScreen(t.x, t.y) : null; }

  /** Feed sim events (all boards; filtered here). */
  handleEvents(events) {
    if (!events?.length) return;
    this._vkey = '';
    for (const ev of events) {
      if (ev.board !== undefined && ev.board !== this.boardIndex) continue;
      try { this._onEvent(ev); } catch (e) { console.error('render event', ev.type, e); }
    }
  }

  frame(t = now(), { alpha, view } = {}) {
    const t0 = now();
    const dt = this.lastNow ? clamp((t - this.lastNow) / 1000, 0, 0.1) : 1 / 60;
    this.lastNow = t;
    this.time = t / 1000;
    if (!this.layout) this.resize();
    if (!this.layout) return;
    this.assets?.poll(t);
    if (view) { this.view = view; this._vkey = ''; } else this._refreshView();
    this.alpha = alpha ?? (this.match ? clamp((this.match.acc || 0) / DT, 0, 1) : 0);
    const fin = this.view && ['won', 'lost', 'draw'].includes(this.view.phase);
    if (fin) this.alpha = 1;
    this.fx.update(dt);
    if (this.opt.miniMode) this._drawMini();
    else this._draw(dt);
    const ms = now() - t0;
    this.stats.lastFrameMs = ms;
    this._trackPerf(dt);
  }

  /** Report of route segments under HUD overlay zones (see layout.routeIntrusions). */
  get intrusions() { return this._intrusions || []; }
  /** Gate art hidden under the top strip (tiles), per gate. */
  get gateCover() { return this.layout && this.route ? gateCover(this.layout, this.route) : []; }

  // ------------------------------------------------------------------ internals
  _board() { return this.view?.boards?.[this.boardIndex] || this.view?.boards?.[0] || null; }

  _refreshView(force) {
    const m = this.match;
    if (!m) { this.view = null; return; }
    const key = (m.state?.tick ?? '') + ':' + (m.state?.actionLog?.length ?? '') + ':' + (m.state?.phase ?? '');
    if (!force && key === this._vkey && this.view) return;
    this._vkey = key;
    this.view = m.view();
  }

  _checkIntrusions() {
    if (!this.layout || !this.route || this.opt.miniMode) return;
    this._intrusions = routeIntrusions(this.layout, this.route);
  }

  _trackPerf(dt) {
    this.frameTimes[this.frameIdx++ % this.frameTimes.length] = dt * 1000;
    if (!this.opt.autoDpr || this.dprCap <= WEAK_DPR || this.opt.miniMode) return;
    // weak device: sustained < ~45 fps → drop DPR cap to 1.5
    if (dt > 1 / 45) this.slowFrames++; else this.slowFrames = Math.max(0, this.slowFrames - 0.5);
    if (this.slowFrames > 90) { this.dprCap = WEAK_DPR; this.slowFrames = 0; this.resize(); }
  }

  _p(x, y) { // world → device px (with shake)
    const L = this.layout, d = L.dpr;
    return { x: (L.ox + (x + this.fx.shakeX) * L.scale) * d, y: (L.oy + (y + this.fx.shakeY) * L.scale) * d };
  }

  _worldTransform(ctx, shake = true) {
    const L = this.layout, d = L.dpr, s = L.scale * d;
    const sx = shake ? this.fx.shakeX : 0, sy = shake ? this.fx.shakeY : 0;
    ctx.setTransform(s, 0, 0, s, (L.ox + sx * L.scale) * d, (L.oy + sy * L.scale) * d);
  }

  get px() { return this.layout.scale * this.layout.dpr; } // device px per tile

  // ------------------------------------------------------------------ events
  _onEvent(ev) {
    const fx = this.fx;
    switch (ev.type) {
      case 'towerPlaced': {
        const tf = this._towerFx(ev.uid, ev.x, ev.y);
        tf.placedAt = this.time;
        fx.burst('ring', ev.x, ev.y, { color: COL.cyan, r0: 0.3, r1: 0.95, dur: 0.35 });
        fx.burst('ring', ev.x, ev.y + 0.05, { color: 'rgba(200,210,220,0.8)', r0: 0.5, r1: 1.4, dur: 0.3 }); // dust ring on landing
        fx.emit(4, C.DUST, ev.x, ev.y, { n: 14, speed: 2.6, up: 0.5, life: 0.35, size: 0.08, grav: 3 });
        this._float(`-${ev.cost}`, ev.x, ev.y - 1.2, COL.amber, 0.8);
        break;
      }
      case 'towerUpgraded': {
        const t = this._board()?.towers.find((q) => q.uid === ev.uid) || this.match?.state?.boards?.[this.boardIndex]?.towers.find((q) => q.uid === ev.uid);
        const x = t?.x ?? 0, y = t?.y ?? 0;
        const tf = this._towerFx(ev.uid, x, y); tf.placedAt = this.time; tf.flashAt = this.time;
        fx.burst('ring', x, y, { color: COL.cyan, r0: 0.2, r1: 1.2, dur: 0.45 });
        fx.emit(1, C.CYAN, x, y - 0.5, { n: 14, speed: 1.2, up: 2.5, life: 0.6, size: 0.06, grav: 1 });
        if (ev.cost) this._float(`-${ev.cost}`, x, y - 1.3, COL.amber, 0.8);
        break;
      }
      case 'shotFired': {
        const tf = this._towerFx(ev.towerUid, ev.fromX, ev.fromY);
        tf.recoil = 1; tf.facing = ev.toX < ev.fromX ? -1 : 1;
        const m = this._muzzle('bolt', ev.fromX, ev.fromY, tf.facing, tf.towerKey);
        // the bolt flies for ev.travel s (SIM: hit arrives `travel` later); impact sparks come from the `hit` event
        const travel = ev.travel > 0 ? ev.travel : 0.09;
        this.tracers.push({ x0: m.x, y0: m.y, x1: ev.toX, y1: ev.toY - 0.3, target: ev.target, age: 0, dur: travel, fly: ev.travel > 0 });
        if (this.tracers.length > 40) this.tracers.shift();
        fx.burst('muzzle', m.x, m.y, { color: '#E9FBFF', size: 1, dur: 0.06 });
        break;
      }
      case 'mortarLaunched': {
        const tf = this._towerFx(ev.towerUid, ev.fromX, ev.fromY);
        tf.recoil = 1; tf.facing = ev.x < ev.fromX ? -1 : 1;
        const m = this._muzzle('mortar', ev.fromX, ev.fromY, tf.facing);
        fx.emit(4, C.DUST, m.x, m.y, { n: 6, speed: 0.8, up: 1.5, life: 0.5, size: 0.09, grav: -0.5, drag: 3 });
        fx.burst('muzzle', m.x, m.y, { color: '#FFD27A', size: 1.2, dur: 0.08 });
        break;
      }
      case 'mortarImpact': {
        const R = ev.radius || 1.4;
        fx.burst('ring', ev.x, ev.y, { color: '#FF9A3D', r0: R * 0.2, r1: R, dur: 0.38 });
        fx.burst('sprite', ev.x, ev.y - 0.25, { key: this.assets?.fx('explosion_orange'), size: 1.05, dur: 0.3, alpha: 0.9 });
        if (!this.opt.reducedFlash) fx.burst('flash', ev.x, ev.y, { color: 'rgba(255,190,110,0.9)', r1: R * 0.8, dur: 0.12 });
        fx.emit(3, C.ORANGE, ev.x, ev.y, { n: 12, speed: 3, up: 2.5, life: 0.45, size: 0.07 });
        fx.emit(4, C.DUST, ev.x, ev.y, { n: 8, speed: 1.5, up: 1, life: 0.6, size: 0.12, grav: 1, drag: 3 });
        if (ev.quake) { fx.burst('quake', ev.x, ev.y, { color: COL.violet, r0: R * 0.4, r1: R * 1.15, dur: 0.6 }); fx.shake(0.18); }
        else fx.shake(0.08);
        break;
      }
      case 'hit': {
        const ef = this.enemyFx.get(ev.uid);
        if (ef) ef.flash = 0.09;
        const e = this._enemy(ev.uid);
        if (e) {
          const p = this._enemyPos(e), hy = p.y - (CREATURE_DRAW[e.type]?.size || 1) * 0.22;
          if (e.frozen) {
            // shatter hit (frozen ×2.5): brief ice-crack chips, distinct from the normal spark
            fx.burst('crack', p.x, hy, { color: '#E8FBFF', r1: 0.42, dur: 0.12 });
            fx.emit(2, C.ICE, p.x, hy, { n: 5, speed: 2.2, up: 1.4, life: 0.22, size: 0.055, grav: 3 });
          } else if (ev.source === 'bolt') {
            fx.emit(0, C.WHITE, p.x, hy, { n: 3, speed: 2.5, up: 0.5, life: 0.15, size: 0.05, grav: 2, z: 0 });
          }
        }
        break;
      }
      case 'frozen': {
        fx.burst('sprite', ev.x, ev.y - 0.25, { key: this.assets?.fx('frost_burst'), size: 0.8, dur: 0.22, alpha: 0.7 });
        fx.emit(2, C.ICE, ev.x, ev.y - 0.3, { n: 6, speed: 1.2, up: 1.6, life: 0.35, size: 0.06 });
        const ef = this.enemyFx.get(ev.uid); if (ef) ef.freezeAt = this.time;
        break;
      }
      case 'thawed': {
        const e = this._enemy(ev.uid);
        if (e) {
          fx.burst('crack', e.x, e.y - 0.3, { color: '#E8FBFF', r1: 0.6, dur: 0.18 });
          fx.emit(2, C.ICE, e.x, e.y - 0.3, { n: 8, speed: 1.6, up: 1.8, life: 0.4, size: 0.06 });
        }
        break;
      }
      case 'enemyDied': this._onDeath(ev); break;
      case 'split': {
        const dir = this._dirAt(ev.x, ev.y);
        fx.emit(1, C.LIME, ev.x, ev.y - 0.2, { n: 8, speed: 2, up: 2, life: 0.35, size: 0.07 });
        fx.emit(1, C.VIOLET, ev.x, ev.y - 0.2, { n: 8, speed: 2, up: 2, life: 0.35, size: 0.08 });
        const key = this.assets?.creature('splitjaw_offspring');
        for (const k of [-1, 1]) fx.burst('ghost', ev.x, ev.y + k * 0.18, { key, size: CREATURE_DRAW.splitjaw_offspring.size, dur: 0.3, dir: dir + k * 0.25 });
        break;
      }
      case 'leak': {
        const ex = this.route?.exit;
        if (ex) {
          this._float(`-${ev.lives || 1}`, ex.x - 0.3, ex.y - 1.1, COL.red, 0.95, '♥');
          fx.burst('ring', ex.x, ex.y, { color: COL.red, r0: 0.3, r1: 1.0, dur: 0.4 });
        }
        break;
      }
      case 'coreOpened': {
        fx.burst('ring', ev.x, ev.y - 1.1, { color: COL.amber, r0: 0.3, r1: 1.6, dur: 0.5 });
        fx.emit(3, C.AMBER, ev.x + 0.3, ev.y - 1.1, { n: 14, speed: 2.4, up: 2, life: 0.5, size: 0.07 });
        fx.shake(0.25);
        const ef = this.enemyFx.get(ev.uid); if (ef) ef.coreAt = this.time;
        break;
      }
      case 'coreClosed': {
        fx.emit(4, C.DUST, ev.x, ev.y - 1, { n: 6, speed: 1, up: 1, life: 0.4, size: 0.1 });
        break;
      }
      case 'waveSettled': {
        const ex = this.route?.exit;
        if (ex && ev.income) this._float(`+${ev.income}`, ex.x + 0.7, ex.y - 2.1, COL.amber, 1, '¢');
        if (ex && ev.contractPaid) this._float(`+${ev.contractPaid} CONTRACT`, ex.x + 0.4, ex.y - 2.8, COL.cyan, 0.85);
        break;
      }
      default: break;
    }
  }

  _onDeath(ev) {
    const fx = this.fx;
    const type = ev.creature;
    const big = type === 'breach_titan';
    const dir = this._dirAt(ev.x, ev.y);
    if (ev.frozen && ev.splitSuppressed) {
      // signature moment: ice crack + frost burst (≤ 0.5 s) + one brief SPLIT PREVENTED callout
      fx.burst('crack', ev.x, ev.y - 0.3, { color: '#F2FDFF', r1: 1.3, dur: 0.3 });
      fx.burst('sprite', ev.x, ev.y - 0.35, { key: this.assets?.fx('frost_burst'), size: 1.9, dur: 0.42 });
      fx.burst('sprite', ev.x + 0.1, ev.y - 0.25, { key: this.assets?.fx('ice_shards'), size: 1.2, dur: 0.38 });
      fx.burst('ring', ev.x, ev.y - 0.1, { color: COL.cyan, r0: 0.3, r1: 1.5, dur: 0.4 });
      if (!this.opt.reducedFlash) fx.burst('flash', ev.x, ev.y - 0.3, { color: 'rgba(220,250,255,0.95)', r1: 1.2, dur: 0.14 });
      fx.emit(2, C.ICE, ev.x, ev.y - 0.3, { n: 22, speed: 3.2, up: 2.6, life: 0.5, size: 0.08 });
      fx.emit(1, C.WHITE, ev.x, ev.y - 0.3, { n: 10, speed: 1.8, up: 2, life: 0.45, size: 0.05, grav: 1 });
      fx.shake(0.1);
      if (this.opt.splitCallout) {
        const minY = Math.max(0.5, (this.layout?.overlay?.top ?? 0) + 0.45);
        this.transients.push({ kind: 'callout', text: 'SPLIT PREVENTED', x: clamp(ev.x, 1.6, (this.route?.board?.w || 16) - 1.6), y: Math.max(minY, ev.y - 1.45), age: 0, dur: 1.0 });
      }
      return;
    }
    if (ev.frozen) {
      fx.burst('crack', ev.x, ev.y - 0.25, { color: '#F2FDFF', r1: 0.8, dur: 0.22 });
      fx.emit(2, C.ICE, ev.x, ev.y - 0.25, { n: 12, speed: 2.4, up: 2, life: 0.4, size: 0.07 });
      return;
    }
    if (type === 'splitjaw') {
      // compressed crouch ~0.15 s; the split event (next tick) adds the two fast silhouettes
      this.transients.push({ kind: 'crouch', x: ev.x, y: ev.y, facing: Math.cos(dir) < 0 ? -1 : 1, age: 0, dur: 0.16 });
      fx.emit(1, C.VIOLET, ev.x, ev.y - 0.3, { n: 6, speed: 1.4, up: 1.5, life: 0.3, size: 0.07 });
      return;
    }
    const col = type === 'skitter' ? C.LIME : type === 'hull_crawler' ? C.DUST : C.VIOLET;
    fx.emit(1, col, ev.x, ev.y - 0.25, { n: big ? 30 : 8, speed: big ? 3.5 : 2, up: 2, life: 0.4, size: big ? 0.12 : 0.07 });
    fx.emit(4, C.DUST, ev.x, ev.y, { n: big ? 14 : 4, speed: 1.2, up: 0.6, life: 0.5, size: 0.1, grav: 1, drag: 3 });
    if (big) { fx.burst('sprite', ev.x, ev.y - 1, { key: this.assets?.fx('explosion_orange'), size: 2.6, dur: 0.5 }); fx.shake(0.45); }
  }

  _float(text, x, y, color, size = 1, suffix = '') {
    this.fx.burst('text', x, y, { text: text + (suffix ? ' ' + suffix : ''), color, size, dur: 1.0, vy: -0.7 });
  }

  _enemy(uid) { return this._board()?.enemies.find((e) => e.uid === uid) || null; }

  _dirAt(x, y) {
    // travel direction of the route near (x,y)
    const r = this.route; if (!r) return 0;
    let best = 0, bd = Infinity;
    for (let i = 1; i < r.path.length; i++) {
      const [ax, ay] = r.path[i - 1], [bx, by] = r.path[i];
      const dx = bx - ax, dy = by - ay, l2 = dx * dx + dy * dy || 1;
      const t = clamp(((x - ax) * dx + (y - ay) * dy) / l2, 0, 1);
      const d = Math.hypot(x - ax - dx * t, y - ay - dy * t);
      if (d < bd) { bd = d; best = Math.atan2(dy, dx); }
    }
    return best;
  }

  _towerFx(uid, x, y) {
    let tf = this.towerFx.get(uid);
    if (!tf) {
      // initial facing: toward the nearest lane point
      let facing = 1;
      if (this.route && x !== undefined) {
        let bd = Infinity;
        for (let d = 0; d <= this.routeLen; d += 0.5) { const p = pointAt(this.route, d); const dd = Math.hypot(p.x - x, p.y - y); if (dd < bd) { bd = dd; facing = p.x < x ? -1 : 1; } }
      }
      tf = { facing, recoil: 0, placedAt: -9, phase: Math.random() * 6 };
      this.towerFx.set(uid, tf);
    }
    return tf;
  }

  _muzzle(towerId, x, y, facing) {
    const m = MUZZLE[towerId] || MUZZLE.bolt;
    return { x: x + m.x * facing, y: y + m.y };
  }

  _enemyPos(e) {
    const a = this.alpha;
    return { x: lerp(e.prevX ?? e.x, e.x, a), y: lerp(e.prevY ?? e.y, e.y, a) };
  }

  // ------------------------------------------------------------------ static layer
  _bakeStatic() {
    const L = this.layout;
    const key = `${L.pxW}x${L.pxH}:${L.scale}:${this.route?.id}:${this.assets?.version}:${this.opt.laneDashes}`;
    if (key === this._staticKey && this.staticLayer) return;
    this._staticKey = key;
    if (!this.staticLayer || this.staticLayer.width !== L.pxW || this.staticLayer.height !== L.pxH) this.staticLayer = mkCanvas(L.pxW, L.pxH);
    const c = this.staticLayer, ctx = c.getContext('2d');
    ctx.setTransform(1, 0, 0, 1, 0, 0);
    // letterbox: deep perimeter steel
    const g = ctx.createLinearGradient(0, 0, 0, L.pxH);
    g.addColorStop(0, '#0B131E'); g.addColorStop(1, '#0E1825');
    ctx.fillStyle = g; ctx.fillRect(0, 0, L.pxW, L.pxH);
    this._worldTransform(ctx, false);
    const B = this.route?.board || { w: 16, h: 9 };
    // backdrop (16:9 art spans the whole board)
    const bk = this.route ? this.assets?.arena(this.route.theme) : null;
    const img = bk ? this.assets.scaled(bk, Math.max(L.bw, L.bh) * L.dpr) : null;
    if (img) ctx.drawImage(img, 0, 0, B.w, B.h);
    // soften the board edge into the letterbox
    if (L.ox > 1 || L.oy > 1) {
      ctx.strokeStyle = 'rgba(5,10,16,0.65)'; ctx.lineWidth = 0.12; ctx.strokeRect(-0.06, -0.06, B.w + 0.12, B.h + 0.12);
    }
    if (!this.route) return;
    this._drawLane(ctx);
    this._drawLandmarks(ctx, false);
    this._drawGates(ctx);
  }

  _drawLane(ctx) {
    const L = this.layout, r = this.route;
    const lw = r.laneWidth || 0.95;
    const pts = extendPath(r);
    const path = roundedPath(pts, 1.0);
    ctx.save();
    ctx.lineJoin = 'round'; ctx.lineCap = 'butt';
    // cast shadow (light from top-left → shadow falls down-right)
    ctx.save(); ctx.translate(0.07, 0.11);
    ctx.strokeStyle = 'rgba(4,9,16,0.42)'; ctx.lineWidth = lw + 0.2; ctx.stroke(path);
    ctx.restore();
    // dark outline + steel rim (bevel)
    ctx.strokeStyle = COL.edge; ctx.lineWidth = lw + 0.2; ctx.stroke(path);
    ctx.strokeStyle = COL.rim; ctx.lineWidth = lw + 0.1; ctx.stroke(path);
    ctx.restore();

    // lane surface on its own layer for cel shading (hi rim top-left, lo rim bottom-right)
    const W = this.staticLayer.width, H = this.staticLayer.height;
    const lane = mkCanvas(W, H), lc = lane.getContext('2d');
    const tmp = mkCanvas(W, H), tc = tmp.getContext('2d');
    const stroke = (cx, dx, dy, color, w = lw) => { cx.save(); this._worldTransform(cx, false); cx.translate(dx, dy); cx.lineJoin = 'round'; cx.lineCap = 'butt'; cx.strokeStyle = color; cx.lineWidth = w; cx.stroke(path); cx.restore(); };
    stroke(lc, 0, 0, COL.laneLo);                                   // base = shadow tone
    lc.globalCompositeOperation = 'source-atop';
    stroke(lc, -0.05, -0.06, COL.laneHi);                           // everything but the lower-right rim
    // base tone = lane ∩ (lane shifted up-left) ∩ (lane shifted down-right)
    stroke(tc, -0.03, -0.035, COL.lane);
    tc.globalCompositeOperation = 'destination-in';
    stroke(tc, 0.035, 0.045, '#000');
    lc.drawImage(tmp, 0, 0);
    // endpoint glows: red at quarantine, cyan at evac (as the art)
    lc.save(); this._worldTransform(lc, false);
    const a = r.path[0], z = r.path[r.path.length - 1];
    const gr = lc.createRadialGradient(a[0], a[1], 0, a[0], a[1], 2.4);
    gr.addColorStop(0, 'rgba(255,90,100,0.55)'); gr.addColorStop(1, 'rgba(255,90,100,0)');
    lc.fillStyle = gr; lc.fillRect(a[0] - 3, a[1] - 3, 6, 6);
    const gc = lc.createRadialGradient(z[0] + 0.4, z[1], 0, z[0] + 0.4, z[1], 2.6);
    gc.addColorStop(0, 'rgba(84,228,255,0.6)'); gc.addColorStop(1, 'rgba(84,228,255,0)');
    lc.fillStyle = gc; lc.fillRect(z[0] - 3, z[1] - 3, 6.5, 6);
    // faint transverse plate seams
    lc.strokeStyle = 'rgba(70,86,108,0.22)'; lc.lineWidth = 0.025;
    const Lr = routeLength(r);
    for (let d = 1.2; d < Lr - 0.5; d += 1.6) {
      const p = pointAt(r, d), nx = -Math.sin(p.angle), ny = Math.cos(p.angle);
      lc.beginPath(); lc.moveTo(p.x + nx * lw * 0.42, p.y + ny * lw * 0.42); lc.lineTo(p.x - nx * lw * 0.42, p.y - ny * lw * 0.42); lc.stroke();
    }
    lc.restore();
    lc.globalCompositeOperation = 'source-over';

    // dashes: two glowing rails along the edges (art book p.4) or a centre line
    const dash = mkCanvas(W, H), dc = dash.getContext('2d');
    dc.save(); this._worldTransform(dc, false); dc.lineJoin = 'round'; dc.lineCap = 'butt';
    if (this.opt.laneDashes === 'center') {
      dc.setLineDash([0.34, 0.24]); dc.strokeStyle = 'rgba(84,228,255,0.55)'; dc.lineWidth = 0.13; dc.stroke(path);
      dc.strokeStyle = '#E6FAFF'; dc.lineWidth = 0.06; dc.stroke(path);
    } else {
      // rails: glow band (rail wide) with a crisp white core, inset from the lane edge
      const inset = 0.09, rail = 0.1, core = 0.045;
      const railStroke = (cx, color, outerW, innerW) => {
        cx.setLineDash([0.36, 0.26]); cx.strokeStyle = color; cx.lineWidth = outerW; cx.stroke(path);
        cx.globalCompositeOperation = 'destination-out'; cx.setLineDash([]); cx.strokeStyle = '#000'; cx.lineWidth = innerW; cx.stroke(path);
        cx.globalCompositeOperation = 'source-over';
      };
      const mid = lw - inset * 2 - rail;          // centre-to-centre distance of the two rails
      railStroke(dc, 'rgba(84,228,255,0.55)', mid + rail, mid - rail);
      const coreC = mkCanvas(W, H), cc = coreC.getContext('2d');
      cc.save(); this._worldTransform(cc, false); cc.lineJoin = 'round';
      railStroke(cc, '#F2FCFF', mid + core, mid - core);
      cc.restore();
      dc.setTransform(1, 0, 0, 1, 0, 0); dc.drawImage(coreC, 0, 0);
    }
    dc.restore();
    lc.drawImage(dash, 0, 0);

    // direction chevrons (Exterior Array style)
    if (r.theme === 'exterior_array' || r.chevrons) {
      lc.save(); this._worldTransform(lc, false);
      lc.strokeStyle = 'rgba(255,214,150,0.85)'; lc.lineWidth = 0.075; lc.lineJoin = 'miter'; lc.lineCap = 'butt';
      for (let d = 1.6; d < Lr - 1; d += 2.2) {
        const p = pointAt(r, d);
        lc.save(); lc.translate(p.x, p.y); lc.rotate(p.angle);
        for (const o of [-0.12, 0.08]) { lc.beginPath(); lc.moveTo(o - 0.08, -0.15); lc.lineTo(o + 0.06, 0); lc.lineTo(o - 0.08, 0.15); lc.stroke(); }
        lc.restore();
      }
      lc.restore();
    }
    ctx.save(); ctx.setTransform(1, 0, 0, 1, 0, 0); ctx.drawImage(lane, 0, 0); ctx.restore();
    this._lanePath = path;
  }

  _drawGates(ctx) {
    const r = this.route;
    const lm = r.landmarks || [];
    const gateFor = (label, exit) => {
      const l = String(label || '').toUpperCase();
      if (exit) return 'gate_evac';
      if (l.includes('ARRIV')) return 'gate_arrivals';
      return 'gate_quarantine';
    };
    const draw = (end, exit) => {
      const name = gateFor(end.label, exit);
      const src = lm.find((q) => q.type === name || (exit ? q.type.startsWith('gate_evac') : q.type === 'gate_quarantine' || q.type === 'gate_arrivals'));
      const w = (src?.w || 1.6) * 1.7; // art book p.4: gates ≈ 2.7 tiles wide
      const key = this.assets?.prop(name);
      const img = key && this.assets.scaled(key, w * this.px);
      if (!img) return;
      const h = w * (img.height / img.width);
      // anchor: chute/floor-plate mouth at bottom-centre sits on the route endpoint
      const pts = r.path, n = pts.length;
      let ax = end.x, ay = end.y;
      if (exit) { const [px0, py0] = pts[n - 2]; const d = Math.hypot(end.x - px0, end.y - py0) || 1; ax += (end.x - px0) / d * 0.55; ay += (end.y - py0) / d * 0.55; }
      ctx.drawImage(img, ax - w / 2, ay - h * (exit ? 0.88 : 0.86) + (exit ? 0.35 : 0.05), w, h);
      const lbl = String(end.label || '').toUpperCase();
      const baked = { gate_quarantine: 'QUARANTINE', gate_arrivals: 'ARRIVALS', gate_evac: 'EVAC' }[name];
      if (lbl && baked && lbl !== baked && this.assets.isReal(key)) {
        // route label differs from the baked sign: patch a plate over it
        const sy = ay - h * 0.72;
        ctx.fillStyle = '#E8EEF5'; ctx.strokeStyle = COL.navy; ctx.lineWidth = 0.04;
        ctx.fillRect(ax - w * 0.36, sy, w * 0.72, 0.3); ctx.strokeRect(ax - w * 0.36, sy, w * 0.72, 0.3);
        ctx.fillStyle = COL.navy; ctx.font = 'italic 700 0.22px "SZ Display", "Chakra Petch", Impact, sans-serif'; ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
        ctx.fillText(lbl, ax, sy + 0.16, w * 0.68);
      }
    };
    if (r.entry) draw(r.entry, false);
    if (r.exit) draw(r.exit, true);
  }

  _drawLandmarks(ctx) {
    const r = this.route;
    const hasArt = this.assets?.isReal(`arena:${r.theme}`);
    for (const lm of r.landmarks || []) {
      if (lm.type.startsWith('gate_')) continue; // drawn from route endpoints
      const prop = PROP_FOR_LANDMARK[lm.type];
      if (prop) {
        const key = this.assets?.prop(prop);
        const w = lm.w || 1.2;
        const img = key && this.assets.scaled(key, w * this.px);
        if (!img) continue;
        const h = w * img.height / img.width;
        const flat = prop === 'vent_grate';
        ctx.save(); ctx.translate(lm.x, lm.y); if (lm.rot) ctx.rotate(lm.rot);
        ctx.globalAlpha = flat ? 0.9 : 1;
        ctx.drawImage(img, -w / 2, flat ? -h / 2 : -h, w, h);
        ctx.restore();
      } else if (lm.type === 'wall_sign' && lm.label) {
        const w = lm.w || 3, h = lm.h || 0.6;
        ctx.save();
        ctx.fillStyle = 'rgba(52,66,84,0.92)'; ctx.strokeStyle = COL.navy; ctx.lineWidth = 0.05;
        ctx.beginPath(); ctx.rect(lm.x - w / 2, lm.y - h / 2, w, h); ctx.fill(); ctx.stroke();
        ctx.fillStyle = 'rgba(190,203,217,0.85)'; ctx.font = `italic 700 ${h * 0.5}px "SZ Display", "Chakra Petch", Impact, sans-serif`;
        ctx.textAlign = 'center'; ctx.textBaseline = 'middle'; ctx.fillText(lm.label, lm.x, lm.y + h * 0.04, w * 0.92);
        ctx.restore();
      } else if (!hasArt) {
        // procedural stand-ins only when there is no baked arena art (tanks/windows live in the backdrop)
        const w = lm.w || 1, h = lm.h || 1;
        ctx.fillStyle = lm.type.includes('tank') ? 'rgba(80,200,90,0.5)' : lm.type === 'window' ? '#0A1424' : 'rgba(40,52,68,0.9)';
        ctx.strokeStyle = COL.navy; ctx.lineWidth = 0.05;
        ctx.fillRect(lm.x - w / 2, lm.y - h / 2, w, h); ctx.strokeRect(lm.x - w / 2, lm.y - h / 2, w, h);
      }
    }
  }

  // ------------------------------------------------------------------ main draw
  _draw(dt) {
    const ctx = this.ctx, L = this.layout;
    this._bakeStatic();
    ctx.setTransform(1, 0, 0, 1, 0, 0);
    ctx.imageSmoothingEnabled = true;
    const sx = this.fx.shakeX * L.scale * L.dpr, sy = this.fx.shakeY * L.scale * L.dpr;
    if (sx || sy) { ctx.fillStyle = '#0B131E'; ctx.fillRect(0, 0, L.pxW, L.pxH); }
    ctx.drawImage(this.staticLayer, sx, sy);
    const b = this._board();
    if (!b) return;
    // Breach Titan footsteps: a small periodic camera thump while it walks (lighter with reduced flash)
    const titan = b.enemies.find((e) => e.type === 'breach_titan' && !e.frozen);
    if (titan) {
      this._stepAcc = (this._stepAcc || 0) + dt;
      if (this._stepAcc > 0.62) { this._stepAcc = 0; this.fx.shake(this.opt.reducedFlash ? 0.015 : 0.04); }
    }
    this._worldTransform(ctx);
    this._drawLaneOverlays(ctx, b);
    this._drawPads(ctx, b);
    this._drawRanges(ctx, b, 'under');
    this._drawActors(ctx, b, dt);
    this._drawBeams(ctx, b, dt);
    this._drawShells(ctx, b);
    ctx.setTransform(1, 0, 0, 1, 0, 0);
    drawFx(ctx, this.fx, (x, y) => this._p(x, y), this.px, this.assets);
    this._worldTransform(ctx);
    this._drawRanges(ctx, b, 'over');
    this._drawSelection(ctx, b);
    this._drawBars(ctx, b);
    this._drawTransients(ctx, dt);
    this._drawIncoming(ctx, b);
  }

  _drawLaneOverlays(ctx, b) {
    const v = this.view, r = this.route;
    const lw = r.laneWidth || 0.95;
    // Titan core-open sections: two thin amber markers + faint hazard tint across the lane
    const titanLive = b.enemies.some((e) => e.type === 'breach_titan');
    const titanNext = v.nextWave?.boss && v.phase !== 'combat';
    if ((titanLive || titanNext) && r.coreSections) {
      const Lr = this.routeLen;
      const pulse = 0.55 + 0.25 * Math.sin(this.time * 3);
      for (const [a, z] of r.coreSections) {
        ctx.save();
        ctx.strokeStyle = `rgba(255,186,73,${0.16 * pulse})`; ctx.lineWidth = lw * 0.86; ctx.lineCap = 'butt';
        ctx.beginPath();
        for (let d = a * Lr; d <= z * Lr; d += 0.2) { const p = pointAt(r, d); d === a * Lr ? ctx.moveTo(p.x, p.y) : ctx.lineTo(p.x, p.y); }
        ctx.stroke();
        for (const f of [a, z]) {
          const p = pointAt(r, f * Lr), nx = -Math.sin(p.angle), ny = Math.cos(p.angle);
          ctx.strokeStyle = COL.navy; ctx.lineWidth = 0.12;
          ctx.beginPath(); ctx.moveTo(p.x + nx * lw * 0.5, p.y + ny * lw * 0.5); ctx.lineTo(p.x - nx * lw * 0.5, p.y - ny * lw * 0.5); ctx.stroke();
          ctx.strokeStyle = COL.amber; ctx.lineWidth = 0.07; ctx.stroke();
        }
        ctx.restore();
      }
    }
    // contract flag (only while a "before the flag" contract is running)
    const act = b.contract?.active;
    if (act && act.kind === 'kill_before_flag' && (act.status === 'active' || act.status === 'pending') && r.flagAt) {
      const p = pointAt(r, r.flagAt * this.routeLen), nx = -Math.sin(p.angle), ny = Math.cos(p.angle);
      ctx.save();
      ctx.setLineDash([0.12, 0.08]); ctx.strokeStyle = 'rgba(84,228,255,0.85)'; ctx.lineWidth = 0.06;
      ctx.beginPath(); ctx.moveTo(p.x + nx * lw * 0.5, p.y + ny * lw * 0.5); ctx.lineTo(p.x - nx * lw * 0.5, p.y - ny * lw * 0.5); ctx.stroke();
      ctx.setLineDash([]);
      const side = ny < 0 ? 1 : -1; // place pole on the upper edge of the lane
      const fx0 = p.x + nx * lw * 0.55 * side, fy0 = p.y + ny * lw * 0.55 * side;
      ctx.strokeStyle = COL.navy; ctx.lineWidth = 0.08; ctx.beginPath(); ctx.moveTo(fx0, fy0); ctx.lineTo(fx0, fy0 - 0.85); ctx.stroke();
      ctx.strokeStyle = '#DDE6F0'; ctx.lineWidth = 0.04; ctx.stroke();
      const wv = Math.sin(this.time * 6) * 0.04;
      ctx.beginPath(); ctx.moveTo(fx0, fy0 - 0.85); ctx.lineTo(fx0 + 0.5, fy0 - 0.72 + wv); ctx.lineTo(fx0, fy0 - 0.56); ctx.closePath();
      ctx.fillStyle = COL.cyan; ctx.fill(); ctx.strokeStyle = COL.navy; ctx.lineWidth = 0.035; ctx.stroke();
      ctx.restore();
    }
  }

  _drawPads(ctx, b) {
    const armed = this.ui.armedTower;
    const t = this.time;
    const hydro = this.route.theme === 'hydroponics';
    for (const pad of b.pads) {
      if (pad.towerUid != null) continue;
      const preview = armed && (pad.id === this.ui.previewPadId || pad.id === this.ui.hoverPadId);
      const s = PAD_W * 0.92, h = s / 2;
      const col = armed ? COL.cyan : COL.padGreen;
      const pulse = armed ? 0.5 + 0.5 * Math.sin(t * 5 + pad.x) : 0;
      ctx.save(); ctx.translate(pad.x, pad.y);
      // plate
      ctx.fillStyle = preview ? 'rgba(84,228,255,0.22)' : armed ? 'rgba(84,228,255,0.08)' : 'rgba(10,22,30,0.22)';
      ctx.fillRect(-h, -h * 0.82, s, s * 0.82);
      // corner brackets (dark under-stroke for cel edge, then colour)
      const k = s * 0.26, yh = h * 0.82;
      const brackets = () => {
        ctx.beginPath();
        for (const [cx, cy, dx, dy] of [[-h, -yh, 1, 1], [h, -yh, -1, 1], [-h, yh, 1, -1], [h, yh, -1, -1]]) {
          ctx.moveTo(cx + dx * k, cy); ctx.lineTo(cx, cy); ctx.lineTo(cx, cy + dy * k);
        }
      };
      ctx.lineJoin = 'miter'; ctx.lineCap = 'square';
      brackets(); ctx.strokeStyle = 'rgba(6,14,10,0.7)'; ctx.lineWidth = 0.11; ctx.stroke();
      ctx.strokeStyle = col; ctx.globalAlpha = armed ? 0.7 + 0.3 * pulse : 0.95; ctx.lineWidth = 0.06; ctx.stroke();
      if (armed) { ctx.globalAlpha = 0.25 * pulse; ctx.lineWidth = 0.16; ctx.stroke(); }
      ctx.globalAlpha = 1;
      // icon: biohazard (or "+" on hydroponics)
      ctx.strokeStyle = col; ctx.fillStyle = col; ctx.globalAlpha = armed ? 0.9 : 0.85;
      if (hydro) {
        ctx.lineWidth = 0.08; ctx.beginPath(); ctx.moveTo(-0.17, 0); ctx.lineTo(0.17, 0); ctx.moveTo(0, -0.17); ctx.lineTo(0, 0.17); ctx.stroke();
      } else drawBiohazard(ctx, 0, 0, 0.22);
      ctx.restore();
    }
  }

  _drawActors(ctx, b, dt) {
    // y-sort towers (by pad) and enemies (by feet) together so 3/4 depth reads right
    const list = this._sortBuf || (this._sortBuf = []);
    list.length = 0;
    for (const t of b.towers) list.push({ y: t.y + 0.05, t });
    const seen = this._seenBuf || (this._seenBuf = new Set()); seen.clear();
    for (const e of b.enemies) {
      const p = this._enemyPos(e);
      list.push({ y: p.y, e, p });
      seen.add(e.uid);
    }
    // ghost preview of the armed tower on the previewed pad
    const pv = this.ui.armedTower && (this.ui.previewPadId || this.ui.hoverPadId);
    const pvPad = pv ? b.pads.find((q) => q.id === pv && q.towerUid == null) : null;
    if (pvPad) list.push({ y: pvPad.y + 0.05, ghost: pvPad });
    list.sort((a, c) => a.y - c.y);
    for (const it of list) {
      if (it.t) this._drawTower(ctx, it.t, dt);
      else if (it.e) this._drawEnemy(ctx, it.e, it.p, dt);
      else if (it.ghost) this._drawTowerSprite(ctx, this.ui.armedTower, null, it.ghost.x, it.ghost.y, 1, 0, 0.55 + 0.1 * Math.sin(this.time * 6));
    }
    for (const uid of this.enemyFx.keys()) if (!seen.has(uid)) this.enemyFx.delete(uid);
  }

  _towerKey(towerId, branch) {
    const cos = branch ? null : this.cosmetics?.equipped?.[towerId];
    return this.assets?.tower(towerId, branch, cos);
  }

  _drawTowerSprite(ctx, towerId, branch, x, y, facing, recoil, alpha = 1, squash = 1) {
    const key = this._towerKey(towerId, branch);
    const img = key && this.assets.scaled(key, TOWER_SPRITE * this.px);
    if (!img) return;
    const S = TOWER_SPRITE;
    ctx.save();
    ctx.globalAlpha = alpha;
    ctx.translate(x - facing * recoil * 0.07, y);
    ctx.scale(facing, squash);
    ctx.drawImage(img, -S * 0.5, -S * 0.72, S, S);
    ctx.restore();
  }

  _drawTower(ctx, t, dt) {
    const tf = this._towerFx(t.uid, t.x, t.y);
    tf.towerKey = t.towerId;
    // face current target (cryo uses targets[], others update on fire events)
    if (t.targets?.length) {
      const e = this._enemy(t.targets[0]);
      if (e && Math.abs(e.x - t.x) > 0.25) tf.facing = e.x < t.x ? -1 : 1;
    }
    tf.recoil = Math.max(0, tf.recoil - dt * 9);
    const since = this.time - tf.placedAt;
    // placement snap: drop-in with overshoot squash (0.25 s)
    let squash = 1 + Math.sin(this.time * 2 + tf.phase) * 0.008;
    let dy = 0;
    if (since < 0.28) { const k = since / 0.28; dy = -(1 - k) * (1 - k) * 0.6; squash = k < 0.6 ? 1 : 1 - Math.sin((k - 0.6) / 0.4 * Math.PI) * 0.08; }
    squash -= tf.recoil * 0.05;
    this._drawTowerSprite(ctx, t.towerId, t.branch, t.x, t.y + dy, tf.facing, tf.recoil, 1, squash);
    // upgrade flash: brief white overlay of the new silhouette (skipped with reduced flash)
    const fl = this.time - (tf.flashAt ?? -9);
    if (fl < 0.22 && !this.opt.reducedFlash) {
      const key = this._towerKey(t.towerId, t.branch);
      const img = key && this.assets.tinted?.(key, TOWER_SPRITE * this.px, '#FFFFFF', 0.85);
      if (img) {
        const S = TOWER_SPRITE;
        ctx.save(); ctx.globalAlpha = 0.85 * (1 - fl / 0.22); ctx.translate(t.x, t.y); ctx.scale(tf.facing, 1);
        ctx.drawImage(img, -S * 0.5, -S * 0.72, S, S); ctx.restore();
      }
    }
    // idle emissive pulse (tiny), cryo canister glow while spraying
    if (t.towerId === 'cryo' && t.targets?.length) {
      const m = this._muzzle('cryo', t.x, t.y, tf.facing);
      ctx.save(); ctx.globalCompositeOperation = 'lighter';
      const g = ctx.createRadialGradient(m.x, m.y, 0, m.x, m.y, 0.35);
      g.addColorStop(0, 'rgba(160,240,255,0.7)'); g.addColorStop(1, 'rgba(84,228,255,0)');
      ctx.fillStyle = g; ctx.fillRect(m.x - 0.4, m.y - 0.4, 0.8, 0.8); ctx.restore();
    }
  }

  _drawEnemy(ctx, e, p, dt) {
    const def = CREATURE_DRAW[e.type] || CREATURE_DRAW.skitter;
    let ef = this.enemyFx.get(e.uid);
    if (!ef) { ef = { facing: Math.cos(e.angle ?? 0) < 0 ? -1 : 1, phase: Math.random() * 6, x: p.x, y: p.y, flash: 0, born: this.time, stepSide: 0 }; this.enemyFx.set(e.uid, ef); }
    const mvx = p.x - ef.x, mvy = p.y - ef.y;
    const moved = Math.hypot(mvx, mvy);
    ef.x = p.x; ef.y = p.y;
    if (Math.abs(mvx) > 0.002) ef.facing = mvx < 0 ? -1 : 1;
    else if (Math.abs(Math.cos(e.angle)) > 0.3) ef.facing = Math.cos(e.angle) < 0 ? -1 : 1;
    const frozen = e.frozen;
    const isTitan = e.type === 'breach_titan';
    const stride = isTitan ? 2.2 : e.type === 'skitter' || e.type === 'splitjaw_offspring' ? 9 : 5.5;
    if (!frozen) ef.phase += moved * stride * Math.PI;
    ef.flash = Math.max(0, ef.flash - dt);
    // Titan footsteps: one heavy thud + shake per footfall
    if (isTitan && !frozen) {
      const side = Math.floor(ef.phase / Math.PI);
      if (side !== ef.stepSide) { ef.stepSide = side; this.fx.shake(0.16); this.audio?.play?.('footstep'); this.fx.emit(4, C.DUST, p.x, p.y, { n: 5, speed: 1.2, up: 0.4, life: 0.45, size: 0.12, grav: 1, drag: 3 }); }
    }
    const bob = frozen ? 0 : Math.abs(Math.sin(ef.phase)) * (isTitan ? 0.06 : 0.07);
    const lean = frozen ? 0 : Math.sin(ef.phase * 2) * (isTitan ? 0.015 : 0.035) + clamp(mvy * 4, -0.08, 0.08) * ef.facing * -1;
    const spawnK = clamp((this.time - ef.born) / 0.18, 0, 1);
    const S = def.size * (0.6 + 0.4 * spawnK);
    const key = this.assets.creature(e.type === 'breach_titan' ? 'breach_titan' : e.type, isTitan && e.coreOpen ? 'open' : '');
    const devPx = S * this.px;
    let img;
    if (ef.flash > 0 && !this.opt.reducedFlash) img = this.assets.tinted(key, devPx, '#FFFFFF', 0.55);
    else if (frozen) img = this.assets.tinted(key, devPx, '#8FDFFF', 0.42);
    else if (e.chilled) img = this.assets.tinted(key, devPx, '#A8EEFF', 0.2);
    else img = this.assets.scaled(key, devPx);
    if (!img) return;
    // drop shadow
    ctx.fillStyle = 'rgba(5,10,18,0.22)';
    ctx.beginPath(); ctx.ellipse(p.x + 0.04, p.y + 0.02, S * 0.26, S * 0.075, 0, 0, Math.PI * 2); ctx.fill();
    // slow: subtle drag trail behind the feet
    if (!frozen && e.slow > 0.05 && this.fx.quality > 0.3) {
      const back = ef.facing * -1;
      ctx.strokeStyle = e.chilled ? 'rgba(170,235,255,0.35)' : 'rgba(155,107,232,0.35)'; ctx.lineWidth = 0.05; ctx.lineCap = 'round';
      for (const o of [-0.08, 0.06]) { ctx.beginPath(); ctx.moveTo(p.x + back * S * 0.2, p.y + o); ctx.lineTo(p.x + back * S * (0.38 + e.slow), p.y + o); ctx.stroke(); }
    }
    ctx.save();
    ctx.translate(p.x, p.y - bob);
    ctx.rotate(lean);
    ctx.scale(ef.facing, 1);
    ctx.drawImage(img, -S / 2, -S * def.foot, S, S);
    ctx.restore();
    // Titan core: amber crack/glow pulse while open
    if (isTitan && e.coreOpen) {
      const cx = p.x + ef.facing * S * 0.12, cy = p.y - bob - S * 0.27;
      const pul = 0.6 + 0.4 * Math.sin(this.time * 7);
      const gk = this.assets.fx('core_glow');
      const gi = this.assets.scaled(gk, S * 0.42 * this.px);
      if (gi) { ctx.save(); ctx.globalCompositeOperation = 'lighter'; ctx.globalAlpha = this.opt.reducedFlash ? 0.45 : 0.35 + 0.35 * pul; const r = S * 0.21 * (0.9 + 0.15 * pul); ctx.drawImage(gi, cx - r, cy - r, r * 2, r * 2); ctx.restore(); }
    }
    // frozen: ice shell over the body
    if (frozen && def.shell) {
      const sk = this.assets.fx(def.shell);
      const W = def.shellW;
      const si = this.assets.scaled(sk, W * this.px);
      if (si) {
        const H = W * si.height / si.width;
        const k = ef.freezeAt ? clamp((this.time - ef.freezeAt) / 0.12, 0, 1) : 1;
        ctx.save(); ctx.translate(p.x, p.y + 0.02); ctx.scale(ef.facing * (0.8 + 0.2 * k), 0.8 + 0.2 * k);
        ctx.globalAlpha = 0.92;
        ctx.drawImage(si, -W / 2, -H * 0.84, W, H);
        ctx.restore();
      }
      // thaw warning: shimmer in the last 0.3 s
      if (e.freezeLeft < 0.3 && Math.sin(this.time * 30) > 0 && !this.opt.reducedFlash) {
        ctx.fillStyle = 'rgba(255,255,255,0.12)'; ctx.beginPath(); ctx.ellipse(p.x, p.y - S * 0.25, S * 0.4, S * 0.25, 0, 0, 7); ctx.fill();
      }
    } else if (e.chilled && !frozen && this.fx.quality > 0.2) {
      // chilled: frost sparkle motes
      if (Math.random() < 0.18 * this.fx.quality) this.fx.emit(1, C.ICE, p.x + (Math.random() - 0.5) * S * 0.5, p.y - S * 0.25, { n: 1, speed: 0.2, up: 0.8, life: 0.35, size: 0.05, grav: 0.5 });
      // freeze progress ring on the ground
      if (e.chillProgress > 0.05 && e.type !== 'breach_titan') {
        ctx.strokeStyle = 'rgba(84,228,255,0.85)'; ctx.lineWidth = 0.05;
        ctx.beginPath(); ctx.ellipse(p.x, p.y, S * 0.3, S * 0.11, 0, -Math.PI / 2, -Math.PI / 2 + Math.PI * 2 * e.chillProgress); ctx.stroke();
      }
    }
  }

  _drawBeams(ctx, b, dt) {
    // Cryo: cyan beam with frost sparkles to each target
    for (const t of b.towers) {
      if (t.towerId !== 'cryo' || !t.targets?.length) continue;
      const tf = this._towerFx(t.uid, t.x, t.y);
      const m = this._muzzle('cryo', t.x, t.y, tf.facing);
      for (const uid of t.targets) {
        const e = this._enemy(uid); if (!e) continue;
        const p = this._enemyPos(e);
        const def = CREATURE_DRAW[e.type] || CREATURE_DRAW.skitter;
        const tx = p.x, ty = p.y - def.size * 0.22;
        const fl = 0.85 + 0.15 * Math.sin(this.time * 40 + uid);
        ctx.save(); ctx.lineCap = 'round';
        ctx.globalCompositeOperation = 'lighter';
        ctx.strokeStyle = `rgba(84,228,255,${0.35 * fl})`; ctx.lineWidth = 0.22;
        ctx.beginPath(); ctx.moveTo(m.x, m.y); ctx.lineTo(tx, ty); ctx.stroke();
        ctx.strokeStyle = `rgba(200,248,255,${0.9 * fl})`; ctx.lineWidth = 0.07; ctx.stroke();
        ctx.restore();
        // spray mist at the impact point + sparkles along the beam
        ctx.save(); ctx.globalCompositeOperation = 'lighter';
        const g = ctx.createRadialGradient(tx, ty, 0, tx, ty, 0.45);
        g.addColorStop(0, 'rgba(220,250,255,0.55)'); g.addColorStop(1, 'rgba(84,228,255,0)');
        ctx.fillStyle = g; ctx.fillRect(tx - 0.5, ty - 0.5, 1, 1); ctx.restore();
        if (Math.random() < 0.5 * this.fx.quality) {
          const k = Math.random();
          this.fx.emit(1, Math.random() < 0.5 ? C.ICE : C.WHITE, lerp(m.x, tx, k), lerp(m.y, ty, k), { n: 1, speed: 0.4, up: 0.3, life: 0.25, size: 0.045, grav: 0, z: 0 });
        }
      }
    }
    // Bolt shots: a bright bolt head flies muzzle → target over `travel` s with a short cyan trail
    // (impact sparks are spawned by the `hit` event when the shot lands)
    for (let i = this.tracers.length - 1; i >= 0; i--) {
      const tr = this.tracers[i];
      tr.age += dt;
      if (tr.age > tr.dur + (tr.fly ? 0.04 : 0)) { this.tracers.splice(i, 1); continue; }
      const e = this._enemy(tr.target);
      if (e) { const p = this._enemyPos(e); tr.x1 = p.x; tr.y1 = p.y - (CREATURE_DRAW[e.type]?.size || 1) * 0.22; }
      ctx.save(); ctx.lineCap = 'round'; ctx.globalCompositeOperation = 'lighter';
      if (tr.fly) {
        const k = clamp(tr.age / tr.dur, 0, 1), k0 = clamp(k - 0.35, 0, 1);
        const hx = lerp(tr.x0, tr.x1, k), hy = lerp(tr.y0, tr.y1, k), qx = lerp(tr.x0, tr.x1, k0), qy = lerp(tr.y0, tr.y1, k0);
        ctx.strokeStyle = 'rgba(84,228,255,0.55)'; ctx.lineWidth = 0.13;
        ctx.beginPath(); ctx.moveTo(qx, qy); ctx.lineTo(hx, hy); ctx.stroke();
        ctx.strokeStyle = 'rgba(255,255,255,0.95)'; ctx.lineWidth = 0.05; ctx.stroke();
        ctx.fillStyle = 'rgba(235,252,255,0.95)'; ctx.beginPath(); ctx.arc(hx, hy, 0.07, 0, Math.PI * 2); ctx.fill();
      } else {
        const k = 1 - tr.age / tr.dur;
        ctx.strokeStyle = `rgba(84,228,255,${0.45 * k})`; ctx.lineWidth = 0.13;
        ctx.beginPath(); ctx.moveTo(tr.x0, tr.y0); ctx.lineTo(tr.x1, tr.y1); ctx.stroke();
        ctx.strokeStyle = `rgba(255,255,255,${k})`; ctx.lineWidth = 0.04; ctx.stroke();
      }
      ctx.restore();
    }
  }

  _drawShells(ctx, b) {
    const travel = TOWERS.mortar?.attack?.travel || 0.35;
    for (const sh of b.shells || []) {
      const t = clamp(sh.t + this.alpha * DT / travel, 0, 1);
      const d = Math.hypot(sh.x - sh.fromX, sh.y - sh.fromY);
      const arc = 1.2 + d * 0.22;
      const sx = lerp(sh.fromX, sh.x, t), sy = lerp(sh.fromY - 1.3, sh.y, t) - 4 * t * (1 - t) * arc;
      // target marker on the ground
      ctx.save();
      ctx.strokeStyle = `rgba(255,154,61,${0.35 + 0.4 * t})`; ctx.lineWidth = 0.05; ctx.setLineDash([0.12, 0.1]);
      ctx.beginPath(); ctx.ellipse(sh.x, sh.y, (sh.radius || 1.4) * (1.1 - 0.3 * t), (sh.radius || 1.4) * (1.1 - 0.3 * t), 0, 0, Math.PI * 2); ctx.stroke();
      ctx.setLineDash([]);
      // trail
      ctx.strokeStyle = 'rgba(255,190,110,0.5)'; ctx.lineWidth = 0.07; ctx.lineCap = 'round';
      ctx.beginPath();
      for (let k = Math.max(0, t - 0.25); k <= t; k += 0.05) { const x = lerp(sh.fromX, sh.x, k), y = lerp(sh.fromY - 1.3, sh.y, k) - 4 * k * (1 - k) * arc; k === Math.max(0, t - 0.25) ? ctx.moveTo(x, y) : ctx.lineTo(x, y); }
      ctx.stroke();
      // shell
      ctx.fillStyle = '#2A3240'; ctx.strokeStyle = COL.navy; ctx.lineWidth = 0.035;
      ctx.beginPath(); ctx.arc(sx, sy, 0.11, 0, Math.PI * 2); ctx.fill(); ctx.stroke();
      ctx.fillStyle = COL.amber; ctx.beginPath(); ctx.arc(sx - 0.03, sy - 0.03, 0.045, 0, Math.PI * 2); ctx.fill();
      ctx.restore();
    }
  }

  _drawRanges(ctx, b, layer) {
    const ring = (x, y, r, strong, coverage) => {
      if (layer === 'under') {
        ctx.save();
        ctx.fillStyle = strong ? 'rgba(84,228,255,0.07)' : 'rgba(84,228,255,0.04)';
        ctx.beginPath(); ctx.arc(x, y, r, 0, Math.PI * 2); ctx.fill();
        if (coverage && this._lanePath) { // coverage tint: the lane inside range lights up
          ctx.clip();
          ctx.strokeStyle = 'rgba(84,228,255,0.22)'; ctx.lineWidth = (this.route.laneWidth || 0.95) * 0.9; ctx.lineJoin = 'round';
          ctx.stroke(this._lanePath);
        }
        ctx.restore();
        return;
      }
      ctx.save();
      ctx.lineWidth = 0.09; ctx.strokeStyle = 'rgba(8,20,30,0.55)';
      ctx.beginPath(); ctx.arc(x, y, r, 0, Math.PI * 2); ctx.stroke();
      ctx.setLineDash([0.22, 0.14]); ctx.lineDashOffset = -this.time * 0.3;
      ctx.strokeStyle = strong ? 'rgba(130,236,255,0.95)' : 'rgba(84,228,255,0.55)'; ctx.lineWidth = 0.05; ctx.stroke();
      ctx.restore();
    };
    const sel = this.ui.selectedTowerUid != null ? b.towers.find((t) => t.uid === this.ui.selectedTowerUid) : null;
    if (sel) ring(sel.x, sel.y, sel.range, true, true);
    if (this.ui.showRanges) for (const t of b.towers) if (t !== sel) ring(t.x, t.y, t.range, false, false);
    const pv = this.ui.armedTower && (this.ui.previewPadId || this.ui.hoverPadId);
    const pad = pv ? b.pads.find((q) => q.id === pv && q.towerUid == null) : null;
    if (pad) ring(pad.x, pad.y, TOWERS[this.ui.armedTower]?.range || 3, true, true);
  }

  _drawSelection(ctx, b) {
    const sel = this.ui.selectedTowerUid != null ? b.towers.find((t) => t.uid === this.ui.selectedTowerUid) : null;
    if (!sel) return;
    // cyan corner brackets framing the tower body (art book p.5)
    const x0 = sel.x - 0.75, x1 = sel.x + 0.75, y0 = sel.y - 1.45, y1 = sel.y + 0.5;
    const k = 0.3, pul = 0.75 + 0.25 * Math.sin(this.time * 5);
    ctx.save(); ctx.lineCap = 'square'; ctx.lineJoin = 'miter';
    ctx.beginPath();
    for (const [cx, cy, dx, dy] of [[x0, y0, 1, 1], [x1, y0, -1, 1], [x0, y1, 1, -1], [x1, y1, -1, -1]]) { ctx.moveTo(cx + dx * k, cy); ctx.lineTo(cx, cy); ctx.lineTo(cx, cy + dy * k); }
    ctx.strokeStyle = 'rgba(6,16,26,0.7)'; ctx.lineWidth = 0.13; ctx.stroke();
    ctx.strokeStyle = COL.cyan; ctx.globalAlpha = pul; ctx.lineWidth = 0.07; ctx.stroke();
    ctx.restore();
  }

  _drawBars(ctx, b) {
    const font = (px) => `italic 700 ${px}px "SZ Display", "Chakra Petch", "Rajdhani", Impact, sans-serif`;
    for (const e of b.enemies) {
      const isTitan = e.type === 'breach_titan';
      if (!isTitan && e.hp >= e.maxHp - 1e-6) continue;
      const def = CREATURE_DRAW[e.type] || CREATURE_DRAW.skitter;
      const p = this._enemyPos(e);
      const f = clamp(e.hp / e.maxHp, 0, 1);
      if (isTitan) { this._drawBossPlate(ctx, e, p, def, f, font); continue; }
      const w = def.bar, h = 0.09;
      const minY = Math.max(0.05, (this.layout?.overlay?.top ?? 0) + 0.1);
      const x = p.x - w / 2, y = Math.max(minY, p.y - def.size * 0.62);
      ctx.fillStyle = COL.navy; ctx.fillRect(x - 0.035, y - 0.035, w + 0.07, h + 0.07);
      ctx.fillStyle = '#2A3442'; ctx.fillRect(x, y, w, h);
      ctx.fillStyle = f > 0.5 ? '#B5F23D' : f > 0.25 ? '#FFBA49' : '#FF4D5E';
      ctx.fillRect(x, y, w * f, h);
      ctx.fillStyle = 'rgba(255,255,255,0.25)'; ctx.fillRect(x, y, w * f, h * 0.35);
    }
  }

  /** Breach Titan: name plate with a short health bar and, while the core is open, an amber CORE OPEN tag
   *  with a leader line to the glowing core (art book p.7). Kept below the top strip. */
  _drawBossPlate(ctx, e, p, def, f, font) {
    const B = this.route?.board || { w: 16, h: 9 };
    const pw = 2.5, ph = 0.6, tagH = 0.36;
    const top = Math.max(0.08, (this.layout?.overlay?.top ?? 0) + 0.1) + (e.coreOpen ? tagH + 0.08 : 0);
    const px = clamp(p.x - pw / 2, 0.1, B.w - pw - 0.1);
    const py = Math.max(top, p.y - def.size * 0.95 - ph);
    const chamfer = (x, y, w, h, c) => { ctx.beginPath(); ctx.moveTo(x + c, y); ctx.lineTo(x + w - c, y); ctx.lineTo(x + w, y + h / 2); ctx.lineTo(x + w - c, y + h); ctx.lineTo(x + c, y + h); ctx.lineTo(x, y + h / 2); ctx.closePath(); };
    ctx.save();
    chamfer(px, py, pw, ph, 0.18);
    ctx.fillStyle = 'rgba(10,18,28,0.92)'; ctx.fill(); ctx.strokeStyle = COL.amber; ctx.lineWidth = 0.045; ctx.stroke();
    ctx.fillStyle = '#FFFFFF'; ctx.font = font(0.24); ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
    ctx.fillText('BREACH TITAN', px + pw / 2, py + 0.2, pw - 0.4);
    const bx = px + 0.28, bw = pw - 0.56, by = py + 0.38, bh = 0.11;
    ctx.fillStyle = '#2A3442'; ctx.fillRect(bx, by, bw, bh);
    ctx.fillStyle = '#FF4D5E'; ctx.fillRect(bx, by, bw * f, bh);
    ctx.fillStyle = 'rgba(255,255,255,0.25)'; ctx.fillRect(bx, by, bw * f, bh * 0.4);
    if (e.coreOpen) {
      const tw = 1.7, tx = px + pw / 2 - tw / 2, ty = py - tagH - 0.06;
      chamfer(tx, ty, tw, tagH, 0.12);
      const pul = this.opt.reducedFlash ? 0 : 0.5 + 0.5 * Math.sin(this.time * 9);
      ctx.fillStyle = `rgba(${26 + 60 * pul | 0},${20 + 30 * pul | 0},8,1)`; ctx.fill(); ctx.strokeStyle = COL.amber; ctx.lineWidth = 0.04 + 0.03 * pul; ctx.stroke();
      ctx.fillStyle = COL.amber; ctx.font = font(0.21);
      ctx.fillText('⚠ CORE OPEN', tx + tw / 2, ty + tagH / 2 + 0.01, tw - 0.2);
      // leader line from the plate to the chest core
      const ef = this.enemyFx.get(e.uid);
      const cx = p.x + (ef?.facing ?? 1) * def.size * 0.12, cy = p.y - def.size * 0.3;
      ctx.strokeStyle = COL.amber; ctx.lineWidth = 0.035;
      ctx.beginPath(); ctx.moveTo(px + pw / 2, py + ph); ctx.lineTo(cx, cy); ctx.stroke();
      ctx.fillStyle = COL.amber; ctx.beginPath(); ctx.arc(cx, cy, 0.06, 0, Math.PI * 2); ctx.fill();
    }
    ctx.restore();
  }

  _drawTransients(ctx, dt) {
    for (let i = this.transients.length - 1; i >= 0; i--) {
      const tr = this.transients[i];
      tr.age += dt;
      if (tr.age >= tr.dur) { this.transients.splice(i, 1); continue; }
      const k = tr.age / tr.dur;
      if (tr.kind === 'crouch') {
        const def = CREATURE_DRAW.splitjaw;
        const key = this.assets.creature('splitjaw', 'crouch');
        const img = this.assets.scaled(key, def.size * this.px);
        if (!img) continue;
        const S = def.size;
        const sq = 1 - 0.18 * Math.sin(k * Math.PI);
        ctx.save(); ctx.translate(tr.x, tr.y); ctx.scale(tr.facing * (1 + (1 - sq) * 0.5), sq);
        ctx.globalAlpha = k > 0.75 ? (1 - k) / 0.25 : 1;
        ctx.drawImage(img, -S / 2, -S * def.foot, S, S); ctx.restore();
      } else if (tr.kind === 'callout') {
        const pop = k < 0.12 ? k / 0.12 : 1;
        const a = k > 0.8 ? (1 - k) / 0.2 : 1;
        ctx.save(); ctx.globalAlpha = a; ctx.translate(tr.x, tr.y - k * 0.15); ctx.scale(0.8 + 0.2 * pop, 0.8 + 0.2 * pop);
        ctx.font = 'italic 700 0.34px "SZ Display", "Chakra Petch", "Rajdhani", Impact, sans-serif';
        const tw = ctx.measureText(tr.text).width + 0.5, th = 0.52;
        ctx.beginPath(); ctx.moveTo(-tw / 2 + 0.14, -th / 2); ctx.lineTo(tw / 2, -th / 2); ctx.lineTo(tw / 2 - 0.14, th / 2); ctx.lineTo(0.12, th / 2); ctx.lineTo(0, th / 2 + 0.18); ctx.lineTo(-0.12, th / 2); ctx.lineTo(-tw / 2, th / 2); ctx.closePath();
        ctx.fillStyle = 'rgba(10,22,36,0.92)'; ctx.fill(); ctx.strokeStyle = COL.cyan; ctx.lineWidth = 0.045; ctx.stroke();
        ctx.fillStyle = '#FFFFFF'; ctx.textAlign = 'center'; ctx.textBaseline = 'middle'; ctx.fillText(tr.text, 0, 0.02);
        ctx.restore();
      }
    }
  }

  _drawIncoming(ctx, b) {
    const inc = (b.incoming || []).filter((q) => q.eta <= 3 && q.eta >= 0);
    if (!inc.length || !this.route) return;
    const q = inc[0];
    const p = pointAt(this.route, 1.6);
    const ang = p.angle;
    const nx = -Math.sin(ang), ny = Math.cos(ang);
    // place the tag on the board side of the lane, just past the gate
    const x = p.x + nx * 1.1 * (ny > 0 ? 1 : -1), y = p.y + ny * 1.1 * (ny > 0 ? 1 : -1);
    const pul = 0.7 + 0.3 * Math.sin(this.time * 8);
    ctx.save();
    // amber arrow pointing along the entry direction
    ctx.translate(p.x, p.y); ctx.rotate(ang);
    ctx.globalAlpha = this.opt.reducedFlash ? 0.9 : pul;
    ctx.beginPath(); ctx.moveTo(-0.45, -0.32); ctx.lineTo(0.15, -0.32); ctx.lineTo(0.15, -0.5); ctx.lineTo(0.6, 0); ctx.lineTo(0.15, 0.5); ctx.lineTo(0.15, 0.32); ctx.lineTo(-0.45, 0.32); ctx.closePath();
    ctx.fillStyle = COL.amber; ctx.fill(); ctx.strokeStyle = COL.navy; ctx.lineWidth = 0.06; ctx.stroke();
    ctx.restore();
    if (!this.opt.incomingLabel) return;
    ctx.save();
    const label = `INCOMING ${q.count > 1 ? q.count + '× ' : ''}${String(q.type).replace('_', ' ').toUpperCase()}`;
    const eta = `${Math.ceil(q.eta)}s`;
    ctx.font = 'italic 700 0.26px "SZ Display", "Chakra Petch", "Rajdhani", Impact, sans-serif';
    const tw = Math.max(ctx.measureText(label).width, 0.8) + 0.4, th = 0.72;
    const lx = clamp(x - tw / 2, 0.1, this.route.board.w - tw - 0.1), ly = y - th / 2;
    ctx.beginPath(); ctx.moveTo(lx + 0.15, ly); ctx.lineTo(lx + tw, ly); ctx.lineTo(lx + tw - 0.15, ly + th); ctx.lineTo(lx, ly + th); ctx.closePath();
    ctx.fillStyle = 'rgba(26,18,6,0.92)'; ctx.fill(); ctx.strokeStyle = COL.amber; ctx.lineWidth = 0.05; ctx.stroke();
    ctx.fillStyle = COL.amber; ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
    ctx.fillText(label, lx + tw / 2, ly + 0.22);
    ctx.font = 'italic 700 0.3px "SZ Display", "Chakra Petch", "Rajdhani", Impact, sans-serif'; ctx.fillStyle = '#FFFFFF';
    ctx.fillText(eta, lx + tw / 2, ly + 0.52);
    ctx.restore();
  }

  // ------------------------------------------------------------------ mini mode (rival preview)
  _drawMini() {
    const ctx = this.ctx, L = this.layout;
    ctx.setTransform(1, 0, 0, 1, 0, 0);
    ctx.fillStyle = '#0D1826'; ctx.fillRect(0, 0, L.pxW, L.pxH);
    if (!this.route) return;
    this._worldTransform(ctx, false);
    const r = this.route, B = r.board;
    ctx.fillStyle = '#16263A'; ctx.fillRect(0.2, 0.2, B.w - 0.4, B.h - 0.4);
    ctx.strokeStyle = 'rgba(84,228,255,0.35)'; ctx.lineWidth = 0.12; ctx.strokeRect(0.2, 0.2, B.w - 0.4, B.h - 0.4);
    const path = roundedPath(r.path, 0.9);
    ctx.lineJoin = 'round'; ctx.lineCap = 'round';
    ctx.strokeStyle = '#0A121C'; ctx.lineWidth = 1.25; ctx.stroke(path);
    ctx.strokeStyle = '#8D9BAD'; ctx.lineWidth = 1.0; ctx.stroke(path);
    const a = r.path[0], z = r.path[r.path.length - 1];
    ctx.fillStyle = '#FF4D5E'; ctx.fillRect(a[0] - 0.45, a[1] - 0.45, 0.9, 0.9);
    ctx.fillStyle = COL.cyan; ctx.fillRect(z[0] - 0.45, z[1] - 0.45, 0.9, 0.9);
    const b = this._board();
    for (const pad of (b?.pads || r.pads)) {
      ctx.beginPath(); ctx.arc(pad.x, pad.y, pad.towerUid != null ? 0.42 : 0.26, 0, Math.PI * 2);
      ctx.fillStyle = pad.towerUid != null ? COL.cyan : 'rgba(255,255,255,0.55)'; ctx.fill();
    }
    for (const e of b?.enemies || []) {
      const p = this._enemyPos(e);
      const big = e.type === 'breach_titan' ? 0.6 : e.type === 'hull_crawler' ? 0.38 : 0.3;
      ctx.beginPath(); ctx.arc(p.x, p.y, big, 0, Math.PI * 2);
      ctx.fillStyle = e.frozen ? '#BFF3FF' : e.origin === 'send' ? COL.amber : e.type === 'skitter' ? COL.lime : COL.violet; ctx.fill();
      ctx.strokeStyle = '#0A121C'; ctx.lineWidth = 0.1; ctx.stroke();
    }
  }
}

function drawBiohazard(ctx, x, y, r) {
  ctx.save(); ctx.translate(x, y);
  ctx.lineWidth = r * 0.22;
  for (let i = 0; i < 3; i++) {
    const a = -Math.PI / 2 + i * (Math.PI * 2 / 3);
    ctx.beginPath(); ctx.arc(Math.cos(a) * r * 0.5, Math.sin(a) * r * 0.5, r * 0.48, a + 0.95, a - 0.95 + Math.PI * 2); ctx.stroke();
  }
  ctx.beginPath(); ctx.arc(0, 0, r * 0.62, 0, Math.PI * 2); ctx.lineWidth = r * 0.12; ctx.stroke();
  ctx.beginPath(); ctx.arc(0, 0, r * 0.18, 0, Math.PI * 2); ctx.fill();
  ctx.restore();
}
