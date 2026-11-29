// Sector Chart (art book p.2): station panorama with three sector nodes, right panel with a live
// route minimap, the sector's three missions with stars, and DEPLOY.
import { h, onTap, clear, append } from '../dom.js';
import { icon } from '../icons.js';
import { minimap } from '../minimap.js';
import { Data, progress, missionUnlocked, sectorUnlocked, sectorRoute, mission, missionRoute } from '../data.js';
import { scene, titlePlates, backButton, starsRow } from './common.js';

// Node anchors in % of the sector_chart.webp art (16:9), placed under each module.
const NODE_POS = { specimen_bay: [15, 66], hydroponics: [42, 64], exterior_array: [63, 58] };

export default function render(ctx, params = {}) {
  let sectorId = params.sectorId || Data.sectors.find((s) => s.missions.includes(params.missionId))?.id || Data.sectors[0].id;
  let missionId = params.missionId;

  const nodes = h('div.sector-nodes');
  const panel = h('div.cf.panel.cyan.sector-panel');

  function pickDefaultMission(s) {
    const open = s.missions.filter(missionUnlocked);
    return open.find((id) => !progress().missions[id]?.cleared) || open.at(-1) || s.missions[0];
  }

  function draw() {
    const sector = Data.sectors.find((s) => s.id === sectorId);
    if (!missionId || !sector.missions.includes(missionId)) missionId = pickDefaultMission(sector);
    clear(nodes);
    Data.sectors.forEach((s, i) => {
      const open = sectorUnlocked(s);
      const [x, y] = NODE_POS[s.id] || [22 + i * 24, 64];
      const n = h(`button.sector-node${open ? '' : '.locked'}${s.id === sectorId ? '.current' : ''}`, {
        type: 'button', style: { left: `${x}%`, top: `${y}%` }, 'aria-pressed': String(s.id === sectorId),
        'aria-label': `${s.name}${open ? '' : ', locked'}`,
      },
      h('span.sn-dot', open ? h('i') : icon('lock')),
      h('span.sn-stem'),
      h('span.cf.sn-label.display', s.name.toUpperCase()));
      onTap(n, () => { sectorId = s.id; missionId = null; draw(); });
      nodes.append(n);
    });

    clear(panel);
    const sOpen = sectorUnlocked(sector);
    const route = sectorRoute(sector);
    const mRoute = missionRoute(missionId);
    const prev = Data.sectors[Data.sectors.indexOf(sector) - 1];
    const deploy = h('button.cf.btn.btn-primary.btn-xl.deploy', { type: 'button', disabled: !missionUnlocked(missionId) }, 'Deploy');
    onTap(deploy, () => { if (missionUnlocked(missionId)) ctx.go('loadout', { missionId, mode: 'solo' }); });
    append(panel, [
      h('h2.cf.sp-name.display', sector.name.toUpperCase()),
      h('div.cf.sp-map', minimap(sOpen ? mRoute : route, { label: `${sector.name} route` })),
      h('ol.mission-list', (sector.missions.length ? sector.missions : [null, null, null]).map((id, i) => {
        const m = mission(id) || { name: `Mission ${i + 1}` };
        const open = missionUnlocked(id);
        const pr = progress().missions[id];
        const row = h(`button.cf.mission-row${id === missionId ? '.current' : ''}${open ? '' : '.locked'}`, {
          type: 'button', 'aria-pressed': String(id === missionId), 'aria-label': `Mission ${i + 1}: ${m.name}${open ? '' : ', locked'}`,
        },
        h('span.mr-n.display', String(i + 1)),
        h('span.mr-name.label', m.name),
        open ? starsRow(pr?.stars || [false, false, false]) : icon('lock', 't-amber'));
        onTap(row, () => { if (open) { missionId = id; draw(); } });
        return h('li', row);
      })),
      sOpen ? null : h('p.sp-lock.label.t-amber', icon('lock'), `Clear ${prev?.name || 'the previous sector'} to open`),
      deploy]);
  }
  draw();

  return h('section', { 'aria-label': 'Sector Chart' },
    scene('sector_chart', 'sectors'),
    h('div.sectors-fallback', { 'aria-hidden': 'true' }, h('div.planet'), h('div.station-spine', h('i'), h('i'), h('i'))),
    h('div.sectors-head', backButton(ctx), titlePlates('Sector Chart'), h('div.cf.plate-sub.mission-select', h('span.display', 'Mission Select'))),
    nodes,
    h('aside.sectors-right', h('div.cf.header-plate.chart-title.display', 'Sector Chart'), panel));
}
