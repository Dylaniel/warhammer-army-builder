import { describe, it, expect } from 'vitest';
import type { Army } from '../types/army';
import {
  applyArmyEdit,
  buildNewArmy,
  getArmyFormError,
  getPointsTextError,
  parsePointsText,
  type ArmyFormValues,
} from './armyForm';

const baseArmy = (extra: Partial<Army> = {}): Army => ({
  id: 'army-1',
  armyName: 'Test Army',
  edition: '10th',
  faction: 'Orks',
  detachment: 'War Horde',
  points: 2000,
  characters: [],
  battleline: [],
  dedicatedTransports: [],
  otherDatasheets: [],
  alliedUnits: [],
  ...extra,
});

describe('buildNewArmy', () => {
  const values = {
    armyName: 'New',
    faction: 'Orks',
    subFaction: undefined,
    detachment: 'War Horde',
    points: 1000,
    source: '  ',
  };

  it('makes an empty army of the edition it is given, leaving a blank source out', () => {
    for (const edition of ['10th', '11th'] as const) {
      const { id, ...empty } = baseArmy({ edition, armyName: 'New', points: 1000 });
      expect(id).toBe('army-1');
      expect(buildNewArmy(values, edition)).toStrictEqual({ ...empty, subFaction: undefined });
    }
  });

  it('keeps a trimmed source', () => {
    expect(buildNewArmy({ ...values, source: ' Event ' }, '10th').source).toBe('Event');
  });
});

const valid: ArmyFormValues = {
  armyName: 'Test Army',
  faction: 'Orks',
  detachment: 'War Horde',
  points: 2000,
};

describe('getArmyFormError', () => {
  it('returns null for a valid form', () => {
    expect(getArmyFormError(valid)).toBeNull();
  });

  it('asks for a name, faction and detachment, in that order', () => {
    expect(getArmyFormError({ ...valid, armyName: '   ' })).toBe('Enter an army name.');
    expect(getArmyFormError({ ...valid, faction: '' })).toBe('Select a faction.');
    expect(getArmyFormError({ ...valid, detachment: '' })).toBe(
      'Select a detachment before saving.'
    );
    expect(getArmyFormError({ armyName: '', faction: '', detachment: '', points: 0 })).toBe(
      'Enter an army name.'
    );
  });

  it('requires points to be a whole number of at least 1', () => {
    for (const points of [0, -5, 1.5, NaN]) {
      expect(getArmyFormError({ ...valid, points })).toBe(
        'Points must be a whole number of at least 1.'
      );
    }
    expect(getArmyFormError({ ...valid, points: 1 })).toBeNull();
  });

  it('accepts a points limit of exactly 4,000 and refuses 4,001', () => {
    expect(getArmyFormError({ ...valid, points: 4000 })).toBeNull();
    expect(getArmyFormError({ ...valid, points: 4001 })).toBe(
      'Points limit must be at most 4,000.'
    );
  });
});

describe('parsePointsText and getPointsTextError', () => {
  const WHOLE = 'Points must be a whole number of at least 1.';

  it('accepts plain whole numbers in range, with surrounding spaces', () => {
    expect(parsePointsText('2000')).toBe(2000);
    expect(parsePointsText(' 1 ')).toBe(1);
    expect(getPointsTextError('2000')).toBeNull();
    expect(getPointsTextError('4000')).toBeNull();
    expect(getPointsTextError('007')).toBeNull();
  });

  it('refuses a fraction, an exponent, zero, a negative and an empty value, with the whole-number message', () => {
    for (const text of [
      '1.5',
      '1e3',
      '0',
      '-5',
      '',
      '   ',
      'abc',
      '12abc',
      '1,000',
      '+5',
      '0x10',
    ]) {
      expect(getPointsTextError(text), JSON.stringify(text)).toBe(WHOLE);
    }
  });

  it('refuses a value above the ceiling with the ceiling message, however long', () => {
    expect(getPointsTextError('4001')).toBe('Points limit must be at most 4,000.');
    expect(getPointsTextError('5000000000')).toBe('Points limit must be at most 4,000.');
    expect(getPointsTextError('9'.repeat(400))).toBe('Points limit must be at most 4,000.');
  });

  it('gives NaN, never a quietly changed number, for text that is not whole digits', () => {
    expect(parsePointsText('1.5')).toBeNaN();
    expect(parsePointsText('1e3')).toBeNaN();
    expect(parsePointsText('')).toBeNaN();
  });
});

describe('applyArmyEdit', () => {
  it('sets and trims source, and edits it cleanly', () => {
    const added = applyArmyEdit(baseArmy(), { source: '  Alice @ GT  ' });
    expect(added.source).toBe('Alice @ GT');

    const updated = applyArmyEdit(added, { source: '  Bob  ', armyName: 'Renamed' });
    expect(updated.source).toBe('Bob');
    expect(updated.armyName).toBe('Renamed');
  });

  it('removes the source property completely when cleared, blank, or undefined', () => {
    const prev = baseArmy({ source: 'Alice' });
    for (const cleared of ['', '   ', undefined]) {
      const next = applyArmyEdit(prev, { source: cleared });
      expect('source' in next).toBe(false);
    }
  });

  it('omits subFaction cleanly when undefined and always preserves prevArmy.id', () => {
    const prev = baseArmy({ id: 'keep-id', faction: 'Space Marines', subFaction: 'Blood Angels' });
    const next = applyArmyEdit(prev, {
      id: 'evil-id',
      faction: 'Orks',
      subFaction: undefined,
    });
    expect(next.id).toBe('keep-id');
    expect(next.faction).toBe('Orks');
    expect('subFaction' in next).toBe(false);
  });
});

describe('applyArmyEdit and the edition (task 11.02)', () => {
  it.each<['10th' | '11th', '10th' | '11th']>([
    ['10th', '11th'],
    ['11th', '10th'],
  ])('keeps a %s army as it is when the form data says %s', (edition, other) => {
    const next = applyArmyEdit(baseArmy({ edition }), { edition: other, armyName: 'Renamed' });
    expect(next.edition).toBe(edition);
    expect(next.armyName).toBe('Renamed');
    expect(applyArmyEdit(baseArmy({ edition }), { edition: undefined }).edition).toBe(edition);
  });
});
