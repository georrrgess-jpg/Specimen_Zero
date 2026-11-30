// `npm run test:e2e` — runs the Playwright suites in sequence (each starts its own static server on a
// random port) and exits non-zero if any fails.
//   node tests/e2e/run.mjs [screens|render|gameplay ...]
import { spawn } from 'node:child_process';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';

const here = dirname(fileURLToPath(import.meta.url));
const SUITES = ['screens', 'render', 'gameplay'];
const pick = process.argv.slice(2).filter((a) => SUITES.includes(a));
const run = pick.length ? pick : SUITES;

const results = [];
for (const name of run) {
  const t0 = Date.now();
  const code = await new Promise((resolve) => {
    const p = spawn(process.execPath, [join(here, `${name}.mjs`)], { stdio: 'inherit', cwd: join(here, '..', '..') });
    p.on('exit', (c) => resolve(c ?? 1));
  });
  results.push({ name, code, s: ((Date.now() - t0) / 1000).toFixed(0) });
}
console.log('\n=== e2e summary ===');
for (const r of results) console.log(`${r.code === 0 ? 'PASS' : 'FAIL'}  ${r.name}  (${r.s}s)`);
process.exit(results.some((r) => r.code !== 0) ? 1 : 0);
