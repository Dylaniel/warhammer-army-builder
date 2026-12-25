import { describe, it, expect } from 'vitest';
import type { Army, Unit, UnitRole } from '../types/army';
import { getArmyCompositionWarnings } from './armyCompositionWarnings';
import { CRUCIBLE_LIMIT_MESSAGE } from './armyLimits';
import { HERO, heroWith } from './testCrucibleUnit';

const makeUnit = (
  id: string,
  name: string,
  role: UnitRole = 'ELITES',
  extra: Partial<Unit> = {}
): Unit => ({
  id,
  name,
  faction: 'Space Marines',
  role,
  basePoints: 90,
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
  totalPoints: 90,
  ...extra,
});

const makeArmy = (overrides: Partial<Army> = {}): Army => ({
  id: 'army-1',
  armyName: 'Test Army',
  edition: '10th',
  faction: 'Space Marines',
  detachment: 'Gladius Task Force',
  points: 2000,
  characters: [],
  battleline: [],
  dedicatedTransports: [],
  otherDatasheets: [],
  alliedUnits: [],
  ...overrides,
});

const makeWarlord = (id: string = 'warlord-1'): Unit =>
  makeUnit(id, 'Captain', 'HQ', { isWarlord: true, datasheetId: 'captain' });

const makeBattleline = (id: string = 'bl-1', name: string = 'Intercessor Squad'): Unit =>
  makeUnit(id, name, 'TROOPS', { datasheetId: 'intercessor-squad' });

describe('getArmyCompositionWarnings', () => {
  it('warns about missing characters and missing battleline on an empty army', () => {
    const warnings = getArmyCompositionWarnings(makeArmy());
    expect(warnings).toEqual([
      {
        kind: 'no-characters',
        message:
          'No Warlord designated. Add a Character unit to the Characters section — one of them will need to be your Warlord.',
      },
      {
        kind: 'no-battleline',
        message: 'No Battleline units in this army.',
      },
    ]);
  });

  it('warns only about no-warlord-designated when characters exist without a warlord and battleline is present', () => {
    const army = makeArmy({
      characters: [makeUnit('char-1', 'Captain', 'HQ', { isWarlord: false })],
      battleline: [makeBattleline()],
    });
    const warnings = getArmyCompositionWarnings(army);
    expect(warnings).toEqual([
      {
        kind: 'no-warlord-designated',
        message:
          'No Warlord designated. Open a Character unit’s ⋮ menu and select "Make Warlord (HQ)" to designate one.',
      },
    ]);
  });

  it('returns an empty array for a valid army with a warlord, battleline, and units within limits', () => {
    const army = makeArmy({
      characters: [makeWarlord()],
      battleline: [makeBattleline()],
      otherDatasheets: [
        makeUnit('u1', 'Terminator Squad', 'ELITES'),
        makeUnit('u2', 'Terminator Squad', 'ELITES'),
        makeUnit('u3', 'Terminator Squad', 'ELITES'),
      ],
    });
    expect(getArmyCompositionWarnings(army)).toEqual([]);
  });

  describe('Rule of 3 boundary (Character, Other Datasheet, Allied)', () => {
    it('allows 3 copies and warns at 4 copies for Characters', () => {
      const threeChars = makeArmy({
        characters: [
          makeWarlord('c1'),
          makeUnit('c2', 'Captain', 'HQ'),
          makeUnit('c3', 'Captain', 'HQ'),
        ],
        battleline: [makeBattleline()],
      });
      expect(getArmyCompositionWarnings(threeChars)).toEqual([]);

      const fourChars = makeArmy({
        characters: [
          makeWarlord('c1'),
          makeUnit('c2', 'Captain', 'HQ'),
          makeUnit('c3', 'Captain', 'HQ'),
          makeUnit('c4', 'Captain', 'HQ'),
        ],
        battleline: [makeBattleline()],
      });
      expect(getArmyCompositionWarnings(fourChars)).toEqual([
        {
          kind: 'datasheet-limit',
          datasheetName: 'Captain',
          count: 4,
          limit: 3,
          message: 'Captain: 4 copies in army (10th ed limit is 3).',
        },
      ]);
    });

    it('allows 3 copies and warns at 4 copies for Other Datasheets', () => {
      const fourOthers = makeArmy({
        characters: [makeWarlord()],
        battleline: [makeBattleline()],
        otherDatasheets: [
          makeUnit('o1', 'Redemptor Dreadnought', 'ELITES'),
          makeUnit('o2', 'Redemptor Dreadnought', 'ELITES'),
          makeUnit('o3', 'Redemptor Dreadnought', 'ELITES'),
          makeUnit('o4', 'Redemptor Dreadnought', 'ELITES'),
        ],
      });
      expect(getArmyCompositionWarnings(fourOthers)).toEqual([
        {
          kind: 'datasheet-limit',
          datasheetName: 'Redemptor Dreadnought',
          count: 4,
          limit: 3,
          message: 'Redemptor Dreadnought: 4 copies in army (10th ed limit is 3).',
        },
      ]);
    });

    it('allows 3 copies and warns at 4 copies for Allied Units', () => {
      const threeAllies = makeArmy({
        characters: [makeWarlord()],
        battleline: [makeBattleline()],
        alliedUnits: [
          makeUnit('a1', 'Armiger Warglaive', 'HEAVY_SUPPORT'),
          makeUnit('a2', 'Armiger Warglaive', 'HEAVY_SUPPORT'),
          makeUnit('a3', 'Armiger Warglaive', 'HEAVY_SUPPORT'),
        ],
      });
      expect(getArmyCompositionWarnings(threeAllies)).toEqual([]);

      const fourAllies = makeArmy({
        characters: [makeWarlord()],
        battleline: [makeBattleline()],
        alliedUnits: [
          makeUnit('a1', 'Armiger Warglaive', 'HEAVY_SUPPORT'),
          makeUnit('a2', 'Armiger Warglaive', 'HEAVY_SUPPORT'),
          makeUnit('a3', 'Armiger Warglaive', 'HEAVY_SUPPORT'),
          makeUnit('a4', 'Armiger Warglaive', 'HEAVY_SUPPORT'),
        ],
      });
      expect(getArmyCompositionWarnings(fourAllies)).toEqual([
        {
          kind: 'datasheet-limit',
          datasheetName: 'Armiger Warglaive',
          count: 4,
          limit: 3,
          message: 'Armiger Warglaive: 4 copies in army (10th ed limit is 3).',
        },
      ]);
    });
  });

  describe('Rule of 6 boundary (Battleline and Dedicated Transports)', () => {
    it('allows 6 copies and warns at 7 copies for Battleline (TROOPS)', () => {
      const sixBattleline = makeArmy({
        characters: [makeWarlord()],
        battleline: Array.from({ length: 6 }, (_, i) => makeBattleline(`b-${i}`)),
      });
      expect(getArmyCompositionWarnings(sixBattleline)).toEqual([]);

      const sevenBattleline = makeArmy({
        characters: [makeWarlord()],
        battleline: Array.from({ length: 7 }, (_, i) => makeBattleline(`b-${i}`)),
      });
      expect(getArmyCompositionWarnings(sevenBattleline)).toEqual([
        {
          kind: 'datasheet-limit',
          datasheetName: 'Intercessor Squad',
          count: 7,
          limit: 6,
          message: 'Intercessor Squad: 7 copies in army (10th ed limit is 6).',
        },
      ]);
    });

    it('allows 6 copies and warns at 7 copies for Dedicated Transports', () => {
      const sixTransports = makeArmy({
        characters: [makeWarlord()],
        battleline: [makeBattleline()],
        dedicatedTransports: Array.from({ length: 6 }, (_, i) =>
          makeUnit(`t-${i}`, 'Impulsor', 'DEDICATED_TRANSPORT')
        ),
      });
      expect(getArmyCompositionWarnings(sixTransports)).toEqual([]);

      const sevenTransports = makeArmy({
        characters: [makeWarlord()],
        battleline: [makeBattleline()],
        dedicatedTransports: Array.from({ length: 7 }, (_, i) =>
          makeUnit(`t-${i}`, 'Impulsor', 'DEDICATED_TRANSPORT')
        ),
      });
      expect(getArmyCompositionWarnings(sevenTransports)).toEqual([
        {
          kind: 'datasheet-limit',
          datasheetName: 'Impulsor',
          count: 7,
          limit: 6,
          message: 'Impulsor: 7 copies in army (10th ed limit is 6).',
        },
      ]);
    });
  });

  it('groups cross-category copies and raises limit to 6 if any copy is Battleline/Dedicated Transport or TROOPS/DEDICATED_TRANSPORT', () => {
    const crossSixAllowed = makeArmy({
      characters: [makeWarlord()],
      battleline: [makeBattleline('b1', 'Battle Sisters Squad')],
      otherDatasheets: [
        makeUnit('o1', 'Battle Sisters Squad', 'ELITES'),
        makeUnit('o2', 'Battle Sisters Squad', 'ELITES'),
        makeUnit('o3', 'Battle Sisters Squad', 'ELITES'),
      ],
    });
    expect(getArmyCompositionWarnings(crossSixAllowed)).toEqual([]);

    const crossRoleRaisesToSix = makeArmy({
      characters: [makeWarlord()],
      battleline: [makeBattleline()],
      otherDatasheets: [
        makeUnit('o1', 'Rhino', 'ELITES'),
        makeUnit('o2', 'Rhino', 'ELITES'),
        makeUnit('o3', 'Rhino', 'ELITES'),
      ],
      alliedUnits: [makeUnit('a1', 'Rhino', 'DEDICATED_TRANSPORT')],
    });
    expect(getArmyCompositionWarnings(crossRoleRaisesToSix)).toEqual([]);

    const crossNonSixRemainsAtThree = makeArmy({
      characters: [
        makeWarlord('c1'),
        makeUnit('c2', 'Inquisitor', 'HQ'),
        makeUnit('c3', 'Inquisitor', 'HQ'),
      ],
      battleline: [makeBattleline()],
      alliedUnits: [makeUnit('a1', 'Inquisitor', 'HQ'), makeUnit('a2', 'Inquisitor', 'HQ')],
    });
    expect(getArmyCompositionWarnings(crossNonSixRemainsAtThree)).toEqual([
      {
        kind: 'datasheet-limit',
        datasheetName: 'Inquisitor',
        count: 4,
        limit: 3,
        message: 'Inquisitor: 4 copies in army (10th ed limit is 3).',
      },
    ]);
  });

  it('groups names case-insensitively and ignores leading/trailing whitespace, preserving first-seen display name', () => {
    const army = makeArmy({
      characters: [makeWarlord()],
      battleline: [makeBattleline()],
      otherDatasheets: [
        makeUnit('u1', '  Hellblaster Squad ', 'HEAVY_SUPPORT'),
        makeUnit('u2', 'hellblaster squad', 'HEAVY_SUPPORT'),
        makeUnit('u3', 'HELLBLASTER SQUAD', 'HEAVY_SUPPORT'),
        makeUnit('u4', 'Hellblaster Squad  ', 'HEAVY_SUPPORT'),
      ],
    });
    const warnings = getArmyCompositionWarnings(army);
    expect(warnings).toEqual([
      {
        kind: 'datasheet-limit',
        datasheetName: 'Hellblaster Squad',
        count: 4,
        limit: 3,
        message: 'Hellblaster Squad: 4 copies in army (10th ed limit is 3).',
      },
    ]);
  });

  it('counts by name, or by datasheetId when the name is blank', () => {
    const fourOf = (name: string, extra: Partial<Unit> = {}): Army =>
      makeArmy({
        characters: [makeWarlord()],
        battleline: [makeBattleline()],
        otherDatasheets: ['u1', 'u2', 'u3', 'u4'].map((id) =>
          makeUnit(id, name, 'HEAVY_SUPPORT', extra)
        ),
      });
    expect(getArmyCompositionWarnings(fourOf('Outrider Squad'))).toEqual([
      {
        kind: 'datasheet-limit',
        datasheetName: 'Outrider Squad',
        count: 4,
        limit: 3,
        message: 'Outrider Squad: 4 copies in army (10th ed limit is 3).',
      },
    ]);
    expect(
      getArmyCompositionWarnings(fourOf('   ', { datasheetId: 'ballistus-dreadnought' }))
    ).toEqual([
      {
        kind: 'datasheet-limit',
        datasheetName: 'ballistus-dreadnought',
        count: 4,
        limit: 3,
        message: 'ballistus-dreadnought: 4 copies in army (10th ed limit is 3).',
      },
    ]);
  });

  it('never takes a datasheet from the instance id (task 15.10)', () => {
    const army = makeArmy({
      characters: [makeWarlord()],
      battleline: [makeBattleline()],
      // Ids in the old long form, with no name and no datasheetId: nothing to group them by.
      otherDatasheets: [1, 2, 3, 4].map((n) =>
        makeUnit(`ballistus-dreadnought-1700000000000-${n}`, '', 'HEAVY_SUPPORT')
      ),
    });
    expect(getArmyCompositionWarnings(army)).toEqual([]);
  });

  it('counts missingDatasheet stand-in units toward datasheet limits', () => {
    const army = makeArmy({
      characters: [makeWarlord()],
      battleline: [makeBattleline()],
      otherDatasheets: [
        makeUnit('m1', 'Missing Tank', 'HEAVY_SUPPORT', { missingDatasheet: true }),
        makeUnit('m2', 'Missing Tank', 'HEAVY_SUPPORT', { missingDatasheet: true }),
        makeUnit('m3', 'Missing Tank', 'HEAVY_SUPPORT', { missingDatasheet: true }),
        makeUnit('m4', 'Missing Tank', 'HEAVY_SUPPORT', { missingDatasheet: true }),
      ],
    });
    expect(getArmyCompositionWarnings(army)).toEqual([
      {
        kind: 'datasheet-limit',
        datasheetName: 'Missing Tank',
        count: 4,
        limit: 3,
        message: 'Missing Tank: 4 copies in army (10th ed limit is 3).',
      },
    ]);
  });

  it('handles undefined, missing, or non-array category arrays defensively without throwing', () => {
    const malformedArmy = {
      id: 'bad',
      armyName: 'Malformed',
      faction: 'Orks',
      detachment: 'War Horde',
      points: 1000,
      characters: undefined,
      battleline: null,
      dedicatedTransports: 'not-an-array',
      otherDatasheets: [
        null,
        makeUnit('', '', 'ELITES'),
        makeUnit('   ', '   ', 'ELITES'),
        makeUnit('', '   ', 'ELITES'),
        makeUnit('', '   ', 'ELITES'),
      ],
    } as unknown as Army;

    const warnings = getArmyCompositionWarnings(malformedArmy);
    expect(warnings.map((w) => w.kind)).toEqual(['no-characters', 'no-battleline']);
  });

  it('safely handles prototype-key-like unit names (__proto__, constructor)', () => {
    const army = makeArmy({
      characters: [makeWarlord()],
      battleline: [makeBattleline()],
      otherDatasheets: [
        makeUnit('p1', '__proto__', 'ELITES'),
        makeUnit('p2', '__proto__', 'ELITES'),
        makeUnit('p3', '__proto__', 'ELITES'),
        makeUnit('p4', '__proto__', 'ELITES'),
        makeUnit('c1', 'constructor', 'ELITES'),
        makeUnit('c2', 'constructor', 'ELITES'),
        makeUnit('c3', 'constructor', 'ELITES'),
        makeUnit('c4', 'constructor', 'ELITES'),
      ],
    });
    expect(getArmyCompositionWarnings(army)).toEqual([
      {
        kind: 'datasheet-limit',
        datasheetName: '__proto__',
        count: 4,
        limit: 3,
        message: '__proto__: 4 copies in army (10th ed limit is 3).',
      },
      {
        kind: 'datasheet-limit',
        datasheetName: 'constructor',
        count: 4,
        limit: 3,
        message: 'constructor: 4 copies in army (10th ed limit is 3).',
      },
    ]);
  });

  it('preserves deterministic first-seen order when multiple datasheets exceed their limits', () => {
    const army = makeArmy({
      characters: [
        makeWarlord('w1'),
        makeUnit('w2', 'Librarian', 'HQ'),
        makeUnit('w3', 'Librarian', 'HQ'),
        makeUnit('w4', 'Librarian', 'HQ'),
        makeUnit('w5', 'Librarian', 'HQ'),
      ],
      battleline: Array.from({ length: 7 }, (_, i) =>
        makeBattleline(`bl-${i}`, 'Assault Intercessors')
      ),
      otherDatasheets: [
        makeUnit('o1', 'Eradicator Squad', 'HEAVY_SUPPORT'),
        makeUnit('o2', 'Aggressor Squad', 'ELITES'),
        makeUnit('o3', 'Eradicator Squad', 'HEAVY_SUPPORT'),
        makeUnit('o4', 'Eradicator Squad', 'HEAVY_SUPPORT'),
        makeUnit('o5', 'Eradicator Squad', 'HEAVY_SUPPORT'),
        makeUnit('o6', 'Aggressor Squad', 'ELITES'),
        makeUnit('o7', 'Aggressor Squad', 'ELITES'),
        makeUnit('o8', 'Aggressor Squad', 'ELITES'),
      ],
    });

    const warnings = getArmyCompositionWarnings(army);
    expect(warnings.map((w) => w.datasheetName)).toEqual([
      'Librarian',
      'Assault Intercessors',
      'Eradicator Squad',
      'Aggressor Squad',
    ]);
  });

  it('does not mutate the input army or any nested arrays/units', () => {
    const units = [
      makeWarlord(),
      makeBattleline(),
      makeUnit('o1', 'Terminator Squad', 'ELITES'),
      makeUnit('o2', 'Terminator Squad', 'ELITES'),
      makeUnit('o3', 'Terminator Squad', 'ELITES'),
      makeUnit('o4', 'Terminator Squad', 'ELITES'),
    ];
    units.forEach((u) => Object.freeze(u));

    const freezeUnits = (list: Unit[]): Unit[] => {
      Object.freeze(list);
      return list;
    };

    const army = makeArmy({
      characters: freezeUnits([units[0]]),
      battleline: freezeUnits([units[1]]),
      dedicatedTransports: freezeUnits([]),
      otherDatasheets: freezeUnits(units.slice(2)),
      alliedUnits: freezeUnits([]),
    });
    Object.freeze(army);
    const snapshot = structuredClone(army);

    const warnings = getArmyCompositionWarnings(army);
    expect(warnings).toHaveLength(1);
    expect(army).toEqual(snapshot);
  });

  it('warns when a loaded or imported army has more than three [Crucible] units', () => {
    const crucibleChar = (id: string): Unit => ({
      ...makeWarlord(id),
      name: `Crucible Hero ${id}`,
      crucible: true,
    });
    const army = makeArmy({
      characters: [
        crucibleChar('c1'),
        { ...crucibleChar('c2'), isWarlord: false },
        { ...crucibleChar('c3'), isWarlord: false },
        { ...crucibleChar('c4'), isWarlord: false },
      ],
      battleline: [makeBattleline()],
    });
    expect(getArmyCompositionWarnings(army)).toEqual([
      {
        kind: 'crucible-limit',
        count: 4,
        limit: 3,
        message: CRUCIBLE_LIMIT_MESSAGE,
      },
    ]);
  });

  it('warns when a loaded or imported army exceeds an item armyMax, counting fixed copies', () => {
    const crucibleCarrier: Unit = {
      ...heroWith('knife'),
      id: 'crucible-1',
      name: 'Relic Holder [Crucible]',
      isWarlord: true,
      modelGroups: {
        [HERO]: {
          ...heroWith('knife').modelGroups![HERO],
          availableOptions: heroWith('knife').modelGroups![HERO].availableOptions.map((o) =>
            o.id === 'knife' ? { ...o, armyMax: 1 } : o
          ),
        },
      },
    };
    const fixedCarrier = makeUnit('fixed-1', 'Fixed Hero', 'HQ', {
      modelGroups: {
        champ: {
          id: 'champ',
          name: 'Fixed Hero',
          category: 'leader',
          stats: makeUnit('x', 'x').stats,
          minQuantity: 1,
          maxQuantity: 1,
          equippedWargear: ['knife'],
          wargearNames: { knife: 'Test Knife' },
          availableOptions: [],
        },
      },
      pointTiers: [{ composition: { champ: 1 }, points: 90 }],
    });
    const army = makeArmy({
      characters: [crucibleCarrier, fixedCarrier],
      battleline: [makeBattleline()],
    });
    expect(getArmyCompositionWarnings(army)).toEqual([
      {
        kind: 'army-item-limit',
        datasheetName: 'Test Knife',
        count: 2,
        limit: 1,
        message: 'Test Knife: 2 copies in army (limit is 1).',
      },
    ]);
  });
});
