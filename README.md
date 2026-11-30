# Specimen Zero

A landscape, touch-first tower defense set on an orbital quarantine station. Three sectors with three
missions each (including a Vs Bot duel), a Test Bay for tuning builds, a Specimen Log, tower mastery
cosmetics and settings. Plain HTML5 (ES modules, Canvas 2D board + DOM HUD), **no bundler and no runtime
dependencies**. Works offline as a PWA and can be wrapped for Android/iOS with Capacitor (`docs/EXPORT.md`).

## Requirements

- Node.js 20+ (developed on Node 22). Nothing to `npm install` to play or run the unit tests.
- A modern Chromium / Safari / Firefox for the game itself.
- For `npm run test:e2e`, `npm run shots` and `npm run smoke:dist`: Playwright with Chromium. The scripts resolve it from
  `/opt/node22/lib/node_modules/` (as installed in the build container); adjust the `createRequire(...)` path in
  `tests/e2e/lib.mjs` / `tools/*.mjs` if yours lives elsewhere (or `npm i -D playwright`).
- `ffmpeg` is only needed to re-process the music (see `assets/MANIFEST_audio.md`).

## Commands

| Command | What it does |
|---|---|
| `npm start` | Static server on <http://localhost:8080> (`PORT=9000 npm start` to change). Open on a phone via your LAN IP. |
| `npm test` | Deterministic simulation unit tests (`node --test tests/sim/*.test.js`, 93 tests, ~3 s). |
| `npm run test:e2e` | Playwright suites (`screens`, `render`, `gameplay`) driving the real UI with touch taps; each starts its own server. Pick one: `node tests/e2e/run.mjs gameplay`. |
| `npm run shots` | Screenshot capture (`tools/shots.mjs`, owned by the QA lane; it was not present in the tree when this README was written) for comparison against `docs/reference/page-*.png`. |
| `npm run build:web` | Copies the shippable files into `dist/` (Capacitor `webDir` / static-host upload folder). |
| `npm run smoke:dist` | Serves `dist/` on its own, boots it in Chromium, checks icons/music resolve, and reloads **offline** through the service worker. |
| `npm run cap:sync` | `build:web` then `npx cap sync` (after Capacitor is installed, see `docs/EXPORT.md`). |

Useful URLs while developing: `?screen=<id>` jumps to a screen, `?mock=1` uses mock data, `?screen=gallery&mock=1` is the
screen gallery, `?notch=1` simulates safe-area insets, `?sw=1` enables the service worker on localhost.
`render-dev.html` is the board renderer test harness.

## Controls

Touch first (mouse works the same through pointer events). Pick a tower card in the build tray, tap a build pad on
the board and confirm to place it; tap a placed tower to upgrade it; tap the wave button to start the next wave; accept
or skip contracts from the contract panel; in Vs Bot, spend sends on your rival from the send panel. Drags and
multi-touch on the board are ignored on purpose; hit targets are at least 24 CSS px. Volume and reduced-flash
settings are on the Settings screen. Rules and
numbers are in `docs/reference/Specimen_Zero_Gameplay_Brief.md`.

## Project layout

```
index.html            entry (loads src/main.js, css/)
manifest.webmanifest  PWA manifest (icons in assets/icons/)
sw.js                 service worker: versioned cache-first (bump VERSION when the shell changes)
capacitor.config.json native wrapper config (appId com.specimenzero.game, webDir dist)
src/content/          editable data: towers, creatures, routes, missions, waves, contracts, mastery, log, bots
src/sim/              pure deterministic simulation (30 Hz), no DOM - API in src/sim/README.md
src/state/            versioned localStorage save (key sz.save.v1)
src/render/           board renderer, camera/layout, input, FX, audio.js (WebAudio SFX synth) + music.js (loops)
src/ui/               router, screens (deck, sectors, loadout, match, debrief, log, test bay, mastery, settings), HUD
css/                  tokens.css (palette, typography) + screen styles
assets/               shipped art (towers, creatures, props, scenes, fx), fonts, icons, audio; assets/raw = ungroomed generations
tests/sim, tests/e2e  node --test unit tests; Playwright end-to-end suites
tools/                serve.mjs, build-web.mjs, smoke-dist.mjs, compare.mjs (+ screenshot tool)
docs/                 EXPORT.md (deploy/packaging), reference/ (gameplay brief, build prompt, art-book pages)
SPECIMEN_ZERO_HANDOFF.md  plan, decisions, status log
```

## Content and balance knobs

All gameplay numbers are data, not code:

- `src/content/towers.js` - prices, fire rates, ranges, upgrade paths. `creatures.js` - hp/speed/leak cost.
  `waves.js`, `missions.js` - wave composition and per-mission `threat` (`hpScale`, `hpRamp`, `creatureHp`, `spacing`,
  `groupOffsets`), lives and budget. `routes.js` - lane geometry per sector. `contracts.js`, `sends.js`, `bots.js` (rival
  profile), `mastery.js`, `speciesLog.js`, `testbay.js` (presets).
- `src/content/rules.js` - global `RULES` (economy, freeze/shatter multiplier, etc.). `validate.js` checks the content
  graph (stable ids, references) and is exercised by `tests/sim/content.test.js`.
- After changing numbers, run `npm test` (`tests/sim/balance.test.js` plays scripted autoplay builds against every
  mission). Deliberate deviations from the original brief are listed in `SPECIMEN_ZERO_HANDOFF.md` section 6.
- Simulation API (create a match, step it, actions, events, snapshots/replay, duel + bot): `src/sim/README.md`.

### Music hooks

Recorded music loops (`assets/audio/{menu,battle,boss}.{ogg,mp3}`) are played by `src/render/music.js` through the
audio object (`getAudio()` in `src/render/index.js`). The UI controller calls:

```js
audio.setMusicMode('menu');    // deck / sector chart / loadout screens
audio.setMusicMode('battle');  // when a match starts (alongside the existing startAmbient())
audio.setMusicMode('boss');    // when the Titan / boss wave begins (optional); back to 'battle' after
audio.setMusicMode('off');     // on match end, or to mute (the music volume slider is applied automatically)
```

It crossfades, is safe to call repeatedly, defers until the first user gesture, and leaves the procedural drone
(`startAmbient`) as the silent-fallback if the files fail to load. While a loop plays the drone is suppressed.

## Art pipeline

Sprites are generated with Higgsfield `gpt_image_2_6` (transparent PNG, 1k, quality high) in a fixed three-quarter
cel-shaded style (`SPECIMEN_ZERO_HANDOFF.md` section 4), curated into `assets/towers|creatures|props|scenes|fx`. Tower sprites
share one anchor contract (512 px, pad centred at 50%/72%) - see `assets/MANIFEST_towers.md` and
`assets/MANIFEST_creatures.md`. The lane, pads, floor, ranges, HUD and FX are drawn live from route data, so
alignment is exact at any resolution. Music credits: `assets/MANIFEST_audio.md`. App icons (`assets/icons/`) are the
Cryo Jet sprite on the HUD navy `#101B29` (192, 512, maskable 512, Apple touch 180).

## Known limitations

- Android/iOS builds have **not** been produced or run (no SDKs in the build container); only the web build is verified.
  See `docs/EXPORT.md` for what was and was not checked.
- Haptics are not implemented (optional `@capacitor/haptics`, documented in `docs/EXPORT.md`).
- The service worker caches same-origin GETs on first use; the first session must be online. `dist/` is ~23 MB.
- Music is wired by calling `audio.setMusicMode(...)` from the UI controller; until that call exists the game plays
  with the procedural drone only.
- Real-device checks (touch latency, safe areas on notched phones, audio unlock on iOS, thermal/battery) are pending.
- Progress lives in `localStorage`; clearing site data or uninstalling the app clears it (no cloud save).
