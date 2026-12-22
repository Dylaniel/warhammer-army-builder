// Keywords and faction keywords, voted one at a time.

import { sorted } from '../text';
import type { Findings } from './findings';
import { cleanName, nameKey } from './notation';
import type { Sheet } from './sheet';
import type { Statements } from './vote';

export interface KeywordList {
  agreed: string[];
  unresolved: string[];
}

export function voteKeywords(
  sheets: Sheet[],
  field: 'keywords' | 'factionKeywords',
  findings: Findings
): KeywordList {
  const listed = new Map(sheets.map((s) => [s, s[field].filter((k) => nameKey(k))]));
  const speakers = sheets.filter((s) => listed.get(s)!.length);
  const out: KeywordList = { agreed: [], unresolved: [] };
  const keys = sorted(new Set(speakers.flatMap((s) => listed.get(s)!.map(nameKey))));
  if (!speakers.length) findings.gap(`no-${field}`, field, 'no source lists any');
  for (const key of keys) {
    const statements: Statements = {};
    let shown = '';
    for (const sheet of speakers) {
      const found = listed.get(sheet)!.find((k) => nameKey(k) === key);
      statements[sheet.source] = found === undefined ? 'absent' : 'present';
      shown ||= found === undefined ? '' : cleanName(found);
    }
    const value = findings.settle('keyword', `${field}[${key}]`, statements);
    if (value === 'present') out.agreed.push(shown);
    else if (value === null) out.unresolved.push(shown);
  }
  return out;
}
