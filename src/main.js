// App entry: loads content/save, applies settings, starts the router, registers the service worker.
//   index.html                       -> Command Deck
//   index.html?screen=<id>&mock=1    -> dev gallery: any screen with mock data (see ?screen=gallery)
//     extra params: state=<hud state> (match/testbay/mastery), kind=<loss|win|duel-win|duel-loss|draw> (debrief),
//                   notch=1 (simulated safe-area insets), sw=1 (register service worker on localhost)

import { Router } from './ui/router.js';
import { loadData, progress, applySettings } from './ui/data.js';
import { setMusic, MENU_SCREENS } from './ui/musicMode.js';

// menu music on menu screens (match/testbay switch to battle/boss in the match controller)
window.addEventListener('sz:screen', (e) => { if (MENU_SCREENS.has(e.detail.id) && !q.get('mock')) setMusic('menu'); });

const q = new URLSearchParams(location.search);
const mock = q.get('mock') === '1';

if (q.get('notch') === '1') document.documentElement.classList.add('notch-sim');

// Block pinch/double-tap zoom and rubber-band scroll inside the app (inputs still work).
document.addEventListener('gesturestart', (e) => e.preventDefault());
document.addEventListener('touchmove', (e) => { if (e.touches.length > 1) e.preventDefault(); }, { passive: false });
document.addEventListener('contextmenu', (e) => { if (!e.target.closest('input')) e.preventDefault(); });

async function boot() {
  await loadData({ useMock: mock });
  applySettings(progress().settings);
  const root = document.getElementById('app');
  const router = new Router(root, { mock, query: q });
  window.SZ = { router };
  const params = Object.fromEntries(q.entries());
  await router.go(q.get('screen') || 'deck', params);
  document.body.dataset.ready = '1';
}

boot().catch((e) => {
  console.error(e);
  document.getElementById('app').textContent = 'Specimen Zero failed to start.';
});

// Service worker: skip on localhost dev unless ?sw=1 (keeps live-reload sane).
const isLocal = ['localhost', '127.0.0.1', ''].includes(location.hostname);
if ('serviceWorker' in navigator && (!isLocal || q.get('sw') === '1')) {
  window.addEventListener('load', () => navigator.serviceWorker.register('./sw.js').catch((e) => console.warn('SW', e)));
}
