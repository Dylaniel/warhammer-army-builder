import React from 'react';
import { formatFactionLabel } from '../utils/subFactions';
import { Army } from '../types/army';
import ExportArmyControl from './ExportArmyControl';

interface ArmyHeaderCardProps {
  army: Army;
  onEdit: () => void;
}

export default function ArmyHeaderCard({ army, onEdit }: ArmyHeaderCardProps) {
  return (
    <div
      className="bg-gray-100 dark:bg-gray-800 rounded-lg p-4 mb-4"
      style={{ boxShadow: '0 0 0 2px #000' }}
    >
      <div className="flex flex-wrap justify-between items-start gap-x-2 gap-y-2 mb-1">
        <h2 className="text-lg font-bold uppercase text-gray-900 dark:text-white pr-2 min-w-[8rem] flex-1 break-words">
          {army.armyName}
        </h2>
        <div className="flex flex-wrap items-center gap-2 max-w-full">
          <ExportArmyControl army={army} />
          <button
            onClick={onEdit}
            className="px-2 py-1 bg-blue-600 text-xs rounded text-white hover:bg-blue-700 transition-colors"
          >
            Edit
          </button>
        </div>
      </div>
      <div className="text-sm mb-1 text-gray-600 dark:text-gray-300">
        Faction: {formatFactionLabel(army)}
      </div>
      <div className="text-sm mb-1 text-gray-600 dark:text-gray-300">
        Detachment: {army.detachment}
      </div>
      {army.source && (
        <div className="text-sm mb-1 text-gray-600 dark:text-gray-300 break-words">
          Source: {army.source}
        </div>
      )}
    </div>
  );
}
