// Specimen Log (page 9): species list (undiscovered = silhouette), hero portrait on a holo pedestal,
// rule cards, TEST COUNTER -> Test Bay preset.
import { h, onTap, clear } from '../dom.js';
import { icon } from '../icons.js';
import { sprite } from '../assets.js';
import { Data, UPPER, creature, progress } from '../data.js';
import { scene, titlePlates, backButton } from './common.js';

const ORDER = ['splitjaw', 'hull_crawler', 'skitter', 'splitjaw_offspring', 'breach_titan'];

// Two glanceable rule cards per species (visual + a few words). Copy follows src/content/speciesLog.js.
const RULES = {
  splitjaw: [
    { text: 'Splits into two', art: () => h('div.rc-split', sprite('creature', 'splitjaw_offspring'), h('span.rc-arrows', { 'aria-hidden': 'true' }), sprite('creature', 'splitjaw_offspring')) },
    { text: 'Finish while frozen', ico: 'snow' },
  ],
  hull_crawler: [{ text: 'Shell blocks 40%', ico: 'shield' }, { text: 'Pierce the armor', ico: 'target' }],
  skitter: [{ text: 'Fast packs', ico: 'chevrons' }, { text: 'Slow, then splash', ico: 'blast' }],
  splitjaw_offspring: [{ text: 'Sprints to the gate', ico: 'chevrons' }, { text: 'Prevent with frozen kills', ico: 'snow' }],
  breach_titan: [{ text: 'Core opens on the route', ico: 'warn' }, { text: 'Focus fire on the core', ico: 'target' }],
};

export default function render(ctx, params = {}) {
  const seen = new Set(progress().species || []);
  const ids = ORDER.filter((id) => Data.creatures[id] || Data.log[id]);
  let current = params.creature && seen.has(params.creature) ? params.creature : (ids.find((id) => seen.has(id)) || ids[0]);

  const list = h('ul.log-list', { role: 'listbox', 'aria-label': 'Species' });
  const center = h('div.log-center');
  const right = h('div.log-right');

  function draw() {
    clear(list);
    for (const id of ids) {
      const known = seen.has(id);
      const name = known ? UPPER(creature(id).name) : 'Unknown';
      const b = h(`button.cf.log-entry${id === current ? '.current' : ''}${known ? '' : '.locked'}`, {
        type: 'button', role: 'option', 'aria-selected': String(id === current), 'aria-label': known ? name : 'Undiscovered specimen',
      },
      h('span.le-art', sprite('creature', id)),
      h('span.le-name.display', name),
      known ? null : icon('lock', 'le-lock'));
      onTap(b, () => { if (known) { current = id; draw(); } });
      list.append(h('li', b));
    }
    clear(center);
    clear(right);
    const known = seen.has(current);
    const entry = Data.log[current] || {};
    center.append(
      h('div.holo', { 'aria-hidden': 'true' }, h('div.holo-arc'), h('div.holo-glass')),
      h(`div.hero${known ? '' : '.unknown'}`, sprite('portrait', current, { alt: creature(current).name })),
      h('div.pedestal', { 'aria-hidden': 'true' }, h('i'), h('b')),
      h('h2.sr-only', known ? creature(current).name : 'Undiscovered'));
    if (!known) {
      right.append(h('div.cf.panel.rule-card.amber', h('span.rc-text.display', 'Encounter it to log it')));
      return;
    }
    for (const r of RULES[current] || []) {
      right.append(h('div.cf.panel.amber.rule-card', h('span.rc-text.display', UPPER(r.text)), r.art ? r.art() : icon(r.ico, 'rc-ico t-cyan')));
    }
    const test = h('button.cf.btn.btn-primary.btn-xl.test-counter', { type: 'button', 'aria-label': `Test counter for ${creature(current).name}` }, 'Test counter');
    onTap(test, () => ctx.go('testbay', { presetId: entry.preset || 'frozen_splitjaws' }));
    right.append(h('p.log-counter', entry.counter || ''), test);
  }
  draw();

  return h('section', { 'aria-label': 'Specimen Log' },
    scene('specimen_log', 'log'),
    h('div.log-head', backButton(ctx), h('div.cf.plate-big', h('span.display', 'Specimen Log'))),
    h('div.log-body', h('div.cf.panel.log-left', list), center, right));
}
