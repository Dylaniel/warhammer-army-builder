import { execFileSync } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';

import { checkPush, checkStaged, checkTracked, classify } from './check-no-game-data.mjs';

const UNIT_JSON = '[{"id":"x","pointTiers":[]}]';
const ZERO = '0'.repeat(40);
const SCRIPT = fileURLToPath(new URL('./check-no-game-data.mjs', import.meta.url));

describe('classify', () => {
  const blocked = (file: string, content = '{}'): boolean => classify(file, () => content) !== null;

  it.each([
    'src/data/factions/orks.json',
    'src/data/factions-v2/orks.json',
    'src/data/factions-v3/notes.md',
    'src/data/factions-v3',
    'src/data/factions-v4/orks.json',
    'src/data/factions-old/orks.txt',
    'src\\data\\factions-v3\\orks.json',
    'raw-data/readme.txt',
    '10th/anything.txt',
    '11th/anything.txt',
    'src/data/chapterOverlays.json',
    'src/data/stat-corrections.json',
    'somewhere/Orks.cat',
    'Warhammer 40,000.GST',
  ])('blocks %s by path', (file) => {
    expect(blocked(file)).toBe(true);
  });

  it.each(['docs/10th/notes.txt', 'src/data/detachments.ts', 'src/data/factions.ts'])(
    'allows %s',
    (file) => {
      expect(blocked(file)).toBe(false);
    }
  );

  it('decides other JSON by its keys, at any depth', () => {
    expect(blocked('a/b.json', UNIT_JSON)).toBe(true);
    expect(blocked('a\\b.json', '{"u":{"modelGroups":[]}}')).toBe(true);
    expect(blocked('src/data/fallback/factions-v3/x.json', UNIT_JSON)).toBe(true);
    expect(blocked('src/data/fallback/factions-v3/x.json', '[{"id":"x"}]')).toBe(false);
    expect(blocked('package.json', '{"name":"pointTiers"}')).toBe(false);
    expect(blocked('src/data/units.json', UNIT_JSON)).toBe(false);
    expect(blocked('src/utils/x.test.ts', UNIT_JSON)).toBe(false);
  });

  it('lets the unit schema name the data keys, at its own path only', () => {
    const schema = '{"definitions":{"unit":{"properties":{"modelGroups":{},"pointTiers":{}}}}}';
    expect(blocked('src/data/unit.schema.json', schema)).toBe(false);
    expect(blocked('src\\data\\unit.schema.json', schema)).toBe(false);
    expect(blocked('src/data/other.schema.json', schema)).toBe(true);
    expect(blocked('unit.schema.json', schema)).toBe(true);
    expect(blocked('src/data/fallback/unit.schema.json', schema)).toBe(true);
    expect(blocked('src/data/unit-copy.json', UNIT_JSON)).toBe(true);
    expect(blocked('src/data/factions-v3/unit.schema.json', schema)).toBe(true);
  });

  it('searches the text of JSON that does not parse', () => {
    expect(blocked('a.json', '// note\n{"modelGroups": [}')).toBe(true);
    expect(blocked('a.json', '// note\n{"name": }')).toBe(false);
  });
});

describe('in a git repo', () => {
  let repo = '';

  const gitIn = (cwd: string, ...args: string[]): string =>
    execFileSync('git', args, {
      cwd,
      encoding: 'utf8',
      stdio: ['ignore', 'pipe', 'pipe'],
      env: {
        ...process.env,
        GIT_CONFIG_NOSYSTEM: '1',
        GIT_CONFIG_GLOBAL: path.join(repo, 'no-global-config'),
      },
    }).trim();
  const git = (...args: string[]): string => gitIn(repo, ...args);
  const write = (file: string, content: string): void => {
    fs.mkdirSync(path.dirname(path.join(repo, file)), { recursive: true });
    fs.writeFileSync(path.join(repo, file), content);
  };
  const commit = (message: string): string => {
    git('add', '-A');
    git('commit', '-m', message);
    return git('rev-parse', 'HEAD');
  };
  const push = (local: string, remote: string): string[] =>
    checkPush(repo, `refs/heads/b ${local} refs/heads/b ${remote}\n`).map((b) => b.path);

  let base = '';

  beforeEach(() => {
    repo = fs.mkdtempSync(path.join(os.tmpdir(), 'openforge-game-data-'));
    git('init');
    git('config', 'user.name', 'OpenForge Test');
    git('config', 'user.email', 'test@example.com');
    git('config', 'commit.gpgsign', 'false');
    write('readme.txt', 'hi');
    base = commit('base');
  }, 30_000);

  afterEach(() => {
    fs.rmSync(repo, { recursive: true, force: true, maxRetries: 3, retryDelay: 50 });
  }, 30_000);

  it('checks staged content from the index, not the working tree', () => {
    write('a.json', UNIT_JSON);
    write('b.json', '{}');
    git('add', '-A');
    write('a.json', '{}');
    write('b.json', UNIT_JSON);

    expect(checkStaged(repo).map((b) => b.path)).toEqual(['a.json']);
  }, 30_000);

  it('never blocks a deletion, and checks every tracked file', () => {
    write('units/a.json', UNIT_JSON);
    commit('data');
    expect(checkTracked(repo).map((b) => b.path)).toEqual(['units/a.json']);

    git('rm', '-q', 'units/a.json');
    expect(checkStaged(repo)).toEqual([]);
    expect(checkTracked(repo)).toEqual([]);
  }, 30_000);

  it('catches data added in one commit and deleted in the next', () => {
    write('a.json', UNIT_JSON);
    commit('add');
    fs.rmSync(path.join(repo, 'a.json'));
    const tip = commit('delete');

    expect(push(tip, base)).toEqual(['a.json']);
  }, 30_000);

  it('checks a new branch and an unknown remote sha, excluding what the remote has', () => {
    write('old.cat', 'x');
    const published = commit('already on the remote');
    git('update-ref', 'refs/remotes/origin/main', published);
    write('fine.txt', 'x');
    const tip = commit('fine');

    expect(push(tip, ZERO)).toEqual([]);
    expect(push(tip, '1'.repeat(40))).toEqual([]);

    write('new.cat', 'x');
    const bad = commit('bad');
    expect(push(bad, ZERO)).toEqual(['new.cat']);
    expect(push(bad, '1'.repeat(40))).toEqual(['new.cat']);
  }, 30_000);

  it('catches data introduced by a merge commit itself', () => {
    git('checkout', '-q', '-b', 'side');
    write('side.txt', 'x');
    commit('side');
    git('checkout', '-q', '-');
    git('merge', '--no-ff', '--no-commit', 'side');
    write('merged.json', UNIT_JSON);
    const tip = commit('merge');

    expect(push(tip, base)).toEqual(['merged.json']);
  }, 30_000);

  it.each([
    ['UTF-16 LE', Buffer.from(`\uFEFF${UNIT_JSON}`, 'utf16le')],
    ['UTF-16 BE', Buffer.from(`\uFEFF${UNIT_JSON}`, 'utf16le').swap16()],
    ['UTF-8 with a BOM', Buffer.from(`\uFEFF${UNIT_JSON}`, 'utf8')],
    ['UTF-16 LE that does not parse', Buffer.from(`\uFEFF// note\n${UNIT_JSON}`, 'utf16le')],
  ])('reads the keys of %s JSON', (_name, bytes) => {
    fs.writeFileSync(path.join(repo, 'a.json'), bytes);
    git('add', '-A');

    expect(checkStaged(repo).map((b) => b.path)).toEqual(['a.json']);
  }, 30_000);

  // `commit -a` and `commit <path>` build a temporary index, named to the hook in GIT_INDEX_FILE.
  it.each(['the main checkout', 'a linked worktree'])(
    'blocks commit -a and commit by path through the hook in %s',
    (where) => {
      write('a.json', '{}');
      commit('a');
      let dir = repo;
      if (where === 'a linked worktree') {
        dir = path.join(repo, 'linked');
        git('worktree', 'add', '-q', '-b', 'linked', dir);
      }
      write('hooks/pre-commit', `#!/bin/sh\nexec node "${SCRIPT.replace(/\\/g, '/')}" --staged\n`);
      fs.chmodSync(path.join(repo, 'hooks', 'pre-commit'), 0o755);
      git('config', 'core.hooksPath', path.join(repo, 'hooks'));
      const head = gitIn(dir, 'rev-parse', 'HEAD');
      fs.writeFileSync(path.join(dir, 'a.json'), UNIT_JSON);

      expect(() => gitIn(dir, 'commit', '-a', '-m', 'data')).toThrow(/a\.json/);
      expect(() => gitIn(dir, 'commit', '-m', 'data', 'a.json')).toThrow(/a\.json/);
      expect(gitIn(dir, 'rev-parse', 'HEAD')).toBe(head);

      fs.writeFileSync(path.join(dir, 'a.json'), '[1]');
      gitIn(dir, 'commit', '-a', '-m', 'fine');
      expect(gitIn(dir, 'rev-parse', 'HEAD')).not.toBe(head);
    },
    30_000
  );

  it('ignores a deleted branch', () => {
    expect(checkPush(repo, `(delete) ${ZERO} refs/heads/b ${base}\n`)).toEqual([]);
  }, 30_000);
});
