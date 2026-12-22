// Leader and Support lists: the official names, resolved to the official units they mean.

import { SPACE_MARINES, isChapter } from '../factions';
import type { GwUnit } from '../gwPage';
import type { OfficialUnit } from '../official';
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
 * Marines, then anywhere; only a single candidate is taken.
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
  const found = tiers.find((t) => t.length);
  return found?.length === 1 ? found[0] : null;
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
