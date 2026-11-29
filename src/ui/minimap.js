// Minimap drawn live from route data (SVG). Accepts the sim's route shape tolerantly:
//   route.path: [[x,y],...] | [{x,y},...]   (tile units, polyline from entry to exit)
//   route.pads: [{id,x,y}] | [[x,y]]       build pads
//   route.flag?: number (0..1 fraction of length) | {x,y}
//   route.coreSections?: [[a,b],...] fractions (boss core-open spans)
// opts: { towers:[{padId,towerId}], highlight:{from,to} fractions (amber), enemies:[{t,kind}] fractions, showPads }

const NS = 'http://www.w3.org/2000/svg';
const pt = (p) => (Array.isArray(p) ? { x: p[0], y: p[1] } : { x: p.x, y: p.y });

export function routePoints(route) {
  const raw = route?.path || route?.points || route?.waypoints || [];
  return raw.map(pt);
}

export function polylineLength(pts) {
  let L = 0;
  for (let i = 1; i < pts.length; i++) L += Math.hypot(pts[i].x - pts[i - 1].x, pts[i].y - pts[i - 1].y);
  return L;
}

export function pointAt(pts, frac) {
  const total = polylineLength(pts);
  let d = Math.max(0, Math.min(1, frac)) * total;
  for (let i = 1; i < pts.length; i++) {
    const seg = Math.hypot(pts[i].x - pts[i - 1].x, pts[i].y - pts[i - 1].y);
    if (d <= seg || i === pts.length - 1) {
      const t = seg ? Math.min(1, d / seg) : 0;
      return { x: pts[i - 1].x + (pts[i].x - pts[i - 1].x) * t, y: pts[i - 1].y + (pts[i].y - pts[i - 1].y) * t };
    }
    d -= seg;
  }
  return pts[pts.length - 1] || { x: 0, y: 0 };
}

function subPath(pts, a, b) {
  const total = polylineLength(pts);
  const out = [pointAt(pts, a)];
  let acc = 0;
  for (let i = 1; i < pts.length; i++) {
    acc += Math.hypot(pts[i].x - pts[i - 1].x, pts[i].y - pts[i - 1].y);
    const f = acc / total;
    if (f > a && f < b) out.push(pts[i]);
  }
  out.push(pointAt(pts, b));
  return out;
}

function el(tag, attrs) {
  const e = document.createElementNS(NS, tag);
  for (const [k, v] of Object.entries(attrs)) e.setAttribute(k, v);
  return e;
}

/** Returns an <svg class="minimap"> sized to its container (preserveAspectRatio meet). */
export function minimap(route, opts = {}) {
  const pts = routePoints(route);
  const svg = el('svg', { class: 'minimap', role: 'img', 'aria-label': opts.label || 'Route map' });
  if (pts.length < 2) return svg;
  const pads = (route.pads || []).map((p) => ({ id: p.id, ...pt(p) }));
  const xs = [...pts, ...pads].map((p) => p.x);
  const ys = [...pts, ...pads].map((p) => p.y);
  const m = 1.4;
  const minX = Math.min(...xs) - m, maxX = Math.max(...xs) + m;
  const minY = Math.min(...ys) - m, maxY = Math.max(...ys) + m;
  svg.setAttribute('viewBox', `${minX} ${minY} ${maxX - minX} ${maxY - minY}`);
  svg.setAttribute('preserveAspectRatio', 'xMidYMid meet');
  const d = 'M' + pts.map((p) => `${p.x} ${p.y}`).join(' L');
  const lw = opts.laneWidth ?? 1.15;

  // grid
  const defs = el('defs', {});
  const gid = 'mmgrid' + Math.random().toString(36).slice(2, 7);
  const pattern = el('pattern', { id: gid, width: 1, height: 1, patternUnits: 'userSpaceOnUse' });
  pattern.append(el('path', { d: 'M1 0H0V1', fill: 'none', stroke: 'rgba(84,228,255,0.07)', 'stroke-width': 0.04 }));
  defs.append(pattern);
  svg.append(defs, el('rect', { x: minX, y: minY, width: maxX - minX, height: maxY - minY, fill: `url(#${gid})` }));

  svg.append(el('path', { d, fill: 'none', stroke: '#0B1420', 'stroke-width': lw + 0.3, 'stroke-linejoin': 'round', 'stroke-linecap': 'butt' }));
  svg.append(el('path', { d, fill: 'none', stroke: '#8D9BAD', 'stroke-width': lw, 'stroke-linejoin': 'round', 'stroke-linecap': 'butt' }));
  if (opts.dashes !== false) {
    svg.append(el('path', { d, fill: 'none', stroke: 'rgba(230,237,245,0.75)', 'stroke-width': 0.09, 'stroke-dasharray': '0.45 0.45', 'stroke-linejoin': 'round' }));
  }

  for (const [a, b] of route.coreSections || []) {
    const sp = subPath(pts, a, b);
    svg.append(el('path', { d: 'M' + sp.map((p) => `${p.x} ${p.y}`).join(' L'), fill: 'none', stroke: 'rgba(255,186,73,0.7)', 'stroke-width': lw * 0.45, 'stroke-linejoin': 'round' }));
  }
  if (opts.highlight) {
    const sp = subPath(pts, opts.highlight.from, opts.highlight.to);
    svg.append(el('path', { d: 'M' + sp.map((p) => `${p.x} ${p.y}`).join(' L'), fill: 'none', stroke: '#FFBA49', 'stroke-width': lw + 0.5, 'stroke-opacity': 0.9, 'stroke-linejoin': 'round', class: 'mm-hl' }));
  }

  // pads (dots) / towers
  const towerAt = new Map((opts.towers || []).map((t) => [t.padId, t]));
  if (opts.showPads !== false) {
    for (const p of pads) {
      const t = towerAt.get(p.id);
      if (t) {
        svg.append(el('rect', { x: p.x - 0.42, y: p.y - 0.42, width: 0.84, height: 0.84, fill: '#54E4FF', stroke: '#0B1420', 'stroke-width': 0.12, transform: `rotate(45 ${p.x} ${p.y})` }));
      } else {
        svg.append(el('circle', { cx: p.x, cy: p.y, r: 0.36, fill: '#F2F6FA', stroke: '#0B1420', 'stroke-width': 0.1 }));
      }
    }
  }

  if (route.flag != null) {
    const f = typeof route.flag === 'number' ? pointAt(pts, route.flag) : pt(route.flag);
    svg.append(el('path', { d: `M${f.x} ${f.y} v-1.1 l0.8 0.3 -0.8 0.3`, fill: '#FFBA49', stroke: '#FFBA49', 'stroke-width': 0.08 }));
  }
  for (const e of opts.enemies || []) {
    const p = pointAt(pts, e.t);
    svg.append(el('circle', { cx: p.x, cy: p.y, r: 0.3, fill: e.kind === 'sent' ? '#FFBA49' : '#9B6BE8', stroke: '#0B1420', 'stroke-width': 0.08 }));
  }

  // entry (red) and exit (cyan) blocks
  const s = pts[0], e = pts[pts.length - 1];
  const sz = lw * 0.95;
  svg.append(el('rect', { x: s.x - sz / 2, y: s.y - sz / 2, width: sz, height: sz, fill: '#FF4B5C', stroke: '#0B1420', 'stroke-width': 0.1 }));
  svg.append(el('rect', { x: e.x - sz / 2, y: e.y - sz / 2, width: sz, height: sz, fill: '#54E4FF', stroke: '#0B1420', 'stroke-width': 0.1 }));
  return svg;
}
