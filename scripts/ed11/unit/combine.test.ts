import { describe, expect, it } from 'vitest';
import { combinations } from './combine';
import type { Join, PrintedRule } from './combine';
import type { Rule } from './printedRules';

const rule = (change: Partial<Rule>): Rule => ({
  model: null,
  replaces: [],
  gives: [],
  cap: { kind: 'free' },
  ...change,
});

const part = (index: number, change: Partial<Rule>): PrintedRule => ({
  rule: rule(change),
  sentence: `sentence ${index}`,
  index,
});

describe('combinations', () => {
  // An invented model starts with two Bells: it gives one up and keeps the other.
  const want = rule({ replaces: ['bell'], gives: ['flag', 'net'], keeps: ['bell'] });
  const holdings = [{ model: 'keeper', items: ['bell', 'bell'] }];

  it('does not use a part that needs the copy the swap gives up', () => {
    // The first part gives up a Bell and takes a Net; the second adds a Flag if the model
    // has a Bell. The Bell it needs is the one the swap gives up, so the pair is refused.
    const parts = [
      part(0, { replaces: ['bell'], gives: ['net'] }),
      part(1, { needs: ['bell'], gives: ['flag'] }),
    ];
    expect(combinations(want, parts, holdings)).toEqual([]);
  });

  const two = rule({ replaces: ['bell', 'bell'], gives: ['flag', 'net'] });
  const parts = (first: string | null, second: string | null) => [
    part(0, { model: first, replaces: ['bell'], gives: ['net'] }),
    part(1, { model: second, replaces: ['bell'], gives: ['flag'] }),
  ];

  it('does not put together parts that name different types', () => {
    expect(combinations(two, parts('keeper', 'warden'), holdings)).toEqual([]);
    expect(combinations(two, parts('keeper', null), holdings)).toHaveLength(1);
  });

  it('asks the narrower of two fitting names for the items', () => {
    // "keeper" is the name two rows share; only the lamp row starts with two Bells.
    const rows = ['lamp keeper', 'net keeper'];
    const join: Join = (a, b) => {
      if (a === null || a === b) return b;
      if (b === null) return a;
      if (a === 'keeper' && rows.includes(b)) return b;
      return b === 'keeper' && rows.includes(a) ? a : undefined;
    };
    const lamp = [{ model: 'lamp keeper', items: ['bell', 'bell'] }];
    expect(combinations(two, parts('keeper', 'keeper'), lamp, join)).toHaveLength(1);
    expect(combinations(two, parts('keeper', 'lamp keeper'), lamp, join)).toHaveLength(1);
    expect(combinations(two, parts('keeper', 'net keeper'), lamp, join)).toEqual([]);
    expect(combinations(two, parts('lamp keeper', 'net keeper'), lamp, join)).toEqual([]);
  });
});
