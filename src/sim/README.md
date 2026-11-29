# Specimen Zero — Simulation API (`src/sim/`)

Pure, deterministic, DOM-free ES modules. One fixed tick = **1/30 s** (`TICK_RATE = 30`).
Same content + same actions at the same ticks ⇒ bit-identical state. No `Math.random`, no `Date`
inside the sim (only the default `matchId` uses them, and it never affects play).

```
src/content/   editable data (stable ids, numbers only, no rules)
src/sim/       rules: match.js (Match), route.js (geometry), autoplay.js (scripted play), index.js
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
// options: { missionId, mode:'solo'|'duel', matchId?, lives?, budget?, hpScale? }
//   matchId = idempotency key for saving (default: random); a rematch must create a new match.
//   lives/budget/hpScale override mission data (tests, tuning).
m.step(dtSeconds, speed = 1);   // accumulates real time, runs whole ticks (max 12 per call); returns ticks run
m.tick();                       // exactly one tick
m.view();                       // render/HUD view (section 3) — fresh plain object each call
m.drainEvents();                // array of events since last drain (section 4)
```

Mode `testbay` and `practice` are described in section 6.

### Phases (`view().phase`)

| phase | meaning | placement/upgrade | waits for |
|---|---|---|---|
| `deploy` | before wave 1 | yes | `startWave()` (duel: auto after 12 s) |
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
| `sendCreatures({ board=0, sendId })` duel only (`skitter_pack`, `crawler_send`) | `{ ok, credits, eta }` | `wrong_mode`, `wrong_phase`, `window_closed`, `cooldown`, `insufficient_funds`, `unknown_send` |
| `spawnPack({ board=0, type, count })` testbay only | `{ ok }` | `wrong_mode`, `unknown_creature` |
| `spawnPreset()` testbay only | `{ ok }` | `wrong_mode` |
| `resetTestBay()` testbay/practice only (Reset button) | `{ ok }` | `wrong_mode` |
| `debugSpawn({ board, type, dist, origin, wave, hp, frozen, thawImmune })` **tests/dev only** | `{ ok, uid }` | `unknown_creature` |

All successful actions are appended to `m.state.actionLog` as `{ tick, name, args }`; `replayActions(log, opts)` rebuilds an identical match.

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
  phaseTimer: null | seconds,                               // duel auto-advance countdown
  boards: [{
    index, lives, maxLives, credits,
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
    sendCooldown /*s, duel*/, incoming:[{ type, count, eta /*s until first enters*/ }],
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
| `mortarImpact` | shellId, x, y, radius, hits, quake |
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
| `sendAccepted` / `sendIncoming` | sendId, creature, count, from, eta |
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
  landmarks: [{ type, x, y, w?, h?, rot? }] }
```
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
- Cryo: contact from any Jet adds `DT` progress (no stacking); a tick without contact resets progress;
  0.9 s → frozen (longest duration among jets in contact); thaw → 2 s immunity (still chilled/slowed).
- Slow: strongest of chill (30% × creature.chillMultiplier) and quake (20%); frozen = 0 speed.
- Damage = base × (1 − armor × (1 − pierce)) × (Titan core closed ? 0.25 : 1). Piercing halves armor only.
- Splitjaw: on death, two offspring at its route position on the **next** tick unless frozen at death.
- Economy: one wallet; +80 after each wave that leads to another wave; contract +30 paid in that settlement
  (also on the final wave, though nothing is left to buy).
- Contracts count only `origin:'scheduled'` creatures of that wave (`send`, `split`, `spawned` never count).
  `kill_before_flag` requires path position strictly `< flagAt × length`.
- Mastery feats (`featProgress`) and `speciesSeen` are emitted only in real modes (solo/duel).
- HP of every spawned creature = `creature.hp × mission.threat.hpScale` (see §9).

## 9. Balance notes (Specimen Bay)

Measured headless with `runPlan` over 40 generated "sensible" Cryo+Bolt+Mortar build orders (spend everything,
upgrade as credits allow) plus weak builds; 10 s decision pause per intermission:

| mission | hpScale | lives | sensible builds | weak (Cryo+Bolt only / 1–2 Bolts) | Titan killed | length |
|---|---|---|---|---|---|---|
| bay_1 training | 1.0 | 20 | all win | single Bolt wins | — | ~2.5 min |
| bay_2 full | 2.0 | 20 | 40/40 win, median ~10 lives left | lose at waves 4–8 | 9/40 | 5.6–6.3 min |
| bay_3 finale | 2.0 | 12 | 34/40 win, mostly 1–2 lives left | lose at waves 3–7 | 9/40 | 5.6–6.3 min |

At brief HP (hpScale 1.0) every sensible bay_2 build is flawless and kills the Titan, so creature HP is doubled
per mission instead of editing the brief's creature table. Known degenerate line: stacking Bolt Arrays on
central pads (range 5.2 sees 20–28 of the 32 route tiles) stays flawless even at 2.0 — consider a Bolt range or cost change.

## 10. Testing

`npm test` (= `node --test tests/sim/`, which resolves to `tests/sim/index.js` and loads every `*.test.js`).
`runPlan(match, { build:[...], contracts:{3:'A'} }, { pause, until, onTick })` in `autoplay.js` is the scripted
player used by the tests and balance sweeps.
