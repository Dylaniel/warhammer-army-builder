import React, { useState } from 'react';
import { Unit } from '../types/army';
import { isUnitChanged } from '../utils/unitChanges';
import ActionButton from './ActionButton';

interface UnitMenuProps {
  unit: Unit;
  category: string;
  onDuplicate: () => void;
  onMakeWarlord: () => void;
  onDelete: () => void;
}

const ITEM_CLS = 'w-full px-3 py-2 text-left transition-colors';
const PLAIN_CLS = 'text-of-ink hover:bg-of-inset dark:text-of-ink-dark dark:hover:bg-of-inset-dark';

/**
 * The content of a unit's ⋮ menu. It is mounted only while the menu is open, so the delete
 * question is gone when the menu closes. Clicks stop here, or the row behind would open.
 */
export default function UnitMenu({
  unit,
  category,
  onDuplicate,
  onMakeWarlord,
  onDelete,
}: UnitMenuProps) {
  const [asking, setAsking] = useState(false);
  const boxCls = `absolute right-0 top-10 z-[50] mt-1 overflow-hidden rounded-control border shadow-card dark:shadow-card-dark ${asking ? 'w-56 border-of-danger-border bg-of-danger-bg dark:border-of-danger-border-dark dark:bg-of-danger-bg-dark' : 'w-40 border-of-border bg-of-surface dark:border-of-border-dark dark:bg-of-surface-dark'}`;

  return (
    <div className={boxCls} onClick={(e) => e.stopPropagation()}>
      {asking ? (
        <div className="px-3 py-1 text-sm">
          {/* Tall enough that both buttons start below where "Delete" was, so a double tap hits text. */}
          <div className="flex min-h-36 flex-col justify-center">
            <p className="break-words text-of-danger-ink dark:text-of-danger-ink-dark">
              Delete {unit.name}?{' '}
              {unit.missingDatasheet === true
                ? "It can't be added again."
                : 'Your changes to it will be lost.'}
            </p>
          </div>
          <div className="mb-2 flex flex-col gap-2">
            <ActionButton size="sm" variant="danger" onClick={onDelete}>
              Yes, delete unit
            </ActionButton>
            <ActionButton size="sm" variant="secondary" onClick={() => setAsking(false)}>
              Cancel
            </ActionButton>
          </div>
        </div>
      ) : (
        <div className="flex flex-col py-1 text-sm">
          <button type="button" onClick={onDuplicate} className={`${ITEM_CLS} ${PLAIN_CLS}`}>
            Duplicate
          </button>
          {category === 'Characters' && (
            <button
              type="button"
              onClick={() => {
                if (!unit.isWarlord) onMakeWarlord();
              }}
              disabled={unit.isWarlord}
              className={`${ITEM_CLS} ${unit.isWarlord ? 'cursor-not-allowed text-of-disabled-ink dark:text-of-disabled-ink-dark' : PLAIN_CLS}`}
            >
              Make Warlord (HQ)
            </button>
          )}
          <button
            type="button"
            onClick={() => (isUnitChanged(unit) ? setAsking(true) : onDelete())}
            className={`${ITEM_CLS} text-of-danger-ink hover:bg-of-danger-bg dark:text-of-danger-ink-dark dark:hover:bg-of-danger-bg-dark`}
          >
            Delete
          </button>
        </div>
      )}
    </div>
  );
}
