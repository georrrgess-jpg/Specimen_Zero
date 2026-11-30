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

/**
 * Default "keep clear" band in world rows: the top strip may cover y < top, the build tray y > bottom.
 * Every route keeps its lane, gates and pads inside y ∈ [~0, 7.95] (PLAYABLE in content/routes.js,
 * entry gate art reaches ~y=0), so the strip/tray only ever cover the top wall and bottom railing.
 */
export const DEFAULT_FIT = { top: 0.05, bottom: 7.95 };

/** Columns of the board that hold the lane and pads (content/routes.js PLAYABLE.xMax). In the match layout the
 *  right rail may overlay everything east of this line, so the board can grow to the full viewport height. */
// 13.4 (PLAYABLE.xMax for pad centres) + 0.55 so a pad on that line is drawn fully left of the rail.
export const PLAYABLE_W = 13.95;

/**
 * Match screen geometry (lead decision, round 2): S = min(H/9, (W - railMin)/13.4). The rail is a real column
 * anchored to the board's right edge; it covers the board's unused strip x > 13.4 (at least) and the
 * remaining width becomes equal side letterboxes. W/H = the safe-area content box of the match layout.
 * → { scale, rail, side } in css px.
 */
export function matchGeometry(W, H, { railMin, tray = 0, fitBottom = DEFAULT_FIT.bottom } = {}) {
  const rMin = railMin ?? Math.max(180, Math.min(320, W * 0.13));
  // also keep the lowest pads (y ≤ 7.95) above the build tray when the board fills the height
  const scale = Math.max(1, Math.min(H / 9, (W - rMin) / PLAYABLE_W, tray ? (H - tray) / fitBottom : Infinity));
  const rail = Math.min(W - PLAYABLE_W * scale, Math.max(rMin, (16 - 13.4) * scale));
  const side = Math.max(0, (W - PLAYABLE_W * scale - rail) / 2);
  return { scale, rail, side };
}

export function computeLayout({ vw, vh, dpr = 1, insets = {}, board = { w: 16, h: 9 }, hud, maxDpr = MAX_DPR, fit = DEFAULT_FIT, playableW = null } = {}) {
  if (playableW && hud?.measured) return computeUnderRail({ vw, vh, dpr, insets, board, hud, maxDpr, playableW });
  const ins = { top: insets.top || 0, right: insets.right || 0, bottom: insets.bottom || 0, left: insets.left || 0 };
  const h = hud || defaultHud(vw, vh);
  // Area available to the board: left of the rail, inside the left/right safe insets.
  // Top/bottom safe insets only matter for the HUD (the art may bleed under them).
  const area = {
    x: ins.left,
    y: 0,
    w: Math.max(1, vw - ins.left - (h.measured && h.rail ? 0 : ins.right) - (h.rail || 0)),
    h: Math.max(1, vh),
  };
  // Overlay model: the board is one uniform scale fit into the area; the top strip and the tray
  // overlay its top wall / bottom railing. `fit` additionally caps the scale so the band
  // [fit.top, fit.bottom] (lane, gates, pads) stays between the strip and the tray.
  // measured HUD sizes already include the safe-area padding of the DOM elements
  const topPx = (h.measured ? 0 : ins.top) + (h.top || 0);
  const botPx = vh - (h.measured ? 0 : ins.bottom) - (h.tray || 0);
  let scale = Math.min(area.w / board.w, area.h / board.h);
  if (fit && (h.top || h.tray) && botPx > topPx) scale = Math.min(scale, (botPx - topPx) / (fit.bottom - fit.top));
  const bw = board.w * scale;
  const bh = board.h * scale;
  const ox = area.x + (area.w - bw) / 2;
  let oy = area.y + (area.h - bh) / 2;
  if (fit && (h.top || h.tray)) {
    const lo = topPx - fit.top * scale, hi = botPx - fit.bottom * scale;
    oy = lo <= hi ? Math.min(hi, Math.max(lo, oy)) : (lo + hi) / 2;
  }
  const d = Math.max(1, Math.min(maxDpr, dpr || 1));
  // Overlay zones in WORLD units (tiles): y < overlay.top is under the top strip,
  // y > overlay.bottom is under the build tray.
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

/** Round-2 match layout: the canvas spans board + rail columns; the board fills the height (or the width left of
 *  the rail up to x = playableW) and its unused right strip slides under the rail. */
function computeUnderRail({ vw, vh, dpr, insets, board, hud: h, maxDpr, playableW }) {
  const ins = { top: insets.top || 0, right: insets.right || 0, bottom: insets.bottom || 0, left: insets.left || 0 };
  const avail = Math.max(1, vw - ins.left - (h.rail ? 0 : ins.right));
  const topPx = h.top || 0, botPx = vh - (h.tray || 0);
  const scale = Math.max(1, Math.min(vh / board.h, (avail - (h.rail || 0)) / playableW, h.tray ? botPx / DEFAULT_FIT.bottom : Infinity));
  const bw = board.w * scale, bh = board.h * scale;
  const ox = ins.left + Math.max(0, (avail - (h.rail || 0) - playableW * scale) / 2);
  const oy = Math.max(0, Math.min((vh - bh) / 2, botPx - DEFAULT_FIT.bottom * scale));
  const overlay = { top: (topPx - oy) / scale, bottom: (botPx - oy) / scale, right: (vw - (h.rail || 0) - ox) / scale };
  const d = Math.max(1, Math.min(maxDpr, dpr || 1));
  return {
    vw, vh, dpr: d, scale, ox, oy, bw, bh, area: { x: ins.left, y: 0, w: avail, h: vh }, insets: ins, hud: h, board: { ...board }, overlay,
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
      // the first ~0.5 tile of lane is the drop out of the entry gate's mouth (drawn under the gate art)
      if (Math.hypot(x - pts[0][0], y - pts[0][1]) < 0.5) continue;
      const t = L.overlay.top - (y - half);
      const b = (y + half) - L.overlay.bottom;
      const r = (x + half) - L.overlay.right;
      if (t > 0.02) out.push({ zone: 'top', at: [+x.toFixed(2), +y.toFixed(2)], depth: +t.toFixed(2) });
      if (b > 0.02) out.push({ zone: 'bottom', at: [+x.toFixed(2), +y.toFixed(2)], depth: +b.toFixed(2) });
      if (r > 0.02) out.push({ zone: 'rail', at: [+x.toFixed(2), +y.toFixed(2)], depth: +r.toFixed(2) });
    }
  }
  // build pads (drawn ~1.1 tiles wide, ~0.9 deep) and the gates' signs must stay readable too
  for (const p of route.pads || []) {
    const t = L.overlay.top - (p.y - 0.45), b = (p.y + 0.45) - L.overlay.bottom, r = (p.x + 0.55) - L.overlay.right;
    if (t > 0.02) out.push({ zone: 'top', what: `pad ${p.id}`, at: [p.x, p.y], depth: +t.toFixed(2) });
    if (b > 0.02) out.push({ zone: 'bottom', what: `pad ${p.id}`, at: [p.x, p.y], depth: +b.toFixed(2) });
    if (r > 0.02) out.push({ zone: 'rail', what: `pad ${p.id}`, at: [p.x, p.y], depth: +r.toFixed(2) });
  }
  // collapse to the worst point per zone
  const worst = {};
  for (const o of out) if (!worst[o.zone] || o.depth > worst[o.zone].depth) worst[o.zone] = o;
  return Object.values(worst);
}

/** How much of each gate's art (rising ~`rise` tiles above its route end) is under the top strip (tiles). */
export function gateCover(L, route, rise = 1.3) {
  const out = [];
  for (const g of [route.entry, route.exit]) {
    if (!g) continue;
    const t = L.overlay.top - (g.y - rise);
    if (t > 0.1) out.push({ gate: g.label || '', hidden: +t.toFixed(2) });
  }
  return out;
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
