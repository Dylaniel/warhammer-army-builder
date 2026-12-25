import { describe, it, expect, vi } from 'vitest';
import type { Army, Unit } from '../types/army';
import {
  ARMY_LIMIT_MESSAGE,
  ARMY_POINTS_CEILING,
  CRUCIBLE_LIMIT_MESSAGE,
  MAX_ARMIES,
  MAX_CRUCIBLE_UNITS,
  appendImportedArmies,
  countArmyItems,
  countCrucibleUnits,
  describeFullList,
  getArmiesImportLimitError,
  getArmyChangeError,
  getArmyItemLimitError,
  getCrucibleLimitError,
  isArmyListFull,
  getArmyTotalPoints,
  getCeilingGrowthError,
  getPointsLimitError,
  keepWithinArmyLimits,
  keepWithinCeiling,
  wouldExceedCeiling,
} from './armyLimits';
import { appendUnitToCategory } from './armyCategories';
import { getEdition } from '../editions/registry';
import { HERO, crucibleUnit, heroWith } from './testCrucibleUnit';

const unit = (id: string, totalPoints: number): Unit => ({
  id,
  name: id,
  faction: 'Orks',
  role: 'TROOPS',
  basePoints: totalPoints,
  stats: {
    movement: 6,
    toughness: 4,
    save: '3+',
    wounds: 2,
    leadership: '6+',
    objectiveControl: 2,
  },
  options: [],
  weapons: [],
  abilities: [],
  totalPoints,
});

const army = (...points: number[]): Army => ({
  id: 'army-1',
  armyName: 'Test',
  edition: '10th',
  faction: 'Orks',
  detachment: 'War Horde',
  points: 2000,
  characters: [],
  battleline: points.map((p, i) => unit(`u${i}`, p)),
  dedicatedTransports: [],
  otherDatasheets: [],
  alliedUnits: [],
});

describe('ARMY_POINTS_CEILING', () => {
  it('is 4,000', () => {
    expect(ARMY_POINTS_CEILING).toBe(4000);
  });
});

describe('getPointsLimitError', () => {
  it('accepts whole numbers from 1 to 4,000', () => {
    for (const points of [1, 2000, 3999, 4000]) expect(getPointsLimitError(points)).toBeNull();
  });

  it('refuses 4,001 and above, naming the limit', () => {
    for (const points of [4001, 10000, Number.MAX_SAFE_INTEGER]) {
      expect(getPointsLimitError(points)).toBe('Points limit must be at most 4,000.');
    }
  });

  it('refuses 0, negatives, fractions and non-finite values', () => {
    for (const points of [0, -1, 1.5, 3999.5, NaN, Infinity, -Infinity]) {
      expect(getPointsLimitError(points)).toBe('Points must be a whole number of at least 1.');
    }
  });
});

describe('wouldExceedCeiling', () => {
  it('allows growth up to exactly 4,000', () => {
    expect(wouldExceedCeiling(3900, 3999)).toBe(false);
    expect(wouldExceedCeiling(3900, 4000)).toBe(false);
  });

  it('refuses growth to 4,001', () => {
    expect(wouldExceedCeiling(3900, 4001)).toBe(true);
  });

  it('lets an army over the ceiling shrink or stay the same', () => {
    expect(wouldExceedCeiling(4500, 4400)).toBe(false);
    expect(wouldExceedCeiling(4500, 4500)).toBe(false);
    expect(wouldExceedCeiling(4500, 4000)).toBe(false);
  });

  it('refuses an army over the ceiling growing, even by 1', () => {
    expect(wouldExceedCeiling(4500, 4501)).toBe(true);
    expect(wouldExceedCeiling(4500, 5000)).toBe(true);
  });

  it('allows any change well under the ceiling', () => {
    expect(wouldExceedCeiling(0, 100)).toBe(false);
    expect(wouldExceedCeiling(2500, 1000)).toBe(false);
  });
});

describe('getCeilingGrowthError', () => {
  it('is null when allowed and names the 4,000 limit and the new total when refused', () => {
    expect(getCeilingGrowthError(3900, 4000)).toBeNull();
    const message = getCeilingGrowthError(3900, 4001);
    expect(message).toContain('4,001');
    expect(message).toContain('4,000');
  });
});

describe('getArmyTotalPoints', () => {
  it('sums every category and treats bad prices as free', () => {
    const a = army(100, 200);
    a.characters = [unit('c', 50)];
    a.alliedUnits = [unit('a', 25), { ...unit('bad', 0), totalPoints: NaN, basePoints: NaN }];
    expect(getArmyTotalPoints(a)).toBe(375);
  });
});

describe('keepWithinCeiling', () => {
  it('returns the next army when it stays within the ceiling, including exactly 4,000', () => {
    const prev = army(3900);
    const next = army(3900, 100);
    expect(keepWithinCeiling(prev, next)).toBe(next);
  });

  it('returns the previous army, unchanged, when the next one grows past the ceiling', () => {
    const prev = army(3900);
    const next = army(3900, 101);
    expect(keepWithinCeiling(prev, next)).toBe(prev);
  });

  it('lets an army already at 4,500 shrink or stay the same but not grow', () => {
    const prev = army(4500);
    expect(keepWithinCeiling(prev, army(4400))).not.toBe(prev);
    const same = army(4500);
    expect(keepWithinCeiling(prev, same)).toBe(same);
    expect(keepWithinCeiling(prev, army(4500, 1))).toBe(prev);
  });
});

describe('isArmyListFull', () => {
  it('is false below the maximum and true at and above it', () => {
    expect(MAX_ARMIES).toBe(10);
    expect(isArmyListFull(0)).toBe(false);
    expect(isArmyListFull(MAX_ARMIES - 1)).toBe(false);
    expect(isArmyListFull(MAX_ARMIES)).toBe(true);
    expect(isArmyListFull(MAX_ARMIES + 1)).toBe(true);
  });

  it('has a message that starts with the wording the Create button uses', () => {
    expect(ARMY_LIMIT_MESSAGE).toMatch(/^Army limit reached \(10\)/);
  });
});

describe('getArmiesImportLimitError', () => {
  it('returns null when current + incoming fit within MAX_ARMIES', () => {
    expect(getArmiesImportLimitError(0, 10)).toBeNull();
    expect(getArmiesImportLimitError(5, 5)).toBeNull();
    expect(getArmiesImportLimitError(0, 1)).toBeNull();
  });

  it('refuses when incomingCount alone exceeds MAX_ARMIES', () => {
    const error = getArmiesImportLimitError(0, 11);
    expect(error).toContain('11');
    expect(error).toContain('10');
  });

  it('returns ARMY_LIMIT_MESSAGE when currentCount is already at MAX_ARMIES', () => {
    expect(getArmiesImportLimitError(10, 1)).toBe(ARMY_LIMIT_MESSAGE);
    expect(getArmiesImportLimitError(10, 3)).toBe(ARMY_LIMIT_MESSAGE);
  });

  it('names incomingCount, MAX_ARMIES, currentCount, and remaining slots when combined total exceeds MAX_ARMIES', () => {
    const fourSlots = getArmiesImportLimitError(6, 5);
    expect(fourSlots).toContain('5');
    expect(fourSlots).toContain('10');
    expect(fourSlots).toContain('6');
    expect(fourSlots).toContain('4 slots');

    const oneSlot = getArmiesImportLimitError(9, 2);
    expect(oneSlot).toContain('2');
    expect(oneSlot).toContain('10');
    expect(oneSlot).toContain('9');
    expect(oneSlot).toContain('1 slot');
  });
});

describe('appendImportedArmies', () => {
  it('returns prevArmies unchanged when incoming is empty or would exceed MAX_ARMIES', () => {
    const prev = [army(100), army(200)];
    expect(appendImportedArmies(prev, [])).toBe(prev);

    const six = Array.from({ length: 6 }, (_, i) => ({ ...army(100), id: `a${i}` }));
    const five = Array.from({ length: 5 }, (_, i) => ({ ...army(100), id: `b${i}` }));
    expect(appendImportedArmies(six, five)).toBe(six);
  });

  it('appends incoming armies without modifying prevArmies when within MAX_ARMIES', () => {
    const prev = Array.from({ length: 5 }, (_, i) => ({ ...army(100), id: `a${i}` }));
    const incoming = Array.from({ length: 5 }, (_, i) => ({ ...army(100), id: `b${i}` }));
    const next = appendImportedArmies(prev, incoming);
    expect(next).toHaveLength(10);
    expect(next.slice(0, 5)).toEqual(prev);
    expect(next.slice(5)).toEqual(incoming);
    expect(prev).toHaveLength(5);
  });
});

describe('getArmyTotalPoints by edition (task 11.02)', () => {
  it('counts an army with its own edition’s total', () => {
    const spy = vi.spyOn(getEdition('11th'), 'calculateArmyPoints').mockReturnValue(7);
    expect(getArmyTotalPoints({ ...army(100), edition: '11th' })).toBe(7);
    expect(getArmyTotalPoints(army(100))).toBe(100);
    expect(spy).toHaveBeenCalledTimes(1);
    spy.mockRestore();
  });
});

describe('describeFullList', () => {
  const armies = (tenth: number, eleventh: number): Pick<Army, 'edition'>[] => [
    ...Array<Pick<Army, 'edition'>>(tenth).fill({ edition: '10th' }),
    ...Array<Pick<Army, 'edition'>>(eleventh).fill({ edition: '11th' }),
  ];

  it('says nothing below the limit', () => {
    expect(describeFullList(armies(0, 0))).toBeNull();
    expect(describeFullList(armies(5, MAX_ARMIES - 6))).toBeNull();
  });

  it('gives each edition’s count at the limit, hidden editions included', () => {
    expect(describeFullList(armies(7, 3))).toBe('Your 10 armies: 7 in 10th Ed, 3 in 11th Ed.');
    expect(describeFullList(armies(0, 10))).toBe('Your 10 armies: 0 in 10th Ed, 10 in 11th Ed.');
  });

  it('still counts a list above the limit', () => {
    expect(describeFullList(armies(12, 0))).toBe('Your 12 armies: 12 in 10th Ed, 0 in 11th Ed.');
  });
});

describe('[Crucible] and armyMax army limits', () => {
  const crucible = (id: string): Unit => ({ ...crucibleUnit(), id });
  const withRelicLimit = (unit: Unit, limit: number): Unit => ({
    ...unit,
    modelGroups: {
      [HERO]: {
        ...unit.modelGroups![HERO],
        availableOptions: unit.modelGroups![HERO].availableOptions.map((o) =>
          o.id === 'knife' ? { ...o, armyMax: limit } : o
        ),
      },
    },
  });
  const fixedCarrier = (id: string): Unit => ({
    ...unit(id, 80),
    modelGroups: {
      champ: {
        id: 'champ',
        name: 'Fixed Champ',
        category: 'leader',
        stats: unit(id, 80).stats,
        minQuantity: 1,
        maxQuantity: 1,
        equippedWargear: ['knife'],
        wargearNames: { knife: 'Test Knife' },
        availableOptions: [],
      },
    },
    pointTiers: [{ composition: { champ: 1 }, points: 80 }],
  });

  it('allows up to three [Crucible] units and refuses a fourth', () => {
    expect(MAX_CRUCIBLE_UNITS).toBe(3);
    const three: Army = {
      ...army(),
      characters: [crucible('c1'), crucible('c2')],
      otherDatasheets: [crucible('c3')],
    };
    expect(countCrucibleUnits(three)).toBe(3);
    const four = appendUnitToCategory(three, 'Characters', crucible('c4'));
    expect(getCrucibleLimitError(three, four)).toBe(CRUCIBLE_LIMIT_MESSAGE);
    expect(getArmyChangeError(three, four)).toBe(CRUCIBLE_LIMIT_MESSAGE);
    expect(keepWithinArmyLimits(three, four)).toBe(three);

    // Non-[Crucible] units are unaffected.
    const plusOrdinary = appendUnitToCategory(three, 'Characters', unit('plain', 50));
    expect(getCrucibleLimitError(three, plusOrdinary)).toBeNull();
    expect(keepWithinArmyLimits(three, plusOrdinary)).toBe(plusOrdinary);
  });

  it('counts fixed and picked copies across all units and refuses adding/duplicating past armyMax', () => {
    const relicHero = withRelicLimit(heroWith('knife'), 1);
    const unpickedRelicHero = withRelicLimit(heroWith(), 1);
    const baseArmy: Army = {
      ...army(),
      characters: [fixedCarrier('fixed-1')],
    };
    expect(countArmyItems(baseArmy.characters).get('test knife')).toBe(1);

    // Adding an unpicked unit that defines armyMax: 1 is allowed (doesn't add a copy).
    const withUnpicked = appendUnitToCategory(baseArmy, 'Characters', unpickedRelicHero);
    expect(getArmyItemLimitError(baseArmy, withUnpicked)).toBeNull();

    // Adding/duplicating a unit carrying a second copy of Test Knife is refused.
    const withSecond = appendUnitToCategory(baseArmy, 'Characters', relicHero);
    expect(getArmyItemLimitError(baseArmy, withSecond)).toBe(
      'An army can have only one Test Knife.'
    );
    expect(keepWithinArmyLimits(baseArmy, withSecond)).toBe(baseArmy);

    // Also works in reverse: adding fixedCarrier when relicHero is already in the army.
    const heroFirst: Army = { ...army(), characters: [relicHero] };
    const plusFixed = appendUnitToCategory(heroFirst, 'Characters', fixedCarrier('fixed-2'));
    expect(getArmyItemLimitError(heroFirst, plusFixed)).toBe(
      'An army can have only one Test Knife.'
    );
    expect(keepWithinArmyLimits(heroFirst, plusFixed)).toBe(heroFirst);
  });
});
