// Settings: SFX volume, music volume, reduced flash, reset save (with confirm).
import { h, onTap } from '../dom.js';
import { icon } from '../icons.js';
import { progress, setSetting, resetSave } from '../data.js';
import { scene, backButton } from './common.js';

export default function render(ctx) {
  const s = progress().settings;
  const el = h('section', { 'aria-label': 'Settings' });

  const slider = (key, label, ic) => {
    const v = Math.round((s[key] ?? 0.7) * 100);
    const val = h('span.display.set-val', `${v}`);
    const input = h('input.slider', { type: 'range', min: 0, max: 100, step: 5, value: v, 'aria-label': label, style: { '--v': `${v}%` } });
    input.addEventListener('input', () => {
      input.style.setProperty('--v', `${input.value}%`);
      val.textContent = input.value;
      setSetting(key, Number(input.value) / 100);
    });
    return h('div.cf.set-row', icon(ic, 't-cyan set-ico'), h('span.label.set-label', label), input, val);
  };

  const flash = h('button.cf.toggle', { type: 'button', role: 'switch', 'aria-checked': String(!!s.reducedFlash), 'aria-label': 'Reduced flash' }, h('span.knob'));
  onTap(flash, () => {
    const on = flash.getAttribute('aria-checked') !== 'true';
    flash.setAttribute('aria-checked', String(on));
    setSetting('reducedFlash', on);
  });

  const reset = h('button.cf.btn.btn-threat.btn-sm', { type: 'button' }, icon('trash'), 'Reset save');
  onTap(reset, () => {
    const yes = h('button.cf.btn.btn-threat', { type: 'button' }, 'Erase progress');
    const no = h('button.cf.btn.btn-ghost', { type: 'button', 'data-autofocus': true }, 'Cancel');
    const modal = h('div.modal-backdrop', { role: 'alertdialog', 'aria-modal': 'true', 'aria-labelledby': 'reset-t' },
      h('div.cf.panel.amber.modal', h('h2.display#reset-t', 'Reset save?'), h('p', 'Mission stars, Specimen Log and mastery progress will be erased.'), h('div.row', no, yes)));
    onTap(no, () => modal.remove());
    onTap(yes, () => { resetSave(); modal.remove(); ctx.go('settings', {}, { replace: true }); });
    el.append(modal);
    no.focus();
  });

  el.append(
    scene('command_deck', 'settings'),
    h('div.set-head', backButton(ctx), h('div.cf.plate-big', h('h1.display', 'Settings'))),
    h('div.cf.panel.cyan.set-panel',
      slider('sfx', 'Effects volume', 'sound'),
      slider('music', 'Music volume', 'music'),
      h('div.cf.set-row', icon('flash', 't-cyan set-ico'), h('span.label.set-label', 'Reduced flash'), h('span.set-hint.muted', 'Softer glows and impact flashes'), flash),
      h('div.cf.set-row.danger', icon('trash', 't-amber set-ico'), h('span.label.set-label', 'Saved progress'), h('span.set-hint.muted', 'Stars, log and mastery'), reset)));
  return el;
}
