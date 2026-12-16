import { describe, it, expect } from 'vitest';
import type { ModelGroup, Unit } from '../types/army';
import { normalizeStoredUnit } from './unitNormalize';

const stats = {
  movement: 6,
  toughness: 4,
  save: '3+',
  wounds: 2,
  leadership: '6+',
  objectiveControl: 1,
};

const group: ModelGroup = {
  id: 'g',
  name: 'g',
  category: 'follower',
  stats,
  minQuantity: 5,
  maxQuantity: 10,
  availableOptions: [],
  equippedWargear: [],
};

const sheet: Unit = {
  id: 'squad',
  name: 'Squad',
  faction: 'Orks',
  role: 'TROOPS',
  basePoints: 100,
  stats,
  options: [{ id: 'banner', name: 'Banner', points: 10 }],
  weapons: [],
  abilities: [],
  modelGroups: { g: group },
  pointTiers: [{ composition: { g: 5 }, points: 100 }],
};

const stub: Unit = {
  id: 'ghost-1',
  name: 'Ghost',
  faction: 'Orks',
  role: 'TROOPS',
  basePoints: 0,
  stats: { ...stats, movement: 0 },
  options: [],
  weapons: [],
  abilities: [],
  totalPoints: 0,
  missingDatasheet: true,
  datasheetId: 'ghost',
  roster: 'Orks',
  composition: { anything: 3 },
  selectedOptions: ['x'],
};

describe('normalizeStoredUnit', () => {
  it('still raises and reprices a real unit', () => {
    const result = normalizeStoredUnit({
      ...sheet,
      composition: { g: 1 },
      selectedOptions: ['banner'],
    });
    expect(result.unit.composition).toEqual({ g: 5 });
    expect(result.unit.totalPoints).toBe(110);
    expect(result.recomposed).toBe(true);
    expect(result.repriced).toBe(true);
  });

  it('returns a missing-datasheet stub unchanged, the same object', () => {
    const result = normalizeStoredUnit(stub);
    expect(result.unit).toBe(stub);
    expect(result.recomposed).toBe(false);
    expect(result.repriced).toBe(false);
  });

  it('does not reprice a stub whose stored total is stale or missing', () => {
    expect(normalizeStoredUnit({ ...stub, totalPoints: 99 }).unit.totalPoints).toBe(99);
    const noTotal: Unit = { ...stub };
    delete noTotal.totalPoints;
    expect(normalizeStoredUnit(noTotal).repriced).toBe(false);
    expect('totalPoints' in normalizeStoredUnit(noTotal).unit).toBe(false);
  });

  it('keeps a stub composition that matches no model group', () => {
    expect(
      normalizeStoredUnit({ ...stub, composition: { zzz: 40, old: 1 } }).unit.composition
    ).toEqual({
      zzz: 40,
      old: 1,
    });
  });
});
