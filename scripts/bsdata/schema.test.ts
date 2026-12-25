import fs from 'node:fs';
import path from 'node:path';
import Ajv from 'ajv';
import { describe, expect, it } from 'vitest';

import { HAS_REAL_DATA, REAL_DATA_DIR } from '../../src/utils/testRealData';
import { loadSchemaCheck, MAX_SCHEMA_ERRORS, SCHEMA_FILE } from './schema';
import { fixtureUnit } from './schemaFixture';

const validateFile = new Ajv({ allErrors: false, jsonPointers: true }).compile(
  JSON.parse(fs.readFileSync(SCHEMA_FILE, 'utf8'))
);

/** The first error of a faction file (an array of units), or null when it is valid. */
const firstError = (units: unknown): string | null => {
  if (validateFile(units)) return null;
  const [error] = validateFile.errors ?? [];
  return `${error?.dataPath} ${error?.message}`;
};

const readJson = (file: string): unknown => JSON.parse(fs.readFileSync(file, 'utf8'));
const jsonFiles = (dir: string): string[] =>
  fs
    .readdirSync(dir)
    .filter((f) => f.endsWith('.json'))
    .map((f) => path.join(dir, f));

const dataDir = path.resolve(process.cwd(), 'src', 'data');

describe('the unit schema over the catalogue files', () => {
  it('accepts the public fallback data and units.json', () => {
    const files = [
      ...jsonFiles(path.join(dataDir, 'fallback', 'factions-v3')),
      path.join(dataDir, 'units.json'),
    ];
    expect(files.length).toBeGreaterThan(1);
    for (const file of files) expect(firstError(readJson(file)), file).toBeNull();
  });

  it.skipIf(!HAS_REAL_DATA)(
    'accepts every real unit',
    () => {
      const files = jsonFiles(REAL_DATA_DIR);
      expect(files.length).toBeGreaterThan(0);
      for (const file of files) expect(firstError(readJson(file)), file).toBeNull();
    },
    60_000
  );
});

type Json = Record<string, unknown>;

/** The object at a path of the fixture, e.g. "weapons.0". */
const at = (root: unknown, where: string): Json =>
  where === ''
    ? (root as Json)
    : where.split('.').reduce((node, key) => node[key] as Json, root as Json);

const GROUP = 'modelGroups.trooper';
const OPTION = `${GROUP}.availableOptions.0`;
const MODIFIER = `${OPTION}.limitModifiers.0`;
const CONDITION = `${MODIFIER}.when.any.0`;

/** definition, path, a required key, a key with a wrong type, an enum key with a bad value. */
const CASES: [string, string, string, string, [string, unknown] | null][] = [
  ['unit', '', 'weapons', 'basePoints', ['role', 'WIZARD']],
  ['modelGroup', GROUP, 'equippedWargear', 'maxQuantity', ['category', 'boss']],
  ['wargearOption', OPTION, 'description', 'groupId', null],
  ['choiceGroup', `${GROUP}.wargearGroups.0`, 'defaultOptionIds', 'max', null],
  ['limitModifier', MODIFIER, 'value', 'value', ['op', 'multiply']],
  ['condition', CONDITION, 'op', 'value', ['op', 'atleast']],
  ['pointTier', 'pointTiers.0', 'composition', 'points', null],
  ['weapon', 'weapons.0', 'damage', 'strength', ['type', 'Sniper']],
  ['ability', 'abilities.0', 'description', 'name', null],
  ['stats', `${GROUP}.stats`, 'wounds', 'toughness', null],
  ['weaponStep', `${GROUP}.weaponStep`, 'free', 'points', null],
];

describe.each(CASES)('the %s definition', (_name, where, required, typed, bad) => {
  const broken = (change: (node: Json) => void): string | null => {
    const unit = fixtureUnit();
    change(at(unit, where));
    return firstError([unit]);
  };

  it('accepts the valid fixture', () => {
    expect(firstError([fixtureUnit()])).toBeNull();
  });

  it('rejects a missing required field', () => {
    expect(broken((n) => delete n[required])).not.toBeNull();
  });

  it('rejects an unknown field', () => {
    expect(broken((n) => (n.surprise = 1))).not.toBeNull();
  });

  it('rejects a wrong type', () => {
    expect(broken((n) => (n[typed] = {}))).not.toBeNull();
  });

  it.skipIf(bad === null)('rejects a bad enum value', () => {
    const [key, value] = bad as [string, unknown];
    expect(broken((n) => (n[key] = value))).not.toBeNull();
  });
});

describe('the unit schema beyond the types', () => {
  it.each([
    ['an army-only field', '', 'selectedOptions', []],
    ['a misspelled field', GROUP, 'typeid', 'x'],
    ['a perCount on a set', MODIFIER, 'perCount', { kind: 'models' }],
    ['a dice value that is not dice', 'weapons.0', 'attacks', 'many'],
    ['positive armour penetration', 'weapons.0', 'armourPenetration', 1],
  ])('rejects %s', (_label, where, key, value) => {
    const unit = fixtureUnit();
    at(unit, where)[key] = value;
    expect(firstError([unit])).not.toBeNull();
  });
});

describe('loadSchemaCheck', () => {
  it('names the path and the unknown field', () => {
    const unit = fixtureUnit();
    at(unit, 'weapons.0').wegiht = 1;
    expect(loadSchemaCheck()(unit)).toEqual([
      "/weapons/0 should NOT have additional properties 'wegiht'",
    ]);
  });

  it('caps the errors of one unit and counts the rest', () => {
    const unit = fixtureUnit();
    for (let i = 0; i < 20; i += 1) at(unit, '')[`extra${i}`] = i;
    const errors = loadSchemaCheck()(unit);
    expect(errors).toHaveLength(MAX_SCHEMA_ERRORS + 1);
    expect(errors[MAX_SCHEMA_ERRORS]).toBe(`and ${20 - MAX_SCHEMA_ERRORS} more`);
  });

  it('checks the unit as stored: NaN is null, undefined is absent', () => {
    const unit = fixtureUnit();
    unit.modelGroups!.trooper.typeId = undefined;
    expect(loadSchemaCheck()(unit)).toEqual([]);
    unit.basePoints = NaN;
    expect(loadSchemaCheck()(unit)).toEqual(['/basePoints should be integer']);
  });

  it('throws, naming the file, when there is no schema file', () => {
    const file = path.join(dataDir, 'no-such.schema.json');
    expect(() => loadSchemaCheck(file)).toThrow(`Unit schema not found: ${file}`);
  });
});
