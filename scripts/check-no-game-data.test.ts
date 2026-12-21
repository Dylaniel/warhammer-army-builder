import { execFileSync } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';

import { checkPush, checkStaged, checkTracked, classify } from './check-no-game-data.mjs';

const UNIT_JSON = '[{"id":"x","pointTiers":[]}]';
const ZERO = '0'.repeat(40);

describe('classify', () => {
  const blocked = (file: string, content = '{}'): boolean => classify(file, () => content) !== null;

  it.each([
    'src/data/factions/orks.json',
    'src/data/factions-v2/orks.json',
    'src/data/factions-v3/notes.md',
    'src/data/factions-v3',
    'src\\data\\factions-v3\\orks.json',
    'raw-data/readme.txt',
    '10th/anything.txt',
    '11th/anything.txt',
    'src/data/chapterOverlays.json',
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

  it('searches the text of JSON that does not parse', () => {
    expect(blocked('a.json', '// note\n{"modelGroups": [}')).toBe(true);
    expect(blocked('a.json', '// note\n{"name": }')).toBe(false);
  });
});

describe('in a git repo', () => {
  let repo = '';

  const git = (...args: string[]): string =>
    execFileSync('git', args, {
      cwd: repo,
      encoding: 'utf8',
      stdio: ['ignore', 'pipe', 'pipe'],
      env: { ...process.env, GIT_CONFIG_NOSYSTEM: '1', GIT_CONFIG_GLOBAL: path.join(repo, 'no-global-config') },
    }).trim();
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
  });

  afterEach(() => {
    fs.rmSync(repo, { recursive: true, force: true, maxRetries: 3, retryDelay: 50 });
  });

  it('checks staged content from the index, not the working tree', () => {
    write('a.json', UNIT_JSON);
    write('b.json', '{}');
    git('add', '-A');
    write('a.json', '{}');
    write('b.json', UNIT_JSON);

    expect(checkStaged(repo).map((b) => b.path)).toEqual(['a.json']);
  });

  it('never blocks a deletion, and checks every tracked file', () => {
    write('units/a.json', UNIT_JSON);
    commit('data');
    expect(checkTracked(repo).map((b) => b.path)).toEqual(['units/a.json']);

    git('rm', '-q', 'units/a.json');
    expect(checkStaged(repo)).toEqual([]);
    expect(checkTracked(repo)).toEqual([]);
  });

  it('catches data added in one commit and deleted in the next', () => {
    write('a.json', UNIT_JSON);
    commit('add');
    fs.rmSync(path.join(repo, 'a.json'));
    const tip = commit('delete');

    expect(push(tip, base)).toEqual(['a.json']);
  });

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
  });

  it('catches data introduced by a merge commit itself', () => {
    git('checkout', '-q', '-b', 'side');
    write('side.txt', 'x');
    commit('side');
    git('checkout', '-q', '-');
    git('merge', '--no-ff', '--no-commit', 'side');
    write('merged.json', UNIT_JSON);
    const tip = commit('merge');

    expect(push(tip, base)).toEqual(['merged.json']);
  });

  it('ignores a deleted branch', () => {
    expect(checkPush(repo, `(delete) ${ZERO} refs/heads/b ${base}\n`)).toEqual([]);
  });
});
