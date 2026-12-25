/** A [Crucible] character through saving, loading, export, import, duplicating and Battle Mode. */
import { describe, expect, it } from 'vitest';

import type { Army, Unit } from '../types/army';
import { getArmyTotalPoints } from './armyLimits';
import { importArmy } from './armyImport';
import { serializeArmy } from './armyIO';
import { getBattleModeRules } from './battleModeRules';
import { FakeStorage } from './fakeStorage';
import { ARMIES_V2_KEY, loadArmiesFromStorage, saveArmiesToStorage } from './storedArmies';
import { toStoredUnit } from './storedArmyHydration';
import type { RosterLoad } from './storedArmyHydration';
import { crucibleUnit, HERO, heroWith } from './testCrucibleUnit';
import { copyArmyUnit, createArmyUnit, calculateUnitPoints } from './unitUtils';

/** The made-up datasheet, under a roster name the storage layer knows. */
const sheet = (): Unit => ({ ...crucibleUnit(), faction: 'Orks' });
const load: RosterLoad = async () => [sheet()];

const PICKS = { sky: 1, drake: 1, knife: 1, spear: 1 };
/** Tier 50, the drake 30, one weapon over the free one 7. */
const PRICE = 87;

const hero = (): Unit => {
  const unit: Unit = { ...createArmyUnit(sheet()), wargear: { [HERO]: { ...PICKS } } };
  return { ...unit, totalPoints: calculateUnitPoints(unit) };
};

const armyOf = (...characters: Unit[]): Army => ({
  id: 'army',
  armyName: 'Test army',
  edition: '10th',
  faction: 'Orks',
  detachment: 'Test Detachment',
  points: 2000,
  characters,
  battleline: [],
  dedicatedTransports: [],
  otherDatasheets: [],
  alliedUnits: [],
});

describe('a saved [Crucible] character', () => {
  it('stores its picks only, never what the datasheet says', () => {
    const stored = JSON.stringify(toStoredUnit(hero()));
    expect(stored).toContain('"drake":1');
    for (const field of ['crucible', 'effect', 'weaponStep', 'wargearPoints', 'totalPoints']) {
      expect(stored).not.toContain(`"${field}"`);
    }
  });

  it('keeps its picks and price over a save and a reload', async () => {
    const storage = new FakeStorage();
    expect(saveArmiesToStorage(storage, [armyOf(hero())])).toBeNull();
    const loaded = await loadArmiesFromStorage(storage, load);
    const [unit] = loaded.armies[0].characters;
    expect(unit.wargear).toEqual({ [HERO]: PICKS });
    expect(unit.totalPoints).toBe(PRICE);
    expect(unit.crucible).toBe(true);
    expect(unit.weapons).toHaveLength(sheet().weapons.length);
  });

  it('keeps them over export and import', async () => {
    const result = await importArmy(serializeArmy(armyOf(hero())), load);
    if (!result.ok) throw new Error(result.error);
    expect(result.warning).toBeUndefined();
    expect(result.army.characters[0].wargear).toEqual({ [HERO]: PICKS });
    expect(getArmyTotalPoints(result.army)).toBe(PRICE);
  });

  it('keeps them in a duplicate, which is never the Warlord', () => {
    const original: Unit = { ...hero(), isWarlord: true };
    const copy = copyArmyUnit(original);
    expect(copy.id).not.toBe(original.id);
    expect(copy.isWarlord).toBe(false);
    expect(copy.wargear).toEqual(original.wargear);
    expect(copy.totalPoints).toBe(PRICE);
    expect(calculateUnitPoints(copy)).toBe(PRICE);
  });

  it('shows Battle Mode the abilities its picks give it', () => {
    const rules = (unit: Unit): string[] =>
      getBattleModeRules(armyOf(unit), 'All').forPhase.map((rule) => rule.ruleName);
    expect(rules(heroWith())).toEqual(['Leader', 'Born Here']);
    expect(rules(heroWith('stone'))).toEqual(['Born Here', 'Still']);
  });

  it('loads pre-20.30 saved armies unchanged at schemaVersion 6', async () => {
    const storage = new FakeStorage();
    const pre2030Envelope = JSON.stringify({
      schemaVersion: 6,
      armies: [
        {
          id: 'legacy-army',
          armyName: 'Pre 20.30 Army',
          edition: '10th',
          faction: 'Orks',
          detachment: 'Test Detachment',
          points: 2000,
          characters: [
            {
              instanceId: 'hero-1',
              datasheetId: 'test-hero',
              name: 'Test Hero [Crucible]',
              composition: { [HERO]: 1 },
              wargear: { [HERO]: { ...PICKS } },
              isWarlord: true,
            },
          ],
          battleline: [],
          dedicatedTransports: [],
          otherDatasheets: [],
          alliedUnits: [],
        },
      ],
    });
    storage.setItem(ARMIES_V2_KEY, pre2030Envelope);
    const loaded = await loadArmiesFromStorage(storage, load);
    expect(loaded.notice).toBeNull();
    expect(loaded.saveBlocked).toBe(false);
    expect(loaded.armies).toHaveLength(1);
    expect(loaded.armies[0].characters[0].wargear).toEqual({ [HERO]: PICKS });
    expect(loaded.armies[0].characters[0].totalPoints).toBe(PRICE);
  });
});
