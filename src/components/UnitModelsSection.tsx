import React, { useState } from 'react';
import type { HeaderReasons } from '../utils/typeReasons';
import type { TypeView } from '../utils/typeWargear';
import type { WargearAction } from '../utils/wargearSelection';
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
  totalPoints,
  onItemChange,
  onCountChange,
  onGroupChange,
}: UnitModelsSectionProps) {
  const [isOpen, setIsOpen] = useState(true);

  return (
    <div className="bg-gray-800 dark:bg-gray-800 rounded-lg shadow-md overflow-hidden">
      <button
        className="w-full flex justify-between items-center p-4 bg-gray-700 text-white font-bold uppercase hover:bg-gray-600 transition-colors"
        aria-expanded={isOpen}
        onClick={() => setIsOpen(!isOpen)}
      >
        <span>Models and Wargear</span>
        <span>{isOpen ? '▼' : '▶'}</span>
      </button>
      {isOpen && (
        <div className="p-4 text-gray-300 text-sm space-y-4">
          {warnings.length > 0 && (
            <ul
              role="status"
              className="rounded border border-amber-400 bg-amber-100 text-amber-900 dark:border-amber-600 dark:bg-amber-900/40 dark:text-amber-100 p-2 text-xs space-y-1"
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
          <div className="text-sm text-gray-400 border-t border-gray-700 pt-3">
            Total unit cost: <span className="font-bold text-yellow-400">{totalPoints} pts</span>
          </div>
        </div>
      )}
    </div>
  );
}
