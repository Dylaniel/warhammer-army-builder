import React from 'react';
import { UnitStats } from '../types/army';
import { formatCharacteristic } from '../utils/characteristics';
import StatCell from './StatCell';

interface StatGridProps {
  label?: string;
  stats: UnitStats;
  /** Adds the INV column: set for every statline of a unit with an invulnerable save. */
  showInvulnerable?: boolean;
}

/**
 * Statline (M/T/SV/W/LD/OC, with INV after SV when asked), optionally labeled, with the
 * invulnerable save's condition under it.
 */
export default function StatGrid({ label, stats, showInvulnerable = false }: StatGridProps) {
  const invulnerable = formatCharacteristic(stats.invulnerableSave, 'roll');
  return (
    <div className="flex flex-col">
      {label && (
        <span className="mb-1 text-xs font-bold text-of-muted dark:text-of-muted-dark">
          {label}
        </span>
      )}
      <div
        className={`grid ${showInvulnerable ? 'grid-cols-7' : 'grid-cols-6'} gap-1 rounded-control border border-of-create-border bg-of-inset p-2 text-center dark:border-of-create-border-dark dark:bg-of-inset-dark`}
      >
        <StatCell label="M" value={formatCharacteristic(stats.movement, 'distance')} />
        <StatCell label="T" value={formatCharacteristic(stats.toughness, 'plain')} />
        <StatCell label="SV" value={formatCharacteristic(stats.save, 'roll')} />
        {showInvulnerable && <StatCell label="INV" value={invulnerable} />}
        <StatCell label="W" value={formatCharacteristic(stats.wounds, 'plain')} />
        <StatCell label="LD" value={formatCharacteristic(stats.leadership, 'roll')} />
        <StatCell label="OC" value={formatCharacteristic(stats.objectiveControl, 'plain')} />
      </div>
      {showInvulnerable && invulnerable !== '—' && stats.invulnerableSaveCondition && (
        <p className="mt-1 break-words text-xs text-of-muted dark:text-of-muted-dark">
          INV: {stats.invulnerableSaveCondition}
        </p>
      )}
    </div>
  );
}
