import { afterEach, beforeEach, describe, it, expect } from 'vitest';
import type { Army, ArmyEdition, ModelGroup, Unit, UnitOption } from '../types/army';
import type { StoredArmy, StoredUnit } from '../types/storedArmy';
import { isKnownRoster } from './rosterLoader';
import type { RosterLoader } from './rosterLoader';
import { createRealDataLoader, HAS_REAL_DATA } from './testRealData';
import { CATEGORIES } from './armyUnitIds';
import type { UnitCategory } from './armyUnitIds';
import {
  buildRosterIndex,
  compareArmyChoices,
  hydrateArmies,
  hydrateArmy,
  hydrateArmyWithRosters,
  hydrateUnit,
  toStoredArmy,
  toStoredUnit,
  withRoster,
} from './storedArmyHydration';
import type { ChoiceLoss, HydrationResult, RosterLoad } from './storedArmyHydration';
import {
  applyTypeCountChange,
  applyTypeItemChange,
  getUnitTypeView,
  getUnitTypeWarnings,
} from './unitTypeWargear';
import {
  calculateArmyPoints,
  calculateUnitPoints,
  createArmyUnit,
  getSafeUnitPoints,
  SUPPORTED_FACTIONS,
} from './unitUtils';
import { SUB_FACTIONS } from '../data/subFactions';
import { fakeEditionLoader, fakeEleventhEdition } from './testEditions';
import { getArmyTotalPoints } from './armyLimits';
import { parseStoredEnvelope } from './storedArmyShape';

/** The real faction files, as the app loads them, with no browser. */
const real: RosterLoader = createRealDataLoader();

// ---------------------------------------------------------------------------
// Helpers
// ---------------------------------------------------------------------------

const categoryOf = (unit: Unit): UnitCategory => {
  if (unit.role === 'HQ') return 'characters';
  if (unit.role === 'TROOPS') return 'battleline';
  if (unit.role === 'DEDICATED_TRANSPORT') return 'dedicatedTransports';
  return 'otherDatasheets';
};

const emptyArmy = (id: string, faction: string, subFaction?: string): Army => {
  const army: Army = {
    id,
    armyName: `${id} army`,
    edition: '10th',
    faction,
    detachment: 'Some Detachment',
    points: 2000,
    characters: [],
    battleline: [],
    dedicatedTransports: [],
    otherDatasheets: [],
    alliedUnits: [],
  };
  if (subFaction !== undefined) army.subFaction = subFaction;
  return army;
};

/**
 * An army of up to `perCategory` real units per category from a roster, each created as the UI
 * creates it. Every unit with options gets its first option selected, and the first character
 * is the Warlord.
 */
const realArmy = async (
  id: string,
  faction: string,
  subFaction?: string,
  perCategory = 3
): Promise<Army> => {
  const roster: Unit[] = await real.loadRoster(subFaction ?? faction, '10th');
  const army: Army = emptyArmy(id, faction, subFaction);
  const taken: Record<UnitCategory, number> = {
    characters: 0,
    battleline: 0,
    dedicatedTransports: 0,
    otherDatasheets: 0,
    alliedUnits: 0,
  };
  for (const datasheet of roster) {
    const category: UnitCategory = categoryOf(datasheet);
    if (taken[category] >= perCategory || datasheet.id === 'max-point-tester') continue;
    taken[category] += 1;
    const options: string[] = datasheet.options.slice(0, 1).map((option: UnitOption) => option.id);
    const unit: Unit = createArmyUnit(datasheet, options);
    if (category === 'characters' && taken.characters === 1) unit.isWarlord = true;
    army[category].push(unit);
  }
  return army;
};

const allUnits = (army: Army): Unit[] => CATEGORIES.flatMap((category) => army[category]);

const allStored = (army: StoredArmy): StoredUnit[] => CATEGORIES.flatMap((c) => army[c]);

const storedUnit = (overrides: Partial<StoredUnit> = {}): StoredUnit & { roster: string } => ({
  instanceId: 'unit-1',
  datasheetId: 'boyz',
  name: 'Boyz',
  ...overrides,
  roster: overrides.roster ?? 'Orks',
});

/** The same record as storage holds it in an army of that roster: no `roster`. */
const own = (record: StoredUnit): StoredUnit => {
  const bare: StoredUnit = { ...record };
  delete bare.roster;
  return bare;
};

const storedArmy = (overrides: Partial<StoredArmy> = {}): StoredArmy => ({
  id: 'army-1',
  armyName: 'Test',
  edition: '10th',
  faction: 'Orks',
  detachment: 'D',
  points: 2000,
  characters: [],
  battleline: [],
  dedicatedTransports: [],
  otherDatasheets: [],
  alliedUnits: [],
  ...overrides,
});

const stats = {
  movement: 6,
  toughness: 4,
  save: '3+',
  wounds: 2,
  leadership: '6+',
  objectiveControl: 1,
};

const group = (id: string, min: number, max: number): ModelGroup => ({
  id,
  name: id,
  category: 'follower',
  stats,
  minQuantity: min,
  maxQuantity: max,
  availableOptions: [],
  equippedWargear: [],
});

interface FixtureSpec {
  id: string;
  name?: string;
  groups: Record<string, [number, number]>;
  tiers: { composition: Record<string, number>; points: number }[];
  options?: UnitOption[];
}

/** A small hand-built datasheet in the 6.4 schema, so a test can change its data between loads. */
const fixtureUnit = (spec: FixtureSpec, roster = 'Orks'): Unit => ({
  id: spec.id,
  name: spec.name ?? spec.id,
  faction: roster,
  role: 'TROOPS',
  basePoints: spec.tiers[0].points,
  stats,
  options: spec.options ?? [],
  weapons: [],
  abilities: [],
  modelGroups: Object.fromEntries(
    Object.entries(spec.groups).map(([id, [min, max]]) => [id, group(id, min, max)])
  ),
  pointTiers: spec.tiers,
});

const fixtureLoad =
  (rosters: Record<string, Unit[]>) =>
  async (roster: string): Promise<Unit[]> => {
    if (!(roster in rosters)) throw new Error(`no roster ${roster}`);
    return rosters[roster];
  };

const SQUAD_V1: FixtureSpec = {
  id: 'squad',
  name: 'Squad',
  groups: { grunt: [5, 10], boss: [1, 1] },
  tiers: [
    { composition: { grunt: 5, boss: 1 }, points: 100 },
    { composition: { grunt: 10, boss: 1 }, points: 200 },
  ],
  options: [
    { id: 'banner', name: 'Banner', points: 10 },
    { id: 'horn', name: 'Horn', points: 5 },
  ],
};

// ---------------------------------------------------------------------------
// toStored*
// ---------------------------------------------------------------------------

describe('toStoredUnit and toStoredArmy', () => {
  it.runIf(HAS_REAL_DATA)(
    'stores the references and choices of a unit as created, and nothing derived',
    async () => {
      const roster: Unit[] = await real.loadRoster('Orks', '10th');
      const sheet: Unit = roster.find((u: Unit) => u.options.length > 0)!;
      const unit: Unit = createArmyUnit(sheet, [sheet.options[0].id]);
      const stored: StoredUnit = toStoredUnit(unit);
      expect(stored).toEqual({
        instanceId: unit.id,
        datasheetId: sheet.id,
        // No army given, so the roster is written.
        roster: 'Orks',
        name: sheet.name,
        composition: unit.composition,
        selectedOptions: [sheet.options[0].id],
      });
      // quantity 1 and a missing warlord flag are not stored
      expect('quantity' in stored).toBe(false);
      expect('isWarlord' in stored).toBe(false);
      const text: string = JSON.stringify(stored);
      expect(text).not.toContain('totalPoints');
      expect(text).not.toContain('modelGroups');
      expect(text).not.toContain('weapons');
    }
  );

  it('stores quantity only when it is not 1 and isWarlord only when true', () => {
    const base: Unit = createArmyUnit(fixtureUnit(SQUAD_V1));
    expect(toStoredUnit({ ...base, quantity: 3, isWarlord: true })).toMatchObject({
      quantity: 3,
      isWarlord: true,
    });
    const plain: StoredUnit = toStoredUnit({ ...base, quantity: 1, isWarlord: false });
    expect('quantity' in plain).toBe(false);
    expect('isWarlord' in plain).toBe(false);
    // A quantity the stored-unit sanitizer would drop (task 6.19e) is never stored either.
    for (const bad of [0, -2, 2.5, Number.NaN, Infinity, 1e300]) {
      expect('quantity' in toStoredUnit({ ...base, quantity: bad }), String(bad)).toBe(false);
    }
    const undef: StoredUnit = toStoredUnit({ ...base, quantity: undefined, isWarlord: undefined });
    expect('quantity' in undef).toBe(false);
  });

  it.runIf(HAS_REAL_DATA)(
    'keeps the chapter roster of a base datasheet in a Blood Angels army',
    async () => {
      const army: Army = await realArmy('ba', 'Space Marines', 'Blood Angels');
      const stored: StoredArmy = toStoredArmy(army);
      expect(stored.subFaction).toBe('Blood Angels');
      // All from the army's own roster, so none names it.
      expect(allStored(stored).filter((u: StoredUnit) => 'roster' in u)).toEqual([]);
      const hydrated: Army = (await hydrateArmy(stored, real.loadRoster)).army;
      expect(new Set(allUnits(hydrated).map((u: Unit) => u.roster))).toEqual(
        new Set(['Blood Angels'])
      );
      // a base Space Marines datasheet, stamped with the chapter name
      const base: Unit[] = await real.loadRoster('Space Marines', '10th');
      const baseIds: Set<string> = new Set(base.map((u: Unit) => u.id));
      expect(allStored(stored).some((u: StoredUnit) => baseIds.has(u.datasheetId))).toBe(true);
    }
  );

  it('falls back for a unit without datasheetId or roster, and keeps unknown army fields', () => {
    const unit: Unit = {
      ...createArmyUnit(fixtureUnit(SQUAD_V1)),
      id: 'squad-1700000000000-4',
    };
    delete unit.datasheetId;
    delete unit.roster;
    const army: Army = { ...emptyArmy('a', 'Orks'), characters: [unit] };
    const stored: StoredArmy = toStoredArmy({ ...army, notes: 'keep me' } as Army);
    expect(stored.characters[0]).toMatchObject({
      instanceId: 'squad-1700000000000-4',
      datasheetId: 'unknown',
    });
    // Its faction is the army's own roster.
    expect('roster' in stored.characters[0]).toBe(false);
    expect((stored as unknown as Record<string, unknown>).notes).toBe('keep me');
  });

  it('never derives a datasheet from the instance id', () => {
    const base: Unit = createArmyUnit(fixtureUnit(SQUAD_V1));
    delete base.datasheetId;
    for (const id of ['sm-intercessors-1700000000000-3', 'boyz', '__proto__']) {
      expect(toStoredUnit({ ...base, id })).toMatchObject({
        instanceId: id,
        datasheetId: 'unknown',
      });
    }
  });

  it('gives every army unit a datasheetId: created, copied, hydrated and placeholder', async () => {
    const created: Unit = createArmyUnit(fixtureUnit(SQUAD_V1));
    const copied: Unit = { ...created, id: 'copy0001' };
    const stored: StoredArmy = storedArmy({
      battleline: [
        storedUnit({ instanceId: 'a', datasheetId: 'squad', name: 'Squad' }),
        storedUnit({ instanceId: 'b', datasheetId: 'gone', name: 'Gone' }),
      ],
    });
    const hydrated: Army = (
      await hydrateArmy(stored, fixtureLoad({ Orks: [fixtureUnit(SQUAD_V1)] }))
    ).army;
    expect([created, copied, ...hydrated.battleline].map((u: Unit) => u.datasheetId)).toEqual([
      'squad',
      'squad',
      'squad',
      'gone',
    ]);
  });

  it('does not store malformed values of a unit', () => {
    const hostile = {
      ...createArmyUnit(fixtureUnit(SQUAD_V1)),
      composition: 'nope',
      selectedOptions: [1, 'ok', null],
      quantity: 'many',
    } as unknown as Unit;
    const stored: StoredUnit = toStoredUnit(hostile);
    expect(stored.selectedOptions).toEqual(['ok']);
    expect('composition' in stored).toBe(false);
    expect('quantity' in stored).toBe(false);
  });
});

// ---------------------------------------------------------------------------
// Round trip
// ---------------------------------------------------------------------------

describe.runIf(HAS_REAL_DATA)('toStoredArmy -> hydrateArmy -> toStoredArmy', () => {
  const CASES: [string, string, string | undefined][] = [
    ['Orks', 'Orks', undefined],
    ['Astra Militarum', 'Astra Militarum', undefined],
    ["T'au Empire", "T'au Empire", undefined],
    ['Necrons', 'Necrons', undefined],
    ['Space Marines', 'Space Marines', undefined],
    ['Blood Angels', 'Space Marines', 'Blood Angels'],
    ['Space Wolves', 'Space Marines', 'Space Wolves'],
  ];

  it.each(CASES)('is idempotent and keeps prices for %s', async (label, faction, subFaction) => {
    const army: Army = await realArmy(label, faction, subFaction, 4);
    expect(allUnits(army).length).toBeGreaterThan(5);
    const first: StoredArmy = toStoredArmy(army);
    const hydrated = await hydrateArmy(first, real.loadRoster);
    expect(hydrated.missing).toEqual([]);
    expect(hydrated.relinked).toEqual([]);
    expect(hydrated.failedRosters).toEqual([]);
    const second: StoredArmy = toStoredArmy(hydrated.army);
    expect(second).toEqual(first);
    expect(JSON.stringify(second)).toBe(JSON.stringify(first));
    // and again, from the hydrated army
    expect(toStoredArmy((await hydrateArmy(second, real.loadRoster)).army)).toEqual(first);
    // prices come from current data and agree with the price at add time
    expect(calculateArmyPoints(allUnits(hydrated.army))).toBe(calculateArmyPoints(allUnits(army)));
    // units look like the units the UI made
    allUnits(hydrated.army).forEach((unit: Unit, i: number) => {
      const original: Unit = allUnits(army)[i];
      expect(unit.id).toBe(original.id);
      expect(unit.datasheetId).toBe(original.datasheetId);
      expect(unit.faction).toBe(original.faction);
      expect(unit.totalPoints).toBe(original.totalPoints);
      expect(unit.composition).toEqual(original.composition);
      expect(unit.selectedOptions).toEqual(original.selectedOptions);
      expect(unit.isWarlord).toBe(original.isWarlord);
    });
  });

  it('keeps unknown army fields through the whole trip', async () => {
    const army: Army = { ...(await realArmy('x', 'Orks')), notes: 'hello' } as Army;
    const first: StoredArmy = toStoredArmy(army);
    const hydrated = await hydrateArmy(first, real.loadRoster);
    expect((hydrated.army as unknown as Record<string, unknown>).notes).toBe('hello');
    expect(toStoredArmy(hydrated.army)).toEqual(first);
  });

  it('shares the cached datasheet objects instead of copying them', async () => {
    const army: Army = await realArmy('share', 'Orks');
    const hydrated = await hydrateArmy(toStoredArmy(army), real.loadRoster);
    const roster: Unit[] = await real.loadRoster('Orks', '10th');
    const unit: Unit = hydrated.army.characters[0] ?? hydrated.army.battleline[0];
    const sheet: Unit = roster.find((u: Unit) => u.id === unit.datasheetId)!;
    expect(unit).not.toBe(sheet);
    expect(unit.modelGroups).toBe(sheet.modelGroups);
    expect(unit.weapons).toBe(sheet.weapons);
    expect(unit.pointTiers).toBe(sheet.pointTiers);
    // the datasheet itself is untouched by hydration
    expect(sheet.composition).toBeUndefined();
    expect(sheet.selectedOptions).toBeUndefined();
  });

  it('gives a repeated instance id a fresh one instead of keeping two units with one id', async () => {
    const roster: Unit[] = await real.loadRoster('Orks', '10th');
    const stored: StoredArmy = storedArmy({
      battleline: [
        storedUnit({ instanceId: 'same', datasheetId: roster[0].id, name: roster[0].name }),
        storedUnit({ instanceId: 'same', datasheetId: roster[1].id, name: roster[1].name }),
      ],
    });
    const { army } = await hydrateArmy(stored, real.loadRoster);
    expect(army.battleline[0].id).toBe('same');
    expect(army.battleline[1].id).not.toBe('same');
  });
});

// ---------------------------------------------------------------------------
// Missing datasheets, re-link, failed rosters
// ---------------------------------------------------------------------------

describe('a datasheet that is not found', () => {
  const ghost: StoredUnit = storedUnit({
    instanceId: 'ghost-17',
    datasheetId: 'no-such-unit',
    name: 'Nonexistent Squad',
    composition: { a: 5, b: 2 },
    selectedOptions: ['x'],
    quantity: 4,
    isWarlord: true,
  });

  it.runIf(HAS_REAL_DATA)('becomes a stub at 0 points that keeps the stored choices', async () => {
    const result: HydrationResult = await hydrateArmies(
      [storedArmy({ characters: [ghost] })],
      real.loadRoster
    );
    const stub: Unit = result.armies[0].characters[0];
    expect(stub).toMatchObject({
      id: 'ghost-17',
      name: 'Nonexistent Squad',
      faction: 'Orks',
      role: 'HQ',
      basePoints: 0,
      totalPoints: 0,
      missingDatasheet: true,
      datasheetId: 'no-such-unit',
      roster: 'Orks',
      composition: { a: 5, b: 2 },
      selectedOptions: ['x'],
      quantity: 4,
      isWarlord: true,
      options: [],
      weapons: [],
      abilities: [],
    });
    expect(Object.values(stub.stats).every((v) => v === 0)).toBe(true);
    expect(getSafeUnitPoints(stub)).toBe(0);
    expect(result.missing).toEqual([
      {
        armyId: 'army-1',
        armyName: 'Test',
        unitName: 'Nonexistent Squad',
        roster: 'Orks',
        datasheetId: 'no-such-unit',
      },
    ]);
    expect(result.failedRosters).toEqual([]);
  });

  it.runIf(HAS_REAL_DATA)(
    'dehydrates to exactly the stored record, in every category',
    async () => {
      const records: StoredUnit[] = [
        ghost,
        storedUnit({ instanceId: 'g2', datasheetId: 'gone-2', name: 'Gone Two' }),
        storedUnit({
          instanceId: 'g3',
          datasheetId: 'gone-3',
          name: 'Gone Three',
          composition: {},
        }),
      ];
      const stored: StoredArmy = storedArmy({
        characters: [records[0]],
        dedicatedTransports: [records[1]],
        alliedUnits: [records[2]],
      });
      const { army } = await hydrateArmy(stored, real.loadRoster);
      expect(army.characters[0].role).toBe('HQ');
      expect(army.dedicatedTransports[0].role).toBe('DEDICATED_TRANSPORT');
      expect(army.alliedUnits[0].role).toBe('ELITES');
      const written: StoredArmy = {
        ...stored,
        characters: [own(records[0])],
        dedicatedTransports: [own(records[1])],
        alliedUnits: [own(records[2])],
      };
      expect(toStoredArmy(army)).toEqual(written);
      // And that record is stable: it loads and saves byte for byte.
      const again = await hydrateArmy(written, real.loadRoster);
      expect(JSON.stringify(toStoredArmy(again.army))).toBe(JSON.stringify(written));
    }
  );

  it.runIf(HAS_REAL_DATA)('does not count towards the army total', async () => {
    const roster: Unit[] = await real.loadRoster('Orks', '10th');
    const boss: Unit = roster.find((u: Unit) => u.role === 'HQ')!;
    const { army } = await hydrateArmy(
      storedArmy({
        characters: [storedUnit({ instanceId: 'a', datasheetId: boss.id, name: boss.name }), ghost],
      }),
      real.loadRoster
    );
    expect(calculateArmyPoints(army.characters)).toBe(getSafeUnitPoints(army.characters[0]));
    expect(army.characters[0].totalPoints).toBeGreaterThan(0);
  });

  describe('name re-link', () => {
    it.runIf(HAS_REAL_DATA)(
      'finds a unit again by its name when the name matches exactly one unit',
      async () => {
        const result = await hydrateArmy(
          storedArmy({
            battleline: [
              storedUnit({ instanceId: 'b1', datasheetId: 'orks-boyz-old', name: 'Boyz' }),
            ],
          }),
          real.loadRoster
        );
        const unit: Unit = result.army.battleline[0];
        expect(unit.missingDatasheet).toBeUndefined();
        expect(unit.datasheetId).toBe('boyz');
        expect(unit.id).toBe('b1');
        expect(unit.totalPoints).toBe(80);
        expect(result.relinked).toHaveLength(1);
        expect(result.relinked[0]).toMatchObject({
          datasheetId: 'orks-boyz-old',
          unitName: 'Boyz',
        });
        expect(result.missing).toEqual([]);
        // the new id is what gets saved
        expect(toStoredUnit(unit).datasheetId).toBe('boyz');
      }
    );

    it.runIf(HAS_REAL_DATA)(
      'does not re-link when the name matches two units (Space Wolves Wolf Guard Headtakers)',
      async () => {
        const roster: Unit[] = await real.loadRoster('Space Wolves', '10th');
        const same: Unit[] = roster.filter((u: Unit) => u.name === 'Wolf Guard Headtakers');
        expect(same).toHaveLength(2);
        const result = await hydrateArmy(
          storedArmy({
            faction: 'Space Marines',
            subFaction: 'Space Wolves',
            otherDatasheets: [
              storedUnit({
                instanceId: 'h1',
                datasheetId: 'old-headtakers',
                roster: 'Space Wolves',
                name: 'Wolf Guard Headtakers',
              }),
            ],
          }),
          real.loadRoster
        );
        expect(result.army.otherDatasheets[0].missingDatasheet).toBe(true);
        expect(result.missing).toHaveLength(1);
        expect(result.relinked).toEqual([]);
      }
    );

    it.runIf(HAS_REAL_DATA)('finds each Headtakers by its own id, never by name', async () => {
      const result = await hydrateArmy(
        storedArmy({
          otherDatasheets: ['wolf-guard-headtakers', 'wolf-guard-headtakers-2'].map((id, i) =>
            storedUnit({
              instanceId: `h${i}`,
              datasheetId: id,
              roster: 'Space Wolves',
              name: 'Wolf Guard Headtakers',
            })
          ),
        }),
        real.loadRoster
      );
      expect(result.army.otherDatasheets.map((u: Unit) => u.datasheetId)).toEqual([
        'wolf-guard-headtakers',
        'wolf-guard-headtakers-2',
      ]);
      expect(result.missing).toEqual([]);
    });

    it('needs an exact name', () => {
      const index = buildRosterIndex([fixtureUnit(SQUAD_V1)]);
      const lower = storedUnit({ datasheetId: 'x', name: 'squad', roster: 'Orks' });
      expect(hydrateUnit(lower, index, 'battleline').status).toBe('missing');
      const exact = storedUnit({ datasheetId: 'x', name: 'Squad', roster: 'Orks' });
      expect(hydrateUnit(exact, index, 'battleline').status).toBe('relinked');
    });

    it('prefers the id over the name', () => {
      const a: Unit = fixtureUnit({ ...SQUAD_V1, id: 'a', name: 'Same' });
      const b: Unit = fixtureUnit({ ...SQUAD_V1, id: 'b', name: 'Same' });
      const result = hydrateUnit(
        storedUnit({ datasheetId: 'b', name: 'Same' }),
        buildRosterIndex([a, b]),
        'battleline'
      );
      expect(result.status).toBe('found');
      expect(result.unit.datasheetId).toBe('b');
    });
  });

  describe('a roster that fails to load', () => {
    it.runIf(HAS_REAL_DATA)(
      'makes its units stubs and reports the roster as failed, not missing',
      async () => {
        const orks: Unit[] = await real.loadRoster('Orks', '10th');
        const load = async (roster: string): Promise<Unit[]> => {
          if (roster === 'Necrons') throw new Error('network down');
          return real.loadRoster(roster, '10th');
        };
        const necron = storedUnit({
          instanceId: 'n1',
          datasheetId: 'warriors',
          roster: 'Necrons',
          name: 'Necron Warriors',
          composition: { a: 10 },
        });
        const stored: StoredArmy = storedArmy({
          battleline: [
            storedUnit({ instanceId: 'o1', datasheetId: orks[0].id, name: orks[0].name }),
            necron,
          ],
        });
        const result = await hydrateArmies([stored], load);
        expect(result.failedRosters).toEqual([{ edition: '10th', roster: 'Necrons' }]);
        expect(result.missing).toEqual([]);
        expect(result.armies[0].battleline[0].missingDatasheet).toBeUndefined();
        expect(result.armies[0].battleline[1].missingDatasheet).toBe(true);
        expect(result.armies[0].battleline[1].totalPoints).toBe(0);
        // saving after a transient failure loses nothing
        expect(toStoredArmy(result.armies[0]).battleline[1]).toEqual(necron);
        // Necrons is not this army's roster, so it stays written.
        expect(toStoredArmy(result.armies[0]).battleline[1].roster).toBe('Necrons');
      }
    );

    it('does not re-link or look anywhere when the roster failed', () => {
      expect(hydrateUnit(storedUnit(), null, 'battleline').status).toBe('rosterFailed');
    });

    it.runIf(HAS_REAL_DATA)(
      'loads each distinct roster once and one failure leaves the others alone',
      async () => {
        const calls: string[] = [];
        const load = async (roster: string): Promise<Unit[]> => {
          calls.push(roster);
          if (roster === 'Orks') throw new Error('boom');
          return real.loadRoster(roster, '10th');
        };
        const result = await hydrateArmies(
          [
            storedArmy({ id: 'a', battleline: [storedUnit(), storedUnit({ instanceId: 'u2' })] }),
            storedArmy({
              id: 'b',
              battleline: [storedUnit({ roster: 'Necrons', datasheetId: 'x', name: 'X' })],
            }),
          ],
          load
        );
        expect(calls.sort()).toEqual(['Necrons', 'Orks']);
        expect(result.failedRosters).toEqual([{ edition: '10th', roster: 'Orks' }]);
        expect(result.missing.map((m) => m.roster)).toEqual(['Necrons']);
        expect(result.armies).toHaveLength(2);
      }
    );

    it('handles an army with no units and an empty list', async () => {
      expect(await hydrateArmies([], real.loadRoster)).toEqual({
        armies: [],
        failedRosters: [],
        missing: [],
        relinked: [],
      });
      const one = await hydrateArmies([storedArmy()], async () => {
        throw new Error('never called');
      });
      expect(one.armies[0].characters).toEqual([]);
      expect(one.failedRosters).toEqual([]);
    });
  });
});

// ---------------------------------------------------------------------------
// Data changes
// ---------------------------------------------------------------------------

describe('armies follow the data', () => {
  const V1: Unit = fixtureUnit(SQUAD_V1);

  const saved = (): StoredArmy => {
    const unit: Unit = {
      ...createArmyUnit(V1, ['banner']),
      composition: { grunt: 8, boss: 1 },
    };
    return toStoredArmy({ ...emptyArmy('a', 'Orks'), battleline: [unit] });
  };

  it('prices from the current tiers, not the price at add time', async () => {
    const stored: StoredArmy = saved();
    const cheaper: Unit = fixtureUnit({
      ...SQUAD_V1,
      tiers: [
        { composition: { grunt: 5, boss: 1 }, points: 90 },
        { composition: { grunt: 10, boss: 1 }, points: 150 },
      ],
    });
    const v1 = await hydrateArmy(stored, fixtureLoad({ Orks: [V1] }));
    const v2 = await hydrateArmy(stored, fixtureLoad({ Orks: [cheaper] }));
    // 8 grunts + boss = 9 models -> the 11-model tier, plus the 10-point banner
    expect(v1.army.battleline[0].totalPoints).toBe(210);
    expect(v2.army.battleline[0].totalPoints).toBe(160);
    // the stored form holds no price, so nothing else changed
    expect(toStoredArmy(v2.army)).toEqual(stored);
  });

  it('drops a composition group the datasheet no longer has and fills new ones', async () => {
    const stored: StoredArmy = saved();
    stored.battleline[0].composition = { grunt: 7, boss: 1, 'old-group': 3 };
    const result = await hydrateArmy(stored, fixtureLoad({ Orks: [V1] }));
    expect(result.army.battleline[0].composition).toEqual({ grunt: 7, boss: 1 });
    expect(toStoredArmy(result.army).battleline[0].composition).toEqual({ grunt: 7, boss: 1 });

    const renamed: Unit = fixtureUnit({
      ...SQUAD_V1,
      groups: { brute: [5, 10], boss: [1, 1] },
      tiers: [{ composition: { brute: 5, boss: 1 }, points: 100 }],
    });
    const after = await hydrateArmy(stored, fixtureLoad({ Orks: [renamed] }));
    expect(after.army.battleline[0].composition).toEqual({ brute: 5, boss: 1 });
  });

  it('clamps counts to the new limits and raises them to the unit minimum', async () => {
    const stored: StoredArmy = saved();
    const smaller: Unit = fixtureUnit({
      ...SQUAD_V1,
      groups: { grunt: [3, 6], boss: [1, 1] },
      tiers: [{ composition: { grunt: 3, boss: 1 }, points: 70 }],
    });
    const clamped = await hydrateArmy(stored, fixtureLoad({ Orks: [smaller] }));
    expect(clamped.army.battleline[0].composition).toEqual({ grunt: 6, boss: 1 });
    const tooFew: StoredArmy = saved();
    tooFew.battleline[0].composition = { grunt: 1, boss: 1 };
    const raised = await hydrateArmy(tooFew, fixtureLoad({ Orks: [V1] }));
    expect(raised.army.battleline[0].composition).toEqual({ grunt: 5, boss: 1 });
    expect(raised.army.battleline[0].totalPoints).toBe(110);
  });

  it('resets an option that no longer exists and keeps the others', async () => {
    const stored: StoredArmy = saved();
    stored.battleline[0].selectedOptions = ['banner', 'gone', 'horn'];
    const noHorn: Unit = fixtureUnit({
      ...SQUAD_V1,
      options: [{ id: 'banner', name: 'Banner', points: 10 }],
    });
    const result = await hydrateArmy(stored, fixtureLoad({ Orks: [noHorn] }));
    const unit: Unit = result.army.battleline[0];
    expect(unit.selectedOptions).toEqual(['banner']);
    expect(unit.totalPoints).toBe(calculateUnitPoints(unit, ['banner']));
    // saving no longer holds the stale ids
    expect(toStoredArmy(result.army).battleline[0].selectedOptions).toEqual(['banner']);
  });

  it('keeps a selected option and prices it from the data', async () => {
    const dearer: Unit = fixtureUnit({
      ...SQUAD_V1,
      options: [{ id: 'banner', name: 'Banner', points: 25 }],
    });
    const result = await hydrateArmy(saved(), fixtureLoad({ Orks: [dearer] }));
    expect(result.army.battleline[0].totalPoints).toBe(200 + 25);
  });

  it('takes the name from the datasheet', async () => {
    const renamed: Unit = fixtureUnit({ ...SQUAD_V1, name: 'Squad Renamed' });
    const result = await hydrateArmy(saved(), fixtureLoad({ Orks: [renamed] }));
    expect(result.army.battleline[0].name).toBe('Squad Renamed');
    expect(toStoredArmy(result.army).battleline[0].name).toBe('Squad Renamed');
  });

  it('does not let the datasheet leak instance state into a unit', async () => {
    const dirty: Unit = {
      ...fixtureUnit(SQUAD_V1),
      totalPoints: 9999,
      selectedOptions: ['horn'],
      isWarlord: true,
      composition: { grunt: 10, boss: 1 },
    };
    const stored: StoredArmy = saved();
    delete stored.battleline[0].selectedOptions;
    const unit: Unit = (await hydrateArmy(stored, fixtureLoad({ Orks: [dirty] }))).army
      .battleline[0];
    expect(unit.isWarlord).toBeUndefined();
    expect(unit.selectedOptions).toEqual([]);
    expect(unit.totalPoints).toBe(200);
    expect(unit.composition).toEqual({ grunt: 8, boss: 1 });
  });
});

// ---------------------------------------------------------------------------
// Did every choice carry over?
// ---------------------------------------------------------------------------

describe('compareArmyChoices', () => {
  const V1: Unit = fixtureUnit(SQUAD_V1);

  const chosenArmy = (overrides: Partial<Unit> = {}): Army => ({
    ...emptyArmy('army-0', 'Orks'),
    battleline: [
      {
        ...createArmyUnit(V1, ['banner']),
        composition: { grunt: 8, boss: 1 },
        totalPoints: 210,
        ...overrides,
      },
    ],
  });

  const compare = async (chosen: Army, load: RosterLoad): Promise<ChoiceLoss[]> => {
    const result = await hydrateArmies([toStoredArmy(chosen)], load);
    return compareArmyChoices(chosen, result.armies[0], result.failedRosters);
  };

  it.runIf(HAS_REAL_DATA)(
    'is empty when every choice carried over (real data, several factions)',
    async () => {
      for (const [faction, subFaction] of [
        ['Orks', undefined],
        ['Astra Militarum', undefined],
        ['Space Marines', 'Blood Angels'],
      ] as [string, string | undefined][]) {
        const army: Army = await realArmy('army-0', faction, subFaction, 4);
        expect(await compare(army, real.loadRoster), faction).toEqual([]);
      }
    }
  );

  it('does not treat a changed price as a lost choice', async () => {
    const repriced: Unit = fixtureUnit({
      ...SQUAD_V1,
      tiers: [
        { composition: { grunt: 5, boss: 1 }, points: 1 },
        { composition: { grunt: 10, boss: 1 }, points: 2 },
      ],
    });
    expect(await compare(chosenArmy(), fixtureLoad({ Orks: [repriced] }))).toEqual([]);
    // nor a stale stored price
    expect(await compare(chosenArmy({ totalPoints: 1 }), fixtureLoad({ Orks: [V1] }))).toEqual([]);
  });

  it('ignores zero counts, and a unit with no stored counts', async () => {
    const withZero: Unit = fixtureUnit({
      ...SQUAD_V1,
      groups: { grunt: [5, 10], boss: [1, 1], extra: [0, 2] },
      tiers: [
        { composition: { grunt: 5, boss: 1, extra: 0 }, points: 100 },
        { composition: { grunt: 10, boss: 1, extra: 0 }, points: 200 },
      ],
    });
    expect(await compare(chosenArmy(), fixtureLoad({ Orks: [withZero] }))).toEqual([]);
    const noCounts: Army = chosenArmy({ composition: undefined });
    expect(await compare(noCounts, fixtureLoad({ Orks: [V1] }))).toEqual([]);
  });

  it('reports a datasheet that was not found', async () => {
    const losses: ChoiceLoss[] = await compare(chosenArmy(), fixtureLoad({ Orks: [] }));
    expect(losses).toEqual([
      {
        armyId: 'army-0',
        armyName: 'army-0 army',
        unitName: 'Squad',
        kind: 'datasheet-missing',
        reason: 'its datasheet was not found',
      },
    ]);
  });

  it('reports a roster that could not be loaded as unavailable, not missing', async () => {
    const losses: ChoiceLoss[] = await compare(chosenArmy(), fixtureLoad({}));
    expect(losses).toHaveLength(1);
    expect(losses[0]).toMatchObject({ unitName: 'Squad', kind: 'roster-unavailable' });
  });

  it('reports changed model counts', async () => {
    const smaller: Unit = fixtureUnit({
      ...SQUAD_V1,
      groups: { grunt: [3, 6], boss: [1, 1] },
      tiers: [{ composition: { grunt: 3, boss: 1 }, points: 70 }],
    });
    const losses: ChoiceLoss[] = await compare(chosenArmy(), fixtureLoad({ Orks: [smaller] }));
    expect(losses).toHaveLength(1);
    expect(losses[0]).toMatchObject({ kind: 'model-counts', unitName: 'Squad' });
    expect(losses[0].reason).toContain('9 to 7 models');
  });

  it('reports a model group that no longer exists', async () => {
    const renamed: Unit = fixtureUnit({
      ...SQUAD_V1,
      groups: { brute: [5, 10], boss: [1, 1] },
      tiers: [{ composition: { brute: 5, boss: 1 }, points: 100 }],
    });
    const losses: ChoiceLoss[] = await compare(chosenArmy(), fixtureLoad({ Orks: [renamed] }));
    expect(losses.map((l: ChoiceLoss) => l.kind)).toEqual(['model-counts']);
  });

  it('reports a selected option that no longer exists, by name', async () => {
    const noBanner: Unit = fixtureUnit({
      ...SQUAD_V1,
      options: [{ id: 'horn', name: 'Horn', points: 5 }],
    });
    const losses: ChoiceLoss[] = await compare(chosenArmy(), fixtureLoad({ Orks: [noBanner] }));
    expect(losses).toHaveLength(1);
    expect(losses[0]).toMatchObject({ kind: 'options', unitName: 'Squad' });
    expect(losses[0].reason).toContain('Banner');
  });

  it('reports every reason for every unit', async () => {
    const army: Army = chosenArmy();
    army.characters = [{ ...army.battleline[0], id: 'gone-1', datasheetId: 'x', name: 'Gone' }];
    const noBanner: Unit = fixtureUnit({ ...SQUAD_V1, options: [] });
    const losses: ChoiceLoss[] = await compare(army, fixtureLoad({ Orks: [noBanner] }));
    expect(losses.map((l: ChoiceLoss) => [l.unitName, l.kind])).toEqual([
      ['Gone', 'datasheet-missing'],
      ['Squad', 'options'],
    ]);
  });

  describe('against a hand-edited hydrated army', () => {
    const hydratedFor = async (chosen: Army): Promise<Army> =>
      (await hydrateArmies([toStoredArmy(chosen)], fixtureLoad({ Orks: [V1] }))).armies[0];

    it('reports a lost warlord', async () => {
      const chosen: Army = chosenArmy({ isWarlord: true });
      const hydrated: Army = await hydratedFor(chosen);
      expect(compareArmyChoices(chosen, hydrated)).toEqual([]);
      const unwarlorded: Army = {
        ...hydrated,
        battleline: [{ ...hydrated.battleline[0], isWarlord: false }],
      };
      expect(compareArmyChoices(chosen, unwarlorded).map((l: ChoiceLoss) => l.kind)).toEqual([
        'warlord',
      ]);
    });
  });
});

// ---------------------------------------------------------------------------
// Wargear (task 6.9b)
// ---------------------------------------------------------------------------
describe('wargear', () => {
  /** The fixture squad with a choice group on its boss: `fist` or `hammer`. */
  const withChoices = (spec: FixtureSpec = SQUAD_V1): Unit => {
    const sheet: Unit = fixtureUnit(spec);
    const boss: ModelGroup = (sheet.modelGroups as Record<string, ModelGroup>).boss;
    return {
      ...sheet,
      modelGroups: {
        ...sheet.modelGroups,
        boss: {
          ...boss,
          availableOptions: [
            { id: 'weapon-fist', description: 'Fist', groupId: 'weapon', name: 'Fist' },
            { id: 'weapon-hammer', description: 'Hammer', groupId: 'weapon', name: 'Hammer' },
          ],
          wargearGroups: [{ id: 'weapon', name: 'Weapon', min: 1, max: 1, defaultOptionIds: [] }],
        },
      },
    };
  };

  const savedWith = (wargear: StoredUnit['wargear']): StoredArmy =>
    storedArmy({
      battleline: [
        own(
          storedUnit({
            instanceId: 's-1',
            datasheetId: 'squad',
            name: 'Squad',
            composition: { grunt: 5, boss: 1 },
            ...(wargear === undefined ? {} : { wargear }),
          })
        ),
      ],
    });

  const hydrated = async (stored: StoredArmy, sheet: Unit): Promise<Unit> =>
    (await hydrateArmy(stored, fixtureLoad({ Orks: [sheet] }))).army.battleline[0];

  it('stores a unit’s wargear and leaves the field out when there is none', () => {
    const unit: Unit = {
      ...createArmyUnit(withChoices()),
      wargear: { boss: { 'weapon-fist': 1 } },
    };
    expect(toStoredUnit(unit).wargear).toEqual({ boss: { 'weapon-fist': 1 } });
    expect('wargear' in toStoredUnit({ ...unit, wargear: undefined })).toBe(false);
    expect('wargear' in toStoredUnit({ ...unit, wargear: {} })).toBe(false);
    expect('wargear' in toStoredUnit({ ...unit, wargear: { boss: { x: 0 } } })).toBe(false);
  });

  it('puts the stored wargear on the unit and saves it back unchanged', async () => {
    const stored: StoredArmy = savedWith({ boss: { 'weapon-hammer': 1 } });
    const result = await hydrateArmy(stored, fixtureLoad({ Orks: [withChoices()] }));
    expect(result.army.battleline[0].wargear).toEqual({ boss: { 'weapon-hammer': 1 } });
    expect(toStoredArmy(result.army)).toEqual(stored);
  });

  it.runIf(HAS_REAL_DATA)(
    'round-trips a real unit’s wargear (Sternguard sergeant, combi-weapon)',
    async () => {
      const roster: Unit[] = await real.loadRoster('Space Marines', '10th');
      const sheet: Unit = roster.find((u) => u.id === 'sternguard-veteran-squad') as Unit;
      const unit: Unit = {
        ...createArmyUnit(sheet),
        wargear: { 'sternguard-veteran-sergeant': { 'weapon-option-combi-weapon': 1 } },
      };
      const stored: StoredArmy = toStoredArmy({
        ...emptyArmy('a', 'Space Marines'),
        battleline: [unit],
      });
      const back = await hydrateArmy(stored, real.loadRoster);
      expect(back.army.battleline[0].wargear).toEqual(unit.wargear);
      expect(JSON.stringify(toStoredArmy(back.army))).toBe(JSON.stringify(stored));
    }
  );

  it('drops a pick for an option or a model group the datasheet no longer has, and keeps the rest', async () => {
    const stored: StoredArmy = savedWith({
      boss: { 'weapon-fist': 1, 'weapon-gone': 2 },
      'gone-group': { 'weapon-fist': 1 },
    });
    const unit: Unit = await hydrated(stored, withChoices());
    expect(unit.wargear).toEqual({ boss: { 'weapon-fist': 1 } });
    expect(
      toStoredArmy({ ...emptyArmy('a', 'Orks'), battleline: [unit] }).battleline[0].wargear
    ).toEqual({
      boss: { 'weapon-fist': 1 },
    });
  });

  it('leaves no wargear when every pick is gone, and none when a unit never had any', async () => {
    const gone: Unit = await hydrated(savedWith({ boss: { 'weapon-gone': 1 } }), withChoices());
    expect('wargear' in gone).toBe(false);
    const none: Unit = await hydrated(savedWith(undefined), withChoices());
    expect('wargear' in none).toBe(false);
    // The plain datasheet has no options at all: every pick is dropped.
    const plain: Unit = await hydrated(
      savedWith({ boss: { 'weapon-fist': 1 } }),
      fixtureUnit(SQUAD_V1)
    );
    expect('wargear' in plain).toBe(false);
  });

  it('keeps counts above the current limits: they are warned about, not clamped', async () => {
    const unit: Unit = await hydrated(savedWith({ boss: { 'weapon-fist': 5 } }), withChoices());
    expect(unit.wargear).toEqual({ boss: { 'weapon-fist': 5 } });
  });

  it('does not let a datasheet’s own wargear leak into the unit', async () => {
    const dirty: Unit = { ...withChoices(), wargear: { boss: { 'weapon-hammer': 1 } } };
    const unit: Unit = await hydrated(savedWith(undefined), dirty);
    expect('wargear' in unit).toBe(false);
  });

  it('never reads a hostile model group id off the prototype', async () => {
    const stored: StoredArmy = savedWith(
      JSON.parse('{"constructor":{"weapon-fist":1},"toString":{"x":1},"boss":{"weapon-fist":1}}')
    );
    const unit: Unit = await hydrated(stored, withChoices());
    expect(unit.wargear).toEqual({ boss: { 'weapon-fist': 1 } });
  });

  it.runIf(HAS_REAL_DATA)(
    'a stub saves back its stored wargear exactly, byte for byte',
    async () => {
      const wargear = { b: { z: 2, a: 1 }, a: { q: 3 } };
      const ghostRecord: StoredUnit = storedUnit({
        instanceId: 'ghost-1',
        datasheetId: 'no-such-unit',
        name: 'Nonexistent Squad',
        wargear,
      });
      const stored: StoredArmy = storedArmy({ characters: [own(ghostRecord)] });
      const { army } = await hydrateArmy(stored, real.loadRoster);
      expect(army.characters[0].missingDatasheet).toBe(true);
      expect(army.characters[0].wargear).toEqual(wargear);
      expect(JSON.stringify(toStoredArmy(army))).toBe(JSON.stringify(stored));
      // A failed roster gives the same stub.
      const failed = await hydrateArmy(stored, fixtureLoad({}));
      expect(JSON.stringify(toStoredArmy(failed.army))).toBe(JSON.stringify(stored));
      // The stub holds its own copy: editing it cannot change the stored record.
      expect(army.characters[0].wargear).not.toBe(ghostRecord.wargear);
    }
  );

  describe('compareArmyChoices', () => {
    it('reports picks the data no longer has, once per pick, and nothing when all carried over', async () => {
      const stored: StoredArmy = savedWith({
        boss: { 'weapon-fist': 1, 'weapon-gone': 2 },
        'gone-group': { a: 1 },
      });
      const result = await hydrateArmies([stored], fixtureLoad({ Orks: [withChoices()] }));
      const before: Army = hydrateArmyWithRosters(stored, new Map()).army;
      const losses: ChoiceLoss[] = compareArmyChoices(before, result.armies[0], []);
      expect(losses).toHaveLength(1);
      expect(losses[0]).toMatchObject({ kind: 'wargear', unitName: 'Squad' });
      expect(losses[0].reason).toBe(
        '2 wargear choices are no longer available and went back to the default'
      );

      const kept: StoredArmy = savedWith({ boss: { 'weapon-fist': 4 } });
      const ok = await hydrateArmies([kept], fixtureLoad({ Orks: [withChoices()] }));
      expect(
        compareArmyChoices(hydrateArmyWithRosters(kept, new Map()).army, ok.armies[0], [])
      ).toEqual([]);
    });

    it('says "choice is" for one', async () => {
      const stored: StoredArmy = savedWith({ boss: { 'weapon-gone': 1 } });
      const result = await hydrateArmies([stored], fixtureLoad({ Orks: [withChoices()] }));
      const before: Army = hydrateArmyWithRosters(stored, new Map()).army;
      expect(compareArmyChoices(before, result.armies[0], [])[0].reason).toBe(
        '1 wargear choice is no longer available and went back to the default'
      );
    });
  });
});

// ---------------------------------------------------------------------------
// Units edited through the type layer (task 8.03, design 8.00 section 7)
// ---------------------------------------------------------------------------
describe.runIf(HAS_REAL_DATA)(
  'units edited by model type store and load as the same per-group state',
  { timeout: 30_000 },
  () => {
    const sheetOf = async (roster: string, id: string): Promise<Unit> =>
      ((await real.loadRoster(roster, '10th')) as Unit[]).find((u) => u.id === id) as Unit;

    /** Sternguard at 10 models with a Heavy bolter, a Pyrecannon and a Combi-weapon. */
    const editedSternguard = async (): Promise<Unit> => {
      let unit: Unit = createArmyUnit(await sheetOf('Space Marines', 'sternguard-veteran-squad'));
      for (let i = 0; i < 5; i += 1) unit = applyTypeCountChange(unit, 'sternguard-veteran', 1);
      unit = applyTypeItemChange(unit, 'sternguard-veteran', 'sternguard heavy bolter', 'add');
      unit = applyTypeItemChange(unit, 'sternguard-veteran', 'pyrecannon', 'add');
      return applyTypeItemChange(unit, 'sternguard-veteran', 'combi weapon', 'add');
    };

    /** Battle Sisters with a Meltagun and a Heavy bolter. */
    const editedSisters = async (): Promise<Unit> => {
      let unit: Unit = createArmyUnit(await sheetOf('Adepta Sororitas', 'battle-sisters-squad'));
      unit = applyTypeItemChange(unit, 'battle-sister', 'meltagun', 'add');
      return applyTypeItemChange(unit, 'battle-sister', 'heavy bolter', 'add');
    };

    const roundTrip = async (
      unit: Unit,
      faction: string
    ): Promise<{ stored: string; back: Unit }> => {
      const army: Army = { ...emptyArmy('t', faction), battleline: [unit] };
      const stored: string = JSON.stringify(toStoredArmy(army));
      const result = await hydrateArmy(JSON.parse(stored) as StoredArmy, real.loadRoster);
      return { stored, back: result.army.battleline[0] };
    };

    it('Sternguard with a special weapon, a second one and a combi-weapon comes back identical', async () => {
      const edited = await editedSternguard();
      expect(edited.composition).toMatchObject({
        'sternguard-veteran-w-bolt-rifle': 6,
        'sternguard-veteran-w-special-weapon': 2,
        'sternguard-veteran-w-combi-weapon': 1,
      });
      const { stored, back } = await roundTrip(edited, 'Space Marines');
      expect(back.composition).toEqual(edited.composition);
      expect(back.wargear).toEqual(edited.wargear);
      expect(back.totalPoints).toBe(edited.totalPoints);
      expect(getUnitTypeView(back)).toEqual(getUnitTypeView(edited));
      expect(getUnitTypeWarnings(back)).toEqual([]);
      expect(
        JSON.stringify(toStoredArmy({ ...emptyArmy('t', 'Space Marines'), battleline: [back] }))
      ).toBe(stored);
    });

    it('Battle Sisters with a Meltagun and a Heavy bolter come back identical, at the same price', async () => {
      const edited = await editedSisters();
      expect(edited.totalPoints).toBe(105);
      const { stored, back } = await roundTrip(edited, 'Adepta Sororitas');
      expect(back.composition).toEqual(edited.composition);
      expect(back.wargear).toEqual(edited.wargear);
      expect(back.totalPoints).toBe(105);
      expect(getUnitTypeView(back)).toEqual(getUnitTypeView(edited));
      expect(
        JSON.stringify(toStoredArmy({ ...emptyArmy('t', 'Adepta Sororitas'), battleline: [back] }))
      ).toBe(stored);
    });

    it('a version 3 save from before types (by loadout group, with a stale pick) shows the right type view', async () => {
      const saved: StoredArmy = storedArmy({
        faction: 'Adepta Sororitas',
        battleline: [
          storedUnit({
            instanceId: 'old-1',
            datasheetId: 'battle-sisters-squad',
            roster: 'Adepta Sororitas',
            name: 'Battle Sisters Squad',
            composition: {
              'sister-superior': 1,
              'battle-sister': 8,
              'battle-sister-w-special-weapon': 1,
            },
            wargear: {
              'battle-sister-w-special-weapon': { 'special-weapons-meltagun': 1 },
              // A pick left on a group that has no models (a Heavy bolter taken and given back).
              'battle-sister-w-special-or-heavy-weapon': { 'weapon-heavy-bolter': 1 },
            },
          }),
        ],
      });
      const unit: Unit = (await hydrateArmy(saved, real.loadRoster)).army.battleline[0];
      // The stale pick is kept in the state (nothing is lost at load) but is invisible by type.
      expect(unit.wargear?.['battle-sister-w-special-or-heavy-weapon']).toEqual({
        'weapon-heavy-bolter': 1,
      });
      const view = getUnitTypeView(unit).find((t) => t.id === 'battle-sister');
      const counts = Object.fromEntries((view?.items ?? []).map((i) => [i.key, i.count]));
      expect(view?.models).toBe(9);
      expect(counts).toMatchObject({ boltgun: 8, meltagun: 1, 'heavy bolter': 0 });
      expect(getUnitTypeWarnings(unit)).toEqual([]);
      expect(unit.totalPoints).toBe(105);
      // The next type click prunes the stale pick and takes the new weapon.
      const next = applyTypeItemChange(unit, 'battle-sister', 'multi melta', 'add');
      expect(next.wargear).toEqual({
        'battle-sister-w-special-weapon': { 'special-weapons-meltagun': 1 },
        'battle-sister-w-special-or-heavy-weapon': { 'weapon-multi-melta': 1 },
      });
    });
  }
);

// ---------------------------------------------------------------------------
// The trimmed stored format (task 15.10)
// ---------------------------------------------------------------------------

describe('a stored unit with no roster is from the army’s own', () => {
  const squad = (roster: string): Unit => fixtureUnit(SQUAD_V1, roster);
  const load = fixtureLoad({
    'Blood Angels': [squad('Blood Angels')],
    Ultramarines: [squad('Ultramarines')],
    'Space Marines': [squad('Space Marines')],
    Orks: [squad('Orks')],
  });

  /** A Blood Angels army holding one unit of its own roster and one of another. */
  const mixed = (): Army => ({
    ...emptyArmy('m', 'Space Marines', 'Blood Angels'),
    battleline: [createArmyUnit(squad('Blood Angels')), createArmyUnit(squad('Orks'))],
  });

  const rostersOf = (stored: StoredArmy): (string | undefined)[] =>
    stored.battleline.map((u: StoredUnit) => u.roster);

  it('is left out in a chapter army and written for a unit of another roster', async () => {
    const stored: StoredArmy = toStoredArmy(mixed());
    expect(rostersOf(stored)).toEqual([undefined, 'Orks']);
    expect('roster' in stored.battleline[0]).toBe(false);
    const { army } = await hydrateArmy(stored, load);
    expect(army.battleline.map((u: Unit) => [u.roster, u.faction])).toEqual([
      ['Blood Angels', 'Blood Angels'],
      ['Orks', 'Orks'],
    ]);
    expect(JSON.stringify(toStoredArmy(army))).toBe(JSON.stringify(stored));
  });

  it.each([
    ['the chapter changed', 'Space Marines', 'Ultramarines', ['Blood Angels', 'Orks']],
    ['the chapter removed', 'Space Marines', undefined, ['Blood Angels', 'Orks']],
    ['the faction changed to another unit’s', 'Orks', undefined, ['Blood Angels', undefined]],
  ])('keeps each unit its own datasheet with %s', async (_name, faction, subFaction, written) => {
    const edited: Army = { ...mixed(), faction };
    if (subFaction === undefined) delete edited.subFaction;
    else edited.subFaction = subFaction;
    const stored: StoredArmy = toStoredArmy(edited);
    expect(rostersOf(stored)).toEqual(written);
    const { army, missing } = await hydrateArmy(stored, load);
    expect(missing).toEqual([]);
    expect(army.battleline.map((u: Unit) => u.roster)).toEqual(['Blood Angels', 'Orks']);
  });

  it('loads the army’s roster once for them, and names it in reports', async () => {
    const asked: string[] = [];
    const result = await hydrateArmies(
      [
        storedArmy({
          faction: 'Space Marines',
          subFaction: 'Blood Angels',
          battleline: [
            own(storedUnit({ instanceId: 'a', datasheetId: 'gone', name: 'Gone' })),
            own(storedUnit({ instanceId: 'b', datasheetId: 'squad', name: 'Squad' })),
          ],
        }),
      ],
      async (roster: string) => {
        asked.push(roster);
        return load(roster);
      }
    );
    expect(asked).toEqual(['Blood Angels']);
    expect(result.missing.map((m) => m.roster)).toEqual(['Blood Angels']);
    expect(result.armies[0].battleline.map((u: Unit) => u.roster)).toEqual([
      'Blood Angels',
      'Blood Angels',
    ]);
  });

  it('saves a placeholder back as the same record, from either version’s form', async () => {
    const bare: StoredUnit = own(storedUnit({ datasheetId: 'gone', name: 'Gone' }));
    for (const record of [bare, { ...bare, roster: 'Orks', selectedOptions: [] }]) {
      const { army } = await hydrateArmy(storedArmy({ battleline: [record] }), load);
      expect(army.battleline[0]).toMatchObject({
        missingDatasheet: true,
        roster: 'Orks',
        selectedOptions: [],
      });
      expect(toStoredArmy(army).battleline[0]).toEqual(bare);
    }
  });

  it('loads a unit with no selected options as a newly added one', async () => {
    const stored: StoredArmy = storedArmy({
      battleline: [storedUnit({ datasheetId: 'squad', name: 'Squad' })],
    });
    const { army } = await hydrateArmy(stored, load);
    expect(army.battleline[0].selectedOptions).toEqual(
      createArmyUnit(squad('Orks')).selectedOptions
    );
  });
});

describe.runIf(HAS_REAL_DATA)('every real unit through the stored form and back', () => {
  /** The choices of a unit, none of which the data decides. */
  const choices = (unit: Unit): unknown => ({
    id: unit.id,
    datasheetId: unit.datasheetId,
    roster: unit.roster,
    name: unit.name,
    composition: unit.composition,
    selectedOptions: unit.selectedOptions,
    quantity: unit.quantity,
    isWarlord: unit.isWarlord,
  });

  it('gives back the same choices and points, for every faction and chapter', async () => {
    const rosters: { faction: string; subFaction?: string }[] = [
      ...SUPPORTED_FACTIONS.map((faction: string) => ({ faction })),
      ...Object.entries(SUB_FACTIONS).flatMap(([faction, chapters]) =>
        chapters.map((subFaction: string) => ({ faction, subFaction }))
      ),
    ];
    let checked = 0;
    for (const { faction, subFaction } of rosters) {
      const roster: string = subFaction ?? faction;
      const army: Army = emptyArmy(roster, faction, subFaction);
      for (const sheet of await real.loadRoster(roster, '10th')) {
        const options: string[] = sheet.options.slice(0, 1).map((o: UnitOption) => o.id);
        army[categoryOf(sheet)].push(createArmyUnit(sheet, options));
      }
      const text: string = JSON.stringify(toStoredArmy(army));
      const result = await hydrateArmy(JSON.parse(text) as StoredArmy, real.loadRoster);
      expect(result.missing, roster).toEqual([]);
      expect(result.relinked, roster).toEqual([]);
      const before: Unit[] = allUnits(army);
      const after: Unit[] = allUnits(result.army);
      expect(after.map(choices), roster).toEqual(before.map(choices));
      expect(after.map(getSafeUnitPoints), roster).toEqual(before.map(getSafeUnitPoints));
      expect(JSON.stringify(toStoredArmy(result.army)), roster).toBe(text);
      checked += before.length;
    }
    expect(checked).toBeGreaterThan(1500);
  }, 60_000);
});

describe('two editions in one list (task 11.02)', () => {
  let restore: () => void = () => {};
  beforeEach(() => {
    restore = fakeEleventhEdition();
  });
  afterEach(() => {
    restore();
  });

  const unit = (instanceId: string, datasheetId: string, roster?: string): StoredUnit => ({
    instanceId,
    datasheetId,
    ...(roster === undefined ? {} : { roster }),
    name: 'Name of ' + datasheetId,
    composition: {},
  });

  const storedArmy = (
    id: string,
    edition: ArmyEdition,
    battleline: StoredUnit[],
    subFaction?: string
  ): StoredArmy => ({
    id,
    armyName: id,
    edition,
    faction: 'Space Marines',
    detachment: 'Some Detachment',
    points: 2000,
    characters: [],
    battleline,
    dedicatedTransports: [],
    otherDatasheets: [],
    alliedUnits: [],
    ...(subFaction === undefined ? {} : { subFaction }),
  });

  /** For each edition a plain army and a chapter army, with and without a stored roster. */
  const list = (): StoredArmy[] =>
    (['10th', '11th'] as const).flatMap((edition) => [
      storedArmy('plain-' + edition, edition, [
        unit('a', 'intercessor-squad'),
        unit('b', 'intercessor-squad', 'Space Marines'),
      ]),
      storedArmy(
        'chapter-' + edition,
        edition,
        [unit('c', 'death-company'), unit('d', 'intercessor-squad', 'Space Marines')],
        'Blood Angels'
      ),
    ]);

  /** As saved: a roster equal to the army's own is left out (task 15.10). */
  const canonical = (army: StoredArmy): StoredArmy => ({
    ...army,
    battleline: army.battleline.map((entry: StoredUnit): StoredUnit => {
      if (entry.roster !== (army.subFaction ?? army.faction)) return entry;
      const { roster, ...rest } = entry;
      void roster;
      return rest;
    }),
  });

  const summary = (army: Army): [string, number, boolean][] =>
    army.battleline.map((u: Unit) => [u.roster ?? '', u.basePoints, u.missingDatasheet === true]);

  const PLAIN = (points: number): [string, number, boolean][] => [
    ['Space Marines', points, false],
    ['Space Marines', points, false],
  ];
  const CHAPTER = (own: number, base: number): [string, number, boolean][] => [
    ['Blood Angels', own, false],
    ['Space Marines', base, false],
  ];
  const STUB = (roster: string): [string, number, boolean] => [roster, 0, true];

  it('gives every unit its own edition’s datasheet, roster and price', async () => {
    const loader = fakeEditionLoader();
    const result = await hydrateArmies(list(), loader.loadRoster);
    expect(result.armies.map(summary)).toEqual([
      PLAIN(80),
      CHAPTER(120, 80),
      PLAIN(111),
      CHAPTER(222, 111),
    ]);
    expect(result.armies.map((a) => a.edition)).toEqual(['10th', '10th', '11th', '11th']);
    expect(result.armies.map(getArmyTotalPoints)).toEqual([160, 200, 222, 333]);
    expect(result.failedRosters).toEqual([]);
    // Saved again, only the roster that equals the army's own is left out.
    const saved = result.armies.map(toStoredArmy);
    expect(saved.map((a) => a.edition)).toEqual(['10th', '10th', '11th', '11th']);
    expect(saved.map((a) => a.battleline.map((u) => u.roster))).toEqual([
      [undefined, undefined],
      [undefined, 'Space Marines'],
      [undefined, undefined],
      [undefined, 'Space Marines'],
    ]);
  });

  it.each<[ArmyEdition, ArmyEdition]>([
    ['11th', '10th'],
    ['10th', '11th'],
  ])('a failed %s load marks only that edition’s units unavailable', async (bad, good) => {
    const stored = list();
    const loader = fakeEditionLoader(
      (slug, edition) => edition === bad && slug === 'space-marines'
    );
    const result = await hydrateArmies(stored, loader.loadRoster);
    // The base file failed, so the chapter composed from it failed too.
    expect(result.failedRosters).toEqual([
      { edition: bad, roster: 'Space Marines' },
      { edition: bad, roster: 'Blood Angels' },
    ]);
    result.armies.forEach((army: Army, index: number) => {
      const stubbed = army.battleline.map((u) => u.missingDatasheet === true);
      expect(stubbed, army.armyName).toEqual(army.edition === bad ? [true, true] : [false, false]);
      // A stub saves back its stored choices exactly.
      if (army.edition === bad) expect(toStoredArmy(army)).toEqual(canonical(stored[index]));
      const chosen: Army = hydrateArmyWithRosters(stored[index], new Map()).army;
      const losses: ChoiceLoss[] = compareArmyChoices(chosen, army, result.failedRosters);
      const label = bad === '11th' ? ' (11th Edition)' : '';
      const first = army.subFaction ?? 'Space Marines';
      expect(
        losses.map((loss) => [loss.kind, loss.reason]),
        army.armyName
      ).toEqual(
        army.edition === good
          ? []
          : [
              ['roster-unavailable', 'the ' + first + label + ' data could not be loaded'],
              ['roster-unavailable', 'the Space Marines' + label + ' data could not be loaded'],
            ]
      );
    });
  });

  it('does not let one edition’s failed roster explain the other’s missing unit', async () => {
    const stored = storedArmy('m', '11th', [unit('a', 'no-such-datasheet')]);
    const { armies } = await hydrateArmies([stored], fakeEditionLoader().loadRoster);
    const chosen: Army = hydrateArmyWithRosters(stored, new Map()).army;
    const losses = compareArmyChoices(chosen, armies[0], [
      { edition: '10th', roster: 'Space Marines' },
    ]);
    expect(losses.map((loss) => loss.kind)).toEqual(['datasheet-missing']);
  });

  it('with no 11th data keeps 11th units as stubs that save back exactly', async () => {
    restore();
    restore = () => {};
    const stored: StoredArmy[] = [
      storedArmy('plain', '11th', [
        unit('a', 'intercessor-squad'),
        unit('b', 'intercessor-squad', 'Orks'),
      ]),
      // A chapter army, with a unit added before the chapter was chosen.
      storedArmy(
        'chapter',
        '11th',
        [unit('c', 'death-company'), unit('d', 'intercessor-squad', 'Space Marines')],
        'Blood Angels'
      ),
    ];
    const loader = fakeEditionLoader();
    const result = await hydrateArmies(stored, async (roster, edition) => {
      if (!isKnownRoster(roster, edition)) throw new Error('Unknown roster.');
      return loader.loadRoster(roster, edition);
    });
    expect(loader.calls).toEqual([]);
    expect(result.armies.map(summary)).toEqual([
      [STUB('Space Marines'), STUB('Orks')],
      [STUB('Blood Angels'), STUB('Space Marines')],
    ]);
    expect(result.armies.map(toStoredArmy)).toEqual(stored);
    const text = JSON.stringify({ schemaVersion: 6, armies: result.armies.map(toStoredArmy) });
    const read = parseStoredEnvelope(text);
    expect(read).toMatchObject({ status: 'ok', lossy: 0, armies: stored });
  });

  it('reads a missing roster with the army’s edition', () => {
    const chapter = { faction: 'Space Marines', subFaction: 'Blood Angels' };
    // A chapter only the 10th edition has: an 11th army with data does not take it.
    restore();
    restore = fakeEleventhEdition({ subFactions: {} });
    expect(withRoster(unit('a', 'x'), { ...chapter, edition: '10th' }).roster).toBe('Blood Angels');
    expect(withRoster(unit('a', 'x'), { ...chapter, edition: '11th' }).roster).toBe(
      'Space Marines'
    );
  });
});

describe('a datasheet the picker does not offer (inPlayOnly)', () => {
  it('loads a stored army that holds it, priced, and saves back the same record', async () => {
    const spores: Unit = {
      ...fixtureUnit({
        id: 'spores',
        name: 'Spores',
        groups: { spore: [3, 3] },
        tiers: [{ composition: { spore: 3 }, points: 40 }],
      }),
      inPlayOnly: true,
    };
    const record: StoredUnit = own(
      storedUnit({ datasheetId: 'spores', name: 'Spores', composition: { spore: 3 } })
    );
    const stored: StoredArmy = storedArmy({ battleline: [record] });
    const result: HydrationResult = await hydrateArmies([stored], fixtureLoad({ Orks: [spores] }));
    const loaded: Unit = result.armies[0].battleline[0];
    expect(loaded.missingDatasheet).toBeUndefined();
    expect(loaded.totalPoints).toBe(40);
    expect(toStoredArmy(result.armies[0]).battleline[0]).toEqual(record);
  });
});
