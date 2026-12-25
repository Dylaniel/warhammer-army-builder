import { describe, expect, it } from 'vitest';
import { commonName, formatTag, looseKey, modelName, parseTag, statValue } from './notation';
import { withoutRemark } from './notation';

describe('looseKey', () => {
  it('writes "men" as "man" and "wolves" as "wolf" in each word', () => {
    expect(looseKey('Lamp Men with Night-Wolves')).toBe(looseKey('lamp man with night wolf'));
  });

  it('takes a final "s" off, but not from "ss", and joins no other irregular plural', () => {
    expect(looseKey('Glass Keepers')).toBe('glass keeper');
    expect(looseKey('Lamp Knives')).toBe('lamp knive');
  });
});

describe('modelName', () => {
  it('removes the EPIC HERO tag and trailing marks, in any order', () => {
    expect(modelName('Lamp Warden \u2013 Epic Hero*')).toBe('Lamp Warden');
    expect(modelName('Keepers*:.')).toBe('Keepers');
    expect(modelName('Keeper * - EPIC HERO.')).toBe('Keeper');
    expect(modelName('Epic Hero Keeper')).toBe('Epic Hero Keeper');
  });
});

describe('shared names', () => {
  it('drops a trailing remark, and "with ...", from the common name', () => {
    expect(withoutRemark('Keeper (Hook)')).toBe('Keeper');
    expect(commonName('Keepers (Hook)')).toBe('keeper');
    expect(commonName('Keeper with lamp.')).toBe('keeper');
    expect(commonName('Keeper of Lamps')).toBe('keeper of lamp');
  });
});

describe('statValue', () => {
  it('drops the "+" of a roll but keeps the one of a movement', () => {
    expect(statValue('3+')).toBe('3');
    expect(statValue('20+"', true)).toBe('20+');
    expect(statValue('8"', true)).toBe('8');
  });
});

describe('parseTag', () => {
  it('splits the subject, the rating and the condition, in lower case', () => {
    expect(parseTag('[ANTI\u2011MOTH 2+]')).toEqual({ key: 'anti-moth', value: '2+' });
    expect(parseTag('Bright Glow 1: non-KITE/LAMP')).toEqual({
      key: 'bright glow',
      value: '1: non-kite/lamp',
    });
    expect(parseTag('Twin-linked')).toEqual({ key: 'twin-linked', value: '' });
    expect(parseTag(' ')).toBeNull();
  });

  it('reads every form of rating, dice with a count before them too', () => {
    for (const rating of ['2', '12', 'd3', '2d3', 'd6+1', '2d6+3', '4+'])
      expect(parseTag(`Glow ${rating.toUpperCase()}`), rating).toEqual({
        key: 'glow',
        value: rating,
      });
  });
});

describe('formatTag', () => {
  const written = [
    'Anti-Moth 2+',
    'Anti-Kite/Lamp 4+',
    'Anti-non-Kite/Lamp 4+',
    'Anti-Tall Kite 3+',
    'Twin-linked',
    'Bright Glow 1: non-Kite/Lamp',
    'Bright Glow 2D3: Kite/non-Lamp',
    'Bright Glow: non-Lamp',
  ];

  it.each(written)('writes %j from any spelling of it', (tag) => {
    for (const printed of [tag, tag.toUpperCase(), tag.toLowerCase()])
      expect(formatTag(parseTag(printed)!), printed).toBe(tag);
  });

  it.each(written)('keeps what %j says when it is read back', (tag) => {
    const read = parseTag(tag)!;
    expect(parseTag(formatTag(read))).toEqual(read);
  });

  it('takes a condition that has capitals, as a ruling may write it', () => {
    expect(formatTag({ key: 'bright glow', value: '2: non-Kite' })).toBe('Bright Glow 2: non-Kite');
  });
});
