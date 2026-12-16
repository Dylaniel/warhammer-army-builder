import { Army, Unit } from '../types/army';
import { generateArmyUnitId } from './unitUtils';

export type UnitCategory =
  | 'characters'
  | 'battleline'
  | 'dedicatedTransports'
  | 'otherDatasheets'
  | 'alliedUnits';

export const CATEGORIES: UnitCategory[] = [
  'characters',
  'battleline',
  'dedicatedTransports',
  'otherDatasheets',
  'alliedUnits',
];

/**
 * Gives every unit whose `id` was already used earlier in the same army a fresh
 * unique id (same format as units added through the UI). The first occurrence keeps
 * its id. Returns the same army object when nothing is duplicated.
 */
export const ensureUniqueUnitIds = (army: Army): Army => {
  const seen = new Set<string>();
  let changed = false;
  const fixed: Partial<Record<UnitCategory, Unit[]>> = {};

  for (const category of CATEGORIES) {
    fixed[category] = army[category].map((unit) => {
      if (!seen.has(unit.id)) {
        seen.add(unit.id);
        return unit;
      }
      let id = generateArmyUnitId(unit.id);
      while (seen.has(id)) id = generateArmyUnitId(unit.id);
      seen.add(id);
      changed = true;
      return { ...unit, id };
    });
  }

  return changed ? { ...army, ...fixed } : army;
};
