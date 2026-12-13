import React from 'react';
import { Unit } from '../types/army';
import AvailableUnitRow from './AvailableUnitRow';
import ArmyUnitRow from './ArmyUnitRow';

interface CategorySectionProps {
  category: string;
  categoryUnits: Unit[];
  availableUnits: Unit[];
  isExpanded: boolean;
  loading: boolean;
  openMenuId: string | null;
  onToggleCategory: () => void;
  onSelectUnit: (unitId: string) => void;
  onToggleMenu: (unitId: string) => void;
  onCloseMenu: () => void;
  onDuplicate: (unit: Unit) => void;
  onMakeWarlord: (unitId: string) => void;
  onDelete: (unitId: string) => void;
  onAddUnit: (unit: Unit) => void;
}

export default function CategorySection({
  category,
  categoryUnits,
  availableUnits,
  isExpanded,
  loading,
  openMenuId,
  onToggleCategory,
  onSelectUnit,
  onToggleMenu,
  onCloseMenu,
  onDuplicate,
  onMakeWarlord,
  onDelete,
  onAddUnit,
}: CategorySectionProps) {
  return (
    <div key={category} className="bg-gray-200 dark:bg-gray-700 rounded-lg">
      <div className="w-full flex items-center justify-between py-3 px-4 text-lg font-bold uppercase text-gray-800 dark:text-gray-100 text-left">
        <span>{category}</span>
        <button
          onClick={() => onToggleCategory()}
          className="w-8 h-8 flex items-center justify-center bg-green-600 hover:bg-green-700 text-white rounded ml-2"
          title={`Add to ${category}`}
          type="button"
        >
          <svg
            xmlns="http://www.w3.org/2000/svg"
            className="h-5 w-5"
            fill="none"
            viewBox="0 0 24 24"
            stroke="currentColor"
            strokeWidth={2}
          >
            <path strokeLinecap="round" strokeLinejoin="round" d="M12 4v16m8-8H4" />
          </svg>
        </button>
      </div>

      {/* Display units in this category */}
      {categoryUnits.length > 0 && (
        <div className="px-4 pb-3 space-y-2">
          {categoryUnits.map((unit) => (
            <ArmyUnitRow
              key={unit.id}
              unit={unit}
              category={category}
              isMenuOpen={openMenuId === unit.id}
              onSelect={() => onSelectUnit(unit.id)}
              onToggleMenu={() => onToggleMenu(unit.id)}
              onCloseMenu={onCloseMenu}
              onDuplicate={() => onDuplicate(unit)}
              onMakeWarlord={() => onMakeWarlord(unit.id)}
              onDelete={() => onDelete(unit.id)}
            />
          ))}
        </div>
      )}

      {/* Show available units when expanded */}
      {isExpanded && (
        <div className="px-4 pb-3 space-y-2 border-t border-gray-300 dark:border-gray-600">
          <div className="pt-2 text-sm font-medium text-gray-700 dark:text-gray-300">
            Available Units:
          </div>
          {loading ? (
            <div className="text-sm text-gray-500 dark:text-gray-400 py-2 animate-pulse">
              Loading faction data...
            </div>
          ) : (
            <>
              {availableUnits.map((unit) => (
                <AvailableUnitRow key={unit.id} unit={unit} onAdd={() => onAddUnit(unit)} />
              ))}
              {availableUnits.length === 0 && (
                <div className="text-sm text-gray-500 dark:text-gray-400 py-2">
                  No units available for this category.
                </div>
              )}
            </>
          )}
        </div>
      )}
    </div>
  );
}
