import { afterEach, describe, it, expect, vi } from 'vitest';
import type { Army, Unit } from '../types/army';
import { CATEGORIES, ensureUniqueUnitIds } from './armyUnitIds';
import { generateArmyUnitId } from './unitUtils';

const unit = (id: string, extra: Partial<Unit> = {}): Unit => ({
  id,
  name: `Unit ${id}`,
  faction: 'Orks',
  role: 'TROOPS',
  basePoints: 60,
  stats: {
    movement: 6,
    toughness: 4,
    save: '3+',
    wounds: 2,
    leadership: '6+',
    objectiveControl: 1,
  },
  options: [],
  weapons: [],
  abilities: [],
  totalPoints: 60,
  ...extra,
});

const armyOf = (battleline: Unit[], characters: Unit[] = []): Army => ({
  id: 'a1',
  armyName: 'Test',
  edition: '10th',
  faction: 'Orks',
  detachment: 'War Horde',
  points: 2000,
  characters,
  battleline,
  dedicatedTransports: [],
  otherDatasheets: [],
  alliedUnits: [],
});

const allIds = (army: Army): string[] => CATEGORIES.flatMap((c) => army[c].map((u) => u.id));

describe('ensureUniqueUnitIds', () => {
  it('returns the same army object when every id is usable and unique', () => {
    const army = armyOf([unit('a'), unit('b')], [unit('c')]);
    expect(ensureUniqueUnitIds(army)).toBe(army);
  });

  it('keeps the first occurrence of a duplicate id and re-ids the rest', () => {
    const army = armyOf([unit('dup'), unit('dup')], [unit('dup')]);
    const fixed = ensureUniqueUnitIds(army);
    // Categories are visited in CATEGORIES order: characters first.
    expect(fixed.characters[0].id).toBe('dup');
    expect(fixed.battleline[0].id).not.toBe('dup');
    expect(fixed.battleline[1].id).not.toBe('dup');
    expect(new Set(allIds(fixed)).size).toBe(3);
  });

  it('gives an empty id a fresh unique, non-blank id', () => {
    const fixed = ensureUniqueUnitIds(armyOf([unit('')]));
    expect(fixed.battleline[0].id.trim()).not.toBe('');
    expect(fixed.battleline[0].name).toBe('Unit ');
  });

  it('gives a whitespace-only id a fresh id, even as the first occurrence', () => {
    const fixed = ensureUniqueUnitIds(armyOf([unit('   '), unit('\t\n'), unit('ok')]));
    const ids = allIds(fixed);
    expect(ids.every((id) => id.trim() !== '')).toBe(true);
    expect(new Set(ids).size).toBe(3);
    expect(fixed.battleline[2].id).toBe('ok');
  });

  it('gives a blank unit id a short id that says nothing about its datasheet', () => {
    const fixed = ensureUniqueUnitIds(armyOf([unit('', { datasheetId: 'boyz' }), unit('')]));
    expect(fixed.battleline[0].id).toMatch(/^[a-z0-9]{8}$/);
    expect(fixed.battleline[1].id).toMatch(/^[a-z0-9]{8}$/);
    expect(fixed.battleline[0].datasheetId).toBe('boyz');
    expect(new Set(allIds(fixed)).size).toBe(2);
  });

  it('keeps long ids from before version 5 exactly, and __proto__ is just an id', () => {
    const army = armyOf([unit('intercessor-squad-1766350000000-12'), unit('__proto__')]);
    expect(ensureUniqueUnitIds(army)).toBe(army);
    const doubled = ensureUniqueUnitIds(armyOf([unit('__proto__'), unit('__proto__')]));
    expect(doubled.battleline[0].id).toBe('__proto__');
    expect(doubled.battleline[1].id).toMatch(/^[a-z0-9]{8}$/);
  });

  it('keeps every id valid and unique across many blanks', () => {
    const blanks = Array.from({ length: 50 }, () => unit(''));
    const ids = allIds(ensureUniqueUnitIds(armyOf(blanks)));
    expect(new Set(ids).size).toBe(50);
    expect(ids.every((id) => id.trim() !== '')).toBe(true);
  });

  it('does not change other fields of a repaired unit', () => {
    const fixed = ensureUniqueUnitIds(armyOf([unit('', { quantity: 3, isWarlord: true })]));
    expect(fixed.battleline[0]).toMatchObject({ quantity: 3, isWarlord: true, totalPoints: 60 });
  });
});

describe('a fresh unit id never takes one an army already holds', () => {
  afterEach(() => {
    vi.restoreAllMocks();
  });

  /** A `Math.random` result that makes `generateArmyUnitId` produce exactly `id`. */
  const drawing = (id: string): number => (parseInt(id, 36) + 0.5) / 36 ** 8;

  it('not even the id of a later unit, which keeps it', () => {
    vi.spyOn(Math, 'random')
      .mockReturnValueOnce(drawing('held0001'))
      .mockReturnValue(drawing('free0001'));
    const fixed = ensureUniqueUnitIds(armyOf([unit(''), unit('held0001')]));
    expect(allIds(fixed)).toEqual(['free0001', 'held0001']);
  });

  it('nor, later, the id of a unit that was loaded', () => {
    ensureUniqueUnitIds(armyOf([unit('held0002')]));
    vi.spyOn(Math, 'random')
      .mockReturnValueOnce(drawing('held0002'))
      .mockReturnValue(drawing('free0002'));
    expect(generateArmyUnitId()).toBe('free0002');
  });
});
