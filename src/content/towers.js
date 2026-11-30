// Tower definitions (brief §2–§3). `kind` selects the sim behavior; branches override `attack` fields.

export const TOWERS = {
  cryo: {
    id: 'cryo',
    name: 'Cryo Jet',
    kind: 'cryo',
    cost: 100,
    upgradeCost: 90,
    range: 3.4,
    attack: {
      slow: 0.30,           // chill slow
      freezeAfter: 0.9,     // s of uninterrupted chill
      freezeDuration: 1.0,  // s
      maxTargets: 2,        // balance pass: brief = 1 (a single-target Jet was net-negative vs another damage tower)
    },
    branches: {
      'cryo.deep_freeze': { id: 'cryo.deep_freeze', name: 'Deep Freeze', text: 'Freeze lasts 1.6 s.', attack: { freezeDuration: 1.6 } },
      'cryo.wide_spray': { id: 'cryo.wide_spray', name: 'Wide Spray', text: 'Chills up to 3 targets, each with its own freeze progress.', attack: { maxTargets: 3 } },
    },
  },
  bolt: {
    id: 'bolt',
    name: 'Bolt Array',
    kind: 'bolt',
    cost: 120,
    upgradeCost: 100,
    range: 5.2,
    attack: {
      damage: 7,
      interval: 0.45,
      pierce: 0,            // fraction of armor mitigation ignored
      travel: 0.2,          // s in flight before the hit lands; towers ignore pending hits, so stacked Bolts overkill
    },
    branches: {
      'bolt.piercing': { id: 'bolt.piercing', name: 'Piercing Bolts', text: 'Ignores half of armor.', attack: { pierce: 0.5 } },
      'bolt.rapid': { id: 'bolt.rapid', name: 'Rapid Cycle', text: 'Fires every 0.34 s.', attack: { interval: 0.34 } },
    },
  },
  mortar: {
    id: 'mortar',
    name: 'Seismic Mortar',
    kind: 'mortar',
    cost: 160,
    upgradeCost: 120,
    range: 6.4,
    attack: {
      interval: 1.5,
      travel: 0.35,
      damage: 16,
      radius: 1.4,
      quakeSlow: 0,
      quakeDuration: 0,
    },
    branches: {
      'mortar.heavy_shell': { id: 'mortar.heavy_shell', name: 'Heavy Shell', text: 'Blast radius 2 tiles.', attack: { radius: 2.0 } },
      'mortar.quake_shell': { id: 'mortar.quake_shell', name: 'Quake Shell', text: 'Survivors slowed 20% for 1 s.', attack: { quakeSlow: 0.20, quakeDuration: 1.0 } },
    },
  },
};

/** Fixed starter kit (three build cards, in display order). */
export const STARTER_KIT = ['cryo', 'bolt', 'mortar'];

export function getTower(id) {
  return TOWERS[id] || null;
}
