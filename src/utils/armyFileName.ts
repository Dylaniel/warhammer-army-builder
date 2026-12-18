const MAX_BASE_LENGTH = 100;
const FALLBACK_FILE_NAME = 'army.json';
const WINDOWS_RESERVED =
  /^(con|prn|aux|nul|com[1-9\u00b9\u00b2\u00b3]|lpt[1-9\u00b9\u00b2\u00b3])(\s*\..*)?$/i;

/**
 * Turns an army name into a safe `.json` download filename: strips
 * characters invalid on Windows/macOS (and control characters), collapses
 * whitespace, trims leading/trailing dots and spaces, limits the length
 * (by code point, so an emoji is never cut in half) and avoids reserved
 * Windows device names. Falls back to `army.json` when nothing is left.
 */
export const toArmyFileName = (armyName: string): string => {
  const cleaned = armyName
    // eslint-disable-next-line no-control-regex
    .replace(/[\u0000-\u001f\u007f/\\:*?"<>|]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
  const base = Array.from(cleaned)
    .slice(0, MAX_BASE_LENGTH)
    .join('')
    .replace(/\.json$/i, '')
    .replace(/^[.\s]+|[.\s]+$/g, '');
  if (!base || WINDOWS_RESERVED.test(base)) return FALLBACK_FILE_NAME;
  return `${base}.json`;
};

/**
 * Download filename for an all-armies export (`openforge-armies-YYYY-MM-DD.json`),
 * formatted consistently from UTC calendar components so a given `Date` is deterministic.
 */
export const toAllArmiesFileName = (now: Date = new Date()): string => {
  const date = Number.isNaN(now.getTime()) ? new Date() : now;
  const year = String(date.getUTCFullYear()).padStart(4, '0');
  const month = String(date.getUTCMonth() + 1).padStart(2, '0');
  const day = String(date.getUTCDate()).padStart(2, '0');
  return `openforge-armies-${year}-${month}-${day}.json`;
};
