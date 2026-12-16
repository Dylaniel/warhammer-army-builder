import React from 'react';
import { ModelGroup, Unit } from '../types/army';
import {
  applyLegacyProfileDelta,
  applyModelGroupDelta,
  calculateUnitPoints,
  getSafeUnitPoints,
  getUnitMinModels,
  getUnitModelCeiling,
  normalizeModelGroupComposition,
} from '../utils/unitUtils';
import UnitStatsCard from './UnitStatsCard';
import UnitCompositionSection from './UnitCompositionSection';
import UnitWargearSection from './UnitWargearSection';
import UnitAbilitiesSection from './UnitAbilitiesSection';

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

  // Task 6.4 schema: composition normalized against this unit's modelGroups.
  // normalizeModelGroupComposition defensively drops unknown/stale keys
  // (e.g. an older army saved with composition keyed by legacy Profile name)
  // so a mismatched localStorage army can never crash this screen.
  const modelGroupComposition = modelGroups
    ? normalizeModelGroupComposition(unit, unit.composition)
    : {};

  // Defect 3 fix: the unit's true model ceiling (from `pointTiers`, not the
  // uncapped sum of each group's own `maxQuantity`) and whether the current
  // composition has already reached it, so every group's [+] disables once
  // the unit-wide total is maxed — see `getUnitModelCeiling`.
  const modelCeiling = modelGroups ? getUnitModelCeiling(unit) : undefined;
  const currentTotalModels = modelGroups
    ? Object.values(modelGroupComposition).reduce((sum, count) => sum + count, 0)
    : 0;
  const atUnitCeiling = modelCeiling !== undefined && currentTotalModels >= modelCeiling;

  const atUnitFloor = modelGroups ? currentTotalModels <= getUnitMinModels(unit) : false;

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

  const handleModelGroupChange = (group: ModelGroup, delta: number) => {
    // Derive from the latest committed unit (prevUnit), not this render's
    // `unit` prop, so clicks that land before a re-render aren't dropped.
    onUpdate((prevUnit) => {
      const updatedUnit: Unit = {
        ...prevUnit,
        composition: applyModelGroupDelta(prevUnit, group, delta),
      };
      updatedUnit.totalPoints = calculateUnitPoints(updatedUnit, updatedUnit.selectedOptions);
      return updatedUnit;
    });
  };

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
        <UnitStatsCard unit={unit} modelGroups={modelGroups} />

        {/* Unit Composition Accordion */}
        <UnitCompositionSection
          unit={unit}
          modelGroups={modelGroups}
          modelGroupComposition={modelGroupComposition}
          legacyComposition={legacyComposition}
          atUnitCeiling={atUnitCeiling}
          atUnitFloor={atUnitFloor}
          onModelGroupChange={handleModelGroupChange}
          onCompositionChange={handleCompositionChange}
          onLegacyQuantityChange={handleLegacyQuantityChange}
        />

        {/* Wargear Options Accordion */}
        <UnitWargearSection />

        {/* Abilities Accordion */}
        {unit.abilities && unit.abilities.length > 0 && (
          <UnitAbilitiesSection abilities={unit.abilities} />
        )}
      </div>
    </div>
  );
}
