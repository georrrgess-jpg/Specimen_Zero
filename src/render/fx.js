// Pooled effects in WORLD (tile) coordinates. Hard cap on particles; no allocation per frame.
//   particles: sparks / frost motes / shards / embers (point sprites drawn as small quads/lines)
//   bursts:    short-lived shapes (ring, flash, sprite, crack, text) — separate small pool
//   shake:     trauma-based screen shake (Titan footsteps, mortar quake)
// Options: reducedFlash (no flashes/strobes, gentler shake, fewer particles), effectsQuality 0..1.

const MAX_PARTICLES = 300;
const MAX_BURSTS = 64;

export class Fx {
  constructor({ reducedFlash = false, effectsQuality = 1 } = {}) {
    this.reducedFlash = reducedFlash;
    this.quality = effectsQuality;
    const N = MAX_PARTICLES;
    this.p = {
      n: 0,
      x: new Float32Array(N), y: new Float32Array(N), z: new Float32Array(N),
      vx: new Float32Array(N), vy: new Float32Array(N), vz: new Float32Array(N),
      life: new Float32Array(N), max: new Float32Array(N), size: new Float32Array(N),
      grav: new Float32Array(N), drag: new Float32Array(N), kind: new Uint8Array(N), col: new Uint8Array(N),
    };
    this.bursts = [];
    for (let i = 0; i < MAX_BURSTS; i++) this.bursts.push({ on: false });
    this.trauma = 0;
    this.shakeX = 0; this.shakeY = 0;
    this.t = 0;
  }

  setOptions({ reducedFlash, effectsQuality } = {}) {
    if (reducedFlash !== undefined) this.reducedFlash = !!reducedFlash;
    if (effectsQuality !== undefined) this.quality = Math.max(0, Math.min(1, effectsQuality));
  }

  clear() { this.p.n = 0; for (const b of this.bursts) b.on = false; this.trauma = 0; }

  _count(n) { return Math.max(0, Math.round(n * this.quality * (this.reducedFlash ? 0.5 : 1))); }

  /** kind: 0 spark(line) 1 mote(dot) 2 shard(diamond) 3 ember 4 dust ; col index into COLORS */
  emit(kind, col, x, y, { n = 6, speed = 2, up = 1.5, life = 0.4, size = 0.06, grav = 6, drag = 2, spread = Math.PI * 2, dir = 0, z = 0.2 } = {}) {
    const P = this.p;
    const cnt = this._count(n);
    for (let k = 0; k < cnt; k++) {
      if (P.n >= MAX_PARTICLES) return;
      const i = P.n++;
      const a = dir + (Math.random() - 0.5) * spread;
      const s = speed * (0.4 + Math.random() * 0.8);
      P.x[i] = x; P.y[i] = y; P.z[i] = z;
      P.vx[i] = Math.cos(a) * s; P.vy[i] = Math.sin(a) * s * 0.7; P.vz[i] = up * (0.5 + Math.random());
      P.life[i] = P.max[i] = life * (0.6 + Math.random() * 0.6);
      P.size[i] = size * (0.6 + Math.random() * 0.8);
      P.grav[i] = grav; P.drag[i] = drag; P.kind[i] = kind; P.col[i] = col;
    }
  }

  /** type: 'ring'|'flash'|'sprite'|'crack'|'text'|'quake'|'muzzle'|'ghost' */
  burst(type, x, y, o = {}) {
    if (this.reducedFlash && (type === 'flash' || type === 'muzzle') && !o.force) return null;
    let b = this.bursts.find((q) => !q.on);
    if (!b) { // recycle the oldest
      b = this.bursts.reduce((m, q) => (q.age / q.dur > m.age / m.dur ? q : m));
    }
    Object.assign(b, { on: true, type, x, y, age: 0, dur: o.dur || 0.4, r0: o.r0 ?? 0.1, r1: o.r1 ?? 1, color: o.color || '#54E4FF',
      key: o.key, size: o.size || 1, text: o.text, rot: o.rot ?? Math.random() * 6.28, vy: o.vy ?? -0.9, seed: Math.random(),
      alpha: o.alpha ?? 1, dir: o.dir ?? 0, w: o.w, add: o.add });
    return b;
  }

  shake(amount) {
    const a = this.reducedFlash ? amount * 0.35 : amount;
    this.trauma = Math.min(1, this.trauma + a);
  }

  update(dt) {
    this.t += dt;
    const P = this.p;
    let i = 0;
    while (i < P.n) {
      P.life[i] -= dt;
      if (P.life[i] <= 0) { // swap-remove
        const j = --P.n;
        if (i !== j) for (const k of ['x', 'y', 'z', 'vx', 'vy', 'vz', 'life', 'max', 'size', 'grav', 'drag', 'kind', 'col']) P[k][i] = P[k][j];
        continue;
      }
      const d = Math.max(0, 1 - P.drag[i] * dt);
      P.vx[i] *= d; P.vy[i] *= d;
      P.vz[i] -= P.grav[i] * dt;
      P.x[i] += P.vx[i] * dt; P.y[i] += P.vy[i] * dt; P.z[i] += P.vz[i] * dt;
      if (P.z[i] < 0) { P.z[i] = 0; P.vz[i] *= -0.3; P.vx[i] *= 0.6; P.vy[i] *= 0.6; }
      i++;
    }
    for (const b of this.bursts) if (b.on) { b.age += dt; if (b.age >= b.dur) b.on = false; }
    this.trauma = Math.max(0, this.trauma - dt * 1.6);
    const s = this.trauma * this.trauma;
    this.shakeX = s * 0.22 * (Math.sin(this.t * 71) + Math.sin(this.t * 37) * 0.5);
    this.shakeY = s * 0.16 * (Math.sin(this.t * 53 + 1) + Math.sin(this.t * 29) * 0.5);
  }

  get particleCount() { return this.p.n; }
}

export const FX_COLORS = ['#DDF8FF', '#54E4FF', '#FFFFFF', '#FFBA49', '#FF7A2E', '#B5F23D', '#9B6BE8', '#8A97A8'];
export const C = { ICE: 0, CYAN: 1, WHITE: 2, AMBER: 3, ORANGE: 4, LIME: 5, VIOLET: 6, DUST: 7 };

/** Draw particles + bursts. `w2s` maps world→device px; `px` = device px per tile. */
export function drawFx(ctx, fx, w2s, px, assets, layer = 'all') {
  const P = fx.p;
  if (layer !== 'bursts') {
    for (let i = 0; i < P.n; i++) {
      const t = P.life[i] / P.max[i];
      const s = w2s(P.x[i], P.y[i] - P.z[i]);
      const r = Math.max(1, P.size[i] * px);
      ctx.globalAlpha = Math.min(1, t * 1.6);
      ctx.fillStyle = FX_COLORS[P.col[i]];
      const k = P.kind[i];
      if (k === 0) { // spark streak
        ctx.strokeStyle = FX_COLORS[P.col[i]];
        ctx.lineWidth = Math.max(1, r * 0.6);
        ctx.beginPath(); ctx.moveTo(s.x, s.y);
        ctx.lineTo(s.x - P.vx[i] * px * 0.04, s.y - (P.vy[i] - P.vz[i]) * px * 0.04); ctx.stroke();
      } else if (k === 2) { // shard diamond
        ctx.beginPath(); ctx.moveTo(s.x, s.y - r * 1.4); ctx.lineTo(s.x + r * 0.7, s.y); ctx.lineTo(s.x, s.y + r * 1.4); ctx.lineTo(s.x - r * 0.7, s.y); ctx.closePath(); ctx.fill();
      } else {
        ctx.fillRect(s.x - r / 2, s.y - r / 2, r, r);
      }
    }
    ctx.globalAlpha = 1;
  }
  if (layer === 'particles') return;
  for (const b of fx.bursts) {
    if (!b.on) continue;
    const t = b.age / b.dur;
    const s = w2s(b.x, b.y);
    const ease = 1 - (1 - t) * (1 - t);
    switch (b.type) {
      case 'ring': case 'quake': {
        const r = (b.r0 + (b.r1 - b.r0) * ease) * px;
        ctx.globalAlpha = (1 - t) * b.alpha;
        ctx.strokeStyle = b.color;
        ctx.lineWidth = Math.max(1.5, px * (b.type === 'quake' ? 0.06 : 0.08) * (1 - t * 0.6));
        ctx.beginPath(); ctx.ellipse(s.x, s.y, r, r, 0, 0, Math.PI * 2); ctx.stroke();
        if (b.type === 'quake') { ctx.setLineDash([px * 0.15, px * 0.12]); ctx.beginPath(); ctx.ellipse(s.x, s.y, r * 0.7, r * 0.7, 0, 0, 7); ctx.stroke(); ctx.setLineDash([]); }
        break;
      }
      case 'flash': {
        const r = b.r1 * px * (0.6 + 0.4 * ease);
        const g = ctx.createRadialGradient(s.x, s.y, 0, s.x, s.y, r);
        g.addColorStop(0, b.color); g.addColorStop(1, 'rgba(255,255,255,0)');
        ctx.globalAlpha = (1 - t) * b.alpha; ctx.fillStyle = g;
        ctx.globalCompositeOperation = 'lighter';
        ctx.beginPath(); ctx.arc(s.x, s.y, r, 0, Math.PI * 2); ctx.fill();
        ctx.globalCompositeOperation = 'source-over';
        break;
      }
      case 'muzzle': {
        const r = b.size * px * 0.22 * (1 - t * 0.5);
        ctx.globalAlpha = 1 - t; ctx.fillStyle = b.color;
        ctx.globalCompositeOperation = 'lighter';
        ctx.beginPath();
        for (let k = 0; k < 8; k++) { const a = b.rot + k * Math.PI / 4; const rr = k & 1 ? r * 0.4 : r; ctx.lineTo(s.x + Math.cos(a) * rr, s.y + Math.sin(a) * rr); }
        ctx.closePath(); ctx.fill();
        ctx.globalCompositeOperation = 'source-over';
        break;
      }
      case 'sprite': {
        const img = assets?.scaled(b.key, b.size * px * (b.grow ? 1 : 1));
        if (!img) break;
        const sc = 0.55 + 0.55 * ease;
        const w = img.width * sc, h = img.height * sc;
        ctx.globalAlpha = (t < 0.6 ? 1 : (1 - t) / 0.4) * b.alpha;
        if (b.add) ctx.globalCompositeOperation = 'lighter';
        ctx.save(); ctx.translate(s.x, s.y); ctx.rotate(b.rot * 0.15);
        ctx.drawImage(img, -w / 2, -h / 2, w, h); ctx.restore();
        ctx.globalCompositeOperation = 'source-over';
        break;
      }
      case 'crack': { // jagged ice crack lines radiating from centre
        const r = b.r1 * px;
        ctx.globalAlpha = 1 - t * t;
        ctx.strokeStyle = b.color; ctx.lineWidth = Math.max(1.5, px * 0.035); ctx.lineCap = 'round';
        let seed = b.seed * 1000;
        const rnd = () => ((seed = (seed * 9301 + 49297) % 233280) / 233280);
        const grow = Math.min(1, t * 4);
        ctx.beginPath();
        for (let k = 0; k < 7; k++) {
          let a = (k / 7) * Math.PI * 2 + rnd() * 0.6, x = s.x, y = s.y;
          ctx.moveTo(x, y);
          for (let j = 0; j < 3; j++) { a += (rnd() - 0.5) * 0.9; const L = r * (0.22 + rnd() * 0.2) * grow; x += Math.cos(a) * L; y += Math.sin(a) * L * 0.7; ctx.lineTo(x, y); }
        }
        ctx.stroke();
        break;
      }
      case 'text': {
        const y = s.y + b.vy * px * ease;
        ctx.globalAlpha = t < 0.75 ? 1 : (1 - t) / 0.25;
        ctx.font = `italic 700 ${Math.round(px * 0.42 * b.size)}px "SZ Display", "Chakra Petch", "Rajdhani", Impact, sans-serif`;
        ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
        ctx.lineWidth = Math.max(2, px * 0.08); ctx.strokeStyle = '#0C1622'; ctx.lineJoin = 'round';
        ctx.strokeText(b.text, s.x, y); ctx.fillStyle = b.color; ctx.fillText(b.text, s.x, y);
        break;
      }
      case 'ghost': { // fast offspring silhouette dashing forward (split readout)
        const img = assets?.scaled(b.key, b.size * px);
        if (!img) break;
        const d = ease * 0.9;
        const gx = s.x + Math.cos(b.dir) * d * px, gy = s.y + Math.sin(b.dir) * d * px * 0.8;
        ctx.globalAlpha = (1 - t) * 0.8;
        ctx.save(); ctx.translate(gx, gy); if (Math.cos(b.dir) < 0) ctx.scale(-1, 1);
        ctx.drawImage(img, -img.width / 2, -img.height * 0.78); ctx.restore();
        break;
      }
    }
  }
  ctx.globalAlpha = 1;
}
