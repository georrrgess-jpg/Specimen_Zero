// Tower Mastery (page 12): tower list, big preview (shows the equipped cosmetic), feat progress, reward card.
//   ?screen=mastery&mock=1[&state=earned]
import { h, onTap, clear } from '../dom.js';
import { icon, slashes } from '../icons.js';
import { sprite, cosmeticVariant } from '../assets.js';
import { Data, UPPER, creature, progress, featProgress, setEquipped } from '../data.js';
import { scene } from './common.js';

export default function render(ctx, params = {}) {
  if (ctx.mock && params.state === 'earned') progress().feats.cryo_glacier = 12;
  let current = params.tower || Data.kit[0];
  const list = h('div.cf.panel.ms-list');
  const preview = h('div.ms-preview');
  const right = h('div.ms-right');

  function draw() {
    clear(list); clear(preview); clear(right);
    for (const id of Data.kit) {
      const t = Data.towers[id];
      const b = h(`button.cf.ms-tower${id === current ? '.current' : ''}`, { type: 'button', 'aria-pressed': String(id === current) },
        h('span.mt-art', sprite('tower', id, { variant: cosmeticVariant(id, progress().equipped?.[id]) })), h('span.display.mt-name', UPPER(t.name)));
      onTap(b, () => { current = id; draw(); });
      list.append(b);
    }
    const equipped = progress().equipped?.[current];
    preview.append(
      h('div.ms-spot', { 'aria-hidden': 'true' }),
      h('div.ms-big', sprite('tower', current, { variant: cosmeticVariant(current, equipped), alt: `${Data.towers[current].name}${equipped ? ' with ' + (Data.cosmetics[equipped]?.name || '') : ''}` })),
      h('div.ms-plinth', { 'aria-hidden': 'true' }));

    const feats = Object.values(Data.feats).filter((f) => f.tower === current);
    if (!feats.length) {
      right.append(h('div.cf.panel.ms-feat.empty', h('span.label.muted', 'No feats for this tower yet')));
    }
    for (const f of feats) {
      const { have, need, unlocked } = featProgress(f.id);
      const done = unlocked;
      const cos = Data.cosmetics[f.reward] || { name: f.name };
      const frozenFeat = f.when?.frozen || /frozen/i.test(f.text || '');
      right.append(h('div.cf.panel.cyan.ms-feat',
        h('div.mf-top',
          h(`span.mf-art${frozenFeat ? '.iced' : ''}`, sprite('creature', f.when?.creature || 'splitjaw')),
          h('span.sep'),
          h('span.display.mf-text', UPPER(featLabel(f)))),
        h('div.mf-prog', h('div.bar.lg', { role: 'progressbar', 'aria-valuenow': have, 'aria-valuemax': need, style: { '--v': `${(100 * have) / need}%` } }, h('i')), h('span.display', `${have} / ${need}`))));
      const isOn = equipped === f.reward;
      const reward = h(`button.cf.panel.amber.ms-reward${done ? '' : '.locked'}${isOn ? '.on' : ''}`, {
        type: 'button', disabled: !done, 'aria-pressed': String(isOn),
        'aria-label': done ? `${cos.name}: ${isOn ? 'equipped, tap to unequip' : 'tap to equip'}` : `${cos.name}: locked`,
      },
      h('span.mr-swatch', done ? icon('snow') : icon('lock')),
      h('span.sep'),
      h('span.display.mr-name', UPPER(cos.name)),
      h('span.cf.tag.mr-state', done ? (isOn ? 'Equipped' : 'Equip') : `${need - have} to go`));
      onTap(reward, () => { if (!done) return; setEquipped(current, isOn ? null : f.reward); draw(); });
      right.append(reward);
    }
    const back = h('button.cf.btn.btn-primary.btn-lg.ms-back', { type: 'button' }, 'Back to deck');
    onTap(back, () => ctx.router.home());
    right.append(back);
  }
  draw();

  return h('section', { 'aria-label': 'Tower Mastery' },
    scene('tower_mastery', 'mastery'),
    h('div.cf.db-mark.ms-mark', h('span.display', 'Specimen Zero')),
    h('div.ms-title', slashes(3), h('div.cf.plate-big', h('h1.display', 'Tower Mastery')), slashes(3)),
    h('div.ms-body', list, preview, right));
}

function featLabel(f) {
  if (f.when?.event === 'enemyDied') {
    const c = creature(f.when.creature).name;
    return `Finish ${f.target} ${f.when.frozen ? 'frozen ' : ''}${c}s`;
  }
  return f.text || f.name;
}
