// Loadout / Deployment (art book p.3): three tower role cards, FIRST WAVE preview with route minimap, DEPLOY.
import { h, onTap } from '../dom.js';
import { icon } from '../icons.js';
import { sprite, cosmeticVariant } from '../assets.js';
import { minimap } from '../minimap.js';
import { Data, TOWER_ROLE, UPPER, mission, missionRoute, missionWaves, progress } from '../data.js';
import { scene, titlePlates, backButton } from './common.js';

export default function render(ctx, params = {}) {
  const missionId = params.missionId || 'bay_2';
  const mode = params.mode === 'duel' ? 'duel' : 'solo';
  const m = mission(missionId) || { name: missionId };
  const route = missionRoute(missionId);
  const sector = Data.sectors.find((s) => s.missions.includes(missionId));
  const first = missionWaves(missionId)[0]?.groups || [];
  const counts = new Map();
  for (const g of first) counts.set(g.type, (counts.get(g.type) || 0) + g.count);
  const equipped = progress().equipped || {};

  const cards = Data.kit.map((id) => {
    const t = Data.towers[id];
    const role = TOWER_ROLE[id] || { role: '', icon: 'target' };
    return h('article.cf.panel.cyan.tower-card', { 'aria-label': `${t.name}: ${role.role}, ${t.cost} credits` },
      h('div.tc-art', sprite('tower', id, { variant: cosmeticVariant(id, equipped[id]) })),
      h('h3.tc-name.display', UPPER(t.name)),
      h('div.cf.tc-role', icon(role.icon, 't-cyan'), h('span.sep'), h('span.display', role.role)),
      h('div.tc-cost.label', icon('coin', 't-amber'), `${t.cost}`));
  });

  const deploy = h('button.cf.btn.btn-primary.btn-xl.deploy', { type: 'button', 'data-autofocus': true }, 'Deploy');
  onTap(deploy, () => ctx.go('match', { missionId, mode }));

  return h('section', { 'aria-label': 'Loadout' },
    scene('loadout', 'loadout'),
    h('div.loadout-head', backButton(ctx), titlePlates('Loadout', 'Loadout'),
      h('div.cf.lo-sign.display', `${UPPER(sector?.name || '')} · ${UPPER(m.name)}`),
      mode === 'duel' ? h('span.cf.tag', 'Vs Bot') : null),
    h('div.loadout-body',
      h('div.cf.panel.lo-cards', cards),
      h('aside.cf.panel.lo-wave',
        h('div.cf.banner-amber.fw-title', 'First wave'),
        h('div.fw-creatures', [...counts].map(([type, n]) => h('div.fw-c', h('span.fw-art', sprite('creature', type)), h('span.display.fw-n', `×${n}`)))),
        h('div.cf.fw-map', minimap(route, { label: `${route.name || 'Route'} map` })),
        deploy)));
}
