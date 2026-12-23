/**
 * Model types (task 8.03; design `tasks/designs/8.00-wargear-by-model-type.md`): the ModelGroups
 * of a unit that are one kind of model on the printed datasheet ("Sternguard Veteran w/ Bolt
 * Rifle", "... w/ Special Weapon" and "... w/ Combi-weapon" are one type). The parser writes
 * `typeId` / `typeName` on every ModelGroup (task 8.02); a group without `typeId` (a fixture, old
 * data) is its own type, so everything here works on any datasheet. Pure, no React.
 *
 * `category` ('leader' / 'follower') is not used: it stays what `getDisplayStats` reads. What
 * the old leader/main split meant is the type's kind, from the point tiers.
 */

import type { ModelGroup, Unit } from '@/types/army';
import { getUsableTiers } from './pointTiers';
import { ownEntry } from './wargearLimits';

export interface ModelType {
  /** The members' `typeId`; for a group without one, the group's own id. */
  id: string;
  name: string;
  /** The ModelGroups of the type, in data order. */
  members: ModelGroup[];
}

/**
 * - `oneModel`: min = max = 1 over the priced tiers (a sergeant, a character, a vehicle).
 * - `optionalOne`: min 0, max 1 (Corsair Voidscarred's Shade Runner).
 * - `fixed`: min = max above 1 (the Battle Sisters type, any type of a one-tier unit).
 * - `pool`: anything else; its total can change.
 */
export type ModelTypeKind = 'oneModel' | 'optionalOne' | 'fixed' | 'pool';

const realTypeId = (group: ModelGroup): string | undefined =>
  typeof group.typeId === 'string' && group.typeId !== '' ? group.typeId : undefined;

/** The unit's model types in data order. A group without `typeId` is its own type. */
export const getModelTypes = (unit: Pick<Unit, 'modelGroups'>): ModelType[] => {
  const groups = unit.modelGroups === undefined ? [] : Object.values(unit.modelGroups);
  const realIds = new Set<string>();
  groups.forEach((group) => {
    const id = realTypeId(group);
    if (id !== undefined) realIds.add(id);
  });
  const types: ModelType[] = [];
  const byId = new Map<string, ModelType>();
  groups.forEach((group) => {
    const real = realTypeId(group);
    // A fallback type keeps the group's id unless a real type already uses it.
    const id = real ?? (realIds.has(group.id) ? `${group.id}-group` : group.id);
    const found = byId.get(id);
    if (found !== undefined) {
      found.members.push(group);
      return;
    }
    const name =
      real !== undefined && typeof group.typeName === 'string' && group.typeName !== ''
        ? group.typeName
        : group.name;
    const type: ModelType = { id, name, members: [group] };
    byId.set(id, type);
    types.push(type);
  });
  return types;
};

/** The type with this id, or `undefined`. */
export const findModelType = (
  unit: Pick<Unit, 'modelGroups'>,
  typeId: string
): ModelType | undefined => getModelTypes(unit).find((type) => type.id === typeId);

/** The type that holds this ModelGroup id. */
export const typeOfGroup = (
  unit: Pick<Unit, 'modelGroups'>,
  modelGroupId: string
): ModelType | undefined =>
  getModelTypes(unit).find((type) => type.members.some((member) => member.id === modelGroupId));

/**
 * The type's fewest and most models over the unit's priced tiers (the sum of its members' tier
 * counts, per tier). A unit without usable tiers falls back to the members' own minimums and
 * maximums.
 */
export const getModelTypeTotals = (unit: Unit, type: ModelType): { min: number; max: number } => {
  const tiers = getUsableTiers(unit);
  if (tiers.length === 0) {
    return {
      min: type.members.reduce((sum, m) => sum + m.minQuantity, 0),
      max: type.members.reduce((sum, m) => sum + m.maxQuantity, 0),
    };
  }
  let min = Infinity;
  let max = 0;
  tiers.forEach((tier) => {
    const total = type.members.reduce((sum, m) => {
      const n = ownEntry(tier.composition, m.id);
      return sum + (typeof n === 'number' ? n : 0);
    }, 0);
    min = Math.min(min, total);
    max = Math.max(max, total);
  });
  return { min, max };
};

export const getModelTypeKind = (unit: Unit, type: ModelType): ModelTypeKind => {
  const { min, max } = getModelTypeTotals(unit, type);
  if (min === 1 && max === 1) return 'oneModel';
  if (min === 0 && max === 1) return 'optionalOne';
  if (min === max && min > 1) return 'fixed';
  return 'pool';
};

/**
 * A member with nothing it must be asked: no choice group that is required (`min` of 1 or more)
 * and has no default. A plain member can hold models without the user choosing anything.
 */
export const isPlainMember = (group: ModelGroup): boolean =>
  !(group.wargearGroups ?? []).some((g) => g.min >= 1 && g.defaultOptionIds.length === 0);

/** The most models of the group that any priced tier has (0 when no tier names it). */
const tierPeak = (unit: Unit, group: ModelGroup): number =>
  getUsableTiers(unit).reduce((max, tier) => {
    const n = ownEntry(tier.composition, group.id);
    return typeof n === 'number' ? Math.max(max, n) : max;
  }, 0);

/**
 * The type's members in tier-priority order: the plain members with the most models in a tier
 * first (ties in data order); when no plain member is in any tier, by `maxQuantity` instead.
 * Non-plain members follow in data order. The first plain member is the base.
 */
export const getMemberPriority = (unit: Unit, type: ModelType): ModelGroup[] => {
  const plain = type.members.filter(isPlainMember);
  const byTier = plain.some((m) => tierPeak(unit, m) > 0);
  const key = (m: ModelGroup): number => (byTier ? tierPeak(unit, m) : m.maxQuantity);
  const index = (m: ModelGroup): number => type.members.indexOf(m);
  const sorted = [...plain].sort((a, b) => key(b) - key(a) || index(a) - index(b));
  return [...sorted, ...type.members.filter((m) => !isPlainMember(m))];
};

/**
 * The base member (design 8.00 section 3.5): the plain member with the largest total over the
 * tiers, ties by data order; with none in a tier, the largest `maxQuantity`. A type without a
 * plain member (a sergeant who must choose a weapon) has its first member as base.
 */
export const getBaseMember = (unit: Unit, type: ModelType): ModelGroup =>
  getMemberPriority(unit, type)[0];
