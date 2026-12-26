import * as fs from 'fs';
import * as os from 'os';
import * as path from 'path';
import { afterEach, describe, expect, it } from 'vitest';

import { MELEE_PROFILE, RANGED_PROFILE, newDiagnostics } from './common';
import type { SourceIndex, XmlNode } from './common';
import {
  CORRECTIONS_FILE_NAME,
  correctCharacteristics,
  correctProfiles,
  correctionProblems,
  loadCorrections,
  newCorrectionRun,
  parseCorrections,
} from './corrections';
import type { Correction } from './corrections';
import type { Unit } from '../../src/types/army';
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
    ['"ability" beside a BSData value', [row({ ability: 'X' })], /"ability" belongs to a row/],
    ['a null row without "ability"', [row({ bsdata: null, characteristic: 'Description', value: 'T.' })], /"ability" is missing/],
    ['a null row for a number', [row({ bsdata: null, ability: 'X' })], /must be "Description"/],
    ['two rows for one number', [row(), row({ datasheetId: 'd-1' })], /row 2: corrects the same value/],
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
      expect.stringMatching(/p-9, A: changes nothing kept/),
      expect.stringMatching(/datasheet d-9, A: changes nothing kept/),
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

const indexOf = (entries: Record<string, XmlNode>): SourceIndex => ({
  byId: new Map(Object.entries(entries).map(([id, node]) => [id, { node, file: 'made-up.cat' }])),
  catalogues: new Map(),
  ptsTypeId: 'pts',
});

describe('the statline rows of one datasheet', () => {
  const profile = () => ({ characteristics: { characteristic: [{ '@_name': 'W', '#text': '4' }] } });
  const row = { profileId: 'p', datasheetId: 'ds', characteristic: 'W', bsdata: '4', value: '5', source: 's' };

  it('changes the profile while the datasheet is built, and only then', () => {
    const node = profile();
    const run = newCorrectionRun([row]);
    const { restore } = correctProfiles(run, 'ds', indexOf({ p: node }));
    expect(node.characteristics.characteristic[0]['#text']).toBe('5');
    restore();
    expect(node.characteristics.characteristic[0]['#text']).toBe('4');
    expect(correctionProblems(run)).toEqual([]);
  });

  it('leaves another datasheet alone and reports a value BSData does not have', () => {
    const node = profile();
    const run = newCorrectionRun([row, { ...row, datasheetId: 'other', bsdata: '9' }]);
    correctProfiles(run, 'other', indexOf({ p: node }));
    expect(node.characteristics.characteristic[0]['#text']).toBe('4');
    expect(correctionProblems(run)[0]).toContain('BSData does not have the value');
  });
});

describe('the ability rows of one datasheet', () => {
  const ability = (name: string, text: string) => ({
    '@_name': name,
    '@_typeName': 'Abilities',
    characteristics: { characteristic: [{ '@_name': 'Description', '#text': text }] },
  });
  const textRow = row({ profileId: 'a', characteristic: 'Description', bsdata: 'Old words.', value: 'New words.' });
  const nameRow = row({ profileId: 'a', characteristic: 'name', bsdata: 'Old Name', value: 'New Name' });
  const nullRow = row({
    profileId: 'e',
    characteristic: 'Description',
    bsdata: null,
    value: 'Added words.',
    ability: 'Added Ability',
  });
  /** What building a datasheet does with a profile: reads its name and its text. */
  const reading = (node: ReturnType<typeof ability>): string =>
    node['@_name'] + ' ' + node.characteristics.characteristic[0]['#text'];
  const unitShowing = (abilities: { name: string; description: string }[]): Unit =>
    ({ id: 'u', name: 'Unit', faction: 'made-up', abilities }) as unknown as Unit;

  /** The entry's ability profiles, as the parser would read them. */
  const read = (entry: XmlNode): { name: string; description: string }[] => {
    const profiles = (entry.profiles as { profile: ReturnType<typeof ability>[] } | undefined)?.profile ?? [];
    return profiles.map((p) => ({ name: p['@_name'], description: p.characteristics.characteristic[0]['#text'] }));
  };

  it('corrects a text and a name while the datasheet is built, and counts them when the unit shows them', () => {
    const node = ability('Old Name', 'Old words.');
    const run = newCorrectionRun([textRow, nameRow]);
    const corrected = correctProfiles(run, 'd', indexOf({ a: node }));
    expect(node['@_name']).toBe('New Name');
    expect(node.characteristics.characteristic[0]['#text']).toBe('New words.');
    reading(node);
    corrected.settle(unitShowing([{ name: 'New Name', description: 'New words.' }]));
    corrected.restore();
    expect(node['@_name']).toBe('Old Name');
    expect(node.characteristics.characteristic[0]['#text']).toBe('Old words.');
    expect(correctionProblems(run)).toEqual([]);
    expect(run.applied.size).toBe(2);
  });

  it('counts a row for a pick ability, and fails one the unit does not show', () => {
    const run = newCorrectionRun([textRow]);
    const picked = {
      ...unitShowing([]),
      modelGroups: { g: { availableOptions: [{ effect: { abilities: [{ name: 'A', description: 'New words.' }] } }] } },
    } as unknown as Unit;
    const node = ability('A', 'Old words.');
    const corrected = correctProfiles(run, 'd', indexOf({ a: node }));
    reading(node);
    corrected.settle(picked);
    corrected.restore();
    expect(correctionProblems(run)).toEqual([]);

    const unseen = newCorrectionRun([textRow]);
    const read = ability('A', 'Old words.');
    const other = correctProfiles(unseen, 'd', indexOf({ a: read }));
    reading(read);
    other.settle(unitShowing([{ name: 'A', description: 'Something else.' }]));
    other.restore();
    expect(correctionProblems(unseen)).toEqual([expect.stringMatching(/changes nothing kept/)]);
  });

  it('does not count a unit that shows the words without reading the profile', () => {
    const run = newCorrectionRun([textRow]);
    const corrected = correctProfiles(run, 'd', indexOf({ a: ability('A', 'Old words.') }));
    corrected.settle(unitShowing([{ name: 'A', description: 'New words.' }]));
    corrected.restore();
    expect(correctionProblems(run)).toEqual([expect.stringMatching(/changes nothing kept/)]);
  });

  it('fails a row whose BSData text is not the one it expects', () => {
    const node = ability('A', 'Newer words.');
    const run = newCorrectionRun([textRow]);
    correctProfiles(run, 'd', indexOf({ a: node })).restore();
    expect(node.characteristics.characteristic[0]['#text']).toBe('Newer words.');
    expect(correctionProblems(run)).toEqual([expect.stringMatching(/does not have the value/)]);
  });

  it('corrects a text a modifier of the profile gives, leaving the profile\'s own', () => {
    const modifier = { '@_type': 'set', '@_field': 'text-id', '@_value': 'Given words.' };
    const node = {
      ...ability('A', 'Own words.'),
      modifierGroups: { modifierGroup: [{ modifiers: { modifier: [modifier] } }] },
    };
    Object.assign(node.characteristics.characteristic[0], { '@_typeId': 'text-id' });
    const given = { ...textRow, bsdata: 'Given words.', value: 'Right words.' };
    const own = { ...textRow, bsdata: 'Own words.' };
    expect(parseCorrections(JSON.stringify([given, own]))).toHaveLength(2);
    const run = newCorrectionRun([given]);
    const corrected = correctProfiles(run, 'd', indexOf({ a: node }));
    expect(modifier['@_value']).toBe('Right words.');
    expect(node.characteristics.characteristic[0]['#text']).toBe('Own words.');
    corrected.restore();
    expect(modifier['@_value']).toBe('Given words.');
  });

  it('adds the text of a null row to its entry, and takes it out again', () => {
    const entry: XmlNode = { '@_id': 'e' };
    const run = newCorrectionRun([nullRow]);
    const corrected = correctProfiles(run, 'd', indexOf({ e: entry }));
    expect(read(entry)).toEqual([{ name: 'Added Ability', description: 'Added words.' }]);
    corrected.settle(unitShowing(read(entry)));
    corrected.restore();
    expect(entry).toEqual({ '@_id': 'e' });
    expect(correctionProblems(run)).toEqual([]);
  });

  it.each<[string, (held: XmlNode) => Record<string, XmlNode>]>([
    ['of its own', (held) => ({ e: { profiles: { profile: [held] } } })],
    ['by a link', (held) => ({ e: { infoLinks: { infoLink: [{ '@_targetId': 't' }] } }, t: held })],
    ['in a group', (held) => ({ e: { infoGroups: { infoGroup: [{ profiles: { profile: [held] } }] } } })],
  ])('fails a null row whose ability the entry holds %s', (_, entries) => {
    const run = newCorrectionRun([nullRow]);
    correctProfiles(run, 'd', indexOf(entries(ability('Added Ability', 'Words.')))).restore();
    expect(correctionProblems(run)).toEqual([expect.stringMatching(/has this ability after all/)]);
  });
});

describe('the name and keyword rows of a weapon', () => {
  const sheet = {
    '@_id': 'd-1',
    profiles: {
      profile: [
        {
          '@_id': 'w',
          '@_name': 'Old Blade',
          '@_typeName': MELEE_PROFILE,
          characteristics: {
            characteristic: [
              { '@_name': 'A', '#text': '2' },
              { '@_name': 'Keywords', '#text': 'Lethal Hits' },
            ],
          },
        },
      ],
    },
  };

  it('correct the name and the keywords', () => {
    const run = newCorrectionRun([
      row({ profileId: 'w', characteristic: 'name', bsdata: 'Old Blade', value: 'New Blade' }),
      row({ profileId: 'w', characteristic: 'Keywords', bsdata: 'Lethal Hits', value: 'Precision, Twin-linked' }),
    ]);
    const weapons = collectWeapons(indexOf({}), sheet, newDiagnostics(), { run, unit: 'u' });
    expect(weapons).toEqual([
      expect.objectContaining({ id: 'new-blade', name: 'New Blade', abilities: ['Precision', 'Twin-linked'] }),
    ]);
    expect(correctionProblems(run)).toEqual([]);
  });

  it('take every keyword away with "-"', () => {
    const run = newCorrectionRun([row({ profileId: 'w', characteristic: 'Keywords', bsdata: 'Lethal Hits', value: '-' })]);
    const weapons = collectWeapons(indexOf({}), sheet, newDiagnostics(), { run, unit: 'u' });
    expect(weapons[0].abilities).toEqual([]);
  });
});

describe('constraint rows', () => {
  const bound = (value = '7'): XmlNode => ({
    '@_id': 'c-1',
    '@_type': 'min',
    '@_field': 'selections',
    '@_value': value,
  });
  const fileRow = { constraintId: 'c-1', bsdata: '7', value: '2', source: 'invented' };
  const parsed = () => parseCorrections(JSON.stringify([fileRow]));
  const unit = { id: 'u', faction: 'Made-up', name: 'Squad', abilities: [] } as unknown as Unit;

  it('is read as a row of the constraint', () => {
    expect(parsed()).toEqual([
      { profileId: 'c-1', characteristic: 'selections', constraint: true, bsdata: '7', value: '2', source: 'invented' },
    ]);
  });

  it.each([
    [{ profileId: 'p-1' }, '"profileId" does not belong'],
    [{ characteristic: 'A' }, '"characteristic" does not belong'],
    [{ ability: 'x' }, '"ability" does not belong'],
    [{ value: '-1' }, 'is not a form'],
    [{ value: '1.5' }, 'is not a form'],
    [{ value: '7' }, 'is the same as "bsdata"'],
    [{ bsdata: null }, '"bsdata" is missing or empty'],
  ])('refuses %j', (change, message) => {
    expect(() => parseCorrections(JSON.stringify([{ ...fileRow, ...change }]))).toThrow(message);
  });

  it('gives the new number while a datasheet reads it, and reports it', () => {
    const node = bound();
    const run = newCorrectionRun(parsed());
    const corrected = correctProfiles(run, 'd', indexOf({ 'c-1': node }));
    expect(node['@_value']).toBe('2');
    corrected.settle(unit);
    corrected.restore();
    expect(node['@_value']).toBe('7');
    expect(correctionProblems(run)).toEqual([]);
    expect(Array.from(run.applied.values())).toEqual(['Made-up / Squad: constraint c-1 - min']);
  });

  it.each([
    ['no datasheet reads it', bound(), 'changes nothing kept'],
    ['BSData has another number', bound('8'), 'BSData does not have the value'],
    ['the id is no selections constraint', { ...bound(), '@_field': 'points' }, 'not a selections constraint'],
  ])('fails where %s', (_, node, message) => {
    const run = newCorrectionRun(parsed());
    const corrected = correctProfiles(run, 'd', indexOf({ 'c-1': node as XmlNode }));
    corrected.settle(unit);
    corrected.restore();
    expect(correctionProblems(run)).toEqual([expect.stringContaining(message)]);
  });

  it('fails on an id nothing has', () => {
    const run = newCorrectionRun(parsed());
    correctProfiles(run, 'd', indexOf({})).settle(unit);
    expect(correctionProblems(run)).toEqual([expect.stringContaining('constraint c-1')]);
  });
});
