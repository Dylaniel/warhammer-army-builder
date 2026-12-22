import { Army } from '../types/army';
import { EDITIONS, getEdition } from '../editions/registry';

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

/**
 * What the Armies tab says while the list is full, else null: how many armies each edition holds,
 * so a list filtered to one edition that shows few or none isn't confusing. Every edition counts.
 */
export const describeFullList = (armies: readonly Pick<Army, 'edition'>[]): string | null => {
  if (!isArmyListFull(armies.length)) return null;
  const counts = EDITIONS.map(
    ({ id, pillLabel }) => `${armies.filter((army) => army.edition === id).length} in ${pillLabel}`
  );
  return `Your ${armies.length} saved armies: ${counts.join(', ')}.`;
};

/**
 * Reason `incomingCount` armies cannot be added to a list currently holding `currentCount`
 * armies, or `null` when they fit within `MAX_ARMIES`.
 */
export const getArmiesImportLimitError = (
  currentCount: number,
  incomingCount: number
): string | null => {
  if (incomingCount > MAX_ARMIES) {
    return `This file contains ${incomingCount} armies, above the ${MAX_ARMIES}-army limit.`;
  }
  if (currentCount >= MAX_ARMIES) {
    return ARMY_LIMIT_MESSAGE;
  }
  if (currentCount + incomingCount > MAX_ARMIES) {
    const remaining = MAX_ARMIES - currentCount;
    return `Cannot import ${incomingCount} armies: you already have ${currentCount} of ${MAX_ARMIES} armies saved (${remaining} ${remaining === 1 ? 'slot' : 'slots'} remaining).`;
  }
  return null;
};

/**
 * Appends `incoming` armies to `prevArmies` when non-empty and within `MAX_ARMIES`; otherwise
 * returns `prevArmies` unchanged.
 */
export const appendImportedArmies = (prevArmies: Army[], incoming: readonly Army[]): Army[] => {
  if (incoming.length === 0 || prevArmies.length + incoming.length > MAX_ARMIES) {
    return prevArmies;
  }
  return [...prevArmies, ...incoming];
};

/** The army's current total, counted by its own edition. */
export const getArmyTotalPoints = (army: Army): number =>
  getEdition(army.edition).calculateArmyPoints(army);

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
