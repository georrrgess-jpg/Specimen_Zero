// In-match HUD (DOM). Pure view: reads the sim's `match.view()` (src/sim/README.md §3) plus a small
// controller-owned `ui` selection object, and reports intent through handler callbacks. Never mutates state.
//
//   const hud = new Hud();
//   hud.mount(container);                       // builds #hud-top, #board-host, #hud-tray, #hud-rail
//   hud.setHandlers({ onSelectCard, onPlaceTower, onCancel, onUpgrade, onCloseTower, onAcceptContract,
//                     onSkipContract, onSend, onStartWave, onMenu, onRivalPreview, onSpawn, onResetTestBay, onDenied });
//   hud.update(view, ui);                       // call every frame; sections re-render only when their data changes
//   hud.toast('Split prevented', 'cyan');       // brief callout over the board
//
// ui = { boardIndex=0, selectedCard, pendingPad, selectedTower, deniedCard, toasts:[{id,text,kind}], presetId, sendCooldownMax }
// Layout: the board (#board-host) is the area left of the rail and above the tray, so the lane stays visible
// whenever a rail pane is open. RENDER mounts its canvas inside #board-host and may set --entry-x/--entry-y
// (px or %) on #board-host to anchor the INCOMING warning at the spawn gate.

import { h, clear, onTap, fmt } from './dom.js';
import { icon, slashes } from './icons.js';
import { sprite, cosmeticVariant } from './assets.js';
import { minimap } from './minimap.js';
import { Data, UPPER, BRANCH_SHORT, creature as creatureDef } from './data.js';
import { matchGeometry } from '../render/layout.js';

const SEND_WINDOW = 24;
const SEND_FROM_WAVE = 3;
const SEND_COOLDOWN = 8;

const sig = (o) => JSON.stringify(o);
const shortBranch = (b) => String(b || '').split('.').pop();

export class Hud {
  constructor() {
    this.handlers = {};
    this.sigs = {};
    this.local = { contractChoice: 0, packType: null, packCounts: {}, rivalExpanded: false };
    this.toastId = 0;
  }

  mount(container) {
    this.root = h('div.match-layout#match-layout',
      this.top = h('header#hud-top', { role: 'banner' }),
      this.boardHost = h('div#board-host', { 'aria-label': 'Containment lane' }),
      this.overlay = h('div#hud-overlay', { 'aria-live': 'polite' },
        this.toastLayer = h('div.toast-layer'),
        this.incomingEl = h('div.incoming-slot')),
      this.tray = h('nav#hud-tray', { 'aria-label': 'Build towers' }),
      this.rail = h('aside#hud-rail', { 'aria-label': 'Context actions' }));
    container.append(this.root);
    // board scale / rail width / side letterbox (render/layout.js matchGeometry, round-2 layout decision)
    this.applyGeometry = () => {
      const r = this.root, cs = getComputedStyle(r);
      const W = r.clientWidth - parseFloat(cs.paddingLeft) - parseFloat(cs.paddingRight);
      const H = r.clientHeight - parseFloat(cs.paddingTop) - parseFloat(cs.paddingBottom);
      if (W <= 0 || H <= 0) return;
      // the tray height depends on the tile size (css --tray-h), so estimate it from the same formula instead of
      // measuring (a measurement taken before --tile exists would feed back into the scale)
      const rem = parseFloat(getComputedStyle(document.documentElement).fontSize) || 16;
      const trayFor = (S) => (innerHeight <= 430 ? 52 : Math.max(52, Math.min(4.6 * rem, S * 1.02)));
      let g = matchGeometry(W, H);
      g = matchGeometry(W, H, { tray: trayFor(g.scale) });
      g = matchGeometry(W, H, { tray: trayFor(g.scale) });
      r.style.setProperty('--side', `${Math.floor(g.side)}px`);
      r.style.setProperty('--rail-w', `${Math.ceil(g.rail)}px`);
      r.style.setProperty('--tile', `${g.scale.toFixed(1)}px`);
      this.geometry = g;
    };
    if (typeof ResizeObserver !== 'undefined') { this.ro = new ResizeObserver(this.applyGeometry); this.ro.observe(this.root); }
    requestAnimationFrame(this.applyGeometry);
    return this;
  }

  setHandlers(handlers) {
    Object.assign(this.handlers, handlers);
    return this;
  }

  emit(name, ...args) {
    const fn = this.handlers[name];
    if (fn) fn(...args);
  }

  destroy() { this.ro?.disconnect(); this.root?.remove(); }

  toast(text, kind = 'cyan') {
    const t = h(`div.cf.toast.${kind}`, { role: 'status' }, text);
    this.toastLayer.append(t);
    while (this.toastLayer.children.length > 2) this.toastLayer.firstElementChild.remove();
    setTimeout(() => t.remove(), 1700);
  }

  update(view, ui = view?.ui || {}) {
    if (!view || !this.root) return;
    this.view = view;
    this.ui = ui;
    const bi = ui.boardIndex ?? 0;
    const b = view.boards?.[bi];
    if (!b) return;
    this.root.dataset.mode = view.mode;
    this.root.dataset.phase = view.phase;

    this.section('top', this.top, () => this.renderTop(view, b), [view.mode, view.phase, view.wave?.current, view.wave?.total, b.lives, b.maxLives, view.boards[1]?.lives, ui.presetId]);
    this.tickCredits(b.credits);
    this.section('tray', this.tray, () => this.renderTray(view, b), [view.mode, view.phase, b.credits, ui.selectedCard, ui.deniedCard, ui.equipped]);
    const pane = this.pickPane(view, b, ui);
    this.root.dataset.pane = pane;
    this.section('rail', this.rail, () => this.renderRail(pane, view, b), this.railSig(pane, view, b, ui));
    this.section('incoming', this.incomingEl, () => this.renderIncoming(b), [b.incoming?.[0]?.type, Math.ceil(b.incoming?.[0]?.eta ?? -1)]);
    for (const t of ui.toasts || []) {
      if (this.seenToast?.has(t.id)) continue;
      (this.seenToast ||= new Set()).add(t.id);
      this.toast(t.text, t.kind);
    }
  }

  /** Wallet tick-up/down toward the real balance (~0.35 s); the DOM label/aria always carry the real value. */
  tickCredits(target) {
    const now = performance.now();
    const dt = Math.min(0.1, ((now - (this.lastTick || now)) / 1000));
    this.lastTick = now;
    if (this.shownCredits == null || Math.abs(target - this.shownCredits) > 2000) this.shownCredits = target;
    const d = target - this.shownCredits;
    this.shownCredits = Math.abs(d) < 0.5 ? target : this.shownCredits + d * Math.min(1, dt * 12);
    if (this.creditNum) this.creditNum.textContent = fmt(Math.round(this.shownCredits));
    if (this.creditPill && this.creditPill.dataset.credits !== String(target)) {
      this.creditPill.dataset.credits = String(target);
      this.creditPill.setAttribute('aria-label', `Credits ${fmt(target)}`);
      this.creditPill.classList.remove('bump'); void this.creditPill.offsetWidth; this.creditPill.classList.add(d > 0 ? 'bump' : 'spend');
    }
  }

  /** Big wave-start callout under the strip, e.g. "WAVE 3 · 2 SPLITJAWS" (1.4 s). */
  banner(title, sub, kind = 'cyan') {
    this.bannerEl?.remove();
    this.bannerEl = h(`div.cf.wave-banner.${kind}`, { role: 'status' }, h('span.display.wb-title', title), sub ? h('span.display.wb-sub', sub) : null);
    this.overlay.append(this.bannerEl);
    const el = this.bannerEl;
    setTimeout(() => el.remove(), 1500);
  }

  /** Brief screen-edge pulse for a life loss (hidden with reduced flash). */
  pulse(kind = 'red') {
    const v = this.vignette || (this.vignette = h('div.hit-vignette', { 'aria-hidden': 'true' }));
    if (!v.isConnected) this.overlay.append(v);
    v.className = `hit-vignette ${kind}`; void v.offsetWidth; v.classList.add('on');
  }

  section(key, el, render, data) {
    const s = sig(data);
    if (this.sigs[key] === s) return;
    this.sigs[key] = s;
    clear(el);
    const out = render();
    if (out) el.append(...[out].flat().filter(Boolean));
  }

  // ---------------------------------------------------------------- top strip
  renderTop(view, b) {
    // pages 13/14: other sectors put the arena name in the wordmark plate
    const sector = Data.sectors?.find((x) => x.missions.includes(view.missionId));
    const mark = h('div.cf.hud-mark', h('span.display', sector && sector.id !== 'specimen_bay' && view.mode !== 'testbay' ? sector.name : 'Specimen Zero'));
    const menu = h('button.cf.icon-btn.hud-menu', { type: 'button', 'aria-label': 'Pause menu' }, icon('pause'));
    onTap(menu, () => this.emit('onMenu'));
    this.creditNum = h('span.credit-num', fmt(Math.round(this.shownCredits ?? b.credits)));
    const credits = this.creditPill = h('div.pill.credits', { 'aria-label': `Credits ${fmt(b.credits)}`, dataset: { credits: b.credits } }, icon('coin', 't-amber'), this.creditNum);

    if (view.mode === 'testbay') {
      return [mark, h('div.hud-title.display', 'Test Bay'), h('div.hud-sp'), credits, h('span.cf.tag', 'Practice'), menu];
    }
    const lives = (who, l, max, cls) => h(`div.lives.${cls}`, { 'aria-label': `${who || 'Lives'} ${l} of ${max}` },
      h('div.lives-row', icon(cls === 'rival' ? 'heart' : (who ? 'shield' : 'heart'), cls === 'rival' ? 't-red' : 't-cyan'),
        who ? h('span.who.label', who) : null, h('span.pill', `${fmt(l)} / ${max}`)),
      h(`div.bar${cls === 'rival' ? '.red' : ''}`, { style: { '--v': `${(100 * l) / max}%` } }, h('i')));

    const pre = view.phase === 'deploy' || view.phase === 'intermission';
    const waveEl = pre && view.mode !== 'practice'
      ? h('div.wave.display', 'Before wave ', h('span.t-amber', String((view.wave?.current ?? 0) + 1)))
      : h('div.wave.display', view.mode === 'practice' ? 'Practice · ' : '', `Wave ${view.wave?.current ?? 0} / ${view.wave?.total ?? 8}`);

    if (view.mode === 'duel') {
      const r = view.boards[1] || { lives: 0, maxLives: 20 };
      return [mark, h('span.cf.tag.vsbot', { 'aria-label': 'Vs Bot duel' }, 'Vs Bot'), waveEl, h('div.hud-sep'),
        lives('You', b.lives, b.maxLives, 'you'), lives('Rival', r.lives, r.maxLives, 'rival'), h('div.hud-sp'), h('div.cf.credit-box', credits), menu];
    }
    return [mark, waveEl, h('div.hud-sep'), lives(null, b.lives, b.maxLives, 'solo'), h('div.hud-sp'), credits, menu];
  }

  // ---------------------------------------------------------------- tray
  renderTray(view, b) {
    const ended = ['won', 'lost', 'draw'].includes(view.phase);
    return h('div.tray-cards', Data.kit.map((id) => {
      const t = Data.towers[id];
      const poor = b.credits < t.cost;
      const sel = this.ui.selectedCard === id;
      const card = h(`button.cf.build-card${sel ? '.selected' : ''}${poor ? '.poor' : ''}${this.ui.deniedCard === id ? '.shake' : ''}`, {
        type: 'button', 'aria-pressed': String(sel), disabled: ended,
        'aria-label': `${t.name}, ${t.cost} credits${poor ? ', not enough credits' : ''}`, dataset: { tower: id },
      },
      h('span.bc-art', sprite('tower', id, { variant: cosmeticVariant(id, this.ui.equipped?.[id]) })),
      h('span.bc-name.display', UPPER(t.name)),
      h('span.bc-price', icon('coin'), String(t.cost)));
      onTap(card, () => {
        if (poor) {
          card.classList.remove('shake'); void card.offsetWidth; card.classList.add('shake');
          this.emit('onDenied', 'insufficient_funds', id);
          return;
        }
        this.emit('onSelectCard', sel ? null : id);
      });
      return card;
    }));
  }

  // ---------------------------------------------------------------- rail
  pickPane(view, b, ui) {
    if (view.mode === 'testbay') return ui.selectedCard && ui.pendingPad ? 'place' : (ui.selectedTower != null ? 'upgrade' : 'testbay');
    if (ui.selectedCard && ui.pendingPad) return 'place';
    if (ui.selectedTower != null && b.towers.some((t) => t.uid === ui.selectedTower)) return 'upgrade';
    if (b.contract?.offer && !b.contract.offer.answered && view.phase === 'intermission') return 'contracts';
    if (b.enemies?.some((e) => creatureDef(e.type).boss)) return 'boss';
    if (view.mode === 'duel') return 'duel';
    if (view.mode === 'practice') return 'practice';
    return 'next';
  }

  railSig(pane, view, b, ui) {
    switch (pane) {
      case 'place': return [pane, ui.selectedCard, ui.pendingPad, b.credits >= (Data.towers[ui.selectedCard]?.cost ?? 0)];
      case 'upgrade': { const t = b.towers.find((x) => x.uid === ui.selectedTower); return [pane, t?.uid, t?.branch, b.credits]; }
      case 'contracts': return [pane, b.contract.offer, this.local.contractChoice];
      case 'boss': {
        const ti = b.enemies.find((e) => creatureDef(e.type).boss);
        return [pane, Math.ceil(ti.hp), ti.maxHp, ti.coreOpen, this.escort(b, ti.uid)];
      }
      case 'duel': {
        const cd = Math.ceil(b.sendCooldown || 0);
        return [pane, cd, b.credits, this.sendOpen(view), view.boards[1]?.towers?.length, (view.boards[1]?.enemies || []).map((e) => Math.round(e.frac * 40)), this.local.rivalExpanded, view.phaseTimer && Math.ceil(view.phaseTimer)];
      }
      case 'testbay': return [pane, this.local.packType, this.local.packCounts, ui.presetId];
      default: return [pane, view.phase, view.nextWave, b.contract?.active, view.wave?.nextGroupIn != null];
    }
  }

  renderRail(pane, view, b) {
    const fn = {
      place: () => this.paneplace(b), upgrade: () => this.paneUpgrade(b), contracts: () => this.paneContracts(b),
      boss: () => this.paneBoss(view, b), duel: () => this.paneDuel(view, b), testbay: () => this.paneTestBay(),
      practice: () => this.paneNext(view, b, true), next: () => this.paneNext(view, b),
    }[pane];
    return h(`div.rail-pane.pane-${pane}`, fn());
  }

  paneNext(view, b, practice = false) {
    const pre = view.phase === 'deploy' || view.phase === 'intermission';
    const groups = view.nextWave?.groups || [];
    const counts = new Map();
    for (const g of groups) counts.set(g.type, (counts.get(g.type) || 0) + g.count);
    const out = [];
    if (practice) out.push(h('div.cf.header-plate.rail-head.display', 'Scenario'), h('div.rail-sub.label.t-amber', `Failed wave ${view.wave?.current ?? ''}`));
    out.push(h('div.cf.panel.cyan.next-wave',
      h('h2.panel-title', 'Next wave'),
      counts.size
        ? h('div.nw-list', [...counts].map(([type, n], i) => h(`div.nw-item${i === 0 ? '.lead' : ''}`,
          h('span.nw-art', sprite('creature', type)), h('span.nw-n.display', `×${n}`))))
        : h('div.nw-empty.label.muted', view.phase === 'combat' ? 'Final wave' : '—')));
    const c = b.contract?.active;
    if (c && c.status !== 'failed') {
      out.push(h('div.cf.contract-mini', { class: c.status === 'completed' ? 'done' : '' },
        icon(c.kind === 'kill_frozen' ? 'snow' : 'flag', c.kind === 'kill_frozen' ? 't-cyan' : 't-amber'),
        h('div.cm-text', h('span.label', contractShort(c)), h('div.bar', { style: { '--v': `${(100 * c.progress) / c.count}%` } }, h('i'))),
        h('span.cm-n.display', `${c.progress}/${c.count}`)));
    }
    if (pre && view.mode !== 'duel') {
      const sw = h('button.cf.btn.btn-primary.btn-lg.start-wave', { type: 'button' }, icon('play'), 'Start wave');
      onTap(sw, () => this.emit('onStartWave'));
      out.push(h('div.rail-actions', sw));
    }
    if (practice) {
      const rs = h('button.cf.btn.btn-secondary.reset', { type: 'button' }, icon('retry'), 'Reset wave');
      onTap(rs, () => this.emit('onResetTestBay'));
      out.push(rs);
    }
    return out;
  }

  paneplace(b) {
    const id = this.ui.selectedCard;
    const t = Data.towers[id];
    const poor = b.credits < t.cost;
    const ok = h('button.cf.btn.btn-primary.btn-lg', { type: 'button', disabled: poor }, 'Confirm');
    const cancel = h('button.cf.btn.btn-ghost', { type: 'button' }, 'Cancel');
    onTap(ok, () => { if (!poor) this.emit('onPlaceTower', id, this.ui.pendingPad); });
    onTap(cancel, () => this.emit('onCancel'));
    return [
      h('div.cf.panel.cyan.place-pane',
        h('div.up-head', h('span.up-art', sprite('tower', id)), h('span.display.up-name', UPPER(t.name))),
        h('div.place-stats',
          h('span.label.muted', 'Range'), h('span.display', `${t.range}`),
          h('span.label.muted', 'Cost'), h('span.cf.price', icon('coin'), String(t.cost))),
        poor ? h('div.label.t-red.need', `Need ${t.cost - b.credits} more`) : null),
      h('div.rail-actions.col', ok, cancel),
    ];
  }

  paneUpgrade(b) {
    const tw = b.towers.find((x) => x.uid === this.ui.selectedTower);
    const def = Data.towers[tw.towerId];
    const close = h('button.cf.icon-btn.pane-close', { type: 'button', 'aria-label': 'Close tower panel' }, icon('close'));
    onTap(close, () => this.emit('onCloseTower'));
    const head = h('div.cf.panel.cyan.up-headpanel', h('div.up-head', h('span.up-art', sprite('tower', tw.towerId, { variant: cosmeticVariant(tw.towerId, this.ui.equipped?.[tw.towerId]) })), h('span.display.up-name', UPPER(def.name))), close);
    if (tw.branch) {
      const br = def.branches?.[tw.branch] || { name: shortBranch(tw.branch) };
      return [head, h('div.cf.panel.cyan.branch.installed',
        h('span.br-art', sprite('tower', tw.towerId, { variant: shortBranch(tw.branch) })),
        h('div.br-text', h('span.display.br-name', UPPER(br.name)), h('span.label.muted', BRANCH_SHORT[tw.branch] || '')),
        h('span.cf.tag.outline', icon('check'), 'Installed'))];
    }
    const cost = def.upgradeCost;
    const cards = Object.values(def.branches || {}).map((br) => {
      const poor = b.credits < cost;
      const card = h(`button.cf.panel.cyan.branch${poor ? '.poor' : ''}`, { type: 'button', 'aria-label': `${br.name}, ${cost} credits` },
        h('span.br-art', sprite('tower', tw.towerId, { variant: shortBranch(br.id) })),
        h('div.br-text', h('span.display.br-name', UPPER(br.name)), h('span.label.muted', BRANCH_SHORT[br.id] || '')),
        h('span.cf.price', icon('coin'), String(cost)));
      onTap(card, () => {
        if (poor) { card.classList.remove('shake'); void card.offsetWidth; card.classList.add('shake'); this.emit('onDenied', 'insufficient_funds'); return; }
        this.emit('onUpgrade', tw.uid, br.id);
      });
      return card;
    });
    return [head, ...cards];
  }

  paneContracts(b) {
    const offer = b.contract.offer;
    const pick = this.local.contractChoice;
    const cards = offer.choices.map((c, i) => {
      const frozen = c.kind === 'kill_frozen';
      const card = h(`button.cf.panel.contract.${frozen ? 'cyan' : 'amber'}${pick === i ? '.picked' : ''}`, { type: 'button', 'aria-pressed': String(pick === i), 'aria-label': c.text },
        h('div.ct-row', h('span.ct-art', sprite('creature', c.creature)), icon(frozen ? 'snow' : 'flag', frozen ? 't-cyan ct-ico' : 't-amber ct-ico'),
          h('span.ct-text.label', contractShort(c))),
        h('div.cf.ct-reward.display', `+${c.reward ?? 30} credits`));
      onTap(card, () => { this.local.contractChoice = i; this.sigs.rail = null; this.update(this.view, this.ui); });
      return card;
    });
    const accept = h('button.cf.btn.btn-primary.btn-lg', { type: 'button' }, 'Accept');
    const skip = h('button.cf.btn.btn-ghost', { type: 'button' }, 'Skip');
    onTap(accept, () => this.emit('onAcceptContract', pick));
    onTap(skip, () => this.emit('onSkipContract'));
    return [
      h('div.cf.banner-amber.intermission', slashes(3), ' Intermission'),
      h('div.ct-title', h('span.display', 'Specimen contracts'), h('span.cf.tag.outline.amber', 'Choose one')),
      ...cards,
      h('div.rail-actions.row', accept, skip),
    ];
  }

  escort(b, bossUid) {
    const m = new Map();
    for (const e of b.enemies) if (e.uid !== bossUid) m.set(e.type, (m.get(e.type) || 0) + 1);
    return [...m];
  }

  paneBoss(view, b) {
    const ti = b.enemies.find((e) => creatureDef(e.type).boss);
    const name = UPPER(creatureDef(ti.type).name);
    return [
      h('div.cf.header-plate.rail-head.display', 'Event'),
      h('div.cf.panel.amber.boss-card',
        h('span.boss-art', sprite('portrait', ti.type)),
        ti.coreOpen ? h('span.cf.tag.amber.core-open', icon('warn'), 'Core open') : null,
        h('div.cf.boss-name.display', name)),
      h('div.bar.red.lg.boss-hp', { role: 'meter', 'aria-label': `${name} health`, 'aria-valuenow': Math.ceil(ti.hp), 'aria-valuemax': ti.maxHp, style: { '--v': `${(100 * ti.hp) / ti.maxHp}%` } }, h('i')),
      h('div.cf.panel.escort', this.escort(b, ti.uid).map(([type, n]) => h('div.esc-row', h('span.esc-art', sprite('creature', type)), h('span.display', `×${n}`)))),
    ];
  }

  sendOpen(view) {
    if (view.sendWindow) return !!view.sendWindow.open;
    if (view.boards?.[0]?.sendWindowOpen != null) return !!view.boards[0].sendWindowOpen;
    return view.phase === 'combat' && (view.wave?.current ?? 0) >= SEND_FROM_WAVE && (view.wave?.time ?? 99) < SEND_WINDOW;
  }

  paneDuel(view, b) {
    const rival = view.boards[1];
    const route = Data.routes[view.routeId] || Data.routes.specimen_bay;
    const mapBtn = h(`button.cf.panel.cyan.rival-map${this.local.rivalExpanded ? '.expanded' : ''}`, { type: 'button', 'aria-label': 'Rival route preview' },
      h('span.panel-title', 'Rival route'),
      h('div.mm-wrap', minimap(route, { towers: rival?.towers || [], enemies: (rival?.enemies || []).map((e) => ({ t: e.frac, kind: e.origin === 'send' ? 'sent' : '' })), label: 'Rival route' })));
    onTap(mapBtn, () => { this.local.rivalExpanded = !this.local.rivalExpanded; this.sigs.rail = null; this.emit('onRivalPreview', this.local.rivalExpanded); this.update(this.view, this.ui); });
    const open = this.sendOpen(view);
    const cdMax = this.ui.sendCooldownMax || SEND_COOLDOWN;
    const cd = b.sendCooldown || 0;
    const cards = Object.values(Data.sends).map((s) => {
      const poor = b.credits < s.cost;
      const blocked = !open || cd > 0 || poor;
      const label = UPPER(s.count > 1 ? `${creatureDef(s.creature).name}s` : creatureDef(s.creature).name);
      const card = h(`button.cf.send-card${blocked ? '.blocked' : ''}${poor ? '.poor' : ''}`, { type: 'button', 'aria-disabled': String(blocked), 'aria-label': `Send ${label} for ${s.cost} credits` },
        h('span.sc-art', sprite('creature', s.creature)),
        h('span.sc-name.display', label, s.count > 1 ? h('small', ` ×${s.count}`) : null),
        h('span.cf.price.dark', icon('coin'), String(s.cost)),
        cd > 0 ? h('span.sc-cool', { style: { '--p': `${Math.min(1, cd / cdMax) * 100}%` } }, h('b.display', `${Math.ceil(cd)}s`)) : null,
        !open && cd <= 0 ? h('span.sc-closed.label', 'Window closed') : null);
      onTap(card, () => (blocked ? this.emit('onDenied', !open ? 'window_closed' : (cd > 0 ? 'cooldown' : 'insufficient_funds')) : this.emit('onSend', s.id)));
      return card;
    });
    const out = [mapBtn, h('div.send-cards', cards)];
    if (view.phaseTimer != null && (view.phase === 'deploy' || view.phase === 'intermission')) {
      out.push(h('div.label.t-amber.phase-timer', `Wave in ${Math.ceil(view.phaseTimer)}s`));
    }
    return out;
  }

  paneTestBay() {
    const types = ['splitjaw', 'hull_crawler', 'skitter'];
    const preset = Data.presets[this.ui.presetId];
    const presetPack = preset?.packs?.[0];
    if (!this.local.packType) this.local.packType = presetPack?.type && types.includes(presetPack.type) ? presetPack.type : types[0];
    for (const t of types) this.local.packCounts[t] ??= (presetPack?.type === t ? presetPack.count : (t === 'skitter' ? 6 : 2));
    const cards = types.map((t) => {
      const sel = this.local.packType === t;
      const n = this.local.packCounts[t];
      const card = h(`div.cf.pack-card${sel ? '.selected' : ''}`,
        h('button.pack-pick', { type: 'button', 'aria-pressed': String(sel), 'aria-label': `${creatureDef(t).name} pack` },
          h('span.pk-art', sprite('creature', t)), h('span.pk-name.display', UPPER(creatureDef(t).name))),
        // count editing only on the selected pack (page 10's edit affordance), keeps names readable on phones
        sel ? h('div.pk-count', { 'aria-label': 'Pack size' },
          h('button.cf.icon-btn.pk-minus', { type: 'button', 'aria-label': 'Fewer' }, icon('minus')),
          h('span.display.pk-n', `×${n}`),
          h('button.cf.icon-btn.pk-plus', { type: 'button', 'aria-label': 'More' }, icon('plus')))
          : h('span.display.pk-n', `×${n}`));
      const rerender = () => { this.sigs.rail = null; this.update(this.view, this.ui); };
      onTap(card.querySelector('.pack-pick'), () => { this.local.packType = t; rerender(); });
      if (sel) {
        onTap(card.querySelector('.pk-minus'), () => { this.local.packCounts[t] = Math.max(1, n - 1); rerender(); });
        onTap(card.querySelector('.pk-plus'), () => { this.local.packCounts[t] = Math.min(12, n + 1); rerender(); });
      }
      return card;
    });
    const spawn = h('button.cf.btn.btn-primary.btn-lg', { type: 'button' }, 'Spawn');
    const reset = h('button.cf.btn.btn-secondary', { type: 'button' }, 'Reset wave');
    onTap(spawn, () => this.emit('onSpawn', this.local.packType, this.local.packCounts[this.local.packType]));
    onTap(reset, () => this.emit('onResetTestBay'));
    return [h('div.cf.header-plate.rail-head.display', 'Scenario'), h('div.pack-list', cards), h('div.rail-actions.col', spawn, reset)];
  }

  renderIncoming(b) {
    const inc = b.incoming?.[0];
    if (!inc) return null;
    return h('div.cf.incoming', { role: 'alert' },
      h('span.in-art', sprite('creature', inc.type)),
      h('div.in-text', h('span.display', 'Incoming'), h('span.display.in-eta', `${Math.max(0, Math.ceil(inc.eta))}s`)));
  }
}

export function contractShort(c) {
  const name = creatureDef(c.creature).name;
  const plural = c.count > 1 ? (name.endsWith('s') ? name : `${name}s`) : name;
  if (c.kind === 'kill_frozen') return `Defeat ${c.count} frozen ${plural}`;
  if (c.kind === 'kill_before_flag') return `Stop ${c.count} ${plural} before the flag`;
  return c.text || '';
}
