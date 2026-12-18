import { Army, Unit } from '../types/army';
import { ARMIES_SCHEMA_VERSION, ARMIES_V2_KEY } from '../types/storedArmy';
import { ensureUniqueUnitIds } from './armyUnitIds';
import { describeFailedRosters, describeMigrationLosses } from './migrationNotice';
import { loadRoster } from './rosterLoader';
import {
  compareArmyChoices,
  hydrateArmies,
  legacyArmyToStored,
  toStoredArmy,
} from './storedArmyHydration';
import type { ChoiceLoss, HydrationResult, RosterLoad } from './storedArmyHydration';
import { parseStoredEnvelope, sanitizeArmySource } from './storedArmyShape';
import { normalizeStoredUnit } from './unitNormalize';
import { isSubFactionOf, migrateLegacyArmy } from './subFactions';

/**
 * The legacy key (full unit copies). Since task 6.19d it is read once, to migrate to
 * `ARMIES_V2_KEY`, and is never written again; it is removed only when every choice carried over
 * (or when the user deletes it).
 */
export const ARMIES_KEY = 'armies';
export { ARMIES_V2_KEY };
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
  delete extra.source;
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
  const { source, invalid: invalidSource } = sanitizeArmySource(entry.source);
  if (source !== undefined) base.source = source;
  if (invalidSource) noteLoss(ctx, `${label}: invalid source dropped.`);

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
  /** Visible message for the user (backup made, migration result, or a problem), or null. */
  notice: string | null;
  /** True when stored data could not be used or backed up: the caller must not save over it. */
  saveBlocked: boolean;
  /**
   * True only when `saveBlocked` is set because the backup a lossy load needed could not be
   * made (task 8.31): `armies` then holds what was readable, shown but never changed or saved
   * (`src/utils/readOnlyList.ts`). False for unavailable storage, newer-version data, unreadable
   * text and every other blocked load, which return an empty list as before.
   */
  readOnly: boolean;
  /**
   * True when the old `armies` copy was kept next to the new `armies-v2` because some choice
   * did not carry over: the notice then offers a "Delete old copy" button (`deleteLegacyArmies`).
   */
  oldCopyKept: boolean;
  /**
   * Set when the migration could not write `armies-v2` (storage full or blocked): the message to
   * show. The armies are in memory only and `armies` is untouched. Saving is not blocked.
   */
  saveError: string | null;
  /**
   * Set when the migration lost nothing but its `armies-v2` write was refused: the text of
   * `armies`. After a later save has written v2, pass it to `finishRefusedMigration`.
   */
  pendingOldCopyRemoval: string | null;
}

const emptyOutcome = (): LoadOutcome => ({
  armies: [],
  notice: null,
  saveBlocked: false,
  readOnly: false,
  oldCopyKept: false,
  saveError: null,
  pendingOldCopyRemoval: null,
});

/**
 * The outcome when a lossy load's backup could not be made: the readable armies are returned for
 * display only. Saving stays blocked and nothing was written (task 8.31).
 */
const readOnlyOutcome = (
  armies: Army[],
  backupNotice: string,
  failedRosters: HydrationResult['failedRosters']
): LoadOutcome => ({
  ...emptyOutcome(),
  armies,
  notice: joinNotices([backupNotice, describeFailedRosters(failedRosters)]),
  saveBlocked: true,
  readOnly: true,
});

/**
 * The outcome for a lossy load whose backup could not be made. Read-only only when at least one
 * army was read: a store whose every entry was junk has nothing to show, so it is the plain
 * blocked load (no armies, `readOnly` false), as unreadable text is (task 8.32).
 */
const unbackedUpOutcome = (readable: HydrationResult, backupNotice: string): LoadOutcome =>
  readable.armies.length > 0
    ? readOnlyOutcome(readable.armies, backupNotice, readable.failedRosters)
    : { ...emptyOutcome(), notice: backupNotice, saveBlocked: true };

/** An outcome with no armies that stops the app saving, with the reason shown to the user. */
export const blockedOutcome = (notice: string): LoadOutcome => ({
  ...emptyOutcome(),
  notice,
  saveBlocked: true,
});

export const NEWER_VERSION_NOTICE =
  'Your saved armies were saved by a newer version of OpenForge, so this version did not open them. Nothing will be saved here, so they are not overwritten. Open the newer version to use them.';

const SAVE_FAILED_MESSAGE =
  'Your armies could not be saved to this browser (storage may be full or blocked).';

const MIGRATION_SAVE_FAILED_MESSAGE = `${SAVE_FAILED_MESSAGE} Your armies from before are still stored in the old format, so nothing was lost.`;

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
 * Copies stored text that could not be fully read (from either key) to a NEW backup key before
 * any save can overwrite it. Existing backups are never overwritten and an identical one is
 * reused. If the backup cannot be written, `saveBlocked` is set so nothing is saved over it.
 */
const backUpStoredText = (
  storage: Storage,
  source: string,
  partial: boolean
): { notice: string; saveBlocked: boolean } => {
  try {
    const key = findBackupKey(storage, source) ?? newBackupKey(storage);
    if (storage.getItem(key) !== source) storage.setItem(key, source);
    console.error(
      `Stored armies were ${partial ? 'partly ' : ''}unreadable; backed up to "${key}".`
    );
    return {
      notice: partial
        ? `Some of your saved armies or units could not be read and were set aside. A copy of everything that was stored was kept under "${key}" in this browser's local storage.`
        : `Your stored armies could not be read. A copy was kept under "${key}" in this browser's local storage.`,
      saveBlocked: false,
    };
  } catch (error) {
    console.error('Could not back up unreadable stored armies:', error);
    return {
      notice: partial
        ? 'Some of your saved armies or units could not be read, and a backup could not be made. Your stored armies were left untouched, and nothing will be saved until you reload the page.'
        : 'Your stored armies could not be read and could not be backed up. They were left untouched, and nothing will be saved until you reload the page.',
      saveBlocked: true,
    };
  }
};

/** The `armies-v2` text for a list: the envelope of references, compact. Prices and datasheets are never stored. */
export const serializeStoredArmies = (armies: Army[]): string =>
  JSON.stringify({ schemaVersion: ARMIES_SCHEMA_VERSION, armies: armies.map(toStoredArmy) });

const joinNotices = (parts: (string | null)[]): string | null => {
  const present: string[] = parts.filter((part): part is string => part !== null);
  return present.length === 0 ? null : present.join(' ');
};

/** Reads `armies-v2` (design 3b and 3c): newer versions block, unreadable or lossy text is backed up first. */
const loadStoredV2 = async (
  storage: Storage,
  text: string,
  load: RosterLoad
): Promise<LoadOutcome> => {
  const result = parseStoredEnvelope(text, assignArmyIds);
  if (result.status === 'newer') {
    console.warn(
      `Stored armies use schema version ${result.schemaVersion}; this build reads up to ${ARMIES_SCHEMA_VERSION}.`
    );
    return blockedOutcome(NEWER_VERSION_NOTICE);
  }
  if (result.status === 'unreadable') {
    result.warnings.forEach((warning) => console.warn(warning));
    const backup = backUpStoredText(storage, text, false);
    return { ...emptyOutcome(), notice: backup.notice, saveBlocked: backup.saveBlocked };
  }
  result.warnings.forEach((warning) => console.warn(warning));
  let backupNotice: string | null = null;
  if (result.lossy > 0) {
    const backup = backUpStoredText(storage, text, true);
    if (backup.saveBlocked) {
      // Show what was readable, but read-only: nothing is written (task 8.31).
      const readable: HydrationResult = await hydrateArmies(result.armies, load);
      return unbackedUpOutcome(readable, backup.notice);
    }
    backupNotice = backup.notice;
  }
  const hydrated: HydrationResult = await hydrateArmies(result.armies, load);
  return {
    ...emptyOutcome(),
    armies: hydrated.armies,
    notice: joinNotices([backupNotice, describeFailedRosters(hydrated.failedRosters)]),
  };
};

/** The most times a load starts over because another tab wrote `armies-v2` while it worked. */
const MAX_RESTARTS = 2;

/**
 * Migrates the legacy `armies` text to `armies-v2` (design 3a), given that no `armies-v2` existed:
 * the legacy pipeline (`parseStoredArmies`, unchanged), conversion to references, hydration from
 * current data, then `compareArmyChoices`. `armies-v2` is always written (a stub's record equals
 * the legacy choices), but `armies` is removed only when nothing was lost AND the write was read
 * back equal. Otherwise `armies` stays untouched as the backup and the notice says what was lost.
 */
const migrateLegacy = async (
  storage: Storage,
  legacyText: string,
  load: RosterLoad,
  restarts: number
): Promise<LoadOutcome> => {
  const parsed = parseStoredArmies(legacyText);
  parsed.warnings.forEach((warning) => console.warn(warning));
  if (parsed.unreadable) {
    const backup = backUpStoredText(storage, legacyText, false);
    return { ...emptyOutcome(), notice: backup.notice, saveBlocked: backup.saveBlocked };
  }
  // The legacy parse dropped or defaulted something: keep a copy (the 6.16 path) as well.
  let backupNotice: string | null = null;
  if (parsed.lossy > 0) {
    const backup = backUpStoredText(storage, legacyText, true);
    if (backup.saveBlocked) {
      // Show what was readable, read-only; `armies-v2` is not written (task 8.31).
      const readable: HydrationResult = await hydrateArmies(
        parsed.armies.map(legacyArmyToStored),
        load
      );
      return unbackedUpOutcome(readable, backup.notice);
    }
    backupNotice = backup.notice;
  }

  const hydrated: HydrationResult = await hydrateArmies(
    parsed.armies.map(legacyArmyToStored),
    load
  );
  const losses: ChoiceLoss[] = parsed.armies.flatMap((legacy: Army, index: number) =>
    compareArmyChoices(legacy, hydrated.armies[index], hydrated.failedRosters)
  );
  const lossless: boolean = parsed.lossy === 0 && losses.length === 0;

  // Another tab may have migrated, or saved, while the rosters loaded: never write over it.
  if (restarts < MAX_RESTARTS && storage.getItem(ARMIES_V2_KEY) !== null) {
    return loadAttempt(storage, load, restarts + 1);
  }

  const json: string = serializeStoredArmies(hydrated.armies);
  let written = false;
  let writeFailed = false;
  try {
    storage.setItem(ARMIES_V2_KEY, json);
    written = storage.getItem(ARMIES_V2_KEY) === json;
  } catch (error) {
    console.error('Failed to write armies-v2 while migrating:', error);
    writeFailed = true;
  }

  if (lossless && written) {
    // Only now, with the new copy read back equal, may the old one go. Skip it if an old build
    // changed it meanwhile.
    try {
      if (storage.getItem(ARMIES_KEY) === legacyText) storage.removeItem(ARMIES_KEY);
    } catch (error) {
      console.error('Could not remove the old armies copy after migrating:', error);
    }
  }

  const lossNotice: string | null = lossless
    ? null
    : describeMigrationLosses(losses, hydrated.failedRosters);
  return {
    armies: hydrated.armies,
    notice: joinNotices([backupNotice, lossNotice]),
    saveBlocked: false,
    readOnly: false,
    oldCopyKept: !lossless && !writeFailed,
    saveError: writeFailed ? MIGRATION_SAVE_FAILED_MESSAGE : null,
    pendingOldCopyRemoval: lossless && writeFailed ? legacyText : null,
  };
};

const loadAttempt = async (
  storage: Storage,
  load: RosterLoad,
  restarts: number
): Promise<LoadOutcome> => {
  try {
    let v2Text: string | null;
    let legacyText: string | null;
    try {
      v2Text = storage.getItem(ARMIES_V2_KEY);
      legacyText = v2Text === null ? storage.getItem(ARMIES_KEY) : null;
    } catch (error) {
      console.error('Could not read armies from localStorage:', error);
      return blockedOutcome(
        'Your stored armies could not be read. Nothing will be saved until you reload.'
      );
    }
    if (v2Text !== null) return await loadStoredV2(storage, v2Text, load);
    if (legacyText === null) return emptyOutcome();
    return await migrateLegacy(storage, legacyText, load, restarts);
  } catch (error) {
    // Never fall through to an empty, saveable list: it would overwrite stored data.
    console.error('Could not load armies:', error);
    return blockedOutcome(
      'Your saved armies could not be loaded. Nothing will be saved until you reload the page.'
    );
  }
};

/**
 * Loads armies from a Storage, always from its current contents (task 6.19d):
 * 1. `armies-v2` exists: read it (`parseStoredEnvelope`) and hydrate it from current faction
 *    data. `armies` is ignored completely. A `schemaVersion` above ours blocks saving; text that
 *    is unreadable or partly dropped is copied to a NEW backup key first (existing backups are
 *    never overwritten; an identical one is reused), and if that fails `saveBlocked` and `readOnly` are set and the readable armies are returned
 *    for display only (task 8.31).
 * 2. Else `armies` exists: migrate it (`migrateLegacy`).
 * 3. Else the list is empty.
 * `load` is the roster loader (the cached `loadRoster` by default); a test passes its own.
 */
export const loadArmiesFromStorage = (
  storage: Storage,
  load: RosterLoad = loadRoster
): Promise<LoadOutcome> => loadAttempt(storage, load, 0);

/**
 * Writes armies as the `armies-v2` envelope of references (never `armies`) unless storage already
 * holds the same text (avoids needless writes and cross-tab event ping-pong). Returns an error
 * message on failure, otherwise null.
 */
export const saveArmiesToStorage = (storage: Storage, armies: Army[]): string | null => {
  try {
    const json = serializeStoredArmies(armies);
    if (storage.getItem(ARMIES_V2_KEY) !== json) storage.setItem(ARMIES_V2_KEY, json);
    return null;
  } catch (error) {
    console.error('Failed to save armies to localStorage:', error);
    return SAVE_FAILED_MESSAGE;
  }
};

/** One backup of unreadable stored armies (`armies-unreadable-backup-<time>`), as the Profile tab lists it. */
export interface BackupInfo {
  /** The storage key. */
  key: string;
  /** When the backup was made, as an ISO time read from the key, or null if the key has none. */
  savedAt: string | null;
  /** The length of the backed-up text, in characters. */
  size: number;
}

const BACKUP_KEY_TIME =
  /^armies-unreadable-backup-(\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}\.\d{3}Z)(?:-\d+)?$/;

const isBackupKey = (key: string): boolean => key.startsWith(ARMIES_BACKUP_PREFIX);

/** The time in a backup key (see `newBackupKey`), or null when the key has none or it is not a real date. */
const backupTime = (key: string): string | null => {
  const iso = BACKUP_KEY_TIME.exec(key)?.[1];
  return iso !== undefined && !Number.isNaN(Date.parse(iso)) ? iso : null;
};

/**
 * Every backup in storage, newest first (a key with no readable time goes last, by key).
 * Never throws: storage that can't be read gives an empty list. Backups are never pruned
 * automatically (owner decision 2026-12-16); the Profile tab lists them for download or delete.
 */
export const listBackups = (storage: Storage): BackupInfo[] => {
  try {
    const keys: string[] = [];
    for (let i = 0; i < storage.length; i++) {
      const key = storage.key(i);
      if (key !== null && isBackupKey(key)) keys.push(key);
    }
    return keys
      .map((key: string): BackupInfo => {
        const savedAt = backupTime(key);
        return { key, savedAt, size: (storage.getItem(key) ?? '').length };
      })
      .sort((a: BackupInfo, b: BackupInfo) => {
        if (a.savedAt !== null && b.savedAt !== null && a.savedAt !== b.savedAt) {
          return a.savedAt < b.savedAt ? 1 : -1;
        }
        if ((a.savedAt === null) !== (b.savedAt === null)) return a.savedAt === null ? 1 : -1;
        return a.key < b.key ? -1 : a.key > b.key ? 1 : 0;
      });
  } catch {
    return [];
  }
};

/** The raw text of one backup, for the Download button; null if the key is not a backup or can't be read. */
export const readBackup = (storage: Storage, key: string): string | null => {
  if (!isBackupKey(key)) return null;
  try {
    return storage.getItem(key);
  } catch {
    return null;
  }
};

/**
 * Removes one backup. Refuses any key that is not a backup (so it can never remove the armies or
 * the theme) and returns a message instead of throwing; null means it was removed.
 */
export const deleteBackup = (storage: Storage, key: string): string | null => {
  if (!isBackupKey(key)) return 'That is not a backup, so it was not deleted.';
  try {
    storage.removeItem(key);
    return null;
  } catch (error) {
    console.error('Failed to remove a backup:', error);
    return 'The backup could not be deleted (storage may be blocked).';
  }
};

/**
 * Removes the legacy `armies` key: the "Delete old copy" button, and "delete all armies".
 * Returns an error message if the browser refused, otherwise null. Never touches `armies-v2`.
 */
export const deleteLegacyArmies = (storage: Storage): string | null => {
  try {
    storage.removeItem(ARMIES_KEY);
    return null;
  } catch (error) {
    console.error('Failed to remove the old armies copy:', error);
    return 'The old copy of your armies could not be deleted (storage may be blocked).';
  }
};

/**
 * Finishes a lossless migration whose own `armies-v2` write was refused (`pendingOldCopyRemoval`),
 * after a later save has written v2: removes `armies` if it is still exactly `legacyText` and
 * `armies-v2` now reads back clean. Returns true when it removed it. Anything else keeps it.
 */
export const finishRefusedMigration = (storage: Storage, legacyText: string): boolean => {
  try {
    if (storage.getItem(ARMIES_KEY) !== legacyText) return false;
    const v2Text = storage.getItem(ARMIES_V2_KEY);
    if (v2Text === null) return false;
    const result = parseStoredEnvelope(v2Text, assignArmyIds);
    if (result.status !== 'ok' || result.lossy !== 0) return false;
    storage.removeItem(ARMIES_KEY);
    return true;
  } catch (error) {
    console.error('Could not finish removing the old armies copy:', error);
    return false;
  }
};

/**
 * Should a `storage` event make the app reload its armies? `key` is the event's key (null when
 * storage was cleared). `armies-v2` always counts; the legacy `armies` only while no
 * `armies-v2` exists, since it is ignored once v2 exists.
 */
export const shouldReloadOnStorageEvent = (key: string | null, hasV2: boolean): boolean =>
  key === null || key === ARMIES_V2_KEY || (key === ARMIES_KEY && !hasV2);

/**
 * `shouldReloadOnStorageEvent` for a live `storage` event: reads whether `armies-v2` exists
 * itself, so a component never touches the army keys. Returns false if storage can't be read.
 */
export const shouldReloadForStorageEvent = (storage: Storage, key: string | null): boolean => {
  let hasV2: boolean;
  try {
    hasV2 = storage.getItem(ARMIES_V2_KEY) !== null;
  } catch {
    return false;
  }
  return shouldReloadOnStorageEvent(key, hasV2);
};

/**
 * The size, in characters, of a legacy `armies` copy that is kept next to `armies-v2` (a lossy
 * migration keeps it as a backup), or null when there is no such copy: `armies-v2` must exist
 * too, since without it `armies` is just unmigrated data. Read from storage on every call, so
 * it stays true after the migration notice is gone. Null when storage can't be read.
 */
export const retainedLegacyCopySize = (storage: Storage): number | null => {
  try {
    if (storage.getItem(ARMIES_V2_KEY) === null) return null;
    const legacy = storage.getItem(ARMIES_KEY);
    return legacy === null ? null : legacy.length;
  } catch {
    return null;
  }
};

/** True when an old-format `armies` copy is kept next to `armies-v2` (see `retainedLegacyCopySize`). */
export const hasRetainedLegacyCopy = (storage: Storage): boolean =>
  retainedLegacyCopySize(storage) !== null;
