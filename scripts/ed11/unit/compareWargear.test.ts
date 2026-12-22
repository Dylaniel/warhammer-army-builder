import { describe, expect, it } from 'vitest';
import type { WargearName } from '../aliases';
import { capAt, compareWargear, structuredRules } from './compareWargear';
import type { Comparison, PrintedText } from './compareWargear';
import { Findings } from './findings';
import type { Option, StructuredWargear } from './kdcWargear';
import type { ModelType } from './models';

// An invented Keeper, who starts with a Rake, a Bell and two Lamps.
const ITEMS = ['Rake', 'Bell', 'Lamp', 'Hoe', 'Net', 'Flag'];

const keeper: ModelType = {
  id: 'keeper',
  name: 'Keeper',
  min: 4,
  max: 8,
  statlineId: 'keeper',
  keys: ['keeper'],
  names: {},
};

const option = (replaces: string[], gives: string[], constraint = {}): Option => ({
  id: `${replaces.join('+')}>${gives.join('+')}`,
  modelId: null,
  replaces,
  choices: [gives],
  constraint: { any_number: true, ...constraint },
});

const structured = (options: Option[]): StructuredWargear => ({
  items: ITEMS.map((name) => ({ id: name.toLowerCase(), name, kind: 'weapon', weapons: [] })),
  defaults: [
    {
      modelId: 'keeper',
      items: [
        { itemId: 'rake', count: 1 },
        { itemId: 'bell', count: 1 },
        { itemId: 'lamp', count: 2 },
      ],
    },
  ],
  options,
  slots: [],
  limits: [],
  uniform: [],
  budgets: [],
});

const START = 'Every Keeper is equipped with: 1 Rake; 1 Bell; 2 Lamp.';
const RAKE = "This model's Rake can be replaced with 1 Hoe.";
const BELL = "This model's Bell can be replaced with 1 Net.";
const RAKE_LIMITED =
  'For every 4 models in this unit, 1 model can have their Rake replaced with 1 Hoe.';

const gdc = (sentences: string[], loadout = [START]): PrintedText => ({
  source: 'gdc',
  sentences,
  loadout,
});
const waha = (sentences: string[], loadout = [START]): PrintedText => ({
  source: 'wahapedia',
  sentences,
  loadout,
});

function compare(options: Option[], texts: PrintedText[], names: WargearName[] = []) {
  const findings = new Findings();
  const input: Comparison = {
    wargear: structured(options),
    texts,
    models: [keeper],
    sizes: [4, 8],
    names,
  };
  compareWargear(input, findings);
  return {
    findings,
    differences: findings.list.filter((f) => f.category === 'disagreement'),
    notes: findings.list.filter((f) => f.category === 'note'),
  };
}

const singles = [option(['rake'], ['hoe']), option(['bell'], ['net'])];
const both = option(['rake', 'bell'], ['hoe', 'net']);

describe('compareWargear: a swap made of printed swaps', () => {
  it('is not listed when two printed swaps add up to it', () => {
    expect(compare([...singles, both], [gdc([RAKE, BELL])]).differences).toEqual([]);
  });

  it('keeps the limits of its parts', () => {
    const capped = [option(['rake'], ['hoe'], { any_number: undefined, per_n_models: 4 })];
    const { differences } = compare(
      [...capped, option(['bell'], ['net']), both],
      [gdc([RAKE_LIMITED, BELL])]
    );
    expect(differences.map((d) => [d.kind, d.values, d.odd, d.result])).toEqual([
      ['wargear-limit', { kdc: 'no limit', gdc: '1 for every 4 models' }, [], 'no limit'],
    ]);
    expect(differences[0].detail).toBe(
      `replace Bell + Rake with Hoe + Net; printed as separate swaps: "${RAKE_LIMITED}" + "${BELL}"`
    );
  });

  it('agrees when the data limits it as its parts are limited', () => {
    const limit = { any_number: undefined, per_n_models: 4 };
    const options = [
      option(['rake'], ['hoe'], limit),
      option(['bell'], ['net']),
      option(['rake', 'bell'], ['hoe', 'net'], limit),
    ];
    expect(compare(options, [gdc([RAKE_LIMITED, BELL])]).differences).toEqual([]);
  });

  it('is listed when both printed swaps give up the only copy of an item', () => {
    const other = "This model's Rake can be replaced with 1 Net.";
    const twice = option(['rake', 'rake'], ['hoe', 'net']);
    const { differences } = compare(
      [option(['rake'], ['hoe']), option(['rake'], ['net']), twice],
      [gdc([RAKE, other])]
    );
    expect(differences.map((d) => d.values)).toEqual([
      { kdc: 'replace Rake + Rake with Hoe + Net', gdc: '(no row)' },
    ]);
  });

  it('is listed when it needs two choices of one sentence', () => {
    const choice = 'This model can be equipped with one of the following: 1 Net, 1 Flag';
    const { differences } = compare(
      [option([], ['net']), option([], ['flag']), option([], ['net', 'flag'])],
      [gdc([choice])]
    );
    expect(differences.map((d) => d.values!.kdc)).toEqual(['add Flag + Net']);
  });
});

describe('compareWargear: items kept and conditions', () => {
  it('reads a swap that hands one copy back as the swap of the rest', () => {
    const sentence = "This model's Rake and 2 Lamp can be replaced with 1 Hoe and 1 Lamp.";
    expect(compare([option(['rake', 'lamp'], ['hoe'])], [gdc([sentence])]).differences).toEqual([]);
  });

  const conditional =
    "If this model is equipped with 1 Bell, it can be equipped with 1 Flag (this model's 1 Bell cannot be replaced).";

  it('reads a conditional addition, and matches data that holds the item back', () => {
    const { differences, notes } = compare(
      [option(['bell'], ['flag', 'bell'])],
      [gdc([conditional])]
    );
    expect(differences).toEqual([]);
    expect(notes).toEqual([]);
  });

  it('lists an addition the data does not make depend on the item', () => {
    const { differences } = compare([option([], ['flag'])], [gdc([conditional])]);
    expect(differences.map((d) => d.values)).toEqual([
      { kdc: '(no row)', gdc: 'add Flag (only with Bell)' },
      { kdc: 'add Flag', gdc: '(no row)' },
    ]);
  });

  it('does not guess at a condition that locks another item', () => {
    const sentence =
      "If this model is equipped with 1 Bell, it can be equipped with 1 Flag (this model's 1 Rake cannot be replaced).";
    const { notes } = compare([option(['bell'], ['flag', 'bell'])], [gdc([sentence])]);
    expect(notes.map((n) => n.kind)).toContain('printed-option-not-compared');
  });
});

describe('compareWargear: what each source says', () => {
  it('names all three, who is outvoted and what the data holds', () => {
    const { differences } = compare(
      [option(['rake'], ['hoe'])],
      [gdc([RAKE_LIMITED]), waha([RAKE_LIMITED])]
    );
    expect(differences).toHaveLength(1);
    expect(differences[0]).toMatchObject({
      kind: 'wargear-limit',
      values: { kdc: 'no limit', gdc: '1 for every 4 models', wahapedia: '1 for every 4 models' },
      odd: ['kdc'],
      result: 'no limit',
    });
  });

  it('outvotes a text source that alone lacks a swap', () => {
    const { differences } = compare(singles, [gdc([RAKE]), waha([RAKE, BELL])]);
    expect(differences.map((d) => [d.kind, d.values, d.odd])).toEqual([
      [
        'wargear-option',
        {
          kdc: 'replace Bell with Net',
          gdc: '(no row)',
          wahapedia: 'replace Bell with Net',
        },
        ['gdc'],
      ],
    ]);
  });

  it('lets a source whose sentences cannot be read say nothing', () => {
    const odd = 'Whenever the lamps are lit, a bell may ring.';
    const { differences, notes } = compare([option(['rake'], ['hoe'])], [gdc([RAKE]), waha([odd])]);
    expect(differences).toEqual([]);
    expect(notes.map((n) => [n.path, n.detail])).toEqual([
      [
        'wargear.printed',
        `check by hand against the structured options (Wahapedia wording): "${odd}"`,
      ],
    ]);
  });

  it('lists a starting item on which one source differs from two', () => {
    const wrong = 'Every Keeper is equipped with: 1 Hoe; 1 Bell; 2 Lamp.';
    const { differences } = compare([], [gdc([], [wrong]), waha([])]);
    expect(differences.map((d) => [d.kind, d.odd, d.result])).toEqual([
      ['wargear-default', ['gdc'], '1 Bell, 1 Rake, 2 Lamp'],
    ]);
  });
});

describe('compareWargear: hand-confirmed names', () => {
  const printed = 'Every Keeper is equipped with: 1 Leaf Comb; 1 Bell; 2 Lamp.';
  const swap = "This model's Leaf Comb can be replaced with 1 Hoe.";
  const pair = { unit: 'u', printed: 'Leaf Comb', name: 'Rake', reason: 'Same tool.' };

  it('lists the two names as a difference without the pair', () => {
    const { differences } = compare([option(['rake'], ['hoe'])], [gdc([swap], [printed])]);
    expect(differences.map((d) => d.kind)).toEqual([
      'wargear-option',
      'wargear-option',
      'wargear-default',
    ]);
  });

  it('takes a confirmed pair as one item, and says so', () => {
    const { differences, notes, findings } = compare(
      [option(['rake'], ['hoe'])],
      [gdc([swap], [printed])],
      [pair]
    );
    expect(differences).toEqual([]);
    expect(notes.map((n) => [n.kind, n.detail])).toEqual([
      ['wargear-name', '"Leaf Comb" in game-datacards is taken as "Rake": Same tool.'],
    ]);
    expect(findings.namesUsed.has(pair)).toBe(true);
  });

  it('leaves unused a pair naming an item the unit does not have', () => {
    const other = { ...pair, name: 'Scythe' };
    const { findings } = compare([], [gdc([], [printed])], [other]);
    expect(findings.namesUsed.size).toBe(0);
  });
});

describe('compareWargear: every limit on what a swap gives', () => {
  type Change = Partial<StructuredWargear>;
  const budget = (count: number, perModels: number, ...itemIds: string[]) => ({
    itemIds: itemIds.length ? itemIds : ['hoe'],
    count,
    perModels,
  });
  const limit = (...steps: [number, number][]) => ({
    modelId: null,
    breakpoints: steps.map(([models, choices]) => ({ models, choices })),
    choices: [[{ itemId: 'hoe', count: 1 }]],
  });
  const alike = { modelId: null, choices: [{ substitute: false, items: limit().choices[0] }] };

  /** The uses the data allows of the one option, at each size, and how the report words it. */
  function limited(change: Change, sizes: number[], constraint = {}, gives = ['hoe']) {
    const wargear = { ...structured([option(['rake'], gives, constraint)]), ...change };
    const [rule] = structuredRules(
      wargear,
      (id) => id,
      (id) => id
    );
    const caps = [rule.cap, ...(rule.also ?? [])];
    const findings = new Findings();
    const sentence = `This model's Rake can be replaced with ${gives.map((g) => `1 ${g}`).join(' and ')}.`;
    compareWargear(
      { wargear, texts: [gdc([sentence])], models: [keeper], sizes, names: [] },
      findings
    );
    return {
      most: sizes.map((size) => Math.min(...caps.map((cap) => capAt(cap, size)))),
      words: findings.list.find((f) => f.kind === 'wargear-limit')?.values?.kdc,
    };
  }

  it('applies a budget alone, flat or for so many models', () => {
    expect(limited({ budgets: [budget(2, 0)] }, [4, 8])).toEqual({
      most: [2, 2],
      words: 'at most 2',
    });
    expect(limited({ budgets: [budget(1, 4)] }, [4, 7, 8])).toEqual({
      most: [1, 1, 2],
      words: '1 for every 4 models',
    });
  });

  it('counts the items of a budget, not the uses, over all the items it names', () => {
    const shared = { budgets: [budget(8, 10, 'hoe', 'net')] };
    expect(limited(shared, [4, 5, 10], {}, ['hoe', 'net'])).toEqual({
      most: [1, 2, 4],
      words: '2 per 5 models, pro rata',
    });
    expect(
      limited({ budgets: [budget(3, 0, 'hoe', 'net')] }, [8], {}, ['hoe', 'net']).most
    ).toEqual([1]);
  });

  it('keeps a budget that is tighter than the constraint, and the constraint when it is', () => {
    expect(limited({ budgets: [budget(1, 0)] }, [8], { max_count: 3 })).toEqual({
      most: [1],
      words: 'at most 1',
    });
    expect(limited({ budgets: [budget(3, 0)] }, [8], { max_count: 1 })).toEqual({
      most: [1],
      words: 'at most 1',
    });
  });

  it('words steps in proportion as a ratio', () => {
    expect(limited({ limits: [limit([4, 1], [8, 2])] }, [3, 4, 8, 12])).toEqual({
      most: [0, 1, 2, 3],
      words: '1 for every 4 models',
    });
  });

  it('follows uneven steps below, on and between them', () => {
    expect(limited({ limits: [limit([4, 1], [8, 3])] }, [3, 4, 6, 8, 11])).toEqual({
      most: [0, 1, 1, 3, 3],
      words: 'at most 1 from 4 models, at most 3 from 8 models',
    });
    expect(limited({ limits: [limit([0, 2], [8, 4])] }, [4, 8]).words).toBe(
      'at most 2 from 0 models, at most 4 from 8 models'
    );
    expect(limited({ limits: [limit([0, 1])] }, [4, 8])).toEqual({
      most: [1, 1],
      words: 'at most 1',
    });
  });

  it('applies two limits together, and a limit with the constraint', () => {
    const two = { limits: [limit([4, 2]), limit([0, 3])] };
    expect(limited(two, [4, 8])).toEqual({
      most: [2, 3],
      words: '2 for every 4 models and at most 3',
    });
    expect(limited({ limits: [limit([0, 3])] }, [8], { max_count: 1 }).most).toEqual([1]);
  });

  it('lets uniform lift the constraint but not a budget', () => {
    const change = { uniform: [alike], budgets: [budget(2, 0)] };
    expect(limited(change, [8], { max_count: 1 }).most).toEqual([2]);
  });
});

describe('compareWargear: combinations that keep an item', () => {
  const options = [option(['rake'], ['hoe', 'net'])];
  const handBack = (kept: string) =>
    `This model's ${kept} can be replaced with 1 ${kept} and 1 Net.`;
  const found = (sentences: string[], data = options) =>
    compare(data, [gdc(sentences)])
      .differences.filter((d) => d.kind === 'wargear-option')
      .map((d) => d.values!.gdc);

  it('counts a kept item the model starts with', () => {
    const parts = [option(['rake'], ['hoe']), option([], ['net'])];
    expect(found([RAKE, handBack('Bell')], [...options, ...parts])).toEqual([]);
  });

  it('needs the model to start with the kept item', () => {
    expect(found([RAKE, handBack('Flag')])).toContain('(no row)');
  });

  it('does not keep an item the swap gives up', () => {
    const flag = "This model's Bell can be replaced with 1 Flag.";
    const all = option(['rake', 'bell'], ['hoe', 'net', 'flag']);
    expect(found([RAKE, flag, handBack('Bell')], [all])).toContain('(no row)');
  });
});
