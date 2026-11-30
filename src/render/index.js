// RENDER lane public entry. See board.js / input.js / audio.js / fx.js / layout.js / assets.js.
export { BoardRenderer } from './board.js';
export { BoardInput } from './input.js';
export { Assets, towerFileKey } from './assets.js';
export { createAudio } from './audio.js';
export { Fx } from './fx.js';
export { computeLayout, worldToScreen, screenToWorld, routeIntrusions, measureHud, matchGeometry, gateCover, PLAYABLE_W } from './layout.js';
import { PLAYABLE_W } from './layout.js';

import { BoardRenderer } from './board.js';
import { BoardInput } from './input.js';
import { Assets } from './assets.js';
import { createAudio } from './audio.js';

let sharedAssets = null;
let sharedAudio = null;
export function getAssets() { return sharedAssets || (sharedAssets = new Assets()); }
export function getAudio(opts) { return sharedAudio || (sharedAudio = createAudio(opts)); }

/**
 * Create canvas + renderer + input inside `host` (fills it; host should be position:relative).
 * opts: { match, boardIndex, options (BoardRenderer options), onPadTap, onTowerTap, onBackgroundTap, onHover, audio }
 * → { canvas, renderer, input, audio, destroy() }
 */
export function createBoardView(host, opts = {}) {
  const canvas = document.createElement('canvas');
  canvas.className = 'sz-board-canvas';
  Object.assign(canvas.style, { position: 'absolute', inset: '0', width: '100%', height: '100%', display: 'block' });
  host.append(canvas);
  const audio = opts.audio === false ? null : (opts.audio || getAudio());
  const renderer = new BoardRenderer({ canvas, assets: getAssets(), options: { audio, ...(opts.options || {}) } });
  if (opts.match) renderer.setMatch(opts.match);
  if (opts.boardIndex) renderer.setBoardIndex(opts.boardIndex);
  const input = opts.miniMode || opts.options?.miniMode ? null : new BoardInput({
    canvas, renderer,
    onPadTap: opts.onPadTap, onTowerTap: opts.onTowerTap, onBackgroundTap: opts.onBackgroundTap,
    onHover: (hit) => { renderer.setUiState({ hoverPadId: hit?.kind === 'pad' ? hit.padId : null }); opts.onHover?.(hit); },
  });
  return {
    canvas, renderer, input, audio,
    destroy() { input?.destroy(); renderer.destroy(); canvas.remove(); },
  };
}

/**
 * Adapter for the UI lane's MatchController (src/ui/matchController.js):
 *   mountBoard(host, { route, match, getUi, onPadTap, onTowerTap, onEmptyTap }) → { render(view, ui, events), destroy() }
 * The controller steps the sim and drains events; we only draw, play sounds and hit-test.
 */
export function mountBoard(host, { match, getUi, onPadTap, onTowerTap, onEmptyTap, options } = {}) {
  const ui0 = getUi?.() || {};
  const bv = createBoardView(host, {
    match, boardIndex: ui0.boardIndex || 0,
    options: { incomingLabel: false, playableW: PLAYABLE_W, ...(options || {}) },
    onPadTap, onTowerTap, onBackgroundTap: () => onEmptyTap?.(),
  });
  const { renderer, audio } = bv;
  let lastEquipped = null;
  let lastSettings = null;
  let entryLayout = null;
  // the strip/tray overlay the canvas: re-measure when they change size (fonts, media queries)
  let hudRo = null;
  const layoutRoot = host.parentElement;
  if (typeof ResizeObserver !== 'undefined' && layoutRoot) {
    hudRo = new ResizeObserver(() => renderer.resize());
    for (const sel of ['#hud-top', '#hud-tray', '#hud-rail']) { const el = layoutRoot.querySelector(sel); if (el) hudRo.observe(el); }
  }
  document.fonts?.ready?.then(() => renderer.resize()).catch(() => {});
  return {
    renderer, audio,
    render(view, ui = getUi?.() || {}, events = []) {
      if ((ui.boardIndex || 0) !== renderer.boardIndex) renderer.setBoardIndex(ui.boardIndex || 0);
      if (ui.equipped && ui.equipped !== lastEquipped) { lastEquipped = ui.equipped; renderer.setCosmetics({ equipped: ui.equipped }); }
      if (ui.settings && ui.settings !== lastSettings) {
        lastSettings = ui.settings;
        renderer.setOptions({ reducedFlash: !!ui.settings.reducedFlash, effectsQuality: ui.settings.effectsQuality ?? 1 });
        audio?.setVolumes?.({ sfx: ui.settings.sfx, music: ui.settings.music });
      }
      renderer.setUiState({
        armedTower: ui.selectedCard || null,
        previewPadId: ui.pendingPad || null,
        selectedTowerUid: ui.selectedTower ?? null,
        showRanges: !!ui.showRanges,
      });
      if (events?.length) {
        renderer.handleEvents(events);
        if (audio) for (const ev of events) audio.handleEvent(ev, renderer.boardIndex);
      }
      renderer.frame(performance.now(), { view });
      if (entryLayout !== renderer.layout && renderer.route && renderer.layout) {
        // anchor the DOM INCOMING warning at the spawn gate
        const e = renderer.route.entry || { x: renderer.route.path[0][0], y: renderer.route.path[0][1] };
        const s = renderer.worldToScreen(e.x, e.y);
        host.style.setProperty('--entry-x', `${Math.round(s.x)}px`);
        host.style.setProperty('--entry-y', `${Math.round(s.y)}px`);
        entryLayout = renderer.layout;
      }
    },
    destroy() { hudRo?.disconnect(); bv.destroy(); },
  };
}
