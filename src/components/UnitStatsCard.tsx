import React from 'react';
import { ModelGroup, Unit } from '../types/army';
import { getModelTypes } from '../utils/modelTypes';
import StatGrid from './StatGrid';

interface UnitStatsCardProps {
  unit: Unit;
  modelGroups: Record<string, ModelGroup> | null;
  /** The shown name per type id (`getTypeLabels`, built once by `UnitDetailTab`). */
  typeLabels: Record<string, string>;
}

export default function UnitStatsCard({ unit, modelGroups, typeLabels }: UnitStatsCardProps) {
  // One statline per model type (task 8.04): a type's members share their profile by
  // construction, so the first member's statline stands for the type.
  const types = modelGroups ? getModelTypes(unit) : [];
  return (
    <div className="bg-gray-800 dark:bg-gray-800 rounded-lg p-4 shadow-md">
      <h2 className="text-xl font-bold uppercase text-white mb-2">{unit.name}</h2>

      {/* Stat Block */}
      <div className="mb-4">
        <h4 className="font-semibold text-gray-400 mb-1 text-xs uppercase tracking-wider">Stats</h4>

        {modelGroups ? (
          <div className="space-y-2">
            {types.map((type) => (
              <StatGrid
                key={type.id}
                label={typeLabels[type.id] ?? type.name}
                stats={type.members[0].stats}
              />
            ))}
          </div>
        ) : unit.profiles && unit.profiles.length > 0 ? (
          <div className="space-y-2">
            {unit.profiles.map((profile) => (
              <StatGrid key={profile.name} label={profile.name} stats={profile.stats} />
            ))}
          </div>
        ) : (
          <StatGrid stats={unit.stats} />
        )}
      </div>

      {/* Weapons */}
      {unit.weapons && unit.weapons.length > 0 && (
        <div className="mb-4">
          <h4 className="font-semibold text-gray-400 mb-1 text-xs uppercase tracking-wider">
            Weapons
          </h4>
          <div className="grid grid-cols-12 gap-1 px-2 mb-1 text-[10px] text-gray-500 font-semibold uppercase tracking-wider">
            <div className="col-span-5">Weapon</div>
            <div className="col-span-2 text-center">Range</div>
            <div className="col-span-1 text-center">A</div>
            <div className="col-span-3 text-center">S / AP</div>
            <div className="col-span-1 text-center">D</div>
          </div>
          <div className="space-y-1">
            {unit.weapons.map((w) => (
              <div
                key={w.id}
                className="bg-gray-900 rounded p-2 text-xs grid grid-cols-12 gap-1 items-center border border-gray-700"
              >
                <div className="col-span-5 font-medium text-white truncate" title={w.name}>
                  {w.name}
                </div>
                <div className="col-span-2 text-center text-gray-400" title="Range">
                  {w.range === 'Melee' ? 'Melee' : `${w.range}"`}
                </div>
                <div className="col-span-1 text-center text-gray-400" title="Attacks">
                  {w.attacks}
                </div>
                <div className="col-span-3 text-center text-gray-400" title="Strength / AP">
                  S{w.strength} AP{w.armourPenetration}
                </div>
                <div className="col-span-1 text-center text-gray-400" title="Damage">
                  {w.damage}
                </div>
              </div>
            ))}
          </div>
        </div>
      )}
    </div>
  );
}
