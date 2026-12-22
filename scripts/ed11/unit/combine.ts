// Whether several printed swaps, made by one model, add up to one swap of the structured data.
// Pure.

import type { Rule } from './printedRules';

export interface PrintedRule {
  rule: Rule;
  sentence: string;
  /** The sentence's place in its source: a model takes one choice of a sentence. */
  index: number;
}

/** What one model type starts with, as loose name keys, repeats counted. */
export interface Holding {
  model: string;
  items: string[];
}

/** Two model names as one, the narrower of them; undefined when they are not one model. */
export type Join = (a: string | null, b: string | null) => string | null | undefined;

/** `list` with each of `take` removed once; null when one of them is not there. */
export function without(list: string[], take: string[]): string[] | null {
  const rest = [...list];
  for (const item of take) {
    const at = rest.indexOf(item);
    if (at < 0) return null;
    rest.splice(at, 1);
  }
  return rest;
}

/**
 * Every set of two or more printed swaps, at most one per sentence and all for one model type,
 * that gives up and takes exactly what `want` does. The model must start with everything it
 * gives up and everything a part needs or keeps. A needed item must be one `want` holds back,
 * and neither a needed nor a kept item may be one `want` gives up. `join` says which names fit.
 */
export function combinations(
  want: Rule,
  parts: PrintedRule[],
  holdings: Holding[],
  join: Join = (a, b) => (a === null ? b : b === null || a === b ? a : undefined)
): PrintedRule[][] {
  const found: PrintedRule[][] = [];
  const held = (model: string | null, stays: string[]): boolean =>
    holdings.some(
      (h) =>
        join(model, h.model) !== undefined &&
        without(h.items, [...want.replaces, ...Array.from(new Set(stays))]) !== null
    );
  const kept = [...(want.keeps ?? []), ...(want.needs ?? [])];
  const usable = parts.filter(
    ({ rule }) =>
      rule.replaces.length + rule.gives.length > 0 &&
      (rule.needs ?? []).every((n) => kept.includes(n) && !want.replaces.includes(n)) &&
      (rule.keeps ?? []).every((k) => !want.replaces.includes(k))
  );
  const walk = (
    from: number,
    replaces: string[],
    gives: string[],
    model: string | null,
    chosen: PrintedRule[]
  ): void => {
    if (!replaces.length && !gives.length) {
      const stays = chosen.flatMap((c) => [...(c.rule.needs ?? []), ...(c.rule.keeps ?? [])]);
      if (chosen.length > 1 && held(model, stays)) found.push(chosen);
      return;
    }
    for (let i = from; i < usable.length; i += 1) {
      const part = usable[i];
      if (chosen.some((c) => c.index === part.index)) continue;
      const both = join(model, part.rule.model);
      if (both === undefined) continue;
      const stillToGive = without(replaces, part.rule.replaces);
      const stillToTake = without(gives, part.rule.gives);
      if (!stillToGive || !stillToTake) continue;
      walk(i + 1, stillToGive, stillToTake, both, [...chosen, part]);
    }
  };
  walk(0, want.replaces, want.gives, want.model, []);
  return found;
}
