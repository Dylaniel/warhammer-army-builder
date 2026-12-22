'use client';

import {
  FactionFormValue,
  changeFaction,
  changeSubFaction,
  getDetachmentOptions,
  getSubFactions,
} from '../utils/subFactions';
import { getEdition } from '../editions/registry';
import { ArmyEdition } from '../types/army';

interface FactionSelectsProps {
  /** Whose factions, chapters and detachments are offered. */
  edition: ArmyEdition;
  value: FactionFormValue;
  onChange: (next: FactionFormValue) => void;
}

const LABEL_CLASS = 'w-32 shrink-0 text-sm font-medium mr-2 text-of-muted dark:text-of-muted-dark';
const SELECT_CLASS =
  'min-w-0 flex-1 px-3 py-2 rounded-control border border-of-border dark:border-of-border-dark bg-of-inset dark:bg-of-inset-dark text-of-ink dark:text-of-ink-dark focus:outline-none focus:ring-2 focus:ring-of-primary dark:focus:ring-of-primary-dark disabled:cursor-not-allowed disabled:bg-of-disabled-bg disabled:text-of-disabled-ink disabled:border-of-disabled-border dark:disabled:bg-of-disabled-bg-dark dark:disabled:text-of-disabled-ink-dark dark:disabled:border-of-disabled-border-dark';

/** Faction, then sub-faction (only if the faction has any), then detachment. */
export default function FactionSelects({ edition, value, onChange }: FactionSelectsProps) {
  const subFactions: string[] = getSubFactions(value.faction, edition);
  const detachments: string[] = getDetachmentOptions(value.faction, value.subFaction, edition);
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
          onChange={(e) => onChange(changeFaction(e.target.value))}
          className={SELECT_CLASS}
          required
        >
          <option value="" disabled>
            Select a Faction...
          </option>
          {getEdition(edition).factions.map((faction) => (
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
            onChange={(e) => onChange(changeSubFaction(value, e.target.value, edition))}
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
