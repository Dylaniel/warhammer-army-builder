import React from 'react';
import ActionButton from './ActionButton';
import PointsBadge from './PointsBadge';

interface ArmyTopBarProps {
  currentPoints: number;
  armyPoints: number;
  isOverPoints: boolean;
  onBack: () => void;
  onBattleMode: () => void;
}

export default function ArmyTopBar({
  currentPoints,
  armyPoints,
  isOverPoints,
  onBack,
  onBattleMode,
}: ArmyTopBarProps) {
  return (
    <div className="sticky top-0 z-40 bg-of-surface/95 dark:bg-of-surface-dark/95 backdrop-blur-sm border-b border-of-border dark:border-of-border-dark px-4 py-2.5 mb-3 flex justify-between items-center gap-2">
      <ActionButton variant="secondary" size="sm" onClick={onBack}>
        Back
      </ActionButton>
      <ActionButton variant="primary" size="sm" onClick={onBattleMode}>
        Battle Mode
      </ActionButton>
      <PointsBadge
        label={`${currentPoints} / ${armyPoints} pts`}
        isZero={currentPoints === 0}
        overLimit={isOverPoints}
        size="sm"
      />
    </div>
  );
}
