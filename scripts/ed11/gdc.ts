// game-datacards reader: one datasheet card per unit. Pure: takes the parsed faction files.
//
// Text fields come either as a string or as { en, de, fr, ... }. Only English is kept; every
// other field of a card is kept as the source has it, rules text included.

import {
  asObject,
  asRecords,
  checkKeys,
  isObject,
  recordList,
  requireString,
  stringList,
  toNumber,
} from './json';
import type { Discard, JsonObject } from './json';
import { checkCard } from './gdcShape';
import type { Problem } from './types';

export interface GdcPoints {
  cost: number;
  models: string;
  keyword: string | null;
  faction: string | null;
  detachment: string | null;
}

export interface GdcUnit {
  /** File name without `.json`. */
  file: string;
  id: string;
  name: string;
  factionId: string;
  factions: string[];
  points: GdcPoints[];
  additionalCost: { cost: number; afterSelections: number } | null;
  /** The whole datasheet, English only. */
  card: JsonObject;
}

export interface GdcFile {
  file: string;
  data: unknown;
}

const LANGUAGE = /^[a-z]{2}$/;

/** Replaces every translation object with its English text, at any depth. */
export function english(value: unknown): unknown {
  if (Array.isArray(value)) return value.map(english);
  if (!isObject(value)) return value;
  if ('en' in value && Object.keys(value).every((key) => LANGUAGE.test(key)))
    return english(value.en);
  const out: JsonObject = {};
  for (const [key, item] of Object.entries(value)) out[key] = english(item);
  return out;
}

/** Text, or null for an empty or absent field. Anything else is reported. */
function optionalText(value: unknown, what: string, discard: Discard): string | null {
  if (typeof value === 'string') return value || null;
  if (value !== undefined && value !== null) discard(`${what} is not text and was left out`);
  return null;
}

export interface GdcData {
  units: GdcUnit[];
  problems: Problem[];
}

/** Files with no `datasheets` list (shared rules, FAQs) give no units. */
export function readGdc(files: GdcFile[]): GdcData {
  const units: GdcUnit[] = [];
  const problems: Problem[] = [];
  for (const { file, data } of files) {
    const where = `game-datacards/11th/gdc/${file}.json`;
    const top = asObject(data, where);
    if (top.datasheets === undefined) continue;
    const seen = new Set<string>();
    for (const sheet of asRecords(top.datasheets, where)) {
      const card = asObject(english(sheet), where);
      const additional = isObject(card.additionalCost) ? card.additionalCost : null;
      const id = requireString(card, 'id', where);
      const name = requireString(card, 'name', where);
      const discard: Discard = (message) => {
        problems.push({ source: 'gdc', where, message: `${id} ${name}: ${message}` });
      };
      if (seen.has(id)) discard('the id appears twice in this file');
      seen.add(id);
      const number = (value: unknown, what: string): number => {
        const result = toNumber(value);
        if (!Number.isFinite(result)) discard(`${what} is missing or not a number`);
        return result;
      };
      if (card.additionalCost !== undefined && !additional)
        discard('additionalCost is not an object and was left out');
      if (additional) checkKeys(additional, ['cost', 'afterSelections'], 'additionalCost', discard);
      checkCard(card, discard);
      units.push({
        file,
        id,
        name,
        factionId: requireString(card, 'faction_id', where),
        factions: stringList(card.factions, 'factions', discard),
        points: recordList(card.points, 'points', discard).map((row, index) => {
          const what = `points row ${index + 1}`;
          const keys = ['cost', 'models', 'keyword', 'faction', 'detachment'];
          checkKeys(row, keys, what, discard);
          number(row.models, `${what} model count`);
          return {
            cost: number(row.cost, `${what} cost`),
            models: String(row.models),
            keyword: optionalText(row.keyword, `${what} keyword`, discard),
            faction: optionalText(row.faction, `${what} faction`, discard),
            detachment: optionalText(row.detachment, `${what} detachment`, discard),
          };
        }),
        additionalCost: additional
          ? {
              cost: number(additional.cost, 'additional cost'),
              afterSelections: number(additional.afterSelections, 'additional cost selections'),
            }
          : null,
        card,
      });
    }
  }
  return { units, problems };
}
