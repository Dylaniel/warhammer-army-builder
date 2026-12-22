import type { Army } from '../types/army';
import { getArmyUnits } from '../utils/armyDefinitions';
import { calculateArmyPoints } from '../utils/unitUtils';

/** An army's total as the plain sum of its units' points. */
export const sumArmyUnitPoints = (army: Army): number => calculateArmyPoints(getArmyUnits(army));
