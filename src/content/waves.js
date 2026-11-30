// Wave sets. Each wave = ordered spawn groups; group i opens at RULES.groupOffsets[i],
// creatures inside a group are spaced RULES.packSpacing apart.

const g = (type, count) => ({ type, count });

export const WAVE_SETS = {
  // Specimen Bay — full mission (brief §4 table, exact).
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
  // Training (bay_1): 4 waves, skitters and crawlers only.
  bay_training: [
    { groups: [g('skitter', 3), g('skitter', 3)] },
    { groups: [g('skitter', 4), g('hull_crawler', 1), g('skitter', 4)] },
    { groups: [g('skitter', 4), g('hull_crawler', 2), g('skitter', 4)] },
    { groups: [g('hull_crawler', 2), g('skitter', 5), g('hull_crawler', 2), g('skitter', 5)] },
  ],

  // Hydroponics — packs and splitters that bunch up in the tight bends (Cryo + Mortar country).
  hydro_a: [
    { groups: [g('skitter', 5), g('skitter', 5)] },
    { groups: [g('splitjaw', 2), g('skitter', 6), g('splitjaw', 2)] },
    { groups: [g('skitter', 6), g('splitjaw', 3), g('hull_crawler', 2), g('skitter', 6)] },
    { groups: [g('skitter', 8), g('splitjaw', 3), g('skitter', 6)] },
    { groups: [g('splitjaw', 4), g('hull_crawler', 3), g('skitter', 8)] },
    { groups: [g('skitter', 8), g('splitjaw', 4), g('hull_crawler', 2), g('splitjaw', 3)] },
  ],
  hydro_b: [
    { groups: [g('skitter', 6), g('splitjaw', 2), g('skitter', 6)] },
    { groups: [g('splitjaw', 3), g('skitter', 8), g('hull_crawler', 2)] },
    { groups: [g('splitjaw', 3), g('skitter', 8), g('splitjaw', 3), g('hull_crawler', 2)] },
    { groups: [g('hull_crawler', 3), g('skitter', 10), g('splitjaw', 3)] },
    { groups: [g('splitjaw', 4), g('skitter', 8), g('hull_crawler', 3), g('splitjaw', 3)] },
    { groups: [g('skitter', 10), g('splitjaw', 4), g('hull_crawler', 3), g('skitter', 8)] },
    { groups: [g('splitjaw', 5), g('hull_crawler', 4), g('skitter', 10), g('splitjaw', 4)] },
  ],
  hydro_c: [
    { groups: [g('skitter', 6), g('splitjaw', 3), g('skitter', 6)] },
    { groups: [g('splitjaw', 3), g('hull_crawler', 2), g('skitter', 8)] },
    { groups: [g('splitjaw', 3), g('skitter', 8), g('splitjaw', 3), g('hull_crawler', 2)] },
    { groups: [g('skitter', 10), g('hull_crawler', 3), g('splitjaw', 4)] },
    { groups: [g('splitjaw', 4), g('skitter', 10), g('hull_crawler', 3), g('splitjaw', 3)] },
    { groups: [g('skitter', 10), g('splitjaw', 4), g('hull_crawler', 3), g('skitter', 8)] },
    { groups: [g('hull_crawler', 4), g('splitjaw', 5), g('skitter', 10), g('splitjaw', 4)] },
    { groups: [g('splitjaw', 4), g('breach_titan', 1), g('skitter', 10), g('splitjaw', 4)] },
  ],
  // Exterior Array — armored columns on long straights (Bolt + Piercing country), sparse fast runners.
  ext_a: [
    { groups: [g('skitter', 4), g('hull_crawler', 2), g('skitter', 4)] },
    { groups: [g('hull_crawler', 3), g('skitter', 6), g('hull_crawler', 2)] },
    { groups: [g('hull_crawler', 3), g('splitjaw', 2), g('hull_crawler', 2), g('skitter', 6)] },
    { groups: [g('skitter', 8), g('hull_crawler', 4), g('splitjaw', 2)] },
    { groups: [g('hull_crawler', 4), g('splitjaw', 3), g('hull_crawler', 3), g('skitter', 6)] },
    { groups: [g('skitter', 8), g('splitjaw', 3), g('hull_crawler', 5), g('skitter', 6)] },
  ],
  ext_b: [
    { groups: [g('hull_crawler', 2), g('skitter', 6), g('hull_crawler', 2)] },
    { groups: [g('hull_crawler', 3), g('splitjaw', 2), g('skitter', 6)] },
    { groups: [g('hull_crawler', 4), g('splitjaw', 2), g('hull_crawler', 3), g('skitter', 6)] },
    { groups: [g('skitter', 8), g('hull_crawler', 4), g('splitjaw', 3)] },
    { groups: [g('hull_crawler', 5), g('splitjaw', 3), g('skitter', 8), g('hull_crawler', 3)] },
    { groups: [g('skitter', 8), g('splitjaw', 3), g('hull_crawler', 5), g('skitter', 8)] },
    { groups: [g('hull_crawler', 6), g('splitjaw', 4), g('hull_crawler', 4), g('skitter', 8)] },
  ],
  ext_c: [
    { groups: [g('hull_crawler', 2), g('skitter', 6), g('hull_crawler', 2)] },
    { groups: [g('hull_crawler', 3), g('splitjaw', 2), g('skitter', 8)] },
    { groups: [g('hull_crawler', 4), g('splitjaw', 2), g('hull_crawler', 3), g('skitter', 6)] },
    { groups: [g('skitter', 8), g('hull_crawler', 5), g('splitjaw', 3)] },
    { groups: [g('hull_crawler', 5), g('splitjaw', 3), g('skitter', 8), g('hull_crawler', 3)] },
    { groups: [g('skitter', 8), g('splitjaw', 4), g('hull_crawler', 5), g('skitter', 8)] },
    { groups: [g('hull_crawler', 6), g('splitjaw', 4), g('hull_crawler', 4), g('skitter', 10)] },
    { groups: [g('hull_crawler', 4), g('breach_titan', 1), g('hull_crawler', 3), g('splitjaw', 4)] },
  ],
};

export function getWaveSet(id) {
  return WAVE_SETS[id] || null;
}

/** Data-only extension point (Phase 3 / tests). */
export function registerWaveSet(id, waves) {
  WAVE_SETS[id] = waves;
  return waves;
}
