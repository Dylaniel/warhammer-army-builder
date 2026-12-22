import { Army, Unit } from '../types/army';
import { generateArmyUnitId, reserveArmyUnitIds } from './unitUtils';
import { CATEGORIES } from './armyDefinitions';
import type { UnitCategory } from './armyDefinitions';

// Re-exported for callers that work with unit ids; the definition is in `armyDefinitions.ts`.
export { CATEGORIES };
export type { UnitCategory };

/**
 * Gives every unit whose `id` is empty or only whitespace (it can't be opened: the army screen
 * treats "" as no selection), or was already used earlier in the same army, a fresh unique id
 * (`generateArmyUnitId`, as for units added through the UI). The first occurrence of a usable id
 * keeps it exactly. Every id in the army is reserved first, so a fresh one never takes an id a
 * later unit holds, and units added afterwards don't either. Returns the same army object when
 * nothing needed changing.
 */
export const ensureUniqueUnitIds = (army: Army): Army => {
  const seen = new Set<string>();
  let changed = false;
  const fixed: Partial<Record<UnitCategory, Unit[]>> = {};
  reserveArmyUnitIds(CATEGORIES.flatMap((category) => army[category].map((unit) => unit.id)));

  for (const category of CATEGORIES) {
    fixed[category] = army[category].map((unit) => {
      const usable = typeof unit.id === 'string' && unit.id.trim() !== '';
      if (usable && !seen.has(unit.id)) {
        seen.add(unit.id);
        return unit;
      }
      const id = generateArmyUnitId();
      seen.add(id);
      changed = true;
      return { ...unit, id };
    });
  }

  return changed ? { ...army, ...fixed } : army;
};
