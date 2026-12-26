import fs from 'node:fs';
import { describe, expect, it } from 'vitest';
import type { ModelGroup, Unit } from '../types/army';
import { hydrateUnit, buildRosterIndex, toStoredUnit, withRoster } from './storedArmyHydration';
import { HAS_REAL_DATA, REAL_DATA_DIR, loadRealFactionSync } from './testRealData';
import { isUnitChanged } from './unitChanges';
import { applyTypeCountChange, applyTypeItemChange, getUnitTypeView } from './unitTypeWargear';
import { createArmyUnit } from './unitUtils';

const stats = {
  movement: 1,
  toughness: 1,
  save: '1+',
  wounds: 1,
  leadership: '1+',
  objectiveControl: 1,
};

const group = (
  id: string,
  min: number,
  max: number,
  extra: Partial<ModelGroup> = {}
): ModelGroup => ({
  id,
  name: id,
  category: 'follower',
  stats,
  minQuantity: min,
  maxQuantity: max,
  availableOptions: [],
  equippedWargear: [],
  ...extra,
});

/** Made-up: 2 to 4 troopers of one type, one of whom may swap a stick for a banner. */
const sheet: Unit = {
  id: 'made-up-troopers',
  name: 'Made Up Troopers',
  faction: 'Test',
  role: 'TROOPS',
  basePoints: 10,
  stats,
  options: [{ id: 'extra', name: 'Extra', points: 5 }],
  weapons: [],
  abilities: [],
  modelGroups: {
    plain: group('plain', 0, 4, {
      typeId: 'trooper',
      typeName: 'Trooper',
      equippedWargear: ['stick'],
      wargearNames: { stick: 'Stick' },
    }),
    bearer: group('bearer', 0, 1, {
      typeId: 'trooper',
      typeName: 'Trooper',
      equippedWargear: ['banner'],
      wargearNames: { banner: 'Banner' },
    }),
  },
  pointTiers: [
    { composition: { plain: 2 }, points: 10 },
    { composition: { plain: 4 }, points: 20 },
  ],
};

const fresh = (): Unit => createArmyUnit(sheet);

const flat: Unit = { ...sheet, modelGroups: undefined, pointTiers: undefined };

describe('isUnitChanged', () => {
  it('is false for a freshly added unit', () => {
    expect(isUnitChanged(fresh())).toBe(false);
    expect(isUnitChanged(createArmyUnit(flat))).toBe(false);
  });

  it('treats a missing count, 0, empty or all-zero wargear and key order as no change', () => {
    const unit = fresh();
    expect(unit.composition).toEqual({ plain: 2, bearer: 0 });
    expect(isUnitChanged({ ...unit, composition: { plain: 2 } })).toBe(false);
    expect(isUnitChanged({ ...unit, composition: { bearer: 0, plain: 2 } })).toBe(false);
    expect(isUnitChanged({ ...unit, wargear: {} })).toBe(false);
    expect(isUnitChanged({ ...unit, wargear: { bearer: { banner: 0 } } })).toBe(false);
    expect(isUnitChanged({ ...unit, quantity: undefined, selectedOptions: undefined })).toBe(false);
  });

  it.each<[string, Partial<Unit>]>([
    ['a model count', { composition: { plain: 3, bearer: 0 } }],
    ['a model on another loadout', { composition: { plain: 1, bearer: 1 } }],
    ['a wargear pick', { wargear: { bearer: { banner: 1 } } }],
    ['a selected option', { selectedOptions: ['extra'] }],
    ['the Warlord', { isWarlord: true }],
    ['a quantity', { quantity: 2 }],
    ['a missing datasheet', { missingDatasheet: true }],
  ])('is true for %s', (_name, change) => {
    expect(isUnitChanged({ ...fresh(), ...change })).toBe(true);
  });

  it('judges a unit with no modelGroups by the rest', () => {
    const unit = createArmyUnit(flat);
    expect(isUnitChanged({ ...unit, composition: { anything: 3 } })).toBe(false);
    expect(isUnitChanged({ ...unit, quantity: 3 })).toBe(true);
    expect(isUnitChanged({ ...unit, selectedOptions: ['extra'] })).toBe(true);
  });

  it('is false again when a count click is taken back', () => {
    const more = applyTypeCountChange(fresh(), 'trooper', 1);
    expect(isUnitChanged(more)).toBe(true);
    const back = applyTypeCountChange(more, 'trooper', -1);
    expect(back.composition).toEqual(fresh().composition);
    expect(isUnitChanged(back)).toBe(false);
  });

  it('is false again when an item click is taken back', () => {
    const unit = fresh();
    const item = getUnitTypeView(unit, 'trooper')[0].items.find((i) => i.canAdd);
    expect(item).toBeDefined();
    const added = applyTypeItemChange(unit, 'trooper', item!.key, 'add');
    expect(isUnitChanged(added)).toBe(true);
    const back = applyTypeItemChange(added, 'trooper', item!.key, 'remove');
    expect(back).not.toBe(added);
    expect(isUnitChanged(back)).toBe(false);
  });

  it('is false for an unchanged unit that was saved and loaded', () => {
    const stored = toStoredUnit(fresh(), 'Test');
    const loaded = hydrateUnit(
      withRoster(stored, { faction: 'Space Marines', edition: '10th' }),
      buildRosterIndex([sheet]),
      'battleline'
    );
    expect(loaded.status).toBe('found');
    expect(isUnitChanged(loaded.unit)).toBe(false);
  });

  it('is true for the stand-in a unit loads as when its datasheet is gone', () => {
    const stored = toStoredUnit(fresh(), 'Test');
    const loaded = hydrateUnit(
      withRoster(stored, { faction: 'Space Marines', edition: '10th' }),
      buildRosterIndex([]),
      'battleline'
    );
    expect(isUnitChanged(loaded.unit)).toBe(true);
  });

  it('never throws on odd data', () => {
    const odd: unknown[] = [null, undefined, 0, 'text', [], true];
    for (const value of odd) {
      expect(() => isUnitChanged(value as Unit)).not.toThrow();
      for (const field of [
        'composition',
        'wargear',
        'selectedOptions',
        'quantity',
        'isWarlord',
        'modelGroups',
        'pointTiers',
      ]) {
        expect(() => isUnitChanged({ ...fresh(), [field]: value } as Unit)).not.toThrow();
      }
    }
    expect(isUnitChanged({ ...fresh(), wargear: 'text' } as unknown as Unit)).toBe(false);
    const broken = { ...fresh(), modelGroups: { plain: null } } as unknown as Unit;
    expect(isUnitChanged(broken)).toBe(true);
  });

  it('treats redundant default picks on filled groups as unchanged, but keeps real swaps and non-filled picks', () => {
    const oneOfOne = group('plain', 2, 2, {
      typeId: 'trooper',
      typeName: 'Trooper',
      wargearGroups: [
        {
          id: 'main',
          name: 'Main',
          min: 1,
          max: 1,
          defaultOptionIds: ['a-opt'],
        },
      ],
      availableOptions: [
        { id: 'a-opt', name: 'Option A', groupId: 'main', description: 'Option A' },
        { id: 'b-opt', name: 'Option B', groupId: 'main', description: 'Option B' },
      ],
    });
    const oneDefaultUnit = createArmyUnit({
      ...sheet,
      modelGroups: { plain: oneOfOne, bearer: sheet.modelGroups!.bearer },
      pointTiers: [{ composition: { plain: 2, bearer: 0 }, points: 10 }],
    });
    expect(isUnitChanged({ ...oneDefaultUnit, wargear: { plain: { 'a-opt': 1 } } })).toBe(false);
    expect(isUnitChanged({ ...oneDefaultUnit, wargear: { plain: { 'a-opt': 2 } } })).toBe(false);
    expect(isUnitChanged({ ...oneDefaultUnit, wargear: { plain: { 'b-opt': 1 } } })).toBe(true);
    expect(isUnitChanged({ ...oneDefaultUnit, wargear: { plain: { 'unknown-opt': 1 } } })).toBe(
      true
    );
    expect(isUnitChanged({ ...oneDefaultUnit, wargear: { bearer: { banner: 1 } } })).toBe(true);

    const twoOfTwo = group('plain', 1, 1, {
      typeId: 'trooper',
      typeName: 'Trooper',
      wargearGroups: [
        {
          id: 'pair',
          name: 'Pair',
          min: 2,
          max: 2,
          defaultOptionIds: ['a-opt', 'b-opt'],
        },
      ],
      availableOptions: [
        { id: 'a-opt', name: 'Option A', groupId: 'pair', description: 'Option A' },
        { id: 'b-opt', name: 'Option B', groupId: 'pair', description: 'Option B' },
      ],
    });
    const twoDefaultUnit = createArmyUnit({
      ...sheet,
      modelGroups: { plain: twoOfTwo },
      pointTiers: [{ composition: { plain: 1 }, points: 10 }],
    });
    expect(
      isUnitChanged({ ...twoDefaultUnit, wargear: { plain: { 'a-opt': 1, 'b-opt': 1 } } })
    ).toBe(false);
    expect(isUnitChanged({ ...twoDefaultUnit, wargear: { plain: { 'a-opt': 2 } } })).toBe(true);

    const openGroup = group('plain', 1, 1, {
      typeId: 'trooper',
      typeName: 'Trooper',
      wargearGroups: [
        {
          id: 'open',
          name: 'Open',
          min: 1,
          max: 2,
          defaultOptionIds: ['a-opt'],
        },
      ],
      availableOptions: [
        { id: 'a-opt', name: 'Option A', groupId: 'open', description: 'Option A' },
        { id: 'b-opt', name: 'Option B', groupId: 'open', description: 'Option B' },
      ],
    });
    const nonFilledUnit = createArmyUnit({
      ...sheet,
      modelGroups: { plain: openGroup },
      pointTiers: [{ composition: { plain: 1 }, points: 10 }],
    });
    expect(isUnitChanged({ ...nonFilledUnit, wargear: { plain: { 'a-opt': 1 } } })).toBe(true);
  });
});

describe.skipIf(!HAS_REAL_DATA)('isUnitChanged on real data', () => {
  it('is false for every unit right after it is added', () => {
    const changed: string[] = [];
    let count = 0;
    for (const file of fs.readdirSync(REAL_DATA_DIR).filter((f) => f.endsWith('.json'))) {
      for (const unit of loadRealFactionSync(file.replace(/\.json$/, ''))) {
        count += 1;
        if (isUnitChanged(createArmyUnit(unit))) changed.push(`${file}: ${unit.id}`);
      }
    }
    expect(count).toBeGreaterThan(1000);
    expect(changed).toEqual([]);
  }, 60_000);
});
