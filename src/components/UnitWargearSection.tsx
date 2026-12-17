import React, { useState } from 'react';
import type { ModelGroupWargearView, WargearAction } from '../utils/wargearSelection';
import WargearModelGroupBlock from './WargearModelGroupBlock';

interface UnitWargearSectionProps {
  /** Per model group with models and something to choose (`getUnitWargearView`). */
  view: ModelGroupWargearView[];
  /** What is over a limit or still to choose (`getUnitWarnings`). Never blocks anything. */
  warnings: string[];
  onChange: (modelGroupId: string, optionId: string, action: WargearAction) => void;
}

/**
 * The unit's wargear accordion (task 6.9b): the warnings first, then each model group's loadout
 * and choices. Renders nothing for a unit with nothing to choose and nothing to warn about.
 */
export default function UnitWargearSection({ view, warnings, onChange }: UnitWargearSectionProps) {
  const [isWargearOpen, setIsWargearOpen] = useState(true);
  if (view.length === 0 && warnings.length === 0) return null;

  return (
    <div className="bg-gray-800 dark:bg-gray-800 rounded-lg shadow-md overflow-hidden">
      <button
        className="w-full flex justify-between items-center p-4 bg-gray-700 text-white font-bold uppercase hover:bg-gray-600 transition-colors"
        onClick={() => setIsWargearOpen(!isWargearOpen)}
      >
        <span>Wargear Options</span>
        <span>{isWargearOpen ? '▼' : '▶'}</span>
      </button>
      {isWargearOpen && (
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
          {view.map((modelGroup) => (
            <WargearModelGroupBlock key={modelGroup.id} view={modelGroup} onChange={onChange} />
          ))}
        </div>
      )}
    </div>
  );
}
