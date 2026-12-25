// Structured wargear from 40kdc (the only source with it), and the rules in it that the app's
// ModelGroup / WargearChoiceGroup / LimitModifier shape cannot express.

import { isObject, listOf, recordList, stringList } from '../json';
import type { Discard, JsonObject } from '../json';
import type { KdcUnit } from '../kdc';
import { sorted } from '../text';
import type { Findings } from './findings';
import type { ModelType } from './models';
import { cleanName, looseKey } from './notation';
import { defaultsOf, modelOwner, rowTypes, sharedTypes } from './modelRows';
import type { ModelOwner } from './modelRows';
import { kdcModels } from './fromKdc';

export interface ItemCount {
  itemId: string;
  count: number;
}

export interface Option {
  id: string;
  /** null: any model of the unit. */
  modelId: string | null;
  replaces: string[];
  /** Each entry is one thing that can be taken: the items it gives. */
  choices: string[][];
  /** 40kdc's `model_constraint` without the model name. */
  constraint: JsonObject;
}

export interface Limit {
  modelId: string | null;
  /** `perChoice`: how often one choice may be taken. */
  breakpoints: { models: number; choices: number; perChoice?: number }[];
  choices: ItemCount[][];
}

/** A row whose every widget for an item is a checkbox carries at most `count` copies of it. */
export interface ItemCap {
  /** null: the unit's own row. */
  modelId: string | null;
  itemId: string;
  count: number;
  /** Whether `count` is for each model of the row. */
  perModel: boolean;
}

export interface Budget {
  itemIds: string[];
  count: number;
  /** 0: `count` for the unit, whatever its size. */
  perModels: number;
  /** A second limit of the same form, on the copies of any one item. */
  duplicateLimit?: number;
}

/** One whole-model loadout a model row may take. */
export interface Variant {
  modelId: string | null;
  name: string;
  /** All that one model carries. */
  items: ItemCount[];
  maxCount?: number;
}

export interface VariantBudget {
  modelId: string | null;
  variants: string[];
  count: number;
  perModels: number;
  scope: 'unit' | 'model-row';
  stepped: boolean;
}

export interface StructuredWargear {
  items: { id: string; name: string; kind: 'weapon' | 'wargear'; weapons: string[] }[];
  defaults: { modelId: string; items: ItemCount[] }[];
  options: Option[];
  slots: {
    modelId: string | null;
    picks: number;
    repeats: boolean;
    alternate: boolean;
    choices: ItemCount[][];
  }[];
  limits: Limit[];
  uniform: { modelId: string | null; choices: { substitute: boolean; items: ItemCount[] }[] }[];
  itemCaps: ItemCap[];
  budgets: Budget[];
  variants: Variant[];
  variantBudgets: VariantBudget[];
}

export interface Inexpressible {
  reason: string;
  rule: Option | Limit | VariantBudget | StructuredWargear['uniform'][number] | Option[];
}

/**
 * The item ids in every place of the structured wargear that holds one (FORMAT.md, line 5). This
 * is the only list of those places: a new one belongs here. `modelId`, the weapon ids of `items`
 * and the variant names of a variant budget are not item ids.
 */
function itemIdsUsed(wargear: StructuredWargear): string[] {
  const of = (counts: ItemCount[]): string[] => counts.map((c) => c.itemId);
  return [
    ...wargear.defaults.flatMap((d) => of(d.items)),
    ...wargear.options.flatMap((o) => [...o.replaces, ...o.choices.flat()]),
    ...[...wargear.slots, ...wargear.limits].flatMap((r) => of(r.choices.flat())),
    ...wargear.uniform.flatMap((u) => u.choices.flatMap((c) => of(c.items))),
    ...wargear.itemCaps.map((c) => c.itemId),
    ...wargear.budgets.flatMap((b) => b.itemIds),
    ...wargear.variants.flatMap((v) => of(v.items)),
  ];
}

/** The item ids the structured wargear uses that are none of its `items`, each once. */
export function unlistedItemIds(wargear: StructuredWargear): string[] {
  const listed = new Set(wargear.items.map((i) => i.id));
  return sorted(new Set(itemIdsUsed(wargear).filter((id) => !listed.has(id))));
}

const counted = (ids: string[]): ItemCount[] => {
  const counts = new Map<string, number>();
  for (const id of ids) counts.set(id, (counts.get(id) ?? 0) + 1);
  return Array.from(counts, ([itemId, count]) => ({ itemId, count }));
};

/** Each model type's starting item ids, repeats counted. */
export function kdcDefaults(unit: KdcUnit, models: ModelType[]): Map<string, string[]> {
  const out = new Map<string, string[]>();
  const types = rowTypes(unit, models);
  kdcModels(unit, 'models').forEach((row, index) => {
    const id = types[index];
    if (id !== null) out.set(id, defaultsOf(row));
  });
  return out;
}

/** Every item the unit's records name, with the name its own file gives it. */
export function kdcItems(
  unit: KdcUnit
): { id: string; name: string; kind: 'weapon' | 'wargear' }[] {
  const of = (rows: JsonObject[], kind: 'weapon' | 'wargear') =>
    rows.map((r) => ({ id: String(r.id), name: cleanName(String(r.name)), kind }));
  return [...of(unit.weapons, 'weapon'), ...of(unit.wargear, 'wargear')];
}

/** Each id once: where its weapons and its wargear both have one, the weapon's record. */
const onceEach = <T extends { id: string }>(items: T[]): T[] =>
  items.filter((item, at) => items.findIndex((other) => other.id === item.id) === at);

/** `{[key]: n}` when the source has the value, else nothing. */
const optional = <K extends string>(key: K, value: unknown): Partial<Record<K, number>> =>
  (value === undefined || value === null ? {} : { [key]: Number(value) }) as Partial<
    Record<K, number>
  >;

/**
 * The slots and item caps 40kdc writes under a plain name several rows share, with the model
 * types of those rows. The unit file gives each to one of them; the comparison counts it for all.
 */
export type SharedRows = ReadonlyMap<object, string[]>;

/** Records an entry written under `name`, when that name is shared. */
type Under = <T extends object>(name: unknown, entry: T) => T;

/** The items a loadout's rows limit by offering only checkboxes (FORMAT.md "Wargear"). */
function itemCapsOf(
  loadout: JsonObject,
  owner: ModelOwner,
  under: Under,
  discard: Discard
): ItemCap[] {
  const options = recordList(loadout.options, 'loadout.options', discard);
  const stock = recordList(loadout.stock, 'loadout.stock', discard);
  const rowOf = (record: JsonObject): string | null =>
    typeof record.model === 'string' ? looseKey(record.model) : null;
  const widgets = new Map<string, JsonObject[]>();
  for (const option of options) {
    const key = JSON.stringify([rowOf(option), option.id]);
    widgets.set(key, [...(widgets.get(key) ?? []), option]);
  }
  return Array.from(widgets.values())
    .filter((group) => group.every((o) => o.input === 'checkbox'))
    .map((group) => {
      const [{ id, model }] = group;
      const row = rowOf(group[0]);
      const mine = stock.filter((s) => rowOf(s) === row);
      const copies = mine
        .flatMap((s) => recordList(s.items, 'loadout.stock items', discard))
        .filter((i) => i.id === id)
        .reduce((sum, i) => sum + Number(i.count), 0);
      const perModel =
        row !== null &&
        (mine.some((s) => s.individual === true) ||
          (mine.reduce((sum, s) => sum + Number(s.models), 0) <= 1 &&
            options
              .filter((o) => rowOf(o) === row && Number(o.default) > 0)
              .every((o) => o.input === 'checkbox')));
      return under(model, {
        modelId: owner(model, [String(id)]),
        itemId: String(id),
        count: Math.max(group.length, copies),
        perModel,
      });
    });
}

export function structuredWargear(
  unit: KdcUnit,
  models: ModelType[],
  weaponsOfItem: ReadonlyMap<string, string[]>,
  findings: Findings,
  discard: Discard,
  /** Filled with the slots and item caps written under a shared name. */
  shared = new Map<object, string[]>()
): StructuredWargear {
  const owner = modelOwner(unit, models, findings);
  const sharing = sharedTypes(unit, models);
  const under: Under = (name, entry) => {
    const ids = sharing(name);
    if (ids) shared.set(entry, ids);
    return entry;
  };
  const types = rowTypes(unit, models);
  const items = (value: unknown): ItemCount[] =>
    recordList(value, 'items', discard).map((i) => ({
      itemId: String(i.id),
      count: Number(i.count),
    }));
  const groups = (value: unknown): ItemCount[][] => listOf(value, 'choices', discard).map(items);
  const loadouts = unit.compositions.map((c) => c.loadout).filter(isObject);
  const rows = (key: string): JsonObject[] =>
    loadouts.flatMap((l) => recordList(l[key], `loadout.${key}`, discard));

  const options = unit.wargearOptions.map((o): Option => {
    const constraint = isObject(o.model_constraint) ? o.model_constraint : {};
    const { model_name, ...rest } = constraint;
    const gives =
      o.replacement_choice === undefined
        ? [o.replacement]
        : listOf(o.replacement_choice, 'replacement_choice', discard);
    return {
      id: String(o.id),
      modelId: owner(model_name, stringList(o.replaces, 'replaces', discard)),
      replaces: stringList(o.replaces, 'replaces', discard),
      choices: gives.map((g) => stringList(g, 'replacement', discard)),
      constraint: rest,
    };
  });

  const modelRows = kdcModels(unit, 'models');

  return {
    items: onceEach(kdcItems(unit)).map((i) => ({
      ...i,
      weapons: weaponsOfItem.get(i.id) ?? [],
    })),
    defaults: Array.from(kdcDefaults(unit, models), ([id, ids]) => ({
      modelId: id,
      items: counted(ids),
    })),
    options,
    slots: rows('slots').map((s) =>
      under(s.model, {
        modelId: owner(s.model),
        picks: Number(s.picks),
        repeats: s.repeats === true,
        alternate: s.alternate === true,
        choices: groups(s.choices),
      })
    ),
    limits: rows('limits').map((l) => ({
      modelId: owner(l.model),
      breakpoints: recordList(l.breakpoints, 'breakpoints', discard).map((b) => ({
        models: Number(b.models),
        choices: Number(b.choices),
        ...optional('perChoice', b.per_choice),
      })),
      choices: groups(l.choices),
    })),
    uniform: rows('uniform').map((u) => ({
      modelId: owner(u.model),
      choices: recordList(u.choices, 'uniform choices', discard).map((c) => ({
        substitute: c.substitute === true,
        items: items(c.items),
      })),
    })),
    itemCaps: loadouts.flatMap((l) => itemCapsOf(l, owner, under, discard)),
    budgets: recordList(unit.record.wargear_budgets, 'wargear_budgets', discard).map((b) => ({
      itemIds: stringList(b.items, 'budget items', discard),
      count: Number(b.count),
      perModels: Number(b.per_models),
      ...optional('duplicateLimit', b.duplicate_limit),
    })),
    variants: modelRows.flatMap((row, index) =>
      recordList(row.loadout_variants, 'loadout_variants', discard).map((v) => ({
        modelId: types[index],
        name: cleanName(String(v.name)),
        items: counted(stringList(v.weapon_ids, 'variant weapon_ids', discard)),
        ...optional('maxCount', v.max_count),
      }))
    ),
    variantBudgets: modelRows.flatMap((row, index) =>
      recordList(row.loadout_variant_budgets, 'loadout_variant_budgets', discard).map((b) => ({
        modelId: types[index],
        variants: stringList(b.variant_names, 'variant_names', discard).map(cleanName),
        count: Number(b.count),
        perModels: Number(b.per_models),
        scope: b.scope === 'model-row' ? ('model-row' as const) : ('unit' as const),
        stepped: b.stepped === true,
      }))
    ),
  };
}

const KNOWN_CONSTRAINTS = ['any_number', 'per_n_models', 'max_count'];

export function inexpressible(wargear: StructuredWargear): Inexpressible[] {
  const out: Inexpressible[] = [];
  for (const limit of wargear.limits) {
    if (limit.choices.length > 1)
      out.push({ reason: 'one cap shared by several choices', rule: limit });
  }
  for (const budget of wargear.variantBudgets) {
    if (budget.variants.length > 1)
      out.push({ reason: 'one cap shared by several choices', rule: budget });
  }
  for (const rule of wargear.uniform)
    out.push({ reason: 'all models must take the same choice', rule });
  for (const option of wargear.options) {
    if ([option.replaces, ...option.choices].some((ids) => new Set(ids).size < ids.length))
      out.push({ reason: 'more than one copy of an item moves at once', rule: option });
    const unknown = Object.keys(option.constraint).filter((k) => !KNOWN_CONSTRAINTS.includes(k));
    if (unknown.length)
      out.push({ reason: `unread condition: ${unknown.join(', ')}`, rule: option });
  }
  const overlapping = wargear.options.filter((a) =>
    wargear.options.some(
      (b) =>
        a !== b &&
        a.modelId === b.modelId &&
        a.replaces.some((id) => b.replaces.includes(id)) &&
        JSON.stringify([...a.replaces].sort()) !== JSON.stringify([...b.replaces].sort())
    )
  );
  if (overlapping.length)
    out.push({ reason: 'swaps that give up overlapping but different items', rule: overlapping });
  return out;
}
