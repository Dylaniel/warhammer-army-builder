import { describe, expect, it } from 'vitest';
import { readComposition } from './composition';
import { isOption, plainLines, readLoadout } from './printedText';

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
