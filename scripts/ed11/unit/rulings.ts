// The hand-kept `11th/rulings.json`: values an official update page settles. Each names the
// unit, the field (a report path), the value, the line it comes from and why.

import { asObject, asRecords, parseJson, requireString } from '../json';

export interface Ruling {
  /** Official unit id. */
  unit: string;
  field: string;
  value: string | number;
  source: string;
  reason: string;
}

export function parseRulings(text: string, file: string): Ruling[] {
  const rows = asRecords(asObject(parseJson(text, file), file).rulings, file);
  const seen = new Set<string>();
  return rows.map((row) => {
    const { value } = row;
    if (typeof value !== 'string' && typeof value !== 'number')
      throw new Error(`${file}: a ruling has no "value"`);
    const ruling = {
      unit: requireString(row, 'unit', file),
      field: requireString(row, 'field', file),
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
