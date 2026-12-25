import type { Unit } from '../types/army';
import { isValidQuantity, sanitizeWargear } from './storedArmyShape';
import { compositionsMatch, normalizeModelGroupComposition } from './unitUtils';
import { stripRedundantDefaults } from './wargearSelection';

/**
 * Whether an army unit holds choices that deleting it would lose (task 22.20; owner decision
 * 2026-12-23: a unit asks before it is deleted only then). True when it differs from what
 * `createArmyUnit` gives a freshly added one: model counts, wargear picks, a selected option,
 * the Warlord, a `quantity` other than 1; and always for a `missingDatasheet` stand-in, which
 * could not be added again. Picks and quantities are read as storage reads them.
 *
 * Model counts are compared per ModelGroup, not per model type: two groups of one type are
 * different loadouts, so a "+" then "-" that leaves a model on another group counts as changed.
 *
 * Never throws: a unit too malformed to judge counts as changed, so it is asked about.
 */
export const isUnitChanged = (unit: Unit): boolean => {
  try {
    if (unit.missingDatasheet === true || unit.isWarlord === true) return true;
    if (isValidQuantity(unit.quantity) && unit.quantity !== 1) return true;
    const options: unknown = unit.selectedOptions;
    if (Array.isArray(options) && options.some((id) => typeof id === 'string')) return true;
    const composition = normalizeModelGroupComposition(unit, unit.composition);
    const sanitizedWargear = sanitizeWargear(unit.wargear).wargear;
    if (stripRedundantDefaults(unit, composition, sanitizedWargear) !== undefined) return true;
    // Both are `{}` for a unit with no `modelGroups`, whose `composition` is not read.
    return !compositionsMatch(composition, normalizeModelGroupComposition(unit, undefined));
  } catch {
    return true;
  }
};
