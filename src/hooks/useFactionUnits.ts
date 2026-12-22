import { useState, useEffect, useMemo } from 'react';
import { ArmyEdition, Unit } from '../types/army';
import { getEdition } from '../editions/registry';
import { getRosterName } from '../utils/subFactions';
import { loadPickerUnits, rosterKey } from '../utils/rosterLoader';
import { dedupeIdenticalDatasheets } from '../utils/uniqueDatasheets';

interface UseFactionUnitsResult {
  /**
   * The picker's list: the roster with a datasheet identical to an earlier one (apart from `id`)
   * left out (task 8.20, `dedupeIdenticalDatasheets`). The cached roster keeps both ids, so this
   * is for choosing a unit to add, not for looking a unit up by id.
   */
  units: Unit[];
  loading: boolean;
  error: Error | null;
}

export function useFactionUnits(
  edition: ArmyEdition,
  armyFaction: string,
  subFaction?: string
): UseFactionUnitsResult {
  // A valid sub-faction (a chapter) loads its composed roster; otherwise the faction's own.
  const faction: string = getRosterName(armyFaction, subFaction, edition);
  const wanted: string = rosterKey(edition, faction);
  const [units, setUnits] = useState<Unit[]>([]);
  // Which edition and roster `units` belongs to, so a change of either never shows the old one.
  const [loadedFor, setLoadedFor] = useState<string | null>(null);
  const [loading, setLoading] = useState<boolean>(true);

  useEffect(() => {
    let isMounted = true;

    async function loadFactionData() {
      const loadedKey: string = rosterKey(edition, faction);
      if (!faction) {
        if (isMounted) {
          setUnits(getEdition(edition).genericUnits);
          setLoadedFor(loadedKey);
          setLoading(false);
        }
        return;
      }

      setLoading(true);

      // The faction's units (a chapter's composed) followed by the generic units, or just the
      // generic ones if they can't be loaded
      const rosterUnits: Unit[] = await loadPickerUnits(faction, edition);

      if (isMounted) {
        setUnits(rosterUnits);
        setLoadedFor(loadedKey);
        setLoading(false);
      }
    }

    loadFactionData();

    return () => {
      isMounted = false;
    };
  }, [edition, faction]);

  // Collapsed once per loaded roster, not on every render.
  const pickerUnits: Unit[] = useMemo(() => dedupeIdenticalDatasheets(units), [units]);

  const isCurrent: boolean = loadedFor === wanted;
  // A failed roster load is not an error state: the generic units are shown, as before.
  return { units: isCurrent ? pickerUnits : [], loading: loading || !isCurrent, error: null };
}
