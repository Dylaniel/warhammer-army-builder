/**
 * Wargear limits that change with the unit's own state (task 6.9c): pure functions over the
 * `limitModifiers` the parser reads from BSData (Sternguard's second special weapon at 10
 * models, a sergeant losing the melee option once a combi-weapon is taken). No React.
 *
 * The state is the unit's composition (model count per ModelGroup id) and its wargear counts
 * (per ModelGroup id, how many models took each option id). A `group` count is derived from
 * the options whose `groupId` is that group. Shapes and meaning: `src/types/army.ts`
 * (`LimitModifier`), `src/data/README.md`.
 */

import type {
  LimitCount,
  LimitModifier,
  LimitTest,
  LimitWhen,
  ModelGroup,
  Unit,
} from '@/types/army';

/** The unit's own state that limit rules read. */
export interface LimitContext {
  /** Models per ModelGroup id (the unit's composition). */
  composition: Record<string, number>;
  /** Per ModelGroup id, how many of its models took each option id. */
  wargear: Record<string, Record<string, number>>;
}

/** What `effectiveLimit` needs: the state plus the options of each ModelGroup (to derive group counts). */
export interface LimitEnv extends LimitContext {
  modelGroups: Record<string, Pick<ModelGroup, 'availableOptions'>>;
}

/** `record[id]` for an own property only: ids like "constructor" or "__proto__" find nothing. */
export const ownEntry = <T>(record: Record<string, T> | undefined, id: string): T | undefined =>
  record !== undefined && Object.prototype.hasOwnProperty.call(record, id) ? record[id] : undefined;

/** A count from the state: anything not a finite number at or above 0 counts as 0. */
export const countValue = (n: unknown): number =>
  typeof n === 'number' && Number.isFinite(n) && n > 0 ? n : 0;

const countOptions = (env: LimitEnv, modelGroupId: string, optionId: string): number =>
  countValue(ownEntry(ownEntry(env.wargear, modelGroupId), optionId));

/** The number a `LimitCount` stands for in the given state. Unknown ids count as 0. */
export const countOf = (count: LimitCount, env: LimitEnv): number => {
  if (count.kind === 'models') {
    const ids =
      count.modelGroupIds === undefined ? Object.keys(env.composition) : count.modelGroupIds;
    let total = 0;
    for (let i = 0; i < ids.length; i += 1) {
      total += countValue(ownEntry(env.composition, ids[i]));
    }
    return total;
  }
  if (count.kind === 'option') {
    let total = 0;
    for (let i = 0; i < count.refs.length; i += 1)
      total += countOptions(env, count.refs[i].modelGroupId, count.refs[i].optionId);
    return total;
  }
  let total = 0;
  for (let i = 0; i < count.refs.length; i += 1) {
    const group = ownEntry(env.modelGroups, count.refs[i].modelGroupId);
    if (group === undefined) continue;
    for (let o = 0; o < group.availableOptions.length; o += 1) {
      if (group.availableOptions[o].groupId === count.refs[i].groupId) {
        total += countOptions(env, count.refs[i].modelGroupId, group.availableOptions[o].id);
      }
    }
  }
  return total;
};

const compare = (test: LimitTest, value: number): boolean => {
  switch (test.op) {
    case 'atLeast':
      return value >= test.value;
    case 'atMost':
      return value <= test.value;
    case 'greaterThan':
      return value > test.value;
    case 'lessThan':
      return value < test.value;
    case 'equalTo':
      return value === test.value;
    case 'notEqualTo':
      return value !== test.value;
  }
};

/** Whether a condition holds in the given state. */
export const holds = (when: LimitWhen, env: LimitEnv): boolean => {
  if ('count' in when) return compare(when, countOf(when.count, env));
  if ('all' in when) return when.all.every((w) => holds(w, env));
  return when.any.some((w) => holds(w, env));
};

/**
 * The limit after its modifiers. Starts from `base` and applies the modifiers whose `field`
 * is `field`, in array order (BSData's order: a `set` after an `add` wins, an `add` after a
 * `set` adds to it). A modifier whose `when` is false is skipped. `set` replaces the value;
 * `add` adds `value`, times its `perCount` count when present. `add` on an absent base
 * (`null` / `undefined`: no limit) is ignored. The result is never below 0; `null` means no limit.
 */
export const effectiveLimit = (
  base: number | null | undefined,
  modifiers: LimitModifier[] | undefined,
  field: LimitModifier['field'],
  env: LimitEnv
): number | null => {
  let value: number | null = typeof base === 'number' && Number.isFinite(base) ? base : null;
  if (modifiers !== undefined) {
    for (let i = 0; i < modifiers.length; i += 1) {
      const mod = modifiers[i];
      if (mod.field !== field) continue;
      if (mod.when !== undefined && !holds(mod.when, env)) continue;
      if (mod.op === 'set') {
        value = mod.value;
      } else if (value !== null) {
        value += mod.perCount === undefined ? mod.value : mod.value * countOf(mod.perCount, env);
      }
    }
  }
  return value === null ? null : Math.max(0, value);
};

/** The unit's state as `effectiveLimit` reads it. A unit without `modelGroups` has no options. */
export const limitEnvOf = (unit: Pick<Unit, 'modelGroups'>, ctx: LimitContext): LimitEnv => ({
  composition: ctx.composition,
  wargear: ctx.wargear,
  modelGroups: unit.modelGroups === undefined ? {} : unit.modelGroups,
});

/** A ModelGroup's effective bounds: `minQuantity` / `maxQuantity` after its modifiers. */
export const effectiveModelBounds = (
  unit: Pick<Unit, 'modelGroups'>,
  modelGroupId: string,
  ctx: LimitContext
): { min: number; max: number } | undefined => {
  const group = ownEntry(unit.modelGroups, modelGroupId);
  if (group === undefined) return undefined;
  const env = limitEnvOf(unit, ctx);
  const min = effectiveLimit(group.minQuantity, group.limitModifiers, 'min', env);
  const max = effectiveLimit(group.maxQuantity, group.limitModifiers, 'max', env);
  return {
    min: min === null ? group.minQuantity : min,
    max: max === null ? group.maxQuantity : max,
  };
};

/** A choice group's effective `min` / `max` per model (`max: null` = no cap). */
export const effectiveGroupBounds = (
  unit: Pick<Unit, 'modelGroups'>,
  modelGroupId: string,
  groupId: string,
  ctx: LimitContext
): { min: number; max: number | null } | undefined => {
  const modelGroup = ownEntry(unit.modelGroups, modelGroupId);
  const group =
    modelGroup === undefined || modelGroup.wargearGroups === undefined
      ? undefined
      : modelGroup.wargearGroups.find((g) => g.id === groupId);
  if (group === undefined) return undefined;
  const env = limitEnvOf(unit, ctx);
  const min = effectiveLimit(group.min, group.limitModifiers, 'min', env);
  return {
    min: min === null ? group.min : min,
    max: effectiveLimit(group.max, group.limitModifiers, 'max', env),
  };
};

/**
 * An option's effective limits. `max` is the option's own cap (null when it has none beyond
 * its group's), `min` starts at 0, `unitMax` is the cap across the unit (null when none).
 * The option's group limits are separate: see `effectiveGroupBounds`.
 */
export const effectiveOptionLimits = (
  unit: Pick<Unit, 'modelGroups'>,
  modelGroupId: string,
  optionId: string,
  ctx: LimitContext
): { min: number; max: number | null; unitMax: number | null } | undefined => {
  const modelGroup = ownEntry(unit.modelGroups, modelGroupId);
  const option =
    modelGroup === undefined
      ? undefined
      : modelGroup.availableOptions.find((o) => o.id === optionId);
  if (option === undefined) return undefined;
  const env = limitEnvOf(unit, ctx);
  const min = effectiveLimit(0, option.limitModifiers, 'min', env);
  return {
    min: min === null ? 0 : min,
    max: effectiveLimit(option.max, option.limitModifiers, 'max', env),
    unitMax: effectiveLimit(option.unitMax, option.limitModifiers, 'unitMax', env),
  };
};
