// The hand-kept `11th/rulings.json`: values an official update page settles. Each names the
// unit, the field (a report path), the value, the line it comes from and why.

import { asObject, asRecords, parseJson, requireString } from '../json';
import { fieldValues } from './rulingValues';

export interface Ruling {
  /** Official unit id. */
  unit: string;
  field: string;
  value: string | number;
  source: string;
  reason: string;
}

/** The value, when the field can hold it; else an error that names the ruling. */
function valueOf(value: unknown, field: string, ruling: string): string | number {
  if (value === undefined) throw new Error(`${ruling} has no "value"`);
  const values = fieldValues(field);
  const expected = values?.expected ?? 'text or a number';
  if (
    (typeof value !== 'string' && typeof value !== 'number') ||
    (values && !values.accepts(String(value))) ||
    (values?.textOnly && typeof value === 'number')
  )
    throw new Error(`${ruling} has the value ${JSON.stringify(value)}; it takes ${expected}`);
  return value;
}

export function parseRulings(text: string, file: string): Ruling[] {
  const rows = asRecords(asObject(parseJson(text, file), file).rulings, file);
  const seen = new Set<string>();
  return rows.map((row) => {
    const unit = requireString(row, 'unit', file);
    const field = requireString(row, 'field', file);
    const value = valueOf(row.value, field, `${file}: the ruling ${unit} ${field}`);
    const ruling = {
      unit,
      field,
      value,
      source: requireString(row, 'source', file),
      reason: requireString(row, 'reason', file),
    };
    const key = `${ruling.unit} ${ruling.field}`;
    if (seen.has(key)) throw new Error(`${file}: two rulings for ${key}`);
    seen.add(key);
    return ruling;
  });
}
