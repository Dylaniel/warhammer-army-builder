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
      {label && <span className="text-xs text-gray-300 font-bold mb-1">{label}</span>}
      <div className="grid grid-cols-6 gap-1 text-center bg-gray-900 rounded p-2 border border-gray-700">
        <div>
          <div className="text-[10px] text-gray-500">M</div>
          <div className="font-medium text-white">{stats.movement}&quot;</div>
        </div>
        <div>
          <div className="text-[10px] text-gray-500">T</div>
          <div className="font-medium text-white">{stats.toughness}</div>
        </div>
        <div>
          <div className="text-[10px] text-gray-500">SV</div>
          <div className="font-medium text-white">{stats.save}</div>
        </div>
        <div>
          <div className="text-[10px] text-gray-500">W</div>
          <div className="font-medium text-white">{stats.wounds}</div>
        </div>
        <div>
          <div className="text-[10px] text-gray-500">LD</div>
          <div className="font-medium text-white">{stats.leadership}</div>
        </div>
        <div>
          <div className="text-[10px] text-gray-500">OC</div>
          <div className="font-medium text-white">{stats.objectiveControl}</div>
        </div>
      </div>
    </div>
  );
}
