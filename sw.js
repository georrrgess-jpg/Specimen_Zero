// Specimen Zero service worker: versioned cache-first. The app shell is precached on install;
// every other same-origin GET (sim/render modules, sprites, scenes, audio) is cached on first use,
// so a session played once works offline. Bump VERSION to invalidate old caches.
const VERSION = 'sz-v2';
const SHELL = [
  './', 'index.html', 'manifest.webmanifest',
  'css/tokens.css', 'css/ui.css', 'css/hud.css', 'css/screens.css',
  'assets/fonts/chakra-petch-latin-700-italic.woff2', 'assets/fonts/chakra-petch-latin-600-italic.woff2',
  'assets/fonts/rajdhani-latin-500-normal.woff2', 'assets/fonts/rajdhani-latin-600-normal.woff2', 'assets/fonts/rajdhani-latin-700-normal.woff2',
  'src/main.js', 'src/ui/router.js', 'src/ui/dom.js', 'src/ui/icons.js', 'src/ui/assets.js', 'src/ui/data.js',
  'src/ui/mockData.js', 'src/ui/mockView.js', 'src/ui/minimap.js', 'src/ui/hud.js', 'src/ui/boardPreview.js', 'src/ui/matchController.js',
  'src/ui/screens/common.js', 'src/ui/screens/deck.js', 'src/ui/screens/sectors.js', 'src/ui/screens/loadout.js',
  'src/ui/screens/match.js', 'src/ui/screens/testbay.js', 'src/ui/screens/debrief.js', 'src/ui/screens/log.js',
  'src/ui/screens/mastery.js', 'src/ui/screens/settings.js', 'src/ui/screens/gallery.js',
  'assets/scenes/command_deck.webp', 'assets/scenes/logo.png',
  'assets/icons/icon-192.png', 'assets/icons/icon-512.png', 'assets/icons/icon-maskable-512.png', 'assets/icons/apple-touch-icon.png',
  'src/render/music.js', 'src/render/audio.js',
  // music: Ogg is precached; the MP3 fallback (WebViews without Vorbis) is cached on first use
  'assets/audio/menu.ogg', 'assets/audio/battle.ogg', 'assets/audio/boss.ogg',
];

self.addEventListener('install', (e) => {
  e.waitUntil((async () => {
    const cache = await caches.open(VERSION);
    // add individually so one missing optional file doesn't abort the install
    await Promise.all(SHELL.map((u) => cache.add(u).catch(() => null)));
    await self.skipWaiting();
  })());
});

self.addEventListener('activate', (e) => {
  e.waitUntil((async () => {
    for (const k of await caches.keys()) if (k !== VERSION) await caches.delete(k);
    await self.clients.claim();
  })());
});

self.addEventListener('fetch', (e) => {
  const req = e.request;
  const url = new URL(req.url);
  if (req.method !== 'GET' || url.origin !== location.origin) return;
  e.respondWith((async () => {
    const cache = await caches.open(VERSION);
    const key = url.pathname.endsWith('/') ? new Request(new URL('index.html', url)) : new Request(url.origin + url.pathname);
    const hit = await cache.match(key);
    if (hit) return hit;
    try {
      const res = await fetch(req);
      if (res.ok) cache.put(key, res.clone());
      return res;
    } catch {
      if (req.mode === 'navigate') return (await cache.match('index.html')) || Response.error();
      return Response.error();
    }
  })());
});
