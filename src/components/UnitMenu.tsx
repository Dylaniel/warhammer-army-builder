import React, { useLayoutEffect, useRef, useState } from 'react';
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

/** "Yes" ignores a click this soon after "Delete": the second half of a double tap. */
const CONFIRM_DELAY_MS = 500;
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
  // The time of the tap that opened the question, or null while the menu shows.
  const [askedAt, setAskedAt] = useState<number | null>(null);
  const asking = askedAt !== null;
  const boxRef = useRef<HTMLDivElement>(null);

  // A row low on the screen would open the question with its buttons out of sight.
  useLayoutEffect(() => {
    if (asking) boxRef.current?.scrollIntoView({ block: 'nearest' });
  }, [asking]);

  const boxCls = `absolute right-0 top-10 z-[50] mt-1 scroll-mb-2 overflow-hidden rounded-control border shadow-card dark:shadow-card-dark ${asking ? 'w-56 border-of-danger-border bg-of-danger-bg dark:border-of-danger-border-dark dark:bg-of-danger-bg-dark' : 'w-40 border-of-border bg-of-surface dark:border-of-border-dark dark:bg-of-surface-dark'}`;

  return (
    <div ref={boxRef} className={boxCls} onClick={(e) => e.stopPropagation()}>
      {asking ? (
        <div className="px-3 py-1 text-sm">
          <p className="my-2 break-words text-of-danger-ink dark:text-of-danger-ink-dark">
            Delete {unit.name}?{' '}
            {unit.missingDatasheet === true
              ? "It can't be added again."
              : 'Your changes to it will be lost.'}
          </p>
          <div className="mb-2 flex flex-col gap-2">
            <ActionButton
              size="sm"
              variant="danger"
              onClick={(e) => {
                if (e.timeStamp - askedAt >= CONFIRM_DELAY_MS) onDelete();
              }}
            >
              Yes, delete unit
            </ActionButton>
            <ActionButton size="sm" variant="secondary" onClick={() => setAskedAt(null)}>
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
            onClick={(e) => (isUnitChanged(unit) ? setAskedAt(e.timeStamp) : onDelete())}
            className={`${ITEM_CLS} text-of-danger-ink hover:bg-of-danger-bg dark:text-of-danger-ink-dark dark:hover:bg-of-danger-bg-dark`}
          >
            Delete
          </button>
        </div>
      )}
    </div>
  );
}
