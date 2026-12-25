import { afterEach, beforeEach, describe, it, expect, vi } from 'vitest';
import type { Army, Unit } from '../types/army';
import { ARMIES_V2_KEY } from '../types/storedArmy';
import type { StoredArmiesEnvelope, StoredUnit } from '../types/storedArmy';
import {
  ARMIES_BACKUP_PREFIX,
  NEWER_VERSION_NOTICE,
  assignArmyIds,
  blockedOutcome,
  deleteBackup,
  listBackups,
  loadArmiesFromStorage,
  readBackup,
  saveArmiesToStorage,
  serializeStoredArmies,
  shouldReloadForStorageEvent,
} from './storedArmies';
import { FakeStorage } from './fakeStorage';
import { getStorageUsageNotice } from './storageUsage';
import { STORAGE_UNAVAILABLE_NOTICE } from './browserStorage';
import { parseStoredEnvelope } from './storedArmyShape';
import { toStoredArmy } from './storedArmyHydration';
import { serializeArmy } from './armyIO';
import { importArmy } from './armyImport';
import { createArmyUnit } from './unitUtils';
import { decideArmyView } from '../hooks/armyViewDecision';
import { applyTypeCountChange, applyTypeItemChange, getUnitTypeView } from './unitTypeWargear';
import { ARMY_POINTS_CEILING, getArmyTotalPoints } from './armyLimits';
import { createRealDataLoader, HAS_REAL_DATA } from './testRealData';
import { fakeEditionLoader, fakeEleventhEdition } from './testEditions';

/** The real faction files, as the app loads them, with no browser. */
const real = createRealDataLoader();
const load = real.loadRoster;

const stats = {
  movement: 6,
  toughness: 4,
  save: '3+',
  wounds: 2,
  leadership: '6+',
  objectiveControl: 1,
};

const army = (extra: Record<string, unknown> = {}): Record<string, unknown> => ({
  armyName: 'Test Army',
  faction: 'Orks',
  detachment: 'War Horde',
  points: 2000,
  characters: [],
  battleline: [],
  dedicatedTransports: [],
  otherDatasheets: [],
  alliedUnits: [],
  ...extra,
});

const newStorage = (): FakeStorage => new FakeStorage();

beforeEach(() => {
  vi.spyOn(console, 'warn').mockImplementation(() => {});
  vi.spyOn(console, 'error').mockImplementation(() => {});
});
afterEach(() => {
  vi.restoreAllMocks();
  vi.useRealTimers();
});

/** The `armies-v2` text for stored army records. */
const envelope = (armies: unknown[], schemaVersion: unknown = 4): string =>
  JSON.stringify({ schemaVersion, armies });

/** A storage holding these records as `armies-v2`, with the writes so far forgotten. */
const storedAs = (armies: unknown[]): FakeStorage => {
  const storage = newStorage();
  storage.setItem(ARMIES_V2_KEY, envelope(armies));
  storage.writes.length = 0;
  storage.setItemCalls.length = 0;
  return storage;
};

/** A stored unit: references only. */
const stored = (
  instanceId: string,
  extra: Record<string, unknown> = {}
): Record<string, unknown> => ({
  instanceId,
  datasheetId: 'beast-snagga-boyz',
  roster: 'Orks',
  name: 'Beast Snagga Boyz',
  ...extra,
});

/** An army with no units, as the app holds it. */
const emptyArmy = (id: string, armyName = 'Test Army'): Army => ({
  id,
  armyName,
  edition: '10th',
  faction: 'Orks',
  detachment: 'War Horde',
  points: 2000,
  characters: [],
  battleline: [],
  dedicatedTransports: [],
  otherDatasheets: [],
  alliedUnits: [],
});

describe('stored armies that are partly wrong', () => {
  it('loads unusable points as 0, as a lossy load, including a raw 1e999', async () => {
    // Written as raw text: a JS literal 1e999 would be stored as null by JSON.stringify.
    const huge = envelope([army({ id: 'a', points: 'HUGE' })]).replace('"HUGE"', '1e999');
    for (const text of [
      huge,
      ...[-100, 'abc', null, {}, true].map((points) => envelope([army({ id: 'a', points })])),
    ]) {
      const storage = newStorage();
      storage.setItem(ARMIES_V2_KEY, text);
      const outcome = await loadArmiesFromStorage(storage, load);
      expect(outcome.armies[0].points, text).toBe(0);
      expect(outcome.notice, text).toContain('set aside');
      expect(backupKeys(storage), text).toHaveLength(1);
    }
  });

  it.runIf(HAS_REAL_DATA)(
    're-ids duplicate unit ids silently: not lossy, no backup, no notice',
    async () => {
      const storage = storedAs([
        army({ id: 'a', characters: [stored('dup')], battleline: [stored('dup'), stored('dup')] }),
      ]);
      const outcome = await loadArmiesFromStorage(storage, load);
      const [loaded] = outcome.armies;
      const ids = [...loaded.characters, ...loaded.battleline].map((u) => u.id);
      expect(ids).toHaveLength(3);
      expect(new Set(ids).size).toBe(3);
      // The first unit, in category order, keeps its id.
      expect(loaded.characters[0].id).toBe('dup');
      expect(outcome.notice).toBeNull();
      expect(backupKeys(storage)).toEqual([]);
    }
  );
});

describe('army ids (task 6.19b)', () => {
  const parsedIds = (text: string): string[] => {
    const result = parseStoredEnvelope(text, assignArmyIds);
    if (result.status !== 'ok') throw new Error(result.status);
    return result.armies.map((a) => a.id);
  };
  const idsOf = (armies: unknown[]): string[] => parsedIds(envelope(armies));

  it('gives armies without an id legacy-<index>', () => {
    expect(
      idsOf([army({ armyName: 'A' }), army({ armyName: 'B' }), army({ armyName: 'C' })])
    ).toEqual(['legacy-0', 'legacy-1', 'legacy-2']);
  });

  it('keeps a valid id exactly, including odd but non-blank text', () => {
    const odd = ' spaced id ';
    expect(idsOf([army({ id: 'uuid-1' }), army({ id: odd }), army({})])).toEqual([
      'uuid-1',
      odd,
      'legacy-2',
    ]);
  });

  it('repairs a non-string, empty or blank id', () => {
    const stored = [
      army({ id: 5 }),
      army({ id: '' }),
      army({ id: '   ' }),
      army({ id: null }),
      army({ id: { a: 1 } }),
    ];
    expect(idsOf(stored)).toEqual(['legacy-0', 'legacy-1', 'legacy-2', 'legacy-3', 'legacy-4']);
  });

  it('gives a later duplicate id a legacy id; the first keeps it', () => {
    expect(idsOf([army({ id: 'dup' }), army({ id: 'dup' }), army({ id: 'dup' })])).toEqual([
      'dup',
      'legacy-1',
      'legacy-2',
    ]);
  });

  it('never repairs into an id another army keeps, and stays unique', () => {
    // #0 has none and would take legacy-0, but #1 validly owns legacy-0; #2 then collides with #1.
    const ids = idsOf([army({}), army({ id: 'legacy-0' }), army({ id: 'legacy-0' })]);
    expect(ids).toEqual(['legacy-0-2', 'legacy-0', 'legacy-2']);
    expect(new Set(ids).size).toBe(ids.length);
  });

  it('uses the stored position, so a dropped army leaves its index unused', () => {
    expect(idsOf([army({ armyName: 'A' }), 'junk', army({ armyName: 'C' })])).toEqual([
      'legacy-0',
      'legacy-2',
    ]);
  });

  it('a dropped army does not claim its id', () => {
    const stored = [{ id: 'x', armyName: 5, faction: 'Orks' }, army({ id: 'x' })];
    expect(idsOf(stored)).toEqual(['x']);
  });

  it('two loads of the same text give the same ids', () => {
    const raw = envelope([army({}), army({ id: 'a' }), army({ id: 'a' }), army({ id: '' })]);
    const first = parsedIds(raw);
    expect(parsedIds(raw)).toEqual(first);
    expect(new Set(first).size).toBe(first.length);
  });

  it('keeps unknown army fields next to the id', async () => {
    const [loaded] = (await loadArmiesFromStorage(storedAs([army({ notes: 'keep me' })]), load))
      .armies;
    expect(loaded.id).toBe('legacy-0');
    expect((loaded as unknown as Record<string, unknown>).notes).toBe('keep me');
  });

  it('repairs ids silently: not lossy, no backup, no notice', async () => {
    const storage = storedAs([army({}), army({ id: 'a' }), army({ id: 'a' })]);
    const outcome = await loadArmiesFromStorage(storage, load);
    expect(outcome.notice).toBeNull();
    expect(outcome.saveBlocked).toBe(false);
    expect(outcome.armies.map((a) => a.id)).toEqual(['legacy-0', 'a', 'legacy-2']);
    expect(backupKeys(storage)).toEqual([]);
  });

  it('keeps the repaired ids through a save and a load', async () => {
    const storage = storedAs([army({}), army({ id: 'keep-me' })]);
    const loaded = (await loadArmiesFromStorage(storage, load)).armies;
    expect(saveArmiesToStorage(storage, loaded)).toBeNull();
    expect(v2Armies(storage).map((a) => a.id)).toEqual(['legacy-0', 'keep-me']);
    const again = (await loadArmiesFromStorage(storage, load)).armies;
    expect(again.map((a) => a.id)).toEqual(['legacy-0', 'keep-me']);
    // Saving what was loaded writes nothing more: storage already holds these ids.
    storage.setItemCalls.length = 0;
    saveArmiesToStorage(storage, again);
    expect(storage.setItemCalls).toEqual([]);
  });
});

// ---------------------------------------------------------------------------
// Task 6.19d: armies-v2, load and save
// ---------------------------------------------------------------------------

/** Keys of the unreadable-data backups in a storage. */
const backupKeys = (storage: FakeStorage): string[] =>
  Array.from({ length: storage.length }, (_, i) => storage.key(i)).filter(
    (k): k is string => k !== null && k.startsWith(ARMIES_BACKUP_PREFIX)
  );

/** A real catalogue datasheet. */
const sheetOf = async (roster: string, id: string): Promise<Unit> => {
  const found = (await load(roster, '10th')).find((u) => u.id === id);
  if (found === undefined) throw new Error(`no datasheet ${id} in ${roster}`);
  return found;
};

const v2Armies = (storage: FakeStorage): StoredArmiesEnvelope['armies'] =>
  (JSON.parse(storage.getItem(ARMIES_V2_KEY) as string) as StoredArmiesEnvelope).armies;

/** Real armies holding every kind of choice a unit or army can have, as the app holds them. */
const chosenArmies = async (): Promise<Army[]> => {
  const mek = createArmyUnit(await sheetOf('Orks', 'big-mek'), ['supa-cybork-body']);
  const boyz = createArmyUnit(await sheetOf('Orks', 'beast-snagga-boyz'), [], 2);
  const sternguard: Unit = applyTypeItemChange(
    createArmyUnit(await sheetOf('Space Marines', 'sternguard-veteran-squad')),
    'sternguard-veteran',
    'pyrecannon',
    'add'
  );
  return [
    {
      ...emptyArmy('a1', 'Waaagh'),
      note: 'Heat 2',
      characters: [{ ...mek, isWarlord: true }],
      battleline: [boyz],
    },
    {
      ...emptyArmy('a2', 'Veterans'),
      faction: 'Space Marines',
      subFaction: 'Blood Angels',
      battleline: [sternguard],
    },
  ];
};

describe.runIf(HAS_REAL_DATA)('schemaVersion 1 to 5 envelopes keep every choice', () => {
  it.each([1, 2, 3, 4, 5])('loads version %i and saves it back as version 6', async (version) => {
    const expected = (await chosenArmies()).map(toStoredArmy);
    // Each version holds only what existed then: wargear from 3, note from 4.
    for (const record of expected) {
      if (version < 4) delete record.note;
      if (version < 3) record.battleline.forEach((u) => delete u.wargear);
    }
    if (version >= 3) expect(expected[1].battleline[0].wargear).toBeDefined();
    if (version >= 4) expect(expected[0].note).toBe('Heat 2');
    // Before version 6 no army named its edition. Before version 5 every unit also named its
    // roster and its selected options.
    const records = expected.map(({ edition, ...record }) => {
      expect(edition).toBe('10th');
      const asVersion4 = (u: StoredUnit): StoredUnit =>
        version === 5
          ? u
          : {
              ...u,
              roster: u.roster ?? record.subFaction ?? record.faction,
              selectedOptions: u.selectedOptions ?? [],
            };
      return {
        ...record,
        characters: record.characters.map(asVersion4),
        battleline: record.battleline.map(asVersion4),
      };
    });
    const storage = newStorage();
    storage.setItem(ARMIES_V2_KEY, envelope(records, version));

    const outcome = await loadArmiesFromStorage(storage, load);
    expect(outcome.notice).toBeNull();
    expect(outcome.saveBlocked).toBe(false);
    expect(backupKeys(storage)).toEqual([]);
    expect(saveArmiesToStorage(storage, outcome.armies)).toBeNull();
    expect(JSON.parse(storage.getItem(ARMIES_V2_KEY) as string).schemaVersion).toBe(6);
    expect(v2Armies(storage)).toEqual(expected);
  });
});

/** The key of the format before references. The app ignores it (task 15.01). */
const OLD_KEY = 'armies';

describe('the old `armies` key is ignored (task 15.01)', () => {
  const oldList = JSON.stringify([
    army({ id: 'old', battleline: [{ id: 'boyz-1', name: 'Beast Snagga Boyz' }] }),
  ]);

  it.each([
    ['a full-copy list', oldList],
    ['text that is not JSON', '{not even json'],
  ])('alone, loads an empty saveable list and keeps %s byte for byte', async (_name, text) => {
    const storage = newStorage();
    storage.setItem(OLD_KEY, text);
    storage.writes.length = 0;
    const outcome = await loadArmiesFromStorage(storage, load);
    expect(outcome).toEqual({ armies: [], notice: null, saveBlocked: false, readOnly: false });
    expect(storage.writes).toEqual([]);

    expect(saveArmiesToStorage(storage, [emptyArmy('new')])).toBeNull();
    expect(saveArmiesToStorage(storage, [])).toBeNull(); // what Clear All Armies saves
    expect(storage.writes).toEqual([
      { op: 'setItem', key: ARMIES_V2_KEY },
      { op: 'setItem', key: ARMIES_V2_KEY },
    ]);
    expect(storage.getItem(OLD_KEY)).toBe(text);
  });

  it.runIf(HAS_REAL_DATA)('next to armies-v2 changes nothing', async () => {
    const records = [army({ id: 'a1', battleline: [stored('u1')] })];
    const without = await loadArmiesFromStorage(storedAs(records), load);
    const storage = storedAs(records);
    storage.setItem(OLD_KEY, oldList);
    storage.writes.length = 0;
    const outcome = await loadArmiesFromStorage(storage, load);
    expect(outcome).toEqual(without);
    expect(storage.writes).toEqual([]);
    expect(storage.getItem(OLD_KEY)).toBe(oldList);
  });

  it('is never asked for by a load or a save', async () => {
    const storage = newStorage();
    storage.setItem(OLD_KEY, oldList);
    const asked: string[] = [];
    const getItem = storage.getItem.bind(storage);
    storage.getItem = (key: string) => {
      asked.push(key);
      return getItem(key);
    };
    const { armies } = await loadArmiesFromStorage(storage, load);
    saveArmiesToStorage(storage, armies);
    expect(asked).toContain(ARMIES_V2_KEY);
    expect(asked).not.toContain(OLD_KEY);
  });
});

describe('blockedOutcome (storage unavailable)', () => {
  it('is empty, saveBlocked, not read-only, and carries the notice as given', () => {
    expect(blockedOutcome(STORAGE_UNAVAILABLE_NOTICE)).toEqual({
      armies: [],
      notice: STORAGE_UNAVAILABLE_NOTICE,
      saveBlocked: true,
      readOnly: false,
    });
  });
});

describe('reading armies-v2', () => {
  const v2Of = (armies: unknown[], schemaVersion: unknown = 2): string =>
    JSON.stringify({ schemaVersion, armies });
  const storedArmy = (extra: Record<string, unknown> = {}): Record<string, unknown> => ({
    id: 'a1',
    armyName: 'Stored',
    faction: 'Orks',
    detachment: 'War Horde',
    points: 2000,
    characters: [],
    battleline: [
      {
        instanceId: 'u1',
        datasheetId: 'beast-snagga-boyz',
        roster: 'Orks',
        name: 'Beast Snagga Boyz',
      },
    ],
    dedicatedTransports: [],
    otherDatasheets: [],
    alliedUnits: [],
    ...extra,
  });

  it.runIf(HAS_REAL_DATA)(
    'loads a clean envelope without a backup, a notice or a write',
    async () => {
      const storage = newStorage();
      storage.setItem(ARMIES_V2_KEY, v2Of([storedArmy()]));
      storage.writes.length = 0;
      const outcome = await loadArmiesFromStorage(storage, load);
      expect(outcome.notice).toBeNull();
      expect(outcome.saveBlocked).toBe(false);
      expect(outcome.armies[0].battleline[0].name).toBe('Beast Snagga Boyz');
      expect(outcome.armies[0].battleline[0].totalPoints).toBeGreaterThan(0);
      expect(storage.writes).toEqual([]);
    }
  );

  it.runIf(HAS_REAL_DATA)(
    'loads a version 2 envelope unchanged, with no write, and the next save writes version 6',
    async () => {
      const storage = newStorage();
      const text = v2Of([storedArmy()], 2);
      storage.setItem(ARMIES_V2_KEY, text);
      storage.writes.length = 0;
      const outcome = await loadArmiesFromStorage(storage, load);
      expect(outcome.notice).toBeNull();
      expect(outcome.saveBlocked).toBe(false);
      expect(outcome.armies).toHaveLength(1);
      expect(storage.writes).toEqual([]);
      expect(storage.getItem(ARMIES_V2_KEY)).toBe(text);
      expect(saveArmiesToStorage(storage, outcome.armies)).toBeNull();
      const saved = JSON.parse(storage.getItem(ARMIES_V2_KEY) as string);
      expect(saved.schemaVersion).toBe(6);
      expect(saved.armies[0].battleline[0].name).toBe('Beast Snagga Boyz');
      expect('wargear' in saved.armies[0].battleline[0]).toBe(false);
      // And what the next load sees is the same army.
      const again = await loadArmiesFromStorage(storage, load);
      expect(again.armies).toEqual(outcome.armies);
    }
  );

  it.runIf(HAS_REAL_DATA)(
    'keeps a unit’s wargear through load and save, in a version 3 envelope',
    async () => {
      const storage = newStorage();
      const wargear = {
        'sternguard-veteran-sergeant': { 'weapon-option-combi-weapon': 1 },
        'no-such-group': { a: 1 },
      };
      storage.setItem(
        ARMIES_V2_KEY,
        v2Of(
          [
            storedArmy({
              faction: 'Space Marines',
              battleline: [
                {
                  instanceId: 'u1',
                  datasheetId: 'sternguard-veteran-squad',
                  roster: 'Space Marines',
                  name: 'Sternguard Veteran Squad',
                  wargear,
                },
              ],
            }),
          ],
          3
        )
      );
      const outcome = await loadArmiesFromStorage(storage, load);
      expect(outcome.notice).toBeNull();
      // The model group the datasheet lacks is dropped (back to the default); the pick stays.
      expect(outcome.armies[0].battleline[0].wargear).toEqual({
        'sternguard-veteran-sergeant': { 'weapon-option-combi-weapon': 1 },
      });
      expect(saveArmiesToStorage(storage, outcome.armies)).toBeNull();
      const saved = JSON.parse(storage.getItem(ARMIES_V2_KEY) as string);
      expect(saved.schemaVersion).toBe(6);
      expect(saved.armies[0].battleline[0].wargear).toEqual({
        'sternguard-veteran-sergeant': { 'weapon-option-combi-weapon': 1 },
      });
    }
  );

  it('refuses a version 7 envelope with the newer-version notice and writes nothing', async () => {
    const storage = newStorage();
    const text = v2Of([storedArmy()], 7);
    storage.setItem(ARMIES_V2_KEY, text);
    storage.writes.length = 0;
    const outcome = await loadArmiesFromStorage(storage, load);
    expect(outcome.saveBlocked).toBe(true);
    expect(outcome.armies).toEqual([]);
    expect(outcome.notice).toContain('newer version of OpenForge');
    expect(storage.writes).toEqual([]);
    expect(storage.getItem(ARMIES_V2_KEY)).toBe(text);
  });

  it('backs up unreadable armies-v2 text to a new key before anything can overwrite it', async () => {
    for (const text of [
      '{broken',
      '[]',
      '{"schemaVersion":"2","armies":[]}',
      '{"schemaVersion":2}',
    ]) {
      const storage = newStorage();
      storage.setItem(ARMIES_V2_KEY, text);
      storage.writes.length = 0;
      const outcome = await loadArmiesFromStorage(storage, load);
      expect(outcome.armies, text).toEqual([]);
      expect(outcome.saveBlocked, text).toBe(false);
      expect(outcome.notice, text).toContain('could not be read');
      const [key] = backupKeys(storage);
      expect(storage.getItem(key), text).toBe(text);
      expect(storage.writes, text).toEqual([{ op: 'setItem', key }]);
      // A later save writes the v2 key, after the backup.
      saveArmiesToStorage(storage, outcome.armies);
      expect(storage.writes.findIndex((w) => w.key === key)).toBeLessThan(
        storage.writes.findIndex((w) => w.key === ARMIES_V2_KEY)
      );
    }
  });

  it.runIf(HAS_REAL_DATA)(
    'backs up a partly readable envelope and keeps the usable armies',
    async () => {
      const storage = newStorage();
      const text = v2Of([storedArmy(), 'junk', storedArmy({ id: 'a2', battleline: [7] })]);
      storage.setItem(ARMIES_V2_KEY, text);
      const outcome = await loadArmiesFromStorage(storage, load);
      expect(outcome.armies.map((a) => a.armyName)).toEqual(['Stored', 'Stored']);
      expect(outcome.armies[1].battleline).toEqual([]);
      expect(outcome.saveBlocked).toBe(false);
      expect(outcome.notice).toContain('set aside');
      expect(storage.getItem(backupKeys(storage)[0])).toBe(text);
    }
  );

  it('blocks saving, leaving armies-v2 untouched, when its backup cannot be written', async () => {
    const storage = newStorage();
    storage.setItem(ARMIES_V2_KEY, '{broken');
    storage.failSet = (key) => key.startsWith(ARMIES_BACKUP_PREFIX);
    const outcome = await loadArmiesFromStorage(storage, load);
    expect(outcome.saveBlocked).toBe(true);
    expect(outcome.armies).toEqual([]);
    expect(storage.getItem(ARMIES_V2_KEY)).toBe('{broken');
  });

  it.runIf(HAS_REAL_DATA)(
    'returns the readable armies, read-only, when a partly readable envelope cannot be backed up (8.31)',
    async () => {
      const storage = newStorage();
      const text = v2Of([storedArmy(), 'junk', storedArmy({ id: 'a2', armyName: 'Second' })]);
      storage.setItem(ARMIES_V2_KEY, text);
      storage.failSet = (key) => key.startsWith(ARMIES_BACKUP_PREFIX);
      storage.writes.length = 0;
      const outcome = await loadArmiesFromStorage(storage, load);
      expect(outcome.saveBlocked).toBe(true);
      expect(outcome.readOnly).toBe(true);
      expect(outcome.armies.map((a) => a.armyName)).toEqual(['Stored', 'Second']);
      expect(outcome.armies[0].battleline[0].totalPoints).toBeGreaterThan(0); // hydrated
      expect(outcome.notice).toContain('a backup could not be made');
      expect(outcome.notice).toContain('nothing will be saved');
      // Nothing but the refused backup attempt, and the stored text is untouched.
      expect(storage.writes.every((w) => w.key?.startsWith(ARMIES_BACKUP_PREFIX))).toBe(true);
      expect(storage.getItem(ARMIES_V2_KEY)).toBe(text);
      expect(backupKeys(storage)).toEqual([]);
    }
  );

  it('is not read-only when every armies-v2 entry is junk: the empty blocked load (8.32)', async () => {
    const storage = newStorage();
    const text = v2Of(['junk', 7, null]);
    storage.setItem(ARMIES_V2_KEY, text);
    storage.failSet = (key) => key.startsWith(ARMIES_BACKUP_PREFIX);
    storage.writes.length = 0;
    const outcome = await loadArmiesFromStorage(storage, load);
    expect(outcome.saveBlocked).toBe(true);
    expect(outcome.readOnly).toBe(false);
    expect(outcome.armies).toEqual([]);
    expect(outcome.notice).toContain('a backup could not be made');
    expect(storage.getItem(ARMIES_V2_KEY)).toBe(text);
    expect(storage.writes.every((w) => w.key?.startsWith(ARMIES_BACKUP_PREFIX))).toBe(true);
  });

  it('keeps the failed-roster note next to the backup notice in the read-only case', async () => {
    const storage = newStorage();
    storage.setItem(ARMIES_V2_KEY, v2Of([storedArmy(), 'junk']));
    storage.failSet = (key) => key.startsWith(ARMIES_BACKUP_PREFIX);
    const failing = (): Promise<Unit[]> => Promise.reject(new Error('offline'));
    const outcome = await loadArmiesFromStorage(storage, failing);
    expect(outcome.readOnly).toBe(true);
    expect(outcome.armies).toHaveLength(1);
    expect(outcome.notice).toContain('a backup could not be made');
    expect(outcome.notice).toContain('Orks');
  });

  it.runIf(HAS_REAL_DATA)(
    'is not read-only when the backup is made (a partly readable envelope)',
    async () => {
      const storage = newStorage();
      storage.setItem(ARMIES_V2_KEY, v2Of([storedArmy(), 'junk']));
      const outcome = await loadArmiesFromStorage(storage, load);
      expect(outcome.readOnly).toBe(false);
      expect(outcome.saveBlocked).toBe(false);
    }
  );

  it('is not read-only for unreadable text whose backup fails: same empty blocked outcome as before', async () => {
    const storage = newStorage();
    storage.setItem(ARMIES_V2_KEY, '{broken');
    storage.failSet = (key) => key.startsWith(ARMIES_BACKUP_PREFIX);
    const outcome = await loadArmiesFromStorage(storage, load);
    expect(outcome.readOnly).toBe(false);
    expect(outcome.saveBlocked).toBe(true);
    expect(outcome.armies).toEqual([]);
    expect(outcome.notice).toContain('could not be read and could not be backed up');
  });

  it('keeps newer-version data exactly as before: empty, blocked, not read-only, notice unchanged', async () => {
    const storage = newStorage();
    const text = v2Of([storedArmy()], 99);
    storage.setItem(ARMIES_V2_KEY, text);
    storage.writes.length = 0;
    const outcome = await loadArmiesFromStorage(storage, load);
    expect(outcome.readOnly).toBe(false);
    expect(outcome.saveBlocked).toBe(true);
    expect(outcome.armies).toEqual([]);
    expect(outcome.notice).toBe(NEWER_VERSION_NOTICE);
    expect(storage.writes).toEqual([]);
  });

  it('blocks saving, with a notice, for a schemaVersion above ours, and writes nothing', async () => {
    const storage = newStorage();
    const text = v2Of([storedArmy()], 99);
    storage.setItem(ARMIES_V2_KEY, text);
    storage.writes.length = 0;
    const outcome = await loadArmiesFromStorage(storage, load);
    expect(outcome.saveBlocked).toBe(true);
    expect(outcome.armies).toEqual([]);
    expect(outcome.notice).toContain('newer version of OpenForge');
    expect(storage.writes).toEqual([]);
    expect(storage.getItem(ARMIES_V2_KEY)).toBe(text);
  });

  it('blocks saving when reading storage throws', async () => {
    const storage = newStorage();
    storage.getItem = () => {
      throw new Error('denied');
    };
    const outcome = await loadArmiesFromStorage(storage, load);
    expect(outcome.saveBlocked).toBe(true);
    expect(outcome.readOnly).toBe(false);
    expect(outcome.armies).toEqual([]);
    expect(outcome.notice).toBe(
      'Your stored armies could not be read. Nothing will be saved until you reload.'
    );
  });

  it('blocks saving, rather than returning an empty saveable list, if loading throws unexpectedly', async () => {
    const storage = newStorage();
    const text = v2Of([storedArmy()]);
    storage.setItem(ARMIES_V2_KEY, text);
    const throwing = (): Promise<Unit[]> => {
      throw new Error('loader bug'); // thrown, not a rejected promise
    };
    const outcome = await loadArmiesFromStorage(storage, throwing);
    expect(outcome.saveBlocked).toBe(true);
    expect(outcome.armies).toEqual([]);
    expect(outcome.notice).toContain('could not be loaded');
    expect(storage.getItem(ARMIES_V2_KEY)).toBe(text);
  });

  it.runIf(HAS_REAL_DATA)(
    'shows stubs and a notice while rosters fail, saves nothing new, and rebuilds them later',
    async () => {
      const records = [
        storedArmy({
          characters: [
            {
              instanceId: 'm',
              datasheetId: 'necron-warriors',
              roster: 'Necrons',
              name: 'Necron Warriors',
            },
          ],
        }),
      ];
      const storage = storedAs(records);
      const offline = (): Promise<Unit[]> => Promise.reject(new Error('network'));
      const outcome = await loadArmiesFromStorage(storage, offline);
      // Characters are read first, so Necrons is the first roster named.
      expect(outcome.notice).toContain('The Necrons and Orks faction data could not be loaded');
      expect(outcome.notice).toContain('not counted in points');
      expect(outcome.notice).toContain('reload the page');
      expect(outcome.saveBlocked).toBe(false);
      expect(outcome.armies[0].battleline[0].missingDatasheet).toBe(true);

      expect(saveArmiesToStorage(storage, outcome.armies)).toBeNull();
      const reloaded = await loadArmiesFromStorage(storage, load);
      expect(reloaded.notice).toBeNull();
      expect(reloaded.armies[0].battleline[0].missingDatasheet).toBeUndefined();
      expect(reloaded.armies[0].battleline[0].totalPoints).toBeGreaterThan(0);
    }
  );

  it('never touches the theme key', async () => {
    const storage = newStorage();
    storage.setItem('theme', 'dark');
    storage.setItem(ARMIES_V2_KEY, '{broken');
    storage.writes.length = 0;
    await loadArmiesFromStorage(storage, load);
    expect(storage.writes.filter((w) => w.key === 'theme' || w.op === 'clear')).toEqual([]);
    expect(storage.getItem('theme')).toBe('dark');
  });
});

describe('saveArmiesToStorage', () => {
  const armies: Army[] = [emptyArmy('legacy-0')];

  it('writes the envelope of references to armies-v2, compact, and returns null', () => {
    const storage = newStorage();
    expect(saveArmiesToStorage(storage, armies)).toBeNull();
    const text = storage.getItem(ARMIES_V2_KEY) as string;
    expect(text).toBe(JSON.stringify({ schemaVersion: 6, armies: [JSON.parse(text).armies[0]] }));
    expect(JSON.parse(text).armies[0]).toMatchObject({ id: 'legacy-0', armyName: 'Test Army' });
  });

  it.runIf(HAS_REAL_DATA)('stores no prices or datasheet content for a unit', async () => {
    const storage = newStorage();
    const mek = createArmyUnit(await sheetOf('Orks', 'big-mek'), ['supa-cybork-body']);
    saveArmiesToStorage(storage, [{ ...armies[0], characters: [mek] }]);
    const [stored] = JSON.parse(storage.getItem(ARMIES_V2_KEY) as string).armies;
    expect(stored.characters[0]).toEqual({
      instanceId: mek.id,
      datasheetId: 'big-mek',
      name: 'Big Mek',
      composition: { 'big-mek': 1 },
      selectedOptions: ['supa-cybork-body'],
    });
  });

  it('skips the write when storage already holds the same text', () => {
    const storage = newStorage();
    saveArmiesToStorage(storage, armies);
    storage.setItemCalls.length = 0;
    expect(saveArmiesToStorage(storage, armies)).toBeNull();
    expect(storage.setItemCalls).toEqual([]);
  });

  it('writes again when the armies changed', () => {
    const storage = newStorage();
    saveArmiesToStorage(storage, armies);
    storage.setItemCalls.length = 0;
    saveArmiesToStorage(storage, [{ ...armies[0], armyName: 'Renamed' }]);
    expect(storage.setItemCalls).toEqual([ARMIES_V2_KEY]);
  });

  it('returns an error string, and does not throw, when setItem throws (quota)', () => {
    const storage = newStorage();
    storage.failSet = () => true;
    const result = saveArmiesToStorage(storage, armies);
    expect(typeof result).toBe('string');
    expect(result).not.toBe('');
  });

  it('keeps the stored value, and writes nothing else, when the browser refuses the save', () => {
    const storage = newStorage();
    saveArmiesToStorage(storage, armies);
    const before = storage.getItem(ARMIES_V2_KEY);
    storage.writes.length = 0;
    storage.quota = (before as string).length + ARMIES_V2_KEY.length; // exactly full
    const bigger = [{ ...armies[0], armyName: 'Renamed to something longer' }];
    expect(typeof saveArmiesToStorage(storage, bigger)).toBe('string');
    expect(storage.getItem(ARMIES_V2_KEY)).toBe(before);
    expect(storage.writes).toEqual([{ op: 'setItem', key: ARMIES_V2_KEY }]);
  });

  it('never touches the theme key', () => {
    const storage = newStorage();
    storage.setItem('theme', 'light');
    storage.writes.length = 0;
    saveArmiesToStorage(storage, armies);
    expect(storage.writes.filter((w) => w.key === 'theme' || w.op === 'clear')).toEqual([]);
    expect(storage.getItem('theme')).toBe('light');
  });

  it.runIf(HAS_REAL_DATA)(
    'round trip: what is saved loads back as the same stored text',
    async () => {
      const storage = newStorage();
      expect(saveArmiesToStorage(storage, await chosenArmies())).toBeNull();
      const loaded = (await loadArmiesFromStorage(storage, load)).armies;
      const copy = newStorage();
      saveArmiesToStorage(copy, loaded);
      const reloaded = (await loadArmiesFromStorage(copy, load)).armies;
      expect(serializeStoredArmies(reloaded)).toBe(serializeStoredArmies(loaded));
      expect(reloaded[0].characters[0].totalPoints).toBe(loaded[0].characters[0].totalPoints);
    }
  );
});

describe.runIf(HAS_REAL_DATA)('an imported army survives save and reload', () => {
  it('keeps its units, choices and prices through armies-v2', async () => {
    // Export an army (the reference format), import it as the modal does, save, and reload.
    const sheet = await sheetOf('Orks', 'big-mek');
    const boyz = await sheetOf('Orks', 'beast-snagga-boyz');
    const exported: Army = {
      id: 'x',
      armyName: 'Exported',
      edition: '10th',
      faction: 'Orks',
      detachment: 'War Horde',
      points: 2000,
      characters: [{ ...createArmyUnit(sheet, ['supa-cybork-body']), isWarlord: true }],
      battleline: [createArmyUnit(boyz)],
      dedicatedTransports: [],
      otherDatasheets: [],
      alliedUnits: [],
    };
    const result = await importArmy(serializeArmy(exported), load);
    if (!result.ok) throw new Error(`import failed: ${JSON.stringify(result)}`);
    const imported = result.army;
    expect(result.warning).toBeUndefined();
    expect(imported.characters[0].datasheetId).toBe('big-mek');

    const storage = newStorage();
    expect(saveArmiesToStorage(storage, [imported])).toBeNull();
    const [mek] = v2Armies(storage)[0].characters;
    expect(mek).toMatchObject({ datasheetId: 'big-mek', name: 'Big Mek' });
    expect('roster' in mek).toBe(false);

    const { armies, notice } = await loadArmiesFromStorage(storage, load);
    expect(notice).toBeNull();
    const back = armies[0];
    expect(back.characters[0].missingDatasheet).toBeUndefined();
    expect(back.characters[0].isWarlord).toBe(true);
    expect(back.characters[0].selectedOptions).toEqual(['supa-cybork-body']);
    expect(back.characters[0].totalPoints).toBe(imported.characters[0].totalPoints);
    expect(back.battleline[0].totalPoints).toBe(imported.battleline[0].totalPoints);
    expect(back.battleline[0].composition).toEqual(imported.battleline[0].composition);
  });
});

describe.runIf(HAS_REAL_DATA)(
  'quantity stays a whole number of at least 1 without making real data lossy (task 6.19e)',
  () => {
    it('loads real armies, whose units have quantity 1 or none, with no notice and no backup', async () => {
      const mek = createArmyUnit(await sheetOf('Orks', 'big-mek'), ['supa-cybork-body']);
      const boyz = createArmyUnit(await sheetOf('Orks', 'beast-snagga-boyz'));
      expect([mek.quantity, boyz.quantity]).toEqual([1, 1]);
      const noQuantity: Unit = { ...boyz, id: 'boyz-no-quantity', quantity: undefined };
      const saved = newStorage();
      const armyOf = (units: Unit[]): Army => ({
        id: 'a',
        armyName: 'Real',
        edition: '10th',
        faction: 'Orks',
        detachment: 'War Horde',
        points: 2000,
        characters: [mek],
        battleline: units,
        dedicatedTransports: [],
        otherDatasheets: [],
        alliedUnits: [],
      });
      expect(saveArmiesToStorage(saved, [armyOf([boyz, noQuantity])])).toBeNull();
      const outcome = await loadArmiesFromStorage(saved, load);
      expect(outcome.notice).toBeNull();
      expect(outcome.saveBlocked).toBe(false);
      expect(backupKeys(saved)).toEqual([]);
      expect(outcome.armies[0].battleline.map((u) => u.quantity)).toEqual([1, 1]);
      expect(outcome.armies[0].battleline.map((u) => u.missingDatasheet)).toEqual([
        undefined,
        undefined,
      ]);
    });

    it('treats a stored quantity of 0, a fraction or a negative as lossy: dropped, backed up, noticed', async () => {
      for (const quantity of [0, -1, 2.5]) {
        const storage = newStorage();
        storage.setItem(
          ARMIES_V2_KEY,
          JSON.stringify({
            schemaVersion: 2,
            armies: [
              {
                id: 'a',
                armyName: 'Bad quantity',
                faction: 'Orks',
                detachment: '',
                points: 1000,
                characters: [],
                battleline: [
                  {
                    instanceId: 'u-1',
                    datasheetId: 'beast-snagga-boyz',
                    roster: 'Orks',
                    name: 'Beast Snagga Boyz',
                    quantity,
                  },
                ],
                dedicatedTransports: [],
                otherDatasheets: [],
                alliedUnits: [],
              },
            ],
          })
        );
        const outcome = await loadArmiesFromStorage(storage, load);
        expect(outcome.armies[0].battleline[0].quantity).toBe(1);
        expect(outcome.notice, String(quantity)).not.toBeNull();
        expect(backupKeys(storage)).toHaveLength(1);
      }
    });
  }
);

describe('shouldReloadForStorageEvent', () => {
  it('reloads for armies-v2 and for a cleared storage', () => {
    const storage = newStorage();
    expect(shouldReloadForStorageEvent(storage, ARMIES_V2_KEY)).toBe(true);
    expect(shouldReloadForStorageEvent(storage, null)).toBe(true);
    storage.setItem(ARMIES_V2_KEY, '{}');
    expect(shouldReloadForStorageEvent(storage, ARMIES_V2_KEY)).toBe(true);
    expect(shouldReloadForStorageEvent(storage, null)).toBe(true);
  });

  it('ignores every other key, the old armies one included', () => {
    const storage = newStorage();
    for (const key of ['armies', 'theme', `${ARMIES_BACKUP_PREFIX}-2026`]) {
      expect(shouldReloadForStorageEvent(storage, key), key).toBe(false);
    }
  });

  it('does not reload when storage cannot be read', () => {
    const blocked = newStorage();
    blocked.getItem = () => {
      throw new Error('blocked');
    };
    expect(shouldReloadForStorageEvent(blocked, ARMIES_V2_KEY)).toBe(false);
    expect(shouldReloadForStorageEvent(blocked, null)).toBe(false);
  });
});

describe('an army that is over the points ceiling after repricing (task 6.19d)', () => {
  const grunt = {
    id: 'grunt',
    name: 'grunt',
    category: 'follower' as const,
    stats,
    minQuantity: 5,
    maxQuantity: 10,
    availableOptions: [],
    equippedWargear: [],
  };
  // The datasheet as the data now has it: priced above the whole ceiling.
  const dearSquad: Unit = {
    id: 'dear-squad',
    name: 'Dear Squad',
    faction: 'Orks',
    role: 'TROOPS',
    basePoints: 5000,
    stats,
    options: [],
    weapons: [],
    abilities: [],
    modelGroups: { grunt },
    pointTiers: [{ composition: { grunt: 5 }, points: 5000 }],
  };
  const fixtureLoad = async (roster: string): Promise<Unit[]> => {
    if (roster !== 'Orks') throw new Error(`no roster ${roster}`);
    return [dearSquad];
  };

  it('loads unchanged, is not refused, and saves back to the same stored text', async () => {
    const storage = newStorage();
    const stored = JSON.stringify({
      schemaVersion: 2,
      armies: [
        {
          id: 'a1',
          armyName: 'Repriced',
          faction: 'Orks',
          detachment: 'War Horde',
          points: 2000,
          characters: [],
          battleline: [
            { instanceId: 'u1', datasheetId: 'dear-squad', roster: 'Orks', name: 'Dear Squad' },
          ],
          dedicatedTransports: [],
          otherDatasheets: [],
          alliedUnits: [],
        },
      ],
    });
    storage.setItem(ARMIES_V2_KEY, stored);
    // Settle into the app's own text once (as the first save of an older file would).
    const first = await loadArmiesFromStorage(storage, fixtureLoad);
    expect(saveArmiesToStorage(storage, first.armies)).toBeNull();
    const text = storage.getItem(ARMIES_V2_KEY);
    storage.writes.length = 0;

    const outcome = await loadArmiesFromStorage(storage, fixtureLoad);
    expect(outcome.armies).toHaveLength(1);
    expect(getArmyTotalPoints(outcome.armies[0])).toBe(5000);
    expect(getArmyTotalPoints(outcome.armies[0])).toBeGreaterThan(ARMY_POINTS_CEILING);
    expect(outcome.notice).toBeNull();
    expect(outcome.saveBlocked).toBe(false);
    expect(outcome.armies[0].battleline[0].missingDatasheet).toBeUndefined();
    expect(outcome.armies).toEqual(first.armies);

    // Saving it back changes nothing: same text, no write.
    expect(saveArmiesToStorage(storage, outcome.armies)).toBeNull();
    expect(storage.getItem(ARMIES_V2_KEY)).toBe(text);
    expect(storage.writes).toEqual([]);
  });
});

describe.runIf(HAS_REAL_DATA)('storage usage with armies-v2 (task 6.20)', () => {
  it('is quiet for a normal save, which is a few KB', async () => {
    const storage = newStorage();
    expect(saveArmiesToStorage(storage, await chosenArmies())).toBeNull();
    expect(getStorageUsageNotice(storage)).toBeNull();
  });
});

describe('backups: list, read and delete (task 6.18)', () => {
  const OLD = `${ARMIES_BACKUP_PREFIX}-2026-12-14T09:00:00.000Z`;
  const MID = `${ARMIES_BACKUP_PREFIX}-2026-12-15T09:00:00.000Z`;
  const NEW = `${ARMIES_BACKUP_PREFIX}-2026-12-16T09:00:00.000Z`;

  const withBackups = (): FakeStorage => {
    const storage = newStorage();
    storage.setItem(ARMIES_V2_KEY, '{"schemaVersion":2,"armies":[]}');
    storage.setItem('theme', 'light');
    storage.setItem(MID, '{broken');
    storage.setItem(OLD, 'x'.repeat(2500));
    storage.setItem(NEW, '[]');
    return storage;
  };

  it('lists nothing when there are no backups', () => {
    const storage = newStorage();
    storage.setItem(ARMIES_V2_KEY, '{}');
    expect(listBackups(storage)).toEqual([]);
    expect(listBackups(newStorage())).toEqual([]);
  });

  it('lists every backup newest first, with its time and size, and ignores other keys', () => {
    expect(listBackups(withBackups())).toEqual([
      { key: NEW, savedAt: '2026-12-16T09:00:00.000Z', size: 2 },
      { key: MID, savedAt: '2026-12-15T09:00:00.000Z', size: 7 },
      { key: OLD, savedAt: '2026-12-14T09:00:00.000Z', size: 2500 },
    ]);
  });

  it('lists a collision-suffixed key by its time, and a key with no time last', () => {
    const storage = withBackups();
    storage.setItem(`${NEW}-2`, 'abc');
    storage.setItem(`${ARMIES_BACKUP_PREFIX}-odd`, 'q');
    const keys = listBackups(storage).map((b) => b.key);
    expect(keys.slice(0, 2).sort()).toEqual([NEW, `${NEW}-2`].sort());
    expect(keys[keys.length - 1]).toBe(`${ARMIES_BACKUP_PREFIX}-odd`);
    expect(listBackups(storage).find((b) => b.key.endsWith('-odd'))?.savedAt).toBeNull();
  });

  it('lists the backups the load makes', async () => {
    const storage = newStorage();
    storage.setItem(ARMIES_V2_KEY, '{broken');
    await loadArmiesFromStorage(storage, load);
    const [only] = listBackups(storage);
    expect(listBackups(storage)).toHaveLength(1);
    expect(only.key.startsWith(ARMIES_BACKUP_PREFIX)).toBe(true);
    expect(only.savedAt).not.toBeNull();
    expect(only.size).toBe('{broken'.length);
    expect(readBackup(storage, only.key)).toBe('{broken');
  });

  it('never throws when storage cannot be read', () => {
    const broken = withBackups();
    broken.key = () => {
      throw new Error('blocked');
    };
    expect(listBackups(broken)).toEqual([]);
  });

  it('reads the raw text of a backup, and nothing from any other key', () => {
    const storage = withBackups();
    expect(readBackup(storage, MID)).toBe('{broken');
    expect(readBackup(storage, ARMIES_V2_KEY)).toBeNull();
    expect(readBackup(storage, 'theme')).toBeNull();
    expect(readBackup(storage, `${ARMIES_BACKUP_PREFIX}-missing`)).toBeNull();
  });

  it('deletes only the backup it is given', () => {
    const storage = withBackups();
    expect(deleteBackup(storage, MID)).toBeNull();
    expect(listBackups(storage).map((b) => b.key)).toEqual([NEW, OLD]);
    expect(storage.getItem(ARMIES_V2_KEY)).not.toBeNull();
    expect(storage.getItem('theme')).toBe('light');
    expect(storage.writes.filter((w) => w.op === 'removeItem')).toEqual([
      { op: 'removeItem', key: MID },
    ]);
  });

  it('refuses a key that is not a backup, and removes nothing', () => {
    const storage = withBackups();
    for (const key of [ARMIES_V2_KEY, 'armies', 'theme', '', 'armies-unreadable', 'x' + OLD]) {
      expect(deleteBackup(storage, key), key).toBe('That is not a backup, so it was not deleted.');
    }
    expect(storage.writes.filter((w) => w.op === 'removeItem')).toEqual([]);
    expect(storage.getItem(ARMIES_V2_KEY)).not.toBeNull();
    expect(storage.getItem('theme')).toBe('light');
  });

  it('returns a message, not an exception, when storage refuses the removal', () => {
    const storage = withBackups();
    storage.removeItem = () => {
      throw new Error('blocked');
    };
    expect(deleteBackup(storage, OLD)).toBe(
      'The backup could not be deleted (storage may be blocked).'
    );
    expect(storage.getItem(OLD)).not.toBeNull();
  });

  it('deleting a backup that is already gone is not an error', () => {
    expect(deleteBackup(withBackups(), `${ARMIES_BACKUP_PREFIX}-gone`)).toBeNull();
  });
});

describe.runIf(HAS_REAL_DATA)('units edited by model type (task 8.03)', { timeout: 30_000 }, () => {
  const sheetOf = async (roster: string, id: string): Promise<Unit> =>
    ((await load(roster, '10th')) as Unit[]).find((u) => u.id === id) as Unit;

  const editedUnits = async (): Promise<Unit[]> => {
    let sternguard: Unit = createArmyUnit(
      await sheetOf('Space Marines', 'sternguard-veteran-squad')
    );
    for (let i = 0; i < 5; i += 1) {
      sternguard = applyTypeCountChange(sternguard, 'sternguard-veteran', 1);
    }
    sternguard = applyTypeItemChange(sternguard, 'sternguard-veteran', 'pyrecannon', 'add');
    sternguard = applyTypeItemChange(sternguard, 'sternguard-veteran', 'combi weapon', 'add');
    let sisters: Unit = createArmyUnit(await sheetOf('Adepta Sororitas', 'battle-sisters-squad'));
    sisters = applyTypeItemChange(sisters, 'battle-sister', 'meltagun', 'add');
    sisters = applyTypeItemChange(sisters, 'battle-sister', 'heavy bolter', 'add');
    return [sternguard, sisters];
  };

  const armyOf = (faction: string, unit: Unit): Army => ({
    id: `a-${faction}`,
    armyName: faction,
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

  it('saves a version 6 envelope and loads the same units back, with the same type view', async () => {
    const [sternguard, sisters] = await editedUnits();
    const armies: Army[] = [
      armyOf('Space Marines', sternguard),
      armyOf('Adepta Sororitas', sisters),
    ];
    const storage = newStorage();
    expect(saveArmiesToStorage(storage, armies)).toBeNull();
    const saved = JSON.parse(storage.getItem(ARMIES_V2_KEY) as string);
    expect(saved.schemaVersion).toBe(6);
    // Stored as per-group composition and picks: no type-level field exists.
    expect(Object.keys(saved.armies[0].battleline[0]).sort()).toEqual(
      ['composition', 'datasheetId', 'instanceId', 'name', 'wargear'].sort()
    );
    const outcome = await loadArmiesFromStorage(storage, load);
    expect(outcome.notice).toBeNull();
    const back = [outcome.armies[0].battleline[0], outcome.armies[1].battleline[0]];
    [sternguard, sisters].forEach((edited, i) => {
      expect(back[i].composition).toEqual(edited.composition);
      expect(back[i].wargear).toEqual(edited.wargear);
      expect(back[i].totalPoints).toBe(edited.totalPoints);
      expect(getUnitTypeView(back[i])).toEqual(getUnitTypeView(edited));
    });
    // Saving what was loaded writes the same text.
    expect(serializeStoredArmies(outcome.armies)).toBe(storage.getItem(ARMIES_V2_KEY));
  });
});

describe('army note in storage (task 9.01)', () => {
  const makeArmy = (id: string, note?: string): Army => ({
    id,
    armyName: `Army ${id}`,
    edition: '10th',
    faction: 'Orks',
    detachment: 'War Horde',
    points: 2000,
    ...(note === undefined ? {} : { note }),
    characters: [],
    battleline: [],
    dedicatedTransports: [],
    otherDatasheets: [],
    alliedUnits: [],
  });

  it('saves and loads trimmed note, and omits blank or absent note', async () => {
    const storage = newStorage();
    const withNote = makeArmy('a1', '  Jane @ Worlds  ');
    const blankNote = makeArmy('a2', '   ');
    expect(saveArmiesToStorage(storage, [withNote, blankNote])).toBeNull();

    const saved = JSON.parse(storage.getItem(ARMIES_V2_KEY) as string);
    expect(saved.armies[0].note).toBe('Jane @ Worlds');
    expect('note' in saved.armies[1]).toBe(false);

    const outcome = await loadArmiesFromStorage(storage, load);
    expect(outcome.notice).toBeNull();
    expect(outcome.armies[0].note).toBe('Jane @ Worlds');
    expect('note' in outcome.armies[1]).toBe(false);
  });

  it('drops an invalid stored note, with a backup', async () => {
    const storage = storedAs([army({ id: 'a2', note: 123 })]);
    const outcome = await loadArmiesFromStorage(storage, load);
    expect(outcome.notice).not.toBeNull();
    expect('note' in outcome.armies[0]).toBe(false);
    expect(backupKeys(storage)).toHaveLength(1);
  });
});

describe('the trimmed stored format (schema version 5, task 15.10)', () => {
  /** A version 4 store as the app before task 15.10 wrote it: long ids, every roster, `[]`. */
  const V4_TEXT: string = JSON.stringify({
    schemaVersion: 4,
    armies: [
      {
        id: 'ba',
        armyName: 'Sons',
        faction: 'Space Marines',
        detachment: 'Gladius Task Force',
        points: 2000,
        characters: [],
        battleline: [
          {
            instanceId: 'intercessor-squad-1766350000000-1',
            datasheetId: 'intercessor-squad',
            roster: 'Blood Angels',
            name: 'Intercessor Squad',
            composition: {
              'intercessor-sergeant': 1,
              intercessor: 4,
              'intercessor-w-grenade-launcher': 0,
            },
            selectedOptions: [],
          },
        ],
        dedicatedTransports: [],
        otherDatasheets: [],
        alliedUnits: [
          {
            instanceId: 'beast-snagga-boyz-1766350000001-2',
            datasheetId: 'beast-snagga-boyz',
            roster: 'Orks',
            name: 'Beast Snagga Boyz',
            composition: {
              'beast-snagga-boy-w-thump-gun': 0,
              'beast-snagga-boy': 9,
              'beast-snagga-nob': 1,
            },
            selectedOptions: [],
            isWarlord: true,
          },
        ],
        subFaction: 'Blood Angels',
      },
    ],
  });

  const v4Store = (): FakeStorage => {
    const storage = newStorage();
    storage.setItem(ARMIES_V2_KEY, V4_TEXT);
    return storage;
  };

  it.runIf(HAS_REAL_DATA)(
    'loads version 4 silently and saves it as version 6 with nothing lost',
    async () => {
      const storage = v4Store();
      const outcome = await loadArmiesFromStorage(storage, load);
      expect(outcome.notice).toBeNull();
      expect(outcome.saveBlocked).toBe(false);
      expect(backupKeys(storage)).toEqual([]);
      expect(saveArmiesToStorage(storage, outcome.armies)).toBeNull();

      // Exactly what may differ: the version, the added edition (10th), a roster equal to the
      // army's and empty options.
      const expected = JSON.parse(V4_TEXT);
      expected.schemaVersion = 6;
      const { id, armyName, ...rest } = expected.armies[0];
      const army = { id, armyName, edition: '10th', ...rest };
      expected.armies = [army];
      delete army.battleline[0].roster;
      delete army.battleline[0].selectedOptions;
      delete army.alliedUnits[0].selectedOptions;
      expect(storage.getItem(ARMIES_V2_KEY)).toBe(JSON.stringify(expected));
    }
  );

  it.runIf(HAS_REAL_DATA)(
    'keeps the same text, with no write, through save, load and save',
    async () => {
      const storage = v4Store();
      const first = (await loadArmiesFromStorage(storage, load)).armies;
      saveArmiesToStorage(storage, first);
      const text = storage.getItem(ARMIES_V2_KEY) as string;
      storage.setItemCalls.length = 0;
      const again = (await loadArmiesFromStorage(storage, load)).armies;
      expect(serializeStoredArmies(again)).toBe(text);
      expect(saveArmiesToStorage(storage, again)).toBeNull();
      expect(storage.setItemCalls).toEqual([]);
      // Another tab's view of it: the same army, so an open view stays open.
      expect(decideArmyView('ba', first, again, true)).toBe('keep');
    }
  );

  it.runIf(HAS_REAL_DATA)(
    'keeps every unit its own datasheet when the army is edited after they were added',
    async () => {
      const [loaded] = (await loadArmiesFromStorage(v4Store(), load)).armies;
      const edits: Partial<Army>[] = [
        { subFaction: 'Ultramarines' },
        { subFaction: undefined },
        { faction: 'Orks', subFaction: undefined },
      ];
      for (const edit of edits) {
        const storage = newStorage();
        saveArmiesToStorage(storage, [{ ...loaded, ...edit }]);
        const outcome = await loadArmiesFromStorage(storage, load);
        expect(outcome.notice, JSON.stringify(edit)).toBeNull();
        const [back] = outcome.armies;
        const units = [...back.battleline, ...back.alliedUnits];
        expect(
          units.map((u) => [u.datasheetId, u.roster, u.missingDatasheet]),
          JSON.stringify(edit)
        ).toEqual([
          ['intercessor-squad', 'Blood Angels', undefined],
          ['beast-snagga-boyz', 'Orks', undefined],
        ]);
      }
    }
  );

  it.runIf(HAS_REAL_DATA)('backs up and drops a unit whose roster is not a string', async () => {
    const storage = storedAs([
      army({ id: 'a', battleline: [stored('u1', { roster: 7 }), stored('u2')] }),
    ]);
    const outcome = await loadArmiesFromStorage(storage, load);
    expect(outcome.armies[0].battleline.map((u) => u.id)).toEqual(['u2']);
    expect(outcome.notice).toContain('set aside');
    expect(backupKeys(storage)).toHaveLength(1);
  });

  it('treats __proto__ as a roster or an id as plain text, and keeps the record', async () => {
    const storage = storedAs([
      army({ id: 'a', battleline: [stored('__proto__', { roster: '__proto__' })] }),
    ]);
    const outcome = await loadArmiesFromStorage(storage, load);
    const [unit] = outcome.armies[0].battleline;
    expect(unit).toMatchObject({ id: '__proto__', roster: '__proto__', missingDatasheet: true });
    expect(Object.getPrototypeOf(unit)).toBe(Object.prototype);
    saveArmiesToStorage(storage, outcome.armies);
    expect(v2Armies(storage)[0].battleline[0]).toEqual(
      stored('__proto__', { roster: '__proto__' })
    );
  });
});

describe('the stored army edition (schema version 6, task 11.02)', () => {
  const textOf = (armies: unknown[], schemaVersion = 6): string =>
    JSON.stringify({ schemaVersion, armies });

  const record = (extra: Record<string, unknown> = {}): Record<string, unknown> =>
    army({
      id: 'e1',
      faction: 'Space Marines',
      battleline: [
        { instanceId: 'u1', datasheetId: 'intercessor-squad', name: 'Name of intercessor-squad' },
      ],
      ...extra,
    });

  const holding = (text: string): FakeStorage => {
    const storage = newStorage();
    storage.setItem(ARMIES_V2_KEY, text);
    storage.writes.length = 0;
    return storage;
  };

  const backups = (storage: FakeStorage): string[] =>
    listBackups(storage).map((backup) => readBackup(storage, backup.key) ?? '');

  const savedArmy = (storage: FakeStorage): Record<string, unknown> =>
    JSON.parse(storage.getItem(ARMIES_V2_KEY) as string).armies[0];

  it.each([1, 2, 3, 4, 5])(
    'upgrades version %i silently as 10th, with no backup, and then stores 6',
    async (version) => {
      const storage = holding(textOf([record()], version));
      const outcome = await loadArmiesFromStorage(storage, fakeEditionLoader().loadRoster);
      expect(outcome).toMatchObject({ notice: null, saveBlocked: false, readOnly: false });
      expect(storage.writes).toEqual([]);
      expect(outcome.armies[0].edition).toBe('10th');
      expect(outcome.armies[0].battleline[0].totalPoints).toBe(80);
      expect(saveArmiesToStorage(storage, outcome.armies)).toBeNull();
      expect(JSON.parse(storage.getItem(ARMIES_V2_KEY) as string).schemaVersion).toBe(6);
      expect(savedArmy(storage).edition).toBe('10th');
      expect(backups(storage)).toEqual([]);
    }
  );

  it.each<unknown>(['9th', 12, null, '10TH'])(
    'backs up the original text before edition %j can be saved over',
    async (edition) => {
      const text = textOf([record({ edition })]);
      const storage = holding(text);
      const outcome = await loadArmiesFromStorage(storage, fakeEditionLoader().loadRoster);
      expect(backups(storage)).toEqual([text]);
      // The backup is the only write so far: the armies are untouched until the next save.
      expect(storage.getItem(ARMIES_V2_KEY)).toBe(text);
      expect(outcome.saveBlocked).toBe(false);
      expect(outcome.notice).toContain('set aside');
      expect(outcome.armies[0].edition).toBe('10th');
    }
  );

  it('is read-only and writes nothing when a corrupt edition cannot be backed up', async () => {
    const text = textOf([record({ edition: '9th' })]);
    const storage = holding(text);
    storage.failSet = () => true;
    const outcome = await loadArmiesFromStorage(storage, fakeEditionLoader().loadRoster);
    expect(outcome).toMatchObject({ saveBlocked: true, readOnly: true });
    expect(outcome.armies).toHaveLength(1);
    expect(storage.getItem(ARMIES_V2_KEY)).toBe(text);
    expect(storage.length).toBe(1);
  });

  it('loads a stored 11th army as 11th, not gated, and saves it back unchanged', async () => {
    const text = textOf([record({ edition: '11th', subFaction: 'Blood Angels' })]);
    const storage = holding(text);
    // The default loader and the real 11th definition: no data, so every roster is refused.
    const outcome = await loadArmiesFromStorage(storage);
    expect(outcome.armies[0]).toMatchObject({ edition: '11th', subFaction: 'Blood Angels' });
    expect(outcome.armies[0].battleline[0].missingDatasheet).toBe(true);
    expect(outcome.notice).toBe(
      'The Blood Angels (11th Edition) faction data could not be loaded, so those units show as unavailable and are not counted in points. Your choices for them are kept; reload the page to try again.'
    );
    expect(backups(storage)).toEqual([]);
    saveArmiesToStorage(storage, outcome.armies);
    expect(savedArmy(storage)).toEqual(JSON.parse(text).armies[0]);
  });

  it('names each edition’s failed roster in the notice', async () => {
    const restore = fakeEleventhEdition();
    try {
      const storage = holding(textOf([record(), record({ id: 'e2', edition: '11th' })]));
      const outcome = await loadArmiesFromStorage(
        storage,
        fakeEditionLoader(() => true).loadRoster
      );
      expect(outcome.notice).toContain(
        'The Space Marines and Space Marines (11th Edition) faction data could not be loaded'
      );
    } finally {
      restore();
    }
  });
});
