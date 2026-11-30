// Mission + sector registries. A mission references a route and a wave set.
// threat.hpScale multiplies every creature's HP in this mission (creature data stays brief-exact);
// it is the main difficulty knob per mission (see src/sim/README.md §9 balance notes).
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
    route: 'specimen_bay', waveSet: 'bay_full', threat: { hpScale: 2.0 },
    contracts: { 3: 'bay_w3', 6: 'bay_w6' },
    objective: { kind: 'kill', creature: 'breach_titan', count: 1, text: 'Defeat the Breach Titan' },
    titanPreviewWave: 8,
  },
  bay_3: {
    id: 'bay_3', sector: 'specimen_bay', name: 'Breach Protocol', order: 3, finale: true,
    route: 'specimen_bay', waveSet: 'bay_full', threat: { hpScale: 2.0 },
    contracts: { 3: 'bay_w3', 6: 'bay_w6' },
    startLives: 12,
    objective: { kind: 'kill_frozen', creature: 'splitjaw', count: 5, text: 'Defeat 5 frozen Splitjaws' },
    titanPreviewWave: 8,
  },
  hydro_1: {
    id: 'hydro_1', sector: 'hydroponics', name: 'Overgrowth', order: 1,
    route: 'hydroponics', waveSet: 'hydro_a', threat: { hpScale: 2.0 },
    contracts: { 3: 'hydro_w3', 6: 'hydro_w6' },
    objective: { kind: 'kill_frozen', creature: 'splitjaw', count: 6, text: 'Defeat 6 frozen Splitjaws' },
  },
  hydro_2: {
    id: 'hydro_2', sector: 'hydroponics', name: 'Root Rot', order: 2,
    route: 'hydroponics', waveSet: 'hydro_b', threat: { hpScale: 1.7 },
    contracts: { 3: 'hydro_w3', 6: 'hydro_w6' },
    objective: { kind: 'min_lives', count: 14, text: 'Finish with at least 14 lives' },
  },
  hydro_3: {
    id: 'hydro_3', sector: 'hydroponics', name: 'Bloom Breach', order: 3, finale: true,
    route: 'hydroponics', waveSet: 'hydro_c', threat: { hpScale: 1.7 },
    contracts: { 3: 'hydro_w3', 6: 'hydro_w6' },
    objective: { kind: 'kill', creature: 'breach_titan', count: 1, text: 'Defeat the Breach Titan' },
    titanPreviewWave: 8,
  },
  ext_1: {
    id: 'ext_1', sector: 'exterior_array', name: 'Cold Line', order: 1,
    route: 'exterior_array', waveSet: 'ext_a', threat: { hpScale: 1.3 },
    contracts: { 3: 'ext_w3', 6: 'ext_w6' },
    objective: { kind: 'no_tower', tower: 'mortar', text: 'Win without a Seismic Mortar' },
  },
  ext_2: {
    id: 'ext_2', sector: 'exterior_array', name: 'Long Shot', order: 2,
    route: 'exterior_array', waveSet: 'ext_b', threat: { hpScale: 1.2 },
    contracts: { 3: 'ext_w3', 6: 'ext_w6' },
    objective: { kind: 'min_lives', count: 12, text: 'Finish with at least 12 lives' },
  },
  ext_3: {
    id: 'ext_3', sector: 'exterior_array', name: 'Array Breach', order: 3, finale: true,
    route: 'exterior_array', waveSet: 'ext_c', threat: { hpScale: 1.25 },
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
