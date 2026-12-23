/**
 * `collectAbilities`: a unit's `abilities`, from the BSData datasheet. No side effects, so
 * tests can import it.
 */

import { attr, listOf, profilesOf, resolve, walkSubtree } from './common';
import type { RunDiagnostics, SourceIndex, XmlNode } from './common';
import { characteristics } from './modelEntries';

export const ABILITY_PROFILE = 'Abilities';

export interface NamedAbility {
  name: string;
  description: string;
}

export const collectAbilities = (
  index: SourceIndex,
  datasheet: XmlNode,
  diagnostics: RunDiagnostics
): NamedAbility[] => {
  const out = new Map<string, NamedAbility>();

  const addProfile = (profile: XmlNode): void => {
    const name = attr(profile, 'name');
    if (name === undefined || out.has(name)) return;
    const description = characteristics(profile).get('Description');
    if (description === undefined || description.trim() === '') return;
    out.set(name, { name, description: description.trim() });
  };

  // Abilities declared on the datasheet itself and on its model entries.
  walkSubtree(index, datasheet, diagnostics, 3, (node) => {
    const profiles = profilesOf(node, ABILITY_PROFILE, index);
    for (let i = 0; i < profiles.length; i += 1) addProfile(profiles[i]);
  });

  // Core / faction rules referenced by infoLink; `rule` nodes carry <description>.
  const infoLinks = listOf(datasheet, 'infoLinks', 'infoLink');
  for (let i = 0; i < infoLinks.length; i += 1) {
    const link = infoLinks[i];
    const target = resolve(index, attr(link, 'targetId'));
    if (target === undefined) {
      diagnostics.unresolvedInfoLinks += 1;
      continue;
    }
    const name = attr(target, 'name') || attr(link, 'name');
    if (name === undefined || out.has(name)) continue;
    const rawDescription = target.description;
    if (typeof rawDescription === 'string' && rawDescription.trim() !== '') {
      out.set(name, { name, description: rawDescription.trim() });
      continue;
    }
    if (attr(target, 'typeName') === ABILITY_PROFILE) addProfile(target);
  }

  return Array.from(out.values());
};
