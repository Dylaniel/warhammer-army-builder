import type { Army, ArmyEdition, Unit } from '../types/army';
import type { ArmyCompositionWarning } from '../utils/armyCompositionWarnings';
import type { ChapterOverlay } from './chapterOverlays';

/** Loads one faction file (a module or its parsed JSON) by file slug, e.g. `t-au-empire`. */
export type FileImporter = (slug: string) => Promise<unknown>;

/**
 * Everything that differs between Warhammer 40,000 editions. An edition with no data has empty
 * tables; it never borrows another edition's.
 */
export interface EditionDefinition {
  readonly id: ArmyEdition;
  /** e.g. '10th' */
  readonly shortLabel: string;
  /** e.g. '10th Ed' */
  readonly pillLabel: string;
  /** Appended to a roster name in a message, so two editions' rosters can be told apart. */
  readonly rosterNameSuffix: string;
  /** Whether the user can choose this edition. */
  readonly selectable: boolean;
  /** Top-level faction names (chapters are sub-factions). */
  readonly factions: readonly string[];
  /** Parent faction -> its sub-factions. */
  readonly subFactions: Readonly<Record<string, string[]>>;
  /** Faction or sub-faction -> its own detachments. */
  readonly detachments: Readonly<Record<string, string[]>>;
  /** Chapter -> the base roster it imports. */
  readonly chapterOverlays: Readonly<Record<string, ChapterOverlay>>;
  readonly importFactionFile: FileImporter;
  /** Units added to every roster. */
  readonly genericUnits: Unit[];
  readonly calculateArmyPoints: (army: Army) => number;
  readonly getCompositionWarnings: (army: Army) => ArmyCompositionWarning[];
}
