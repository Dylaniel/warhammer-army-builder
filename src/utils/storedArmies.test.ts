import { afterEach, beforeEach, describe, it, expect, vi } from 'vitest';
import type { Unit } from '../types/army';
import {
  ARMIES_BACKUP_PREFIX,
  ARMIES_KEY,
  loadArmiesFromStorage,
  parseStoredArmies,
  saveArmiesToStorage,
} from './storedArmies';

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

/** One write to the fake storage, in the order it happened. `key` is null for `clear`. */
interface WriteRecord {
  op: 'setItem' | 'removeItem' | 'clear';
  key: string | null;
}

/**
 * Small in-memory Storage. `failSet` makes setItem throw (quota). Every write, including
 * removeItem and clear, is recorded in `writes` in order; `setItemCalls` lists setItem keys only.
 */
class FakeStorage implements Storage {
  private data = new Map<string, string>();
  setItemCalls: string[] = [];
  writes: WriteRecord[] = [];
  failSet: ((key: string) => boolean) | null = null;
  get length(): number {
    return this.data.size;
  }
  clear(): void {
    this.writes.push({ op: 'clear', key: null });
    this.data.clear();
  }
  getItem(key: string): string | null {
    return this.data.has(key) ? (this.data.get(key) as string) : null;
  }
  key(index: number): string | null {
    return Array.from(this.data.keys())[index] ?? null;
  }
  removeItem(key: string): void {
    this.writes.push({ op: 'removeItem', key });
    this.data.delete(key);
  }
  setItem(key: string, value: string): void {
    this.writes.push({ op: 'setItem', key });
    this.setItemCalls.push(key);
    if (this.failSet?.(key)) throw new Error('QuotaExceededError');
    this.data.set(key, value);
  }
  [name: string]: unknown;
}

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

describe('loadArmiesFromStorage', () => {
  it('returns no armies and no notice for empty storage', () => {
    const storage = newStorage();
    expect(loadArmiesFromStorage(storage)).toEqual({
      armies: [],
      notice: null,
      saveBlocked: false,
    });
    expect(storage.setItemCalls).toEqual([]);
  });

  it('loads a clean list without backing anything up', () => {
    const storage = newStorage();
    storage.setItem(ARMIES_KEY, JSON.stringify([army()]));
    storage.setItemCalls.length = 0;
    const outcome = loadArmiesFromStorage(storage);
    expect(outcome.armies).toHaveLength(1);
    expect(outcome.notice).toBeNull();
    expect(outcome.saveBlocked).toBe(false);
    expect(storage.setItemCalls).toEqual([]);
  });

  it('backs up an unreadable value to a new backup key before anything can overwrite it', () => {
    const storage = newStorage();
    storage.setItem(ARMIES_KEY, '{broken');
    storage.writes.length = 0;
    const outcome = loadArmiesFromStorage(storage);
    expect(outcome.armies).toEqual([]);
    expect(outcome.saveBlocked).toBe(false);
    expect(outcome.notice).not.toBeNull();
    const backupKeys = Array.from({ length: storage.length }, (_, i) => storage.key(i)).filter(
      (k): k is string => k !== null && k.startsWith(ARMIES_BACKUP_PREFIX)
    );
    expect(backupKeys).toHaveLength(1);
    expect(storage.getItem(backupKeys[0])).toBe('{broken');
    expect(storage.getItem(ARMIES_KEY)).toBe('{broken');

    // Write order: the load's only write is the backup, and nothing writes ARMIES_KEY yet.
    expect(storage.writes).toEqual([{ op: 'setItem', key: backupKeys[0] }]);
    // A save after the load (what the app's save effect does) writes ARMIES_KEY, but only after the backup.
    saveArmiesToStorage(storage, outcome.armies);
    const backupIndex = storage.writes.findIndex((w) => w.key === backupKeys[0]);
    const armiesIndex = storage.writes.findIndex((w) => w.key === ARMIES_KEY);
    expect(backupIndex).toBe(0);
    expect(armiesIndex).toBeGreaterThan(backupIndex);
  });

  it('never overwrites an existing backup, adding a suffix when the timestamp key is taken', () => {
    vi.useFakeTimers();
    vi.setSystemTime(new Date('2026-01-01T00:00:00.000Z'));
    const base = `${ARMIES_BACKUP_PREFIX}-2026-01-01T00:00:00.000Z`;
    const storage = newStorage();
    storage.setItem(base, 'older backup text');
    storage.setItem(ARMIES_KEY, '{new broken');
    const outcome = loadArmiesFromStorage(storage);
    expect(outcome.saveBlocked).toBe(false);
    expect(storage.getItem(base)).toBe('older backup text');
    expect(storage.getItem(`${base}-2`)).toBe('{new broken');
  });

  it('reuses an identical backup instead of writing a new one', () => {
    const storage = newStorage();
    storage.setItem(ARMIES_KEY, '[1,');
    loadArmiesFromStorage(storage);
    const lengthAfterFirst = storage.length;
    loadArmiesFromStorage(storage);
    expect(storage.length).toBe(lengthAfterFirst);
  });

  it('backs up a partly readable list, keeping the usable armies', () => {
    const storage = newStorage();
    const raw = JSON.stringify([army({ armyName: 'Good' }), 'junk']);
    storage.setItem(ARMIES_KEY, raw);
    const outcome = loadArmiesFromStorage(storage);
    expect(outcome.armies.map((a) => a.armyName)).toEqual(['Good']);
    expect(outcome.saveBlocked).toBe(false);
    const backupKey = Array.from({ length: storage.length }, (_, i) => storage.key(i)).find((k) =>
      k?.startsWith(ARMIES_BACKUP_PREFIX)
    );
    expect(backupKey).toBeDefined();
    expect(storage.getItem(backupKey as string)).toBe(raw);
  });

  it('blocks saving, and leaves the value untouched, when the backup cannot be written', () => {
    const storage = newStorage();
    storage.setItem(ARMIES_KEY, '{broken');
    storage.failSet = (key) => key.startsWith(ARMIES_BACKUP_PREFIX);
    const outcome = loadArmiesFromStorage(storage);
    expect(outcome.saveBlocked).toBe(true);
    expect(outcome.notice).not.toBeNull();
    expect(storage.getItem(ARMIES_KEY)).toBe('{broken');
  });

  it('blocks saving when reading storage throws', () => {
    const storage = newStorage();
    storage.getItem = () => {
      throw new Error('denied');
    };
    const outcome = loadArmiesFromStorage(storage);
    expect(outcome.saveBlocked).toBe(true);
    expect(outcome.armies).toEqual([]);
  });

  it('never touches the theme key', () => {
    const storage = newStorage();
    storage.setItem('theme', 'dark');
    storage.setItem(ARMIES_KEY, '{broken');
    storage.writes.length = 0;
    loadArmiesFromStorage(storage);
    // No write of any kind (set, remove or clear) may target the theme key, or clear everything.
    expect(storage.writes.filter((w) => w.key === 'theme' || w.op === 'clear')).toEqual([]);
    expect(storage.getItem('theme')).toBe('dark');
  });
});

describe('saveArmiesToStorage', () => {
  const armies = parseStoredArmies(JSON.stringify([army()])).armies;

  it('writes the armies and returns null', () => {
    const storage = newStorage();
    expect(saveArmiesToStorage(storage, armies)).toBeNull();
    expect(storage.getItem(ARMIES_KEY)).toBe(JSON.stringify(armies));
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
    expect(storage.setItemCalls).toEqual([ARMIES_KEY]);
  });

  it('returns an error string, and does not throw, when setItem throws (quota)', () => {
    const storage = newStorage();
    storage.failSet = () => true;
    const result = saveArmiesToStorage(storage, armies);
    expect(typeof result).toBe('string');
    expect(result).not.toBe('');
  });

  it('never touches the theme key', () => {
    const storage = newStorage();
    storage.setItem('theme', 'light');
    storage.writes.length = 0;
    saveArmiesToStorage(storage, armies);
    // No write of any kind (set, remove or clear) may target the theme key, or clear everything.
    expect(storage.writes.filter((w) => w.key === 'theme' || w.op === 'clear')).toEqual([]);
    expect(storage.getItem('theme')).toBe('light');
  });
});
