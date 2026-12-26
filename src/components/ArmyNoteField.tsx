'use client';

import { useId } from 'react';
import { FORM_FIELD_CLASS, FORM_LABEL_CLASS } from './formStyles';

interface ArmyNoteFieldProps {
  value: string;
  onChange: (e: React.ChangeEvent<HTMLInputElement>) => void;
}

export default function ArmyNoteField({ value, onChange }: ArmyNoteFieldProps) {
  const idPrefix = useId();

  return (
    <div className="flex items-center mb-2">
      <label className={FORM_LABEL_CLASS} htmlFor={`${idPrefix}-armyNote`}>
        Note <span className="block text-xs font-normal">(optional)</span>
      </label>
      <input
        id={`${idPrefix}-armyNote`}
        name="note"
        type="text"
        value={value}
        onChange={onChange}
        className={`min-w-0 flex-1 text-ellipsis ${FORM_FIELD_CLASS}`}
        placeholder="e.g. player or event"
      />
    </div>
  );
}
