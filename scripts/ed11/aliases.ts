// `11th/aliases.json` in the data repo: names a source spells differently from the official
// site, each confirmed by hand and given a reason. 40kdc is matched by id, so takes none.

import { asObject, asRecords, parseJson, requireString } from './json';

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
