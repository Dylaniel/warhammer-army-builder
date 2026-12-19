import React, { useState } from 'react';
import { Unit } from '../types/army';
import { getDisplayStats, getUnitPickerPrice } from '../utils/unitUtils';
import ActionButton from './ActionButton';
import PointsBadge from './PointsBadge';
import StatGrid from './StatGrid';

interface AvailableUnitRowProps {
  unit: Unit;
  onAdd: () => void;
}

export default function AvailableUnitRow({ unit, onAdd }: AvailableUnitRowProps) {
  const [expanded, setExpanded] = useState(false);
  // Task 6.4 schema: prefer the unit's modelGroups for the preview
  // statline, falling back to legacy profiles/stats so unmigrated or
  // malformed data can never crash this row.
  const displayStats = getDisplayStats(unit);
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
            <StatGrid stats={displayStats} />
          </div>

          {unit.weapons && unit.weapons.length > 0 && (
            <div>
              <h4 className="mb-1 text-xs font-semibold uppercase tracking-wider text-of-muted dark:text-of-muted-dark">
                Weapons
              </h4>
              <div className="space-y-1">
                {unit.weapons.map((w) => (
                  <div
                    key={w.id}
                    className="grid grid-cols-12 items-center gap-1 rounded-control border border-of-border bg-of-inset p-2 text-xs dark:border-of-border-dark dark:bg-of-inset-dark"
                  >
                    <div
                      className="col-span-5 truncate font-medium text-of-ink dark:text-of-ink-dark"
                      title={w.name}
                    >
                      {w.name}
                    </div>
                    <div
                      className="col-span-2 text-center text-of-muted dark:text-of-muted-dark"
                      title="Range"
                    >
                      {w.range === 'Melee' ? 'Melee' : `${w.range}"`}
                    </div>
                    <div
                      className="col-span-1 text-center text-of-muted dark:text-of-muted-dark"
                      title="Attacks"
                    >
                      {w.attacks}
                    </div>
                    <div
                      className="col-span-3 text-center text-of-muted dark:text-of-muted-dark"
                      title="Strength / AP"
                    >
                      S{w.strength} AP{w.armourPenetration}
                    </div>
                    <div
                      className="col-span-1 text-center text-of-muted dark:text-of-muted-dark"
                      title="Damage"
                    >
                      {w.damage}
                    </div>
                  </div>
                ))}
              </div>
            </div>
          )}
        </div>
      )}
    </div>
  );
}
