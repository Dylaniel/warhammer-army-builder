// Holds the output to its promise: every `null` that means "unknown" has a gap that names it,
// and there is no NaN or empty string.

import type { Finding } from './findings';

/** The path as the report writes it: an entry of a list by its id when it has one. */
function walk(value: unknown, path: string, out: string[]): void {
  if (value === null || value === '' || (typeof value === 'number' && !Number.isFinite(value))) {
    out.push(path);
  } else if (Array.isArray(value)) {
    value.forEach((item, index) => {
      const id = typeof item === 'object' && item && 'id' in item ? String(item.id) : String(index);
      walk(item, `${path}[${id}]`, out);
    });
  } else if (typeof value === 'object') {
    for (const [key, item] of Object.entries(value)) walk(item, path ? `${path}.${key}` : key, out);
  }
}

// Kept as the sources have them; an empty value there is theirs, not an unknown.
const VERBATIM =
  /^(wargear\.structured\.options\[[^\]]*\]\.(constraint|modelId)|wargear\.inexpressible\[[^\]]*\]\.rule(\[[^\]]*\])?\.constraint[.[]|wargear\.(structured\.(limits|uniform|slots|itemCaps|variants|variantBudgets)|inexpressible)\b.*modelId|wargear\.structured\.(limits|uniform|slots|itemCaps|variants|variantBudgets)\[[^\]]*\]\.modelId|otherListings\[[^\]]*\]\.section|sourceRefs\.official\[[^\]]*\]\.section)/;

const covers = (gap: string, path: string): boolean =>
  path === gap || path.startsWith(`${gap}.`) || path.startsWith(`${gap}[`);

/** Paths of unknown values no gap explains. */
export function uncovered(record: object, findings: Finding[]): string[] {
  const nulls: string[] = [];
  walk(record, '', nulls);
  const gaps = findings.filter((f) => f.category === 'gap').map((f) => f.path);
  return nulls.filter((path) => !VERBATIM.test(path) && !gaps.some((gap) => covers(gap, path)));
}
