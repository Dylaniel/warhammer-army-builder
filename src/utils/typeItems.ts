/**
 * The items of a model type (task 8.03; design 8.00 section 3): what one block of the type
 * screen lists. An item is identified by its normalised display name inside the type, so the
 * same weapon under different ids ("sternguard-bolt-rifle" carried, "weapon-option-sternguard-
 * bolt-rifle" offered) is one item. This module reads the datasheet only: which items a type has,
 * what each is made of, how each can be changed (its providers) and how to count it in a state.
 * `typeWargear.ts` turns that into the view and the clicks. Pure, no React.
 */

import type { ModelGroup, Unit, WargearOption } from '@/types/army';
import { itemKeyOf } from './itemPrice';
import { getBaseMember, getModelTypes } from './modelTypes';
import type { ModelType } from './modelTypes';
import { ownEntry } from './wargearLimits';
import { countAt, modelsOf } from './wargearSelection';
import type { WargearCounts } from './wargearSelection';

export { itemKeyOf };

/**
 * - `fixed`: every member carries it and no option touches it; nothing can change it.
 * - `default`: derived (the base's own item, a choice group's default): it follows the other picks.
 * - `option`: something can change it (an option to pick, or a member that carries it).
 * - `label`: a pseudo-item named by a member's loadout tail, for a member no real item identifies.
 */
export type TypeItemClass = 'fixed' | 'default' | 'option' | 'label';

/** How one more copy of an item can arrive. */
export type ItemProvider =
  /** Pick option `option` on `member` (taking a model from the base first when the member needs one). */
  | { kind: 'option'; member: ModelGroup; option: WargearOption }
  /** Move a model from the base into `member`, which carries the item (equipped, or by its name). */
  | { kind: 'move'; member: ModelGroup };

export interface ItemModel {
  key: string;
  /** The first display name seen for the item. */
  name: string;
  itemClass: TypeItemClass;
  /** Members that carry it as unreplaced equipment. */
  equippedBy: ModelGroup[];
  /** Every option of every member that names it, default or not. */
  options: { member: ModelGroup; option: WargearOption }[];
  /** For a label item: the member it names. */
  labelOf?: ModelGroup;
  /** Ways to add one, in the order they are tried (narrowest member first). */
  providers: ItemProvider[];
}

const equippedName = (group: ModelGroup, id: string): string =>
  ownEntry(group.wargearNames, id) ?? id.replace(/-/g, ' ');

/** Equipped ids a choice group stands in for are carried by its default option instead. */
const unreplacedEquipped = (group: ModelGroup): string[] => {
  const replaced = new Set<string>();
  (group.wargearGroups ?? []).forEach((g) => (g.replaces ?? []).forEach((id) => replaced.add(id)));
  return group.equippedWargear.filter((id) => !replaced.has(id));
};

const isDefaultOption = (group: ModelGroup, option: WargearOption): boolean =>
  (group.wargearGroups ?? []).some(
    (g) => g.id === option.groupId && g.defaultOptionIds.includes(option.id)
  );

const optionDisplayName = (option: WargearOption): string => option.name ?? option.description;

/** The loadout tail of a member's name: " w/ X", " with X", a trailing "(X)", or a loadout name. */
export const loadoutTail = (group: ModelGroup, type: ModelType): string => {
  const name = group.name.trim();
  const withTail = name.match(/\s+(?:w\/\s*|with\s+)(.+)$/i);
  if (withTail !== null) return withTail[1].trim();
  const parens = name.match(/\(([^)]+)\)\s*$/);
  if (parens !== null) return parens[1].trim();
  return itemKeyOf(name) === itemKeyOf(type.name) ? '' : name;
};

/** The item keys a member has: unreplaced equipped items and every option it offers. */
const memberKeys = (group: ModelGroup): Set<string> => {
  const keys = new Set<string>();
  unreplacedEquipped(group).forEach((id) => keys.add(itemKeyOf(equippedName(group, id))));
  group.availableOptions.forEach((o) => keys.add(itemKeyOf(optionDisplayName(o))));
  return keys;
};

const sameSet = (a: Set<string>, b: Set<string>): boolean =>
  a.size === b.size && Array.from(a).every((k) => b.has(k));

/**
 * The type's items, in the order they appear (fixed, default, option, then label), each with its
 * providers. Items nothing can ever add and no member carries are still listed (a count of 0).
 */
export const buildItems = (unit: Unit, type: ModelType): ItemModel[] => {
  const base = getBaseMember(unit, type);
  const byKey = new Map<string, ItemModel>();
  const order: ItemModel[] = [];
  const entry = (name: string): ItemModel => {
    const key = itemKeyOf(name);
    let found = byKey.get(key);
    if (found === undefined) {
      found = { key, name, itemClass: 'default', equippedBy: [], options: [], providers: [] };
      byKey.set(key, found);
      order.push(found);
    }
    return found;
  };
  type.members.forEach((member) => {
    unreplacedEquipped(member).forEach((id) =>
      entry(equippedName(member, id)).equippedBy.push(member)
    );
    member.availableOptions.forEach((option) =>
      entry(optionDisplayName(option)).options.push({ member, option })
    );
  });

  // Labels: a non-base member that no real item identifies is named by its loadout tail.
  const keysOf = new Map<ModelGroup, Set<string>>();
  type.members.forEach((m) => keysOf.set(m, memberKeys(m)));
  const baseKeys = keysOf.get(base) ?? new Set<string>();
  const seenTails: string[] = [];
  type.members.forEach((member) => {
    const tail = loadoutTail(member, type);
    const tailKey = itemKeyOf(tail);
    const earlier = seenTails.indexOf(tailKey) >= 0;
    if (tailKey !== '') seenTails.push(tailKey);
    if (member === base || tailKey === '' || earlier || byKey.has(tailKey)) return;
    const mine = keysOf.get(member) ?? new Set<string>();
    const others = type.members.filter((m) => m !== member);
    const identified = Array.from(mine).some((k) => !others.some((o) => keysOf.get(o)?.has(k)));
    if (identified) return;
    const subsetOfBase = Array.from(mine).every((k) => baseKeys.has(k));
    const twin = others.some((o) => sameSet(keysOf.get(o) ?? new Set<string>(), mine));
    if (!subsetOfBase && !twin) return;
    const label = entry(tail);
    label.labelOf = member;
  });

  const carriedByBase = (key: string): boolean =>
    unreplacedEquipped(base).some((id) => itemKeyOf(equippedName(base, id)) === key) ||
    base.availableOptions.some(
      (o) => isDefaultOption(base, o) && itemKeyOf(optionDisplayName(o)) === key
    );

  order.forEach((item) => {
    const providers: ItemProvider[] = [];
    item.options.forEach(({ member, option }) => {
      if (!isDefaultOption(member, option)) providers.push({ kind: 'option', member, option });
    });
    item.equippedBy.forEach((member) => {
      const listed = providers.some((p) => p.kind === 'move' && p.member === member);
      if (member !== base && !carriedByBase(item.key) && !listed) {
        providers.push({ kind: 'move', member });
      }
    });
    if (item.labelOf !== undefined) providers.push({ kind: 'move', member: item.labelOf });
    const rank = (p: ItemProvider): number => keysOf.get(p.member)?.size ?? 0;
    const index = (p: ItemProvider): number => type.members.indexOf(p.member);
    item.providers = providers
      .map((p, i) => ({ p, i }))
      .sort((a, b) => rank(a.p) - rank(b.p) || index(a.p) - index(b.p) || a.i - b.i)
      .map(({ p }) => p);

    if (item.labelOf !== undefined && item.equippedBy.length === 0 && item.options.length === 0) {
      item.itemClass = 'label';
    } else if (providers.length > 0) {
      item.itemClass = 'option';
    } else if (
      item.options.length === 0 &&
      new Set(item.equippedBy).size === type.members.length &&
      type.members.length > 0
    ) {
      item.itemClass = 'fixed';
    } else {
      item.itemClass = 'default';
    }
  });

  const rankOf: Record<TypeItemClass, number> = { fixed: 0, default: 1, option: 2, label: 3 };
  return order
    .map((item, i) => ({ item, i }))
    .sort((a, b) => rankOf[a.item.itemClass] - rankOf[b.item.itemClass] || a.i - b.i)
    .map(({ item }) => item);
};

/**
 * How many copies of the item the type carries in the state: the models of every member that
 * carries it as unreplaced equipment, plus the effective counts (derived defaults and stored
 * picks, in `effective`) of every option that names it, plus the models of a label's member.
 */
export const countItem = (
  item: ItemModel,
  composition: Record<string, number>,
  effective: WargearCounts
): number => {
  let n = 0;
  item.equippedBy.forEach((m) => {
    n += modelsOf(composition, m.id);
  });
  item.options.forEach(({ member, option }) => {
    n += countAt(effective, member.id, option.id);
  });
  if (item.labelOf !== undefined) n += modelsOf(composition, item.labelOf.id);
  return n;
};

/**
 * Copies of each item the whole unit carries, by item key: `countItem` over the items of every
 * model type, so the numbers are the ones the type screen shows. `effective` is
 * `effectiveWargear` of the same composition. Pricing reads it (`calculateUnitWargearPoints`).
 */
export const countUnitItems = (
  unit: Unit,
  composition: Record<string, number>,
  effective: WargearCounts
): Map<string, number> => {
  const counts = new Map<string, number>();
  getModelTypes(unit).forEach((type) => {
    buildItems(unit, type).forEach((item) => {
      const n = countItem(item, composition, effective);
      if (n > 0) counts.set(item.key, (counts.get(item.key) ?? 0) + n);
    });
  });
  return counts;
};
