import React from 'react';
import { ModelGroup, Unit } from '../types/army';
import { hasInvulnerableSave } from '../utils/characteristics';
import { getStatlines } from '../utils/resolveUnit';
import StatGrid from './StatGrid';
import SurfaceCard from './SurfaceCard';
import WeaponRows from './WeaponRows';

interface UnitStatsCardProps {
  unit: Unit;
  modelGroups: Record<string, ModelGroup> | null;
  /** The shown name per type id (`getTypeLabels`, built once by `UnitDetailTab`). */
  typeLabels: Record<string, string>;
}

export default function UnitStatsCard({ unit, modelGroups, typeLabels }: UnitStatsCardProps) {
  // One statline per model type (`getStatlines`).
  const statlines = modelGroups ? getStatlines(unit, typeLabels) : [];
  const showInvulnerable = hasInvulnerableSave(unit);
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
            {statlines.map(({ key, label, stats }) => (
              <StatGrid key={key} label={label} stats={stats} showInvulnerable={showInvulnerable} />
            ))}
          </div>
        ) : (
          <StatGrid stats={unit.stats} showInvulnerable={showInvulnerable} />
        )}
      </div>

      {/* Weapons */}
      {unit.weapons && unit.weapons.length > 0 && (
        <div>
          <h4 className="mb-1.5 text-xs font-semibold uppercase tracking-wider text-of-muted dark:text-of-muted-dark">
            Weapons
          </h4>
          <WeaponRows weapons={unit.weapons} />
        </div>
      )}
    </SurfaceCard>
  );
}
