import { describe, expect, it } from 'vitest';

import type { XmlNode } from './common';
import { categoryAdds, conditionState, hiddenState } from './hidden';
import type { PathStep, Scene } from './hidden';

const step = (id: string, extra: Partial<PathStep> = {}): PathStep => ({
  ids: [id],
  categories: [],
  addedCategories: [],
  isEntry: true,
  ...extra,
});

/** A datasheet (category `walker`), a group, then a model entry. */
const scene = (extra: Partial<Scene> = {}): Scene => ({
  catalogueId: 'cat-a',
  forces: { ids: new Set(['plain', 'raid']), chosen: 'plain' },
  path: [
    step('sheet', { categories: ['walker'], type: 'unit' }),
    step('group', { isEntry: false }),
    step('model', { categories: ['pilot'], type: 'model' }),
  ],
  ...extra,
});

const cond = (type: string, scope: string, childId: string, value = '1', field = 'selections'): XmlNode => ({
  '@_type': type,
  '@_scope': scope,
  '@_childId': childId,
  '@_value': value,
  '@_field': field,
});

const YES = cond('lessThan', 'roster', 'x');
const NO = cond('atLeast', 'roster', 'x');
const UNKNOWN = cond('atLeast', 'self', 'x');

const group = (type: 'and' | 'or', conditions: XmlNode[], groups: XmlNode[] = []): XmlNode => ({
  '@_type': type,
  conditions: { condition: conditions },
  conditionGroups: { conditionGroup: groups },
});

const set = (to: boolean, extra: XmlNode = {}): XmlNode => ({
  '@_type': 'set',
  '@_field': 'hidden',
  '@_value': String(to),
  ...extra,
});

const node = (hidden: boolean, ...modifiers: XmlNode[]): XmlNode => ({
  '@_hidden': String(hidden),
  modifiers: { modifier: modifiers },
});

const hides = (conditions: XmlNode[], groups: XmlNode[] = []): XmlNode =>
  node(false, set(true, { conditions: { condition: conditions }, conditionGroups: { conditionGroup: groups } }));

describe('conditionState', () => {
  const state = (c: XmlNode, s: Scene = scene()) => conditionState(c, s);

  it('counts nothing chosen at force and roster scope', () => {
    expect(state(cond('lessThan', 'roster', 'x'))).toBe(true);
    expect(state(cond('atLeast', 'force', 'x'))).toBe(false);
    expect(state(cond('equalTo', 'force', 'x', '0'))).toBe(true);
    expect(state(cond('greaterThan', 'roster', 'x', '0'))).toBe(false);
    expect(state(cond('atMost', 'roster', 'x', '0', 'forces'))).toBe(true);
    expect(state(cond('notEqualTo', 'roster', 'x', '0'))).toBe(false);
  });

  it('does not decide counts of the unit’s own picks, costs or percentages', () => {
    ['self', 'parent', 'model-or-unit', 'root-entry', 'sheet'].forEach((scope) => {
      expect(state(cond('atLeast', scope, 'x'))).toBeUndefined();
    });
    expect(state(cond('lessThan', 'roster', 'x', '1', 'some-cost'))).toBeUndefined();
    expect(state({ ...cond('lessThan', 'roster', 'x'), '@_percentValue': 'true' })).toBeUndefined();
    expect(state(cond('somethingElse', 'roster', 'x'))).toBeUndefined();
  });

  it('compares identity with the faction catalogue and the plain force', () => {
    expect(state(cond('instanceOf', 'primary-catalogue', 'cat-a'))).toBe(true);
    expect(state(cond('notInstanceOf', 'primary-catalogue', 'cat-b'))).toBe(true);
    expect(state(cond('instanceOf', 'force', 'raid'))).toBe(false);
    expect(state(cond('notInstanceOf', 'force', 'raid'))).toBe(true);
    expect(state(cond('instanceOf', 'force', 'plain'))).toBe(true);
    expect(state(cond('instanceOf', 'force', 'no-such-force'))).toBeUndefined();
    expect(state(cond('instanceOf', 'roster', 'raid'))).toBeUndefined();
  });

  it('compares identity with the entries on the path', () => {
    expect(state(cond('instanceOf', 'ancestor', 'walker'))).toBe(true);
    expect(state(cond('instanceOf', 'ancestor', 'group'))).toBe(true);
    expect(state(cond('notInstanceOf', 'ancestor', 'flyer'))).toBe(true);
    expect(state(cond('instanceOf', 'self', 'pilot'))).toBe(true);
    expect(state(cond('instanceOf', 'self', 'walker'))).toBe(false);
    // `parent` looks past the group to the selection that holds it.
    expect(state(cond('instanceOf', 'parent', 'sheet'))).toBe(true);
    expect(state(cond('instanceOf', 'parent', 'model'))).toBe(false);
    expect(state(cond('instanceOf', 'root-entry', 'unit'))).toBe(true);
    expect(state(cond('instanceOf', 'root-entry', 'model'))).toBe(false);
    expect(state(cond('instanceOf', 'group', 'group'))).toBe(true);
    expect(state(cond('instanceOf', 'elsewhere', 'group'))).toBeUndefined();
  });

  it('finds the nearest model or unit', () => {
    expect(state(cond('instanceOf', 'model-or-unit', 'pilot'))).toBe(true);
    expect(state(cond('instanceOf', 'model-or-unit', 'walker'))).toBe(false);
    const sheetOnly = scene({ path: [step('sheet', { categories: ['walker'], type: 'unit' })] });
    expect(state(cond('instanceOf', 'model-or-unit', 'walker'), sheetOnly)).toBe(true);
  });

  it('does not decide the parent of the datasheet itself', () => {
    const sheetOnly = scene({ path: [step('sheet', { type: 'unit' })] });
    expect(state(cond('instanceOf', 'parent', 'sheet'), sheetOnly)).toBeUndefined();
    expect(state(cond('notInstanceOf', 'parent', 'sheet'), sheetOnly)).toBeUndefined();
  });

  it('does not decide a category a pick can add', () => {
    const s = scene({ path: [step('sheet', { addedCategories: ['flyer'] })] });
    expect(state(cond('instanceOf', 'ancestor', 'flyer'), s)).toBeUndefined();
    expect(state(cond('notInstanceOf', 'ancestor', 'flyer'), s)).toBeUndefined();
  });
});

describe('hiddenState', () => {
  const state = (n: XmlNode) => hiddenState(n, scene()).state;

  it('combines conditions with and/or, three-valued', () => {
    expect(state(hides([YES, YES]))).toBe(true);
    expect(state(hides([YES, NO]))).toBe(false);
    expect(state(hides([YES, UNKNOWN]))).toBeUndefined();
    expect(state(hides([NO, UNKNOWN]))).toBe(false);
    expect(state(hides([], [group('or', [NO, YES])]))).toBe(true);
    expect(state(hides([], [group('or', [NO, UNKNOWN])]))).toBeUndefined();
    expect(state(hides([], [group('or', [NO, NO], [group('and', [YES, YES])])]))).toBe(true);
    expect(state(hides([], [group('and', [YES], [group('or', [NO, NO])])]))).toBe(false);
  });

  it('reads the conditions of the modifierGroups around a modifier', () => {
    const wrapped = (condition: XmlNode): XmlNode => ({
      modifierGroups: {
        modifierGroup: [{ conditions: { condition: [condition] }, modifiers: { modifier: [set(true)] } }],
      },
    });
    expect(state(wrapped(YES))).toBe(true);
    expect(state(wrapped(NO))).toBe(false);
  });

  it('reads the conditions of an outer modifierGroup around an inner one', () => {
    const nested = (condition: XmlNode): XmlNode => ({
      modifierGroups: {
        modifierGroup: [
          {
            conditions: { condition: [condition] },
            modifierGroups: { modifierGroup: [{ modifiers: { modifier: [set(true)] } }] },
          },
        ],
      },
    });
    expect(state(nested(YES))).toBe(true);
    expect(state(nested(NO))).toBe(false);
    expect(state(nested(UNKNOWN))).toBeUndefined();
  });

  it('reads the own conditions of a modifierGroup inside another', () => {
    const nested = (condition: XmlNode): XmlNode => ({
      modifierGroups: {
        modifierGroup: [
          {
            conditions: { condition: [YES] },
            modifierGroups: {
              modifierGroup: [{ conditions: { condition: [condition] }, modifiers: { modifier: [set(true)] } }],
            },
          },
        ],
      },
    });
    expect(state(nested(YES))).toBe(true);
    expect(state(nested(NO))).toBe(false);
    expect(state(nested(UNKNOWN))).toBeUndefined();
  });

  it('stays hidden when an unknown modifier would only hide it again', () => {
    expect(state(node(true, set(true, { conditions: { condition: [UNKNOWN] } })))).toBe(true);
  });

  it('keeps a hidden node that something may show again', () => {
    expect(state(node(true))).toBe(true);
    expect(state(node(true, set(false, { conditions: { condition: [NO] } })))).toBe(true);
    expect(state(node(true, set(false, { conditions: { condition: [UNKNOWN] } })))).toBeUndefined();
    expect(state(node(true, set(false, { conditions: { condition: [YES] } })))).toBe(false);
  });

  it('does not decide a repeated modifier, and names its holder as the condition', () => {
    const repeated = set(true, { repeats: { repeat: [{}] } });
    expect(state(node(false, repeated))).toBeUndefined();
    expect(hiddenState(node(false, repeated), scene()).unknown).toEqual([repeated]);
    const local = set(true, { localConditionGroups: {} });
    expect(hiddenState(node(false, local), scene()).unknown).toEqual([local]);
  });

  it('says which conditions decided', () => {
    expect(hiddenState(hides([YES]), scene())).toMatchObject({ deciding: [YES], unless: false });
    expect(hiddenState(node(true, set(false, { conditions: { condition: [NO] } })), scene())).toMatchObject({
      deciding: [NO],
      unless: true,
    });
    expect(hiddenState(hides([UNKNOWN]), scene()).unknown).toEqual([UNKNOWN]);
  });
});

describe('categoryAdds', () => {
  const add = (value: string, conditions: XmlNode[] = []): XmlNode => ({
    '@_type': 'add',
    '@_field': 'category',
    '@_value': value,
    conditions: { condition: conditions },
  });

  it('lists the categories whose conditions can hold', () => {
    const picks = { modifiers: { modifier: [add('a'), add('b', [UNKNOWN]), add('c', [NO])] } };
    expect(categoryAdds(picks, scene())).toEqual(['a', 'b']);
  });

  it('counts a category set as primary', () => {
    const picks = { modifiers: { modifier: [{ ...add('a'), '@_type': 'set-primary' }] } };
    expect(categoryAdds(picks, scene())).toEqual(['a']);
  });
});
