import React from 'react';
import { ModelGroup } from '../types/army';

interface ModelGroupCounterProps {
  group: ModelGroup;
  current: number;
  atUnitCeiling: boolean;
  atUnitFloor: boolean;
  onChange: (delta: number) => void;
}

/**
 * Independent [-]/count/[+] counter for a single ModelGroup, clamped to its
 * own min/max AND to the unit-wide total model ceiling derived from
 * `pointTiers` (see `getUnitModelCeiling`) — `atUnitCeiling` disables
 * further increments on every group once the unit's total model count has
 * reached that ceiling, regardless of any individual group's own
 * `maxQuantity` headroom. Likewise `atUnitFloor` disables decrements once the
 * unit is at its minimum size (see `getUnitMinModels`), so a unit never has 0 models.
 */
export default function ModelGroupCounter({
  group,
  current,
  atUnitCeiling,
  atUnitFloor,
  onChange,
}: ModelGroupCounterProps) {
  const canDecrease = current > group.minQuantity && !atUnitFloor;
  const canIncrease = current < group.maxQuantity && !atUnitCeiling;

  return (
    <div className="flex items-center justify-between">
      <div>
        <div className="font-medium text-sm">{group.name}</div>
        <div className="text-xs text-gray-400">
          Min: {group.minQuantity} | Max: {group.maxQuantity}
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
