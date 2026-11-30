// Vs Bot behaviour profiles (data only; the logic is src/sim/bot.js). A mission's `duel.bot` picks one.
//   padShuffle   chance to swap neighbouring pads in its coverage-ranked list (lower = sharper placement)
//   build        tower order; each tower from index 2 on is followed by an upgrade of the tower 2 slots back
//   sendChance   chance per think (0.5 s) to send when allowed
//   sendReserve  credits the bot must still have after a send (sends come from surplus) unless its build is done
//   sendSavings  credits held back from building (from wave 3) until it has sent once that wave
//   maxSendsPerWave  cap on sends per wave
//   minTowers    towers standing before it starts sending
//   pressureSend send only if the rival lane already has ≥ this many live enemies (0 = any time);
//                a "late send" near the end of the window ignores it
//   crawlerShare share of sends that are Hull Crawlers (needs the extra credits)
//   contractSkip chance to skip a contract offer
//   preferred / smartBranch  upgrade branch it favours per tower, and how often it picks it (else random)

export const BOT_PROFILES = {
  standard: {
    id: 'standard',
    padShuffle: 0.15,
    build: ['cryo', 'bolt', 'mortar', 'bolt', 'cryo', 'mortar', 'bolt', 'bolt'],
    sendChance: 0.5,
    sendReserve: 0,
    sendSavings: 60,
    maxSendsPerWave: 1,
    minTowers: 4,
    pressureSend: 3,
    crawlerShare: 0.25,
    contractSkip: 0.2,
    preferred: { cryo: 'cryo.deep_freeze', bolt: 'bolt.rapid', mortar: 'mortar.heavy_shell' },
    smartBranch: 0.7,
  },
};

export function getBotProfile(id) {
  return BOT_PROFILES[id] || BOT_PROFILES.standard;
}
