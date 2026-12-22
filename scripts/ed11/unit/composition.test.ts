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

  it('adds nothing up where there are no alternatives', () => {
    expect(read('2 Keepers', '1 Keeper').models).toEqual(['2-2 Keepers', '1-1 Keeper']);
  });
});
