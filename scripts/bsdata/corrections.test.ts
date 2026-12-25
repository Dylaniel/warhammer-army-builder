import * as fs from 'fs';
import * as os from 'os';
import * as path from 'path';
import { afterEach, describe, expect, it } from 'vitest';

import { MELEE_PROFILE, RANGED_PROFILE, newDiagnostics } from './common';
import type { SourceIndex, XmlNode } from './common';
import {
  CORRECTIONS_FILE_NAME,
  correctCharacteristics,
  correctStatlines,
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
  while (tempDirs.length > 0) {
    const dir = tempDirs.pop() as string;
    const link = path.join(dir, 'app', 'factions-v3');
    // Takes off the link (a junction on Windows, a symlink elsewhere), never what it points to.
    if (fs.existsSync(link)) fs.unlinkSync(link);
    fs.rmSync(dir, { recursive: true, force: true });
  }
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

  it.each<[string, string[], string[]]>([
    ['Range', ['18', '18"', 'N/A', 'Melee'], ['0', '18in', 'melee']],
    ['A', ['4', 'D6', '2D3', 'D6+1', '2D6+3', 'd3'], ['0', '5x', '5.0', '-1', 'D4', '*']],
    ['D', ['1', 'D3', 'D6+2'], ['2.5', 'D6 + 1', '*']],
    ['BS', ['3+', '3', 'N/A', 'n/a'], ['7+', '3x', '-']],
    ['WS', ['2+', '6'], ['N/A', '1+']],
    ['S', ['0', '9', '12'], ['5x', '5.0', '8+', '-1', '2D6', '*']],
    ['AP', ['0', '-1', '-6', '-'], ['1', '-1.0', '\u22121', '\u20131', '*']],
  ])('takes only the forms %s can have', (characteristic, good, bad) => {
    const load = (value: string) => parse([row(), row({ profileId: 'p-2', characteristic, bsdata: 'x', value })]);
    good.forEach((value) => expect(load(value), value).not.toThrow());
    bad.forEach((value) => expect(load(value), value).toThrow(/row 2: "value" .* is not a form/));
  });

  it('rejects text that is not JSON', () => {
    expect(() => parseCorrections('[,')).toThrow(/not valid JSON/);
  });
});

describe('loadCorrections', () => {
  /** A checkout whose `factions-v3` links to a data folder outside it, as `link:data` makes it. */
  const setup = () => {
    const dir = makeTempDir();
    const root = path.join(dir, 'app');
    const data = path.join(dir, 'data');
    const outDir = path.join(root, 'factions-v3');
    fs.mkdirSync(path.join(data, 'factions-v3'), { recursive: true });
    fs.mkdirSync(root);
    fs.symlinkSync(path.join(data, 'factions-v3'), outDir, 'junction');
    const file = path.join(root, 'linked.json');
    const original = path.join(data, CORRECTIONS_FILE_NAME);
    const write = (text: string): void => {
      fs.writeFileSync(original, text);
      fs.writeFileSync(file, text);
    };
    const load = () => loadCorrections(file, outDir, root);
    return { root, data: fs.realpathSync(data), outDir, file, original, write, load };
  };

  it('reads a copy that matches the original', () => {
    const { write, load } = setup();
    write(JSON.stringify([row()]));
    expect(load()).toEqual([row()]);
  });

  it('names the data folder to link again when the copy is missing', () => {
    const { data, original, load } = setup();
    fs.writeFileSync(original, '[]');
    expect(load).toThrow('is missing. Run `npm run link:data -- --source "' + data + '"`');
  });

  it('refuses a leftover copy when the data folder has no file', () => {
    const { file, load } = setup();
    fs.writeFileSync(file, JSON.stringify([row()]));
    expect(load).toThrow(/has no stat-corrections\.json/);
  });

  it('refuses a copy that is no longer the original', () => {
    const { file, original, load } = setup();
    fs.writeFileSync(file, '[]');
    fs.writeFileSync(original, JSON.stringify([row()]));
    expect(load).toThrow(/is not the same as[\s\S]*discards the copy/);
  });

  it('names a malformed file and says to edit the original', () => {
    const { write, original, data, load } = setup();
    write('{');
    expect(load).toThrow(/linked\.json:\nnot valid JSON/);
    expect(load).toThrow('Edit ' + path.join(data, path.basename(original)));
  });

  it('reads the file alone when factions-v3 is not there or is inside the checkout', () => {
    const root = makeTempDir();
    const file = path.join(root, 'linked.json');
    const outDir = path.join(root, 'factions-v3');
    fs.writeFileSync(file, JSON.stringify([row()]));
    expect(loadCorrections(file, outDir, root)).toEqual([row()]);
    fs.mkdirSync(outDir);
    expect(loadCorrections(file, outDir, root)).toEqual([row()]);
  });
});

describe('correctCharacteristics', () => {
  const chars = new Map([['A', '7']]);

  it('returns a corrected copy', () => {
    const result = correctCharacteristics([row()], 'p-1', 'd-1', chars, false);
    expect(result.characteristics.get('A')).toBe('9');
    expect(result.applied).toEqual([row()]);
    expect(chars.get('A')).toBe('7');
  });

  it('keeps to its profile and, when it names one, its datasheet', () => {
    expect(correctCharacteristics([row()], 'p-2', 'd-1', chars, false).applied).toEqual([]);
    const scoped = [row({ datasheetId: 'd-1' })];
    expect(correctCharacteristics(scoped, 'p-1', 'd-2', chars, false).applied).toEqual([]);
    expect(correctCharacteristics(scoped, 'p-1', 'd-1', chars, false).applied).toHaveLength(1);
  });

  it('reports another value than expected, and a characteristic the profile lacks', () => {
    const other = correctCharacteristics([row({ bsdata: '6' })], 'p-1', 'd-1', chars, false);
    expect(other.characteristics.get('A')).toBe('7');
    expect(other.problems).toEqual([expect.stringMatching(/does not have the value/)]);
    const lacking = correctCharacteristics([row({ characteristic: 'WS' })], 'p-1', 'd-1', chars, false);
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
  const shot = (id: string, characteristics: Record<string, string>): XmlNode => ({
    '@_id': id,
    '@_name': 'Glimmer Pole',
    '@_typeName': RANGED_PROFILE,
    characteristics: {
      characteristic: Object.entries(characteristics).map(([name, text]) => ({ '@_name': name, '#text': text })),
    },
  });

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
    expect(Array.from(run.applied.values())).toEqual(['Faction / d-1: Glimmer Pole (melee) - A']);
    expect(correctionProblems(run)).toEqual([]);
  });

  it('corrects every datasheet using the profile when the row names none', () => {
    const { attacks, run } = attacksOf([row()], [sheet('d-1', shared), sheet('d-2', shared)]);
    expect(attacks).toEqual([9, 9]);
    expect(run.applied.size).toBe(2);
  });

  it('corrects the melee half of a weapon with two profiles, for one datasheet only', () => {
    const run = newCorrectionRun([row({ datasheetId: 'd-1' })]);
    const [first, second] = ['d-1', 'd-2'].map((id) =>
      collectWeapons(index, sheet(id, shot('p-0', { A: '7' }), shared), newDiagnostics(), { run, unit: id }).map((w) => [
        w.id,
        w.attacks,
      ])
    );
    expect(first).toEqual([['glimmer-pole', 7], ['glimmer-pole-melee', 9]]);
    expect(second).toEqual([['glimmer-pole', 7], ['glimmer-pole-melee', 7]]);
    expect(correctionProblems(run)).toEqual([]);
  });

  it('counts both halves, and both datasheets of one unit name', () => {
    const rows = [row(), row({ profileId: 'p-0' })];
    const run = newCorrectionRun(rows);
    ['d-1', 'd-2'].forEach((id) =>
      collectWeapons(index, sheet(id, shot('p-0', { A: '7' }), shared), newDiagnostics(), { run, unit: 'Twin' })
    );
    expect(run.applied.size).toBe(4);
    expect(Array.from(new Set(run.applied.values())).sort()).toEqual([
      'Twin: Glimmer Pole (melee) - A',
      'Twin: Glimmer Pole (ranged) - A',
    ]);
  });

  it('refuses a range on a melee profile, and applies it to a ranged one', () => {
    const rows = [row({ characteristic: 'Range', bsdata: 'Melee', value: '6' })];
    const melee: XmlNode = {
      ...profile('p-1', '7'),
      characteristics: { characteristic: { '@_name': 'Range', '#text': 'Melee' } },
    };
    const { run } = attacksOf(rows, [sheet('d-1', melee)]);
    expect(run.applied.size).toBe(0);
    expect(correctionProblems(run)).toEqual([expect.stringMatching(/a melee weapon has no range/)]);

    const other = newCorrectionRun([row({ characteristic: 'Range', bsdata: '12"', value: '18"' })]);
    const [weapon] = collectWeapons(index, sheet('d-1', shot('p-1', { Range: '12"' })), newDiagnostics(), {
      run: other,
      unit: 'd-1',
    });
    expect(weapon.range).toBe(18);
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

describe('the statline rows of one datasheet', () => {
  const profile = () => ({ characteristics: { characteristic: [{ '@_name': 'W', '#text': '4' }] } });
  const row = { profileId: 'p', datasheetId: 'ds', characteristic: 'W', bsdata: '4', value: '5', source: 's' };

  it('changes the profile while the datasheet is built, and only then', () => {
    const node = profile();
    const run = newCorrectionRun([row]);
    const restore = correctStatlines(run, 'ds', new Map([['p', { node }]]));
    expect(node.characteristics.characteristic[0]['#text']).toBe('5');
    restore();
    expect(node.characteristics.characteristic[0]['#text']).toBe('4');
    expect(correctionProblems(run)).toEqual([]);
  });

  it('leaves another datasheet alone and reports a value BSData does not have', () => {
    const node = profile();
    const run = newCorrectionRun([row, { ...row, datasheetId: 'other', bsdata: '9' }]);
    correctStatlines(run, 'other', new Map([['p', { node }]]));
    expect(node.characteristics.characteristic[0]['#text']).toBe('4');
    expect(correctionProblems(run)[0]).toContain('BSData does not have the value');
  });
});
