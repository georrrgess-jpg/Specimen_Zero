// Touch-first board input. Pointer events only (no click/touch handlers → no double fire).
//   const input = new BoardInput({ canvas, renderer, onPadTap, onTowerTap, onBackgroundTap, onHover });
//   input.hitTest(cssX, cssY) → { kind:'pad'|'tower'|'background', padId?, towerUid?, dist }
// Rules: hit radius = max(24 css px, 0.9 tile); nearest target wins; drags (>12 px) and
// multi-touch are ignored; the same target can't fire twice within 250 ms.

export class BoardInput {
  constructor({ canvas, renderer, onPadTap, onTowerTap, onBackgroundTap, onHover, minRadiusPx = 24, radiusTiles = 0.9, dragPx = 12 } = {}) {
    this.canvas = canvas;
    this.renderer = renderer;
    this.cb = { onPadTap, onTowerTap, onBackgroundTap, onHover };
    this.minR = minRadiusPx; this.rT = radiusTiles; this.dragPx = dragPx;
    this.active = new Map(); // pointerId -> {x,y,t,cancel}
    this.lastFire = { key: '', t: 0 };
    this.enabled = true;
    canvas.style.touchAction = 'none';
    canvas.style.userSelect = 'none';
    canvas.style.webkitUserSelect = 'none';
    canvas.style.webkitTapHighlightColor = 'transparent';
    this._down = (e) => this.down(e);
    this._move = (e) => this.move(e);
    this._up = (e) => this.up(e);
    this._cancel = (e) => this.active.delete(e.pointerId);
    this._ctx = (e) => e.preventDefault();
    canvas.addEventListener('pointerdown', this._down);
    canvas.addEventListener('pointermove', this._move);
    canvas.addEventListener('pointerup', this._up);
    canvas.addEventListener('pointercancel', this._cancel);
    canvas.addEventListener('pointerleave', (e) => { if (e.pointerType === 'mouse') this.cb.onHover?.(null); });
    canvas.addEventListener('contextmenu', this._ctx);
  }

  destroy() {
    const c = this.canvas;
    c.removeEventListener('pointerdown', this._down); c.removeEventListener('pointermove', this._move);
    c.removeEventListener('pointerup', this._up); c.removeEventListener('pointercancel', this._cancel);
    c.removeEventListener('contextmenu', this._ctx);
  }

  _local(e) {
    const r = this.canvas.getBoundingClientRect();
    return { x: e.clientX - r.left, y: e.clientY - r.top };
  }

  down(e) {
    if (!this.enabled) return;
    if (e.pointerType === 'mouse' && e.button !== 0) return;
    const p = this._local(e);
    this.active.set(e.pointerId, { x: p.x, y: p.y, t: performance.now(), cancel: false });
    if (this.active.size > 1) for (const a of this.active.values()) a.cancel = true; // multi-touch → ignore all
    try { this.canvas.setPointerCapture(e.pointerId); } catch { /* */ }
    e.preventDefault();
  }

  move(e) {
    const p = this._local(e);
    const a = this.active.get(e.pointerId);
    if (a && Math.hypot(p.x - a.x, p.y - a.y) > this.dragPx) a.cancel = true;
    if (e.pointerType === 'mouse' && !a) this.cb.onHover?.(this.hitTest(p.x, p.y));
  }

  up(e) {
    const a = this.active.get(e.pointerId);
    this.active.delete(e.pointerId);
    if (!a || a.cancel || !this.enabled) return;
    const p = this._local(e);
    if (Math.hypot(p.x - a.x, p.y - a.y) > this.dragPx) return;
    e.preventDefault();
    this.fire(this.hitTest(p.x, p.y));
  }

  fire(hit) {
    const key = hit.kind + ':' + (hit.padId || hit.towerUid || '');
    const now = performance.now();
    if (key === this.lastFire.key && now - this.lastFire.t < 250) return;
    this.lastFire = { key, t: now };
    if (hit.kind === 'tower') this.cb.onTowerTap?.(hit.towerUid, hit);
    else if (hit.kind === 'pad') this.cb.onPadTap?.(hit.padId, hit);
    else this.cb.onBackgroundTap?.(hit);
  }

  /** Hit-test css px (canvas-local) against pads/towers of the renderer's current board. */
  hitTest(sx, sy) {
    const R = this.renderer;
    const L = R.layout;
    if (!L) return { kind: 'background' };
    const w = { x: (sx - L.ox) / L.scale, y: (sy - L.oy) / L.scale };
    const rad = Math.max(this.minR / L.scale, this.rT); // tiles
    let best = null;
    for (const pad of R.padsForHit()) {
      let d = Math.hypot(w.x - pad.x, w.y - pad.y);
      if (pad.towerUid != null) { // tower body rises ~1.3 tiles above its pad: tap anywhere on it
        const dy = w.y - pad.y;
        if (dy < 0 && dy > -1.4 && Math.abs(w.x - pad.x) < 0.65) d = Math.min(d, Math.abs(w.x - pad.x) * 0.8);
      }
      if (d <= rad && (!best || d < best.dist)) best = { pad, dist: d };
    }
    if (!best) return { kind: 'background', x: w.x, y: w.y };
    if (best.pad.towerUid != null) return { kind: 'tower', towerUid: best.pad.towerUid, padId: best.pad.id, dist: best.dist };
    return { kind: 'pad', padId: best.pad.id, dist: best.dist };
  }
}
