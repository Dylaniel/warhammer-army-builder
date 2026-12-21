---
paths:
  - "src/utils/unitUtils.ts"
  - "src/utils/armyDefinitions.ts"
  - "src/utils/unitNormalize.ts"
  - "src/utils/unitWarnings.ts"
  - "src/utils/wargearLimits.ts"
  - "src/utils/typeWargear.ts"
  - "src/utils/unitTypeWargear.ts"
  - "src/utils/typeReasons.ts"
  - "src/components/WargearTypeBlock.tsx"
  - "src/components/UnitCompositionSection.tsx"
  - "src/components/UnitDetailTab.tsx"
  - "src/components/ArmyDetailTab.tsx"
  - "src/utils/armyLimits.ts"
  - "src/utils/armyForm.ts"
  - "src/components/ArmyUnitRow.tsx"
  - "src/components/AvailableUnitRow.tsx"
  - "src/types/army.ts"
  - "src/utils/storedArmies.ts"
  - "src/utils/armyIO.ts"
---
# Points, unit composition and minimum size

Rules source: `.agents/TABLETOP_RULES.md`. The rules below are enforced in `src/utils/unitUtils.ts` unless another place is named.

- **Tier-based, never per model.** Points come from `pointTiers` by total model count (`resolveModelGroupPoints`). Never multiply a per-model cost. Selected options add their `points` on top (`calculateUnitPoints`).
- **Pricing a total.** An exact composition match wins (zero counts ignored). Otherwise the price is the tier with the smallest model total that is at least the current total, so 7 models cost the 10-model tier. Over every tier, the largest-total tier is used. Equal totals keep data order. Never price by interpolating or by the lowest tier.
- **No tiers.** A unit without `pointTiers` costs `basePoints`. `basePoints` can disagree with the cheapest tier in some generated data, so the picker uses `getUnitPickerPrice` (cheapest tier).
- **Free units.** 0 is a valid price. Never treat 0 as missing (`getSafeUnitPoints`, `getUnitPickerPrice`). A unit's price has no upper bound; the `Max Point Tester` fixture is 2,500 points, enough to trip the over-limit warning on a 2,000-point list.
- **Army ceiling, owner decision (task 6.21).** No army may go above 4,000 points (`ARMY_POINTS_CEILING`, `src/utils/armyLimits.ts`). A change is refused when the new total is above 4,000 **and** above the current total, so an army already over may shrink or stay, never grow (`wouldExceedCeiling`). `ArmyDetailTab` checks in each handler and again inside each `onArmyUpdate` updater (`keepWithinCeiling`, which returns the same army object on refusal). Every new path that adds units or raises a price must do both. The army's own points limit stays a warning; the limit itself may not exceed 4,000 (`getPointsLimitError`). Saved armies over either bound load unchanged.
- **Minimum size, owner decision (task 6.15).** The minimum is the smallest tier's total model count (`getUnitMinModels`). It is never 0 models. Without usable tiers it is the sum of group minimums, never below 1. Malformed tiers are ignored (`getSmallestTier`).
- **Where the minimum is enforced.** `normalizeModelGroupComposition` raises a composition to it (`raiseToUnitMinimum`); `applyModelGroupDelta` stops a "-" click at it. The unit screen's type header (`changeTypeCount` in `typeWargear.ts`, task 8.04) clicks through `applyModelGroupDelta` and `moveModel`, and `getUnitTypeView`'s `canDecrease` is true exactly when that click would change something, so `WargearTypeBlock` disables "-" otherwise (`typeReasons.ts` says why). `getModelGroupCounterState` (6.9b) follows the same rule but has no screen caller since 8.04. Load and import repair stored units with `normalizeStoredUnit`.
- **Ceiling.** The most models a unit may have is the largest tier total (`getUnitModelCeiling`), not the sum of group maxima. `applyModelGroupDelta` enforces it, and the type header's "+" is disabled there (`canIncrease`).
- **Counts.** Composition counts are whole numbers. Load (`normalizeModelGroupComposition`) floors them and clamps each to the widest range its group can ever take: its `minQuantity` / `maxQuantity` widened by its own `limitModifiers` (task 6.9b), never to the limits of the current state, so a legal count that depends on the unit's size or picks survives a reload.
- **Effective group limits** (task 6.9b). A click is judged against `getModelGroupBounds` (the group's bounds after its `limitModifiers`, via `wargearLimits.ts`): allowed if the new count fits the limits before or after the click (Sternguard's second special-weapon veteran exists only at exactly 10 models, which the click itself reaches). A count already over a limit is kept, may go down, and is warned about (`getUnitWarnings`); a warning never blocks. Wargear picks never change a price (`applyWargearChange` leaves `totalPoints` alone).
- **`totalPoints` is recalculated on load and import** (`normalizeStoredUnit`), so a stale stored price cannot survive. Every edit that changes composition or options must recalculate it with `calculateUnitPoints` (the legacy handlers in `UnitDetailTab`; the type wrappers in `unitTypeWargear.ts` for a unit with model groups). Show points with `getSafeUnitPoints`, never raw `totalPoints`.
- **Legacy fields.** `profiles`, `pointsTiers`, `stats`, `quantity` and the profile-name-keyed `composition` are deprecated. They are used only when a unit has no `modelGroups`: `calculateUnitPoints` (legacy `pointsTiers` path, counts clamped by `sanitizeLegacyComposition`), `applyLegacyProfileDelta`, `describeUnitComposition`, `getDisplayStats`. Keep them working, because old saved armies and imports can contain them. Do not build new features on them.
- **Legacy minimum.** `applyLegacyProfileDelta` keeps a legacy unit from reaching 0 models. `normalizeStoredUnit` does not raise legacy units.
- **Do not duplicate.** Components call these functions; they do not compute points or limits themselves.
- **Changing a rule here** reprices saved armies silently on next load. Check `storedArmies.ts` and `armyIO.ts` too.
