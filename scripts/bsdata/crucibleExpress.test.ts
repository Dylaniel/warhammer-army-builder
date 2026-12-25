import { describe, expect, it } from 'vitest';

import type { LimitWhen } from '../../src/types/army';
import { holds } from '../../src/utils/wargearLimits';
import type { LimitEnv } from '../../src/utils/wargearLimits';
import { express } from './crucibleExpress';
import type { OptionRef, Variable } from './crucibleExpress';

const ref = (optionId: string): OptionRef => ({ modelGroupId: 'm', optionId });

/** A variable whose values are counted under their own names; `''` is "none held". */
const variable = (...values: string[]): Variable => ({ values, refs: (value) => [ref(value)] });

const assignmentsOf = (variables: Variable[]): string[][] =>
  variables.reduce<string[][]>(
    (list, v) => list.flatMap((a) => v.values.map((value) => a.concat([value]))),
    [[]]
  );

/** The app's state with the values of an assignment held, each through the refs `count` gives. */
const envOf = (
  variables: Variable[],
  values: string[],
  count: (refs: OptionRef[]) => OptionRef[] = (refs) => refs
): LimitEnv => {
  const wargear: Record<string, number> = {};
  values.forEach((value, i) => {
    if (value === '') return;
    count(variables[i].refs(value)).forEach((r) => (wargear[r.optionId] = 1));
  });
  return { composition: {}, wargear: { m: wargear }, modelGroups: {} };
};

type Test = (values: string[]) => boolean;

/** Every state in which the written condition and the test disagree. */
const wrong = (
  variables: Variable[],
  test: Test,
  count?: (refs: OptionRef[]) => OptionRef[]
): string[] => {
  const written = express(variables, test);
  return assignmentsOf(variables)
    .filter((values) => {
      const read =
        typeof written === 'boolean' ? written : holds(written, envOf(variables, values, count));
      return read !== test(values);
    })
    .map((values) => values.join('/'));
};

/** The option ids a condition counts. */
const counted = (when: LimitWhen | boolean): string[] => {
  if (typeof when === 'boolean') return [];
  if ('count' in when)
    return when.count.kind === 'option' ? when.count.refs.map((r) => r.optionId) : [];
  return Array.from(new Set(('all' in when ? when.all : when.any).flatMap(counted))).sort();
};

const god = variable('', 'red', 'green');
const mount = variable('', 'bike');
/** A variable with no "none": one of its values is always held. */
const stance = variable('high', 'low', 'mid');

describe('express', () => {
  it('writes always and never as a plain answer', () => {
    expect(express([], () => true)).toBe(true);
    expect(express([god, mount], () => true)).toBe(true);
    expect(express([god, mount, stance], () => false)).toBe(false);
  });

  it('writes one variable: a value, "none held", and either of them', () => {
    expect(express([god], ([g]) => g === 'red')).toEqual({
      count: { kind: 'option', refs: [ref('red')] },
      op: 'atLeast',
      value: 1,
    });
    expect(express([god], ([g]) => g === '')).toEqual({
      count: { kind: 'option', refs: [ref('red'), ref('green')] },
      op: 'lessThan',
      value: 1,
    });
    expect(express([god], ([g]) => g !== 'green')).toEqual({
      count: { kind: 'option', refs: [ref('green')] },
      op: 'lessThan',
      value: 1,
    });
    expect(wrong([stance], ([s]) => s !== 'low')).toEqual([]);
  });

  it('writes two variables that interact', () => {
    const tests: Test[] = [
      ([g, m]) => g === 'red' && m === 'bike',
      ([g, m]) => g === 'red' || m === 'bike',
      ([g, m]) => (g === '') !== (m === ''),
      ([g, m]) => g === '' && m === '',
      ([g, m]) => (g === 'red' ? m === '' : g === 'green' && m === 'bike'),
    ];
    tests.forEach((test) => expect(wrong([god, mount], test)).toEqual([]));
  });

  it('writes three variables that interact', () => {
    const tests: Test[] = [
      ([g, m, s]) => (g === 'red' && m === 'bike') || s === 'mid',
      ([g, m, s]) => [g === 'green', m === 'bike', s === 'low'].filter(Boolean).length >= 2,
      ([g, m, s]) => (g === '') === (m === 'bike' && s !== 'high'),
    ];
    tests.forEach((test) => expect(wrong([god, mount, stance], test)).toEqual([]));
  });

  it('leaves out a variable that decides nothing', () => {
    expect(counted(express([god, mount, stance], ([, m]) => m === 'bike'))).toEqual(['bike']);
    expect(
      counted(express([god, mount, stance], ([g, , s]) => g === 'red' && s === 'low'))
    ).toEqual(['low', 'red']);
  });

  it('counts a value by each of its refs, whichever of them is held', () => {
    const twice: Variable = {
      values: ['', 'a', 'b'],
      refs: (value) => [ref(value + '1'), ref(value + '2')],
    };
    const tests: Test[] = [
      ([v]) => v === 'a',
      ([v]) => v === '',
      ([v, m]) => v !== 'b' && m === 'bike',
    ];
    tests.forEach((test) => {
      expect(wrong([twice, mount], test, (refs) => refs.slice(0, 1))).toEqual([]);
      expect(wrong([twice, mount], test, (refs) => refs.slice(-1))).toEqual([]);
    });
  });

  it('equals a random table in every state', () => {
    let seed = 20260110;
    const random = (): number => {
      seed = (seed * 48271) % 2147483647;
      return seed / 2147483647;
    };
    const failed: string[] = [];
    for (let round = 0; round < 500; round += 1) {
      const variables = Array.from({ length: 1 + Math.floor(random() * 3) }, (_, i) => {
        const values = Array.from(
          { length: 1 + Math.floor(random() * 3) },
          (__, j) => `v${i}-${j}`
        );
        // A variable of one value is a pick that is held or not.
        return variable(...(values.length === 1 || random() < 0.7 ? [''] : []).concat(values));
      });
      const share = random();
      const table = new Map(assignmentsOf(variables).map((a) => [a.join('/'), random() < share]));
      const states = wrong(variables, (values) => table.get(values.join('/')) as boolean);
      if (states.length > 0) failed.push(`round ${round}: ${states.join(' ')}`);
    }
    expect(failed).toEqual([]);
  });
});
