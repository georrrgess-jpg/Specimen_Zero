// Shared screen chrome: scene layer, title plates, back button, wordmark.
import { h, onTap } from '../dom.js';
import { icon } from '../icons.js';
import { applyScene, firstAvailable } from '../assets.js';

export function scene(name, variant = name) {
  return applyScene(h(`div.scene.scene-${variant}`, { 'aria-hidden': 'true' }), name);
}

/** "SPECIMEN ZERO | LOADOUT" style top-left plate pair (pages 2, 3, 9). */
export function titlePlates(main, sub) {
  return h('div.title-plates',
    h('div.cf.plate-mark', h('span.display', 'Specimen Zero')),
    sub ? h('div.cf.plate-sub', h('span.display', sub)) : null,
    main ? h('h1.sr-only', main) : null);
}

export function backButton(ctx, label = 'Back', to) {
  const b = h('button.cf.icon-btn.back-btn', { type: 'button', 'aria-label': label }, icon('back'));
  onTap(b, () => (to ? ctx.router.home() : ctx.back()));
  return b;
}

/** Live wordmark; swaps to assets/scenes/logo.png when present. */
export function wordmark(cls = '') {
  const wm = h(`div.wordmark.${cls || 'wm'}`, { role: 'img', 'aria-label': 'Specimen Zero' },
    h('span.wm-1', 'Specimen'), h('span.wm-2', 'Zero'),
    h('span.underline', h('b'), h('i'), h('i')));
  firstAvailable(['assets/scenes/logo.png', 'assets/scenes/logo.webp']).then((url) => {
    if (!url) return;
    const img = new Image();
    img.src = url; img.alt = 'Specimen Zero'; img.draggable = false;
    wm.replaceChildren(img);
    wm.classList.add('has-logo');
  });
  return wm;
}

export function starsRow(stars = [false, false, false], label = 'Stars') {
  const n = stars.filter(Boolean).length;
  return h('span.stars', { role: 'img', 'aria-label': `${label}: ${n} of 3` }, stars.map((on) => icon(on ? 'star' : 'starOutline', on ? 'on' : '')));
}
