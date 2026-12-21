import { describe, it, expect, vi, beforeEach } from 'vitest';
import type { Army, Unit } from '../types/army';
import { ARMIES_BACKUP_PREFIX, ARMIES_KEY, loadArmiesFromStorage } from './storedArmies';
import { createRealDataLoader, HAS_REAL_DATA } from './testRealData';
import { FakeStorage } from './fakeStorage';
import { CATEGORIES } from './armyUnitIds';
import {
  applyModelGroupDelta,
  createArmyUnit,
  describeUnitComposition,
  getDisplayStats,
  getSafeUnitPoints,
  getUnitMinModels,
  getUnitModelCeiling,
  normalizeModelGroupComposition,
} from './unitUtils';

/** Task 6.18: old (legacy `armies`) units that were hand-edited or damaged must never crash the app. */

const real = createRealDataLoader();
const load = real.loadRoster;

beforeEach(() => {
  vi.spyOn(console, 'warn').mockImplementation(() => {});
  vi.spyOn(console, 'error').mockImplementation(() => {});
});

type Raw = Record<string, unknown>;

/** A real Ork squad as an old build saved it (a full copy, without `datasheetId` and `roster`). */
const savedSquad = async (): Promise<Raw> => {
  const sheet = (await load('Orks')).find((u) => u.id === 'beast-snagga-boyz') as Unit;
  const unit = createArmyUnit(sheet, []) as unknown as Raw;
  delete unit.datasheetId;
  delete unit.roster;
  return unit;
};

const legacyArmy = (battleline: Raw[]): Raw => ({
  armyName: 'Old army',
  faction: 'Orks',
  detachment: 'War Horde',
  points: 2000,
  characters: [],
  battleline,
  dedicatedTransports: [],
  otherDatasheets: [],
  alliedUnits: [],
});

const loadLegacy = async (
  battleline: Raw[]
): Promise<{ armies: Army[]; storage: FakeStorage; notice: string | null; blocked: boolean }> => {
  const storage = new FakeStorage();
  storage.setItem(ARMIES_KEY, JSON.stringify([legacyArmy(battleline)]));
  const outcome = await loadArmiesFromStorage(storage, load);
  return {
    armies: outcome.armies,
    storage,
    notice: outcome.notice,
    blocked: outcome.saveBlocked,
  };
};

const unitsOf = (armies: Army[]): Unit[] =>
  armies.flatMap((army) => CATEGORIES.flatMap((category) => army[category]));

/** Everything the unit screen and the army list ask of a unit. */
const useLikeTheApp = (unit: Unit): void => {
  getUnitModelCeiling(unit);
  getUnitMinModels(unit);
  normalizeModelGroupComposition(unit, unit.composition);
  getSafeUnitPoints(unit);
  describeUnitComposition(unit);
  getDisplayStats(unit);
  for (const group of Object.values(unit.modelGroups ?? {})) {
    applyModelGroupDelta(unit, group, -1);
    applyModelGroupDelta(unit, group, 1);
  }
};

const HOSTILE: Record<string, (unit: Raw) => Raw> = {
  'a point tier with composition null, and a null tier': (u) => ({
    ...u,
    pointTiers: [{ composition: null, points: 5 }, null],
  }),
  'pointTiers that is not an array': (u) => ({ ...u, pointTiers: 'junk' }),
  'modelGroups with a null group': (u) => ({ ...u, modelGroups: { x: null } }),
  'modelGroups that is a string': (u) => ({ ...u, modelGroups: 'x' }),
  'options that is not an array, with a selected option': (u) => ({
    ...u,
    options: 'junk',
    selectedOptions: ['a'],
  }),
  'options with null, number and nameless entries, with selected options': (u) => ({
    ...u,
    options: [null, 5, {}, { id: 'a' }],
    selectedOptions: ['a', 'b'],
  }),
  'composition null': (u) => ({ ...u, composition: null }),
  'composition with junk counts': (u) => ({ ...u, composition: { a: 'x', b: null, c: -1 } }),
  'null stats and non-list weapons and abilities': (u) => ({
    ...u,
    stats: null,
    weapons: 'x',
    abilities: 3,
  }),
  'a junk quantity and warlord flag': (u) => ({ ...u, quantity: 'x', isWarlord: 'yes' }),
};

describe.runIf(HAS_REAL_DATA)(
  'a hand-edited legacy unit never crashes load or the unit screen',
  () => {
    for (const [name, hostile] of Object.entries(HOSTILE)) {
      it(`${name}: a datasheet that exists`, async () => {
        const result = await loadLegacy([hostile(await savedSquad())]);
        expect(result.blocked).toBe(false);
        expect(unitsOf(result.armies)).toHaveLength(1);
        unitsOf(result.armies).forEach(useLikeTheApp);
      });

      it(`${name}: a datasheet that is gone (placeholder)`, async () => {
        const ghost = { ...hostile(await savedSquad()), id: 'ghost-1', name: 'Ghost' };
        const result = await loadLegacy([ghost]);
        expect(result.blocked).toBe(false);
        const [stub] = unitsOf(result.armies);
        expect(stub.missingDatasheet).toBe(true);
        useLikeTheApp(stub);
      });
    }

    it('names a selected option it cannot find in a junk options list by its id', async () => {
      const unit = { ...(await savedSquad()), options: 'junk', selectedOptions: ['an-old-option'] };
      const result = await loadLegacy([unit]);
      expect(result.blocked).toBe(false);
      expect(result.notice).toContain('an-old-option');
    });
  }
);

describe.runIf(HAS_REAL_DATA)(
  'a legacy unit with only `profiles` is rebuilt from current data',
  () => {
    it('loads with the datasheet model groups and at least one model, however the profiles read', async () => {
      const unit = await savedSquad();
      delete unit.modelGroups;
      delete unit.pointTiers;
      delete unit.composition;
      unit.profiles = [{ name: 'Boy', minQuantity: 0, maxQuantity: 0 }];
      const result = await loadLegacy([unit]);
      const [loaded] = unitsOf(result.armies);
      // Data has no profiles-only unit (1,653 datasheets, all with model groups), so the saved
      // `profiles` is never read: the loaded unit is the datasheet with the saved choices.
      expect(loaded.profiles).toBeUndefined();
      expect(Object.keys(loaded.modelGroups ?? {}).length).toBeGreaterThan(0);
      const total = Object.values(loaded.composition ?? {}).reduce((sum, n) => sum + n, 0);
      expect(total).toBeGreaterThanOrEqual(getUnitMinModels(loaded));
      expect(total).toBeGreaterThanOrEqual(1);
    });
  }
);

describe.runIf(HAS_REAL_DATA)('a legacy unit with an empty or blank id (task 6.18)', () => {
  it('gets fresh unique ids on migration, silently: no notice, no backup', async () => {
    const result = await loadLegacy([
      { ...(await savedSquad()), id: '' },
      { ...(await savedSquad()), id: '   ' },
      { ...(await savedSquad()), id: 'kept' },
    ]);
    const ids = unitsOf(result.armies).map((u) => u.id);
    expect(ids[2]).toBe('kept');
    expect(ids.every((id) => id.trim() !== '')).toBe(true);
    expect(new Set(ids).size).toBe(3);
    expect(result.notice).toBeNull();
    const keys = Array.from({ length: result.storage.length }, (_, i) => result.storage.key(i));
    expect(keys.some((key) => key?.startsWith(ARMIES_BACKUP_PREFIX))).toBe(false);
  });
});
