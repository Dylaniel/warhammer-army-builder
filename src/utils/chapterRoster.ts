import { Unit } from '../types/army';
import chapterOverlaysJson from '@openforge-data/chapterOverlays.json';

/** Which base roster a chapter imports and which of its units the chapter cannot take. */
export interface ChapterOverlay {
  baseFaction: string;
  excludedBaseUnitIds: string[];
}

const isStringArray = (value: unknown): value is string[] =>
  Array.isArray(value) && value.every((item) => typeof item === 'string');

/** Narrows the raw overlay JSON at the import boundary, dropping malformed entries. */
const parseChapterOverlays = (raw: unknown): Record<string, ChapterOverlay> => {
  const result: Record<string, ChapterOverlay> = {};
  if (typeof raw !== 'object' || raw === null) return result;
  Object.entries(raw).forEach(([chapter, entry]: [string, unknown]) => {
    if (typeof entry !== 'object' || entry === null) return;
    const baseFaction: unknown = Reflect.get(entry, 'baseFaction');
    const excluded: unknown = Reflect.get(entry, 'excludedBaseUnitIds');
    if (typeof baseFaction === 'string' && isStringArray(excluded)) {
      result[chapter] = { baseFaction, excludedBaseUnitIds: excluded };
    }
  });
  return result;
};

const CHAPTER_OVERLAYS: Record<string, ChapterOverlay> = parseChapterOverlays(chapterOverlaysJson);

/** The overlay for a chapter faction, or undefined if it is not a chapter that imports a base roster. */
export const getChapterOverlay = (faction: string): ChapterOverlay | undefined =>
  Object.prototype.hasOwnProperty.call(CHAPTER_OVERLAYS, faction)
    ? CHAPTER_OVERLAYS[faction]
    : undefined;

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
