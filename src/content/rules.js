// Global tunable numbers (brief §1–§4). Values only; the rules that use them live in src/sim/.

export const RULES = {
  tickRate: 30,
  startLives: 20,
  startCredits: 240,
  waveIncome: 80,
  contractBonus: 30,
  // Cryo shared rules
  thawImmunity: 2.0,        // s after thaw before hard freeze can build again
  frozenDamageTaken: 2.5,   // "shatter": damage multiplier vs hard-frozen creatures (balance pass; brief = 1)
  // Pack spawning
  groupOffsets: [0, 8, 16, 24], // s after wave start each spawn group opens
  packSpacing: 0.6,             // s between creatures inside a group
  // Duel
  duelDeploySeconds: 12,
  duelIntermissionSeconds: 8,
  sendWindowSeconds: 24,
  sendFromWave: 3,
  sendCooldown: 8,
  sendWarning: 3,
  // Solo intermission has no timer (waits for Start Wave)
};
