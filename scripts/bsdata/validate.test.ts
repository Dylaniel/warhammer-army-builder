import { spawnSync } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { afterEach, describe, expect, it } from 'vitest';

import type { Unit } from '../../src/types/army';
import { itemKeyOf } from '../../src/utils/itemPrice';
import { loadSchemaCheck } from './schema';
import { fixtureUnit } from './schemaFixture';
import { isValidStats, itemKey, parseUnitsJson, validateUnit } from './validate';

const errorsOf = (unit: Unit): string[] => {
  const errors: string[] = [];
  validateUnit(unit, errors, loadSchemaCheck());
  return errors;
};
const WHERE = 'Test Faction / Test Squad: ';

describe('validateUnit', () => {
  it('passes the valid fixture', () => {
    expect(errorsOf(fixtureUnit())).toEqual([]);
  });

  it('reports schema errors with faction, unit and path', () => {
    const unit = fixtureUnit();
    Object.assign(unit.modelGroups!.trooper, { category: 'boss' });
    expect(errorsOf(unit)).toEqual([
      WHERE + 'schema /modelGroups/trooper/category should be equal to one of the allowed values',
    ]);
  });

  it('keeps the checks a schema cannot express', () => {
    const unit = fixtureUnit();
    const group = unit.modelGroups!.trooper;
    group.minQuantity = 11;
    group.id = 'other';
    unit.pointTiers = [{ composition: { nobody: 1 }, points: 0 }];
    expect(errorsOf(unit)).toEqual([
      WHERE + 'modelGroup key/id mismatch on trooper',
      WHERE + 'modelGroup other min > max',
      WHERE + 'pointTier 0 has non-positive/NaN points',
      WHERE + 'pointTier references unknown group nobody',
      WHERE + 'pointTier 0 breaks the limits of other: 0 models, 11-10 allowed',
    ]);
  });

  it.each([NaN, Infinity, -Infinity])('reports a choice group max of %s', (max) => {
    const unit = fixtureUnit();
    unit.modelGroups!.trooper.wargearGroups![0].max = max;
    expect(errorsOf(unit)).toEqual([
      WHERE + `group gun max is ${max}, not null or a finite number`,
    ]);
  });

  it('accepts a choice group with no cap', () => {
    const unit = fixtureUnit();
    unit.modelGroups!.trooper.wargearGroups![0].max = null;
    expect(errorsOf(unit)).toEqual([]);
  });

  it('reports the schema error when a unit is too broken for the other checks', () => {
    const unit = fixtureUnit();
    Object.assign(unit.pointTiers![0], { composition: null });
    const errors = errorsOf(unit);
    expect(errors[0]).toBe(WHERE + 'schema /pointTiers/0/composition should be object');
    expect(errors[1]).toContain(WHERE + 'checks stopped: ');
  });

  it('reports a pick or weapon step that names something the datasheet lacks', () => {
    const unit = fixtureUnit();
    const group = unit.modelGroups!.trooper;
    group.availableOptions[0].effect = { weaponIds: ['no-gun'], removeAbilities: ['No rule'] };
    group.weaponStep = { groupIds: ['gun', 'no-group'], free: 1, points: 5 };
    expect(errorsOf(unit)).toEqual([
      WHERE + 'option gun-big-gun names unknown weapon no-gun',
      WHERE + 'option gun-big-gun removes unknown ability No rule',
      WHERE + 'modelGroup trooper weaponStep names unknown group no-group',
    ]);
  });

  it("refuses taking away an ability that isn't the datasheet's own", () => {
    const unit = fixtureUnit();
    unit.abilities = [];
    expect(errorsOf(unit)).toEqual([
      WHERE + 'option gun-big-gun removes unknown ability Test rule',
    ]);
    unit.modelGroups!.trooper.availableOptions[0].effect = {
      abilities: [{ name: 'Added rule', description: 'Invented.' }],
      removeAbilities: ['Added rule'],
    };
    expect(errorsOf(unit)).toEqual([
      WHERE + 'option gun-big-gun removes unknown ability Added rule',
    ]);
  });

  it("keys an item as the app's price lookup does", () => {
    for (const name of ['Big gun', '  Twin-linked  Gun (x2) ', "Smith's maul", 'Ünit 9', '']) {
      expect(itemKey(name)).toBe(itemKeyOf(name));
    }
  });

  it('reports a price under anything but an item key', () => {
    const unit = fixtureUnit();
    unit.wargearPoints = { 'Big gun': 5, 'test gun': 5 };
    expect(errorsOf(unit)).toEqual([
      WHERE + 'wargearPoints key Big gun is no item key of the unit',
    ]);
  });

  it('guards null, undefined, and non-object units instead of throwing TypeError', () => {
    const schemaCheck = loadSchemaCheck();
    for (const bad of [null, undefined, 'bad', 42, []]) {
      const errors: string[] = [];
      const count = validateUnit(bad as unknown as Unit, errors, schemaCheck);
      expect(count).toBeGreaterThan(0);
      expect(errors[0]).toContain('unknown / unknown: schema / should be object');
      expect(errors).toContain('unknown / unknown: unit is not an object');
    }
  });

  it('rejects choice group min > max even when option count covers min', () => {
    const unit = fixtureUnit();
    const group = unit.modelGroups!.trooper;
    group.wargearGroups![0].min = 2;
    group.wargearGroups![0].max = 1;
    // Two options with max undefined means capSum = 2, so only min > max catches this.
    group.availableOptions.push({
      id: 'gun-other',
      name: 'Other gun',
      description: 'Other',
      groupId: 'gun',
    });
    expect(errorsOf(unit)).toContain(WHERE + 'group gun min > max');
  });

  it('does not treat a negative add limitModifier as raising an option cap', () => {
    const unit = fixtureUnit();
    const group = unit.modelGroups!.trooper;
    group.wargearGroups![0].min = 1;
    group.wargearGroups![0].max = 2;
    group.availableOptions = [
      {
        id: 'gun-big-gun',
        name: 'Big gun',
        description: 'Big gun',
        groupId: 'gun',
        max: 0,
        limitModifiers: [{ field: 'max', op: 'add', value: -1 }],
      },
    ];
    expect(errorsOf(unit)).toContain(WHERE + 'group gun min 1 exceeds option caps 0');

    // A positive add still counts as raised to the group's max.
    group.availableOptions[0].limitModifiers = [{ field: 'max', op: 'add', value: 1 }];
    expect(errorsOf(unit)).not.toContain(WHERE + 'group gun min 1 exceeds option caps 0');
  });
});

describe('isValidStats', () => {
  it('accepts valid stats and rejects zero/negative toughness/wounds or dash/zero rolls', () => {
    const valid = fixtureUnit().stats;
    expect(isValidStats(valid)).toBe(true);
    expect(
      isValidStats({ ...valid, movement: 0, objectiveControl: 0, save: 3, leadership: 6 })
    ).toBe(true);

    expect(isValidStats({ ...valid, toughness: 0 })).toBe(false);
    expect(isValidStats({ ...valid, toughness: -1 })).toBe(false);
    expect(isValidStats({ ...valid, wounds: 0 })).toBe(false);
    expect(isValidStats({ ...valid, wounds: -2 })).toBe(false);
    expect(isValidStats({ ...valid, save: '-' })).toBe(false);
    expect(isValidStats({ ...valid, save: '0+' })).toBe(false);
    expect(isValidStats({ ...valid, leadership: '-' })).toBe(false);
    expect(isValidStats({ ...valid, movement: -1 })).toBe(false);
    expect(isValidStats({ ...valid, objectiveControl: -1 })).toBe(false);
  });
});

describe('parseUnitsJson', () => {
  it('parses arrays (with optional BOM) and rejects non-array JSON clearly', () => {
    expect(parseUnitsJson('\uFEFF[]', 'empty.json')).toEqual([]);
    for (const raw of ['{}', 'null', '"str"', '123']) {
      expect(() => parseUnitsJson(raw, 'bad.json')).toThrow('Expected JSON array in bad.json');
    }
  });
});

describe('parse-bsdata --validate exit codes', () => {
  const dirs: string[] = [];

  afterEach(() => {
    while (dirs.length > 0) {
      const tmp = dirs.pop()!;
      const nm = path.join(tmp, 'node_modules');
      try {
        if (fs.lstatSync(nm).isSymbolicLink()) fs.unlinkSync(nm);
      } catch {
        // ignore ENOENT
      }
      fs.rmSync(tmp, { recursive: true, force: true, maxRetries: 3, retryDelay: 50 });
    }
  });

  function runValidateInScratch(factionJson: string) {
    const repo = path.resolve(__dirname, '../..');
    const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'parse-bsdata-val-'));
    dirs.push(tmp);
    for (const rel of [
      'scripts',
      'src/types',
      'src/data/unit.schema.json',
      'src/utils/wargearLimits.ts',
      'package.json',
      'tsconfig.json',
    ]) {
      fs.mkdirSync(path.dirname(path.join(tmp, rel)), { recursive: true });
      fs.cpSync(path.join(repo, rel), path.join(tmp, rel), { recursive: true, dereference: true });
    }
    fs.mkdirSync(path.join(tmp, 'src/data/factions-v3'), { recursive: true });
    fs.writeFileSync(path.join(tmp, 'src/data/factions-v3/test-faction.json'), factionJson);
    fs.symlinkSync(
      fs.realpathSync(path.join(repo, 'node_modules')),
      path.join(tmp, 'node_modules'),
      'junction'
    );
    return spawnSync(
      process.execPath,
      ['node_modules/tsx/dist/cli.mjs', 'scripts/parse-bsdata.ts', '--validate'],
      { cwd: tmp, encoding: 'utf8' }
    );
  }

  it('exits non-zero on schema errors, zero on non-schema errors, and non-zero on non-array JSON', () => {
    const badSchema = fixtureUnit();
    Object.assign(badSchema.modelGroups!.trooper, { category: 'boss' });
    const schemaRes = runValidateInScratch(JSON.stringify([badSchema]));
    expect(schemaRes.status).not.toBe(0);
    expect(schemaRes.stdout).toContain('SCHEMA / DATA ERRORS');
    expect(schemaRes.stdout).toContain('schema /modelGroups/trooper/category');

    const nonSchema = fixtureUnit();
    nonSchema.pointTiers = [{ composition: { trooper: 1 }, points: 0 }];
    const nonSchemaRes = runValidateInScratch(JSON.stringify([nonSchema]));
    expect(nonSchemaRes.status).toBe(0);
    expect(nonSchemaRes.stdout).toContain('pointTier 0 has non-positive/NaN points');

    const nonArrayRes = runValidateInScratch('{}');
    expect(nonArrayRes.status).not.toBe(0);
    expect(nonArrayRes.stderr).toContain('Expected JSON array');

    const nullUnitRes = runValidateInScratch('[null]');
    expect(nullUnitRes.status).not.toBe(0);
    expect(nullUnitRes.stdout).toContain('unit is not an object');
    expect(nullUnitRes.stderr).not.toContain('TypeError');
  }, 60_000);
});

describe("validateUnit: tiers and the unit's own limits (task 21.00)", () => {
  /** The fixture's squad at `models`, its maximum raised to them from 10 models up. */
  const at = (models: number, raisedTo: number) => {
    const unit = fixtureUnit();
    const group = unit.modelGroups!.trooper;
    group.minQuantity = 1;
    group.maxQuantity = 10;
    group.limitModifiers = [
      {
        field: 'max',
        op: 'set',
        value: raisedTo,
        when: { count: { kind: 'models' }, op: 'atLeast', value: 10 },
      },
    ];
    unit.pointTiers = [{ composition: { trooper: models }, points: 10 }];
    return errorsOf(unit).filter((e) => e.includes('breaks the limits'));
  };

  it('accepts a count the raised maximum allows', () => {
    expect(at(12, 12)).toEqual([]);
  });

  it('refuses a count over the effective maximum', () => {
    expect(at(12, 11)).toEqual([
      expect.stringContaining('pointTier 0 breaks the limits of trooper: 12 models, 1-11 allowed'),
    ]);
  });
});
