// Reads the captured sources from `<data repo>/11th/`. The only module that reads files; the
// readers themselves take strings and objects.

import fs from 'node:fs';
import path from 'node:path';
import { parseAliases, parseWargearNames } from './aliases';
import type { Alias, WargearName } from './aliases';
import { parseTable } from './csv';
import { FACTIONS } from './factions';
import type { GdcFile } from './gdc';
import { parseGwPage } from './gwPage';
import type { GwPage } from './gwPage';
import { asObject, asRecords, parseJson } from './json';
import type { JsonObject } from './json';
import type { KdcAbilities, KdcFolder } from './kdc';
import { BUILT } from './unit/faction';
import { parseRulings } from './unit/rulings';
import type { Ruling } from './unit/rulings';
import { compareText, sorted } from './text';
import { WAHAPEDIA_COLUMNS, WAHAPEDIA_TABLES } from './wahapedia';
import type { WahaTables } from './wahapedia';

export interface Sources {
  pages: GwPage[];
  kdcFolders: KdcFolder[];
  kdcAbilities: KdcAbilities[];
  gdcFiles: GdcFile[];
  wahaTables: WahaTables;
  aliases: Alias[];
  wargearNames: WargearName[];
  /** Plain text of the official update page of each faction being built that has one. */
  updates: Record<string, string>;
  rulings: Ruling[];
}

/** A reader of one data repo whose errors name files relative to its `11th/` folder. */
function reader(dataRoot: string): {
  text: (relative: string) => string;
  exists: (relative: string) => boolean;
  list: (relative: string) => string[];
} {
  const full = (relative: string): string => path.join(dataRoot, '11th', ...relative.split('/'));
  const attempt = <T>(relative: string, read: (file: string) => T): T => {
    try {
      return read(full(relative));
    } catch (error) {
      const code = error instanceof Error && 'code' in error ? String(error.code) : String(error);
      throw new Error(
        `11th/${relative}: cannot read it (${code === 'ENOENT' ? 'file is missing' : code})`
      );
    }
  };
  return {
    text: (relative) => attempt(relative, (file) => fs.readFileSync(file, 'utf8')),
    exists: (relative) => fs.existsSync(full(relative)),
    list: (relative) => attempt(relative, (file) => fs.readdirSync(file)).sort(compareText),
  };
}

/** The list, when it has something in it; an empty one means a capture went wrong. */
function filled<T>(list: T[], relative: string, problem: string): T[] {
  if (!list.length) throw new Error(`11th/${relative}: ${problem}`);
  return list;
}

/** `built` are the factions whose update pages are read. */
export function loadSources(dataRoot: string, built: string[] = BUILT): Sources {
  const data = reader(dataRoot);
  const records = (relative: string): JsonObject[] =>
    asRecords(parseJson(data.text(relative), relative), relative);

  const pages = FACTIONS.map((f) => f.slug)
    .sort(compareText)
    .map((slug) => {
      const relative = `sources/gw-40k-rules/html/legends-shown/${slug}.html`;
      const page = parseGwPage(data.text(relative), slug);
      filled(page.units, relative, 'the page gives no unit');
      return page;
    });

  const core = 'sources/40kdc-data/data/core';
  const required = new Set(FACTIONS.map((f) => f.kdc));
  const folders = sorted(
    data.list(core).filter((name) => !name.startsWith('_') && !name.endsWith('.json'))
  );
  const kdcFolders: KdcFolder[] = [];
  for (const folder of sorted(new Set([...folders, ...Array.from(required)]))) {
    // Some folders hold only detachments: they have no units to read.
    if (!required.has(folder) && !data.exists(`${core}/${folder}/units.json`)) continue;
    const file = (name: string): JsonObject[] => records(`${core}/${folder}/${name}.json`);
    // A faction's own folder must hold these; a folder no faction uses may be empty.
    const needed = (name: string, what: string): JsonObject[] =>
      required.has(folder)
        ? filled(file(name), `${core}/${folder}/${name}.json`, `it has no ${what}`)
        : file(name);
    kdcFolders.push({
      folder,
      units: needed('units', 'unit'),
      compositions: needed('unit-compositions', 'composition'),
      wargearOptions: file('wargear-options'),
      wargear: file('wargear'),
      weapons: needed('weapons', 'weapon'),
      leaderAttachments: file('leader-attachments'),
    });
  }

  const enrichment = 'sources/40kdc-data/data/enrichment';
  const kdcAbilities = data
    .list(enrichment)
    .filter(
      (folder) => folder !== '_example' && data.exists(`${enrichment}/${folder}/abilities.json`)
    )
    .map((folder) => ({ folder, abilities: records(`${enrichment}/${folder}/abilities.json`) }));

  const gdc = 'sources/game-datacards/11th/gdc';
  const gdcNames = new Set(
    data
      .list(gdc)
      .filter((name) => name.endsWith('.json'))
      .map((name) => name.slice(0, -5))
  );
  const factionFiles = new Set(FACTIONS.flatMap((f) => (f.gdc === null ? [] : [f.gdc])));
  factionFiles.forEach((name) => gdcNames.add(name));
  const gdcFiles = sorted(gdcNames).map((file) => {
    const relative = `${gdc}/${file}.json`;
    const parsed = parseJson(data.text(relative), relative);
    if (factionFiles.has(file)) {
      const { datasheets } = asObject(parsed, relative);
      filled(Array.isArray(datasheets) ? datasheets : [], relative, 'it has no datasheet');
    }
    return { file, data: parsed };
  });

  const wahaTables = {} as WahaTables;
  for (const table of WAHAPEDIA_TABLES) {
    const relative = `sources/wahapedia/${table}.csv`;
    wahaTables[table] = parseTable(data.text(relative), relative, WAHAPEDIA_COLUMNS[table]);
  }

  const aliasText = data.text('aliases.json');
  const aliases = parseAliases(aliasText, '11th/aliases.json');
  const wargearNames = parseWargearNames(aliasText, '11th/aliases.json');
  const updates: Record<string, string> = {};
  for (const slug of built) {
    const relative = `sources/gw-40k-rules/text/updates/${slug}.txt`;
    if (data.exists(relative)) updates[slug] = data.text(relative);
  }
  const rulings = parseRulings(data.text('rulings.json'), '11th/rulings.json');
  return {
    pages,
    kdcFolders,
    kdcAbilities,
    gdcFiles,
    wahaTables,
    aliases,
    wargearNames,
    updates,
    rulings,
  };
}
