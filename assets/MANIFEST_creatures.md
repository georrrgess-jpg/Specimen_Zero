# Creatures / FX / Scenes manifest (ART-B)

Model: Higgsfield `gpt_image_2_6`, quality high. Sprites 1k transparent; scenes 2k 16:9 opaque.
Raw sources: `assets/raw/creatures/` (+ `fx/`), `assets/raw/scenes/`. Rebuild finals with
`python3 -I assets/raw/creatures/_process.py` (trim, LANCZOS resize, canvas placement, WebP, contact sheets).
Contact sheets: `assets/creatures/_contact.png`, `assets/scenes/_contact.png`.

Common style prompt: overhead three-quarter isometric, facing RIGHT, walking, full body centred, soft contact
shadow, cel-shaded mobile game art, thick dark-navy outline, crisp highlights, transparent background, no text.

## Creature sprites (all face right; mirror for leftward travel)

Anchor = feet/shadow. On every creature canvas the **bottom of the shadow is at y = 82%** and the body is
centred horizontally, so the feet sit at about (50%, 78%). Suggested on-screen canvas side at phone scale
(the 48-px unit): Skitter 40, Offspring 44, Splitjaw/Crouch 52, Crawler 56, Titan 104 (= 2x Splitjaw).

| File | Purpose | Size | Source / prompt | Known flaws |
|---|---|---|---|---|
| creatures/skitter.png | Skitter (fast swarm) | 512² | skitter_b: charcoal spider, 8 thin legs with lime tips, 2 lime back blades, lime eyes | Blades are large relative to body (good for readability); legs are long, so the bbox is wide |
| creatures/crawler.png | Hull Crawler (tank) | 512² | crawler_a: domed grey faceted plate shell, 6 stout legs, orange glowing joints + eye | The eye is small; at 48 px the orange shows mainly at the joints |
| creatures/splitjaw.png | Splitjaw (walk) | 512² | splitjaw_a: violet raptor-lizard, open toothy jaw, yellow eye, 2 large lime dorsal ridges. **Family reference** (job cc658bbd) | none notable |
| creatures/splitjaw_crouch.png | Splitjaw compressed crouch (on split) | 512², same scale as splitjaw.png | ref = splitjaw_a; "low compressed crouch, about to split" | None. Swaps 1:1 with the walk sprite (same scale and baseline) |
| creatures/splitjaw_offspring.png | Offspring (fast, small) | 512² (fit to canvas; draw smaller) | ref = splitjaw_a; "slimmer, leaner, long legs, sprinting stride" | The canvas fill is the same as the adult, so the renderer must draw it smaller (~44 vs 52) |
| creatures/titan_closed.png | Breach Titan, core shut | 768² | titan_a: huge violet beast, jagged dark spiked plates, armored chest. **Reference** (job 8f39208b) | The body is very purple (little lime); a darker spike-plate silhouette than the reference |
| creatures/titan_open.png | Breach Titan, core open | 768², same scale/pose as closed | ref = titan_a; "chest armor cracked open, amber glowing core with radiating cracks" | Tiny pose drift from closed (the head and legs shift by a few px), so a crossfade is better than a hard swap |

## Specimen Log portraits (anchor: shadow bottom at 86%, centred)

| File | Size | Notes |
|---|---|---|
| creatures/splitjaw_hero.png | 1024² | Dedicated generation (ref splitjaw_a). It is a slightly more muscular stalking pose; it reads close to the walk sprite |
| creatures/skitter_hero.png | 768² | Re-scale of the 1024 skitter_b source |
| creatures/crawler_hero.png | 768² | Re-scale of the 1024 crawler_a source |
| creatures/titan_hero.png | 768² | Re-scale of titan_open (core visible, like the page-07 event card) |

## FX (transparent)

| File | Size / anchor | Notes |
|---|---|---|
| fx/ice_shell.png | 512², same canvas/baseline as splitjaw.png (draw at the same size and position) | Empty faceted ice dome. Alpha scaled to 0.82 so the creature shows through. The lime ridge tips poke out of the top (matches page-04) |
| fx/ice_shell_small.png | 256², shadow at 86% | Same ice, narrowed to 78% width, alpha x0.8 more; for a Skitter drawn on a matching 256 canvas |
| fx/frost_burst.png | 256², centred | Radial shard and snowflake burst |
| fx/ice_shards.png | 256², centred | 5 ice chunks for shatter / split-prevented |
| fx/explosion_orange.png | 256², centred | Mortar blast with smoke puffs |
| fx/core_glow.png | 256², centred | Amber cracked orb; overlay on the titan chest for pulsing |

## Scenes (opaque, 1920x1080 WebP q88; 2k sources in raw/scenes)

| File | Calm area | Notes |
|---|---|---|
| scenes/command_deck.webp | left ~32% fully dark; the window frame, pipes and red lamp start at ~32-40% | Fogged window with the Splitjaw silhouette (violet, lime ridges, glowing eyes), red lamp, hazard stripes, rail, biohazard console, crates. The plate reads QUARANTINE, spelled correctly. If the title needs the full 38%, darken 32-40% with a gradient in the UI |
| scenes/sector_chart.webp | right ~24% empty starfield | Ring segment at left, quarantine module (red door/lamps), hydroponics dome, dish/array module, planet limb lower centre-right. No text |
| scenes/loadout.webp | lower ~58% flat steel floor | Quarantine arch (red lamps, red-white strip), crates, 3 green pods, window with planet top-right |
| scenes/specimen_log.webp | lower ~55% floor with cyan glow centre | Window with ring station (top-left), quarantine arch, 2 pods, planet window (top-right) |
| scenes/tower_mastery.webp | centre floor with spotlight pool | Arch, 3 pods, planet window, handrails, hazard stripes and grate at the bottom |
| scenes/logo.png | 1024x463, transparent, tight crop | "SPECIMEN ZERO" spelled correctly: white italic angular type with navy outline, cyan underline and 2 slashes (variant a of 3; b and c are also correctly spelled, see raw/scenes/logo_b/c.png) |

### Arenas (`scenes/arenas/`, route-free, 1920x1080 WebP)

The playable area is approximately x 8-92% and y 22-88%. The floor is checked to be empty (no lane, pads, gates, towers or creatures).

| File | Floor mean RGB (centre) | Notes |
|---|---|---|
| arenas/specimen_bay.webp | (99,120,149) ≈ #637895, perimeter (60,67,86) | 3 green pods, blank wall plate (renderer can draw "SPECIMEN BAY A-3"), crates, space window top-right, yellow rail along the bottom |
| arenas/hydroponics.webp | (105,122,146) ≈ #697A92 | Grow towers with amber service lights on the back wall, fern greenhouses left and right, green tanks lower-left, planters at the bottom |
| arenas/exterior_array.webp | (108,126,152) ≈ #6C7E98, perimeter (38,46,67) | Starfield and planet rim top-right, dish, lamp posts, rail, cyan radiator banks left and right, pipe perimeter |

The floors are slightly bluer than #6F7F93 but within range, and a #BFCBD9 lane has strong contrast. The floors are near top-down with a slight perspective rather than strict isometric. Faint square seam grids are visible (std ≈ 5).

## Rejected / alternates (kept in raw/)
- splitjaw_b (curled tail, more upright): less like page-09 than splitjaw_a.
- skitter_a (plain black legs): skitter_b's lime leg tips read better at 48 px.
- crawler_b (taller shell, no clear eye): crawler_a is wider and has the orange eye.
- titan_b (magenta mottled skin, lime seams): off-palette next to the Splitjaw.
- logo_b (smaller ZERO) and logo_c (glow underline, no outline): both spelled correctly; a is closest to page-01 and its navy outline survives on light backgrounds.
- No regenerations were needed: every scene passed on the first draft.
