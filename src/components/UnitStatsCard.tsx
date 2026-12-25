import React from 'react';
import { ModelGroup, PickChanges, Unit } from '../types/army';
import { hasInvulnerableSave } from '../utils/characteristics';
import { formatStatsCardKeywords } from '../utils/crucibleView';
import { getStatlines } from '../utils/resolveUnit';
import StatGrid from './StatGrid';
import SurfaceCard from './SurfaceCard';
import WeaponRows from './WeaponRows';

interface UnitStatsCardProps {
  unit: Unit;
  modelGroups: Record<string, ModelGroup> | null;
  /** The shown name per type id (`getTypeLabels`, built once by `UnitDetailTab`). */
  typeLabels: Record<string, string>;
  /** Held-pick changes for [Crucible] units (`describePickChanges` on the raw unit). */
  changes?: PickChanges;
}

export default function UnitStatsCard({
  unit,
  modelGroups,
  typeLabels,
  changes,
}: UnitStatsCardProps) {
  // One statline per model type (`getStatlines`).
  const statlines = modelGroups ? getStatlines(unit, typeLabels) : [];
  const showInvulnerable = hasInvulnerableSave(unit);
  const changedChars = changes?.characteristics;
  const hasStatChanges =
    changes !== undefined && changes.characteristics.length > 0 && changes.changedBy.length > 0;
  const keywordLine = changes
    ? formatStatsCardKeywords(changes.keywordsGained, changes.keywordsLost)
    : null;
  const isCrucible = unit.crucible === true && unit.missingDatasheet !== true;
  const hasWeapons = Boolean(unit.weapons && unit.weapons.length > 0);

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
              <StatGrid
                key={key}
                label={label}
                stats={stats}
                showInvulnerable={showInvulnerable}
                changed={changedChars}
              />
            ))}
          </div>
        ) : (
          <StatGrid stats={unit.stats} showInvulnerable={showInvulnerable} changed={changedChars} />
        )}

        {hasStatChanges && (
          <p className="mt-2 text-xs text-of-primary dark:text-of-primary-dark">
            * Changed by {changes.changedBy.join(', ')}.
          </p>
        )}
        {keywordLine !== null && (
          <p className="mt-1 text-xs text-of-ink dark:text-of-ink-dark">{keywordLine}</p>
        )}
      </div>

      {/* Weapons */}
      {(hasWeapons || isCrucible) && (
        <div>
          <h4 className="mb-1.5 text-xs font-semibold uppercase tracking-wider text-of-muted dark:text-of-muted-dark">
            Weapons
          </h4>
          {hasWeapons ? (
            <WeaponRows weapons={unit.weapons} />
          ) : (
            <p className="text-sm text-of-muted dark:text-of-muted-dark">No weapons chosen yet.</p>
          )}
        </div>
      )}
    </SurfaceCard>
  );
}
