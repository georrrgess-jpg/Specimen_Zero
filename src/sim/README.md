# Specimen Zero — Simulation API (`src/sim/`)

Pure, deterministic, DOM-free ES modules. One fixed tick = **1/30 s** (`TICK_RATE = 30`).
Same content + same actions at the same ticks ⇒ bit-identical state. No `Math.random`, no `Date`
inside the sim (only the default `matchId` uses them, and it never affects play).

```
src/content/   editable data (stable ids, numbers only, no rules)
src/sim/       rules: match.js (Match), route.js (geometry), bot.js (Vs Bot), autoplay.js (scripted play), index.js
src/state/     save.js (versioned localStorage progress)
tests/sim/     node --test
```

Import everything from `src/sim/index.js`:

```js
import { createMatch, Match, createTestBay, TICK_RATE, DT,
         routeLength, pointAt, fractionAt, distanceToPath } from './src/sim/index.js';
```

## 1. Creating and running a match

```js
const m = createMatch({ missionId: 'bay_2' });        // solo (1 board)
// options: { missionId, mode:'solo'|'duel', matchId?, seed?, botSide?, lives?, budget?, hpScale? }
//   matchId = idempotency key for saving (default: random). m.rematch(matchId?) = fresh run, same settings.
//   duel: botSide defaults to 1 (the bot plays board 1 inside tick()/step(); the UI only acts for board 0).
//         botSide: null = two manual boards (tests / future private match). seed drives the bot.
//   lives/budget/hpScale override mission data (tests, tuning). Test Bay always runs at hpScale 1.
m.step(dtSeconds, speed = 1);   // accumulates real time, runs whole ticks (max 12 per call); returns ticks run
m.tick();                       // exactly one tick
m.view();                       // render/HUD view (section 3) — fresh plain object each call
m.drainEvents();                // array of events since last drain (section 4)
```

Mode `testbay` and `practice` are described in section 6.

### Phases (`view().phase`)

| phase | meaning | placement/upgrade | waits for |
|---|---|---|---|
| `deploy` | before wave 1 | yes | `startWave()` (duel: auto after 12 s; `startWave` → `wrong_mode`) |
| `combat` | wave running | yes | settlement (all groups/sends/splits entered **and** no live enemies on every board) |
| `intermission` | between waves | yes | `startWave()` (duel: auto after 8 s). A contract offer may be open. |
| `won` / `lost` / `draw` | final | no | — (`view().outcome` filled) |
| `testbay` | Test Bay sandbox, always ticking | yes | — |

## 2. Actions (atomic, idempotent-safe)

Every action returns `{ ok: true, ... }` or `{ ok: false, reason }` and never partially applies.
A rejected action changes nothing (credits, pads, phase, events). Repeating a successful action
fails with a reason (`pad_occupied`, `already_upgraded`, `wrong_phase`, `already_answered`), so double taps can't double-spend.

| call | success payload | failure reasons |
|---|---|---|
| `placeTower({ board=0, padId, towerId })` towerId ∈ `cryo,bolt,mortar` | `{ ok, tower: {uid, towerId, padId}, credits }` | `wrong_phase`, `unknown_tower`, `unknown_pad`, `pad_occupied`, `insufficient_funds`, `bad_board` |
| `upgradeTower({ board=0, towerUid, branch })` branch = `'cryo.deep_freeze'` or short `'deep_freeze'` | `{ ok, tower, credits }` | `wrong_phase`, `unknown_tower`, `unknown_branch`, `already_upgraded`, `insufficient_funds` |
| `startWave()` | `{ ok, wave }` | `wrong_phase` (only in `deploy`/`intermission`; also expires an unanswered contract offer) |
| `acceptContract({ board=0, choice })` choice `0`/`1` or `'A'`/`'B'` | `{ ok, contract }` | `no_offer`, `already_answered`, `bad_choice`, `wrong_phase` |
| `skipContract({ board=0 })` | `{ ok }` | `no_offer`, `already_answered` |
| `sendCreatures({ board=0, sendId })` duel only (`skitter_pack` 30 → 4 Skitters, `crawler_send` 60 → 1 Hull Crawler) | `{ ok, credits, eta:3 }` | `wrong_mode`, `wrong_phase`, `window_closed`, `cooldown`, `insufficient_funds`, `unknown_send` |
| `rematch(matchId?)` | new `Match` (deploy, same mission/mode/seed/bot) | — |
| `spawnPack({ board=0, type, count })` testbay only | `{ ok }` | `wrong_mode`, `unknown_creature` |
| `spawnPreset()` testbay only | `{ ok }` | `wrong_mode` |
| `resetTestBay()` testbay/practice only (Reset button) | `{ ok }` | `wrong_mode` |
| `debugSpawn({ board, type, dist, origin, wave, hp, frozen, thawImmune })` **tests/dev only** | `{ ok, uid }` | `unknown_creature` |

All successful actions are appended to `m.state.actionLog` as `{ tick, name, args, bot? }`; `replayActions(log, opts, untilTick)`
rebuilds an identical match (entries with `bot:true` are skipped — the seeded bot re-decides them identically).

## 3. `m.view()` shape

```js
{
  tick, time,                 // ticks / seconds since match creation
  mode: 'solo'|'duel'|'testbay'|'practice',
  phase,                      // see table
  missionId, routeId,
  wave: { current, total, time /*s since wave start*/, nextGroupIn /*s or null*/ },
  outcome: null | { result:'won'|'lost'|'draw', winner /*board idx|null*/, tick, reason },
  nextWave: null | { wave, groups:[{ type, count }] },     // preview for the right rail
  phaseTimer: null | seconds,                               // duel auto-advance countdown (12 s setup, 8 s intermission)
  botSide: null | 1,                                        // which board the bot plays
  sendWindow: null | { open, fromWave:3, closesIn /*s*/ },  // duel only
  boards: [{                                                // duel: boards[1] is the rival, full state (renderer miniMode)
    index, isBot, lives, maxLives, credits,
    sendWindowOpen,                                         // same for both boards (shared window)
    towers: [{ uid, towerId, padId, branch /*null|'cryo.deep_freeze'…*/, x, y, range,
               targets /*enemy uids being chilled/shot this tick*/, cooldown /*s until ready*/ }],
    pads:   [{ id, x, y, towerUid /*null if empty*/ }],
    enemies:[{ uid, type, origin /*'scheduled'|'send'|'split'|'spawned'*/,
               x, y, prevX, prevY /*previous tick, for interpolation*/, angle /*rad, travel dir*/,
               dist, frac /*0..1 of route length*/, hp, maxHp,
               frozen /*bool*/, freezeLeft /*s*/, chilled /*bool*/, chillProgress /*0..1 toward freeze*/,
               thawImmune /*s*/, slow /*0..1 applied this tick*/, coreOpen /*bool, Titan only*/ }],
    shells: [{ id, x, y /*impact point*/, fromX, fromY, t /*0..1 flight progress*/, radius }],
    contract: { offer: null | { wave, choices:[{ id, kind, creature, count, text }] , answered:bool },
                active: null | { wave, id, kind, creature, count, progress, status:'pending'|'active'|'completed'|'failed', reward } },
    sendCooldown /*s, duel; runs across waves*/, incoming:[{ type, count /*not yet entered*/, eta /*s until next enters*/, sendId, from }],
    stats: { leaks, livesLost, kills, frozenKills, splitsPrevented }
  }]
}
```
HP is a float (armor math is exact); show `Math.ceil(hp)`.

## 4. Events (`m.drainEvents()`)

Each event: `{ type, tick, board?, ... }`. Positions in tiles.

| type | fields |
|---|---|
| `waveStarted` | wave, total |
| `groupSpawned` | wave, group, creature, count |
| `enemySpawned` | uid, creature, origin, x, y |
| `speciesSeen` | creature (first sighting this match) |
| `towerPlaced` | uid, towerId, padId, x, y, cost, credits |
| `towerUpgraded` | uid, towerId, branch, cost, credits |
| `shotFired` | towerUid, towerId, target, fromX, fromY, toX, toY, kind:`'bolt'` |
| `mortarLaunched` | towerUid, shellId, fromX, fromY, x, y, travel |
| `mortarImpact` | shellId, x, y, radius, hits, kills, quake |
| `hit` | uid, creature, amount, hp, source (`'bolt'`/`'mortar'`), coreOpen? |
| `chillStart` | uid, towerUid |
| `frozen` | uid, creature, duration, x, y |
| `thawed` | uid |
| `enemyDied` | uid, creature, origin, x, y, frozen, splitSuppressed, killer |
| `split` | parentUid, creature, children:[uid,uid], x, y |
| `leak` | uid, creature, lives, livesLeft |
| `coreOpened` / `coreClosed` | uid, x, y |
| `contractOffered` | wave, choices |
| `contractAccepted` / `contractSkipped` | wave, id? |
| `contractProgress` | id, progress, count |
| `contractCompleted` | id, reward (paid at settlement) |
| `contractFailed` | id, reason `'incomplete'|'base_lost'` |
| `waveSettled` | wave, income, contractPaid, credits |
| `sendAccepted` (sender board) / `sendIncoming` (receiver board, the 3 s warning) | sendId, creature, count, to/from, eta, credits |
| `featProgress` | feat, count (this match) |
| `outcome` | result, winner, reason |
| `phase` | phase |

## 5. Snapshot, replay, debrief, result

```js
const snap = m.snapshot();           // deep plain-JSON copy of state (no events)
const m2 = Match.restore(snap);      // identical continuation
m.waveStartSnapshot                  // captured at every startWave(), before the wave begins
const p = m.createPractice();        // mode 'practice' from waveStartSnapshot (failed-wave replay)
p.resetTestBay();                    // Reset → restores the same snapshot again
m.debrief()   // { waveReached, livesLeft, costliest: {creature, lives} | null, lifeLossByWave:{[wave]:n},
              //   leaks:[{wave, creature, lives, tick, x, y}], lastPositions:[{type,x,y,frac}] }
m.result()    // { resultId, missionId, mode, practice, won, outcome, stars:[clear,noLoss,objective],
              //   species:[ids], feats:{[featId]:n}, waveReached, livesLeft }
```
Practice: plays only the recorded wave; when it settles phase becomes `won` (outcome `practice:true`), and `result().practice === true` — `applyMatchResult` ignores it.

## 6. Test Bay

```js
const tb = createTestBay({ presetId:'frozen_splitjaws' });  // or { routeId, budget }
tb.spawnPack({ type:'splitjaw', count:3 });  tb.placeTower(...); tb.resetTestBay();
```
Phase is `testbay`; lives never end the run; no income, contracts, species, mastery or save writes.

## 6b. Duel (Vs Bot)

`createMatch({ missionId, mode:'duel' })` → two boards, separate wallets, same scheduled waves and the same
contract offers on both. 12 s setup and 8 s intermissions run on `phaseTimer`. A wave settles only when both
boards are clear (accepted late sends included). First base to 0 loses; both on the same tick → `draw`;
after the last wave higher lives wins, equal → `draw`. Phase for board 0: `won` / `lost` / `draw`.
Sends: waves 3–8, first 24 s, 8 s cooldown per sender (keeps running across waves), creatures enter the
rival lane 3 s after acceptance with normal 0.6 s spacing; `origin:'send'`, so they never count for contracts.
Bot (`bot.js`, numbers in `src/content/bots.js`, profile `standard`, chosen by `mission.duel.bot`): Cryo + Bolt
in setup, then Mortar, extra towers and upgrades (favoured branches ~70%) on coverage-ranked pads lightly
shuffled per seed; answers contract offers; from wave 3, once 4 towers stand, it holds back 60 credits for one
send per wave (Skitter pack, sometimes a Crawler), fired when the rival lane is busy or late in the window.
Seeded and stored in state (`s.bot`), so snapshots and replays include it.
Duel difficulty: `mission.duel` overrides `threat` (bay_2: hpScale 3.6, Titan ×0.35, `sendHpScale` 2.25 = sent
creatures' HP ×2.25 for both sides so a send is worth its credits).

## 7. Route format (`src/content/routes.js`)

```js
{ id, sector, theme, name,
  board: { w:16, h:9 },                 // tiles, landscape
  path: [[x,y], ...],                   // centerline polyline in tile units, entry first, exit last
  laneWidth: 0.95,                      // tiles
  entry: { x, y, label }, exit: { x, y, label },
  pads: [{ id, x, y }],                 // ≥1.3 tiles from the centerline
  flagAt: 0.65,                         // contract early-stop flag (fraction of length)
  coreSections: [[0.30,0.43],[0.68,0.81]],  // Titan core-open sections (fractions)
  chevrons?: true,                      // draw direction chevrons on the lane (Exterior Array)
  landmarks: [{ type, x, y, w?, h?, label? }] }  // type = prop/gate sprite id (planter_long, radiator_bank, gate_evac, …)
```
Routes: `specimen_bay` (31.5 tiles), `hydroponics` (35.6, pads h1–h10), `exterior_array` (31.4, pads e1–e10).
**Playable area** (`PLAYABLE` in routes.js, validated): lane points and pads stay within x ∈ [0.9, 13.4],
y ∈ [1.4, 7.6] — the HUD strip and card tray overlay the top/bottom of the board, the right rail may cover
x > 13.4, the left edge is fully visible. Entry/exit points and `gate_*` landmarks sit at x ≥ 1.2 with the
gate sprite (x ± w/2) fully on the board. Other landmarks are decoration and may sit outside.
Sim uses Euclidean tile distance for ranges (the 3/4 camera squash is render-only).
Helpers (`src/sim/route.js`, re-exported from `routes.js` and `index.js`):
`routeLength(route)`, `pointAt(route, dist) → {x,y,angle}`, `fractionAt(route, dist)`, `distanceToPath(route, x, y)`.

## 8. Rules summary (authoritative numbers in `src/content/`)

Wave clock: a spawn entry due at `t` s enters on the first tick that starts at ≥ t (tick 1 of a wave starts at 0 s).
Groups open at `RULES.groupOffsets` (0/8/16/24 s), creatures 0.6 s apart. A send accepted at wave time T
enters at T + 3 s. Splits enter on the tick after the death.

Tick order per board: spawns (queued splits first, then scheduled/sent entries) → statuses
(freeze/thaw timers, quake timers, Cryo contact & freeze progress, slow) → movement (+ Titan core) →
damage (mortar impacts, then towers in placement order) → **lethal hits resolve before leaks** →
leaks → per-board settlement check → match outcome check across all boards → wave settlement.

- Targeting: farthest along route in range; ties → earlier spawn (lower uid). Cryo skips enemies already frozen.
- Cryo: chills the 2 farthest targets in range (Wide Spray 3; balance pass, brief = 1). Contact from any Jet
  adds `DT` progress (no stacking); a tick without contact resets progress; 0.9 s → frozen (longest duration
  among jets in contact); thaw → 2 s immunity (still chilled/slowed).
- Shatter: hard-frozen creatures take ×`RULES.frozenDamageTaken` (2.5) damage from every source.
- Bolt: shots fly `attack.travel` (0.2 s) and land on the chosen target if it is still alive; towers don't
  track pending hits, so several Bolts can overkill one target. `shotFired.travel` gives the flight time.
- Slow: strongest of chill (30% × creature.chillMultiplier) and quake (20%); frozen = 0 speed.
- Damage = base × (1 − armor × (1 − pierce)) × (Titan core closed ? 0.25 : 1). Piercing halves armor only.
- Splitjaw: on death, two offspring at its route position on the **next** tick unless frozen at death.
- Economy: one wallet; +80 after each wave that leads to another wave; contract +30 paid in that settlement
  (also on the final wave, though nothing is left to buy).
- Contracts count only `origin:'scheduled'` creatures of that wave (`send`, `split`, `spawned` never count).
  `kill_before_flag` requires path position strictly `< flagAt × length`.
- Mastery feats (`featProgress`) and `speciesSeen` are emitted only in real modes (solo/duel). Feats:
  `cryo_glacier` (12 frozen Splitjaws), `bolt_marksman` (150 defeats by Bolt), `mortar_quake` (25 shells that defeat ≥ 2).
- Mission objective kinds (star 3, on a clear): `kill`, `kill_frozen`, `contracts`, `min_lives`, `no_tower`.
- HP of every spawned creature = `creature.hp × mission.threat.hpScale` (see §9).

## 9. Balance notes (campaign + duel)

### Knobs (all data)
- `mission.threat`: `hpScale`, `hpRamp` (per wave; soft early, hard late), `creatureHp` (per creature),
  `spacing` (per-creature pack spacing, s), `groupOffsets`. `mission.duel` overrides them in Vs Bot and adds
  `sendHpScale`, `bot` (profile id). Test Bay and failed-wave practice run on brief / recorded values.
- Shared full-mission recipe (missions.js): spacing Skitter 0.35 / Crawler 1.6 / Splitjaw 1.6 s,
  Titan ×0.6, Splitjaw offspring ×2.5, ramps 0.7 → 1.2–1.25, finales open groups at 0/7/14/21 s.
  Tight Skitter swarms punish stacked Bolts (overkill), spread Splitjaws/Crawlers punish stacked Mortars,
  tougher offspring make frozen Splitjaw kills matter.
- Tower/rule changes from the brief (unavoidable: with brief stats a Cryo Jet was strictly worse than
  another damage tower, even with any enemy-side tuning): Cryo base targets 1 → 2, shatter ×2.5 on frozen
  targets, Bolt travel 0.2 s. Prices, damage, intervals, ranges, freeze timings unchanged; the brief's
  economy examples still hold (tests).

### Archetypes (8 deterministic build variants each, upgrades as credits allow, 6 s decision pause)
`m` = median lives on wins, `L…` = waves where losses happened. mix = Cryo + Bolt + Mortar.

| mission | mono-Bolt | mono-Mortar | Bolt+Mortar | Cryo+Bolt | mix (1 Cryo) | mix (2 Cryo) | length |
|---|---|---|---|---|---|---|---|
| **before** bay_2 | 8/8 flawless | 8/8 m12 | — | 8/8 m10 | — | 8/8 m12 | 5–7 |
| **before** hydro_3 | 8/8 flawless | 8/8 flawless | — | 7/8 m7 | — | 8/8 m8 | |
| **before** ext_3 | 8/8 flawless | 8/8 flawless | — | 6/8 m7 | — | 8/8 m9 | |
| bay_1 (training) | 8/8 m20 | 8/8 m20 | 8/8 m20 | 8/8 m20 | 8/8 m20 | 8/8 m20 | 1.7 |
| bay_2 | 0/8 (w7–8) | 0/8 (w8) | 5/8 m3 | 4/8 m6 | 8/8 m12 | 8/8 m12 | 6.1–6.5 |
| bay_3 (12 lives) | 2/8 m3 | 0/8 | 0/8 | 0/8 | 8/8 m4 | 8/8 m4 | 6.0–6.5 |
| hydro_1 | 4/8 m3 | 0/8 | 5/8 m4 | 1/8 | 8/8 m8 | 8/8 m8 | 4.7–5.3 |
| hydro_2 | 5/8 m2 | 1/8 | 7/8 m6 | 4/8 m4 | 8/8 m13 | 8/8 m13 | 6.1–6.2 |
| hydro_3 | 0/8 | 1/8 m2 | 0/8 | 1/8 | 8/8 m8 | 8/8 m8 | 6.9–7.0 |
| ext_1 | 0/8 (w5) | 8/8 m10 | 4/8 m2 | 0/8 | 8/8 m14 | 8/8 m14 | 4.4–5.8 |
| ext_2 | 0/8 | 8/8 m10 | 2/8 m4 | 0/8 | 8/8 m16 | 8/8 m16 | 5.9–6.4 |
| ext_3 | 0/8 | 2/8 m6 | 6/8 m7 | 1/8 | 6/8 m11 | 3/8 m4 | 6.0–7.0 |

Frozen Splitjaw kills per match: 0 without Cryo, 6–21 with Cryo (contracts and objective stars follow).
Known: mono-Mortar still clears the two easier Exterior missions with ~10 lives (below the mixes' 14–16);
Exterior's finale favours a single Cryo (two-Cryo builds struggle there); Cryo+Bolt without splash loses to
tight Skitter swarms by design.

### Vs Bot (bay_2, competent scripted player = balanced build + Skitter-pack sends from surplus)

| | player | bot | draw | bot sends/match |
|---|---|---|---|---|
| before (bot v1, 30 seeds) | 27 | 0 | 3 | ~9 |
| after (60 seeds) | 33 (55%) | 27 (45%) | 0 | 3.0 |

Most pre-pass draws were 12–12 (both sides leaking the Titan); the duel threat fixes that.

## 10. Testing

`npm test` (= `node --test tests/sim/*.test.js`).
`runPlan(match, { build:[...], contracts:{3:'A'} }, { pause, until, onTick })` in `autoplay.js` is the scripted
player used by the tests and balance sweeps.
