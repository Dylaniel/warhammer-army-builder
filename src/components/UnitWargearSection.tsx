import React, { useState } from 'react';

export default function UnitWargearSection() {
  const [isWargearOpen, setIsWargearOpen] = useState(true);

  return (
    <div className="bg-gray-800 dark:bg-gray-800 rounded-lg shadow-md overflow-hidden">
      <button
        className="w-full flex justify-between items-center p-4 bg-gray-700 text-white font-bold uppercase hover:bg-gray-600 transition-colors"
        onClick={() => setIsWargearOpen(!isWargearOpen)}
      >
        <span>Wargear Options</span>
        <span>{isWargearOpen ? '▼' : '▶'}</span>
      </button>
      {isWargearOpen && (
        <div className="p-4 text-gray-300 text-sm">
          <p>Default Loadout (Barebones)</p>
          <p className="text-xs text-gray-500 mt-1">
            No alternative wargear options are currently available.
          </p>
        </div>
      )}
    </div>
  );
}
