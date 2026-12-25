// Reads the printed wargear sentences of the forms FORMAT.md lists ("Sentences read") into rules
// that can be compared with the structured ones. A sentence of any other wording, or one with a
// part that could be read wrongly, is not read: a wrong reading is worse than none. A read
// sentence that restricts its swaps in other words (a "*", a remark) says so on the rules. Pure.

import type { ModelType } from './models';
import { looseKey, modelName, nameKey } from './notation';
import { asPrinted, readable } from './printedText';

/** How often a swap may be made: freely, a number of times, or so many per so many models. */
export type Cap =
  | { kind: 'free' }
  | { kind: 'count'; n: number }
  | { kind: 'ratio'; n: number; per: number };

export interface Rule {
  /** Loose name key of the model type; null when the sentence names none. */
  model: string | null;
  /** Loose name keys of the items given up and taken, repeats counted, sorted. */
  replaces: string[];
  gives: string[];
  /** The printed limit; 40kdc's limits are worked out apart (`kdcLimits.ts`). */
  cap: Cap;
  /** Items a printed condition says the model must have, and keeps; omitted when none. */
  needs?: string[];
  /** Items given up and taken back, which cancel out; omitted when none. */
  keeps?: string[];
  /** Set when a mark or remark outside the forms restricts the swap: `cap` is not all of it. */
  limitUnread?: true;
  /** Items taken that are none of the unit's, by key, as printed; omitted when none. */
  spelled?: Record<string, string>;
}

/** Takes out of both lists what is in each, so "X for X and Y" reads as "add Y". */
export function netRule(model: string | null, replaces: string[], gives: string[], cap: Cap): Rule {
  const kept = [...gives];
  const keeps: string[] = [];
  const given = replaces.filter((item) => {
    const at = kept.indexOf(item);
    if (at < 0) return true;
    kept.splice(at, 1);
    keeps.push(item);
    return false;
  });
  return {
    model,
    replaces: given.sort(),
    gives: kept.sort(),
    cap,
    ...(keeps.length && { keeps: keeps.sort() }),
  };
}

/** What a sentence is read against. */
export interface Unit {
  /** Loose name keys of the unit's items, and of printed names confirmed as one of them. */
  known: ReadonlySet<string>;
  models: ModelType[];
  /** Turns a printed item name key into the data's, where the two are known to differ. */
  rename?: (key: string) => string;
  /**
   * The unit's items whose own name does not end in "s", by key: the copies of one a model starts
   * with, where every model type that starts with it has as many.
   */
  copies?: ReadonlyMap<string, number>;
}

const BULLET = /[\u25ab\u25e6\u25a0\u2022]/;

// A pair of "**" around words, which is bold: the opening one stands at the start or after a space
// or "(", before a letter, a digit or "("; the closing one after no space, and before no letter or
// digit. Built from text: "\p" needs the "u" flag, which the TypeScript target refuses in a literal.
const BOLD = new RegExp(
  String.raw`(?<![^\s(])\*\*(?=[\p{L}\p{N}(])([^*]*[^\s*])\*\*(?![\p{L}\p{N}])`,
  'gu'
);

/** A printed line with its bold pairs gone: any "*" left marks a footnote. */
export const withoutBold = (line: string): string => line.replace(BOLD, '$1');

// Words of a sentence: neither an item's name nor a remark that is left unread holds one.
const SENTENCE_WORDS = /\b(?:of the following|or|can|cannot|replaced|equipped|up to)\b/i;

// What else an item's name does not hold: the punctuation of a sentence, a remark or a footnote
// going on after a full stop or a "*", a second count (a list mark left out).
const NOT_AN_ITEM = /[:;()[\]]|[.*]\s*[^\s.*]|\s\d+\s/;

// An item led by a word for a number would be read as one of another name.
const COUNT_WORD = /^(?:a|an|one|two|three|four|additional)(?:\s|$)/i;

/** Splits at ", ", " and " and ", and ", leaving whole a name of the unit's that holds one. */
function nameParts(text: string, known: ReadonlySet<string>): string[] {
  // Names at even places, what stood between them at odd ones.
  const parts = text.split(/(, and | and |, )/i);
  const out: string[] = [];
  for (let at = 0; at < parts.length; at += 2) {
    const joinedTo = (last: number): string => parts.slice(at, last + 1).join('');
    let end = parts.length - 1;
    while (end > at && !known.has(looseKey(joinedTo(end).replace(/^\d+ /, '')))) end -= 2;
    out.push(joinedTo(end));
    at = end;
  }
  return out;
}

interface Item {
  key: string;
  /** The name as the sentence has it, its marks included. */
  name: string;
  /** Set when the sentence writes no number before it. */
  unnumbered?: true;
}

/** "1 A and 2 B" as items, repeats counted; null when a part is not an item's name. */
function itemList(phrase: string, known: ReadonlySet<string>): Item[] | null {
  const out: Item[] = [];
  for (const part of nameParts(phrase.replace(/[\s.;*]+$/, ''), known)) {
    const counted = /^(\d+) (?:additional )?(.+)$/i.exec(part.trim());
    const name = (counted ? counted[2] : part).trim();
    const key = looseKey(name);
    if (!key) return null;
    const refused = [SENTENCE_WORDS, NOT_AN_ITEM, COUNT_WORD, BULLET];
    if (!known.has(key) && refused.some((form) => form.test(name))) return null;
    for (let n = counted ? Number(counted[1]) : 1; n > 0; n -= 1)
      out.push({ key, name, ...(!counted && { unnumbered: true as const }) });
  }
  return out;
}

/** Whether a remark names one of the unit's items. */
const namesItem = (remark: string, known: ReadonlySet<string>): boolean => {
  const words = ` ${looseKey(remark)} `;
  return Array.from(known).some((item) => words.includes(` ${item} `));
};

const marks = (text: string): number => text.split('*').length - 1;

// A bracketed remark that ends a choice, and the marks and stops after it.
const END_REMARK = /\s*\(([^()]*)\)([\s.;*]*)$/;

/** The name of the item a choice ends with, without its count. */
function lastName(choice: string, known: ReadonlySet<string>): string {
  const parts = nameParts(choice.replace(/[\s.;*]+$/, ''), known);
  return parts[parts.length - 1].trim().replace(/^\d+ (?:additional )?/i, '');
}

/** The names words hold, by key; a longer name hides one within it. */
function namesIn(words: string, names: string[]): string[] {
  let rest = ` ${looseKey(words)} `;
  return [...names]
    .sort((a, b) => b.length - a.length)
    .filter((name) => {
      const found = rest.includes(` ${name} `);
      while (rest.includes(` ${name} `)) rest = rest.replace(` ${name} `, ' | ');
      return found;
    });
}

/**
 * A choice without the remarks it ends with, which restrict it; null when one holds words of a
 * sentence or names an item other than the one it follows, and so may say something that is not
 * read. A bracket that ends the name of one of the unit's items is part of the name.
 */
function cutRemarks(
  choice: string,
  { known, rename = (key: string) => key }: Unit
): { text: string; remarked: boolean } | null {
  let text = choice;
  const remarks: string[] = [];
  let match = END_REMARK.exec(text);
  while (match && !known.has(looseKey(lastName(text, known)))) {
    const [, remark, after] = match;
    if (SENTENCE_WORDS.test(remark)) return null;
    remarks.push(remark);
    text = text.slice(0, match.index) + after;
    match = END_REMARK.exec(text);
  }
  const followed = looseKey(lastName(text, known));
  const names = [...Array.from(known), followed];
  const other = remarks.some((remark) =>
    namesIn(remark, names).some((name) => rename(name) !== rename(followed))
  );
  return other ? null : { text, remarked: remarks.length > 0 };
}

interface Choice {
  items: Item[];
  /** The "*" within the choice: any restricts it, and those outside every choice restrict all. */
  marks: number;
  /** Set when a remark after the choice restricts it. */
  remarked: boolean;
}

interface Choices {
  choices: Choice[];
  /** Set when a remark before the list restricts every choice. */
  limited: boolean;
}

// "and" or "or" as a word of its own at the start of a choice.
const LED_BY_JOINER = /^(?:and|or)(?![^\s/])/i;

/** The choices after "with": one list, or one for each choice of "one of the following". */
function choiceList(taken: string, unit: Unit): Choices | null {
  const { known } = unit;
  const text = taken.replace(/^[\s*]+/, '');
  const several = /^(?:one|1) of the following\b[\s*]*(\([^()]*\))?[\s*]*[:;]?[\s*]*/i.exec(text);
  let parts: string[];
  // Whether the choices are split at ", ", where "and" or "or" may still lead one.
  let atCommas = false;
  if (several) {
    if (several[1] && namesItem(several[1], known)) return null;
    const rest = text.slice(several[0].length);
    if (BULLET.test(rest)) {
      const [before, ...choices] = rest.split(BULLET);
      if (before.trim()) return null;
      parts = choices;
    } else {
      parts = rest.split(/, (?![^()]*\))/);
      atCommas = true;
    }
  } else {
    // A ":" followed by a single bulleted choice is that choice.
    parts = [text.replace(new RegExp(`^:\\s*${BULLET.source}`), '')];
  }
  const choices = parts.map((part) => {
    const cut = cutRemarks(part.trim(), unit);
    const items = cut && itemList(cut.text, known);
    // Such a word joins the choice to the list, unless it begins the name of one of the unit's.
    const joiner =
      atCommas && cut && LED_BY_JOINER.test(cut.text) && !known.has(items?.[0].key ?? '');
    return items && !joiner ? { items, marks: marks(part), remarked: cut.remarked } : null;
  });
  return choices.every((choice): choice is Choice => choice !== null)
    ? { choices, limited: several?.[1] !== undefined }
    : null;
}

/**
 * The model type words name, as a name key: the type of that loose name, else the name rows
 * share, else the only type whose name ends with those words. null when they name none.
 */
export function modelNamed(words: string, models: ModelType[]): string | null {
  const key = looseKey(modelName(words));
  const only = (found: ModelType[]): string | null => {
    const names = new Set(found.map((m) => looseKey(m.name)));
    return names.size === 1 ? Array.from(names)[0] : null;
  };
  const exact = models.filter((m) => looseKey(m.name) === key || m.keys.includes(key));
  if (exact.length) return only(exact);
  if (models.some((m) => m.common === key)) return key;
  return only(
    models.filter((m) => [looseKey(m.name), ...m.keys].some((k) => k.endsWith(` ${key}`)))
  );
}

interface Subject {
  model: string | null;
  cap: Cap;
}

const FREE: Cap = { kind: 'free' };

const WORDS = ['one', 'two', 'three', 'four'];

const COUNT = `(\\d+|${WORDS.join('|')})`;

const count = (text: string): number =>
  /^\d/.test(text) ? Number(text) : WORDS.indexOf(text.toLowerCase()) + 1;

/**
 * The part of a sentence that says who may, and how often; null when it is not of a form.
 * `each`: whether "each" follows "can".
 */
function subject(text: string, models: ModelType[], each: boolean): Subject | null {
  const unmarked = text.replace(/\*+/g, '');
  const lead = /^For every (\d+) models in (?:this|the) unit, (.+)$/i.exec(unmarked);
  const per = lead ? Number(lead[1]) : null;
  const who = lead ? lead[2] : unmarked;
  const capOf = (n: number): Cap =>
    per === null ? { kind: 'count', n } : { kind: 'ratio', n, per };
  // With no number, "for every M models" allows one.
  const once = per === null ? FREE : capOf(1);
  const named = (words: string, cap: Cap): Subject | null => {
    const rest = words
      .replace(/^(?:other|additional)(?: |$)/i, '')
      .replace(/(?:^| )in this unit$/i, '')
      .replace(/(?:^| )models?$/i, '');
    if (!rest) return { model: null, cap };
    const model = modelNamed(rest, models);
    return model === null ? null : { model, cap };
  };
  if (/^This model$/i.test(who)) return { model: null, cap: once };
  // "For every M models" says how many, so it does not go with "each" or "any".
  if (/^(?:Each|Any number) of this model$/i.test(who))
    return per === null ? { model: null, cap: FREE } : null;
  let match = new RegExp(`^${COUNT} of this model$`, 'i').exec(who);
  // "2 of this model's A can be replaced with 2 B" is one swap of a pair, which is not read.
  if (match)
    return count(match[1]) === 1 || each ? { model: null, cap: capOf(count(match[1])) } : null;
  match = /^The (.+)$/i.exec(who);
  if (match) return named(match[1], once);
  match = /^(?:Each|Any number of|All of the|All) (.+)$/i.exec(who);
  // "For every M models" says how many, so it does not go with "each", "any" or "all".
  if (match) return per === null ? named(match[1], FREE) : null;
  match = new RegExp(`^(?:Up to )?${COUNT} (.+)$`, 'i').exec(who);
  return match ? named(match[2], capOf(count(match[1]))) : null;
}

/** The sentence a rule is read from. */
interface Read {
  unit: Unit;
  /** The sentence without the remarks of the forms; every "*" left in it restricts a swap. */
  text: string;
  /** A name of `text` in the source's own characters, without marks. */
  printed: (name: string) => string;
}

/**
 * Each of the choices as a swap of what `who` gives up. `allCopies`: a plural with no number, of
 * an item with a singular name, gives up every copy the model starts with.
 */
function swaps(
  who: Subject | null,
  given: string,
  taken: string,
  read: Read,
  allCopies = false
): Rule[] | null {
  const { known, rename = (key: string) => key, copies } = read.unit;
  const replaced = given ? itemList(given, known) : [];
  const list = choiceList(taken, read.unit);
  if (!who || !replaced || !list) return null;
  const replaces = replaced.flatMap(({ key, name, unnumbered }) => {
    const as = rename(key);
    const plural = allCopies && unnumbered && nameKey(name).endsWith('s');
    return Array<string>((plural && copies?.get(as)) || 1).fill(as);
  });
  // What is given up must be the unit's: a sentence about some other item is not understood.
  if (!replaces.every((key) => known.has(key))) return null;
  const inChoices = list.choices.reduce((sum, choice) => sum + choice.marks, 0);
  const everywhere = list.limited || marks(read.text) > inChoices;
  return list.choices.map(({ items, marks: own, remarked }) => {
    const spelled: Record<string, string> = {};
    const gives = items.map(({ key, name }) => {
      const as = rename(key);
      if (!known.has(as)) spelled[as] ??= read.printed(name);
      return as;
    });
    return {
      ...netRule(who.model, replaces, gives, who.cap),
      ...((everywhere || own > 0 || remarked) && { limitUnread: true as const }),
      ...(Object.keys(spelled).length && { spelled }),
    };
  });
}

/** An addition that needs the model to have `needed`, which a remark may say it keeps. */
function conditionalAdd(
  who: Subject | null,
  needed: string,
  taken: string,
  locked: string | undefined,
  read: Read
): Rule[] | null {
  const { known, rename = (key: string) => key } = read.unit;
  const items = (text: string): string[] | null => {
    const list = itemList(text.replace(/(^|, | and )(?:a|an) /gi, '$1'), known);
    return list && list.map((item) => rename(item.key)).sort();
  };
  const needs = items(needed);
  // A remark that locks some other item says more than is read here.
  const kept = locked === undefined ? needs : items(locked);
  if (!needs?.every((key) => known.has(key)) || JSON.stringify(kept) !== JSON.stringify(needs))
    return null;
  return swaps(who, '', taken, read)?.map((rule) => ({ ...rule, needs })) ?? null;
}

/** "<who>'s Y", or "<who>' Y" after a plural: the longest <who> that is one. */
function possessive(text: string, models: ModelType[], each: boolean): [Subject, string] | null {
  const marks = Array.from(text.matchAll(/(?:'s|(?<=s)') /gi));
  for (const mark of marks.reverse()) {
    const who = subject(text.slice(0, mark.index), models, each);
    if (who) return [who, text.slice(mark.index! + mark[0].length)];
  }
  return null;
}

/** "Y with Z": Y ends at the first " with " that leaves only the unit's items before it. */
function givenAndTaken(text: string, known: ReadonlySet<string>): [string, string] | null {
  const splits = Array.from(text.matchAll(/ with(?=[\s:*])/gi), (mark): [string, string] => [
    text.slice(0, mark.index),
    text.slice(mark.index! + mark[0].length).trim(),
  ]);
  const fits = splits.find(([given]) =>
    itemList(given, known)?.every((item) => known.has(item.key))
  );
  return fits ?? splits[0] ?? null;
}

const IF_EQUIPPED =
  /^If this model is equipped with (.+?), it can be equipped with(?=[\s:*])\s*(.+)$/i;

const WHO_EQUIPPED =
  /^(.+?) (?:that is )?equipped with (.+?) can (?:each )?be equipped with(?=[\s:*])\s*(.+)$/i;

// The remark of the forms that add to a model with an item: in brackets, as a sentence of its
// own, or as a footnote led by "*". Only marks and full stops may follow it.
const LOCKED =
  /(?: ?\((?:that|this) model's (.+?) cannot be replaced\.?\)|(?:\.|(\*+))\s*(?:that|this) model's (.+?) cannot be replaced)([\s.*]*)$/i;

/** A sentence without the remark, and what the remark says is kept. */
function unlocked(text: string): { text: string; locked?: string; asIfForm: boolean } {
  const match = LOCKED.exec(text);
  if (!match) return { text, asIfForm: true };
  const [whole, inBrackets, mark, afterStop, tail] = match;
  const rest = text.slice(0, match.index) + tail;
  return {
    // A footnote's own mark, wherever it stands, points to the remark and restricts nothing.
    text: mark ? rest.replace(/\*+/g, (run) => (run === mark ? '' : run)) : rest,
    locked: inBrackets ?? afterStop,
    // The "If" form has its remark in brackets only, and about "this model".
    asIfForm: inBrackets !== undefined && /\(this model/i.test(whole),
  };
}

export function readSentence(sentence: string, unit: Unit): Rule[] | null {
  const source = sentence.replace(/<[^<>]*>/g, '').trim();
  const text = withoutBold(readable(source).replace(/[\u2018\u2019]/g, "'")).replace(/\.$/, '');
  const { models, known } = unit;
  const printed = (name: string): string => asPrinted(name, source).replace(/\*/g, '').trim();
  const read = (from: string): Read => ({ unit, text: from, printed });
  const each = /\bcan( each)?\b/i.exec(text)?.[1] !== undefined;
  const whoIs = (words: string): Subject | null => subject(words, models, each);
  const cut = unlocked(text);
  let match = IF_EQUIPPED.exec(cut.text);
  if (match) {
    const who: Subject = { model: null, cap: FREE };
    return cut.asIfForm
      ? conditionalAdd(who, match[1], match[2], cut.locked, read(cut.text))
      : null;
  }
  match = WHO_EQUIPPED.exec(cut.text);
  if (match) {
    const who = whoIs(match[1]);
    return conditionalAdd(who, match[2], match[3], cut.locked, read(cut.text));
  }
  const whole = read(text);
  match = /^(.+?) can (?:each )?be replaced with(?=[\s:*])\s*(.+)$/i.exec(text);
  if (match) {
    const split = possessive(match[1], models, each);
    // Only "This model's Y", without "each".
    const allCopies = !each && /^This model's /i.test(match[1].replace(/\*+/g, ''));
    return split && swaps(split[0], split[1], match[2], whole, allCopies);
  }
  match = /^(.+?) can (?:each )?have (?:their|its) (.+?) replaced with(?=[\s:*])\s*(.+)$/i.exec(
    text
  );
  if (match) return swaps(whoIs(match[1]), match[2], match[3], whole);
  match = /^(.+?) can (?:each )?replace (?:their|its) (.+)$/i.exec(text);
  if (match) {
    const split = givenAndTaken(match[2], known);
    return split && swaps(whoIs(match[1]), split[0], split[1], whole);
  }
  match = /^(.+?) can (?:each )?be equipped with(?=[\s:*])\s*(.+)$/i.exec(text);
  return match && swaps(whoIs(match[1]), '', match[2], whole);
}
