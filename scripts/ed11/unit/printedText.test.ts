import { describe, expect, it } from 'vitest';
import { readComposition } from './composition';
import { isEquipped, isOption, plainLines, readLoadout } from './printedText';

// A non-breaking hyphen, a non-breaking space and an en dash, written as escapes.
const SENTENCE = 'Every Keeper is equipped\u00a0with: 1 Tin\u2011lamp; 1 Long\u2013hook.';

describe('plainLines', () => {
  it("removes markup and keeps the source's own characters", () => {
    expect(plainLines(`<ul><li><b>${SENTENCE}</b></li><li>  A   **hook** </li></ul>`)).toEqual([
      SENTENCE,
      'A hook',
    ]);
  });
});

describe('reading printed lines', () => {
  it('takes any dash in a count range, and a non-breaking space', () => {
    expect(readComposition(['2\u20134\u00a0Lamp\u2011keeper models']).models).toMatchObject([
      { name: 'Lamp-keeper', min: 2, max: 4 },
    ]);
  });

  it('reads items out of a sentence with non-breaking characters', () => {
    expect(readLoadout(SENTENCE)?.[0].items).toEqual([
      { name: 'Tin-lamp', count: 1 },
      { name: 'Long-hook', count: 1 },
    ]);
  });
});

describe('isOption', () => {
  it('takes "None" for no sentence, with or without a full stop', () => {
    expect(['None', 'None.', 'none', ''].map(isOption)).toEqual([false, false, false, false]);
    expect(isOption('None of the Keepers can be equipped with 1 Hook.')).toBe(true);
  });
});

describe('a starting equipment sentence over several lines', () => {
  const start = 'This model is equipped with: 1 Staff;';

  it('goes on past a break that follows its ";"', () => {
    for (const broken of ['<br>', '\n', '\u2022', '</li><li>', '</p> <p>']) {
      expect(plainLines(`<b>${start}</b>${broken}1 Hook;${broken}2 Lamps.`), broken).toEqual([
        `${start} 1 Hook; 2 Lamps.`,
      ]);
    }
  });

  it('ends at a break after anything else, or before another such sentence', () => {
    const next = 'The Warden is equipped with: 1 Bell.';
    expect(plainLines(`${start} 1 Hook.<br>2 Keepers`)).toHaveLength(2);
    expect(plainLines(`${start}<br>${next}`)).toEqual([start, next]);
    expect(plainLines('One of these;<br>1 Warden')).toEqual(['One of these;', '1 Warden']);
    expect(plainLines([start, '1 Hook'])).toEqual([start, '1 Hook']);
  });
});

describe('isEquipped', () => {
  it('needs "is" or "are" before "equipped with:", with one word between at most', () => {
    expect(
      [
        'This model is equipped with: 1 Staff.',
        'Keepers ARE also equipped with: 1 Staff.',
        'Every Keeper is equipped\u00a0with: 1 Staff.',
      ].map(isEquipped)
    ).toEqual([true, true, true]);
    expect(
      [
        'A Keeper can be equipped with: 1 Staff.',
        'Keepers equipped with: 1 Staff.',
        'This model is not yet equipped with: 1 Staff.',
        'This model is equipped with a Staff.',
      ].map(isEquipped)
    ).toEqual([false, false, false, false]);
  });
});

describe('readLoadout', () => {
  const items = [{ name: 'Staff', count: 1 }];
  const who = (lead: string, isModel?: (name: string) => boolean) =>
    readLoadout(`${lead} equipped with: 1 Staff.`, isModel)?.map((l) => l.model);

  it('drops the words around a name', () => {
    for (const lead of ['Every', 'Each', 'The', 'This', 'A', 'An', 'One', '3']) {
      expect(who(`${lead} Keeper is`), lead).toEqual(['Keeper']);
      expect(who(`${lead} other Keeper models are`), lead).toEqual(['Keeper']);
    }
    expect(who('THE Keeper model Is')).toEqual(['Keeper']);
    expect(who('Old Keeper is')).toEqual(['Old Keeper']);
    expect(who('Keepers are')).toEqual(['Keepers']);
  });

  it('takes "model" or "unit" alone for every model', () => {
    for (const lead of ['Every model is', 'This unit is', '1 other model is', 'Models are'])
      expect(who(lead), lead).toEqual([null]);
    expect(who('Every Unit Keeper is')).toEqual(['Unit Keeper']);
  });

  it('gives a line to each of two names joined by "and", unless they are one model', () => {
    expect(who('The Keeper and 1 Warden are')).toEqual(['Keeper', 'Warden']);
    const known = (name: string) => name === 'Hook and Line';
    expect(who('The Hook and Line is', known)).toEqual(['Hook and Line']);
  });

  it('gives a line to each of two names joined by "AND" in capitals', () => {
    expect(who('The Keeper AND 1 Warden is')).toEqual(['Keeper', 'Warden']);
  });

  it('splits items at ";" only, and takes "nothing" for none', () => {
    expect(
      readLoadout('This model is equipped with: 2 Staff; Hook, Line and Net.')?.[0].items
    ).toEqual([
      { name: 'Staff', count: 2 },
      { name: 'Hook, Line and Net', count: 1 },
    ]);
    expect(readLoadout('This model is equipped with: Nothing')?.[0].items).toEqual([]);
    expect(readLoadout('This model is equipped with: 1 Staff')?.[0].items).toEqual(items);
  });

  it('reads no line of another form, or with a remark among its items', () => {
    for (const line of [
      'This model can be equipped with: 1 Staff.',
      'This model is equipped with 1 Staff.',
      'This model is equipped with: 1 Staff. Only one Keeper may take it.',
      'This model is equipped with: 1 Staff; note: one only.',
      'This model is equipped with: ;',
    ])
      expect(readLoadout(line), line).toBeNull();
  });
});

describe('readLoadout: a part with a ", " or " and "', () => {
  const ITEMS = ['Staff', 'Net', 'Hook', 'Line', 'Rod and Reel'];
  const split = (items: string) =>
    readLoadout(`This model is equipped with: ${items}.`, undefined, (name) =>
      ITEMS.includes(name)
    )?.[0].items.map((i) => `${i.count} ${i.name}`);

  it('is split when every piece is an item of the unit', () => {
    expect(split('1 Staff, 2 Net and Hook; Line')).toEqual([
      '1 Staff',
      '2 Net',
      '1 Hook',
      '1 Line',
    ]);
  });

  it('is split at "AND" in capitals too', () => {
    expect(split('1 Net AND 1 Hook')).toEqual(['1 Net', '1 Hook']);
  });

  it('stays whole when a piece is none, or the part is an item itself', () => {
    expect(split('Staff, Net and Spoon')).toEqual(['1 Staff, Net and Spoon']);
    expect(split('2 Rod and Reel')).toEqual(['2 Rod and Reel']);
  });
});

describe('readLoadout: a full stop', () => {
  const items = (text: string) =>
    readLoadout(`Every model is equipped with: ${text}.`)?.[0].items.map((i) => i.name);

  it('belongs to a name inside it, or after "St", "Mk" or "Dr"', () => {
    expect(items('1 Mk.IV Lamp; 1 Bell')).toEqual(['Mk.IV Lamp', 'Bell']);
    expect(items('1 St. Lamp; 1 Mk. Bell; 1 DR. Hoe')).toEqual(['St. Lamp', 'Mk. Bell', 'DR. Hoe']);
  });

  it('belongs to a name directly before a letter or digit, after any word', () => {
    expect(items('1 Ver.II Lamp; 1 Ver.2 Bell')).toEqual(['Ver.II Lamp', 'Ver.2 Bell']);
  });

  it('else makes a remark of what goes on past it', () => {
    for (const text of ['1 Lamp. It is bright', '1 Durst. Only one', '1 St. Lamp. It glows'])
      expect(items(text), text).toBeUndefined();
  });
});

describe('readLoadout: "also" and "additionally"', () => {
  const read = (line: string) => readLoadout(line)?.map((l) => [l.model, l.adds ?? false]);

  it('marks a line that says it, wherever it stands before "equipped with:"', () => {
    for (const line of [
      'The Keeper is additionally equipped with: 1 Net.',
      'The Keeper is also equipped with: 1 Net.',
      'The Keeper also is equipped with: 1 Net.',
      'Additionally, the Keeper is equipped with: 1 Net.',
    ])
      expect(read(line), line).toEqual([['Keeper', true]]);
  });

  it('does not mark a line for the word among its items', () => {
    expect(read('The Keeper is equipped with: 1 Also-ran.')).toEqual([['Keeper', false]]);
  });
});

describe('readLoadout: "both", "each" and "all"', () => {
  const who = (lead: string) => readLoadout(`${lead} equipped with: 1 Staff.`)?.map((l) => l.model);

  it('drops them, and "all the" and "all of the", before a name', () => {
    for (const lead of ['Both', 'All', 'All the', 'All of the', 'BOTH'])
      expect(who(`${lead} Keepers are`), lead).toEqual(['Keepers']);
    for (const lead of ['Both models are', 'All models are', 'All other models are'])
      expect(who(lead), lead).toEqual([null]);
  });

  it('reads them before "equipped" as changing nothing', () => {
    for (const word of ['both', 'each', 'all', 'ALL'])
      expect(who(`Keepers are ${word}`), word).toEqual(['Keepers']);
    expect(who('The Keeper and the Warden are both')).toEqual(['Keeper', 'Warden']);
    expect(who('Keepers are both also')).toEqual(['Keepers']);
    expect(who('Keepers are now')).toBeUndefined();
  });
});

describe('readLoadout: a list of names', () => {
  const MODELS = ['Keeper', 'Warden', 'Moth', 'Hook and Line'];
  const who = (lead: string) =>
    readLoadout(`${lead} equipped with: 1 Staff.`, (name) => MODELS.includes(name))?.map(
      (l) => l.model
    );

  it('gives a line to each of three or more that are all models', () => {
    for (const lead of [
      'The Keeper, the Warden and the Moth are',
      'The Keeper, the Warden, and the Moth are',
      'The Keeper AND the Warden AND the Moth are',
    ])
      expect(who(lead), lead).toEqual(['Keeper', 'Warden', 'Moth']);
    expect(who('The Keeper, and the Warden are')).toEqual(['Keeper', 'Warden']);
  });

  it('keeps the whole as one name when one of three is no model', () => {
    expect(who('The Keeper, the Lamp and the Moth are')).toEqual(['Keeper, the Lamp and the Moth']);
    expect(who('The Keeper, the unit and the Moth are')).toEqual(['Keeper, the unit and the Moth']);
    expect(who('The Keeper, the Warden are')).toEqual(['Keeper, the Warden']);
    expect(who('The Hook and Line is')).toEqual(['Hook and Line']);
  });
});

describe('readLoadout: ", and " between items', () => {
  it('splits there, with no empty piece', () => {
    const items = ['Staff', 'Net', 'Hook'];
    const line = 'This model is equipped with: 1 Staff, 2 Net, and 1 Hook.';
    expect(readLoadout(line, undefined, (name) => items.includes(name))?.[0].items).toEqual([
      { name: 'Staff', count: 1 },
      { name: 'Net', count: 2 },
      { name: 'Hook', count: 1 },
    ]);
  });
});
