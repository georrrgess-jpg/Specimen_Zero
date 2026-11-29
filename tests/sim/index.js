// Entry for `node --test tests/sim/` (Node 22 resolves the directory to this index).
// Loads every *.test.js in this folder. `node --test tests/sim/*.test.js` also works directly.
import { readdirSync } from 'node:fs';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { dirname, join } from 'node:path';

const here = dirname(fileURLToPath(import.meta.url));
for (const f of readdirSync(here).filter((n) => n.endsWith('.test.js')).sort()) {
  await import(pathToFileURL(join(here, f)).href);
}
