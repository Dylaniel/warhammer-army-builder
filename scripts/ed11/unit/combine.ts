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

/** `list` with each of `take` removed once; null when one of them is not there. */
function without(list: string[], take: string[]): string[] | null {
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
 * gives up and everything a swap needs, and a needed item must be one `want` holds back.
 */
export function combinations(
  want: Rule,
  parts: PrintedRule[],
  holdings: Holding[]
): PrintedRule[][] {
  const found: PrintedRule[][] = [];
  const held = (model: string | null, needed: string[]): boolean =>
    holdings.some(
      (h) =>
        (model === null || h.model === model) &&
        without(h.items, [...want.replaces, ...Array.from(new Set(needed))]) !== null
    );
  const kept = [...(want.keeps ?? []), ...(want.needs ?? [])];
  const usable = parts.filter(
    ({ rule }) =>
      rule.replaces.length + rule.gives.length > 0 &&
      (rule.needs ?? []).every((n) => kept.includes(n) && !want.replaces.includes(n))
  );
  const walk = (
    from: number,
    replaces: string[],
    gives: string[],
    model: string | null,
    chosen: PrintedRule[]
  ): void => {
    if (!replaces.length && !gives.length) {
      const needed = chosen.flatMap((c) => c.rule.needs ?? []);
      if (chosen.length > 1 && held(model, needed)) found.push(chosen);
      return;
    }
    for (let i = from; i < usable.length; i += 1) {
      const part = usable[i];
      if (chosen.some((c) => c.index === part.index)) continue;
      if (model !== null && part.rule.model !== null && part.rule.model !== model) continue;
      const stillToGive = without(replaces, part.rule.replaces);
      const stillToTake = without(gives, part.rule.gives);
      if (!stillToGive || !stillToTake) continue;
      walk(i + 1, stillToGive, stillToTake, model ?? part.rule.model, [...chosen, part]);
    }
  };
  walk(0, want.replaces, want.gives, want.model, []);
  return found;
}
