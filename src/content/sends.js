// Duel sends (brief §2/§4). Window, cooldown and warning are in rules.js.

export const SENDS = {
  skitter_pack: { id: 'skitter_pack', name: 'Skitter Pack', cost: 30, creature: 'skitter', count: 4 },
  crawler_send: { id: 'crawler_send', name: 'Hull Crawler', cost: 60, creature: 'hull_crawler', count: 1 },
};

export function getSend(id) {
  return SENDS[id] || null;
}
