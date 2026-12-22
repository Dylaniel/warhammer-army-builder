// JSON parsing and narrowing for third-party files. Every error names the file.

export type JsonObject = Record<string, unknown>;

export function parseJson(text: string, file: string): unknown {
  try {
    return JSON.parse(text.replace(/^\uFEFF/, ''));
  } catch (error) {
    throw new Error(
      `${file}: not valid JSON (${error instanceof Error ? error.message : String(error)})`
    );
  }
}

export function isObject(value: unknown): value is JsonObject {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

export function asObject(value: unknown, file: string): JsonObject {
  if (!isObject(value)) throw new Error(`${file}: expected an object`);
  return value;
}

/** An array of objects, the shape of every list file the sources publish. */
export function asRecords(value: unknown, file: string): JsonObject[] {
  if (!Array.isArray(value)) throw new Error(`${file}: expected an array`);
  return value.map((item) => asObject(item, file));
}

export function requireString(record: JsonObject, key: string, file: string): string {
  const value = record[key];
  if (typeof value !== 'string' || value === '')
    throw new Error(`${file}: a record has no "${key}"`);
  return value;
}

/** Told about whatever a reader leaves out, so that nothing is lost silently. */
export type Discard = (message: string) => void;

/** A list, or nothing when the field is absent. Anything else is reported. */
export function listOf(value: unknown, what: string, discard: Discard): unknown[] {
  if (Array.isArray(value)) return value;
  if (value !== undefined) discard(`${what} is not a list and was left out`);
  return [];
}

function only<T>(
  value: unknown,
  keep: (item: unknown) => item is T,
  kind: string,
  what: string,
  discard: Discard
): T[] {
  const items = listOf(value, what, discard);
  const kept = items.filter(keep);
  const left = items.length - kept.length;
  if (left) discard(`${what}: ${left} value(s) that are not ${kind} were left out`);
  return kept;
}

export function stringList(value: unknown, what: string, discard: Discard): string[] {
  const isString = (item: unknown): item is string => typeof item === 'string';
  return only(value, isString, 'text', what, discard);
}

export function recordList(value: unknown, what: string, discard: Discard): JsonObject[] {
  return only(value, isObject, 'objects', what, discard);
}

/** Reports the fields of a record that its reader does not pick up. */
export function checkKeys(
  record: JsonObject,
  known: readonly string[],
  what: string,
  discard: Discard
): void {
  for (const key of Object.keys(record)) {
    if (!known.includes(key)) discard(`${what} has a field that is not read: ${key}`);
  }
}

/** A number or a numeric string as a number; NaN for anything else, so it can be reported. */
export function toNumber(value: unknown): number {
  if (typeof value === 'number') return value;
  return typeof value === 'string' && value.trim() ? Number(value) : NaN;
}
