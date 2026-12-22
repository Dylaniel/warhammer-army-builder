import { describe, expect, it } from 'vitest';
import type { Army, ModelGroup, Unit } from '../types/army';
import type { StoredArmy, StoredUnit } from '../types/storedArmy';
import { CATEGORIES } from './armyUnitIds';
import type { UnitCategory } from './armyUnitIds';
import { createRealDataLoader, HAS_REAL_DATA } from './testRealData';
import { hydrateArmies, toStoredArmy, toStoredUnit } from './storedArmyHydration';
import {
  applyModelGroupDelta,
  calculateArmyPoints,
  calculateUnitPoints,
  createArmyUnit,
  describeUnitComposition,
  generateArmyUnitId,
  getSafeUnitPoints,
  getUnitMinModels,
  getUnitModelCeiling,
  normalizeModelGroupComposition,
} from './unitUtils';
import { normalizeStoredUnit } from './unitNormalize';

/**
 * Task 6.19d: a hydrated unit shares the cached datasheet's nested objects (`modelGroups`,
 * `options`, `weapons`, `pointTiers`, `stats`, `abilities`), so nothing may write into them.
 * These tests freeze the whole cached roster, then run what the components and utils do with
 * hydrated units. ES modules are strict, so a write to a frozen object throws a TypeError.
 */

const deepFreeze = <T>(value: T): T => {
  if (typeof value === 'object' && value !== null && !Object.isFrozen(value)) {
    Object.freeze(value);
    Object.values(value as Record<string, unknown>).forEach((child: unknown) => deepFreeze(child));
  }
  return value;
};

const real = createRealDataLoader();

const storedUnitFor = (sheet: Unit, roster: string, n: number): StoredUnit => {
  const created: Unit = createArmyUnit(
    sheet,
    sheet.options.slice(0, 1).map((o) => o.id)
  );
  return { ...toStoredUnit(created), instanceId: `${sheet.id}-${n}`, roster };
};

const categoryOf = (unit: Unit): UnitCategory =>
  unit.role === 'HQ'
    ? 'characters'
    : unit.role === 'TROOPS'
      ? 'battleline'
      : unit.role === 'DEDICATED_TRANSPORT'
        ? 'dedicatedTransports'
        : 'otherDatasheets';

/** A stored army of up to four real units per category of each roster, two copies of each. */
const storedArmyOf = async (rosters: string[]): Promise<StoredArmy> => {
  const army: StoredArmy = {
    id: 'frozen',
    armyName: 'Frozen',
    edition: '10th',
    faction: 'Space Marines',
    detachment: 'D',
    points: 2000,
    characters: [],
    battleline: [],
    dedicatedTransports: [],
    otherDatasheets: [],
    alliedUnits: [],
  };
  for (const roster of rosters) {
    const taken: Record<string, number> = {};
    for (const sheet of await real.loadRoster(roster, '10th')) {
      const category: UnitCategory = categoryOf(sheet);
      if (sheet.id === 'max-point-tester' || (taken[category] ?? 0) >= 4) continue;
      taken[category] = (taken[category] ?? 0) + 1;
      army[category].push(storedUnitFor(sheet, roster, 1), storedUnitFor(sheet, roster, 2));
    }
  }
  return army;
};

describe.runIf(HAS_REAL_DATA)('hydrated units and the shared datasheet objects', () => {
  it('hydrates, prices, edits, duplicates and stores units without writing into the roster', async () => {
    const rosters = ['Orks', 'Blood Angels', 'Necrons'];
    const stored: StoredArmy = await storedArmyOf(rosters);
    // Freeze every cached datasheet, deeply, before anything hydrates from it.
    for (const roster of rosters) deepFreeze(await real.loadRoster(roster, '10th'));
    // The guard is real: the nested objects units share are frozen, so a write would throw.
    const sample: Unit = (await real.loadRoster('Orks', '10th')).find(
      (u) => u.id === 'big-mek'
    ) as Unit;
    expect(Object.isFrozen(sample.modelGroups)).toBe(true);
    expect(Object.isFrozen(sample.options)).toBe(true);
    expect(Object.isFrozen(sample.weapons)).toBe(true);
    expect(Object.isFrozen(sample.pointTiers)).toBe(true);
    expect(() => {
      (sample.pointTiers as unknown as Record<string, unknown>)[0] = null;
    }).toThrow(TypeError);

    const { armies, missing } = await hydrateArmies([stored], real.loadRoster);
    expect(missing).toEqual([]);
    const army: Army = armies[0];
    const units: Unit[] = CATEGORIES.flatMap((category: UnitCategory) => army[category]);
    expect(units.length).toBeGreaterThan(40);

    for (const unit of units) {
      // What the army screen and unit screen do with a unit.
      expect(describeUnitComposition(unit)).not.toBe('');
      expect(getSafeUnitPoints(unit)).toBeGreaterThanOrEqual(0);
      normalizeStoredUnit(unit);
      getUnitMinModels(unit);
      getUnitModelCeiling(unit);
      calculateUnitPoints(unit, unit.selectedOptions);
      const groups: ModelGroup[] = Object.values(unit.modelGroups ?? {});
      normalizeModelGroupComposition(unit, unit.composition);
      for (const group of groups) {
        for (const delta of [1, -1]) {
          const edited: Unit = { ...unit, composition: applyModelGroupDelta(unit, group, delta) };
          edited.totalPoints = calculateUnitPoints(edited, edited.selectedOptions);
        }
      }
      // Duplicate (ArmyDetailTab) and save.
      const copy: Unit = { ...unit, id: generateArmyUnitId() };
      expect(toStoredUnit(copy).datasheetId).toBe(toStoredUnit(unit).datasheetId);
    }
    expect(calculateArmyPoints(units)).toBeGreaterThan(0);
    expect(toStoredArmy(army)).toEqual(stored);
  });

  it('gives every hydrated unit its own composition, never the datasheet`s or another unit`s', async () => {
    const stored: StoredArmy = await storedArmyOf(['Orks']);
    const { armies } = await hydrateArmies([stored], real.loadRoster);
    const units: Unit[] = CATEGORIES.flatMap((category: UnitCategory) => armies[0][category]);
    const roster: Unit[] = await real.loadRoster('Orks', '10th');
    const compositions = new Set<unknown>();
    for (const unit of units) {
      expect(unit.composition).toBeDefined();
      const sheet: Unit | undefined = roster.find((u) => u.id === unit.datasheetId);
      expect(unit.composition).not.toBe(sheet?.composition);
      expect(compositions.has(unit.composition)).toBe(false);
      compositions.add(unit.composition);
    }
    // Writing into one unit's composition changes nothing else (as the old UnitDetailTab did).
    const [first, second] = units.filter((u) => u.datasheetId === units[0].datasheetId);
    const before: string = JSON.stringify(second.composition);
    (first.composition as Record<string, number>).scratch = 99;
    expect(JSON.stringify(second.composition)).toBe(before);
  });
});

describe.runIf(HAS_REAL_DATA)('a stub (datasheet unavailable)', () => {
  const stubArmy = async (): Promise<Army> => {
    const stored: StoredArmy = {
      id: 'a',
      armyName: 'A',
      edition: '10th',
      faction: 'Orks',
      detachment: 'D',
      points: 2000,
      characters: [
        {
          instanceId: 'ghost-1',
          datasheetId: 'ghost',
          roster: 'Orks',
          name: 'Ghost',
          composition: { 'ghost-model': 3 },
          selectedOptions: ['o1'],
          isWarlord: true,
        },
      ],
      battleline: [],
      dedicatedTransports: [],
      otherDatasheets: [],
      alliedUnits: [],
    };
    return (await hydrateArmies([stored], real.loadRoster)).armies[0];
  };

  it('has no content to crash Battle Mode: empty weapons and abilities, no bonuses', async () => {
    const [stub] = (await stubArmy()).characters;
    expect(stub.missingDatasheet).toBe(true);
    expect(stub.abilities).toEqual([]);
    expect(stub.weapons).toEqual([]);
    expect(stub.detachmentBonuses).toBeUndefined();
    expect(getSafeUnitPoints(stub)).toBe(0);
  });

  it('duplicates as a stub with the same stored choices and a new instance id', async () => {
    const [stub] = (await stubArmy()).characters;
    // As ArmyDetailTab duplicates: spread, new id, the copy is never the Warlord.
    const copy: Unit = { ...stub, id: generateArmyUnitId(), isWarlord: false };
    expect(copy.missingDatasheet).toBe(true);
    const stored: StoredUnit = toStoredUnit(copy);
    expect(stored.instanceId).not.toBe('ghost-1');
    expect({ ...stored, instanceId: 'x' }).toEqual({
      instanceId: 'x',
      datasheetId: 'ghost',
      roster: 'Orks',
      name: 'Ghost',
      composition: { 'ghost-model': 3 },
      selectedOptions: ['o1'],
    });
  });
});
