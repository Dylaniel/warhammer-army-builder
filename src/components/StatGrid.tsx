import React from 'react';
import { UnitStats } from '../types/army';

interface StatGridProps {
  label?: string;
  stats: UnitStats;
}

/** Six-characteristic (M/T/SV/W/LD/OC) statline, optionally labeled. */
export default function StatGrid({ label, stats }: StatGridProps) {
  return (
    <div className="flex flex-col">
      {label && (
        <span className="mb-1 text-xs font-bold text-of-muted dark:text-of-muted-dark">
          {label}
        </span>
      )}
      <div className="grid grid-cols-6 gap-1 rounded-control border border-of-create-border bg-of-inset p-2 text-center dark:border-of-create-border-dark dark:bg-of-inset-dark">
        <div>
          <div className="text-[10px] font-semibold text-of-subtle dark:text-of-subtle-dark">M</div>
          <div className="font-semibold text-of-ink tabular-nums dark:text-of-ink-dark">
            {stats.movement}&quot;
          </div>
        </div>
        <div>
          <div className="text-[10px] font-semibold text-of-subtle dark:text-of-subtle-dark">T</div>
          <div className="font-semibold text-of-ink tabular-nums dark:text-of-ink-dark">
            {stats.toughness}
          </div>
        </div>
        <div>
          <div className="text-[10px] font-semibold text-of-subtle dark:text-of-subtle-dark">
            SV
          </div>
          <div className="font-semibold text-of-ink tabular-nums dark:text-of-ink-dark">
            {stats.save}
          </div>
        </div>
        <div>
          <div className="text-[10px] font-semibold text-of-subtle dark:text-of-subtle-dark">W</div>
          <div className="font-semibold text-of-ink tabular-nums dark:text-of-ink-dark">
            {stats.wounds}
          </div>
        </div>
        <div>
          <div className="text-[10px] font-semibold text-of-subtle dark:text-of-subtle-dark">
            LD
          </div>
          <div className="font-semibold text-of-ink tabular-nums dark:text-of-ink-dark">
            {stats.leadership}
          </div>
        </div>
        <div>
          <div className="text-[10px] font-semibold text-of-subtle dark:text-of-subtle-dark">
            OC
          </div>
          <div className="font-semibold text-of-ink tabular-nums dark:text-of-ink-dark">
            {stats.objectiveControl}
          </div>
        </div>
      </div>
    </div>
  );
}
