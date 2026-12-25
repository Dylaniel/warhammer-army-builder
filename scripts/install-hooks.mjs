#!/usr/bin/env node
// Run by `npm install` (the `prepare` script): points git at .githooks. Does nothing, without
// failing, in CI or outside this project's own git checkout.
import { execFileSync } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

/**
 * @param {string} root
 * @param {Record<string, string | undefined>} [env]
 * @returns {boolean} Whether core.hooksPath was set.
 */
export function installHooks(root, env = process.env) {
  if (env.CI) return false;
  // Inherited GIT_DIR and friends would make git answer about, and configure, another repository.
  const gitEnv = Object.fromEntries(
    Object.entries(process.env).filter(([key]) => !/^GIT_/i.test(key))
  );
  const git = (args) =>
    execFileSync('git', args, {
      cwd: root,
      env: gitEnv,
      encoding: 'utf8',
      stdio: ['ignore', 'pipe', 'ignore'],
    });
  try {
    // A copy of the project inside some other repository must not change that repo's config.
    const top = git(['rev-parse', '--show-toplevel']).trim();
    if (fs.realpathSync.native(top) !== fs.realpathSync.native(root)) return false;
    git(['config', 'core.hooksPath', '.githooks']);
    const hooksDir = path.join(root, '.githooks');
    for (const name of ['pre-commit', 'commit-msg', 'pre-push']) {
      const hookPath = path.join(hooksDir, name);
      if (fs.existsSync(hookPath)) fs.chmodSync(hookPath, 0o755);
    }
    return true;
  } catch {
    return false;
  }
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  installHooks(path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..'));
}
