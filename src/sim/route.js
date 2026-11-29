// Route geometry helpers. Pure functions over route data (tile units).
// Cached per route object (WeakMap), so routes must be treated as immutable.

const cache = new WeakMap();

function prep(route) {
  let c = cache.get(route);
  if (c) return c;
  const pts = route.path;
  const cum = [0];
  for (let i = 1; i < pts.length; i++) {
    const dx = pts[i][0] - pts[i - 1][0];
    const dy = pts[i][1] - pts[i - 1][1];
    cum.push(cum[i - 1] + Math.hypot(dx, dy));
  }
  c = { cum, length: cum[cum.length - 1] };
  cache.set(route, c);
  return c;
}

/** Total centerline length in tiles. */
export function routeLength(route) {
  return prep(route).length;
}

/** Point at distance `dist` along the centerline: { x, y, angle } (clamped to the route). */
export function pointAt(route, dist) {
  const { cum, length } = prep(route);
  const pts = route.path;
  const d = Math.max(0, Math.min(length, dist));
  // binary search for the segment
  let lo = 0, hi = cum.length - 1;
  while (hi - lo > 1) {
    const mid = (lo + hi) >> 1;
    if (cum[mid] <= d) lo = mid; else hi = mid;
  }
  const a = pts[lo], b = pts[hi];
  const seg = cum[hi] - cum[lo];
  const t = seg > 0 ? (d - cum[lo]) / seg : 0;
  return {
    x: a[0] + (b[0] - a[0]) * t,
    y: a[1] + (b[1] - a[1]) * t,
    angle: Math.atan2(b[1] - a[1], b[0] - a[0]),
  };
}

/** Fraction (0..1) of route length at distance `dist`. */
export function fractionAt(route, dist) {
  const L = prep(route).length;
  return L > 0 ? Math.max(0, Math.min(1, dist / L)) : 0;
}

/** Shortest distance from (x, y) to the centerline polyline. */
export function distanceToPath(route, x, y) {
  const pts = route.path;
  let best = Infinity;
  for (let i = 1; i < pts.length; i++) {
    const [ax, ay] = pts[i - 1];
    const [bx, by] = pts[i];
    const dx = bx - ax, dy = by - ay;
    const len2 = dx * dx + dy * dy;
    let t = len2 > 0 ? ((x - ax) * dx + (y - ay) * dy) / len2 : 0;
    t = Math.max(0, Math.min(1, t));
    const d = Math.hypot(x - (ax + dx * t), y - (ay + dy * t));
    if (d < best) best = d;
  }
  return best;
}

/** Length of route (tiles) within `range` of (x, y), sampled every `step` tiles. Used for tuning/tests. */
export function coverage(route, x, y, range, step = 0.05) {
  const L = routeLength(route);
  let n = 0;
  for (let d = 0; d <= L; d += step) {
    const p = pointAt(route, d);
    if (Math.hypot(p.x - x, p.y - y) <= range) n++;
  }
  return n * step;
}
