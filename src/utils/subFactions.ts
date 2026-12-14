import { Army } from '../types/army';
import { SUB_FACTIONS } from '../data/subFactions';
import { FACTION_DETACHMENTS } from '../data/detachments';

const has = (record: Record<string, unknown>, key: string): boolean =>
  Object.prototype.hasOwnProperty.call(record, key);

/** The sub-factions of a faction, or an empty list if it has none. */
export const getSubFactions = (faction: string): string[] =>
  has(SUB_FACTIONS, faction) ? SUB_FACTIONS[faction] : [];

/** True if `subFaction` is a known sub-faction of `faction`. */
export const isSubFactionOf = (faction: string, subFaction: string): boolean =>
  getSubFactions(faction).includes(subFaction);

/** The parent faction of a sub-faction name (e.g. "Blood Angels" -> "Space Marines"), if any. */
export const getParentFaction = (name: string): string | undefined =>
  Object.keys(SUB_FACTIONS).find((parent) => SUB_FACTIONS[parent].includes(name));

export interface FactionSelection {
  faction: string;
  subFaction?: string;
}

/**
 * Maps a legacy `{ faction: 'Blood Angels' }` to `{ faction: 'Space Marines', subFaction:
 * 'Blood Angels' }`. Anything else (a normal faction, an unknown faction, an already
 * migrated army) is returned unchanged.
 */
export const resolveFactionSelection = (faction: string, subFaction?: string): FactionSelection => {
  const parent = getParentFaction(faction);
  if (parent !== undefined) return { faction: parent, subFaction: faction };
  return subFaction === undefined ? { faction } : { faction, subFaction };
};

/** Detachments offered for a faction plus, if set, its sub-faction's own (no duplicates). */
export const getDetachmentOptions = (faction: string, subFaction?: string): string[] => {
  const own = has(FACTION_DETACHMENTS, faction) ? FACTION_DETACHMENTS[faction] : [];
  const sub =
    subFaction !== undefined && has(FACTION_DETACHMENTS, subFaction)
      ? FACTION_DETACHMENTS[subFaction]
      : [];
  return [...own, ...sub.filter((det) => !own.includes(det))];
};

/** Name of the roster to load: the sub-faction when valid, otherwise the faction. */
export const getRosterName = (faction: string, subFaction?: string): string =>
  subFaction !== undefined && isSubFactionOf(faction, subFaction) ? subFaction : faction;

/**
 * Whether a catalogue unit belongs to the army's roster: the sub-faction's when a valid one
 * is set (its composed roster is stamped with the chapter name), otherwise the faction's.
 */
export const unitMatchesArmy = (
  unitFaction: string,
  faction: string,
  subFaction?: string
): boolean =>
  subFaction !== undefined && isSubFactionOf(faction, subFaction)
    ? unitFaction === subFaction
    : unitFaction === faction;

/** Migrates a legacy saved army (chapter as `faction`) to the sub-faction shape. */
export const migrateLegacyArmy = (army: Army): Army => {
  if (typeof army !== 'object' || army === null || typeof army.faction !== 'string') return army;
  const parent = getParentFaction(army.faction);
  if (parent === undefined) return army;
  return { ...army, faction: parent, subFaction: army.faction };
};

export interface FactionFormValue {
  faction: string;
  subFaction?: string;
  detachment: string;
}

/** Changing faction clears the sub-faction and the detachment. */
export const changeFaction = (faction: string): FactionFormValue => ({
  faction,
  detachment: '',
});

/** Changing sub-faction (empty = None) clears the detachment if it is no longer offered. */
export const changeSubFaction = (value: FactionFormValue, subFaction: string): FactionFormValue => {
  const next: string | undefined = subFaction === '' ? undefined : subFaction;
  const offered = getDetachmentOptions(value.faction, next);
  return {
    faction: value.faction,
    ...(next === undefined ? {} : { subFaction: next }),
    detachment: offered.includes(value.detachment) ? value.detachment : '',
  };
};

/** Display label: "Space Marines — Blood Angels" when a sub-faction is set. */
export const formatFactionLabel = (army: Pick<Army, 'faction' | 'subFaction'>): string =>
  army.subFaction && isSubFactionOf(army.faction, army.subFaction)
    ? `${army.faction} — ${army.subFaction}`
    : army.faction;
