import React from 'react';
import { ModelGroup, Unit } from '../types/army';
import {
  calculateUnitPoints,
  getSafeUnitPoints,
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

  // Legacy fallback composition, keyed by Profile name (pre Task 6.4 data).
  const legacyComposition = unit.composition || {};
  if (!modelGroups && Object.keys(legacyComposition).length === 0 && unit.profiles) {
    unit.profiles.forEach((p) => {
      legacyComposition[p.name] = p.minQuantity;
    });
  }

  const handleModelGroupChange = (group: ModelGroup, delta: number) => {
    // Derive `current` from the latest committed unit (prevUnit), not the
    // `modelGroupComposition` closed over from this render's `unit` prop —
    // otherwise clicks that land before a render round-trip read stale data
    // and get silently dropped.
    onUpdate((prevUnit) => {
      const prevComposition = normalizeModelGroupComposition(prevUnit, prevUnit.composition);
      const current = prevComposition[group.id] ?? group.minQuantity;
      let next = Math.max(group.minQuantity, Math.min(group.maxQuantity, current + delta));

      if (next > current) {
        // Defect 3 fix: never let an increment push the unit's TOTAL model
        // count above its `pointTiers`-derived ceiling, even though this
        // group's own `maxQuantity` would otherwise allow it (see
        // `getUnitModelCeiling` for why per-group maxima alone aren't a
        // reliable cap).
        const ceiling = getUnitModelCeiling(prevUnit);
        if (ceiling !== undefined) {
          const totalOtherGroups = Object.entries(prevComposition).reduce(
            (sum, [id, count]) => (id === group.id ? sum : sum + count),
            0
          );
          next = Math.min(next, Math.max(current, ceiling - totalOtherGroups));
        }
      }

      const newComposition = { ...prevComposition, [group.id]: next };
      const updatedUnit: Unit = { ...prevUnit, composition: newComposition };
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
      const prevLegacyComposition = prevUnit.composition || {};
      const current = prevLegacyComposition[profileName] || min;
      const next = Math.max(min, Math.min(max, current + delta));

      const newComposition = { ...prevLegacyComposition, [profileName]: next };
      const updatedUnit: Unit = { ...prevUnit, composition: newComposition };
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
