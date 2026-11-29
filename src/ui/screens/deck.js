// Command Deck (art book p.1): observation window with the Splitjaw, wordmark, CONTAINMENT / DUEL / TEST BAY.
import { h, onTap } from '../dom.js';
import { icon } from '../icons.js';
import { sprite } from '../assets.js';
import { Data, nextMissionId, mission, progress } from '../data.js';
import { scene, wordmark } from './common.js';

export default function render(ctx) {
  const next = nextMissionId();
  const m = mission(next);
  const sector = Data.sectors.find((s) => s.missions.includes(next));
  const cleared = Object.values(progress().missions).some((x) => x.cleared);

  const containment = h('button.cf.btn.btn-primary.btn-xl.deck-main', { type: 'button', 'data-autofocus': true, 'aria-label': 'Containment, solo campaign' }, 'Containment');
  const duel = h('button.cf.btn.btn-secondary.btn-lg.deck-sub', { type: 'button', 'aria-label': 'Duel, Vs Bot' }, 'Duel', h('span.cf.tag.outline', 'Vs Bot'));
  const test = h('button.cf.btn.btn-secondary.btn-lg.deck-sub', { type: 'button', 'aria-label': 'Test Bay, practice' }, 'Test Bay');
  onTap(containment, () => ctx.go('sectors', { sectorId: sector?.id, missionId: next }));
  onTap(duel, () => ctx.go('loadout', { missionId: 'bay_2' in Data.missions ? 'bay_2' : next, mode: 'duel' }));
  onTap(test, () => ctx.go('testbay', { presetId: 'frozen_splitjaws' }));

  const resume = h('button.resume.label', { type: 'button' },
    icon('play', 't-cyan'), h('span', cleared ? 'Resume ' : 'Start '), h('b', `${(sector?.name || '').toUpperCase()} · ${(m?.name || '').toUpperCase()}`));
  onTap(resume, () => ctx.go('loadout', { missionId: next, mode: 'solo' }));

  const nav = [
    ['log', 'Specimen Log', 'log'],
    ['trophy', 'Tower Mastery', 'mastery'],
    ['gear', 'Settings', 'settings'],
  ].map(([ic, label, to]) => {
    const b = h('button.cf.icon-btn', { type: 'button', 'aria-label': label, title: label }, icon(ic));
    onTap(b, () => ctx.go(to));
    return b;
  });

  return h('section', { 'aria-label': 'Command Deck' },
    scene('command_deck', 'deck'),
    // CSS/sprite fallback of the observation window; hidden automatically once the baked scene loads.
    h('div.deck-window', { 'aria-hidden': 'true' },
      h('div.dw-sign.display', 'Quarantine'),
      h('div.dw-glass', h('div.dw-beast', sprite('creature', 'splitjaw')), h('div.dw-fog')),
      h('div.dw-lamp')),
    h('div.deck-left',
      wordmark('wm-deck'),
      h('div.deck-actions', containment, duel, test),
      resume),
    h('nav.deck-nav', { 'aria-label': 'More' }, nav));
}
