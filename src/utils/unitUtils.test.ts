import { afterEach, beforeAll, describe, it, expect, vi } from 'vitest';
import type { ModelGroup, Unit } from '../types/army';
import {
  applyModelGroupDelta,
  calculateArmyPoints,
  calculateUnitPoints,
  calculateUnitWargearPoints,
  createArmyUnit,
  describeUnitComposition,
  generateArmyUnitId,
  getModelGroupBounds,
  getDisplayStats,
  getSafeUnitPoints,
  getUnitModelCeiling,
  getUnitPickerPrice,
  getUnitMinModels,
  getUsableTiers,
  moveModel,
  normalizeModelGroupComposition,
  resolveModelGroupPoints,
} from './unitUtils';
import { HERO, heroWith } from './testCrucibleUnit';
import { getItemPrice } from './itemPrice';
import { getModelTypes } from './modelTypes';
import { buildItems, countItem, countUnitItems } from './typeItems';
import { effectiveWargear } from './wargearSelection';
import { CHIEF, HOOK, paidUnit, SHIELD, WALKER } from './testPaidUnit';
import unitsJson from '../data/units.json';
import { composeChapterRoster } from './chapterRoster';
import { HAS_REAL_DATA, loadRealFactionSync } from './testRealData';

let blackTemplars: Unit[] = [];
let adeptaSororitas: Unit[] = [];
let spaceMarines: Unit[] = [];

beforeAll(() => {
  if (!HAS_REAL_DATA) return;
  blackTemplars = loadRealFactionSync('black-templars');
  adeptaSororitas = loadRealFactionSync('adepta-sororitas');
  spaceMarines = loadRealFactionSync('space-marines');
});

const stats = {
  movement: 6,
  toughness: 4,
  save: '3+',
  wounds: 2,
  leadership: '6+',
  objectiveControl: 2,
};

const group = (id: string, minQuantity: number, maxQuantity: number): ModelGroup => ({
  id,
  name: id,
  category: id === 'boss' ? 'leader' : 'follower',
  stats,
  minQuantity,
  maxQuantity,
  availableOptions: [],
  equippedWargear: [],
});

const makeUnit = (overrides: Partial<Unit> = {}): Unit => ({
  id: 'test-unit',
  name: 'Test Unit',
  faction: 'Test',
  role: 'TROOPS',
  basePoints: 50,
  stats,
  options: [],
  weapons: [],
  abilities: [],
  ...overrides,
});

// Boss (exactly 1) + 4-9 grunts. Tiers: 5 models 80 pts, 10 models 160 pts.
const squad = (overrides: Partial<Unit> = {}): Unit =>
  makeUnit({
    basePoints: 80,
    modelGroups: { boss: group('boss', 1, 1), grunt: group('grunt', 4, 9) },
    pointTiers: [
      { composition: { boss: 1, grunt: 4 }, points: 80 },
      { composition: { boss: 1, grunt: 9 }, points: 160 },
    ],
    ...overrides,
  });

describe('resolveModelGroupPoints', () => {
  it('uses the exact composition match', () => {
    const unit = squad();
    expect(resolveModelGroupPoints(unit, { boss: 1, grunt: 4 })).toBe(80);
    expect(resolveModelGroupPoints(unit, { boss: 1, grunt: 9 })).toBe(160);
  });

  it('lets an exact match win over a cheaper tier with a lower model count', () => {
    const unit = squad({
      pointTiers: [
        { composition: { boss: 1, grunt: 4 }, points: 80 },
        { composition: { boss: 1, grunt: 5 }, points: 999 },
        { composition: { boss: 1, grunt: 9 }, points: 160 },
      ],
    });
    expect(resolveModelGroupPoints(unit, { boss: 1, grunt: 5 })).toBe(999);
  });

  it('ignores zero-count entries when matching', () => {
    expect(resolveModelGroupPoints(squad(), { boss: 1, grunt: 4, other: 0 })).toBe(80);
  });

  it('charges the next tier up for a total between tiers', () => {
    // 7 models (1 + 6) sit between the 5 and 10 model tiers: pays the 10-model price.
    expect(resolveModelGroupPoints(squad(), { boss: 1, grunt: 6 })).toBe(160);
  });

  it('uses the largest tier when the total is over every tier', () => {
    expect(resolveModelGroupPoints(squad(), { boss: 1, grunt: 20 })).toBe(160);
  });

  it('falls back to basePoints with no pointTiers', () => {
    expect(resolveModelGroupPoints(makeUnit({ basePoints: 55 }), { boss: 1 })).toBe(55);
    expect(resolveModelGroupPoints(makeUnit({ basePoints: 55, pointTiers: [] }), {})).toBe(55);
  });

  it.runIf(HAS_REAL_DATA)(
    'prices a real Intercessor Squad: 5 models 80, 7 models 160, 10 models 160',
    () => {
      const intercessors = (spaceMarines as unknown as Unit[]).find(
        (u) => u.id === 'intercessor-squad'
      );
      expect(intercessors).toBeDefined();
      const unit = intercessors as Unit;
      const price = (grunts: number): number =>
        calculateUnitPoints({
          ...unit,
          composition: {
            'intercessor-sergeant': 1,
            intercessor: grunts,
            'intercessor-w-grenade-launcher': 0,
          },
        });
      expect(price(4)).toBe(80); // 5 models
      expect(price(6)).toBe(160); // 7 models
      expect(price(9)).toBe(160); // 10 models
    }
  );

  it('skips a tier whose composition is null and prices as if it were absent', () => {
    const nullTier = { composition: null as unknown as Record<string, number>, points: 1 };
    // Null tier first and last: neither the exact-match nor the round-up path may touch it.
    const unit = squad({ pointTiers: [nullTier, ...squad().pointTiers!, nullTier] });
    expect(() => resolveModelGroupPoints(unit, { boss: 1, grunt: 4 })).not.toThrow();
    expect(resolveModelGroupPoints(unit, { boss: 1, grunt: 4 })).toBe(80); // exact match
    expect(resolveModelGroupPoints(unit, { boss: 1, grunt: 6 })).toBe(160); // rounds up
    expect(resolveModelGroupPoints(unit, { boss: 1, grunt: 20 })).toBe(160); // over every tier
  });

  it('falls back to basePoints when every tier is malformed', () => {
    const unit = squad({
      basePoints: 55,
      pointTiers: [{ composition: null as unknown as Record<string, number>, points: 1 }],
    });
    expect(resolveModelGroupPoints(unit, { boss: 1, grunt: 4 })).toBe(55);
  });
});

describe('calculateUnitPoints', () => {
  it('adds the selected option points to the tier price', () => {
    const unit = squad({
      options: [
        { id: 'a', name: 'A', points: 10 },
        { id: 'b', name: 'B', points: 5 },
      ],
      composition: { boss: 1, grunt: 4 },
    });
    expect(calculateUnitPoints(unit, [])).toBe(80);
    expect(calculateUnitPoints(unit, ['a'])).toBe(90);
    expect(calculateUnitPoints(unit, ['a', 'b'])).toBe(95);
  });

  it('ignores unknown option ids', () => {
    const unit = squad({ options: [{ id: 'a', name: 'A', points: 10 }] });
    expect(calculateUnitPoints(unit, ['nope', 'a'])).toBe(90);
    expect(calculateUnitPoints(unit, ['nope'])).toBe(80);
  });

  it('uses basePoints plus options for a unit without model groups', () => {
    const unit = makeUnit({ basePoints: 40, options: [{ id: 'a', name: 'A', points: 7 }] });
    expect(calculateUnitPoints(unit)).toBe(40);
    expect(calculateUnitPoints(unit, ['a'])).toBe(47);
  });

  it('prices a missing composition at the unit minimum, not at zero', () => {
    expect(calculateUnitPoints(squad())).toBe(80);
  });
});

describe('getUnitMinModels', () => {
  it('is the smallest tier total', () => {
    expect(getUnitMinModels(squad())).toBe(5);
  });

  it('is the cheapest-first smallest tier regardless of order', () => {
    const unit = squad({ pointTiers: [...squad().pointTiers!].reverse() });
    expect(getUnitMinModels(unit)).toBe(5);
  });

  it('sums group minimums when there are no tiers', () => {
    const unit = makeUnit({
      modelGroups: { boss: group('boss', 1, 1), grunt: group('grunt', 3, 9) },
    });
    expect(getUnitMinModels(unit)).toBe(4);
  });

  it('is never below 1', () => {
    expect(getUnitMinModels(makeUnit())).toBe(1);
    const zeroGroups = makeUnit({ modelGroups: { grunt: group('grunt', 0, 5) } });
    expect(getUnitMinModels(zeroGroups)).toBe(1);
  });

  it('ignores malformed and empty tiers', () => {
    const unit = squad({
      pointTiers: [
        { composition: { boss: 0, grunt: 0 }, points: 1 },
        { composition: { boss: -1, grunt: 3 }, points: 2 },
        { composition: { boss: NaN, grunt: 3 }, points: 3 },
        { composition: { boss: 1, grunt: 6 }, points: 120 },
      ],
    });
    expect(getUnitMinModels(unit)).toBe(7);
  });
});

describe('getUnitModelCeiling', () => {
  it('is the largest tier total', () => {
    expect(getUnitModelCeiling(squad())).toBe(10);
  });

  it('is undefined without tiers', () => {
    expect(getUnitModelCeiling(makeUnit())).toBeUndefined();
    expect(getUnitModelCeiling(makeUnit({ pointTiers: [] }))).toBeUndefined();
  });

  it('does not throw for a tier whose composition is null, and ignores that tier', () => {
    const unit = squad({
      pointTiers: [
        { composition: null as unknown as Record<string, number>, points: 1 },
        ...squad().pointTiers!,
      ],
    });
    expect(() => getUnitModelCeiling(unit)).not.toThrow();
    expect(getUnitModelCeiling(unit)).toBe(10);
  });

  it('is undefined when every tier is malformed', () => {
    const unit = squad({
      pointTiers: [{ composition: null as unknown as Record<string, number>, points: 1 }],
    });
    expect(getUnitModelCeiling(unit)).toBeUndefined();
  });
});

describe('normalizeModelGroupComposition', () => {
  it('returns {} when the unit has no model groups', () => {
    expect(normalizeModelGroupComposition(makeUnit(), { x: 3 })).toEqual({});
  });

  it('starts missing groups at the group minimum and keeps valid counts', () => {
    const unit = squad();
    expect(normalizeModelGroupComposition(unit, undefined)).toEqual({ boss: 1, grunt: 4 });
    expect(normalizeModelGroupComposition(unit, { boss: 1, grunt: 7 })).toEqual({
      boss: 1,
      grunt: 7,
    });
  });

  it('floors fractional counts', () => {
    expect(normalizeModelGroupComposition(squad(), { boss: 1, grunt: 6.9 })).toEqual({
      boss: 1,
      grunt: 6,
    });
  });

  it('clamps counts to the group min and max (negatives, huge values, NaN)', () => {
    const unit = squad();
    expect(normalizeModelGroupComposition(unit, { boss: 5, grunt: 1e9 })).toEqual({
      boss: 1,
      grunt: 9,
    });
    expect(normalizeModelGroupComposition(unit, { boss: -3, grunt: -1 })).toEqual({
      boss: 1,
      grunt: 4,
    });
    expect(normalizeModelGroupComposition(unit, { boss: 1, grunt: NaN })).toEqual({
      boss: 1,
      grunt: 4,
    });
  });

  it('drops unknown keys', () => {
    const result = normalizeModelGroupComposition(squad(), { boss: 1, grunt: 5, ghost: 3 });
    expect(Object.keys(result).sort()).toEqual(['boss', 'grunt']);
  });

  it('raises the total to the unit minimum when every group allows 0', () => {
    const unit = makeUnit({
      modelGroups: { a: group('a', 0, 5), b: group('b', 0, 5) },
      pointTiers: [{ composition: { a: 3, b: 2 }, points: 100 }],
    });
    const result = normalizeModelGroupComposition(unit, { a: 0, b: 0 });
    expect(result.a + result.b).toBe(5);
    expect(result.a).toBeLessThanOrEqual(5);
    expect(result.b).toBeLessThanOrEqual(5);
  });

  it('never lowers a unit that is already large enough', () => {
    expect(normalizeModelGroupComposition(squad(), { boss: 1, grunt: 8 })).toEqual({
      boss: 1,
      grunt: 8,
    });
  });

  it('does not throw for a tier whose composition is null (7.10 suspect)', () => {
    const unit = squad({
      pointTiers: [
        ...squad().pointTiers!,
        { composition: null as unknown as Record<string, number>, points: 1 },
      ],
    });
    expect(() => normalizeModelGroupComposition(unit, { boss: 1, grunt: 5 })).not.toThrow();
  });
});

describe('applyModelGroupDelta', () => {
  it('does not throw for a tier whose composition is null, and still enforces the ceiling', () => {
    const unit = squad({
      composition: { boss: 1, grunt: 8 },
      pointTiers: [
        ...squad().pointTiers!,
        { composition: null as unknown as Record<string, number>, points: 1 },
      ],
    });
    const grunt = unit.modelGroups!.grunt;
    expect(() => applyModelGroupDelta(unit, grunt, 1)).not.toThrow();
    expect(applyModelGroupDelta(unit, grunt, 1)).toEqual({ boss: 1, grunt: 9 });
    // Already at the 10-model ceiling from the valid tiers: no further growth.
    const full = { ...unit, composition: { boss: 1, grunt: 9 } };
    expect(applyModelGroupDelta(full, grunt, 1)).toEqual({ boss: 1, grunt: 9 });
  });

  it('adds and removes one model', () => {
    const unit = squad({ composition: { boss: 1, grunt: 6 } });
    expect(applyModelGroupDelta(unit, unit.modelGroups!.grunt, 1)).toEqual({ boss: 1, grunt: 7 });
    expect(applyModelGroupDelta(unit, unit.modelGroups!.grunt, -1)).toEqual({ boss: 1, grunt: 5 });
  });

  it('never goes below the group minimum or the unit minimum', () => {
    const unit = squad({ composition: { boss: 1, grunt: 4 } });
    expect(applyModelGroupDelta(unit, unit.modelGroups!.grunt, -1)).toEqual({ boss: 1, grunt: 4 });
    expect(applyModelGroupDelta(unit, unit.modelGroups!.boss, -1)).toEqual({ boss: 1, grunt: 4 });
  });

  it('never goes above the group maximum', () => {
    const unit = squad({ composition: { boss: 1, grunt: 9 } });
    expect(applyModelGroupDelta(unit, unit.modelGroups!.grunt, 1)).toEqual({ boss: 1, grunt: 9 });
    expect(applyModelGroupDelta(unit, unit.modelGroups!.grunt, 50)).toEqual({ boss: 1, grunt: 9 });
  });

  it('never pushes the total above the pointTiers ceiling', () => {
    // Groups alone allow 6 + 4 = 10 + 1; tiers stop at 10 models.
    const unit = makeUnit({
      modelGroups: { boss: group('boss', 1, 1), a: group('a', 4, 9), b: group('b', 0, 2) },
      pointTiers: [
        { composition: { boss: 1, a: 4, b: 0 }, points: 80 },
        { composition: { boss: 1, a: 9, b: 0 }, points: 160 },
      ],
      composition: { boss: 1, a: 9, b: 0 },
    });
    expect(applyModelGroupDelta(unit, unit.modelGroups!.b, 1)).toEqual({ boss: 1, a: 9, b: 0 });
  });

  it('does not take a unit whose groups all allow 0 below its tier minimum', () => {
    const unit = makeUnit({
      modelGroups: { a: group('a', 0, 5), b: group('b', 0, 5) },
      pointTiers: [{ composition: { a: 3, b: 2 }, points: 100 }],
      composition: { a: 3, b: 2 },
    });
    const next = applyModelGroupDelta(unit, unit.modelGroups!.a, -5);
    expect(next.a + next.b).toBe(5);
  });
});

describe('getSafeUnitPoints', () => {
  const withTotal = (totalPoints: unknown, basePoints = 30): Unit =>
    makeUnit({ basePoints, totalPoints: totalPoints as number });

  it('returns a finite number >= 0 for bad totals', () => {
    const bad: unknown[] = [NaN, -5, Infinity, undefined, '120', null, {}];
    for (const value of bad) {
      const result = getSafeUnitPoints(withTotal(value));
      expect(Number.isFinite(result)).toBe(true);
      expect(result).toBeGreaterThanOrEqual(0);
    }
  });

  it('falls back to basePoints, then 0', () => {
    expect(getSafeUnitPoints(withTotal(NaN, 30))).toBe(30);
    expect(getSafeUnitPoints(withTotal('120', 30))).toBe(30);
    expect(getSafeUnitPoints(withTotal(undefined, NaN))).toBe(0);
  });

  it('keeps a legitimate 0 instead of substituting basePoints', () => {
    expect(getSafeUnitPoints(withTotal(0, 30))).toBe(0);
  });

  it('uses a valid totalPoints as is', () => {
    expect(getSafeUnitPoints(withTotal(95, 30))).toBe(95);
  });
});

describe('calculateArmyPoints', () => {
  it('is 0 for no units', () => {
    expect(calculateArmyPoints([])).toBe(0);
  });

  it('sums unit totals, treating bad totals safely', () => {
    const units = [
      makeUnit({ totalPoints: 100 }),
      makeUnit({ totalPoints: 0, basePoints: 99 }),
      makeUnit({ totalPoints: NaN, basePoints: 25 }),
      makeUnit({ totalPoints: -10, basePoints: 5 }),
    ];
    expect(calculateArmyPoints(units)).toBe(130);
  });
});

describe('createArmyUnit', () => {
  const catalogueUnit = (): Unit => squad({ id: 'catalogue-squad', faction: 'Orks' });

  it('records the catalogue id as datasheetId and replaces id with a fresh instance id', () => {
    const catalogue = catalogueUnit();
    const armyUnit = createArmyUnit(catalogue);
    expect(armyUnit.datasheetId).toBe('catalogue-squad');
    expect(armyUnit.id).toMatch(/^[a-z0-9]{8}$/);
    expect(createArmyUnit(catalogue).id).not.toBe(armyUnit.id);
  });

  it('records the unit faction as the roster', () => {
    expect(createArmyUnit(catalogueUnit()).roster).toBe('Orks');
  });

  it('gives a chapter unit from composeChapterRoster the chapter name as its roster', () => {
    const baseUnit = makeUnit({ id: 'base-squad', faction: 'Space Marines' });
    const [stamped] = composeChapterRoster([baseUnit], [], [], 'Blood Angels');
    const armyUnit = createArmyUnit(stamped);
    expect(armyUnit.roster).toBe('Blood Angels');
    expect(armyUnit.datasheetId).toBe('base-squad');
  });

  it('keeps the datasheet and roster when the unit is copied the way duplicate does', () => {
    const copy: Unit = { ...createArmyUnit(catalogueUnit()), id: 'another-instance' };
    expect(copy.datasheetId).toBe('catalogue-squad');
    expect(copy.roster).toBe('Orks');
  });

  it('leaves the rest of the unit as before: composition at the minimum, price, options, quantity', () => {
    const catalogue = squad({ id: 'catalogue-squad', faction: 'Orks' });
    const armyUnit = createArmyUnit(catalogue, ['opt-1'], 3);
    expect(armyUnit.composition).toEqual({ boss: 1, grunt: 4 });
    expect(armyUnit.totalPoints).toBe(
      calculateUnitPoints({ ...catalogue, composition: { boss: 1, grunt: 4 } }, ['opt-1'])
    );
    expect(armyUnit.totalPoints).toBe(80);
    expect(armyUnit.selectedOptions).toEqual(['opt-1']);
    expect(armyUnit.quantity).toBe(3);
    expect(armyUnit.name).toBe(catalogue.name);
    expect(armyUnit.faction).toBe('Orks');
    expect(armyUnit.modelGroups).toBe(catalogue.modelGroups);
  });

  it('does not change the catalogue unit it is given', () => {
    const catalogue = catalogueUnit();
    const before = JSON.stringify(catalogue);
    createArmyUnit(catalogue, ['x'], 2);
    expect(JSON.stringify(catalogue)).toBe(before);
  });
});

describe.runIf(HAS_REAL_DATA)('composition bounds with limit modifiers (task 6.9b)', () => {
  let sternguardSheet: Unit;
  let scoutSheet: Unit;
  beforeAll(() => {
    sternguardSheet = spaceMarines.find((u) => u.id === 'sternguard-veteran-squad') as Unit;
    scoutSheet = spaceMarines.find((u) => u.id === 'scout-squad') as Unit;
  });
  const SPECIAL = 'sternguard-veteran-w-special-weapon';
  const BOLT = 'sternguard-veteran-w-bolt-rifle';
  const sgt = 'sternguard-veteran-sergeant';
  const COMBI = 'sternguard-veteran-w-combi-weapon';

  /** The squad at `models` models with `specials` special weapon veterans. */
  const squadOf = (models: number, specials: number, extra: Partial<Unit> = {}): Unit => ({
    ...sternguardSheet,
    composition: {
      [sgt]: 1,
      [BOLT]: models - 1 - specials,
      [SPECIAL]: specials,
      [COMBI]: 0,
    },
    ...extra,
  });
  const special = (unit: Unit): ModelGroup => unit.modelGroups![SPECIAL];
  const boundsAt = (models: number, specials = 1) => {
    const unit = squadOf(models, specials);
    return getModelGroupBounds(unit, special(unit), unit.composition!);
  };

  it('reads the special weapon veteran maximum as 1 at 9 models, 2 at exactly 10, 1 at 11', () => {
    expect(boundsAt(9).max).toBe(1);
    expect(boundsAt(10).max).toBe(2);
    expect(boundsAt(11).max).toBe(1);
    expect(boundsAt(10).min).toBe(0);
  });

  it('reads the raw bounds for a group without modifiers', () => {
    const unit = squadOf(10, 1);
    expect(getModelGroupBounds(unit, unit.modelGroups![BOLT], unit.composition!)).toEqual({
      min: 0,
      max: 9,
    });
  });

  it('allows a second special weapon veteran when the click reaches 10 models', () => {
    const nine = squadOf(9, 1);
    const next = applyModelGroupDelta(nine, special(nine), 1);
    expect(next[SPECIAL]).toBe(2);
    expect(Object.values(next).reduce((a, b) => a + b, 0)).toBe(10);
  });

  it('refuses the second special weapon veteran at 6 models (the maximum stays 1)', () => {
    const six = squadOf(6, 1);
    expect(applyModelGroupDelta(six, special(six), 1)[SPECIAL]).toBe(1);
  });

  it('refuses it at the ceiling, where the total of 10 is already reached', () => {
    const ten = squadOf(10, 1);
    expect(applyModelGroupDelta(ten, special(ten), 1)[SPECIAL]).toBe(1);
  });

  it('keeps two special weapon veterans when another group drops the squad to 9, and lets them be removed', () => {
    const ten = squadOf(10, 2);
    const nine = applyModelGroupDelta(ten, ten.modelGroups![BOLT], -1);
    expect(nine[SPECIAL]).toBe(2);
    expect(nine[BOLT]).toBe(6);
    const stored = { ...ten, composition: nine };
    expect(applyModelGroupDelta(stored, special(stored), 1)[SPECIAL]).toBe(2); // not above the limit
    expect(applyModelGroupDelta(stored, special(stored), -1)[SPECIAL]).toBe(1); // coming back is allowed
  });

  it('does not clamp the second special weapon veteran away at load, at 10 models or at 9', () => {
    expect(
      normalizeModelGroupComposition(squadOf(10, 2), squadOf(10, 2).composition)[SPECIAL]
    ).toBe(2);
    expect(normalizeModelGroupComposition(squadOf(9, 2), squadOf(9, 2).composition)[SPECIAL]).toBe(
      2
    );
    expect(
      normalizeModelGroupComposition(squadOf(10, 2), {
        ...squadOf(10, 2).composition,
        [SPECIAL]: 40,
      })[SPECIAL]
    ).toBe(2);
  });

  it('uses the effective minimum: Scout Squad boltgun scouts may go to 0', () => {
    const base = normalizeModelGroupComposition(scoutSheet, undefined);
    const scouts = { ...scoutSheet, composition: { ...base, 'scouts-w-astartes-shotgun': 4 } };
    const boltguns = scouts.modelGroups!['scouts-w-boltgun'];
    expect(getModelGroupBounds(scouts, boltguns, scouts.composition).min).toBe(0);
    expect(applyModelGroupDelta(scouts, boltguns, -1)['scouts-w-boltgun']).toBe(3);
    // The unit floor still holds: the squad is never below its smallest tier (5 models).
    const floor = { ...scoutSheet, composition: { ...base, 'scouts-w-boltgun': 4 } };
    expect(
      applyModelGroupDelta(floor, floor.modelGroups!['scouts-w-boltgun'], -1)['scouts-w-boltgun']
    ).toBe(4);
  });

  it('keeps a unit without modifiers exactly as before: counters stop at min and max', () => {
    const unit = squad();
    expect(
      applyModelGroupDelta(
        { ...unit, composition: { boss: 1, grunt: 9 } },
        unit.modelGroups!.grunt,
        1
      ).grunt
    ).toBe(9);
    expect(
      applyModelGroupDelta(
        { ...unit, composition: { boss: 1, grunt: 4 } },
        unit.modelGroups!.grunt,
        -1
      ).grunt
    ).toBe(4);
  });

  it('prices by pointTiers only, whatever the effective bounds', () => {
    const ten = squadOf(10, 2);
    expect(resolveModelGroupPoints(ten, ten.composition!)).toBe(200);
    expect(resolveModelGroupPoints(squadOf(9, 2), squadOf(9, 2).composition!)).toBe(200);
    expect(resolveModelGroupPoints(squadOf(5, 0), squadOf(5, 0).composition!)).toBe(100);
  });
});

describe.runIf(HAS_REAL_DATA)('moveModel (task 8.03)', () => {
  let sternguard: Unit;
  beforeAll(() => {
    sternguard = spaceMarines.find((u) => u.id === 'sternguard-veteran-squad') as Unit;
  });
  const SGT = 'sternguard-veteran-sergeant';
  const BOLT = 'sternguard-veteran-w-bolt-rifle';
  const SPECIAL = 'sternguard-veteran-w-special-weapon';
  const COMBI = 'sternguard-veteran-w-combi-weapon';
  const at = (models: number, specials: number): Record<string, number> => ({
    [SGT]: 1,
    [BOLT]: models - 1 - specials,
    [SPECIAL]: specials,
    [COMBI]: 0,
  });
  const total = (c: Record<string, number>): number => Object.values(c).reduce((a, b) => a + b, 0);

  it('moves one model inside a type and keeps the total', () => {
    const before = at(10, 0);
    const after = moveModel(sternguard, before, BOLT, COMBI);
    expect(after).toEqual({ ...before, [BOLT]: 8, [COMBI]: 1 });
    expect(total(after)).toBe(total(before));
    expect(before[BOLT]).toBe(9);
  });

  it('reads the effective maximum before or after the move: a second special weapon at exactly 10', () => {
    const one = at(10, 1);
    expect(moveModel(sternguard, one, BOLT, SPECIAL)[SPECIAL]).toBe(2);
    const two = at(10, 2);
    expect(moveModel(sternguard, two, BOLT, SPECIAL)).toBe(two);
  });

  it('refuses a second special weapon at 9 models, where the maximum is 1', () => {
    const nine = at(9, 1);
    expect(moveModel(sternguard, nine, BOLT, SPECIAL)).toBe(nine);
  });

  it('refuses a move into a group that is full or out of a group with no model', () => {
    const full = at(10, 0);
    const combiFull = { ...full, [BOLT]: 0, [COMBI]: 9 };
    expect(moveModel(sternguard, combiFull, BOLT, COMBI)).toBe(combiFull);
    expect(moveModel(sternguard, combiFull, SPECIAL, COMBI)).toBe(combiFull);
  });

  it('refuses a move out of a group at its minimum', () => {
    const squadSheet = squad();
    const withTypes: Unit = {
      ...squadSheet,
      modelGroups: {
        boss: { ...squadSheet.modelGroups!.boss, typeId: 'a' },
        grunt: { ...squadSheet.modelGroups!.grunt, typeId: 'a' },
      },
    };
    const atMin = { boss: 1, grunt: 4 };
    expect(moveModel(withTypes, atMin, 'boss', 'grunt')).toBe(atMin);
    expect(moveModel(withTypes, atMin, 'grunt', 'boss')).toBe(atMin);
  });

  it('refuses a move between types, to the same group, with unknown ids, or without typeId', () => {
    const c = at(10, 0);
    expect(moveModel(sternguard, c, BOLT, SGT)).toBe(c);
    expect(moveModel(sternguard, c, BOLT, BOLT)).toBe(c);
    expect(moveModel(sternguard, c, BOLT, 'nope')).toBe(c);
    expect(moveModel(sternguard, c, 'constructor', COMBI)).toBe(c);
    const plain = squad();
    const sc = { boss: 1, grunt: 6 };
    expect(moveModel(plain, sc, 'grunt', 'boss')).toBe(sc);
    expect(moveModel({ ...sternguard, modelGroups: undefined }, c, BOLT, COMBI)).toBe(c);
  });

  it('refuses a move past the range a group can ever take (Sword Brethren second claws)', () => {
    // Two stacked "+1" maximums make the effective limit 2 at 10 models, but the potential
    // maximum, which load clamps to, is 1: a count of 2 would not survive a save.
    const sword = (blackTemplars as unknown as Unit[]).find(
      (u) => u.id === 'sword-brethren-squad'
    ) as Unit;
    const c = { 'sword-brother': 9, 'sword-brother-w-twin-lightning-claws': 1 };
    expect(moveModel(sword, c, 'sword-brother', 'sword-brother-w-twin-lightning-claws')).toBe(c);
    const none = { 'sword-brother': 10, 'sword-brother-w-twin-lightning-claws': 0 };
    expect(moveModel(sword, none, 'sword-brother', 'sword-brother-w-twin-lightning-claws')).toEqual(
      { 'sword-brother': 9, 'sword-brother-w-twin-lightning-claws': 1 }
    );
  });

  it('never throws on hostile counts', () => {
    const hostile = { [SGT]: 1, [BOLT]: NaN, [SPECIAL]: -3, [COMBI]: Infinity };
    expect(() => moveModel(sternguard, hostile, BOLT, COMBI)).not.toThrow();
    expect(moveModel(sternguard, hostile, BOLT, COMBI)).toBe(hostile);
  });
});

describe('describeUnitComposition (task 8.04: counted by model type)', () => {
  const real = (roster: unknown, id: string): Unit =>
    (roster as Unit[]).find((u) => u.id === id) as Unit;
  let sternguard: Unit;
  beforeAll(() => {
    if (!HAS_REAL_DATA) return;
    sternguard = createArmyUnit(real(spaceMarines, 'sternguard-veteran-squad'));
  });
  const BOLT = 'sternguard-veteran-w-bolt-rifle';
  const SGT = 'sternguard-veteran-sergeant';
  const SPECIAL = 'sternguard-veteran-w-special-weapon';
  const COMBI = 'sternguard-veteran-w-combi-weapon';

  it.runIf(HAS_REAL_DATA)('sums the loadout groups of one type (Sternguard at 5, 9 and 10)', () => {
    expect(describeUnitComposition(sternguard)).toBe(
      '4x Sternguard Veteran, 1x Sternguard Veteran Sergeant'
    );
    const nine: Unit = {
      ...sternguard,
      composition: { [BOLT]: 6, [SGT]: 1, [SPECIAL]: 1, [COMBI]: 1 },
    };
    expect(describeUnitComposition(nine)).toBe(
      '8x Sternguard Veteran, 1x Sternguard Veteran Sergeant'
    );
    const ten: Unit = {
      ...sternguard,
      composition: { [BOLT]: 5, [SGT]: 1, [SPECIAL]: 2, [COMBI]: 2 },
    };
    expect(describeUnitComposition(ten)).toBe(
      '9x Sternguard Veteran, 1x Sternguard Veteran Sergeant'
    );
  });

  it.runIf(HAS_REAL_DATA)('leaves out a type whose models are all zero', () => {
    const unit: Unit = {
      ...sternguard,
      composition: { [BOLT]: 0, [SGT]: 1, [SPECIAL]: 0, [COMBI]: 4 },
    };
    expect(describeUnitComposition(unit)).toBe(
      '4x Sternguard Veteran, 1x Sternguard Veteran Sergeant'
    );
  });

  it.runIf(HAS_REAL_DATA)('counts Battle Sisters by type over their four loadout groups', () => {
    const sisters = createArmyUnit(real(adeptaSororitas, 'battle-sisters-squad'));
    const composition: Record<string, number> = {
      'sister-superior': 1,
      'battle-sister': 5,
      'battle-sister-w-simulacrum-imperialis': 1,
      'battle-sister-w-special-or-heavy-weapon': 2,
      'battle-sister-w-special-weapon': 1,
    };
    expect(describeUnitComposition({ ...sisters, composition })).toBe(
      '1x Sister Superior, 9x Battle Sister'
    );
  });

  it('treats a group without typeId as its own type, under its own name', () => {
    const unit = makeUnit({
      composition: { boss: 1, grunt: 4 },
      modelGroups: {
        boss: group('boss', 1, 1),
        grunt: { ...group('grunt', 0, 9), typeId: 'grunt', typeName: 'Grunt' },
        grunt2: {
          ...group('grunt2', 0, 5),
          name: 'Grunt w/ Axe',
          typeId: 'grunt',
          typeName: 'Grunt',
        },
        loner: { ...group('loner', 0, 5), name: 'Loner' },
      },
    });
    expect(
      describeUnitComposition({ ...unit, composition: { boss: 1, grunt: 3, grunt2: 2, loner: 1 } })
    ).toBe('1x boss, 5x Grunt, 1x Loner');
  });

  it('adds up two types that show the same name, at the place of the first', () => {
    const unit = makeUnit({
      modelGroups: {
        a: { ...group('a', 0, 9), typeId: 'hero', typeName: 'Hero' },
        boss: group('boss', 1, 1),
        b: { ...group('b', 0, 9), typeId: 'hero-2', typeName: 'Hero' },
      },
    });
    expect(describeUnitComposition({ ...unit, composition: { a: 1, boss: 1, b: 2 } })).toBe(
      '3x Hero, 1x boss'
    );
    expect(describeUnitComposition({ ...unit, composition: { a: 0, boss: 1, b: 2 } })).toBe(
      '2x Hero, 1x boss'
    );
  });

  it.runIf(HAS_REAL_DATA)("reads Hell's Last as one entry for its four same-named heroes", () => {
    const sheet = real(loadRealFactionSync('astra-militarum'), 'hells-last-legends');
    expect(describeUnitComposition(createArmyUnit(sheet))).toBe("1x Minka Lesk, 4x Lesk's Hero");
  });

  it('does not merge a typeId with a group id of the same text', () => {
    const unit = makeUnit({
      modelGroups: {
        boss: group('boss', 1, 1),
        grunt: { ...group('grunt', 0, 9), name: 'Plain Grunt' },
        other: { ...group('other', 0, 9), typeId: 'grunt', typeName: 'Typed Grunt' },
      },
    });
    expect(describeUnitComposition({ ...unit, composition: { boss: 1, grunt: 2, other: 3 } })).toBe(
      '1x boss, 2x Plain Grunt, 3x Typed Grunt'
    );
  });

  it('names the types when no models are selected', () => {
    const unit = makeUnit({
      modelGroups: {
        a: { ...group('a', 0, 0), name: 'A w/ Axe', typeId: 't', typeName: 'Tough' },
        b: { ...group('b', 0, 0), name: 'B w/ Bat', typeId: 't', typeName: 'Tough' },
        c: { ...group('c', 0, 0), name: 'Cee' },
      },
      composition: {},
    });
    // No group has room, so the unit minimum cannot raise any count.
    expect(describeUnitComposition(unit)).toBe('No models selected (choose from: Tough, Cee)');
  });

  it('counts a unit with no model groups by its quantity', () => {
    expect(describeUnitComposition(makeUnit({ quantity: 3 }))).toBe('3x Test Unit Models');
    expect(describeUnitComposition(makeUnit())).toBe('1x Test Unit Models');
  });
});

describe('a unit with no modelGroups (task 15.02)', () => {
  const tester = (unitsJson as unknown as Unit[])[0];

  it('keeps its price, text and flat stats', () => {
    const unit = createArmyUnit(tester);
    expect(unit.totalPoints).toBe(2500);
    expect(calculateUnitPoints(unit)).toBe(2500);
    expect(getUnitPickerPrice(tester)).toBe(2500);
    expect(describeUnitComposition(unit)).toBe('1x Max Point Tester Models');
    expect(getDisplayStats(unit)).toBe(tester.stats);
  });

  it('is priced from basePoints whatever its quantity or composition', () => {
    const unit = { ...createArmyUnit(tester), quantity: 7, composition: { Anything: 30 } };
    expect(calculateUnitPoints(unit)).toBe(2500);
    expect(describeUnitComposition(unit)).toBe('7x Max Point Tester Models');
  });

  it('never shows the counts of a placeholder, hostile ones included', () => {
    const composition = { Bad: -2, Frac: 2.9, Huge: 1e9, Text: 'x', Nan: NaN } as unknown;
    const stub = makeUnit({
      missingDatasheet: true,
      basePoints: 0,
      composition: composition as Record<string, number>,
    });
    expect(describeUnitComposition(stub)).toBe('1x Test Unit Models');
    expect(calculateUnitPoints(stub)).toBe(0);
  });
});

describe('generateArmyUnitId (task 15.10)', () => {
  afterEach(() => {
    vi.restoreAllMocks();
    vi.unstubAllGlobals();
  });

  it('makes 1,000 distinct 8-character ids in a tight loop, within one millisecond or not', () => {
    vi.spyOn(Date, 'now').mockReturnValue(1_766_350_000_000);
    const ids = Array.from({ length: 1000 }, () => generateArmyUnitId());
    expect(new Set(ids).size).toBe(1000);
    expect(ids.every((id) => /^[a-z0-9]{8}$/.test(id))).toBe(true);
  });

  it('draws again when the same id comes up twice', () => {
    vi.spyOn(Math, 'random')
      .mockReturnValueOnce(0)
      .mockReturnValueOnce(0)
      .mockReturnValue(1 - Number.EPSILON);
    expect(generateArmyUnitId()).toBe('00000000');
    expect(generateArmyUnitId()).toBe('zzzzzzzz');
  });

  it('needs no secure context: it works with no crypto at all', () => {
    vi.stubGlobal('crypto', undefined);
    expect(generateArmyUnitId()).toMatch(/^[a-z0-9]{8}$/);
  });
});

describe('paid wargear (made-up unit)', () => {
  // The default unit: 3 walkers and the chief at 100, 4 Glow Lamps at 2, 3 Prism Guns at 5.
  const DEFAULT_TOTAL = 123;

  it('charges every default copy, on the unit, the added unit and the picker', () => {
    const unit = createArmyUnit(paidUnit());
    expect(calculateUnitWargearPoints(unit)).toBe(4 * 2 + 3 * 5);
    expect(calculateUnitPoints(unit)).toBe(DEFAULT_TOTAL);
    expect(unit.totalPoints).toBe(DEFAULT_TOTAL);
    expect(getUnitPickerPrice(paidUnit())).toBe(DEFAULT_TOTAL);
  });

  it('counts an item as the type screen does, over model groups and model types', () => {
    const unit: Unit = {
      ...paidUnit(),
      composition: { [WALKER]: 2, [HOOK]: 2, [SHIELD]: 1, [CHIEF]: 1 },
      wargear: {
        [WALKER]: { 'flat-gun': 1 },
        [CHIEF]: { 'star-blade': 1, 'bone-charm': 2, 'salt-charm': 1 },
      },
    };
    const composition = unit.composition as Record<string, number>;
    const effective = effectiveWargear(unit, composition, unit.wargear);
    const expected: Record<string, number> = {};
    getModelTypes(unit).forEach((type) => {
      buildItems(unit, type).forEach((item) => {
        const n = countItem(item, composition, effective);
        if (n > 0) expected[item.key] = (expected[item.key] ?? 0) + n;
      });
    });
    expect(expected).toEqual({
      'glow lamp': 6,
      'prism gun': 4,
      'flat gun': 1,
      'ember hook': 2,
      'dawn shield': 1,
      'star blade': 1,
      'bone charm': 2,
      'salt charm': 1,
    });
    expect(Object.fromEntries(countUnitItems(unit, composition, effective))).toEqual(expected);
    expect(calculateUnitWargearPoints(unit)).toBe(
      6 * 2 + 4 * 5 + 2 * 10 + 1 * 7 + 1 * 15 + 2 * 1 + 1 * 3
    );
  });

  it('prices the normalised composition, not the stored one', () => {
    // One walker stored: load raises it to the unit's minimum of 3 walkers and the chief.
    const short: Unit = { ...paidUnit(), composition: { [WALKER]: 1 } };
    expect(calculateUnitWargearPoints(short)).toBe(4 * 2 + 3 * 5);
  });

  it('is 0 without `wargearPoints`, and for a unit without model groups', () => {
    const free = createArmyUnit({ ...paidUnit(), wargearPoints: undefined });
    expect(calculateUnitWargearPoints(free)).toBe(0);
    expect(free.totalPoints).toBe(100);
    const flat = makeUnit({ wargearPoints: { 'glow lamp': 2 } });
    expect(calculateUnitWargearPoints(flat)).toBe(0);
    expect(calculateUnitPoints(flat)).toBe(50);
  });

  it('counts a price that is not a finite number of 0 or more as 0', () => {
    [Number.NaN, -5, Number.POSITIVE_INFINITY, '5', null, undefined, {}].forEach((bad) => {
      const prices = { 'glow lamp': bad, 'prism gun': 5 } as unknown as Record<string, number>;
      expect(createArmyUnit(paidUnit(prices)).totalPoints).toBe(100 + 3 * 5);
    });
    expect(createArmyUnit(paidUnit({ 'glow lamp': 0 })).totalPoints).toBe(100);
  });

  it('never reads a price from an object’s own prototype', () => {
    const unit = paidUnit({});
    expect(getItemPrice(unit, 'constructor')).toBeUndefined();
    expect(getItemPrice(unit, 'to string')).toBeUndefined();
  });
});

describe('the weapon step of a [Crucible] character', () => {
  // The made-up hero: tier 50, one free weapon, then 7 each; the cannon has its own price of 20.
  const points = (...ids: string[]): number => calculateUnitPoints(heroWith(...ids));

  it('charges nothing up to the free weapons and the step for each one beyond', () => {
    expect(points()).toBe(50);
    expect(points('knife')).toBe(50);
    expect(points('knife', 'spear')).toBe(57);
    expect(points('knife', 'spear', 'great-blade')).toBe(64);
  });

  it('counts copies, not items', () => {
    const unit = heroWith();
    unit.wargear = { [HERO]: { knife: 3 } };
    expect(calculateUnitPoints(unit)).toBe(64);
  });

  it('gives a priced weapon its own price and no free place', () => {
    expect(points('cannon')).toBe(70);
    expect(points('cannon', 'knife')).toBe(70);
    expect(points('cannon', 'knife', 'spear')).toBe(77);
  });

  it('counts only the groups of the step', () => {
    expect(points('sky', 'drake', 'knife')).toBe(80);
  });

  it('charges a unit that has a step and no item prices', () => {
    const unit = { ...heroWith('knife', 'cannon'), wargearPoints: undefined };
    expect(calculateUnitPoints(unit)).toBe(57);
    expect(calculateUnitWargearPoints(unit)).toBe(7);
  });

  it('gives each model of a group its own free weapons', () => {
    const unit = heroWith();
    unit.modelGroups![HERO].maxQuantity = 2;
    unit.pointTiers = [{ composition: { [HERO]: 2 }, points: 90 }];
    unit.composition = { [HERO]: 2 };
    unit.wargear = { [HERO]: { knife: 2 } };
    expect(calculateUnitWargearPoints(unit)).toBe(0);
    unit.wargear = { [HERO]: { knife: 3 } };
    expect(calculateUnitWargearPoints(unit)).toBe(7);
  });
});

describe('getUsableTiers and getUnitPickerPrice (malformed tier guards)', () => {
  it('getUsableTiers rejects empty-model compositions, non-finite/non-number points, null, arrays, and non-objects', () => {
    const unit = makeUnit({
      pointTiers: [
        null as unknown as { composition: Record<string, number>; points: number },
        ['bad'] as unknown as { composition: Record<string, number>; points: number },
        'bad' as unknown as { composition: Record<string, number>; points: number },
        { composition: {}, points: 10 },
        { composition: { a: 0 }, points: 10 },
        { composition: { a: 5 }, points: NaN },
        { composition: { a: 5 }, points: Infinity },
        { composition: { a: 5 }, points: -Infinity },
        { composition: { a: 5 }, points: '100' as unknown as number },
        { composition: { a: 5 }, points: 0 },
        { composition: { a: 10 }, points: 120 },
      ],
    });
    expect(getUsableTiers(unit)).toEqual([
      { composition: { a: 5 }, points: 0 },
      { composition: { a: 10 }, points: 120 },
    ]);
  });

  it('getUnitPickerPrice survives null, [null], string pointTiers, empty-model tiers, and non-finite prices', () => {
    const cases: Array<{ unit: Unit; expected: number }> = [
      { unit: makeUnit({ basePoints: 45, pointTiers: null as unknown as [] }), expected: 45 },
      {
        unit: makeUnit({
          basePoints: 45,
          pointTiers: [null] as unknown as {
            composition: Record<string, number>;
            points: number;
          }[],
        }),
        expected: 45,
      },
      { unit: makeUnit({ basePoints: 45, pointTiers: 'bad' as unknown as [] }), expected: 45 },
      {
        unit: makeUnit({ basePoints: 45, pointTiers: [{ composition: {}, points: 10 }] }),
        expected: 45,
      },
      {
        unit: makeUnit({
          basePoints: 45,
          pointTiers: [
            { composition: { a: 5 }, points: NaN },
            { composition: { a: 5 }, points: Infinity },
          ],
        }),
        expected: 45,
      },
      {
        unit: makeUnit({
          basePoints: NaN,
          pointTiers: [{ composition: { a: 5 }, points: -Infinity }],
        }),
        expected: 0,
      },
      {
        unit: makeUnit({
          basePoints: 50,
          pointTiers: [
            { composition: { a: 5 }, points: 0 },
            { composition: { a: 10 }, points: 80 },
          ],
        }),
        expected: 0,
      },
      {
        unit: makeUnit({
          basePoints: 0,
          pointTiers: [],
        }),
        expected: 0,
      },
    ];
    for (const { unit, expected } of cases) {
      expect(() => getUnitPickerPrice(unit)).not.toThrow();
      expect(getUnitPickerPrice(unit)).toBe(expected);
    }
  });

  it('getUsableTiers rejects negative finite tier.points while preserving 0 and positive finite values', () => {
    const unit = makeUnit({
      pointTiers: [
        { composition: { a: 5 }, points: -1 },
        { composition: { a: 5 }, points: -10 },
        { composition: { a: 5 }, points: -0.5 },
        { composition: { a: 5 }, points: 0 },
        { composition: { a: 10 }, points: 95 },
      ],
    });
    expect(getUsableTiers(unit)).toEqual([
      { composition: { a: 5 }, points: 0 },
      { composition: { a: 10 }, points: 95 },
    ]);
  });

  it('getUnitPickerPrice ignores negative finite tier.points and never returns a negative price', () => {
    const cases: Array<{ unit: Unit; expected: number }> = [
      {
        unit: makeUnit({
          basePoints: 50,
          pointTiers: [
            { composition: { a: 5 }, points: -10 },
            { composition: { a: 10 }, points: 80 },
          ],
        }),
        expected: 80,
      },
      {
        unit: makeUnit({
          basePoints: 50,
          pointTiers: [
            { composition: { a: 5 }, points: -1 },
            { composition: { a: 5 }, points: 0 },
            { composition: { a: 10 }, points: 80 },
          ],
        }),
        expected: 0,
      },
      {
        unit: makeUnit({
          basePoints: 45,
          pointTiers: [
            { composition: { a: 5 }, points: -10 },
            { composition: { a: 10 }, points: -0.5 },
          ],
        }),
        expected: 45,
      },
      {
        unit: makeUnit({
          basePoints: -25,
          pointTiers: [{ composition: { a: 5 }, points: -10 }],
        }),
        expected: 0,
      },
    ];
    for (const { unit, expected } of cases) {
      const price = getUnitPickerPrice(unit);
      expect(price).toBeGreaterThanOrEqual(0);
      expect(price).toBe(expected);
    }
  });
});
