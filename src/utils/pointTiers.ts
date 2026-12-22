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
