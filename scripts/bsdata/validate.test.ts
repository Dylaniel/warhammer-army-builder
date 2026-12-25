import { describe, expect, it } from 'vitest';

import type { Unit } from '../../src/types/army';
import { itemKeyOf } from '../../src/utils/itemPrice';
import { loadSchemaCheck } from './schema';
import { fixtureUnit } from './schemaFixture';
import { itemKey, validateUnit } from './validate';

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
    expect(errorsOf(unit)).toEqual([WHERE + 'option gun-big-gun removes unknown ability Added rule']);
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
});
