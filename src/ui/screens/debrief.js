// Debrief (page 11): solo loss (wave reached, costliest creature, route snapshot, PRACTICE WAVE / RETRY),
// solo win (stars + objectives, NEXT MISSION), Vs Bot (REMATCH / BACK TO DECK).
//   ?screen=debrief&mock=1&kind=loss|win|duel-win|duel-loss|draw
import { h, onTap } from '../dom.js';
import { icon, slashes } from '../icons.js';
import { sprite } from '../assets.js';
import { BoardPreview, SQ } from '../boardPreview.js';
import { mockDebrief } from '../mockView.js';
import { Data, UPPER, mission, missionRoute, creature, nextMissionId, missionUnlocked } from '../data.js';
import { scene, starsRow } from './common.js';

export default function render(ctx, params = {}) {
  let snapshotJob = null;
  const d = ctx.mock || !params.result ? mockDebrief(params.kind || 'loss') : params;
  const { mode, missionId } = d;
  const result = d.result || {};
  const deb = d.debrief || {};
  const res = result.outcome?.result || (result.won ? 'won' : 'lost');
  const duel = mode === 'duel';
  const won = res === 'won';
  const route = missionRoute(missionId);
  const m = mission(missionId) || { name: missionId };

  // ---- banner
  let bannerText, bannerCls;
  if (duel) {
    bannerText = won ? 'Rival contained' : res === 'draw' ? 'Draw' : 'Containment failed';
    bannerCls = won ? 'cyan' : res === 'draw' ? 'steel' : 'red';
  } else {
    bannerText = won ? 'Sector contained' : 'Containment failed';
    bannerCls = won ? 'cyan' : 'red';
  }
  const banner = h(`div.cf.db-banner.${bannerCls}`, h('h1.display', bannerText), h('div.db-stripes', { 'aria-hidden': 'true' }));
  const wavePlate = h('div.db-wave', slashes(3), h('div.cf.header-plate.display', duel ? `Wave ${deb.waveReached ?? result.waveReached}` : (won ? UPPER(m.name) : `Wave ${deb.waveReached ?? result.waveReached}`)), slashes(3));

  // ---- info card
  const info = [];
  if (duel) {
    info.push(h('div.cf.panel.db-card',
      h('div.db-score', h('div', h('span.label.muted', 'You'), h('span.display.t-cyan', `${result.livesLeft ?? deb.livesLeft ?? 0}`)),
        h('span.display.muted', ':'), h('div', h('span.label.muted', 'Rival'), h('span.display.t-red', `${deb.rivalLives ?? '—'}`))),
      h('div.label.muted.db-note', res === 'draw' ? 'Equal lives' : 'Lives remaining')));
  } else if (won) {
    const stars = result.stars || [true, false, false];
    const objectives = ['Clear the mission', 'Lose no lives', m.objective?.text || m.objective || 'Mission objective'];
    info.push(h('div.cf.panel.db-card',
      h('div.db-stars', starsRow(stars, 'Stars earned')),
      h('ul.db-objs', objectives.map((t, i) => h(`li${stars[i] ? '.on' : ''}`, icon(stars[i] ? 'star' : 'starOutline'), h('span.label', t))))));
  } else if (deb.costliest) {
    const c = creature(deb.costliest.creature);
    info.push(h('div.cf.panel.db-card',
      h('div.cf.banner-amber.db-most', 'Most lives lost ', slashes(3)),
      h('div.db-costly', h('span.db-art', sprite('creature', deb.costliest.creature)), h('span.display.db-cname', UPPER(c.name)),
        h('span.cf.db-lives.display', `${deb.costliest.lives} ${deb.costliest.lives === 1 ? 'life' : 'lives'}`))));
  }
  if (result.species?.length) info.push(h('div.cf.db-logrow.label', icon('check', 't-cyan'), 'Specimen log updated'));

  // ---- route snapshot (loss): the real board art (renderer) of the final moment + a zoomed crop where the
  // defense failed (the costliest creature type furthest along the lane), amber highlight like page 11
  let snapshot = null;
  if (!won && !duel) {
    // prefer the recorded trail (enemies on the lane shortly before the decisive leak) over the final board
    const last = d.trail?.length ? d.trail : (deb.lastPositions || []);
    const costly = deb.costliest?.creature;
    const pool = last.filter((p) => p.type === costly && (p.frac ?? 0) < 0.97);
    const focusPt = [...(pool.length ? pool : last)].sort((a, b) => (b.frac ?? 0) - (a.frac ?? 0))[0]
      || deb.leaks?.[deb.leaks.length - 1] || null;
    const bw = route.board?.w || 16, bh = (route.board?.h || 9) * SQ;
    const W = 5, H = W * 9 / 16;
    const crop = focusPt ? {
      x: Math.min(bw - W, Math.max(0, focusPt.x - W / 2)), y: Math.min(bh - H, Math.max(0, focusPt.y * SQ - H * 0.6)), w: W, h: H,
    } : null;
    snapshot = h('div.db-snap');
    const full = h('canvas.db-full', { 'aria-hidden': 'true' });
    const zoomC = crop ? h('canvas.db-zoomc', { 'aria-hidden': 'true' }) : null;
    if (d.match) snapshot.append(full);
    else { const bp = new BoardPreview(route); bp.update({ boards: [{ towers: [], pads: [], enemies: last.map((p, i) => ({ uid: i + 1, type: p.type, x: p.x, y: p.y })) }] }); snapshot.append(bp.el); }
    if (crop) {
      snapshot.append(
        h('div.db-hl', { style: { left: `${(crop.x / bw) * 100}%`, top: `${(crop.y / bh) * 100}%`, width: `${(W / bw) * 100}%`, height: `${(H / bh) * 100}%` } }),
        h(`div.cf.db-zoom${crop.x + crop.w / 2 > bw * 0.5 ? '.left' : ''}`, zoomC));
    }
    snapshotJob = d.match && { match: d.match, trail: d.trail, full, zoomC, crop, route, view: d.match ? null : { boards: [{ towers: [], pads: [], enemies: last.map((p, i) => ({ uid: i + 1, type: p.type, x: p.x, y: p.y })) }] } };
  }

  // ---- actions
  const actions = [];
  const btn = (cls, ic, label, fn) => {
    const b = h(`button.cf.btn.btn-split.${cls}`, { type: 'button' }, ic ? icon(ic) : null, ic ? h('span.sep') : null, label);
    onTap(b, fn);
    return b;
  };
  if (duel) {
    actions.push(btn('btn-primary.btn-lg', 'retry', 'Rematch', () => ctx.go('match', { missionId, mode: 'duel' }, { replace: true })));
    actions.push(btn('btn-secondary.btn-lg', 'back', 'Back to deck', () => ctx.router.home()));
  } else if (won) {
    const order = Data.sectors.flatMap((s) => s.missions);
    const nxt = order[order.indexOf(missionId) + 1];
    if (nxt && (ctx.mock || missionUnlocked(nxt))) actions.push(btn('btn-primary.btn-lg', 'play', 'Next mission', () => ctx.go('loadout', { missionId: nxt, mode: 'solo' })));
    else actions.push(btn('btn-primary.btn-lg', 'play', 'Sector chart', () => ctx.go('sectors', { missionId: nextMissionId() })));
    actions.push(btn('btn-secondary.btn-lg', 'back', 'Back to deck', () => ctx.router.home()));
  } else {
    actions.push(btn('btn-secondary.btn-lg.practice', 'retry', 'Practice wave', () => {
      const p = d.match?.createPractice?.();
      ctx.go('testbay', p ? { match: p, missionId } : { presetId: 'frozen_splitjaws' });
    }));
    actions.push(btn('btn-threat.btn-lg', 'play', 'Retry mission', () => ctx.go('match', { missionId, mode: 'solo' }, { replace: true })));
  }

  const el = h('section', { 'aria-label': 'Debrief', dataset: { result: res } },
    scene(`arenas/${route.theme || route.id || 'specimen_bay'}`, 'debrief'),
    h('div.db-mark.cf', h('span.display', 'Specimen Zero')),
    h('div.db-left', snapshot),
    h('div.db-right', banner, wavePlate, ...info),
    h('div.db-actions', actions));
  const stop = snapshotJob ? drawSnapshot(snapshotJob) : null;
  return { el, destroy: () => stop?.() };
}

/** Paint the final board with the real renderer into an offscreen 1280x720 canvas, then copy it into the
 *  snapshot thumbnail and the zoomed crop. Falls back to nothing (just the frame) without a renderer. */
function drawSnapshot({ match, full, zoomC, crop, route, trail }) {
  let raf = 0, bv = null, host = null, stopped = false;
  (async () => {
    let mod = null;
    try { mod = await import('../../render/index.js'); } catch { return; }
    if (stopped || !match) return;
    host = h('div', { style: { position: 'fixed', left: '-20000px', top: '0', width: '1280px', height: '720px' }, 'aria-hidden': 'true' });
    document.body.append(host);
    bv = mod.createBoardView(host, { match, audio: false, options: { hud: { rail: 0, top: 0, tray: 0 }, autoDpr: false, splitCallout: false, maxDpr: 1 } });
    const view = match.view();
    if (trail?.length) view.boards[0] = { ...view.boards[0], enemies: trail, shells: [], towers: view.boards[0].towers.map((t) => ({ ...t, targets: [] })) };
    const t0 = performance.now();
    const paint = () => {
      if (stopped) return;
      bv.renderer.frame(performance.now(), { view });
      const src = bv.canvas, L = bv.renderer.layout;
      const fit = (c) => { const r = c.getBoundingClientRect(); const d = Math.min(2, devicePixelRatio || 1); c.width = Math.max(1, r.width * d); c.height = Math.max(1, r.height * d); return c.getContext('2d'); };
      const g = fit(full);
      g.drawImage(src, L.ox * L.dpr, L.oy * L.dpr, L.bw * L.dpr, L.bh * L.dpr, 0, 0, full.width, full.height);
      if (zoomC && crop) {
        const z = fit(zoomC);
        z.drawImage(src, (L.ox + crop.x * L.scale) * L.dpr, (L.oy + crop.y * L.scale) * L.dpr, crop.w * L.scale * L.dpr, crop.h * L.scale * L.dpr, 0, 0, zoomC.width, zoomC.height);
      }
      if (performance.now() - t0 < 1500) raf = requestAnimationFrame(paint); // assets stream in; then freeze
    };
    raf = requestAnimationFrame(paint);
  })();
  return () => { stopped = true; cancelAnimationFrame(raf); bv?.destroy(); host?.remove(); };
}
