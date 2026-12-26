import { useState, useEffect, useMemo } from 'react';
import { ArmyEdition, Unit } from '../types/army';
import { dedupeIdenticalDatasheets, withoutInPlayOnly } from '../utils/uniqueDatasheets';
import { loadUnits, pickerRoster, unitsWithoutLoad, viewPickerUnits } from './factionUnitsDecision';
import type { LoadedUnits, UseFactionUnitsResult } from './factionUnitsDecision';

const NO_UNITS: Unit[] = [];

export function useFactionUnits(
  edition: ArmyEdition,
  armyFaction: string,
  subFaction?: string
): UseFactionUnitsResult {
  const { roster } = pickerRoster(edition, armyFaction, subFaction);
  const [loaded, setLoaded] = useState<LoadedUnits | null>(null);
  const [loading, setLoading] = useState<boolean>(true);

  useEffect(() => {
    let isMounted = true;
    const show = (next: LoadedUnits): void => {
      if (!isMounted) return;
      setLoaded(next);
      setLoading(false);
    };

    const ready: LoadedUnits | null = unitsWithoutLoad({ edition, roster });
    if (ready) {
      show(ready);
    } else {
      setLoading(true);
      loadUnits({ edition, roster }).then(show);
    }

    return () => {
      isMounted = false;
    };
  }, [edition, roster]);

  // Collapsed once per loaded roster, not on every render.
  const units: Unit[] = loaded?.units ?? NO_UNITS;
  const pickerUnits: Unit[] = useMemo(
    () => withoutInPlayOnly(dedupeIdenticalDatasheets(units)),
    [units]
  );

  return viewPickerUnits({ edition, roster }, loaded, pickerUnits, loading);
}
