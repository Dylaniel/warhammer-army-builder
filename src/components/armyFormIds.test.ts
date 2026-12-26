import React from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it } from 'vitest';
import ArmyNoteField from './ArmyNoteField';
import EditArmyModal from './EditArmyModal';
import FactionSelects from './FactionSelects';
import NewArmyModal from './NewArmyModal';
import type { Army } from '../types/army';

const noop = (): void => {};

const SAMPLE_ARMY: Army = {
  id: 'army-1',
  armyName: 'Test Force',
  edition: '10th',
  faction: 'Space Marines',
  subFaction: 'Blood Angels',
  detachment: 'Gladius Task Force',
  note: 'Test note',
  points: 2000,
  characters: [],
  battleline: [],
  dedicatedTransports: [],
  otherDatasheets: [],
  alliedUnits: [],
};

const SPACE_MARINES_VALUE = {
  faction: 'Space Marines',
  subFaction: 'Blood Angels',
  detachment: 'Gladius Task Force',
};

const extractMatches = (html: string, pattern: RegExp): string[] => {
  const results: string[] = [];
  let match: RegExpExecArray | null;
  while ((match = pattern.exec(html)) !== null) {
    results.push(match[1]);
  }
  return results;
};

describe('army form component IDs', () => {
  it('generates unique id attributes and pairs every label with an input or select', () => {
    const markup = renderToStaticMarkup(
      React.createElement(
        React.Fragment,
        null,
        React.createElement(NewArmyModal, {
          isOpen: true,
          onClose: noop,
          armyCount: 1,
          edition: '10th',
          onSubmit: noop,
        }),
        React.createElement(EditArmyModal, {
          isOpen: true,
          onClose: noop,
          onSubmit: noop,
          army: SAMPLE_ARMY,
        }),
        React.createElement(FactionSelects, {
          edition: '10th',
          value: SPACE_MARINES_VALUE,
          onChange: noop,
        }),
        React.createElement(FactionSelects, {
          edition: '10th',
          value: SPACE_MARINES_VALUE,
          onChange: noop,
        }),
        React.createElement(ArmyNoteField, {
          value: 'First note',
          onChange: noop,
        }),
        React.createElement(ArmyNoteField, {
          value: 'Second note',
          onChange: noop,
        })
      )
    );

    // Ensure the conditional Sub-faction field rendered in EditArmyModal and FactionSelects.
    expect(markup).toContain('Sub-faction');

    const allIds = extractMatches(markup, /\sid="([^"]*)"/g);
    const controlIds = new Set(extractMatches(markup, /<(?:input|select)\b[^>]*\bid="([^"]*)"/g));
    const labelFors = extractMatches(markup, /<label\b[^>]*\bfor="([^"]*)"/g);

    expect(allIds.length).toBeGreaterThan(0);
    expect(labelFors.length).toBeGreaterThan(0);

    // Every id across the combined markup must be unique.
    expect(new Set(allIds).size).toBe(allIds.length);

    // Every <label for="..."> must match an <input> or <select> id.
    for (const targetId of labelFors) {
      expect(controlIds.has(targetId)).toBe(true);
    }

    // None of the old hardcoded global IDs may appear verbatim as id="...".
    const oldHardcodedIds = [
      'armyName',
      'points',
      'faction',
      'subFaction',
      'detachment',
      'armyNote',
    ];
    for (const legacyId of oldHardcodedIds) {
      expect(allIds).not.toContain(legacyId);
    }
  });
});
