'use client';

import { useState } from 'react';
import type { Army } from '../types/army';
import { getEdition } from '../editions/registry';
import { getArmyTotalPoints } from '../utils/armyLimits';
import { READ_ONLY_REASON, listPermissions } from '../utils/readOnlyList';
import { formatFactionLabel } from '../utils/subFactions';
import ActionButton from './ActionButton';
import PointsBadge from './PointsBadge';
import SurfaceCard from './SurfaceCard';

interface ArmyCardProps {
  army: Army;
  onDelete: () => void;
  onView: () => void;
  onEdit: () => void;
  readOnly: boolean;
}

/** One army in the list, with its edition as a sideways bookmark on the right edge.
 * Delete asks first, in place of the card's buttons. */
export default function ArmyCard({ army, onDelete, onView, onEdit, readOnly }: ArmyCardProps) {
  const { canChange, canView } = listPermissions(readOnly);
  const currentPoints = getArmyTotalPoints(army);
  const isOverPoints = currentPoints > army.points;
  const [confirming, setConfirming] = useState(false);
  const metaCls = 'mb-1 text-sm text-of-muted dark:text-of-muted-dark';

  // A question that read-only takes away must not come back by itself.
  if (confirming && !canChange) setConfirming(false);

  return (
    <SurfaceCard className="mb-3">
      <div className="mb-1 flex items-start justify-between gap-2">
        <h2 className="min-w-0 break-words pr-2 text-lg font-bold uppercase text-of-ink dark:text-of-ink-dark">
          {army.armyName}
        </h2>
        <PointsBadge
          label={`${currentPoints} / ${army.points} pts`}
          isZero={currentPoints === 0}
          overLimit={isOverPoints}
          size="sm"
          className="shrink-0"
        />
      </div>
      <div className="flex items-center gap-2">
        <div className="min-w-0 flex-1 break-words">
          <div className={metaCls}>Faction: {formatFactionLabel(army)}</div>
          <div className={metaCls}>Detachment: {army.detachment}</div>
          {army.source && <div className={metaCls}>Source: {army.source}</div>}
        </div>
        {/* -mr-4 cancels the card's padding, so the bookmark sits flush with its right edge. */}
        <span className="relative -mr-4 shrink-0 rounded-l-control border border-r-0 border-of-border-strong bg-of-inset px-0.5 py-2 text-[10px] font-semibold text-of-muted [writing-mode:vertical-rl] dark:border-of-border-strong-dark dark:bg-of-inset-dark dark:text-of-muted-dark">
          {getEdition(army.edition).shortLabel}
          <span className="sr-only"> edition</span>
        </span>
      </div>
      {confirming ? (
        // The question comes first, so the confirming button is below where "Delete Army" was.
        <div
          key="question"
          className="mt-4 rounded-control border border-of-danger-border bg-of-danger-bg p-3 dark:border-of-danger-border-dark dark:bg-of-danger-bg-dark"
        >
          <p className="mb-2 text-sm text-of-danger-ink dark:text-of-danger-ink-dark">
            Delete this army? This cannot be undone.
          </p>
          <div className="flex gap-2">
            <ActionButton size="sm" variant="danger" onClick={onDelete}>
              Yes, delete army
            </ActionButton>
            <ActionButton size="sm" variant="secondary" onClick={() => setConfirming(false)}>
              Cancel
            </ActionButton>
          </div>
        </div>
      ) : (
        <div key="actions" className="mt-4 flex items-center justify-between">
          <ActionButton
            variant="danger"
            size="sm"
            onClick={() => setConfirming(true)}
            disabled={!canChange}
            title={canChange ? 'Delete Army' : READ_ONLY_REASON}
          >
            Delete Army
          </ActionButton>
          <div className="flex gap-2">
            <ActionButton
              variant="secondary"
              size="sm"
              onClick={onEdit}
              disabled={!canChange}
              title={canChange ? 'Edit Army' : READ_ONLY_REASON}
            >
              Edit
            </ActionButton>
            <ActionButton
              variant="primary"
              size="sm"
              onClick={onView}
              disabled={!canView}
              title={canView ? 'View Army' : READ_ONLY_REASON}
            >
              View Army
            </ActionButton>
          </div>
        </div>
      )}
    </SurfaceCard>
  );
}
