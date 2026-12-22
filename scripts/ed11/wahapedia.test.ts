import { describe, expect, it } from 'vitest';
import { parseTable } from './csv';
import { WAHAPEDIA_TABLES, readCosts, readWahapedia } from './wahapedia';
import type { WahaTables } from './wahapedia';

describe('parseTable', () => {
  it('refuses a table without a required column or without rows, naming both', () => {
    expect(() => parseTable('id|cots|\n1|2|\n', 't.csv', ['id', 'cost'])).toThrow(
      't.csv: the column "cost" is missing'
    );
    expect(() => parseTable('id|cost|\n', 't.csv', ['id', 'cost'])).toThrow(
      't.csv: the table has no rows'
    );
    expect(() => parseTable('id|id|\n1|2|\n', 't.csv')).toThrow(
      't.csv: the column "id" appears twice'
    );
  });

  it('keeps line breaks inside fields and drops the BOM', () => {
    const text = '\uFEFFid|note|\r\n1|first line\r\nsecond <b>line</b>|\r\n2||\r\n';
    expect(parseTable(text, 't.csv')).toEqual([
      { id: '1', note: 'first line\r\nsecond <b>line</b>' },
      { id: '2', note: '' },
    ]);
  });

  it('refuses a record with the wrong field count, naming the file', () => {
    expect(() => parseTable('a|b|\n1|\n2|3|\n4|5|\n', 't.csv')).toThrow('t.csv: wrong field count');
    expect(() => parseTable('a|b|\n1|2|\n3|\n', 't.csv')).toThrow(
      't.csv: the last record is incomplete'
    );
    expect(() => parseTable('', 't.csv')).toThrow('t.csv: no header row');
  });
});

const cost = (description: string, value = ''): Record<string, string> => ({
  description,
  cost: value,
});

describe('readCosts', () => {
  it('drops repeated rows and keeps each price under its heading', () => {
    const block = [
      cost('YOUR 1ST UNIT COSTS'),
      cost('1 model', '10'),
      cost('WARGEAR OPTIONS'),
      cost('per Brass Lantern', '2'),
    ];
    const doubled = block.reduce<Record<string, string>[]>((all, row) => [...all, row, row], []);
    expect(readCosts([...doubled, ...block])).toEqual([
      {
        section: '',
        heading: 'YOUR 1ST UNIT COSTS',
        composition: [],
        description: '1 model',
        cost: '10',
      },
      {
        section: '',
        heading: 'WARGEAR OPTIONS',
        composition: [],
        description: 'per Brass Lantern',
        cost: '2',
      },
    ]);
  });

  it('keeps the outer heading of each price next to its own', () => {
    const outer = (name: string): string => `<div class="dsHeaderAoI">${name}</div>`;
    const rows = [
      cost(outer('Lamp Detachment')),
      cost('YOUR UNIT COSTS'),
      cost('1 model', '10'),
      cost(outer('Borrowed Lamp')),
      cost('YOUR UNIT COSTS'),
      cost('1 model', '20'),
    ];
    expect(readCosts(rows).map((c) => [c.section, c.heading, c.cost])).toEqual([
      [outer('Lamp Detachment'), 'YOUR UNIT COSTS', '10'],
      [outer('Borrowed Lamp'), 'YOUR UNIT COSTS', '20'],
    ]);
  });

  it('keeps the same squad under different headings apart', () => {
    const rows = [cost('A'), cost('1 model', '10'), cost('B'), cost('1 model', '10')];
    expect(readCosts(rows).map((c) => c.heading)).toEqual(['A', 'B']);
  });
});

describe('readWahapedia', () => {
  const tables = Object.fromEntries(
    WAHAPEDIA_TABLES.map((name) => [name, []])
  ) as unknown as WahaTables;
  tables.Factions = [{ id: 'XX', name: 'Testers' }];
  tables.Source = [{ id: 's1', name: 'Testers (Warhammer Legends)', type: 'App' }];
  const sheet = (id: string, extra: Record<string, string> = {}): Record<string, string> => ({
    id,
    name: `Unit ${id}`,
    faction_id: 'XX',
    source_id: 's1',
    virtual: 'false',
    ...extra,
  });
  tables.Datasheets = [sheet('1'), sheet('2', { virtual: 'true' }), sheet('3', { source_id: '' })];
  tables.Datasheets_keywords = [
    { datasheet_id: '1', keyword: 'Glow', model: '', is_faction_keyword: 'true' },
  ];
  tables.Datasheets_abilities = [{ datasheet_id: '1', ability_id: 'a1' }];
  tables.Abilities = [{ id: 'a1', faction_id: 'XX', name: 'Shine' }];
  tables.Datasheets_leader = [{ leader_id: '1', attached_id: '3' }];
  const data = readWahapedia(tables);

  it('joins the linked tables, marks Legends and leaves out virtual sheets', () => {
    expect(data.virtual).toEqual(['2']);
    expect(data.units.map((u) => u.id)).toEqual(['1', '3']);
    expect(data.units[0]).toMatchObject({
      legends: true,
      keywords: [{ keyword: 'Glow', faction: true }],
      leads: ['3'],
    });
    expect(data.units[0].abilities[0].ability?.name).toBe('Shine');
  });

  it('counts the linked rows that belong to no datasheet, per table', () => {
    const orphaned = readWahapedia({
      ...tables,
      Datasheets_wargear: [{ datasheet_id: '9' }, { datasheet_id: '8' }, { datasheet_id: '9' }],
      Datasheets_leader: [{ leader_id: '7', attached_id: '1' }],
      Datasheets_keywords: [{ datasheet_id: '2', keyword: 'Glow' }],
    });
    expect(
      orphaned.problems
        .filter((p) => p.where !== 'wahapedia/Datasheets.csv')
        .map((p) => [p.where, p.message])
    ).toEqual([
      ['wahapedia/Datasheets_leader.csv', '1 row(s) dropped, no datasheet has their id: 7'],
      ['wahapedia/Datasheets_wargear.csv', '3 row(s) dropped, no datasheet has their id: 8, 9'],
    ]);
  });

  it('reports an unknown ability, an ambiguous one and a second row under one id', () => {
    const { problems } = readWahapedia({
      ...tables,
      Datasheets: [sheet('1')],
      Datasheets_abilities: [
        { datasheet_id: '1', ability_id: 'gone' },
        { datasheet_id: '1', ability_id: 'a2' },
      ],
      Abilities: [
        { id: 'a2', faction_id: 'Y', name: 'One' },
        { id: 'a2', faction_id: 'Z', name: 'Two' },
      ],
      Source: [...tables.Source, { id: 's1', name: 'Other' }],
    });
    expect(problems.map((p) => p.message)).toEqual([
      'two different rows have the id s1; the first is kept',
      '1 Unit 1: ability gone is defined nowhere',
      '1 Unit 1: ability a2 is defined differently by several factions',
    ]);
  });

  it('reports a column it would drop and a flag it cannot read', () => {
    const { problems } = readWahapedia({
      ...tables,
      Datasheets_keywords: [{ datasheet_id: '1', keyword: 'Glow', is_faction_keyword: 'yes' }],
      Datasheets_leader: [{ leader_id: '1', attached_id: '3', note: 'x' }],
    });
    expect(problems.map((p) => p.message)).toEqual(
      expect.arrayContaining([
        'the column "note" is not read',
        '1: unknown faction keyword flag "yes"',
      ])
    );
  });

  it('reports a datasheet with no known source', () => {
    expect(data.problems.map((p) => p.message)).toEqual(['3 Unit 3: unknown source id ""']);
  });
});
