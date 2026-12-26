/**
 * Which of a unit's point tiers can be read at all. A leaf module (types only), so that both
 * `unitUtils.ts` (which re-exports it) and `modelTypes.ts` can import it without a cycle.
 */

import type { Unit, UnitPointTier } from '../types/army';

/** True for a map of finite, non-negative counts (a usable tier composition). */
export const isCountMap = (value: unknown): value is Record<string, number> =>
  typeof value === 'object' &&
  value !== null &&
  !Array.isArray(value) &&
  Object.values(value).every((n) => typeof n === 'number' && Number.isFinite(n) && n >= 0);

const hasPositiveModels = (composition: Record<string, number>): boolean =>
  Object.values(composition).reduce((sum, count) => sum + count, 0) > 0;

/**
 * The unit's tiers that are plain objects with a usable composition (at least one model) and a
 * finite, non-negative `points` value, in data order. Malformed tiers are skipped so corrupt
 * stored data or partial fixtures cannot crash pricing or produce a 0-model minimum.
 */
export const getUsableTiers = (unit: Unit): UnitPointTier[] =>
  (unit && Array.isArray(unit.pointTiers) ? unit.pointTiers : []).filter(
    (tier): tier is UnitPointTier =>
      typeof tier === 'object' &&
      tier !== null &&
      !Array.isArray(tier) &&
      isCountMap(tier.composition) &&
      hasPositiveModels(tier.composition) &&
      typeof tier.points === 'number' &&
      Number.isFinite(tier.points) &&
      tier.points >= 0
  );
