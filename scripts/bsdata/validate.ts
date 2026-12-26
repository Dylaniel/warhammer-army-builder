/**
 * The parser's per-unit checks, run on a normal parse and by `--validate`: the unit schema, then
 * what a JSON Schema can't express (ids matching keys, min not above max, points). No side effects.
 */
import type { Unit, UnitStats } from '../../src/types/army';
import { isNode } from './common';
import { modelBoundsAt } from './limits';
import type { SchemaCheck } from './schema';

const isValidRoll = (value: unknown): boolean =>
  (typeof value === 'number' && Number.isFinite(value) && value >= 1) ||
  (typeof value === 'string' && /^[1-9][0-9]*\+?$/.test(value));

export const isValidStats = (value: unknown): boolean => {
  if (!isNode(value)) return false;
  const s = value as unknown as UnitStats;
  return (
    typeof s.movement === 'number' &&
    Number.isFinite(s.movement) &&
    s.movement >= 0 &&
    typeof s.toughness === 'number' &&
    Number.isFinite(s.toughness) &&
    s.toughness > 0 &&
    typeof s.wounds === 'number' &&
    Number.isFinite(s.wounds) &&
    s.wounds > 0 &&
    typeof s.objectiveControl === 'number' &&
    Number.isFinite(s.objectiveControl) &&
    s.objectiveControl >= 0 &&
    isValidRoll(s.save) &&
    isValidRoll(s.leadership)
  );
};

export const parseUnitsJson = (raw: string, file = '<json>'): Unit[] => {
  const parsed: unknown = JSON.parse(raw.replace(/^\uFEFF/, ''));
  if (!Array.isArray(parsed)) {
    const kind = parsed === null ? 'null' : typeof parsed;
    throw new Error(`Expected JSON array in ${file}, got ${kind}`);
  }
  return parsed as Unit[];
};

export const validateUnit = (
  unit: Unit,
  errors: string[],
  schemaCheck: SchemaCheck,
  wrapperNames?: Set<string>
): number => {
  if (!isNode(unit)) {
    const where = 'unknown / unknown: ';
    const schemaErrors = schemaCheck(unit);
    schemaErrors.forEach((e) => errors.push(where + 'schema ' + e));
    errors.push(where + 'unit is not an object');
    return schemaErrors.length;
  }
  const where = unit.faction + ' / ' + unit.name + ': ';
  const schemaErrors = schemaCheck(unit);
  schemaErrors.forEach((e) => errors.push(where + 'schema ' + e));
  try {
    checkUnit(unit, where, errors, wrapperNames);
  } catch (err) {
    // A unit malformed enough to break a check must not hide the schema errors above.
    errors.push(where + 'checks stopped: ' + (err instanceof Error ? err.message : String(err)));
  }
  return schemaErrors.length;
};

/**
 * The app's `itemKeyOf` (src/utils/itemPrice.ts), repeated because the parser's scratch copy
 * (`data-audit`'s repro check) has no `src/utils`. A test holds the two together.
 */
export const itemKey = (name: string): string =>
  name
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, ' ')
    .trim();

/** A [Crucible] pick, price or weapon step that names something the datasheet lacks would do nothing. */
const checkPickReferences = (unit: Unit, where: string, errors: string[]): void => {
  const groups = Object.values(unit.modelGroups ?? {});
  const options = groups.flatMap((g) => g.availableOptions ?? []);
  const weaponIds = new Set((unit.weapons ?? []).map((w) => w.id));
  // The app takes away only the datasheet's own abilities, never one another pick added.
  const abilityNames = new Set((unit.abilities ?? []).map((a) => (typeof a === 'string' ? a : a.name)));
  for (const option of options) {
    for (const id of option.effect?.weaponIds ?? []) {
      if (!weaponIds.has(id)) errors.push(where + 'option ' + option.id + ' names unknown weapon ' + id);
    }
    for (const name of option.effect?.removeAbilities ?? []) {
      if (!abilityNames.has(name)) errors.push(where + 'option ' + option.id + ' removes unknown ability ' + name);
    }
  }
  // The app looks a price up by item key (`itemKeyOf`), so any other spelling is never charged.
  const itemKeys = new Set(
    [
      ...options.map((o) => o.name ?? ''),
      ...groups.flatMap((g) => Object.values(g.wargearNames ?? {})),
    ].map(itemKey)
  );
  for (const key of Object.keys(unit.wargearPoints ?? {})) {
    if (!itemKeys.has(key)) errors.push(where + 'wargearPoints key ' + key + ' is no item key of the unit');
  }
  for (const group of groups) {
    for (const id of group.weaponStep?.groupIds ?? []) {
      if (!(group.wargearGroups ?? []).some((w) => w.id === id)) {
        errors.push(where + 'modelGroup ' + group.id + ' weaponStep names unknown group ' + id);
      }
    }
  }
};

const checkUnit = (unit: Unit, where: string, errors: string[], wrapperNames?: Set<string>): void => {
  checkPickReferences(unit, where, errors);
  const groups = unit.modelGroups;
  if (groups === undefined || Object.keys(groups).length === 0) {
    errors.push(where + 'no modelGroups');
  } else {
    const ids = Object.keys(groups);
    for (let i = 0; i < ids.length; i += 1) {
      const g = groups[ids[i]];
      if (g.id !== ids[i]) errors.push(where + 'modelGroup key/id mismatch on ' + ids[i]);
      if (g.minQuantity > g.maxQuantity) {
        errors.push(where + 'modelGroup ' + g.id + ' min > max');
      }
      // Serialising turns NaN and Infinity into null, which the schema reads as "no cap".
      (Array.isArray(g.wargearGroups) ? g.wargearGroups : []).forEach((w) => {
        if (typeof w.max === 'number' && !Number.isFinite(w.max)) {
          errors.push(where + 'group ' + w.id + ' max is ' + String(w.max) + ', not null or a finite number');
        }
      });
      if (Array.isArray(g.availableOptions) && Array.isArray(g.equippedWargear)) {
        const groupIds = new Set<string>((g.wargearGroups || []).map((w) => w.id));
        if (groupIds.size !== (g.wargearGroups || []).length) errors.push(where + 'modelGroup ' + g.id + ' has duplicate wargear group ids');
        const optionIds = new Set<string>(g.availableOptions.map((o) => o.id));
        if (optionIds.size !== g.availableOptions.length) errors.push(where + 'modelGroup ' + g.id + ' has duplicate option ids');
        const wrappers = wrapperNames;
        for (let o = 0; o < g.availableOptions.length; o += 1) {
          const option = g.availableOptions[o];
          if (option.name === undefined || option.name === '') errors.push(where + 'option ' + option.id + ' has no name');
          if (wrappers !== undefined && option.name !== undefined && wrappers.has(option.name)) {
            errors.push(where + 'option ' + option.id + ' is named like a wrapper group (' + option.name + ')');
          }
          const excl = option.exclusiveWith || [];
          for (let x = 0; x < excl.length; x += 1) {
            if (!optionIds.has(excl[x])) errors.push(where + 'option ' + option.id + ' exclusiveWith dangling ' + excl[x]);
          }
          if (option.groupId === undefined || !groupIds.has(option.groupId)) {
            errors.push(where + 'option ' + option.id + ' has unresolved groupId');
          }
        }
        const choiceGroups = g.wargearGroups || [];
        for (let w = 0; w < choiceGroups.length; w += 1) {
          // A group's min must be reachable: its options' caps (own max, else the group's) must sum to it.
          // An option whose max a modifier can raise (limitModifiers) counts at the group's cap: its own max is only the base.
          const cg = choiceGroups[w];
          if (typeof cg.max === 'number' && Number.isFinite(cg.max) && cg.min > cg.max) {
            errors.push(where + 'group ' + cg.id + ' min > max');
          }
          if (cg.min > 0 && cg.max !== null) {
            let capSum = 0;
            for (let o = 0; o < g.availableOptions.length; o += 1) {
              if (g.availableOptions[o].groupId !== cg.id) continue;
              const own = g.availableOptions[o].max;
              const raised = (g.availableOptions[o].limitModifiers || []).some(
                (m) => m.field === 'max' && m.value > 0
              );
              capSum += own !== undefined && !raised ? own : cg.max;
            }
            if (cg.min > capSum) errors.push(where + 'group ' + cg.id + ' min ' + String(cg.min) + ' exceeds option caps ' + String(capSum));
          }
          for (let d = 0; d < cg.defaultOptionIds.length; d += 1) {
            const hit = g.availableOptions.filter((o) => o.id === cg.defaultOptionIds[d]);
            if (hit.length === 0) errors.push(where + 'group ' + cg.id + ' default is not an option');
            else if (hit[0].groupId !== cg.id) errors.push(where + 'group ' + cg.id + ' default belongs to another group');
          }
          const replaced = cg.replaces || [];
          for (let r = 0; r < replaced.length; r += 1) {
            if (g.equippedWargear.indexOf(replaced[r]) === -1) errors.push(where + 'group ' + cg.id + ' replaces ' + replaced[r] + ' which is not equipped');
          }
        }
        for (let e = 0; e < g.equippedWargear.length; e += 1) {
          if (g.wargearNames === undefined || g.wargearNames[g.equippedWargear[e]] === undefined) {
            errors.push(where + 'equipped ' + g.equippedWargear[e] + ' has no wargearNames entry');
          }
        }
      }
    }
  }

  const tiers = unit.pointTiers;
  if (tiers === undefined || tiers.length === 0) {
    errors.push(where + 'no pointTiers');
  } else {
    for (let i = 0; i < tiers.length; i += 1) {
      if (typeof tiers[i].points !== 'number' || !Number.isFinite(tiers[i].points) || tiers[i].points <= 0) {
        errors.push(where + 'pointTier ' + String(i) + ' has non-positive/NaN points');
      }
      const composition = tiers[i].composition;
      const compKeys = Object.keys(composition);
      for (let k = 0; k < compKeys.length; k += 1) {
        if (groups === undefined || groups[compKeys[k]] === undefined) {
          errors.push(where + 'pointTier references unknown group ' + compKeys[k]);
        }
      }
      // A tier the unit's own limits don't allow would be a unit the app warns about.
      Object.values(groups ?? {}).forEach((group) => {
        const { min, max } = modelBoundsAt(group, composition);
        const count = composition[group.id] ?? 0;
        if (count < min || count > max) {
          errors.push(
            where + 'pointTier ' + String(i) + ' breaks the limits of ' + group.id + ': ' +
              String(count) + ' models, ' + String(min) + '-' + String(max) + ' allowed'
          );
        }
      });
    }
  }
};
