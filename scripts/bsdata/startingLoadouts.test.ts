import { describe, expect, it } from 'vitest';

import {
  STARTING_LOADOUTS,
  choicesNamed,
  findStartingLoadout,
  unusedStartingLoadouts,
} from './startingLoadouts';
import type { StartingLoadout } from './startingLoadouts';

/* Invented ids. How `buildWargear` applies an entry is tested in `wargear.test.ts`. */

const table: StartingLoadout[] = [
  { groupId: 'g-1', optionIds: ['a'] },
  { groupId: 'g-2', datasheetId: 'sheet-1', optionIds: ['a'] },
  { groupId: 'g-2', datasheetId: 'sheet-2', optionIds: ['b'] },
  { groupId: 'g-3', modelId: 'model-1', optionIds: ['a'] },
];

describe('findStartingLoadout', () => {
  it('finds an entry by the group id or the id of the link that reaches the group', () => {
    expect(findStartingLoadout(table, ['link', 'g-1'], undefined, undefined)).toBe(table[0]);
    expect(findStartingLoadout(table, ['link'], undefined, undefined)).toBeUndefined();
  });

  it('keeps an entry to its datasheet and its model entry', () => {
    expect(findStartingLoadout(table, ['g-2'], 'sheet-2', 'm')).toBe(table[2]);
    expect(findStartingLoadout(table, ['g-2'], 'sheet-3', 'm')).toBeUndefined();
    expect(findStartingLoadout(table, ['g-3'], 'sheet-1', 'model-1')).toBe(table[3]);
    expect(findStartingLoadout(table, ['g-3'], 'sheet-1', 'model-2')).toBeUndefined();
  });

  it('fails when two entries match', () => {
    const twice = table.concat({ groupId: 'g-1', optionIds: ['b'] });
    expect(() => findStartingLoadout(twice, ['g-1'], undefined, undefined)).toThrow('two entries');
  });
});

describe('choicesNamed', () => {
  const choices = [['a-link', 'a'], ['b'], ['shared'], ['shared']];

  it('gives the option of each id, one per id, in the order of the ids', () => {
    expect(choicesNamed(table[0], ['b', 'a', 'b'], choices)).toEqual([1, 0, 1]);
  });

  it('fails on an id that names no option, or more than one', () => {
    expect(() => choicesNamed(table[0], ['c'], choices)).toThrow('matches 0 options');
    expect(() => choicesNamed(table[0], ['shared'], choices)).toThrow('matches 2 options');
  });
});

describe('unusedStartingLoadouts', () => {
  it('lists the entries no datasheet used', () => {
    const used = new Map([[table[0], 1], [table[2], 1]]);
    expect(unusedStartingLoadouts(table, used)).toEqual([table[1], table[3]]);
  });
});

describe('STARTING_LOADOUTS', () => {
  // An empty `optionIds` is something to do: it clears BSData's default.
  it('has one entry per group and scope, each with something to do', () => {
    const keys = STARTING_LOADOUTS.map((e) => [e.groupId, e.datasheetId, e.modelId].join('|'));
    expect(new Set(keys).size).toBe(keys.length);
    STARTING_LOADOUTS.forEach((entry) => {
      expect(entry.optionIds !== undefined || (entry.fixedIds?.length ?? 0) > 0).toBe(true);
    });
  });
});
