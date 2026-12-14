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
  if (!Number.isInteger(values.points) || values.points < 1) {
    return 'Points must be a whole number of at least 1.';
  }
  return null;
};
