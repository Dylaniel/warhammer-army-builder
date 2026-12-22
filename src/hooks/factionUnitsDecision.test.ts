import { describe, it, expect, afterEach, vi } from 'vitest';
import { getEdition } from '../editions/registry';
import type { ArmyEdition } from '../types/army';
import { rosterKey } from '../utils/rosterLoader';
import { FAKE_GENERIC_11TH, fakeEditionLoader, fakeEleventhEdition } from '../utils/testEditions';
import {
  loadUnits,
  pickerRoster,
  unitsWithoutLoad,
  viewPickerUnits,
  type LoadedUnits,
} from './factionUnitsDecision';

let restore: (() => void) | undefined;
afterEach(() => {
  restore?.();
  restore = undefined;
  vi.restoreAllMocks();
});

const points = (loaded: LoadedUnits, id: string): number | undefined =>
  loaded.units.find((unit) => unit.id === id)?.basePoints;

describe('pickerRoster', () => {
  it('is the chapter for a valid sub-faction, in the edition given', () => {
    restore = fakeEleventhEdition();
    for (const edition of ['10th', '11th'] as ArmyEdition[]) {
      expect(pickerRoster(edition, 'Space Marines', 'Blood Angels')).toEqual({
        edition,
        roster: 'Blood Angels',
      });
    }
  });

  it('is the faction for no chapter or an invalid one', () => {
    expect(pickerRoster('10th', 'Orks', undefined)).toEqual({ edition: '10th', roster: 'Orks' });
    expect(pickerRoster('10th', 'Orks', 'Blood Angels').roster).toBe('Orks');
    expect(pickerRoster('10th', 'Space Marines', '').roster).toBe('Space Marines');
  });

  it('judges a chapter by the edition given, not by 10th', () => {
    // 'Iron Testers' is only in this fake 11th; 'Dark Angels' is only in 10th.
    restore = fakeEleventhEdition({ subFactions: { 'Space Marines': ['Iron Testers'] } });
    const roster = (edition: ArmyEdition, chapter: string): string =>
      pickerRoster(edition, 'Space Marines', chapter).roster;

    expect(roster('11th', 'Iron Testers')).toBe('Iron Testers');
    expect(roster('10th', 'Iron Testers')).toBe('Space Marines');
    expect(roster('10th', 'Dark Angels')).toBe('Dark Angels');
    expect(roster('11th', 'Dark Angels')).toBe('Space Marines');
  });

  it('is empty with no faction', () => {
    expect(pickerRoster('11th', '', undefined)).toEqual({ edition: '11th', roster: '' });
  });
});

describe('unitsWithoutLoad', () => {
  it('gives the edition’s own generic units when there is no faction', () => {
    restore = fakeEleventhEdition();
    for (const edition of ['10th', '11th'] as ArmyEdition[]) {
      expect(unitsWithoutLoad({ edition, roster: '' })).toEqual({
        key: rosterKey(edition, ''),
        units: getEdition(edition).genericUnits,
      });
    }
    expect(unitsWithoutLoad({ edition: '11th', roster: '' })?.units).toEqual([FAKE_GENERIC_11TH]);
  });

  it('is null for a roster, which has to be loaded', () => {
    expect(unitsWithoutLoad({ edition: '10th', roster: 'Orks' })).toBeNull();
  });
});

describe('loadUnits', () => {
  it('loads from the edition it is given', async () => {
    restore = fakeEleventhEdition();
    const { loadRoster, calls } = fakeEditionLoader();

    const eleventh = await loadUnits({ edition: '11th', roster: 'Orks' }, loadRoster);
    expect(calls).toEqual(['11th/orks']);
    expect(points(eleventh, 'boyz')).toBe(99);
    expect(eleventh.key).toBe(rosterKey('11th', 'Orks'));

    const tenth = await loadUnits({ edition: '10th', roster: 'Orks' }, loadRoster);
    expect(calls).toEqual(['11th/orks', '10th/orks']);
    expect(points(tenth, 'boyz')).toBe(75);
    expect(tenth.key).toBe(rosterKey('10th', 'Orks'));
  });

  it('gives that edition’s generic units when the load fails', async () => {
    restore = fakeEleventhEdition();
    vi.spyOn(console, 'warn').mockImplementation(() => {});
    const { loadRoster } = fakeEditionLoader(() => true);

    expect(await loadUnits({ edition: '11th', roster: 'Orks' }, loadRoster)).toEqual({
      key: rosterKey('11th', 'Orks'),
      units: [FAKE_GENERIC_11TH],
    });
  });
});

describe('viewPickerUnits', () => {
  const units = [FAKE_GENERIC_11TH];
  const loaded: LoadedUnits = { key: rosterKey('10th', 'Orks'), units };
  const waiting = { units: [], loading: true, error: null };

  it('shows the units loaded for the wanted edition and roster', () => {
    expect(viewPickerUnits({ edition: '10th', roster: 'Orks' }, loaded, units, false)).toEqual({
      units,
      loading: false,
      error: null,
    });
  });

  it('stays loading while a load is running', () => {
    expect(viewPickerUnits({ edition: '10th', roster: 'Orks' }, loaded, units, true).loading).toBe(
      true
    );
  });

  it('shows nothing from the other edition’s roster of the same name', () => {
    expect(viewPickerUnits({ edition: '11th', roster: 'Orks' }, loaded, units, false)).toEqual(
      waiting
    );
  });

  it('shows nothing from another roster of the same edition', () => {
    for (const roster of ['Space Marines', '']) {
      expect(viewPickerUnits({ edition: '10th', roster }, loaded, units, false)).toEqual(waiting);
    }
  });

  it('shows nothing before anything has loaded', () => {
    expect(viewPickerUnits({ edition: '10th', roster: 'Orks' }, null, [], false)).toEqual(waiting);
  });
});
