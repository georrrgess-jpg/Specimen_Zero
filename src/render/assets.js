// Sprite/backdrop loader with procedural fallbacks.
// Every sprite (real or fallback) follows one anchor convention so draw code never branches:
//   towers   square canvas, pad centre at (50%, 72%), pad width 50% of the canvas
//   creatures square canvas, feet at (50%, 78%), facing RIGHT
//   props    trimmed, anchor at bottom-centre
//   fx       square, centred
// Missing files get a procedural placeholder now and are re-probed every `retryMs`, so art that
// lands while the game runs upgrades in place (ART-B is still generating).

const BASE = 'assets/';

export const CREATURE_FILES = {
  skitter: ['creatures/skitter.png'],
  hull_crawler: ['creatures/crawler.png', 'creatures/hull_crawler.png'],
  splitjaw: ['creatures/splitjaw.png'],
  splitjaw_crouch: ['creatures/splitjaw_crouch.png'],
  splitjaw_offspring: ['creatures/splitjaw_offspring.png'],
  breach_titan: ['creatures/titan_closed.png', 'creatures/breach_titan.png'],
  breach_titan_open: ['creatures/titan_open.png'],
};

export const PROP_FOR_LANDMARK = {
  gate_quarantine: 'gate_quarantine', gate_arrivals: 'gate_arrivals', gate_evac: 'gate_evac',
  floor_vent: 'vent_grate', vent: 'vent_grate', vent_grate: 'vent_grate',
  containment_tank: 'pipe_tank_green', pipe_tank: 'pipe_tank_green', pipe_tank_green: 'pipe_tank_green',
  railing: 'railing_yellow', railing_yellow: 'railing_yellow',
  crates: 'crates', crate: 'crates',
  planter: 'planter_long', planter_long: 'planter_long', planter_short: 'planter_short',
  radiator: 'radiator_bank', radiator_bank: 'radiator_bank',
  antenna: 'antenna_dish', antenna_dish: 'antenna_dish',
};

/** 'cryo.deep_freeze' → 'cryo_deep_freeze'; 'deep_freeze' + 'cryo' → 'cryo_deep_freeze'. */
// cosmetic ids (content/mastery.js) whose curated art file has a different name
export const COSMETIC_FILE = { bolt_arc_finish: 'bolt_ember_finish', mortar_tremor_finish: 'mortar_void_finish' };

export function towerFileKey(towerId, branch, cosmetic) {
  if (branch) {
    const short = String(branch).includes('.') ? String(branch).split('.').pop() : String(branch);
    return `${towerId}_${short}`;
  }
  if (cosmetic) {
    const c = COSMETIC_FILE[cosmetic] || String(cosmetic);
    return c.startsWith(towerId + '_') ? c : `${towerId}_${c}`;
  }
  return towerId;
}

const hasDOM = typeof document !== 'undefined';
function mkCanvas(w, h) {
  if (typeof OffscreenCanvas !== 'undefined' && !hasDOM) return new OffscreenCanvas(w, h);
  const c = document.createElement('canvas'); c.width = w; c.height = h; return c;
}

export class Assets {
  constructor({ base = BASE, retryMs = 8000 } = {}) {
    this.base = base;
    this.retryMs = retryMs;
    this.entries = new Map(); // key -> { img, ok, fallback, tries, next, paths }
    this.scaledCache = new Map();
    this.version = 0; // bumps whenever an image upgrades (renderer re-bakes static layers)
    this.missing = new Set();
  }

  /** Request a sprite: key is a logical name, paths are candidates under assets/. */
  request(key, paths, fallbackFn) {
    let e = this.entries.get(key);
    if (e) return e;
    e = { key, img: null, ok: false, fallback: null, fallbackFn, paths, idx: 0, next: 0, loading: false };
    this.entries.set(key, e);
    this._load(e);
    return e;
  }

  _load(e) {
    if (!hasDOM || e.loading || e.ok) return;
    e.loading = true;
    const tryIdx = (i) => {
      if (i >= e.paths.length) { e.loading = false; e.next = performance.now() + this.retryMs; this.missing.add(e.key); return; }
      const img = new Image();
      img.decoding = 'async';
      img.onload = () => {
        e.img = img; e.ok = true; e.loading = false; this.missing.delete(e.key);
        this.version++; this._dropScaled(e.key);
      };
      img.onerror = () => tryIdx(i + 1);
      img.src = this.base + e.paths[i];
    };
    tryIdx(0);
  }

  /** Call once per frame (cheap): re-probe missing files on a slow timer. */
  poll(now) {
    if (!this.missing.size) return;
    for (const k of this.missing) {
      const e = this.entries.get(k);
      if (e && !e.ok && !e.loading && now >= e.next) this._load(e);
    }
  }

  _dropScaled(key) {
    for (const k of this.scaledCache.keys()) if (k.startsWith(key + '|')) this.scaledCache.delete(k);
  }

  /** Image-like source for a key (real image if loaded, else procedural fallback canvas). */
  source(key) {
    const e = this.entries.get(key);
    if (!e) return null;
    if (e.ok) return e.img;
    if (!e.fallback && e.fallbackFn && hasDOM) e.fallback = e.fallbackFn();
    return e.fallback;
  }

  isReal(key) { return !!this.entries.get(key)?.ok; }

  /**
   * Pre-scaled copy of a sprite (device px, longest side ≈ px), bucketed so resizes don't thrash.
   * Uses step-down halving for crisp downsampling of the 512–1024 px art.
   */
  scaled(key, px, variant = '', mutate = null) {
    const src = this.source(key);
    if (!src) return null;
    const bucket = Math.max(8, Math.ceil(px / 4) * 4);
    const ck = `${key}|${bucket}|${variant}|${this.isReal(key) ? 1 : 0}`;
    let c = this.scaledCache.get(ck);
    if (c) return c;
    const sw = src.naturalWidth || src.width, sh = src.naturalHeight || src.height;
    const k = bucket / Math.max(sw, sh);
    const tw = Math.max(1, Math.round(sw * k)), th = Math.max(1, Math.round(sh * k));
    let cur = src, cw = sw, chh = sh;
    while (cw / 2 > tw * 1.05) {
      const nw = Math.max(tw, Math.round(cw / 2)), nh = Math.max(th, Math.round(chh / 2));
      const tmp = mkCanvas(nw, nh);
      const tc = tmp.getContext('2d');
      tc.imageSmoothingQuality = 'high';
      tc.drawImage(cur, 0, 0, nw, nh);
      cur = tmp; cw = nw; chh = nh;
    }
    c = mkCanvas(tw, th);
    const cx = c.getContext('2d');
    cx.imageSmoothingQuality = 'high';
    cx.drawImage(cur, 0, 0, tw, th);
    if (mutate) mutate(cx, tw, th);
    if (this.scaledCache.size > 400) this.scaledCache.clear();
    this.scaledCache.set(ck, c);
    return c;
  }

  /** Tinted copy (cached): colour washed over the sprite's alpha (frozen / chilled / hit). */
  tinted(key, px, color, alpha) {
    return this.scaled(key, px, `tint:${color}:${alpha}`, (cx, w, h) => {
      cx.globalCompositeOperation = 'source-atop';
      cx.globalAlpha = alpha;
      cx.fillStyle = color;
      cx.fillRect(0, 0, w, h);
      cx.globalCompositeOperation = 'source-over';
      cx.globalAlpha = 1;
    });
  }

  // ---- convenience requests -------------------------------------------------------------

  arena(theme) {
    const key = `arena:${theme}`;
    this.request(key, [`scenes/arenas/${theme}.webp`, `scenes/arenas/${theme}.png`], () => fallbackFloor(theme));
    return key;
  }

  tower(towerId, branch, cosmetic) {
    const file = towerFileKey(towerId, branch, branch ? null : cosmetic);
    const key = `tower:${file}`;
    const paths = [`towers/${file}.png`];
    if (file !== towerId) paths.push(`towers/${towerId}.png`); // variant missing → base art
    this.request(key, paths, () => fallbackTower(towerId, branch));
    return key;
  }

  creature(type, variant = '') {
    const id = variant ? `${type}_${variant}` : type;
    const key = `creature:${id}`;
    const paths = CREATURE_FILES[id] || [`creatures/${id}.png`];
    this.request(key, paths, () => fallbackCreature(id));
    return key;
  }

  prop(name) {
    const key = `prop:${name}`;
    this.request(key, [`props/${name}.png`], () => fallbackProp(name));
    return key;
  }

  fx(name) {
    const key = `fx:${name}`;
    this.request(key, [`fx/${name}.png`], () => fallbackFx(name));
    return key;
  }

  /** Kick off every sprite the live match can need. */
  preloadMatch(route, cosmetics = {}) {
    if (route?.theme) this.arena(route.theme);
    for (const t of ['cryo', 'bolt', 'mortar']) {
      this.tower(t, null, cosmetics?.[t]);
      this.tower(t);
    }
    for (const b of ['cryo.deep_freeze', 'cryo.wide_spray', 'bolt.piercing', 'bolt.rapid', 'mortar.heavy_shell', 'mortar.quake_shell']) this.tower(b.split('.')[0], b);
    for (const c of ['skitter', 'hull_crawler', 'splitjaw', 'splitjaw_offspring', 'breach_titan']) this.creature(c);
    this.creature('splitjaw', 'crouch');
    this.creature('breach_titan', 'open');
    for (const f of ['ice_shell', 'ice_shell_small', 'frost_burst', 'ice_shards', 'explosion_orange', 'core_glow']) this.fx(f);
    for (const lm of route?.landmarks || []) { const p = PROP_FOR_LANDMARK[lm.type]; if (p) this.prop(p); }
    for (const g of ['gate_quarantine', 'gate_arrivals', 'gate_evac']) this.prop(g);
  }

  /** Promise that resolves when every requested entry has either loaded or failed once. */
  settled(timeoutMs = 4000) {
    return new Promise((resolve) => {
      const t0 = performance.now();
      const check = () => {
        let pending = 0;
        for (const e of this.entries.values()) if (e.loading) pending++;
        if (!pending || performance.now() - t0 > timeoutMs) resolve(); else setTimeout(check, 30);
      };
      check();
    });
  }
}

// ---- procedural fallbacks (same anchors as the real art) ------------------------------------

const NAVY = '#0C1622';
function outlineFill(cx, path, fill, lw = 6) {
  cx.fillStyle = fill; cx.fill(path);
  cx.lineWidth = lw; cx.strokeStyle = NAVY; cx.lineJoin = 'round'; cx.stroke(path);
}

function fallbackFloor(theme) {
  const W = 1920, H = 1080, T = 120;
  const c = mkCanvas(W, H), cx = c.getContext('2d');
  const tint = theme === 'hydroponics' ? ['#56636F', '#4C5966'] : theme === 'exterior_array' ? ['#5A6676', '#4F5B6B'] : ['#566578', '#4B596B'];
  cx.fillStyle = '#1A2533'; cx.fillRect(0, 0, W, H);
  for (let y = 0; y < 9; y++) for (let x = 0; x < 16; x++) {
    cx.fillStyle = tint[(x + y) & 1];
    cx.fillRect(x * T + 2, y * T + 2, T - 4, T - 4);
    cx.fillStyle = 'rgba(255,255,255,0.06)'; cx.fillRect(x * T + 2, y * T + 2, T - 4, 3);
    cx.fillStyle = 'rgba(0,0,0,0.18)'; cx.fillRect(x * T + 2, y * T + T - 5, T - 4, 3);
    cx.fillStyle = 'rgba(12,22,34,0.55)';
    for (const [a, b] of [[10, 10], [T - 14, 10], [10, T - 14], [T - 14, T - 14]]) cx.fillRect(x * T + a, y * T + b, 4, 4);
  }
  // perimeter walls
  const g = cx.createLinearGradient(0, 0, 0, 1.6 * T);
  g.addColorStop(0, '#1B2736'); g.addColorStop(1, '#2C3A4C');
  cx.fillStyle = g; cx.fillRect(0, 0, W, 1.4 * T);
  cx.fillStyle = '#54E4FF';
  for (let x = 1; x < 16; x += 3) cx.fillRect(x * T, 1.1 * T, 0.6 * T, 6);
  cx.fillStyle = '#18222F'; cx.fillRect(0, H - 0.5 * T, W, 0.5 * T);
  cx.fillStyle = '#FFBA49'; cx.fillRect(0, H - 0.62 * T, W, 8);
  return c;
}

function fallbackTower(towerId, branch) {
  const S = 256, c = mkCanvas(S, S), cx = c.getContext('2d');
  const px = S * 0.5, py = S * 0.72, pw = S * 0.5;
  // octagonal hazard pad
  const pad = new Path2D();
  const rx = pw / 2, ry = pw * 0.3;
  for (let i = 0; i < 8; i++) { const a = Math.PI / 8 + (i * Math.PI) / 4; const X = px + Math.cos(a) * rx, Y = py + Math.sin(a) * ry; i ? pad.lineTo(X, Y) : pad.moveTo(X, Y); }
  pad.closePath();
  outlineFill(cx, pad, '#3A4A5E', 5);
  cx.save(); cx.clip(pad); cx.strokeStyle = '#FFBA49'; cx.lineWidth = 5;
  for (let i = -8; i < 8; i++) { cx.beginPath(); cx.moveTo(px + i * 14, py + ry); cx.lineTo(px + i * 14 + 10, py + ry - 12); cx.stroke(); }
  cx.restore();
  const body = new Path2D(); body.rect(px - 30, py - 70, 60, 64);
  outlineFill(cx, body, '#7B8CA0', 5);
  const accent = towerId === 'cryo' ? '#54E4FF' : towerId === 'bolt' ? '#FFBA49' : '#9B6BE8';
  if (towerId === 'cryo') { const n = new Path2D(); n.rect(px - 4, py - 66, 66, 30); outlineFill(cx, n, '#C7D3E0', 5); cx.fillStyle = accent; cx.fillRect(px + 52, py - 62, 8, 22); const k = new Path2D(); k.rect(px - 46, py - 64, 16, 40); outlineFill(cx, k, accent, 4); }
  else if (towerId === 'bolt') { for (let i = 0; i < 4; i++) { const b = new Path2D(); b.rect(px - 6, py - 70 + i * 12, 64, 9); outlineFill(cx, b, '#5C6B7E', 3); } }
  else { const t = new Path2D(); t.moveTo(px - 14, py - 50); t.lineTo(px + 6, py - 118); t.lineTo(px + 34, py - 110); t.lineTo(px + 16, py - 44); t.closePath(); outlineFill(cx, t, '#5C6B7E', 5); }
  if (branch) { cx.fillStyle = accent; cx.beginPath(); cx.arc(px, py - 38, 9, 0, 7); cx.fill(); }
  return c;
}

const CREATURE_STYLE = {
  skitter: { w: 0.55, h: 0.22, body: '#22262E', ridge: '#B5F23D', legs: 8 },
  splitjaw_offspring: { w: 0.55, h: 0.2, body: '#8A5BD6', ridge: '#B5F23D', legs: 0 },
  splitjaw: { w: 0.72, h: 0.3, body: '#9B6BE8', ridge: '#B5F23D', legs: 0 },
  splitjaw_crouch: { w: 0.78, h: 0.2, body: '#9B6BE8', ridge: '#B5F23D', legs: 0 },
  hull_crawler: { w: 0.8, h: 0.34, body: '#5A6472', ridge: '#FF8A3D', legs: 6 },
  breach_titan: { w: 0.86, h: 0.6, body: '#6B4AA8', ridge: '#3B2A5E', legs: 0 },
  breach_titan_open: { w: 0.86, h: 0.6, body: '#6B4AA8', ridge: '#3B2A5E', legs: 0, core: true },
};

function fallbackCreature(id) {
  const S = 256, c = mkCanvas(S, S), cx = c.getContext('2d');
  const st = CREATURE_STYLE[id] || CREATURE_STYLE.skitter;
  const fx = S * 0.5, fy = S * 0.78;
  const w = S * st.w, h = S * st.h;
  cx.fillStyle = 'rgba(0,0,0,0.3)'; cx.beginPath(); cx.ellipse(fx, fy, w * 0.45, h * 0.18 + 6, 0, 0, 7); cx.fill();
  cx.strokeStyle = NAVY; cx.lineWidth = 7; cx.lineCap = 'round';
  for (let i = 0; i < st.legs; i++) {
    const t = (i % (st.legs / 2)) / (st.legs / 2 - 1 || 1) - 0.5; const side = i < st.legs / 2 ? -1 : 1;
    cx.beginPath(); cx.moveTo(fx + t * w * 0.6, fy - h * 0.5); cx.lineTo(fx + t * w * 0.9 + side * 6, fy - h * 0.2 * side); cx.lineTo(fx + t * w, fy); cx.stroke();
  }
  const body = new Path2D(); body.ellipse(fx, fy - h * 0.6, w / 2, h / 2, 0, 0, 7);
  outlineFill(cx, body, st.body, 7);
  if (id.startsWith('splitjaw')) { // head + two lime ridges
    const hd = new Path2D(); hd.ellipse(fx + w * 0.45, fy - h * 0.75, w * 0.16, h * 0.32, -0.2, 0, 7); outlineFill(cx, hd, st.body, 6);
    for (const o of [-0.12, 0.08]) { const r = new Path2D(); r.moveTo(fx + o * w - 10, fy - h); r.lineTo(fx + o * w + 26, fy - h * 1.9); r.lineTo(fx + o * w + 18, fy - h * 0.95); r.closePath(); outlineFill(cx, r, st.ridge, 5); }
  }
  if (id === 'skitter') for (const o of [-0.15, 0.1]) { const r = new Path2D(); r.moveTo(fx + o * w, fy - h); r.lineTo(fx + o * w + 18, fy - h * 2.1); r.lineTo(fx + o * w + 14, fy - h * 0.9); r.closePath(); outlineFill(cx, r, st.ridge, 4); }
  if (id === 'hull_crawler') { cx.strokeStyle = '#3A424E'; cx.lineWidth = 4; for (let i = -1; i <= 1; i++) { cx.beginPath(); cx.moveTo(fx + i * w * 0.2, fy - h * 1.05); cx.lineTo(fx + i * w * 0.24, fy - h * 0.2); cx.stroke(); } }
  if (id.startsWith('breach_titan')) {
    for (let i = 0; i < 6; i++) { const r = new Path2D(); const bx = fx - w * 0.35 + i * w * 0.13; r.moveTo(bx - 10, fy - h * 1.0); r.lineTo(bx + 4, fy - h * 1.35); r.lineTo(bx + 14, fy - h * 0.95); r.closePath(); outlineFill(cx, r, '#4A3878', 4); }
    const core = new Path2D(); core.arc(fx + w * 0.12, fy - h * 0.55, h * 0.18, 0, 7);
    outlineFill(cx, core, st.core ? '#FFBA49' : '#3B2A5E', 5);
  }
  return c;
}

function fallbackProp(name) {
  const c = mkCanvas(256, 256), cx = c.getContext('2d');
  if (name.startsWith('gate_')) {
    const red = name !== 'gate_evac';
    const fr = new Path2D(); fr.rect(24, 40, 208, 200); outlineFill(cx, fr, '#3A4A5E', 8);
    const op = new Path2D(); op.rect(64, 100, 128, 140); outlineFill(cx, op, red ? '#3A0E14' : '#0E3A48', 6);
    cx.fillStyle = red ? '#FF4D5E' : '#54E4FF'; cx.globalAlpha = 0.6; cx.fillRect(70, 200, 116, 40); cx.globalAlpha = 1;
    cx.fillStyle = '#E8EEF5'; cx.fillRect(50, 52, 156, 34);
    cx.fillStyle = NAVY; cx.font = 'bold 22px sans-serif'; cx.textAlign = 'center';
    cx.fillText(name === 'gate_evac' ? 'EVAC' : name === 'gate_arrivals' ? 'ARRIVALS' : 'QUARANTINE', 128, 77);
  } else {
    const b = new Path2D(); b.rect(40, 90, 176, 140); outlineFill(cx, b, '#3A4A5E', 8);
    cx.fillStyle = '#FFBA49'; cx.fillRect(60, 200, 136, 10);
  }
  return c;
}

function fallbackFx(name) {
  const S = 256, c = mkCanvas(S, S), cx = c.getContext('2d');
  const g = cx.createRadialGradient(S / 2, S / 2, 4, S / 2, S / 2, S / 2);
  const col = name.includes('explosion') || name.includes('core') ? '255,160,60' : '170,240,255';
  g.addColorStop(0, `rgba(255,255,255,0.95)`); g.addColorStop(0.35, `rgba(${col},0.8)`); g.addColorStop(1, `rgba(${col},0)`);
  if (name.startsWith('ice_shell')) {
    const p = new Path2D(); p.ellipse(S / 2, S * 0.6, S * 0.44, S * 0.3, 0, Math.PI, 0); p.lineTo(S * 0.94, S * 0.75); p.lineTo(S * 0.06, S * 0.75); p.closePath();
    cx.fillStyle = 'rgba(190,240,255,0.45)'; cx.fill(p); cx.strokeStyle = 'rgba(235,252,255,0.9)'; cx.lineWidth = 5; cx.stroke(p);
    return c;
  }
  cx.fillStyle = g; cx.beginPath(); cx.arc(S / 2, S / 2, S / 2, 0, 7); cx.fill();
  return c;
}
