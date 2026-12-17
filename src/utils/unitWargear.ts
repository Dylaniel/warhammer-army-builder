import type { Unit } from '../types/army';
import { normalizeModelGroupComposition } from './unitUtils';
import { changeWargear, getWargearView, sameWargear } from './wargearSelection';
import type { ModelGroupWargearView, WargearAction } from './wargearSelection';

/**
 * An army unit's wargear section as data (task 6.9b): `getWargearView` over the unit's own
 * (normalised) composition and stored picks. Empty for a `missingDatasheet` stand-in and for a
 * unit with nothing to show, so the screen renders nothing.
 */
export const getUnitWargearView = (unit: Unit): ModelGroupWargearView[] =>
  unit.missingDatasheet === true || unit.modelGroups === undefined
    ? []
    : getWargearView(unit, normalizeModelGroupComposition(unit, unit.composition), unit.wargear);

/**
 * The unit after one wargear change (`changeWargear`), or the same object when the change is not
 * possible. `wargear` is left off the unit when nothing is stored. Points never change: they
 * price from `pointTiers` only.
 */
export const applyWargearChange = (
  unit: Unit,
  modelGroupId: string,
  optionId: string,
  action: WargearAction
): Unit => {
  if (unit.missingDatasheet === true || unit.modelGroups === undefined) return unit;
  const composition = normalizeModelGroupComposition(unit, unit.composition);
  const next = changeWargear(unit, composition, unit.wargear, modelGroupId, optionId, action);
  if (sameWargear(next, unit.wargear)) return unit;
  const updated: Unit = { ...unit };
  if (next === undefined) delete updated.wargear;
  else updated.wargear = next;
  return updated;
};
