// 40kdc-data reader: units joined to their compositions, wargear options, wargear, weapons,
// abilities and leader attachments. Pure: takes the parsed files.
//
// Combat Patrol records (fixed boxed forces for another game mode) are left out. They are the
// records whose `game_modes` list is exactly ["combat-patrol"]; a record with no `game_modes`
// belongs to the normal game.

import { isObject, recordList, requireString, stringList, toNumber } from './json';
import type { JsonObject } from './json';
import type { Problem } from './types';

export interface KdcExternalRef {
  namespace: string;
  id: string;
}

export interface KdcPoints {
  models: number;
  cost: number;
  unitCountMin: number | null;
  unitCountMax: number | null;
}

export interface KdcUnit {
  folder: string;
  id: string;
  name: string;
  /** Ids in the `mfm` namespace: the official site's ids. */
  officialIds: string[];
  externalRefs: KdcExternalRef[];
  profiles: JsonObject[];
  points: KdcPoints[];
  modelCount: { min: number; max: number } | null;
  keywords: string[];
  factionKeywords: string[];
  /** The whole units.json record. */
  record: JsonObject;
  compositions: JsonObject[];
  wargearOptions: JsonObject[];
  wargear: JsonObject[];
  weapons: JsonObject[];
  abilities: JsonObject[];
  /** The attachments where this unit is the one that joins. */
  leaderAttachments: JsonObject[];
  /** Weapon, wargear and ability ids the unit refers to that no file defines. */
  unresolved: string[];
}

export interface KdcFolder {
  folder: string;
  units: JsonObject[];
  compositions: JsonObject[];
  wargearOptions: JsonObject[];
  wargear: JsonObject[];
  weapons: JsonObject[];
  leaderAttachments: JsonObject[];
}

/** `enrichment/<folder>/abilities.json`, by folder. */
export interface KdcAbilities {
  folder: string;
  abilities: JsonObject[];
}

export interface KdcData {
  units: KdcUnit[];
  /** `folder/id` of the Combat Patrol units left out. */
  combatPatrol: string[];
  problems: Problem[];
}

export function isCombatPatrol(record: JsonObject): boolean {
  const modes = stringList(record.game_modes);
  return modes.length > 0 && modes.every((mode) => mode === 'combat-patrol');
}

function indexBy(records: JsonObject[], key: string): Map<string, JsonObject> {
  const map = new Map<string, JsonObject>();
  for (const record of records) {
    const id = record[key];
    if (typeof id === 'string') map.set(id, record);
  }
  return map;
}

/** Every id string under `value`, for option lists nested any number of levels deep. */
function idsIn(value: unknown, into: Set<string>): void {
  if (typeof value === 'string') into.add(value);
  else if (Array.isArray(value)) value.forEach((item) => idsIn(item, into));
  else if (isObject(value)) {
    if (typeof value.id === 'string') into.add(value.id);
    else Object.values(value).forEach((item) => idsIn(item, into));
  }
}

/** The weapon and wargear ids a unit's compositions and options name. */
function itemIds(compositions: JsonObject[], options: JsonObject[]): Set<string> {
  const ids = new Set<string>();
  for (const composition of compositions) {
    for (const model of recordList(composition.models))
      idsIn(stringList(model.default_weapon_ids), ids);
    // Models the unit can gain during a game, listed apart from the ones it starts with.
    for (const model of recordList(composition.added_models))
      idsIn(stringList(model.default_weapon_ids), ids);
    const loadout = isObject(composition.loadout) ? composition.loadout : {};
    for (const stock of recordList(loadout.stock)) idsIn(recordList(stock.items), ids);
  }
  for (const option of options) {
    idsIn(option.replaces, ids);
    idsIn(option.replacement, ids);
    idsIn(option.replacement_choice, ids);
  }
  return ids;
}

function readPoints(value: unknown): KdcPoints[] {
  const count = (n: unknown): number | null => (typeof n === 'number' ? n : null);
  return recordList(value).map((row) => ({
    models: toNumber(row.models),
    cost: toNumber(row.cost),
    unitCountMin: count(row.unit_count_min),
    unitCountMax: count(row.unit_count_max),
  }));
}

export function readKdc(folders: KdcFolder[], abilityFiles: KdcAbilities[]): KdcData {
  const data: KdcData = { units: [], combatPatrol: [], problems: [] };
  const abilitiesByFolder = new Map(
    abilityFiles.map((f) => [f.folder, indexBy(f.abilities, 'ability_id')])
  );
  const anyAbility = indexBy(
    abilityFiles.flatMap((f) => f.abilities),
    'ability_id'
  );

  for (const files of folders) {
    const { folder } = files;
    const where = `40kdc-data/data/core/${folder}/units.json`;
    const weapons = indexBy(files.weapons, 'id');
    const wargear = indexBy(files.wargear, 'id');
    const abilities = abilitiesByFolder.get(folder);
    const seen = new Set<string>();

    for (const record of files.units) {
      const id = requireString(record, 'id', where);
      const name = requireString(record, 'name', where);
      if (seen.has(id))
        data.problems.push({ source: 'kdc', where, message: `unit id ${id} appears twice` });
      seen.add(id);
      if (isCombatPatrol(record)) {
        data.combatPatrol.push(`${folder}/${id}`);
        continue;
      }
      const mine = (rows: JsonObject[], key: string): JsonObject[] =>
        rows.filter((row) => row[key] === id && !isCombatPatrol(row));
      const compositions = mine(files.compositions, 'unit_id');
      const wargearOptions = mine(files.wargearOptions, 'unit_id');
      const unresolved = new Set<string>();

      const items = itemIds(compositions, wargearOptions);
      for (const weaponId of stringList(record.weapon_ids)) items.add(weaponId);
      const found: { weapons: JsonObject[]; wargear: JsonObject[] } = { weapons: [], wargear: [] };
      for (const item of Array.from(items)) {
        const weapon = weapons.get(item);
        const gear = wargear.get(item);
        if (weapon) found.weapons.push(weapon);
        if (gear) found.wargear.push(gear);
        if (!weapon && !gear) unresolved.add(item);
      }

      const unitAbilities: JsonObject[] = [];
      for (const abilityId of stringList(record.ability_ids)) {
        const ability = abilities?.get(abilityId) ?? anyAbility.get(abilityId);
        if (ability) unitAbilities.push(ability);
        else unresolved.add(abilityId);
      }

      const externalRefs = recordList(record.external_refs).map((ref) => ({
        namespace: String(ref.namespace),
        id: String(ref.id),
      }));
      const modelCount = isObject(record.model_count) ? record.model_count : null;
      const points = readPoints(record.points);
      const bad: string[] = [];
      points.forEach((row, index) => {
        if (!Number.isFinite(row.cost)) bad.push(`points row ${index + 1} cost`);
        if (!Number.isFinite(row.models)) bad.push(`points row ${index + 1} model count`);
      });
      if (modelCount && !Number.isFinite(toNumber(modelCount.min))) bad.push('minimum model count');
      if (modelCount && !Number.isFinite(toNumber(modelCount.max))) bad.push('maximum model count');
      for (const what of bad) {
        const message = `${id} ${name}: ${what} is missing or not a number`;
        data.problems.push({ source: 'kdc', where, message });
      }
      data.units.push({
        folder,
        id,
        name,
        officialIds: externalRefs.filter((ref) => ref.namespace === 'mfm').map((ref) => ref.id),
        externalRefs,
        profiles: recordList(record.profiles),
        points,
        modelCount: modelCount
          ? { min: toNumber(modelCount.min), max: toNumber(modelCount.max) }
          : null,
        keywords: stringList(record.keywords),
        factionKeywords: stringList(record.faction_keywords),
        record,
        compositions,
        wargearOptions,
        wargear: found.wargear,
        weapons: found.weapons,
        abilities: unitAbilities,
        leaderAttachments: files.leaderAttachments.filter((row) => row.leader_id === id),
        unresolved: Array.from(unresolved),
      });
    }
  }
  return data;
}
