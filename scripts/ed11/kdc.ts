// 40kdc-data reader: units joined to their compositions, wargear options, wargear, weapons,
// abilities and leader attachments. Pure: takes the parsed files.
//
// Combat Patrol records (fixed boxed forces for another game mode) are left out. They are the
// records whose `game_modes` list is exactly ["combat-patrol"]; a record with no `game_modes`
// belongs to the normal game.

import {
  checkKeys,
  checkTypes,
  isObject,
  listOf,
  recordList,
  requireString,
  stringList,
  toNumber,
} from './json';
import type { Discard, JsonObject } from './json';
import { checkComposition, checkOption, checkUnit, checkWeapon } from './kdcShape';
import type { Problem } from './types';

export interface KdcExternalRef {
  namespace: string;
  id: string;
}

export interface KdcPoints {
  models: number;
  cost: number;
  /** The upper end of a price that covers a range of model counts. */
  modelsMax: number | null;
  unitCountMin: number | null;
  unitCountMax: number | null;
}

/** One entry of a unit's `ability_ids`, joined to the ability's definition. */
export interface KdcUnitAbility {
  id: string;
  /** The rating this unit has the ability with; null when the entry gives none. */
  value: number | string | null;
  /** Id of the wargear that grants the ability; null when the entry names none. */
  wargear: string | null;
  definition: JsonObject;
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
  abilities: KdcUnitAbility[];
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
  const modes = record.game_modes;
  return (
    Array.isArray(modes) && modes.length > 0 && modes.every((mode) => mode === 'combat-patrol')
  );
}

// The fields of the records below that may name weapons or wargear, and those known not to.
const COMPOSITION_KEYS = [
  'unit_id',
  'faction_id',
  'game_version',
  'game_modes',
  'models',
  'added_models',
  'tiers',
  'loadout',
];
const LOADOUT_KEYS = ['stock', 'templates', 'slots', 'limits', 'options', 'uniform'];
const OPTION_KEYS = [
  'id',
  'unit_id',
  'faction_id',
  'game_version',
  'game_modes',
  'is_free',
  'model_constraint',
  'replaces',
  'replacement',
  'replacement_choice',
];

/**
 * Records by id. A record without one is reported, and so is a second, different record under
 * an id already taken: the first is kept.
 */
function indexBy(records: JsonObject[], key: string, discard: Discard): Map<string, JsonObject> {
  const map = new Map<string, JsonObject>();
  for (const record of records) {
    const id = record[key];
    if (typeof id !== 'string') {
      discard(`a record has no "${key}" and was left out`);
      continue;
    }
    const first = map.get(id);
    if (!first) map.set(id, record);
    else if (JSON.stringify(first) !== JSON.stringify(record))
      discard(`two different records have the id ${id}; the first is kept`);
  }
  return map;
}

/** Every id string under `value`, for option lists nested any number of levels deep. */
function idsIn(value: unknown, into: Set<string>, discard: Discard): void {
  if (value === undefined) return;
  if (typeof value === 'string') into.add(value);
  else if (Array.isArray(value)) value.forEach((item) => idsIn(item, into, discard));
  else if (isObject(value)) {
    if (typeof value.id === 'string') into.add(value.id);
    else Object.values(value).forEach((item) => idsIn(item, into, discard));
  } else discard(`${JSON.stringify(value)} stands where an id was expected`);
}

/**
 * The weapon and wargear ids a unit's record, compositions and options name. The starting
 * loadout and the options come first; the other lists are read so that an item only they name
 * is still joined.
 */
function itemIds(
  record: JsonObject,
  compositions: JsonObject[],
  options: JsonObject[],
  discard: { unit: Discard; composition: Discard; option: Discard }
): Set<string> {
  const ids = new Set<string>();
  const lost = discard.composition;
  const loadouts: JsonObject[] = [];
  const variants: JsonObject[] = [];
  for (const composition of compositions) {
    checkKeys(composition, COMPOSITION_KEYS, 'a composition', lost);
    // `added_models` are those the unit can gain during a game, listed apart.
    for (const key of ['models', 'added_models']) {
      for (const model of recordList(composition[key], key, lost)) {
        idsIn(stringList(model.default_weapon_ids, 'default_weapon_ids', lost), ids, lost);
        variants.push(...recordList(model.loadout_variants, 'loadout_variants', lost));
      }
    }
    const { loadout } = composition;
    if (isObject(loadout)) loadouts.push(loadout);
    else if (loadout !== undefined) lost('loadout is not an object and was left out');
  }
  for (const loadout of loadouts) {
    checkKeys(loadout, LOADOUT_KEYS, 'a loadout', lost);
    for (const stock of recordList(loadout.stock, 'loadout.stock', lost))
      idsIn(recordList(stock.items, 'loadout.stock items', lost), ids, lost);
  }
  for (const option of options) {
    checkKeys(option, OPTION_KEYS, 'a wargear option', discard.option);
    idsIn(option.replaces, ids, discard.option);
    idsIn(option.replacement, ids, discard.option);
    idsIn(option.replacement_choice, ids, discard.option);
  }
  for (const id of stringList(record.weapon_ids, 'weapon_ids', discard.unit)) ids.add(id);
  for (const variant of variants) idsIn(variant.weapon_ids, ids, lost);
  for (const loadout of loadouts) {
    for (const template of recordList(loadout.templates, 'loadout.templates', lost))
      idsIn(template.items, ids, lost);
    for (const key of ['slots', 'limits']) {
      for (const row of recordList(loadout[key], `loadout.${key}`, lost))
        idsIn(row.choices, ids, lost);
    }
    idsIn(loadout.options, ids, lost);
    for (const row of recordList(loadout.uniform, 'loadout.uniform', lost)) {
      for (const choice of recordList(row.choices, 'loadout.uniform choices', lost))
        idsIn(choice.items, ids, lost);
    }
  }
  for (const row of recordList(record.wargear_costs, 'wargear_costs', discard.unit))
    idsIn(row.item_id, ids, discard.unit);
  for (const row of recordList(record.wargear_budgets, 'wargear_budgets', discard.unit))
    idsIn(row.items, ids, discard.unit);
  return ids;
}

/** An `ability_ids` entry: an id, or an object adding a rating or the granting wargear. */
function abilityRef(entry: unknown, discard: Discard): Omit<KdcUnitAbility, 'definition'> | null {
  if (typeof entry === 'string') return { id: entry, value: null, wargear: null };
  if (!isObject(entry) || typeof entry.id !== 'string') {
    discard('an ability_ids entry has no id and was left out');
    return null;
  }
  const { id, value, wargear } = entry;
  checkKeys(entry, ['id', 'value', 'wargear'], `ability ${id}`, discard);
  const rating = typeof value === 'number' || typeof value === 'string' ? value : null;
  if (rating === null && value !== undefined)
    discard(`ability ${id}: the value is neither a number nor text`);
  if (wargear !== undefined && typeof wargear !== 'string')
    discard(`ability ${id}: the wargear is not an id`);
  return { id, value: rating, wargear: typeof wargear === 'string' ? wargear : null };
}

function readPoints(value: unknown, discard: Discard): KdcPoints[] {
  const keys = ['models', 'cost', 'models_max', 'unit_count_min', 'unit_count_max'];
  return recordList(value, 'points', discard).map((row, index) => {
    const what = `points row ${index + 1}`;
    checkKeys(row, keys, what, discard);
    const count = (key: string): number | null => {
      const n = row[key];
      if (typeof n === 'number') return n;
      if (n !== undefined && n !== null) discard(`${what}: ${key} is not a number`);
      return null;
    };
    return {
      models: toNumber(row.models),
      cost: toNumber(row.cost),
      modelsMax: count('models_max'),
      unitCountMin: count('unit_count_min'),
      unitCountMax: count('unit_count_max'),
    };
  });
}

function readExternalRefs(value: unknown, discard: Discard): KdcExternalRef[] {
  return recordList(value, 'external_refs', discard).map((ref) => {
    checkKeys(ref, ['namespace', 'id'], 'an external ref', discard);
    if (typeof ref.namespace !== 'string' || typeof ref.id !== 'string')
      discard('an external ref has a namespace or id that is not text');
    return { namespace: String(ref.namespace), id: String(ref.id) };
  });
}

function readModelCount(value: unknown, discard: Discard): KdcUnit['modelCount'] {
  if (value === undefined) return null;
  if (!isObject(value)) {
    discard('model_count is not an object and was left out');
    return null;
  }
  checkKeys(value, ['min', 'max'], 'model_count', discard);
  return { min: toNumber(value.min), max: toNumber(value.max) };
}

export function readKdc(folders: KdcFolder[], abilityFiles: KdcAbilities[]): KdcData {
  const data: KdcData = { units: [], combatPatrol: [], problems: [] };
  const reporter =
    (where: string, about = ''): Discard =>
    (message) => {
      data.problems.push({ source: 'kdc', where, message: `${about}${message}` });
    };
  const abilitiesByFolder = new Map(
    abilityFiles.map((f) => {
      const where = `40kdc-data/data/enrichment/${f.folder}/abilities.json`;
      for (const ability of f.abilities) {
        const lost = reporter(where, `${String(ability.ability_id)}: `);
        checkTypes(ability, { text: ['name'] }, 'the ability', lost);
      }
      return [f.folder, indexBy(f.abilities, 'ability_id', reporter(where))];
    })
  );
  // For a unit whose own folder does not define an ability: every definition any folder has.
  const anyAbility = new Map<string, Map<string, JsonObject>>();
  for (const file of abilityFiles) {
    for (const ability of file.abilities) {
      if (typeof ability.ability_id !== 'string') continue;
      const versions = anyAbility.get(ability.ability_id) ?? new Map<string, JsonObject>();
      versions.set(JSON.stringify(ability), ability);
      anyAbility.set(ability.ability_id, versions);
    }
  }

  for (const files of folders) {
    const { folder } = files;
    const path = (name: string): string => `40kdc-data/data/core/${folder}/${name}.json`;
    const where = path('units');
    const weapons = indexBy(files.weapons, 'id', reporter(path('weapons')));
    const wargear = indexBy(files.wargear, 'id', reporter(path('wargear')));
    const abilities = abilitiesByFolder.get(folder);
    const seen = new Set<string>();
    for (const weapon of files.weapons)
      checkWeapon(weapon, reporter(path('weapons'), `${String(weapon.id)}: `));
    for (const item of files.wargear) {
      const lost = reporter(path('wargear'), `${String(item.id)}: `);
      checkTypes(item, { text: ['name'] }, 'the wargear', lost);
    }

    const unitIds = new Set(files.units.map((unit) => unit.id));
    const joined: [JsonObject[], string, string][] = [
      [files.compositions, 'unit_id', 'unit-compositions'],
      [files.wargearOptions, 'unit_id', 'wargear-options'],
      [files.leaderAttachments, 'leader_id', 'leader-attachments'],
    ];
    for (const [rows, key, name] of joined) {
      for (const row of rows) {
        const lost = reporter(path(name), `${String(row[key])}: `);
        if (!unitIds.has(row[key])) lost('a row was dropped, no unit has this id');
        stringList(row.game_modes, 'game_modes', lost);
      }
    }

    for (const record of files.units) {
      const id = requireString(record, 'id', where);
      const name = requireString(record, 'name', where);
      const about = `${id} ${name}: `;
      const discard = reporter(where, about);
      if (seen.has(id)) reporter(where)(`unit id ${id} appears twice`);
      seen.add(id);
      stringList(record.game_modes, 'game_modes', discard);
      if (isCombatPatrol(record)) {
        data.combatPatrol.push(`${folder}/${id}`);
        continue;
      }
      // The unit's rows of one file. A second row under the same id is kept, and reported.
      const mine = (rows: JsonObject[], key: string, file: string, one: string): JsonObject[] => {
        const found = rows.filter((row) => row[key] === id && !isCombatPatrol(row));
        const taken = new Set<unknown>();
        for (const row of found) {
          if (taken.has(row[one])) reporter(path(file), about)(`a repeated row for ${row[one]}`);
          taken.add(row[one]);
        }
        return found;
      };
      const compositions = mine(files.compositions, 'unit_id', 'unit-compositions', 'unit_id');
      const wargearOptions = mine(files.wargearOptions, 'unit_id', 'wargear-options', 'id');
      const leaderAttachments = mine(
        files.leaderAttachments,
        'leader_id',
        'leader-attachments',
        'leader_id'
      );
      const unresolved = new Set<string>();
      checkUnit(record, discard);
      for (const composition of compositions)
        checkComposition(composition, reporter(path('unit-compositions'), about));
      for (const option of wargearOptions)
        checkOption(option, reporter(path('wargear-options'), about));

      const items = itemIds(record, compositions, wargearOptions, {
        unit: discard,
        composition: reporter(path('unit-compositions'), about),
        option: reporter(path('wargear-options'), about),
      });

      const unitAbilities: KdcUnitAbility[] = [];
      const undefinedAbilities: string[] = [];
      for (const entry of listOf(record.ability_ids, 'ability_ids', discard)) {
        const ref = abilityRef(entry, discard);
        if (!ref) continue;
        if (ref.wargear !== null) items.add(ref.wargear);
        let definition = abilities?.get(ref.id);
        if (!definition) {
          const versions = Array.from(anyAbility.get(ref.id)?.values() ?? []);
          if (versions.length > 1)
            discard(`ability ${ref.id} is defined differently by several folders; one is used`);
          definition = versions[0];
        }
        if (definition) unitAbilities.push({ ...ref, definition });
        else undefinedAbilities.push(ref.id);
      }

      const found: { weapons: JsonObject[]; wargear: JsonObject[] } = { weapons: [], wargear: [] };
      for (const item of Array.from(items)) {
        const weapon = weapons.get(item);
        const gear = wargear.get(item);
        if (weapon) found.weapons.push(weapon);
        if (gear) found.wargear.push(gear);
        if (!weapon && !gear) unresolved.add(item);
      }
      for (const abilityId of undefinedAbilities) unresolved.add(abilityId);

      const externalRefs = readExternalRefs(record.external_refs, discard);
      const modelCount = readModelCount(record.model_count, discard);
      const points = readPoints(record.points, discard);
      const bad: string[] = [];
      points.forEach((row, index) => {
        if (!Number.isFinite(row.cost)) bad.push(`points row ${index + 1} cost`);
        if (!Number.isFinite(row.models)) bad.push(`points row ${index + 1} model count`);
      });
      if (modelCount && !Number.isFinite(modelCount.min)) bad.push('minimum model count');
      if (modelCount && !Number.isFinite(modelCount.max)) bad.push('maximum model count');
      for (const what of bad) discard(`${what} is missing or not a number`);
      data.units.push({
        folder,
        id,
        name,
        officialIds: externalRefs.filter((ref) => ref.namespace === 'mfm').map((ref) => ref.id),
        externalRefs,
        profiles: recordList(record.profiles, 'profiles', discard),
        points,
        modelCount,
        keywords: stringList(record.keywords, 'keywords', discard),
        factionKeywords: stringList(record.faction_keywords, 'faction_keywords', discard),
        record,
        compositions,
        wargearOptions,
        wargear: found.wargear,
        weapons: found.weapons,
        abilities: unitAbilities,
        leaderAttachments,
        unresolved: Array.from(unresolved),
      });
    }
  }
  return data;
}
