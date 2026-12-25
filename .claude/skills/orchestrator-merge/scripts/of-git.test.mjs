import { execFileSync, spawnSync } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { afterEach, describe, expect, it } from 'vitest';

import { readModelLine } from './of-git.mjs';

const OF_GIT = path.resolve(__dirname, 'of-git.mjs');

describe('of-git readModelLine and sync', () => {
  const dirs = [];

  afterEach(() => {
    while (dirs.length > 0) {
      const d = dirs.pop();
      fs.rmSync(d, { recursive: true, force: true, maxRetries: 3, retryDelay: 50 });
    }
  });

  const makeTmp = () => {
    const d = fs.mkdtempSync(path.join(os.tmpdir(), 'of-git-test-'));
    dirs.push(d);
    return d;
  };

  it('rejects missing file, missing argument, empty file, non-final model, and empty/whitespace model', () => {
    const tmp = makeTmp();
    expect(() => readModelLine(undefined)).toThrow('--message-file is required');
    expect(() => readModelLine(path.join(tmp, 'missing.txt'))).toThrow('Message file not found');

    const cases = [
      ['empty', ''],
      ['no model line', 'Merge origin/main into task-1.00\n'],
      ['non-final model line', '[Model: Gemini Flash]\nTrailing line\n'],
      ['empty model', '[Model: ]\n'],
      ['whitespace-only model', '[Model:    ]\n'],
      ['no space after colon', '[Model:]\n'],
    ];
    for (const [label, content] of cases) {
      const f = path.join(tmp, `${label.replace(/\s+/g, '-')}.txt`);
      fs.writeFileSync(f, content);
      expect(() => readModelLine(f), label).toThrow('[Model: <name>]');
    }

    const valid = path.join(tmp, 'valid.txt');
    fs.writeFileSync(valid, 'Some text\n\n[Model: Gemini Flash]\n\n');
    expect(readModelLine(valid)).toBe('[Model: Gemini Flash]');
  });

  it('sync fails non-zero when --message-file is missing, lacks [Model: ...], or has empty model', () => {
    const tmp = makeTmp();
    const repo = path.join(tmp, 'repo');
    fs.mkdirSync(repo);
    execFileSync('git', ['init', '-b', 'main'], { cwd: repo, stdio: 'pipe' });

    const runSync = (args) =>
      spawnSync(process.execPath, [OF_GIT, 'sync', 'task-1.00-test', '--repo', repo, ...args], {
        cwd: tmp,
        encoding: 'utf8',
      });

    const noFile = runSync([]);
    expect(noFile.status).not.toBe(0);
    expect(noFile.stderr).toContain('--message-file is required');

    const badMsg = path.join(tmp, 'bad.txt');
    fs.writeFileSync(badMsg, 'No model here\n');
    const noModel = runSync(['--message-file', badMsg]);
    expect(noModel.status).not.toBe(0);
    expect(noModel.stderr).toContain('[Model: <name>]');

    const emptyModelMsg = path.join(tmp, 'empty-model.txt');
    fs.writeFileSync(emptyModelMsg, '[Model:   ]\n');
    const emptyModel = runSync(['--message-file', emptyModelMsg]);
    expect(emptyModel.status).not.toBe(0);
    expect(emptyModel.stderr).toContain('[Model: <name>]');
  });

  it(
    'sync merges origin/main into branch and includes [Model: ...] from message file',
    async () => {
    const tmp = makeTmp();
    const bare = path.join(tmp, 'origin.git');
    const repo = path.join(tmp, 'repo');
    execFileSync('git', ['init', '--bare', '-b', 'main', bare], { stdio: 'pipe' });
    execFileSync('git', ['clone', bare, repo], { stdio: 'pipe' });
    execFileSync('git', ['config', 'user.email', 't@example.com'], { cwd: repo, stdio: 'pipe' });
    execFileSync('git', ['config', 'user.name', 'Test'], { cwd: repo, stdio: 'pipe' });

    fs.writeFileSync(path.join(repo, 'README.md'), 'base\n');
    execFileSync('git', ['add', 'README.md'], { cwd: repo, stdio: 'pipe' });
    execFileSync('git', ['commit', '-m', 'init'], { cwd: repo, stdio: 'pipe' });
    execFileSync('git', ['push', '-u', 'origin', 'main'], { cwd: repo, stdio: 'pipe' });

    // Create task branch from initial main
    execFileSync('git', ['checkout', '-b', 'task-1.00-demo'], { cwd: repo, stdio: 'pipe' });
    fs.writeFileSync(path.join(repo, 'branch.txt'), 'branch\n');
    execFileSync('git', ['add', 'branch.txt'], { cwd: repo, stdio: 'pipe' });
    execFileSync('git', ['commit', '-m', 'branch work'], { cwd: repo, stdio: 'pipe' });
    execFileSync('git', ['push', '-u', 'origin', 'task-1.00-demo'], { cwd: repo, stdio: 'pipe' });

    // Advance main and push
    execFileSync('git', ['checkout', 'main'], { cwd: repo, stdio: 'pipe' });
    fs.writeFileSync(path.join(repo, 'main.txt'), 'main\n');
    execFileSync('git', ['add', 'main.txt'], { cwd: repo, stdio: 'pipe' });
    execFileSync('git', ['commit', '-m', 'advance main'], { cwd: repo, stdio: 'pipe' });
    execFileSync('git', ['push', 'origin', 'main'], { cwd: repo, stdio: 'pipe' });

    const msgFile = path.join(tmp, 'sync-msg.txt');
    fs.writeFileSync(msgFile, '[Model: Gemini Flash]\n');

    const res = spawnSync(
      process.execPath,
      [OF_GIT, 'sync', 'task-1.00-demo', '--repo', repo, '--message-file', msgFile],
      { cwd: tmp, encoding: 'utf8' }
    );
    expect(res.status, res.stderr + res.stdout).toBe(0);
    expect(res.stdout).toContain('merged origin/main');

    const commitMsg = execFileSync('git', ['log', '-1', '--format=%B', 'origin/task-1.00-demo'], {
      cwd: repo,
      encoding: 'utf8',
    });
    expect(commitMsg).toContain('Merge origin/main into task-1.00-demo');
    expect(commitMsg.trim().endsWith('[Model: Gemini Flash]')).toBe(true);
  }, 30_000);
});
