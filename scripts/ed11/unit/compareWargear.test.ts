import { describe, expect, it } from 'vitest';
import type { WargearName } from '../aliases';
import { compareWargear, structuredSwaps } from './compareWargear';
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
  itemCaps: [],
  budgets: [],
  variants: [],
  variantBudgets: [],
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
    squads: [4, 8].map((size) => ({ size, composition: { keeper: size } })),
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

  it('lists an addition whose needed item the model does not start with', () => {
    const sentence = conditional.replace(/Bell/g, 'Net');
    const { differences } = compare([option([], ['flag'])], [gdc([sentence])]);
    expect(differences.map((d) => d.values)).toEqual([
      { kdc: '(no row)', gdc: 'add Flag (only with Net)' },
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

describe('compareWargear: starting items a swap does not give up', () => {
  const needing = (item: string) => `1 model equipped with a ${item} can be equipped with 1 Flag.`;
  const flag = (modelId: string | null): Option => ({
    ...option([], ['flag'], { any_number: undefined }),
    modelId,
  });
  const listed = (modelId: string | null, item: string) =>
    compare([flag(modelId)], [gdc([needing(item)])]).differences.map((d) => d.kind);
  const keeps = (options: Option[], defaults: StructuredWargear['defaults']) =>
    structuredSwaps(
      { ...structured(options), defaults },
      (id) => id,
      (id) => id
    ).map((s) => s.rule.keeps);
  const starts = (modelId: string, ...items: string[]) => ({
    modelId,
    items: items.map((itemId) => ({ itemId, count: 1 })),
  });

  it('matches a swap that needs an item its model starts with', () => {
    expect(listed('keeper', 'Bell')).toEqual([]);
    expect(listed(null, 'Bell')).toEqual([]);
  });

  it('does not match one that needs an item the model does not start with', () => {
    expect(listed('keeper', 'Net')).toEqual(['wargear-option', 'wargear-option']);
    expect(listed('keeper', 'Bell')).toEqual([]);
  });

  it('keeps no item the swap gives up, but keeps the other copy of one', () => {
    const { defaults } = structured([]);
    const swaps = [option(['rake'], ['hoe']), option(['lamp'], ['net'])];
    expect(keeps(swaps, defaults)).toEqual([
      ['bell', 'lamp'],
      ['bell', 'lamp', 'rake'],
    ]);
  });

  it('keeps, naming no type, what every type starting with all it gives up keeps', () => {
    const defaults = [
      starts('keeper', 'rake', 'bell', 'lamp'),
      starts('warden', 'rake', 'bell', 'net'),
      // It has no Rake to give up, so it does not count.
      starts('moth', 'hoe'),
    ];
    expect(keeps([option(['rake'], ['flag'])], defaults)).toEqual([['bell']]);
    expect(keeps([option([], ['flag'])], defaults)).toEqual([undefined]);
  });

  it('words a limit item without the model type only 40kdc names', () => {
    const { differences } = compare(
      [flag('keeper')],
      [gdc(['2 models equipped with a Bell can be equipped with 1 Flag.'])]
    );
    expect(differences.map((d) => d.kind)).toEqual(['wargear-limit']);
    expect(differences[0].detail).toMatch(/^add Flag \(only with Bell\); printed: /);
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

  it('does not read a swap that gives up the other name without the pair', () => {
    const { differences, notes } = compare([option(['rake'], ['hoe'])], [gdc([swap], [printed])]);
    expect(differences.map((d) => d.kind)).toEqual(['wargear-default']);
    expect(notes.map((n) => n.kind)).toEqual(['printed-option-not-compared']);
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

describe('compareWargear: limits on each side', () => {
  const warden: ModelType = { ...keeper, id: 'warden', name: 'Warden', keys: ['warden'] };
  const squads = [
    { size: 5, composition: { keeper: 4, warden: 1 } },
    { size: 9, composition: { keeper: 8, warden: 1 } },
  ];
  const limits = (change: Partial<StructuredWargear>, sentence: string) => {
    const findings = new Findings();
    const wargear = { ...structured([option([], ['flag'])]), ...change };
    compareWargear(
      { wargear, texts: [gdc([sentence])], models: [keeper, warden], squads },
      findings
    );
    return findings.list.filter((f) => f.kind === 'wargear-limit').map((f) => f.values);
  };
  const ONE = '1 model can be equipped with 1 Flag.';
  const flags = {
    itemCaps: [{ modelId: 'keeper', itemId: 'flag', count: 1, perModel: false }],
    slots: [
      {
        modelId: 'keeper',
        picks: 1,
        repeats: false,
        alternate: false,
        choices: [[{ itemId: 'flag', count: 1 }]],
      },
    ],
  };

  it('agrees with a printed limit of one when the data offers one checkbox', () => {
    expect(limits({}, ONE)).toEqual([{ kdc: 'no limit', gdc: 'at most 1' }]);
    expect(limits(flags, ONE)).toEqual([]);
  });

  it('holds a printed sentence naming a model type to the models of that type', () => {
    const named = 'Any number of Warden models can each be equipped with 1 Flag.';
    expect(limits({}, named)).toEqual([
      {
        kdc: 'at most 5 at 5 models, at most 9 at 9 models',
        gdc: 'at most 1 at 5 models, at most 1 at 9 models',
      },
    ]);
  });
});

describe('compareWargear: a name several model types share', () => {
  const row = (id: string, name: string): ModelType => ({
    ...keeper,
    id,
    name,
    keys: [name.toLowerCase().replace(/[()]/g, '')],
    common: 'keeper',
  });
  const rows = [row('keeper', 'Keeper (lamp)'), row('keeper-2', 'Keeper (bell)')];
  const squads = [{ size: 5, composition: { keeper: 2, 'keeper-2': 3 } }];
  const listed = (models: ModelType[], sentence: string, modelId: string | null) => {
    const findings = new Findings();
    const data = { ...option([], ['flag']), modelId };
    compareWargear(
      { wargear: structured([data]), texts: [gdc([sentence], [])], models, squads },
      findings
    );
    return findings.list.filter((f) => f.category === 'disagreement');
  };
  const any = 'Any number of Keepers can each be equipped with 1 Flag.';

  it('fits the data\u2019s swap for any one of them', () => {
    expect(listed(rows, any, 'keeper-2').map((f) => f.kind)).toEqual(['wargear-limit']);
  });

  it('allows as many as the types of that name have together', () => {
    expect(listed(rows, any, null)).toEqual([]);
    const twins = [row('keeper', 'Keeper'), row('keeper-2', 'Keeper')];
    expect(listed(twins, any, null)).toEqual([]);
  });

  it('is shown by the shared name', () => {
    const sentence = 'Any number of Keepers can each be equipped with 1 Net.';
    expect(listed(rows, sentence, null).map((f) => f.values?.gdc)).toContain('Keeper: add Net');
  });

  it('holds swaps put together to the narrower of the names they give', () => {
    const findings = new Findings();
    const swaps = [
      'Any number of Keepers can each have their Rake replaced with 1 Hoe.',
      'Any number of Keeper (lamp) models can each have their Bell replaced with 1 Net.',
    ];
    const wargear = structured([option(['rake', 'bell'], ['hoe', 'net'])]);
    compareWargear({ wargear, texts: [gdc(swaps, [])], models: rows, squads }, findings);
    const limit = findings.list.find(
      (f) => f.kind === 'wargear-limit' && f.detail?.startsWith('replace Bell + Rake')
    );
    expect(limit?.values).toEqual({ kdc: 'at most 5 at 5 models', gdc: 'at most 2 at 5 models' });
  });

  it('puts two printed swaps together for one of them', () => {
    const findings = new Findings();
    const swaps = [
      "The Keeper's Rake can be replaced with 1 Hoe.",
      "The Keeper (lamp)'s Bell can be replaced with 1 Net.",
    ];
    const models = [row('keeper', 'Keeper (lamp)'), row('keeper-2', 'Keeper (bell)')];
    const wargear = structured([option(['rake', 'bell'], ['hoe', 'net'])]);
    wargear.options[0].modelId = 'keeper';
    compareWargear({ wargear, texts: [gdc(swaps, [])], models, squads: [] }, findings);
    expect(findings.list.filter((f) => f.values?.kdc?.includes('Bell + Rake'))).toEqual([]);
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

describe('compareWargear: a swap one source prints twice', () => {
  const lamp = "This model's Lamp can be replaced with 1 Hoe.";
  const again = "This model's lamp can be replaced with 1 hoe";
  const listed = (options: Option[], sentences: string[]) =>
    compare(options, [gdc(sentences)]).differences.map((d) => [d.kind, d.values]);

  it('counts once', () => {
    expect(listed([], [lamp, again])).toHaveLength(1);
    expect(listed([], [lamp, again])).toEqual(listed([], [lamp]));
  });

  it('does not make two swaps of one', () => {
    const doubled = [option(['lamp', 'lamp'], ['hoe', 'hoe'])];
    expect(listed(doubled, [lamp, again])).toEqual(listed(doubled, [lamp]));
  });
});

describe('compareWargear: starting equipment that is not compared', () => {
  const warden: ModelType = { ...keeper, id: 'warden', name: 'Warden', keys: ['warden'] };
  const said = (loadout: string[], models: ModelType[] = [keeper], texts?: PrintedText[]) => {
    const findings = new Findings();
    compareWargear(
      { wargear: structured([]), texts: texts ?? [gdc([], loadout)], models, squads: [] },
      findings
    );
    const of = (kind: string) => findings.list.filter((f) => f.kind === kind);
    return {
      defaults: of('wargear-default').map((f) => [f.detail, f.values]),
      notes: of('printed-loadout-not-compared').map((f) => f.detail),
    };
  };
  const hoe = 'Every Keeper is equipped with: 1 Hoe.';

  it('leaves out a model that shares its name with other rows, and says so', () => {
    const shared = { ...keeper, keys: ['keeper lamp'], common: 'keeper' };
    expect(said([hoe], [shared])).toEqual({
      defaults: [],
      notes: [
        'Keeper, as game-datacards has it: not compared, as several model types share its name',
      ],
    });
  });

  it('leaves out a model two lines name, but not one a single line and "every model" name', () => {
    const twice = said([hoe, '1 Keeper is equipped with: 1 Net.']);
    expect(twice.defaults).toEqual([]);
    expect(twice.notes).toEqual([
      'Keeper, as game-datacards has it: not compared, as two or more lines name it',
    ]);
    const own = said([hoe, 'Every model is equipped with: 1 Net.']);
    expect(own.defaults[0][1]).toMatchObject({ gdc: '1 Hoe' });
    expect(own.notes).toEqual([]);
  });

  it('leaves out a model two "every model" lines cover', () => {
    const lines = ['This model is equipped with: 1 Hoe.', 'This unit is equipped with: 1 Net.'];
    expect(said(lines).defaults).toEqual([]);
    expect(said(lines).notes).toHaveLength(1);
  });

  it('still compares the other source', () => {
    const lines = [hoe, '1 Keeper is equipped with: 1 Net.'];
    const out = said([], [keeper], [gdc([], lines), waha([], [hoe])]);
    expect(out.defaults).toEqual([
      ['Keeper', { kdc: '1 Bell, 1 Rake, 2 Lamp', wahapedia: '1 Hoe' }],
    ]);
    expect(out.notes).toHaveLength(1);
  });

  it('gives each of two joined names the line, and "(no row)" to a model none names', () => {
    const line = 'The Keeper and the Warden are equipped with: 1 Hoe.';
    const moth = { ...keeper, id: 'moth', name: 'Moth', keys: ['moth'] };
    expect(said([line], [keeper, warden, moth]).defaults.map(([name, v]) => [name, v])).toEqual([
      ['Keeper', { kdc: '1 Bell, 1 Rake, 2 Lamp', gdc: '1 Hoe' }],
      ['Warden', { kdc: '(no row)', gdc: '1 Hoe' }],
    ]);
  });

  it('splits a part printed with commas when every piece is an item', () => {
    expect(said(['Every Keeper is equipped with: 1 Rake, 1 Bell and 2 Lamp.'])).toEqual({
      defaults: [],
      notes: [],
    });
    const unknown = said(['Every Keeper is equipped with: 1 Rake, 1 Bell and 2 Torch.']);
    expect(unknown.defaults[0][1]).toMatchObject({ gdc: '1 Rake, 1 Bell and 2 Torch' });
  });

  it('leaves out a model a line with "also" or "additionally" names', () => {
    const extra = 'The Warden is additionally equipped with: 1 Net.';
    const out = said([hoe, extra], [keeper, warden]);
    expect(out.defaults.map(([name]) => name)).toEqual(['Keeper']);
    expect(out.notes).toEqual([
      'Warden, as game-datacards has it: not compared, ' +
        'as a line naming it says "also" or "additionally"',
    ]);
    const plain = said([hoe, 'The Warden is equipped with: 1 Net.'], [keeper, warden]);
    expect(plain.defaults.map(([name]) => name)).toEqual(['Keeper', 'Warden']);
    expect(plain.notes).toEqual([]);
  });

  it('takes "nothing" for no items', () => {
    const line = 'This model is equipped with: nothing.';
    expect(said([line]).defaults[0][1]).toEqual({ kdc: '1 Bell, 1 Rake, 2 Lamp', gdc: '' });
  });
});

describe('compareWargear: one swap written once for each model type', () => {
  const warden: ModelType = { ...keeper, id: 'warden', name: 'Warden', keys: ['warden'] };
  const typed = (modelId: string, constraint = {}): Option => ({
    ...option([], ['flag'], constraint),
    modelId,
  });
  const each = [typed('keeper'), typed('warden')];
  const listed = (
    options: Option[],
    sentences: string[],
    change: Partial<StructuredWargear> = {}
  ) => {
    const findings = new Findings();
    compareWargear(
      {
        wargear: { ...structured(options), ...change },
        texts: [gdc(sentences, [])],
        models: [keeper, warden],
        squads: [{ size: 5, composition: { keeper: 4, warden: 1 } }],
      },
      findings
    );
    return findings.list
      .filter((f) => f.category === 'disagreement')
      .map((f) => [f.kind, f.values]);
  };
  const any = 'Any number of models can each be equipped with 1 Flag.';
  const one = '1 model can be equipped with 1 Flag.';

  it('is one statement when the sentence names no type', () => {
    expect(listed(each, [any])).toEqual([]);
  });

  it('stays one for each type when the sentence names a type', () => {
    expect(listed(each, ['Any number of Warden models can each be equipped with 1 Flag.'])).toEqual(
      [['wargear-option', { kdc: 'Keeper: add Flag', gdc: '(no row)' }]]
    );
  });

  it('takes a sentence with the same items as naming the type, whatever it needs', () => {
    const needs = '1 Warden equipped with a Bell can be equipped with 1 Flag.';
    const kdc = listed(each, [needs]).map(([, values]) => (values as { kdc: string }).kdc);
    expect(kdc).toContain('Keeper: add Flag');
  });

  it('is listed once when no source prints it, but keeps a lone type', () => {
    expect(listed(each, [])).toEqual([['wargear-option', { kdc: 'add Flag', gdc: '(no row)' }]]);
    expect(listed([typed('keeper'), typed('keeper')], [])).toEqual([
      ['wargear-option', { kdc: 'Keeper: add Flag', gdc: '(no row)' }],
    ]);
  });

  it('adds up what each type may, wording those that differ by type', () => {
    const options = [
      typed('keeper', { any_number: undefined, max_count: 2 }),
      typed('warden', { any_number: undefined }),
    ];
    expect(listed(options, [one])).toEqual([
      ['wargear-limit', { kdc: 'Keeper: at most 2; Warden: at most 1', gdc: 'at most 1' }],
    ]);
  });

  it('writes each squad when the numbers differ but the words do not', () => {
    const options = [
      typed('keeper', { any_number: undefined }),
      typed('warden', { any_number: undefined }),
    ];
    expect(listed(options, [one])).toEqual([
      ['wargear-limit', { kdc: 'at most 2 at 5 models', gdc: 'at most 1 at 5 models' }],
    ]);
  });

  it('counts a shared budget once for the total', () => {
    const budgets = [{ itemIds: ['flag'], count: 1, perModels: 0 }];
    expect(listed(each, [one], { budgets })).toEqual([]);
    expect(listed(each, [one])).toEqual([['wargear-limit', { kdc: 'no limit', gdc: 'at most 1' }]]);
  });
});

describe('compareWargear: a footnote a quoted sentence points to', () => {
  const starred = '1 model can be equipped with 1 Flag*.';
  const plain = '1 model can be equipped with 1 Flag.';
  const note = '* To a maximum of one for each lamp.';
  const details = (texts: PrintedText[], options = [option([], ['flag'])]) =>
    compare(options, texts).differences.map((d) => d.detail);

  it('follows the sentence, once', () => {
    const texts = [gdc([starred, note]), waha([starred, note])];
    const quote = `printed: "${starred}"; footnote: "${note}"`;
    expect(details(texts, [])).toEqual([quote]);
  });

  it('is left out after a sentence without "*", and is not taken from the other source', () => {
    expect(details([gdc([plain, note])])).toEqual([`add Flag; printed: "${plain}"`]);
    expect(details([gdc([starred]), waha([plain, note])])).toEqual([
      `add Flag; printed: "${starred}"; printed: "${plain}"`,
    ]);
  });

  it('is not pointed to by a bold pair in the sentence', () => {
    const bold = '1 model can be equipped with 1 **Flag**.';
    expect(details([gdc([bold, '** Another matter.'])])).toEqual([`add Flag; printed: "${bold}"`]);
  });

  it('is no line that merely starts with a bold pair', () => {
    const marked = '1 model can be equipped with 1 Flag**.';
    // With a mark further on or without one, the line leads with no footnote mark.
    for (const line of ['**Note** bring a lamp.', '**Note** bring a lamp**.'])
      expect(details([gdc([marked, line])], []), line).toEqual([`printed: "${marked}"`]);
    // A real mark still finds its line, which may itself hold bold words.
    const real = '** To a **maximum** of one.';
    expect(details([gdc([marked, real])], [])).toEqual([
      `printed: "${marked}"; footnote: "${real}"`,
    ]);
  });
});

describe('compareWargear: which 40kdc options of one swap are joined', () => {
  const type = (id: string, name: string): ModelType => ({ ...keeper, id, name, keys: [id] });
  const rows = [keeper, type('warden', 'Warden'), type('moth', 'Moth')];
  const add = (modelId: string | null, keepsBell = false): Option => ({
    ...option(keepsBell ? ['bell'] : [], keepsBell ? ['bell', 'flag'] : ['flag']),
    id: `${modelId}-${keepsBell}`,
    modelId,
  });
  const needsBell = '1 model equipped with a Bell can be equipped with 1 Flag.';
  const swaps = (options: Option[]) => {
    const findings = new Findings();
    compareWargear(
      {
        wargear: structured(options),
        texts: [gdc([needsBell], [])],
        models: rows,
        squads: [{ size: 6, composition: { keeper: 4, warden: 1, moth: 1 } }],
      },
      findings
    );
    return findings.list
      .filter((f) => f.kind === 'wargear-option')
      .map((f) => (f.values as { kdc: string }).kdc);
  };

  it('joins two types of which only one writes the needed item, adding their limits', () => {
    const one = (modelId: string, keepsBell: boolean): Option => ({
      ...add(modelId, keepsBell),
      constraint: {},
    });
    const findings = new Findings();
    compareWargear(
      {
        // Only the keeper starts with a Bell by the defaults; the warden's option writes it.
        wargear: structured([one('keeper', false), one('warden', true)]),
        texts: [gdc([needsBell], [])],
        models: rows,
        squads: [{ size: 5, composition: { keeper: 4, warden: 1 } }],
      },
      findings
    );
    const differences = findings.list.filter((f) => f.category === 'disagreement');
    expect(differences.map((f) => [f.kind, f.values])).toEqual([
      ['wargear-limit', { kdc: 'at most 2 at 5 models', gdc: 'at most 1 at 5 models' }],
    ]);
  });

  it('lists an option no printed swap is the same as apart, naming its model', () => {
    expect(swaps([add('keeper', true), add('warden')])).toContain('Warden: add Flag');
  });

  it('joins the options no printed swap is the same as with each other', () => {
    const listed = swaps([add('keeper', true), add('warden'), add('moth')]);
    expect(listed).toContain('add Flag');
    expect(listed.filter((text) => text.startsWith('Warden') || text.startsWith('Moth'))).toEqual(
      []
    );
  });

  it('joins none when one of them names no model type', () => {
    const findings = new Findings();
    const options = [add('warden'), add('moth'), add(null)];
    compareWargear(
      { wargear: structured(options), texts: [gdc([], [])], models: rows, squads: [] },
      findings
    );
    const listed = findings.list.filter((f) => f.kind === 'wargear-option');
    expect(listed.map((f) => (f.values as { kdc: string }).kdc)).toEqual([
      'Warden: add Flag',
      'Moth: add Flag',
      'add Flag',
    ]);
  });
});

describe('compareWargear: a uniform rule', () => {
  it('writes a choice without items as "nothing"', () => {
    const wargear: StructuredWargear = {
      ...structured([]),
      uniform: [
        {
          modelId: 'keeper',
          choices: [
            { substitute: false, items: [] },
            { substitute: false, items: [{ itemId: 'flag', count: 1 }] },
          ],
        },
      ],
    };
    const findings = new Findings();
    compareWargear({ wargear, texts: [gdc([], [])], models: [keeper], squads: [] }, findings);
    expect(findings.list.find((f) => f.kind === 'wargear-limit')?.values?.kdc).toBe(
      'all models alike: nothing or Flag'
    );
  });
});

/** A comparison over `ITEMS` and more items of the data, and the report items of one kind. */
function withItems(
  extra: string[],
  options: Option[],
  texts: PrintedText[],
  names: WargearName[] = []
) {
  const wargear = structured(options);
  wargear.items.push(
    ...extra.map((name) => ({
      id: name.toLowerCase(),
      name,
      kind: 'weapon' as const,
      weapons: [],
    }))
  );
  const findings = new Findings();
  compareWargear(
    { wargear, texts, models: [keeper], squads: [{ size: 4, composition: { keeper: 4 } }], names },
    findings
  );
  const of = (kind: string) => findings.list.filter((f) => f.kind === kind);
  return { findings, of };
}

describe('compareWargear: which item a printed name is', () => {
  const swap = "This model's Rake can be replaced with 1 Moth Lamp.";
  const orb = option(['rake'], ['moth lamp (spare)']);

  it('takes the one item whose name is that once its remarks are left off', () => {
    const run = withItems(['Moth Lamp (spare)'], [orb], [gdc([swap])]);
    expect(run.of('wargear-option')).toEqual([]);
  });

  it('takes none when two items are so named, and writes it as printed', () => {
    const run = withItems(['Moth Lamp (spare)', 'Moth Lamp (bright)'], [orb], [gdc([swap])]);
    expect(run.of('wargear-option').map((f) => f.values!.gdc)).toContain(
      'replace Rake with Moth Lamp'
    );
  });

  it('writes an item the data does not have as printed, without its marks', () => {
    const odd = "This model's Rake can be replaced with 1 Glow\u2011Stick*.";
    const one = withItems([], [], [gdc([odd]), waha([])]);
    expect(one.of('wargear-option').map((f) => f.values!.gdc)).toEqual([
      'replace Rake with Glow\u2011Stick',
    ]);
  });

  it('writes starting equipment as the data names it, else as printed', () => {
    const line = 'Every Keeper is equipped with: 1 rake*; 1 Moth\u2019s Glow\u2011Stick.';
    const run = withItems([], [], [gdc([], [line])]);
    expect(run.of('wargear-default').map((f) => f.values!.gdc)).toEqual([
      '1 Moth\u2019s Glow\u2011Stick, 1 Rake',
    ]);
  });

  it('matches a hand-confirmed name by its loose key, and counts it only when read', () => {
    const pair = { unit: 'u', printed: 'Leaf Combs', name: 'Rake', reason: 'r' };
    const read = "This model's Leaf Comb can be replaced with 1 Hoe.";
    const run = withItems([], [option(['rake'], ['hoe'])], [gdc([read])], [pair]);
    expect(run.of('wargear-option')).toEqual([]);
    expect(run.findings.namesUsed.has(pair)).toBe(true);
    // Unread only once its names are looked up: the other item is not the unit's.
    const unread = "This model's Leaf Comb and Torch can be replaced with 1 Hoe.";
    const other = withItems([], [], [gdc([unread])], [pair]);
    expect(other.findings.namesUsed.size).toBe(0);
  });
});

describe('compareWargear: a sentence that was not read', () => {
  const options = [option(['rake'], ['hoe']), option(['bell'], ['net'])];
  const hidden = 'When the lamps are lit, a bell may ring a net.';
  const listed = (waha_: string[], extra: string[] = []) =>
    withItems(extra, options, [gdc([RAKE, BELL]), waha(waha_)])
      .of('wargear-option')
      .map((f) => f.values);

  it('keeps its source silent about a swap whose new item it names', () => {
    expect(listed([RAKE, hidden])).toEqual([]);
  });

  it('does not keep it silent about a swap whose new item it does not name', () => {
    // "bell" is what the swap gives up, and "nets" only as part of another word.
    for (const other of ['A bell may ring.', 'A bell may ring in a cabinet.'])
      expect(listed([RAKE, other]), other).toEqual([
        { kdc: 'replace Bell with Net', gdc: 'replace Bell with Net', wahapedia: '(no row)' },
      ]);
  });

  it('knows an item by its name without remarks and by a hand-confirmed one', () => {
    const run = (sentence: string, names: WargearName[] = []) =>
      withItems(
        ['Moth Lamp (spare)'],
        [option([], ['moth lamp (spare)'])],
        [gdc([RAKE]), waha([RAKE, sentence])],
        names
      )
        .of('wargear-option')
        .filter((f) => f.values!.kdc?.includes('Moth'));
    expect(run('A moth lamp may glow.').map((f) => Object.keys(f.values!))).toEqual([
      ['kdc', 'gdc'],
    ]);
    // Only one source says something then: nothing is listed.
    const silent = withItems(
      ['Moth Lamp (spare)'],
      [option([], ['moth lamp (spare)'])],
      [gdc(['A moth lamp may glow.'])]
    );
    expect(silent.of('wargear-option')).toEqual([]);
    const pair = { unit: 'u', printed: 'Lantern', name: 'Moth Lamp (spare)', reason: 'r' };
    const said = (names: WargearName[]) =>
      withItems(
        ['Moth Lamp (spare)'],
        [option([], ['moth lamp (spare)'])],
        [waha([RAKE, 'A lantern may glow.'])],
        names
      )
        .of('wargear-option')
        .filter((f) => f.values!.kdc?.includes('Moth'));
    expect(said([])).toHaveLength(1);
    expect(said([pair])).toEqual([]);
  });

  it('is noted once for one wording, whatever prints it', () => {
    const run = withItems([], [], [gdc([hidden]), waha([hidden.replace(',', '').toUpperCase()])]);
    expect(run.of('printed-option-not-compared').map((f) => f.path)).toEqual([
      'wargear.printed.options[0]',
    ]);
  });
});

describe('compareWargear: a limit in words that was not read', () => {
  const starred = "This model's Rake can be replaced with 1 Hoe*.";
  const note = '* Once for each lamp.';
  const capped = option(['rake'], ['hoe'], { any_number: undefined, max_count: 2 });

  it('keeps the swap and says nothing of its limit, with a note', () => {
    const run = withItems([], [capped], [gdc([starred, note]), waha([starred, note])]);
    expect(run.of('wargear-option')).toEqual([]);
    expect(run.of('wargear-limit')).toEqual([]);
    expect(run.of('printed-limit-not-compared').map((f) => [f.path, f.detail])).toEqual([
      [
        'wargear.printed.options[0]',
        `check its limit by hand against the structured options: "${starred}"; ` +
          `footnote: "${note}"`,
      ],
    ]);
  });

  it('leaves the limit of the other source to be compared', () => {
    const run = withItems([], [capped], [gdc([RAKE]), waha([starred])]);
    expect(run.of('wargear-limit').map((f) => f.values)).toEqual([
      { kdc: 'at most 2', gdc: 'no limit' },
    ]);
    expect(run.of('printed-limit-not-compared').map((f) => [f.path, f.detail])).toEqual([
      [
        'wargear.printed',
        `check its limit by hand against the structured options (Wahapedia wording): "${starred}"`,
      ],
    ]);
  });

  it('holds for a combination with such a part', () => {
    const both = option(['rake', 'bell'], ['hoe', 'net'], {
      any_number: undefined,
      max_count: 2,
    });
    const run = withItems([], [...singles, both], [gdc([starred, BELL])]);
    expect(run.of('wargear-option')).toEqual([]);
    expect(run.of('wargear-limit').filter((f) => f.detail?.includes('Bell + Rake'))).toEqual([]);
  });

  it('takes as footnote only a line led by a run of the same length', () => {
    const lines = [starred, '** Another matter.', note];
    const run = withItems([], [], [gdc(lines)]);
    expect(run.of('printed-limit-not-compared')[0].detail).toContain(`footnote: "${note}"`);
    expect(run.of('printed-limit-not-compared')[0].detail).not.toContain('Another matter');
  });
});

describe('compareWargear: odd is voted on meaning', () => {
  it('counts two wordings of one number as one statement', () => {
    const squads = [{ size: 8, composition: { keeper: 8 } }];
    const findings = new Findings();
    const texts = [
      gdc(['2 models can each have their Rake replaced with 1 Hoe.']),
      waha([RAKE_LIMITED]),
    ];
    const wargear = structured([option(['rake'], ['hoe'])]);
    compareWargear({ wargear, texts, models: [keeper], squads }, findings);
    expect(
      findings.list.filter((f) => f.kind === 'wargear-limit').map((f) => [f.values, f.odd])
    ).toEqual([
      [{ kdc: 'no limit', gdc: 'at most 2', wahapedia: '1 for every 4 models' }, ['kdc']],
    ]);
  });
});

describe('compareWargear: starting equipment sentences that give no line', () => {
  const warden: ModelType = { ...keeper, id: 'warden', name: 'Warden', keys: ['warden'] };
  const hoe = 'The Warden is equipped with: 1 Hoe.';
  const run = (loadout: string[]) => {
    const findings = new Findings();
    compareWargear(
      { wargear: structured([]), texts: [gdc([], loadout)], models: [keeper, warden], squads: [] },
      findings
    );
    const of = (kind: string) => findings.list.filter((f) => f.kind === kind);
    return {
      defaults: of('wargear-default').map((f) => f.detail),
      notes: of('printed-loadout-not-compared').map((f) => f.detail),
    };
  };

  it('notes one that is not read, and says nothing of the types without a line', () => {
    const odd = 'The Keeper is equipped with: 1 Net: see below.';
    expect(run([hoe, odd, odd.replace('.', '')])).toEqual({
      defaults: ['Warden'],
      notes: [`not read in game-datacards: "${odd}"`],
    });
  });

  it('does the same for one that names no model type', () => {
    const other = 'The Moth is equipped with: 1 Net.';
    expect(run([hoe, other])).toEqual({
      defaults: ['Warden'],
      notes: [`not read in game-datacards: "${other}"`],
    });
    expect(run([other]).notes).toEqual([`not read in game-datacards: "${other}"`]);
  });

  it('still says a type has no row when every sentence gives a line', () => {
    expect(run([hoe]).defaults).toEqual(['Keeper', 'Warden']);
  });
});

describe('compareWargear: a uniform rule with substitutes', () => {
  it('names them as exceptions and outvotes nobody', () => {
    const items = (itemId: string) => [{ itemId, count: 1 }];
    const wargear: StructuredWargear = {
      ...structured([]),
      uniform: [
        {
          modelId: 'keeper',
          choices: [
            { substitute: true, items: items('flag') },
            { substitute: false, items: items('hoe') },
            { substitute: false, items: items('net') },
            { substitute: true, items: items('bell') },
          ],
        },
      ],
    };
    const findings = new Findings();
    compareWargear({ wargear, texts: [gdc([]), waha([])], models: [keeper], squads: [] }, findings);
    const item = findings.list.find((f) => f.kind === 'wargear-limit');
    expect([item?.values?.kdc, item?.odd]).toEqual([
      'all models alike: Hoe or Net, except those that take Flag or Bell',
      [],
    ]);
  });
});

describe('compareWargear: one limit note for a sentence both sources print', () => {
  it('quotes it once, with the footnotes of both', () => {
    const starred = "This model's Rake can be replaced with 1 Hoe*.";
    const run = withItems(
      [],
      [],
      [gdc([starred, '* Once a day.']), waha([starred, '* Once a week.'])]
    );
    expect(run.of('printed-limit-not-compared').map((f) => f.detail)).toEqual([
      `check its limit by hand against the structured options: "${starred}"; ` +
        'footnote: "* Once a day."; footnote: "* Once a week."',
    ]);
  });
});

describe('compareWargear: a plural without a number', () => {
  const LAMPS = "This model's Lamps can be replaced with 1 Hoe.";
  const all = option(['lamp', 'lamp'], ['hoe']);
  const kdc = (sentence: string, wargear = structured([all])) => {
    const findings = new Findings();
    const warden = { ...keeper, id: 'warden', name: 'Warden', keys: ['warden'] };
    const models = wargear.defaults.length > 1 ? [keeper, warden] : [keeper];
    const squads = [{ size: 4, composition: { keeper: 4 } }];
    compareWargear({ wargear, texts: [gdc([sentence])], models, squads }, findings);
    return findings.list.filter((f) => f.kind === 'wargear-option').map((f) => f.values);
  };
  const one = (values: Record<string, string> | undefined) => values?.gdc;

  it('gives up every copy the model starts with', () => {
    expect(kdc(LAMPS)).toEqual([]);
  });

  it('is one copy for a singular, with "each", or with a number', () => {
    for (const sentence of [
      "This model's Lamp can be replaced with 1 Hoe.",
      "This model's Lamps can each be replaced with 1 Hoe.",
      "This model's 1 Lamps can be replaced with 1 Hoe.",
      'The Keeper\u2019s Lamps can be replaced with 1 Hoe.',
    ])
      expect(kdc(sentence).map(one), sentence).toContain('(no row)');
  });

  it('is one copy of an item whose own name ends in "s"', () => {
    const data = structured([option(['lamps', 'lamps'], ['hoe'])]);
    data.items.push({ id: 'lamps', name: 'Moth Lamps', kind: 'weapon', weapons: [] });
    data.defaults[0].items.push({ itemId: 'lamps', count: 2 });
    const sentence = "This model's Moth Lamps can be replaced with 1 Hoe.";
    expect(kdc(sentence, data).map(one)).toContain('(no row)');
  });

  it('is one copy when two model types start with different numbers', () => {
    const data = structured([all]);
    const lamps = (count: number) => ({ modelId: 'warden', items: [{ itemId: 'lamp', count }] });
    data.defaults.push(lamps(3));
    expect(kdc(LAMPS, data).map(one)).toContain('(no row)');
    data.defaults[1] = lamps(2);
    expect(kdc(LAMPS, data)).toEqual([]);
  });
});

describe('compareWargear: the detail about a sentence not read', () => {
  const detail = (other: string, sentences = [RAKE]) =>
    compare([option(['bell'], ['net'])], [gdc(sentences), waha([...sentences, other])])
      .differences.filter((f) => f.values!.kdc === 'replace Bell with Net')
      .map((f) => f.detail);
  const may = 'a printed sentence could not be read and may cover this';

  it('stands where an unread sentence names an item the swap takes', () => {
    expect(detail('A net may hang.')).toEqual([may]);
  });

  it('stands too where none of that source\u2019s sentences could be read', () => {
    const both_ = compare(
      [option(['bell'], ['net'])],
      [gdc([RAKE]), waha(['A net may hang.'])]
    ).differences.filter((f) => f.values!.kdc === 'replace Bell with Net');
    expect(both_.map((f) => f.detail)).toEqual([may]);
  });

  it('is left out where the unread sentence does not', () => {
    expect(detail('A bell may ring.')).toEqual([undefined]);
  });
});
