import React, { useMemo } from 'react';
import { Unit } from '../types/army';
import { describeUnitComposition, getSafeUnitPoints } from '../utils/unitUtils';
import { getUnitTypeWarnings } from '../utils/unitTypeWargear';

interface ArmyUnitRowProps {
  unit: Unit;
  category: string;
  isMenuOpen: boolean;
  onSelect: () => void;
  onToggleMenu: () => void;
  onCloseMenu: () => void;
  onDuplicate: () => void;
  onMakeWarlord: () => void;
  onDelete: () => void;
}

export default function ArmyUnitRow({
  unit,
  category,
  isMenuOpen,
  onSelect,
  onToggleMenu,
  onCloseMenu,
  onDuplicate,
  onMakeWarlord,
  onDelete,
}: ArmyUnitRowProps) {
  // The same type warnings the unit screen lists, so the badge count matches (task 8.04).
  const warnings = useMemo(() => getUnitTypeWarnings(unit), [unit]);
  return (
    <div
      key={unit.id}
      onClick={() => onSelect()}
      className="relative flex justify-between items-center py-3 px-3 bg-gray-100 dark:bg-gray-600 rounded cursor-pointer hover:bg-gray-200 dark:hover:bg-gray-500 transition-colors"
    >
      <div className="flex flex-col">
        <div className="flex items-center">
          <span className="font-medium text-gray-900 dark:text-white">{unit.name}</span>
          {unit.isWarlord && (
            <span className="ml-2 px-1.5 py-0.5 bg-yellow-500 text-yellow-900 text-[10px] font-bold rounded uppercase tracking-wider">
              HQ
            </span>
          )}
        </div>
        {unit.missingDatasheet === true ? (
          // A stand-in for a datasheet that is not available: its stored choices are kept, but it
          // has no composition to describe and no price.
          <div className="mt-1">
            <span className="px-1.5 py-0.5 bg-red-100 text-red-800 dark:bg-red-900 dark:text-red-100 text-[10px] font-bold rounded">
              Datasheet unavailable; not counted in points
            </span>
          </div>
        ) : (
          <div className="text-xs text-gray-500 dark:text-gray-400 mt-1">
            {describeUnitComposition(unit)}
          </div>
        )}
        {warnings.length > 0 && (
          // A non-blocking heads-up: a required wargear choice is unpicked, or something is over a
          // limit. The unit screen's Models and Wargear section lists each one.
          <div className="mt-1">
            <span
              title={warnings.join('\n')}
              className="px-1.5 py-0.5 bg-amber-100 text-amber-900 dark:bg-amber-900 dark:text-amber-100 text-[10px] font-bold rounded"
            >
              {warnings.length === 1 ? '1 thing to check' : `${warnings.length} things to check`}
            </span>
          </div>
        )}
      </div>
      <div className="flex items-center">
        <span className="text-sm font-bold text-gray-700 dark:text-gray-200 mr-3">
          {getSafeUnitPoints(unit)} pts
        </span>
        <button
          onClick={(e) => {
            e.stopPropagation();
            onToggleMenu();
          }}
          className="p-1 text-gray-500 hover:text-gray-800 dark:text-gray-400 dark:hover:text-white transition-colors"
        >
          <svg
            xmlns="http://www.w3.org/2000/svg"
            className="h-5 w-5"
            viewBox="0 0 20 20"
            fill="currentColor"
          >
            <path d="M10 6a2 2 0 110-4 2 2 0 010 4zM10 12a2 2 0 110-4 2 2 0 010 4zM10 18a2 2 0 110-4 2 2 0 010 4z" />
          </svg>
        </button>

        {isMenuOpen && (
          <>
            {/* Invisible overlay to catch clicks outside the dropdown */}
            <div
              className="fixed inset-0 z-40"
              onClick={(e) => {
                e.stopPropagation();
                onCloseMenu();
              }}
            />
            <div className="absolute right-0 top-10 mt-1 w-32 bg-white dark:bg-gray-800 rounded-md shadow-lg z-[50] border border-gray-200 dark:border-gray-700 overflow-hidden">
              <div className="py-1 text-sm flex flex-col relative z-50">
                <button
                  onClick={(e) => {
                    e.stopPropagation();
                    onDuplicate();
                  }}
                  className="w-full text-left px-4 py-2 text-gray-700 dark:text-gray-300 hover:bg-gray-100 dark:hover:bg-gray-700"
                >
                  Duplicate
                </button>
                {category === 'Characters' && (
                  <button
                    onClick={(e) => {
                      e.stopPropagation();
                      if (!unit.isWarlord) {
                        onMakeWarlord();
                      }
                    }}
                    disabled={unit.isWarlord}
                    className={`w-full text-left px-4 py-2 ${unit.isWarlord ? 'text-gray-400 dark:text-gray-500 cursor-not-allowed' : 'text-gray-700 dark:text-gray-300 hover:bg-gray-100 dark:hover:bg-gray-700'}`}
                  >
                    Make Warlord (HQ)
                  </button>
                )}
                <button
                  onClick={(e) => {
                    e.stopPropagation();
                    onDelete();
                  }}
                  className="w-full text-left px-4 py-2 text-red-600 hover:bg-gray-100 dark:hover:bg-gray-700"
                >
                  Delete
                </button>
              </div>
            </div>
          </>
        )}
      </div>
    </div>
  );
}
