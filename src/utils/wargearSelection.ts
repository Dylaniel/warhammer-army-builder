/**
 * What a unit's wargear choices mean (task 6.9b): pure functions over a datasheet's model
 * groups, the unit's composition (models per ModelGroup id) and the stored picks. No React.
 * `wargearLimits.ts` (6.9c) says what the limits are; this module says what is carried, what
 * may change and what is wrong. The semantics, in one place:
 *
 * - **Stored picks** (`Unit.wargear`): per ModelGroup id, per option id, how many of the
 *   user's choices sit on that option, beyond the defaults. Zero counts are not kept.
 * - **Defaults are derived, never stored.** Each model of a choice group with a default carries
 *   one copy of each time an option is listed as a default (`defaultOptionIds`; an id listed twice
 *   is two copies). A single default listed once in a group with `min` above 1 is carried `min`
 *   times (BSData means that many copies; the data has no count: `defaultCopies`). The picks
 *   swapped in for a default (non-default options of that group) displace default copies, first
 *   default first. So defaults follow the model count by themselves. A group with no default
 *   (Battle Sisters' "Weapon") has none: its required slots stay unpicked.
 * - **A group its defaults fill** (`isFilledByDefaults`: it holds exactly what they come to,
 *   like every pick-one group with a default) has no room for extra copies, so a stored pick of
 *   a default option takes a derived copy's place, its own first and then another default's.
 *   That keeps a pick saved before the option was a default at one copy, and lets one default be
 *   traded for another copy of the other (two different weapons, taken as two of one). Stored
 *   default picks past what the group holds are not counted. Groups with room beyond their
 *   defaults are not affected: there a default pick is an extra copy.
 * - **Effective state** = derived defaults + stored picks, only for ModelGroups that currently
 *   have models (a group at 0 models counts nothing, but its stored picks stay for later). This
 *   is the `wargear` handed to `wargearLimits.ts`, so conditions count default picks too.
 * - **Counters respect every limit**: a "+" (or a select) is refused when the result would put
 *   the group over its effective `max` (per model, times the models; or, with `perModels`,
 *   `max` times the whole unit's models divided by `perModels`), the option over its own
 *   effective `max` (per model) or `unitMax` (whole unit, over every model group), judged in the
 *   state the click starts from. A default cannot be removed, only swapped for another option.
 * - **Never block, warn**: counts that another change pushed over a limit are kept, and
 *   `getWargearWarnings` names them, with every required choice still unpicked.
 *
 * An option's own effective `min` is not enforced (the data has it only on Cthonian Beserks'
 * squad weapons, which their group's default and minimum already cover).
 */

import type { ModelGroup, Unit, WargearChoiceGroup, WargearOption } from '@/types/army';
import { getItemPrice, itemKeyOf } from './itemPrice';
import { countValue, effectiveGroupBounds, effectiveOptionLimits, ownEntry } from './wargearLimits';
import type { LimitContext } from './wargearLimits';

/** Per ModelGroup id, per option id, how many models took the option. */
export type WargearCounts = Record<string, Record<string, number>>;

/** What the functions need of a unit: its datasheet's model groups and item prices. */
export type WargearSheet = Pick<Unit, 'modelGroups' | 'wargearPoints'>;

const groupEntries = (unit: WargearSheet): [string, ModelGroup][] =>
  unit.modelGroups === undefined ? [] : Object.entries(unit.modelGroups);

/** Whole models in a ModelGroup (anything not a finite number at or above 0 counts as 0). */
export const modelsOf = (composition: Record<string, number>, modelGroupId: string): number =>
  Math.floor(countValue(ownEntry(composition, modelGroupId)));

const totalModels = (unit: WargearSheet, composition: Record<string, number>): number =>
  groupEntries(unit).reduce((sum, [id]) => sum + modelsOf(composition, id), 0);

const optionsOf = (modelGroup: ModelGroup, group: WargearChoiceGroup): WargearOption[] =>
  modelGroup.availableOptions.filter((option) => option.groupId === group.id);

const optionName = (option: WargearOption): string => option.name ?? option.description;

/** The count stored under a ModelGroup and option id (0 for anything that is not a count). */
export const countAt = (
  counts: WargearCounts | undefined,
  modelGroupId: string,
  optionId: string
): number => Math.floor(countValue(ownEntry(ownEntry(counts, modelGroupId), optionId)));

/**
 * How many copies of its default one model of the group carries: `min` when the group has a
 * single default and `min` is above 1 (Wraithlord "Arm Weapons" 2/2), otherwise 1. A default
 * whose option has its own `max` carries no more than that (Boss Nob's smash hammer is 1 in a
 * 2/2 group): the rest of the minimum is a choice the data doesn't name, so it stays unpicked
 * and is warned about.
 */
export const defaultCopies = (group: WargearChoiceGroup, options: WargearOption[]): number => {
  if (group.defaultOptionIds.length !== 1 || group.min <= 1) return 1;
  const option = options.find((o) => o.id === group.defaultOptionIds[0]);
  const optionMax = option?.max;
  return typeof optionMax === 'number' && optionMax >= 1
    ? Math.min(group.min, optionMax)
    : group.min;
};

/** Copies of each distinct default one model of the group carries, in data order. */
const defaultsPerModel = (
  group: WargearChoiceGroup,
  options: WargearOption[]
): Map<string, number> => {
  const each = defaultCopies(group, options);
  const result = new Map<string, number>();
  group.defaultOptionIds.forEach((id) => {
    if (options.some((option) => option.id === id)) result.set(id, (result.get(id) ?? 0) + each);
  });
  return result;
};

/**
 * Whether the group's defaults fill it: it holds exactly what they come to per model, so there
 * is no room for a copy that doesn't take a default's place. Never when a rule can change its
 * `max`, or with `perModels`.
 */
export const isFilledByDefaults = (
  group: WargearChoiceGroup,
  options: WargearOption[]
): boolean => {
  if (group.defaultOptionIds.length === 0 || group.perModels !== undefined) return false;
  if ((group.limitModifiers ?? []).some((m) => m.field === 'max')) return false;
  let held = 0;
  defaultsPerModel(group, options).forEach((n) => (held += n));
  return group.max === held;
};

/** One default option of a group: its derived copies, and the stored picks on it that count. */
interface DefaultSlot {
  id: string;
  derived: number;
  picked: number;
}

/** The defaults of one choice group of a ModelGroup with `models` models, after the stored picks. */
const defaultSlots = (
  group: WargearChoiceGroup,
  options: WargearOption[],
  models: number,
  picks: WargearCounts | undefined,
  modelGroupId: string
): DefaultSlot[] => {
  const slots: DefaultSlot[] = [];
  defaultsPerModel(group, options).forEach((each, id) => {
    slots.push({ id, derived: each * models, picked: countAt(picks, modelGroupId, id) });
  });
  // Picks swapped in for the defaults: every stored pick of the group that is not a default.
  let displaced = options
    .filter((option) => !group.defaultOptionIds.includes(option.id))
    .reduce((sum, option) => sum + countAt(picks, modelGroupId, option.id), 0);
  const filled = isFilledByDefaults(group, options);
  if (filled) {
    let free = Math.max(0, (group.max ?? 0) * models - displaced);
    slots.forEach((slot) => {
      slot.picked = Math.min(slot.picked, free);
      free -= slot.picked;
    });
  }
  /** Takes up to `n` derived copies from the slot; returns what is left of `n`. */
  const take = (slot: DefaultSlot, n: number): number => {
    const taken = Math.min(slot.derived, n);
    slot.derived -= taken;
    return n - taken;
  };
  slots.forEach((slot) => (displaced = take(slot, displaced)));
  if (filled) {
    let extra = 0;
    slots.forEach((slot) => (extra += take(slot, slot.picked)));
    slots.forEach((slot) => (extra = take(slot, extra)));
  }
  return slots;
};

/** Effective copies of each option of one choice group, by option id. */
const choiceCounts = (
  group: WargearChoiceGroup,
  options: WargearOption[],
  models: number,
  picks: WargearCounts | undefined,
  modelGroupId: string
): Map<string, number> => {
  const counts = new Map<string, number>();
  options.forEach((option) => counts.set(option.id, countAt(picks, modelGroupId, option.id)));
  defaultSlots(group, options, models, picks, modelGroupId).forEach((slot) =>
    counts.set(slot.id, slot.derived + slot.picked)
  );
  return counts;
};

/** Copies of each default of each choice group: the carried loadout of the models now in the unit. */
export const derivedDefaults = (
  unit: WargearSheet,
  composition: Record<string, number>,
  picks: WargearCounts | undefined
): WargearCounts => {
  const result: WargearCounts = {};
  groupEntries(unit).forEach(([modelGroupId, modelGroup]) => {
    const models = modelsOf(composition, modelGroupId);
    if (models <= 0 || modelGroup.wargearGroups === undefined) return;
    const counts: Record<string, number> = {};
    modelGroup.wargearGroups.forEach((group) => {
      const options = optionsOf(modelGroup, group);
      defaultSlots(group, options, models, picks, modelGroupId).forEach((slot) => {
        if (slot.derived > 0) counts[slot.id] = (counts[slot.id] ?? 0) + slot.derived;
      });
    });
    if (Object.keys(counts).length > 0) result[modelGroupId] = counts;
  });
  return result;
};

/** Derived defaults plus the stored picks, for the ModelGroups that have models. The state limits read. */
export const effectiveWargear = (
  unit: WargearSheet,
  composition: Record<string, number>,
  picks: WargearCounts | undefined
): WargearCounts => {
  const result: WargearCounts = {};
  const defaults = derivedDefaults(unit, composition, picks);
  groupEntries(unit).forEach(([modelGroupId, modelGroup]) => {
    const models = modelsOf(composition, modelGroupId);
    if (models <= 0) return;
    const counts: Record<string, number> = { ...ownEntry(defaults, modelGroupId) };
    // Stored picks on a default, as far as they count (`defaultSlots`).
    const picked = new Map<string, number>();
    (modelGroup.wargearGroups ?? []).forEach((group) => {
      const options = optionsOf(modelGroup, group);
      defaultSlots(group, options, models, picks, modelGroupId).forEach((slot) =>
        picked.set(slot.id, slot.picked)
      );
    });
    modelGroup.availableOptions.forEach((option) => {
      const stored = picked.get(option.id) ?? countAt(picks, modelGroupId, option.id);
      if (stored > 0) counts[option.id] = (counts[option.id] ?? 0) + stored;
    });
    if (Object.keys(counts).length > 0) result[modelGroupId] = counts;
  });
  return result;
};

// ---------------------------------------------------------------------------
// Limits, in model counts
// ---------------------------------------------------------------------------

const ctxOf = (composition: Record<string, number>, effective: WargearCounts): LimitContext => ({
  composition,
  wargear: effective,
});

const groupTotal = (
  effective: WargearCounts,
  modelGroupId: string,
  options: WargearOption[]
): number => options.reduce((sum, option) => sum + countAt(effective, modelGroupId, option.id), 0);

/** The most picks the group allows now (`null`: no cap): `max` per model, or per block with `perModels`. */
const groupCap = (
  unit: WargearSheet,
  modelGroupId: string,
  group: WargearChoiceGroup,
  ctx: LimitContext
): number | null => {
  const bounds = effectiveGroupBounds(unit, modelGroupId, group.id, ctx);
  if (bounds === undefined || bounds.max === null) return null;
  if (typeof group.perModels === 'number' && group.perModels > 0) {
    return bounds.max * Math.floor(totalModels(unit, ctx.composition) / group.perModels);
  }
  return bounds.max * modelsOf(ctx.composition, modelGroupId);
};

/** The picks the group requires now: its effective `min` per model. */
const groupRequired = (
  unit: WargearSheet,
  modelGroupId: string,
  group: WargearChoiceGroup,
  ctx: LimitContext
): number => {
  const bounds = effectiveGroupBounds(unit, modelGroupId, group.id, ctx);
  return bounds === undefined ? 0 : bounds.min * modelsOf(ctx.composition, modelGroupId);
};

/** The option's own cap now (`null`: none beyond its group's): its effective `max` per model. */
const optionCap = (
  unit: WargearSheet,
  modelGroupId: string,
  option: WargearOption,
  ctx: LimitContext
): number | null => {
  const limits = effectiveOptionLimits(unit, modelGroupId, option.id, ctx);
  return limits === undefined || limits.max === null
    ? null
    : limits.max * modelsOf(ctx.composition, modelGroupId);
};

const optionUnitMax = (
  unit: WargearSheet,
  modelGroupId: string,
  option: WargearOption,
  ctx: LimitContext
): number | null => effectiveOptionLimits(unit, modelGroupId, option.id, ctx)?.unitMax ?? null;

/** Copies of an option id over every ModelGroup (the scope of `unitMax`). */
const unitTotal = (unit: WargearSheet, effective: WargearCounts, optionId: string): number =>
  groupEntries(unit).reduce((sum, [id]) => sum + countAt(effective, id, optionId), 0);

// ---------------------------------------------------------------------------
// Changes
// ---------------------------------------------------------------------------

/** `picks` without zero counts or empty ModelGroups; `undefined` when nothing is left. */
const pruned = (picks: WargearCounts): WargearCounts | undefined => {
  const result: WargearCounts = {};
  Object.entries(picks).forEach(([modelGroupId, counts]) => {
    const kept: Record<string, number> = {};
    Object.entries(counts).forEach(([optionId, count]) => {
      if (Number.isSafeInteger(count) && count >= 1) kept[optionId] = count;
    });
    if (Object.keys(kept).length > 0) result[modelGroupId] = kept;
  });
  return Object.keys(result).length > 0 ? result : undefined;
};

/** A copy of `picks` with one count replaced. */
const withCount = (
  picks: WargearCounts | undefined,
  modelGroupId: string,
  optionId: string,
  count: number
): WargearCounts | undefined => {
  const next: WargearCounts = {};
  Object.entries(picks ?? {}).forEach(([id, counts]) => {
    next[id] = { ...counts };
  });
  next[modelGroupId] = { ...ownEntry(next, modelGroupId), [optionId]: count };
  return pruned(next);
};

/**
 * In a group its defaults fill, `picks` with "one more of the default `optionId`" when adding
 * to its stored count alone changes nothing: the option is stored at what it should come to, and
 * the other defaults' stored picks give up the room, last default first.
 */
const raiseDefault = (
  group: WargearChoiceGroup,
  options: WargearOption[],
  models: number,
  picks: WargearCounts | undefined,
  modelGroupId: string,
  optionId: string
): WargearCounts | undefined => {
  const target = (choiceCounts(group, options, models, picks, modelGroupId).get(optionId) ?? 0) + 1;
  let next = withCount(picks, modelGroupId, optionId, target);
  let room = (group.max ?? 0) * models - target;
  options.forEach((option) => {
    if (!group.defaultOptionIds.includes(option.id)) {
      room -= countAt(picks, modelGroupId, option.id);
    }
  });
  Array.from(defaultsPerModel(group, options).keys()).forEach((id) => {
    if (id === optionId) return;
    const kept = Math.max(0, Math.min(countAt(picks, modelGroupId, id), room));
    next = withCount(next, modelGroupId, id, kept);
    room -= kept;
  });
  return next;
};

/** Whether the group's effective counts are the same in both states. */
const sameChoice = (a: Map<string, number>, b: Map<string, number>): boolean =>
  Array.from(a).every(([id, n]) => b.get(id) === n);

/**
 * `picks` with each stored default pick of a filled group lowered to the smallest count that
 * leaves the group as it is, so a change never leaves behind picks that only repeat a default.
 */
const leanDefaults = (
  group: WargearChoiceGroup,
  options: WargearOption[],
  models: number,
  picks: WargearCounts | undefined,
  modelGroupId: string
): WargearCounts | undefined => {
  const wanted = choiceCounts(group, options, models, picks, modelGroupId);
  let result = picks;
  let lowered = true;
  while (lowered) {
    lowered = false;
    defaultsPerModel(group, options).forEach((_, id) => {
      const stored = countAt(result, modelGroupId, id);
      for (let n = 0; n < stored; n += 1) {
        const lower = withCount(result, modelGroupId, id, n);
        if (sameChoice(wanted, choiceCounts(group, options, models, lower, modelGroupId))) {
          result = lower;
          lowered = true;
          break;
        }
      }
    });
  }
  return result;
};

/**
 * `picks` with redundant stored default picks on filled choice groups stripped via `leanDefaults`,
 * for ModelGroups that currently have models (`models > 0`). Unknown options and 0-model groups
 * are left untouched.
 */
export const stripRedundantDefaults = (
  unit: WargearSheet,
  composition: Record<string, number>,
  picks: WargearCounts | undefined
): WargearCounts | undefined => {
  if (picks === undefined) return undefined;
  let result: WargearCounts | undefined = picks;
  groupEntries(unit).forEach(([modelGroupId, modelGroup]) => {
    const models = modelsOf(composition, modelGroupId);
    if (models <= 0 || modelGroup.wargearGroups === undefined) return;
    modelGroup.wargearGroups.forEach((group) => {
      const options = optionsOf(modelGroup, group);
      if (isFilledByDefaults(group, options)) {
        result = leanDefaults(group, options, models, result, modelGroupId);
      }
    });
  });
  return result;
};

/** Whether two stored picks are the same counts. */
export const sameWargear = (a: WargearCounts | undefined, b: WargearCounts | undefined): boolean =>
  JSON.stringify(a ?? {}) === JSON.stringify(b ?? {});

export type WargearAction =
  /** One more copy of the option (a counter's "+"). */
  | 'add'
  /** One fewer stored copy (a counter's "-", or unticking a choice). Defaults cannot be removed. */
  | 'remove'
  /** Make this the one choice of its pick-one group, replacing the others (a radio or checkbox). */
  | 'select';

/**
 * The stored picks after one change, or `picks` itself when the change is not possible (an
 * unknown id, no models in the group, nothing stored to remove, or a limit it would break; the
 * limits are those of the state the click starts from). Never throws.
 */
export const changeWargear = (
  unit: WargearSheet,
  composition: Record<string, number>,
  picks: WargearCounts | undefined,
  modelGroupId: string,
  optionId: string,
  action: WargearAction
): WargearCounts | undefined => {
  const modelGroup = ownEntry(unit.modelGroups, modelGroupId);
  const option = modelGroup?.availableOptions.find((o) => o.id === optionId);
  if (modelGroup === undefined || option === undefined) return picks;
  if (modelsOf(composition, modelGroupId) <= 0) return picks;
  const stored = countAt(picks, modelGroupId, optionId);
  const group = modelGroup.wargearGroups?.find((g) => g.id === option.groupId);

  const models = modelsOf(composition, modelGroupId);
  const options = group === undefined ? [] : optionsOf(modelGroup, group);
  const filled = group !== undefined && isFilledByDefaults(group, options);

  let next: WargearCounts | undefined;
  if (action === 'remove') {
    if (stored <= 0) return picks;
    next = withCount(picks, modelGroupId, optionId, stored - 1);
  } else if (action === 'select' && group !== undefined) {
    let cleared = picks;
    optionsOf(modelGroup, group).forEach((o) => {
      cleared = withCount(cleared, modelGroupId, o.id, 0);
    });
    next = group.defaultOptionIds.includes(optionId)
      ? cleared
      : withCount(cleared, modelGroupId, optionId, 1);
  } else if (action === 'select') {
    next = stored > 0 ? picks : withCount(picks, modelGroupId, optionId, 1);
  } else {
    next = withCount(picks, modelGroupId, optionId, stored + 1);
    if (filled && group !== undefined && group.defaultOptionIds.includes(optionId)) {
      const count = (p: WargearCounts | undefined): number =>
        choiceCounts(group, options, models, p, modelGroupId).get(optionId) ?? 0;
      if (count(next) <= count(picks)) {
        next = raiseDefault(group, options, models, picks, modelGroupId, optionId);
      }
    }
  }
  if (sameWargear(next, picks)) return picks;
  // A filled group: a click that would change nothing carried is refused.
  if (
    filled &&
    group !== undefined &&
    sameChoice(
      choiceCounts(group, options, models, picks, modelGroupId),
      choiceCounts(group, options, models, next, modelGroupId)
    )
  ) {
    return picks;
  }
  const result = (): WargearCounts | undefined =>
    filled && group !== undefined ? leanDefaults(group, options, models, next, modelGroupId) : next;
  if (action === 'remove') return result();

  const ctx = ctxOf(composition, effectiveWargear(unit, composition, picks));
  const after = effectiveWargear(unit, composition, next);
  if (group !== undefined) {
    const cap = groupCap(unit, modelGroupId, group, ctx);
    if (cap !== null && groupTotal(after, modelGroupId, optionsOf(modelGroup, group)) > cap) {
      return picks;
    }
  }
  const own = optionCap(unit, modelGroupId, option, ctx);
  if (own !== null && countAt(after, modelGroupId, optionId) > own) return picks;
  const unitCap = optionUnitMax(unit, modelGroupId, option, ctx);
  if (unitCap !== null && unitTotal(unit, after, optionId) > unitCap) return picks;
  return result();
};

// ---------------------------------------------------------------------------
// Picks a click has made impossible ([Crucible], task 20.20)
// ---------------------------------------------------------------------------

export interface PickRemoval {
  /** The stored picks without the impossible ones; `after` itself when none is. */
  picks: WargearCounts | undefined;
  /** The names of the options taken off, each once. */
  removed: string[];
}

/** One limit on an option: the most allowed in a state (`null`: no cap) and what counts to it. */
interface PickLimit {
  cap: (ctx: LimitContext) => number | null;
  total: (effective: WargearCounts) => number;
}

const limitsOn = (
  unit: WargearSheet,
  modelGroupId: string,
  modelGroup: ModelGroup,
  option: WargearOption
): PickLimit[] => {
  const limits: PickLimit[] = [
    {
      cap: (ctx) => optionCap(unit, modelGroupId, option, ctx),
      total: (effective) => countAt(effective, modelGroupId, option.id),
    },
    {
      cap: (ctx) => optionUnitMax(unit, modelGroupId, option, ctx),
      total: (effective) => unitTotal(unit, effective, option.id),
    },
  ];
  const group = modelGroup.wargearGroups?.find((g) => g.id === option.groupId);
  if (group !== undefined) {
    const options = optionsOf(modelGroup, group);
    limits.push({
      cap: (ctx) => groupCap(unit, modelGroupId, group, ctx),
      total: (effective) => groupTotal(effective, modelGroupId, options),
    });
  }
  return limits;
};

/**
 * After a click on a [Crucible] character (`before` and `after`: the stored picks around it):
 * takes off, one option at a time and until none is left, every pick a limit of which is now 0,
 * then the copies over a limit the click has lowered, last in data order first. It never takes a
 * pick the same click made, nor copies that were over a limit before the click (a saved army),
 * unless that limit is now 0. Nothing is refilled. Other units are left alone.
 */
export const dropImpossiblePicks = (
  unit: WargearSheet & Pick<Unit, 'crucible'>,
  composition: Record<string, number>,
  before: WargearCounts | undefined,
  after: WargearCounts | undefined
): PickRemoval => {
  if (unit.crucible !== true) return { picks: after, removed: [] };
  const effectiveBefore = effectiveWargear(unit, composition, before);
  const ctxBefore = ctxOf(composition, effectiveBefore);
  const lastFirst = groupEntries(unit)
    .filter(([modelGroupId]) => modelsOf(composition, modelGroupId) > 0)
    .flatMap(([modelGroupId, modelGroup]) =>
      modelGroup.availableOptions.map((option) => ({ modelGroupId, modelGroup, option }))
    )
    .reverse();

  /** The first option to take copies off in this state, and how many. */
  const next = (
    picks: WargearCounts | undefined,
    onlyDead: boolean
  ): { modelGroupId: string; option: WargearOption; count: number } | undefined => {
    const effective = effectiveWargear(unit, composition, picks);
    const ctx = ctxOf(composition, effective);
    for (const { modelGroupId, modelGroup, option } of lastFirst) {
      const made = Math.max(
        0,
        countAt(after, modelGroupId, option.id) - countAt(before, modelGroupId, option.id)
      );
      const removable = countAt(picks, modelGroupId, option.id) - made;
      if (removable <= 0) continue;
      for (const limit of limitsOn(unit, modelGroupId, modelGroup, option)) {
        const cap = limit.cap(ctx);
        if (cap === null) continue;
        if (cap === 0) return { modelGroupId, option, count: removable };
        if (onlyDead) continue;
        const was = limit.cap(ctxBefore);
        if (was !== null && cap >= was) continue;
        const overBefore = was === null ? 0 : Math.max(0, limit.total(effectiveBefore) - was);
        const over = limit.total(effective) - cap - overBefore;
        if (over > 0) return { modelGroupId, option, count: Math.min(over, removable) };
      }
    }
    return undefined;
  };

  let picks = after;
  const removed = new Set<string>();
  // Each turn lowers a stored count, so this ends.
  for (;;) {
    const found = next(picks, true) ?? next(picks, false);
    if (found === undefined) break;
    const { modelGroupId, option, count } = found;
    const left = countAt(picks, modelGroupId, option.id) - count;
    picks = withCount(picks, modelGroupId, option.id, left);
    removed.add(optionName(option));
  }
  return { picks, removed: Array.from(removed) };
};

// ---------------------------------------------------------------------------
// What the screen shows
// ---------------------------------------------------------------------------

export interface WargearOptionView {
  id: string;
  name: string;
  /** Effective copies: derived defaults plus stored picks. */
  count: number;
  canAdd: boolean;
  canRemove: boolean;
  /** The price of one copy; only on a paid item. */
  points?: number;
}

export interface WargearGroupView {
  id: string;
  name: string;
  /** `select`: a pick-one group on a single model (radio, or a checkbox for one option). `counter`: every other group. */
  kind: 'select' | 'counter';
  options: WargearOptionView[];
  /** Picks now, and the most the group allows now (`null`: no cap) and the fewest it requires. */
  total: number;
  limit: number | null;
  required: number;
  /** The group could be chosen from but its effective `max` is 0 now (a limit rule switched it off). */
  unavailable: boolean;
}

export interface ModelGroupWargearView {
  id: string;
  name: string;
  models: number;
  /** The carried loadout, without the items a choice group stands in for (`replaces`). */
  defaultWargear: string[];
  groups: WargearGroupView[];
}

const loadoutNames = (modelGroup: ModelGroup): string[] => {
  const replaced = new Set<string>();
  (modelGroup.wargearGroups ?? []).forEach((group) =>
    (group.replaces ?? []).forEach((id) => replaced.add(id))
  );
  return modelGroup.equippedWargear
    .filter((id) => !replaced.has(id))
    .map((id) => ownEntry(modelGroup.wargearNames, id) ?? id.replace(/-/g, ' '));
};

/**
 * The wargear section as data: per ModelGroup that has models and has something to choose (a
 * ModelGroup with no choice groups and no options shows nothing). A choice group that can never
 * be chosen from (base `max` 0 and still 0) is left out; one a rule switched off is kept, marked
 * `unavailable`, so the user sees why it went. An option nobody can take (`max` 0 now, none
 * carried) is left out.
 */
export const getWargearView = (
  unit: WargearSheet,
  composition: Record<string, number>,
  picks: WargearCounts | undefined
): ModelGroupWargearView[] => {
  const effective = effectiveWargear(unit, composition, picks);
  const ctx = ctxOf(composition, effective);
  const views: ModelGroupWargearView[] = [];
  groupEntries(unit).forEach(([modelGroupId, modelGroup]) => {
    const models = modelsOf(composition, modelGroupId);
    const choiceGroups = modelGroup.wargearGroups ?? [];
    if (models <= 0 || (choiceGroups.length === 0 && modelGroup.availableOptions.length === 0))
      return;
    const groups: WargearGroupView[] = [];
    choiceGroups.forEach((group) => {
      const options = optionsOf(modelGroup, group);
      const total = groupTotal(effective, modelGroupId, options);
      const limit = groupCap(unit, modelGroupId, group, ctx);
      if (options.length === 0 || (limit === 0 && total === 0 && group.max === 0)) return;
      const views = options
        .filter(
          (option) =>
            optionCap(unit, modelGroupId, option, ctx) !== 0 ||
            countAt(effective, modelGroupId, option.id) > 0
        )
        .map((option): WargearOptionView => {
          const change = (action: WargearAction): boolean =>
            !sameWargear(
              changeWargear(unit, composition, picks, modelGroupId, option.id, action),
              picks
            );
          const selecting = group.max === 1 && models === 1;
          const price = getItemPrice(unit, itemKeyOf(optionName(option)));
          return {
            id: option.id,
            name: optionName(option),
            count: countAt(effective, modelGroupId, option.id),
            canAdd: change(selecting ? 'select' : 'add'),
            canRemove: change('remove'),
            ...(price === undefined ? {} : { points: price }),
          };
        });
      if (views.length === 0) return;
      groups.push({
        id: group.id,
        name: group.name,
        kind: group.max === 1 && models === 1 ? 'select' : 'counter',
        options: views,
        total,
        limit,
        required: groupRequired(unit, modelGroupId, group, ctx),
        unavailable: limit === 0 && total === 0,
      });
    });
    if (groups.length === 0) return;
    views.push({
      id: modelGroupId,
      name: modelGroup.name,
      models,
      defaultWargear: loadoutNames(modelGroup),
      groups,
    });
  });
  return views;
};

// ---------------------------------------------------------------------------
// Warnings
// ---------------------------------------------------------------------------

/** "Weapon" -> "a weapon"; a plural name ("Arm Weapons") -> "arm weapons". */
const chooseLabel = (groupName: string): string => {
  const lower = groupName.trim().toLowerCase();
  return lower.endsWith('s') ? lower : `a ${lower}`;
};

/**
 * What is wrong with the wargear now, as short sentences (empty when nothing): a required
 * choice still unpicked ("Choose a weapon for Battle Sister w/ Special or Heavy Weapon"), and a
 * group, an option or a unit-wide option cap that holds more than its effective limit. Only
 * ModelGroups with models are read. Warnings never block anything.
 */
export const getWargearWarnings = (
  unit: WargearSheet,
  composition: Record<string, number>,
  picks: WargearCounts | undefined
): string[] => {
  const effective = effectiveWargear(unit, composition, picks);
  const ctx = ctxOf(composition, effective);
  const warnings: string[] = [];
  const unitWide = new Set<string>();
  groupEntries(unit).forEach(([modelGroupId, modelGroup]) => {
    if (modelsOf(composition, modelGroupId) <= 0) return;
    (modelGroup.wargearGroups ?? []).forEach((group) => {
      const total = groupTotal(effective, modelGroupId, optionsOf(modelGroup, group));
      const required = groupRequired(unit, modelGroupId, group, ctx);
      const limit = groupCap(unit, modelGroupId, group, ctx);
      if (total < required) {
        const missing = required - total;
        const what = chooseLabel(group.name);
        warnings.push(
          `Choose ${missing > 1 ? `${what} (${missing} more)` : what} for ${modelGroup.name}`
        );
      }
      if (limit !== null && total > limit) {
        warnings.push(
          `${modelGroup.name}: ${group.name} has ${total} chosen, over its limit of ${limit}`
        );
      }
    });
    modelGroup.availableOptions.forEach((option) => {
      const count = countAt(effective, modelGroupId, option.id);
      if (count === 0) return;
      const cap = optionCap(unit, modelGroupId, option, ctx);
      if (cap !== null && count > cap) {
        warnings.push(
          `${modelGroup.name}: ${optionName(option)} ${count}, over its limit of ${cap}`
        );
      }
      const unitCap = optionUnitMax(unit, modelGroupId, option, ctx);
      if (unitCap !== null && !unitWide.has(option.id)) {
        const all = unitTotal(unit, effective, option.id);
        if (all > unitCap) {
          warnings.push(
            `${optionName(option)}: ${all} in the unit, over its limit of ${unitCap} per unit`
          );
          unitWide.add(option.id);
        }
      }
    });
  });
  return warnings;
};
