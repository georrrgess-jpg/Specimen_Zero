// Mock content/progress for the dev gallery and for anything the SIM lane has not shipped yet.
// Real registries (src/content/*) always take precedence in data.js.

const g = (type, count) => ({ type, count });

export const TOWERS = {
  cryo: { id: 'cryo', name: 'Cryo Jet', cost: 100, upgradeCost: 90, range: 3.4, branches: { 'cryo.deep_freeze': { id: 'cryo.deep_freeze', name: 'Deep Freeze' }, 'cryo.wide_spray': { id: 'cryo.wide_spray', name: 'Wide Spray' } } },
  bolt: { id: 'bolt', name: 'Bolt Array', cost: 120, upgradeCost: 100, range: 5.2, branches: { 'bolt.piercing': { id: 'bolt.piercing', name: 'Piercing Bolts' }, 'bolt.rapid': { id: 'bolt.rapid', name: 'Rapid Cycle' } } },
  mortar: { id: 'mortar', name: 'Seismic Mortar', cost: 160, upgradeCost: 120, range: 6.4, branches: { 'mortar.heavy_shell': { id: 'mortar.heavy_shell', name: 'Heavy Shell' }, 'mortar.quake_shell': { id: 'mortar.quake_shell', name: 'Quake Shell' } } },
};

export const CREATURES = {
  skitter: { id: 'skitter', name: 'Skitter', hp: 12, speed: 2.5, lives: 1 },
  hull_crawler: { id: 'hull_crawler', name: 'Hull Crawler', hp: 64, speed: 0.9, lives: 2, armor: 0.4 },
  splitjaw: { id: 'splitjaw', name: 'Splitjaw', hp: 34, speed: 1.4, lives: 2, splitOnDeath: { into: 'splitjaw_offspring', count: 2 } },
  splitjaw_offspring: { id: 'splitjaw_offspring', name: 'Splitjaw Offspring', hp: 8, speed: 2.6, lives: 1 },
  breach_titan: { id: 'breach_titan', name: 'Breach Titan', hp: 340, speed: 0.9, lives: 8, boss: true, freezeImmune: true },
};

export const SENDS = {
  skitter_pack: { id: 'skitter_pack', name: 'Skitter Pack', cost: 30, creature: 'skitter', count: 4 },
  crawler_send: { id: 'crawler_send', name: 'Hull Crawler', cost: 60, creature: 'hull_crawler', count: 1 },
};

export const SPECIES_LOG = {
  skitter: { creature: 'skitter', title: 'Skitter', blurb: 'Fast, fragile swarmer.', counter: 'Slow, then splash.', preset: 'skitters' },
  hull_crawler: { creature: 'hull_crawler', title: 'Hull Crawler', blurb: 'Armored shell.', counter: 'Piercing Bolts.', preset: 'hull_crawlers' },
  splitjaw: { creature: 'splitjaw', title: 'Splitjaw', blurb: 'Splits into two.', counter: 'Finish while frozen.', preset: 'frozen_splitjaws' },
};

export const FEATS = {
  cryo_glacier: { id: 'cryo_glacier', tower: 'cryo', name: 'Glacier Finish', text: 'Defeat 12 frozen Splitjaws.', target: 12, reward: 'cryo_glacier_finish' },
};
export const COSMETICS = {
  cryo_glacier_finish: { id: 'cryo_glacier_finish', tower: 'cryo', kind: 'paint', name: 'Glacier Finish' },
};
export const PRESETS = {
  skitters: { id: 'skitters', name: 'Skitter Swarm', route: 'specimen_bay', budget: 400, packs: [g('skitter', 8)] },
  frozen_splitjaws: { id: 'frozen_splitjaws', name: 'Freeze, then Finish', route: 'specimen_bay', budget: 400, packs: [g('splitjaw', 3)] },
  hull_crawlers: { id: 'hull_crawlers', name: 'Armor Check', route: 'specimen_bay', budget: 500, packs: [g('hull_crawler', 3)] },
};

export const WAVE_SETS = {
  bay_full: [
    { groups: [g('skitter', 3), g('skitter', 4), g('skitter', 4)] },
    { groups: [g('skitter', 4), g('hull_crawler', 2), g('skitter', 5)] },
    { groups: [g('splitjaw', 2), g('hull_crawler', 3), g('splitjaw', 2), g('skitter', 4)] },
    { groups: [g('skitter', 6), g('splitjaw', 2), g('skitter', 5)] },
    { groups: [g('hull_crawler', 3), g('splitjaw', 2), g('hull_crawler', 3), g('skitter', 5)] },
    { groups: [g('skitter', 5), g('splitjaw', 3), g('hull_crawler', 3), g('skitter', 5)] },
    { groups: [g('skitter', 6), g('hull_crawler', 4), g('splitjaw', 3), g('skitter', 6)] },
    { groups: [g('hull_crawler', 2), g('breach_titan', 1), g('skitter', 5), g('splitjaw', 2)] },
  ],
};

// Placeholder geometry for sectors the SIM lane has not authored yet (shown only on the sector chart).
export const ROUTES = {
  specimen_bay: {
    id: 'specimen_bay', board: { w: 16, h: 9 },
    path: [[1, 1], [1, 1.7], [9.6, 1.7], [10.6, 2.2], [11, 3.1], [10.6, 4], [9.6, 4.5], [4.3, 4.5], [3.3, 5], [2.9, 5.9], [3.3, 6.8], [4.3, 7.3], [13.6, 7.3]],
    pads: [{ id: 'p1', x: 2.5, y: 3.1 }, { id: 'p2', x: 5.4, y: 3.1 }, { id: 'p3', x: 8.4, y: 3.1 }, { id: 'p4', x: 12.5, y: 2.9 }, { id: 'p5', x: 4.6, y: 5.9 }, { id: 'p6', x: 7.6, y: 5.9 }, { id: 'p7', x: 10.8, y: 5.9 }],
    flagAt: 0.65, coreSections: [[0.3, 0.43], [0.68, 0.81]],
  },
  hydroponics: {
    id: 'hydroponics', board: { w: 16, h: 9 }, mock: true,
    path: [[1, 1.2], [11.5, 1.2], [12.6, 2.3], [11.5, 3.4], [3.5, 3.4], [2.4, 4.5], [3.5, 5.6], [11.5, 5.6], [12.6, 6.7], [11.5, 7.8], [14.5, 7.8]],
    pads: [{ id: 'h1', x: 5, y: 2.3 }, { id: 'h2', x: 9, y: 2.3 }, { id: 'h3', x: 7, y: 4.5 }, { id: 'h4', x: 5, y: 6.7 }, { id: 'h5', x: 9, y: 6.7 }, { id: 'h6', x: 14, y: 4.5 }],
  },
  exterior_array: {
    id: 'exterior_array', board: { w: 16, h: 9 }, mock: true,
    path: [[2, 1.5], [12.5, 1.5], [12.5, 7.2], [1.5, 7.2]],
    pads: [{ id: 'e1', x: 4.5, y: 4.3 }, { id: 'e2', x: 9.5, y: 4.3 }, { id: 'e3', x: 14.5, y: 4 }, { id: 'e4', x: 7, y: 0.2 }],
  },
};

export const MISSIONS = {
  bay_1: { id: 'bay_1', sector: 'specimen_bay', name: 'Training Run', routeId: 'specimen_bay', waves: 'bay_training', waveCount: 4, objective: 'Lose no lives to Hull Crawlers' },
  bay_2: { id: 'bay_2', sector: 'specimen_bay', name: 'Full Containment', routeId: 'specimen_bay', waves: 'bay_full', waveCount: 8, objective: 'Defeat the Breach Titan' },
  bay_3: { id: 'bay_3', sector: 'specimen_bay', name: 'Split Shift', routeId: 'specimen_bay', waves: 'bay_full', waveCount: 8, objective: 'Prevent 6 splits' },
  hydro_1: { id: 'hydro_1', sector: 'hydroponics', name: 'Grow Beds', routeId: 'hydroponics', waveCount: 8 },
  hydro_2: { id: 'hydro_2', sector: 'hydroponics', name: 'Root Loop', routeId: 'hydroponics', waveCount: 8 },
  hydro_3: { id: 'hydro_3', sector: 'hydroponics', name: 'Canopy Breach', routeId: 'hydroponics', waveCount: 8 },
  array_1: { id: 'array_1', sector: 'exterior_array', name: 'Long Shot', routeId: 'exterior_array', waveCount: 8 },
  array_2: { id: 'array_2', sector: 'exterior_array', name: 'Radiator Run', routeId: 'exterior_array', waveCount: 8 },
  array_3: { id: 'array_3', sector: 'exterior_array', name: 'Dish Siege', routeId: 'exterior_array', waveCount: 8 },
};

export const SECTORS = [
  { id: 'specimen_bay', name: 'Specimen Bay', routeId: 'specimen_bay', missions: ['bay_1', 'bay_2', 'bay_3'] },
  { id: 'hydroponics', name: 'Hydroponics', routeId: 'hydroponics', missions: ['hydro_1', 'hydro_2', 'hydro_3'] },
  { id: 'exterior_array', name: 'Exterior Array', routeId: 'exterior_array', missions: ['array_1', 'array_2', 'array_3'] },
];

export function mockProgress() {
  return {
    missions: {
      bay_1: { cleared: true, stars: [true, true, true] },
      bay_2: { cleared: true, stars: [true, false, true] },
    },
    species: ['skitter', 'hull_crawler', 'splitjaw', 'splitjaw_offspring'],
    feats: { cryo_glacier: 8 },
    equipped: {},
    settings: { sfx: 0.8, music: 0.6, reducedFlash: false },
  };
}
