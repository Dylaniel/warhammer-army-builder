import React from 'react';
import { Unit } from '../types/army';
import AvailableUnitRow from './AvailableUnitRow';
import ArmyUnitRow from './ArmyUnitRow';
import StepperButton from './StepperButton';
import SurfaceCard from './SurfaceCard';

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
    <SurfaceCard padding="sm">
      <div className="flex items-center justify-between px-1 py-1 text-left text-base font-bold uppercase tracking-wide text-of-ink dark:text-of-ink-dark">
        <span>{category}</span>
        <StepperButton
          variant="create"
          onClick={() => onToggleCategory()}
          title={`Add to ${category}`}
          aria-label={`Add to ${category}`}
          aria-expanded={isExpanded}
          className="ml-2"
        >
          <svg
            aria-hidden="true"
            xmlns="http://www.w3.org/2000/svg"
            className="h-4 w-4"
            fill="none"
            viewBox="0 0 24 24"
            stroke="currentColor"
            strokeWidth={2.5}
          >
            <path strokeLinecap="round" strokeLinejoin="round" d="M12 4v16m8-8H4" />
          </svg>
        </StepperButton>
      </div>

      {/* Display units in this category */}
      {categoryUnits.length > 0 && (
        <div className="mt-2 space-y-2">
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
        <div className="mt-3 space-y-2 border-t border-of-border pt-3 dark:border-of-border-dark">
          <div className="text-xs font-semibold uppercase tracking-wider text-of-muted dark:text-of-muted-dark">
            Available Units:
          </div>
          {loading ? (
            <div className="animate-pulse py-2 text-sm text-of-subtle dark:text-of-subtle-dark">
              Loading faction data...
            </div>
          ) : (
            <>
              {availableUnits.map((unit) => (
                <AvailableUnitRow key={unit.id} unit={unit} onAdd={() => onAddUnit(unit)} />
              ))}
              {availableUnits.length === 0 && (
                <div className="py-2 text-sm text-of-subtle dark:text-of-subtle-dark">
                  No units available for this category.
                </div>
              )}
            </>
          )}
        </div>
      )}
    </SurfaceCard>
  );
}
