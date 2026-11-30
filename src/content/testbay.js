// Test Bay presets. `failed_wave` is special: it is built from a match's waveStartSnapshot
// (Match#createPractice) rather than from these fields.
// Presets always run at brief HP (hpScale 1); mission threat scaling never applies in Test Bay.

export const TESTBAY_PRESETS = {
  skitters: {
    id: 'skitters', name: 'Skitter Swarm', route: 'specimen_bay', budget: 400,
    towers: [], packs: [{ type: 'skitter', count: 8 }],
  },
  frozen_splitjaws: {
    id: 'frozen_splitjaws', name: 'Freeze, then Finish', route: 'specimen_bay', budget: 400,
    towers: [{ padId: 'p2', towerId: 'cryo' }, { padId: 'p3', towerId: 'bolt' }],
    packs: [{ type: 'splitjaw', count: 3 }],
  },
  hull_crawlers: {
    id: 'hull_crawlers', name: 'Armor Check', route: 'specimen_bay', budget: 500,
    towers: [], packs: [{ type: 'hull_crawler', count: 3 }],
  },
  titan_core: {
    id: 'titan_core', name: 'Core Breach', route: 'specimen_bay', budget: 900,
    towers: [], packs: [{ type: 'breach_titan', count: 1 }],
  },
  failed_wave: {
    id: 'failed_wave', name: 'Failed-Wave Replay', route: null, budget: null,
    fromSnapshot: true, towers: [], packs: [],
  },
};

export function getPreset(id) {
  return TESTBAY_PRESETS[id] || null;
}
