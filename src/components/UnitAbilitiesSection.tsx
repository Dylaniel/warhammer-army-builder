import React, { useState } from 'react';
import { Unit } from '../types/army';

interface UnitAbilitiesSectionProps {
  abilities: Unit['abilities'];
}

export default function UnitAbilitiesSection({ abilities }: UnitAbilitiesSectionProps) {
  const [isAbilitiesOpen, setIsAbilitiesOpen] = useState(true);

  return (
    <div className="bg-gray-800 dark:bg-gray-800 rounded-lg shadow-md overflow-hidden">
      <button
        className="w-full flex justify-between items-center p-4 bg-gray-700 text-white font-bold uppercase hover:bg-gray-600 transition-colors"
        onClick={() => setIsAbilitiesOpen(!isAbilitiesOpen)}
      >
        <span>Abilities</span>
        <span>{isAbilitiesOpen ? '▼' : '▶'}</span>
      </button>
      {isAbilitiesOpen && (
        <div className="p-4">
          <div className="bg-gray-900 rounded p-2 border border-gray-700">
            <ul className="list-disc list-inside text-sm text-gray-300 space-y-1">
              {abilities.map((ability, idx) =>
                typeof ability === 'string' ? (
                  <li key={idx}>{ability}</li>
                ) : (
                  <li key={idx}>
                    <span className="font-bold text-white">{ability.name}:</span>{' '}
                    {ability.description}
                  </li>
                )
              )}
            </ul>
          </div>
        </div>
      )}
    </div>
  );
}
