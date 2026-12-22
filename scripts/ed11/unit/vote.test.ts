import { describe, expect, it } from 'vitest';
import { formatTag, parseTag, statValue } from './notation';
import { Findings } from './findings';
import { vote } from './vote';

describe('vote', () => {
  it('takes the value all three give', () => {
    expect(vote({ kdc: '4', gdc: '4', wahapedia: '4' })).toEqual({
      value: '4',
      odd: [],
      unanimous: true,
    });
  });

  it.each([
    [{ kdc: '5', gdc: '4', wahapedia: '4' }, 'kdc'],
    [{ kdc: '4', gdc: '5', wahapedia: '4' }, 'gdc'],
    [{ kdc: '4', gdc: '4', wahapedia: '5' }, 'wahapedia'],
  ])('takes two of three and names the odd one out: %j', (statements, odd) => {
    expect(vote(statements)).toMatchObject({ value: '4', odd: [odd] });
  });

  it('settles nothing when all differ, two differ, or only one speaks', () => {
    expect(vote({ kdc: '1', gdc: '2', wahapedia: '3' }).value).toBeNull();
    expect(vote({ gdc: '2', wahapedia: '3' }).value).toBeNull();
    expect(vote({ gdc: '2' }).value).toBeNull();
    expect(vote({}).value).toBeNull();
  });

  it('takes two sources that agree when the third is silent', () => {
    expect(vote({ gdc: '2', wahapedia: '2' }).value).toBe('2');
  });
});

describe('notation', () => {
  it('reads different ways of writing one value as one', () => {
    expect(new Set([statValue('8"'), statValue('8'), statValue(8)]).size).toBe(1);
    expect(statValue('3+')).toBe(statValue(3));
    expect(statValue('D6+1')).toBe('D6+1');
    expect(statValue('20+"')).toBe('20');
    expect(statValue('\u20112')).toBe('-2');
    expect(statValue('melee')).toBe('Melee');
    expect(statValue('')).toBeNull();
    expect(statValue(Number.NaN)).toBeNull();
  });

  it('reads different spellings of one ability tag as one', () => {
    expect(parseTag('GLOW 2')).toEqual(parseTag('Glow 2'));
    expect(parseTag('ANTI-MOTH 2+')).toEqual({ key: 'anti-moth', value: '2+' });
    expect(formatTag(parseTag('BRIGHT GLOW: KITE/LAMP')!)).toBe('Bright Glow: Kite/Lamp');
    expect(formatTag(parseTag('BRIGHT GLOW 1: non-KITE/LAMP')!)).toBe(
      'Bright Glow 1: non-Kite/Lamp'
    );
  });
});

describe('Findings', () => {
  it('lists a disagreement, and a gap only when nothing is settled', () => {
    const findings = new Findings();
    expect(findings.settle('stat', 'a', { kdc: '1', gdc: '2', wahapedia: '2' })).toBe('2');
    expect(findings.settle('stat', 'b', { gdc: '1', wahapedia: '2' })).toBeNull();
    expect(findings.list.map((f) => `${f.category} ${f.path}`)).toEqual([
      'disagreement a',
      'disagreement b',
      'gap b',
    ]);
  });

  it('applies a ruling over the vote and remembers that it was used', () => {
    const findings = new Findings(new Map([['b', 2]]));
    expect(findings.settle('stat', 'b', { gdc: '1', wahapedia: '2' })).toBe('2');
    expect(findings.list.map((f) => f.category)).toEqual(['disagreement']);
    expect(Array.from(findings.ruled)).toEqual(['b']);
  });
});
