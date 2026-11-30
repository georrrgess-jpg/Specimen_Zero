// Specimen Contracts. An offer has two choices (A, B). Kinds:
//   kill_frozen       defeat N scheduled <creature> while hard-frozen
//   kill_before_flag  defeat N scheduled <creature> with path position strictly before route.flagAt
// Missions map wave number → offer id (offered in the intermission before that wave).

export const CONTRACT_OFFERS = {
  bay_w3: {
    id: 'bay_w3',
    choices: [
      { id: 'bay_w3_a', kind: 'kill_frozen', creature: 'splitjaw', count: 2, text: 'Defeat 2 frozen Splitjaws' },
      { id: 'bay_w3_b', kind: 'kill_before_flag', creature: 'hull_crawler', count: 3, text: 'Defeat 3 Hull Crawlers before the flag' },
    ],
  },
  bay_w6: {
    id: 'bay_w6',
    choices: [
      { id: 'bay_w6_a', kind: 'kill_frozen', creature: 'splitjaw', count: 3, text: 'Defeat 3 frozen Splitjaws' },
      { id: 'bay_w6_b', kind: 'kill_before_flag', creature: 'skitter', count: 4, text: 'Defeat 4 Skitters before the flag' },
    ],
  },
  hydro_w3: {
    id: 'hydro_w3',
    choices: [
      { id: 'hydro_w3_a', kind: 'kill_frozen', creature: 'splitjaw', count: 3, text: 'Defeat 3 frozen Splitjaws' },
      { id: 'hydro_w3_b', kind: 'kill_before_flag', creature: 'skitter', count: 6, text: 'Defeat 6 Skitters before the flag' },
    ],
  },
  hydro_w6: {
    id: 'hydro_w6',
    choices: [
      { id: 'hydro_w6_a', kind: 'kill_frozen', creature: 'splitjaw', count: 4, text: 'Defeat 4 frozen Splitjaws' },
      { id: 'hydro_w6_b', kind: 'kill_before_flag', creature: 'skitter', count: 6, text: 'Defeat 6 Skitters before the flag' },
    ],
  },
  ext_w3: {
    id: 'ext_w3',
    choices: [
      { id: 'ext_w3_a', kind: 'kill_before_flag', creature: 'hull_crawler', count: 4, text: 'Defeat 4 Hull Crawlers before the flag' },
      { id: 'ext_w3_b', kind: 'kill_frozen', creature: 'splitjaw', count: 2, text: 'Defeat 2 frozen Splitjaws' },
    ],
  },
  ext_w6: {
    id: 'ext_w6',
    choices: [
      { id: 'ext_w6_a', kind: 'kill_before_flag', creature: 'hull_crawler', count: 4, text: 'Defeat 4 Hull Crawlers before the flag' },
      { id: 'ext_w6_b', kind: 'kill_before_flag', creature: 'skitter', count: 8, text: 'Defeat 8 Skitters before the flag' },
    ],
  },
  train_w3: {
    id: 'train_w3',
    choices: [
      { id: 'train_w3_a', kind: 'kill_before_flag', creature: 'skitter', count: 4, text: 'Defeat 4 Skitters before the flag' },
      { id: 'train_w3_b', kind: 'kill_before_flag', creature: 'hull_crawler', count: 2, text: 'Defeat 2 Hull Crawlers before the flag' },
    ],
  },
};

export function getContractOffer(id) {
  return CONTRACT_OFFERS[id] || null;
}
