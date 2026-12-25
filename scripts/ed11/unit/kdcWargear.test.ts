import { describe, expect, it } from 'vitest';
import { Findings } from './findings';
import { inexpressible, structuredWargear, unlistedItemIds } from './kdcWargear';
import type { Limit, Option, StructuredWargear, VariantBudget } from './kdcWargear';
import type { ModelType } from './models';
import { kdcUnit } from './unitFixture';

const wargear = (change: Partial<StructuredWargear> = {}): StructuredWargear => ({
  items: [],
  defaults: [],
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

describe('unlistedItemIds', () => {
  const ghost = [{ itemId: 'ghost', count: 1 }];
  const staff = [{ itemId: 'staff', count: 1 }];
  const listed = ['staff', 'wand'].map((id) => ({
    id,
    name: id,
    kind: 'weapon' as const,
    weapons: ['a-weapon-id'],
  }));
  const slot = { modelId: null, picks: 1, repeats: false, alternate: false };
  const uniform = (items: typeof ghost) => [
    { modelId: null, choices: [{ substitute: false, items }] },
  ];

  it.each<[string, Partial<StructuredWargear>]>([
    ['a default', { defaults: [{ modelId: 'keeper', items: ghost }] }],
    ['what an option gives up', { options: [option('o', { replaces: ['ghost'] })] }],
    ['what an option gives', { options: [option('o', { choices: [['wand'], ['ghost']] })] }],
    ['a slot', { slots: [{ ...slot, choices: [staff, ghost] }] }],
    ['a limit', { limits: [limit([ghost])] }],
    ['a uniform rule', { uniform: uniform(ghost) }],
    ['a cap', { itemCaps: [{ modelId: null, itemId: 'ghost', count: 1, perModel: false }] }],
    ['a budget', { budgets: [{ itemIds: ['staff', 'ghost'], count: 1, perModels: 0 }] }],
    ['a variant', { variants: [{ modelId: null, name: 'Lit', items: ghost }] }],
  ])('finds an unknown item id in %s', (_, place) => {
    expect(unlistedItemIds(wargear({ items: listed, ...place }))).toEqual(['ghost']);
  });

  it('takes listed ids, and no model id or variant name for one', () => {
    const variantBudget = { modelId: 'moth', variants: ['Lit'], count: 1, perModels: 0 };
    expect(
      unlistedItemIds(
        wargear({
          items: listed,
          defaults: [{ modelId: 'moth', items: staff }],
          options: [option('o', { modelId: null }), option('p', { modelId: 'moth' })],
          slots: [{ ...slot, choices: [staff] }],
          variantBudgets: [{ ...variantBudget, scope: 'unit', stepped: false }],
        })
      )
    ).toEqual([]);
  });

  it('names each unknown id once, in order', () => {
    const options = [option('o', { replaces: ['moth', 'kite'], choices: [['moth']] })];
    expect(unlistedItemIds(wargear({ options }))).toEqual(['kite', 'moth']);
  });
});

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

describe('inexpressible: variant budgets', () => {
  const budget = (variants: string[]): VariantBudget => ({
    modelId: 'keeper',
    variants,
    count: 1,
    perModels: 5,
    scope: 'unit',
    stepped: false,
  });

  it('names a budget shared by several variants, and not one on a single variant', () => {
    const shared = budget(['Hoer', 'Netter']);
    expect(inexpressible(wargear({ variantBudgets: [budget(['Hoer']), shared] }))).toEqual([
      { reason: 'one cap shared by several choices', rule: shared },
    ]);
  });
});

describe('structuredWargear: the limits read from the composition and unit', () => {
  const type = (id: string, name: string): ModelType => ({
    id,
    name,
    min: 1,
    max: 5,
    statlineId: id,
    keys: [name.toLowerCase()],
    names: {},
  });
  const widget = (model: string | undefined, id: string, input: string, start = 0) => ({
    ...(model !== undefined && { model }),
    id,
    input,
    default: start,
  });
  const read = () => {
    const compositions = [
      {
        unit_id: 'keeper-watch',
        models: [
          { name: 'Warden', default_weapon_ids: ['staff'] },
          {
            name: 'Keeper',
            default_weapon_ids: ['rake'],
            loadout_variants: [
              { name: 'Plain', weapon_ids: ['rake'] },
              { name: 'Lamper', weapon_ids: ['tin-lamp', 'tin-lamp'], max_count: 2 },
            ],
            loadout_variant_budgets: [
              { variant_names: ['Lamper'], count: 1, per_models: 5, scope: 'model-row' },
              { variant_names: ['Lamper'], count: 2, per_models: 0, scope: 'unit', stepped: true },
            ],
          },
          { name: 'Elder', default_weapon_ids: [] },
        ],
        loadout: {
          stock: [
            { model: 'Warden', models: 1, items: [] },
            { model: 'Keeper', models: 4, items: [{ id: 'flag', count: 3 }] },
            { model: 'Elder', models: 2, individual: true, items: [] },
          ],
          slots: [],
          uniform: [],
          limits: [
            {
              breakpoints: [
                { models: 0, choices: 2, per_choice: 1 },
                { models: 5, choices: 3 },
              ],
              choices: [],
            },
          ],
          options: [
            widget('Keeper', 'bell', 'checkbox'),
            widget('Keeper', 'bell', 'checkbox'),
            widget('Keeper', 'flag', 'checkbox', 3),
            widget('Keeper', 'net', 'checkbox'),
            widget('Keeper', 'net', 'stepper'),
            widget('Warden', 'bell', 'checkbox'),
            widget('Elder', 'bell', 'checkbox'),
            widget(undefined, 'horn', 'checkbox'),
          ],
        },
      },
    ];
    const record = {
      wargear_budgets: [
        { items: ['bell'], count: 2, per_models: 5, duplicate_limit: 1 },
        { items: ['flag'], count: 1, per_models: 0 },
      ],
    };
    return structuredWargear(
      kdcUnit({ compositions, record }),
      [type('warden', 'Warden'), type('keeper', 'Keeper'), type('elder', 'Elder')],
      new Map(),
      new Findings(),
      () => undefined
    );
  };
  const cap = (modelId: string | null, itemId: string, count: number, perModel: boolean) => ({
    modelId,
    itemId,
    count,
    perModel,
  });

  it('caps the items a row offers only as checkboxes', () => {
    expect(read().itemCaps).toEqual([
      // Two checkboxes; a row of four shows its widgets once.
      cap('keeper', 'bell', 2, false),
      // The stock copies are more than the one checkbox.
      cap('keeper', 'flag', 3, false),
      // A single model whose starting widgets are all checkboxes, and a row listed one by one.
      cap('warden', 'bell', 1, true),
      cap('elder', 'bell', 1, true),
      // The unit's own row is never per model.
      cap(null, 'horn', 1, false),
    ]);
  });

  it('copies budgets, variants and their budgets, omitting what the source lacks', () => {
    const { budgets, variants, variantBudgets, limits } = read();
    expect(budgets).toEqual([
      { itemIds: ['bell'], count: 2, perModels: 5, duplicateLimit: 1 },
      { itemIds: ['flag'], count: 1, perModels: 0 },
    ]);
    expect(variants).toEqual([
      { modelId: 'keeper', name: 'Plain', items: [{ itemId: 'rake', count: 1 }] },
      {
        modelId: 'keeper',
        name: 'Lamper',
        items: [{ itemId: 'tin-lamp', count: 2 }],
        maxCount: 2,
      },
    ]);
    const budget = { modelId: 'keeper', variants: ['Lamper'] };
    expect(variantBudgets).toEqual([
      { ...budget, count: 1, perModels: 5, scope: 'model-row', stepped: false },
      { ...budget, count: 2, perModels: 0, scope: 'unit', stepped: true },
    ]);
    expect(limits[0].breakpoints).toEqual([
      { models: 0, choices: 2, perChoice: 1 },
      { models: 5, choices: 3 },
    ]);
  });
});

describe('structuredWargear items and names', () => {
  const built = () =>
    structuredWargear(
      kdcUnit({
        compositions: [
          {
            models: [
              {
                name: 'Keeper',
                loadout_variants: [{ name: 'Lamp\u2011 bearer', weapon_ids: ['staff'] }],
                loadout_variant_budgets: [{ variant_names: ['Lamp\u2011 bearer'], count: 1 }],
              },
            ],
          },
        ],
        weapons: [{ id: 'lamp', name: 'Lamp' }],
        wargear: [{ id: 'lamp', name: 'Lamp case' }],
        wargearOptions: [],
      }),
      [],
      new Map(),
      new Findings(),
      () => undefined
    );

  it('lists an id once, as the weapon', () => {
    expect(built().items).toEqual([{ id: 'lamp', name: 'Lamp', kind: 'weapon', weapons: [] }]);
  });

  it('cleans the names of variants and their budgets', () => {
    expect(built().variants[0].name).toBe('Lamp- bearer');
    expect(built().variantBudgets[0].variants).toEqual(['Lamp- bearer']);
  });
});
