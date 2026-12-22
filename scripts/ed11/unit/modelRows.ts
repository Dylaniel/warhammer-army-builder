// 40kdc's composition rows and the model types they are: what a row starts with, and which row a
// name in its wargear means ("name#k", a name several rows share). Pure.

import { isObject, recordList, stringList } from '../json';
import type { JsonObject } from '../json';
import type { KdcUnit } from '../kdc';
import type { Findings } from './findings';
import { kdcModels } from './fromKdc';
import type { ModelType } from './models';
import { commonName, looseKey, modelName } from './notation';

const none = (): void => undefined;

const rowKey = (row: JsonObject): string => looseKey(modelName(String(row.name)));

export const defaultsOf = (row: JsonObject): string[] =>
  stringList(row.default_weapon_ids, 'default_weapon_ids', none);

/** The model type each row is; `models` are in row order when 40kdc's list leads. */
export function rowTypes(unit: KdcUnit, models: ModelType[]): (string | null)[] {
  return kdcModels(unit, 'models').map((row, index) => {
    const key = rowKey(row);
    const own = models[index]?.keys.includes(key) ? models[index] : undefined;
    return (own ?? models.find((m) => m.keys.includes(key)))?.id ?? null;
  });
}

/** The rows a plain name stands for: those of that name, else the several that share it. */
function rowsNamed(rows: JsonObject[], name: string): number[] {
  const key = looseKey(modelName(name));
  const all = rows.map((_, i) => i);
  const found = all.filter((i) => rowKey(rows[i]) === key);
  if (found.length) return found;
  const sharing = all.filter((i) => commonName(String(rows[i].name)) === key);
  return sharing.length > 1 ? sharing : [];
}

/** The model types of the rows a plain name is shared by; null for any other name. */
export function sharedTypes(
  unit: KdcUnit,
  models: ModelType[]
): (name: unknown) => string[] | null {
  const rows = kdcModels(unit, 'models');
  const types = rowTypes(unit, models);
  return (name) => {
    // "name#k" is one row, not a plain name.
    if (typeof name !== 'string' || /#\d+$/.test(name)) return null;
    const ids = new Set(rowsNamed(rows, name).flatMap((i) => types[i] ?? []));
    return ids.size > 1 ? Array.from(ids) : null;
  };
}

/** Whether `held` has every item of `wanted`, repeats counted. */
function holds(held: string[], wanted: string[]): boolean {
  const left = [...held];
  return wanted.every((item) => {
    const at = left.indexOf(item);
    if (at >= 0) left.splice(at, 1);
    return at >= 0;
  });
}

/** The items of the `stock` entry of that exact name, repeats counted; null when there is none. */
function stockItems(unit: KdcUnit, name: string): string[] | null {
  const entry = unit.compositions
    .flatMap((c) =>
      isObject(c.loadout) ? recordList(c.loadout.stock, 'loadout.stock', none) : []
    )
    .find((s) => s.model === name);
  if (!entry) return null;
  return recordList(entry.items, 'loadout.stock items', none).flatMap((i) =>
    Array.from({ length: Number(i.count) }, () => String(i.id))
  );
}

/** `gives` are the items the entry that names the model gives up, or caps. */
export type ModelOwner = (name: unknown, gives?: string[]) => string | null;

export function modelOwner(unit: KdcUnit, models: ModelType[], findings: Findings): ModelOwner {
  const rows = kdcModels(unit, 'models');
  const types = rowTypes(unit, models);
  const noted = new Set<string>();
  const unknown = new Set<string>();

  const rowFor = (name: string, gives: string[]): number | undefined => {
    const all = rows.map((_, i) => i);
    const numbered = /^(.*)#\d+$/.exec(name);
    if (numbered) {
      const items = stockItems(unit, name);
      const key = looseKey(modelName(numbered[1]));
      return all.find(
        (i) =>
          items !== null &&
          rowKey(rows[i]) === key &&
          defaultsOf(rows[i]).length === items.length &&
          holds(defaultsOf(rows[i]), items)
      );
    }
    const found = rowsNamed(rows, name);
    if (found.length < 2) return found[0];
    const starting = found.filter((i) => holds(defaultsOf(rows[i]), gives));
    if (starting.length === 1) return starting[0];
    if (!noted.has(name)) findings.note('model-rows-shared', 'wargear.structured', name);
    noted.add(name);
    return found[0];
  };

  return (name, gives = []) => {
    if (name === undefined) return null;
    let id: string | null = null;
    if (typeof name === 'string') {
      // With no rows the model list is a text source's, and its names are all there is.
      if (!rows.length)
        id = models.find((m) => m.keys.includes(looseKey(modelName(name))))?.id ?? null;
      else {
        const row = rowFor(name, gives);
        id = row === undefined ? null : types[row];
      }
    }
    if (id === null && !unknown.has(String(name))) {
      unknown.add(String(name));
      findings.note(
        'wargear-model-unknown',
        'wargear.structured',
        `no model type is called "${String(name)}"`
      );
    }
    return id;
  };
}
