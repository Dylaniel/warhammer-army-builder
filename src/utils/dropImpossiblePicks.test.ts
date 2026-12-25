import { describe, expect, it } from 'vitest';

import type { LimitModifier, Unit } from '../types/army';
import {
  applyTypeCountChange,
  applyTypeItemChange,
  applyTypeWargearChange,
  describeRemovedPicks,
  getUnitTypeView,
} from './unitTypeWargear';
import { resolveUnit } from './resolveUnit';
import { crucibleUnit, HERO, heroWith, onlyWith } from './testCrucibleUnit';
import { effectiveGroupBounds } from './wargearLimits';
import { dropImpossiblePicks, getWargearWarnings } from './wargearSelection';

const composition = { [HERO]: 1 };

/** One click on the hero's screen, with what it took off. */
const click = (
  unit: Unit,
  optionId: string,
  action: 'add' | 'remove' | 'select'
): { unit: Unit; removed: string[] } => {
  let removed: string[] = [];
  const next = applyTypeWargearChange(unit, HERO, optionId, action, (names) => (removed = names));
  return { unit: next, removed };
};

/** While `ref` is held, the group of the arms holds `value`. */
const armsLimitWith = (ref: string, value: number): LimitModifier => ({
  field: 'max',
  op: 'set',
  value,
  when: {
    count: { kind: 'option', refs: [{ modelGroupId: HERO, optionId: ref }] },
    op: 'atLeast',
    value: 1,
  },
});

const narrowing = (unit: Unit, ref: string, value: number): Unit => {
  unit.modelGroups![HERO].wargearGroups![2].limitModifiers = [armsLimitWith(ref, value)];
  return unit;
};

describe('dropImpossiblePicks', () => {
  it('takes off a chain at once and reprices in the same update', () => {
    // Changing the path loses the drake, and the great blade needs the drake.
    const start = heroWith('sky', 'drake', 'great-blade', 'knife');
    const { unit, removed } = click(start, 'stone', 'select');
    expect(unit.wargear).toEqual({ [HERO]: { stone: 1, knife: 1 } });
    expect(removed).toEqual(['Test Drake', 'Great Blade']);
    expect(unit.totalPoints).toBe(50);
    expect(describeRemovedPicks(removed)).toBe(
      'Removed, no longer possible: Test Drake, Great Blade.'
    );
    expect(describeRemovedPicks([])).toBeNull();
  });

  it('does the same when a pick is taken off by hand', () => {
    const { unit, removed } = click(heroWith('sky', 'drake', 'great-blade'), 'drake', 'remove');
    expect(unit.wargear).toEqual({ [HERO]: { sky: 1 } });
    expect(removed).toEqual(['Great Blade']);
  });

  it('takes the copies over a lowered limit, last in data order first', () => {
    const start = narrowing(heroWith('knife', 'spear'), 'stone', 1);
    expect(click(start, 'stone', 'select').unit.wargear).toEqual({
      [HERO]: { stone: 1, knife: 1 },
    });
    const two = narrowing(heroWith(), 'stone', 1);
    two.wargear = { [HERO]: { knife: 3 } };
    const after = click(two, 'stone', 'select');
    expect(after.unit.wargear).toEqual({ [HERO]: { stone: 1, knife: 1 } });
    expect(after.removed).toEqual(['Test Knife']);
    expect(after.unit.totalPoints).toBe(50);
  });

  it("lowers one option's own cap by the copies over it", () => {
    const start = heroWith();
    start.wargear = { [HERO]: { knife: 2 } };
    start.modelGroups![HERO].availableOptions[3].limitModifiers = [armsLimitWith('stone', 1)];
    expect(click(start, 'stone', 'select').unit.wargear).toEqual({
      [HERO]: { stone: 1, knife: 1 },
    });
  });

  it('never takes the pick the click made', () => {
    // The great blade's arrival narrows the arms to one: the knife goes, not the blade.
    const start = narrowing(heroWith('sky', 'drake', 'knife'), 'great-blade', 1);
    const { unit, removed } = click(start, 'great-blade', 'add');
    expect(unit.wargear).toEqual({ [HERO]: { sky: 1, drake: 1, 'great-blade': 1 } });
    expect(removed).toEqual(['Test Knife']);
  });

  it('keeps what was over a limit before the click', () => {
    // A saved hero with four weapons in a group of three: an unrelated click keeps them all.
    const start = heroWith('sky');
    start.wargear = { [HERO]: { sky: 1, knife: 2, spear: 2 } };
    const same = click(start, 'drake', 'add');
    expect(same.unit.wargear).toEqual({ [HERO]: { sky: 1, drake: 1, knife: 2, spear: 2 } });
    expect(same.removed).toEqual([]);
    // Lowering that limit takes only what the click itself put over it.
    const lowered = click(narrowing(start, 'stone', 2), 'stone', 'select');
    expect(lowered.unit.wargear).toEqual({ [HERO]: { stone: 1, knife: 2, spear: 1 } });
  });

  it('takes a pick whose limit is 0, however long it has been', () => {
    const start = heroWith('stone', 'great-blade');
    const { unit, removed } = click(start, 'knife', 'add');
    expect(unit.wargear).toEqual({ [HERO]: { stone: 1, knife: 1 } });
    expect(removed).toEqual(['Great Blade']);
  });

  it('drops a downstream pick cleanly with a notice when an upstream group closes its group', () => {
    const unit = crucibleUnit();
    const baseGroup = unit.modelGroups![HERO];
    const closeWhen: LimitModifier['when'] = {
      count: { kind: 'option', refs: [{ modelGroupId: HERO, optionId: 'opt-close' }] },
      op: 'atLeast',
      value: 1,
    };
    const extended: Unit = {
      ...unit,
      composition,
      modelGroups: {
        [HERO]: {
          ...baseGroup,
          wargearGroups: [
            ...(baseGroup.wargearGroups ?? []),
            { id: 'step-1', name: 'Step 1', min: 1, max: 1, defaultOptionIds: [] },
            {
              id: 'step-2',
              name: 'Step 2',
              min: 1,
              max: 1,
              defaultOptionIds: [],
              limitModifiers: [
                { field: 'max', op: 'set', value: 0, when: closeWhen },
                { field: 'min', op: 'set', value: 0, when: closeWhen },
              ],
            },
          ],
          availableOptions: [
            ...baseGroup.availableOptions,
            { id: 'opt-open', name: 'Opt Open', groupId: 'step-1', description: 'Opt Open' },
            { id: 'opt-close', name: 'Opt Close', groupId: 'step-1', description: 'Opt Close' },
            { id: 'sub-a', name: 'Sub A', groupId: 'step-2', description: 'Sub A' },
            { id: 'sub-b', name: 'Sub B', groupId: 'step-2', description: 'Sub B' },
          ],
        },
      },
      wargear: { [HERO]: { sky: 1, knife: 1, 'opt-open': 1, 'sub-a': 1 } },
    };
    const { unit: next, removed } = click(extended, 'opt-close', 'select');
    expect(next.wargear).toEqual({ [HERO]: { sky: 1, knife: 1, 'opt-close': 1 } });
    expect(removed).toEqual(['Sub A']);
    expect(describeRemovedPicks(removed)).toBe('Removed, no longer possible: Sub A.');
    expect(
      effectiveGroupBounds(next, HERO, 'step-2', {
        composition,
        wargear: next.wargear ?? {},
      })
    ).toEqual({ min: 0, max: 0 });
    expect(getWargearWarnings(next, composition, next.wargear)).toEqual([]);
  });

  it('does not refill a required pick', () => {
    const start = heroWith('sky', 'knife');
    start.modelGroups![HERO].availableOptions[3].limitModifiers = [onlyWith('sky')];
    expect(click(start, 'sky', 'remove').unit.wargear).toBeUndefined();
  });

  it('leaves other units alone', () => {
    const start = { ...heroWith('sky', 'drake'), crucible: undefined };
    const { unit, removed } = click(start, 'stone', 'select');
    expect(unit.wargear).toEqual({ [HERO]: { stone: 1, drake: 1 } });
    expect(removed).toEqual([]);
    const after = { [HERO]: { stone: 1, drake: 1 } };
    expect(dropImpossiblePicks(start, composition, start.wargear, after).picks).toBe(after);
  });

  it('judges limits only: changing the keywords changes nothing', () => {
    const picks = heroWith('sky', 'drake', 'great-blade').wargear;
    const hero = (keywords: boolean): Unit => {
      const unit: Unit = { ...crucibleUnit(), composition, wargear: picks };
      if (!keywords) return unit;
      unit.modelGroups![HERO].availableOptions.forEach((option) => {
        if (option.effect) option.effect.keywords = { add: ['Else'], remove: ['Winged', 'Rider'] };
      });
      return unit;
    };
    const groups = (unit: Unit): unknown => getUnitTypeView(unit).map((type) => type.groups);
    expect(groups(hero(true))).toEqual(groups(hero(false)));
    expect(click(hero(true), 'stone', 'select').removed).toEqual(
      click(hero(false), 'stone', 'select').removed
    );
  });
});

describe('the click functions', () => {
  it('take no result of resolveUnit, so it cannot reach army state', () => {
    const drawn = resolveUnit(heroWith('sky', 'knife'));
    expect(applyTypeWargearChange(drawn, HERO, 'spear', 'add')).toBe(drawn);
    expect(applyTypeItemChange(drawn, HERO, 'test knife', 'add')).toBe(drawn);
    expect(applyTypeCountChange(drawn, HERO, -1)).toBe(drawn);
  });

  it('keep the datasheet of the unit they write', () => {
    const start = heroWith('sky');
    const { unit } = click(start, 'knife', 'add');
    expect(unit.weapons).toBe(start.weapons);
    expect(unit.abilities).toBe(start.abilities);
    expect(unit.modelGroups).toBe(start.modelGroups);
  });

  it('do not list a picked option a second time as a wargear item', () => {
    const view = getUnitTypeView(heroWith('sky', 'drake', 'cannon'));
    expect(view[0].items.map((item) => item.name)).toEqual(['Old Blade']);
  });
});
