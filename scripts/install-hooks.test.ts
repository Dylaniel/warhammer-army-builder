import { execFileSync } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { installHooks } from './install-hooks.mjs';

describe('installHooks', () => {
  let dir = '';

  const hooksPath = (): string =>
    execFileSync('git', ['config', '--local', '--default', '', '--get', 'core.hooksPath'], {
      cwd: dir,
      encoding: 'utf8',
    }).trim();

  beforeEach(() => {
    dir = fs.mkdtempSync(path.join(os.tmpdir(), 'openforge-hooks-'));
  });

  afterEach(() => {
    vi.restoreAllMocks();
    fs.rmSync(dir, { recursive: true, force: true, maxRetries: 3, retryDelay: 50 });
  });

  it('does nothing, without failing, outside a git repo', () => {
    expect(installHooks(dir, {})).toBe(false);
  });

  it('sets core.hooksPath at a repo root, but not in CI or from a subfolder', () => {
    execFileSync('git', ['init'], { cwd: dir, stdio: 'pipe' });
    const sub = path.join(dir, 'sub');
    fs.mkdirSync(sub);

    expect(installHooks(dir, { CI: 'true' })).toBe(false);
    expect(installHooks(sub, {})).toBe(false);
    expect(hooksPath()).toBe('');

    expect(installHooks(dir, {})).toBe(true);
    expect(hooksPath()).toBe('.githooks');
  });

  it('ignores an inherited GIT_DIR, which would pass the own-checkout test', () => {
    execFileSync('git', ['init'], { cwd: dir, stdio: 'pipe' });
    const copy = path.join(dir, 'copy');
    fs.mkdirSync(copy);

    process.env.GIT_DIR = path.join(dir, '.git');
    try {
      expect(installHooks(copy, {})).toBe(false);
    } finally {
      delete process.env.GIT_DIR;
    }
    expect(hooksPath()).toBe('');
  });

  it('sets 0o755 permissions on existing hook files without throwing on Windows', () => {
    execFileSync('git', ['init'], { cwd: dir, stdio: 'pipe' });
    const hooksDir = path.join(dir, '.githooks');
    fs.mkdirSync(hooksDir);
    const existing = ['pre-commit', 'commit-msg'];
    for (const name of existing) {
      const hookPath = path.join(hooksDir, name);
      fs.writeFileSync(hookPath, '#!/bin/sh\n', 'utf8');
      fs.chmodSync(hookPath, 0o644);
    }

    const chmodSpy = vi.spyOn(fs, 'chmodSync');
    expect(installHooks(dir, {})).toBe(true);
    expect(hooksPath()).toBe('.githooks');

    for (const name of existing) {
      const hookPath = path.join(hooksDir, name);
      expect(chmodSpy).toHaveBeenCalledWith(hookPath, 0o755);
      if (process.platform !== 'win32') {
        expect(fs.statSync(hookPath).mode & 0o777).toBe(0o755);
      }
    }
    expect(chmodSpy).not.toHaveBeenCalledWith(path.join(hooksDir, 'pre-push'), 0o755);
  });
});
