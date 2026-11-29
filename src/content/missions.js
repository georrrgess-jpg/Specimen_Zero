// Mission + sector registries. A mission references a route and a wave set.
// threat.hpScale multiplies every creature's HP in this mission (creature data stays brief-exact);
// it is the main difficulty knob per mission (see src/sim/README.md §9 balance notes).
// objective kinds (star 3): kill {creature,count} | kill_frozen {creature,count} | contracts {count}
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
    objective: { kind: 'kill_frozen', creature: 'splitjaw', count: 8, text: 'Defeat 8 frozen Splitjaws' },
    titanPreviewWave: 8,
  },
};

export const SECTORS = {
  specimen_bay: { id: 'specimen_bay', name: 'Specimen Bay', order: 1, missions: ['bay_1', 'bay_2', 'bay_3'], finale: 'bay_3', next: 'hydroponics' },
  hydroponics: { id: 'hydroponics', name: 'Hydroponics', order: 2, missions: [], finale: null, next: 'exterior_array' },
  exterior_array: { id: 'exterior_array', name: 'Exterior Array', order: 3, missions: [], finale: null, next: null },
};

export const FIRST_MISSION = 'bay_1';

export function getMission(id) {
  return MISSIONS[id] || null;
}

export function registerMission(m) {
  MISSIONS[m.id] = m;
  return m;
}
