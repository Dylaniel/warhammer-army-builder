'use client';

import {
  FactionFormValue,
  changeFaction,
  changeSubFaction,
  getDetachmentOptions,
  getSubFactions,
} from '../utils/subFactions';
import { SUPPORTED_FACTIONS } from '../utils/unitUtils';

interface FactionSelectsProps {
  value: FactionFormValue;
  onChange: (next: FactionFormValue) => void;
}

const LABEL_CLASS = 'w-32 text-sm font-medium mr-2 text-gray-700 dark:text-gray-300';
const SELECT_CLASS =
  'flex-1 px-3 py-2 rounded bg-gray-100 dark:bg-gray-700 focus:outline-none focus:ring text-gray-900 dark:text-white disabled:opacity-50 disabled:cursor-not-allowed';

/** Faction, then sub-faction (only if the faction has any), then detachment. */
export default function FactionSelects({ value, onChange }: FactionSelectsProps) {
  const subFactions: string[] = getSubFactions(value.faction);
  const detachments: string[] = getDetachmentOptions(value.faction, value.subFaction);
  // Keep a detachment saved before this list existed selectable instead of silently blanking it.
  const showCurrent = value.detachment !== '' && !detachments.includes(value.detachment);

  return (
    <>
      <div className="flex items-center mb-2">
        <label className={LABEL_CLASS} htmlFor="faction">
          Faction
        </label>
        <select
          id="faction"
          name="faction"
          value={value.faction}
          onChange={(e) => onChange(changeFaction(value, e.target.value))}
          className={SELECT_CLASS}
          required
        >
          <option value="" disabled>
            Select a Faction...
          </option>
          {SUPPORTED_FACTIONS.map((faction) => (
            <option key={faction} value={faction}>
              {faction}
            </option>
          ))}
        </select>
      </div>
      {subFactions.length > 0 && (
        <div className="flex items-center mb-2">
          <label className={LABEL_CLASS} htmlFor="subFaction">
            Sub-faction
          </label>
          <select
            id="subFaction"
            name="subFaction"
            value={value.subFaction ?? ''}
            onChange={(e) => onChange(changeSubFaction(value, e.target.value))}
            className={SELECT_CLASS}
          >
            <option value="">None</option>
            {subFactions.map((sub) => (
              <option key={sub} value={sub}>
                {sub}
              </option>
            ))}
          </select>
        </div>
      )}
      <div className="flex items-center mb-2">
        <label className={LABEL_CLASS} htmlFor="detachment">
          Detachment
        </label>
        <select
          id="detachment"
          name="detachment"
          value={value.detachment}
          onChange={(e) => onChange({ ...value, detachment: e.target.value })}
          className={SELECT_CLASS}
          required
          disabled={!value.faction}
        >
          <option value="" disabled>
            Select a Detachment...
          </option>
          {showCurrent && <option value={value.detachment}>{value.detachment}</option>}
          {detachments.map((det) => (
            <option key={det} value={det}>
              {det}
            </option>
          ))}
        </select>
      </div>
    </>
  );
}
