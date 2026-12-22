/**
 * A wargear item's identity and the price of one copy of it. `Unit.wargearPoints` (from the
 * datasheet) is the only source of an item's price. A leaf module (types only apart from
 * `isValidPoints` and `ownEntry`), so the views and the pricing can both import it.
 */

import type { Unit } from '../types/army';
import { isValidPoints } from './armyDefinitions';
import { ownEntry } from './wargearLimits';

/** Lower case, non-alphanumerics to single spaces. */
export const itemKeyOf = (name: string): string =>
  name
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, ' ')
    .trim();

/**
 * What one copy of the item costs, or `undefined` when it is free: no price, 0, or anything that
 * is not a finite number of 0 or more.
 */
export const getItemPrice = (
  unit: Pick<Unit, 'wargearPoints'>,
  key: string
): number | undefined => {
  const price: unknown = ownEntry(unit.wargearPoints ?? undefined, key);
  return isValidPoints(price) && price > 0 ? price : undefined;
};
