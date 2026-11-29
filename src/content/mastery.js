// Tower Mastery feats and cosmetics. `when` matches an enemyDied event in a real match
// (solo or duel, wins and losses; never practice/Test Bay).

export const FEATS = {
  cryo_glacier: {
    id: 'cryo_glacier',
    tower: 'cryo',
    name: 'Glacier Finish',
    text: 'Defeat 12 frozen Splitjaws.',
    when: { event: 'enemyDied', creature: 'splitjaw', frozen: true },
    target: 12,
    reward: 'cryo_glacier_finish',
  },
};

export const COSMETICS = {
  cryo_glacier_finish: { id: 'cryo_glacier_finish', tower: 'cryo', kind: 'paint', name: 'Glacier Finish' },
};

export function getFeat(id) {
  return FEATS[id] || null;
}
