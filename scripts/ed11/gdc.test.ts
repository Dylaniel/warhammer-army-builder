import { describe, expect, it } from 'vitest';
import { english, readGdc } from './gdc';
import { gdcUnit } from './unit/unitFixture';

describe('english', () => {
  it('keeps the English of translated text and every other field', () => {
    expect(
      english({ name: { en: 'Lamp', de: 'Lampe' }, list: [{ en: 'a' }], to: { en: 'x', cost: 1 } })
    ).toEqual({
      name: 'Lamp',
      list: ['a'],
      to: { en: 'x', cost: 1 },
    });
  });
});

describe('readGdc', () => {
  const data = {
    datasheets: [
      {
        id: 'g1',
        name: { en: 'Lamp Wardens', fr: 'Lampes' },
        faction_id: 'f1',
        factions: ['Testers'],
        points: [{ cost: '40', models: '3', keyword: null, faction: null, detachment: null }],
        additionalCost: { cost: '5', afterSelections: 2 },
        abilities: { other: [{ name: { en: 'Shine' } }] },
      },
    ],
  };

  it('reads datasheets and skips files that hold none', () => {
    const { units, problems } = readGdc([
      { file: 'testers', data },
      { file: 'core', data: { stratagems: [] } },
    ]);
    const [unit, ...rest] = units;
    expect(problems).toEqual([]);
    expect(rest).toEqual([]);
    expect(unit).toMatchObject({
      file: 'testers',
      name: 'Lamp Wardens',
      points: [{ cost: 40, models: '3', keyword: null }],
      additionalCost: { cost: 5, afterSelections: 2 },
    });
    expect(unit.card.abilities).toEqual({ other: [{ name: 'Shine' }] });
  });

  it('reports a cost or model count that is missing or not a number', () => {
    const sheet = {
      id: 'g2',
      name: 'Dim Wardens',
      faction_id: 'f1',
      points: [{ cost: '' }],
      additionalCost: { cost: 'free', afterSelections: 2 },
    };
    const { problems } = readGdc([{ file: 'testers', data: { datasheets: [sheet] } }]);
    expect(problems.map((p) => p.message)).toEqual([
      'g2 Dim Wardens: points row 1 model count is missing or not a number',
      'g2 Dim Wardens: points row 1 cost is missing or not a number',
      'g2 Dim Wardens: additional cost is missing or not a number',
    ]);
    expect(problems[0]).toMatchObject({
      source: 'gdc',
      where: 'game-datacards/11th/gdc/testers.json',
    });
  });

  it('reports the values and fields it leaves out, and an id used twice', () => {
    const row = { cost: 1, models: 1, keyword: { fr: 'x' }, per: 2 };
    const sheet = {
      id: 'g3',
      name: 'Odd Wardens',
      faction_id: 'f1',
      factions: ['Testers', 3],
      points: [row, 'free'],
      additionalCost: 4,
    };
    const extra = { ...sheet, factions: [], points: {}, additionalCost: undefined };
    const { problems } = readGdc([{ file: 'testers', data: { datasheets: [sheet, extra] } }]);
    expect(problems.map((p) => p.message.replace('g3 Odd Wardens: ', ''))).toEqual([
      'additionalCost is not an object and was left out',
      'factions: 1 value(s) that are not text were left out',
      'points: 1 value(s) that are not objects were left out',
      'points row 1 has a field that is not read: per',
      'points row 1 keyword is not text and was left out',
      'the id appears twice in this file',
      'points is not a list and was left out',
    ]);
  });

  it('names the file when its shape is wrong', () => {
    expect(() => readGdc([{ file: 'bad', data: { datasheets: {} } }])).toThrow(
      'game-datacards/11th/gdc/bad.json: expected an array'
    );
  });
});

describe('readGdc on a card value of another type than it is taken as', () => {
  const problems = (card: Record<string, unknown>): string[] => {
    const sheet = { id: 'g1', name: 'Odd Wardens', faction_id: 'f1', ...card };
    const data = { datasheets: [sheet] };
    return readGdc([{ file: 'testers', data }]).problems.map((p) =>
      p.message.replace('g1 Odd Wardens: ', '')
    );
  };
  const profile = (change: object) => [{ profiles: [change] }];
  const group = (name: string, row: object) => ({ abilities: { [name]: [row] } });
  const odd = { v: 7 };
  const stat = (key: string): [object, string] => [
    { stats: [{ [key]: odd }] },
    `stats: ${key} is not text or a number`,
  ];
  const weapon = (field: string, key: string): [object, string] => [
    { [field]: profile({ [key]: odd }) },
    `${field} profiles: ${key} is not text or a number`,
  ];
  const named = (name: string, what: string, key: string): [object, string] => [
    group(name, { [key]: 7 }),
    `${what}: ${key} is not text`,
  ];
  const primarch = (key: string): [object, string] => [
    group('primarch', { abilities: [{ [key]: 7 }] }),
    `primarch abilities: ${key} is not text`,
  ];

  it.each<[object, string]>([
    [{ transport: 7 }, 'card: transport is not text'],
    [{ abilities: 'none' }, 'card: abilities is not an object'],
    [{ composition: 7 }, 'composition is not a list and was left out'],
    [{ composition: ['1 Warden', 7] }, 'composition: 1 value(s) that are not text were left out'],
    [{ loadout: odd }, 'loadout is not a list and was left out'],
    [{ wargear: 'Swap it.' }, 'wargear is not a list and was left out'],
    [{ wargear: ['Swap it.', 7] }, 'wargear: 1 value(s) that are not text were left out'],
    [{ keywords: [7] }, 'keywords: 1 value(s) that are not text were left out'],
    [{ stats: odd }, 'stats is not a list and was left out'],
    [{ stats: [{ name: 7 }] }, 'stats: name is not text'],
    ...['m', 't', 'sv', 'w', 'ld', 'oc'].map(stat),
    [{ rangedWeapons: odd }, 'rangedWeapons is not a list and was left out'],
    [{ meleeWeapons: [{ profiles: odd }] }, 'meleeWeapons profiles is not a list and was left out'],
    [{ meleeWeapons: profile({ name: 7 }) }, 'meleeWeapons profiles: name is not text'],
    [
      { rangedWeapons: profile({ keywords: 'bright' }) },
      'weapon keywords is not a list and was left out',
    ],
    ...['range', 'attacks', 'skill', 'strength', 'ap', 'damage'].map((key) =>
      weapon('rangedWeapons', key)
    ),
    weapon('meleeWeapons', 'attacks'),
    [{ abilities: { invul: 4 } }, 'abilities: invul is not an object'],
    [{ abilities: { invul: { value: true } } }, 'abilities.invul: value is not text or a number'],
    [{ abilities: { invul: { info: 7 } } }, 'abilities.invul: info is not text'],
    [{ abilities: { damaged: 'badly' } }, 'abilities: damaged is not an object'],
    [{ abilities: { damaged: { range: 3 } } }, 'abilities.damaged: range is not text'],
    [{ abilities: { damaged: { description: 7 } } }, 'abilities.damaged: description is not text'],
    ...['faction', 'core', 'other', 'wargear', 'special'].flatMap((name) => [
      named(name, name, 'name'),
      named(name, name, 'description'),
    ]),
    primarch('name'),
    primarch('description'),
  ])('reports %j', (card, message) => {
    expect(problems(card as Record<string, unknown>)).toEqual([message]);
  });

  it('says nothing of a value that is absent or null, or of a fixture card', () => {
    expect(
      problems({
        transport: null,
        composition: null,
        wargear: null,
        keywords: null,
        stats: [{ t: null }],
        abilities: { invul: { value: null, info: null } },
      })
    ).toEqual([]);
    expect(problems(gdcUnit().card)).toEqual([]);
  });
});
