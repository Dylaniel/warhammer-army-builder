import { getPointsLimitError } from './armyLimits';

export interface ArmyFormValues {
  armyName: string;
  faction: string;
  detachment: string;
  points: number;
}

/** The first reason the army form can't be saved, or null when it is valid. */
export const getArmyFormError = (values: ArmyFormValues): string | null => {
  if (values.armyName.trim() === '') return 'Enter an army name.';
  if (values.faction === '') return 'Select a faction.';
  if (values.detachment === '') return 'Select a detachment before saving.';
  return getPointsLimitError(values.points);
};
