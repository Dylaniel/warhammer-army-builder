import { Army, Unit } from '../types/army';
import { ensureUniqueUnitIds } from './armyUnitIds';
import { normalizeStoredUnit } from './unitNormalize';
import { isSubFactionOf, migrateLegacyArmy } from './subFactions';

export const ARMIES_KEY = 'armies';
export const ARMIES_BACKUP_PREFIX = 'armies-unreadable-backup';

export interface LoadedArmies {
  armies: Army[];
  /** True when the stored value could not be used as a list at all (not an array or bad JSON). */
  unreadable: boolean;
  /**
   * Number of stored items that were dropped or replaced with defaults while reading a
   * readable list (information lost if the trimmed list is saved over the stored text).
   * Lossless clean-ups (legacy chapter migration, re-id'd duplicate unit ids, army ids) don't count.
   */
  lossy: number;
  warnings: string[];
}

const UNIT_CATEGORIES = [
  'characters',
  'battleline',
  'dedicatedTransports',
  'otherDatasheets',
  'alliedUnits',
] as const;

interface ReadContext {
  warnings: string[];
  lossy: number;
}

/** Records a lossy change: one warning plus one count. */
const noteLoss = (ctx: ReadContext, message: string, count = 1): void => {
  ctx.warnings.push(message);
  ctx.lossy += count;
};

/** Same rule as unit points elsewhere (`toFinitePoints` in unitUtils): finite and >= 0. */
const isValidPoints = (value: unknown): value is number =>
  typeof value === 'number' && Number.isFinite(value) && value >= 0;

const isRecord = (value: unknown): value is Record<string, unknown> =>
  typeof value === 'object' && value !== null && !Array.isArray(value);

const isUnitLike = (value: unknown): value is Unit =>
  isRecord(value) && typeof value.id === 'string' && typeof value.name === 'string';

const readUnits = (value: unknown, label: string, ctx: ReadContext): Unit[] => {
  if (value === undefined) return [];
  if (!Array.isArray(value)) {
    noteLoss(ctx, `${label}: a unit category was not a list and was replaced with an empty one.`);
    return [];
  }
  const units = value.filter(isUnitLike);
  if (units.length !== value.length) {
    const dropped = value.length - units.length;
    noteLoss(ctx, `${label}: dropped ${dropped} malformed unit(s).`, dropped);
  }
  return units;
};

/**
 * Raises under-size units to their minimum and recalculates stale prices.
 * Nothing is lost (like the legacy migration), so this logs a warning but
 * does not count as lossy and triggers no backup or notice.
 */
const normalizeArmyUnits = (army: Army, label: string): Army => {
  let recomposed = 0;
  let repriced = 0;
  const fixed: Partial<Army> = {};
  for (const category of UNIT_CATEGORIES) {
    fixed[category] = army[category].map((unit) => {
      const result = normalizeStoredUnit(unit);
      if (result.recomposed) recomposed += 1;
      if (result.repriced) repriced += 1;
      return result.unit;
    });
  }
  if (recomposed > 0) {
    console.warn(`${label}: raised or tidied the model counts of ${recomposed} unit(s).`);
  }
  if (repriced > 0) console.warn(`${label}: recalculated the points of ${repriced} unit(s).`);
  return recomposed + repriced > 0 ? { ...army, ...fixed } : army;
};

/** True when a stored entry has the minimum shape of an army (a record with a name and faction). */
const isArmyLike = (
  entry: unknown
): entry is Record<string, unknown> & { armyName: string; faction: string } =>
  isRecord(entry) && typeof entry.armyName === 'string' && typeof entry.faction === 'string';

const isUsableArmyId = (value: unknown): value is string =>
  typeof value === 'string' && value.trim() !== '';

/**
 * One id per stored entry (task 6.19b). A usable id (a non-blank string) that no earlier army
 * uses is kept exactly. Anything else (missing, not a string, blank, or already taken) becomes
 * `legacy-<index>`, or `legacy-<index>-2`, `-3`... if that is taken too. This depends only on
 * the stored text, so two tabs loading the same data agree and never rewrite each other's ids.
 * Ids that stay valid are reserved first, so a repair never takes one that a later army keeps.
 * Entries that will be dropped neither claim an id nor are given one.
 */
export const assignArmyIds = (entries: unknown[]): (string | null)[] => {
  const taken = new Set<string>();
  const keeps: boolean[] = entries.map((entry) => {
    if (!isArmyLike(entry) || !isUsableArmyId(entry.id) || taken.has(entry.id)) return false;
    taken.add(entry.id);
    return true;
  });
  return entries.map((entry, index) => {
    if (!isArmyLike(entry)) return null;
    if (keeps[index]) return entry.id as string;
    let id = `legacy-${index}`;
    for (let n = 2; taken.has(id); n++) id = `legacy-${index}-${n}`;
    taken.add(id);
    return id;
  });
};

/** Builds a clean army from a stored entry, or null if it has no usable shape. */
const sanitizeArmy = (
  entry: unknown,
  index: number,
  id: string | null,
  ctx: ReadContext
): Army | null => {
  if (!isArmyLike(entry) || id === null) {
    noteLoss(ctx, `Stored army #${index + 1} is malformed and was dropped.`);
    return null;
  }
  const label = `Army "${entry.armyName}"`;
  // Start from the stored record so unknown fields survive, then apply the checked ones.
  const extra: Record<string, unknown> = { ...entry };
  delete extra.subFaction;
  if (!isValidPoints(entry.points)) {
    noteLoss(ctx, `${label}: points missing or invalid; defaulted to 0.`);
  }
  const base: Army = {
    ...extra,
    id,
    armyName: entry.armyName,
    faction: entry.faction,
    detachment: typeof entry.detachment === 'string' ? entry.detachment : '',
    points: isValidPoints(entry.points) ? entry.points : 0,
    characters: readUnits(entry.characters, label, ctx),
    battleline: readUnits(entry.battleline, label, ctx),
    dedicatedTransports: readUnits(entry.dedicatedTransports, label, ctx),
    otherDatasheets: readUnits(entry.otherDatasheets, label, ctx),
    alliedUnits: readUnits(entry.alliedUnits, label, ctx),
  };
  if (typeof entry.subFaction === 'string') base.subFaction = entry.subFaction;
  else if (entry.subFaction !== undefined) noteLoss(ctx, `${label}: invalid subFaction dropped.`);

  // Chapters used to be top-level factions: migrate to Space Marines + sub-faction.
  const migrated = migrateLegacyArmy(base);
  const { subFaction, ...rest } = migrated;
  let army: Army = migrated;
  if (subFaction !== undefined && !isSubFactionOf(migrated.faction, subFaction)) {
    noteLoss(
      ctx,
      `${label}: "${subFaction}" is not a sub-faction of ${migrated.faction}; dropped.`
    );
    army = rest;
  }
  return normalizeArmyUnits(ensureUniqueUnitIds(army), label);
};

/** Pure: turns the raw stored string into a safe army list. Never throws. */
export const parseStoredArmies = (raw: string | null): LoadedArmies => {
  if (raw === null || raw === '') return { armies: [], unreadable: false, lossy: 0, warnings: [] };
  let parsed: unknown;
  try {
    parsed = JSON.parse(raw);
  } catch {
    return {
      armies: [],
      unreadable: true,
      lossy: 0,
      warnings: ['Stored armies are not valid JSON.'],
    };
  }
  if (!Array.isArray(parsed)) {
    return { armies: [], unreadable: true, lossy: 0, warnings: ['Stored armies are not a list.'] };
  }
  const ctx: ReadContext = { warnings: [], lossy: 0 };
  const armies: Army[] = [];
  const ids = assignArmyIds(parsed);
  parsed.forEach((entry, index) => {
    const army = sanitizeArmy(entry, index, ids[index], ctx);
    if (army !== null) armies.push(army);
  });
  return { armies, unreadable: false, lossy: ctx.lossy, warnings: ctx.warnings };
};

export interface LoadOutcome {
  armies: Army[];
  /** Visible message for the user (backup made, or backup failed), or null. */
  notice: string | null;
  /** True when unreadable data could not be backed up: the caller must not save over it. */
  saveBlocked: boolean;
}

/** Finds an existing backup key holding exactly this text, or null. */
const findBackupKey = (storage: Storage, text: string): string | null => {
  for (let i = 0; i < storage.length; i++) {
    const key = storage.key(i);
    if (key !== null && key.startsWith(ARMIES_BACKUP_PREFIX) && storage.getItem(key) === text) {
      return key;
    }
  }
  return null;
};

/** Picks a backup key that does not exist yet (timestamped, with a suffix on collision). */
const newBackupKey = (storage: Storage): string => {
  const base = `${ARMIES_BACKUP_PREFIX}-${new Date().toISOString()}`;
  let key = base;
  for (let n = 2; storage.getItem(key) !== null; n++) key = `${base}-${n}`;
  return key;
};

/**
 * Loads armies from a Storage, always from its current contents. An unreadable value
 * is copied to a NEW backup key (existing backups are never overwritten; an identical
 * backup is reused). If the backup cannot be written, `saveBlocked` is set so the
 * caller leaves the stored value untouched.
 */
export const loadArmiesFromStorage = (storage: Storage): LoadOutcome => {
  let source: string | null;
  try {
    source = storage.getItem(ARMIES_KEY);
  } catch (error) {
    console.error('Could not read armies from localStorage:', error);
    return {
      armies: [],
      notice: 'Your stored armies could not be read. Nothing will be saved until you reload.',
      saveBlocked: true,
    };
  }
  const result = parseStoredArmies(source);
  result.warnings.forEach((warning) => console.warn(warning));
  if ((!result.unreadable && result.lossy === 0) || source === null) {
    return { armies: result.armies, notice: null, saveBlocked: false };
  }
  // Partly readable: the usable entries are kept, the rest would vanish on the next save.
  const partial = !result.unreadable;
  try {
    const key = findBackupKey(storage, source) ?? newBackupKey(storage);
    if (storage.getItem(key) !== source) storage.setItem(key, source);
    console.error(
      `Stored armies were ${partial ? 'partly ' : ''}unreadable; backed up to "${key}".`
    );
    return {
      armies: result.armies,
      notice: partial
        ? `Some of your saved armies or units could not be read and were set aside. A copy of everything that was stored was kept under "${key}" in this browser's local storage.`
        : `Your stored armies could not be read. A copy was kept under "${key}" in this browser's local storage.`,
      saveBlocked: false,
    };
  } catch (error) {
    console.error('Could not back up unreadable stored armies:', error);
    return {
      armies: [],
      notice: partial
        ? 'Some of your saved armies or units could not be read, and a backup could not be made. Your stored armies were left untouched, and nothing will be saved until you reload the page.'
        : 'Your stored armies could not be read and could not be backed up. They were left untouched, and nothing will be saved until you reload the page.',
      saveBlocked: true,
    };
  }
};

/**
 * Writes armies unless storage already holds the same text (avoids needless writes and
 * cross-tab event ping-pong). Returns an error message on failure, otherwise null.
 */
export const saveArmiesToStorage = (storage: Storage, armies: Army[]): string | null => {
  try {
    const json = JSON.stringify(armies);
    if (storage.getItem(ARMIES_KEY) !== json) storage.setItem(ARMIES_KEY, json);
    return null;
  } catch (error) {
    console.error('Failed to save armies to localStorage:', error);
    return 'Your armies could not be saved to this browser (storage may be full or blocked).';
  }
};
