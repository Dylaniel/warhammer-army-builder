'use client';

import { useId, useState } from 'react';
import { Army, ArmyEdition } from '../types/army';
import ArmyNoteField from './ArmyNoteField';
import FactionSelects from './FactionSelects';
import ImportArmyPanel from './ImportArmyPanel';
import { buildNewArmy, getArmyFormError, parsePointsText } from '../utils/armyForm';
import { ARMY_LIMIT_MESSAGE, isArmyListFull } from '../utils/armyLimits';
import ActionButton from './ActionButton';
import SurfaceCard from './SurfaceCard';
import { FORM_FIELD_CLASS, FORM_LABEL_CLASS } from './formStyles';

const INPUT_CLASS = `min-w-0 flex-1 text-ellipsis ${FORM_FIELD_CLASS}`;

interface NewArmyModalProps {
  isOpen: boolean;
  onClose: () => void;
  /** How many armies the list holds now; at the maximum a create or import is refused. */
  armyCount: number;
  /** The Armies toggle's edition: a created army is of it. An imported one keeps the file's. */
  edition: ArmyEdition;
  onSubmit: (formData: Omit<Army, 'id'>) => void;
}

export default function NewArmyModal({
  isOpen,
  onClose,
  armyCount,
  edition,
  onSubmit,
}: NewArmyModalProps) {
  const idPrefix = useId();
  const [formData, setFormData] = useState({
    armyName: '',
    faction: '',
    subFaction: undefined as string | undefined,
    detachment: '',
    note: '',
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
    onSubmit(buildNewArmy({ ...formData, points }, edition));
    setFormData({ armyName: '', faction: '', subFaction: undefined, detachment: '', note: '' });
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
      <h3 className="text-xl font-bold mb-4 text-center text-of-ink dark:text-of-ink-dark">
        Create New Army
      </h3>
      <form onSubmit={handleSubmit} className="space-y-4">
        <div className="flex items-center mb-2">
          <label className={FORM_LABEL_CLASS} htmlFor={`${idPrefix}-armyName`}>
            {'Army Name'}
          </label>
          <input
            id={`${idPrefix}-armyName`}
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
          edition={edition}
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
          <label className={FORM_LABEL_CLASS} htmlFor={`${idPrefix}-points`}>
            {'Points'}
          </label>
          <input
            id={`${idPrefix}-points`}
            name="points"
            type="text"
            inputMode="numeric"
            value={pointsText}
            onChange={handleInputChange}
            className={INPUT_CLASS}
            placeholder="2000"
          />
        </div>
        <ArmyNoteField value={formData.note} onChange={handleInputChange} />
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
