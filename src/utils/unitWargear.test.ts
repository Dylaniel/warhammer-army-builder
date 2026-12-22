import { beforeAll, describe, expect, it } from 'vitest';

import type { Unit } from '@/types/army';
import { applyWargearChange, getUnitWargearView } from './unitWargear';
import { createArmyUnit, getModelGroupCounterState } from './unitUtils';
import { CHIEF, paidUnit, WALKER } from './testPaidUnit';
import { HAS_REAL_DATA, loadRealFactionSync } from './testRealData';

const find = (list: unknown, id: string): Unit => (list as Unit[]).find((u) => u.id === id) as Unit;

let spaceMarines: Unit[] = [];
let sternguard: Unit;
let sisters: Unit;
const SERGEANT = 'sternguard-veteran-sergeant';
const HEAVY = 'battle-sister-w-special-or-heavy-weapon';

beforeAll(() => {
  if (!HAS_REAL_DATA) return;
  spaceMarines = loadRealFactionSync('space-marines');
  sternguard = find(spaceMarines, 'sternguard-veteran-squad');
  sisters = find(loadRealFactionSync('adepta-sororitas'), 'battle-sisters-squad');
});

describe.runIf(HAS_REAL_DATA)('applyWargearChange', () => {
  it('stores a pick on a new unit object and leaves the original alone', () => {
    const unit = createArmyUnit(sternguard);
    const picked = applyWargearChange(unit, SERGEANT, 'weapon-option-combi-weapon', 'select');
    expect(picked).not.toBe(unit);
    expect(picked.wargear).toEqual({ [SERGEANT]: { 'weapon-option-combi-weapon': 1 } });
    expect(unit.wargear).toBeUndefined();
    expect(picked.totalPoints).toBe(unit.totalPoints);
  });

  it('leaves `wargear` off the unit when the last pick is removed', () => {
    const unit = createArmyUnit(sternguard);
    const picked = applyWargearChange(unit, SERGEANT, 'weapon-option-combi-weapon', 'select');
    const back = applyWargearChange(picked, SERGEANT, 'weapon-option-combi-weapon', 'remove');
    expect('wargear' in back).toBe(false);
  });

  it('returns the same unit when the change is not possible', () => {
    const unit = createArmyUnit(sternguard);
    expect(applyWargearChange(unit, SERGEANT, 'nope', 'add')).toBe(unit);
    expect(applyWargearChange(unit, 'no-group', 'x', 'add')).toBe(unit);
    expect(applyWargearChange(unit, SERGEANT, 'weapon-option-combi-weapon', 'remove')).toBe(unit);
    const stub: Unit = { ...unit, missingDatasheet: true };
    expect(applyWargearChange(stub, SERGEANT, 'weapon-option-combi-weapon', 'select')).toBe(stub);
  });

  it('works from the unit’s own composition: a Battle Sisters unit seeded at its minimum has no heavy sister', () => {
    const unit = createArmyUnit(sisters);
    expect(applyWargearChange(unit, HEAVY, 'weapon-meltagun', 'select')).toBe(unit);
    const withOne: Unit = {
      ...unit,
      composition: { ...unit.composition, 'battle-sister': 8, [HEAVY]: 1 },
    };
    expect(applyWargearChange(withOne, HEAVY, 'weapon-meltagun', 'select').wargear).toEqual({
      [HEAVY]: { 'weapon-meltagun': 1 },
    });
  });
});

describe.runIf(HAS_REAL_DATA)('getUnitWargearView', () => {
  it('is empty for a stand-in, a unit without model groups, and a unit with nothing to choose', () => {
    expect(getUnitWargearView({ ...createArmyUnit(sternguard), missingDatasheet: true })).toEqual(
      []
    );
    expect(getUnitWargearView({ ...sternguard, modelGroups: undefined })).toEqual([]);
    const plain = (spaceMarines as unknown as Unit[]).find(
      (u) =>
        u.modelGroups !== undefined &&
        Object.values(u.modelGroups).every(
          (g) => (g.wargearGroups ?? []).length === 0 && g.availableOptions.length === 0
        )
    ) as Unit;
    expect(getUnitWargearView(createArmyUnit(plain))).toEqual([]);
  });

  it('shows the Sternguard sergeant first, from the unit’s own composition', () => {
    const view = getUnitWargearView(createArmyUnit(sternguard));
    expect(view.map((v) => v.id)).toEqual([SERGEANT]);
  });
});

describe.runIf(HAS_REAL_DATA)('getModelGroupCounterState', () => {
  const at = (models: number, specials: number): Unit => ({
    ...sternguard,
    composition: {
      [SERGEANT]: 1,
      'sternguard-veteran-w-bolt-rifle': models - 1 - specials,
      'sternguard-veteran-w-special-weapon': specials,
      'sternguard-veteran-w-combi-weapon': 0,
    },
  });
  const special = (unit: Unit) => unit.modelGroups!['sternguard-veteran-w-special-weapon'];

  it('allows the second special weapon veteran from 9 models (the click reaches 10) and shows max 1', () => {
    expect(getModelGroupCounterState(at(9, 1), special(at(9, 1)))).toEqual({
      min: 0,
      max: 1,
      canDecrease: true,
      canIncrease: true,
    });
  });

  it('stops at the unit ceiling and minimum', () => {
    const ten = at(10, 1);
    expect(getModelGroupCounterState(ten, special(ten)).canIncrease).toBe(false);
    const five = at(5, 0);
    const bolt = five.modelGroups!['sternguard-veteran-w-bolt-rifle'];
    expect(getModelGroupCounterState(five, bolt).canDecrease).toBe(false);
    expect(getModelGroupCounterState(five, bolt).canIncrease).toBe(true);
  });
});

describe('applyWargearChange with paid items (made-up unit)', () => {
  it('reprices when a paid option is taken and dropped', () => {
    const unit = createArmyUnit(paidUnit());
    const taken = applyWargearChange(unit, CHIEF, 'star-blade', 'select');
    expect(taken.totalPoints).toBe((unit.totalPoints as number) + 15);
    const dropped = applyWargearChange(taken, CHIEF, 'star-blade', 'remove');
    expect(dropped.totalPoints).toBe(unit.totalPoints);
  });

  it('reprices a paid default swapped away and back', () => {
    const unit = createArmyUnit(paidUnit());
    const swapped = applyWargearChange(unit, WALKER, 'flat-gun', 'add');
    expect(swapped.totalPoints).toBe((unit.totalPoints as number) - 5);
    const back = applyWargearChange(swapped, WALKER, 'flat-gun', 'remove');
    expect(back.totalPoints).toBe(unit.totalPoints);
  });

  it('charges each of several picks in one choice group', () => {
    let unit = createArmyUnit(paidUnit());
    ['bone-charm', 'bone-charm', 'salt-charm'].forEach((id) => {
      unit = applyWargearChange(unit, CHIEF, id, 'add');
    });
    expect(unit.totalPoints).toBe(123 + 2 * 1 + 3);
  });
});
