import { describe, expect, it } from 'vitest';

import type { Unit } from '../types/army';
import { hasInvulnerableSave } from './characteristics';
import { describePickChanges, getStatlines, isResolvedUnit, resolveUnit } from './resolveUnit';
import { crucibleUnit, HERO, heroGroup, heroWith } from './testCrucibleUnit';

const names = (unit: Unit): string[] =>
  unit.abilities.map((a) => (typeof a === 'string' ? a : a.name));
const weaponIds = (unit: Unit): string[] => unit.weapons.map((w) => w.id);
const statsOf = (unit: Unit) => unit.modelGroups![HERO].stats;

describe('resolveUnit', () => {
  it('returns the unit itself when it is not a [Crucible] one', () => {
    const unit = { ...heroWith('sky', 'knife'), crucible: undefined };
    expect(resolveUnit(unit)).toBe(unit);
  });

  it('returns a missing-datasheet stand-in as it is', () => {
    const unit: Unit = { ...heroWith('sky'), missingDatasheet: true };
    expect(resolveUnit(unit)).toBe(unit);
  });

  it('applies every set before any add, whatever the order of the picks', () => {
    // "sky" raises wounds by 1 and comes first; the drake later sets them to 6.
    const unit = resolveUnit(heroWith('sky', 'drake'));
    expect(statsOf(unit)).toMatchObject({ movement: 9, wounds: 7, invulnerableSave: '5+' });
    expect(unit.stats).toEqual(statsOf(unit));
  });

  it('replaces an ability by name and lists each name once', () => {
    const unit = resolveUnit(heroWith('sky'));
    expect(names(unit)).toEqual(['Leader', 'Born Here']);
    expect(unit.abilities[0]).toEqual({
      name: 'Leader',
      description: 'Invented: leads sky folk.',
    });
  });

  it('takes away the abilities a pick removes, then adds its own', () => {
    expect(names(resolveUnit(heroWith('stone')))).toEqual(['Born Here', 'Still']);
  });

  it('lists fixed equipment and the weapons the held options name', () => {
    expect(weaponIds(resolveUnit(heroWith()))).toEqual(['old-blade']);
    expect(weaponIds(resolveUnit(heroWith('sky', 'drake', 'spear')))).toEqual([
      'old-blade',
      'spear',
      'drake-jaws',
    ]);
  });

  it('counts a default pick as held', () => {
    const unit = heroWith();
    unit.modelGroups![HERO].wargearGroups![0].defaultOptionIds = ['sky'];
    expect(statsOf(resolveUnit(unit)).movement).toBe(9);
  });

  it('changes neither the unit nor its picks', () => {
    const unit = heroWith('sky', 'drake', 'knife');
    const before = structuredClone(unit);
    resolveUnit(unit);
    expect(unit).toEqual(before);
  });

  it('marks its result so it is never resolved twice, even when copied', () => {
    const unit = resolveUnit(heroWith('sky'));
    expect(isResolvedUnit(unit)).toBe(true);
    expect(resolveUnit(unit)).toBe(unit);
    const copy = { ...unit };
    expect(resolveUnit(copy)).toBe(copy);
    expect(statsOf(copy).wounds).toBe(5);
    expect(isResolvedUnit(heroWith('sky'))).toBe(false);
    expect(JSON.stringify(unit)).not.toContain('resolved');
  });
});

/** Three one-model groups: a shared pick on the first, a weapon pick on the second. */
const trio = (): Unit => {
  const group = (id: string) => ({
    ...heroGroup(),
    id,
    typeId: id,
    typeName: id,
    wargearGroups: [],
    availableOptions: [],
    weaponStep: undefined,
  });
  return {
    ...crucibleUnit(),
    modelGroups: {
      [HERO]: heroGroup(),
      two: {
        ...group('two'),
        wargearGroups: [{ id: 'arms', name: 'Arms', min: 0, max: 1, defaultOptionIds: [] }],
        availableOptions: [heroGroup().availableOptions[3]],
      },
      three: group('three'),
    },
    pointTiers: [{ composition: { [HERO]: 1, two: 1, three: 1 }, points: 50 }],
    wargear: { [HERO]: { sky: 1 }, two: { knife: 1 } },
  };
};

describe('a unit with several model groups', () => {
  it("applies the first group's picks to every statline and keeps each group's weapons", () => {
    const unit = resolveUnit(trio());
    expect(Object.values(unit.modelGroups!).map((g) => g.stats.movement)).toEqual([9, 9, 9]);
    expect(Object.values(unit.modelGroups!).map((g) => g.stats.wounds)).toEqual([5, 5, 5]);
    expect(weaponIds(unit)).toEqual(['old-blade', 'knife']);
  });

  it('shows identical statlines once', () => {
    const lines = getStatlines(resolveUnit(trio()), {});
    expect(lines).toHaveLength(1);
    expect(lines[0].label).toBeUndefined();
    expect(lines[0].stats.movement).toBe(9);
  });

  it('names the types a shared statline stands for when others differ', () => {
    const unit = trio();
    unit.modelGroups!.three.stats = { ...unit.modelGroups!.three.stats, toughness: 8 };
    expect(getStatlines(unit, { [HERO]: 'One' }).map((l) => l.label)).toEqual([
      'One, two',
      'three',
    ]);
  });

  it('keeps one statline per type for other units', () => {
    const unit = { ...trio(), crucible: undefined };
    expect(getStatlines(unit, {}).map((l) => l.label)).toEqual(['Test Hero', 'two', 'three']);
  });
});

describe('an invulnerable save in the statline', () => {
  /** The hero whose own sheet has a save with a condition, holding `ids`. */
  const saved = (...ids: string[]): Unit => {
    const unit = heroWith(...ids);
    const own = { invulnerableSave: '6+', invulnerableSaveCondition: 'invented' };
    unit.stats = { ...unit.stats, ...own };
    unit.modelGroups![HERO].stats = { ...unit.modelGroups![HERO].stats, ...own };
    return unit;
  };

  it('shows the INV column only while a pick gives the save', () => {
    expect(hasInvulnerableSave(resolveUnit(heroWith()))).toBe(false);
    expect(hasInvulnerableSave(resolveUnit(heroWith('sky')))).toBe(true);
    expect(hasInvulnerableSave(resolveUnit(heroWith('stone')))).toBe(false);
  });

  it("does not leave the old condition on a pick's save, on any statline", () => {
    const unit = resolveUnit(saved('sky'));
    for (const stats of [unit.stats, statsOf(unit)]) {
      expect(stats.invulnerableSave).toBe('5+');
      expect(stats).not.toHaveProperty('invulnerableSaveCondition');
    }
  });

  it('keeps the condition while no pick sets a save, and takes the one a pick brings', () => {
    expect(statsOf(resolveUnit(saved('stone'))).invulnerableSaveCondition).toBe('invented');
    const unit = saved('sky');
    unit.modelGroups![HERO].availableOptions[0].effect = {
      set: { invulnerableSave: '5+', invulnerableSaveCondition: 'ranged only' },
    };
    expect(statsOf(resolveUnit(unit)).invulnerableSaveCondition).toBe('ranged only');
  });

  it('is a changed characteristic when new, changed, or freed of its condition', () => {
    const invulnerable = (unit: Unit) => {
      const { characteristics, changedBy } = describePickChanges(unit);
      return [characteristics.filter((key) => key.startsWith('invulnerable')), changedBy.length];
    };
    expect(invulnerable(heroWith('sky'))).toEqual([['invulnerableSave'], 1]);
    expect(invulnerable(saved('sky'))).toEqual([['invulnerableSave'], 1]);
    const same = saved('sky');
    same.modelGroups![HERO].availableOptions[0].effect = { set: { invulnerableSave: '6+' } };
    expect(invulnerable(same)).toEqual([['invulnerableSave'], 1]);
    expect(invulnerable(saved('stone'))).toEqual([[], 1]);
  });
});

describe('describePickChanges', () => {
  it('is empty with no picks, and for other units', () => {
    const none = { characteristics: [], changedBy: [], keywordsGained: [], keywordsLost: [] };
    expect(describePickChanges(heroWith())).toEqual(none);
    expect(describePickChanges({ ...heroWith('sky'), crucible: undefined })).toEqual(none);
  });

  it('names the changed characteristics, the picks behind them and the keywords', () => {
    const changes = describePickChanges(heroWith('sky', 'drake', 'knife'));
    expect(changes.characteristics.sort()).toEqual(['invulnerableSave', 'movement', 'wounds']);
    expect(changes.changedBy).toEqual(['Sky Path', 'Test Drake']);
    expect(changes.keywordsGained).toEqual(['Winged', 'Rider']);
    expect(changes.keywordsLost).toEqual(['Walker']);
  });

  it('does not name a pick that changes no characteristic', () => {
    const unit = heroWith('sky', 'knife');
    unit.modelGroups![HERO].availableOptions[0].effect = { set: { movement: 5 } };
    expect(describePickChanges(unit)).toMatchObject({ characteristics: [], changedBy: [] });
  });

  it('drops a keyword that one pick gives and another takes', () => {
    const unit = heroWith('sky', 'drake');
    unit.modelGroups![HERO].availableOptions[2].effect = { keywords: { add: ['Walker'] } };
    expect(describePickChanges(unit)).toMatchObject({
      keywordsGained: ['Winged'],
      keywordsLost: [],
    });
  });
});
