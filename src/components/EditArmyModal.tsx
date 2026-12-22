'use client';

import { useState } from 'react';
import { Army } from '../types/army';
import ArmySourceField from './ArmySourceField';
import FactionSelects from './FactionSelects';
import { getArmyFormError, parsePointsText } from '../utils/armyForm';
import { getEdition } from '../editions/registry';
import ActionButton from './ActionButton';
import SurfaceCard from './SurfaceCard';

const LABEL_CLASS = 'w-32 shrink-0 text-sm font-medium mr-2 text-of-muted dark:text-of-muted-dark';
const INPUT_CLASS =
  'min-w-0 flex-1 px-3 py-2 rounded-control border border-of-border dark:border-of-border-dark bg-of-inset dark:bg-of-inset-dark text-of-ink dark:text-of-ink-dark focus:outline-none focus:ring-2 focus:ring-of-primary dark:focus:ring-of-primary-dark';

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
    <div className="fixed inset-0 bg-black/50 flex items-center justify-center z-50 p-4">
      <SurfaceCard className="w-full max-w-md mx-auto">
        <h3 className="text-xl font-bold mb-4 text-of-ink dark:text-of-ink-dark">Edit Army</h3>
        <form onSubmit={handleSubmit} noValidate className="space-y-4">
          <div className="flex items-center mb-2">
            <label className={LABEL_CLASS} htmlFor="armyName">
              Army Name
            </label>
            <input
              id="armyName"
              name="armyName"
              type="text"
              value={formData.armyName}
              onChange={handleInputChange}
              className={INPUT_CLASS}
              required
            />
          </div>
          <div className="text-sm text-of-muted dark:text-of-muted-dark">
            <div className="flex items-center">
              <span className={LABEL_CLASS}>Edition</span>
              <span className="font-semibold">{getEdition(army.edition).pillLabel}</span>
            </div>
            <p className="mt-1 text-xs">The edition can&apos;t be changed after creation.</p>
          </div>
          <FactionSelects
            edition={army.edition}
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
            <label className={LABEL_CLASS} htmlFor="points">
              Points Limit
            </label>
            <input
              id="points"
              name="points"
              type="text"
              inputMode="numeric"
              value={pointsText}
              onChange={handleInputChange}
              className={INPUT_CLASS}
              required
            />
          </div>
          <ArmySourceField value={formData.source} onChange={handleInputChange} />
          {error && (
            <div role="alert" className="text-sm text-of-danger-ink dark:text-of-danger-ink-dark">
              {error}
            </div>
          )}
          <div className="flex justify-end gap-2 mt-4">
            <ActionButton type="button" variant="secondary" onClick={onClose}>
              Cancel
            </ActionButton>
            <ActionButton type="submit" variant="primary">
              Save Changes
            </ActionButton>
          </div>
        </form>
      </SurfaceCard>
    </div>
  );
}
