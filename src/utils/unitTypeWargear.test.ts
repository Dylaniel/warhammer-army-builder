import { beforeAll, describe, expect, it } from 'vitest';

import type { Unit } from '@/types/army';
import {
  applyTypeCountChange,
  applyTypeItemChange,
  applyTypeWargearChange,
  getUnitTypeView,
  getUnitTypeWarnings,
} from './unitTypeWargear';
import { calculateUnitPoints, createArmyUnit } from './unitUtils';
import { HAS_REAL_DATA, loadRealFactionSync } from './testRealData';

const find = (id: string): Unit =>
  loadRealFactionSync('space-marines').find((u) => u.id === id) as Unit;

// Real units from factions-v3, with an explicit timeout so a loaded suite cannot trip the default.
describe.runIf(HAS_REAL_DATA)('the type wrappers over an army unit', { timeout: 30_000 }, () => {
  let sternguard: Unit;
  const VET = 'sternguard-veteran';
  beforeAll(() => {
    sternguard = find('sternguard-veteran-squad');
  });

  it('return the same object when nothing changes, and a new one otherwise', () => {
    const unit = createArmyUnit(sternguard);
    expect(applyTypeItemChange(unit, VET, 'combi weapon', 'remove')).toBe(unit);
    expect(applyTypeCountChange(unit, VET, -1)).toBe(unit);
    const changed = applyTypeItemChange(unit, VET, 'combi weapon', 'add');
    expect(changed).not.toBe(unit);
    expect(unit.composition).toEqual(createArmyUnit(sternguard).composition);
    expect(unit.wargear).toBeUndefined();
  });

  it('leave `wargear` off when nothing is stored, also after the last pick goes', () => {
    const unit = createArmyUnit(sternguard);
    const picked = applyTypeItemChange(unit, VET, 'pyrecannon', 'add');
    expect(picked.wargear).toEqual({
      'sternguard-veteran-w-special-weapon': { 'weapon-option-pyrecannon': 1 },
    });
    const back = applyTypeItemChange(picked, VET, 'pyrecannon', 'remove');
    expect('wargear' in back).toBe(false);
    const moved = applyTypeItemChange(unit, VET, 'combi weapon', 'add');
    expect('wargear' in moved).toBe(false);
  });

  it('price: an item click keeps it, a header click reprices from the tiers', () => {
    const unit = createArmyUnit(sternguard);
    expect(unit.totalPoints).toBe(100);
    const item = applyTypeItemChange(unit, VET, 'combi weapon', 'add');
    expect(item.totalPoints).toBe(100);
    const header = applyTypeCountChange(item, VET, 1);
    expect(header.totalPoints).toBe(200);
    expect(header.totalPoints).toBe(calculateUnitPoints(header, header.selectedOptions));
  });

  it('leave a missingDatasheet stand-in and a unit without model groups as they are', () => {
    const stub: Unit = { ...createArmyUnit(sternguard), missingDatasheet: true };
    expect(getUnitTypeView(stub)).toEqual([]);
    expect(getUnitTypeWarnings(stub)).toEqual([]);
    expect(applyTypeItemChange(stub, VET, 'combi weapon', 'add')).toBe(stub);
    expect(applyTypeCountChange(stub, VET, 1)).toBe(stub);
    expect(applyTypeWargearChange(stub, 'sternguard-veteran-sergeant', 'x', 'select')).toBe(stub);
    const legacy: Unit = { ...sternguard, modelGroups: undefined };
    expect(getUnitTypeView(legacy)).toEqual([]);
    expect(applyTypeItemChange(legacy, VET, 'combi weapon', 'add')).toBe(legacy);
    expect(applyTypeCountChange(legacy, VET, 1)).toBe(legacy);
  });

  it('read the unit’s own normalised composition: a bare unit shows its minimum', () => {
    const bare: Unit = { ...sternguard, composition: undefined, wargear: undefined };
    expect(getUnitTypeView(bare).find((t) => t.id === VET)?.models).toBe(4);
    const next = applyTypeCountChange(bare, VET, 1);
    expect(next.composition?.['sternguard-veteran-w-bolt-rifle']).toBe(5);
  });

  it('never write into the shared datasheet', () => {
    const frozen = JSON.parse(JSON.stringify(sternguard)) as Unit;
    const deepFreeze = (value: unknown): void => {
      if (typeof value !== 'object' || value === null) return;
      Object.values(value).forEach(deepFreeze);
      Object.freeze(value);
    };
    deepFreeze(frozen);
    const unit = createArmyUnit(frozen);
    expect(() => {
      let current = applyTypeItemChange(unit, VET, 'pyrecannon', 'add');
      current = applyTypeCountChange(current, VET, 1);
      applyTypeWargearChange(
        current,
        'sternguard-veteran-sergeant',
        'melee-option-power-fist',
        'select'
      );
      getUnitTypeView(current);
      getUnitTypeWarnings(current);
    }).not.toThrow();
  });
});
