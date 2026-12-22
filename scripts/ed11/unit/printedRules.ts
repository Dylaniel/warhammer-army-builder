// Reads the printed wargear sentences that follow the usual wordings into rules that can be
// compared with the structured ones. A sentence of any other form is not guessed at.

import { looseKey } from './notation';

/** How often a swap may be made: freely, a number of times, or so many per so many models. */
export type Cap =
  | { kind: 'free' }
  | { kind: 'count'; n: number }
  | { kind: 'ratio'; n: number; per: number }
  /** `floor(size * n / per)`, so it grows between the multiples of `per`. */
  | { kind: 'share'; n: number; per: number }
  /** The `choices` of the largest `models` the unit reaches, and 0 below them all. */
  | { kind: 'steps'; steps: { models: number; choices: number }[] };

export interface Rule {
  /** Loose name key of the model type; null when the sentence names none. */
  model: string | null;
  /** Loose name keys of the items given up and taken, repeats counted, sorted. */
  replaces: string[];
  gives: string[];
  cap: Cap;
  /** Further limits that apply together with `cap`; only structured rules have them. */
  also?: Cap[];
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

/** "1 A and 2 B" or "A and B" as item keys; a known item's own "and" is not split. */
export function itemList(phrase: string, known: ReadonlySet<string>): string[] {
  const text = phrase.replace(/[.\s]+$/, '').trim();
  if (known.has(looseKey(text))) return [looseKey(text)];
  return text
    .split(/, | and (?=\d)| and (?!\d)(?=[A-Z])/)
    .flatMap((part) => {
      const counted = /^(\d+) (.+)$/.exec(part.trim());
      const count = counted ? Number(counted[1]) : 1;
      return Array.from({ length: count }, () => looseKey(counted ? counted[2] : part));
    })
    .filter(Boolean);
}

/** The choices after "with" or "equipped with". */
function choiceList(text: string, known: ReadonlySet<string>): string[][] {
  const several = /^one of the following\s*:?\s*/i.exec(text);
  if (!several) return [itemList(text, known)];
  const rest = text.slice(several[0].length);
  const parts = rest.includes('\u25ab') ? rest.split('\u25ab') : rest.split(', ');
  return parts
    .map((p) => p.trim())
    .filter(Boolean)
    .map((p) => itemList(p, known));
}

interface Subject {
  model: string | null;
  cap: Cap;
}

const FREE: Cap = { kind: 'free' };

/** The part of a sentence that says who may, and how often. */
function subject(text: string): Subject | null {
  let match = /^All (?:of the )?(?:(.+?) )?models in this unit$/i.exec(text);
  if (match) return { model: match[1] ?? null, cap: FREE };
  match = /^Any number of (?:(.+?) )?models$/i.exec(text);
  if (match) return { model: match[1] ?? null, cap: FREE };
  match = /^For every (\d+) models in this unit, (?:up to )?(\d+) (?:(.+?) )?models?$/i.exec(text);
  if (match)
    return {
      model: match[3] ?? null,
      cap: { kind: 'ratio', per: Number(match[1]), n: Number(match[2]) },
    };
  match = /^(?:Up to )?(\d+) (?:(.+?) )?models?$/i.exec(text);
  if (match) return { model: match[2] ?? null, cap: { kind: 'count', n: Number(match[1]) } };
  if (/^This model$/i.test(text)) return { model: null, cap: FREE };
  match = /^The (.+?)$/i.exec(text);
  return match ? { model: match[1], cap: FREE } : null;
}

/** "If this model is equipped with X, it can be equipped with Y": Y is added, X is kept. */
function conditionalAdd(text: string, known: ReadonlySet<string>) {
  const match =
    /^If this model is equipped with (.+?), it can be equipped with ([^()]+?)(?: \(this model's ([^()]+?) cannot be replaced\))?\.?$/i.exec(
      text
    );
  if (!match) return null;
  const needs = itemList(match[1], known).sort();
  // A remark that locks some other item says more than is read here.
  const locked = match[3] === undefined ? needs : itemList(match[3], known).sort();
  return JSON.stringify(locked) === JSON.stringify(needs) ? { needs, taken: match[2] } : null;
}

/** `rename` turns a printed item name key into the data's, where the two are known to differ. */
export function readSentence(
  sentence: string,
  known: ReadonlySet<string>,
  rename: (key: string) => string = (key) => key
): Rule[] | null {
  const text = sentence
    .replace(/[\u2010-\u2015]/g, '-')
    .replace(/[\u2018\u2019]/g, "'")
    .replace(/\*\*|<[^<>]*>/g, '')
    .replace(/\s+/g, ' ')
    .trim();
  const rules = (who: Subject, replaced: string, taken: string): Rule[] => {
    const model = who.model === null ? null : looseKey(who.model);
    const given = replaced ? itemList(replaced, known).map(rename) : [];
    return choiceList(taken, known).map((gives) =>
      netRule(model, given, gives.map(rename), who.cap)
    );
  };
  const conditional = conditionalAdd(text, known);
  if (conditional) {
    const needs = conditional.needs.map(rename).sort();
    return rules({ model: null, cap: FREE }, '', conditional.taken).map((rule) => ({
      ...rule,
      needs,
    }));
  }
  // "<who>'s X [and Y] can [each] be replaced with ..."
  let match = /^(This model|The .+?)'s (.+?) can be replaced with (.+)$/i.exec(text);
  if (match) return rules(subject(match[1])!, match[2], match[3]);
  match = /^(.+?) can (?:each )?have (?:their|its) (.+?) replaced with (.+)$/i.exec(text);
  if (match) {
    const who = subject(match[1]);
    return who && rules(who, match[2], match[3]);
  }
  match = /^(.+?) can (?:each )?be equipped with (.+)$/i.exec(text);
  if (match) {
    const who = subject(match[1]);
    return who && rules(who, '', match[2]);
  }
  return null;
}
