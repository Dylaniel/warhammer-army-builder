'use client';

import { FORM_FIELD_CLASS, FORM_LABEL_CLASS } from './formStyles';

interface ArmySourceFieldProps {
  value: string;
  onChange: (e: React.ChangeEvent<HTMLInputElement>) => void;
}

// The user sees "Note". The data key, input name and id stay `source`, so saved and exported armies keep their text.
export default function ArmySourceField({ value, onChange }: ArmySourceFieldProps) {
  return (
    <div className="flex items-center mb-2">
      <label className={FORM_LABEL_CLASS} htmlFor="armySource">
        Note <span className="block text-xs font-normal">(optional)</span>
      </label>
      <input
        id="armySource"
        name="source"
        type="text"
        value={value}
        onChange={onChange}
        className={`min-w-0 flex-1 text-ellipsis ${FORM_FIELD_CLASS}`}
        placeholder="e.g. player or event"
      />
    </div>
  );
}
