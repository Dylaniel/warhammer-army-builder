import { beforeAll, describe, expect, it } from 'vitest';

import type { LimitModifier, ModelGroup, Unit } from '@/types/army';
import {
  countOf,
  effectiveGroupBounds,
  effectiveLimit,
  effectiveModelBounds,
  effectiveOptionLimits,
  holds,
} from './wargearLimits';
import type { LimitEnv } from './wargearLimits';
import { HAS_REAL_DATA, loadRealFactionSync } from './testRealData';

const STATS = {
  movement: 6,
  toughness: 4,
  save: '3+',
  wounds: 2,
  leadership: '6+',
  objectiveControl: 1,
};

/** A model group with the given options (id, groupId). */
const group = (id: string, options: { id: string; groupId: string }[] = []): ModelGroup => ({
  id,
  name: id,
  category: 'follower',
  stats: STATS,
  minQuantity: 0,
  maxQuantity: 9,
  availableOptions: options.map((o) => ({ id: o.id, description: o.id, groupId: o.groupId })),
  equippedWargear: [],
});

const envOf = (
  composition: Record<string, number>,
  wargear: Record<string, Record<string, number>> = {},
  groups: Record<string, ModelGroup> = {}
): LimitEnv => ({ composition, wargear, modelGroups: groups });

const unitsOf = (list: unknown): Unit[] => list as Unit[];

describe('effectiveLimit', () => {
  const at10: LimitModifier = {
    field: 'max',
    op: 'add',
    value: 1,
    when: { count: { kind: 'models' }, op: 'equalTo', value: 10 },
  };

  it('applies equalTo 10 only at exactly 10 models', () => {
    expect(effectiveLimit(1, [at10], 'max', envOf({ a: 4, b: 5 }))).toBe(1); // 9
    expect(effectiveLimit(1, [at10], 'max', envOf({ a: 5, b: 5 }))).toBe(2); // 10
    expect(effectiveLimit(1, [at10], 'max', envOf({ a: 5, b: 6 }))).toBe(1); // 11
  });

  it('applies modifiers in order: set then add differs from add then set', () => {
    const set: LimitModifier = { field: 'max', op: 'set', value: 4 };
    const add: LimitModifier = { field: 'max', op: 'add', value: 1 };
    expect(effectiveLimit(1, [set, add], 'max', envOf({}))).toBe(5);
    expect(effectiveLimit(1, [add, set], 'max', envOf({}))).toBe(4);
  });

  it('only reads the modifiers of the asked field', () => {
    const mods: LimitModifier[] = [
      { field: 'min', op: 'set', value: 3 },
      { field: 'unitMax', op: 'set', value: 7 },
    ];
    expect(effectiveLimit(2, mods, 'max', envOf({}))).toBe(2);
    expect(effectiveLimit(2, mods, 'min', envOf({}))).toBe(3);
    expect(effectiveLimit(2, mods, 'unitMax', envOf({}))).toBe(7);
  });

  it('treats a modifier with no `when` as always applying', () => {
    expect(effectiveLimit(2, [{ field: 'max', op: 'add', value: -1 }], 'max', envOf({}))).toBe(1);
  });

  it('combines tests with all and any', () => {
    const env = envOf({ a: 3 }, { a: { x: 1, y: 0 } });
    const x = {
      count: { kind: 'option' as const, refs: [{ modelGroupId: 'a', optionId: 'x' }] },
      op: 'atLeast' as const,
      value: 1,
    };
    const y = {
      count: { kind: 'option' as const, refs: [{ modelGroupId: 'a', optionId: 'y' }] },
      op: 'atLeast' as const,
      value: 1,
    };
    expect(holds({ all: [x, y] }, env)).toBe(false);
    expect(holds({ any: [x, y] }, env)).toBe(true);
    expect(
      holds(
        { all: [x, { any: [y, { count: { kind: 'models' }, op: 'lessThan', value: 5 }] }] },
        env
      )
    ).toBe(true);
    expect(holds({ any: [] }, env)).toBe(false);
    expect(holds({ all: [] }, env)).toBe(true);
  });

  it('adds value once per counted selection with perCount', () => {
    const per: LimitModifier = {
      field: 'max',
      op: 'add',
      value: -1,
      perCount: { kind: 'option', refs: [{ modelGroupId: 'a', optionId: 'gl' }] },
    };
    expect(effectiveLimit(9, [per], 'max', envOf({ a: 9 }, { a: { gl: 0 } }))).toBe(9);
    expect(effectiveLimit(9, [per], 'max', envOf({ a: 9 }, { a: { gl: 3 } }))).toBe(6);
  });

  it('never goes below 0', () => {
    expect(effectiveLimit(1, [{ field: 'max', op: 'add', value: -5 }], 'max', envOf({}))).toBe(0);
    expect(effectiveLimit(1, [{ field: 'max', op: 'set', value: -1 }], 'max', envOf({}))).toBe(0);
  });

  it('ignores add on an absent base, but set creates a limit', () => {
    const add: LimitModifier = { field: 'max', op: 'add', value: 2 };
    const set: LimitModifier = { field: 'max', op: 'set', value: 2 };
    expect(effectiveLimit(null, [add], 'max', envOf({}))).toBeNull();
    expect(effectiveLimit(undefined, [add], 'max', envOf({}))).toBeNull();
    expect(effectiveLimit(undefined, [add, set, add], 'max', envOf({}))).toBe(4);
  });

  it('returns the base with no modifiers', () => {
    expect(effectiveLimit(3, undefined, 'max', envOf({}))).toBe(3);
    expect(effectiveLimit(3, [], 'max', envOf({}))).toBe(3);
  });
});

describe('countOf', () => {
  it('derives a group count from the options whose groupId is that group', () => {
    const groups = {
      a: group('a', [
        { id: 'g1-x', groupId: 'g1' },
        { id: 'g1-y', groupId: 'g1' },
        { id: 'g2-z', groupId: 'g2' },
      ]),
    };
    const env = envOf({ a: 5 }, { a: { 'g1-x': 2, 'g1-y': 1, 'g2-z': 4 } }, groups);
    expect(countOf({ kind: 'group', refs: [{ modelGroupId: 'a', groupId: 'g1' }] }, env)).toBe(3);
    expect(countOf({ kind: 'group', refs: [{ modelGroupId: 'a', groupId: 'g2' }] }, env)).toBe(4);
    expect(countOf({ kind: 'group', refs: [{ modelGroupId: 'a', groupId: 'g3' }] }, env)).toBe(0);
    expect(
      countOf({ kind: 'group', refs: [{ modelGroupId: 'missing', groupId: 'g1' }] }, env)
    ).toBe(0);
  });

  it('counts models of listed groups or all of them, and treats unknown ids as 0', () => {
    const env = envOf({ a: 2, b: 3 });
    expect(countOf({ kind: 'models' }, env)).toBe(5);
    expect(countOf({ kind: 'models', modelGroupIds: ['b'] }, env)).toBe(3);
    expect(countOf({ kind: 'models', modelGroupIds: ['zzz'] }, env)).toBe(0);
    expect(countOf({ kind: 'option', refs: [{ modelGroupId: 'a', optionId: 'nope' }] }, env)).toBe(
      0
    );
  });
});

describe.runIf(HAS_REAL_DATA)('real Sternguard Veteran Squad data', () => {
  const cases: [string, () => Unit[]][] = [
    ['Space Marines', () => unitsOf(loadRealFactionSync('space-marines'))],
    ['Black Templars', () => unitsOf(loadRealFactionSync('black-templars'))],
  ];

  cases.forEach(([name, getUnits]) => {
    const special = 'sternguard-veteran-w-special-weapon';
    const rifle = 'sternguard-veteran-w-bolt-rifle';

    it(name + ': the special weapon veteran has max 1 at 9 models and 2 at 10', () => {
      const unit = getUnits().find((u) => u.name === 'Sternguard Veteran Squad') as Unit;
      expect(unit.modelGroups?.[special].maxQuantity).toBe(1);
      const nine = effectiveModelBounds(unit, special, {
        composition: { [rifle]: 7, [special]: 1, 'sternguard-veteran-sergeant': 1 },
        wargear: {},
      });
      const ten = effectiveModelBounds(unit, special, {
        composition: { [rifle]: 8, [special]: 1, 'sternguard-veteran-sergeant': 1 },
        wargear: {},
      });
      const eleven = effectiveModelBounds(unit, special, {
        composition: { [rifle]: 9, [special]: 1, 'sternguard-veteran-sergeant': 1 },
        wargear: {},
      });
      expect(nine?.max).toBe(1);
      expect(ten?.max).toBe(2);
      expect(eleven?.max).toBe(1);
    });

    it(name + ": the sergeant's melee group has max 0 once a combi-weapon is taken", () => {
      const unit = getUnits().find((u) => u.name === 'Sternguard Veteran Squad') as Unit;
      const composition = { [rifle]: 4, [special]: 1, 'sternguard-veteran-sergeant': 1 };
      const none = effectiveGroupBounds(unit, 'sternguard-veteran-sergeant', 'melee-option', {
        composition,
        wargear: {},
      });
      const combi = effectiveGroupBounds(unit, 'sternguard-veteran-sergeant', 'melee-option', {
        composition,
        wargear: { 'sternguard-veteran-sergeant': { 'weapon-option-combi-weapon': 1 } },
      });
      expect(none?.max).toBe(1);
      expect(combi?.max).toBe(0);
    });
  });

  it('answers undefined for ids the unit does not have', () => {
    const unit = unitsOf(loadRealFactionSync('space-marines')).find(
      (u) => u.name === 'Sternguard Veteran Squad'
    ) as Unit;
    expect(effectiveModelBounds(unit, 'nope', { composition: {}, wargear: {} })).toBeUndefined();
    expect(
      effectiveGroupBounds(unit, 'sternguard-veteran-sergeant', 'nope', {
        composition: {},
        wargear: {},
      })
    ).toBeUndefined();
    expect(
      effectiveOptionLimits(unit, 'sternguard-veteran-sergeant', 'nope', {
        composition: {},
        wargear: {},
      })
    ).toBeUndefined();
  });
});

describe.runIf(HAS_REAL_DATA)('real Crusader Squad (Black Templars) data', () => {
  let unit: Unit;
  beforeAll(() => {
    unit = unitsOf(loadRealFactionSync('black-templars')).find(
      (u) => u.name === 'Crusader Squad'
    ) as Unit;
  });
  const fist = 'initiate-w-power-fist-heavy-bolt-pistol';
  const pyre = 'initiate-w-pyreblaster';
  const squad = (total: number): Record<string, number> => ({
    'sword-brother': 1,
    'initiate-w-bolt-rifle': total - 1 - 8,
    'neophyte-w-firearm': 8,
  });

  it('caps the Initiates at 2 below 20 models and 4 at 20 (the wrapper counts models in nested groups)', () => {
    [fist, pyre].forEach((id) => {
      expect(effectiveModelBounds(unit, id, { composition: squad(10), wargear: {} })?.max).toBe(2);
      expect(effectiveModelBounds(unit, id, { composition: squad(19), wargear: {} })?.max).toBe(2);
      expect(effectiveModelBounds(unit, id, { composition: squad(20), wargear: {} })?.max).toBe(4);
    });
  });
});

describe('effectiveOptionLimits', () => {
  it('starts min at 0 and reads max and unitMax from the option', () => {
    const unit = {
      modelGroups: {
        a: {
          ...group('a', [{ id: 'x', groupId: 'g' }]),
          availableOptions: [
            {
              id: 'x',
              description: 'x',
              groupId: 'g',
              max: 1,
              unitMax: 2,
              limitModifiers: [
                {
                  field: 'unitMax' as const,
                  op: 'set' as const,
                  value: 1,
                  when: { count: { kind: 'models' as const }, op: 'lessThan' as const, value: 10 },
                },
                {
                  field: 'min' as const,
                  op: 'set' as const,
                  value: 1,
                  when: { count: { kind: 'models' as const }, op: 'atLeast' as const, value: 10 },
                },
              ],
            },
          ],
        },
      },
    };
    expect(effectiveOptionLimits(unit, 'a', 'x', { composition: { a: 5 }, wargear: {} })).toEqual({
      min: 0,
      max: 1,
      unitMax: 1,
    });
    expect(effectiveOptionLimits(unit, 'a', 'x', { composition: { a: 10 }, wargear: {} })).toEqual({
      min: 1,
      max: 1,
      unitMax: 2,
    });
  });
});

describe('hostile state and ids', () => {
  const perModel = (id: string): LimitModifier => ({
    field: 'max',
    op: 'add',
    value: -1,
    perCount: { kind: 'models', modelGroupIds: [id] },
  });

  it('counts a negative or non-finite count as 0', () => {
    expect(effectiveLimit(9, [perModel('p')], 'max', envOf({ p: -5 }))).toBe(9);
    expect(effectiveLimit(9, [perModel('p')], 'max', envOf({ p: NaN }))).toBe(9);
    expect(effectiveLimit(9, [perModel('p')], 'max', envOf({ p: 3 }))).toBe(6);
    const option = {
      count: { kind: 'option' as const, refs: [{ modelGroupId: 'a', optionId: 'x' }] },
      op: 'lessThan' as const,
      value: 1,
    };
    expect(holds(option, envOf({}, { a: { x: -2 } }))).toBe(true); // -2 counts as 0, which is below 1
    expect(countOf(option.count, envOf({}, { a: { x: -2 } }))).toBe(0);
    expect(countOf({ kind: 'models' }, envOf({ a: -3, b: 4 }))).toBe(4);
  });

  it('reads ids as own properties only', () => {
    const hostile = ['constructor', '__proto__', 'toString', 'hasOwnProperty'];
    hostile.forEach((id) => {
      expect(countOf({ kind: 'models', modelGroupIds: [id] }, envOf({ a: 3 }))).toBe(0);
      expect(
        countOf(
          { kind: 'option', refs: [{ modelGroupId: id, optionId: id }] },
          envOf({}, { a: { x: 1 } })
        )
      ).toBe(0);
      expect(
        countOf(
          { kind: 'option', refs: [{ modelGroupId: 'a', optionId: id }] },
          envOf({}, { a: { x: 1 } })
        )
      ).toBe(0);
      expect(
        countOf(
          { kind: 'group', refs: [{ modelGroupId: id, groupId: 'g' }] },
          envOf({}, {}, { a: group('a', [{ id: 'x', groupId: 'g' }]) })
        )
      ).toBe(0);
    });
  });

  it('returns undefined for a model group, group or option id that is not an own property', () => {
    const unit: Pick<Unit, 'modelGroups'> = {
      modelGroups: { a: group('a', [{ id: 'x', groupId: 'g' }]) },
    };
    const ctx = { composition: { a: 1 }, wargear: {} };
    expect(effectiveModelBounds(unit, 'a', ctx)).toEqual({ min: 0, max: 9 });
    expect(effectiveModelBounds(unit, 'constructor', ctx)).toBeUndefined();
    expect(effectiveModelBounds(unit, '__proto__', ctx)).toBeUndefined();
    expect(effectiveGroupBounds(unit, 'constructor', 'g', ctx)).toBeUndefined();
    expect(effectiveOptionLimits(unit, 'constructor', 'x', ctx)).toBeUndefined();
    expect(effectiveOptionLimits(unit, 'a', 'constructor', ctx)).toBeUndefined();
  });

  it('treats a non-finite base as no limit', () => {
    expect(effectiveLimit(NaN, [], 'max', envOf({}))).toBeNull();
    expect(effectiveLimit(Infinity, [], 'max', envOf({}))).toBeNull();
    expect(
      effectiveLimit(NaN, [{ field: 'max', op: 'add', value: 1 }], 'max', envOf({}))
    ).toBeNull();
    expect(effectiveLimit(NaN, [{ field: 'max', op: 'set', value: 2 }], 'max', envOf({}))).toBe(2);
  });
});

describe('a negative base (6.9c QA, latent)', () => {
  it('clamps a negative base to 0, with and without modifiers', () => {
    expect(effectiveLimit(-1, undefined, 'max', envOf({}))).toBe(0);
    expect(effectiveLimit(-1, [], 'max', envOf({}))).toBe(0);
    const add: LimitModifier = { field: 'max', op: 'add', value: 1 };
    expect(effectiveLimit(-3, [add], 'max', envOf({}))).toBe(0); // -2 -> 0, never 1 less than nothing
    const unrelated: LimitModifier = { field: 'min', op: 'add', value: 2 };
    expect(effectiveLimit(-1, [unrelated], 'max', envOf({}))).toBe(0);
  });

  it('keeps a negative result from a modifier at 0 too', () => {
    const sub: LimitModifier = { field: 'max', op: 'add', value: -5 };
    expect(effectiveLimit(2, [sub], 'max', envOf({}))).toBe(0);
  });

  it('keeps the model bounds a number when the base is negative', () => {
    const unit = {
      modelGroups: { a: { ...group('a'), minQuantity: -2, maxQuantity: -1 } },
    } as Pick<Unit, 'modelGroups'>;
    expect(effectiveModelBounds(unit, 'a', { composition: {}, wargear: {} })).toEqual({
      min: 0,
      max: 0,
    });
  });
});
