// `11th/aliases.json` in the data repo: names a source spells differently from the official
// site, or a printed sentence differently from the unit's data, each confirmed by hand and
// given a reason. 40kdc units are matched by id, so take no unit alias.

import { asObject, asRecords, parseJson, requireString } from './json';
import { looseKey } from './unit/notation';

export interface Alias {
  /** Official faction slug. */
  faction: string;
  source: 'gdc' | 'wahapedia';
  /** The name on the official site. */
  official: string;
  /** The name the source uses. */
  sourceName: string;
  reason: string;
}

/** A wargear name a unit's printed sentences use for an item its data names differently. */
export interface WargearName {
  /** Official unit id. */
  unit: string;
  /** The name as the printed sentences have it. */
  printed: string;
  /** The item's name in the unit's data. */
  name: string;
  reason: string;
}

/** The optional `wargearNames` list of the same file. */
export function parseWargearNames(text: string, file: string): WargearName[] {
  const { wargearNames } = asObject(parseJson(text, file), file);
  if (wargearNames === undefined) return [];
  const seen = new Set<string>();
  return asRecords(wargearNames, file).map((row) => {
    const entry = {
      unit: requireString(row, 'unit', file),
      printed: requireString(row, 'printed', file),
      name: requireString(row, 'name', file),
      reason: requireString(row, 'reason', file),
    };
    const key = `${entry.unit} ${looseKey(entry.printed)}`;
    if (seen.has(key)) throw new Error(`${file}: two wargear names for ${key}`);
    seen.add(key);
    return entry;
  });
}

export function parseAliases(text: string, file: string): Alias[] {
  const top = asObject(parseJson(text, file), file);
  return asRecords(top.aliases, file).map((row) => {
    const source = requireString(row, 'source', file);
    if (source !== 'gdc' && source !== 'wahapedia')
      throw new Error(`${file}: unknown alias source "${source}"`);
    return {
      faction: requireString(row, 'faction', file),
      source,
      official: requireString(row, 'official', file),
      sourceName: requireString(row, 'sourceName', file),
      reason: requireString(row, 'reason', file),
    };
  });
}
