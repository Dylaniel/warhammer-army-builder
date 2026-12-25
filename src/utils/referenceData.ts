/** The Reference tab's guides and the search inside them. Pure: no I/O, no React. */
import type { ArmyEdition } from '../types/army';
import type { ReferenceEntry, ReferenceGuide } from '../types/reference';
import { TENTH_REFERENCE } from '../data/editions/10th/reference';
import { ELEVENTH_REFERENCE } from '../data/editions/11th/reference';

const GUIDES: Record<ArmyEdition, ReferenceGuide> = {
  '10th': TENTH_REFERENCE,
  '11th': ELEVENTH_REFERENCE,
};

/** Shown above either edition's guide: ours is a summary, not the rules. */
export const REFERENCE_NOTE = 'This is a short guide. The official rules decide.';

export const getReferenceGuide = (edition: ArmyEdition): ReferenceGuide => GUIDES[edition];

/**
 * The entries whose heading, body or bullets contain the text, ignoring case and surrounding
 * spaces, in their own order. Brackets are literal ("[ASSAULT]"). An empty search keeps all.
 */
export const searchReferenceEntries = <T extends ReferenceEntry>(
  entries: readonly T[],
  query: string
): T[] => {
  const needle = query.trim().toLowerCase();
  if (needle === '') return [...entries];
  return entries.filter(({ heading, body, bullets = [] }) =>
    [heading, body, ...bullets].some((text) => text.toLowerCase().includes(needle))
  );
};
