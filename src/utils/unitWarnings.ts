import type { Unit } from '../types/army';
import { getModelGroupBounds, getTierGroupMax, normalizeModelGroupComposition } from './unitUtils';
import { getWargearWarnings } from './wargearSelection';

/**
 * What is over a limit or still to be chosen on an army unit (task 6.9b), as short sentences, for
 * the unit screen and the badge on its row in the army list. Never blocks anything. Empty for a
 * `missingDatasheet` stand-in and for a unit without model groups.
 *
 * - **Models:** a ModelGroup with more models than its effective maximum, or fewer than its
 *   effective minimum (`getModelGroupBounds`), e.g. two Sternguard special-weapon veterans in a
 *   9-model squad. A count that one of the unit's priced tiers has itself is not over (Sanctifiers).
 * - **Wargear:** unpicked required choices and counts over a limit (`getWargearWarnings`).
 */
export const getUnitWarnings = (unit: Unit): string[] => {
  if (unit.missingDatasheet === true || unit.modelGroups === undefined) return [];
  const composition = normalizeModelGroupComposition(unit, unit.composition);
  const warnings: string[] = [];
  Object.values(unit.modelGroups).forEach((group) => {
    const count = composition[group.id] ?? 0;
    const bounds = getModelGroupBounds(unit, group, composition);
    if (count > bounds.max && count > getTierGroupMax(unit, group.id)) {
      warnings.push(`${group.name}: ${count} models, over its limit of ${bounds.max}`);
    } else if (count < bounds.min) {
      warnings.push(`${group.name}: ${count} models, below its minimum of ${bounds.min}`);
    }
  });
  warnings.push(...getWargearWarnings(unit, composition, unit.wargear));
  return warnings;
};
