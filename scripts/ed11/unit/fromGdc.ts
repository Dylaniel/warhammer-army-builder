// A game-datacards card as a Sheet. Pure.

import type { GdcUnit } from '../gdc';
import { isObject, recordList, stringList } from '../json';
import type { Discard, JsonObject } from '../json';
import { cleanName, parseTag, statValue } from './notation';
import { plainLines, readComposition } from './printedText';
import type { Sheet, SheetAbility, SheetStatline, SheetWeapon } from './sheet';

const text = (value: unknown): string => (typeof value === 'string' ? value : '');

/** "Name 6\"" or "Name D3" is the ability "Name" with that rating. */
export function splitRating(name: string): { name: string; value?: string } {
  const match = /^(.*?) (\d+["+]?|D\d(?:\+\d+)?"?)$/.exec(name);
  return match ? { name: match[1], value: match[2] } : { name };
}

/** The card gives one invulnerable save for the whole datasheet. */
function invulnerable(value: unknown): SheetStatline['invulnerable'] {
  if (!isObject(value)) return null;
  const save = statValue(value.value);
  const condition = text(value.info)
    .replace(/^\*+|\*+$/g, '')
    .trim();
  return save === null || save === '-' ? null : { value: save, condition };
}

function statlines(card: JsonObject, abilities: JsonObject, discard: Discard): SheetStatline[] {
  const save = invulnerable(abilities.invul);
  return recordList(card.stats, 'stats', discard).map((row) => {
    const stats: SheetStatline['stats'] = {};
    const columns = [
      ['movement', 'm'],
      ['toughness', 't'],
      ['save', 'sv'],
      ['wounds', 'w'],
      ['leadership', 'ld'],
      ['objectiveControl', 'oc'],
    ] as const;
    for (const [key, column] of columns) {
      const value = statValue(row[column]);
      if (value !== null) stats[key] = value;
    }
    return { name: cleanName(text(row.name)), stats, invulnerable: save };
  });
}

function weapons(card: JsonObject, discard: Discard): SheetWeapon[] {
  const out: SheetWeapon[] = [];
  for (const [field, kind] of [
    ['rangedWeapons', 'ranged'],
    ['meleeWeapons', 'melee'],
  ] as const) {
    for (const weapon of recordList(card[field], field, discard)) {
      for (const row of recordList(weapon.profiles, `${field} profiles`, discard)) {
        const values: SheetWeapon['values'] = {};
        const columns = [
          ['range', 'range'],
          ['attacks', 'attacks'],
          ['skill', 'skill'],
          ['strength', 'strength'],
          ['armourPenetration', 'ap'],
          ['damage', 'damage'],
        ] as const;
        for (const [key, column] of columns) {
          const value = statValue(row[column]);
          if (value !== null) values[key] = value;
        }
        const tags = stringList(row.keywords, 'weapon keywords', discard);
        out.push({
          name: cleanName(text(row.name)),
          kind,
          values,
          tags: tags.map(parseTag).filter((tag) => tag !== null),
        });
      }
    }
  }
  return out;
}

const GROUPS = ['faction', 'core', 'other', 'wargear', 'special', 'primarch', 'damaged', 'invul'];

function abilities(card: JsonObject, groups: JsonObject, discard: Discard): SheetAbility[] {
  const out: SheetAbility[] = [];
  const add = (type: string, rows: unknown): void => {
    for (const row of recordList(rows, type, discard)) {
      const rated = type === 'core' ? splitRating(text(row.name)) : { name: text(row.name) };
      const wargear = type === 'wargear' ? { wargear: cleanName(rated.name) } : {};
      out.push({
        type,
        ...rated,
        name: cleanName(rated.name),
        text: text(row.description) || null,
        ...wargear,
      });
    }
  };
  for (const key of Object.keys(groups)) {
    if (!GROUPS.includes(key)) discard(`abilities has a group that is not read: ${key}`);
  }
  add('faction', groups.faction);
  add('core', groups.core);
  add('datasheet', groups.other);
  add('wargear', groups.wargear);
  add('special', groups.special);
  for (const primarch of recordList(groups.primarch, 'primarch', discard)) {
    add('primarch', primarch.abilities);
  }
  if (isObject(groups.damaged) && text(groups.damaged.description)) {
    out.push({
      type: 'damaged',
      name: `Damaged: ${cleanName(text(groups.damaged.range))}`,
      text: text(groups.damaged.description),
    });
  }
  if (text(card.transport)) {
    if (!out.some((a) => a.name.toLowerCase() === 'transport'))
      out.push({ type: 'special', name: 'Transport', text: text(card.transport) });
  }
  return out;
}

export function gdcSheet(unit: GdcUnit, discard: Discard): Sheet {
  const { card } = unit;
  const groups = isObject(card.abilities) ? card.abilities : {};
  const composition = plainLines(card.composition);
  const equipped = [...composition, ...plainLines(card.loadout)].filter((line) =>
    /equipped\s+with:/.test(line)
  );
  return {
    source: 'gdc',
    name: cleanName(unit.name),
    statlines: statlines(card, groups, discard),
    weapons: weapons(card, discard),
    models: readComposition(composition).models,
    keywords: stringList(card.keywords, 'keywords', discard),
    factionKeywords: unit.factions,
    abilities: abilities(card, groups, discard),
    options: (Array.isArray(card.wargear) ? card.wargear : [])
      .filter((v): v is string => typeof v === 'string')
      .map((v) => v.trim())
      .filter((v) => v && v !== 'None'),
    loadout: Array.from(new Set(equipped)),
  };
}
