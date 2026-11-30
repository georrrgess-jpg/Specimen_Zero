# Specimen Zero — Plan & Handoff

Living document. Update after every milestone. Authoritative references live in `docs/reference/`
(gameplay brief, build prompt, art-book pages rendered to `page-01.png … page-16.png`).

## 0. Decisions (and why)

| Decision | Reason |
|---|---|
| **Engine: HTML5 (ES modules, Canvas 2D + DOM HUD), no bundler.** Deviates from the prompt's "default to Godot 4". | Godot is not installed in the build container, and the prompt demands real playtests + screenshot comparison. Chromium + Playwright are installed here, so every screen can be driven and captured. Offline-capable (service worker), touch-first, mobile packaging via Capacitor (`docs/EXPORT.md`). |
| **Simulation is pure JS (`src/sim/`), no DOM, deterministic, fixed 30 Hz tick.** | One sim runs solo, duel boards, practice, replays. Unit-testable with `node --test`. |
| **Art: generated sprites (Higgsfield `gpt_image_2_6`, transparent PNG, high quality) curated into `assets/`; route, pads, floor, ranges, HUD, FX are drawn live.** | Matches the prompt: scenery/portraits baked, route/pads/towers/enemies/HUD independent. Route alignment is exact because the lane is rendered from route data. |
| **Camera:** world in tile units, ONE uniform scale (no squash; the 3/4 look is baked into the art). The 16×9 board is fit into `#board-host` = everything left of the right rail, full height; the top strip and build tray *overlay* its top wall / bottom railing (p.4/5/7). `render/layout.js` caps the scale so rows y∈[0.05, 7.95] (lane, gates, pads) stay between strip and tray; `renderer.intrusions` reports any overlap. Sprites anchored at feet. | Keeps pads, route, touch hit-tests aligned at any viewport size (one projection for draw + hit-test, safe-area-aware HUD). |
| Content in `src/content/*.js` (stable IDs); progress in `localStorage` key `sz.save.v1`. Practice never touches it. | Brief §6. |

## 1. Layout

```
index.html            entry (loads src/main.js, css/)
src/content/          towers, creatures, routes (3 sectors), missions, waves, contracts, mastery, log, validate.js
src/sim/              match.js (Board, Match), combat rules, bot.js, snapshot/replay, README.md (API)
src/state/            save.js (versioned localStorage), progress.js
src/render/           board renderer, camera/layout, sprites loader, fx, audio (WebAudio synth)
src/ui/               screens (deck, sectors, loadout, hud, contracts, debrief, log, testbay, mastery, settings)
css/                  tokens.css (palette/typography) + screens
assets/               curated art (see assets/MANIFEST.md); assets/raw/ = ungroomed generations (gitignored from release)
tests/                node --test (sim) + e2e/ (Playwright)
tools/                screenshot + comparison scripts
```

Palette (art book p.15): HUD `#101B29`, Structure `#43576D`, Lane `#BFCBD9`, Player `#54E4FF`, Threat `#FFBA49`, Specimen `#9B6BE8` (+ lime `#B5F23D`).
Fonts: display = *Chakra Petch*/*Orbitron*-class bold italic (self-hosted subset or system fallback `Impact`), UI = *Rajdhani*/system sans. No network at runtime: fonts must be vendored in `assets/fonts/`.

## 2. Milestones and pass conditions

1. **M1 Prove Specimen Bay** — sim + content + HUD + Command Deck + live match + 5 assets. *Pass:* `npm test` green; Playwright plays 8 waves to a win and a loss through the real entry point; save survives reload; Test Bay retry leaves save untouched; screenshots vs pages 1, 3, 4, 5, 6, 7.
2. **M2 Duel (Vs Bot)** — two boards on the same sim, bot, rival preview, sends/cooldown/warning, shared settlement, same-tick outcomes, rematch. *Pass:* late-send and simultaneous-zero-lives tests; screenshot vs page 8.
3. **M3 Release** — Hydroponics + Exterior Array (3 missions each sector), sector chart, loadout, Specimen Log, Test Bay presets, debrief, stars, mastery cosmetics, settings, regression + exports doc. *Pass:* full checklist in build prompt "Verify before handing it back".

## 3. Work breakdown / ownership (parallel agents)

| Lane | Owns | Depends on |
|---|---|---|
| SIM | `src/content/`, `src/sim/`, `src/state/`, `tests/sim` | brief |
| ART-A | towers (+6 upgrade variants), gates, pads, props → `assets/towers`, `assets/props` | style bible §4 |
| ART-B | creatures, Titan, ice shell, backgrounds, portraits, command-deck/sector/log scenery → `assets/creatures`, `assets/scenes` | style bible §4 |
| UI | `index.html`, `css/`, `src/ui/`, `src/main.js` router, screens | sim API (`src/sim/README.md`), art |
| RENDER | `src/render/` board renderer, input/touch, FX, audio | sim view contract |
| QA | `tests/e2e`, `tools/`, screenshots | all |

## 4. Style bible (for every generation)

Overhead three-quarter isometric view, cel-shaded, thick dark-navy outline, crisp highlights, industrial orbital quarantine station, navy + steel structure, cyan emissive = player, amber/hazard = threat, violet body + lime ridges = specimens. Transparent background, single object centered, soft contact shadow, no text/UI. Model `gpt_image_2_6`, `quality: high`, `background: transparent`, `1:1`.
Reference examples already generated: `assets/raw/test/{cryo,bolt,mortar}.png` — new towers/variants must match these (pass them as `image_references` for consistency).
Silhouette rules: Cryo = one broad nozzle + cyan canister; Bolt = low 4-barrel cluster; Mortar = upright tube. Splitjaw = purple raptor-lizard with two lime dorsal ridges; Hull Crawler = broad grey armored shell, 6 legs, orange joints; Skitter = small black spider with lime spikes; Breach Titan = huge purple armored beast with amber glowing core in chest.

## 5. Status log

- [x] Plan, references copied, art pipeline proven (3 tower sprites generated, transparent, on-style).
- [x] Sim core, content (3 sectors × 3 missions), save, Vs Bot duel + bot, balance pass — `npm test` (93 tests, ~3 s). API: `src/sim/README.md`.
- [x] Art: 12 tower sprites + 11 props (`assets/towers`, `assets/props`), creatures/fx/scenes/arenas/logo (`assets/creatures`, `assets/fx`, `assets/scenes`). Manifests: `assets/MANIFEST_*.md`; contact sheets `_contact.png`. Generated with Higgsfield `gpt_image_2_6` (~70 credits total).
- [x] UI shell + all screens + HUD (`src/ui`, `css`, screenshots `shots/ui/`), renderer/input/fx/audio (`src/render`, harness `render-dev.html`, `shots/render/`).
- [ ] Integration/QA pass (layout, real save wiring, full-loop Playwright playtests, compare shots vs PDF) — in progress.

## 6. Deliberate deviations from the brief (tuning, flagged for the user)

The brief calls its numbers "starting values for playtesting". Headless balance runs (autoplay, 40+ builds/mission) showed mono-Bolt winning flawlessly at brief values, so these changes were made (all are content/RULES knobs, prices/fire rates/ranges/freeze timings untouched, brief economy examples still pass):
- Per-mission `threat.hpScale` / `hpRamp` / `creatureHp` / `spacing` / `groupOffsets` (bay_1 training stays at brief values).
- Cryo chills **2** targets by default (Wide Spray = 3); frozen creatures take ×2.5 damage ("shatter", `RULES.frozenDamageTaken`); Bolt shots fly 0.2 s (`attack.travel`). Revert by setting these RULES/tower values back (1 target, ×1.0, travel 0) — then re-run `tests/sim/balance.test.js` and re-tune.
- Duel (bay_2) has its own `mission.duel` threat; bot profile in `src/content/bots.js`.
