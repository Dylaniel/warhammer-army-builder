import { describe, expect, it } from 'vitest';
import { combinations } from './combine';
import type { PrintedRule } from './combine';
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
});
