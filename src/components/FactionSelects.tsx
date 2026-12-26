'use client';

import { useId } from 'react';
import {
  FactionFormValue,
  changeFaction,
  changeSubFaction,
  getDetachmentOptions,
  getSubFactions,
} from '../utils/subFactions';
import { getEdition } from '../editions/registry';
import { ArmyEdition } from '../types/army';
import FormSelect from './FormSelect';
import { FORM_LABEL_CLASS } from './formStyles';

interface FactionSelectsProps {
  /** Whose factions, chapters and detachments are offered. */
  edition: ArmyEdition;
  value: FactionFormValue;
  onChange: (next: FactionFormValue) => void;
}

/** Faction, then sub-faction (only if the faction has any), then detachment. */
export default function FactionSelects({ edition, value, onChange }: FactionSelectsProps) {
  const idPrefix = useId();
  const subFactions: string[] = getSubFactions(value.faction, edition);
  const detachments: string[] = getDetachmentOptions(value.faction, value.subFaction, edition);
  // Keep a detachment saved before this list existed selectable instead of silently blanking it.
  const showCurrent = value.detachment !== '' && !detachments.includes(value.detachment);

  return (
    <>
      <div className="flex items-center mb-2">
        <label className={FORM_LABEL_CLASS} htmlFor={`${idPrefix}-faction`}>
          Faction
        </label>
        <FormSelect
          id={`${idPrefix}-faction`}
          name="faction"
          value={value.faction}
          onChange={(e) => onChange(changeFaction(e.target.value))}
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
        </FormSelect>
      </div>
      {subFactions.length > 0 && (
        <div className="flex items-center mb-2">
          <label className={FORM_LABEL_CLASS} htmlFor={`${idPrefix}-subFaction`}>
            Sub-faction
          </label>
          <FormSelect
            id={`${idPrefix}-subFaction`}
            name="subFaction"
            value={value.subFaction ?? ''}
            onChange={(e) => onChange(changeSubFaction(value, e.target.value, edition))}
          >
            <option value="">None</option>
            {subFactions.map((sub) => (
              <option key={sub} value={sub}>
                {sub}
              </option>
            ))}
          </FormSelect>
        </div>
      )}
      <div className="flex items-center mb-2">
        <label className={FORM_LABEL_CLASS} htmlFor={`${idPrefix}-detachment`}>
          Detachment
        </label>
        <FormSelect
          id={`${idPrefix}-detachment`}
          name="detachment"
          value={value.detachment}
          onChange={(e) => onChange({ ...value, detachment: e.target.value })}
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
        </FormSelect>
      </div>
    </>
  );
}
