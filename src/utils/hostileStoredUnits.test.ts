import { describe, it, expect, vi, beforeEach } from 'vitest';
import type { Army, Unit } from '../types/army';
import { ARMIES_V2_KEY, loadArmiesFromStorage } from './storedArmies';
import { createRealDataLoader, HAS_REAL_DATA } from './testRealData';
import { FakeStorage } from './fakeStorage';
import { CATEGORIES } from './armyUnitIds';
import {
  applyModelGroupDelta,
  describeUnitComposition,
  getDisplayStats,
  getSafeUnitPoints,
  getUnitMinModels,
  getUnitModelCeiling,
  normalizeModelGroupComposition,
} from './unitUtils';

/** Task 6.18: stored units that were hand-edited or damaged must never crash the app. */

const real = createRealDataLoader();
const load = real.loadRoster;

beforeEach(() => {
  vi.spyOn(console, 'warn').mockImplementation(() => {});
  vi.spyOn(console, 'error').mockImplementation(() => {});
});

type Raw = Record<string, unknown>;

/** A real Ork squad as the app stores it. */
const storedSquad: Raw = {
  instanceId: 'boyz-1',
  datasheetId: 'beast-snagga-boyz',
  roster: 'Orks',
  name: 'Beast Snagga Boyz',
};

/** The `armies-v2` text holding one army with these battleline units (raw JSON). */
const envelopeText = (battleline: string): string =>
  '{"schemaVersion":4,"armies":[{"id":"a","armyName":"Edited","faction":"Orks",' +
  `"detachment":"War Horde","points":2000,"battleline":[${battleline}]}]}`;

const loadText = async (text: string): Promise<{ armies: Army[]; blocked: boolean }> => {
  const storage = new FakeStorage();
  storage.setItem(ARMIES_V2_KEY, text);
  const outcome = await loadArmiesFromStorage(storage, load);
  return { armies: outcome.armies, blocked: outcome.saveBlocked };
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

const HOSTILE: Record<string, Raw> = {
  'composition null': { composition: null },
  'composition that is a string': { composition: 'x' },
  'composition with junk counts': { composition: { a: 'x', b: null, c: -1 } },
  'selected options that are not a list': { selectedOptions: 'junk' },
  'selected options with junk and unknown ids': { selectedOptions: [null, 5, {}, 'gone'] },
  'wargear that is not a record': { wargear: 'junk' },
  'wargear with junk inside': { wargear: { x: null, y: { a: 'b' } } },
  'a junk quantity and warlord flag': { quantity: 'x', isWarlord: 'yes' },
  'datasheet content that is never stored': {
    modelGroups: { x: null },
    pointTiers: [{ composition: null, points: 5 }, null],
    options: 'junk',
    stats: null,
  },
};

describe.runIf(HAS_REAL_DATA)(
  'a hand-edited stored unit never crashes load or the unit screen',
  () => {
    for (const [name, hostile] of Object.entries(HOSTILE)) {
      it(`${name}: a datasheet that exists`, async () => {
        const unit = { ...storedSquad, ...hostile };
        const result = await loadText(envelopeText(JSON.stringify(unit)));
        expect(result.blocked).toBe(false);
        expect(unitsOf(result.armies)).toHaveLength(1);
        unitsOf(result.armies).forEach(useLikeTheApp);
      });

      it(`${name}: a datasheet that is gone (placeholder)`, async () => {
        const ghost = { ...storedSquad, ...hostile, datasheetId: 'ghost', name: 'Ghost' };
        const result = await loadText(envelopeText(JSON.stringify(ghost)));
        expect(result.blocked).toBe(false);
        const [stub] = unitsOf(result.armies);
        expect(stub.missingDatasheet).toBe(true);
        useLikeTheApp(stub);
      });
    }

    it('does not pollute Object.prototype through __proto__ keys', async () => {
      // Raw text: an object literal would set the prototype instead of holding the key.
      const unit =
        '{"instanceId":"u","datasheetId":"beast-snagga-boyz","roster":"Orks","name":"U",' +
        '"__proto__":{"polluted":true},"composition":{"__proto__":3},' +
        '"wargear":{"__proto__":{"polluted":1}},"selectedOptions":["__proto__"]}';
      const result = await loadText(envelopeText(unit));
      expect(result.blocked).toBe(false);
      expect(({} as Record<string, unknown>).polluted).toBeUndefined();
      const [loaded] = unitsOf(result.armies);
      expect(Object.getPrototypeOf(loaded)).toBe(Object.prototype);
      expect(Object.getPrototypeOf(loaded.composition)).toBe(Object.prototype);
      useLikeTheApp(loaded);
    });
  }
);
