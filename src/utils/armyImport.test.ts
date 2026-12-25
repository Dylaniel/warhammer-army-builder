import { describe, it, expect, afterEach } from 'vitest';
import type { Army, ArmyEdition, ModelGroup, Unit, UnitRole } from '../types/army';
import { importAllArmies, importArmy } from './armyImport';
import type { ArmiesImportResult, ArmyImportResult } from './armyImport';
import {
  ARMIES_FILE_FORMAT,
  MAX_IMPORT_JSON_LENGTH,
  serializeAllArmies,
  serializeArmy,
} from './armyIO';
import { CATEGORIES } from './armyUnitIds';
import type { UnitCategory } from './armyUnitIds';
import { hydrateUnit, buildRosterIndex, toStoredArmy } from './storedArmyHydration';
import type { RosterLoad } from './storedArmyHydration';
import type { StoredArmy } from '../types/storedArmy';
import { applyTypeCountChange, applyTypeItemChange, getUnitTypeView } from './unitTypeWargear';
import { calculateUnitPoints, createArmyUnit } from './unitUtils';
import { getArmyTotalPoints } from './armyLimits';
import { FakeStorage } from './fakeStorage';
import { loadRoster } from './rosterLoader';
import { loadArmiesFromStorage, saveArmiesToStorage } from './storedArmies';
import { createRealDataLoader, HAS_REAL_DATA } from './testRealData';
import { fakeEditionLoader, fakeEleventhEdition } from './testEditions';

/** The real faction files, as the app loads them, with no browser. */
const real = createRealDataLoader();
const load: RosterLoad = real.loadRoster;

const expectOk = (result: ArmyImportResult): Army => {
  if (!result.ok) throw new Error(`expected ok, got error: ${result.error}`);
  return result.army;
};

const warningOf = (result: ArmyImportResult): string | undefined =>
  result.ok ? result.warning : undefined;

const unitsOf = (army: Army): Unit[] =>
  CATEGORIES.flatMap((category: UnitCategory) => army[category]);

/** The export text without the army id line, which is the only thing a re-import may change. */
const withoutId = (text: string): string => text.replace(/\n {2}"id": "[^"]*",/, '');

/** A parsed single-army export. */
type StoredArmyFile = StoredArmy & { format: string; schemaVersion: number };

/** A loader that records every roster name it was asked for. */
const recordingLoader = (units: Unit[], asked: string[]): RosterLoad => {
  return async (roster: string): Promise<Unit[]> => {
    asked.push(roster);
    return units;
  };
};

// ---------------------------------------------------------------------------
// Real armies, built the way the UI builds them
// ---------------------------------------------------------------------------

/** An army of real units from a roster: options, a Warlord, a larger squad size and a quantity. */
const buildRealArmy = async (
  roster: string,
  faction: string,
  subFaction?: string
): Promise<Army> => {
  const sheets: Unit[] = (await load(roster, '10th')).filter(
    (unit: Unit) => unit.id !== 'max-point-tester' && (unit.pointTiers ?? []).length > 0
  );
  const pick = (roles: UnitRole[], count: number): Unit[] =>
    sheets.filter((unit: Unit) => roles.includes(unit.role)).slice(0, count);
  const make = (sheet: Unit, index: number): Unit => {
    const optionIds: string[] = sheet.options.slice(0, 2).map((option) => option.id);
    const created: Unit = createArmyUnit(sheet, optionIds, index === 1 ? 3 : 1);
    const tiers = sheet.pointTiers ?? [];
    // The largest squad size, so the counts are not just the minimum.
    const sized: Unit = { ...created, composition: { ...tiers[tiers.length - 1].composition } };
    sized.totalPoints = calculateUnitPoints(sized, optionIds);
    return sized;
  };
  const characters: Unit[] = pick(['HQ'], 2).map(make);
  if (characters.length > 0) characters[0] = { ...characters[0], isWarlord: true };
  const army: Army = {
    id: 'original-army-id',
    armyName: `${roster} test army`,
    edition: '10th',
    faction,
    ...(subFaction === undefined ? {} : { subFaction }),
    detachment: 'Some Detachment',
    points: 2000,
    characters,
    battleline: pick(['TROOPS'], 2).map(make),
    dedicatedTransports: pick(['DEDICATED_TRANSPORT'], 1).map(make),
    otherDatasheets: pick(['ELITES', 'HEAVY_SUPPORT', 'FAST_ATTACK'], 3).map(make),
    alliedUnits: [],
  };
  // Keep it a legal army: drop units from the end until it fits under the ceiling.
  while (getArmyTotalPoints(army) > 4000) {
    const category = [...CATEGORIES].reverse().find((c: UnitCategory) => army[c].length > 0);
    if (category === undefined) break;
    army[category] = army[category].slice(0, -1);
  }
  return army;
};

const ARMIES: { roster: string; faction: string; subFaction?: string }[] = [
  { roster: 'Orks', faction: 'Orks' },
  { roster: 'Necrons', faction: 'Necrons' },
  { roster: "T'au Empire", faction: "T'au Empire" },
  { roster: 'Tyranids', faction: 'Tyranids' },
  { roster: 'Astra Militarum', faction: 'Astra Militarum' },
  { roster: 'Blood Angels', faction: 'Space Marines', subFaction: 'Blood Angels' },
  { roster: 'Space Wolves', faction: 'Space Marines', subFaction: 'Space Wolves' },
];

/** The choices of an army, for comparing two armies without prices or datasheet text. */
const choicesOf = (army: Army): unknown =>
  unitsOf(army).map((unit: Unit) => ({
    instanceId: unit.id,
    datasheetId: unit.datasheetId,
    roster: unit.roster,
    name: unit.name,
    composition: unit.composition,
    selectedOptions: unit.selectedOptions ?? [],
    quantity: unit.quantity ?? 1,
    isWarlord: unit.isWarlord === true,
  }));

describe.runIf(HAS_REAL_DATA)(
  'importArmy: the round trip over real armies (design section 4)',
  () => {
    for (const { roster, faction, subFaction } of ARMIES) {
      it(`export, import, export again is byte-identical apart from the id: ${roster}`, async () => {
        const army = await buildRealArmy(roster, faction, subFaction);
        expect(unitsOf(army).length).toBeGreaterThanOrEqual(3);
        const first: string = serializeArmy(army);

        const imported = expectOk(await importArmy(first, load));
        expect(imported.id).not.toBe('original-army-id');
        const second: string = serializeArmy(imported);
        expect(withoutId(second)).toBe(withoutId(first));
        expect(withoutId(first)).not.toBe(first);

        // The same choices on the hydrated army, and the same prices (the data is the same).
        expect(choicesOf(imported)).toEqual(choicesOf(army));
        expect(imported.characters[0].isWarlord).toBe(true);
        expect(imported.battleline.length).toBe(army.battleline.length);
        expect(getArmyTotalPoints(imported)).toBe(getArmyTotalPoints(army));

        // And once more: a second pass changes nothing.
        const third: string = serializeArmy(expectOk(await importArmy(second, load)));
        expect(withoutId(third)).toBe(withoutId(first));
      });
    }

    it('the armies cover options, a Warlord and a larger squad size', async () => {
      for (const { roster, faction, subFaction } of ARMIES.filter((a) =>
        ['Orks', 'Blood Angels'].includes(a.roster)
      )) {
        const army = await buildRealArmy(roster, faction, subFaction);
        expect(unitsOf(army).some((unit: Unit) => (unit.selectedOptions ?? []).length > 0)).toBe(
          true
        );
        expect(army.characters[0].isWarlord).toBe(true);
        expect(unitsOf(army).some((unit: Unit) => unit.quantity === 3)).toBe(true);
      }
    });

    it('imports with no warning when nothing was lost', async () => {
      const army = await buildRealArmy('Blood Angels', 'Space Marines', 'Blood Angels');
      const result = await importArmy(serializeArmy(army), load);
      expect(result.ok).toBe(true);
      expect(warningOf(result)).toBeUndefined();
    });

    it('keeps a quantity that is not 1 through the round trip', async () => {
      const army = await buildRealArmy('Orks', 'Orks');
      expect(unitsOf(army).some((unit: Unit) => unit.quantity === 3)).toBe(true);
      const imported = expectOk(await importArmy(serializeArmy(army), load));
      expect(unitsOf(imported).map((unit: Unit) => unit.quantity)).toEqual(
        unitsOf(army).map((unit: Unit) => unit.quantity)
      );
    });

    it('works with the default loader (the real loadRoster)', async () => {
      const army = await buildRealArmy('Necrons', 'Necrons');
      const imported = expectOk(await importArmy(serializeArmy(army)));
      expect(unitsOf(imported).every((unit: Unit) => unit.missingDatasheet !== true)).toBe(true);
      expect(getArmyTotalPoints(imported)).toBe(getArmyTotalPoints(army));
    });

    it('round trips a missing-datasheet stub, unchanged, and says it counts 0 points', async () => {
      const army = await buildRealArmy('Orks', 'Orks');
      const stub: Unit = hydrateUnit(
        {
          instanceId: 'ghost-1700000000000-1',
          datasheetId: 'ghost',
          roster: 'Orks',
          name: 'Ghost Mob',
          composition: { somebody: 7 },
          selectedOptions: ['an-option'],
          quantity: 2,
          isWarlord: true,
        },
        buildRosterIndex([]),
        'battleline'
      ).unit;
      const withStub: Army = { ...army, battleline: [...army.battleline, stub] };
      const first = serializeArmy(withStub);

      const result = await importArmy(first, load);
      const imported = expectOk(result);
      expect(warningOf(result)).toContain('Ghost Mob');
      expect(warningOf(result)).toContain('no datasheet');
      expect(warningOf(result)).toContain('an unavailable placeholder that counts 0 points');
      const back = imported.battleline[imported.battleline.length - 1];
      expect(back.missingDatasheet).toBe(true);
      expect(back.totalPoints).toBe(0);
      expect(withoutId(serializeArmy(imported))).toBe(withoutId(first));
    });
  }
);

/** The key choices of each file version, as a file at that version holds them. */
describe.runIf(HAS_REAL_DATA)('importArmy: schemaVersion 1 to 4 files keep every choice', () => {
  const chosenArmy = async (): Promise<Army> => {
    const army = await buildRealArmy('Blood Angels', 'Space Marines', 'Blood Angels');
    const sheet = (await load('Blood Angels', '10th')).find(
      (u: Unit) => u.id === 'sternguard-veteran-squad'
    ) as Unit;
    const sternguard = applyTypeItemChange(
      createArmyUnit(sheet),
      'sternguard-veteran',
      'pyrecannon',
      'add'
    );
    return { ...army, note: 'Heat 2', battleline: [...army.battleline, sternguard] };
  };

  it.each([1, 2, 3, 4])('imports a version %i file', async (version) => {
    const file = JSON.parse(serializeArmy(await chosenArmy())) as StoredArmyFile;
    // Before version 5 every unit named its roster and its selected options.
    for (const category of CATEGORIES) {
      file[category] = file[category].map((unit) => ({
        ...unit,
        roster: unit.roster ?? 'Blood Angels',
        selectedOptions: unit.selectedOptions ?? [],
      }));
    }
    // Each version holds only what existed then: wargear from 3, note from 4.
    file.schemaVersion = version;
    if (version < 4) delete file.note;
    if (version < 3) file.battleline.forEach((unit) => delete unit.wargear);
    if (version >= 3) expect(file.battleline.some((unit) => unit.wargear)).toBe(true);
    const result = await importArmy(JSON.stringify(file), load);
    // Nothing is lost: it saves as the version 5 form of the same choices.
    const imported = expectOk(result);
    const saved = toStoredArmy(imported);
    for (const category of CATEGORIES) {
      const expected = file[category].map((unit) => {
        const trimmed = { ...unit };
        delete trimmed.roster;
        if ((trimmed.selectedOptions ?? []).length === 0) delete trimmed.selectedOptions;
        return trimmed;
      });
      expect(saved[category]).toEqual(expected);
    }
    expect(saved.note).toBe(file.note);
    expect(unitsOf(imported).every((unit: Unit) => unit.roster === 'Blood Angels')).toBe(true);
    expect(warningOf(result)).toBeUndefined();
  });

  it('reads a chapter given as the faction', async () => {
    const army = await buildRealArmy('Blood Angels', 'Space Marines', 'Blood Angels');
    const file = JSON.parse(serializeArmy(army)) as StoredArmyFile;
    file.faction = 'Blood Angels';
    delete file.subFaction;
    const imported = expectOk(await importArmy(JSON.stringify(file), load));
    expect(imported.faction).toBe('Space Marines');
    expect(imported.subFaction).toBe('Blood Angels');
    expect(choicesOf(imported)).toEqual(choicesOf(army));
  });
});

// ---------------------------------------------------------------------------
// Fixture datasheets and a fake loader, for pricing and warning cases
// ---------------------------------------------------------------------------

const stats = {
  movement: 6,
  toughness: 4,
  save: '3+',
  wounds: 2,
  leadership: '6+',
  objectiveControl: 2,
};

const group = (id: string, minQuantity: number, maxQuantity: number): ModelGroup => ({
  id,
  name: id,
  category: id === 'boss' ? 'leader' : 'follower',
  stats,
  minQuantity,
  maxQuantity,
  availableOptions: [],
  equippedWargear: [],
});

// Boss + 4-9 grunts. Tiers: 5 models 80 pts, 10 models 160 pts.
const squad = (id: string, extra: Partial<Unit> = {}): Unit => ({
  id,
  name: `Squad ${id}`,
  faction: 'Orks',
  role: 'TROOPS',
  basePoints: 80,
  stats,
  options: [{ id: 'banner', name: 'Banner', points: 10 }],
  weapons: [],
  abilities: [],
  modelGroups: { boss: group('boss', 1, 1), grunt: group('grunt', 4, 9) },
  pointTiers: [
    { composition: { boss: 1, grunt: 4 }, points: 80 },
    { composition: { boss: 1, grunt: 9 }, points: 160 },
  ],
  composition: { boss: 1, grunt: 4 },
  totalPoints: 80,
  ...extra,
});

const SQUADS: Unit[] = Array.from({ length: 30 }, (_, i: number) => squad(`squad-${i}`));
const fake: RosterLoad = async (): Promise<Unit[]> => SQUADS;

/** A reference file with `battleline` units (each a full squad unless overridden). */
const referenceFile = (
  units: Record<string, unknown>[],
  extra: Record<string, unknown> = {}
): string =>
  JSON.stringify({
    format: 'openforge-army',
    schemaVersion: 2,
    id: 'id-in-the-file',
    armyName: 'Test Army',
    faction: 'Orks',
    detachment: 'War Horde',
    points: 2000,
    characters: [],
    battleline: units,
    dedicatedTransports: [],
    otherDatasheets: [],
    alliedUnits: [],
    ...extra,
  });

const refUnit = (index: number, extra: Record<string, unknown> = {}): Record<string, unknown> => ({
  instanceId: `unit-${index}`,
  datasheetId: `squad-${index % 30}`,
  roster: 'Orks',
  name: `Squad squad-${index % 30}`,
  composition: { boss: 1, grunt: 9 },
  ...extra,
});

describe('importArmy: the 4,000-point ceiling on current prices (task 6.21)', () => {
  // Each full squad is 160 points, so 25 of them are exactly 4,000.
  const refUnits = (count: number): Record<string, unknown>[] =>
    Array.from({ length: count }, (_, i: number) => refUnit(i));
  it('imports units that total exactly 4,000 points', async () => {
    const result = await importArmy(referenceFile(refUnits(25), { points: 4000 }), fake);
    expect(getArmyTotalPoints(expectOk(result))).toBe(4000);
  });

  it('refuses units that total more than 4,000 points, naming the total', async () => {
    const result = await importArmy(referenceFile(refUnits(26)), fake);
    expect(result.ok).toBe(false);
    if (!result.ok) {
      expect(result.error).toContain('total 4,160 points');
      expect(result.error).toContain('4,000-point limit');
    }
  });

  it('measures the total at current prices, not from the file', async () => {
    // A file that claims 1 point per unit is priced from the datasheet: 160 each.
    const stale = refUnits(26).map((unit) => ({ ...unit, totalPoints: 1, basePoints: 1 }));
    expect((await importArmy(referenceFile(stale), fake)).ok).toBe(false);
    // The other way: it claims 9,999 each, the datasheet prices a minimum squad at 80.
    const cheap = refUnits(26).map((unit) => ({
      ...unit,
      composition: { boss: 1, grunt: 4 },
      totalPoints: 9999,
    }));
    expect((await importArmy(referenceFile(cheap), fake)).ok).toBe(true);
  });

  it('counts units across every category', async () => {
    const batch = (from: number): Record<string, unknown>[] =>
      Array.from({ length: 9 }, (_, i: number) => refUnit(from + i));
    const result = await importArmy(
      referenceFile([], { characters: batch(0), battleline: batch(9), alliedUnits: batch(18) }),
      fake
    );
    expect(result.ok).toBe(false);
    if (!result.ok) expect(result.error).toContain('total 4,320 points');
  });

  it.runIf(HAS_REAL_DATA)(
    'refuses real units that reprice above 4,000 (two Max Point Testers)',
    async () => {
      const tester = { datasheetId: 'max-point-tester', roster: 'Orks', name: 'Max Point Tester' };
      const two = [
        { ...tester, instanceId: 'm-1' },
        { ...tester, instanceId: 'm-2' },
      ];
      const reference = await importArmy(referenceFile(two), load);
      expect(reference.ok).toBe(false);
      if (!reference.ok) expect(reference.error).toContain('total 5,000 points');

      const one = expectOk(await importArmy(referenceFile([two[0]]), load));
      expect(getArmyTotalPoints(one)).toBe(2500);
    }
  );

  it('refuses a points limit above 4,000 before loading anything', async () => {
    const asked: string[] = [];
    const result = await importArmy(
      referenceFile([refUnit(0)], { points: 4001 }),
      recordingLoader(SQUADS, asked)
    );
    expect(result.ok).toBe(false);
    expect(asked).toEqual([]);
  });
});

describe('importArmy: refusals never reach the loader', () => {
  const refusals: [string, string, string][] = [
    ['text over the size cap', 'x'.repeat(MAX_IMPORT_JSON_LENGTH + 1), 'too large'],
    ['not JSON', '{"armyName": ', 'not valid JSON'],
    ['empty text', '   ', 'Paste an exported army JSON string'],
    [
      'a newer version',
      JSON.stringify({ format: 'openforge-army', schemaVersion: 7, armyName: 'x' }),
      'made by a newer version of OpenForge',
    ],
    [
      'no schemaVersion',
      JSON.stringify({ format: 'openforge-army', armyName: 'x' }),
      '"schemaVersion" must be',
    ],
    [
      'a string schemaVersion',
      JSON.stringify({ format: 'openforge-army', schemaVersion: '2', armyName: 'x' }),
      '"schemaVersion" must be',
    ],
    [
      'no format',
      JSON.stringify({ armyName: 'x', faction: 'Orks', detachment: '', points: 1 }),
      'exported by an older version of the app',
    ],
    [
      'another format',
      JSON.stringify({ format: 'something', armyName: 'x' }),
      `isn't "openforge-army"`,
    ],
  ];
  for (const [name, text, expected] of refusals) {
    it(`refuses ${name} with a clear error`, async () => {
      const asked: string[] = [];
      const result = await importArmy(text, recordingLoader(SQUADS, asked));
      expect(result.ok).toBe(false);
      if (!result.ok) expect(result.error).toContain(expected);
      expect(asked).toEqual([]);
    });
  }
});

describe('importArmy: untrusted roster names (task 6.19e)', () => {
  const HOSTILE_ROSTERS: string[] = [
    '../../package',
    '../../../etc/passwd',
    '..\\..\\package',
    'constructor',
    '__proto__',
    'prototype',
    'toString',
    'hasOwnProperty',
    'orks',
    'ORKS',
    ' Orks',
    'Orks ',
    'Orks\u0000',
    'Orks/../Necrons',
    'Orks.json',
    'blood-angels',
    'Space-Marines',
    '',
    'units',
    'x'.repeat(5000),
  ];

  it('only ever passes a known roster to the loader; anything else becomes a stub with a warning', async () => {
    for (const roster of HOSTILE_ROSTERS) {
      const asked: string[] = [];
      const text = referenceFile([refUnit(0, { roster }), refUnit(1, { roster: 'Orks' })]);
      const result = await importArmy(text, recordingLoader(SQUADS, asked));
      const army = expectOk(result);
      // The loader only saw the one known roster.
      expect(asked, JSON.stringify(roster.slice(0, 30))).toEqual(['Orks']);
      // The hostile one is an unavailable placeholder, not a loaded unit, and counts 0 points.
      expect(army.battleline[0].missingDatasheet).toBe(true);
      expect(army.battleline[0].totalPoints).toBe(0);
      expect(army.battleline[1].missingDatasheet).toBeUndefined();
      expect(warningOf(result)).toContain("a faction OpenForge doesn't know");
      expect(warningOf(result)).toContain('an unavailable placeholder that counts 0 points');
      // A hostile name is shown clipped, never in full.
      expect((warningOf(result) ?? '').length).toBeLessThan(1500);
    }
  });

  it('passes known faction and chapter names exactly', async () => {
    const asked: string[] = [];
    const units = ['Orks', 'Blood Angels', "T'au Empire", 'Space Marines'].map((roster, i) =>
      refUnit(i, { roster })
    );
    await importArmy(referenceFile(units), recordingLoader(SQUADS, asked));
    expect([...asked].sort()).toEqual(
      ["T'au Empire", 'Blood Angels', 'Orks', 'Space Marines'].sort()
    );
  });

  it('gives stubs and a warning for a hostile army faction, without loading it', async () => {
    for (const faction of ['constructor', '../../package', '__proto__']) {
      const asked: string[] = [];
      const result = await importArmy(
        referenceFile([refUnit(0, { roster: 'Nowhere' })], { faction }),
        recordingLoader(SQUADS, asked)
      );
      expect(asked).toEqual([]);
      expect(expectOk(result).battleline[0].missingDatasheet).toBe(true);
      expect(warningOf(result)).toContain('recognized faction');
      expect(warningOf(result)).toContain("a faction OpenForge doesn't know");
    }
  });

  it('keeps the placeholder and its stored record, so nothing the file held is lost', async () => {
    const text = referenceFile([
      refUnit(0, { roster: '../../package', selectedOptions: ['banner'] }),
    ]);
    const imported = expectOk(await importArmy(text, fake));
    const exported = JSON.parse(serializeArmy(imported));
    expect(exported.battleline[0]).toMatchObject({
      roster: '../../package',
      datasheetId: 'squad-0',
      selectedOptions: ['banner'],
      composition: { boss: 1, grunt: 9 },
    });
  });

  it('imports and reloads roster "" with a generic datasheetId identically as a 0-point stub', async () => {
    const text = referenceFile([
      refUnit(0, { roster: '', datasheetId: 'max-point-tester', name: 'Max Point Tester' }),
    ]);
    const result = await importArmy(text);
    const imported = expectOk(result);
    expect(imported.battleline).toHaveLength(1);
    expect(imported.battleline[0].missingDatasheet).toBe(true);
    expect(imported.battleline[0].totalPoints).toBe(0);
    expect(warningOf(result)).toContain("a faction OpenForge doesn't know");

    const storage = new FakeStorage();
    expect(saveArmiesToStorage(storage, [imported])).toBeNull();
    const reloaded = await loadArmiesFromStorage(storage, loadRoster);
    expect(reloaded.armies).toHaveLength(1);
    expect(reloaded.armies[0].battleline).toHaveLength(1);
    expect(reloaded.armies[0].battleline[0].missingDatasheet).toBe(true);
    expect(reloaded.armies[0].battleline[0].totalPoints).toBe(0);
    expect(reloaded.armies[0].battleline[0].datasheetId).toBe('max-point-tester');
    expect(reloaded.armies[0].battleline[0].roster).toBe('');
  });
});

describe('importArmy: losses are warnings, not errors', () => {
  it('turns a missing datasheet into a placeholder, named in the warning, counting 0 points', async () => {
    const text = referenceFile([
      refUnit(0),
      refUnit(1, { datasheetId: 'no-such-unit', name: 'Vanished Mob' }),
      refUnit(2, { datasheetId: 'also-gone', name: 'Gone Boys' }),
    ]);
    const result = await importArmy(text, fake);
    const army = expectOk(result);
    expect(army.battleline.map((u: Unit) => u.missingDatasheet === true)).toEqual([
      false,
      true,
      true,
    ]);
    const warning = warningOf(result) ?? '';
    expect(warning).toContain('2 units have no datasheet in the current data');
    expect(warning).toContain('"Vanished Mob" and "Gone Boys"');
    expect(warning).toContain('unavailable placeholders that count 0 points');
    expect(army.battleline[1].totalPoints).toBe(0);
  });

  it('lists only a few missing names, then how many more', async () => {
    const gone = Array.from({ length: 8 }, (_, i: number) =>
      refUnit(i, { datasheetId: `gone-${i}`, name: `Gone ${i}` })
    );
    const warning = warningOf(await importArmy(referenceFile(gone), fake)) ?? '';
    expect(warning).toContain('"Gone 0", "Gone 1", "Gone 2" and 5 more');
    expect(warning).not.toContain('Gone 7');
  });

  it('words the placeholder warning for one unit and for several, for both causes', async () => {
    const one = warningOf(
      await importArmy(
        referenceFile([refUnit(0), refUnit(1, { datasheetId: 'gone-1', name: 'Gone 1' })]),
        fake
      )
    );
    expect(one).toContain('1 unit has no datasheet in the current data, so it was kept as');
    expect(one).toContain('an unavailable placeholder that counts 0 points');
    expect(one).not.toContain('placeholders');

    const several = warningOf(
      await importArmy(
        referenceFile([
          refUnit(0, { datasheetId: 'gone-1', name: 'Gone 1' }),
          refUnit(1, { datasheetId: 'gone-2', name: 'Gone 2' }),
        ]),
        fake
      )
    );
    expect(several).toContain(
      '2 units have no datasheet in the current data, so they were kept as'
    );
    expect(several).toContain('unavailable placeholders that count 0 points');
    expect(several).not.toContain('an unavailable placeholder');

    const unknownOne = warningOf(
      await importArmy(referenceFile([refUnit(0, { roster: 'Made Up Faction' })]), fake)
    );
    expect(unknownOne).toContain("1 unit names a faction OpenForge doesn't know");
    expect(unknownOne).toContain(
      'so it was kept as an unavailable placeholder that counts 0 points'
    );

    const unknownMany = warningOf(
      await importArmy(
        referenceFile([
          refUnit(0, { roster: 'Made Up Faction' }),
          refUnit(1, { roster: 'Made Up Faction' }),
        ]),
        fake
      )
    );
    expect(unknownMany).toContain("2 units name a faction OpenForge doesn't know");
    expect(unknownMany).toContain(
      'so they were kept as unavailable placeholders that count 0 points'
    );
  });

  it('re-links a unit by its name when the datasheet id changed, without a warning', async () => {
    const renamed = refUnit(0, { datasheetId: 'old-id', name: 'Squad squad-0' });
    const result = await importArmy(referenceFile([renamed]), fake);
    expect(expectOk(result).battleline[0].datasheetId).toBe('squad-0');
    expect(warningOf(result)).toBeUndefined();
  });

  it('refuses the import when a known roster fails to load, naming it and why', async () => {
    const failing: RosterLoad = () => Promise.reject(new Error('network down'));
    const result = await importArmy(referenceFile([refUnit(0), refUnit(1)]), failing);
    expect(result.ok).toBe(false);
    if (!result.ok) {
      expect(result.error).toBe(
        "The Orks faction data could not be loaded, so this army's points can't be checked. Nothing was imported; please try again."
      );
    }
  });

  it.runIf(HAS_REAL_DATA)(
    'refuses 100 Terminator Squads (17,000 points) when their roster fails to load',
    async () => {
      const terminators = Array.from({ length: 100 }, (_, i: number) => ({
        instanceId: `t-${i}`,
        datasheetId: 'terminator-squad',
        roster: 'Space Marines',
        name: 'Terminator Squad',
      }));
      const text = referenceFile(terminators);
      const failing: RosterLoad = () => Promise.reject(new Error('chunk load error'));
      const refused = await importArmy(text, failing);
      expect(refused.ok).toBe(false);
      if (!refused.ok)
        expect(refused.error).toContain('Space Marines faction data could not be loaded');
      // With the roster loading it is refused for its real total instead.
      const loaded = await importArmy(text, load);
      expect(loaded.ok).toBe(false);
      if (!loaded.ok) expect(loaded.error).toContain('4,000-point limit');
    }
  );

  it('refuses a loader that throws before returning a promise, and one that throws a non-error', async () => {
    const throwing: RosterLoad = () => {
      throw new Error('sync failure');
    };
    const throwsString: RosterLoad = () => {
      throw 'a string';
    };
    for (const loader of [throwing, throwsString]) {
      const result = await importArmy(referenceFile([refUnit(0)]), loader);
      expect(result.ok).toBe(false);
      if (!result.ok) expect(result.error).toContain('could not be loaded');
    }
  });

  it('names every roster that failed, even when another one loaded', async () => {
    const partial: RosterLoad = (roster: string) =>
      roster === 'Necrons' || roster === 'Tyranids'
        ? Promise.reject(new Error('boom'))
        : Promise.resolve(SQUADS);
    const text = referenceFile([
      refUnit(0),
      refUnit(1, { roster: 'Necrons' }),
      refUnit(2, { roster: 'Tyranids' }),
    ]);
    const result = await importArmy(text, partial);
    expect(result.ok).toBe(false);
    if (!result.ok) {
      expect(result.error).toContain('The Necrons and Tyranids faction data could not be loaded');
      expect(result.error).not.toContain('Orks');
    }
  });

  it('still imports an unknown roster as a stub with a warning, without refusing', async () => {
    const failing: RosterLoad = () => Promise.reject(new Error('never asked'));
    const result = await importArmy(
      referenceFile([refUnit(0, { roster: 'Not A Faction' })]),
      failing
    );
    const army = expectOk(result);
    expect(army.battleline[0].missingDatasheet).toBe(true);
    expect(army.battleline[0].totalPoints).toBe(0);
    expect(warningOf(result)).toContain("a faction OpenForge doesn't know");
  });

  it('still imports a known roster that loads, with a stub only for a missing datasheet', async () => {
    const result = await importArmy(
      referenceFile([refUnit(0), refUnit(1, { datasheetId: 'gone', name: 'Gone Unit' })]),
      fake
    );
    const army = expectOk(result);
    expect(army.battleline.map((u: Unit) => u.missingDatasheet === true)).toEqual([false, true]);
    expect(warningOf(result)).toContain('no datasheet in the current data');
  });

  it('reports model counts that were raised, in a reference file', async () => {
    const text = referenceFile([refUnit(0, { composition: { boss: 1, grunt: 1 } })]);
    const result = await importArmy(text, fake);
    expect(expectOk(result).battleline[0].composition).toEqual({ boss: 1, grunt: 4 });
    expect(warningOf(result)).toContain('model counts changed (2 to 5 models)');
    expect(warningOf(result)).toContain('did not carry over');
  });

  it('reports options that were dropped, in a reference file', async () => {
    const text = referenceFile([refUnit(0, { selectedOptions: ['banner', 'gone-option'] })]);
    const result = await importArmy(text, fake);
    expect(expectOk(result).battleline[0].selectedOptions).toEqual(['banner']);
    expect(warningOf(result)).toContain('no longer available: gone-option');
  });

  it('lists the first lost choices and counts the rest', async () => {
    const units = Array.from({ length: 5 }, (_, i: number) =>
      refUnit(i, { selectedOptions: [`gone-${i}`] })
    );
    const warning = warningOf(await importArmy(referenceFile(units), fake)) ?? '';
    expect(warning).toContain('5 choices in the file did not carry over');
    expect(warning).toContain('Squad squad-0 in "Test Army": no longer available: gone-0');
    expect(warning).toContain('gone-2');
    expect(warning).not.toContain('gone-3');
    expect(warning).toContain('; and 2 more.');
  });

  it('adds the parse warnings to the same message', async () => {
    const text = referenceFile(
      [refUnit(0, { quantity: 0 }), refUnit(1, { datasheetId: 'gone', name: 'Gone Boys' })],
      {
        extra: 1,
      }
    );
    const warning = warningOf(await importArmy(text, fake)) ?? '';
    expect(warning).toContain('invalid quantity');
    expect(warning).toContain('1 unknown field');
    expect(warning).toContain('no datasheet');
  });

  it('is silent when every choice carried over', async () => {
    const text = referenceFile([refUnit(0, { selectedOptions: ['banner'] })]);
    expect(warningOf(await importArmy(text, fake))).toBeUndefined();
  });
});

describe('importArmy: a fresh army id every time (owner, Q11)', () => {
  it('ignores the id in the file and mints a different one per import', async () => {
    const text = referenceFile([refUnit(0)]);
    const first = expectOk(await importArmy(text, fake));
    const second = expectOk(await importArmy(text, fake));
    expect(first.id).not.toBe('id-in-the-file');
    expect(first.id.trim()).not.toBe('');
    expect(first.id).not.toBe(second.id);
  });

  it('gives a repeated unit id a fresh one; the first keeps it', async () => {
    const text = referenceFile([
      refUnit(0, { instanceId: 'dup' }),
      refUnit(1, { instanceId: 'dup' }),
      refUnit(2, { instanceId: 'other' }),
    ]);
    const ids = expectOk(await importArmy(text, fake)).battleline.map((u: Unit) => u.id);
    expect(ids[0]).toBe('dup');
    expect(ids[2]).toBe('other');
    expect(new Set(ids).size).toBe(3);
  });

  it('the army is a whole hydrated Army with the file details', async () => {
    const army = expectOk(await importArmy(referenceFile([refUnit(0)]), fake));
    expect(army).toMatchObject({
      armyName: 'Test Army',
      faction: 'Orks',
      detachment: 'War Horde',
      points: 2000,
    });
    expect(army.battleline[0].totalPoints).toBe(160);
    expect(army.battleline[0].modelGroups).toBeDefined();
  });
});

describe('importArmy: hostile input', () => {
  it('never rejects, whatever the text and the loader', async () => {
    const texts = [
      '{',
      '[]',
      'null',
      '{"format":"openforge-army"}',
      '\u0000',
      'x'.repeat(3_000_000),
    ];
    for (const text of texts) {
      const result = await importArmy(text, fake);
      expect(result.ok).toBe(false);
    }
  });

  it('does not pollute Object.prototype through a hostile reference file', async () => {
    const text =
      '{"format":"openforge-army","schemaVersion":2,"armyName":"A","faction":"Orks",' +
      '"detachment":"","points":1000,"__proto__":{"polluted":true},"constructor":{"x":1},' +
      '"battleline":[{"instanceId":"u","datasheetId":"squad-0","roster":"Orks","name":"U",' +
      '"__proto__":{"polluted":true},"composition":{"__proto__":3,"constructor":2,"boss":1,"grunt":4},' +
      '"selectedOptions":["__proto__","banner"]}]}';
    const result = await importArmy(text, fake);
    const army = expectOk(result);
    expect(({} as Record<string, unknown>).polluted).toBeUndefined();
    expect((Object.prototype as Record<string, unknown>).polluted).toBeUndefined();
    expect(Object.keys(army.battleline[0].composition ?? {}).sort()).toEqual(['boss', 'grunt']);
    expect(army.battleline[0].selectedOptions).toEqual(['banner']);
  });

  it('drops NaN, negative and non-numeric counts and quantity, and hydrates what is left', async () => {
    const text = JSON.stringify({
      format: 'openforge-army',
      schemaVersion: 2,
      armyName: 'A',
      faction: 'Orks',
      detachment: '',
      points: 1000,
      battleline: [
        {
          instanceId: 'u',
          datasheetId: 'squad-0',
          roster: 'Orks',
          name: 'U',
          composition: { boss: -5, grunt: 'lots', extra: null },
          quantity: -2,
        },
      ],
    });
    const result = await importArmy(text.replace('"extra":null', '"extra":1e999'), fake);
    const army = expectOk(result);
    // All counts were bad, so the unit starts from its minimum size, and has quantity 1.
    expect(army.battleline[0].composition).toEqual({ boss: 1, grunt: 4 });
    expect(army.battleline[0].quantity).toBe(1);
    expect(warningOf(result)).toContain('invalid model count');
    expect(warningOf(result)).toContain('invalid quantity');
  });

  it('copes with a huge number of units inside the size cap', async () => {
    const units = Array.from({ length: 12_000 }, (_, i: number) =>
      refUnit(i, { instanceId: 'same-id', composition: undefined })
    );
    const text = referenceFile(units);
    expect(text.length).toBeLessThan(MAX_IMPORT_JSON_LENGTH);
    const started = Date.now();
    const result = await importArmy(text, fake);
    const elapsed = Date.now() - started;
    // 12,000 squads at 80 points is far above 4,000: refused, not hung.
    expect(result.ok).toBe(false);
    expect(elapsed).toBeLessThan(15_000);
  });

  it('copes with a huge number of placeholders (0 points) inside the size cap', async () => {
    const units = Array.from({ length: 12_000 }, (_, i: number) =>
      refUnit(i, {
        datasheetId: `gone-${i}`,
        name: `Gone ${i}`,
        instanceId: `u-${i}`,
        composition: undefined,
      })
    );
    const started = Date.now();
    const result = await importArmy(referenceFile(units), fake);
    const army = expectOk(result);
    expect(army.battleline).toHaveLength(12_000);
    expect(Date.now() - started).toBeLessThan(15_000);
    expect((warningOf(result) ?? '').length).toBeLessThan(1500);
  });
});

describe('importArmy: quantity (task 6.19e)', () => {
  it('imports a whole quantity above 1, and defaults anything else to 1 with a warning', async () => {
    const ok = expectOk(await importArmy(referenceFile([refUnit(0, { quantity: 4 })]), fake));
    expect(ok.battleline[0].quantity).toBe(4);
    for (const quantity of [0, -1, 2.5, '3', null, 1e300]) {
      const result = await importArmy(referenceFile([refUnit(0, { quantity })]), fake);
      expect(expectOk(result).battleline[0].quantity).toBe(1);
      expect(warningOf(result)).toContain('invalid quantity');
    }
  });
});

describe('a stored army from importArmy is what storage reads', () => {
  it('toStoredArmy of the imported army is the file, apart from the id', async () => {
    const text = referenceFile([
      refUnit(0, { roster: undefined, selectedOptions: ['banner'], isWarlord: true }),
    ]);
    const imported = expectOk(await importArmy(text, fake));
    const stored = toStoredArmy(imported);
    expect({ ...stored, id: '' }).toEqual({
      ...JSON.parse(text),
      id: '',
      edition: '10th',
      format: undefined,
      schemaVersion: undefined,
    });
  });
});

describe.runIf(HAS_REAL_DATA)('importArmy: wargear choices (task 6.9b)', () => {
  const sheetOf = async (roster: string, id: string): Promise<Unit> =>
    (await load(roster, '10th')).find((u: Unit) => u.id === id) as Unit;

  /** A Space Marines army with a Sternguard squad (sergeant combi-weapon, two special weapon veterans) and Battle Sisters. */
  const armyWithPicks = async (): Promise<Army> => {
    const sternguard: Unit = {
      ...createArmyUnit(await sheetOf('Space Marines', 'sternguard-veteran-squad')),
      composition: {
        'sternguard-veteran-w-bolt-rifle': 7,
        'sternguard-veteran-sergeant': 1,
        'sternguard-veteran-w-special-weapon': 2,
        'sternguard-veteran-w-combi-weapon': 0,
      },
      wargear: {
        'sternguard-veteran-sergeant': { 'weapon-option-combi-weapon': 1 },
        'sternguard-veteran-w-special-weapon': {
          'weapon-option-pyrecannon': 1,
          'weapon-option-sternguard-heavy-bolter': 1,
        },
      },
    };
    sternguard.totalPoints = calculateUnitPoints(sternguard, []);
    return {
      id: 'army-picks',
      armyName: 'Picks',
      edition: '10th',
      faction: 'Space Marines',
      detachment: 'Some Detachment',
      points: 2000,
      characters: [],
      battleline: [sternguard],
      dedicatedTransports: [],
      otherDatasheets: [],
      alliedUnits: [],
    };
  };

  it('exports schemaVersion 6, and export, import, export is identical with the wargear kept', async () => {
    const army = await armyWithPicks();
    const first = serializeArmy(army);
    expect(JSON.parse(first).schemaVersion).toBe(6);
    expect(JSON.parse(first).battleline[0].wargear).toEqual(army.battleline[0].wargear);
    const result = await importArmy(first, load);
    const imported = expectOk(result);
    expect(warningOf(result)).toBeUndefined();
    expect(imported.battleline[0].wargear).toEqual(army.battleline[0].wargear);
    expect(withoutId(serializeArmy(imported))).toBe(withoutId(first));
    expect(getArmyTotalPoints(imported)).toBe(getArmyTotalPoints(army));
  });

  it('imports a version 2 file (no wargear) and a version 3 file alike', async () => {
    const army = await armyWithPicks();
    const plain: Army = {
      ...army,
      battleline: [{ ...army.battleline[0], wargear: undefined }],
    };
    for (const schemaVersion of [1, 2, 3, 4, 5]) {
      const text = JSON.stringify({ ...JSON.parse(serializeArmy(plain)), schemaVersion });
      const result = await importArmy(text, load);
      expect(expectOk(result).battleline[0].wargear).toBeUndefined();
      expect(warningOf(result)).toBeUndefined();
    }
    const v4 = JSON.parse(serializeArmy(army));
    const imported = expectOk(await importArmy(JSON.stringify({ ...v4, schemaVersion: 4 }), load));
    expect(imported.battleline[0].wargear).toBeDefined();
  });

  it('refuses a version 7 file as made by a newer version', async () => {
    const text = JSON.stringify({
      ...JSON.parse(serializeArmy(await armyWithPicks())),
      schemaVersion: 7,
    });
    const result = await importArmy(text, load);
    expect(result.ok).toBe(false);
    if (!result.ok) expect(result.error).toContain('newer version of OpenForge');
  });

  it('warns about a pick the data lacks, drops it, and keeps the others', async () => {
    const army = await armyWithPicks();
    const text = serializeArmy({
      ...army,
      battleline: [
        {
          ...army.battleline[0],
          wargear: {
            ...army.battleline[0].wargear,
            'sternguard-veteran-sergeant': {
              'weapon-option-combi-weapon': 1,
              'weapon-option-retired': 1,
            },
            'retired-group': { x: 2 },
          },
        },
      ],
    });
    const result = await importArmy(text, load);
    const imported = expectOk(result);
    expect(imported.battleline[0].wargear?.['sternguard-veteran-sergeant']).toEqual({
      'weapon-option-combi-weapon': 1,
    });
    expect(imported.battleline[0].wargear?.['retired-group']).toBeUndefined();
    expect(warningOf(result)).toContain('Sternguard Veteran Squad');
    expect(warningOf(result)).toContain(
      '2 wargear choices are no longer available and went back to the default'
    );
    // What is left exports cleanly.
    expect(JSON.parse(serializeArmy(imported)).battleline[0].wargear).toEqual({
      'sternguard-veteran-sergeant': { 'weapon-option-combi-weapon': 1 },
      'sternguard-veteran-w-special-weapon':
        army.battleline[0].wargear?.['sternguard-veteran-w-special-weapon'],
    });
  });

  it('keeps a count above the current limits, to be warned about on the unit', async () => {
    const army = await armyWithPicks();
    const over: Army = {
      ...army,
      battleline: [
        {
          ...army.battleline[0],
          wargear: { 'sternguard-veteran-sergeant': { 'weapon-option-combi-weapon': 4 } },
        },
      ],
    };
    const result = await importArmy(serializeArmy(over), load);
    expect(expectOk(result).battleline[0].wargear).toEqual({
      'sternguard-veteran-sergeant': { 'weapon-option-combi-weapon': 4 },
    });
    expect(warningOf(result)).toBeUndefined();
  });
});

describe.runIf(HAS_REAL_DATA)(
  'importArmy: units edited by model type (task 8.03)',
  { timeout: 30_000 },
  () => {
    const sheetOf = async (roster: string, id: string): Promise<Unit> =>
      ((await load(roster, '10th')) as Unit[]).find((u) => u.id === id) as Unit;

    const armyWith = (faction: string, unit: Unit): Army => ({
      id: 'original-army-id',
      armyName: 'Typed',
      edition: '10th',
      faction,
      detachment: 'D',
      points: 2000,
      characters: [],
      battleline: [unit],
      dedicatedTransports: [],
      otherDatasheets: [],
      alliedUnits: [],
    });

    it('an exported file of a Sternguard squad with special weapons and a combi-weapon imports back identical', async () => {
      let unit: Unit = createArmyUnit(await sheetOf('Space Marines', 'sternguard-veteran-squad'));
      for (let i = 0; i < 5; i += 1) unit = applyTypeCountChange(unit, 'sternguard-veteran', 1);
      unit = applyTypeItemChange(unit, 'sternguard-veteran', 'sternguard heavy bolter', 'add');
      unit = applyTypeItemChange(unit, 'sternguard-veteran', 'pyrecannon', 'add');
      unit = applyTypeItemChange(unit, 'sternguard-veteran', 'combi weapon', 'add');
      const army = armyWith('Space Marines', unit);
      const first = serializeArmy(army);
      const result = await importArmy(first, load);
      const imported = expectOk(result);
      expect(warningOf(result)).toBeUndefined();
      expect(imported.battleline[0].composition).toEqual(unit.composition);
      expect(imported.battleline[0].wargear).toEqual(unit.wargear);
      expect(imported.battleline[0].totalPoints).toBe(unit.totalPoints);
      expect(getUnitTypeView(imported.battleline[0])).toEqual(getUnitTypeView(unit));
      expect(withoutId(serializeArmy(imported))).toBe(withoutId(first));
    });

    it('an exported file of Battle Sisters with a Meltagun and a Heavy bolter imports back identical', async () => {
      let unit: Unit = createArmyUnit(await sheetOf('Adepta Sororitas', 'battle-sisters-squad'));
      unit = applyTypeItemChange(unit, 'battle-sister', 'meltagun', 'add');
      unit = applyTypeItemChange(unit, 'battle-sister', 'heavy bolter', 'add');
      const first = serializeArmy(armyWith('Adepta Sororitas', unit));
      const result = await importArmy(first, load);
      const imported = expectOk(result);
      expect(warningOf(result)).toBeUndefined();
      expect(imported.battleline[0].wargear).toEqual(unit.wargear);
      expect(imported.battleline[0].totalPoints).toBe(105);
      expect(getUnitTypeView(imported.battleline[0])).toEqual(getUnitTypeView(unit));
      expect(withoutId(serializeArmy(imported))).toBe(withoutId(first));
    });
  }
);

describe.runIf(HAS_REAL_DATA)('importArmy: army note field (task 9.01)', () => {
  it('preserves trimmed note through hydrated import and re-export', async () => {
    const army: Army = {
      id: 'orig',
      armyName: 'Sourced',
      edition: '10th',
      faction: 'Orks',
      detachment: 'War Horde',
      note: '  Player One — Heat 2  ',
      points: 2000,
      characters: [],
      battleline: [
        createArmyUnit(
          (await load('Orks', '10th')).find((u) => u.id === 'beast-snagga-boyz') as Unit
        ),
      ],
      dedicatedTransports: [],
      otherDatasheets: [],
      alliedUnits: [],
    };
    const first = serializeArmy(army);
    const refResult = await importArmy(first, load);
    const refImported = expectOk(refResult);
    expect(warningOf(refResult)).toBeUndefined();
    expect(refImported.note).toBe('Player One — Heat 2');
    expect(withoutId(serializeArmy(refImported))).toBe(withoutId(first));
  });
});

describe.runIf(HAS_REAL_DATA)('importAllArmies (task 9.02)', { timeout: 30_000 }, () => {
  const expectAllOk = (result: ArmiesImportResult): Army[] => {
    if (!result.ok) throw new Error(`expected ok, got error: ${result.error}`);
    return result.armies;
  };

  it('round-trips multiple factions and chapters with wargear and note preserved and fresh ids', async () => {
    const orks = { ...(await buildRealArmy('Orks', 'Orks')), note: 'Player One' };
    const bloodAngels = await buildRealArmy('Blood Angels', 'Space Marines', 'Blood Angels');

    const sternguardSheet = (await load('Space Marines', '10th')).find(
      (u: Unit) => u.id === 'sternguard-veteran-squad'
    ) as Unit;
    let sternguard = createArmyUnit(sternguardSheet);
    for (let i = 0; i < 5; i += 1)
      sternguard = applyTypeCountChange(sternguard, 'sternguard-veteran', 1);
    sternguard = applyTypeItemChange(sternguard, 'sternguard-veteran', 'pyrecannon', 'add');
    const marinesWithWargear: Army = {
      id: 'sm-wargear',
      armyName: 'Sternguard List',
      edition: '10th',
      faction: 'Space Marines',
      detachment: 'Gladius Task Force',
      note: 'Heat 2',
      points: 2000,
      characters: [],
      battleline: [sternguard],
      dedicatedTransports: [],
      otherDatasheets: [],
      alliedUnits: [],
    };

    const originals = [orks, bloodAngels, marinesWithWargear];
    const exported = serializeAllArmies(originals);
    const firstResult = await importAllArmies(exported, load);
    const imported = expectAllOk(firstResult);
    expect(firstResult.ok && firstResult.warning).toBeUndefined();
    expect(imported).toHaveLength(3);

    imported.forEach((army, i) => {
      expect(army.id).not.toBe(originals[i].id);
      expect(choicesOf(army)).toEqual(choicesOf(originals[i]));
      expect(getArmyTotalPoints(army)).toBe(getArmyTotalPoints(originals[i]));
    });
    expect(imported[0].note).toBe('Player One');
    expect(imported[2].note).toBe('Heat 2');
    expect(imported[2].battleline[0].wargear).toEqual(sternguard.wargear);

    // Repeating the import mints another distinct batch of fresh ids.
    const repeat = expectAllOk(await importAllArmies(exported, load));
    const firstIds = new Set(imported.map((a) => a.id));
    repeat.forEach((a) => expect(firstIds.has(a.id)).toBe(false));
  });

  it('refuses when any hydrated army exceeds the 4,000-point ceiling on current prices', async () => {
    const orks = await buildRealArmy('Orks', 'Orks');
    const heavySheet = (await load('Orks', '10th')).find(
      (u: Unit) => (u.pointTiers ?? []).length > 0
    ) as Unit;
    const tooManyUnits = Array.from({ length: 60 }, (_, i) => ({
      ...createArmyUnit(heavySheet),
      id: `heavy-${i}`,
    }));
    const bloated: Army = {
      ...orks,
      id: 'bloated',
      armyName: 'Too Big',
      otherDatasheets: tooManyUnits,
    };
    const result = await importAllArmies(serializeAllArmies([orks, bloated]), load);
    expect(result.ok).toBe(false);
    if (!result.ok) {
      expect(result.error).toContain('Army #2 ("Too Big")');
      expect(result.error).toContain('4,000-point limit');
    }
  });

  it('refuses when any known roster fails to load', async () => {
    const orks = await buildRealArmy('Orks', 'Orks');
    const necrons = await buildRealArmy('Necrons', 'Necrons');
    const flakyLoad: RosterLoad = async (roster: string): Promise<Unit[]> => {
      if (roster === 'Necrons') throw new Error('network down');
      return load(roster, '10th');
    };
    const result = await importAllArmies(serializeAllArmies([orks, necrons]), flakyLoad);
    expect(result.ok).toBe(false);
    if (!result.ok) expect(result.error).toContain('Necrons');
  });

  it('warns per army for unknown rosters, missing datasheets, and choice losses, and never rejects', async () => {
    const unknownRosterUnit = {
      instanceId: 'u-1',
      datasheetId: 'ghost',
      roster: 'Space Pirates',
      name: 'Corsair',
    };
    const missingDatasheetUnit = {
      instanceId: 'u-2',
      datasheetId: 'retired-datasheet',
      roster: 'Orks',
      name: 'Retired Boss',
      selectedOptions: ['old-opt'],
    };
    const validOrkSheet = (await load('Orks', '10th')).find(
      (u: Unit) => u.id === 'beast-snagga-boyz'
    ) as Unit;
    const choiceLossUnit = {
      instanceId: 'u-3',
      datasheetId: validOrkSheet.id,
      roster: 'Orks',
      name: validOrkSheet.name,
      selectedOptions: ['no-such-option'],
      wargear: { 'no-such-group': { 'no-such-wargear': 1 } },
    };

    const envelope = JSON.stringify({
      format: ARMIES_FILE_FORMAT,
      schemaVersion: 4,
      armies: [
        {
          armyName: 'Unknown Faction Army',
          faction: 'Space Pirates',
          detachment: '',
          points: 1000,
          characters: [],
          battleline: [unknownRosterUnit],
          dedicatedTransports: [],
          otherDatasheets: [],
          alliedUnits: [],
        },
        {
          armyName: 'Changed Data Army',
          faction: 'Orks',
          detachment: 'War Horde',
          points: 2000,
          characters: [missingDatasheetUnit],
          battleline: [choiceLossUnit],
          dedicatedTransports: [],
          otherDatasheets: [],
          alliedUnits: [],
        },
      ],
    });

    const result = await importAllArmies(envelope, load);
    const imported = expectAllOk(result);
    expect(imported).toHaveLength(2);
    expect(imported[0].battleline[0].missingDatasheet).toBe(true);
    expect(imported[1].characters[0].missingDatasheet).toBe(true);
    const warning = result.ok ? (result.warning ?? '') : '';
    expect(warning).toContain('Army #1 ("Unknown Faction Army")');
    expect(warning).toContain('Space Pirates');
    expect(warning).toContain('Army #2 ("Changed Data Army")');
    expect(warning).toContain('Retired Boss');
    expect(warning).toContain('no-such-option');

    // Throwing loader synchronously never rejects importAllArmies.
    const throwingLoad: RosterLoad = () => {
      throw new Error('boom');
    };
    const safe = await importAllArmies(
      serializeAllArmies([await buildRealArmy('Orks', 'Orks')]),
      throwingLoad
    );
    expect(safe.ok).toBe(false);
  });

  it('omits empty quotes from Army #N prefix when armyName is blank or whitespace', async () => {
    const orks = await buildRealArmy('Orks', 'Orks');
    const heavySheet = (await load('Orks', '10th')).find(
      (u: Unit) => (u.pointTiers ?? []).length > 0
    ) as Unit;
    const tooManyUnits = Array.from({ length: 60 }, (_, i) => ({
      ...createArmyUnit(heavySheet),
      id: `heavy-blank-${i}`,
    }));

    for (const blankName of ['', '   ']) {
      const overCeiling: Army = {
        ...orks,
        id: 'blank-over',
        armyName: blankName,
        otherDatasheets: tooManyUnits,
      };
      const ceilingResult = await importAllArmies(serializeAllArmies([overCeiling]), load);
      expect(ceilingResult.ok).toBe(false);
      if (!ceilingResult.ok) {
        expect(ceilingResult.error).toMatch(/^Army #1 totals /);
        expect(ceilingResult.error).not.toContain('Army #1 (');
      }

      const warnedEnvelope = JSON.stringify({
        format: ARMIES_FILE_FORMAT,
        schemaVersion: 4,
        armies: [
          {
            armyName: blankName,
            faction: 'Orks',
            detachment: 'War Horde',
            points: 2000,
            characters: [
              {
                instanceId: 'u-gone',
                datasheetId: 'retired-datasheet',
                roster: 'Orks',
                name: 'Retired Boss',
              },
            ],
            battleline: [],
            dedicatedTransports: [],
            otherDatasheets: [],
            alliedUnits: [],
          },
        ],
      });
      const warnedResult = await importAllArmies(warnedEnvelope, load);
      expectAllOk(warnedResult);
      const warning = warnedResult.ok ? (warnedResult.warning ?? '') : '';
      expect(warning).toMatch(/^Army #1: /);
      expect(warning).not.toContain('Army #1 (');
    }
  });
});

describe('importAllArmies: synthetic checks (task 9.02)', () => {
  const expectAllOk = (result: ArmiesImportResult): Army[] => {
    if (!result.ok) throw new Error(`expected ok, got error: ${result.error}`);
    return result.armies;
  };

  const makeArmy = (id: string, armyName: string, units: Unit[], note?: string): Army => ({
    id,
    armyName,
    edition: '10th',
    faction: 'Orks',
    detachment: 'War Horde',
    ...(note === undefined ? {} : { note }),
    points: 2000,
    characters: [],
    battleline: units,
    dedicatedTransports: [],
    otherDatasheets: [],
    alliedUnits: [],
  });

  it('round-trips multiple armies with notes and options and mints fresh ids', async () => {
    const a1 = makeArmy(
      'orig-1',
      'List One',
      [createArmyUnit(SQUADS[0], ['banner'])],
      'Player One'
    );
    const a2 = makeArmy('orig-2', 'List Two', [createArmyUnit(SQUADS[1])], 'Heat 2');
    const exported = serializeAllArmies([a1, a2]);
    const res = await importAllArmies(exported, fake);
    const imported = expectAllOk(res);
    expect(res.ok && res.warning).toBeUndefined();
    expect(imported).toHaveLength(2);
    expect(imported[0].id).not.toBe('orig-1');
    expect(imported[1].id).not.toBe('orig-2');
    expect(imported[0].note).toBe('Player One');
    expect(imported[1].note).toBe('Heat 2');
    expect(choicesOf(imported[0])).toEqual(choicesOf(a1));

    const repeat = expectAllOk(await importAllArmies(exported, fake));
    const firstIds = new Set(imported.map((a) => a.id));
    repeat.forEach((a) => expect(firstIds.has(a.id)).toBe(false));
  });

  it('refuses when any hydrated army exceeds the 4,000-point ceiling on current prices', async () => {
    const okArmy = makeArmy('ok-1', 'Legal', [createArmyUnit(SQUADS[0])]);
    const tooMany = Array.from({ length: 60 }, (_, i) => ({
      ...createArmyUnit(SQUADS[i % SQUADS.length]),
      id: `heavy-${i}`,
    }));
    const bloated = makeArmy('too-big', 'Too Big', tooMany);
    const result = await importAllArmies(serializeAllArmies([okArmy, bloated]), fake);
    expect(result.ok).toBe(false);
    if (!result.ok) {
      expect(result.error).toContain('Army #2 ("Too Big")');
      expect(result.error).toContain('4,000-point limit');
    }
  });

  it('refuses when any known roster fails to load or loader throws synchronously', async () => {
    const okArmy = makeArmy('ok-1', 'Ork List', [createArmyUnit(SQUADS[0])]);
    const necronArmy: Army = {
      ...makeArmy('ok-2', 'Necron List', []),
      faction: 'Necrons',
      battleline: [{ ...createArmyUnit(SQUADS[0]), faction: 'Necrons', roster: 'Necrons' }],
    };
    const flaky: RosterLoad = async (roster: string) => {
      if (roster === 'Necrons') throw new Error('network down');
      return SQUADS;
    };
    const failed = await importAllArmies(serializeAllArmies([okArmy, necronArmy]), flaky);
    expect(failed.ok).toBe(false);
    if (!failed.ok) expect(failed.error).toContain('Necrons');

    const throwing: RosterLoad = () => {
      throw new Error('boom');
    };
    const safe = await importAllArmies(serializeAllArmies([okArmy]), throwing);
    expect(safe.ok).toBe(false);
  });

  it('warns per army for unknown rosters, missing datasheets, and choice losses, and omits quotes for blank names', async () => {
    const envelope = JSON.stringify({
      format: ARMIES_FILE_FORMAT,
      schemaVersion: 4,
      armies: [
        {
          armyName: 'Unknown Faction Army',
          faction: 'Space Pirates',
          detachment: '',
          points: 1000,
          characters: [],
          battleline: [
            { instanceId: 'u-1', datasheetId: 'ghost', roster: 'Space Pirates', name: 'Corsair' },
          ],
          dedicatedTransports: [],
          otherDatasheets: [],
          alliedUnits: [],
        },
        {
          armyName: '   ',
          faction: 'Orks',
          detachment: 'War Horde',
          points: 2000,
          characters: [
            { instanceId: 'u-2', datasheetId: 'retired', roster: 'Orks', name: 'Retired Boss' },
          ],
          battleline: [
            {
              instanceId: 'u-3',
              datasheetId: 'squad-0',
              roster: 'Orks',
              name: 'Squad squad-0',
              selectedOptions: ['no-such-opt'],
            },
          ],
          dedicatedTransports: [],
          otherDatasheets: [],
          alliedUnits: [],
        },
      ],
    });
    const res = await importAllArmies(envelope, fake);
    const imported = expectAllOk(res);
    expect(imported[0].battleline[0].missingDatasheet).toBe(true);
    expect(imported[1].characters[0].missingDatasheet).toBe(true);
    const warning = res.ok ? (res.warning ?? '') : '';
    expect(warning).toContain('Army #1 ("Unknown Faction Army")');
    expect(warning).toContain('Space Pirates');
    expect(warning).toContain('Army #2: ');
    expect(warning).not.toContain('Army #2 (');
    expect(warning).toContain('Retired Boss');
    expect(warning).toContain('no-such-opt');
  });
});

describe('importArmy: a unit with no roster is from the army’s own (task 15.10)', () => {
  const bare = (index: number): Record<string, unknown> => refUnit(index, { roster: undefined });

  /** The rosters asked for, and the units' rosters on the imported army. */
  const rostersOf = async (
    extra: Record<string, unknown>,
    units: Record<string, unknown>[] = [bare(0)]
  ): Promise<{ asked: string[]; army: Army; warning: string | undefined }> => {
    const asked: string[] = [];
    const result = await importArmy(referenceFile(units, extra), recordingLoader(SQUADS, asked));
    return { asked: asked.sort(), army: expectOk(result), warning: warningOf(result) };
  };

  it('takes the chapter, and keeps a unit of another roster', async () => {
    const { asked, army, warning } = await rostersOf(
      { faction: 'Space Marines', subFaction: 'Blood Angels' },
      [bare(0), refUnit(1)]
    );
    expect(asked).toEqual(['Blood Angels', 'Orks']);
    expect(army.battleline.map((u) => u.roster)).toEqual(['Blood Angels', 'Orks']);
    expect(warning).toBeUndefined();
    const [own, other] = JSON.parse(serializeArmy(army)).battleline;
    expect('roster' in own).toBe(false);
    expect(other.roster).toBe('Orks');
  });

  it('takes the faction when the subFaction is invalid and dropped', async () => {
    const { asked, army, warning } = await rostersOf({
      faction: 'Space Marines',
      subFaction: 'Sky Pirates',
    });
    expect(asked).toEqual(['Space Marines']);
    expect(army.subFaction).toBeUndefined();
    expect(army.battleline[0].roster).toBe('Space Marines');
    expect(warning).toContain('"subFaction"');
    expect('roster' in JSON.parse(serializeArmy(army)).battleline[0]).toBe(false);
  });

  it('takes the chapter when the faction is given as the chapter', async () => {
    const { asked, army } = await rostersOf({ faction: 'Blood Angels' });
    expect(asked).toEqual(['Blood Angels']);
    expect(army).toMatchObject({ faction: 'Space Marines', subFaction: 'Blood Angels' });
    expect(army.battleline[0].roster).toBe('Blood Angels');
    expect('roster' in JSON.parse(serializeArmy(army)).battleline[0]).toBe(false);
  });

  it.runIf(HAS_REAL_DATA)(
    'exports a chapter army with an allied unit, imports it and exports the same text',
    async () => {
      const army = await buildRealArmy('Blood Angels', 'Space Marines', 'Blood Angels');
      const ally = (await load('Orks', '10th')).find(
        (u: Unit) => u.id === 'beast-snagga-boyz'
      ) as Unit;
      const first = serializeArmy({ ...army, alliedUnits: [createArmyUnit(ally)] });
      const file = JSON.parse(first) as StoredArmyFile;
      expect(file.characters.map((u) => u.roster)).toEqual([undefined, undefined]);
      expect(file.alliedUnits[0].roster).toBe('Orks');

      const imported = expectOk(await importArmy(first, load));
      expect(imported.alliedUnits[0].roster).toBe('Orks');
      expect(imported.characters[0].roster).toBe('Blood Angels');
      expect(withoutId(serializeArmy(imported))).toBe(withoutId(first));
    }
  );

  it('names an unknown army faction in the placeholder warning', async () => {
    const { asked, army, warning } = await rostersOf({ faction: '__proto__' });
    expect(asked).toEqual([]);
    expect(army.battleline[0]).toMatchObject({ missingDatasheet: true, roster: '__proto__' });
    expect(warning).toContain('a faction OpenForge doesn\'t know ("__proto__")');
  });
});

describe('importing by edition (task 11.02)', () => {
  let restore: () => void = () => {};
  afterEach(() => {
    restore();
    restore = () => {};
  });

  const editionArmy = (id: string, edition: ArmyEdition, subFaction?: string): Army => ({
    id,
    armyName: id,
    edition,
    faction: 'Space Marines',
    ...(subFaction === undefined ? {} : { subFaction }),
    detachment: 'Some Detachment',
    points: 2000,
    characters: [],
    battleline: [
      {
        ...createArmyUnit({
          id: subFaction === undefined ? 'intercessor-squad' : 'death-company',
          name: 'Stored name',
          faction: subFaction ?? 'Space Marines',
          role: 'TROOPS',
          basePoints: 0,
          stats: {
            movement: 6,
            toughness: 4,
            save: '3+',
            wounds: 2,
            leadership: '6+',
            objectiveControl: 2,
          },
          options: [],
          weapons: [],
          abilities: [],
        }),
        name: subFaction === undefined ? 'Name of intercessor-squad' : 'Name of death-company',
      },
    ],
    dedicatedTransports: [],
    otherDatasheets: [],
    alliedUnits: [],
  });

  const UNAVAILABLE = "This army is for 11th Edition, which OpenForge doesn't support yet.";

  it('refuses an unavailable edition before any roster is loaded', async () => {
    const asked: string[] = [];
    const single = await importArmy(
      serializeArmy(editionArmy('a', '11th')),
      recordingLoader([], asked)
    );
    expect(single).toEqual({ ok: false, error: UNAVAILABLE });
    const all = await importAllArmies(
      serializeAllArmies([editionArmy('a', '10th'), editionArmy('b', '11th')]),
      recordingLoader([], asked)
    );
    expect(all).toEqual({ ok: false, error: 'Army #2 ("b"): ' + UNAVAILABLE });
    expect(asked).toEqual([]);
  });

  const mixed = (): Army[] => [
    editionArmy('ten', '10th'),
    editionArmy('eleven', '11th'),
    editionArmy('ten-chapter', '10th', 'Blood Angels'),
    editionArmy('eleven-chapter', '11th', 'Blood Angels'),
  ];

  it('round-trips a mixed all-armies file, each army priced by its own edition', async () => {
    restore = fakeEleventhEdition({ selectable: true });
    const text = serializeAllArmies(mixed());
    const result = await importAllArmies(text, fakeEditionLoader().loadRoster);
    if (!result.ok) throw new Error(result.error);
    expect(result.warning).toBeUndefined();
    expect(result.armies.map((a) => a.edition)).toEqual(['10th', '11th', '10th', '11th']);
    expect(result.armies.map(getArmyTotalPoints)).toEqual([80, 111, 120, 222]);
    const ids = (json: string): string => json.replace(/"id": "[^"]*"/g, '"id": ""');
    expect(ids(serializeAllArmies(result.armies))).toBe(ids(text));
  });

  it('names the edition of a roster that failed to load, and imports nothing', async () => {
    restore = fakeEleventhEdition({ selectable: true });
    const loader = fakeEditionLoader((_slug, edition) => edition === '11th');
    const single = await importArmy(serializeArmy(editionArmy('a', '11th')), loader.loadRoster);
    expect(single).toEqual({
      ok: false,
      error:
        "The Space Marines (11th Edition) faction data could not be loaded, so this army's points can't be checked. Nothing was imported; please try again.",
    });
    const tenth = await importArmy(serializeArmy(editionArmy('a', '10th')), loader.loadRoster);
    expect(expectOk(tenth).battleline[0].totalPoints).toBe(80);
  });
});
