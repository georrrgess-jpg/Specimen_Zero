// Specimen Log copy. One entry per creature: counter advice + Test Bay preset link.

export const SPECIES_LOG = {
  skitter: {
    creature: 'skitter',
    title: 'Skitter',
    blurb: 'Fast, fragile swarmer. Arrives in packs.',
    counter: 'Slow the pack with a Cryo Jet, then splash it with a Seismic Mortar.',
    preset: 'skitters',
  },
  hull_crawler: {
    creature: 'hull_crawler',
    title: 'Hull Crawler',
    blurb: 'Armored shell blocks 40% of incoming damage. Costs 2 lives.',
    counter: 'Piercing Bolts ignore half its armor. Kill it early — it is slow.',
    preset: 'hull_crawlers',
  },
  splitjaw: {
    creature: 'splitjaw',
    title: 'Splitjaw',
    blurb: 'Splits into two fast offspring when defeated.',
    counter: 'Freeze it, then finish it before it thaws: a frozen kill prevents the split.',
    preset: 'frozen_splitjaws',
  },
  splitjaw_offspring: {
    creature: 'splitjaw_offspring',
    title: 'Splitjaw Offspring',
    blurb: 'Fast hatchling released by a Splitjaw. Does not split again.',
    counter: 'Prevent it entirely with frozen Splitjaw kills, or cover the late route with Bolts.',
    preset: 'frozen_splitjaws',
  },
  breach_titan: {
    creature: 'breach_titan',
    title: 'Breach Titan',
    blurb: 'Takes 75% less damage while its core is closed. Cannot be frozen. Costs 8 lives.',
    counter: 'Mass firepower over the two core-open sections of the route.',
    preset: 'titan_core',
  },
};
