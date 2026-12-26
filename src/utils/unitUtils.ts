import { Army, ModelGroup, Unit, UnitPointTier, UnitStats } from '../types/army';
import { effectiveLimit, limitEnvOf } from './wargearLimits';
import { countAt, effectiveWargear, modelsOf } from './wargearSelection';
import type { WargearCounts } from './wargearSelection';
import { isValidPoints } from './armyDefinitions';
import { getItemPrice, itemKeyOf } from './itemPrice';
import { getUsableTiers } from './pointTiers';
import { countUnitItems } from './typeItems';

export { getUsableTiers };

export { SUPPORTED_FACTIONS } from '../data/factions';

/**
 * Convert a faction name into its factions-v3 data file slug, e.g.
 * "T'au Empire" -> "t-au-empire" and "Space Marines" -> "space-marines".
 * Lowercases, collapses every run of non-alphanumeric characters to a
 * single "-", and trims leading and trailing "-".
 */
export const getFactionDataSlug = (faction: string): string => {
  return faction
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '');
};

/**
 * Determine whether two model-group composition maps represent the same
 * configuration. Zero-count entries are treated as absent so callers don't
 * need to worry about whether zeros are included explicitly.
 */
export const compositionsMatch = (
  a: Record<string, number>,
  b: Record<string, number>
): boolean => {
  const normalize = (map: Record<string, number>): [string, number][] =>
    Object.entries(map)
      .filter(([, count]) => count > 0)
      .sort(([keyA], [keyB]) => keyA.localeCompare(keyB));

  const normA = normalize(a);
  const normB = normalize(b);
  if (normA.length !== normB.length) return false;
  return normA.every(([key, count], idx) => normB[idx][0] === key && normB[idx][1] === count);
};

const sumCounts = (counts: Record<string, number>): number =>
  Object.values(counts).reduce((sum, count) => sum + count, 0);

/**
 * The tier with the fewest total models (ties: the cheapest). Tiers with a
 * malformed composition, no models, or non-finite points are ignored by
 * `getUsableTiers`, so corrupt stored data can never produce a 0-model minimum.
 */
const getSmallestTier = (unit: Unit): UnitPointTier | undefined => {
  let best: UnitPointTier | undefined;
  let bestTotal = Infinity;
  for (const tier of getUsableTiers(unit)) {
    const total = sumCounts(tier.composition);
    const cheaper = total === bestTotal && best !== undefined && tier.points < best.points;
    if (total < bestTotal || cheaper) {
      best = tier;
      bestTotal = total;
    }
  }
  return best;
};

/**
 * The fewest models a unit may ever have: the smallest model total among its
 * point tiers (a datasheet always has a minimum size, so a unit is never at
 * 0 models). Units without usable tiers fall back to the sum of their model
 * groups' minimums, and never below 1.
 */
export const getUnitMinModels = (unit: Unit): number => {
  const tier = getSmallestTier(unit);
  if (tier) return sumCounts(tier.composition);
  const groups = unit.modelGroups ? Object.values(unit.modelGroups) : [];
  return Math.max(
    1,
    groups.reduce((sum, g) => sum + g.minQuantity, 0)
  );
};

/**
 * Raises `composition` (already clamped per group) in place until its total
 * reaches the unit minimum. Models are added to the groups of the smallest
 * tier, in that tier's order, each only up to its tier count and only as many
 * as are missing, so a unit that is already large enough is never touched.
 * If tier counts exceed a group's own maximum, or there is no tier, any group
 * with headroom is raised instead.
 */
const raiseToUnitMinimum = (
  unit: Unit,
  groups: Record<string, ModelGroup>,
  composition: Record<string, number>
): void => {
  const min = getUnitMinModels(unit);
  let total = sumCounts(composition);
  if (total >= min) return;
  const raise = (groupId: string, target: number): void => {
    const group = groups[groupId];
    if (!group || total >= min) return;
    const goal = Math.min(group.maxQuantity, Math.floor(target));
    const add = Math.min(goal - composition[groupId], min - total);
    if (add > 0) {
      composition[groupId] += add;
      total += add;
    }
  };
  const tier = getSmallestTier(unit);
  if (tier) {
    for (const [groupId, count] of Object.entries(tier.composition)) raise(groupId, count);
  }
  for (const groupId of Object.keys(groups)) raise(groupId, Infinity);
};

/**
 * The widest range a ModelGroup's count can take in any state (task 6.9b): its own
 * `minQuantity` / `maxQuantity`, widened by its `limitModifiers` (a `set` value, a positive
 * `add`; a lowering modifier lets the minimum fall to 0). Load-time clamping uses this, so a
 * count the app itself allowed (a second special weapon at exactly 10 models) is not clamped
 * away by the base maximum. The live limits are `getModelGroupBounds`.
 */
const getPotentialBounds = (group: ModelGroup): { min: number; max: number } => {
  let min = group.minQuantity;
  let max = group.maxQuantity;
  (group.limitModifiers ?? []).forEach((mod) => {
    if (mod.field === 'max') {
      if (mod.op === 'set') max = Math.max(max, mod.value);
      else if (mod.value > 0 && mod.perCount === undefined)
        max = Math.max(max, group.maxQuantity + mod.value);
    } else if (mod.field === 'min') {
      if (mod.op === 'set' ? mod.value < group.minQuantity : mod.value < 0) min = 0;
    }
  });
  return { min: Math.max(0, min), max };
};

/**
 * A ModelGroup's limits in a given composition (task 6.9b): `minQuantity` / `maxQuantity` after
 * its modifiers (`effectiveModelBounds` in `wargearLimits.ts`), read with the wargear the unit
 * carries in that composition. Counters use these, never the raw fields. Units without modifiers
 * get the raw fields back.
 */
export const getModelGroupBounds = (
  unit: Unit,
  group: ModelGroup,
  composition: Record<string, number>
): { min: number; max: number } => {
  const env = limitEnvOf(unit, {
    composition,
    wargear: effectiveWargear(unit, composition, unit.wargear),
  });
  const min = effectiveLimit(group.minQuantity, group.limitModifiers, 'min', env);
  const max = effectiveLimit(group.maxQuantity, group.limitModifiers, 'max', env);
  return { min: min ?? group.minQuantity, max: max ?? group.maxQuantity };
};

/**
 * Normalize a (possibly stale) composition map against a unit's current
 * `modelGroups`. A stored composition may reference groups that no longer
 * exist. Unknown keys are dropped and missing groups are filled in at a
 * sensible default so the app can never crash on load. Returns `{}` when the
 * unit has no `modelGroups`.
 */
export const normalizeModelGroupComposition = (
  unit: Unit,
  composition: Record<string, number> | undefined
): Record<string, number> => {
  const groups = unit.modelGroups;
  if (!groups) return {};

  const normalized: Record<string, number> = {};
  for (const groupId of Object.keys(groups)) {
    const group = groups[groupId];
    const raw = composition ? composition[groupId] : undefined;
    // Counts are whole models: floor fractional values, then clamp into the range the group
    // can ever take (`getPotentialBounds`: its own [minQuantity, maxQuantity], widened by any
    // limit modifier), which also rejects negatives and absurdly large values such as 1e9. A
    // missing or non-numeric count starts at the group's own minimum. A count that is outside
    // the group's limits only in the current state (nine models with two special weapons) is
    // kept and warned about, never clamped (task 6.9b).
    const value =
      typeof raw === 'number' && Number.isFinite(raw) ? Math.floor(raw) : group.minQuantity;
    const range = getPotentialBounds(group);
    normalized[groupId] = Math.max(range.min, Math.min(range.max, value));
  }
  // Many units have groups that each allow 0 (Necron Warriors' two loadout
  // groups, or a mandatory Boss Nob plus all-optional followers), so the
  // per-group minimums can sum to 0 or to far fewer models than the unit's
  // smallest tier. The unit minimum comes from the tiers, never below it.
  raiseToUnitMinimum(unit, groups, normalized);
  return normalized;
};

/**
 * Resolve the total points for a unit's current model-group composition
 * against its `pointTiers` (Task 6.4 schema).
 *
 * Prefers an exact composition match (most precise when a tier corresponds
 * to a specific loadout combination, not just a raw model count). When no
 * exact match exists, falls back to resolving by total model count: per
 * TABLETOP_RULES.md, 10th-edition points are strictly tier-based on total
 * squad size and are NEVER computed per-model, so this rounds UP to the
 * tier with the smallest model total that is at or above the current total
 * (equal totals keep data order), rather than interpolating or defaulting
 * to the lowest tier (which would undercharge, e.g. a 7-model Intercessor
 * Squad silently priced at the 5-model tier). Only falls back to the
 * largest-total tier if the composition's total exceeds every defined
 * tier's total. Malformed tiers (no composition object) are skipped.
 */
export const resolveModelGroupPoints = (
  unit: Unit,
  composition: Record<string, number>
): number => {
  const tiers = getUsableTiers(unit);
  if (tiers.length === 0) {
    return unit.basePoints;
  }

  const exactMatch = tiers.find((tier) => compositionsMatch(tier.composition, composition));
  if (exactMatch) return exactMatch.points;

  const totalModels = Object.values(composition).reduce((sum, count) => sum + count, 0);

  const tiersByModelCount = tiers
    .map((tier) => ({
      tier,
      totalModels: Object.values(tier.composition).reduce((sum, count) => sum + count, 0),
    }))
    .sort((a, b) => a.totalModels - b.totalModels);

  const applicable = tiersByModelCount.find((t) => t.totalModels >= totalModels);
  return (applicable ?? tiersByModelCount[tiersByModelCount.length - 1]).tier.points;
};

/**
 * The maximum total model count a unit can ever legally field, derived from
 * its `pointTiers` rather than the sum of each `modelGroup`'s own
 * `maxQuantity`. Follower ModelGroups are generated independently and their
 * individual maxima can sum to more models than any priced tier actually
 * covers — e.g. an Intercessor Squad's Sergeant(1) + Intercessor(4-9) +
 * Intercessor w/ Grenade Launcher(0-2) groups allow 12 models by their own
 * per-group limits, but in real 10th-edition rules the grenade-launcher
 * variant REPLACES base Intercessors rather than adding to them, and no
 * `pointTiers` entry prices above 10 models. The true ceiling is the
 * largest total model count that appears across all of the unit's defined
 * `pointTiers`.
 *
 * Returns `undefined` when the unit has no `pointTiers`, so callers can
 * leave per-group min/max as the only cap and units without pointTiers are
 * unaffected.
 */
export const getUnitModelCeiling = (unit: Unit): number | undefined => {
  const tiers = getUsableTiers(unit);
  if (tiers.length === 0) return undefined;

  return tiers.reduce((max, tier) => {
    const tierTotal = Object.values(tier.composition).reduce((sum, count) => sum + count, 0);
    return Math.max(max, tierTotal);
  }, 0);
};

/**
 * The most models of one ModelGroup that any of the unit's priced tiers has. A datasheet's own
 * priced compositions are legal whatever a limit modifier says (Sanctifiers' hand flamers: 4 in
 * the tier, 2 by the modifiers), so `getUnitWarnings` does not warn up to this count.
 */
export const getTierGroupMax = (unit: Unit, groupId: string): number =>
  getUsableTiers(unit).reduce((max, tier) => {
    const count = tier.composition[groupId];
    return typeof count === 'number' ? Math.max(max, count) : max;
  }, 0);

/**
 * The composition after one +/- click on a model group's counter. Starts from
 * the unit's normalised composition and keeps the new count inside the
 * group's effective [min, max] (`getModelGroupBounds`), the unit-wide ceiling
 * (increments) and the unit minimum (decrements), so no click can take a unit
 * below its smallest tier.
 *
 * A click never moves a count toward a limit it is outside of already (a count another change
 * left over its maximum can still go down; it is warned about, not forced). The limits are
 * read in the composition before the click or the one after it, whichever allows the move:
 * Sternguard's second special weapon only exists at 10 models, which the click itself reaches.
 */
export const applyModelGroupDelta = (
  unit: Unit,
  group: ModelGroup,
  delta: number
): Record<string, number> => {
  const prev = normalizeModelGroupComposition(unit, unit.composition);
  const current = prev[group.id] ?? group.minQuantity;
  const total = sumCounts(prev);
  const wanted = Math.max(0, current + delta);
  const before = getModelGroupBounds(unit, group, prev);
  const after = getModelGroupBounds(unit, group, { ...prev, [group.id]: wanted });
  let next = current;

  if (wanted < current) {
    next = Math.min(current, Math.max(wanted, Math.min(before.min, after.min)));
    // Never go below the unit minimum (e.g. a unit whose groups all allow 0).
    next = Math.max(next, current - Math.max(0, total - getUnitMinModels(unit)));
  } else if (wanted > current) {
    next = Math.max(current, Math.min(wanted, Math.max(before.max, after.max)));
    // Never let an increment push the TOTAL above the `pointTiers` ceiling,
    // even when this group's own `maxQuantity` would allow it.
    const ceiling = getUnitModelCeiling(unit);
    if (ceiling !== undefined) {
      next = Math.min(next, Math.max(current, ceiling - (total - current)));
    }
  }
  return { ...prev, [group.id]: next };
};

/**
 * The composition after moving one model from one ModelGroup to another of the same model type
 * (task 8.03; the swap behind a type's item "+" / "-", design 8.00 section 3.5). The model count
 * never changes, so neither does the tier price (paid items can change). Both groups must have the
 * same `typeId` (a group without one is its own type, so it never moves). Legal only when `from`
 * has a model and the after-state respects both groups' effective bounds by the rule
 * `applyModelGroupDelta` uses: the new count of `from` is at least the lower of its minimum before
 * and after the move, the new count of `to` is at most the higher of its maximum before and after.
 * The bounds read the picks stored on
 * `unit.wargear` (pass a unit that carries the picks you mean). A move that would leave either
 * count outside the range a group can ever take (`getPotentialBounds`, which load clamps to) is
 * refused too. Otherwise `composition` itself comes back, unchanged. Never throws.
 */
export const moveModel = (
  unit: Unit,
  composition: Record<string, number>,
  fromGroupId: string,
  toGroupId: string
): Record<string, number> => {
  const groups = unit.modelGroups;
  if (!groups || fromGroupId === toGroupId) return composition;
  const own = (id: string): ModelGroup | undefined =>
    Object.prototype.hasOwnProperty.call(groups, id) ? groups[id] : undefined;
  const from = own(fromGroupId);
  const to = own(toGroupId);
  if (!from || !to) return composition;
  if (typeof from.typeId !== 'string' || from.typeId === '' || from.typeId !== to.typeId) {
    return composition;
  }
  const count = (id: string): number => {
    const raw = Object.prototype.hasOwnProperty.call(composition, id) ? composition[id] : 0;
    return typeof raw === 'number' && Number.isFinite(raw) && raw > 0 ? Math.floor(raw) : 0;
  };
  const fromCount = count(fromGroupId);
  const toCount = count(toGroupId);
  if (fromCount < 1) return composition;
  const after = { ...composition, [fromGroupId]: fromCount - 1, [toGroupId]: toCount + 1 };
  // A count outside the range a group can ever take is clamped by `normalizeModelGroupComposition`
  // at the next load (Sword Brethren's twin lightning claws: two stacked "+1" modifiers, but a
  // potential maximum of 1), so such a move would not survive a save: refuse it.
  if (fromCount - 1 < getPotentialBounds(from).min) return composition;
  if (toCount + 1 > getPotentialBounds(to).max) return composition;
  const fromBefore = getModelGroupBounds(unit, from, composition);
  const fromAfter = getModelGroupBounds(unit, from, after);
  if (fromCount - 1 < Math.min(fromBefore.min, fromAfter.min)) return composition;
  const toBefore = getModelGroupBounds(unit, to, composition);
  const toAfter = getModelGroupBounds(unit, to, after);
  if (toCount + 1 > Math.max(toBefore.max, toAfter.max)) return composition;
  return after;
};

/**
 * What a ModelGroup's counter shows and allows (task 6.9b): its effective `min` / `max` in the
 * unit's composition, and whether a "-" or "+" click would change anything (the click itself is
 * `applyModelGroupDelta`, so the buttons and the click can never disagree).
 */
export const getModelGroupCounterState = (
  unit: Unit,
  group: ModelGroup
): { min: number; max: number; canDecrease: boolean; canIncrease: boolean } => {
  const composition = normalizeModelGroupComposition(unit, unit.composition);
  const current = composition[group.id] ?? group.minQuantity;
  return {
    ...getModelGroupBounds(unit, group, composition),
    canDecrease: applyModelGroupDelta(unit, group, -1)[group.id] < current,
    canIncrease: applyModelGroupDelta(unit, group, 1)[group.id] > current,
  };
};

/**
 * Resolve a representative statline for display purposes (e.g. the
 * unit-picker preview stat block). Prefers the first `leader` model group,
 * then the first defined model group; a unit with no model groups shows its
 * flat `stats`.
 */
export const getDisplayStats = (unit: Unit): UnitStats => {
  const groups = unit.modelGroups ? Object.values(unit.modelGroups) : [];
  if (groups.length > 0) {
    const leader = groups.find((g) => g.category === 'leader');
    return (leader || groups[0]).stats;
  }
  return unit.stats;
};

/**
 * Resolve the price to advertise for a unit that has NOT yet been added to
 * an army (e.g. the unit-picker "Add" row). `basePoints` is only used
 * without tiers and can disagree with the real cheapest `pointTiers` entry for
 * generated Task 6.6 data (7 of 1597 units, e.g. `aquila-kill-team`:
 * `basePoints` 100 vs a real cheapest tier of 200) — prefer the cheapest
 * defined tier when tiers exist. 0 is a legitimate price (e.g. Spore
 * Mines, Ripper Swarms, Mucolid Spores are genuinely free units) and must
 * never be treated as "missing".
 *
 * A unit with paid items is priced as `createArmyUnit` adds it (`calculateUnitPoints` over its
 * default composition), so the copies it carries by default are in the picker's price too.
 */
export const getUnitPickerPrice = (unit: Unit): number => {
  if (!unit || typeof unit !== 'object') return 0;
  if (unit.wargearPoints && unit.modelGroups && Object.keys(unit.modelGroups).length > 0) {
    return (
      toFinitePoints(
        calculateUnitPoints({
          ...unit,
          composition: normalizeModelGroupComposition(unit, undefined),
        })
      ) ?? 0
    );
  }
  const tiers = getUsableTiers(unit);
  if (tiers.length > 0) {
    return toFinitePoints(Math.min(...tiers.map((tier) => tier.points))) ?? 0;
  }
  return toFinitePoints(unit.basePoints) ?? 0;
};

/**
 * Build a human-readable "4x Sternguard Veteran, 1x Sternguard Veteran Sergeant" summary of a
 * unit's current composition, counted by model type (task 8.04, as the unit screen shows it) and
 * resolving each key against `modelGroups`. A unit with no `modelGroups` is described by its
 * `quantity` and name.
 *
 * Types are grouped here by the name the line shows: `typeName`, so two types of one unit with
 * the same name (the four "Lesk's Hero" of Hell's Last) are one entry with their counts added.
 * A group without `typeId` (a fixture, old data) shows its own name, as `getModelTypes` has it.
 * Entries are listed in the order their first group appears in the data.
 *
 * A `composition` map is keyed by ModelGroup *id* (kebab-case, e.g.
 * "warrior-w-gauss-reaper"), never shown raw. This matters especially for the
 * all-zero-count case (every group's `minQuantity` is 0, e.g. Necron
 * Warriors' interchangeable weapon-loadout followers), which must still
 * resolve using the groups' `name` fields.
 */
export const describeUnitComposition = (unit: Unit): string => {
  if (unit.modelGroups && Object.keys(unit.modelGroups).length > 0) {
    const composition = normalizeModelGroupComposition(unit, unit.composition);
    const byName = new Map<string, number>();
    for (const [groupId, count] of Object.entries(composition)) {
      const group = unit.modelGroups[groupId];
      const typeId = typeof group?.typeId === 'string' && group.typeId !== '' ? group.typeId : '';
      const typeName =
        typeId !== '' && typeof group?.typeName === 'string' && group.typeName !== ''
          ? group.typeName
          : undefined;
      const name = typeName ?? group?.name ?? groupId;
      byName.set(name, (byName.get(name) ?? 0) + count);
    }
    const parts = Array.from(byName)
      .filter(([, count]) => count > 0)
      .map(([name, count]) => `${count}x ${name}`);
    if (parts.length > 0) return parts.join(', ');

    return `No models selected (choose from: ${Array.from(byName.keys()).join(', ')})`;
  }

  return `${unit.quantity || 1}x ${unit.name} Models`;
};

/**
 * The price of the weapons beyond the free ones (`ModelGroup.weaponStep`), per model group: the
 * copies in the step's groups, leaving out items with a price of their own, beyond `free` per
 * model, times `points`.
 */
const weaponStepPoints = (
  unit: Unit,
  composition: Record<string, number>,
  effective: WargearCounts
): number =>
  Object.entries(unit.modelGroups ?? {}).reduce((total, [groupId, group]) => {
    const step = group.weaponStep;
    if (step === undefined) return total;
    const copies = group.availableOptions
      .filter(
        (option) =>
          option.groupId !== undefined &&
          step.groupIds.includes(option.groupId) &&
          getItemPrice(unit, itemKeyOf(option.name ?? option.description)) === undefined
      )
      .reduce((sum, option) => sum + countAt(effective, groupId, option.id), 0);
    const over = copies - step.free * modelsOf(composition, groupId);
    return over > 0 && isValidPoints(step.points) ? total + over * step.points : total;
  }, 0);

/** Extra weapon step points for a [Crucible] unit across all its model groups (0 if none). */
export const getUnitWeaponStepPoints = (unit: Unit): number => {
  if (!unit.modelGroups) return 0;
  const hasStep = Object.values(unit.modelGroups).some((group) => group.weaponStep !== undefined);
  if (!hasStep) return 0;
  const composition = normalizeModelGroupComposition(unit, unit.composition);
  return weaponStepPoints(unit, composition, effectiveWargear(unit, composition, unit.wargear));
};

/**
 * What the paid items of a unit with model groups cost: copies times the price of one
 * (`getItemPrice`), over everything it carries in its composition and stored picks. Every copy
 * is charged, default ones included. The copies are counted as the unit screen counts them
 * (`countUnitItems`). A weapon step adds its own (`weaponStepPoints`). 0 for a unit with
 * neither.
 */
export const calculateUnitWargearPoints = (unit: Unit): number => {
  if (!unit.modelGroups) return 0;
  const hasStep = Object.values(unit.modelGroups).some((group) => group.weaponStep !== undefined);
  if (!unit.wargearPoints && !hasStep) return 0;
  const composition = normalizeModelGroupComposition(unit, unit.composition);
  const effective = effectiveWargear(unit, composition, unit.wargear);
  let total = weaponStepPoints(unit, composition, effective);
  countUnitItems(unit, composition, effective).forEach((count, key) => {
    total += count * (getItemPrice(unit, key) ?? 0);
  });
  return total;
};

/**
 * Calculate total points for a unit: its tier price (or `basePoints`), its paid wargear and its
 * selected options.
 */
export const calculateUnitPoints = (unit: Unit, selectedOptionIds: string[] = []): number => {
  const optionPoints = selectedOptionIds.reduce((total, optionId) => {
    const option = unit.options.find((opt) => opt.id === optionId);
    return total + (option?.points || 0);
  }, 0);

  let baseCost = unit.basePoints;

  if (unit.modelGroups && Object.keys(unit.modelGroups).length > 0) {
    // Task 6.4 schema: resolve points from the per-model-group composition.
    const composition = normalizeModelGroupComposition(unit, unit.composition);
    baseCost = resolveModelGroupPoints(unit, composition) + calculateUnitWargearPoints(unit);
  }

  return baseCost + optionPoints;
};

/** Length of a new unit id. */
const UNIT_ID_LENGTH = 8;

/** How many ids of that length there are (36^8, about 2.8e12; below the safe-integer limit). */
const UNIT_ID_SPACE = 36 ** UNIT_ID_LENGTH;

/** Every unit id made or reserved in this page: none of them is handed out again. */
const takenUnitIds = new Set<string>();

/**
 * Marks ids that armies already hold (loaded or imported ones, via `ensureUniqueUnitIds`), so
 * `generateArmyUnitId` never gives one of them to another unit.
 */
export const reserveArmyUnitIds = (ids: readonly string[]): void => {
  ids.forEach((id: string) => takenUnitIds.add(id));
};

/**
 * A new id for an army unit: 8 lowercase letters and digits that mean nothing (the unit's
 * datasheet is its `datasheetId`). Unique among the ids made or reserved in this page, so rapid
 * clicks can't collide. Uses `Math.random`, which works on plain http, unlike
 * `crypto.randomUUID`: the id only has to be unique, not secret. Units saved earlier keep the
 * longer ids they have.
 */
export const generateArmyUnitId = (): string => {
  let id: string;
  do {
    id = Math.floor(Math.random() * UNIT_ID_SPACE)
      .toString(36)
      .padStart(UNIT_ID_LENGTH, '0');
  } while (takenUnitIds.has(id));
  takenUnitIds.add(id);
  return id;
};

/**
 * Create an army unit from a base unit with selected options. `id` becomes a fresh instance id;
 * `datasheetId` keeps the catalogue id and `roster` the roster name (`unit.faction`, which
 * `composeChapterRoster` stamps with the chapter name), so storage can find the datasheet again.
 */
export const createArmyUnit = (
  unit: Unit,
  selectedOptionIds: string[] = [],
  quantity: number = 1
): Unit => {
  // Task 6.4 schema: seed composition at each model group's minQuantity so
  // points resolve correctly the moment the unit is added, before the user
  // touches any counters.
  const initialComposition = unit.modelGroups
    ? normalizeModelGroupComposition(unit, undefined)
    : unit.composition;

  const unitWithComposition: Unit = { ...unit, composition: initialComposition };
  const totalPoints = calculateUnitPoints(unitWithComposition, selectedOptionIds);

  return {
    ...unitWithComposition,
    id: generateArmyUnitId(),
    datasheetId: unit.id,
    roster: unit.faction,
    selectedOptions: selectedOptionIds,
    totalPoints,
    quantity,
  };
};

/**
 * Coerce a value that is supposed to be a point total into a finite,
 * non-negative number, returning `undefined` for anything else (a
 * non-numeric string smuggled in via corrupt localStorage, `NaN`,
 * `Infinity`, a negative number, `null`, `undefined`, etc.) so callers can
 * safely fall back instead of silently string-concatenating, propagating
 * `NaN`/`Infinity`, or letting a negative total reduce the army's points.
 * 0 is valid (genuinely free units). A unit's price deliberately has no upper
 * bound (the `Max Point Tester` fixture is 2,500 points on purpose). The 4,000
 * point ceiling applies to a whole army, not to one unit's price: see
 * `armyLimits.ts`.
 */
const toFinitePoints = (value: unknown): number | undefined =>
  isValidPoints(value) ? value : undefined;

/**
 * Resolve the points to display/sum for a single army-unit instance.
 * Prefers `totalPoints`, falls back to `basePoints`, and finally to 0 if
 * both are invalid — the result is always a clean finite number, no matter
 * what shape of data is sitting in `localStorage`.
 *
 * Nullish-style fallback semantics are preserved deliberately: some units
 * (e.g. spawned Spore Mines, Ripper Swarms) are legitimately 0 points, and
 * treating 0 as "missing" would wrongly substitute a nonzero fallback price
 * for them. `toFinitePoints` only rejects genuinely non-numeric/non-finite
 * values or negatives, never a valid 0.
 */
export const getSafeUnitPoints = (armyUnit: Unit): number =>
  toFinitePoints(armyUnit.totalPoints) ?? toFinitePoints(armyUnit.basePoints) ?? 0;

/**
 * Get total points for an army
 */
export const calculateArmyPoints = (armyUnits: Unit[]): number => {
  return armyUnits.reduce((total, armyUnit) => total + getSafeUnitPoints(armyUnit), 0);
};

/**
 * Reports whether an army currently has a valid, designated Warlord.
 * Only units in `army.characters` (HQ role) are eligible to be Warlord —
 * see `handleMakeWarlord` in `ArmyDetailTab`, which enforces this at the
 * point of assignment. This is a read-only, non-blocking status check: the
 * app warns about a missing Warlord but never prevents play, so callers
 * must only use this to render advisory UI, never to gate an action.
 *
 * The two "missing" cases are distinguished because they call for different
 * user guidance:
 * - `no-characters`: the army has no Character units at all, so it cannot
 *   have a Warlord yet — the user needs to add one first.
 * - `no-warlord-designated`: the army has one or more Characters, but none
 *   of them is flagged `isWarlord` — the user just needs to designate one.
 */
export type WarlordStatus =
  | { state: 'no-characters' }
  | { state: 'no-warlord-designated' }
  | { state: 'ok' };

export const getWarlordStatus = (army: Army): WarlordStatus => {
  const characters = army.characters || [];
  if (characters.length === 0) {
    return { state: 'no-characters' };
  }

  const hasWarlord = characters.some((unit) => unit.isWarlord === true);
  return hasWarlord ? { state: 'ok' } : { state: 'no-warlord-designated' };
};

/**
 * A copy of an army unit for "Duplicate": the same choices and price under a new id. The copy is
 * never the Warlord, so the army can't end up with two HQ-marked units.
 */
export const copyArmyUnit = (unit: Unit): Unit => ({
  ...unit,
  id: generateArmyUnitId(),
  ...(unit.isWarlord ? { isWarlord: false } : {}),
});
