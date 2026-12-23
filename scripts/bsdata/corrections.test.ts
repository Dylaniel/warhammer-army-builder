import * as fs from 'fs';
import * as os from 'os';
import * as path from 'path';
import { afterEach, describe, expect, it } from 'vitest';

import { MELEE_PROFILE, newDiagnostics } from './common';
import type { SourceIndex, XmlNode } from './common';
import {
  CORRECTIONS_FILE_NAME,
  correctCharacteristics,
  correctionProblems,
  loadCorrections,
  newCorrectionRun,
  parseCorrections,
} from './corrections';
import type { Correction } from './corrections';
import { collectWeapons } from './weapons';

/* Invented ids, names and numbers. */

const row = (extra: Partial<Correction> = {}): Correction => ({
  profileId: 'p-1',
  characteristic: 'A',
  bsdata: '7',
  value: '9',
  source: 'invented',
  ...extra,
});

const tempDirs: string[] = [];
const makeTempDir = (): string => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'openforge-corrections-'));
  tempDirs.push(dir);
  return dir;
};
afterEach(() => {
  while (tempDirs.length > 0) fs.rmSync(tempDirs.pop() as string, { recursive: true, force: true });
});

describe('parseCorrections', () => {
  const parse = (value: unknown) => () => parseCorrections(JSON.stringify(value));

  it('reads rows with and without a datasheet id, and numbers as text', () => {
    const rows = parse([
      { ...row(), bsdata: 7, value: 9 },
      row({ profileId: 'p-2', datasheetId: 'd-1' }),
    ])();
    expect(rows).toEqual([row(), row({ profileId: 'p-2', datasheetId: 'd-1' })]);
  });

  it.each<[string, unknown, RegExp]>([
    ['not an array', { rows: [] }, /array of rows/],
    ['a row that is no object', ['x'], /row 1: not an object/],
    ['a missing field', [{ ...row(), source: undefined }], /"source" is missing/],
    ['an empty datasheet id', [{ ...row(), datasheetId: '' }], /"datasheetId" is missing or empty/],
    ['a misspelt key', [{ ...row(), datasheetID: 'd-1' }], /unknown key "datasheetID"/],
    ['an unknown characteristic', [row({ characteristic: 'Q' })], /unknown characteristic "Q"/],
    ['a value that changes nothing', [row({ value: '7' })], /same as "bsdata"/],
    ['two rows for one number', [row(), row({ datasheetId: 'd-1' })], /row 2: corrects the same number/],
  ])('rejects %s', (_name, value, message) => {
    expect(parse(value)).toThrow(message);
  });

  it('rejects text that is not JSON', () => {
    expect(() => parseCorrections('[,')).toThrow(/not valid JSON/);
  });
});

describe('loadCorrections', () => {
  const setup = () => {
    const dir = makeTempDir();
    const outDir = path.join(dir, 'data', 'factions-v3');
    fs.mkdirSync(outDir, { recursive: true });
    return { file: path.join(dir, 'linked.json'), outDir, original: path.join(dir, 'data', CORRECTIONS_FILE_NAME) };
  };

  it('says to link the data again when the file is missing', () => {
    const { file, outDir } = setup();
    expect(() => loadCorrections(file, outDir)).toThrow(/is missing\. Run `npm run link:data` again/);
  });

  it('names the file when it is malformed', () => {
    const { file, outDir } = setup();
    fs.writeFileSync(file, '{');
    expect(() => loadCorrections(file, outDir)).toThrow(/linked\.json:\nnot valid JSON/);
  });

  it('refuses a copy that is no longer the file beside the faction files', () => {
    const { file, outDir, original } = setup();
    fs.writeFileSync(file, '[]');
    fs.writeFileSync(original, JSON.stringify([row()]));
    expect(() => loadCorrections(file, outDir)).toThrow(/is not the same as/);
  });

  it('reads a file that matches the original, or has none beside it', () => {
    const { file, outDir, original } = setup();
    fs.writeFileSync(file, JSON.stringify([row()]));
    expect(loadCorrections(file, outDir)).toEqual([row()]);
    fs.writeFileSync(original, JSON.stringify([row()]));
    expect(loadCorrections(file, outDir)).toEqual([row()]);
  });
});

describe('correctCharacteristics', () => {
  const chars = new Map([['A', '7']]);

  it('returns a corrected copy', () => {
    const result = correctCharacteristics([row()], 'p-1', 'd-1', chars);
    expect(result.characteristics.get('A')).toBe('9');
    expect(result.applied).toEqual([row()]);
    expect(chars.get('A')).toBe('7');
  });

  it('keeps to its profile and, when it names one, its datasheet', () => {
    expect(correctCharacteristics([row()], 'p-2', 'd-1', chars).applied).toEqual([]);
    const scoped = [row({ datasheetId: 'd-1' })];
    expect(correctCharacteristics(scoped, 'p-1', 'd-2', chars).applied).toEqual([]);
    expect(correctCharacteristics(scoped, 'p-1', 'd-1', chars).applied).toHaveLength(1);
  });

  it('reports another value than expected, and a characteristic the profile lacks', () => {
    const other = correctCharacteristics([row({ bsdata: '6' })], 'p-1', 'd-1', chars);
    expect(other.characteristics.get('A')).toBe('7');
    expect(other.problems).toEqual([expect.stringMatching(/does not have the value/)]);
    const lacking = correctCharacteristics([row({ characteristic: 'WS' })], 'p-1', 'd-1', chars);
    expect(lacking.problems).toEqual([expect.stringMatching(/no such characteristic/)]);
  });
});

describe('corrections in collectWeapons', () => {
  const index: SourceIndex = { byId: new Map(), catalogues: new Map(), ptsTypeId: '' };
  const profile = (id: string, attacks: string): XmlNode => ({
    '@_id': id,
    '@_name': 'Glimmer Pole',
    '@_typeName': MELEE_PROFILE,
    characteristics: { characteristic: { '@_name': 'A', '#text': attacks } },
  });
  const sheet = (id: string, ...profiles: XmlNode[]): XmlNode => ({
    '@_id': id,
    profiles: { profile: profiles },
  });
  const shared = profile('p-1', '7');

  const attacksOf = (rows: Correction[], sheets: XmlNode[]) => {
    const run = newCorrectionRun(rows);
    const attacks = sheets.map(
      (s) => collectWeapons(index, s, newDiagnostics(), { run, unit: 'Faction / ' + String(s['@_id']) })[0].attacks
    );
    return { attacks, run };
  };

  it('corrects a shared profile for one datasheet only, and lists it', () => {
    const { attacks, run } = attacksOf([row({ datasheetId: 'd-1' })], [sheet('d-1', shared), sheet('d-2', shared)]);
    expect(attacks).toEqual([9, 7]);
    expect(Array.from(run.applied)).toEqual(['Faction / d-1: Glimmer Pole - A']);
    expect(correctionProblems(run)).toEqual([]);
  });

  it('corrects every datasheet using the profile when the row names none', () => {
    const { attacks, run } = attacksOf([row()], [sheet('d-1', shared), sheet('d-2', shared)]);
    expect(attacks).toEqual([9, 9]);
    expect(run.applied.size).toBe(2);
  });

  it('reports a row that matches no profile, or no datasheet', () => {
    const rows = [row({ profileId: 'p-9' }), row({ datasheetId: 'd-9' })];
    const { run } = attacksOf(rows, [sheet('d-1', shared)]);
    expect(correctionProblems(run)).toEqual([
      expect.stringMatching(/p-9, A: matches no weapon profile/),
      expect.stringMatching(/datasheet d-9, A: matches no weapon profile/),
    ]);
  });

  it('reports an unexpected value once, not also as unmatched', () => {
    const { attacks, run } = attacksOf([row({ bsdata: '6' })], [sheet('d-1', shared), sheet('d-2', shared)]);
    expect(attacks).toEqual([7, 7]);
    expect(correctionProblems(run)).toEqual([expect.stringMatching(/does not have the value/)]);
  });

  it('does not count a profile the weapon list drops as a second of its kind', () => {
    const { run } = attacksOf([row({ profileId: 'p-2' })], [sheet('d-1', shared, profile('p-2', '7'))]);
    expect(run.applied.size).toBe(0);
    expect(correctionProblems(run)).toHaveLength(1);
  });
});
