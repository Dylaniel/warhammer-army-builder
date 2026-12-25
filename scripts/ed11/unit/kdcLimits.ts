// What 40kdc says limits one choice of one of its options: the option's constraint, unit
// budgets, composition limits, item caps and whole-model variants, all applying together
// (FORMAT.md "What each source says of a swap"). Pure.

import type {
  Budget,
  ItemCount,
  Limit,
  Option,
  SharedRows,
  StructuredWargear,
  Variant,
  VariantBudget,
} from './kdcWargear';
import { countLimit, describeWays, modelsOf, mostOfWay, ratioLimit } from './swapLimits';
import type { Squad, SwapLimit } from './swapLimits';

export interface Swap {
  option: Option;
  /** One of the option's choices: item ids, repeats counted. */
  choice: string[];
  /** Loose name keys of what the choice gives after cancelling kept items. */
  takes: string[];
}

type KeyOf = (itemId: string) => string;

const gcd = (a: number, b: number): number => (b ? gcd(b, a % b) : a);

const times = (list: string[], key: string): number => list.filter((k) => k === key).length;

const keysOf = (items: ItemCount[], keyOf: KeyOf): string[] =>
  items.flatMap((i) => Array.from({ length: i.count }, () => keyOf(i.itemId)));

/** The option's own constraint, unless a `uniform` rule on what the swap takes lifts it. */
function constraintLimits({ uniform }: StructuredWargear, swap: Swap, keyOf: KeyOf): SwapLimit[] {
  const lifted = uniform.some((u) =>
    u.choices.some((c) => c.items.some((i) => swap.takes.includes(keyOf(i.itemId))))
  );
  const { any_number: any, per_n_models: per, max_count: most } = swap.option.constraint;
  if (lifted || any === true) return [];
  if (typeof per !== 'number') return [countLimit(typeof most === 'number' ? most : 1)];
  return [ratioLimit(1, per), ...(typeof most === 'number' ? [countLimit(most)] : [])];
}

/** `count` items for every `perModels` models, over a swap that takes `copies` of them. */
function itemBudget(count: number, perModels: number, copies: number): SwapLimit {
  if (!perModels) return countLimit(Math.floor(count / copies));
  const divisor = gcd(count, perModels * copies);
  const n = count / divisor;
  const per = (perModels * copies) / divisor;
  return {
    most: ({ size }) => Math.floor((size * count) / (perModels * copies)),
    words: n === 1 ? `1 for every ${per} models` : `${n} per ${per} models, pro rata`,
  };
}

/** A unit budget, and its limit on any one item. */
function budgetLimits(budget: Budget, takes: string[], keyOf: KeyOf): SwapLimit[] {
  const named = Array.from(new Set(budget.itemIds.map(keyOf)));
  const copies = named.map((key) => times(takes, key));
  const all = copies.reduce((a, b) => a + b, 0);
  if (!all) return [];
  const { count, perModels, duplicateLimit } = budget;
  return [
    itemBudget(count, perModels, all),
    ...(duplicateLimit === undefined
      ? []
      : [itemBudget(duplicateLimit, perModels, Math.max(...copies))]),
  ];
}

/** A composition limit: the last step the squad reaches, and nothing below the first. */
function breakpointLimit(breakpoints: Limit['breakpoints']): SwapLimit {
  const steps = [...breakpoints]
    .sort((a, b) => a.models - b.models)
    .map((s) => ({ models: s.models, n: Math.min(s.choices, s.perChoice ?? s.choices) }));
  const flat = steps.length === 1 && steps[0].models === 0;
  return {
    most: ({ size }) => steps.filter((s) => s.models <= size).at(-1)?.n ?? 0,
    words: flat
      ? `at most ${steps[0].n}`
      : steps.map((s) => `at most ${s.n} from ${s.models} models`).join(', '),
  };
}

/** What one model carries: `items` less each of `replaced` it has, plus the choice. */
function carriedAfter(items: ItemCount[], { option, choice }: Swap, keyOf: KeyOf) {
  const rest = keysOf(items, keyOf);
  let startsWithAll = true;
  for (const key of option.replaces.map(keyOf)) {
    const at = rest.indexOf(key);
    if (at >= 0) rest.splice(at, 1);
    else startsWithAll = false;
  }
  return { startsWithAll, after: [...rest, ...choice.map(keyOf)] };
}

/**
 * The model types the swap can be made on (the one it names, else every type) that start with all
 * it gives up, each with what one of its models carries afterwards.
 */
function makers(
  { defaults }: StructuredWargear,
  swap: Swap,
  keyOf: KeyOf
): { id: string; startsWithAll: boolean; after: string[] }[] {
  const { modelId } = swap.option;
  return defaults
    .filter((d) => modelId === null || d.modelId === modelId)
    .map((d) => ({ ...carriedAfter(d.items, swap, keyOf), id: d.modelId }))
    .filter((t) => t.startsWithAll);
}

/**
 * The composition limits with a choice that holds something the swap takes and nothing a model
 * would not have after it, so that one pairing a new item with a kept one counts.
 */
function compositionLimits(wargear: StructuredWargear, swap: Swap, keyOf: KeyOf): Limit[] {
  const { modelId } = swap.option;
  const carried = makers(wargear, swap, keyOf);
  const fits = (items: ItemCount[]): boolean => {
    const keys = items.map((i) => keyOf(i.itemId));
    return (
      keys.some((key) => swap.takes.includes(key)) &&
      carried.some(({ after }) => keys.every((key) => after.includes(key)))
    );
  };
  return wargear.limits
    .filter((l) => l.modelId === null || modelId === null || l.modelId === modelId)
    .filter((l) => l.breakpoints.length && l.choices.some(fits));
}

/** Rows offering only checkboxes for an item carry at most so many of it. */
function itemCapLimits(
  wargear: StructuredWargear,
  swap: Swap,
  keyOf: KeyOf,
  shared: SharedRows
): SwapLimit[] {
  const { modelId } = swap.option;
  const { itemCaps, slots } = wargear;
  const rowsOf = (entry: { modelId: string | null }): (string | null)[] =>
    shared.get(entry) ?? [entry.modelId];
  const taken = Array.from(new Set(swap.takes)).filter((key) =>
    itemCaps.some((cap) => keyOf(cap.itemId) === key)
  );
  const first = (key: string): number => itemCaps.findIndex((cap) => keyOf(cap.itemId) === key);
  return taken
    .sort((a, b) => first(a) - first(b))
    .flatMap((key) => {
      // The rows that count: the swap's model type (else every type) and the unit's own.
      const rows = Array.from(
        new Set(
          slots
            .filter((s) => s.choices.some((c) => c.some((i) => keyOf(i.itemId) === key)))
            .flatMap(rowsOf)
        )
      ).filter((row) => modelId === null || row === null || row === modelId);
      const caps = rows.map((row) =>
        itemCaps.filter((cap) => rowsOf(cap).includes(row) && keyOf(cap.itemId) === key)
      );
      if (!rows.length || caps.some((mine) => !mine.length || mine.some((c) => c.perModel)))
        return [];
      // A cap several rows share is for their models together, so it counts once.
      const sum = Array.from(new Set(caps.flat())).reduce((total, cap) => total + cap.count, 0);
      return [countLimit(Math.floor(sum / times(swap.takes, key)))];
    });
}

/** A limit one entry of the data puts on how many models take some variants. */
interface Entry {
  modelId: string | null;
  names: string[];
  allows: (squad: Squad) => number;
  words: string;
}

const maxEntry = ({ modelId, name, maxCount }: Variant): Entry[] =>
  maxCount === undefined
    ? []
    : [{ modelId, names: [name], allows: () => maxCount, words: `at most ${maxCount}` }];

function budgetEntry({ modelId, variants, ...budget }: VariantBudget): Entry {
  const { count, perModels, scope, stepped } = budget;
  const scaled = (n: number): number =>
    stepped ? count * Math.floor(n / perModels) : Math.floor((n * count) / perModels);
  const divisor = gcd(count, perModels);
  let words = `at most ${count}`;
  if (perModels) {
    words =
      stepped || count === 1
        ? `${count} for every ${perModels} models`
        : `${count / divisor} per ${perModels / divisor} models, pro rata`;
  }
  return {
    modelId,
    names: variants,
    allows: (squad) => {
      if (!perModels) return count;
      return scaled(scope === 'model-row' ? modelsOf(squad, modelId) : squad.size);
    },
    words,
  };
}

/** The most models that can take the variants, with every entry obeyed. */
function mostModels(variants: Variant[], entries: Entry[], squad: Squad): number {
  const taken = variants.map(() => 0);
  const applies = (entry: Entry, v: Variant): boolean =>
    entry.modelId === v.modelId && entry.names.includes(v.name);
  const sum = (mine: (v: Variant) => boolean): number =>
    variants.reduce((total, v, i) => total + (mine(v) ? taken[i] : 0), 0);
  // The size holds all types together: with no composition, each alone may be all of the squad.
  const allowed = (): boolean =>
    sum(() => true) <= squad.size &&
    variants.every((v) => sum((o) => o.modelId === v.modelId) <= modelsOf(squad, v.modelId)) &&
    entries.every((e) => sum((v) => applies(e, v)) <= e.allows(squad));
  let best = 0;
  const search = (at: number, total: number): void => {
    if (at === variants.length) {
      best = Math.max(best, total);
      return;
    }
    for (let n = 0; n <= modelsOf(squad, variants[at].modelId); n += 1) {
      taken[at] = n;
      // Every entry is a ceiling, so no larger `n` can be allowed either.
      if (!allowed()) break;
      search(at + 1, total + n);
    }
    taken[at] = 0;
  };
  search(0, 0);
  return best;
}

/**
 * The limit whole-model variants put on a swap: one exists when every model type that can make
 * it has a variant holding exactly what the model carries afterwards.
 */
function variantLimits(
  wargear: StructuredWargear,
  swap: Swap,
  keyOf: KeyOf,
  squads: Squad[]
): SwapLimit[] {
  const starting = makers(wargear, swap, keyOf).map(({ id, after }) => {
    const carried = JSON.stringify(after.sort());
    const matching = wargear.variants.filter(
      (v) => v.modelId === id && JSON.stringify(keysOf(v.items, keyOf).sort()) === carried
    );
    return { id, matching };
  });
  if (!starting.length || starting.some((t) => !t.matching.length)) return [];
  const matched = starting.flatMap((t) => t.matching);

  const entries = [
    ...matched.flatMap(maxEntry),
    ...wargear.variantBudgets
      .map(budgetEntry)
      .filter((e) => matched.some((v) => v.modelId === e.modelId && e.names.includes(v.name))),
  ];
  const most = (squad: Squad): number => mostModels(matched, entries, squad);
  // Variants with no stated ceiling limit nothing unless they leave some model out.
  const able = Array.from(new Set(starting.map((t) => t.id)));
  const couldTake = (squad: Squad): number =>
    Math.min(
      squad.size,
      able.reduce((sum, id) => sum + modelsOf(squad, id), 0)
    );
  if (!entries.length && squads.every((s) => most(s) >= couldTake(s))) return [];
  let deciding: Entry | undefined;
  if (matched.length === 1) {
    if (entries.length === 1) deciding = entries[0];
    else if (squads.length)
      deciding = entries.find((e) => squads.every((s) => mostModels(matched, [e], s) === most(s)));
  }
  const atSizes = squads.map((s) => `at most ${most(s)} at ${s.size} models`).join(', ');
  const stated = Array.from(new Set(entries.map((e) => e.words))).join(' and ');
  return [{ most, words: deciding?.words ?? (atSizes || stated) }];
}

/**
 * Every limit on the swap, in the order the report words them. `squads` are the printed ones,
 * which a variant limit's words can depend on.
 */
export function kdcLimits(
  wargear: StructuredWargear,
  swap: Swap,
  keyOf: KeyOf,
  squads: Squad[],
  shared: SharedRows = new Map()
): SwapLimit[] {
  return [
    ...constraintLimits(wargear, swap, keyOf),
    ...wargear.budgets.flatMap((budget) => budgetLimits(budget, swap.takes, keyOf)),
    ...compositionLimits(wargear, swap, keyOf).map((l) => breakpointLimit(l.breakpoints)),
    ...itemCapLimits(wargear, swap, keyOf, shared),
    ...variantLimits(wargear, swap, keyOf, squads),
  ];
}

/** What holds the types of one swap together: what names no model type, counted once. */
function sharedLimits(
  wargear: StructuredWargear,
  swaps: Swap[],
  keyOf: KeyOf,
  shared: SharedRows
): SwapLimit[] {
  const [first] = swaps;
  const unnamed = { ...first, option: { ...first.option, modelId: null } };
  const applying = new Set(swaps.flatMap((swap) => compositionLimits(wargear, swap, keyOf)));
  return [
    ...wargear.budgets.flatMap((budget) => budgetLimits(budget, first.takes, keyOf)),
    ...Array.from(applying)
      .filter((l) => l.modelId === null)
      .map((l) => breakpointLimit(l.breakpoints)),
    ...itemCapLimits(wargear, unnamed, keyOf, shared),
  ];
}

/**
 * One swap written once for each model type, as one limit: what each type's option allows,
 * added up, within what they share. `swaps` is one option per type; `named` shows a type.
 */
export function perTypeLimit(
  wargear: StructuredWargear,
  swaps: Swap[],
  keyOf: KeyOf,
  squads: Squad[],
  named: (modelId: string) => string,
  rows: SharedRows = new Map()
): SwapLimit {
  const ways = swaps.map((swap) => ({
    modelId: swap.option.modelId,
    limits: kdcLimits(wargear, swap, keyOf, squads, rows),
  }));
  const shared = sharedLimits(wargear, swaps, keyOf, rows);
  const words = ways.map((way) => describeWays([way], squads));
  return {
    most: (squad) =>
      Math.min(
        ways.reduce((sum, way) => sum + mostOfWay(way, squad), 0),
        ...shared.map((limit) => limit.most(squad))
      ),
    words:
      new Set(words).size === 1
        ? words[0]
        : ways.map((way, at) => `${named(String(way.modelId))}: ${words[at]}`).join('; '),
  };
}
