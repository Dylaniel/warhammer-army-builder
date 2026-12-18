'use client';

import { useState } from 'react';
import { Army } from '../types/army';
import ArmySourceField from './ArmySourceField';
import FactionSelects from './FactionSelects';
import ImportArmyPanel from './ImportArmyPanel';
import { getArmyFormError, parsePointsText } from '../utils/armyForm';
import { ARMY_LIMIT_MESSAGE, isArmyListFull } from '../utils/armyLimits';

interface NewArmyModalProps {
  isOpen: boolean;
  onClose: () => void;
  /** How many armies the list holds now; at the maximum a create or import is refused. */
  armyCount: number;
  onSubmit: (formData: Omit<Army, 'id'>) => void;
}

export default function NewArmyModal({ isOpen, onClose, armyCount, onSubmit }: NewArmyModalProps) {
  const [formData, setFormData] = useState({
    armyName: '',
    faction: '',
    subFaction: undefined as string | undefined,
    detachment: '',
    source: '',
  });
  // The raw text of the points field, checked on Create (see EditArmyModal).
  const [pointsText, setPointsText] = useState('2000');
  const [formError, setFormError] = useState<string | null>(null);

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    // The list can fill while this panel is open (another tab), so check the current count.
    const points = parsePointsText(pointsText);
    const problem = isArmyListFull(armyCount)
      ? ARMY_LIMIT_MESSAGE
      : getArmyFormError({ ...formData, points });
    setFormError(problem);
    if (problem !== null) return;
    const { source, ...rest } = formData;
    const trimmedSource = source.trim();
    onSubmit({
      ...rest,
      ...(trimmedSource === '' ? {} : { source: trimmedSource }),
      points,
      characters: [],
      battleline: [],
      dedicatedTransports: [],
      otherDatasheets: [],
      alliedUnits: [],
    });
    setFormData({ armyName: '', faction: '', subFaction: undefined, detachment: '', source: '' });
    setPointsText('2000');
  };

  const handleInputChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    const { name, value } = e.target;
    setFormError(null);

    if (name === 'points') {
      setPointsText(value);
    } else {
      setFormData((prev) => ({
        ...prev,
        [name]: value,
      }));
    }
  };

  if (!isOpen) return null;

  return (
    <div className="rounded-lg p-6 w-full max-w-md mx-auto mb-4 shadow-lg bg-gray-800 dark:bg-gray-800 bg-white text-white dark:text-white text-gray-900">
      <h3 className="text-xl font-bold mb-4 dark:text-white text-gray-900">Create New Army</h3>
      <form onSubmit={handleSubmit} className="space-y-4">
        <div className="flex items-center mb-2">
          <label
            className="w-32 text-sm font-medium mr-2 dark:text-gray-300 text-gray-700"
            htmlFor="armyName"
          >
            {'Army Name'}
          </label>
          <input
            id="armyName"
            name="armyName"
            type="text"
            value={formData.armyName}
            onChange={handleInputChange}
            className="flex-1 px-3 py-2 rounded bg-gray-700 dark:bg-gray-700 bg-gray-100 focus:outline-none focus:ring text-white dark:text-white text-gray-900"
            placeholder="Enter army name"
            required
          />
        </div>
        <FactionSelects
          value={{
            faction: formData.faction,
            subFaction: formData.subFaction,
            detachment: formData.detachment,
          }}
          onChange={(next) => {
            setFormError(null);
            setFormData((prev) => ({ ...prev, ...next, subFaction: next.subFaction }));
          }}
        />
        <div className="flex items-center mb-2">
          <label
            className="w-32 text-sm font-medium mr-2 dark:text-gray-300 text-gray-700"
            htmlFor="points"
          >
            {'Points'}
          </label>
          <input
            id="points"
            name="points"
            type="text"
            inputMode="numeric"
            value={pointsText}
            onChange={handleInputChange}
            className="flex-1 px-3 py-2 rounded bg-gray-700 dark:bg-gray-700 bg-gray-100 focus:outline-none focus:ring text-white dark:text-white text-gray-900"
            placeholder="2000"
          />
        </div>
        <ArmySourceField value={formData.source} onChange={handleInputChange} />
        {formError && (
          <div role="alert" className="text-sm text-red-400 dark:text-red-400">
            {formError}
          </div>
        )}
        <div className="flex justify-end space-x-2 mt-4">
          <button
            type="button"
            onClick={onClose}
            className="px-4 py-2 bg-red-600 rounded hover:bg-gray-500 text-white dark:text-white text-gray-900"
          >
            Cancel
          </button>
          <button
            type="submit"
            className="px-4 py-2 bg-green-600 rounded text-black dark:text-black text-white"
          >
            Create
          </button>
        </div>
      </form>

      <ImportArmyPanel armyCount={armyCount} onImported={onSubmit} duplicateOf={formError} />
    </div>
  );
}
