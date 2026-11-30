// Mission + sector registries. A mission references a route and a wave set.
// `threat` = per-mission difficulty knobs (creature data stays brief-exact; see src/sim/README.md §9):
//   hpScale × all HP · hpRamp per-wave × (soft early, hard late) · creatureHp per-creature × ·
//   spacing per-creature pack spacing (s) · groupOffsets group opening times.
// `duel` (optional) overrides `threat` in Vs Bot. Test Bay always runs at brief values.
// Shared "full mission" recipe (balance pass): tight Skitter swarms punish stacked Bolts (overkill),
// spread Splitjaws/Crawlers punish stacked Mortars, tougher offspring reward frozen Splitjaw kills,
// a 0.6× Titan is killable by a balanced build during its core windows.
const SPACING = { skitter: 0.35, hull_crawler: 1.6, splitjaw: 1.6 };
const CREATURE_HP = { breach_titan: 0.6, splitjaw_offspring: 2.5 };
const RAMP6 = [0.7, 0.8, 0.95, 1.05, 1.15, 1.25];
const RAMP7 = [0.7, 0.8, 0.9, 1, 1.1, 1.15, 1.2];
const RAMP8 = [0.7, 0.8, 0.9, 1, 1.05, 1.1, 1.15, 1.2];
const full = (hpScale, hpRamp, extra = {}) => ({ hpScale, hpRamp, creatureHp: CREATURE_HP, spacing: SPACING, ...extra });
const FINALE_OFFSETS = [0, 7, 14, 21];
// objective kinds (star 3, judged on a clear): kill {creature,count} | kill_frozen {creature,count} |
//   contracts {count} | min_lives {count} (finish with ≥ count lives) | no_tower {tower} (never build it)
// Unlocks: clearing a mission opens the next in its sector; clearing the sector finale opens the next sector.

export const MISSIONS = {
  bay_1: {
    id: 'bay_1', sector: 'specimen_bay', name: 'Containment Drill', order: 1,
    route: 'specimen_bay', waveSet: 'bay_training', threat: { hpScale: 1.0 },
    contracts: { 3: 'train_w3' },
    objective: { kind: 'contracts', count: 1, text: 'Complete a Specimen Contract' },
  },
  bay_2: {
    id: 'bay_2', sector: 'specimen_bay', name: 'Stop the Split', order: 2,
    route: 'specimen_bay', waveSet: 'bay_full', threat: full(3.3, RAMP8),
    contracts: { 3: 'bay_w3', 6: 'bay_w6' },
    objective: { kind: 'kill', creature: 'breach_titan', count: 1, text: 'Defeat the Breach Titan' },
    titanPreviewWave: 8,
    // Vs Bot: harder regular waves and a softer Titan so lives drift during the match instead of both sides
    // losing exactly the Titan's 8 (12–12 draws); sent creatures ×2.25 HP so a send is worth its credits.
    duel: { hpScale: 3.6, creatureHp: { breach_titan: 0.35, splitjaw_offspring: 2.5 }, sendHpScale: 2.25, bot: 'standard' },
  },
  bay_3: {
    id: 'bay_3', sector: 'specimen_bay', name: 'Breach Protocol', order: 3, finale: true,
    route: 'specimen_bay', waveSet: 'bay_full', threat: full(3.1, RAMP8),
    contracts: { 3: 'bay_w3', 6: 'bay_w6' },
    startLives: 12,
    objective: { kind: 'kill_frozen', creature: 'splitjaw', count: 8, text: 'Defeat 8 frozen Splitjaws' },
    titanPreviewWave: 8,
  },
  hydro_1: {
    id: 'hydro_1', sector: 'hydroponics', name: 'Overgrowth', order: 1,
    route: 'hydroponics', waveSet: 'hydro_a', threat: full(3.6, RAMP6),
    contracts: { 3: 'hydro_w3', 6: 'hydro_w6' },
    objective: { kind: 'kill_frozen', creature: 'splitjaw', count: 9, text: 'Defeat 9 frozen Splitjaws' },
  },
  hydro_2: {
    id: 'hydro_2', sector: 'hydroponics', name: 'Root Rot', order: 2,
    route: 'hydroponics', waveSet: 'hydro_b', threat: full(2.8, RAMP7),
    contracts: { 3: 'hydro_w3', 6: 'hydro_w6' },
    objective: { kind: 'min_lives', count: 14, text: 'Finish with at least 14 lives' },
  },
  hydro_3: {
    id: 'hydro_3', sector: 'hydroponics', name: 'Bloom Breach', order: 3, finale: true,
    route: 'hydroponics', waveSet: 'hydro_c', threat: full(2.6, RAMP8, { groupOffsets: FINALE_OFFSETS }),
    contracts: { 3: 'hydro_w3', 6: 'hydro_w6' },
    objective: { kind: 'kill', creature: 'breach_titan', count: 1, text: 'Defeat the Breach Titan' },
    titanPreviewWave: 8,
  },
  ext_1: {
    id: 'ext_1', sector: 'exterior_array', name: 'Cold Line', order: 1,
    route: 'exterior_array', waveSet: 'ext_a', threat: full(2.8, RAMP6),
    contracts: { 3: 'ext_w3', 6: 'ext_w6' },
    objective: { kind: 'no_tower', tower: 'mortar', text: 'Win without a Seismic Mortar' },
  },
  ext_2: {
    id: 'ext_2', sector: 'exterior_array', name: 'Long Shot', order: 2,
    route: 'exterior_array', waveSet: 'ext_b', threat: full(2.4, RAMP7),
    contracts: { 3: 'ext_w3', 6: 'ext_w6' },
    objective: { kind: 'min_lives', count: 16, text: 'Finish with at least 16 lives' },
  },
  ext_3: {
    id: 'ext_3', sector: 'exterior_array', name: 'Array Breach', order: 3, finale: true,
    route: 'exterior_array', waveSet: 'ext_c', threat: full(2.2, RAMP8, { groupOffsets: FINALE_OFFSETS }),
    contracts: { 3: 'ext_w3', 6: 'ext_w6' },
    objective: { kind: 'kill', creature: 'breach_titan', count: 1, text: 'Defeat the Breach Titan' },
    titanPreviewWave: 8,
  },
};

export const SECTORS = {
  specimen_bay: { id: 'specimen_bay', name: 'Specimen Bay', order: 1, missions: ['bay_1', 'bay_2', 'bay_3'], finale: 'bay_3', next: 'hydroponics' },
  hydroponics: { id: 'hydroponics', name: 'Hydroponics', order: 2, missions: ['hydro_1', 'hydro_2', 'hydro_3'], finale: 'hydro_3', next: 'exterior_array' },
  exterior_array: { id: 'exterior_array', name: 'Exterior Array', order: 3, missions: ['ext_1', 'ext_2', 'ext_3'], finale: 'ext_3', next: null },
};

export const FIRST_MISSION = 'bay_1';

export function getMission(id) {
  return MISSIONS[id] || null;
}

export function registerMission(m) {
  MISSIONS[m.id] = m;
  return m;
}
