import { afterEach, beforeEach, describe, it, expect, vi } from 'vitest';
import type { Army, Unit } from '../types/army';
import { ARMIES_V2_KEY } from '../types/storedArmy';
import type { StoredArmiesEnvelope } from '../types/storedArmy';
import {
  ARMIES_BACKUP_PREFIX,
  ARMIES_KEY,
  NEWER_VERSION_NOTICE,
  blockedOutcome,
  deleteBackup,
  deleteLegacyArmies,
  finishRefusedMigration,
  hasRetainedLegacyCopy,
  listBackups,
  loadArmiesFromStorage,
  parseStoredArmies,
  readBackup,
  saveArmiesToStorage,
  retainedLegacyCopySize,
  serializeStoredArmies,
  shouldReloadForStorageEvent,
  shouldReloadOnStorageEvent,
} from './storedArmies';
import type { LoadOutcome } from './storedArmies';
import { FakeStorage } from './fakeStorage';
import { getStorageUsageNotice } from './storageUsage';
import { STORAGE_UNAVAILABLE_NOTICE } from './browserStorage';
import { serializeArmy } from './armyIO';
import { importArmy } from './armyImport';
import { createArmyUnit } from './unitUtils';
import { applyTypeCountChange, applyTypeItemChange, getUnitTypeView } from './unitTypeWargear';
import { ARMY_POINTS_CEILING, getArmyTotalPoints } from './armyLimits';
import { createRealDataLoader, HAS_REAL_DATA } from './testRealData';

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

const unit = (id: string, extra: Partial<Unit> = {}): Unit => ({
  id,
  name: `Unit ${id}`,
  faction: 'Orks',
  role: 'TROOPS',
  basePoints: 60,
  stats,
  options: [],
  weapons: [],
  abilities: [],
  totalPoints: 60,
  ...extra,
});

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

describe('parseStoredArmies', () => {
  it('treats null and empty input as an empty, readable list', () => {
    for (const raw of [null, '']) {
      expect(parseStoredArmies(raw)).toEqual({
        armies: [],
        unreadable: false,
        lossy: 0,
        warnings: [],
      });
    }
  });

  it('flags invalid JSON as unreadable without throwing', () => {
    const result = parseStoredArmies('{not json');
    expect(result.unreadable).toBe(true);
    expect(result.armies).toEqual([]);
  });

  it('flags a non-array value as unreadable', () => {
    for (const raw of ['{}', '42', '"text"', 'null', 'true']) {
      const result = parseStoredArmies(raw);
      expect(result.unreadable).toBe(true);
      expect(result.armies).toEqual([]);
    }
  });

  it('round-trips a valid list', () => {
    const stored = [
      army({ armyName: 'A', battleline: [unit('u1')] }),
      army({ armyName: 'B', faction: 'Necrons', detachment: '' }),
    ];
    const result = parseStoredArmies(JSON.stringify(stored));
    expect(result.unreadable).toBe(false);
    expect(result.lossy).toBe(0);
    expect(result.armies).toHaveLength(2);
    expect(result.armies.map((a) => a.armyName)).toEqual(['A', 'B']);
    expect(result.armies[0].battleline.map((u) => u.id)).toEqual(['u1']);
    expect(result.armies[1].faction).toBe('Necrons');
  });

  it('drops malformed armies and counts them as lossy', () => {
    const stored = [army({ armyName: 'Keep' }), null, 'text', { armyName: 5, faction: 'Orks' }, {}];
    const result = parseStoredArmies(JSON.stringify(stored));
    expect(result.unreadable).toBe(false);
    expect(result.armies.map((a) => a.armyName)).toEqual(['Keep']);
    expect(result.lossy).toBe(4);
  });

  it('drops malformed units and counts them as lossy', () => {
    const stored = [army({ battleline: [unit('ok'), { id: 1, name: 'x' }, 'junk', null] })];
    const result = parseStoredArmies(JSON.stringify(stored));
    expect(result.armies[0].battleline.map((u) => u.id)).toEqual(['ok']);
    expect(result.lossy).toBe(3);
  });

  it('replaces a unit category that is not a list with [] and counts it', () => {
    const result = parseStoredArmies(JSON.stringify([army({ characters: 'nope' })]));
    expect(result.armies[0].characters).toEqual([]);
    expect(result.lossy).toBe(1);
  });

  it('defaults invalid points to 0 and counts it as lossy', () => {
    const result = parseStoredArmies(JSON.stringify([army({ points: 'lots' })]));
    expect(result.armies[0].points).toBe(0);
    expect(result.lossy).toBe(1);
  });

  it('treats a raw 1e999 points value as non-finite, not as null', () => {
    // Written as raw text: a JS literal 1e999 would be stored as null by JSON.stringify.
    const raw =
      '[{"armyName":"A","faction":"Orks","detachment":"","points":1e999,' +
      '"characters":[],"battleline":[],"dedicatedTransports":[],"otherDatasheets":[],"alliedUnits":[]}]';
    const result = parseStoredArmies(raw);
    expect(result.armies[0].points).toBe(0);
    expect(result.lossy).toBe(1);
  });

  it('leaves every returned army with finite points >= 0 and the required shape', () => {
    // JSON.stringify turns NaN, Infinity and undefined into null, so `null` covers them.
    // The raw 1e999 case is in its own test above.
    const badPoints: unknown[] = [-100, 'abc', null, 'NaN', {}, [], true];
    const stored = badPoints.map((points, i) => army({ armyName: `A${i}`, points }));
    const result = parseStoredArmies(JSON.stringify(stored));
    expect(result.armies).toHaveLength(badPoints.length);
    for (const a of result.armies) {
      expect(typeof a.points).toBe('number');
      expect(Number.isFinite(a.points)).toBe(true);
      expect(a.points).toBeGreaterThanOrEqual(0);
      expect(typeof a.armyName).toBe('string');
      expect(typeof a.faction).toBe('string');
      for (const key of [
        'characters',
        'battleline',
        'dedicatedTransports',
        'otherDatasheets',
        'alliedUnits',
      ] as const) {
        expect(Array.isArray(a[key])).toBe(true);
      }
    }
  });

  it('keeps a valid points value, including 0', () => {
    const result = parseStoredArmies(JSON.stringify([army({ points: 0 }), army({ points: 1500 })]));
    expect(result.armies.map((a) => a.points)).toEqual([0, 1500]);
    expect(result.lossy).toBe(0);
  });

  it('re-ids duplicate unit ids without counting it as lossy', () => {
    const stored = [army({ battleline: [unit('dup'), unit('dup')], characters: [unit('dup')] })];
    const result = parseStoredArmies(JSON.stringify(stored));
    const ids = [...result.armies[0].characters, ...result.armies[0].battleline].map((u) => u.id);
    expect(ids).toHaveLength(3);
    expect(new Set(ids).size).toBe(3);
    // Units are checked in category order (characters first), so the first unit keeps its id.
    expect(result.armies[0].characters[0].id).toBe('dup');
    expect(result.armies[0].battleline[0].id).not.toBe('dup');
    expect(result.lossy).toBe(0);
  });

  it('migrates a legacy chapter faction to Space Marines plus sub-faction, lossless', () => {
    const result = parseStoredArmies(JSON.stringify([army({ faction: 'Blood Angels' })]));
    expect(result.armies[0].faction).toBe('Space Marines');
    expect(result.armies[0].subFaction).toBe('Blood Angels');
    expect(result.lossy).toBe(0);
  });

  it('drops an unknown sub-faction and counts it as lossy', () => {
    const result = parseStoredArmies(
      JSON.stringify([army({ faction: 'Space Marines', subFaction: 'Not A Chapter' })])
    );
    expect(result.armies[0].subFaction).toBeUndefined();
    expect(result.lossy).toBe(1);
  });
});

describe.runIf(HAS_REAL_DATA)('army ids (task 6.19b)', () => {
  const idsOf = (stored: unknown[]): string[] =>
    parseStoredArmies(JSON.stringify(stored)).armies.map((a) => a.id);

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
    const raw = JSON.stringify([army({}), army({ id: 'a' }), army({ id: 'a' }), army({ id: '' })]);
    const first = parseStoredArmies(raw).armies.map((a) => a.id);
    const second = parseStoredArmies(raw).armies.map((a) => a.id);
    expect(first).toEqual(second);
    expect(new Set(first).size).toBe(first.length);
  });

  it('keeps unknown army fields next to the id', () => {
    const [loaded] = parseStoredArmies(JSON.stringify([army({ notes: 'keep me' })])).armies;
    expect(loaded.id).toBe('legacy-0');
    expect((loaded as unknown as Record<string, unknown>).notes).toBe('keep me');
  });

  it('migrates repaired ids silently: not lossy, no backup, no notice', async () => {
    const storage = newStorage();
    storage.setItem(ARMIES_KEY, JSON.stringify([army({}), army({ id: 'a' }), army({ id: 'a' })]));
    expect(parseStoredArmies(storage.getItem(ARMIES_KEY)).lossy).toBe(0);
    const outcome = await loadArmiesFromStorage(storage, load);
    expect(outcome.notice).toBeNull();
    expect(outcome.saveBlocked).toBe(false);
    expect(outcome.armies.map((a) => a.id)).toEqual(['legacy-0', 'a', 'legacy-2']);
    expect(backupKeys(storage)).toEqual([]);
  });

  it('keeps the migrated ids through a save and a load of armies-v2', async () => {
    const storage = newStorage();
    storage.setItem(ARMIES_KEY, JSON.stringify([army({}), army({ id: 'keep-me' })]));
    const loaded = (await loadArmiesFromStorage(storage, load)).armies;
    expect(saveArmiesToStorage(storage, loaded)).toBeNull();
    const stored = JSON.parse(storage.getItem(ARMIES_V2_KEY) as string) as StoredArmiesEnvelope;
    expect(stored.armies.map((a) => a.id)).toEqual(['legacy-0', 'keep-me']);
    const again = (await loadArmiesFromStorage(storage, load)).armies;
    expect(again.map((a) => a.id)).toEqual(['legacy-0', 'keep-me']);
    // Saving what was loaded writes nothing more: storage already holds these ids.
    storage.setItemCalls.length = 0;
    saveArmiesToStorage(storage, again);
    expect(storage.setItemCalls).toEqual([]);
  });
});

// ---------------------------------------------------------------------------
// Task 6.19d: armies-v2, migration, save
// ---------------------------------------------------------------------------

/** Keys of the unreadable-data backups in a storage. */
const backupKeys = (storage: FakeStorage): string[] =>
  Array.from({ length: storage.length }, (_, i) => storage.key(i)).filter(
    (k): k is string => k !== null && k.startsWith(ARMIES_BACKUP_PREFIX)
  );

/** A real catalogue datasheet. */
const sheetOf = async (roster: string, id: string): Promise<Unit> => {
  const found = (await load(roster)).find((u) => u.id === id);
  if (found === undefined) throw new Error(`no datasheet ${id} in ${roster}`);
  return found;
};

/**
 * A saved unit as an old build stored it: a full copy of a real datasheet, created as the UI
 * creates it, without the `datasheetId` and `roster` fields that 6.19a added.
 */
const savedUnit = async (
  roster: string,
  id: string,
  options: string[] = [],
  tweak: (sheet: Unit) => Unit = (sheet) => sheet
): Promise<Unit> => {
  const unit: Unit = createArmyUnit(tweak(await sheetOf(roster, id)), options);
  delete unit.datasheetId;
  delete unit.roster;
  return unit;
};

/** The legacy `armies` text for the given armies. */
const legacyText = (armies: Record<string, unknown>[]): string => JSON.stringify(armies);

/** A legacy army of real Ork units that all carry over (nothing is lost on migration). */
const cleanLegacy = async (): Promise<Record<string, unknown>[]> => [
  army({
    armyName: 'Waaagh',
    characters: [
      { ...(await savedUnit('Orks', 'big-mek', ['supa-cybork-body'])), isWarlord: true },
    ],
    battleline: [await savedUnit('Orks', 'beast-snagga-boyz')],
  }),
  army({ armyName: 'Second', battleline: [await savedUnit('Orks', 'beast-snagga-boyz')] }),
];

const v2Armies = (storage: FakeStorage): StoredArmiesEnvelope['armies'] =>
  (JSON.parse(storage.getItem(ARMIES_V2_KEY) as string) as StoredArmiesEnvelope).armies;

describe.runIf(HAS_REAL_DATA)('loadArmiesFromStorage: order of the keys', () => {
  it('returns an empty list, and writes nothing, when neither key exists', async () => {
    const storage = newStorage();
    const outcome = await loadArmiesFromStorage(storage, load);
    expect(outcome).toEqual({
      armies: [],
      notice: null,
      saveBlocked: false,
      readOnly: false,
      oldCopyKept: false,
      saveError: null,
      pendingOldCopyRemoval: null,
    });
    expect(storage.writes).toEqual([]);
  });

  it('reads armies-v2 and ignores armies completely when both exist', async () => {
    const storage = newStorage();
    const v2 = serializeStoredArmies(
      (await loadArmiesFromStorage(seeded(await cleanLegacy()), load)).armies.slice(0, 1)
    );
    storage.setItem(ARMIES_V2_KEY, v2);
    // `armies` is garbage: it must not be parsed, backed up or touched.
    storage.setItem(ARMIES_KEY, '{not even json');
    storage.writes.length = 0;
    const outcome = await loadArmiesFromStorage(storage, load);
    expect(outcome.armies.map((a) => a.armyName)).toEqual(['Waaagh']);
    expect(outcome.notice).toBeNull();
    expect(storage.writes).toEqual([]);
    expect(storage.getItem(ARMIES_KEY)).toBe('{not even json');
  });

  it('migrates armies when there is no armies-v2', async () => {
    const storage = seeded(await cleanLegacy());
    const outcome = await loadArmiesFromStorage(storage, load);
    expect(outcome.armies.map((a) => a.armyName)).toEqual(['Waaagh', 'Second']);
    expect(storage.getItem(ARMIES_V2_KEY)).not.toBeNull();
  });
});

/** A storage holding legacy armies (a pre-6.19d browser). */
function seeded(armies: Record<string, unknown>[]): FakeStorage {
  const storage = newStorage();
  storage.setItem(ARMIES_KEY, legacyText(armies));
  storage.writes.length = 0;
  storage.setItemCalls.length = 0;
  return storage;
}

describe.runIf(HAS_REAL_DATA)('migration: every choice carried over (lossless)', () => {
  it('writes armies-v2, reads it back, then removes armies, silently', async () => {
    const storage = seeded(await cleanLegacy());
    const outcome = await loadArmiesFromStorage(storage, load);

    expect(outcome.notice).toBeNull();
    expect(outcome.oldCopyKept).toBe(false);
    expect(outcome.saveError).toBeNull();
    expect(outcome.saveBlocked).toBe(false);
    expect(backupKeys(storage)).toEqual([]);

    // armies-v2 holds exactly what a save of the loaded armies writes.
    expect(storage.getItem(ARMIES_V2_KEY)).toBe(serializeStoredArmies(outcome.armies));
    expect(storage.getItem(ARMIES_KEY)).toBeNull();
    // The old key goes only after the new one was written.
    expect(storage.writes).toEqual([
      { op: 'setItem', key: ARMIES_V2_KEY },
      { op: 'removeItem', key: ARMIES_KEY },
    ]);
  });

  it('rebuilds full units from current data, with a price, and stores references only', async () => {
    const storage = seeded(await cleanLegacy());
    const { armies } = await loadArmiesFromStorage(storage, load);
    const mek = armies[0].characters[0];
    expect(mek.name).toBe('Big Mek');
    expect(mek.missingDatasheet).toBeUndefined();
    expect(mek.datasheetId).toBe('big-mek');
    expect(mek.roster).toBe('Orks');
    expect(mek.isWarlord).toBe(true);
    expect(mek.selectedOptions).toEqual(['supa-cybork-body']);
    expect(mek.totalPoints).toBeGreaterThan(0);
    expect(mek.weapons.length).toBeGreaterThan(0);

    const text = storage.getItem(ARMIES_V2_KEY) as string;
    expect(text).not.toContain('weapons');
    expect(text).not.toContain('totalPoints');
    expect(text.length).toBeLessThan(5_000);
    expect(JSON.parse(text).schemaVersion).toBe(4);
    expect(text).not.toContain('\n');
  });

  it('uses the same ids in every tab, so two tabs migrating at once agree', async () => {
    const legacy = await cleanLegacy();
    const storage = seeded(legacy);
    const [a, b] = await Promise.all([
      loadArmiesFromStorage(storage, load),
      loadArmiesFromStorage(storage, load),
    ]);
    expect(a.armies.map((x) => x.id)).toEqual(['legacy-0', 'legacy-1']);
    expect(b.armies.map((x) => x.id)).toEqual(['legacy-0', 'legacy-1']);
    expect(storage.getItem(ARMIES_V2_KEY)).toBe(serializeStoredArmies(a.armies));
    expect(storage.getItem(ARMIES_KEY)).toBeNull();
    // A third tab starting now reads v2 and gets the same armies.
    const c = await loadArmiesFromStorage(storage, load);
    expect(serializeStoredArmies(c.armies)).toBe(serializeStoredArmies(a.armies));
  });

  it('does not write over armies-v2 that another tab wrote while it was loading rosters', async () => {
    const legacy = await cleanLegacy();
    const storage = seeded(legacy);
    // Tab A migrates and then the user edits there: v2 holds a newer list than armies ever did.
    const tabA = newStorageCopy(storage);
    const migrated = (await loadArmiesFromStorage(tabA, load)).armies;
    const edited = [{ ...migrated[0], armyName: 'Edited in tab A' }];
    // Tab B (this storage) is slow: the other tab's work lands while B waits for its rosters.
    let otherTabHasWritten = false;
    const slowLoad = async (roster: string): Promise<Unit[]> => {
      const units = await load(roster);
      if (!otherTabHasWritten) {
        otherTabHasWritten = true;
        storage.setItem(ARMIES_V2_KEY, serializeStoredArmies(edited));
        storage.removeItem(ARMIES_KEY);
      }
      return units;
    };
    storage.writes.length = 0;
    const b = await loadArmiesFromStorage(storage, slowLoad);
    expect(b.armies.map((x) => x.armyName)).toEqual(['Edited in tab A']);
    // The only writes are the other tab's own: B re-read what it left and wrote nothing.
    expect(storage.writes).toEqual([
      { op: 'setItem', key: ARMIES_V2_KEY },
      { op: 'removeItem', key: ARMIES_KEY },
    ]);
    expect(v2Armies(storage).map((x) => x.armyName)).toEqual(['Edited in tab A']);
  });
});

/** A copy of a storage's contents, for a second tab acting on the same data. */
function newStorageCopy(from: FakeStorage): FakeStorage {
  const copy = newStorage();
  for (let i = 0; i < from.length; i++) {
    const key = from.key(i) as string;
    copy.setItem(key, from.getItem(key) as string);
  }
  copy.writes.length = 0;
  return copy;
}

describe.runIf(HAS_REAL_DATA)('migration: some choice did not carry over (lossy)', () => {
  /** Asserts the shared guarantees of every lossy migration and returns the outcome. */
  const migrateLossy = async (
    armies: Record<string, unknown>[]
  ): Promise<{ storage: FakeStorage; outcome: LoadOutcome; before: string }> => {
    const storage = seeded(armies);
    const before = storage.getItem(ARMIES_KEY) as string;
    const outcome = await loadArmiesFromStorage(storage, load);
    expect(storage.getItem(ARMIES_KEY)).toBe(before); // untouched: it is the backup
    expect(storage.getItem(ARMIES_V2_KEY)).toBe(serializeStoredArmies(outcome.armies));
    expect(outcome.oldCopyKept).toBe(true);
    expect(outcome.saveBlocked).toBe(false);
    expect(outcome.saveError).toBeNull();
    expect(outcome.notice).not.toBeNull();
    expect(outcome.notice).toContain('old copy was kept');
    expect(storage.writes.some((w) => w.op === 'removeItem')).toBe(false);
    return { storage, outcome, before };
  };

  it('keeps armies and says so when a datasheet is gone', async () => {
    const ghost = unit('ghost-squad', { name: 'Ghost Squad', faction: 'Orks' });
    const { outcome } = await migrateLossy([
      army({
        armyName: 'Ghosts',
        battleline: [ghost, await savedUnit('Orks', 'beast-snagga-boyz')],
      }),
    ]);
    expect(outcome.notice).toContain('1 saved choice did not carry over');
    expect(outcome.notice).toContain('Ghost Squad in "Ghosts"');
    expect(outcome.notice).toContain('its datasheet was not found');
    // The stub is kept in the list, with its choices.
    expect(outcome.armies[0].battleline[0].missingDatasheet).toBe(true);
    expect(outcome.armies[0].battleline).toHaveLength(2);
  });

  it('keeps armies and says so when a model count was changed', async () => {
    // The saved copy allowed 30 Boyz; current data allows 19.
    const wide = (sheet: Unit): Unit => ({
      ...sheet,
      modelGroups: {
        ...sheet.modelGroups,
        'beast-snagga-boy': {
          ...(sheet.modelGroups as NonNullable<Unit['modelGroups']>)['beast-snagga-boy'],
          maxQuantity: 40,
        },
      },
      pointTiers: [
        ...(sheet.pointTiers ?? []),
        {
          composition: {
            'beast-snagga-boy-w-thump-gun': 0,
            'beast-snagga-boy': 39,
            'beast-snagga-nob': 1,
          },
          points: 400,
        },
      ],
    });
    const big: Unit = await savedUnit('Orks', 'beast-snagga-boyz', [], wide);
    big.composition = { 'beast-snagga-boy': 30, 'beast-snagga-nob': 1 };
    const { outcome } = await migrateLossy([army({ battleline: [big] })]);
    expect(outcome.notice).toContain('Beast Snagga Boyz');
    expect(outcome.notice).toContain('model counts changed');
    expect(outcome.notice).toContain('31 to 20 models');
  });

  it('keeps armies and says so when a selected option no longer exists', async () => {
    const withOld = async (): Promise<Unit> => {
      const unit = await savedUnit('Orks', 'big-mek', ['supa-cybork-body'], (sheet) => ({
        ...sheet,
        options: [...sheet.options, { id: 'old-gone-option', name: 'Old Gone Option', points: 5 }],
      }));
      return { ...unit, selectedOptions: ['supa-cybork-body', 'old-gone-option'] };
    };
    const { outcome } = await migrateLossy([army({ characters: [await withOld()] })]);
    expect(outcome.notice).toContain('Big Mek');
    expect(outcome.notice).toContain('no longer available: Old Gone Option');
    expect(outcome.armies[0].characters[0].selectedOptions).toEqual(['supa-cybork-body']);
  });

  it('keeps armies, makes a backup and says so when the old data was itself partly unreadable', async () => {
    const { storage, outcome, before } = await migrateLossy([
      army({ battleline: [await savedUnit('Orks', 'beast-snagga-boyz'), 'a malformed unit'] }),
    ]);
    expect(outcome.notice).toContain('could not be read and were set aside');
    expect(outcome.armies[0].battleline).toHaveLength(1);
    const [key] = backupKeys(storage);
    expect(storage.getItem(key)).toBe(before);
  });

  it('lists the first losses and counts the rest when there are many', async () => {
    const ghosts = ['A', 'B', 'C', 'D', 'E'].map((n) =>
      unit(`ghost-${n}`, { name: `Ghost ${n}`, faction: 'Orks' })
    );
    const { outcome } = await migrateLossy([army({ battleline: ghosts })]);
    expect(outcome.notice).toContain('5 saved choices did not carry over');
    expect(outcome.notice).toContain('Ghost A');
    expect(outcome.notice).toContain('Ghost C');
    expect(outcome.notice).not.toContain('Ghost D');
    expect(outcome.notice).toContain('and 2 more');
  });

  it('"Delete old copy" removes armies and never armies-v2', async () => {
    const { storage, outcome } = await migrateLossy([
      army({ battleline: [unit('ghost-squad', { name: 'Ghost Squad', faction: 'Orks' })] }),
    ]);
    const v2 = storage.getItem(ARMIES_V2_KEY);
    expect(deleteLegacyArmies(storage)).toBeNull();
    expect(storage.getItem(ARMIES_KEY)).toBeNull();
    expect(storage.getItem(ARMIES_V2_KEY)).toBe(v2);
    // Later loads read v2 alone, with the stub and no notice.
    const again = await loadArmiesFromStorage(storage, load);
    expect(again.notice).toBeNull();
    expect(again.armies[0].battleline[0].missingDatasheet).toBe(true);
    expect(again.armies[0].battleline[0].name).toBe(outcome.armies[0].battleline[0].name);
  });

  it('a stub saves back to exactly the record it was migrated from', async () => {
    const { storage, outcome } = await migrateLossy([
      army({ battleline: [unit('ghost-squad', { name: 'Ghost Squad', faction: 'Orks' })] }),
    ]);
    const stored = storage.getItem(ARMIES_V2_KEY);
    storage.setItemCalls.length = 0;
    expect(saveArmiesToStorage(storage, outcome.armies)).toBeNull();
    expect(storage.setItemCalls).toEqual([]);
    expect(storage.getItem(ARMIES_V2_KEY)).toBe(stored);
  });
});

describe.runIf(HAS_REAL_DATA)(
  'migration: the faction data could not be loaded (roster-unavailable)',
  () => {
    const failOrks = (roster: string): Promise<Unit[]> =>
      roster === 'Orks' ? Promise.reject(new Error('network')) : load(roster);

    it('keeps armies, still writes the stored choices to armies-v2, and says a reload retries', async () => {
      const storage = seeded(await cleanLegacy());
      const before = storage.getItem(ARMIES_KEY);
      const outcome = await loadArmiesFromStorage(storage, failOrks);

      expect(storage.getItem(ARMIES_KEY)).toBe(before);
      expect(outcome.oldCopyKept).toBe(true);
      expect(outcome.notice).toContain('Orks faction data could not be loaded');
      expect(outcome.notice).toContain('could not be checked');
      expect(outcome.notice).toContain('reload');
      expect(outcome.notice).not.toContain('did not carry over');
      // Everything is a stub; the stored record keeps the choices.
      const units = outcome.armies.flatMap((a) => [...a.characters, ...a.battleline]);
      expect(units.every((u) => u.missingDatasheet === true)).toBe(true);
      const mek = v2Armies(storage)[0].characters[0];
      expect(mek).toMatchObject({
        datasheetId: 'big-mek',
        roster: 'Orks',
        selectedOptions: ['supa-cybork-body'],
        isWarlord: true,
      });
    });

    it('a reload with the data available rebuilds the real units from armies-v2', async () => {
      const storage = seeded(await cleanLegacy());
      await loadArmiesFromStorage(storage, failOrks);
      const reloaded = await loadArmiesFromStorage(storage, load);
      expect(reloaded.notice).toBeNull();
      const mek = reloaded.armies[0].characters[0];
      expect(mek.missingDatasheet).toBeUndefined();
      expect(mek.totalPoints).toBeGreaterThan(0);
      expect(mek.isWarlord).toBe(true);
      expect(mek.selectedOptions).toEqual(['supa-cybork-body']);
    });

    it('reading armies-v2 while a roster fails shows stubs, a notice, and a save changes nothing', async () => {
      const storage = seeded(await cleanLegacy());
      await loadArmiesFromStorage(storage, load); // lossless: v2 written, armies removed
      const stored = storage.getItem(ARMIES_V2_KEY);
      const outcome = await loadArmiesFromStorage(storage, failOrks);
      expect(outcome.notice).toContain('Orks faction data could not be loaded');
      expect(outcome.notice).toContain('not counted in points');
      expect(outcome.armies[0].characters[0].missingDatasheet).toBe(true);
      storage.setItemCalls.length = 0;
      expect(saveArmiesToStorage(storage, outcome.armies)).toBeNull();
      expect(storage.setItemCalls).toEqual([]);
      expect(storage.getItem(ARMIES_V2_KEY)).toBe(stored);
    });
  }
);

describe.runIf(HAS_REAL_DATA)('migration: armies-v2 cannot be written', () => {
  it('keeps armies and the in-memory list, shows the save error, and does not block saves', async () => {
    const legacy = await cleanLegacy();
    const storage = seeded(legacy);
    const before = storage.getItem(ARMIES_KEY);
    storage.failSet = (key) => key === ARMIES_V2_KEY;
    const outcome = await loadArmiesFromStorage(storage, load);

    expect(storage.getItem(ARMIES_KEY)).toBe(before);
    expect(storage.getItem(ARMIES_V2_KEY)).toBeNull();
    expect(storage.writes.some((w) => w.op === 'removeItem')).toBe(false);
    expect(outcome.armies.map((a) => a.armyName)).toEqual(['Waaagh', 'Second']);
    expect(outcome.armies[0].characters[0].totalPoints).toBeGreaterThan(0);
    expect(outcome.saveError).toContain('could not be saved');
    expect(outcome.saveError).toContain('nothing was lost');
    expect(outcome.saveBlocked).toBe(false);
    expect(outcome.oldCopyKept).toBe(false); // no button: v2 does not exist yet
    // Lossless, so the old copy goes once a later save has written v2.
    expect(outcome.pendingOldCopyRemoval).toBe(before);

    // A later save succeeds once there is room, writes v2, and never writes `armies`.
    storage.failSet = null;
    storage.writes.length = 0;
    const edited = outcome.armies.map((a) => ({ ...a, armyName: `${a.armyName}!` }));
    expect(saveArmiesToStorage(storage, edited)).toBeNull();
    expect(storage.writes).toEqual([{ op: 'setItem', key: ARMIES_V2_KEY }]);
    expect(storage.getItem(ARMIES_KEY)).toBe(before);
    expect(finishRefusedMigration(storage, outcome.pendingOldCopyRemoval as string)).toBe(true);
    expect(storage.getItem(ARMIES_KEY)).toBeNull();
    expect(v2Armies(storage).map((a) => a.armyName)).toEqual(['Waaagh!', 'Second!']);
  });

  it('refused by a full storage (quota): same outcome, and nothing was lost', async () => {
    const legacy = await cleanLegacy();
    const storage = seeded(legacy);
    storage.quota = (storage.getItem(ARMIES_KEY) as string).length + ARMIES_KEY.length + 10;
    const outcome = await loadArmiesFromStorage(storage, load);
    expect(outcome.saveError).not.toBeNull();
    expect(storage.getItem(ARMIES_KEY)).not.toBeNull();
    expect(outcome.armies).toHaveLength(2);
  });

  it('never removes armies when the migration was lossy, even after a later save', async () => {
    const storage = seeded([
      army({ battleline: [unit('ghost-squad', { name: 'Ghost Squad', faction: 'Orks' })] }),
    ]);
    storage.failSet = (key) => key === ARMIES_V2_KEY;
    const outcome = await loadArmiesFromStorage(storage, load);
    expect(outcome.saveError).not.toBeNull();
    expect(outcome.pendingOldCopyRemoval).toBeNull();
    expect(outcome.notice).toContain('Ghost Squad');
    storage.failSet = null;
    expect(saveArmiesToStorage(storage, outcome.armies)).toBeNull();
    expect(storage.getItem(ARMIES_KEY)).not.toBeNull();
  });

  it('finishRefusedMigration keeps armies if an old build changed it, or v2 is missing or unclean', () => {
    const storage = newStorage();
    storage.setItem(ARMIES_KEY, 'old text');
    expect(finishRefusedMigration(storage, 'old text')).toBe(false); // no v2
    storage.setItem(ARMIES_V2_KEY, '{"schemaVersion":2,"armies":[]}');
    expect(finishRefusedMigration(storage, 'different')).toBe(false);
    expect(storage.getItem(ARMIES_KEY)).toBe('old text');
    storage.setItem(ARMIES_V2_KEY, '{"schemaVersion":2,"armies":[5]}'); // a malformed army: lossy
    expect(finishRefusedMigration(storage, 'old text')).toBe(false);
    storage.setItem(ARMIES_V2_KEY, '{"schemaVersion":2,"armies":[]}');
    expect(finishRefusedMigration(storage, 'old text')).toBe(true);
    expect(storage.getItem(ARMIES_KEY)).toBeNull();
  });
});

describe.runIf(HAS_REAL_DATA)('migration: legacy text that is unreadable', () => {
  it('backs it up, starts empty, and never writes armies-v2 itself', async () => {
    const storage = newStorage();
    storage.setItem(ARMIES_KEY, '{broken');
    storage.writes.length = 0;
    const outcome = await loadArmiesFromStorage(storage, load);
    expect(outcome.armies).toEqual([]);
    expect(outcome.saveBlocked).toBe(false);
    expect(outcome.notice).not.toBeNull();
    const [key] = backupKeys(storage);
    expect(storage.getItem(key)).toBe('{broken');
    expect(storage.getItem(ARMIES_KEY)).toBe('{broken');
    expect(storage.writes).toEqual([{ op: 'setItem', key }]);
  });

  it('blocks saving, and leaves the value untouched, when the backup cannot be written', async () => {
    const storage = newStorage();
    storage.setItem(ARMIES_KEY, '{broken');
    storage.failSet = (key) => key.startsWith(ARMIES_BACKUP_PREFIX);
    const outcome = await loadArmiesFromStorage(storage, load);
    expect(outcome.saveBlocked).toBe(true);
    expect(outcome.notice).not.toBeNull();
    expect(storage.getItem(ARMIES_KEY)).toBe('{broken');
    expect(storage.getItem(ARMIES_V2_KEY)).toBeNull();
  });
});

describe('blockedOutcome (storage unavailable)', () => {
  it('is empty, saveBlocked, not read-only, and carries the notice as given', () => {
    expect(blockedOutcome(STORAGE_UNAVAILABLE_NOTICE)).toEqual({
      armies: [],
      notice: STORAGE_UNAVAILABLE_NOTICE,
      saveBlocked: true,
      readOnly: false,
      oldCopyKept: false,
      saveError: null,
      pendingOldCopyRemoval: null,
    });
  });
});

describe.runIf(HAS_REAL_DATA)(
  'migration: lossy legacy text whose backup cannot be made (8.31)',
  () => {
    it('returns the readable armies read-only and writes nothing (no armies-v2, armies untouched)', async () => {
      const storage = newStorage();
      const text = JSON.stringify([army({ armyName: 'Good' }), 'junk']);
      storage.setItem(ARMIES_KEY, text);
      storage.failSet = (key) => key.startsWith(ARMIES_BACKUP_PREFIX);
      storage.writes.length = 0;
      const outcome = await loadArmiesFromStorage(storage, load);
      expect(outcome.saveBlocked).toBe(true);
      expect(outcome.readOnly).toBe(true);
      expect(outcome.armies.map((a) => a.armyName)).toEqual(['Good']);
      expect(outcome.notice).toContain('a backup could not be made');
      expect(storage.getItem(ARMIES_V2_KEY)).toBeNull();
      expect(storage.getItem(ARMIES_KEY)).toBe(text);
      expect(storage.writes.every((w) => w.key?.startsWith(ARMIES_BACKUP_PREFIX))).toBe(true);
    });

    it('is not read-only for unreadable legacy text whose backup fails (unchanged)', async () => {
      const storage = newStorage();
      storage.setItem(ARMIES_KEY, '{broken');
      storage.failSet = (key) => key.startsWith(ARMIES_BACKUP_PREFIX);
      const outcome = await loadArmiesFromStorage(storage, load);
      expect(outcome.saveBlocked).toBe(true);
      expect(outcome.readOnly).toBe(false);
      expect(outcome.armies).toEqual([]);
    });

    it('is not read-only when every legacy entry is junk: the empty blocked load (8.32)', async () => {
      const storage = newStorage();
      const text = JSON.stringify(['junk', 42, null]);
      storage.setItem(ARMIES_KEY, text);
      storage.failSet = (key) => key.startsWith(ARMIES_BACKUP_PREFIX);
      storage.writes.length = 0;
      const outcome = await loadArmiesFromStorage(storage, load);
      expect(outcome.saveBlocked).toBe(true);
      expect(outcome.readOnly).toBe(false);
      expect(outcome.armies).toEqual([]);
      expect(outcome.notice).toContain('a backup could not be made');
      expect(storage.getItem(ARMIES_V2_KEY)).toBeNull();
      expect(storage.getItem(ARMIES_KEY)).toBe(text);
    });
  }
);

describe.runIf(HAS_REAL_DATA)('reading armies-v2', () => {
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

  it('loads a clean envelope without a backup, a notice or a write', async () => {
    const storage = newStorage();
    storage.setItem(ARMIES_V2_KEY, v2Of([storedArmy()]));
    storage.writes.length = 0;
    const outcome = await loadArmiesFromStorage(storage, load);
    expect(outcome.notice).toBeNull();
    expect(outcome.saveBlocked).toBe(false);
    expect(outcome.armies[0].battleline[0].name).toBe('Beast Snagga Boyz');
    expect(outcome.armies[0].battleline[0].totalPoints).toBeGreaterThan(0);
    expect(storage.writes).toEqual([]);
  });

  it('loads a version 2 envelope unchanged, with no write, and the next save writes version 4', async () => {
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
    expect(saved.schemaVersion).toBe(4);
    expect(saved.armies[0].battleline[0].name).toBe('Beast Snagga Boyz');
    expect('wargear' in saved.armies[0].battleline[0]).toBe(false);
    // And what the next load sees is the same army.
    const again = await loadArmiesFromStorage(storage, load);
    expect(again.armies).toEqual(outcome.armies);
  });

  it('keeps a unit’s wargear through load and save, in a version 3 envelope', async () => {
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
    expect(saved.schemaVersion).toBe(4);
    expect(saved.armies[0].battleline[0].wargear).toEqual({
      'sternguard-veteran-sergeant': { 'weapon-option-combi-weapon': 1 },
    });
  });

  it('refuses a version 5 envelope with the newer-version notice and writes nothing', async () => {
    const storage = newStorage();
    const text = v2Of([storedArmy()], 5);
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

  it('backs up a partly readable envelope and keeps the usable armies', async () => {
    const storage = newStorage();
    const text = v2Of([storedArmy(), 'junk', storedArmy({ id: 'a2', battleline: [7] })]);
    storage.setItem(ARMIES_V2_KEY, text);
    const outcome = await loadArmiesFromStorage(storage, load);
    expect(outcome.armies.map((a) => a.armyName)).toEqual(['Stored', 'Stored']);
    expect(outcome.armies[1].battleline).toEqual([]);
    expect(outcome.saveBlocked).toBe(false);
    expect(outcome.notice).toContain('set aside');
    expect(storage.getItem(backupKeys(storage)[0])).toBe(text);
  });

  it('blocks saving, leaving armies-v2 untouched, when its backup cannot be written', async () => {
    const storage = newStorage();
    storage.setItem(ARMIES_V2_KEY, '{broken');
    storage.failSet = (key) => key.startsWith(ARMIES_BACKUP_PREFIX);
    const outcome = await loadArmiesFromStorage(storage, load);
    expect(outcome.saveBlocked).toBe(true);
    expect(outcome.armies).toEqual([]);
    expect(storage.getItem(ARMIES_V2_KEY)).toBe('{broken');
  });

  it('returns the readable armies, read-only, when a partly readable envelope cannot be backed up (8.31)', async () => {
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
  });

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

  it('is not read-only when the backup is made (a partly readable envelope)', async () => {
    const storage = newStorage();
    storage.setItem(ARMIES_V2_KEY, v2Of([storedArmy(), 'junk']));
    const outcome = await loadArmiesFromStorage(storage, load);
    expect(outcome.readOnly).toBe(false);
    expect(outcome.saveBlocked).toBe(false);
  });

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
    storage.setItem(ARMIES_KEY, '[]');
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

  it('never touches the theme key', async () => {
    const storage = newStorage();
    storage.setItem('theme', 'dark');
    storage.setItem(ARMIES_KEY, '{broken');
    storage.writes.length = 0;
    await loadArmiesFromStorage(storage, load);
    expect(storage.writes.filter((w) => w.key === 'theme' || w.op === 'clear')).toEqual([]);
    expect(storage.getItem('theme')).toBe('dark');
  });
});

describe.runIf(HAS_REAL_DATA)('saveArmiesToStorage', () => {
  const armies: Army[] = parseStoredArmies(JSON.stringify([army()])).armies;

  it('writes the envelope of references to armies-v2, compact, and returns null', () => {
    const storage = newStorage();
    expect(saveArmiesToStorage(storage, armies)).toBeNull();
    const text = storage.getItem(ARMIES_V2_KEY) as string;
    expect(text).toBe(JSON.stringify({ schemaVersion: 4, armies: [JSON.parse(text).armies[0]] }));
    expect(JSON.parse(text).armies[0]).toMatchObject({ id: 'legacy-0', armyName: 'Test Army' });
  });

  it('never writes armies, only armies-v2', () => {
    const storage = newStorage();
    storage.setItem(ARMIES_KEY, 'old copy');
    storage.writes.length = 0;
    saveArmiesToStorage(storage, armies);
    saveArmiesToStorage(storage, [{ ...armies[0], armyName: 'Renamed' }]);
    expect(storage.writes).toEqual([
      { op: 'setItem', key: ARMIES_V2_KEY },
      { op: 'setItem', key: ARMIES_V2_KEY },
    ]);
    expect(storage.getItem(ARMIES_KEY)).toBe('old copy');
  });

  it('stores no prices or datasheet content for a unit', async () => {
    const storage = newStorage();
    const mek = createArmyUnit(await sheetOf('Orks', 'big-mek'), ['supa-cybork-body']);
    saveArmiesToStorage(storage, [{ ...armies[0], characters: [mek] }]);
    const [stored] = JSON.parse(storage.getItem(ARMIES_V2_KEY) as string).armies;
    expect(stored.characters[0]).toEqual({
      instanceId: mek.id,
      datasheetId: 'big-mek',
      roster: 'Orks',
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

  it('round trip: what is saved loads back as the same stored text', async () => {
    const storage = seeded(await cleanLegacy());
    const loaded = (await loadArmiesFromStorage(storage, load)).armies;
    const copy = newStorage();
    saveArmiesToStorage(copy, loaded);
    const reloaded = (await loadArmiesFromStorage(copy, load)).armies;
    expect(serializeStoredArmies(reloaded)).toBe(serializeStoredArmies(loaded));
    expect(reloaded[0].characters[0].totalPoints).toBe(loaded[0].characters[0].totalPoints);
  });
});

describe.runIf(HAS_REAL_DATA)('an imported army survives save and reload', () => {
  it('keeps its units, choices and prices through armies-v2', async () => {
    // Export an army (the reference format), import it as the modal does, save, and reload.
    const sheet = await sheetOf('Orks', 'big-mek');
    const boyz = await sheetOf('Orks', 'beast-snagga-boyz');
    const exported: Army = {
      id: 'x',
      armyName: 'Exported',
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
    expect(mek).toMatchObject({ datasheetId: 'big-mek', roster: 'Orks', name: 'Big Mek' });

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

describe.runIf(HAS_REAL_DATA)('deleteLegacyArmies', () => {
  it('removes only the armies key', () => {
    const storage = newStorage();
    storage.setItem(ARMIES_KEY, 'old');
    storage.setItem(ARMIES_V2_KEY, 'new');
    storage.setItem('theme', 'dark');
    storage.writes.length = 0;
    expect(deleteLegacyArmies(storage)).toBeNull();
    expect(storage.writes).toEqual([{ op: 'removeItem', key: ARMIES_KEY }]);
    expect(storage.getItem(ARMIES_V2_KEY)).toBe('new');
    expect(storage.getItem('theme')).toBe('dark');
  });

  it('is fine when there is nothing to delete, and reports a refusing browser', () => {
    expect(deleteLegacyArmies(newStorage())).toBeNull();
    const blocked = newStorage();
    blocked.removeItem = () => {
      throw new Error('blocked');
    };
    expect(deleteLegacyArmies(blocked)).toContain('could not be deleted');
  });

  it('delete all: the list saved as empty plus the old copy removed leaves no armies behind', async () => {
    // What ProfileTab does: remove the retained legacy key, and the save effect writes `[]`.
    const storage = seeded([
      army({ battleline: [unit('ghost-squad', { name: 'Ghost Squad', faction: 'Orks' })] }),
    ]);
    await loadArmiesFromStorage(storage, load); // lossy: armies kept next to v2
    expect(storage.getItem(ARMIES_KEY)).not.toBeNull();
    expect(deleteLegacyArmies(storage)).toBeNull();
    saveArmiesToStorage(storage, []);
    expect(storage.getItem(ARMIES_KEY)).toBeNull();
    expect((await loadArmiesFromStorage(storage, load)).armies).toEqual([]);
  });
});

describe('shouldReloadOnStorageEvent', () => {
  it('reloads for armies-v2 and for a cleared storage', () => {
    expect(shouldReloadOnStorageEvent(ARMIES_V2_KEY, true)).toBe(true);
    expect(shouldReloadOnStorageEvent(ARMIES_V2_KEY, false)).toBe(true);
    expect(shouldReloadOnStorageEvent(null, true)).toBe(true);
  });

  it('reloads for armies only while no armies-v2 exists', () => {
    expect(shouldReloadOnStorageEvent(ARMIES_KEY, false)).toBe(true);
    expect(shouldReloadOnStorageEvent(ARMIES_KEY, true)).toBe(false);
  });

  it('ignores every other key', () => {
    expect(shouldReloadOnStorageEvent('theme', false)).toBe(false);
    expect(shouldReloadOnStorageEvent(`${ARMIES_BACKUP_PREFIX}-2026`, false)).toBe(false);
  });
});

describe('shouldReloadForStorageEvent (reads armies-v2 itself)', () => {
  it('follows shouldReloadOnStorageEvent with the real state of storage', () => {
    const storage = newStorage();
    expect(shouldReloadForStorageEvent(storage, ARMIES_KEY)).toBe(true);
    expect(shouldReloadForStorageEvent(storage, ARMIES_V2_KEY)).toBe(true);
    expect(shouldReloadForStorageEvent(storage, null)).toBe(true);
    expect(shouldReloadForStorageEvent(storage, 'theme')).toBe(false);
    storage.setItem(ARMIES_V2_KEY, '{}');
    expect(shouldReloadForStorageEvent(storage, ARMIES_KEY)).toBe(false);
    expect(shouldReloadForStorageEvent(storage, ARMIES_V2_KEY)).toBe(true);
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

describe.runIf(HAS_REAL_DATA)(
  'retained old copy, read from storage (not from the load result)',
  () => {
    it('is true only when armies-v2 and armies both exist, and reports the old text size', () => {
      const storage = newStorage();
      expect(hasRetainedLegacyCopy(storage)).toBe(false);
      storage.setItem(ARMIES_KEY, '[1,2,3]');
      // armies alone is unmigrated data, not a kept copy
      expect(hasRetainedLegacyCopy(storage)).toBe(false);
      expect(retainedLegacyCopySize(storage)).toBeNull();
      storage.setItem(ARMIES_V2_KEY, '{}');
      expect(hasRetainedLegacyCopy(storage)).toBe(true);
      expect(retainedLegacyCopySize(storage)).toBe(7);
      deleteLegacyArmies(storage);
      expect(hasRetainedLegacyCopy(storage)).toBe(false);
    });

    it('is false with only armies-v2, and when storage cannot be read', () => {
      const storage = newStorage();
      storage.setItem(ARMIES_V2_KEY, '{}');
      expect(hasRetainedLegacyCopy(storage)).toBe(false);
      storage.setItem(ARMIES_KEY, 'x');
      storage.getItem = () => {
        throw new Error('blocked');
      };
      expect(hasRetainedLegacyCopy(storage)).toBe(false);
    });

    it('stays true on a later load (the migration notice was one-shot) until deleted', async () => {
      const storage = seeded([
        army({ battleline: [unit('ghost-squad', { name: 'Ghost Squad', faction: 'Orks' })] }),
      ]);
      const first = await loadArmiesFromStorage(storage, load);
      expect(first.oldCopyKept).toBe(true);
      expect(hasRetainedLegacyCopy(storage)).toBe(true);
      const later = await loadArmiesFromStorage(storage, load);
      expect(later.oldCopyKept).toBe(false); // the load result forgets it...
      expect(hasRetainedLegacyCopy(storage)).toBe(true); // ...storage does not
      expect(deleteLegacyArmies(storage)).toBeNull();
      expect(hasRetainedLegacyCopy(storage)).toBe(false);
    });

    it('is false after a lossless migration removed the old copy', async () => {
      const storage = seeded(await cleanLegacy());
      await loadArmiesFromStorage(storage, load);
      expect(hasRetainedLegacyCopy(storage)).toBe(false);
    });
  }
);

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
    expect(outcome.saveError).toBeNull();
    expect(outcome.armies[0].battleline[0].missingDatasheet).toBeUndefined();
    expect(outcome.armies).toEqual(first.armies);

    // Saving it back changes nothing: same text, no write.
    expect(saveArmiesToStorage(storage, outcome.armies)).toBeNull();
    expect(storage.getItem(ARMIES_V2_KEY)).toBe(text);
    expect(storage.writes).toEqual([]);
  });
});

describe.runIf(HAS_REAL_DATA)('storage usage with armies-v2 (task 6.20)', () => {
  it('counts both keys, so a kept old copy can trigger the early warning and deleting it clears it', () => {
    const storage = newStorage();
    storage.setItem(ARMIES_KEY, 'x'.repeat(4_100_000));
    storage.setItem(ARMIES_V2_KEY, serializeStoredArmies([]));
    expect(getStorageUsageNotice(storage)).toContain('estimated 5M characters');
    deleteLegacyArmies(storage);
    expect(getStorageUsageNotice(storage)).toBeNull();
  });

  it('is quiet for a normal v2 save, which is a few KB', async () => {
    const storage = seeded(await cleanLegacy());
    const { armies } = await loadArmiesFromStorage(storage, load);
    expect(getStorageUsageNotice(storage)).toBeNull();
    expect(saveArmiesToStorage(storage, armies)).toBeNull();
  });
});

describe.runIf(HAS_REAL_DATA)('backups: list, read and delete (task 6.18)', () => {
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
    storage.setItem(ARMIES_KEY, '{broken');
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
    for (const key of [ARMIES_V2_KEY, ARMIES_KEY, 'theme', '', 'armies-unreadable', 'x' + OLD]) {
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
    ((await load(roster)) as Unit[]).find((u) => u.id === id) as Unit;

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
    faction,
    detachment: 'D',
    points: 2000,
    characters: [],
    battleline: [unit],
    dedicatedTransports: [],
    otherDatasheets: [],
    alliedUnits: [],
  });

  it('saves a version 4 envelope and loads the same units back, with the same type view', async () => {
    const [sternguard, sisters] = await editedUnits();
    const armies: Army[] = [
      armyOf('Space Marines', sternguard),
      armyOf('Adepta Sororitas', sisters),
    ];
    const storage = newStorage();
    expect(saveArmiesToStorage(storage, armies)).toBeNull();
    const saved = JSON.parse(storage.getItem(ARMIES_V2_KEY) as string);
    expect(saved.schemaVersion).toBe(4);
    // Stored as per-group composition and picks: no type-level field exists.
    expect(Object.keys(saved.armies[0].battleline[0]).sort()).toEqual(
      [
        'composition',
        'datasheetId',
        'instanceId',
        'name',
        'roster',
        'selectedOptions',
        'wargear',
      ].sort()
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

describe.runIf(HAS_REAL_DATA)('army source in storage and legacy migration (task 9.01)', () => {
  const makeArmy = (id: string, source?: string): Army => ({
    id,
    armyName: `Army ${id}`,
    faction: 'Orks',
    detachment: 'War Horde',
    points: 2000,
    ...(source === undefined ? {} : { source }),
    characters: [],
    battleline: [],
    dedicatedTransports: [],
    otherDatasheets: [],
    alliedUnits: [],
  });

  it('saves and loads trimmed source, and omits blank or absent source', async () => {
    const storage = newStorage();
    const withSource = makeArmy('a1', '  Jane @ Worlds  ');
    const blankSource = makeArmy('a2', '   ');
    expect(saveArmiesToStorage(storage, [withSource, blankSource])).toBeNull();

    const saved = JSON.parse(storage.getItem(ARMIES_V2_KEY) as string);
    expect(saved.armies[0].source).toBe('Jane @ Worlds');
    expect('source' in saved.armies[1]).toBe(false);

    const outcome = await loadArmiesFromStorage(storage, load);
    expect(outcome.notice).toBeNull();
    expect(outcome.armies[0].source).toBe('Jane @ Worlds');
    expect('source' in outcome.armies[1]).toBe(false);
  });

  it('migrates legacy armies with a valid source losslessly and drops an invalid source with backup', async () => {
    const clean = newStorage();
    clean.setItem(ARMIES_KEY, JSON.stringify([army({ id: 'a1', source: '  Legacy Player  ' })]));
    const ok = await loadArmiesFromStorage(clean, load);
    expect(ok.notice).toBeNull();
    expect(ok.armies[0].source).toBe('Legacy Player');
    expect(clean.getItem(ARMIES_KEY)).toBeNull();

    const dirty = newStorage();
    dirty.setItem(ARMIES_KEY, JSON.stringify([army({ id: 'a2', source: 123 })]));
    const lossy = await loadArmiesFromStorage(dirty, load);
    expect(lossy.notice).not.toBeNull();
    expect('source' in lossy.armies[0]).toBe(false);
    expect(backupKeys(dirty)).toHaveLength(1);
    expect(dirty.getItem(ARMIES_KEY)).not.toBeNull();
  });
});
