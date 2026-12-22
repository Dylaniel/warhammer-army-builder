// Compares structured wargear with the printed sentences of both text sources: a swap, limit or
// starting item on which they differ is listed, with what each says. The unit file holds the
// structured (40kdc) version.

import type { WargearName } from '../aliases';
import { sorted } from '../text';
import { combinations } from './combine';
import type { Holding, PrintedRule } from './combine';
import type { Findings } from './findings';
import { NO_ROW } from './findings';
import type { Limit, StructuredWargear } from './kdcWargear';
import type { ModelType } from './models';
import { looseKey, wordingKey } from './notation';
import { netRule, readSentence } from './printedRules';
import type { Cap, Rule } from './printedRules';
import { readLoadout } from './printedText';
import { SOURCES, vote } from './vote';
import type { Source, Statements } from './vote';

type Budget = StructuredWargear['budgets'][number];

/** A composition limit: a ratio when its steps are in proportion, else the steps themselves. */
function breakpointCap(breakpoints: Limit['breakpoints']): Cap {
  const steps = [...breakpoints].sort((a, b) => a.models - b.models);
  const [first] = steps;
  if (steps.length === 1 && first.models === 0) return { kind: 'count', n: first.choices };
  const proportional =
    first.models > 0 &&
    steps.every(
      (s) => s.models % first.models === 0 && s.choices * first.models === first.choices * s.models
    );
  return proportional
    ? { kind: 'ratio', per: first.models, n: first.choices }
    : { kind: 'steps', steps };
}

const gcd = (a: number, b: number): number => (b ? gcd(b, a % b) : a);

/**
 * A unit budget as a limit on the uses of a choice that takes `copies` of its items. The budget
 * counts items, not uses: `floor(size * count / perModels)` of them, or `count` when `perModels`
 * is 0 (40kdc's `unit.schema.json`).
 */
function budgetCap({ count, perModels }: Budget, copies: number): Cap {
  if (!perModels) return { kind: 'count', n: Math.floor(count / copies) };
  const divisor = gcd(count, perModels * copies);
  const n = count / divisor;
  const per = (perModels * copies) / divisor;
  return { kind: n === 1 ? 'ratio' : 'share', n, per };
}

/**
 * The structured options as rules. The option's own constraint, every unit budget and every
 * composition limit on what a choice gives apply together. A `uniform` rule on it lifts only the
 * option's own constraint.
 */
export function structuredRules(
  wargear: StructuredWargear,
  keyOf: (itemId: string) => string,
  modelKey: (modelId: string) => string
): Rule[] {
  return wargear.options.flatMap((option) =>
    option.choices.map((choice) => {
      const { per_n_models: per, max_count: most } = option.constraint;
      let own: Cap = { kind: 'free' };
      if (typeof per === 'number')
        own = { kind: 'ratio', per, n: typeof most === 'number' ? most : 1 };
      else if (typeof most === 'number') own = { kind: 'count', n: most };
      const model = option.modelId === null ? null : modelKey(option.modelId);
      const rule = netRule(model, option.replaces.map(keyOf), choice.map(keyOf), own);
      // Budgets and limits name items, so they are looked up by what the choice adds.
      if (
        wargear.uniform.some((u) =>
          u.choices.some((c) => c.items.some((i) => rule.gives.includes(keyOf(i.itemId))))
        )
      ) {
        rule.cap = { kind: 'free' };
      }
      const budgets = wargear.budgets.flatMap((budget) => {
        const named = new Set(budget.itemIds.map(keyOf));
        const copies = rule.gives.filter((key) => named.has(key)).length;
        return copies ? [budgetCap(budget, copies)] : [];
      });
      const limits = wargear.limits
        .filter((l) =>
          l.choices.some((items) => items.every((i) => rule.gives.includes(keyOf(i.itemId))))
        )
        .filter((l) => l.breakpoints.length)
        .map((l) => breakpointCap(l.breakpoints));
      if (budgets.length || limits.length) rule.also = [...budgets, ...limits];
      return rule;
    })
  );
}

const shape = (rule: Rule): string => JSON.stringify([rule.replaces, rule.gives]);

const needsOf = (rule: Rule): string => JSON.stringify(rule.needs ?? []);

const sameModel = (a: Rule, b: Rule): boolean =>
  a.model === null || b.model === null || a.model === b.model;

/** Whether `have` allows what the printed `want` allows: it may hold more items back. */
const covers = (have: Rule, want: Rule): boolean =>
  shape(have) === shape(want) &&
  sameModel(have, want) &&
  (want.needs ?? []).every((n) => have.needs?.includes(n) || have.keeps?.includes(n));

/** A rule in words; `shown` turns a name key back into the name. */
export const describeRule = (rule: Rule, shown: (key: string) => string): string => {
  const list = (keys: string[]): string => keys.map(shown).join(' + ');
  const swap = rule.replaces.length
    ? `replace ${list(rule.replaces)} with ${list(rule.gives)}`
    : `add ${list(rule.gives)}`;
  const only = rule.needs && !rule.replaces.length ? ` (only with ${list(rule.needs)})` : '';
  return rule.model ? `${shown(rule.model)}: ${swap}${only}` : `${swap}${only}`;
};

const describeCap = (cap: Cap): string => {
  if (cap.kind === 'free') return 'no limit';
  if (cap.kind === 'count') return `at most ${cap.n}`;
  if (cap.kind === 'ratio') return `${cap.n} for every ${cap.per} models`;
  if (cap.kind === 'share') return `${cap.n} per ${cap.per} models, pro rata`;
  return cap.steps.map((s) => `at most ${s.choices} from ${s.models} models`).join(', ');
};

/** The most times a rule may be used in a unit of `size` models. */
export function capAt(cap: Cap, size: number): number {
  if (cap.kind === 'free') return size;
  if (cap.kind === 'count') return Math.min(cap.n, size);
  if (cap.kind === 'share') return Math.min(Math.floor((size * cap.n) / cap.per), size);
  if (cap.kind === 'steps') {
    const reached = cap.steps.filter((s) => s.models <= size);
    return Math.min(reached.length ? reached[reached.length - 1].choices : 0, size);
  }
  return Math.min(Math.floor(size / cap.per) * cap.n, size);
}

/** One way of making a swap: the limits of its parts, all of which apply. */
type Way = Cap[];

const mostAt = (ways: Way[], size: number): number =>
  Math.max(...ways.map((way) => Math.min(...way.map((cap) => capAt(cap, size)))));

/** The limit of the most generous way, in words. */
function describeWays(ways: Way[], sizes: number[]): string {
  const total = (way: Way): number => sizes.reduce((sum, size) => sum + mostAt([way], size), 0);
  const best = ways.reduce((a, b) => (total(b) > total(a) ? b : a));
  const limits = best.filter((cap) => cap.kind !== 'free');
  if (!limits.length) return describeCap({ kind: 'free' });
  const tightest = sizes.length
    ? limits.find((cap) => sizes.every((size) => capAt(cap, size) === mostAt([limits], size)))
    : undefined;
  return Array.from(new Set((tightest ? [tightest] : limits).map(describeCap))).join(' and ');
}

/** What one text source prints. */
export interface PrintedText {
  source: Exclude<Source, 'kdc'>;
  sentences: string[];
  loadout: string[];
}

export interface Comparison {
  wargear: StructuredWargear;
  /** The first is the source whose sentences the unit file holds. */
  texts: PrintedText[];
  models: ModelType[];
  /** Total models of each printed squad size. */
  sizes: number[];
  /** This unit's hand-confirmed names. */
  names?: WargearName[];
}

interface Read {
  source: PrintedText['source'];
  rules: PrintedRule[];
  /** Whether it says anything about swaps: false when it prints some and none could be read. */
  speaks: boolean;
  unread: number;
}

/** One swap, and the sentence of each text source that states it outright. */
interface Candidate {
  rule: Rule;
  from: Partial<Record<Source, PrintedRule>>;
}

interface Names {
  keyOf: (itemId: string) => string;
  modelKey: (modelId: string) => string;
  shown: (key: string) => string;
  /** A printed item name key as the data's; records the hand-confirmed names it used. */
  rename: (source: Source) => (key: string) => string;
  known: ReadonlySet<string>;
  used: Map<WargearName, Set<Source>>;
}

export const SOURCE_NAMES: Record<Source, string> = {
  kdc: '40kdc',
  gdc: 'game-datacards',
  wahapedia: 'Wahapedia',
};

function namesOf({ wargear, models, names = [] }: Comparison): Names {
  const items = new Map(wargear.items.map((i) => [i.id, looseKey(i.name)]));
  const own = new Set(items.values());
  // A name for an item the unit does not have is left unused, and so reported.
  const pairs = new Map(
    names.filter((n) => own.has(looseKey(n.name))).map((n) => [looseKey(n.printed), n])
  );
  const shown = new Map<string, string>();
  for (const named of [...wargear.items, ...models]) shown.set(looseKey(named.name), named.name);
  const used = new Map<WargearName, Set<Source>>();
  return {
    keyOf: (id) => items.get(id) ?? looseKey(id),
    modelKey: (id) => looseKey(models.find((m) => m.id === id)?.name ?? id),
    shown: (key) => shown.get(key) ?? key,
    rename: (source) => (key) => {
      const pair = pairs.get(key);
      if (!pair) return key;
      used.set(pair, (used.get(pair) ?? new Set()).add(source));
      return looseKey(pair.name);
    },
    known: new Set(Array.from(own).concat(Array.from(pairs.keys()))),
    used,
  };
}

/** Reads each source's sentences; one that could not be read is noted for a check by hand. */
function readTexts(texts: PrintedText[], names: Names, findings: Findings): Read[] {
  const noted = new Set<string>();
  return texts.map(({ source, sentences }, at) => {
    const read: Read = { source, rules: [], speaks: true, unread: 0 };
    sentences.forEach((sentence, index) => {
      const rules = readSentence(sentence, names.known, names.rename(source));
      if (rules) read.rules.push(...rules.map((rule) => ({ rule, sentence, index })));
      else {
        read.unread += 1;
        // The other source printing the same words needs no second check.
        if (!noted.has(wordingKey(sentence))) {
          noted.add(wordingKey(sentence));
          // Only the first source's sentences are in the unit file, so only they have a path.
          const wording = at ? ` (${SOURCE_NAMES[source]} wording)` : '';
          findings.note(
            'printed-option-not-compared',
            at ? 'wargear.printed' : `wargear.printed.options[${index}]`,
            `check by hand against the structured options${wording}: "${sentence}"`
          );
        }
      }
    });
    read.speaks = read.rules.length > 0 || sentences.length === 0;
    return read;
  });
}

function candidatesOf(reads: Read[], structured: Rule[]): Candidate[] {
  const out: Candidate[] = [];
  for (const { source, rules } of reads) {
    for (const printed of rules) {
      const { rule } = printed;
      const match = out.find(
        (c) =>
          !c.from[source] &&
          shape(c.rule) === shape(rule) &&
          needsOf(c.rule) === needsOf(rule) &&
          sameModel(c.rule, rule)
      );
      if (match) match.from[source] = printed;
      else out.push({ rule, from: { [source]: printed } });
    }
  }
  const printedCount = out.length;
  for (const rule of structured) {
    const listed = out.some((c, i) =>
      i < printedCount
        ? covers(rule, c.rule)
        : shape(c.rule) === shape(rule) &&
          needsOf(c.rule) === needsOf(rule) &&
          c.rule.model === rule.model
    );
    if (!listed) out.push({ rule, from: {} });
  }
  return out;
}

/** What one source says of one swap; null when it does not have it. */
interface Said {
  ways: Way[];
  /** The printed sentences behind it, in words for the report. */
  printed: string;
}

function printedSays(candidate: Candidate, read: Read, holdings: Holding[]): Said | null {
  const direct = candidate.from[read.source];
  if (direct) return { ways: [[direct.rule.cap]], printed: `printed: "${direct.sentence}"` };
  const made = combinations(candidate.rule, read.rules, holdings);
  if (!made.length) return null;
  return {
    ways: made.map((parts) => parts.map((p) => p.rule.cap)),
    // Sorted, so that two sources listing the sentences in another order read the same.
    printed: `printed as separate swaps: ${sorted(made[0].map((p) => `"${p.sentence}"`)).join(' + ')}`,
  };
}

/** Who is outvoted, by what each statement means rather than how it is worded. */
const oddOnes = (meanings: Statements): Source[] => vote(meanings).odd;

function compareSwap(
  candidate: Candidate,
  structured: Rule[],
  reads: Read[],
  holdings: Holding[],
  sizes: number[],
  shown: (key: string) => string,
  findings: Findings
): void {
  const path = 'wargear.structured';
  const mine = structured.find((s) => covers(s, candidate.rule));
  const said = new Map<Source, Said | null>([
    ['kdc', mine ? { ways: [[mine.cap, ...(mine.also ?? [])]], printed: '' } : null],
  ]);
  for (const read of reads) {
    if (read.speaks) said.set(read.source, printedSays(candidate, read, holdings));
  }
  const speaking = SOURCES.filter((s) => said.has(s));
  const present = speaking.filter((s) => said.get(s));
  const description = describeRule(candidate.rule, shown);
  const list = (
    kind: string,
    text: (said: Said) => string,
    meaning: (said: Said) => string,
    detail: string | undefined
  ): void => {
    const values: Statements = {};
    const meanings: Statements = {};
    for (const source of speaking) {
      const one = said.get(source);
      values[source] = one ? text(one) : NO_ROW;
      meanings[source] = one ? meaning(one) : NO_ROW;
    }
    findings.differ(kind, path, values, {
      odd: oddOnes(meanings),
      result: values.kdc,
      ...(detail !== undefined && { detail }),
    });
  };
  const printed = Array.from(
    new Set(present.flatMap((s) => (s === 'kdc' ? [] : [said.get(s)!.printed])))
  );
  if (present.length && present.length < speaking.length) {
    const unread = reads.some((r) => r.unread > 0);
    list(
      'wargear-option',
      () => description,
      () => 'yes',
      printed.length
        ? printed.join('; ')
        : unread
          ? 'a printed sentence could not be read and may cover this'
          : undefined
    );
  }
  const most = ({ ways }: Said): string =>
    sizes.length
      ? JSON.stringify(sizes.map((size) => mostAt(ways, size)))
      : describeWays(ways, sizes);
  if (new Set(present.map((s) => most(said.get(s)!))).size > 1) {
    list(
      'wargear-limit',
      ({ ways }) => describeWays(ways, sizes),
      most,
      [description, ...printed].join('; ')
    );
  }
}

export function compareWargear(input: Comparison, findings: Findings): void {
  const { wargear, texts, models } = input;
  const names = namesOf(input);
  const { keyOf, modelKey, shown } = names;
  const structured = structuredRules(wargear, keyOf, modelKey);
  const reads = readTexts(texts, names, findings);
  const holdings = wargear.defaults.map((d) => ({
    model: modelKey(d.modelId),
    items: d.items.flatMap((i) => Array.from({ length: i.count }, () => keyOf(i.itemId))),
  }));
  for (const candidate of candidatesOf(reads, structured))
    compareSwap(candidate, structured, reads, holdings, input.sizes, shown, findings);

  for (const rule of wargear.uniform) {
    const items = rule.choices.map((c) => c.items.map((i) => shown(keyOf(i.itemId))).join(' + '));
    const values: Statements = { kdc: `all models alike: ${items.join(' or ')}` };
    for (const { source } of texts)
      values[source] = 'no such limit read from the printed sentences';
    findings.differ('wargear-limit', 'wargear.structured', values, {
      odd: oddOnes(values),
      result: values.kdc,
    });
  }
  compareDefaults(input, names, findings);
  for (const [pair, sources] of Array.from(names.used)) {
    findings.namesUsed.add(pair);
    const where = sorted(Array.from(sources, (s) => SOURCE_NAMES[s])).join(' and ');
    findings.note(
      'wargear-name',
      'wargear.printed',
      `"${pair.printed}" in ${where} is taken as "${pair.name}": ${pair.reason}`
    );
  }
}

function compareDefaults(
  { wargear, texts, models }: Comparison,
  { keyOf, modelKey, shown, rename }: Names,
  findings: Findings
): void {
  const read = texts.flatMap(({ source, loadout }) => {
    const lines = loadout.map(readLoadout).filter((l) => l !== null);
    if (lines.length) return [{ source, lines }];
    findings.note(
      'printed-loadout-not-compared',
      'wargear.printed.loadout',
      `no readable starting equipment sentence in ${SOURCE_NAMES[source]}`
    );
    return [];
  });
  if (!read.length) return;
  type Items = { name: string; count: number }[];
  const listed = (items: Items | undefined): string =>
    items
      ?.map((i) => `${i.count} ${i.name}`)
      .sort()
      .join(', ') ?? NO_ROW;
  // Compared by loose name, shown by each source's own.
  const loose = (items: Items | undefined, name: (key: string) => string): string =>
    JSON.stringify((items ?? []).map((i) => `${i.count} ${name(looseKey(i.name))}`).sort());
  for (const model of models) {
    const mine = wargear.defaults
      .find((d) => d.modelId === model.id)
      ?.items.map((i) => ({ name: shown(keyOf(i.itemId)), count: i.count }));
    const values: Statements = { kdc: listed(mine) };
    const meanings: Statements = { kdc: loose(mine, (key) => key) };
    for (const { source, lines } of read) {
      const line =
        lines.find((l) => l.model !== null && model.keys.includes(looseKey(l.model))) ??
        lines.find((l) => l.model === null);
      values[source] = listed(line?.items);
      meanings[source] = loose(line?.items, rename(source));
    }
    if (new Set(Object.values(meanings)).size > 1) {
      findings.differ('wargear-default', 'wargear.structured.defaults', values, {
        odd: oddOnes(meanings),
        result: values.kdc,
        detail: shown(modelKey(model.id)),
      });
    }
  }
}
