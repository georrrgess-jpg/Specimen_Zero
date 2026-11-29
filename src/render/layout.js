// Board layout + camera. World units are tiles; one uniform scale (no squash) so the
// 16×9 board matches the 16:9 arena backdrop art pixel-for-pixel at any viewport.
//
// computeLayout({ vw, vh, dpr, insets:{top,right,bottom,left}, board:{w,h}, hud:{rail,top,tray} })
//   vw/vh   css px of the canvas (normally the whole #board-host)
//   insets  safe-area insets (css px)
//   hud     css px the DOM HUD occupies: right rail width (board is fit LEFT of it),
//           top strip + bottom tray heights (these OVERLAY the board art; reported, not avoided)
// → { vw, vh, dpr, scale, ox, oy, bw, bh, area, overlay:{top,bottom}, ... }
//
// Every screen-space consumer (route, pads, sprites, hit-tests) goes through worldToScreen /
// screenToWorld on the same layout object, so they cannot drift apart.

export const MAX_DPR = 2;
export const WEAK_DPR = 1.5;

/** Defaults mirroring css/tokens.css (--rail-w, --top-h, --tray-h). */
export function defaultHud(vw, vh) {
  const rem = 16;
  return {
    rail: Math.max(176, Math.min(340, vw * 0.21)),
    top: Math.max(44, 2.9 * rem),
    tray: Math.max(56, 4.4 * rem),
  };
}

export function computeLayout({ vw, vh, dpr = 1, insets = {}, board = { w: 16, h: 9 }, hud, maxDpr = MAX_DPR } = {}) {
  const ins = { top: insets.top || 0, right: insets.right || 0, bottom: insets.bottom || 0, left: insets.left || 0 };
  const h = hud || defaultHud(vw, vh);
  // Area available to the board: left of the rail, inside the left/right safe insets.
  // Top/bottom safe insets only matter for the HUD (the art may bleed under them).
  const area = {
    x: ins.left,
    y: 0,
    w: Math.max(1, vw - ins.left - (h.measured ? 0 : ins.right) - (h.rail || 0)),
    h: Math.max(1, vh),
  };
  const scale = Math.min(area.w / board.w, area.h / board.h);
  const bw = board.w * scale;
  const bh = board.h * scale;
  const ox = area.x + (area.w - bw) / 2;
  const oy = area.y + (area.h - bh) / 2;
  const d = Math.max(1, Math.min(maxDpr, dpr || 1));
  // Overlay zones in WORLD units (tiles): y < overlay.top is under the top strip,
  // y > overlay.bottom is under the build tray.
  // measured HUD sizes already include the safe-area padding of the DOM elements
  const topPx = (h.measured ? 0 : ins.top) + (h.top || 0);
  const botPx = vh - (h.measured ? 0 : ins.bottom) - (h.tray || 0);
  const overlay = {
    top: (topPx - oy) / scale,
    bottom: (botPx - oy) / scale,
    right: (vw - (h.measured ? 0 : ins.right) - (h.rail || 0) - ox) / scale,
  };
  return {
    vw, vh, dpr: d, scale, ox, oy, bw, bh, area, insets: ins, hud: h, board: { ...board }, overlay,
    pxW: Math.round(vw * d), pxH: Math.round(vh * d),
  };
}

export function worldToScreen(L, x, y) {
  return { x: L.ox + x * L.scale, y: L.oy + y * L.scale };
}

export function screenToWorld(L, sx, sy) {
  return { x: (sx - L.ox) / L.scale, y: (sy - L.oy) / L.scale };
}

/**
 * Check a route against the HUD overlay zones. Returns [] when the lane is clear, else
 * [{ zone:'top'|'bottom'|'rail', at:[x,y], depth }] (depth in tiles of lane edge inside the zone).
 */
export function routeIntrusions(L, route) {
  const out = [];
  const half = (route.laneWidth || 0.95) / 2;
  const pts = route.path || [];
  for (let i = 1; i < pts.length; i++) {
    const [ax, ay] = pts[i - 1];
    const [bx, by] = pts[i];
    const n = Math.max(2, Math.ceil(Math.hypot(bx - ax, by - ay) / 0.25));
    for (let k = 0; k <= n; k++) {
      const x = ax + (bx - ax) * (k / n), y = ay + (by - ay) * (k / n);
      const t = L.overlay.top - (y - half);
      const b = (y + half) - L.overlay.bottom;
      const r = (x + half) - L.overlay.right;
      if (t > 0.02) out.push({ zone: 'top', at: [+x.toFixed(2), +y.toFixed(2)], depth: +t.toFixed(2) });
      if (b > 0.02) out.push({ zone: 'bottom', at: [+x.toFixed(2), +y.toFixed(2)], depth: +b.toFixed(2) });
      if (r > 0.02) out.push({ zone: 'rail', at: [+x.toFixed(2), +y.toFixed(2)], depth: +r.toFixed(2) });
    }
  }
  // collapse to the worst point per zone
  const worst = {};
  for (const o of out) if (!worst[o.zone] || o.depth > worst[o.zone].depth) worst[o.zone] = o;
  return Object.values(worst);
}

/** Read safe-area insets from CSS custom props (--safe-t/r/b/l) or env(), in css px. */
export function readSafeInsets(el = document.documentElement) {
  try {
    const cs = getComputedStyle(el);
    const n = (v) => parseFloat(v) || 0;
    return { top: n(cs.getPropertyValue('--safe-t')), right: n(cs.getPropertyValue('--safe-r')),
      bottom: n(cs.getPropertyValue('--safe-b')), left: n(cs.getPropertyValue('--safe-l')) };
  } catch { return { top: 0, right: 0, bottom: 0, left: 0 }; }
}

/**
 * Measure the DOM HUD relative to the canvas: rail = width of #hud-rail overlapping the canvas'
 * right side; top/tray = how far the top strip / #hud-tray reach into the canvas. Falls back to
 * token defaults when an element is missing.
 */
export function measureHud(canvas, sel = {}) {
  const def = defaultHud(canvas.clientWidth || 800, canvas.clientHeight || 450);
  if (typeof document === 'undefined') return def;
  const cr = canvas.getBoundingClientRect();
  const q = (list) => { for (const s of list) { const e = document.querySelector(s); if (e && e.offsetParent !== null) return e.getBoundingClientRect(); } return null; };
  const rail = q(sel.rail || ['#hud-rail']);
  const top = q(sel.top || ['#hud-top', '#hud-strip', '.hud-top']);
  const tray = q(sel.tray || ['#hud-tray']);
  return {
    rail: rail ? Math.max(0, cr.right - rail.left) : (sel.noRail ? 0 : def.rail),
    top: top ? Math.max(0, top.bottom - cr.top) : def.top,
    tray: tray ? Math.max(0, cr.bottom - tray.top) : def.tray,
    measured: !!(rail || top || tray),
  };
}
