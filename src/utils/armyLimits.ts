import { Army, Unit } from '../types/army';
import { calculateArmyPoints } from './unitUtils';

/**
 * The most points any army may hold (owner decision 2026-12-14, task 6.21).
 * It is 1,000 above the largest army size in the rules, so play never meets it,
 * and it bounds what can be stored. An army's own points limit stays a warning;
 * this is the one hard limit.
 */
export const ARMY_POINTS_CEILING = 4000;

const CEILING_LABEL = ARMY_POINTS_CEILING.toLocaleString('en-US');

/** The most armies the list can hold (the Create button says so at this count). */
export const MAX_ARMIES = 10;

/** What the user is told when a create or import is refused because the list is full. */
export const ARMY_LIMIT_MESSAGE = `Army limit reached (${MAX_ARMIES}). Delete an army to make room.`;

/** Whether the list already holds `MAX_ARMIES` armies, so nothing more may be added. */
export const isArmyListFull = (armyCount: number): boolean => armyCount >= MAX_ARMIES;

/** Every unit in an army, across the five categories. */
export const getArmyUnits = (army: Army): Unit[] => [
  ...(army.characters || []),
  ...(army.battleline || []),
  ...(army.dedicatedTransports || []),
  ...(army.otherDatasheets || []),
  ...(army.alliedUnits || []),
];

/** The army's current total, priced with `getSafeUnitPoints` (via `calculateArmyPoints`). */
export const getArmyTotalPoints = (army: Army): number => calculateArmyPoints(getArmyUnits(army));

/** The reason an army's points limit can't be used, or null when it is a whole number from 1 to the ceiling. */
export const getPointsLimitError = (points: number): string | null => {
  if (!Number.isInteger(points) || points < 1) {
    return 'Points must be a whole number of at least 1.';
  }
  if (points > ARMY_POINTS_CEILING) {
    return `Points limit must be at most ${CEILING_LABEL}.`;
  }
  return null;
};

/**
 * Whether a change taking the army total from `currentTotal` to `nextTotal` is
 * refused: the new total is above the ceiling and above the current one. An army
 * already over the ceiling may shrink or stay as it is, but not grow.
 */
export const wouldExceedCeiling = (currentTotal: number, nextTotal: number): boolean =>
  nextTotal > ARMY_POINTS_CEILING && nextTotal > currentTotal;

/** The visible message for a refused change, or null when the change is allowed. */
export const getCeilingGrowthError = (currentTotal: number, nextTotal: number): string | null =>
  wouldExceedCeiling(currentTotal, nextTotal)
    ? `That would take the army to ${nextTotal.toLocaleString('en-US')} points. No army can hold more than ${CEILING_LABEL} points, so nothing was changed.`
    : null;

/** `nextArmy`, unless it grows the total past the ceiling; then `prevArmy` unchanged. */
export const keepWithinCeiling = (prevArmy: Army, nextArmy: Army): Army =>
  wouldExceedCeiling(getArmyTotalPoints(prevArmy), getArmyTotalPoints(nextArmy))
    ? prevArmy
    : nextArmy;
