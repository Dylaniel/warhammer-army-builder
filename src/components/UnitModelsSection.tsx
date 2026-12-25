import React, { useState } from 'react';
import type { HeaderReasons } from '../utils/typeReasons';
import type { TypeView } from '../utils/typeWargear';
import type { WargearAction } from '../utils/wargearSelection';
import AccordionCard from './AccordionCard';
import PointsBadge from './PointsBadge';
import WargearTypeBlock from './WargearTypeBlock';

interface UnitModelsSectionProps {
  /** One view per model type (`getUnitTypeView`), built once per render by the caller. */
  views: TypeView[];
  /** The shown name per type id (`getTypeLabels`). */
  labels: Record<string, string>;
  /** Why each type's disabled header buttons are disabled (`getHeaderReasons`), by type id. */
  reasons: Record<string, HeaderReasons>;
  /** What is over a limit or still to choose (`getUnitTypeWarnings`). Never blocks anything. */
  warnings: string[];
  /** The line naming the picks the last click took off (`describeRemovedPicks`), or `null`. */
  notice: string | null;
  totalPoints: number;
  onItemChange: (typeId: string, itemKey: string, action: 'add' | 'remove') => void;
  onCountChange: (typeId: string, delta: number) => void;
  onGroupChange: (typeId: string, optionId: string, action: WargearAction) => void;
}

/**
 * The "Models and Wargear" accordion of a unit with model groups (task 8.04): the warnings, then
 * one block per model type (`WargearTypeBlock`), then the unit's total cost. It replaces the old
 * Unit Composition counters and Wargear Options sections.
 */
export default function UnitModelsSection({
  views,
  labels,
  reasons,
  warnings,
  notice,
  totalPoints,
  onItemChange,
  onCountChange,
  onGroupChange,
}: UnitModelsSectionProps) {
  const [isOpen, setIsOpen] = useState(true);

  return (
    <AccordionCard title="Models and Wargear" open={isOpen} onToggle={() => setIsOpen(!isOpen)}>
      <div className="space-y-4 text-sm text-of-ink dark:text-of-ink-dark">
        {notice !== null && (
          <p role="status" className="text-xs text-of-muted dark:text-of-muted-dark">
            {notice}
          </p>
        )}
        {warnings.length > 0 && (
          <ul
            role="status"
            className="space-y-1 rounded-control border border-of-warning-border bg-of-warning-bg p-2.5 text-xs text-of-warning-ink dark:border-of-warning-border-dark dark:bg-of-warning-bg-dark dark:text-of-warning-ink-dark"
          >
            {warnings.map((warning, index) => (
              <li key={`${index}-${warning}`}>{warning}</li>
            ))}
          </ul>
        )}
        {views.map((view) => (
          <WargearTypeBlock
            key={view.id}
            view={view}
            label={labels[view.id] ?? view.name}
            reasons={reasons[view.id]}
            onItemChange={onItemChange}
            onCountChange={onCountChange}
            onGroupChange={onGroupChange}
          />
        ))}
        <div className="flex items-center justify-between border-t border-of-border pt-3 text-sm text-of-muted dark:border-of-border-dark dark:text-of-muted-dark">
          <span>Total unit cost:</span>
          <PointsBadge label={`${totalPoints} pts`} isZero={totalPoints === 0} size="sm" />
        </div>
      </div>
    </AccordionCard>
  );
}
