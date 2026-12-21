import { spawnSync } from 'node:child_process';
import os from 'node:os';
import path from 'node:path';
import { describe, expect, it } from 'vitest';

// Set on the child run below, so it only looks at its environment. Not GIT_*, or it'd be removed.
const CHILD = 'OPENFORGE_SETUP_CHILD';

describe('vitest setup', () => {
  it('removes inherited GIT_* variables before tests run', () => {
    if (process.env[CHILD]) {
      expect(Object.keys(process.env).filter((key) => /^GIT_/i.test(key))).toEqual([]);
      return;
    }
    // A real run with the variables a hook would have, so this fails if the config stops
    // loading the setup file. The paths don't exist: nothing could be changed through them.
    const nowhere = path.join(os.tmpdir(), 'openforge-no-such-repo');
    const child = spawnSync(
      process.execPath,
      ['node_modules/vitest/vitest.mjs', 'run', 'scripts/vitest.setup.test.ts'],
      {
        encoding: 'utf8',
        env: {
          ...process.env,
          [CHILD]: '1',
          GIT_DIR: nowhere,
          GIT_INDEX_FILE: path.join(nowhere, 'index'),
        },
      }
    );
    expect(child.status, `${child.stdout}${child.stderr}`).toBe(0);
  }, 60_000);
});
