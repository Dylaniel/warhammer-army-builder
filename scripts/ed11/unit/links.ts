// Leader and Support lists: the official names, resolved to the official units they mean.

import { SPACE_MARINES, isChapter } from '../factions';
import type { GwUnit } from '../gwPage';
import type { OfficialUnit } from '../official';
import { sorted } from '../text';
import type { Findings } from './findings';
import { cleanName, nameKey, slugify } from './notation';

export interface Link {
  /** As the official card prints it. */
  name: string;
  targetId: string | null;
  targetOfficialId: string | null;
  targetFaction: string | null;
}

/** Ids of official units, by official id. */
export type SlugIndex = ReadonlyMap<string, string>;

/**
 * A target is looked for in the unit's own faction, then (for a chapter) among the Space
 * Marines, then anywhere. Of several, those that are not Legends are kept (if any are); only a
 * single candidate is then taken.
 */
export function resolveTarget(
  name: string,
  faction: string,
  official: OfficialUnit[]
): OfficialUnit | null {
  const named = official.filter((u) => nameKey(u.name) === nameKey(name));
  const tiers = [
    named.filter((u) => u.faction === faction),
    isChapter(faction) ? named.filter((u) => u.faction === SPACE_MARINES) : [],
    named,
  ];
  const found = tiers.find((t) => t.length) ?? [];
  const current = found.filter((u) => !u.legends);
  const kept = found.length > 1 && current.length ? current : found;
  return kept.length === 1 ? kept[0] : null;
}

/** A card other than the main one whose Leader or Support list differs from the main card's. */
export function noteListingLinks(listings: GwUnit[], findings: Findings): void {
  const [main, ...others] = listings;
  for (const field of ['leader', 'support'] as const) {
    const list = (card: GwUnit): string =>
      JSON.stringify(sorted(new Set(card[field].map(nameKey))));
    for (const other of others) {
      if (list(other) === list(main)) continue;
      const section = other.section ? ` (${other.section})` : '';
      findings.note(
        'listing-links-differ',
        field,
        `the list on the ${other.page} page${section} differs from the main card's`
      );
    }
  }
}

export function links(
  field: 'leader' | 'support',
  card: GwUnit,
  faction: string,
  official: OfficialUnit[],
  slugs: SlugIndex,
  findings: Findings
): Link[] {
  return card[field].map((name, index) => {
    const path = `${field}[${index}]`;
    const target = resolveTarget(name, faction, official);
    if (!target) {
      findings.gap('link-target', path, `no single official unit is called "${cleanName(name)}"`);
      return { name, targetId: null, targetOfficialId: null, targetFaction: null };
    }
    if (target.faction !== faction)
      findings.note('link-other-faction', path, `${cleanName(name)} is a ${target.faction} unit`);
    return {
      name,
      targetId: slugs.get(target.id) ?? slugify(target.name),
      targetOfficialId: target.id,
      targetFaction: target.faction,
    };
  });
}
