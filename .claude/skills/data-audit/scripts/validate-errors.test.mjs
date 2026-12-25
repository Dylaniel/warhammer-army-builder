import { spawnSync } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { afterEach, describe, expect, it } from 'vitest';
import { checkKnownList, compareErrors, errorKey, loadKnownList, summaryLine } from './validate-errors.mjs';

const committed = fileURLToPath(new URL('../known-validate-errors.json', import.meta.url));

const base = {
  faction: 'Test Faction',
  unit: 'Invented Walker',
  message: 'pointTier 0 has non-positive/NaN points',
  print: 'Checked against an invented datasheet for this test.',
};
const fault = { ...base, task: '21.00', wrong: 'An invented fault, long enough to count.' };
const accepted = { ...base, unit: 'Invented Swarm', accepted: 'An invented reason, long enough to count.' };

const without = (entry, key) => Object.fromEntries(Object.entries(entry).filter(([k]) => k !== key));
const problemsOf = (...errors) => checkKnownList({ errors });

let tempDir;
afterEach(() => {
  if (tempDir) fs.rmSync(tempDir, { recursive: true, force: true });
  tempDir = undefined;
});

describe('known-validate-errors.json', () => {
  it('gives every committed entry a task or a reason, and what print shows', () => {
    const { entries, problems } = loadKnownList(committed);
    expect(problems).toEqual([]);
    expect(entries.length).toBeGreaterThan(0);
  });
});

describe('checkKnownList', () => {
  it('passes a fault, an accepted error and an empty list', () => {
    expect(problemsOf(fault, accepted)).toEqual([]);
    expect(problemsOf()).toEqual([]);
  });

  it.each([
    ['no print', without(fault, 'print'), '"print"'],
    ['a very short print', { ...accepted, print: 'seen' }, '"print"'],
    ['neither task nor accepted', without(accepted, 'accepted'), 'has neither'],
    ['both task and accepted', { ...fault, accepted: accepted.accepted }, 'has both'],
    ['an empty reason', { ...accepted, accepted: '' }, '"accepted"'],
    ['a very short reason', { ...accepted, accepted: 'known      ' + '          ' }, '"accepted"'],
    ['a reason that is not text', { ...accepted, accepted: true }, '"accepted"'],
    ['a fault that does not say what is wrong', without(fault, 'wrong'), '"wrong"'],
    ['a task id without two decimals', { ...fault, task: '21' }, '"task"'],
    ['a task id with words', { ...fault, task: 'task 21.00' }, '"task"'],
    ['a numeric task id', { ...fault, task: 21.3 }, '"task"'],
    ['no unit', without(fault, 'unit'), 'needs unit'],
    ['a key that is not allowed', { ...fault, note: 'An invented note.' }, 'unknown key "note"'],
    ['a wrong on an accepted entry', { ...accepted, wrong: 'An invented fault, long enough to count.' }, '"wrong" goes only with "task"'],
    ['a unit name with a leading space', { ...fault, unit: ' Invented Walker' }, '"unit" has spaces'],
    ['a unit name with a trailing space', { ...fault, unit: 'Invented Walker ' }, '"unit" has spaces'],
    ['a faction name with a trailing space', { ...accepted, faction: 'Test Faction ' }, '"faction" has spaces'],
    ['a message with a leading space', { ...fault, message: ' pointTier 0 has non-positive/NaN points' }, '"message" has spaces'],
  ])('rejects %s, naming the entry', (_label, entry, expected) => {
    const problems = problemsOf(entry);
    expect(problems).toHaveLength(1);
    expect(problems[0]).toContain(expected);
    expect(problems[0]).toContain(`entry 1 (${errorKey(entry)})`);
  });

  it('gives one problem for a misspelled key, not a second about task and accepted', () => {
    const typo = { ...without(fault, 'task'), tasks: '21.00' };
    const problems = problemsOf(typo);
    expect(problems).toHaveLength(1);
    expect(problems[0]).toContain('unknown key "tasks"');
  });

  it('reports each mistake in one entry separately', () => {
    const twoMistakes = { ...accepted, note: 'An invented note.', unit: 'Invented Swarm ' };
    expect(problemsOf(twoMistakes)).toHaveLength(2);
  });

  it('rejects an entry listed twice, even with a different reason', () => {
    const again = { ...base, accepted: accepted.accepted };
    expect(problemsOf(fault, again)).toEqual([`entry 2 (${errorKey(fault)}): listed twice`]);
  });

  it('rejects a list without an errors array and an entry that is not an object', () => {
    expect(checkKnownList({})).toEqual(['the list has no "errors" array']);
    expect(checkKnownList(null)).toEqual(['the list has no "errors" array']);
    expect(problemsOf('Invented Walker')).toEqual(['entry 1: not an object']);
  });
});

describe('loadKnownList', () => {
  it('reports a missing or unparseable file instead of throwing', () => {
    tempDir = fs.mkdtempSync(path.join(os.tmpdir(), 'openforge-validate-errors-'));
    const file = path.join(tempDir, 'list.json');
    expect(loadKnownList(file).problems[0]).toContain(`cannot read ${file}`);
    fs.writeFileSync(file, '{ "errors": [', 'utf8');
    expect(loadKnownList(file).problems[0]).toContain(`cannot read ${file}`);
  });
});

describe('comparing with the parser', () => {
  const unlisted = 'Test Faction / Invented Tank: pointTier 0 has non-positive/NaN points';

  it('reports nothing when every error is known', () => {
    const found = [errorKey(fault), errorKey(accepted)];
    expect(compareErrors(found, [fault, accepted])).toEqual({ newErrors: [], goneErrors: [] });
  });

  it('separates new errors from gone ones', () => {
    expect(compareErrors([errorKey(fault), unlisted], [fault, accepted])).toEqual({
      newErrors: [unlisted],
      goneErrors: [errorKey(accepted)],
    });
  });

  it('counts faults per task and accepted errors', () => {
    const second = { ...fault, unit: 'Invented Skimmer' };
    const other = { ...fault, unit: 'Invented Bastion', task: '21.30' };
    const entries = [other, fault, second, accepted];
    expect(summaryLine(entries.map(errorKey), entries)).toBe(
      'validate errors: 4 found, 4 known (2 belong to task 21.00, 1 belongs to task 21.30, 1 accepted); new 0, gone 0'
    );
    expect(summaryLine([unlisted], [accepted])).toBe(
      'validate errors: 1 found, 1 known (1 accepted); new 1, gone 1'
    );
  });
});

describe('repro-check.mjs with a bad known list', () => {
  const scriptsDir = fileURLToPath(new URL('.', import.meta.url));
  const repoRoot = fileURLToPath(new URL('../../../../', import.meta.url));
  const LIMIT_MS = 20_000;

  /** Copies the two scripts into `<temp>/scripts`, writes the list beside them when given, and runs repro-check. */
  const runWithList = (listText) => {
    tempDir = fs.mkdtempSync(path.join(os.tmpdir(), 'openforge-repro-refuse-'));
    const scripts = path.join(tempDir, 'scripts');
    fs.mkdirSync(scripts);
    for (const f of ['repro-check.mjs', 'validate-errors.mjs']) fs.copyFileSync(path.join(scriptsDir, f), path.join(scripts, f));
    if (listText !== undefined) fs.writeFileSync(path.join(tempDir, 'known-validate-errors.json'), listText, 'utf8');
    const started = Date.now();
    const run = spawnSync(process.execPath, [path.join(scripts, 'repro-check.mjs'), '--repo', repoRoot], {
      encoding: 'utf8',
      timeout: LIMIT_MS,
    });
    return { run, elapsed: Date.now() - started };
  };

  it('stops with exit 2, naming the entry, before the parser runs', () => {
    const broken = { ...accepted, print: 'seen' };
    const { run, elapsed } = runWithList(JSON.stringify({ errors: [broken] }));
    expect(run.status).toBe(2);
    expect(run.stderr).toContain('not usable');
    expect(run.stderr).toContain(`entry 1 (${errorKey(broken)}): "print" must say`);
    expect(run.stdout).not.toContain('scratch');
    expect(elapsed).toBeLessThan(LIMIT_MS);
  }, LIMIT_MS);

  it('stops with exit 2 when the list file is missing', () => {
    const { run, elapsed } = runWithList(undefined);
    expect(run.status).toBe(2);
    expect(run.stderr).toContain('cannot read');
    expect(run.stdout).not.toContain('scratch');
    expect(elapsed).toBeLessThan(LIMIT_MS);
  }, LIMIT_MS);
});
