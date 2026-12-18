'use client';

import { useState } from 'react';
import { Army } from '../types/army';
import ArmySourceField from './ArmySourceField';
import FactionSelects from './FactionSelects';
import { getArmyFormError, parsePointsText } from '../utils/armyForm';

interface EditArmyModalProps {
  isOpen: boolean;
  onClose: () => void;
  onSubmit: (formData: Partial<Army>) => void;
  army: Army;
}

// Form state is seeded from `army` once, on mount. Parents mount this per open and
// key it on army.id, so a cross-tab reload (new army object, same record) keeps the
// typed text, while opening on another army or reopening starts from stored values.
export default function EditArmyModal({ isOpen, onClose, onSubmit, army }: EditArmyModalProps) {
  const [formData, setFormData] = useState({
    armyName: army.armyName,
    faction: army.faction,
    subFaction: army.subFaction,
    detachment: army.detachment,
    source: army.source ?? '',
  });
  // The raw text of the points field: kept as typed and checked on save (a number state would
  // swallow "1.5", "0" or an empty field without telling the user).
  const [pointsText, setPointsText] = useState(String(army.points));

  const [error, setError] = useState<string | null>(null);

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    const points = parsePointsText(pointsText);
    const problem = getArmyFormError({ ...formData, points });
    setError(problem);
    if (problem === null) {
      const trimmed = formData.source.trim();
      onSubmit({ ...formData, points, source: trimmed || undefined });
    }
  };

  const handleInputChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    const { name, value } = e.target;
    setError(null);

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
    <div
      className="fixed inset-0 bg-black bg-opacity-50 flex items-center justify-center z-50 p-4"
      style={{ zIndex: 100 }}
    >
      <div className="rounded-lg p-6 w-full max-w-md mx-auto shadow-lg bg-gray-800 dark:bg-gray-800 bg-white text-gray-900 dark:text-white">
        <h3 className="text-xl font-bold mb-4">Edit Army</h3>
        <form onSubmit={handleSubmit} noValidate className="space-y-4">
          <div className="flex items-center mb-2">
            <label
              className="w-32 text-sm font-medium mr-2 text-gray-700 dark:text-gray-300"
              htmlFor="armyName"
            >
              Army Name
            </label>
            <input
              id="armyName"
              name="armyName"
              type="text"
              value={formData.armyName}
              onChange={handleInputChange}
              className="flex-1 px-3 py-2 rounded bg-gray-100 dark:bg-gray-700 focus:outline-none focus:ring text-gray-900 dark:text-white"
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
              setError(null);
              setFormData((prev) => ({ ...prev, ...next, subFaction: next.subFaction }));
            }}
          />
          <div className="flex items-center mb-2">
            <label
              className="w-32 text-sm font-medium mr-2 text-gray-700 dark:text-gray-300"
              htmlFor="points"
            >
              Points Limit
            </label>
            <input
              id="points"
              name="points"
              type="text"
              inputMode="numeric"
              value={pointsText}
              onChange={handleInputChange}
              className="flex-1 px-3 py-2 rounded bg-gray-100 dark:bg-gray-700 focus:outline-none focus:ring text-gray-900 dark:text-white"
              required
            />
          </div>
          <ArmySourceField value={formData.source} onChange={handleInputChange} />
          {error && (
            <div role="alert" className="text-sm text-red-500">
              {error}
            </div>
          )}
          <div className="flex justify-end space-x-2 mt-4">
            <button
              type="button"
              onClick={onClose}
              className="px-4 py-2 bg-red-600 rounded hover:bg-red-700 text-white"
            >
              Cancel
            </button>
            <button
              type="submit"
              className="px-4 py-2 bg-blue-600 rounded hover:bg-blue-700 text-white"
            >
              Save Changes
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}
