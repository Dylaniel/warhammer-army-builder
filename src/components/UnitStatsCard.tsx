import React from 'react';
import { ModelGroup, Unit } from '../types/army';
import { getModelTypes } from '../utils/modelTypes';
import StatGrid from './StatGrid';
import SurfaceCard from './SurfaceCard';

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
    <SurfaceCard>
      <h2 className="mb-3 text-xl font-bold uppercase text-of-ink dark:text-of-ink-dark">
        {unit.name}
      </h2>

      {/* Stat Block */}
      <div className="mb-4">
        <h4 className="mb-1.5 text-xs font-semibold uppercase tracking-wider text-of-muted dark:text-of-muted-dark">
          Stats
        </h4>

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
        <div>
          <h4 className="mb-1.5 text-xs font-semibold uppercase tracking-wider text-of-muted dark:text-of-muted-dark">
            Weapons
          </h4>
          <div className="mb-1 grid grid-cols-12 gap-1 px-2 text-[10px] font-semibold uppercase tracking-wider text-of-subtle dark:text-of-subtle-dark">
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
                className="grid grid-cols-12 items-center gap-1 rounded-control border border-of-border bg-of-inset p-2 text-xs dark:border-of-border-dark dark:bg-of-inset-dark"
              >
                <div
                  className="col-span-5 truncate font-medium text-of-ink dark:text-of-ink-dark"
                  title={w.name}
                >
                  {w.name}
                </div>
                <div
                  className="col-span-2 text-center text-of-muted dark:text-of-muted-dark"
                  title="Range"
                >
                  {w.range === 'Melee' ? 'Melee' : `${w.range}"`}
                </div>
                <div
                  className="col-span-1 text-center text-of-muted dark:text-of-muted-dark"
                  title="Attacks"
                >
                  {w.attacks}
                </div>
                <div
                  className="col-span-3 text-center text-of-muted dark:text-of-muted-dark"
                  title="Strength / AP"
                >
                  S{w.strength} AP{w.armourPenetration}
                </div>
                <div
                  className="col-span-1 text-center text-of-muted dark:text-of-muted-dark"
                  title="Damage"
                >
                  {w.damage}
                </div>
              </div>
            ))}
          </div>
        </div>
      )}
    </SurfaceCard>
  );
}
