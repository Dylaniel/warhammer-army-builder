import type { ArmyEdition, Unit } from '../types/army';
import { getEdition } from '../editions/registry';
import { getRosterName } from '../utils/subFactions';
import { loadPickerUnits, loadRoster, rosterKey } from '../utils/rosterLoader';
import type { RosterLoader, RosterRef } from '../utils/rosterLoader';

// The pure decisions behind `useFactionUnits`, which only wires React state to them.

/** Units together with the edition and roster they were loaded for (`rosterKey`). */
export interface LoadedUnits {
  key: string;
  units: Unit[];
}

export interface UseFactionUnitsResult {
  /**
   * The picker's list: the roster with a datasheet identical to an earlier one (apart from `id`)
   * left out (task 8.20, `dedupeIdenticalDatasheets`), as are the `inPlayOnly` datasheets
   * (`withoutInPlayOnly`). The cached roster keeps them all, so this is for choosing a unit to
   * add, not for looking a unit up by id.
   */
  units: Unit[];
  loading: boolean;
  error: Error | null;
}

/**
 * The roster the picker wants: a valid sub-faction (a chapter) has its own composed roster,
 * otherwise the faction's. No faction gives the empty name.
 */
export const pickerRoster = (
  edition: ArmyEdition,
  armyFaction: string,
  subFaction: string | undefined
): RosterRef => ({ edition, roster: getRosterName(armyFaction, subFaction, edition) });

/** What needs no load: with no faction, the edition's generic units. Otherwise null. */
export const unitsWithoutLoad = ({ edition, roster }: RosterRef): LoadedUnits | null =>
  roster ? null : { key: rosterKey(edition, roster), units: getEdition(edition).genericUnits };

/**
 * The roster's units (a chapter's composed) followed by the generic units, or just the generic
 * ones if they can't be loaded, all from the roster's edition.
 */
export const loadUnits = async (
  { edition, roster }: RosterRef,
  load: RosterLoader['loadRoster'] = loadRoster
): Promise<LoadedUnits> => ({
  key: rosterKey(edition, roster),
  units: await loadPickerUnits(roster, edition, load),
});

/**
 * What the hook returns. `pickerUnits` (made from `loaded.units`) are shown only if `loaded` is
 * for the wanted edition and roster, so a change of either never shows the old one, not even for
 * one render. A failed roster load is not an error state: the generic units are shown.
 */
export const viewPickerUnits = (
  { edition, roster }: RosterRef,
  loaded: LoadedUnits | null,
  pickerUnits: Unit[],
  loading: boolean
): UseFactionUnitsResult => {
  const isCurrent: boolean = loaded?.key === rosterKey(edition, roster);
  return { units: isCurrent ? pickerUnits : [], loading: loading || !isCurrent, error: null };
};
