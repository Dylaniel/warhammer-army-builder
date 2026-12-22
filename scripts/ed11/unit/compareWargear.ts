// Compares structured wargear with the printed sentences of both text sources: a swap, limit or
// starting item on which they differ is listed, with what each says. The unit file holds the
// structured (40kdc) version.

import type { WargearName } from '../aliases';
import { sorted } from '../text';
import { combinations } from './combine';
import type { Holding, PrintedRule } from './combine';
import type { Findings } from './findings';
import { NO_ROW } from './findings';
import { kdcLimits } from './kdcLimits';
import type { Swap } from './kdcLimits';
import type { StructuredWargear } from './kdcWargear';
import type { ModelType } from './models';
import { looseKey, wordingKey } from './notation';
import { netRule, readSentence } from './printedRules';
import type { Cap, Rule } from './printedRules';
import { readLoadout } from './printedText';
import { capLimits, describeWays, mostAt } from './swapLimits';
import type { Squad, Way } from './swapLimits';
import { SOURCES, vote } from './vote';
import type { Source, Statements } from './vote';

/** One choice of one 40kdc option: the swap as a rule, and what its limits are read from. */
export interface StructuredSwap extends Swap {
  rule: Rule;
}

export function structuredSwaps(
  wargear: StructuredWargear,
  keyOf: (itemId: string) => string,
  modelKey: (modelId: string) => string
): StructuredSwap[] {
  return wargear.options.flatMap((option) =>
    option.choices.map((choice) => {
      const model = option.modelId === null ? null : modelKey(option.modelId);
      // The rule's own cap is for printed sentences; `kdcLimits` says what limits this one.
      const free: Cap = { kind: 'free' };
      const rule = netRule(model, option.replaces.map(keyOf), choice.map(keyOf), free);
      return { rule, option, choice, takes: rule.gives };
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
  /** The printed squads whose size is known. */
  squads: Squad[];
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

/**
 * Some cards print one swap twice, in another spelling: the first sentence of a source that says
 * it stands for both.
 */
const onceEach = (rules: PrintedRule[]): PrintedRule[] =>
  rules.filter(
    ({ rule, index }, at) =>
      !rules
        .slice(0, at)
        .some(
          (first) =>
            first.index !== index &&
            first.rule.model === rule.model &&
            shape(first.rule) === shape(rule) &&
            needsOf(first.rule) === needsOf(rule)
        )
  );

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
    read.rules = onceEach(read.rules);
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

/** The model type a name key stands for; null for no name, or one no type has. */
const typeOf = (model: string | null, models: ModelType[]): string | null =>
  models.find((m) => model !== null && m.keys.includes(model))?.id ?? null;

function printedSays(
  candidate: Candidate,
  read: Read,
  holdings: Holding[],
  models: ModelType[]
): Said | null {
  const way = (model: string | null, parts: PrintedRule[]): Way => ({
    modelId: typeOf(model, models),
    limits: parts.flatMap((p) => capLimits(p.rule.cap)),
  });
  const direct = candidate.from[read.source];
  if (direct)
    return { ways: [way(direct.rule.model, [direct])], printed: `printed: "${direct.sentence}"` };
  const made = combinations(candidate.rule, read.rules, holdings);
  if (!made.length) return null;
  return {
    ways: made.map((parts) =>
      way(
        candidate.rule.model ?? parts.find((p) => p.rule.model !== null)?.rule.model ?? null,
        parts
      )
    ),
    // Sorted, so that two sources listing the sentences in another order read the same.
    printed: `printed as separate swaps: ${sorted(made[0].map((p) => `"${p.sentence}"`)).join(' + ')}`,
  };
}

/** Who is outvoted, by what each statement means rather than how it is worded. */
const oddOnes = (meanings: Statements): Source[] => vote(meanings).odd;

/** What every swap's comparison reads. */
interface Context {
  input: Comparison;
  structured: StructuredSwap[];
  reads: Read[];
  holdings: Holding[];
  names: Names;
  findings: Findings;
}

function compareSwap(candidate: Candidate, context: Context): void {
  const { input, structured, reads, holdings, names, findings } = context;
  const { wargear, models, squads } = input;
  const { keyOf, shown } = names;
  const path = 'wargear.structured';
  const mine = structured.find((s) => covers(s.rule, candidate.rule));
  const kdcSays = (swap: StructuredSwap): Said => ({
    ways: [{ modelId: swap.option.modelId, limits: kdcLimits(wargear, swap, keyOf, squads) }],
    printed: '',
  });
  const said = new Map<Source, Said | null>([['kdc', mine ? kdcSays(mine) : null]]);
  for (const read of reads) {
    if (read.speaks) said.set(read.source, printedSays(candidate, read, holdings, models));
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
    squads.length
      ? JSON.stringify(squads.map((squad) => mostAt(ways, squad)))
      : describeWays(ways, squads);
  if (new Set(present.map((s) => most(said.get(s)!))).size > 1) {
    list(
      'wargear-limit',
      ({ ways }) => describeWays(ways, squads),
      most,
      [description, ...printed].join('; ')
    );
  }
}

export function compareWargear(input: Comparison, findings: Findings): void {
  const { wargear, texts, models } = input;
  const names = namesOf(input);
  const { keyOf, modelKey, shown } = names;
  const structured = structuredSwaps(wargear, keyOf, modelKey);
  const reads = readTexts(texts, names, findings);
  const holdings = wargear.defaults.map((d) => ({
    model: modelKey(d.modelId),
    items: d.items.flatMap((i) => Array.from({ length: i.count }, () => keyOf(i.itemId))),
  }));
  const context = { input, structured, reads, holdings, names, findings };
  const rules = structured.map((s) => s.rule);
  for (const candidate of candidatesOf(reads, rules)) compareSwap(candidate, context);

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
      const named = (fits: (key: string) => boolean) =>
        lines.find((l) => l.model !== null && fits(looseKey(l.model)));
      // The model's own name before the one it shares with other rows.
      const line =
        named((key) => model.keys.includes(key)) ??
        named((key) => key === model.common) ??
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
