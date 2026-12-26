import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { afterEach, describe, expect, it } from 'vitest';

import { evaluateValidateOutput, removeScratch, runReproCheck } from './repro-check.mjs';

function makeFakeRepo(baseDir) {
  const repo = path.join(baseDir, 'repo');
  for (const rel of ['scripts', 'src/types', 'src/utils', 'src/data/factions-v3', 'raw-data', 'node_modules/pkg']) {
    fs.mkdirSync(path.join(repo, rel), { recursive: true });
  }
  fs.writeFileSync(path.join(repo, 'src/utils/wargearLimits.ts'), '');
  fs.writeFileSync(path.join(repo, 'src/data/unit.schema.json'), '{}');
  fs.writeFileSync(path.join(repo, 'src/data/stat-corrections.json'), '[]');
  fs.writeFileSync(path.join(repo, 'src/data/chapterOverlays.json'), '{}');
  fs.writeFileSync(path.join(repo, 'src/data/factions-v3/orks.json'), '[]');
  fs.writeFileSync(path.join(repo, 'package.json'), '{}');
  fs.writeFileSync(path.join(repo, 'tsconfig.json'), '{}');
  fs.writeFileSync(path.join(repo, 'node_modules/pkg/sentinel.txt'), 'keep-me');
  return repo;
}

describe('repro-check', () => {
  const dirs = [];
  const keptScratches = [];

  afterEach(() => {
    while (keptScratches.length > 0) {
      removeScratch(keptScratches.pop());
    }
    while (dirs.length > 0) {
      fs.rmSync(dirs.pop(), { recursive: true, force: true, maxRetries: 3, retryDelay: 50 });
    }
  });

  const makeTmp = () => {
    const d = fs.mkdtempSync(path.join(os.tmpdir(), 'repro-check-test-'));
    dirs.push(d);
    return d;
  };

  it('evaluateValidateOutput detects capped error lists (total > shown)', () => {
    const known = [{ faction: 'Orks', unit: 'Boyz', message: 'bad' }];
    const uncapped = evaluateValidateOutput(
      'SCHEMA / DATA ERRORS (1 total, first 40 shown):\n  - Orks / Boyz: bad\nTOTAL 1\n',
      known
    );
    expect(uncapped.capped).toBe(false);
    expect(uncapped.newErrs).toEqual([]);
    expect(uncapped.goneErrs).toEqual([]);

    const capped = evaluateValidateOutput(
      'SCHEMA / DATA ERRORS (45 total, first 40 shown):\n  - Orks / Boyz: bad\nTOTAL 1\n',
      known
    );
    expect(capped.capped).toBe(true);
    expect(capped.capTotal).toBe(45);
    expect(capped.capShown).toBe(40);
  });

  it('exits non-zero when validator output is capped even if shown errors match known list and val.status is 0', () => {
    const base = makeTmp();
    const repo = makeFakeRepo(base);
    const known = [{ faction: 'Orks', unit: 'Boyz', message: 'known err' }];
    const logs = [];

    const { code, tmp } = runReproCheck({
      repo,
      known,
      log: (m) => logs.push(m),
      errLog: (m) => logs.push(m),
      runNpm: (scratch, extra) => {
        if (extra.length === 0) {
          fs.mkdirSync(path.join(scratch, 'src/data/factions-v3'), { recursive: true });
          fs.writeFileSync(path.join(scratch, 'src/data/factions-v3/orks.json'), '[]');
          fs.writeFileSync(path.join(scratch, 'src/data/chapterOverlays.json'), '{}');
          return { status: 0, stdout: '', stderr: '' };
        }
        return {
          status: 0,
          stdout:
            'SCHEMA / DATA ERRORS (41 total, first 40 shown):\n  - Orks / Boyz: known err\nTOTAL 1\n',
          stderr: '',
        };
      },
    });

    expect(code).toBe(1);
    expect(logs.join('\n')).toContain('truncated its error list (41 total, first 40 shown)');
    expect(fs.existsSync(tmp)).toBe(false);
    expect(fs.readFileSync(path.join(repo, 'node_modules/pkg/sentinel.txt'), 'utf8')).toBe('keep-me');
  });

  it('exits 0 when outputs match, errors match known list, and output is not capped', () => {
    const base = makeTmp();
    const repo = makeFakeRepo(base);
    const known = [{ faction: 'Orks', unit: 'Boyz', message: 'known err' }];

    const { code, tmp } = runReproCheck({
      repo,
      known,
      log: () => {},
      errLog: () => {},
      runNpm: (scratch, extra) => {
        if (extra.length === 0) {
          fs.mkdirSync(path.join(scratch, 'src/data/factions-v3'), { recursive: true });
          fs.writeFileSync(path.join(scratch, 'src/data/factions-v3/orks.json'), '[]');
          fs.writeFileSync(path.join(scratch, 'src/data/chapterOverlays.json'), '{}');
          return { status: 0, stdout: '', stderr: '' };
        }
        return {
          status: 0,
          stdout:
            'SCHEMA / DATA ERRORS (1 total, first 40 shown):\n  - Orks / Boyz: known err\nTOTAL 1\n',
          stderr: '',
        };
      },
    });

    expect(code).toBe(0);
    expect(fs.existsSync(tmp)).toBe(false);
    expect(fs.readFileSync(path.join(repo, 'node_modules/pkg/sentinel.txt'), 'utf8')).toBe('keep-me');
  });

  it('cleans up scratch safely in finally when parser fails or throws, without touching repo node_modules', () => {
    const base = makeTmp();
    const repo = makeFakeRepo(base);

    const failed = runReproCheck({
      repo,
      known: [],
      log: () => {},
      errLog: () => {},
      runNpm: () => ({ status: 1, stdout: 'boom', stderr: '' }),
    });
    expect(failed.code).toBe(1);
    expect(fs.existsSync(failed.tmp)).toBe(false);
    expect(fs.readFileSync(path.join(repo, 'node_modules/pkg/sentinel.txt'), 'utf8')).toBe('keep-me');

    let thrownTmp = '';
    expect(() =>
      runReproCheck({
        repo,
        known: [],
        log: () => {},
        errLog: () => {},
        runNpm: (scratch) => {
          thrownTmp = scratch;
          throw new Error('spawn crashed');
        },
      })
    ).toThrow('spawn crashed');
    expect(thrownTmp).not.toBe('');
    expect(fs.existsSync(thrownTmp)).toBe(false);
    expect(fs.readFileSync(path.join(repo, 'node_modules/pkg/sentinel.txt'), 'utf8')).toBe('keep-me');
  });

  it('preserves scratch when --keep is set and removeScratch unlinks junction safely', () => {
    const base = makeTmp();
    const repo = makeFakeRepo(base);

    const kept = runReproCheck({
      repo,
      known: [],
      keep: true,
      log: () => {},
      errLog: () => {},
      runNpm: () => ({ status: 1, stdout: '', stderr: '' }),
    });
    keptScratches.push(kept.tmp);
    expect(fs.existsSync(kept.tmp)).toBe(true);
    expect(fs.lstatSync(path.join(kept.tmp, 'node_modules')).isSymbolicLink()).toBe(true);

    removeScratch(keptScratches.pop());
    expect(fs.existsSync(kept.tmp)).toBe(false);
    expect(fs.readFileSync(path.join(repo, 'node_modules/pkg/sentinel.txt'), 'utf8')).toBe('keep-me');
  });
});
