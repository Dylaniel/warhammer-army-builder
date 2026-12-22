/**
 * Warhammer 40,000 11th edition: empty until its data exists. Nothing here may come from 10th
 * edition, so an 11th army can never pick up 10th factions, datasheets or rules.
 */
import { sumArmyUnitPoints } from './armyPoints';
import type { EditionDefinition } from './types';

export const ELEVENTH_EDITION: EditionDefinition = {
  id: '11th',
  shortLabel: '11th',
  pillLabel: '11th Ed',
  rosterNameSuffix: ' (11th Edition)',
  selectable: false,
  factions: [],
  subFactions: {},
  detachments: {},
  chapterOverlays: {},
  importFactionFile: () =>
    Promise.reject(new Error('11th edition faction data is not available yet.')),
  genericUnits: [],
  calculateArmyPoints: sumArmyUnitPoints,
  getCompositionWarnings: () => [],
};
