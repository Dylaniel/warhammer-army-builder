import type { Unit } from '../types/army';

/** Deepest nesting `canonicalForm` follows; a unit nested deeper (or cyclic) is never collapsed. */
const MAX_DEPTH = 64;

/**
 * A string that is the same for two values exactly when they are deep-equal with object key
 * order ignored (array order counts). Own enumerable keys only, so a data key called `__proto__`
 * or `constructor` is just a key. Returns `null` for anything it cannot describe safely
 * (a cycle, or nesting past `MAX_DEPTH`), which makes the caller keep the unit.
 * Keys with an `undefined` value count as absent, as they do in JSON. `skipKey` is a key to
 * leave out of this object only (not of nested ones); no copy is made, because assigning a
 * `__proto__` key onto a new object would set its prototype instead of keeping the key.
 */
const canonicalForm = (
  value: unknown,
  ancestors: unknown[],
  depth: number,
  skipKey: string | null
): string | null => {
  if (value === null) return 'null';
  switch (typeof value) {
    case 'string':
      return JSON.stringify(value);
    case 'number':
    case 'bigint':
    case 'boolean':
      // typed prefix so the number 1, the string "1" and NaN/null never share a form
      return `${typeof value}:${String(value)}`;
    case 'undefined':
      return 'undefined';
    case 'object':
      break;
    default:
      // a function or symbol is not data: never equal to anything but itself
      return null;
  }
  if (depth >= MAX_DEPTH || ancestors.includes(value)) return null;
  ancestors.push(value);
  let result: string | null = null;
  const parts: string[] = [];
  let ok = true;
  if (Array.isArray(value)) {
    for (const item of value) {
      const part: string | null = canonicalForm(item, ancestors, depth + 1, null);
      if (part === null) {
        ok = false;
        break;
      }
      parts.push(part);
    }
    if (ok) result = `[${parts.join(',')}]`;
  } else {
    const record = value as Record<string, unknown>;
    for (const key of Object.keys(record).sort()) {
      if (key === skipKey || record[key] === undefined) continue;
      const part: string | null = canonicalForm(record[key], ancestors, depth + 1, null);
      if (part === null) {
        ok = false;
        break;
      }
      parts.push(`${JSON.stringify(key)}:${part}`);
    }
    if (ok) result = `{${parts.join(',')}}`;
  }
  ancestors.pop();
  return result;
};

/**
 * The comparison form of one unit: the whole unit minus its own top-level `id`. `null` when the
 * entry is not a plain object or cannot be described, so it is always kept.
 */
const unitForm = (unit: unknown): string | null =>
  typeof unit !== 'object' || unit === null || Array.isArray(unit)
    ? null
    : canonicalForm(unit, [], 0, 'id');

/**
 * The unit picker's list without the datasheets of models that only appear during a game
 * (`Unit.inPlayOnly`, owner decision 2026-12-24). Only a flag that is `true` hides a unit; a
 * missing or odd one means offered. For the picker only, as below. Returns the same array when
 * nothing is dropped, and never throws on odd entries.
 */
export const withoutInPlayOnly = (units: Unit[]): Unit[] => {
  const kept = units.filter((unit) => (unit as Unit | null | undefined)?.inPlayOnly !== true);
  return kept.length === units.length ? units : kept;
};

/**
 * The unit picker's list (task 8.20):
 * a unit that is identical to an earlier one apart from its `id` is left out, so BSData's twin
 * datasheets (Space Wolves' Wolf Guard Headtakers and its Crusade variant) show once. The first
 * stays, in roster order. Identical means every other field deep-equal, key order ignored.
 *
 * For the picker only: the roster keeps both ids, so a saved army holding either still loads by
 * id. Returns the same array when nothing is dropped, and never throws on odd entries (a
 * missing `id`, `null`, arrays, `__proto__` keys): such an entry is kept. One pass, one `Map`
 * lookup per unit.
 */
export const dedupeIdenticalDatasheets = (units: Unit[]): Unit[] => {
  const seen: Map<string, true> = new Map<string, true>();
  const kept: Unit[] = [];
  for (const unit of units) {
    const form: string | null = unitForm(unit);
    if (form !== null) {
      if (seen.has(form)) continue;
      seen.set(form, true);
    }
    kept.push(unit);
  }
  return kept.length === units.length ? units : kept;
};
