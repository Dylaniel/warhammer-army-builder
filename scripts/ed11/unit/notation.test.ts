import { describe, expect, it } from 'vitest';
import { commonName, looseKey, modelName, statValue, withoutRemark } from './notation';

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
