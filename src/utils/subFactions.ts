import { Army, ArmyEdition } from '../types/army';
import { DEFAULT_LEGACY_EDITION, getEdition } from '../editions/registry';

// Every helper reads one edition's tables. Leaving the edition out means 10th.

const has = (record: Record<string, unknown>, key: string): boolean =>
  Object.prototype.hasOwnProperty.call(record, key);

/** The sub-factions of a faction, or an empty list if it has none. */
export const getSubFactions = (
  faction: string,
  edition: ArmyEdition = DEFAULT_LEGACY_EDITION
): string[] => {
  const { subFactions } = getEdition(edition);
  return has(subFactions, faction) ? subFactions[faction] : [];
};

/** True if `subFaction` is a known sub-faction of `faction`. */
export const isSubFactionOf = (
  faction: string,
  subFaction: string,
  edition: ArmyEdition = DEFAULT_LEGACY_EDITION
): boolean => getSubFactions(faction, edition).includes(subFaction);

/** The parent faction of a sub-faction name (e.g. "Blood Angels" -> "Space Marines"), if any. */
export const getParentFaction = (
  name: string,
  edition: ArmyEdition = DEFAULT_LEGACY_EDITION
): string | undefined => {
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
  subFaction?: string,
  edition: ArmyEdition = DEFAULT_LEGACY_EDITION
): FactionSelection => {
  const parent = getParentFaction(faction, edition);
  if (parent !== undefined) return { faction: parent, subFaction: faction };
  return subFaction === undefined ? { faction } : { faction, subFaction };
};

/** Detachments offered for a faction plus, if set, its sub-faction's own (no duplicates). */
export const getDetachmentOptions = (
  faction: string,
  subFaction?: string,
  edition: ArmyEdition = DEFAULT_LEGACY_EDITION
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
  subFaction?: string,
  edition: ArmyEdition = DEFAULT_LEGACY_EDITION
): string =>
  subFaction !== undefined && isSubFactionOf(faction, subFaction, edition) ? subFaction : faction;

/**
 * Whether a catalogue unit belongs to the army's roster: the sub-faction's when a valid one
 * is set (its composed roster is stamped with the chapter name), otherwise the faction's.
 */
export const unitMatchesArmy = (
  unitFaction: string,
  faction: string,
  subFaction?: string,
  edition: ArmyEdition = DEFAULT_LEGACY_EDITION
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
  edition: ArmyEdition = DEFAULT_LEGACY_EDITION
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
  army: Pick<Army, 'faction' | 'subFaction'>,
  edition: ArmyEdition = DEFAULT_LEGACY_EDITION
): string =>
  army.subFaction && isSubFactionOf(army.faction, army.subFaction, edition)
    ? `${army.faction} — ${army.subFaction}`
    : army.faction;
