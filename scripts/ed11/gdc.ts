// game-datacards reader: one datasheet card per unit. Pure: takes the parsed faction files.
//
// Text fields come either as a string or as { en, de, fr, ... }. Only English is kept; every
// other field of a card is kept as the source has it, rules text included.

import { asObject, asRecords, isObject, recordList, requireString, stringList } from './json';
import type { JsonObject } from './json';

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

const optionalText = (value: unknown): string | null =>
  typeof value === 'string' && value ? value : null;

/** Files with no `datasheets` list (shared rules, FAQs) give no units. */
export function readGdc(files: GdcFile[]): GdcUnit[] {
  const units: GdcUnit[] = [];
  for (const { file, data } of files) {
    const where = `game-datacards/11th/gdc/${file}.json`;
    const top = asObject(data, where);
    if (top.datasheets === undefined) continue;
    for (const sheet of asRecords(top.datasheets, where)) {
      const card = asObject(english(sheet), where);
      const additional = isObject(card.additionalCost) ? card.additionalCost : null;
      units.push({
        file,
        id: requireString(card, 'id', where),
        name: requireString(card, 'name', where),
        factionId: requireString(card, 'faction_id', where),
        factions: stringList(card.factions),
        points: recordList(card.points).map((row) => ({
          cost: Number(row.cost),
          models: String(row.models),
          keyword: optionalText(row.keyword),
          faction: optionalText(row.faction),
          detachment: optionalText(row.detachment),
        })),
        additionalCost: additional
          ? { cost: Number(additional.cost), afterSelections: Number(additional.afterSelections) }
          : null,
        card,
      });
    }
  }
  return units;
}
