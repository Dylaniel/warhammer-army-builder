import { Army, ModelGroup, Unit, UnitOption, UnitPointTier, UnitStats } from '../types/army';
import { effectiveLimit, limitEnvOf } from './wargearLimits';
import { effectiveWargear } from './wargearSelection';
import { isValidPoints } from './armyDefinitions';

/**
 * Official supported factions for dropdowns and lazy loading
 */
export const SUPPORTED_FACTIONS = [
  'Space Marines',
  'Adepta Sororitas',
  'Adeptus Custodes',
  'Adeptus Mechanicus',
  'Aeldari',
  'Agents of the Imperium',
  'Astra Militarum',
  'Chaos Daemons',
  'Chaos Knights',
  'Chaos Space Marines',
  'Death Guard',
  'Drukhari',
  "Emperor's Children",
  'Genestealer Cults',
  'Grey Knights',
  'Imperial Knights',
  'Leagues of Votann',
  'Necrons',
  'Orks',
  "T'au Empire",
  'Thousand Sons',
  'Tyranids',
  'World Eaters',
];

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

/** True for a map of finite, non-negative counts (a usable tier composition). */
const isCountMap = (value: unknown): value is Record<string, number> =>
  typeof value === 'object' &&
  value !== null &&
  !Array.isArray(value) &&
  Object.values(value).every((n) => typeof n === 'number' && Number.isFinite(n) && n >= 0);

/**
 * The unit's tiers that have a usable composition, in data order. A tier
 * whose composition is null, not an object or holds a bad count is skipped,
 * as `getSmallestTier` skips it: load keeps such units, so hand-edited
 * storage must not crash pricing.
 */
export const getUsableTiers = (unit: Unit): UnitPointTier[] =>
  (Array.isArray(unit.pointTiers) ? unit.pointTiers : []).filter(
    (tier) => !!tier && isCountMap(tier.composition)
  );

/**
 * The tier with the fewest total models (ties: the cheapest). Tiers with a
 * malformed composition or no models at all are ignored, so corrupt stored
 * data can never produce a 0-model minimum.
 */
const getSmallestTier = (unit: Unit): UnitPointTier | undefined => {
  const tiers = Array.isArray(unit.pointTiers) ? unit.pointTiers : [];
  let best: UnitPointTier | undefined;
  let bestTotal = Infinity;
  for (const tier of tiers) {
    if (!tier || !isCountMap(tier.composition)) continue;
    const total = sumCounts(tier.composition);
    if (total <= 0) continue;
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
 * Normalize a (possibly stale or legacy) composition map against a unit's
 * current `modelGroups`. Armies persisted in localStorage before Task 6.4
 * may carry a `composition` keyed by legacy Profile *name* rather than
 * ModelGroup id, or reference groups that no longer exist. Unknown keys are
 * dropped and missing groups are filled in at a sensible default so the
 * app can never crash on load. Returns `{}` when the unit has no
 * `modelGroups` (legacy/unmigrated data).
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
 * (task 8.03; the swap behind a type's item "+" / "-", design 8.00 section 3.5). The total never
 * changes, so neither does the price. Both groups must have the same `typeId` (a group without
 * one is its own type, so it never moves). Legal only when `from` has a model and the after-state
 * respects both groups' effective bounds by the rule `applyModelGroupDelta` uses: the new count
 * of `from` is at least the lower of its minimum before and after the move, the new count of
 * `to` is at most the higher of its maximum before and after. The bounds read the picks stored on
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
 * The legacy (profile-name keyed) composition after one +/- click, clamped to
 * the profile's [min, max] and never leaving the whole unit with 0 models.
 */
export const applyLegacyProfileDelta = (
  unit: Unit,
  profileName: string,
  delta: number,
  min: number,
  max: number
): Record<string, number> => {
  const prev = unit.composition ?? {};
  const current = prev[profileName] ?? min;
  const next = Math.max(min, Math.min(max, current + delta));
  const composition = { ...prev, [profileName]: next };
  const total = (unit.profiles ?? []).reduce(
    (sum, p) => sum + (composition[p.name] ?? p.minQuantity),
    0
  );
  return total < 1 && next < current ? prev : composition;
};

/**
 * Resolve a representative statline for display purposes (e.g. the
 * unit-picker preview stat block). Prefers the first `leader` model group,
 * then the first defined model group, then falls back to legacy
 * `profiles`/`stats` so unmigrated or malformed data can never crash the UI.
 */
export const getDisplayStats = (unit: Unit): UnitStats => {
  const groups = unit.modelGroups ? Object.values(unit.modelGroups) : [];
  if (groups.length > 0) {
    const leader = groups.find((g) => g.category === 'leader');
    return (leader || groups[0]).stats;
  }
  if (unit.profiles && unit.profiles.length > 0) {
    return unit.profiles[0].stats;
  }
  return unit.stats;
};

/**
 * Resolve the price to advertise for a unit that has NOT yet been added to
 * an army (e.g. the unit-picker "Add" row). `basePoints` is only a legacy
 * fallback and can disagree with the real cheapest `pointTiers` entry for
 * generated Task 6.6 data (7 of 1597 units, e.g. `aquila-kill-team`:
 * `basePoints` 100 vs a real cheapest tier of 200) — prefer the cheapest
 * defined tier when tiers exist. 0 is a legitimate price (e.g. Spore
 * Mines, Ripper Swarms, Mucolid Spores are genuinely free units) and must
 * never be treated as "missing".
 */
export const getUnitPickerPrice = (unit: Unit): number => {
  if (unit.pointTiers && unit.pointTiers.length > 0) {
    return Math.min(...unit.pointTiers.map((tier) => tier.points));
  }
  return unit.basePoints;
};

/**
 * Most models a single legacy composition entry may show or price when its
 * profile gives no maximum (stops `1e9` rendering as a billion models).
 */
const MAX_LEGACY_MODEL_COUNT = 1000;

/**
 * The legacy (keyed by profile name) composition with every count made safe:
 * non-finite or non-numeric counts become 0, fractions are floored, and each
 * count is clamped into [0, profile maxQuantity] (or the legacy cap when no
 * profile matches). Used by both the legacy display and the legacy points path.
 */
const sanitizeLegacyComposition = (unit: Unit): Record<string, number> => {
  const sanitized: Record<string, number> = {};
  for (const [name, raw] of Object.entries(unit.composition ?? {})) {
    const profile = unit.profiles?.find((p) => p.name === name);
    const max =
      profile && Number.isFinite(profile.maxQuantity)
        ? profile.maxQuantity
        : MAX_LEGACY_MODEL_COUNT;
    const count = typeof raw === 'number' && Number.isFinite(raw) ? Math.floor(raw) : 0;
    sanitized[name] = Math.max(0, Math.min(max, count));
  }
  return sanitized;
};

/**
 * Build a human-readable "4x Sternguard Veteran, 1x Sternguard Veteran Sergeant" summary of a
 * unit's current composition, counted by model type (task 8.04, as the unit screen shows it) and
 * resolving each key against `modelGroups` (falling back to legacy `composition`/`quantity` for
 * unmigrated data).
 *
 * Types are grouped here by `typeId` / `typeName` directly, not through `getModelTypes`:
 * `modelTypes.ts` imports this file, and an import back would be a cycle. A group without
 * `typeId` (a fixture, old data) is its own type under its own name, as `getModelTypes` has it.
 * Types are listed in the order their first group appears in the data.
 *
 * When a unit HAS `modelGroups`, that branch is authoritative and always
 * returns from within it — it must never fall through to the legacy
 * `unit.composition` branch below, which formats entries as
 * `${count}x ${name}` treating its keys as display names. For `modelGroups`
 * composition maps, the keys are ModelGroup *ids* (kebab-case, e.g.
 * "warrior-w-gauss-reaper"), not names, so falling through there would leak
 * raw ids into the UI. This matters especially for the all-zero-count case
 * (every group's `minQuantity` is 0, e.g. Necron Warriors' interchangeable
 * weapon-loadout followers) — that case must still resolve using the
 * groups' `name` fields, never their ids.
 */
export const describeUnitComposition = (unit: Unit): string => {
  if (unit.modelGroups && Object.keys(unit.modelGroups).length > 0) {
    const composition = normalizeModelGroupComposition(unit, unit.composition);
    const byType = new Map<string, { name: string; count: number }>();
    for (const [groupId, count] of Object.entries(composition)) {
      const group = unit.modelGroups[groupId];
      const typeId = typeof group?.typeId === 'string' && group.typeId !== '' ? group.typeId : '';
      const typeName =
        typeId !== '' && typeof group?.typeName === 'string' && group.typeName !== ''
          ? group.typeName
          : undefined;
      // The prefixes keep a real type id from meeting a group id of the same text.
      const key = typeId !== '' ? `type:${typeId}` : `group:${groupId}`;
      const found = byType.get(key);
      if (found) found.count += count;
      else byType.set(key, { name: typeName ?? group?.name ?? groupId, count });
    }
    const parts = Array.from(byType.values())
      .filter((type) => type.count > 0)
      .map((type) => `${type.count}x ${type.name}`);
    if (parts.length > 0) return parts.join(', ');

    const typeNames = Array.from(byType.values()).map((type) => type.name);
    return `No models selected (choose from: ${typeNames.join(', ')})`;
  }

  // Legacy fallback: keys are display names. A corrupted `composition`
  // (negative, fractional, huge, null or non-numeric counts) must never leak
  // into the UI, so only the sanitised, still-positive counts are shown.
  if (unit.composition && Object.keys(unit.composition).length > 0) {
    const legacyParts = Object.entries(sanitizeLegacyComposition(unit))
      .filter(([, count]) => count > 0)
      .map(([name, count]) => `${count}x ${name}`);
    if (legacyParts.length > 0) return legacyParts.join(', ');
  }

  return `${unit.quantity || 1}x ${unit.name} Models`;
};

/**
 * Calculate total points for a unit with selected options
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
    baseCost = resolveModelGroupPoints(unit, composition);
  } else if (unit.pointsTiers && unit.pointsTiers.length > 0) {
    // Legacy 10th edition tiered point costing based on total models in the unit.
    let totalModels = 0;
    if (unit.composition && Object.keys(unit.composition).length > 0) {
      totalModels = sumCounts(sanitizeLegacyComposition(unit));
    } else if (unit.quantity) {
      totalModels = unit.quantity;
    } else if (unit.profiles) {
      totalModels = unit.profiles.reduce((sum, p) => sum + p.minQuantity, 0);
    } else {
      totalModels = 1;
    }

    // Sort tiers by models ascending
    const sortedTiers = [...unit.pointsTiers].sort((a, b) => a.models - b.models);

    // Find the tier that accommodates the total models
    const applicableTier = sortedTiers.find((tier) => totalModels <= tier.models);

    // If we exceed the max tier, use the highest tier cost (or a custom formula, but typically max tier)
    if (applicableTier) {
      baseCost = applicableTier.points;
    } else {
      baseCost = sortedTiers[sortedTiers.length - 1].points;
    }
  }

  return baseCost + optionPoints;
};

/**
 * Get selected options for a unit
 */
export const getSelectedOptions = (unit: Unit, selectedOptionIds: string[]): UnitOption[] => {
  return unit.options.filter((option) => selectedOptionIds.includes(option.id));
};

/**
 * Monotonic counter mixed into generated ids so multiple ids requested
 * within the same millisecond (e.g. rapid-click "Add"/"Duplicate") never
 * collide, even though `Date.now()` alone has only millisecond resolution.
 */
let uniqueIdCounter = 0;

const nextUniqueSuffix = (): string => {
  uniqueIdCounter = (uniqueIdCounter + 1) % 1_000_000;
  return `${Date.now()}-${uniqueIdCounter}`;
};

/**
 * Strip a previously-appended uniqueness suffix (as produced by
 * `nextUniqueSuffix`/`generateArmyUnitId`) from an id, so re-duplicating an
 * already-instantiated army unit doesn't accumulate suffixes and the
 * readable base id (e.g. "captain-in-gravis-armour") is preserved rather
 * than collapsed to its first hyphen segment.
 */
export const stripUniqueSuffix = (id: string): string => id.replace(/-\d{10,}(-\d+)?$/, '');

/**
 * Generate a globally-unique id for an army-unit instance derived from a
 * catalog unit id. Preserves the full base id (only trimming a prior
 * uniqueness suffix if one is already present) and appends a fresh
 * collision-resistant token, so this stays safe to call many times in a
 * single millisecond (e.g. rapid-click duplication).
 */
export const generateArmyUnitId = (baseUnitId: string): string => {
  return `${stripUniqueSuffix(baseUnitId)}-${nextUniqueSuffix()}`;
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
    id: generateArmyUnitId(unit.id), // Generate unique ID
    datasheetId: unit.id,
    roster: unit.faction,
    selectedOptions: selectedOptionIds,
    totalPoints,
    quantity,
  };
};

/**
 * Validate if selected options are valid for a unit
 */
export const validateUnitOptions = (unit: Unit, selectedOptionIds: string[]): boolean => {
  return selectedOptionIds.every((optionId) =>
    unit.options.some((option) => option.id === optionId)
  );
};

/**
 * Coerce a value that is supposed to be a point total into a finite,
 * non-negative number, returning `undefined` for anything else (a
 * non-numeric string smuggled in via corrupt/legacy localStorage, `NaN`,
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
