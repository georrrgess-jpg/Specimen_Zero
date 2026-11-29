// Dev gallery index: links to every screen / HUD state with mock data.
import { h } from '../dom.js';

export const GALLERY = [
  ['deck', 'Command Deck', 'p.1'],
  ['sectors', 'Sector Chart', 'p.2'],
  ['loadout', 'Loadout', 'p.3'],
  ['match&state=combat', 'Live containment', 'p.4'],
  ['match&state=deploy', 'Deploy (before wave 1)', 'p.3/4'],
  ['match&state=place', 'Placement confirm', 'p.4'],
  ['match&state=denied', 'Unaffordable card', 'p.4'],
  ['match&state=upgrade', 'Tower upgrade', 'p.5'],
  ['match&state=upgraded', 'Upgrade installed', 'p.5'],
  ['match&state=contracts', 'Specimen contracts', 'p.6'],
  ['match&state=contract-active', 'Active contract', 'p.6'],
  ['match&state=boss', 'Boss event', 'p.7'],
  ['match&state=duel', 'Vs Bot duel', 'p.8'],
  ['match&state=duel-cooldown', 'Vs Bot send cooldown', 'p.8'],
  ['log', 'Specimen Log', 'p.9'],
  ['testbay', 'Test Bay', 'p.10'],
  ['testbay&state=practice', 'Practice wave', 'p.10'],
  ['debrief&kind=loss', 'Debrief: loss', 'p.11'],
  ['debrief&kind=win', 'Debrief: win', 'p.11'],
  ['debrief&kind=duel-win', 'Debrief: Vs Bot win', 'p.11'],
  ['debrief&kind=draw', 'Debrief: draw', 'p.11'],
  ['mastery', 'Tower Mastery', 'p.12'],
  ['mastery&state=earned', 'Mastery: reward earned', 'p.12'],
  ['settings', 'Settings', '—'],
];

export default function render() {
  return h('section.gallery', { 'aria-label': 'Dev gallery' },
    h('h1.display', 'Specimen Zero · UI gallery'),
    h('ul', GALLERY.map(([q, label, page]) => h('li', h('a', { href: `?screen=${q}&mock=1` }, label), h('span.muted', ` ${page}`)))));
}
