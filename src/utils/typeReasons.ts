import type { Unit } from '@/types/army';
import { findModelType, getModelTypeTotals } from './modelTypes';
import type { TypeItemView, TypeView } from './typeWargear';
import { getUnitMinModels, getUnitModelCeiling, normalizeModelGroupComposition } from './unitUtils';

/**
 * Short reasons for the unit screen's disabled buttons (task 8.04, design section 6), worded from
 * what a type view says: a button is disabled exactly when its click would change nothing, and
 * these say why in the broadest true terms. Pure, no React. `fixed` and `default` items have
 * their own reasons in `WargearItemRow` (the owner's Q1 and Q2 answers).
 */

export interface HeaderReasons {
  /** Why the header "+" is disabled; absent when it is enabled. */
  increase?: string;
  /** Why the header "-" is disabled; absent when it is enabled. */
  decrease?: string;
}

const sumOf = (counts: Record<string, number>): number =>
  Object.values(counts).reduce((sum, n) => sum + n, 0);

/**
 * The reasons for every type's disabled header buttons, by type id. "+": the unit is at its most
 * models (the largest priced tier), or the type is at its most; otherwise the engine refused it
 * (a limit or a choice stands in the way). "-": the unit or the type is at its fewest; otherwise
 * weapon swaps still hold models (the click only removes a plain model); otherwise the engine
 * refused it. An enabled button has no entry.
 */
export const getHeaderReasons = (unit: Unit, views: TypeView[]): Record<string, HeaderReasons> => {
  const result: Record<string, HeaderReasons> = {};
  const total = sumOf(normalizeModelGroupComposition(unit, unit.composition));
  const ceiling = getUnitModelCeiling(unit);
  const floor = getUnitMinModels(unit);
  views.forEach((view) => {
    const reasons: HeaderReasons = {};
    const type = findModelType(unit, view.id);
    const totals = type === undefined ? undefined : getModelTypeTotals(unit, type);
    if (!view.canIncrease) {
      if (ceiling !== undefined && total >= ceiling) {
        reasons.increase = 'At the most models for this unit';
      } else if (totals !== undefined && view.models >= totals.max) {
        reasons.increase = 'At the most models of this type';
      } else {
        reasons.increase = "Can't add more with the current choices";
      }
    }
    if (!view.canDecrease) {
      if (total <= floor || (totals !== undefined && view.models <= totals.min)) {
        reasons.decrease = 'At the fewest models';
      } else if (
        view.items.some((i) => i.itemClass !== 'fixed' && i.itemClass !== 'default' && i.count > 0)
      ) {
        reasons.decrease = 'Take off a weapon swap first';
      } else {
        reasons.decrease = "Can't remove more with the current choices";
      }
    }
    if (reasons.increase !== undefined || reasons.decrease !== undefined) result[view.id] = reasons;
  });
  return result;
};

/**
 * The reason an `option` or `label` item's button is disabled, or `undefined` when it is enabled,
 * or when none is needed (a "-" at 0). `fixed` and `default` items return `undefined` here.
 */
export const getItemReason = (item: TypeItemView, button: 'add' | 'remove'): string | undefined => {
  if (item.itemClass !== 'option' && item.itemClass !== 'label') return undefined;
  if (button === 'add') return item.canAdd ? undefined : 'At its limit';
  if (item.canRemove || item.count === 0) return undefined;
  return "Can't remove with the current choices";
};

/**
 * A type no click can ever bring a model of: no models, no item counted, and its header "+"
 * disabled (Talonstrike Kill Team's Heavy Intercessor). The screen shows it dimmed, by name only.
 */
export const isUnavailableType = (view: TypeView): boolean =>
  view.models === 0 &&
  !view.canIncrease &&
  !view.canDecrease &&
  view.items.every((item) => item.count === 0);
