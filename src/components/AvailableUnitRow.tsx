import React, { useState } from 'react';
import { Unit } from '../types/army';
import { hasInvulnerableSave } from '../utils/characteristics';
import { resolveUnit } from '../utils/resolveUnit';
import { getDisplayStats, getUnitPickerPrice } from '../utils/unitUtils';
import ActionButton from './ActionButton';
import PointsBadge from './PointsBadge';
import StatGrid from './StatGrid';
import WeaponRows from './WeaponRows';

interface AvailableUnitRowProps {
  unit: Unit;
  onAdd: () => void;
}

export default function AvailableUnitRow({ unit, onAdd }: AvailableUnitRowProps) {
  const [expanded, setExpanded] = useState(false);
  // Task 6.4 schema: prefer the unit's modelGroups for the preview
  // statline; a unit with no model groups shows its flat stats.
  // A [Crucible] character shows no weapon it has to pick first. `onAdd` adds the datasheet itself.
  const drawn = resolveUnit(unit);
  const displayStats = getDisplayStats(drawn);
  const price = getUnitPickerPrice(unit);

  return (
    <div className="overflow-hidden rounded-control border border-of-border bg-of-inset dark:border-of-border-dark dark:bg-of-inset-dark">
      <div
        className="flex cursor-pointer items-center justify-between gap-2 px-3 py-2 transition-colors hover:bg-of-border dark:hover:bg-of-border-strong-dark"
        onClick={() => setExpanded(!expanded)}
      >
        <span className="min-w-0 flex-1 break-words text-sm font-medium text-of-ink dark:text-of-ink-dark">
          {unit.name}
        </span>
        <div className="flex shrink-0 items-center gap-2">
          <PointsBadge label={`${price} pts`} isZero={price === 0} size="sm" className="shrink-0" />
          <ActionButton
            variant="create"
            size="sm"
            onClick={(e) => {
              e.stopPropagation();
              onAdd();
            }}
          >
            Add
          </ActionButton>
        </div>
      </div>

      {expanded && (
        <div className="border-t border-of-border bg-of-surface p-3 text-sm dark:border-of-border-dark dark:bg-of-surface-dark">
          <div className="mb-3">
            <h4 className="mb-1 text-xs font-semibold uppercase tracking-wider text-of-muted dark:text-of-muted-dark">
              Stats
            </h4>
            <StatGrid stats={displayStats} showInvulnerable={hasInvulnerableSave(drawn)} />
          </div>

          {drawn.weapons && drawn.weapons.length > 0 && (
            <div>
              <h4 className="mb-1 text-xs font-semibold uppercase tracking-wider text-of-muted dark:text-of-muted-dark">
                Weapons
              </h4>
              <WeaponRows weapons={drawn.weapons} />
            </div>
          )}
        </div>
      )}
    </div>
  );
}
