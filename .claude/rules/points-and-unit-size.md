---
paths:
  - "src/utils/unitUtils.ts"
  - "src/utils/unitNormalize.ts"
  - "src/components/ModelGroupCounter.tsx"
  - "src/components/UnitCompositionSection.tsx"
  - "src/components/UnitDetailTab.tsx"
  - "src/components/ArmyDetailTab.tsx"
  - "src/components/ArmyUnitRow.tsx"
  - "src/components/AvailableUnitRow.tsx"
  - "src/types/army.ts"
---
# Points, unit composition and minimum size

Rules source: `.agents/TABLETOP_RULES.md`. The rules below are enforced in `src/utils/unitUtils.ts` unless another place is named.

- **Tier-based, never per model.** Points come from `pointTiers` by total model count (`resolveModelGroupPoints`). Never multiply a per-model cost. Selected options add their `points` on top (`calculateUnitPoints`).
- **Pricing a total.** An exact composition match wins (zero counts ignored). Otherwise the price is the tier with the smallest model total that is at least the current total, so 7 models cost the 10-model tier. Over every tier, the largest-total tier is used. Equal totals keep data order. Never price by interpolating or by the lowest tier.
- **No tiers.** A unit without `pointTiers` costs `basePoints`. `basePoints` can disagree with the cheapest tier in some generated data, so the picker uses `getUnitPickerPrice` (cheapest tier).
- **Free units.** 0 is a valid price. Never treat 0 as missing (`getSafeUnitPoints`, `getUnitPickerPrice`). There is no upper bound: the `Max Point Tester` fixture is 200,000 points on purpose.
- **Minimum size, owner decision (task 6.15).** The minimum is the smallest tier's total model count (`getUnitMinModels`). It is never 0 models. Without usable tiers it is the sum of group minimums, never below 1. Malformed tiers are ignored (`getSmallestTier`).
- **Where the minimum is enforced.** `normalizeModelGroupComposition` raises a composition to it (`raiseToUnitMinimum`); `applyModelGroupDelta` stops a "-" click at it; `UnitDetailTab` computes `atUnitFloor`, and `ModelGroupCounter` disables "-". Load and import repair stored units with `normalizeStoredUnit`.
- **Ceiling.** The most models a unit may have is the largest tier total (`getUnitModelCeiling`), not the sum of group maxima. `applyModelGroupDelta` and `atUnitCeiling` enforce it.
- **Counts.** Composition counts are whole numbers, floored and clamped to each group's min and max (`normalizeModelGroupComposition`).
- **`totalPoints` is recalculated on load and import** (`normalizeStoredUnit`), so a stale stored price cannot survive. Every edit that changes composition or options must recalculate it with `calculateUnitPoints` (see the handlers in `UnitDetailTab`). Show points with `getSafeUnitPoints`, never raw `totalPoints`.
- **Legacy fields.** `profiles`, `pointsTiers`, `stats`, `quantity` and the profile-name-keyed `composition` are deprecated. They are used only when a unit has no `modelGroups`: `calculateUnitPoints` (legacy `pointsTiers` path, counts clamped by `sanitizeLegacyComposition`), `applyLegacyProfileDelta`, `describeUnitComposition`, `getDisplayStats`. Keep them working, because old saved armies and imports can contain them. Do not build new features on them.
- **Legacy minimum.** `applyLegacyProfileDelta` keeps a legacy unit from reaching 0 models. `normalizeStoredUnit` does not raise legacy units.
- **Do not duplicate.** Components call these functions; they do not compute points or limits themselves.
- **Changing a rule here** reprices saved armies silently on next load. Check `storedArmies.ts` and `armyIO.ts` too.
