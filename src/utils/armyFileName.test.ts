import { describe, it, expect } from 'vitest';
import { toAllArmiesFileName, toArmyFileName } from './armyFileName';

describe('toAllArmiesFileName', () => {
  it('formats a given UTC date as openforge-armies-YYYY-MM-DD.json with zero-padded month and day', () => {
    expect(toAllArmiesFileName(new Date('2026-01-05T08:30:00Z'))).toBe(
      'openforge-armies-2026-01-05.json'
    );
    expect(toAllArmiesFileName(new Date('2026-12-18T23:59:59Z'))).toBe(
      'openforge-armies-2026-12-18.json'
    );
  });

  it('produces a valid .json filename when called with no arguments or an invalid Date', () => {
    expect(toAllArmiesFileName()).toMatch(/^openforge-armies-\d{4}-\d{2}-\d{2}\.json$/);
    expect(toAllArmiesFileName(new Date(Number.NaN))).toMatch(
      /^openforge-armies-\d{4}-\d{2}-\d{2}\.json$/
    );
  });
});

describe('toArmyFileName', () => {
  it('strips unsafe characters, collapses whitespace, and ends in .json', () => {
    expect(toArmyFileName('  My: Bad/Army*Name?  ')).toBe('My Bad Army Name.json');
    expect(toArmyFileName('Ork Horde.json')).toBe('Ork Horde.json');
  });

  it('falls back to army.json for empty or reserved Windows device names', () => {
    for (const name of ['', '   ', '...', 'CON', 'nul.txt', 'COM1', 'LPT2']) {
      expect(toArmyFileName(name)).toBe('army.json');
    }
  });

  it('truncates long names by code point without splitting surrogate pairs', () => {
    const emoji = '🔥';
    const long = `${emoji.repeat(105)}`;
    const result = toArmyFileName(long);
    expect(result).toBe(`${emoji.repeat(100)}.json`);
  });
});
