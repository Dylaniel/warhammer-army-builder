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
 * Gives every unit whose `id` is empty or only whitespace (it can't be opened: the army screen
 * treats "" as no selection), or was already used earlier in the same army, a fresh unique id
 * (same format as units added through the UI). The first occurrence of a usable id keeps it.
 * Returns the same army object when nothing needed changing.
 */
export const ensureUniqueUnitIds = (army: Army): Army => {
  const seen = new Set<string>();
  let changed = false;
  const fixed: Partial<Record<UnitCategory, Unit[]>> = {};

  for (const category of CATEGORIES) {
    fixed[category] = army[category].map((unit) => {
      const usable = typeof unit.id === 'string' && unit.id.trim() !== '';
      if (usable && !seen.has(unit.id)) {
        seen.add(unit.id);
        return unit;
      }
      // A blank id has nothing to build on: use the datasheet's id (or a plain word).
      const base = usable ? unit.id : unit.datasheetId || 'unit';
      let id = generateArmyUnitId(base);
      while (seen.has(id)) id = generateArmyUnitId(base);
      seen.add(id);
      changed = true;
      return { ...unit, id };
    });
  }

  return changed ? { ...army, ...fixed } : army;
};
