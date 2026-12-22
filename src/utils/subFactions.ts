import { Army, ArmyEdition } from '../types/army';
import { getEdition } from '../editions/registry';

// Every helper reads the tables of the edition it is given, normally the army's own.

const has = (record: Record<string, unknown>, key: string): boolean =>
  Object.prototype.hasOwnProperty.call(record, key);

/** The sub-factions of a faction, or an empty list if it has none. */
export const getSubFactions = (faction: string, edition: ArmyEdition): string[] => {
  const { subFactions } = getEdition(edition);
  return has(subFactions, faction) ? subFactions[faction] : [];
};

/** True if `subFaction` is a known sub-faction of `faction`. */
export const isSubFactionOf = (
  faction: string,
  subFaction: string,
  edition: ArmyEdition
): boolean => getSubFactions(faction, edition).includes(subFaction);

/** The parent faction of a sub-faction name (e.g. "Blood Angels" -> "Space Marines"), if any. */
export const getParentFaction = (name: string, edition: ArmyEdition): string | undefined => {
  const { subFactions } = getEdition(edition);
  return Object.keys(subFactions).find((parent) => subFactions[parent].includes(name));
};

export interface FactionSelection {
  faction: string;
  subFaction?: string;
}

/**
 * Maps a chapter given as the faction (`{ faction: 'Blood Angels' }`) to `{ faction: 'Space
 * Marines', subFaction: 'Blood Angels' }`. Anything else (a normal faction, an unknown faction,
 * one already in that shape) is returned unchanged.
 */
export const resolveFactionSelection = (
  faction: string,
  subFaction: string | undefined,
  edition: ArmyEdition
): FactionSelection => {
  const parent = getParentFaction(faction, edition);
  if (parent !== undefined) return { faction: parent, subFaction: faction };
  return subFaction === undefined ? { faction } : { faction, subFaction };
};

/** Detachments offered for a faction plus, if set, its sub-faction's own (no duplicates). */
export const getDetachmentOptions = (
  faction: string,
  subFaction: string | undefined,
  edition: ArmyEdition
): string[] => {
  const { detachments } = getEdition(edition);
  const own = has(detachments, faction) ? detachments[faction] : [];
  const sub =
    subFaction !== undefined && has(detachments, subFaction) ? detachments[subFaction] : [];
  return [...own, ...sub.filter((det) => !own.includes(det))];
};

/** Name of the roster to load: the sub-faction when valid, otherwise the faction. */
export const getRosterName = (
  faction: string,
  subFaction: string | undefined,
  edition: ArmyEdition
): string =>
  subFaction !== undefined && isSubFactionOf(faction, subFaction, edition) ? subFaction : faction;

/**
 * Whether a saved army's chapter can be checked: only against an edition that has factions. With
 * none, the stored chapter is taken as it is; dropping it would change what its units mean. A blank
 * one is never a chapter, in any edition.
 */
export const isStoredChapter = (
  faction: string,
  subFaction: string,
  edition: ArmyEdition
): boolean =>
  subFaction.trim() !== '' &&
  (getEdition(edition).factions.length === 0 || isSubFactionOf(faction, subFaction, edition));

/**
 * The roster a saved army's units have when they name none: `getRosterName`, with the chapter
 * judged by `isStoredChapter`.
 */
export const getStoredRosterName = (
  faction: string,
  subFaction: string | undefined,
  edition: ArmyEdition
): string =>
  subFaction !== undefined && isStoredChapter(faction, subFaction, edition) ? subFaction : faction;

/**
 * Whether a catalogue unit belongs to the army's roster: the sub-faction's when a valid one
 * is set (its composed roster is stamped with the chapter name), otherwise the faction's.
 */
export const unitMatchesArmy = (
  unitFaction: string,
  faction: string,
  subFaction: string | undefined,
  edition: ArmyEdition
): boolean =>
  subFaction !== undefined && isSubFactionOf(faction, subFaction, edition)
    ? unitFaction === subFaction
    : unitFaction === faction;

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
export const changeSubFaction = (
  value: FactionFormValue,
  subFaction: string,
  edition: ArmyEdition
): FactionFormValue => {
  const next: string | undefined = subFaction === '' ? undefined : subFaction;
  const offered = getDetachmentOptions(value.faction, next, edition);
  return {
    faction: value.faction,
    ...(next === undefined ? {} : { subFaction: next }),
    detachment: offered.includes(value.detachment) ? value.detachment : '',
  };
};

/** Display label: "Space Marines — Blood Angels" when a sub-faction is set. */
export const formatFactionLabel = (
  army: Pick<Army, 'faction' | 'subFaction' | 'edition'>
): string =>
  army.subFaction && isSubFactionOf(army.faction, army.subFaction, army.edition)
    ? `${army.faction} — ${army.subFaction}`
    : army.faction;
