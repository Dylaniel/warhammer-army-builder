/**
 * What is wrong with a unit's models and wargear, as structured findings (task 8.03). This is
 * the data behind two things: the type-level warnings (`typeWarnings.ts`) and the judge that
 * refuses a type click which would make things worse (`introducesViolation`; design 8.00
 * section 3.5, "no new violation"). The rules are exactly those of `getUnitWarnings` and
 * `getWargearWarnings` (a model count over its effective maximum or below its minimum, not
 * counting a count some priced tier has itself; a required choice unpicked; a group, option or
 * unit-wide option cap over its effective limit; only ModelGroups with models read for
 * wargear); `typeFindings.parity.test.ts` checks the findings and the type warnings against
 * the per-group engine's numbers over 50,000 random over-limit states of every real unit. The limit
 * helpers repeat the private ones of `wargearSelection.ts` on purpose: that file is the
 * per-group engine and stays untouched until the screen moves to types (8.04).
 */

import type { ModelGroup, Unit, WargearChoiceGroup, WargearOption } from '@/types/army';
import { getTierGroupMax } from './unitUtils';
import {
  countValue,
  effectiveGroupBounds,
  effectiveModelBounds,
  effectiveOptionLimits,
  ownEntry,
} from './wargearLimits';
import type { LimitContext } from './wargearLimits';
import { effectiveWargear } from './wargearSelection';
import type { WargearCounts } from './wargearSelection';

export type Finding =
  | { kind: 'modelsOver'; groupId: string; count: number; limit: number }
  | { kind: 'modelsUnder'; groupId: string; count: number; limit: number }
  | { kind: 'choose'; groupId: string; choiceGroupId: string; missing: number }
  | { kind: 'groupOver'; groupId: string; choiceGroupId: string; total: number; limit: number }
  | { kind: 'optionOver'; groupId: string; optionId: string; count: number; limit: number }
  | { kind: 'unitOptionOver'; optionId: string; count: number; limit: number };

const groupList = (unit: Pick<Unit, 'modelGroups'>): ModelGroup[] =>
  unit.modelGroups === undefined ? [] : Object.values(unit.modelGroups);

/** Whole models in a ModelGroup (anything not a finite number at or above 0 counts as 0). */
export const modelsOf = (composition: Record<string, number>, modelGroupId: string): number =>
  Math.floor(countValue(ownEntry(composition, modelGroupId)));

export const totalModelsOf = (unit: Pick<Unit, 'modelGroups'>, c: Record<string, number>): number =>
  groupList(unit).reduce((sum, g) => sum + modelsOf(c, g.id), 0);

export const countAt = (
  counts: WargearCounts | undefined,
  modelGroupId: string,
  optionId: string
): number => Math.floor(countValue(ownEntry(ownEntry(counts, modelGroupId), optionId)));

export const optionsOfGroup = (
  modelGroup: ModelGroup,
  group: WargearChoiceGroup
): WargearOption[] => modelGroup.availableOptions.filter((option) => option.groupId === group.id);

export const optionLabel = (option: WargearOption): string => option.name ?? option.description;

export const groupPicks = (
  effective: WargearCounts,
  modelGroupId: string,
  options: WargearOption[]
): number => options.reduce((sum, o) => sum + countAt(effective, modelGroupId, o.id), 0);

/** The most picks the choice group allows now (`null`: no cap): `max` per model, or per block with `perModels`. */
export const groupCap = (
  unit: Pick<Unit, 'modelGroups'>,
  modelGroupId: string,
  group: WargearChoiceGroup,
  ctx: LimitContext
): number | null => {
  const bounds = effectiveGroupBounds(unit, modelGroupId, group.id, ctx);
  if (bounds === undefined || bounds.max === null) return null;
  if (typeof group.perModels === 'number' && group.perModels > 0) {
    return bounds.max * Math.floor(totalModelsOf(unit, ctx.composition) / group.perModels);
  }
  return bounds.max * modelsOf(ctx.composition, modelGroupId);
};

/** The picks the choice group requires now: its effective `min` per model. */
export const groupRequired = (
  unit: Pick<Unit, 'modelGroups'>,
  modelGroupId: string,
  group: WargearChoiceGroup,
  ctx: LimitContext
): number => {
  const bounds = effectiveGroupBounds(unit, modelGroupId, group.id, ctx);
  return bounds === undefined ? 0 : bounds.min * modelsOf(ctx.composition, modelGroupId);
};

/** The option's own cap now (`null`: none beyond its group's): its effective `max` per model. */
export const optionCap = (
  unit: Pick<Unit, 'modelGroups'>,
  modelGroupId: string,
  option: WargearOption,
  ctx: LimitContext
): number | null => {
  const limits = effectiveOptionLimits(unit, modelGroupId, option.id, ctx);
  return limits === undefined || limits.max === null
    ? null
    : limits.max * modelsOf(ctx.composition, modelGroupId);
};

export const optionUnitCap = (
  unit: Pick<Unit, 'modelGroups'>,
  modelGroupId: string,
  option: WargearOption,
  ctx: LimitContext
): number | null => effectiveOptionLimits(unit, modelGroupId, option.id, ctx)?.unitMax ?? null;

/** Copies of an option id over every ModelGroup (the scope of `unitMax`). */
export const unitCopies = (
  unit: Pick<Unit, 'modelGroups'>,
  effective: WargearCounts,
  optionId: string
): number => groupList(unit).reduce((sum, g) => sum + countAt(effective, g.id, optionId), 0);

/**
 * Every finding in the state `composition` + `picks` (a normalised composition). Pass `effective`
 * (`effectiveWargear` of the same state) when the caller has it already.
 */
export const collectFindings = (
  unit: Unit,
  composition: Record<string, number>,
  picks: WargearCounts | undefined,
  effective: WargearCounts = effectiveWargear(unit, composition, picks)
): Finding[] => {
  const ctx: LimitContext = { composition, wargear: effective };
  const findings: Finding[] = [];
  groupList(unit).forEach((group) => {
    const count = ownEntry(composition, group.id) ?? 0;
    const bounds = effectiveModelBounds(unit, group.id, ctx);
    if (bounds === undefined) return;
    if (count > bounds.max && count > getTierGroupMax(unit, group.id)) {
      findings.push({ kind: 'modelsOver', groupId: group.id, count, limit: bounds.max });
    } else if (count < bounds.min) {
      findings.push({ kind: 'modelsUnder', groupId: group.id, count, limit: bounds.min });
    }
  });
  const unitWide = new Set<string>();
  groupList(unit).forEach((modelGroup) => {
    if (modelsOf(composition, modelGroup.id) <= 0) return;
    (modelGroup.wargearGroups ?? []).forEach((group) => {
      const total = groupPicks(effective, modelGroup.id, optionsOfGroup(modelGroup, group));
      const required = groupRequired(unit, modelGroup.id, group, ctx);
      const limit = groupCap(unit, modelGroup.id, group, ctx);
      if (total < required) {
        findings.push({
          kind: 'choose',
          groupId: modelGroup.id,
          choiceGroupId: group.id,
          missing: required - total,
        });
      }
      if (limit !== null && total > limit) {
        findings.push({
          kind: 'groupOver',
          groupId: modelGroup.id,
          choiceGroupId: group.id,
          total,
          limit,
        });
      }
    });
    modelGroup.availableOptions.forEach((option) => {
      const count = countAt(effective, modelGroup.id, option.id);
      if (count === 0) return;
      const cap = optionCap(unit, modelGroup.id, option, ctx);
      if (cap !== null && count > cap) {
        findings.push({
          kind: 'optionOver',
          groupId: modelGroup.id,
          optionId: option.id,
          count,
          limit: cap,
        });
      }
      const unitCap = optionUnitCap(unit, modelGroup.id, option, ctx);
      if (unitCap !== null && !unitWide.has(option.id)) {
        const all = unitCopies(unit, effective, option.id);
        if (all > unitCap) {
          findings.push({
            kind: 'unitOptionOver',
            optionId: option.id,
            count: all,
            limit: unitCap,
          });
          unitWide.add(option.id);
        }
      }
    });
  });
  return findings;
};

const keyOf = (f: Finding): string => {
  switch (f.kind) {
    case 'modelsOver':
    case 'modelsUnder':
      return `${f.kind}|${f.groupId}`;
    case 'choose':
    case 'groupOver':
      return `${f.kind}|${f.groupId}|${f.choiceGroupId}`;
    case 'optionOver':
      return `${f.kind}|${f.groupId}|${f.optionId}`;
    case 'unitOptionOver':
      return `${f.kind}|${f.optionId}`;
  }
};

/** How far past its limit the finding is (a missing choice: how many are missing). */
const excessOf = (f: Finding): number => {
  switch (f.kind) {
    case 'modelsOver':
    case 'optionOver':
    case 'unitOptionOver':
      return f.count - f.limit;
    case 'modelsUnder':
      return f.limit - f.count;
    case 'groupOver':
      return f.total - f.limit;
    case 'choose':
      return f.missing;
  }
};

const excessByKey = (findings: Finding[], withChoose: boolean): Map<string, number> => {
  const map = new Map<string, number>();
  findings.forEach((f) => {
    if (f.kind === 'choose' && !withChoose) return;
    if (f.kind !== 'choose' && withChoose) return;
    map.set(keyOf(f), excessOf(f));
  });
  return map;
};

const anyWorse = (before: Map<string, number>, after: Map<string, number>): boolean => {
  let worse = false;
  after.forEach((excess, key) => {
    if (excess > (before.get(key) ?? 0)) worse = true;
  });
  return worse;
};

/**
 * Whether `after` has a limit violation (a model count, group, option or unit-wide cap) that is
 * new or further past its limit than in `before`. A violation that stays or shrinks is allowed,
 * so a click may still move a count down toward a limit it is outside of. Unpicked required
 * choices are not limit violations: see `introducesUnpicked`.
 */
export const introducesViolation = (before: Finding[], after: Finding[]): boolean =>
  anyWorse(excessByKey(before, false), excessByKey(after, false));

/** Whether `after` has a required choice unpicked that is new or larger than in `before`. */
export const introducesUnpicked = (before: Finding[], after: Finding[]): boolean =>
  anyWorse(excessByKey(before, true), excessByKey(after, true));
