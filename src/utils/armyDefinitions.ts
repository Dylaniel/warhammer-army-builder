/**
 * The definitions every army module shares: the unit categories, the list of an army's units and
 * the points check. This module imports types only, so any other module can import it without
 * making a cycle; keep it that way.
 */
import type { Army, Unit } from '../types/army';
import type { StoredArmy } from '../types/storedArmy';

/** The unit arrays of an army. Their order is the order units are read, listed and re-id'd in. */
export const CATEGORIES = [
  'characters',
  'battleline',
  'dedicatedTransports',
  'otherDatasheets',
  'alliedUnits',
] as const;

export type UnitCategory = (typeof CATEGORIES)[number];

// The type check fails here when `CATEGORIES` and the unit arrays of `Army` or `StoredArmy` differ.
type ArrayKeys<T, Item> = {
  [K in keyof T]-?: NonNullable<T[K]> extends Item[] ? K : never;
}[keyof T];
type SameMembers<A, B> = [A] extends [B] ? ([B] extends [A] ? true : false) : false;
type Assert<T extends true> = T;
export type CategoriesMatchArmy = Assert<SameMembers<UnitCategory, ArrayKeys<Army, Unit>>>;
export type CategoriesMatchStoredArmy = Assert<
  SameMembers<UnitCategory, ArrayKeys<StoredArmy, StoredArmy['characters'][number]>>
>;

/** Every unit in an army, in `CATEGORIES` order. A missing category counts as empty. */
export const getArmyUnits = (army: Army): Unit[] =>
  CATEGORIES.reduce<Unit[]>((units, category) => [...units, ...(army[category] || [])], []);

/** A usable points value, of a unit or an army's limit: a finite number, at least 0. */
export const isValidPoints = (value: unknown): value is number =>
  typeof value === 'number' && Number.isFinite(value) && value >= 0;
