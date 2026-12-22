import { ArmyEdition, Unit } from '../types/army';
import type { ChapterOverlay } from '../editions/chapterOverlays';
import { DEFAULT_LEGACY_EDITION, getEdition } from '../editions/registry';

export type { ChapterOverlay };

/** The overlay for a chapter faction, or undefined if it is not a chapter that imports a base roster. */
export const getChapterOverlay = (
  faction: string,
  edition: ArmyEdition = DEFAULT_LEGACY_EDITION
): ChapterOverlay | undefined => {
  const overlays = getEdition(edition).chapterOverlays;
  return Object.prototype.hasOwnProperty.call(overlays, faction) ? overlays[faction] : undefined;
};

/**
 * Builds a chapter's roster: the base units it can take (base minus excluded) followed by the
 * chapter's own units. Every unit is copied and stamped with the chapter's faction name,
 * because the picker keeps the units whose `faction` equals the army's sub-faction
 * (`unitMatchesArmy` in `subFactions.ts`); a chapter unit's own JSON `faction` is not relied
 * on. A chapter unit replaces a base unit with the same id. Inputs are never mutated; the
 * result has no duplicate ids.
 */
export const composeChapterRoster = (
  baseUnits: Unit[],
  chapterUnits: Unit[],
  excludedBaseUnitIds: string[],
  chapterFaction: string
): Unit[] => {
  const excluded = new Set<string>(excludedBaseUnitIds);
  const chapterIds = new Set<string>(chapterUnits.map((unit) => unit.id));
  const seen = new Set<string>();
  const result: Unit[] = [];

  baseUnits.forEach((unit: Unit) => {
    if (excluded.has(unit.id) || chapterIds.has(unit.id) || seen.has(unit.id)) return;
    seen.add(unit.id);
    result.push({ ...unit, faction: chapterFaction });
  });
  chapterUnits.forEach((unit: Unit) => {
    if (seen.has(unit.id)) return;
    seen.add(unit.id);
    result.push({ ...unit, faction: chapterFaction });
  });
  return result;
};
