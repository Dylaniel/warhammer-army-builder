import { describe, expect, it } from 'vitest';
import { parseRulings } from './rulings';

const ruling = { unit: 'u', field: 'f', value: 'present', source: 's', reason: 'r' };
const parse = (...rulings: object[]) => parseRulings(JSON.stringify({ rulings }), 'rulings.json');

describe('parseRulings', () => {
  it('reads a text or a number as the value', () => {
    expect(parse(ruling, { ...ruling, field: 'g', value: 3 }).map((r) => r.value)).toEqual([
      'present',
      3,
    ]);
  });

  it('refuses any other value and a missing one', () => {
    expect(() => parse({ ...ruling, value: true })).toThrow('has no "value"');
    expect(() => parse({ ...ruling, value: undefined })).toThrow('has no "value"');
  });

  it('refuses two rulings for one field of a unit', () => {
    expect(() => parse(ruling, { ...ruling, value: 'absent' })).toThrow('two rulings for u f');
  });
});
