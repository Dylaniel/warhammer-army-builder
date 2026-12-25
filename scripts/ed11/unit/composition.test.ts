import { describe, expect, it } from 'vitest';
import { readComposition } from './composition';

const read = (...lines: string[]) => {
  const { models, unread } = readComposition(lines);
  return { models: models.map((m) => `${m.min}-${m.max} ${m.name}`), unread };
};

describe('readComposition lines', () => {
  it('reads each model of a line that lists several', () => {
    expect(read('1 Lamp Warden, 2 Keepers and 3-4 Moth models.').models).toEqual([
      '1-1 Lamp Warden',
      '2-2 Keepers',
      '3-4 Moth',
    ]);
  });

  it('splits only where a number follows', () => {
    expect(read('1 Keeper with Hook, Lamp and Chime').models).toEqual([
      '1-1 Keeper with Hook, Lamp and Chime',
    ]);
  });

  it('strips the marks a name ends with', () => {
    expect(read('1 Warden \u2013 Epic Hero*', '2 Keeper models*:').models).toEqual([
      '1-1 Warden',
      '2-2 Keeper',
    ]);
  });

  it('keeps every other line, and reads neither a maximum nor starting equipment', () => {
    const lines = [
      'This unit can hold 10 models.',
      '10 MODELS MAXIMUM',
      'Every Keeper is equipped with: 1 Staff.',
      '2 Keepers are equipped with: 1 Staff.',
      'A Moth',
    ];
    expect(read(...lines)).toEqual({ models: [], unread: [lines[0], 'A Moth'] });
  });

  it('keeps the line each model was read from', () => {
    expect(readComposition(['2 Keepers']).models[0].line).toBe('2 Keepers');
  });
});

describe('readComposition alternatives', () => {
  it('takes the smallest minimum and the largest maximum across "OR"', () => {
    expect(read('1 Warden and 9 Keepers', 'OR', '2 Wardens and 18 Keepers').models).toEqual([
      '1-2 Warden',
      '9-18 Keepers',
    ]);
  });

  it('gives a minimum of 0 to a model one alternative leaves out', () => {
    expect(read('1 Warden', '8 Keepers', 'or:', '1 Warden', '2 Moths').models).toEqual([
      '1-1 Warden',
      '0-8 Keepers',
      '0-2 Moths',
    ]);
  });

  it('takes each line after the announcement as one, and earlier lines as part of all', () => {
    const out = read('1 Warden', 'One of the following:', '9 Keepers', '7 Keepers and 1 Moth');
    expect(out).toEqual({ models: ['1-1 Warden', '7-9 Keepers', '0-1 Moth'], unread: [] });
  });

  it('adds up a name one alternative gives twice', () => {
    expect(read('2 Keepers', '1 Keeper', 'OR', '5 Keepers').models).toEqual(['3-5 Keepers']);
  });

  it('adds up a name given twice where there are no alternatives', () => {
    expect(read('2 Keepers', '1 Keeper').models).toEqual(['3-3 Keepers']);
    const [model] = readComposition(['1 Keeper', '1 Keeper']).models;
    expect(model.line).toBe('1 Keeper" + "1 Keeper');
  });
});

describe('readComposition marks', () => {
  it('ignores a leading bullet of any kind', () => {
    const lines = [
      '\u25a0 1 Warden',
      '\u25aa 2 Keepers',
      '\u25e6 1 Moth',
      '\u25cf 1 Lamp',
      '\u2022 1 Hook',
    ];
    expect(read(...lines).unread).toEqual([]);
    expect(read(...lines).models).toHaveLength(5);
    expect(read('1 Warden', '\u25a0 or:', '2 Moths').models).toEqual(['0-1 Warden', '0-2 Moths']);
  });

  it('takes only an "is equipped with:" sentence for starting equipment', () => {
    const line = 'A Keeper can be equipped with 1 Staff.';
    expect(read(line).unread).toEqual([line]);
  });
});

describe('readComposition remarks', () => {
  it('takes a numbered sentence, or one going on past a full stop, for no model', () => {
    const remarks = [
      '1 Keeper is always the leader',
      '2 Wardens are lamps',
      '1 Keeper can hold a Moth',
      '4 Keepers MUST stand together',
      '1 Moth. See the notes below',
    ];
    expect(read(...remarks)).toEqual({ models: [], unread: remarks });
  });

  it('keeps a model line whose words only hold those letters, or that ends in marks', () => {
    expect(read('1 Mister Isle', '1 Canary Areopagus.*', '2 Mustard Keepers.').models).toEqual([
      '1-1 Mister Isle',
      '1-1 Canary Areopagus',
      '2-2 Mustard Keepers',
    ]);
  });
});

describe('readComposition full stops in names', () => {
  it('takes the stop inside a name, or closing "St", "Mk" or "Dr", for none', () => {
    const lines = ['1 St. Keeper', '2 Mk.IV Wardens', '1 Mk. Moth', '1 Dr. Lamp', '1 ST. Kite'];
    expect(read(...lines)).toEqual({
      models: [
        '1-1 St. Keeper',
        '2-2 Mk.IV Wardens',
        '1-1 Mk. Moth',
        '1-1 Dr. Lamp',
        '1-1 ST. Kite',
      ],
      unread: [],
    });
  });

  it('takes a stop directly before a letter or digit for none, after any word', () => {
    expect(read('1 Ver.II Moth', '2 Ver.2 Wardens')).toEqual({
      models: ['1-1 Ver.II Moth', '2-2 Ver.2 Wardens'],
      unread: [],
    });
  });

  it('keeps as a remark a line whose word only ends in those letters', () => {
    const remarks = ['1 Durst. Only one', '1 Imk. See below', '1 St. Keeper. See below'];
    expect(read(...remarks)).toEqual({ models: [], unread: remarks });
  });

  it('splits a list at ", and " too', () => {
    expect(read('1 Warden, 2 Keepers, and 1 Moth').models).toEqual([
      '1-1 Warden',
      '2-2 Keepers',
      '1-1 Moth',
    ]);
    expect(read('1 Warden, and 2 Keepers').models).toEqual(['1-1 Warden', '2-2 Keepers']);
  });

  it('splits at "and" in capitals', () => {
    for (const line of ['1 WARDEN AND 2 KEEPERS', '1 WARDEN, AND 2 KEEPERS'])
      expect(read(line).models, line).toEqual(['1-1 WARDEN', '2-2 KEEPERS']);
  });
});

describe('readComposition of a loadout', () => {
  it('does not read again a line the composition has, bulleted or not', () => {
    const out = readComposition(['1 Warden', '2 Keepers'], ['\u25a0 2 Keepers', '1 Moth']);
    expect(out.models.map((m) => `${m.min}-${m.max} ${m.name}`)).toEqual([
      '1-1 Warden',
      '2-2 Keepers',
      '1-1 Moth',
    ]);
  });

  it('adds up a line the loadout alone gives twice', () => {
    expect(readComposition([], ['2 Keepers', '2 Keepers']).models[0].max).toBe(4);
  });
});
