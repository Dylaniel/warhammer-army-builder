import React, { useState } from 'react';
import { Unit } from '../types/army';
import { getSafeUnitPoints } from '../utils/unitUtils';
import AccordionCard from './AccordionCard';
import PointsBadge from './PointsBadge';
import StepperButton from './StepperButton';

interface UnitCompositionSectionProps {
  unit: Unit;
  legacyComposition: Record<string, number>;
  onCompositionChange: (profileName: string, delta: number, min: number, max: number) => void;
  onLegacyQuantityChange: (delta: number) => void;
}

/**
 * The composition accordion of a legacy unit, one without `modelGroups` (profile counters, or a
 * single quantity). A unit with model groups uses `UnitModelsSection` instead (task 8.04).
 */
export default function UnitCompositionSection({
  unit,
  legacyComposition,
  onCompositionChange,
  onLegacyQuantityChange,
}: UnitCompositionSectionProps) {
  const [isCompositionOpen, setIsCompositionOpen] = useState(true);
  const unitPoints = getSafeUnitPoints(unit);

  return (
    <AccordionCard
      title="Unit Composition"
      open={isCompositionOpen}
      onToggle={() => setIsCompositionOpen(!isCompositionOpen)}
    >
      <div className="text-of-ink dark:text-of-ink-dark">
        {unit.profiles && unit.profiles.length > 0 ? (
          <div className="mb-4 space-y-3">
            {unit.profiles.map((profile) => {
              const current = legacyComposition[profile.name] ?? profile.minQuantity;
              const canDecrease = current > profile.minQuantity;
              const canIncrease = current < profile.maxQuantity;
              return (
                <div key={profile.name} className="flex items-center justify-between gap-2">
                  <div className="min-w-0">
                    <div className="text-sm font-medium text-of-ink dark:text-of-ink-dark">
                      {profile.name}
                    </div>
                    <div className="text-xs text-of-muted dark:text-of-muted-dark">
                      Min: {profile.minQuantity} | Max: {profile.maxQuantity}
                    </div>
                  </div>
                  <div className="flex shrink-0 items-center space-x-3 rounded-control border border-of-border bg-of-inset p-1 dark:border-of-border-dark dark:bg-of-inset-dark">
                    <StepperButton
                      variant="secondary"
                      onClick={() =>
                        onCompositionChange(
                          profile.name,
                          -1,
                          profile.minQuantity,
                          profile.maxQuantity
                        )
                      }
                      disabled={!canDecrease}
                    >
                      -
                    </StepperButton>
                    <span className="min-w-[2ch] text-center text-base font-bold tabular-nums text-of-ink dark:text-of-ink-dark">
                      {current}
                    </span>
                    <StepperButton
                      variant="primary"
                      onClick={() =>
                        onCompositionChange(
                          profile.name,
                          1,
                          profile.minQuantity,
                          profile.maxQuantity
                        )
                      }
                      disabled={!canIncrease}
                    >
                      +
                    </StepperButton>
                  </div>
                </div>
              );
            })}
          </div>
        ) : (
          <div className="mb-4 flex items-center justify-between gap-2">
            <div className="min-w-0">
              <div className="text-base font-medium text-of-ink dark:text-of-ink-dark">
                Model Quantity
              </div>
              <div className="text-xs text-of-muted dark:text-of-muted-dark">
                Scale the unit size (Legacy)
              </div>
            </div>
            <div className="flex shrink-0 items-center space-x-3 rounded-control border border-of-border bg-of-inset p-1 dark:border-of-border-dark dark:bg-of-inset-dark">
              <StepperButton variant="secondary" onClick={() => onLegacyQuantityChange(-1)}>
                -
              </StepperButton>
              <span className="min-w-[2ch] text-center text-base font-bold tabular-nums text-of-ink dark:text-of-ink-dark">
                {unit.quantity || 1}
              </span>
              <StepperButton variant="primary" onClick={() => onLegacyQuantityChange(1)}>
                +
              </StepperButton>
            </div>
          </div>
        )}

        <div className="flex items-center justify-between border-t border-of-border pt-3 text-sm text-of-muted dark:border-of-border-dark dark:text-of-muted-dark">
          <span>Total unit cost:</span>
          <PointsBadge label={`${unitPoints} pts`} isZero={unitPoints === 0} size="sm" />
        </div>
      </div>
    </AccordionCard>
  );
}
