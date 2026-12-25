import { describe, expect, it } from 'vitest';
import { isCombatPatrol, readKdc } from './kdc';
import type { KdcFolder } from './kdc';
import { kdcUnit } from './unit/unitFixture';

const folder: KdcFolder = {
  folder: 'testers',
  units: [
    {
      id: 'lamp',
      name: 'Lamp Wardens',
      external_refs: [
        { namespace: 'mfm', id: 'official-1' },
        { namespace: 'game-datacards', id: 'other' },
      ],
      points: [{ models: 3, cost: 40, unit_count_min: 1, unit_count_max: null }],
      model_count: { min: 3, max: 6 },
      keywords: ['Infantry'],
      weapon_ids: ['wick'],
      ability_ids: ['shine', 'missing-ability'],
    },
    { id: 'boxed', name: 'Boxed Wardens', game_modes: ['combat-patrol'] },
  ],
  compositions: [
    {
      unit_id: 'lamp',
      models: [{ name: 'Warden', default_weapon_ids: ['wick'] }],
      loadout: { stock: [{ items: [{ id: 'lantern', count: 1 }] }] },
      added_models: [{ name: 'Spark', default_weapon_ids: ['ember', 'ghost-ember'] }],
    },
    { unit_id: 'lamp', game_modes: ['combat-patrol'] },
  ],
  wargearOptions: [
    { unit_id: 'lamp', replaces: ['wick'], replacement_choice: [['torch', 'ghost-item']] },
  ],
  wargear: [{ id: 'lantern', name: 'Lantern' }],
  weapons: [{ id: 'wick' }, { id: 'torch' }, { id: 'ember' }, { id: 'unused' }],
  leaderAttachments: [{ leader_id: 'lamp', eligible_bodyguard_ids: ['x'] }, { leader_id: 'boxed' }],
};

describe('readKdc', () => {
  const data = readKdc(
    [folder],
    [{ folder: 'testers', abilities: [{ ability_id: 'shine', name: 'Shine' }] }]
  );

  it('leaves out Combat Patrol records', () => {
    expect(data.combatPatrol).toEqual(['testers/boxed']);
    expect(data.units.map((u) => u.id)).toEqual(['lamp']);
    expect(isCombatPatrol({ game_modes: ['standard', 'combat-patrol'] })).toBe(false);
    expect(isCombatPatrol({})).toBe(false);
  });

  it('joins a unit to its items, abilities and attachments, listing what no file defines', () => {
    const [unit] = data.units;
    expect(unit.officialIds).toEqual(['official-1']);
    expect(unit.points).toEqual([
      { models: 3, cost: 40, modelsMax: null, unitCountMin: 1, unitCountMax: null },
    ]);
    expect(unit.compositions).toHaveLength(1);
    expect(unit.weapons.map((w) => w.id)).toEqual(['wick', 'ember', 'torch']);
    expect(unit.wargear.map((w) => w.id)).toEqual(['lantern']);
    expect(unit.abilities.map((a) => a.definition.name)).toEqual(['Shine']);
    expect(unit.leaderAttachments).toHaveLength(1);
    expect(unit.unresolved).toEqual(['ghost-ember', 'ghost-item', 'missing-ability']);
  });

  it('reads the items of models added during a game', () => {
    const [unit] = data.units;
    expect(unit.weapons.map((w) => w.id)).toContain('ember');
    expect(unit.unresolved).toContain('ghost-ember');
  });

  it('reports a cost or model count that is missing or not a number', () => {
    const units = [
      {
        id: 'dim',
        name: 'Dim Wardens',
        points: [{ models: 'few' }],
        model_count: { min: '', max: 3 },
      },
    ];
    const bare = { ...folder, compositions: [], wargearOptions: [], leaderAttachments: [] };
    const { problems } = readKdc([{ ...bare, units }], []);
    expect(problems.map((p) => p.message)).toEqual([
      'dim Dim Wardens: points row 1 cost is missing or not a number',
      'dim Dim Wardens: points row 1 model count is missing or not a number',
      'dim Dim Wardens: minimum model count is missing or not a number',
    ]);
    expect(data.problems).toEqual([]);
  });

  it('names the file for a record with no id', () => {
    expect(() => readKdc([{ ...folder, units: [{ name: 'x' }] }], [])).toThrow(
      '40kdc-data/data/core/testers/units.json: a record has no "id"'
    );
  });
});

const bare: KdcFolder = {
  folder: 'testers',
  units: [{ id: 'lamp', name: 'Lamp Wardens' }],
  compositions: [],
  wargearOptions: [],
  wargear: [],
  weapons: [],
  leaderAttachments: [],
};
const messages = (files: Partial<KdcFolder>): string[] =>
  readKdc([{ ...bare, ...files }], []).problems.map(
    (p) => `${p.where.split('/').pop()}: ${p.message}`
  );

describe('readKdc ability entries', () => {
  const units = [
    {
      id: 'lamp',
      name: 'Lamp Wardens',
      ability_ids: [
        'shine',
        { id: 'flare', value: 'D6' },
        { id: 'flare', value: 2 },
        { id: 'mirror', wargear: 'polished-mirror' },
        { id: 'nowhere', wargear: 'no-such-thing' },
      ],
    },
  ];
  const abilities = ['shine', 'flare', 'mirror'].map((id) => ({ ability_id: id }));

  it('joins an entry written as an object, keeping its value or wargear', () => {
    const data = readKdc(
      [{ ...bare, units, wargear: [{ id: 'polished-mirror' }] }],
      [{ folder: 'testers', abilities }]
    );
    const [unit] = data.units;
    expect(unit.abilities.map((a) => [a.id, a.value, a.wargear])).toEqual([
      ['shine', null, null],
      ['flare', 'D6', null],
      ['flare', 2, null],
      ['mirror', null, 'polished-mirror'],
    ]);
    expect(unit.wargear.map((w) => w.id)).toEqual(['polished-mirror']);
    expect(unit.unresolved).toEqual(['no-such-thing', 'nowhere']);
    expect(data.problems).toEqual([]);
  });

  it('reports an entry of any other shape', () => {
    const odd = { id: 'lamp', name: 'Lamp Wardens', ability_ids: [7, { value: 1 }] };
    const extra = { id: 'shine', value: [1], wargear: 3, note: 'x' };
    expect(messages({ units: [{ ...odd, ability_ids: [...odd.ability_ids, extra] }] })).toEqual([
      'units.json: lamp Lamp Wardens: an ability_ids entry has no id and was left out',
      'units.json: lamp Lamp Wardens: an ability_ids entry has no id and was left out',
      'units.json: lamp Lamp Wardens: ability shine has a field that is not read: note',
      'units.json: lamp Lamp Wardens: ability shine: the value is neither a number nor text',
      'units.json: lamp Lamp Wardens: ability shine: the wargear is not an id',
    ]);
  });

  it('reports a borrowed ability that other folders define differently', () => {
    const data = readKdc(
      [{ ...bare, units: [{ id: 'lamp', name: 'Lamp Wardens', ability_ids: ['shine'] }] }],
      [
        { folder: 'one', abilities: [{ ability_id: 'shine', name: 'A' }] },
        { folder: 'two', abilities: [{ ability_id: 'shine', name: 'B' }] },
      ]
    );
    expect(data.problems.map((p) => p.message)).toEqual([
      'lamp Lamp Wardens: ability shine is defined differently by several folders; one is used',
    ]);
  });
});

describe('readKdc damaged input', () => {
  it('reports a joined row that belongs to no unit', () => {
    expect(
      messages({
        compositions: [{ unit_id: 'lmap' }],
        wargearOptions: [{ id: 'o1', unit_id: 'lmap' }],
        leaderAttachments: [{ leader_id: 'lmap' }],
      })
    ).toEqual([
      'unit-compositions.json: lmap: a row was dropped, no unit has this id',
      'wargear-options.json: lmap: a row was dropped, no unit has this id',
      'leader-attachments.json: lmap: a row was dropped, no unit has this id',
    ]);
  });

  it('reports a second, different record under an id and keeps the first', () => {
    const weapons = [{ id: 'wick', n: 1 }, { id: 'wick', n: 2 }, { n: 3 }];
    const files = { units: [{ id: 'lamp', name: 'Lamp Wardens', weapon_ids: ['wick'] }], weapons };
    expect(messages(files)).toEqual([
      'weapons.json: two different records have the id wick; the first is kept',
      'weapons.json: a record has no "id" and was left out',
    ]);
    expect(readKdc([{ ...bare, ...files }], []).units[0].weapons).toEqual([weapons[0]]);
    const same = [{ id: 'wick' }, { id: 'wick' }];
    expect(messages({ wargear: same })).toEqual([]);
  });

  it('reports a repeated composition, option or attachment row', () => {
    expect(
      messages({
        compositions: [{ unit_id: 'lamp' }, { unit_id: 'lamp' }],
        wargearOptions: [
          { id: 'o1', unit_id: 'lamp' },
          { id: 'o1', unit_id: 'lamp' },
        ],
        leaderAttachments: [{ leader_id: 'lamp' }, { leader_id: 'lamp' }],
      })
    ).toEqual([
      'unit-compositions.json: lamp Lamp Wardens: a repeated row for lamp',
      'wargear-options.json: lamp Lamp Wardens: a repeated row for o1',
      'leader-attachments.json: lamp Lamp Wardens: a repeated row for lamp',
    ]);
  });

  it('reports the values and fields it leaves out', () => {
    const unit = {
      id: 'lamp',
      name: 'Lamp Wardens',
      keywords: ['Infantry', 4],
      profiles: 'none',
      weapon_ids: [{ id: 'wick' }],
      points: [{ models: 1, cost: 5, models_max: '2', per: 'x' }],
      external_refs: [{ namespace: 'mfm', id: 9, extra: true }],
    };
    expect(messages({ units: [unit] })).toEqual([
      'units.json: lamp Lamp Wardens: weapon_ids: 1 value(s) that are not text were left out',
      'units.json: lamp Lamp Wardens: an external ref has a field that is not read: extra',
      'units.json: lamp Lamp Wardens: an external ref has a namespace or id that is not text',
      'units.json: lamp Lamp Wardens: points row 1 has a field that is not read: per',
      'units.json: lamp Lamp Wardens: points row 1: models_max is not a number',
      'units.json: lamp Lamp Wardens: profiles is not a list and was left out',
      'units.json: lamp Lamp Wardens: keywords: 1 value(s) that are not text were left out',
    ]);
    expect(
      messages({
        compositions: [{ unit_id: 'lamp', models: [3], extras: [], loadout: { spare: [] } }],
        wargearOptions: [{ id: 'o1', unit_id: 'lamp', replaces: [5], adds: ['wick'] }],
      })
    ).toEqual([
      'unit-compositions.json: lamp Lamp Wardens: a composition has a field that is not read: extras',
      'unit-compositions.json: lamp Lamp Wardens: models: 1 value(s) that are not objects were left out',
      'unit-compositions.json: lamp Lamp Wardens: a loadout has a field that is not read: spare',
      'wargear-options.json: lamp Lamp Wardens: a wargear option has a field that is not read: adds',
      'wargear-options.json: lamp Lamp Wardens: 5 stands where an id was expected',
    ]);
  });

  it('joins an item that only a variant, an alternative list or a price names', () => {
    const weapons = ['a', 'b', 'c', 'd', 'e', 'f', 'g', 'h'].map((id) => ({ id }));
    const choice = (id: string): { id: string }[][] => [[{ id }]];
    const compositions = [
      {
        unit_id: 'lamp',
        models: [{ loadout_variants: [{ weapon_ids: ['a'] }] }],
        loadout: {
          templates: [{ items: [{ id: 'b' }] }],
          slots: [{ choices: choice('c') }],
          limits: [{ choices: choice('d') }],
          options: [{ id: 'e' }],
          uniform: [{ choices: [{ items: [{ id: 'f' }] }] }],
        },
      },
    ];
    const units = [
      {
        id: 'lamp',
        name: 'Lamp Wardens',
        wargear_costs: [{ item_id: 'g' }],
        wargear_budgets: [{ items: ['h'] }],
      },
    ];
    const data = readKdc([{ ...bare, units, compositions, weapons }], []);
    expect(data.units[0].weapons.map((w) => w.id)).toEqual(weapons.map((w) => w.id));
    expect(data.problems).toEqual([]);
  });
});

describe('readKdc on a value of another type than it is taken as', () => {
  const unit = { id: 'lamp', name: 'Lamp Wardens' };
  const odd = { v: 7 };
  const inUnit = (change: object): Partial<KdcFolder> => ({ units: [{ ...unit, ...change }] });
  const built = (change: object): Partial<KdcFolder> => ({
    compositions: [{ unit_id: 'lamp', ...change }],
  });
  const model = (change: object) => built({ models: [change] });
  const loadout = (key: string, row: object) => built({ loadout: { [key]: [row] } });
  const option = (change: object): Partial<KdcFolder> => ({
    wargearOptions: [{ unit_id: 'lamp', id: 'o1', ...change }],
  });
  const armed = (change: object): Partial<KdcFolder> => ({ weapons: [{ id: 'wick', ...change }] });
  const fired = (change: object) => armed({ profiles: [change] });
  const tagged = (parameters: object) => fired({ keywords: [{ parameters }] });

  const said = (file: string, message: string): string =>
    `${file}.json: ${file.startsWith('weapon') ? 'wick' : 'lamp Lamp Wardens'}: ${message}`;
  type Case = [Partial<KdcFolder>, string, string];
  const inProfile = (key: string): Case => [
    inUnit({ profiles: [{ [key]: odd }] }),
    'units',
    `profiles: ${key} is not text or a number`,
  ];
  const inStats = (key: string): Case => [
    fired({ stats: { [key]: odd } }),
    'weapons',
    `stats: ${key} is not text or a number`,
  ];
  const inConstraint = (key: string, kind: string): Case => [
    option({ model_constraint: { [key]: key === 'model_name' ? 7 : 'yes' } }),
    'wargear-options',
    `model_constraint: ${key} is not ${kind}`,
  ];
  const inComposition = (files: Partial<KdcFolder>, message: string): Case => [
    files,
    'unit-compositions',
    message,
  ];

  it.each<Case>([
    [inUnit({ max_model_count: '6' }), 'units', 'the unit: max_model_count is not a number'],
    [inUnit({ profiles: [{ name: 7 }] }), 'units', 'profiles: name is not text'],
    ...['M', 'T', 'Sv', 'W', 'Ld', 'OC', 'invuln_sv'].map(inProfile),
    ...['count', 'per_models'].map(
      (key): Case => [
        inUnit({ wargear_budgets: [{ [key]: null }] }),
        'units',
        `wargear_budgets: ${key} is not a number`,
      ]
    ),
    [
      inUnit({ wargear_budgets: [{ duplicate_limit: true }] }),
      'units',
      'wargear_budgets: duplicate_limit is not a number',
    ],
    inComposition(model({ name: 7 }), 'models: name is not text'),
    inComposition(model({ profile_name: 7 }), 'models: profile_name is not text'),
    inComposition(model({ min: odd }), 'models: min is not a number'),
    inComposition(model({ max: 'few' }), 'models: max is not a number'),
    inComposition(built({ added_models: [{ name: 7 }] }), 'added_models: name is not text'),
    inComposition(built({ added_models: [{ min: odd }] }), 'added_models: min is not a number'),
    inComposition(model({ loadout_variants: [{ name: 7 }] }), 'loadout_variants: name is not text'),
    inComposition(
      model({ loadout_variants: [{ max_count: odd }] }),
      'loadout_variants: max_count is not a number'
    ),
    inComposition(
      model({ loadout_variant_budgets: odd }),
      'loadout_variant_budgets is not a list and was left out'
    ),
    inComposition(
      model({ loadout_variant_budgets: [{ count: null }] }),
      'loadout_variant_budgets: count is not a number'
    ),
    inComposition(
      model({ loadout_variant_budgets: [{ per_models: 'few' }] }),
      'loadout_variant_budgets: per_models is not a number'
    ),
    inComposition(
      model({ loadout_variant_budgets: [{ scope: 7 }] }),
      'loadout_variant_budgets: scope is not text'
    ),
    inComposition(
      model({ loadout_variant_budgets: [{ stepped: 'yes' }] }),
      'loadout_variant_budgets: stepped is not true or false'
    ),
    inComposition(
      model({ loadout_variant_budgets: [{ variant_names: [7] }] }),
      'variant_names: 1 value(s) that are not text were left out'
    ),
    inComposition(loadout('stock', { model: 7 }), 'loadout.stock: model is not text'),
    inComposition(loadout('stock', { models: null }), 'loadout.stock: models is not a number'),
    inComposition(
      loadout('stock', { individual: 'yes' }),
      'loadout.stock: individual is not true or false'
    ),
    inComposition(
      loadout('stock', { items: [{ id: 'wick', count: null }] }),
      'loadout.stock items: count is not a number'
    ),
    inComposition(loadout('slots', { model: 7 }), 'loadout.slots: model is not text'),
    inComposition(loadout('slots', { picks: null }), 'loadout.slots: picks is not a number'),
    inComposition(
      loadout('slots', { repeats: 'yes' }),
      'loadout.slots: repeats is not true or false'
    ),
    inComposition(
      loadout('slots', { alternate: 1 }),
      'loadout.slots: alternate is not true or false'
    ),
    inComposition(
      loadout('slots', { choices: [[{ id: 'wick', count: null }]] }),
      'loadout.slots choices: count is not a number'
    ),
    inComposition(loadout('limits', { model: 7 }), 'loadout.limits: model is not text'),
    inComposition(
      loadout('limits', { breakpoints: odd }),
      'breakpoints is not a list and was left out'
    ),
    inComposition(
      loadout('limits', { breakpoints: [{ models: null }] }),
      'breakpoints: models is not a number'
    ),
    inComposition(
      loadout('limits', { breakpoints: [{ choices: 'few' }] }),
      'breakpoints: choices is not a number'
    ),
    inComposition(
      loadout('limits', { breakpoints: [{ per_choice: odd }] }),
      'breakpoints: per_choice is not a number'
    ),
    inComposition(
      loadout('limits', { choices: [[{ id: 'wick', count: 'few' }]] }),
      'loadout.limits choices: count is not a number'
    ),
    inComposition(
      loadout('options', { id: 'wick', model: 7 }),
      'loadout.options: model is not text'
    ),
    inComposition(
      loadout('options', { id: 'wick', input: 7 }),
      'loadout.options: input is not text'
    ),
    inComposition(
      loadout('options', { id: 'wick', default: null }),
      'loadout.options: default is not a number'
    ),
    inComposition(loadout('uniform', { model: 7 }), 'loadout.uniform: model is not text'),
    inComposition(
      loadout('uniform', { choices: [{ substitute: 'yes' }] }),
      'loadout.uniform choices: substitute is not true or false'
    ),
    inComposition(
      loadout('uniform', { choices: [{ items: [{ id: 'wick', count: null }] }] }),
      'loadout.uniform items: count is not a number'
    ),
    [option({ id: 7 }), 'wargear-options', 'the option: id is not text'],
    [
      option({ model_constraint: 'any' }),
      'wargear-options',
      'the option: model_constraint is not an object',
    ],
    inConstraint('model_name', 'text'),
    inConstraint('any_number', 'true or false'),
    inConstraint('per_n_models', 'a number'),
    inConstraint('max_count', 'a number'),
    [armed({ name: 7 }), 'weapons', 'the weapon: name is not text'],
    [armed({ profiles: odd }), 'weapons', 'profiles is not a list and was left out'],
    [fired({ name: 7 }), 'weapons', 'profiles: name is not text'],
    [fired({ range: odd }), 'weapons', 'profiles: range is not text or a number'],
    [fired({ stats: 'high' }), 'weapons', 'profiles: stats is not an object'],
    ...['A', 'WS', 'BS', 'S', 'AP', 'D'].map(inStats),
    [fired({ keywords: odd }), 'weapons', 'keywords is not a list and was left out'],
    [fired({ keywords: [{ keyword_id: 7 }] }), 'weapons', 'keywords: keyword_id is not text'],
    [
      fired({ keywords: [{ parameters: 'high' }] }),
      'weapons',
      'keywords: parameters is not an object',
    ],
    [tagged({ value: odd }), 'weapons', 'parameters: value is not text or a number'],
    [tagged({ threshold: odd }), 'weapons', 'parameters: threshold is not text or a number'],
    [tagged({ target_keyword: 7 }), 'weapons', 'parameters: target_keyword is not text'],
    [
      tagged({ excluded_target_keywords: 'moth' }),
      'weapons',
      'excluded_target_keywords is not a list and was left out',
    ],
    [
      tagged({ required_target_keywords_any: [7] }),
      'weapons',
      'required_target_keywords_any: 1 value(s) that are not text were left out',
    ],
  ])('reports %j', (files, file, message) => {
    expect(messages({ units: [unit], ...files })).toEqual([said(file, message)]);
  });

  it('reports a name of wargear or of an ability that is not text', () => {
    expect(messages({ wargear: [{ id: 'lantern', name: 7 }] })).toEqual([
      'wargear.json: lantern: the wargear: name is not text',
    ]);
    const { problems } = readKdc([], [{ folder: 'testers', abilities: [{ ability_id: 'shine' }] }]);
    expect(problems).toEqual([]);
    const abilities = [{ ability_id: 'shine', name: 7 }];
    expect(readKdc([], [{ folder: 'testers', abilities }]).problems.map((p) => p.message)).toEqual([
      'shine: the ability: name is not text',
    ]);
  });

  it('says nothing of a null that means "not given", or of a fixture unit', () => {
    const nulls = {
      ...inUnit({ profiles: [{ M: null, OC: null, invuln_sv: null }] }),
      ...armed({ profiles: [{ stats: { BS: null } }] }),
      ...model({ min: null, max: null }),
    };
    expect(messages({ units: [unit], ...nulls })).toEqual([]);
    const fixture = kdcUnit();
    expect(
      messages({
        units: [{ id: fixture.id, name: fixture.name, profiles: fixture.profiles }],
        compositions: fixture.compositions,
        wargearOptions: fixture.wargearOptions,
        weapons: fixture.weapons,
      })
    ).toEqual([]);
  });
});
