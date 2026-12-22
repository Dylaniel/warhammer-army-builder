'use client';

import { useState } from 'react';
import { Army } from '../types/army';
import ArmySourceField from './ArmySourceField';
import FactionSelects from './FactionSelects';
import ImportArmyPanel from './ImportArmyPanel';
import { getArmyFormError, parsePointsText } from '../utils/armyForm';
import { ARMY_LIMIT_MESSAGE, isArmyListFull } from '../utils/armyLimits';
import { DEFAULT_NEW_ARMY_EDITION } from '../editions/registry';
import ActionButton from './ActionButton';
import SurfaceCard from './SurfaceCard';

const LABEL_CLASS = 'w-32 shrink-0 text-sm font-medium mr-2 text-of-muted dark:text-of-muted-dark';
const INPUT_CLASS =
  'min-w-0 flex-1 px-3 py-2 rounded-control border border-of-border dark:border-of-border-dark bg-of-inset dark:bg-of-inset-dark text-of-ink dark:text-of-ink-dark placeholder:text-of-subtle dark:placeholder:text-of-subtle-dark focus:outline-none focus:ring-2 focus:ring-of-primary dark:focus:ring-of-primary-dark';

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
      edition: DEFAULT_NEW_ARMY_EDITION,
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
    <SurfaceCard className="w-full max-w-md mx-auto mb-4">
      <h3 className="text-xl font-bold mb-4 text-of-ink dark:text-of-ink-dark">Create New Army</h3>
      <form onSubmit={handleSubmit} className="space-y-4">
        <div className="flex items-center mb-2">
          <label className={LABEL_CLASS} htmlFor="armyName">
            {'Army Name'}
          </label>
          <input
            id="armyName"
            name="armyName"
            type="text"
            value={formData.armyName}
            onChange={handleInputChange}
            className={INPUT_CLASS}
            placeholder="Enter army name"
            required
          />
        </div>
        <FactionSelects
          edition={DEFAULT_NEW_ARMY_EDITION}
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
          <label className={LABEL_CLASS} htmlFor="points">
            {'Points'}
          </label>
          <input
            id="points"
            name="points"
            type="text"
            inputMode="numeric"
            value={pointsText}
            onChange={handleInputChange}
            className={INPUT_CLASS}
            placeholder="2000"
          />
        </div>
        <ArmySourceField value={formData.source} onChange={handleInputChange} />
        {formError && (
          <div role="alert" className="text-sm text-of-danger-ink dark:text-of-danger-ink-dark">
            {formError}
          </div>
        )}
        <div className="flex justify-end gap-2 mt-4">
          <ActionButton type="button" variant="secondary" onClick={onClose}>
            Cancel
          </ActionButton>
          <ActionButton type="submit" variant="create">
            Create
          </ActionButton>
        </div>
      </form>

      <ImportArmyPanel armyCount={armyCount} onImported={onSubmit} duplicateOf={formError} />
    </SurfaceCard>
  );
}
