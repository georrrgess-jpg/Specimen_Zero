// Fallback board view (SVG + sprite overlay). The RENDER lane's canvas replaces this inside #board-host;
// it exists so the gallery/screenshots show composition and so a match stays playable before render lands.
// Same projection as src/render/layout.js: one uniform scale, 16x9 tiles == the 16:9 arena backdrop.

import { sprite, cosmeticVariant, firstAvailable } from './assets.js';

const sceneCache = new Map();
function resolveScene(name) {
  if (!sceneCache.has(name)) sceneCache.set(name, firstAvailable([`assets/scenes/${name}.webp`, `assets/scenes/${name}.png`]));
  return sceneCache.get(name);
}
import { routePoints } from './minimap.js';

const NS = 'http://www.w3.org/2000/svg';
export const SQ = 1;
const s = (tag, attrs) => {
  const e = document.createElementNS(NS, tag);
  for (const [k, v] of Object.entries(attrs)) e.setAttribute(k, v);
  return e;
};

export class BoardPreview {
  constructor(route, { onPad, onTower, crop } = {}) {
    this.route = route;
    this.onPad = onPad;
    this.onTower = onTower;
    this.W = route.board?.w ?? 16;
    this.H = (route.board?.h ?? 9) * SQ;
    this.crop = crop || null; // {x,y,w,h} in projected units
    this.el = document.createElement('div');
    this.el.className = 'board-preview';
    this.stage = document.createElement('div');
    this.stage.className = 'bp-stage';
    this.el.append(this.stage);
    this.svg = s('svg', { class: 'bp-svg', viewBox: this.viewBox(), preserveAspectRatio: 'none' });
    this.layer = document.createElement('div');
    this.layer.className = 'bp-layer';
    this.stage.append(this.svg, this.layer);
    this.drawStatic();
    this.sprites = new Map();
    this.ro = new ResizeObserver(() => this.fit());
    this.ro.observe(this.el);
  }

  viewBox() {
    const c = this.crop;
    return c ? `${c.x} ${c.y} ${c.w} ${c.h}` : `0 0 ${this.W} ${this.H}`;
  }

  fit() {
    const r = this.el.getBoundingClientRect();
    const vw = this.crop ? this.crop.w : this.W;
    const vh = this.crop ? this.crop.h : this.H;
    const k = this.cover ? Math.max(r.width / vw, r.height / vh) : Math.min(r.width / vw, r.height / vh);
    this.stage.style.width = `${vw * k}px`;
    this.stage.style.height = `${vh * k}px`;
  }

  // percentage position of a tile point inside the stage
  pos(x, y) {
    const c = this.crop || { x: 0, y: 0, w: this.W, h: this.H };
    return { left: ((x - c.x) / c.w) * 100, top: ((y * SQ - c.y) / c.h) * 100 };
  }

  drawStatic() {
    const { svg, W, H } = this;
    const defs = s('defs', {});
    const pat = s('pattern', { id: 'bpfloor', width: 1, height: SQ, patternUnits: 'userSpaceOnUse' });
    pat.append(s('rect', { width: 1, height: SQ, fill: '#3A4B5F' }), s('path', { d: `M1 0H0V${SQ}`, fill: 'none', stroke: '#2C3A4B', 'stroke-width': 0.05 }));
    const pat2 = s('pattern', { id: 'bpwall', width: 0.5, height: 0.5, patternUnits: 'userSpaceOnUse' });
    pat2.append(s('rect', { width: 0.5, height: 0.5, fill: '#1F2B3A' }), s('path', { d: 'M0 0.5L0.5 0', stroke: '#26354A', 'stroke-width': 0.08 }));
    defs.append(pat, pat2);
    svg.append(defs);
    svg.append(s('rect', { x: -2, y: -2, width: W + 4, height: H + 4, fill: 'url(#bpwall)' }));
    svg.append(s('rect', { x: 0.2, y: 0.6, width: W - 0.4, height: H - 0.8, fill: 'url(#bpfloor)', stroke: '#1A2533', 'stroke-width': 0.1 }));
    // back wall band
    svg.append(s('rect', { x: 0, y: 0, width: W, height: 0.75, fill: '#263548' }));
    svg.append(s('rect', { x: 0, y: 0.7, width: W, height: 0.06, fill: '#54E4FF', opacity: 0.25 }));
    // arena backdrop art (route-free) when available
    const theme = this.route.theme || this.route.id;
    const art = s('image', { x: 0, y: 0, width: W, height: H, preserveAspectRatio: 'xMidYMid slice' });
    resolveScene(`arenas/${theme}`).then((url) => url && art.setAttribute('href', url));
    svg.append(art);

    const pts = routePoints(this.route).map((p) => ({ x: p.x, y: p.y * SQ }));
    const d = 'M' + pts.map((p) => `${p.x} ${p.y}`).join(' L');
    const lw = this.route.laneWidth ?? 0.95;
    svg.append(s('path', { d, fill: 'none', stroke: '#1B2533', 'stroke-width': lw + 0.24, 'stroke-linejoin': 'round' }));
    svg.append(s('path', { d, fill: 'none', stroke: '#8E9CAE', 'stroke-width': lw + 0.1, 'stroke-linejoin': 'round' }));
    svg.append(s('path', { d, fill: 'none', stroke: '#BFCBD9', 'stroke-width': lw - 0.06, 'stroke-linejoin': 'round' }));
    svg.append(s('path', { d, fill: 'none', stroke: '#E6EDF5', 'stroke-width': 0.06, 'stroke-dasharray': '0.35 0.3', opacity: 0.9 }));

    // gates
    const e0 = pts[0], e1 = pts[pts.length - 1];
    svg.append(s('rect', { x: e0.x - 0.8, y: e0.y - 0.75, width: 1.6, height: 0.7, fill: '#2A3A4D', stroke: '#0B1420', 'stroke-width': 0.06 }));
    svg.append(s('rect', { x: e0.x - 0.6, y: e0.y - 0.2, width: 1.2, height: 0.12, fill: '#FF4B5C' }));
    svg.append(s('rect', { x: e1.x - 0.1, y: e1.y - 0.8, width: 1.4, height: 1.3, fill: '#2A3A4D', stroke: '#0B1420', 'stroke-width': 0.06 }));
    svg.append(s('rect', { x: e1.x + 0.05, y: e1.y - 0.55, width: 1.1, height: 0.85, fill: '#54E4FF', opacity: 0.55 }));

    this.rangeLayer = s('g', {});
    svg.append(this.rangeLayer);

    // pads
    for (const p of this.route.pads || []) {
      const y = p.y * SQ;
      const g = s('g', { class: 'bp-pad', 'data-pad': p.id });
      const r = 0.55;
      const oct = [];
      for (let i = 0; i < 8; i++) {
        const a = Math.PI / 8 + (i * Math.PI) / 4;
        oct.push(`${p.x + Math.cos(a) * r} ${y + Math.sin(a) * r * SQ}`);
      }
      g.append(s('path', { d: 'M' + oct.join(' L') + 'Z', fill: '#2A3A4D', stroke: '#0B1420', 'stroke-width': 0.06 }));
      g.append(s('path', { d: 'M' + oct.join(' L') + 'Z', fill: 'none', stroke: '#B5F23D', 'stroke-width': 0.05, 'stroke-dasharray': '0.12 0.1', opacity: 0.75, transform: `translate(${p.x} ${y}) scale(0.78) translate(${-p.x} ${-y})` }));
      svg.append(g);
    }
  }

  update(view, ui = {}) {
    const b = view?.boards?.[ui.boardIndex ?? 0];
    if (!b) return;
    const seen = new Set();
    for (const t of b.towers || []) {
      const key = `t${t.uid}`;
      seen.add(key);
      let el = this.sprites.get(key);
      if (!el) {
        el = document.createElement('button');
        el.type = 'button';
        el.className = 'bp-tower';
        el.setAttribute('aria-label', `${t.towerId} tower`);
        el.append(sprite('tower', t.towerId, { variant: cosmeticVariant(t.towerId, ui.equipped?.[t.towerId]) }));
        if (this.onTower) el.addEventListener('click', () => this.onTower(t.uid));
        this.layer.append(el);
        this.sprites.set(key, el);
      }
      const p = this.pos(t.x, t.y);
      el.style.left = `${p.left}%`; el.style.top = `${p.top}%`;
      el.classList.toggle('selected', ui.selectedTower === t.uid);
    }
    for (const e of b.enemies || []) {
      const key = `e${e.uid}`;
      seen.add(key);
      let el = this.sprites.get(key);
      if (!el) {
        el = document.createElement('div');
        el.className = `bp-enemy bp-${e.type}`;
        el.append(sprite('creature', e.type));
        this.layer.append(el);
        this.sprites.set(key, el);
      }
      const p = this.pos(e.x, e.y);
      el.style.left = `${p.left}%`; el.style.top = `${p.top}%`;
      el.classList.toggle('frozen', !!e.frozen);
    }
    for (const p of b.pads || []) {
      if (p.towerUid != null) continue;
      const key = `p${p.id}`;
      if (!this.onPad) continue;
      seen.add(key);
      let el = this.sprites.get(key);
      if (!el) {
        el = document.createElement('button');
        el.type = 'button';
        el.className = 'bp-padhit';
        el.setAttribute('aria-label', `Build pad ${p.id}`);
        el.addEventListener('click', () => this.onPad(p.id));
        this.layer.append(el);
        this.sprites.set(key, el);
      }
      const q = this.pos(p.x, p.y);
      el.style.left = `${q.left}%`; el.style.top = `${q.top}%`;
      el.classList.toggle('armed', !!ui.selectedCard);
      el.classList.toggle('pending', ui.pendingPad === p.id);
    }
    for (const [k, el] of this.sprites) if (!seen.has(k)) { el.remove(); this.sprites.delete(k); }

    // range ring for selection / pending placement
    while (this.rangeLayer.firstChild) this.rangeLayer.firstChild.remove();
    let ring = null;
    if (ui.selectedTower != null) {
      const t = b.towers.find((x) => x.uid === ui.selectedTower);
      if (t) ring = { x: t.x, y: t.y, r: t.range };
    } else if (ui.pendingPad && ui.selectedCard) {
      const p = b.pads.find((x) => x.id === ui.pendingPad);
      if (p) ring = { x: p.x, y: p.y, r: ui.cardRange ?? 4 };
      if (p) {
        const ghost = sprite('tower', ui.selectedCard, { cls: 'bp-ghost' });
        const q = this.pos(p.x, p.y);
        const wrap = document.createElement('div');
        wrap.className = 'bp-tower ghost';
        wrap.style.left = `${q.left}%`; wrap.style.top = `${q.top}%`;
        wrap.append(ghost);
        this.layer.querySelector('.bp-tower.ghost')?.remove();
        this.layer.append(wrap);
      }
    }
    if (!(ui.pendingPad && ui.selectedCard)) this.layer.querySelector('.bp-tower.ghost')?.remove();
    if (ring) {
      this.rangeLayer.append(s('ellipse', { cx: ring.x, cy: ring.y * SQ, rx: ring.r, ry: ring.r * SQ, fill: 'rgba(84,228,255,0.10)', stroke: '#54E4FF', 'stroke-width': 0.06, 'stroke-dasharray': '0.18 0.12' }));
    }
  }

  destroy() { this.ro.disconnect(); this.el.remove(); }
}
