// Wahapedia reader: datasheets joined to their linked tables. Pure: takes the parsed tables.
// Rules text is kept as written, HTML included.

import type { CsvRow } from './csv';
import { sorted } from './text';
import type { Problem } from './types';

export const WAHAPEDIA_TABLES = [
  'Abilities',
  'Datasheets',
  'Datasheets_abilities',
  'Datasheets_keywords',
  'Datasheets_leader',
  'Datasheets_models',
  'Datasheets_models_cost',
  'Datasheets_options',
  'Datasheets_unit_composition',
  'Datasheets_wargear',
  'Factions',
  'Source',
] as const;

export type WahaTables = Record<(typeof WAHAPEDIA_TABLES)[number], CsvRow[]>;

/** One priced line with the headings that apply to it. */
export interface WahaCost {
  /** e.g. "YOUR 1ST UNIT COSTS" or "WARGEAR OPTIONS"; '' before any heading. */
  heading: string;
  /** Sub-headings naming the models the price buys. */
  composition: string[];
  description: string;
  cost: string;
}

export interface WahaUnit {
  id: string;
  name: string;
  factionId: string;
  sourceName: string;
  /** Its source book is a "(Warhammer Legends)" one. */
  legends: boolean;
  keywords: { keyword: string; model: string; faction: boolean }[];
  sheet: CsvRow;
  models: CsvRow[];
  wargear: CsvRow[];
  /** Each row with the shared ability it refers to, when it refers to one. */
  abilities: { row: CsvRow; ability: CsvRow | null }[];
  options: CsvRow[];
  composition: CsvRow[];
  /** As published, repeats included. */
  costRows: CsvRow[];
  /** The priced lines, each once. */
  costs: WahaCost[];
  /** Datasheet ids this unit can be attached to. */
  leads: string[];
}

export interface WahaData {
  units: WahaUnit[];
  /** Ids of the placeholder datasheets the source marks "virtual". */
  virtual: string[];
  problems: Problem[];
}

/** Turns the heading rows and priced rows into priced lines, dropping the source's repeats. */
export function readCosts(rows: CsvRow[]): WahaCost[] {
  const costs = new Map<string, WahaCost>();
  let heading = '';
  let composition: string[] = [];
  let priced = false;
  for (const row of rows) {
    const description = row.description.trim();
    if (row.cost.trim()) {
      const line = { heading, composition: [...composition], description, cost: row.cost.trim() };
      costs.set(JSON.stringify(line), line);
      priced = true;
    } else if (/dsHeaderComp/.test(description)) {
      if (priced) composition = [];
      priced = false;
      composition.push(description);
    } else {
      heading = description;
      composition = [];
      priced = false;
    }
  }
  return Array.from(costs.values());
}

function groupBy(rows: CsvRow[], key: string): Map<string, CsvRow[]> {
  const groups = new Map<string, CsvRow[]>();
  for (const row of rows) {
    const group = groups.get(row[key]);
    if (group) group.push(row);
    else groups.set(row[key], [row]);
  }
  return groups;
}

export function readWahapedia(tables: WahaTables): WahaData {
  const data: WahaData = { units: [], virtual: [], problems: [] };
  const sources = new Map(tables.Source.map((row) => [row.id, row]));
  const factions = new Set(tables.Factions.map((row) => row.id));
  // A shared ability id can be defined once per faction.
  const abilities = new Map(tables.Abilities.map((row) => [`${row.faction_id}/${row.id}`, row]));
  const anyAbility = new Map(tables.Abilities.map((row) => [row.id, row]));
  const by = (table: keyof WahaTables, key = 'datasheet_id'): Map<string, CsvRow[]> =>
    groupBy(tables[table], key);
  const models = by('Datasheets_models');
  const wargear = by('Datasheets_wargear');
  const abilityRows = by('Datasheets_abilities');
  const keywords = by('Datasheets_keywords');
  const options = by('Datasheets_options');
  const composition = by('Datasheets_unit_composition');
  const costs = by('Datasheets_models_cost');
  const leads = by('Datasheets_leader', 'leader_id');
  const seen = new Set<string>();

  // A linked row whose datasheet does not exist joins to nothing below, so say so.
  const sheetIds = new Set(tables.Datasheets.map((row) => row.id));
  const linked: [keyof WahaTables, string][] = [
    ['Datasheets_abilities', 'datasheet_id'],
    ['Datasheets_keywords', 'datasheet_id'],
    ['Datasheets_leader', 'leader_id'],
    ['Datasheets_models', 'datasheet_id'],
    ['Datasheets_models_cost', 'datasheet_id'],
    ['Datasheets_options', 'datasheet_id'],
    ['Datasheets_unit_composition', 'datasheet_id'],
    ['Datasheets_wargear', 'datasheet_id'],
  ];
  for (const [table, key] of linked) {
    const orphans = tables[table].filter((row) => !sheetIds.has(row[key]));
    if (!orphans.length) continue;
    const ids = sorted(new Set(orphans.map((row) => row[key] || '(blank)')));
    data.problems.push({
      source: 'wahapedia',
      where: `wahapedia/${table}.csv`,
      message: `${orphans.length} row(s) dropped, no datasheet has their id: ${ids.join(', ')}`,
    });
  }

  for (const sheet of tables.Datasheets) {
    const { id, name } = sheet;
    const report = (message: string): void => {
      data.problems.push({
        source: 'wahapedia',
        where: 'wahapedia/Datasheets.csv',
        message: `${id} ${name}: ${message}`,
      });
    };
    if (sheet.virtual === 'true') {
      data.virtual.push(id);
      continue;
    }
    if (!id || !name) report('a datasheet has no id or name');
    if (seen.has(id)) report('the id appears twice');
    seen.add(id);
    if (!factions.has(sheet.faction_id)) report(`unknown faction id "${sheet.faction_id}"`);
    const source = sources.get(sheet.source_id);
    if (!source) report(`unknown source id "${sheet.source_id}"`);
    const costRows = costs.get(id) ?? [];
    data.units.push({
      id,
      name,
      factionId: sheet.faction_id,
      sourceName: source?.name ?? '',
      legends: /\(Warhammer Legends\)/i.test(source?.name ?? ''),
      keywords: (keywords.get(id) ?? []).map((row) => ({
        keyword: row.keyword,
        model: row.model,
        faction: row.is_faction_keyword === 'true',
      })),
      sheet,
      models: models.get(id) ?? [],
      wargear: wargear.get(id) ?? [],
      abilities: (abilityRows.get(id) ?? []).map((row) => ({
        row,
        ability: row.ability_id
          ? (abilities.get(`${sheet.faction_id}/${row.ability_id}`) ??
            anyAbility.get(row.ability_id) ??
            null)
          : null,
      })),
      options: options.get(id) ?? [],
      composition: composition.get(id) ?? [],
      costRows,
      costs: readCosts(costRows),
      leads: (leads.get(id) ?? []).map((row) => row.attached_id),
    });
  }
  return data;
}
