import { describe, it, expect } from 'vitest';
import { getArmyFormError, type ArmyFormValues } from './armyForm';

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
