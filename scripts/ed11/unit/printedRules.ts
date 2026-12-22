// Reads the printed wargear sentences of the forms FORMAT.md lists ("Sentences read") into rules
// that can be compared with the structured ones. A sentence of any other wording, or one with a
// part that could be read wrongly, is not read: a wrong reading is worse than none. Pure.

import type { ModelType } from './models';
import { looseKey, modelName } from './notation';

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
}

const BULLET = /[\u25ab\u25e6\u25a0\u2022]/;

// What an item's name does not hold: words of a sentence, the punctuation of one, a remark or a
// footnote going on after a full stop or a "*", a second count (a list mark left out).
const NOT_AN_ITEM =
  /\b(?:of the following|or|can|cannot|replaced|equipped|up to)\b|[:;()[\]]|[.*]\s*[^\s.*]|\s\d+\s/i;

// An item led by a word for a number would be read as one of another name.
const COUNT_WORD = /^(?:a|an|one|two|three|four|additional)(?:\s|$)/i;

/** Splits at ", " and " and ", leaving whole a name of the unit's that holds either. */
function nameParts(text: string, known: ReadonlySet<string>): string[] {
  // Names at even places, what stood between them at odd ones.
  const parts = text.split(/(, | and )/);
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

/** "1 A and 2 B" as item keys, repeats counted; null when a part is not an item's name. */
function itemList(phrase: string, known: ReadonlySet<string>): string[] | null {
  const out: string[] = [];
  for (const part of nameParts(phrase.replace(/[\s.;*]+$/, ''), known)) {
    const counted = /^(\d+) (?:additional )?(.+)$/i.exec(part.trim());
    const name = (counted ? counted[2] : part).trim();
    const key = looseKey(name);
    if (!key) return null;
    if (!known.has(key) && (NOT_AN_ITEM.test(name) || COUNT_WORD.test(name) || BULLET.test(name)))
      return null;
    for (let n = counted ? Number(counted[1]) : 1; n > 0; n -= 1) out.push(key);
  }
  return out;
}

/** Whether a remark names one of the unit's items. */
const namesItem = (remark: string, known: ReadonlySet<string>): boolean => {
  const words = ` ${looseKey(remark)} `;
  return Array.from(known).some((item) => words.includes(` ${item} `));
};

/** The choices after "with": one list, or one for each choice of "one of the following". */
function choiceList(text: string, known: ReadonlySet<string>): string[][] | null {
  const several = /^(?:one|1) of the following\b[\s*]*(\([^()]*\))?[\s*]*[:;]?[\s*]*/i.exec(text);
  let parts: string[];
  if (several) {
    if (several[1] && namesItem(several[1], known)) return null;
    const rest = text.slice(several[0].length);
    if (BULLET.test(rest)) {
      const [before, ...choices] = rest.split(BULLET);
      if (before.trim()) return null;
      parts = choices;
    } else parts = rest.split(', ');
  } else {
    // A ":" followed by a single bulleted choice is that choice.
    parts = [text.replace(new RegExp(`^:\\s*${BULLET.source}`), '')];
  }
  const lists = parts.map((part) => itemList(part.trim(), known));
  return lists.every((list): list is string[] => list !== null) ? lists : null;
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
  const lead = /^For every (\d+) models in (?:this|the) unit, (.+)$/i.exec(text);
  const per = lead ? Number(lead[1]) : null;
  const who = lead ? lead[2] : text;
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

/** Each of the choices as a swap of what `who` gives up. */
function swaps(who: Subject | null, given: string, taken: string, unit: Unit): Rule[] | null {
  const { known, rename = (key: string) => key } = unit;
  const replaced = given ? itemList(given, known) : [];
  const choices = choiceList(taken, known);
  if (!who || !replaced || !choices) return null;
  return choices.map((gives) =>
    netRule(who.model, replaced.map(rename), gives.map(rename), who.cap)
  );
}

/** An addition that needs the model to have `needed`, which a remark may say it keeps. */
function conditionalAdd(
  who: Subject | null,
  needed: string,
  taken: string,
  locked: string | undefined,
  unit: Unit
): Rule[] | null {
  const { known, rename = (key: string) => key } = unit;
  const items = (text: string): string[] | null => {
    const list = itemList(text.replace(/(^|, | and )(?:a|an) /gi, '$1'), known);
    return list && list.map(rename).sort();
  };
  const needs = items(needed);
  // A remark that locks some other item says more than is read here.
  const kept = locked === undefined ? needs : items(locked);
  if (!needs || JSON.stringify(kept) !== JSON.stringify(needs)) return null;
  return swaps(who, '', taken, unit)?.map((rule) => ({ ...rule, needs })) ?? null;
}

/** "<who>'s Y", or "<who>' Y" after a plural: the longest <who> that is one. */
function possessive(text: string, models: ModelType[], each: boolean): [Subject, string] | null {
  const marks = Array.from(text.matchAll(/(?:'s|(?<=s)') /g));
  for (const mark of marks.reverse()) {
    const who = subject(text.slice(0, mark.index), models, each);
    if (who) return [who, text.slice(mark.index! + mark[0].length)];
  }
  return null;
}

/** "Y with Z": Y ends at the first " with " that leaves only the unit's items before it. */
function givenAndTaken(text: string, known: ReadonlySet<string>): [string, string] | null {
  const splits = Array.from(text.matchAll(/ with(?=[\s:])/g), (mark): [string, string] => [
    text.slice(0, mark.index),
    text.slice(mark.index! + mark[0].length).trim(),
  ]);
  const fits = splits.find(([given]) => itemList(given, known)?.every((item) => known.has(item)));
  return fits ?? splits[0] ?? null;
}

const IF_EQUIPPED =
  /^If this model is equipped with (.+?), it can be equipped with(?=[\s:])\s*(.+?)(?: \(this model's (.+?) cannot be replaced\.?\))?$/i;

const WHO_EQUIPPED =
  /^(.+?) (?:that is )?equipped with (.+?) can (?:each )?be equipped with(?=[\s:])\s*(.+?)(?:(?: ?\((?:that|this) model's (.+?) cannot be replaced\.?\)|[.*][\s*]*(?:that|this) model's (.+?) cannot be replaced)[\s.*]*)?$/i;

export function readSentence(sentence: string, unit: Unit): Rule[] | null {
  const text = sentence
    .replace(/[\u2010-\u2015\u2212]/g, '-')
    .replace(/[\u2018\u2019]/g, "'")
    .replace(/\*\*|<[^<>]*>/g, '')
    .replace(/\s+/g, ' ')
    .trim()
    .replace(/\.$/, '');
  const { models, known } = unit;
  const each = /\bcan( each)?\b/i.exec(text)?.[1] !== undefined;
  const whoIs = (words: string): Subject | null => subject(words, models, each);
  let match = IF_EQUIPPED.exec(text);
  if (match) return conditionalAdd({ model: null, cap: FREE }, match[1], match[2], match[3], unit);
  match = WHO_EQUIPPED.exec(text);
  if (match) {
    const who = whoIs(match[1]);
    return conditionalAdd(who, match[2], match[3], match[4] ?? match[5], unit);
  }
  match = /^(.+?) can (?:each )?be replaced with(?=[\s:])\s*(.+)$/i.exec(text);
  if (match) {
    const split = possessive(match[1], models, each);
    return split && swaps(split[0], split[1], match[2], unit);
  }
  match = /^(.+?) can (?:each )?have (?:their|its) (.+?) replaced with(?=[\s:])\s*(.+)$/i.exec(
    text
  );
  if (match) return swaps(whoIs(match[1]), match[2], match[3], unit);
  match = /^(.+?) can (?:each )?replace (?:their|its) (.+)$/i.exec(text);
  if (match) {
    const split = givenAndTaken(match[2], known);
    return split && swaps(whoIs(match[1]), split[0], split[1], unit);
  }
  match = /^(.+?) can (?:each )?be equipped with(?=[\s:])\s*(.+)$/i.exec(text);
  return match && swaps(whoIs(match[1]), '', match[2], unit);
}
