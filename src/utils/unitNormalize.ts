import { Unit } from '../types/army';
import { calculateUnitPoints, normalizeModelGroupComposition } from './unitUtils';
import { isValidPoints } from './armyDefinitions';

export interface NormalizedUnit {
  unit: Unit;
  /** True when the stored composition was changed (e.g. raised to the unit minimum). */
  recomposed: boolean;
  /** True when a stored `totalPoints` was stale or missing and was recalculated. */
  repriced: boolean;
}

const isRecord = (value: unknown): value is Record<string, unknown> =>
  typeof value === 'object' && value !== null && !Array.isArray(value);

/** Every model group is a record with finite min/max, so normalising it cannot throw. */
const hasUsableModelGroups = (unit: Unit): boolean => {
  const groups: unknown = unit.modelGroups;
  if (!isRecord(groups) || Object.keys(groups).length === 0) return false;
  return Object.values(groups).every(
    (g) =>
      isRecord(g) &&
      typeof g.minQuantity === 'number' &&
      Number.isFinite(g.minQuantity) &&
      typeof g.maxQuantity === 'number' &&
      Number.isFinite(g.maxQuantity)
  );
};

const sameCounts = (a: Record<string, number> | undefined, b: Record<string, number>): boolean => {
  if (!a) return false;
  const keys = Object.keys(b);
  return Object.keys(a).length === keys.length && keys.every((k) => a[k] === b[k]);
};

/**
 * Brings a unit read from storage or an import in line with the current rules,
 * losing nothing: the composition is clamped and raised to the unit's minimum
 * size, then `totalPoints` is recalculated so a stale price cannot survive.
 * Units too malformed to price safely are returned untouched, and so is a
 * `missingDatasheet` stand-in.
 */
export const normalizeStoredUnit = (unit: Unit): NormalizedUnit => {
  // A stand-in for a missing datasheet (6.19c) has no model groups and no price: leave it as it is.
  if (unit.missingDatasheet === true) return { unit, recomposed: false, repriced: false };
  let next = unit;
  let recomposed = false;
  if (hasUsableModelGroups(unit)) {
    const composition = normalizeModelGroupComposition(unit, unit.composition);
    if (!sameCounts(unit.composition, composition)) {
      next = { ...next, composition };
      recomposed = true;
    }
  }
  let repriced = false;
  const selected: unknown = next.selectedOptions;
  if (Array.isArray(next.options) && (selected === undefined || Array.isArray(selected))) {
    try {
      const total = calculateUnitPoints(next, selected === undefined ? [] : next.selectedOptions);
      if (isValidPoints(total) && total !== next.totalPoints) {
        next = { ...next, totalPoints: total };
        repriced = true;
      }
    } catch {
      // Unpriceable legacy data keeps whatever total it had.
    }
  }
  return { unit: next, recomposed, repriced };
};
