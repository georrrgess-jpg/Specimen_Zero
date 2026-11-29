# Tower & Prop Sprite Manifest (ART-A)

Generator: Higgsfield `gpt_image_2_6`, quality high, 1k, background transparent.
Raw outputs: `assets/raw/towers/*_a.png`, `assets/raw/props/*_a.png` (1024 px, untouched).
Style anchor: the three hero towers in `assets/raw/test/` (cryo, bolt, mortar). Every variant was
generated with its base hero as an `image_references` input; props used `bolt.png` as a style-only reference.

## Tower anchor contract (all files in `assets/towers/`)
- 512x512 RGBA, transparent; alpha < 12 cleared (removes the faint generator glow haze).
- Pad (octagonal hazard base) is normalised: **pad width = 256 px (50% of canvas)**, pad horizontal
  center at **x = 256 (50%)**, pad bottom edge at **y = 433 (84.6%)**, so the pad's visual center sits at
  ~(50%, 72%). Pad width was measured from the bottom 15% of each sprite's alpha bbox.
- All content stays inside the 6% margin (31 px). The scale is set by the widest sprite
  (`bolt_piercing` barrels reach x = 481), so towers use roughly the middle 55-70% of the canvas;
  scale up in the renderer if wanted, as all files share one transform.
- Every tower faces lower-right. Flip horizontally for left-facing.
- Contact sheet: `assets/towers/_contact.png` (top: 128 px on #101B29 and #8A97A8 with a red + at
  (50%, 72%); bottom: 64 px phone size).

| File | Purpose | Prompt (summary) | Known flaws |
|---|---|---|---|
| cryo.png | Cryo Jet base | hero art (raw/test/cryo.png) | none |
| cryo_deep_freeze.png | Cryo upgrade A | ref=cryo; heavier, thicker nozzle, 3 glowing frost rings, ice crust on muzzle, bigger canister | nozzle extends further right (x 461) |
| cryo_wide_spray.png | Cryo upgrade B | ref=cryo; split twin flared fan nozzles in a V | none |
| cryo_glacier_finish.png | Cryo mastery paint | ref=cryo; same silhouette, frosted white/pale-blue paint, white snowflake plate, ice-blue pad stripes | none |
| bolt.png | Bolt Array base | hero art (raw/test/bolt.png) | none |
| bolt_piercing.png | Bolt upgrade A | ref=bolt; two long narrow rail barrels, white-hot tips, cyan coils | slightly more top-down camera than base; widest sprite |
| bolt_rapid.png | Bolt upgrade B | ref=bolt; compact 6-barrel rotary cluster, ammo belt from side drum, orange heat vents | slightly more top-down camera than base |
| bolt_ember_finish.png | Bolt mastery paint (future) | ref=bolt; same silhouette, charcoal + crimson, molten orange seams and muzzles | none |
| mortar.png | Seismic Mortar base | hero art (raw/test/mortar.png) | none |
| mortar_heavy_shell.png | Mortar upgrade A | ref=mortar; fatter shorter banded tube + big amber-striped shell in side rack | none |
| mortar_quake_shell.png | Mortar upgrade B | ref=mortar; 3 seismic coil rings (amber/violet) with violet arcs on the tube | rings are small at 64 px; reads mostly as a purple band |
| mortar_void_finish.png | Mortar mastery paint (future) | ref=mortar; matte black-purple, magenta-violet emissives, violet pad stripes | lower contrast on the dark HUD (#101B29) |

Shared prompt tail for variants: "Keep the exact same octagonal hazard-striped steel pad, same camera
(overhead 3/4 isometric, facing lower-right), same scale and framing, same cel-shaded style with thick
dark-navy outline and crisp highlights ... Single object centered, fully visible, nothing cropped,
transparent background, no text." Paints: "Exact same tower as the reference image, identical silhouette,
geometry, pose, camera and framing, repainted in a cosmetic '<NAME> FINISH': ...".

## Props (`assets/props/`)
Trimmed to alpha bbox + 4% transparent margin; long side <= 1024. Overhead 3/4 view, same outline and palette.
Prompts start "Use the reference ONLY for art style (cel-shaded, thick dark-navy outline, crisp highlights,
navy + grey steel palette); do not draw a tower. Game prop sprite: ...".

| File | Size | Purpose / prompt | Anchor | Known flaws |
|---|---|---|---|---|
| gate_quarantine.png | 1024x992 | QUARANTINE entry arch, red lamps, red-white striped chute out of a dark red-lit tunnel | chute mouth at bottom center | sign is red, ARRIVALS sign is navy (slight mismatch) |
| gate_arrivals.png | 975x1011 | same entrance labeled ARRIVALS | chute mouth at bottom center | none; text correct |
| gate_evac.png | 999x927 | EVAC exit, cyan glowing opening, green lamps, chevron floor plate | floor plate at bottom center | 2 chevrons (>>) instead of 3 |
| crates.png | 989x987 | stack of 3 navy crates with amber label plates | bottom center | none |
| vent_grate.png | 955x698 | floor vent grate, cyan glow in slots (lies flat) | center | none |
| planter_long.png | 1024x515 | long banked planter, muted ferns, amber service lights | bottom center | none |
| planter_short.png | 838x871 | short square planter, 2 amber lights | bottom center | none |
| radiator_bank.png | 987x1023 | radiator housing, vertical fins with cyan light strips, hazard base | bottom center | none |
| pipe_tank_green.png | 1007x1001 | twin bubbling green glass tanks with pipes on hazard base | bottom center | none |
| antenna_dish.png | 781x1024 | satellite dish on a mount on a rail-track segment | rail at bottom | none |
| railing_yellow.png | 1024x450 | amber safety railing, 2 rails, 3 posts, front view | bottom (feet) | not seamlessly tileable: the rails stick out past the end posts. Overlap the segments by about 4% or crop at post centers |

All sign text checked: QUARANTINE, ARRIVALS and EVAC are spelled correctly.
