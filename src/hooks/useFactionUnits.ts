import { useState, useEffect } from 'react';
import { Unit } from '../types/army';
import genericUnits from '../data/units.json';
import { getFactionDataSlug } from '../utils/unitUtils';
import { composeChapterRoster, getChapterOverlay } from '../utils/chapterRoster';

interface UseFactionUnitsResult {
  units: Unit[];
  loading: boolean;
  error: Error | null;
}

/** Faction JSON is generated to match `Unit`; the imported literal types are too wide to check structurally. */
const toUnits = (data: unknown): Unit[] => data as Unit[];

export function useFactionUnits(faction: string): UseFactionUnitsResult {
  const [units, setUnits] = useState<Unit[]>([]);
  const [loading, setLoading] = useState<boolean>(true);
  const [error, setError] = useState<Error | null>(null);

  useEffect(() => {
    let isMounted = true;

    async function loadFactionData() {
      if (!faction) {
        if (isMounted) {
          setUnits(genericUnits as Unit[]);
          setLoading(false);
        }
        return;
      }

      setLoading(true);
      setError(null);

      try {
        // Normalize the faction name to match the JSON file name (e.g., "T'au Empire" -> "t-au-empire")
        const normalizedFaction = getFactionDataSlug(faction);

        let factionUnits: Unit[] = [];
        try {
          const overlay = getChapterOverlay(faction);
          if (overlay !== undefined) {
            // Chapter: base roster minus units hidden for it, plus the chapter's own units
            const baseData = await import(
              `../data/factions-v3/${getFactionDataSlug(overlay.baseFaction)}.json`
            );
            const chapterData = await import(`../data/factions-v3/${normalizedFaction}.json`);
            factionUnits = composeChapterRoster(
              toUnits(baseData.default || baseData),
              toUnits(chapterData.default || chapterData),
              overlay.excludedBaseUnitIds,
              faction
            );
          } else if (normalizedFaction === 'space-marines') {
            // Fallback to static if dynamic is breaking Next.js client bundling
            const data = await import('../data/factions-v3/space-marines.json');
            factionUnits = toUnits(data.default || data);
          } else {
            const factionData = await import(`../data/factions-v3/${normalizedFaction}.json`);
            factionUnits = toUnits(factionData.default || factionData);
          }
        } catch (importError) {
          console.warn(`Could not load specific data for faction: ${faction}`, importError);
          // If the specific faction JSON doesn't exist, we fallback to just generics
        }

        if (isMounted) {
          // Merge specific faction units with the generic units
          setUnits([...factionUnits, ...(genericUnits as Unit[])]);
          setLoading(false);
        }
      } catch (err) {
        console.error('Error loading faction units:', err);
        if (isMounted) {
          setError(err instanceof Error ? err : new Error('Failed to load faction units'));
          setUnits(genericUnits as Unit[]); // Fallback to just generics
          setLoading(false);
        }
      }
    }

    loadFactionData();

    return () => {
      isMounted = false;
    };
  }, [faction]);

  return { units, loading, error };
}
