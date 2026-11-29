// Scripted headless play. Used by tests, balance tuning and (later) as the base of the duel bot.
//
// plan = {
//   build: [ {padId, towerId} | {upgrade: padId, branch} , ... ]   // ordered build list
//   contracts: { [wave]: 'A' | 'B' | 'skip' },
// }
// The build list is consumed in order; when the next item is unaffordable, building pauses until
// credits arrive (checked before each wave and every `retryEvery` ticks during combat).

// opts.pause = seconds the scripted player idles in deploy/intermission before Start Wave
// (models real decision time when measuring match length; default 0).
// opts.until(match) → stop early when it returns true.
export function runPlan(match, plan, { board = 0, maxTicks = 30 * 60 * 30, retryEvery = 15, onTick, pause = 0, until } = {}) {
  const queue = [...(plan.build || [])];
  const tryBuild = () => {
    while (queue.length) {
      const item = queue[0];
      let r;
      if (item.upgrade) {
        const t = match.state.boards[board].towers.find((x) => x.padId === item.upgrade);
        if (!t) { queue.shift(); continue; }
        r = match.upgradeTower({ board, towerUid: t.uid, branch: item.branch });
      } else {
        r = match.placeTower({ board, padId: item.padId, towerId: item.towerId });
      }
      if (r.ok || (r.reason !== 'insufficient_funds')) queue.shift();
      else break;
    }
  };
  let ticks = 0;
  let idle = 0;
  const final = new Set(['won', 'lost', 'draw']);
  while (!final.has(match.phase) && ticks < maxTicks && !(until && until(match))) {
    const ph = match.phase;
    if (ph === 'deploy' || ph === 'intermission') {
      tryBuild();
      const next = match.state.wave + 1;
      const c = plan.contracts && plan.contracts[next];
      if (c === 'skip') match.skipContract({ board });
      else if (c) match.acceptContract({ board, choice: c });
      if (idle >= Math.round(pause * 30)) { match.startWave(); idle = 0; } else idle++;
    } else {
      if (ticks % retryEvery === 0) tryBuild();
    }
    match.tick();
    if (onTick) onTick(match);
    ticks++;
  }
  return { ticks, phase: match.phase, unbuilt: queue };
}
