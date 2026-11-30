// Tower Mastery feats and cosmetics, counted in real matches (solo or duel, wins and losses; never
// practice/Test Bay). `when` is matched by the sim (Match#_feat) against event facts:
//   { event:'enemyDied', creature?, frozen?, killerTower? }   one count per matching defeat
//   { event:'mortarImpact', minKills }                        one count per shell that defeats ≥ minKills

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
  bolt_marksman: {
    id: 'bolt_marksman',
    tower: 'bolt',
    name: 'Arc Finish',
    text: 'Defeat 150 creatures with Bolt Arrays.',
    when: { event: 'enemyDied', killerTower: 'bolt' },
    target: 150,
    reward: 'bolt_arc_finish',
  },
  mortar_quake: {
    id: 'mortar_quake',
    tower: 'mortar',
    name: 'Tremor Finish',
    text: 'Defeat 2 or more creatures with a single shell, 25 times.',
    when: { event: 'mortarImpact', minKills: 2 },
    target: 25,
    reward: 'mortar_tremor_finish',
  },
};

export const COSMETICS = {
  cryo_glacier_finish: { id: 'cryo_glacier_finish', tower: 'cryo', kind: 'paint', name: 'Glacier Finish' },
  bolt_arc_finish: { id: 'bolt_arc_finish', tower: 'bolt', kind: 'paint', name: 'Arc Finish' },
  mortar_tremor_finish: { id: 'mortar_tremor_finish', tower: 'mortar', kind: 'paint', name: 'Tremor Finish' },
};

export function getFeat(id) {
  return FEATS[id] || null;
}
