import type { Unit } from '../types/army';
import { isResolvedUnit } from './resolveUnit';
import { getTypeWarnings } from './typeWarnings';
import { changeTypeCount, changeTypeItem, changeTypeWargear, getTypeViews } from './typeWargear';
import type { TypeState, TypeView } from './typeWargear';
import { calculateUnitPoints, normalizeModelGroupComposition } from './unitUtils';
import { dropImpossiblePicks, sameWargear } from './wargearSelection';
import type { WargearAction } from './wargearSelection';

/**
 * The type screen over an army unit (task 8.03), like `unitWargear.ts` for the per-group screen:
 * the unit's own (normalised) composition and stored picks go in, a new unit comes out. Every
 * function leaves a `missingDatasheet` stand-in and a unit without `modelGroups` as it is (the
 * same object, empty views). The semantics are in `typeWargear.ts`.
 *
 * On a [Crucible] character a click also takes off the picks it made impossible
 * (`dropImpossiblePicks`); the names go to the click's `onRemoved`. No click function takes a
 * result of `resolveUnit`: it is for drawing only.
 */

const usable = (unit: Unit): boolean =>
  unit.missingDatasheet !== true && unit.modelGroups !== undefined;

/** Whether a click may write to the unit. */
const writable = (unit: Unit): boolean => usable(unit) && !isResolvedUnit(unit);

/** Told the names of the picks a click took off; not called when it took none. */
export type OnPicksRemoved = (names: string[]) => void;

/** The line the unit screen shows for picks a click took off, or `null` for none. */
export const describeRemovedPicks = (names: readonly string[]): string | null =>
  names.length === 0 ? null : `Removed, no longer possible: ${names.join(', ')}.`;

const stateOf = (unit: Unit): TypeState => ({
  composition: normalizeModelGroupComposition(unit, unit.composition),
  wargear: unit.wargear,
});

/** The unit screen by model type (`getTypeViews`); empty for a stand-in or a unit without model groups. */
export const getUnitTypeView = (unit: Unit, typeId?: string): TypeView[] =>
  usable(unit) ? getTypeViews(unit, stateOf(unit).composition, unit.wargear, typeId) : [];

/** What is over a limit or still to choose, in sentences that name the type (`getTypeWarnings`). */
export const getUnitTypeWarnings = (unit: Unit): string[] =>
  usable(unit) ? getTypeWarnings(unit, stateOf(unit).composition, unit.wargear) : [];

/**
 * The unit after the click, or the same object when the click changed nothing. `wargear` is left
 * off the unit when nothing is stored. Every changed unit is repriced (`calculateUnitPoints`):
 * the tier follows the composition, and paid wargear follows what the unit now carries.
 */
const withState = (
  unit: Unit,
  before: TypeState,
  after: TypeState,
  onRemoved?: OnPicksRemoved
): Unit => {
  if (after === before) return unit;
  const { picks, removed } = dropImpossiblePicks(
    unit,
    after.composition,
    before.wargear,
    after.wargear
  );
  const updated: Unit = { ...unit, composition: after.composition };
  if (picks === undefined) delete updated.wargear;
  else updated.wargear = picks;
  if (sameWargear(picks, unit.wargear) && sameComposition(unit, after)) return unit;
  updated.totalPoints = calculateUnitPoints(updated, updated.selectedOptions);
  if (removed.length > 0) onRemoved?.(removed);
  return updated;
};

const sameComposition = (unit: Unit, after: TypeState): boolean =>
  JSON.stringify(normalizeModelGroupComposition(unit, unit.composition)) ===
  JSON.stringify(after.composition);

/** One item "+" or "-" on a multi-model type (`changeTypeItem`): moves a model, never changes the model count. */
export const applyTypeItemChange = (
  unit: Unit,
  typeId: string,
  itemKey: string,
  action: 'add' | 'remove',
  onRemoved?: OnPicksRemoved
): Unit => {
  if (!writable(unit)) return unit;
  const before = stateOf(unit);
  const after = changeTypeItem(unit, before, typeId, itemKey, action);
  return withState(unit, before, after, onRemoved);
};

/** The header "+" (1) or "-" (-1) of a type (`changeTypeCount`): the only click that changes the model count. */
export const applyTypeCountChange = (
  unit: Unit,
  typeId: string,
  delta: number,
  onRemoved?: OnPicksRemoved
): Unit => {
  if (!writable(unit)) return unit;
  const before = stateOf(unit);
  return withState(unit, before, changeTypeCount(unit, before, typeId, delta), onRemoved);
};

/** A pick on a one-model type (`changeTypeWargear`: `add`, `remove` or `select`). */
export const applyTypeWargearChange = (
  unit: Unit,
  typeId: string,
  optionId: string,
  action: WargearAction,
  onRemoved?: OnPicksRemoved
): Unit => {
  if (!writable(unit)) return unit;
  const before = stateOf(unit);
  const after = changeTypeWargear(unit, before, typeId, optionId, action);
  return withState(unit, before, after, onRemoved);
};
