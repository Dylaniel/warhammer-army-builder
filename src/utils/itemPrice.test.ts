import { describe, expect, it } from 'vitest';

import { getItemPrice, itemKeyOf } from './itemPrice';

describe('itemKeyOf', () => {
  it('lowers the case and turns everything else into single spaces', () => {
    expect(itemKeyOf('  Ember-Hook (mk. 2) ')).toBe('ember hook mk 2');
  });
});

describe('getItemPrice', () => {
  it('is the price of one copy of a paid item', () => {
    expect(getItemPrice({ wargearPoints: { 'ember hook': 10 } }, 'ember hook')).toBe(10);
  });

  it('is undefined for a free item: no list, no entry, 0 or a bad value', () => {
    expect(getItemPrice({}, 'ember hook')).toBeUndefined();
    expect(getItemPrice({ wargearPoints: {} }, 'ember hook')).toBeUndefined();
    [0, -1, Number.NaN, Number.POSITIVE_INFINITY, '3'].forEach((bad) => {
      const wargearPoints = { 'ember hook': bad } as unknown as Record<string, number>;
      expect(getItemPrice({ wargearPoints }, 'ember hook')).toBeUndefined();
    });
  });
});
