// Entry point of `npm run parse:11e`. The work is in scripts/ed11/ (see its README.md).

import path from 'node:path';
import { run } from './ed11/run';

try {
  run(path.resolve(__dirname, '..'), process.argv.slice(2), (line) =>
    process.stdout.write(`${line}\n`)
  );
} catch (error) {
  process.stderr.write(`ERROR: ${error instanceof Error ? error.message : String(error)}\n`);
  process.exitCode = 1;
}
