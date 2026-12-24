/**
 * Writes "this holds in these states" as the shortest `LimitWhen` found (task 20.10). A state
 * is one value per variable: which god, which specialism, whether a pick is held. Pure.
 */

import type { LimitWhen } from '../../src/types/army';

export type OptionRef = { modelGroupId: string; optionId: string };

/**
 * One thing the state can differ in. `values` are the picks of which at most one is held, `''`
 * standing for none of them; `refs` says what to count for a value (one pick can be counted by
 * several refs).
 */
export interface Variable {
  values: string[];
  refs: (value: string) => OptionRef[];
}

type Expression = boolean | LimitWhen;

const size = (e: Expression): number => {
  if (typeof e === 'boolean') return 0;
  if ('count' in e) return 1 + (e.count.kind === 'models' ? 0 : e.count.refs.length);
  return ('all' in e ? e.all : e.any).reduce<number>((sum, part) => sum + size(part), 0);
};

const all = (parts: LimitWhen[]): LimitWhen => {
  const flat = parts.flatMap((p) => ('all' in p ? p.all : [p]));
  return flat.length === 1 ? flat[0] : { all: flat };
};

const any = (parts: LimitWhen[]): LimitWhen => {
  const flat = parts.flatMap((p) => ('any' in p ? p.any : [p]));
  return flat.length === 1 ? flat[0] : { any: flat };
};

/** "The held value of the variable is one of `values`". */
const oneOf = (variable: Variable, values: string[]): LimitWhen => {
  const none = values.indexOf('') !== -1;
  const counted = none ? variable.values.filter((v) => values.indexOf(v) === -1) : values;
  return {
    count: { kind: 'option', refs: counted.flatMap((v) => variable.refs(v)) },
    op: none ? 'lessThan' : 'atLeast',
    value: 1,
  };
};

/**
 * `test` over every combination of values, one per variable, as `true` (always), `false`
 * (never) or a condition over the counts of the held picks.
 */
export const express = (variables: Variable[], test: (values: string[]) => boolean): Expression => {
  const solve = (open: number[], values: string[]): Expression => {
    if (open.length === 0) return test(values);
    let best: Expression | undefined;
    for (const v of open) {
      const rest = open.filter((i) => i !== v);
      const groups = new Map<string, { result: Expression; values: string[] }>();
      for (const value of variables[v].values) {
        const next = values.slice();
        next[v] = value;
        const result = solve(rest, next);
        const key = JSON.stringify(result);
        const group = groups.get(key) ?? { result, values: [] };
        group.values.push(value);
        groups.set(key, group);
      }
      const candidate = combine(variables[v], Array.from(groups.values()));
      if (typeof candidate === 'boolean') return candidate;
      if (best === undefined || size(candidate) < size(best)) best = candidate;
    }
    return best as Expression;
  };

  const combine = (variable: Variable, groups: { result: Expression; values: string[] }[]): Expression => {
    if (groups.length === 1) return groups[0].result;
    if (groups.length === 2) {
      for (const [fixed, other] of [groups, [groups[1], groups[0]]]) {
        // Either a value alone decides it, or the other values' condition does.
        if (fixed.result === true) {
          const when = oneOf(variable, fixed.values);
          return other.result === false ? when : any([when, other.result as LimitWhen]);
        }
        if (fixed.result === false) {
          const when = oneOf(variable, other.values);
          return other.result === true ? when : all([when, other.result as LimitWhen]);
        }
      }
    }
    return any(
      groups
        .filter((g) => g.result !== false)
        .map((g) =>
          g.result === true ? oneOf(variable, g.values) : all([oneOf(variable, g.values), g.result as LimitWhen])
        )
    );
  };

  return solve(
    variables.map((_, i) => i),
    variables.map(() => '')
  );
};
