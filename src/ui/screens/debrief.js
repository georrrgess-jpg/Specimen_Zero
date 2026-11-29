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

  // ---- route snapshot (loss): board thumbnail + zoomed crop at the leak, amber highlight
  let snapshot = null;
  if (!won && !duel) {
    const leak = deb.leaks?.[deb.leaks.length - 1] || deb.lastPositions?.[0];
    const view = { boards: [{ towers: [], pads: [], enemies: (deb.lastPositions || []).map((p, i) => ({ uid: i + 1, type: p.type, x: p.x, y: p.y })) }] };
    const full = new BoardPreview(route);
    full.update(view);
    snapshot = h('div.db-snap', full.el);
    if (leak) {
      const W = 5, H = 3.2;
      const cx = leak.x, cy = leak.y * SQ;
      const crop = { x: cx - W / 2, y: cy - H / 2, w: W, h: H };
      const zoom = new BoardPreview(route, { crop });
      zoom.cover = false;
      zoom.update(view);
      const bw = route.board?.w || 16, bh = (route.board?.h || 9) * SQ;
      snapshot.append(
        h('div.db-hl', { style: { left: `${(crop.x / bw) * 100}%`, top: `${(crop.y / bh) * 100}%`, width: `${(W / bw) * 100}%`, height: `${(H / bh) * 100}%` } }),
        h('div.cf.db-zoom', zoom.el));
    }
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

  return h('section', { 'aria-label': 'Debrief', dataset: { result: res } },
    scene('arenas/specimen_bay', 'debrief'),
    h('div.db-mark.cf', h('span.display', 'Specimen Zero')),
    h('div.db-left', snapshot),
    h('div.db-right', banner, wavePlate, ...info),
    h('div.db-actions', actions));
}
