import { Army, Unit } from '../types/army';
import { ensureUniqueUnitIds } from './armyUnitIds';
import { isSubFactionOf, migrateLegacyArmy } from './subFactions';

export const ARMIES_KEY = 'armies';
export const ARMIES_BACKUP_KEY = 'armies-unreadable-backup';

export interface LoadedArmies {
  armies: Army[];
  /** True when the stored value could not be used as a list at all (not an array or bad JSON). */
  unreadable: boolean;
  warnings: string[];
}

const isRecord = (value: unknown): value is Record<string, unknown> =>
  typeof value === 'object' && value !== null && !Array.isArray(value);

const isUnitLike = (value: unknown): value is Unit =>
  isRecord(value) && typeof value.id === 'string' && typeof value.name === 'string';

const readUnits = (value: unknown, label: string, warnings: string[]): Unit[] => {
  if (!Array.isArray(value)) return [];
  const units = value.filter(isUnitLike);
  if (units.length !== value.length) {
    warnings.push(`${label}: dropped ${value.length - units.length} malformed unit(s).`);
  }
  return units;
};

/** Builds a clean army from a stored entry, or null if it has no usable shape. */
const sanitizeArmy = (entry: unknown, index: number, warnings: string[]): Army | null => {
  if (!isRecord(entry) || typeof entry.armyName !== 'string' || typeof entry.faction !== 'string') {
    warnings.push(`Stored army #${index + 1} is malformed and was dropped.`);
    return null;
  }
  const label = `Army "${entry.armyName}"`;
  const base: Army = {
    armyName: entry.armyName,
    faction: entry.faction,
    detachment: typeof entry.detachment === 'string' ? entry.detachment : '',
    points: typeof entry.points === 'number' && Number.isFinite(entry.points) ? entry.points : 0,
    characters: readUnits(entry.characters, label, warnings),
    battleline: readUnits(entry.battleline, label, warnings),
    dedicatedTransports: readUnits(entry.dedicatedTransports, label, warnings),
    otherDatasheets: readUnits(entry.otherDatasheets, label, warnings),
    alliedUnits: readUnits(entry.alliedUnits, label, warnings),
  };
  if (typeof entry.subFaction === 'string') base.subFaction = entry.subFaction;
  else if (entry.subFaction !== undefined) warnings.push(`${label}: invalid subFaction dropped.`);

  // Chapters used to be top-level factions: migrate to Space Marines + sub-faction.
  const migrated = migrateLegacyArmy(base);
  const { subFaction, ...rest } = migrated;
  let army: Army = migrated;
  if (subFaction !== undefined && !isSubFactionOf(migrated.faction, subFaction)) {
    warnings.push(
      `${label}: "${subFaction}" is not a sub-faction of ${migrated.faction}; dropped.`
    );
    army = rest;
  }
  return ensureUniqueUnitIds(army);
};

/** Pure: turns the raw stored string into a safe army list. Never throws. */
export const parseStoredArmies = (raw: string | null): LoadedArmies => {
  if (raw === null || raw === '') return { armies: [], unreadable: false, warnings: [] };
  let parsed: unknown;
  try {
    parsed = JSON.parse(raw);
  } catch {
    return { armies: [], unreadable: true, warnings: ['Stored armies are not valid JSON.'] };
  }
  if (!Array.isArray(parsed)) {
    return { armies: [], unreadable: true, warnings: ['Stored armies are not a list.'] };
  }
  const warnings: string[] = [];
  const armies: Army[] = [];
  parsed.forEach((entry, index) => {
    const army = sanitizeArmy(entry, index, warnings);
    if (army !== null) armies.push(army);
  });
  return { armies, unreadable: false, warnings };
};

/**
 * Loads armies from a Storage. An unreadable value is copied to a backup key and logged
 * before an empty list is returned, so it is never silently destroyed.
 */
export const loadArmiesFromStorage = (storage: Storage, raw?: string | null): Army[] => {
  let source: string | null;
  try {
    source = raw !== undefined ? raw : storage.getItem(ARMIES_KEY);
  } catch (error) {
    console.error('Could not read armies from localStorage:', error);
    return [];
  }
  const result = parseStoredArmies(source);
  if (result.unreadable && source !== null) {
    try {
      storage.setItem(ARMIES_BACKUP_KEY, source);
    } catch (error) {
      console.error('Could not back up unreadable stored armies:', error);
    }
    console.error(`Stored armies were unreadable; backed up to "${ARMIES_BACKUP_KEY}".`);
  }
  result.warnings.forEach((warning) => console.warn(warning));
  return result.armies;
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
    return 'Your armies could not be saved to this browser (storage may be full or blocked). Changes will be lost when you close the page; export your armies to keep them.';
  }
};
