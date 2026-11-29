// Test Bay (page 10): practice sandbox. Opened from the deck, a Specimen Log entry (preset), or a
// solo defeat (failed-wave replay: params.match is a practice Match from match.createPractice()).
//   ?screen=testbay&mock=1[&state=practice]
import { h } from '../dom.js';
import { Hud } from '../hud.js';
import { BoardPreview } from '../boardPreview.js';
import { mockView } from '../mockView.js';
import { MatchController } from '../matchController.js';
import { Data } from '../data.js';

export default async function render(ctx, params = {}) {
  const el = h('section', { 'aria-label': 'Test Bay' });
  const hud = new Hud().mount(el);

  if (ctx.mock) {
    const { view, ui } = mockView(params.state === 'practice' ? 'practice' : 'testbay');
    if (params.presetId) ui.presetId = params.presetId;
    const bp = new BoardPreview(Data.routes.specimen_bay, {});
    hud.boardHost.append(bp.el);
    bp.update(view, ui);
    hud.update(view, ui);
    return { el, destroy: () => bp.destroy() };
  }

  const sim = await import('../../sim/index.js');
  const presetId = params.presetId || 'frozen_splitjaws';
  const match = params.match || sim.createTestBay({ presetId });
  const mode = match.view().mode;
  const ctl = new MatchController({ ctx, hud, match, screenEl: el, missionId: params.missionId, mode, presetId });
  queueMicrotask(() => ctl.start());
  return { el, destroy: () => ctl.destroy() };
}
