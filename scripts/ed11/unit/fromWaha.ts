// A Wahapedia datasheet as a Sheet. Pure.

import type { CsvRow } from '../csv';
import type { WahaUnit } from '../wahapedia';
import { readComposition } from './composition';
import { cleanName, modelName, parseTag, skillValue, statValue } from './notation';
import { isEquipped, isOption, joined, plainLines } from './printedText';
import type { Sheet, SheetAbility, SheetStatline, SheetWeapon } from './sheet';

/** The source writes some ability types with non-English words; only the leading word is kept. */
function abilityType(type: string): string {
  const word = /^[a-z]+/i.exec(type.trim())?.[0].toLowerCase() ?? '';
  const known = ['faction', 'core', 'datasheet', 'wargear', 'primarch', 'damaged'];
  return known.includes(word) ? word : 'special';
}

function statline(row: CsvRow): SheetStatline {
  const stats: SheetStatline['stats'] = {};
  const columns = [
    ['movement', 'M'],
    ['toughness', 'T'],
    ['save', 'Sv'],
    ['wounds', 'W'],
    ['leadership', 'Ld'],
    ['objectiveControl', 'OC'],
  ] as const;
  for (const [key, column] of columns) {
    const value = statValue(row[column], key === 'movement');
    if (value !== null) stats[key] = value;
  }
  const save = statValue(row.inv_sv);
  const condition = (row.inv_sv_descr ?? '')
    .replace(/<[^<>]*>/g, '')
    .replace(/^[*\s]+|[*\s]+$/g, '');
  return {
    name: modelName(row.name),
    stats,
    invulnerable: save === null || save === '-' ? null : { value: save, condition },
  };
}

function weapon(row: CsvRow): SheetWeapon {
  const values: SheetWeapon['values'] = {};
  const columns = [
    ['range', 'range'],
    ['attacks', 'A'],
    ['skill', 'BS_WS'],
    ['strength', 'S'],
    ['armourPenetration', 'AP'],
    ['damage', 'D'],
  ] as const;
  for (const [key, column] of columns) {
    const value = key === 'skill' ? skillValue(row[column]) : statValue(row[column]);
    if (value !== null) values[key] = value;
  }
  return {
    name: cleanName(row.name),
    kind: row.type === 'Melee' ? 'melee' : 'ranged',
    values,
    tags: row.description
      .replace(/<[^<>]*>/g, '')
      .split(',')
      .map(parseTag)
      .filter((tag) => tag !== null),
  };
}

export function wahaSheet(unit: WahaUnit): Sheet {
  const abilities: SheetAbility[] = unit.abilities.map(({ row, ability }) => {
    const type = abilityType(row.type);
    const name = cleanName(row.name || ability?.name || '');
    const parameter = (row.parameter ?? '').trim();
    return {
      type,
      name,
      ...(parameter && { value: parameter }),
      text: row.description || ability?.description || null,
      ...(type === 'wargear' && { wargear: name }),
    };
  });
  const { sheet } = unit;
  if (sheet.damaged_w) {
    abilities.push({
      type: 'damaged',
      name: `Damaged: ${cleanName(sheet.damaged_w)}`,
      text: sheet.damaged_description || null,
    });
  }
  if (sheet.transport) {
    if (!abilities.some((a) => a.name.toLowerCase() === 'transport'))
      abilities.push({ type: 'special', name: 'Transport', text: sheet.transport });
  }
  const loadout = plainLines(sheet.loadout);
  const { models, unread } = readComposition([
    ...plainLines(unit.composition.map((row) => row.description)),
    ...loadout.filter((line) => !isEquipped(line)),
  ]);
  return {
    source: 'wahapedia',
    name: cleanName(unit.name),
    statlines: unit.models.map(statline),
    weapons: unit.wargear.filter((row) => row.name).map(weapon),
    models,
    unread,
    keywords: unit.keywords.filter((k) => !k.faction).map((k) => k.keyword),
    factionKeywords: unit.keywords.filter((k) => k.faction).map((k) => k.keyword),
    abilities,
    // A sub-list stays inside its sentence, with each entry marked.
    options: Array.from(
      new Set(
        unit.options
          .map((row) =>
            joined(row.description.replace(/<li\b[^<>]*>/gi, ' \u25ab ').replace(/<[^<>]*>/g, ''))
          )
          .filter(isOption)
      )
    ),
    loadout: Array.from(new Set(loadout.filter(isEquipped))),
  };
}
