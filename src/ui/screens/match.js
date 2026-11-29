// Live containment / Vs Bot match (pages 4–8). Mock mode renders a fixed HUD state for the gallery:
//   ?screen=match&mock=1&state=combat|deploy|place|denied|upgrade|upgraded|contracts|contract-active|boss|duel|duel-cooldown
import { h } from '../dom.js';
import { Hud } from '../hud.js';
import { BoardPreview } from '../boardPreview.js';
import { mockView } from '../mockView.js';
import { MatchController } from '../matchController.js';
import { Data, progress } from '../data.js';

export default async function render(ctx, params = {}) {
  const el = h('section', { 'aria-label': 'Containment' });
  const hud = new Hud().mount(el);

  if (ctx.mock || params.state) {
    const { view, ui } = mockView(params.state || (params.mode === 'duel' ? 'duel' : 'combat'));
    ui.equipped = progress().equipped;
    const bp = new BoardPreview(Data.routes[view.routeId] || Data.routes.specimen_bay, {});
    hud.boardHost.append(bp.el);
    bp.update(view, ui);
    hud.update(view, ui);
    const log = (name) => (...a) => console.info('[hud]', name, ...a);
    hud.setHandlers(Object.fromEntries(['onSelectCard', 'onPlaceTower', 'onCancel', 'onUpgrade', 'onCloseTower', 'onAcceptContract', 'onSkipContract', 'onSend', 'onStartWave', 'onMenu', 'onSpawn', 'onResetTestBay', 'onDenied', 'onRivalPreview'].map((n) => [n, log(n)])));
    return { el, destroy: () => bp.destroy() };
  }

  const sim = await import('../../sim/index.js');
  const mode = params.mode === 'duel' ? 'duel' : 'solo';
  const match = params.match || sim.createMatch({ missionId: params.missionId || 'bay_2', mode });
  const ctl = new MatchController({ ctx, hud, match, screenEl: el, missionId: params.missionId || 'bay_2', mode });
  queueMicrotask(() => ctl.start());
  return { el, destroy: () => ctl.destroy() };
}
