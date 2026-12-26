/** Which base roster a chapter imports and which of its units the chapter cannot take. */
export interface ChapterOverlay {
  baseFaction: string;
  excludedBaseUnitIds: string[];
}

const isStringArray = (value: unknown): value is string[] => {
  if (!Array.isArray(value)) return false;
  for (let i = 0; i < value.length; i += 1) {
    if (!Object.prototype.hasOwnProperty.call(value, i) || typeof value[i] !== 'string') {
      return false;
    }
  }
  return true;
};

const isSafeKey = (key: string): boolean =>
  key !== '__proto__' && key !== 'constructor' && key !== 'prototype';

/** Narrows the raw overlay JSON at the import boundary, dropping malformed entries. */
export const parseChapterOverlays = (raw: unknown): Record<string, ChapterOverlay> => {
  const result = Object.create(null) as Record<string, ChapterOverlay>;
  if (typeof raw !== 'object' || raw === null || Array.isArray(raw)) return result;
  Object.entries(raw).forEach(([chapter, entry]: [string, unknown]) => {
    if (!isSafeKey(chapter)) return;
    if (typeof entry !== 'object' || entry === null || Array.isArray(entry)) return;
    const baseFaction: unknown = Object.getOwnPropertyDescriptor(entry, 'baseFaction')?.value;
    const excluded: unknown = Object.getOwnPropertyDescriptor(entry, 'excludedBaseUnitIds')?.value;
    if (typeof baseFaction === 'string' && isStringArray(excluded)) {
      result[chapter] = { baseFaction, excludedBaseUnitIds: [...excluded] };
    }
  });
  return result;
};
