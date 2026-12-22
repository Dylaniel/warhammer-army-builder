// Wahapedia reader: datasheets joined to their linked tables. Pure: takes the parsed tables.
// Rules text is kept as written, HTML included.

import type { CsvRow } from './csv';
import { sorted } from './text';
import type { Problem } from './types';

/** The tables read, and the columns each must have. None of them may be empty. */
export const WAHAPEDIA_COLUMNS = {
  Abilities: ['id', 'name', 'legend', 'faction_id', 'description'],
  Datasheets: [
    'id',
    'name',
    'faction_id',
    'source_id',
    'legend',
    'role',
    'loadout',
    'transport',
    'virtual',
    'is_support',
    'leader_head',
    'leader_footer',
    'damaged_w',
    'damaged_description',
    'link',
  ],
  Datasheets_abilities: [
    'datasheet_id',
    'line',
    'ability_id',
    'model',
    'name',
    'description',
    'type',
    'parameter',
  ],
  Datasheets_keywords: ['datasheet_id', 'keyword', 'model', 'is_faction_keyword'],
  Datasheets_leader: ['leader_id', 'attached_id'],
  Datasheets_models: [
    'datasheet_id',
    'line',
    'name',
    'M',
    'T',
    'Sv',
    'inv_sv',
    'inv_sv_descr',
    'W',
    'Ld',
    'OC',
    'base_size',
    'base_size_descr',
  ],
  Datasheets_models_cost: ['datasheet_id', 'line', 'description', 'cost'],
  Datasheets_options: ['datasheet_id', 'line', 'button', 'description'],
  Datasheets_unit_composition: ['datasheet_id', 'line', 'description'],
  Datasheets_wargear: [
    'datasheet_id',
    'line',
    'line_in_wargear',
    'dice',
    'name',
    'description',
    'range',
    'type',
    'A',
    'BS_WS',
    'S',
    'AP',
    'D',
  ],
  Factions: ['id', 'name', 'link'],
  Source: ['id', 'name', 'type', 'edition', 'version', 'errata_date', 'errata_link'],
} as const;

export type WahaTable = keyof typeof WAHAPEDIA_COLUMNS;

export const WAHAPEDIA_TABLES = Object.keys(WAHAPEDIA_COLUMNS) as WahaTable[];

export type WahaTables = Record<WahaTable, CsvRow[]>;

/** One priced line with the headings that apply to it. */
export interface WahaCost {
  /**
   * The last outer heading above the line, one that groups several headings (e.g. by the army
   * the unit is taken in); '' when there is none. The rows are flat, so it runs to the next one.
   */
  section: string;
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
  let section = '';
  let heading = '';
  let composition: string[] = [];
  let priced = false;
  for (const row of rows) {
    const description = row.description.trim();
    if (row.cost.trim()) {
      const line = {
        section,
        heading,
        composition: [...composition],
        description,
        cost: row.cost.trim(),
      };
      costs.set(JSON.stringify(line), line);
      priced = true;
    } else if (/dsHeaderComp/.test(description)) {
      if (priced) composition = [];
      priced = false;
      composition.push(description);
    } else {
      if (/dsHeaderAoI/.test(description)) {
        section = description;
        heading = '';
      } else heading = description;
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
  const problem = (table: WahaTable, message: string): void => {
    data.problems.push({ source: 'wahapedia', where: `wahapedia/${table}.csv`, message });
  };
  // Rows by key. A second, different row under a key is reported: the first is kept.
  const unique = (table: WahaTable, key: (row: CsvRow) => string): Map<string, CsvRow> => {
    const map = new Map<string, CsvRow>();
    for (const row of tables[table]) {
      const id = key(row);
      const first = map.get(id);
      if (!first) map.set(id, row);
      else if (JSON.stringify(first) !== JSON.stringify(row))
        problem(table, `two different rows have the id ${id}; the first is kept`);
    }
    return map;
  };
  const sources = unique('Source', (row) => row.id);
  const factions = unique('Factions', (row) => row.id);
  // A shared ability id can be defined once per faction.
  const abilities = unique('Abilities', (row) => `${row.faction_id}/${row.id}`);
  // For an ability the unit's faction does not define: every definition, without the faction.
  const anyAbility = new Map<string, Map<string, CsvRow>>();
  for (const row of tables.Abilities) {
    const versions = anyAbility.get(row.id) ?? new Map<string, CsvRow>();
    versions.set(JSON.stringify([row.name, row.legend, row.description]), row);
    anyAbility.set(row.id, versions);
  }
  // Only the columns picked below are kept of these two tables.
  for (const table of ['Datasheets_keywords', 'Datasheets_leader'] as const) {
    const known: readonly string[] = WAHAPEDIA_COLUMNS[table];
    for (const column of Object.keys(tables[table][0] ?? {})) {
      if (!known.includes(column)) problem(table, `the column "${column}" is not read`);
    }
  }
  for (const row of tables.Datasheets_keywords) {
    const flag = row.is_faction_keyword;
    if (flag !== 'true' && flag !== 'false' && flag !== undefined)
      problem('Datasheets_keywords', `${row.datasheet_id}: unknown faction keyword flag "${flag}"`);
  }
  const by = (table: WahaTable, key = 'datasheet_id'): Map<string, CsvRow[]> =>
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
  const linked: [WahaTable, string][] = [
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
    problem(
      table,
      `${orphans.length} row(s) dropped, no datasheet has their id: ${ids.join(', ')}`
    );
  }

  for (const sheet of tables.Datasheets) {
    const { id, name } = sheet;
    const report = (message: string): void => problem('Datasheets', `${id} ${name}: ${message}`);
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
      abilities: (abilityRows.get(id) ?? []).map((row) => {
        if (!row.ability_id) return { row, ability: null };
        let ability = abilities.get(`${sheet.faction_id}/${row.ability_id}`);
        if (!ability) {
          const versions = Array.from(anyAbility.get(row.ability_id)?.values() ?? []);
          if (!versions.length) report(`ability ${row.ability_id} is defined nowhere`);
          if (versions.length > 1)
            report(`ability ${row.ability_id} is defined differently by several factions`);
          ability = versions[0];
        }
        return { row, ability: ability ?? null };
      }),
      options: options.get(id) ?? [],
      composition: composition.get(id) ?? [],
      costRows,
      costs: readCosts(costRows),
      leads: (leads.get(id) ?? []).map((row) => row.attached_id),
    });
  }
  return data;
}
