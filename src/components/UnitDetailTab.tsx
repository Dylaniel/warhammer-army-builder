import React, { useMemo, useState } from 'react';
import { Unit } from '../types/army';
import { calculateUnitPoints, getSafeUnitPoints } from '../utils/unitUtils';
import { getTypeLabels } from '../utils/typeLabels';
import { getHeaderReasons } from '../utils/typeReasons';
import {
  applyTypeCountChange,
  applyTypeItemChange,
  applyTypeWargearChange,
  describeRemovedPicks,
  getUnitTypeView,
  getUnitTypeWarnings,
} from '../utils/unitTypeWargear';
import type { OnPicksRemoved } from '../utils/unitTypeWargear';
import { describePickChanges, resolveUnit } from '../utils/resolveUnit';
import type { WargearAction } from '../utils/wargearSelection';
import ActionButton from './ActionButton';
import CrucibleChoiceSections from './CrucibleChoiceSections';
import CrucibleNoticeBanner from './CrucibleNoticeBanner';
import PointsBadge from './PointsBadge';
import SurfaceCard from './SurfaceCard';
import UnitAbilitiesSection from './UnitAbilitiesSection';
import UnitCompositionSection from './UnitCompositionSection';
import UnitModelsSection from './UnitModelsSection';
import UnitStatsCard from './UnitStatsCard';

interface UnitDetailTabProps {
  unit: Unit;
  onBack: () => void;
  /** Functional updater against latest committed unit state; returns false when refused. */
  onUpdate: (update: (prevUnit: Unit) => Unit) => boolean;
  /** Item counts carried by all other units in the army (for [Crucible] `armyMax` checks). */
  otherArmyItemCounts?: ReadonlyMap<string, number>;
}

export default function UnitDetailTab({
  unit,
  onBack,
  onUpdate,
  otherArmyItemCounts,
}: UnitDetailTabProps) {
  const typeViews = useMemo(() => getUnitTypeView(unit), [unit]);
  const typeLabels = useMemo(() => getTypeLabels(unit), [unit]);
  const typeWarnings = useMemo(() => getUnitTypeWarnings(unit), [unit]);
  const typeReasons = useMemo(() => getHeaderReasons(unit, typeViews), [unit, typeViews]);
  const pickChanges = useMemo(() => describePickChanges(unit), [unit]);
  const drawn = useMemo(() => resolveUnit(unit), [unit]);
  const [removedPicks, setRemovedPicks] = useState<string[]>([]);

  if (unit.missingDatasheet === true) {
    return (
      <div className="px-4 py-3 space-y-4">
        <ActionButton variant="secondary" size="sm" onClick={onBack}>
          Back to Roster
        </ActionButton>
        <SurfaceCard>
          <div role="status" className="text-sm text-of-ink dark:text-of-ink-dark">
            <p className="font-bold mb-2">{unit.name}</p>
            <p className="text-of-muted dark:text-of-muted-dark">
              Datasheet unavailable; not counted in points. This unit&apos;s datasheet could not be
              found in the current data, so its stats and composition can&apos;t be shown. Your
              choices for it are kept. If the data failed to load, reload the page to try again.
            </p>
          </div>
        </SurfaceCard>
      </div>
    );
  }

  const modelGroups =
    drawn.modelGroups && Object.keys(drawn.modelGroups).length > 0 ? drawn.modelGroups : null;

  const change = (apply: (from: Unit, onRemoved?: OnPicksRemoved) => Unit) => {
    let removed: string[] = [];
    apply(unit, (names) => (removed = names));
    setRemovedPicks(onUpdate((prevUnit) => apply(prevUnit)) ? removed : []);
  };
  const handleItemChange = (typeId: string, itemKey: string, action: 'add' | 'remove') =>
    change((from, onRemoved) => applyTypeItemChange(from, typeId, itemKey, action, onRemoved));
  const handleCountChange = (typeId: string, delta: number) =>
    change((from, onRemoved) => applyTypeCountChange(from, typeId, delta, onRemoved));
  const handleGroupChange = (typeId: string, optionId: string, action: WargearAction) =>
    change((from, onRemoved) => applyTypeWargearChange(from, typeId, optionId, action, onRemoved));

  const handleQuantityChange = (delta: number) => {
    onUpdate((prevUnit) => {
      const next = Math.max(1, (prevUnit.quantity || 1) + delta);
      const updatedUnit: Unit = { ...prevUnit, quantity: next };
      updatedUnit.totalPoints = calculateUnitPoints(updatedUnit, updatedUnit.selectedOptions);
      return updatedUnit;
    });
  };

  const unitPoints = getSafeUnitPoints(unit);
  const removedNotice = describeRemovedPicks(removedPicks);
  const isCrucible = unit.crucible === true;
  return (
    <div className="relative pb-4">
      <div className="sticky top-0 z-40 bg-of-surface/95 dark:bg-of-surface-dark/95 backdrop-blur-sm border-b border-of-border dark:border-of-border-dark px-4 py-2.5 mb-3 flex justify-between items-center gap-2">
        <ActionButton variant="secondary" size="sm" onClick={onBack}>
          Back to Roster
        </ActionButton>
        <PointsBadge label={`${unitPoints} pts`} isZero={unitPoints === 0} size="sm" />
      </div>

      {isCrucible && (
        <CrucibleNoticeBanner notice={removedNotice} onDismiss={() => setRemovedPicks([])} />
      )}

      <div className="px-4 relative z-10 space-y-4">
        <UnitStatsCard
          unit={drawn}
          modelGroups={modelGroups}
          typeLabels={typeLabels}
          changes={isCrucible ? pickChanges : undefined}
        />

        {modelGroups ? (
          isCrucible ? (
            <CrucibleChoiceSections
              unit={unit}
              typeViews={typeViews}
              otherArmyItemCounts={otherArmyItemCounts}
              labels={typeLabels}
              warnings={typeWarnings}
              totalPoints={unitPoints}
              onGroupChange={handleGroupChange}
            />
          ) : (
            <UnitModelsSection
              views={typeViews}
              labels={typeLabels}
              reasons={typeReasons}
              warnings={typeWarnings}
              notice={removedNotice}
              totalPoints={unitPoints}
              onItemChange={handleItemChange}
              onCountChange={handleCountChange}
              onGroupChange={handleGroupChange}
            />
          )
        ) : (
          <UnitCompositionSection unit={unit} onQuantityChange={handleQuantityChange} />
        )}

        {drawn.abilities && drawn.abilities.length > 0 && (
          <UnitAbilitiesSection abilities={drawn.abilities} />
        )}
      </div>
    </div>
  );
}
