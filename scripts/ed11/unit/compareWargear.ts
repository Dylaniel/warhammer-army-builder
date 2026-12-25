// Compares structured wargear with the printed sentences of both text sources: a swap, limit or
// starting item on which they differ is listed, with what each says. A text source counts only for
// what was read of it: what it may say in a sentence or limit that was not read, it says nothing
// about, and a note asks for a check by hand. The unit file holds the structured (40kdc) version.

import type { WargearName } from '../aliases';
import { sorted } from '../text';
import { combinations, without } from './combine';
import type { Holding, Join, PrintedRule } from './combine';
import type { Findings } from './findings';
import { NO_ROW } from './findings';
import { kdcLimits, perTypeLimit } from './kdcLimits';
import type { SharedRows, StructuredWargear } from './kdcWargear';
import type { ModelType } from './models';
import { looseKey, nameKey, wordingKey, withoutRemark } from './notation';
import { netRule, readSentence, withoutBold } from './printedRules';
import type { Cap, Rule } from './printedRules';
import { asPrinted, readLoadout } from './printedText';
import type { LoadoutLine } from './printedText';
import { capLimits, describeWays, mostAt } from './swapLimits';
import { candidatesOf, joiner, needsOf, shape, statementOf, typesOf, unprinted } from './swapMatch';
import type { Candidate, StructuredSwap } from './swapMatch';
import type { Squad, Way } from './swapLimits';
import { SOURCES, vote } from './vote';
import type { Source, Statements } from './vote';

/**
 * What a model keeps of its starting items (40kdc `defaults`) when it gives up `replaces`: for no
 * model type, what every type that starts with all of them is left with.
 */
function stays(
  defaults: StructuredWargear['defaults'],
  modelId: string | null,
  replaces: string[],
  keyOf: (itemId: string) => string
): string[] {
  const held = defaults.map((d) => ({
    modelId: d.modelId,
    items: d.items.flatMap((i) => Array.from({ length: i.count }, () => keyOf(i.itemId))),
  }));
  const types = held.filter((h) =>
    modelId === null ? without(h.items, replaces) !== null : h.modelId === modelId
  );
  const [first = [], ...others] = types.map(({ items }) => {
    const rest = [...items];
    for (const given of replaces) {
      const at = rest.indexOf(given);
      if (at >= 0) rest.splice(at, 1);
    }
    return rest;
  });
  return first.filter((key) => others.every((other) => other.includes(key)));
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
      const written = netRule(model, option.replaces.map(keyOf), choice.map(keyOf), free);
      // It also keeps the starting items it does not give up, written in the option or not.
      const keeps = sorted(
        Array.from(
          new Set([
            ...(written.keeps ?? []),
            ...stays(wargear.defaults, option.modelId, written.replaces, keyOf),
          ])
        )
      );
      const rule = { ...written, ...(keeps.length && { keeps }) };
      return { rule, option, choice, takes: rule.gives };
    })
  );
}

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
  /** The slots and item caps of `wargear` that stand under a name several rows share. */
  shared?: SharedRows;
}

interface Read {
  source: PrintedText['source'];
  rules: PrintedRule[];
  /** Whether it says anything about swaps: false when it prints some and none could be read. */
  speaks: boolean;
  /** Its option sentences that were not read. */
  unread: string[];
  /** Its option lines that start with "*", whose limits are not read. */
  footnotes: string[];
}

interface Names {
  keyOf: (itemId: string) => string;
  modelKey: (modelId: string) => string;
  shown: (key: string) => string;
  /** A printed item name key as the data's; records the hand-confirmed names it used. */
  rename: (source: Source) => (key: string) => string;
  /** The same, recording nothing. */
  resolve: (key: string) => string;
  /** Whether a data key is one of the unit's items. */
  own: ReadonlySet<string>;
  /** Every key a printed name of one of the unit's items can have. */
  known: ReadonlySet<string>;
  /** The loose names, remarks left off, a sentence can call an item of a swap by. */
  calledBy: (key: string, spelled: string | undefined) => string[];
  used: Map<WargearName, Set<Source>>;
  join: Join;
  /** `Unit.copies`, for reading the sentences. */
  copies: ReadonlyMap<string, number>;
}

export const SOURCE_NAMES: Record<Source, string> = {
  kdc: '40kdc',
  gdc: 'game-datacards',
  wahapedia: 'Wahapedia',
};

/** `Unit.copies` of the data: by 40kdc's defaults. */
function startingCopies({ items, defaults }: StructuredWargear): Map<string, number> {
  const out = new Map<string, number>();
  for (const { name } of items) {
    if (nameKey(name).endsWith('s')) continue;
    const key = looseKey(name);
    const ids = new Set(items.filter((i) => looseKey(i.name) === key).map((i) => i.id));
    const counts = new Set(
      defaults
        .map((d) => d.items.reduce((sum, i) => sum + (ids.has(i.itemId) ? i.count : 0), 0))
        .filter((n) => n > 0)
    );
    if (counts.size === 1) out.set(key, Array.from(counts)[0]);
  }
  return out;
}

/** A name without the bracketed remarks it ends with. */
const bare = (name: string): string => {
  let out = name;
  for (let next = withoutRemark(out); next !== out; next = withoutRemark(out)) out = next;
  return out;
};

function namesOf({ wargear, models, names = [] }: Comparison): Names {
  const items = new Map(wargear.items.map((i) => [i.id, looseKey(i.name)]));
  const own = new Set(items.values());
  // A name without its remarks stands for an item when it stands for only one.
  const short = new Map<string, Set<string>>();
  for (const { name } of wargear.items) {
    const key = looseKey(bare(name));
    short.set(key, (short.get(key) ?? new Set()).add(looseKey(name)));
  }
  const shortened = new Map(
    Array.from(short)
      .filter(([key, full]) => !own.has(key) && full.size === 1)
      .map(([key, full]) => [key, Array.from(full)[0]])
  );
  // A name for an item the unit does not have is left unused, and so reported.
  const pairs = new Map(
    names.filter((n) => own.has(looseKey(n.name))).map((n) => [looseKey(n.printed), n])
  );
  const shown = new Map<string, string>();
  // A name several model types share, unless one of them or an item has it.
  for (const { common, name } of models) {
    if (common !== undefined) shown.set(common, withoutRemark(name).replace(/ with .*$/i, ''));
  }
  for (const named of [...wargear.items, ...models]) shown.set(looseKey(named.name), named.name);
  const used = new Map<WargearName, Set<Source>>();
  const resolve = (key: string): string => {
    const pair = pairs.get(key);
    if (pair) return looseKey(pair.name);
    return own.has(key) ? key : (shortened.get(key) ?? key);
  };
  return {
    keyOf: (id) => items.get(id) ?? looseKey(id),
    modelKey: (id) => looseKey(models.find((m) => m.id === id)?.name ?? id),
    shown: (key) => shown.get(key) ?? key,
    rename: (source) => (key) => {
      const pair = pairs.get(key);
      if (pair) used.set(pair, (used.get(pair) ?? new Set()).add(source));
      return resolve(key);
    },
    resolve,
    own,
    known: new Set([
      ...Array.from(own),
      ...Array.from(shortened.keys()),
      ...Array.from(pairs.keys()),
    ]),
    calledBy: (key, spelled) => {
      const called = [
        ...wargear.items.filter((i) => looseKey(i.name) === key).map((i) => i.name),
        ...Array.from(pairs.values())
          .filter((pair) => looseKey(pair.name) === key)
          .map((pair) => pair.printed),
        ...(spelled === undefined ? [] : [spelled]),
      ];
      return (called.length ? called : [key]).map((name) => looseKey(bare(name)));
    },
    used,
    join: joiner(models),
    copies: startingCopies(wargear),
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

/** A sentence that was read, whose limit in words was not. */
interface Unlimited {
  path: string;
  wording: string;
  quotes: Quote[];
}

/**
 * Reads each source's sentences. One that was not read, or whose limit was not, is noted for a
 * check by hand, once for each wording: the other source printing the same needs no second check.
 */
function readTexts(
  texts: PrintedText[],
  models: ModelType[],
  names: Names,
  findings: Findings
): Read[] {
  const noted = new Set<string>();
  const unlimited = new Map<string, Unlimited>();
  const reads = texts.map(({ source, sentences }, at) => {
    const footnotes = sentences.filter((line) => withoutBold(line).startsWith('*'));
    const read: Read = { source, rules: [], speaks: true, unread: [], footnotes };
    // Only the first source's sentences are in the unit file, so only they have a path.
    const wording = at ? ` (${SOURCE_NAMES[source]} wording)` : '';
    sentences.forEach((sentence, index) => {
      // A hand-confirmed name counts as used only in a sentence that is read.
      const renamed: string[] = [];
      const rename = (key: string): string => {
        renamed.push(key);
        return names.resolve(key);
      };
      const rules = readSentence(sentence, {
        known: names.known,
        models,
        rename,
        copies: names.copies,
      });
      const path = at ? 'wargear.printed' : `wargear.printed.options[${index}]`;
      if (!rules) {
        read.unread.push(sentence);
        if (!noted.has(wordingKey(sentence))) {
          noted.add(wordingKey(sentence));
          findings.note(
            'printed-option-not-compared',
            path,
            `check by hand against the structured options${wording}: "${sentence}"`
          );
        }
        return;
      }
      renamed.forEach(names.rename(source));
      const own = rules.map((rule) => ({ rule, sentence, index }));
      read.rules.push(...own);
      if (!rules.some((rule) => rule.limitUnread)) return;
      const entry = unlimited.get(wordingKey(sentence)) ?? { path, wording, quotes: [] };
      entry.quotes.push(quoteOf(`"${sentence}"`, own, read));
      unlimited.set(wordingKey(sentence), entry);
    });
    read.rules = onceEach(read.rules);
    read.speaks = read.rules.length > 0 || sentences.length === 0;
    return read;
  });
  for (const { path, wording, quotes } of Array.from(unlimited.values())) {
    // Spellings of one wording are one note, quoting the first.
    const one = quotes.map((quote) => ({ ...quote, text: quotes[0].text }));
    findings.note(
      'printed-limit-not-compared',
      path,
      `check its limit by hand against the structured options${wording}: ${quoted(one)[0]}`
    );
  }
  return reads;
}

/** What one source says of one swap; null when it does not have it. */
interface Said {
  ways: Way[];
  /** Set when a printed part of it restricts it in words that were not read. */
  limitUnread?: boolean;
  /** The printed sentences behind it; none for 40kdc. */
  quote?: Quote;
}

/** Printed text behind a statement, in words for the report, and the footnotes it points to. */
interface Quote {
  text: string;
  footnotes: string[];
}

/** The lengths of the runs of "*" in a line that mark footnotes: a bold pair is none. */
const runs = (line: string): number[] =>
  (withoutBold(line).match(/\*+/g) ?? []).map((run) => run.length);

/** A footnote of a source goes with a sentence of it holding a mark of just its length. */
function quoteOf(text: string, quoted: PrintedRule[], { footnotes }: Read): Quote {
  const marked = new Set(quoted.flatMap((p) => runs(p.sentence)));
  return {
    text,
    footnotes: footnotes.filter(
      (line) => marked.has(runs(line)[0]) && !quoted.some((p) => p.sentence === line)
    ),
  };
}

/** Each distinct printed text once, followed by the footnotes of every source that has it. */
function quoted(quotes: Quote[]): string[] {
  const texts = new Map<string, Set<string>>();
  for (const { text, footnotes } of quotes) {
    const lines = texts.get(text) ?? new Set<string>();
    footnotes.forEach((line) => lines.add(line));
    texts.set(text, lines);
  }
  return Array.from(texts, ([text, lines]) =>
    [text, ...Array.from(lines, (line) => `footnote: "${line}"`)].join('; ')
  );
}

/** The model types a name key stands for; null for no name, or one no type has. */
const idsOf = (model: string | null, models: ModelType[]): string[] | null => {
  const ids = model === null ? [] : typesOf(model, models).map((m) => m.id);
  return ids.length ? ids : null;
};

/** Whether a sentence that was not read names an item the swap takes. */
const mayCover = ({ unread }: Read, { gives, spelled }: Rule, names: Names): boolean => {
  const called = gives.flatMap((key) => names.calledBy(key, spelled?.[key]));
  return unread.some((sentence) => {
    const words = ` ${looseKey(sentence)} `;
    return called.some((name) => words.includes(` ${name} `));
  });
};

/** null when the source does not have the swap; 'silent' when it may, in a sentence not read. */
function printedSays(
  candidate: Candidate,
  read: Read,
  holdings: Holding[],
  models: ModelType[],
  names: Names
): Said | null | 'silent' {
  const way = (model: string | null, parts: PrintedRule[]): Way => ({
    modelId: idsOf(model, models),
    limits: parts.flatMap((p) => capLimits(p.rule.cap)),
  });
  const unreadLimit = (parts: PrintedRule[]): boolean => parts.some((p) => p.rule.limitUnread);
  const direct = candidate.from[read.source];
  if (direct)
    return {
      ways: [way(direct.rule.model, [direct])],
      limitUnread: unreadLimit([direct]),
      quote: quoteOf(`printed: "${direct.sentence}"`, [direct], read),
    };
  const made = combinations(candidate.rule, read.rules, holdings, names.join);
  if (!made.length) return mayCover(read, candidate.rule, names) ? 'silent' : null;
  return {
    ways: made.map((parts) =>
      way(
        // The narrowest of the names the swap and its parts give; `combinations` has them fit.
        parts.reduce((model, p) => names.join(model, p.rule.model) ?? model, candidate.rule.model),
        parts
      )
    ),
    limitUnread: made.some(unreadLimit),
    // Sorted, so that two sources listing the sentences in another order read the same.
    quote: quoteOf(
      `printed as separate swaps: ${sorted(made[0].map((p) => `"${p.sentence}"`)).join(' + ')}`,
      made[0],
      read
    ),
  };
}

/** Who is outvoted, by what each statement means rather than how it is worded. */
const oddOnes = (meanings: Statements): Source[] => vote(meanings).odd;

/** What every swap's comparison reads. */
interface Context {
  input: Comparison;
  structured: StructuredSwap[];
  /** The 40kdc swaps no printed swap is the same as. */
  rest: StructuredSwap[];
  reads: Read[];
  holdings: Holding[];
  names: Names;
  findings: Findings;
}

function compareSwap(candidate: Candidate, context: Context): void {
  const { input, structured, rest, reads, holdings, names, findings } = context;
  const { wargear, models, squads, shared } = input;
  const { keyOf, shown } = names;
  const path = 'wargear.structured';
  const sentences = reads.flatMap((r) => r.rules.map((p) => p.rule));
  const mine = statementOf(candidate, structured, rest, sentences, names.join);
  const kdcSays = (swaps: StructuredSwap[]): Said => {
    const [first] = swaps;
    if (swaps.length === 1) {
      const limits = kdcLimits(wargear, first, keyOf, squads, shared);
      return { ways: [{ modelId: first.option.modelId, limits }] };
    }
    const named = (id: string): string => shown(names.modelKey(id));
    const limits = [perTypeLimit(wargear, swaps, keyOf, squads, named, shared)];
    return { ways: [{ modelId: null, limits }] };
  };
  const said = new Map<Source, Said | null>([['kdc', mine.length ? kdcSays(mine) : null]]);
  // Whether a source says nothing of the swap because a sentence of it not read may cover it.
  let covered = false;
  for (const read of reads) {
    if (!read.speaks) {
      covered ||= mayCover(read, candidate.rule, names);
      continue;
    }
    const says = printedSays(candidate, read, holdings, models, names);
    if (says === 'silent') covered = true;
    else said.set(read.source, says);
  }
  const speaking = SOURCES.filter((s) => said.has(s));
  const present = speaking.filter((s) => said.get(s));
  const { spelled } = candidate.rule;
  const description = describeRule(candidate.rule, (key) => spelled?.[key] ?? shown(key));
  const list = (
    kind: string,
    sources: Source[],
    text: (said: Said) => string,
    meaning: (said: Said) => string,
    detail: string | undefined
  ): void => {
    const values: Statements = {};
    const meanings: Statements = {};
    for (const source of sources) {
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
  const printed = quoted(present.flatMap((s) => said.get(s)!.quote ?? []));
  if (present.length && present.length < speaking.length) {
    list(
      'wargear-option',
      speaking,
      () => description,
      () => 'yes',
      printed.length
        ? printed.join('; ')
        : covered
          ? 'a printed sentence could not be read and may cover this'
          : undefined
    );
  }
  const most = ({ ways }: Said): string =>
    squads.length
      ? JSON.stringify(squads.map((squad) => mostAt(ways, squad)))
      : describeWays(ways, squads);
  // A source whose limit was not read says nothing about it.
  const limited = present.filter((s) => !said.get(s)!.limitUnread);
  if (new Set(limited.map((s) => most(said.get(s)!))).size > 1) {
    const atSizes = ({ ways }: Said): string =>
      squads.map((squad) => `at most ${mostAt(ways, squad)} at ${squad.size} models`).join(', ');
    // Numbers that differ are never shown in the same words for every source.
    const alike = new Set(limited.map((s) => describeWays(said.get(s)!.ways, squads))).size === 1;
    list(
      'wargear-limit',
      speaking.filter((s) => !said.get(s) || limited.includes(s)),
      alike && squads.length ? atSizes : ({ ways }) => describeWays(ways, squads),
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
  const reads = readTexts(texts, models, names, findings);
  const holdings = wargear.defaults.map((d) => ({
    model: modelKey(d.modelId),
    items: d.items.flatMap((i) => Array.from({ length: i.count }, () => keyOf(i.itemId))),
  }));
  const candidates = candidatesOf(reads, structured, names.join);
  const rest = unprinted(structured, candidates, names.join);
  const context = { input, structured, rest, reads, holdings, names, findings };
  for (const candidate of candidates) compareSwap(candidate, context);

  for (const rule of wargear.uniform) {
    // The rule binds only the models that take no substitute choice.
    const words = (substitute: boolean): string =>
      rule.choices
        .filter((c) => c.substitute === substitute)
        .map((c) => c.items.map((i) => shown(keyOf(i.itemId))).join(' + ') || 'nothing')
        .join(' or ');
    const except = words(true);
    const values: Statements = {
      kdc: `all models alike: ${words(false)}${except && `, except those that take ${except}`}`,
    };
    for (const { source } of texts)
      values[source] = 'no such limit read from the printed sentences';
    // That is no statement, so nobody is outvoted.
    findings.differ('wargear-limit', 'wargear.structured', values, {
      odd: [],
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

type Items = LoadoutLine['items'];

/** A line with each item's printed name key, in the order of its items. */
type Keyed = LoadoutLine & { keys: string[] };

/**
 * A source's line for a model: the one naming it, else the one for every model. A string says why
 * the model is not compared.
 */
function lineFor<Line extends LoadoutLine>(
  model: ModelType,
  lines: Line[]
): Line | undefined | string {
  if (model.common !== undefined) return 'several model types share its name';
  const names = ({ model: who }: LoadoutLine): boolean =>
    who !== null && model.keys.includes(looseKey(who));
  // A line for every model names this one too.
  if (lines.some((l) => l.adds && (l.model === null || names(l))))
    return 'a line naming it says "also" or "additionally"';
  const naming = lines.filter(names);
  const found = naming.length ? naming : lines.filter((l) => l.model === null);
  return found.length > 1 ? 'two or more lines name it' : found[0];
}

/** A source's starting equipment lines, and whether some sentence of it gave none that count. */
interface Equipment {
  source: PrintedText['source'];
  lines: Keyed[];
  unread: boolean;
}

function compareDefaults(
  { wargear, texts, models }: Comparison,
  { keyOf, modelKey, shown, rename, resolve, own, known }: Names,
  findings: Findings
): void {
  const notCompared = new Set<string>();
  const note = (detail: string, once = detail): void => {
    if (notCompared.has(once)) return;
    notCompared.add(once);
    findings.note('printed-loadout-not-compared', 'wargear.printed.loadout', detail);
  };
  const isModel = (name: string): boolean =>
    models.some((m) => m.keys.includes(looseKey(name)) || m.common === looseKey(name));
  const isItem = (name: string): boolean => known.has(looseKey(name));
  // An item as 40kdc names it, else as the sentence prints it.
  const written = (name: string, sentence: string): string => {
    const key = resolve(looseKey(name));
    return own.has(key) ? shown(key) : asPrinted(name, sentence).replace(/\*/g, '').trim();
  };
  const read = texts.flatMap(({ source, loadout }): Equipment[] => {
    const sentences = loadout.map((sentence) => ({
      sentence,
      lines: readLoadout(sentence, isModel, isItem),
    }));
    const lines = sentences.flatMap(({ sentence, lines }) =>
      (lines ?? []).map((line) => ({
        ...line,
        items: line.items.map((i) => ({ ...i, name: written(i.name, sentence) })),
        // As printed, for the hand-confirmed names it uses.
        keys: line.items.map((i) => looseKey(i.name)),
      }))
    );
    const nameless = sentences.filter(
      (s) => !s.lines || s.lines.some((l) => l.model !== null && !isModel(l.model))
    );
    if (!lines.length) {
      note(`no readable starting equipment sentence in ${SOURCE_NAMES[source]}`);
      return [];
    }
    for (const { sentence } of nameless) {
      const where = `not read in ${SOURCE_NAMES[source]}`;
      note(`${where}: "${sentence}"`, `${where} ${wordingKey(sentence)}`);
    }
    return [{ source, lines, unread: nameless.length > 0 }];
  });
  if (!read.length) return;
  const listed = (items: Items | undefined): string =>
    items
      ?.map((i) => `${i.count} ${i.name}`)
      .sort()
      .join(', ') ?? NO_ROW;
  // Compared by loose name.
  const loose = (items: Items | undefined, keys: string[]): string =>
    items ? JSON.stringify(items.map((i, at) => `${i.count} ${keys[at]}`).sort()) : NO_ROW;
  for (const model of models) {
    const mine = wargear.defaults
      .find((d) => d.modelId === model.id)
      ?.items.map((i) => ({ name: shown(keyOf(i.itemId)), count: i.count }));
    const values: Statements = { kdc: listed(mine) };
    const keys = (mine ?? []).map((i) => looseKey(i.name));
    const meanings: Statements = { kdc: loose(mine, keys) };
    const name = shown(modelKey(model.id));
    for (const { source, lines, unread } of read) {
      const line = lineFor(model, lines);
      if (typeof line === 'string') {
        note(`${name}, as ${SOURCE_NAMES[source]} has it: not compared, as ${line}`);
        continue;
      }
      // With a sentence that was not read, no line may only mean that it was that one.
      if (!line && unread) continue;
      values[source] = listed(line?.items);
      meanings[source] = loose(line?.items, (line?.keys ?? []).map(rename(source)));
    }
    if (new Set(Object.values(meanings)).size > 1) {
      findings.differ('wargear-default', 'wargear.structured.defaults', values, {
        odd: oddOnes(meanings),
        result: values.kdc,
        detail: name,
      });
    }
  }
}
