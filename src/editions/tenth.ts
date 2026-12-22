/** Warhammer 40,000 10th edition: its tables, faction files, points total and warnings. */
import type { Unit } from '../types/army';
import chapterOverlaysJson from '@openforge-data/chapterOverlays.json';
import { FACTION_DETACHMENTS } from '../data/detachments';
import { SUPPORTED_FACTIONS } from '../data/factions';
import { SUB_FACTIONS } from '../data/subFactions';
import genericUnitsJson from '../data/units.json';
import { getArmyCompositionWarnings } from '../utils/armyCompositionWarnings';
import { sumArmyUnitPoints } from './armyPoints';
import { parseChapterOverlays } from './chapterOverlays';
import type { EditionDefinition, FileImporter } from './types';

/**
 * The real importer. `space-marines` is imported by a static path: dynamic import broke Next.js
 * client bundling for it (moved unchanged from `useFactionUnits`). Every other file, including a
 * chapter's base roster, uses the template path, which Next bundles as a context of the folder.
 */
const importFactionFile: FileImporter = (slug: string): Promise<unknown> =>
  slug === 'space-marines'
    ? import('@openforge-data/factions-v3/space-marines.json')
    : import(`@openforge-data/factions-v3/${slug}.json`);

export const TENTH_EDITION: EditionDefinition = {
  id: '10th',
  shortLabel: '10th',
  pillLabel: '10th Ed',
  rosterNameSuffix: '',
  selectable: true,
  factions: SUPPORTED_FACTIONS,
  subFactions: SUB_FACTIONS,
  detachments: FACTION_DETACHMENTS,
  chapterOverlays: parseChapterOverlays(chapterOverlaysJson),
  importFactionFile,
  genericUnits: genericUnitsJson as unknown as Unit[],
  calculateArmyPoints: sumArmyUnitPoints,
  getCompositionWarnings: getArmyCompositionWarnings,
};
