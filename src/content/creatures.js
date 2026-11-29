// Creature definitions (brief §3). Shared behavior flags:
//   armor            fraction of incoming damage blocked (multiplicative)
//   splitOnDeath     { into, count } spawned next tick at the death position unless frozen at death
//   freezeImmune     cannot be hard-frozen (still chilled)
//   chillMultiplier  scales Cryo slow (Titan: 0.5 × 30% = 15%)
//   routePhases      route-triggered phases; 'core' = open inside route.coreSections
//   coreClosedDamage damage multiplier while the core is closed (Titan: 0.25 → 75% reduction)

const base = {
  armor: 0,
  splitOnDeath: null,
  freezeImmune: false,
  chillMultiplier: 1,
  routePhases: null,
  coreClosedDamage: 1,
  boss: false,
};

export const CREATURES = {
  skitter: { ...base, id: 'skitter', name: 'Skitter', hp: 12, speed: 2.5, lives: 1, size: 'small' },
  hull_crawler: { ...base, id: 'hull_crawler', name: 'Hull Crawler', hp: 64, speed: 0.9, lives: 2, armor: 0.40, size: 'medium' },
  splitjaw: {
    ...base, id: 'splitjaw', name: 'Splitjaw', hp: 34, speed: 1.4, lives: 2, size: 'medium',
    splitOnDeath: { into: 'splitjaw_offspring', count: 2 },
  },
  splitjaw_offspring: { ...base, id: 'splitjaw_offspring', name: 'Splitjaw Offspring', hp: 8, speed: 2.6, lives: 1, size: 'small' },
  breach_titan: {
    ...base, id: 'breach_titan', name: 'Breach Titan', hp: 340, speed: 0.9, lives: 8, size: 'boss', boss: true,
    freezeImmune: true, chillMultiplier: 0.5, routePhases: 'core', coreClosedDamage: 0.25,
  },
};

export function getCreature(id) {
  return CREATURES[id] || null;
}
