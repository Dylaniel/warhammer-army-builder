import React, { useState } from 'react';
import { ModelGroup, Unit } from '../types/army';
import { getSafeUnitPoints } from '../utils/unitUtils';
import ModelGroupCounter from './ModelGroupCounter';

interface UnitCompositionSectionProps {
  unit: Unit;
  modelGroups: Record<string, ModelGroup> | null;
  modelGroupComposition: Record<string, number>;
  legacyComposition: Record<string, number>;
  atUnitCeiling: boolean;
  atUnitFloor: boolean;
  onModelGroupChange: (group: ModelGroup, delta: number) => void;
  onCompositionChange: (profileName: string, delta: number, min: number, max: number) => void;
  onLegacyQuantityChange: (delta: number) => void;
}

export default function UnitCompositionSection({
  unit,
  modelGroups,
  modelGroupComposition,
  legacyComposition,
  atUnitCeiling,
  atUnitFloor,
  onModelGroupChange,
  onCompositionChange,
  onLegacyQuantityChange,
}: UnitCompositionSectionProps) {
  const [isCompositionOpen, setIsCompositionOpen] = useState(true);

  return (
    <div className="bg-gray-800 dark:bg-gray-800 rounded-lg shadow-md overflow-hidden">
      <button
        className="w-full flex justify-between items-center p-4 bg-gray-700 text-white font-bold uppercase hover:bg-gray-600 transition-colors"
        onClick={() => setIsCompositionOpen(!isCompositionOpen)}
      >
        <span>Unit Composition</span>
        <span>{isCompositionOpen ? '▼' : '▶'}</span>
      </button>
      {isCompositionOpen && (
        <div className="p-4 text-white">
          {modelGroups ? (
            <div className="space-y-3 mb-4">
              {Object.values(modelGroups).map((group) => (
                <ModelGroupCounter
                  key={group.id}
                  group={group}
                  current={modelGroupComposition[group.id] ?? group.minQuantity}
                  atUnitCeiling={atUnitCeiling}
                  atUnitFloor={atUnitFloor}
                  onChange={(delta) => onModelGroupChange(group, delta)}
                />
              ))}
            </div>
          ) : unit.profiles && unit.profiles.length > 0 ? (
            <div className="space-y-3 mb-4">
              {unit.profiles.map((profile) => {
                const current = legacyComposition[profile.name] ?? profile.minQuantity;
                const canDecrease = current > profile.minQuantity;
                const canIncrease = current < profile.maxQuantity;
                return (
                  <div key={profile.name} className="flex items-center justify-between">
                    <div>
                      <div className="font-medium text-sm">{profile.name}</div>
                      <div className="text-xs text-gray-400">
                        Min: {profile.minQuantity} | Max: {profile.maxQuantity}
                      </div>
                    </div>
                    <div className="flex items-center space-x-3 bg-gray-900 rounded-lg p-1 border border-gray-700">
                      <button
                        onClick={() =>
                          onCompositionChange(
                            profile.name,
                            -1,
                            profile.minQuantity,
                            profile.maxQuantity
                          )
                        }
                        disabled={!canDecrease}
                        className={`w-8 h-8 flex items-center justify-center rounded font-bold ${canDecrease ? 'bg-gray-700 hover:bg-gray-600' : 'bg-gray-800 text-gray-600 cursor-not-allowed'}`}
                      >
                        -
                      </button>
                      <span className="font-bold text-base min-w-[2ch] text-center">{current}</span>
                      <button
                        onClick={() =>
                          onCompositionChange(
                            profile.name,
                            1,
                            profile.minQuantity,
                            profile.maxQuantity
                          )
                        }
                        disabled={!canIncrease}
                        className={`w-8 h-8 flex items-center justify-center rounded font-bold ${canIncrease ? 'bg-gray-700 hover:bg-gray-600' : 'bg-gray-800 text-gray-600 cursor-not-allowed'}`}
                      >
                        +
                      </button>
                    </div>
                  </div>
                );
              })}
            </div>
          ) : (
            <div className="flex items-center justify-between mb-4">
              <div>
                <div className="font-medium text-lg">Model Quantity</div>
                <div className="text-sm text-gray-400">Scale the unit size (Legacy)</div>
              </div>
              <div className="flex items-center space-x-4 bg-gray-900 rounded-lg p-2 border border-gray-700">
                <button
                  onClick={() => onLegacyQuantityChange(-1)}
                  className="w-8 h-8 flex items-center justify-center bg-gray-700 rounded hover:bg-gray-600 font-bold"
                >
                  -
                </button>
                <span className="font-bold text-lg min-w-[2ch] text-center">
                  {unit.quantity || 1}
                </span>
                <button
                  onClick={() => onLegacyQuantityChange(1)}
                  className="w-8 h-8 flex items-center justify-center bg-gray-700 rounded hover:bg-gray-600 font-bold"
                >
                  +
                </button>
              </div>
            </div>
          )}

          <div className="text-sm text-gray-400 border-t border-gray-700 pt-3">
            Total unit cost:{' '}
            <span className="font-bold text-yellow-400">{getSafeUnitPoints(unit)} pts</span>
          </div>
        </div>
      )}
    </div>
  );
}
