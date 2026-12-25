import { execFileSync, spawnSync } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { afterEach, describe, expect, it } from 'vitest';

const REPO_ROOT = path.resolve(__dirname, '..');
const COMMIT_MSG_HOOK = path.join(REPO_ROOT, '.githooks', 'commit-msg');
const PRE_COMMIT_HOOK = path.join(REPO_ROOT, '.githooks', 'pre-commit');
const NO_GAME_DATA_SCRIPT = path.join(REPO_ROOT, 'scripts', 'check-no-game-data.mjs');

interface TempRepo {
  dir: string;
  git: (
    args: string[],
    env?: Record<string, string | undefined>
  ) => { status: number; stdout: string; stderr: string };
  commit: (
    msg: string,
    extraArgs?: string[],
    env?: Record<string, string | undefined>
  ) => { status: number; stdout: string; stderr: string };
}

function makeTempRepo(): TempRepo {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'openforge-githooks-'));
  fs.mkdirSync(path.join(dir, '.githooks'), { recursive: true });
  fs.mkdirSync(path.join(dir, 'scripts'), { recursive: true });
  // Ensure LF line endings so /bin/sh never trips on CRLF even if autocrlf altered anything.
  for (const [src, dst] of [
    [COMMIT_MSG_HOOK, path.join(dir, '.githooks', 'commit-msg')],
    [PRE_COMMIT_HOOK, path.join(dir, '.githooks', 'pre-commit')],
    [NO_GAME_DATA_SCRIPT, path.join(dir, 'scripts', 'check-no-game-data.mjs')],
  ]) {
    const content = fs.readFileSync(src, 'utf8').replace(/\r\n/g, '\n');
    fs.writeFileSync(dst, content, 'utf8');
  }
  fs.chmodSync(path.join(dir, '.githooks', 'commit-msg'), 0o755);
  fs.chmodSync(path.join(dir, '.githooks', 'pre-commit'), 0o755);

  const runGit = (args: string[], env?: Record<string, string | undefined>) => {
    const mergedEnv = { ...process.env, ...env };
    const r = spawnSync('git', args, { cwd: dir, env: mergedEnv, encoding: 'utf8' });
    return { status: r.status ?? 1, stdout: r.stdout ?? '', stderr: r.stderr ?? '' };
  };

  execFileSync('git', ['init', '-b', 'main'], { cwd: dir, stdio: 'pipe' });
  execFileSync('git', ['config', 'user.email', 'test@example.com'], { cwd: dir, stdio: 'pipe' });
  execFileSync('git', ['config', 'user.name', 'Test User'], { cwd: dir, stdio: 'pipe' });
  execFileSync('git', ['config', 'core.hooksPath', '.githooks'], { cwd: dir, stdio: 'pipe' });

  // Seed an initial .md commit on main so HEAD exists for branch/merge tests.
  fs.writeFileSync(path.join(dir, 'README.md'), '# init\n');
  execFileSync('git', ['add', 'README.md'], { cwd: dir, stdio: 'pipe' });
  execFileSync('git', ['commit', '-m', 'Initial docs\n\n[Model: Test Model]'], {
    cwd: dir,
    stdio: 'pipe',
  });

  const commit = (
    msg: string,
    extraArgs: string[] = [],
    env?: Record<string, string | undefined>
  ) => runGit(['commit', ...extraArgs, '-m', msg], env);

  return { dir, git: runGit, commit };
}

describe('git hooks (.githooks/commit-msg and .githooks/pre-commit)', { timeout: 30_000 }, () => {
  const dirs: string[] = [];

  afterEach(() => {
    while (dirs.length > 0) {
      const d = dirs.pop()!;
      fs.rmSync(d, { recursive: true, force: true, maxRetries: 3, retryDelay: 50 });
    }
  });

  const setup = (): TempRepo => {
    const r = makeTempRepo();
    dirs.push(r.dir);
    return r;
  };

  it('rejects commit missing [Model: ...] line', () => {
    const r = setup();
    fs.writeFileSync(path.join(r.dir, 'notes.md'), 'hello\n');
    r.git(['add', 'notes.md']);
    const res = r.commit('Update notes');
    expect(res.status).not.toBe(0);
    expect(res.stderr).toContain('[Model: <non-empty>]');
  });

  it('rejects empty [Model: ] or whitespace-only [Model:   ]', () => {
    const r = setup();
    fs.writeFileSync(path.join(r.dir, 'notes.md'), 'hello\n');
    r.git(['add', 'notes.md']);
    expect(r.commit('Update notes\n\n[Model: ]').status).not.toBe(0);
    expect(r.commit('Update notes\n\n[Model:   ]').status).not.toBe(0);
    expect(r.commit('Update notes\n\n[Model:]').status).not.toBe(0);
  });

  it('rejects non-final [Model: ...] line', () => {
    const r = setup();
    fs.writeFileSync(path.join(r.dir, 'notes.md'), 'hello\n');
    r.git(['add', 'notes.md']);
    const res = r.commit('Update notes\n\n[Model: Gemini Flash]\nSigned-off-by: Someone');
    expect(res.status).not.toBe(0);
    expect(res.stderr).toContain('[Model: <non-empty>]');
  });

  it('ignores git # comment lines after [Model: ...]', () => {
    const r = setup();
    fs.writeFileSync(path.join(r.dir, 'notes.md'), 'hello\n');
    r.git(['add', 'notes.md']);
    const msgFile = path.join(r.dir, 'msg.txt');
    fs.writeFileSync(
      msgFile,
      'Update notes\n\n[Model: Gemini Flash]\n\n# Please enter the commit message\n# Changes to be committed:\n'
    );
    const res = r.git(['commit', '-F', msgFile]);
    expect(res.status).toBe(0);
  });

  it('rejects non-merge commit subject over 72 characters and allows 72 characters', () => {
    const r = setup();
    fs.writeFileSync(path.join(r.dir, 'notes.md'), 'hello\n');
    r.git(['add', 'notes.md']);

    const tooLong = 'a'.repeat(73);
    const failRes = r.commit(`${tooLong}\n\n[Model: Gemini Flash]`);
    expect(failRes.status).not.toBe(0);
    expect(failRes.stderr).toContain('73 characters (max 72)');

    const exact72 = 'b'.repeat(72);
    const okRes = r.commit(`${exact72}\n\n[Model: Gemini Flash]`);
    expect(okRes.status).toBe(0);
  });

  it('rejects a non-merge commit subject over 72 characters even when starting with "Merge "', () => {
    const r = setup();
    fs.writeFileSync(path.join(r.dir, 'notes.md'), 'hello\n');
    r.git(['add', 'notes.md']);

    const fakeMerge = `Merge ${'a'.repeat(70)}`;
    expect(fakeMerge.length).toBeGreaterThan(72);
    const res = r.commit(`${fakeMerge}\n\n[Model: Gemini Flash]`);
    expect(res.status).not.toBe(0);
    expect(res.stderr).toContain(`${fakeMerge.length} characters (max 72)`);
  });

  it('blocks direct non-.md commits on main (.ts, .json, etc.)', () => {
    const r = setup();
    fs.writeFileSync(path.join(r.dir, 'app.ts'), 'export const x = 1;\n');
    r.git(['add', 'app.ts']);
    const res = r.commit('Add app file\n\n[Model: Gemini Flash]');
    expect(res.status).not.toBe(0);
    expect(res.stderr).toContain("Direct commits on 'main' may only touch *.md files");
    expect(res.stderr).toContain('app.ts');
  });

  it('blocks git commit -a on main when a tracked non-.md file is modified', () => {
    const r = setup();
    // Create a tracked .ts file via task branch merge or waiver first.
    r.git(['checkout', '-b', 'task-1.00-seed']);
    fs.writeFileSync(path.join(r.dir, 'tracked.ts'), 'export const a = 1;\n');
    r.git(['add', 'tracked.ts']);
    expect(r.commit('Add tracked.ts\n\n[Model: Gemini Flash]').status).toBe(0);
    r.git(['checkout', 'main']);
    expect(r.git(['merge', '--ff-only', 'task-1.00-seed']).status).toBe(0);

    fs.writeFileSync(path.join(r.dir, 'tracked.ts'), 'export const a = 2;\n');
    const res = r.commit('Modify tracked.ts directly\n\n[Model: Gemini Flash]', ['-a']);
    expect(res.status).not.toBe(0);
    expect(res.stderr).toContain('tracked.ts');
  });

  it('blocks renaming a non-.md file to .md directly on main even with diff.renames=true, but allows it on a task branch or with waiver', () => {
    const r = setup();
    r.git(['config', 'diff.renames', 'true']);
    // Seed tracked .ts files via waiver on main.
    fs.writeFileSync(path.join(r.dir, 'seed.ts'), 'export const seed = 1;\n');
    fs.writeFileSync(path.join(r.dir, 'other.ts'), 'export const other = 2;\n');
    r.git(['add', 'seed.ts', 'other.ts']);
    expect(
      r.commit('Seed ts files\n\n[Model: Gemini Flash]', [], { OPENFORGE_OWNER_WAIVER: '1' }).status
    ).toBe(0);

    // Renaming seed.ts -> seed.md directly on main must be blocked.
    expect(r.git(['mv', 'seed.ts', 'seed.md']).status).toBe(0);
    const blocked = r.commit('Rename seed.ts to seed.md\n\n[Model: Gemini Flash]');
    expect(blocked.status).not.toBe(0);
    expect(blocked.stderr).toContain("Direct commits on 'main' may only touch *.md files");
    expect(blocked.stderr).toContain('seed.ts');

    // With OPENFORGE_OWNER_WAIVER=1 on main, the rename succeeds.
    const waived = r.commit('Waived rename to md\n\n[Model: Gemini Flash]', [], {
      OPENFORGE_OWNER_WAIVER: '1',
    });
    expect(waived.status).toBe(0);
    expect(waived.stderr).toContain('OPENFORGE_OWNER_WAIVER=1');

    // On a task branch, renaming a non-.md file to .md succeeds without waiver.
    expect(r.git(['checkout', '-b', 'task-23.00-rename-md']).status).toBe(0);
    expect(r.git(['mv', 'other.ts', 'other.md']).status).toBe(0);
    const onBranch = r.commit('Rename other.ts to other.md on branch\n\n[Model: Gemini Flash]');
    expect(onBranch.status).toBe(0);
  });

  it('allows direct .md-only commits on main', () => {
    const r = setup();
    fs.writeFileSync(path.join(r.dir, 'docs.md'), '# docs\n');
    r.git(['add', 'docs.md']);
    const res = r.commit('Docs update\n\n[Model: Gemini Flash]');
    expect(res.status).toBe(0);
  });

  it('allows non-.md commits on main when OPENFORGE_OWNER_WAIVER=1 and prints a notice', () => {
    const r = setup();
    fs.writeFileSync(path.join(r.dir, 'waived.ts'), 'export const w = 1;\n');
    r.git(['add', 'waived.ts']);
    const res = r.commit('Owner waived commit\n\n[Model: Gemini Flash]', [], {
      OPENFORGE_OWNER_WAIVER: '1',
    });
    expect(res.status).toBe(0);
    expect(res.stderr).toContain('OPENFORGE_OWNER_WAIVER=1');
  });

  it('allows non-.md commits on a task branch', () => {
    const r = setup();
    r.git(['checkout', '-b', 'task-23.00-test']);
    fs.writeFileSync(path.join(r.dir, 'feature.ts'), 'export const f = 1;\n');
    r.git(['add', 'feature.ts']);
    const res = r.commit('Add feature\n\n[Model: Gemini Flash]');
    expect(res.status).toBe(0);
  });

  it('allows merge commits on main with non-.md files and >72-char Merge subject when [Model: ...] is present', () => {
    const r = setup();
    r.git(['checkout', '-b', 'task-23.00-merge-test']);
    fs.writeFileSync(path.join(r.dir, 'feature.ts'), 'export const m = 1;\n');
    r.git(['add', 'feature.ts']);
    expect(r.commit('Add feature\n\n[Model: Gemini Flash]').status).toBe(0);

    r.git(['checkout', 'main']);
    const longMergeSubject = `Merge task 23.00: ${'very long description '.repeat(4).trim()}`;
    expect(longMergeSubject.length).toBeGreaterThan(72);

    // Without [Model: ...], merge must still be rejected by commit-msg.
    const noModel = r.git(['merge', '--no-ff', 'task-23.00-merge-test', '-m', longMergeSubject]);
    expect(noModel.status).not.toBe(0);
    r.git(['merge', '--abort']);

    // With [Model: ...], merge on main with non-.md changes and >72 subject succeeds.
    const withModel = r.git([
      'merge',
      '--no-ff',
      'task-23.00-merge-test',
      '-m',
      `${longMergeSubject}\n\n[Model: Gemini Flash]`,
    ]);
    expect(withModel.status).toBe(0);
  });

  it('still runs check-no-game-data.mjs --staged in pre-commit', () => {
    const r = setup();
    r.git(['checkout', '-b', 'task-23.00-data-block']);
    fs.mkdirSync(path.join(r.dir, 'src', 'data', 'factions-v3'), { recursive: true });
    fs.writeFileSync(path.join(r.dir, 'src', 'data', 'factions-v3', 'orks.json'), '[]');
    r.git(['add', 'src/data/factions-v3/orks.json']);
    const res = r.commit('Try adding game data\n\n[Model: Gemini Flash]');
    expect(res.status).not.toBe(0);
  });
});
