// Minimal screen router. Each screen module default-exports `render(ctx, params)` returning
// an element or { el, destroy }. Navigation is in-memory with a back stack; the hardware/browser
// back button maps to router.back().

const SCREENS = {
  deck: () => import('./screens/deck.js'),
  sectors: () => import('./screens/sectors.js'),
  loadout: () => import('./screens/loadout.js'),
  match: () => import('./screens/match.js'),
  testbay: () => import('./screens/testbay.js'),
  debrief: () => import('./screens/debrief.js'),
  log: () => import('./screens/log.js'),
  mastery: () => import('./screens/mastery.js'),
  settings: () => import('./screens/settings.js'),
  gallery: () => import('./screens/gallery.js'),
};

export const SCREEN_IDS = Object.keys(SCREENS);

export class Router {
  constructor(root, ctx) {
    this.root = root;
    this.ctx = { ...ctx, go: (id, p, o) => this.go(id, p, o), back: () => this.back(), router: this };
    this.stack = [];
    this.current = null;
    this.seq = 0;
    window.addEventListener('popstate', () => {
      if (this.stack.length > 1) this.back(true);
      else history.pushState({ sz: 1 }, '');
    });
  }

  async go(id, params = {}, { replace = false } = {}) {
    if (!SCREENS[id]) id = 'deck';
    const seq = ++this.seq;
    const mod = await SCREENS[id]();
    if (seq !== this.seq) return;
    this.teardown();
    const out = await mod.default(this.ctx, params);
    if (seq !== this.seq) { out?.destroy?.(); return; }
    const el = out instanceof Node ? out : out.el;
    el.classList.add('screen', `screen-${id}`);
    el.dataset.screen = id;
    this.root.replaceChildren(el);
    this.current = { id, params, destroy: out?.destroy };
    if (replace && this.stack.length) this.stack[this.stack.length - 1] = { id, params };
    else if (this.stack.at(-1)?.id !== id) {
      this.stack.push({ id, params });
      if (this.stack.length > 1) history.pushState({ sz: this.stack.length }, '');
    }
    document.documentElement.dataset.screen = id;
    window.dispatchEvent(new CustomEvent('sz:screen', { detail: { id, params } }));
  }

  back(fromPop = false) {
    if (this.stack.length <= 1) return this.go('deck', {}, { replace: true });
    this.stack.pop();
    const prev = this.stack.pop();
    if (!fromPop) history.back();
    return this.go(prev.id, prev.params);
  }

  /** Jump to a screen and clear history (e.g. Back to Deck). */
  home() {
    this.stack = [];
    return this.go('deck');
  }

  teardown() {
    try { this.current?.destroy?.(); } catch (e) { console.warn(e); }
    this.current = null;
  }
}
