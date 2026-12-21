import { describe, expect, it } from 'vitest';

import type { Unit } from '../../src/types/army';
import { loadSchemaCheck } from './schema';
import { fixtureUnit } from './schemaFixture';
import { validateUnit } from './validate';

const errorsOf = (unit: Unit): string[] => {
  const errors: string[] = [];
  validateUnit(unit, errors, undefined, loadSchemaCheck());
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

  it('reports the schema error when a unit is too broken for the other checks', () => {
    const unit = fixtureUnit();
    Object.assign(unit.pointTiers![0], { composition: null });
    const errors = errorsOf(unit);
    expect(errors[0]).toBe(WHERE + 'schema /pointTiers/0/composition should be object');
    expect(errors[1]).toContain(WHERE + 'checks stopped: ');
  });

  it('runs the other checks without a schema', () => {
    const unit = fixtureUnit();
    delete unit.pointTiers;
    const errors: string[] = [];
    validateUnit(unit, errors);
    expect(errors).toEqual([WHERE + 'no pointTiers']);
  });
});
