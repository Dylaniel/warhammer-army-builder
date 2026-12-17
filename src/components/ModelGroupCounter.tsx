import React from 'react';
import { ModelGroup } from '../types/army';

interface ModelGroupCounterProps {
  group: ModelGroup;
  current: number;
  /** The group's effective limits in this unit and whether each click would change anything (`getModelGroupCounterState`). */
  state: { min: number; max: number; canDecrease: boolean; canIncrease: boolean };
  onChange: (delta: number) => void;
}

/**
 * Independent [-]/count/[+] counter for a single ModelGroup. Its limits are the group's
 * effective ones (`getModelGroupCounterState` in `unitUtils`: min/max after any BSData limit
 * modifier, the unit-wide model ceiling from `pointTiers` and the unit minimum), so the buttons
 * can never disagree with what a click does.
 */
export default function ModelGroupCounter({
  group,
  current,
  state,
  onChange,
}: ModelGroupCounterProps) {
  const { canDecrease, canIncrease } = state;

  return (
    <div className="flex items-center justify-between">
      <div>
        <div className="font-medium text-sm">{group.name}</div>
        <div className="text-xs text-gray-400">
          Min: {state.min} | Max: {state.max}
        </div>
      </div>
      <div className="flex items-center space-x-3 bg-gray-900 rounded-lg p-1 border border-gray-700">
        <button
          onClick={() => onChange(-1)}
          disabled={!canDecrease}
          className={`w-8 h-8 flex items-center justify-center rounded font-bold ${canDecrease ? 'bg-gray-700 hover:bg-gray-600' : 'bg-gray-800 text-gray-600 cursor-not-allowed'}`}
        >
          -
        </button>
        <span className="font-bold text-base min-w-[2ch] text-center">{current}</span>
        <button
          onClick={() => onChange(1)}
          disabled={!canIncrease}
          className={`w-8 h-8 flex items-center justify-center rounded font-bold ${canIncrease ? 'bg-gray-700 hover:bg-gray-600' : 'bg-gray-800 text-gray-600 cursor-not-allowed'}`}
        >
          +
        </button>
      </div>
    </div>
  );
}
