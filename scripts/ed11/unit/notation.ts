// Brings the sources' ways of writing one thing to one form, so that only real differences are
// left to vote on. Pure.

import { normaliseName } from '../text';

// Cyrillic letters that look like Latin ones, as found in some source names.
const LOOKALIKES: Record<string, string> = {
  '\u0410': 'A',
  '\u0412': 'B',
  '\u0415': 'E',
  '\u041a': 'K',
  '\u041c': 'M',
  '\u041d': 'H',
  '\u041e': 'O',
  '\u0420': 'P',
  '\u0421': 'C',
  '\u0422': 'T',
  '\u0425': 'X',
  '\u0430': 'a',
  '\u0435': 'e',
  '\u043e': 'o',
  '\u0440': 'p',
  '\u0441': 'c',
  '\u0443': 'y',
  '\u0445': 'x',
  '\u0456': 'i',
};

/** A name fit to output: ASCII hyphens, straight spacing and no lookalike letters. */
export function cleanName(name: string): string {
  return name
    .replace(/[\u0400-\u04ff]/g, (letter) => LOOKALIKES[letter] ?? '')
    .replace(/[\u2010-\u2015\u2212]/g, '-')
    .replace(/\[legends\]/i, '')
    .replace(/\s+/g, ' ')
    .trim();
}

export const nameKey = (name: string): string => normaliseName(cleanName(name));

/**
 * A model or statline name without the marks some sources end it with: an " - EPIC HERO" tag
 * and trailing "*", ":" and ".".
 */
export function modelName(name: string): string {
  let out = cleanName(name);
  let before = '';
  while (out !== before) {
    before = out;
    out = out.replace(/[\s*:.]+$/, '').replace(/ - epic hero$/i, '');
  }
  return out;
}

/**
 * `nameKey` with plural endings taken off every word, for names that differ only in number:
 * a final "men" is "man", "wolves" is "wolf", then a final "s" goes (not from "ss"). Other
 * irregular plurals are not joined.
 */
export const looseKey = (name: string): string =>
  nameKey(name)
    .split(' ')
    .map((word) =>
      word
        .replace(/men$/, 'man')
        .replace(/wolves$/, 'wolf')
        .replace(/([^s])s$/, '$1')
    )
    .join(' ');

/** A name without a trailing bracketed remark. */
export const withoutRemark = (name: string): string => name.replace(/\s*\([^()]*\)$/, '');

/** The loose name rows share when they differ only in a trailing remark or "with ...". */
export const commonName = (name: string): string =>
  looseKey(withoutRemark(modelName(name).replace(/ with .*$/i, '')));

export const slugify = (name: string): string => nameKey(name).replace(/ /g, '-');

/**
 * A characteristic as the sources share it: `8"` and `8` are one value, so are `3+` and `3`.
 * null when the source gives nothing readable. `keepPlus` is for movement, where a closing "+"
 * says the unit may move further and is not notation.
 */
export function statValue(raw: unknown, keepPlus = false): string | null {
  if (typeof raw === 'number') return Number.isFinite(raw) ? String(raw) : null;
  if (typeof raw !== 'string') return null;
  const bare = raw.replace(/[\u2010-\u2015\u2212]/g, '-').replace(/["\u201d\u2033*\s]/g, '');
  // Only the closing "+" of a roll ("3+") is notation; the one in "D6+1" is part of the value.
  const text = (keepPlus ? bare : bare.replace(/\+$/, '')).toUpperCase();
  if (text === '') return null;
  return text === 'MELEE' ? 'Melee' : text;
}

/** A roll to hit: "N/A" says, like "-", that none is made. */
export function skillValue(raw: unknown): string | null {
  const value = statValue(raw);
  return value === 'N/A' ? '-' : value;
}

/** A voted value as it is written out: a number where it is one, else the text ("D6+1"). */
export function outputValue(value: string | null): number | string | null {
  if (value === null) return null;
  return /^-?\d+$/.test(value) ? Number(value) : value;
}

/** One ability tag as a subject ("anti-moth", "glow") and what it says of it ("2+", "1"). */
export interface Tag {
  key: string;
  value: string;
}

/** Reads a printed tag: "ANTI-MOTH 2+", "Bright Glow 1", "BRIGHT GLOW 1: non-KITE/LAMP". */
export function parseTag(printed: string): Tag | null {
  const text = printed
    .replace(/[\u2010-\u2015\u2212]/g, '-')
    .replace(/[[\]]/g, '')
    .replace(/\s+/g, ' ')
    .trim()
    .toLowerCase();
  if (!text) return null;
  const colon = text.indexOf(':');
  const head = (colon < 0 ? text : text.slice(0, colon)).trim();
  const condition = colon < 0 ? '' : `: ${text.slice(colon + 1).trim()}`;
  const rated = /^(.*?) ((?:\d*d)?\d+(?:\+\d+)?\+?)$/.exec(head);
  if (!rated) return { key: head, value: condition };
  return { key: rated[1], value: `${rated[2]}${condition}` };
}

// Each word begins with a capital, also after a "/" or "anti-". "non-" stays lower case and the
// word after it takes the capital; any other hyphened word has one ("Twin-linked").
const titleCase = (text: string): string =>
  text.replace(
    /(^|[ /])(anti-)?(non-)?([a-z])/gi,
    (_, lead: string, anti: string | undefined, non: string | undefined, letter: string) =>
      `${lead}${anti ? 'Anti-' : ''}${non ? 'non-' : ''}${letter.toUpperCase()}`
  );

/** The tag as written out, e.g. "Anti-Moth 2+" or "Bright Glow: Kite/Lamp". */
export function formatTag({ key, value }: Tag): string {
  const colon = value.indexOf(':');
  const rating = (colon < 0 ? value : value.slice(0, colon)).toUpperCase();
  const condition = colon < 0 ? '' : value.slice(colon + 1).trim();
  const shown = titleCase(condition);
  return `${titleCase(key)}${rating ? ` ${rating}` : ''}${shown ? `: ${shown}` : ''}`;
}

/** Rules text with markup, punctuation and spacing gone: what is left is the wording. */
export function wordingKey(text: string): string {
  return text
    .replace(/<[^<>]*>/g, ' ')
    .normalize('NFKD')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '');
}
