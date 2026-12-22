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
    expect(readLoadout(SENTENCE)?.items).toEqual([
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
