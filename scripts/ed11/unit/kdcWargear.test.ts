import { describe, expect, it } from 'vitest';
import { inexpressible } from './kdcWargear';
import type { Limit, Option, StructuredWargear } from './kdcWargear';

const wargear = (change: Partial<StructuredWargear> = {}): StructuredWargear => ({
  items: [],
  defaults: [],
  options: [],
  slots: [],
  limits: [],
  uniform: [],
  budgets: [],
  ...change,
});

const option = (id: string, change: Partial<Option> = {}): Option => ({
  id,
  modelId: 'keeper',
  replaces: ['staff'],
  choices: [['wand']],
  constraint: {},
  ...change,
});

const limit = (choices: Limit['choices']): Limit => ({
  modelId: null,
  breakpoints: [{ models: 3, choices: 1 }],
  choices,
});

const reasons = (w: StructuredWargear) => inexpressible(w).map((i) => i.reason);

describe('inexpressible', () => {
  it('passes a one-choice cap and plain swaps with the known conditions', () => {
    const plain = wargear({
      limits: [limit([[{ itemId: 'wand', count: 1 }]])],
      options: [
        option('o1', { constraint: { any_number: true } }),
        option('o2', { constraint: { per_n_models: 5, max_count: 2 } }),
      ],
    });
    expect(inexpressible(plain)).toEqual([]);
  });

  it('names a cap shared by several choices', () => {
    const shared = limit([[{ itemId: 'wand', count: 1 }], [{ itemId: 'hook', count: 1 }]]);
    expect(inexpressible(wargear({ limits: [shared] }))).toEqual([
      { reason: 'one cap shared by several choices', rule: shared },
    ]);
  });

  it('names a choice every model must take alike', () => {
    const rule = { modelId: null, choices: [] };
    expect(inexpressible(wargear({ uniform: [rule] }))).toEqual([
      { reason: 'all models must take the same choice', rule },
    ]);
  });

  it('names a swap that gives up or gives two copies of an item', () => {
    for (const change of [{ replaces: ['staff', 'staff'] }, { choices: [['wand', 'wand']] }]) {
      expect(reasons(wargear({ options: [option('o1', change)] }))).toEqual([
        'more than one copy of an item moves at once',
      ]);
    }
  });

  it('names the conditions it does not read', () => {
    const odd = option('o1', { constraint: { any_number: true, moon: 1, tide: 2 } });
    expect(reasons(wargear({ options: [odd] }))).toEqual(['unread condition: moon, tide']);
  });

  it('lists together the swaps of one model type that give up overlapping items', () => {
    const one = option('o1');
    const both = option('o2', { replaces: ['staff', 'hook'] });
    expect(inexpressible(wargear({ options: [one, both] }))).toEqual([
      { reason: 'swaps that give up overlapping but different items', rule: [one, both] },
    ]);
  });

  it('accepts overlaps between model types and swaps giving up the same items', () => {
    const other = option('o2', { modelId: 'warden', replaces: ['staff', 'hook'] });
    expect(reasons(wargear({ options: [option('o1'), other, option('o3')] }))).toEqual([]);
  });
});
