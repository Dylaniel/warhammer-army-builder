import React from 'react';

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
    <div className="sticky top-0 z-40 px-4 py-2 flex justify-between items-center pointer-events-none mb-4">
      <button
        onClick={onBack}
        className="pointer-events-auto px-4 py-2 bg-gray-600 text-white rounded hover:bg-gray-700 shadow-md border border-gray-700 text-sm"
      >
        Back
      </button>
      <button
        onClick={onBattleMode}
        className="pointer-events-auto px-4 py-2 bg-red-600 text-white rounded hover:bg-red-700 shadow-[0_0_8px_rgba(220,38,38,0.6)] border border-red-800 text-sm font-bold uppercase tracking-wider"
      >
        Battle Mode
      </button>
      <span
        className={`pointer-events-auto px-3 py-2 rounded text-sm font-bold shadow-md border border-gray-700 ${isOverPoints ? 'bg-red-500 text-white' : 'bg-yellow-400 text-gray-900 dark:text-gray-900'}`}
      >
        {currentPoints} / {armyPoints} pts
      </span>
    </div>
  );
}
