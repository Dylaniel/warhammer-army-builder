import { describe, expect, it } from 'vitest';
import type { Army, Unit } from '../types/army';
import { CATEGORIES, getArmyUnits, isValidPoints } from './armyDefinitions';

const unit = (id: string): Unit => ({ id }) as Unit;
const ids = (units: Unit[]): string[] => units.map((u) => u.id);

const emptyArmy = (): Army => ({
  id: 'a',
  armyName: 'A',
  edition: '10th',
  faction: 'Orks',
  detachment: '',
  points: 2000,
  characters: [],
  battleline: [],
  dedicatedTransports: [],
  otherDatasheets: [],
  alliedUnits: [],
});

describe('CATEGORIES', () => {
  it('is the five unit arrays of an army, in order', () => {
    expect(CATEGORIES).toEqual([
      'characters',
      'battleline',
      'dedicatedTransports',
      'otherDatasheets',
      'alliedUnits',
    ]);
  });
});

describe('getArmyUnits', () => {
  it('lists units in category order, keeping the order inside each category', () => {
    const army: Army = {
      ...emptyArmy(),
      alliedUnits: [unit('al')],
      otherDatasheets: [unit('o')],
      dedicatedTransports: [unit('d')],
      battleline: [unit('b')],
      characters: [unit('c1'), unit('c2')],
    };
    expect(ids(getArmyUnits(army))).toEqual(['c1', 'c2', 'b', 'd', 'o', 'al']);
  });

  it('treats a missing or null category as empty', () => {
    const army = {
      ...emptyArmy(),
      characters: undefined,
      battleline: [unit('b')],
      dedicatedTransports: null,
      alliedUnits: [unit('al')],
    } as unknown as Army;
    delete (army as Partial<Army>).otherDatasheets;
    expect(ids(getArmyUnits(army))).toEqual(['b', 'al']);
  });

  it('returns a new array and leaves the army alone', () => {
    const army: Army = { ...emptyArmy(), characters: [unit('c')] };
    const units = getArmyUnits(army);
    units.push(unit('extra'));
    expect(units).not.toBe(army.characters);
    expect(ids(army.characters)).toEqual(['c']);
  });
});

describe('isValidPoints', () => {
  it.each([0, -0, 1, 2.5, 4000, 1e9])('accepts %s', (value: number) => {
    expect(isValidPoints(value)).toBe(true);
  });

  it.each([-1, -0.5, NaN, Infinity, -Infinity, '0', '100', '', null, undefined, true, {}, [], [5]])(
    'rejects %j',
    (value: unknown) => {
      expect(isValidPoints(value)).toBe(false);
    }
  );
});
