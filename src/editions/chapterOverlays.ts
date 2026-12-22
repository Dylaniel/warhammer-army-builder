/** Which base roster a chapter imports and which of its units the chapter cannot take. */
export interface ChapterOverlay {
  baseFaction: string;
  excludedBaseUnitIds: string[];
}

const isStringArray = (value: unknown): value is string[] =>
  Array.isArray(value) && value.every((item) => typeof item === 'string');

/** Narrows the raw overlay JSON at the import boundary, dropping malformed entries. */
export const parseChapterOverlays = (raw: unknown): Record<string, ChapterOverlay> => {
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
