import type { Army, ArmyEdition } from '../types/army';
import { getPointsLimitError } from './armyLimits';
import { sanitizeArmySource } from './storedArmyShape';

export interface ArmyFormValues {
  armyName: string;
  faction: string;
  detachment: string;
  points: number;
}

/** What the New Army form holds once checked: `points` is the parsed number. */
export interface NewArmyValues extends ArmyFormValues {
  subFaction: string | undefined;
  source: string;
}

/** A new, empty army of `edition` (the toggle's) from the checked form; a blank source is left out. */
export const buildNewArmy = (values: NewArmyValues, edition: ArmyEdition): Omit<Army, 'id'> => {
  const { source, points, ...rest } = values;
  const trimmedSource = source.trim();
  return {
    ...rest,
    edition,
    ...(trimmedSource === '' ? {} : { source: trimmedSource }),
    points,
    characters: [],
    battleline: [],
    dedicatedTransports: [],
    otherDatasheets: [],
    alliedUnits: [],
  };
};

/**
 * Merges edited form fields onto `prevArmy`, keeping `prevArmy.id` and `prevArmy.edition` (the
 * units are that edition's, whatever the form data carries), normalizing `source` via
 * `sanitizeArmySource`, and removing `source` / `subFaction` properties completely when absent.
 */
export const applyArmyEdit = (prevArmy: Army, updatedData: Partial<Army>): Army => {
  const merged = { ...prevArmy, ...updatedData, id: prevArmy.id, edition: prevArmy.edition };
  const { source: rawSource, subFaction, ...rest } = merged;
  const { source } = sanitizeArmySource(rawSource);
  return {
    ...rest,
    ...(subFaction === undefined ? {} : { subFaction }),
    ...(source === undefined ? {} : { source }),
  };
};

/**
 * Reads what was typed in a points field. Plain digits (with an optional leading minus, so the
 * error can say why "-5" is refused) give that number; anything else ("1.5", "1e3", "", "abc")
 * gives NaN, so `getPointsLimitError` refuses it instead of the field quietly changing it. A digit
 * string too long to be a finite number counts as huge, so it gets the ceiling message.
 */
export const parsePointsText = (text: string): number => {
  const trimmed = text.trim();
  if (!/^-?\d+$/.test(trimmed)) return NaN;
  const value = Number(trimmed);
  return Number.isFinite(value) ? value : Number.MAX_SAFE_INTEGER;
};

/** The reason the typed points can't be used, or null when it is a whole number from 1 to the ceiling. */
export const getPointsTextError = (text: string): string | null =>
  getPointsLimitError(parsePointsText(text));

/** The first reason the army form can't be saved, or null when it is valid. */
export const getArmyFormError = (values: ArmyFormValues): string | null => {
  if (values.armyName.trim() === '') return 'Enter an army name.';
  if (values.faction === '') return 'Select a faction.';
  if (values.detachment === '') return 'Select a detachment before saving.';
  return getPointsLimitError(values.points);
};
