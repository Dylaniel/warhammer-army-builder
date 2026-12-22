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

export function stringList(value: unknown): string[] {
  return Array.isArray(value)
    ? value.filter((item): item is string => typeof item === 'string')
    : [];
}

export function recordList(value: unknown): JsonObject[] {
  return Array.isArray(value) ? value.filter(isObject) : [];
}

/** A number or a numeric string as a number; NaN for anything else, so it can be reported. */
export function toNumber(value: unknown): number {
  if (typeof value === 'number') return value;
  return typeof value === 'string' && value.trim() ? Number(value) : NaN;
}
