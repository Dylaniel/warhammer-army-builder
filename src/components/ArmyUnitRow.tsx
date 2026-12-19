import React, { useMemo } from 'react';
import { Unit } from '../types/army';
import { describeUnitComposition, getSafeUnitPoints } from '../utils/unitUtils';
import { getUnitTypeWarnings } from '../utils/unitTypeWargear';
import PointsBadge from './PointsBadge';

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
  const unitPoints = getSafeUnitPoints(unit);
  const stop = (fn: () => void) => (e: React.MouseEvent) => {
    e.stopPropagation();
    fn();
  };
  return (
    <div
      key={unit.id}
      onClick={() => onSelect()}
      className="relative flex cursor-pointer items-center justify-between gap-2 rounded-control border border-of-border bg-of-inset px-3 py-2.5 transition-colors hover:bg-of-border dark:border-of-border-dark dark:bg-of-inset-dark dark:hover:bg-of-border-strong-dark"
    >
      <div className="min-w-0 flex-1 flex flex-col">
        <div className="flex flex-wrap items-center gap-1.5">
          <span className="break-words font-medium text-of-ink dark:text-of-ink-dark">
            {unit.name}
          </span>
          {unit.isWarlord && (
            <span className="rounded border border-of-points-border bg-of-points-bg px-1.5 py-0.5 text-[10px] font-bold uppercase tracking-wider text-of-points-ink dark:border-of-points-border-dark dark:bg-of-points-bg-dark dark:text-of-points-ink-dark">
              HQ
            </span>
          )}
        </div>
        {unit.missingDatasheet === true ? (
          // A stand-in for a datasheet that is not available: its stored choices are kept, but it
          // has no composition to describe and no price.
          <div className="mt-1">
            <span className="inline-block rounded border border-of-border-strong bg-of-surface px-1.5 py-0.5 text-[10px] font-bold text-of-muted dark:border-of-border-strong-dark dark:bg-of-surface-dark dark:text-of-muted-dark">
              Datasheet unavailable; not counted in points
            </span>
          </div>
        ) : (
          <div className="mt-1 text-xs text-of-muted dark:text-of-muted-dark">
            {describeUnitComposition(unit)}
          </div>
        )}
        {warnings.length > 0 && (
          // A non-blocking heads-up: a required wargear choice is unpicked, or something is over a
          // limit. The unit screen's Models and Wargear section lists each one.
          <div className="mt-1">
            <span
              title={warnings.join('\n')}
              className="inline-block rounded border border-of-warning-border bg-of-warning-bg px-1.5 py-0.5 text-[10px] font-bold text-of-warning-ink dark:border-of-warning-border-dark dark:bg-of-warning-bg-dark dark:text-of-warning-ink-dark"
            >
              {warnings.length === 1 ? '1 thing to check' : `${warnings.length} things to check`}
            </span>
          </div>
        )}
      </div>
      <div className="flex shrink-0 items-center gap-2">
        <PointsBadge
          label={`${unitPoints} pts`}
          isZero={unitPoints === 0}
          size="sm"
          className="shrink-0"
        />
        <button
          type="button"
          aria-label={`Actions for ${unit.name}`}
          onClick={stop(onToggleMenu)}
          className="rounded-control p-1 text-of-muted transition-colors hover:text-of-ink dark:text-of-muted-dark dark:hover:text-of-ink-dark"
        >
          <svg
            aria-hidden="true"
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
            <div className="fixed inset-0 z-40" onClick={stop(onCloseMenu)} />
            <div className="absolute right-0 top-10 z-[50] mt-1 w-40 overflow-hidden rounded-control border border-of-border bg-of-surface shadow-card dark:border-of-border-dark dark:bg-of-surface-dark dark:shadow-card-dark">
              <div className="relative z-50 flex flex-col py-1 text-sm">
                <button
                  type="button"
                  onClick={stop(onDuplicate)}
                  className="w-full px-3 py-2 text-left text-of-ink transition-colors hover:bg-of-inset dark:text-of-ink-dark dark:hover:bg-of-inset-dark"
                >
                  Duplicate
                </button>
                {category === 'Characters' && (
                  <button
                    type="button"
                    onClick={stop(() => {
                      if (!unit.isWarlord) onMakeWarlord();
                    })}
                    disabled={unit.isWarlord}
                    className={`w-full px-3 py-2 text-left transition-colors ${unit.isWarlord ? 'cursor-not-allowed text-of-disabled-ink dark:text-of-disabled-ink-dark' : 'text-of-ink hover:bg-of-inset dark:text-of-ink-dark dark:hover:bg-of-inset-dark'}`}
                  >
                    Make Warlord (HQ)
                  </button>
                )}
                <button
                  type="button"
                  onClick={stop(onDelete)}
                  className="w-full px-3 py-2 text-left text-of-danger-ink transition-colors hover:bg-of-danger-bg dark:text-of-danger-ink-dark dark:hover:bg-of-danger-bg-dark"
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
