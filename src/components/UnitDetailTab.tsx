import React, { useMemo } from 'react';
import { Unit } from '../types/army';
import {
  applyLegacyProfileDelta,
  calculateUnitPoints,
  getSafeUnitPoints,
} from '../utils/unitUtils';
import UnitStatsCard from './UnitStatsCard';
import UnitCompositionSection from './UnitCompositionSection';
import UnitModelsSection from './UnitModelsSection';
import UnitAbilitiesSection from './UnitAbilitiesSection';
import { getTypeLabels } from '../utils/typeLabels';
import { getHeaderReasons } from '../utils/typeReasons';
import {
  applyTypeCountChange,
  applyTypeItemChange,
  applyTypeWargearChange,
  getUnitTypeView,
  getUnitTypeWarnings,
} from '../utils/unitTypeWargear';
import type { WargearAction } from '../utils/wargearSelection';

interface UnitDetailTabProps {
  unit: Unit;
  onBack: () => void;
  // Functional updater rather than a plain Unit: the caller resolves this
  // against the latest committed unit state (not a snapshot captured at
  // render time), so rapid successive calls all apply instead of racing
  // against a stale `unit` prop and silently dropping updates.
  onUpdate: (update: (prevUnit: Unit) => Unit) => void;
}

export default function UnitDetailTab({ unit, onBack, onUpdate }: UnitDetailTabProps) {
  // The type screen's data, built once per unit object and shared by every block (one view can
  // take ~11 ms on a heavily edited unit, so rows never build their own). Before the early return:
  // hooks run on every render. A stand-in or legacy unit gets empty results.
  const typeViews = useMemo(() => getUnitTypeView(unit), [unit]);
  const typeLabels = useMemo(() => getTypeLabels(unit), [unit]);
  const typeWarnings = useMemo(() => getUnitTypeWarnings(unit), [unit]);
  const typeReasons = useMemo(() => getHeaderReasons(unit, typeViews), [unit, typeViews]);

  // A stand-in for a datasheet that is not available (task 6.19): there are no stats or
  // composition to show or edit. Its stored choices are kept; Back, delete and duplicate still work.
  if (unit.missingDatasheet === true) {
    return (
      <div className="px-4 py-2 space-y-4">
        <button
          onClick={onBack}
          className="px-4 py-2 bg-gray-600 text-white rounded hover:bg-gray-700 shadow-md border border-gray-700"
        >
          Back to Roster
        </button>
        <div
          role="status"
          className="rounded bg-gray-100 dark:bg-gray-800 p-4 text-sm text-gray-900 dark:text-white"
        >
          <p className="font-bold mb-2">{unit.name}</p>
          <p>
            Datasheet unavailable; not counted in points. This unit&apos;s datasheet could not be
            found in the current data, so its stats and composition can&apos;t be shown. Your
            choices for it are kept. If the data failed to load, reload the page to try again.
          </p>
        </div>
      </div>
    );
  }

  const modelGroups =
    unit.modelGroups && Object.keys(unit.modelGroups).length > 0 ? unit.modelGroups : null;

  // Legacy fallback composition, keyed by Profile name (pre Task 6.4 data).
  // A copy: the legacy fallback below fills in missing profiles, and writing into `unit.composition`
  // itself would write into the unit's state during render (and, for an added unit that still
  // shares its catalogue entry's composition, into the cached datasheet).
  const legacyComposition: Record<string, number> = { ...(unit.composition || {}) };
  if (!modelGroups && Object.keys(legacyComposition).length === 0 && unit.profiles) {
    unit.profiles.forEach((p) => {
      legacyComposition[p.name] = p.minQuantity;
    });
  }

  const handleCompositionChange = (
    profileName: string,
    delta: number,
    min: number,
    max: number
  ) => {
    onUpdate((prevUnit) => {
      const updatedUnit: Unit = {
        ...prevUnit,
        composition: applyLegacyProfileDelta(prevUnit, profileName, delta, min, max),
      };
      updatedUnit.totalPoints = calculateUnitPoints(updatedUnit, updatedUnit.selectedOptions);
      return updatedUnit;
    });
  };

  // Clicks go through the type wrappers, derived from the latest committed unit (prevUnit), never
  // this render's `unit`, so clicks that land before a re-render aren't dropped. An item or
  // choice click keeps the price; the header counter reprices (the wrappers set totalPoints).
  const handleItemChange = (typeId: string, itemKey: string, action: 'add' | 'remove') =>
    onUpdate((prevUnit) => applyTypeItemChange(prevUnit, typeId, itemKey, action));
  const handleCountChange = (typeId: string, delta: number) =>
    onUpdate((prevUnit) => applyTypeCountChange(prevUnit, typeId, delta));
  const handleGroupChange = (typeId: string, optionId: string, action: WargearAction) =>
    onUpdate((prevUnit) => applyTypeWargearChange(prevUnit, typeId, optionId, action));

  const handleLegacyQuantityChange = (delta: number) => {
    onUpdate((prevUnit) => {
      const current = prevUnit.quantity || 1;
      const next = Math.max(1, current + delta);
      const updatedUnit: Unit = { ...prevUnit, quantity: next };
      updatedUnit.totalPoints = calculateUnitPoints(updatedUnit, updatedUnit.selectedOptions);
      return updatedUnit;
    });
  };

  return (
    <div className="relative pb-4">
      {/* Static Background at the very top */}
      <div className="absolute top-0 left-0 right-0 h-14 bg-gray-900 border-b border-gray-700 z-0"></div>

      <div className="sticky top-0 z-40 px-4 py-2 flex justify-between items-center pointer-events-none mb-4">
        <button
          onClick={onBack}
          className="pointer-events-auto px-4 py-2 bg-gray-600 text-white rounded hover:bg-gray-700 shadow-md border border-gray-700"
        >
          Back to Roster
        </button>
        <span className="pointer-events-auto px-3 py-2 rounded text-sm font-bold shadow-md border border-gray-700 bg-gray-800 text-white">
          {getSafeUnitPoints(unit)} pts
        </span>
      </div>

      <div className="px-4 relative z-10 space-y-4">
        <UnitStatsCard unit={unit} modelGroups={modelGroups} typeLabels={typeLabels} />

        {modelGroups ? (
          <UnitModelsSection
            views={typeViews}
            labels={typeLabels}
            reasons={typeReasons}
            warnings={typeWarnings}
            totalPoints={getSafeUnitPoints(unit)}
            onItemChange={handleItemChange}
            onCountChange={handleCountChange}
            onGroupChange={handleGroupChange}
          />
        ) : (
          <UnitCompositionSection
            unit={unit}
            legacyComposition={legacyComposition}
            onCompositionChange={handleCompositionChange}
            onLegacyQuantityChange={handleLegacyQuantityChange}
          />
        )}

        {/* Abilities Accordion */}
        {unit.abilities && unit.abilities.length > 0 && (
          <UnitAbilitiesSection abilities={unit.abilities} />
        )}
      </div>
    </div>
  );
}
