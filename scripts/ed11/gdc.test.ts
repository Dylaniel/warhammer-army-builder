import { describe, expect, it } from 'vitest';
import { english, readGdc } from './gdc';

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

  it('names the file when its shape is wrong', () => {
    expect(() => readGdc([{ file: 'bad', data: { datasheets: {} } }])).toThrow(
      'game-datacards/11th/gdc/bad.json: expected an array'
    );
  });
});
