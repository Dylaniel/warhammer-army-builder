// Which printed and 40kdc swaps are the same one, and which 40kdc options make 40kdc's statement
// of it (FORMAT.md "The same swap" and "One swap written once for each model type"). Pure.

import type { Join, PrintedRule } from './combine';
import type { Swap } from './kdcLimits';
import type { ModelType } from './models';
import { looseKey } from './notation';
import type { Rule } from './printedRules';
import type { Source } from './vote';

/** One choice of one 40kdc option: the swap as a rule, and what its limits are read from. */
export interface StructuredSwap extends Swap {
  rule: Rule;
}

/** One swap, and the sentence of each text source that states it outright. */
export interface Candidate {
  rule: Rule;
  from: Partial<Record<Source, PrintedRule>>;
}

export const shape = (rule: Rule): string => JSON.stringify([rule.replaces, rule.gives]);

export const needsOf = (rule: Rule): string => JSON.stringify(rule.needs ?? []);

/** The model types a name key stands for: those of that name, else those that share it. */
export function typesOf(key: string, models: ModelType[]): ModelType[] {
  const named = models.filter((m) => looseKey(m.name) === key || m.keys.includes(key));
  return named.length ? named : models.filter((m) => m.common === key);
}

export const joiner =
  (models: ModelType[]): Join =>
  (a, b) => {
    if (a === null || a === b) return b;
    if (b === null) return a;
    const [mine, theirs] = [typesOf(a, models), typesOf(b, models)];
    if (!mine.some((m) => theirs.includes(m))) return undefined;
    return mine.length <= theirs.length ? a : b;
  };

/** Whether `have` holds back, as needed or kept, every item `want` needs. */
const holdsBack = (have: Rule, want: Rule): boolean =>
  (want.needs ?? []).every((n) => have.needs?.includes(n) || have.keeps?.includes(n));

/** Whether `have` allows what the printed `want` allows: it may hold more items back. */
export const covers = (have: Rule, want: Rule, join: Join): boolean =>
  shape(have) === shape(want) &&
  join(have.model, want.model) !== undefined &&
  holdsBack(have, want);

/**
 * When 40kdc writes one swap once for each model type and no printed sentence for it names a
 * type, the first of its options for each type; else null. `same` are all that are that swap.
 */
function onePerType(same: StructuredSwap[], printed: Rule[]): StructuredSwap[] | null {
  if (same.some((s) => s.option.modelId === null)) return null;
  const firsts = same.filter(
    (s, at) => same.findIndex((o) => o.option.modelId === s.option.modelId) === at
  );
  // A sentence for this swap: it gives up and takes the same items, whatever it needs.
  const typed = printed.some(
    (p) => p.model !== null && firsts.some((s) => shape(s.rule) === shape(p))
  );
  return firsts.length > 1 && !typed ? firsts : null;
}

const isPrinted = ({ from }: Candidate): boolean => Object.keys(from).length > 0;

/** The 40kdc swaps that no printed swap is the same as. */
export const unprinted = (
  structured: StructuredSwap[],
  candidates: Candidate[],
  join: Join
): StructuredSwap[] => {
  const printed = candidates.filter(isPrinted);
  return structured.filter((s) => !printed.some((c) => covers(s.rule, c.rule, join)));
};

/**
 * The 40kdc swaps that make its statement of a swap: none when it does not have it. Options a
 * printed swap is the same as are joined only with each other, and the `rest` only likewise.
 */
export function statementOf(
  candidate: Candidate,
  structured: StructuredSwap[],
  rest: StructuredSwap[],
  printed: Rule[],
  join: Join
): StructuredSwap[] {
  const pool = isPrinted(candidate) ? structured : rest;
  const same = pool.filter((s) => covers(s.rule, candidate.rule, join));
  return onePerType(same, printed) ?? same.slice(0, 1);
}

/** The printed swaps of every source, then 40kdc's that are none of them. */
export function candidatesOf(
  reads: { source: Source; rules: PrintedRule[] }[],
  structured: StructuredSwap[],
  join: Join
): Candidate[] {
  const out: Candidate[] = [];
  for (const { source, rules } of reads) {
    for (const printed of rules) {
      const { rule } = printed;
      const match = out.find(
        (c) =>
          !c.from[source] &&
          shape(c.rule) === shape(rule) &&
          needsOf(c.rule) === needsOf(rule) &&
          join(c.rule.model, rule.model) !== undefined
      );
      if (match) match.from[source] = printed;
      else out.push({ rule, from: { [source]: printed } });
    }
  }
  const printedCount = out.length;
  const sentences = reads.flatMap((r) => r.rules.map((p) => p.rule));
  const rest = unprinted(structured, out, join);
  for (const { rule } of rest) {
    const same = rest.filter((s) => shape(s.rule) === shape(rule));
    // Written once for each type, it is listed once, naming none.
    const mine = onePerType(same, sentences) ? { ...rule, model: null } : rule;
    const listed = out
      .slice(printedCount)
      .some(
        (c) =>
          shape(c.rule) === shape(mine) &&
          needsOf(c.rule) === needsOf(mine) &&
          c.rule.model === mine.model
      );
    if (!listed) out.push({ rule: mine, from: {} });
  }
  return out;
}
