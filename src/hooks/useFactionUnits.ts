import { useState, useEffect } from 'react';
import { Unit } from '../types/army';
import genericUnits from '../data/units.json';
import { getRosterName } from '../utils/subFactions';
import { loadRoster } from '../utils/rosterLoader';

interface UseFactionUnitsResult {
  units: Unit[];
  loading: boolean;
  error: Error | null;
}

export function useFactionUnits(armyFaction: string, subFaction?: string): UseFactionUnitsResult {
  // A valid sub-faction (a chapter) loads its composed roster; otherwise the faction's own.
  const faction: string = getRosterName(armyFaction, subFaction);
  const [units, setUnits] = useState<Unit[]>([]);
  // Which roster `units` belongs to, so a changed faction/sub-faction never shows the old one.
  const [loadedFor, setLoadedFor] = useState<string | null>(null);
  const [loading, setLoading] = useState<boolean>(true);

  useEffect(() => {
    let isMounted = true;

    async function loadFactionData() {
      if (!faction) {
        if (isMounted) {
          setUnits(genericUnits as Unit[]);
          setLoadedFor(faction);
          setLoading(false);
        }
        return;
      }

      setLoading(true);

      let rosterUnits: Unit[];
      try {
        // The faction's units (a chapter's composed) followed by the generic units
        rosterUnits = await loadRoster(faction);
      } catch (importError) {
        console.warn(`Could not load specific data for faction: ${faction}`, importError);
        // If the specific faction JSON doesn't exist, we fallback to just generics
        rosterUnits = genericUnits as Unit[];
      }

      if (isMounted) {
        setUnits(rosterUnits);
        setLoadedFor(faction);
        setLoading(false);
      }
    }

    loadFactionData();

    return () => {
      isMounted = false;
    };
  }, [faction]);

  const isCurrent: boolean = loadedFor === faction;
  // A failed roster load is not an error state: the generic units are shown, as before.
  return { units: isCurrent ? units : [], loading: loading || !isCurrent, error: null };
}
