import { describe, expect, it } from 'vitest';
import { kdcLimits, perTypeLimit } from './kdcLimits';
import type { Budget, ItemCap, Option, StructuredWargear, Variant } from './kdcWargear';
import type { VariantBudget } from './kdcWargear';
import { describeWays, mostOfWay } from './swapLimits';
import type { Squad } from './swapLimits';

// Invented Keepers and one Warden. A Keeper starts with a Rake and a Bell.
const keepers = (keeper: number, warden = 0): Squad => ({
  size: keeper + warden,
  composition: { keeper, warden },
});
const items = (...ids: string[]) => ids.map((itemId) => ({ itemId, count: 1 }));

const option = (change: Partial<Option> = {}): Option => ({
  id: 'o1',
  modelId: null,
  replaces: ['rake'],
  choices: [['hoe']],
  constraint: { any_number: true },
  ...change,
});

const wargear = (change: Partial<StructuredWargear> = {}): StructuredWargear => ({
  items: [],
  defaults: [{ modelId: 'keeper', items: items('rake', 'bell') }],
  options: [],
  slots: [],
  limits: [],
  uniform: [],
  itemCaps: [],
  budgets: [],
  variants: [],
  variantBudgets: [],
  ...change,
});

/** The report's words for the option's first choice, and the uses at each squad. */
function limited(change: Partial<StructuredWargear>, squads: Squad[], of: Partial<Option> = {}) {
  const one = option(of);
  const [choice] = one.choices;
  const takes = choice.filter((id) => !one.replaces.includes(id));
  const limits = kdcLimits(wargear(change), { option: one, choice, takes }, (id) => id, squads);
  const way = { modelId: one.modelId, limits };
  return {
    words: describeWays([way], squads),
    most: squads.map((squad) => mostOfWay(way, squad)),
  };
}

const at = [keepers(4), keepers(5), keepers(10)];

describe('the option constraint', () => {
  const constrained = (constraint: Option['constraint']) => limited({}, at, { constraint });

  it('limits nothing when any number may take it, whatever the maximum', () => {
    expect(constrained({ any_number: true })).toEqual({ words: 'no limit', most: [4, 5, 10] });
    expect(constrained({ any_number: true, max_count: 2 }).words).toBe('no limit');
  });

  it('is at most 1 when nothing is said', () => {
    expect(constrained({})).toEqual({ words: 'at most 1', most: [1, 1, 1] });
    expect(constrained({ max_count: 3 })).toEqual({ words: 'at most 3', most: [3, 3, 3] });
  });

  it('is one for every N models, held to the maximum', () => {
    expect(constrained({ per_n_models: 5 })).toEqual({
      words: '1 for every 5 models',
      most: [0, 1, 2],
    });
    expect(constrained({ per_n_models: 5, max_count: 1 })).toEqual({
      words: '1 for every 5 models and at most 1',
      most: [0, 1, 1],
    });
  });

  it('is lifted by a uniform rule on what the swap takes, and by nothing else', () => {
    const uniform = [{ modelId: null, choices: [{ substitute: false, items: items('hoe') }] }];
    expect(limited({ uniform }, at, { constraint: {} }).words).toBe('no limit');
    const other = [{ modelId: null, choices: [{ substitute: false, items: items('net') }] }];
    expect(limited({ uniform: other }, at, { constraint: {} }).words).toBe('at most 1');
    const budgets = [{ itemIds: ['hoe'], count: 2, perModels: 0 }];
    expect(limited({ uniform, budgets }, at, { constraint: {} }).words).toBe('at most 2');
  });
});

describe('unit budgets', () => {
  const budget = (count: number, perModels: number, ...itemIds: string[]): Budget => ({
    itemIds: itemIds.length ? itemIds : ['hoe'],
    count,
    perModels,
  });

  it('is flat, or so many for so many models', () => {
    expect(limited({ budgets: [budget(2, 0)] }, at)).toEqual({
      words: 'at most 2',
      most: [2, 2, 2],
    });
    expect(limited({ budgets: [budget(1, 4)] }, at)).toEqual({
      words: '1 for every 4 models',
      most: [1, 1, 2],
    });
  });

  it('counts copies over all the items it names, not uses', () => {
    const both = { choices: [['hoe', 'net']] };
    expect(limited({ budgets: [budget(8, 10, 'hoe', 'net')] }, at, both)).toEqual({
      words: '2 per 5 models, pro rata',
      most: [1, 2, 4],
    });
    expect(limited({ budgets: [budget(3, 0, 'hoe', 'net')] }, at, both).most).toEqual([1, 1, 1]);
    expect(limited({ budgets: [budget(3, 0, 'flag')] }, at, both).words).toBe('no limit');
  });

  it('holds any one item to the duplicate limit', () => {
    const shared = { ...budget(4, 5, 'hoe', 'net'), duplicateLimit: 1 };
    expect(limited({ budgets: [shared] }, at)).toEqual({
      words: '1 for every 5 models',
      most: [0, 1, 2],
    });
    // Two different items take two of the four, and one of each item's one.
    expect(limited({ budgets: [shared] }, at, { choices: [['hoe', 'net']] }).most).toEqual([
      0, 1, 2,
    ]);
    // Two copies of one item use the duplicate limit twice.
    const twice = { choices: [['hoe', 'hoe']] };
    expect(limited({ budgets: [shared] }, at, twice).most).toEqual([0, 0, 1]);
  });
});

describe('composition limits', () => {
  const limit = (
    breakpoints: [number, number, number?][],
    modelId: string | null = null
  ): StructuredWargear['limits'][number] => ({
    modelId,
    breakpoints: breakpoints.map(([models, choices, perChoice]) => ({
      models,
      choices,
      ...(perChoice !== undefined && { perChoice }),
    })),
    choices: [items('hoe')],
  });

  it('gives the last step reached, nothing below the first and no growth after the last', () => {
    const squads = [keepers(3), keepers(5), keepers(10), keepers(15)];
    expect(
      limited(
        {
          limits: [
            limit([
              [10, 2],
              [5, 1],
            ]),
          ],
        },
        squads
      )
    ).toEqual({
      words: 'at most 1 from 5 models, at most 2 from 10 models',
      most: [0, 1, 2, 2],
    });
    expect(limited({ limits: [limit([[0, 1]])] }, squads).words).toBe('at most 1');
    expect(limited({ limits: [limit([])] }, squads).words).toBe('no limit');
  });

  it('holds one choice to perChoice', () => {
    expect(limited({ limits: [limit([[0, 3, 1]])] }, at)).toEqual({
      words: 'at most 1',
      most: [1, 1, 1],
    });
    expect(limited({ limits: [limit([[0, 2, 3]])] }, at).words).toBe('at most 2');
  });

  it('applies to its own model type, and where it or the swap names none', () => {
    const squads = [keepers(4, 1)];
    const warden = { limits: [limit([[0, 1]], 'warden')] };
    expect(limited(warden, squads, { modelId: 'keeper' }).words).toBe('no limit');
    expect(limited(warden, squads).words).toBe('at most 1');
    expect(limited({ limits: [limit([[0, 2]])] }, squads, { modelId: 'keeper' }).words).toBe(
      'at most 2'
    );
  });
});

describe('item caps', () => {
  const cap = (modelId: string | null, count: number, perModel = false): ItemCap => ({
    modelId,
    itemId: 'hoe',
    count,
    perModel,
  });
  const slot = (modelId: string | null) => ({
    modelId,
    picks: 1,
    repeats: false,
    alternate: false,
    choices: [items('hoe')],
  });
  const squads = [keepers(4, 1)];
  const capped = (itemCaps: ItemCap[], rows: (string | null)[], of: Partial<Option> = {}) =>
    limited({ itemCaps, slots: rows.map(slot) }, squads, of);

  it('adds up the rows that offer the item', () => {
    const two = [cap('keeper', 2), cap('warden', 1)];
    expect(capped(two, ['keeper', 'warden'])).toEqual({ words: 'at most 3', most: [3] });
    expect(capped([cap('keeper', 1)], ['keeper'])).toEqual({ words: 'at most 1', most: [1] });
  });

  it('is none when one of two rows offering the item has no checkbox cap', () => {
    expect(capped([cap('keeper', 1)], ['keeper', 'warden']).words).toBe('no limit');
  });

  it('is none for a checkbox each model of the row has', () => {
    expect(capped([cap('keeper', 1, true)], ['keeper']).words).toBe('no limit');
  });

  it("counts the swap's model type and the unit's own row", () => {
    const itemCaps = [cap('keeper', 1), cap('warden', 5), cap(null, 1)];
    const keeper = { modelId: 'keeper' };
    expect(capped(itemCaps, ['keeper', 'warden', null], keeper).words).toBe('at most 2');
    expect(capped([cap(null, 1)], [null]).words).toBe('at most 1');
  });

  it('counts uses when a swap takes several copies, and is none with no row offering it', () => {
    const two = { choices: [['hoe', 'hoe']] };
    expect(capped([cap('keeper', 3)], ['keeper'], two)).toEqual({ words: 'at most 1', most: [1] });
    expect(capped([cap('keeper', 1)], []).words).toBe('no limit');
  });
});

describe('a composition limit that pairs the new item with another', () => {
  const pairing = (names: string[], modelId: string | null = null) => ({
    modelId,
    breakpoints: [{ models: 0, choices: 1 }],
    choices: [items(...names)],
  });
  const words = (names: string[], change: Partial<Option> = {}) =>
    limited({ limits: [pairing(names)] }, at, change).words;

  it('counts where the other item is one the model keeps', () => {
    expect(words(['hoe', 'bell'])).toBe('at most 1');
    expect(words(['hoe', 'bell'], { modelId: 'keeper' })).toBe('at most 1');
  });

  it('does not count with an item the model gives up, or never had', () => {
    expect(words(['hoe', 'rake'])).toBe('no limit');
    expect(words(['hoe', 'net'])).toBe('no limit');
  });

  it('needs something the swap takes among its items', () => {
    expect(words(['bell'])).toBe('no limit');
  });

  it('looks at a type the swap can be made on, and at no other', () => {
    const defaults = [
      { modelId: 'keeper', items: items('rake', 'bell') },
      { modelId: 'warden', items: items('lamp') },
    ];
    const lamp = { defaults, limits: [pairing(['hoe', 'lamp'])] };
    // The Warden has no Rake to give up, also when the swap names it.
    expect(limited(lamp, at).words).toBe('no limit');
    expect(limited(lamp, [keepers(4, 1)], { modelId: 'warden' }).words).toBe('no limit');
    const rake = [defaults[0], { modelId: 'warden', items: items('rake', 'lamp') }];
    const armed = { ...lamp, defaults: rake };
    expect(limited(armed, [keepers(4, 1)], { modelId: 'warden' }).words).toBe('at most 1');
  });
});

describe('variants where only some model types can make the swap', () => {
  const variants = [{ modelId: 'keeper', name: 'Hoer', items: items('bell', 'hoe') }];
  const defaults = [
    { modelId: 'keeper', items: items('rake', 'bell') },
    { modelId: 'warden', items: items('lamp') },
  ];

  it('limit nothing when every model of those types may take one', () => {
    expect(limited({ variants, defaults }, [keepers(4, 1)]).words).toBe('no limit');
  });
});

describe('whole-model variants', () => {
  const variant = (name: string, ids: string[], maxCount?: number): Variant => ({
    modelId: 'keeper',
    name,
    items: items(...ids),
    ...(maxCount !== undefined && { maxCount }),
  });
  const budget = (change: Partial<VariantBudget> = {}): VariantBudget => ({
    modelId: 'keeper',
    variants: ['Hoer'],
    count: 1,
    perModels: 5,
    scope: 'unit',
    stepped: false,
    ...change,
  });
  const hoer = variant('Hoer', ['bell', 'hoe']);
  const squads = [keepers(4), keepers(5), keepers(9), keepers(10)];
  const budgeted = (change: Partial<VariantBudget>) =>
    limited({ variants: [hoer], variantBudgets: [budget(change)] }, squads);

  it('limits a swap that leaves a model as a variant with a budget', () => {
    expect(budgeted({})).toEqual({ words: '1 for every 5 models', most: [0, 1, 1, 2] });
    expect(budgeted({ perModels: 0, count: 2 })).toEqual({
      words: 'at most 2',
      most: [2, 2, 2, 2],
    });
    expect(budgeted({ count: 2, stepped: true })).toEqual({
      words: '2 for every 5 models',
      most: [0, 2, 2, 4],
    });
    expect(budgeted({ count: 4, perModels: 10 })).toEqual({
      words: '2 per 5 models, pro rata',
      most: [1, 2, 3, 4],
    });
  });

  it('matches the items exactly, repeats counted', () => {
    for (const ids of [['hoe'], ['bell', 'hoe', 'hoe']]) {
      const change = { variants: [variant('Hoer', ids)], variantBudgets: [budget()] };
      expect(limited(change, squads).words).toBe('no limit');
    }
  });

  it('is none when a type that can make the swap has no matching variant', () => {
    const defaults = [
      { modelId: 'keeper', items: items('rake', 'bell') },
      { modelId: 'warden', items: items('rake') },
    ];
    const change = { defaults, variants: [hoer], variantBudgets: [budget()] };
    expect(limited(change, squads).words).toBe('no limit');
    expect(limited(change, squads, { modelId: 'keeper' }).words).toBe('1 for every 5 models');
    // A type that does not start with what is given up cannot make the swap.
    const other = [defaults[0], { modelId: 'warden', items: items('flag') }];
    expect(limited({ ...change, defaults: other }, squads).words).toBe('1 for every 5 models');
  });

  it('takes a variant ceiling, and words the entry that decides', () => {
    const change = { variants: [variant('Hoer', ['bell', 'hoe'], 1)] };
    expect(limited(change, squads)).toEqual({ words: 'at most 1', most: [1, 1, 1, 1] });
    const slack = { ...change, variantBudgets: [budget({ perModels: 0, count: 3 })] };
    expect(limited(slack, squads).words).toBe('at most 1');
    // Neither alone gives the number at every size.
    expect(limited({ ...change, variantBudgets: [budget()] }, [keepers(4), keepers(10)])).toEqual({
      words: 'at most 0 at 4 models, at most 1 at 10 models',
      most: [0, 1],
    });
  });

  it('counts only the model types that start with what the option replaces', () => {
    // A Warden starts with a Bell but no Rake, so it cannot make this swap. Its variant
    // holds the same items as the Keeper's, and must not add to the limit.
    const defaults = [
      { modelId: 'keeper', items: items('rake', 'bell') },
      { modelId: 'warden', items: items('bell') },
    ];
    const wardenHoer: Variant = { modelId: 'warden', name: 'Hoer', items: items('bell', 'hoe') };
    const change = {
      defaults,
      variants: [hoer, wardenHoer],
      variantBudgets: [budget({ perModels: 0, count: 1 })],
    };
    expect(limited(change, [keepers(4, 2)])).toEqual({ words: 'at most 1', most: [1] });
  });

  it('never sums variants of several types past the squad, known or not', () => {
    const types = ['keeper', 'warden'];
    const change = {
      defaults: types.map((modelId) => ({ modelId, items: items('rake', 'bell') })),
      variants: types.map((modelId) => ({ ...hoer, modelId, maxCount: 10 })),
    };
    const unknown = { size: 4, composition: null };
    expect(limited(change, [unknown]).words).toBe('at most 4 at 4 models');
    expect(limited(change, [keepers(3, 1)]).words).toBe('at most 4 at 4 models');
  });

  it('shares a budget between two matching variants', () => {
    const variants = [hoer, variant('Old Hoer', ['hoe', 'bell'])];
    const shared = budget({ variants: ['Hoer', 'Old Hoer'] });
    expect(limited({ variants, variantBudgets: [shared] }, squads)).toEqual({
      words:
        'at most 0 at 4 models, at most 1 at 5 models, at most 1 at 9 models, at most 2 at 10 models',
      most: [0, 1, 1, 2],
    });
    const apart = [budget(), budget({ variants: ['Old Hoer'], perModels: 0 })];
    expect(limited({ variants, variantBudgets: apart }, squads).most).toEqual([1, 2, 2, 3]);
  });

  it('scales a model-row budget with the models of the type, or the squad when unknown', () => {
    const change = { variants: [hoer], variantBudgets: [budget({ scope: 'model-row' })] };
    const mixed = [keepers(4, 6), { size: 10, composition: null }];
    expect(limited(change, mixed, { modelId: 'keeper' }).most).toEqual([0, 2]);
    const unit = { ...change, variantBudgets: [budget()] };
    expect(limited(unit, mixed, { modelId: 'keeper' }).most).toEqual([2, 2]);
  });
});

describe('limits together', () => {
  const budgets = [{ itemIds: ['hoe'], count: 2, perModels: 0 }];

  it('writes one limit when it alone gives the number everywhere, else all of them', () => {
    expect(limited({ budgets }, at, { constraint: { max_count: 1 } })).toEqual({
      words: 'at most 1',
      most: [1, 1, 1],
    });
    expect(limited({ budgets }, at, { constraint: { per_n_models: 4 } })).toEqual({
      words: '1 for every 4 models',
      most: [1, 1, 2],
    });
    expect(limited({ budgets }, at, { constraint: { per_n_models: 2 } }).words).toBe('at most 2');
    expect(
      limited({ budgets }, [keepers(2), keepers(20)], { constraint: { per_n_models: 4 } }).words
    ).toBe('1 for every 4 models and at most 2');
  });

  it('writes all of them when no size is known', () => {
    expect(limited({ budgets }, [], { constraint: { max_count: 3 } }).words).toBe(
      'at most 3 and at most 2'
    );
  });

  it('never allows more than the models of the type the swap names', () => {
    expect(limited({ budgets }, [keepers(4, 1)], { modelId: 'warden' }).most).toEqual([1]);
  });
});

describe('a composition limit when no model type starts with what the option replaces', () => {
  const change = {
    defaults: [
      { modelId: 'keeper', items: items('bell') },
      { modelId: 'warden', items: items('lamp') },
    ],
    limits: [{ modelId: null, breakpoints: [{ models: 0, choices: 1 }], choices: [items('hoe')] }],
  };
  const named = { modelId: 'keeper' };

  it('does not apply, though the option names a type', () => {
    expect(limited(change, [keepers(4, 1)], named).words).toBe('no limit');
  });

  it('does not apply when only another type than the named one starts with it', () => {
    const defaults = [change.defaults[0], { modelId: 'warden', items: items('rake') }];
    expect(limited({ ...change, defaults }, [keepers(4, 1)], named).words).toBe('no limit');
    expect(limited({ ...change, defaults }, [keepers(4, 1)]).words).toBe('at most 1');
  });
});

describe('one swap written once for each model type', () => {
  const squad = keepers(4, 2);
  const swaps = ['keeper', 'warden'].map((modelId) => ({
    option: option({ modelId }),
    choice: ['hoe'],
    takes: ['hoe'],
  }));
  const most = (change: Partial<StructuredWargear>) => {
    const defaults = ['keeper', 'warden'].map((modelId) => ({ modelId, items: items('rake') }));
    const data = wargear({ defaults, ...change });
    return perTypeLimit(
      data,
      swaps,
      (id) => id,
      [squad],
      (id) => id
    ).most(squad);
  };
  const capped = (modelId: string | null) => ({
    modelId,
    breakpoints: [{ models: 0, choices: 1 }],
    choices: [items('hoe')],
  });

  it('counts a composition limit naming a type for that type, else once', () => {
    expect(most({ limits: [capped('keeper')] })).toBe(3);
    expect(most({ limits: [capped(null)] })).toBe(1);
  });

  it('counts an item cap once, over the rows of every type', () => {
    const slot = (modelId: string | null) => ({
      modelId,
      picks: 1,
      repeats: false,
      alternate: false,
      choices: [items('hoe')],
    });
    const cap = (modelId: string | null) => ({ modelId, itemId: 'hoe', count: 1, perModel: false });
    const rows = { slots: [slot('keeper'), slot('warden')] };
    expect(most({ ...rows, itemCaps: [cap('keeper'), cap('warden')] })).toBe(2);
    expect(most({ slots: [slot(null)], itemCaps: [cap(null)] })).toBe(1);
  });
});

describe('an item cap under a name several rows share', () => {
  const rows = ['keeper', 'warden'];
  const slot = (modelId: string) => ({
    modelId,
    picks: 1,
    repeats: false,
    alternate: false,
    choices: [items('hoe')],
  });
  const cap = (modelId: string) => ({ modelId, itemId: 'hoe', count: 1, perModel: false });
  // Both stand under the shared name, and the unit file gives them to the Keeper's row.
  const data = wargear({
    defaults: rows.map((modelId) => ({ modelId, items: items('rake') })),
    slots: [slot('keeper')],
    itemCaps: [cap('keeper')],
  });
  const shared = new Map<object, string[]>([data.slots[0], data.itemCaps[0]].map((e) => [e, rows]));
  const squad = keepers(4, 2);
  const swap = (modelId: string | null) => ({
    option: option({ modelId }),
    choice: ['hoe'],
    takes: ['hoe'],
  });
  const uses = (modelId: string | null, by?: Map<object, string[]>): number =>
    mostOfWay({ modelId, limits: kdcLimits(data, swap(modelId), (id) => id, [squad], by) }, squad);

  it('counts for each of those rows', () => {
    expect(uses('warden')).toBe(2);
    expect(uses('warden', shared)).toBe(1);
    expect(uses('keeper', shared)).toBe(1);
  });

  it('is for their models together', () => {
    expect(uses(null, shared)).toBe(1);
    const both = rows.map(swap);
    const limit = perTypeLimit(
      data,
      both,
      (id) => id,
      [squad],
      (id) => id,
      shared
    );
    expect(limit.most(squad)).toBe(1);
  });

  it('adds a cap of one of the rows to the shared one', () => {
    const own = { ...data, slots: [data.slots[0]], itemCaps: [data.itemCaps[0], cap('warden')] };
    const limits = kdcLimits(own, swap('warden'), (id) => id, [squad], shared);
    expect(mostOfWay({ modelId: 'warden', limits }, squad)).toBe(2);
  });
});

describe('variants of a swap written once for each model type', () => {
  it('are read for each type', () => {
    const variant = (modelId: string, maxCount: number): Variant => ({
      modelId,
      name: 'Hoer',
      items: items('hoe'),
      maxCount,
    });
    const data = wargear({
      defaults: ['keeper', 'warden'].map((modelId) => ({ modelId, items: items('rake') })),
      variants: [variant('keeper', 2), variant('warden', 1)],
    });
    const swaps = ['keeper', 'warden'].map((modelId) => ({
      option: option({ modelId }),
      choice: ['hoe'],
      takes: ['hoe'],
    }));
    const squad = keepers(4, 2);
    const limit = perTypeLimit(
      data,
      swaps,
      (id) => id,
      [squad],
      (id) => id
    );
    expect(limit.most(squad)).toBe(3);
  });
});
