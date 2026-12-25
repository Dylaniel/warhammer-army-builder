/**
 * Checks one unit against `src/data/unit.schema.json` (task 13.30). No side effects.
 */
import * as fs from 'fs';
import * as path from 'path';
import Ajv from 'ajv';

export const SCHEMA_FILE = path.resolve(__dirname, '../../src/data/unit.schema.json');

/** Most schema errors reported for one unit; the rest are only counted. */
export const MAX_SCHEMA_ERRORS = 5;

/** Returns a unit's schema errors as "<path> <message>", capped; [] when it is valid. */
export type SchemaCheck = (unit: unknown) => string[];

/** Compiles the schema's `unit` definition. Throws if the file is absent: units are never unchecked. */
export function loadSchemaCheck(file: string = SCHEMA_FILE): SchemaCheck {
  if (!fs.existsSync(file)) {
    throw new Error(`Unit schema not found: ${file}. Units can't be checked without it.`);
  }
  const ajv = new Ajv({ allErrors: true, jsonPointers: true });
  ajv.addSchema(JSON.parse(fs.readFileSync(file, 'utf8')), 'units');
  const validate = ajv.getSchema('units#/definitions/unit');
  if (validate === undefined) throw new Error('no unit definition in ' + file);

  return (unit) => {
    // Checked as it would be stored: absent keys for undefined, null for NaN.
    const serialized = JSON.stringify(unit);
    if (serialized === undefined) return ['/ should be object'];
    if (validate(JSON.parse(serialized))) return [];
    const messages = new Set<string>();
    for (const error of validate.errors ?? []) {
      const extra =
        'additionalProperty' in error.params ? ` '${error.params.additionalProperty}'` : '';
      messages.add(`${error.dataPath || '/'} ${error.message}${extra}`);
    }
    const all = Array.from(messages);
    if (all.length <= MAX_SCHEMA_ERRORS) return all;
    const rest = `and ${all.length - MAX_SCHEMA_ERRORS} more`;
    return [...all.slice(0, MAX_SCHEMA_ERRORS), rest];
  };
}
