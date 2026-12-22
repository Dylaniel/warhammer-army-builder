import { Army } from '../types/army';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { generateArmyId, withNewArmyId } from './armyId';

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/;

afterEach(() => {
  vi.unstubAllGlobals();
});

describe('generateArmyId', () => {
  it('returns a UUID when crypto.randomUUID is available', () => {
    expect(generateArmyId()).toMatch(UUID);
  });

  it('is unique over many calls', () => {
    const ids = new Set<string>();
    for (let i = 0; i < 5000; i++) ids.add(generateArmyId());
    expect(ids.size).toBe(5000);
  });

  it('falls back to a non-empty id when crypto.randomUUID is missing', () => {
    vi.stubGlobal('crypto', {});
    const id = generateArmyId();
    expect(id).toMatch(/^army-[0-9a-z]+-[0-9a-z]+-[0-9a-z]+$/);
    expect(id).not.toMatch(UUID);
  });

  it('falls back when crypto itself is missing', () => {
    vi.stubGlobal('crypto', undefined);
    expect(generateArmyId()).toMatch(/^army-/);
  });

  it('fallback ids are unique over many calls, even within one millisecond', () => {
    vi.stubGlobal('crypto', {});
    vi.spyOn(Date, 'now').mockReturnValue(1_700_000_000_000);
    vi.spyOn(Math, 'random').mockReturnValue(0.5);
    const ids = new Set<string>();
    for (let i = 0; i < 5000; i++) ids.add(generateArmyId());
    vi.restoreAllMocks();
    expect(ids.size).toBe(5000);
  });
});

describe('withNewArmyId', () => {
  const data: Omit<Army, 'id'> = {
    armyName: 'A',
    edition: '10th',
    faction: 'Orks',
    detachment: '',
    points: 1000,
    characters: [],
    battleline: [],
    dedicatedTransports: [],
    otherDatasheets: [],
    alliedUnits: [],
  };

  it('adds a fresh id and keeps every other field', () => {
    const army = withNewArmyId(data);
    expect(typeof army.id).toBe('string');
    expect(army.id).not.toBe('');
    expect({ ...army, id: undefined }).toEqual({ ...data, id: undefined });
  });

  it('gives two armies from the same data different ids', () => {
    expect(withNewArmyId(data).id).not.toBe(withNewArmyId(data).id);
  });

  it('overrides an id that slipped into the data', () => {
    const army = withNewArmyId({ ...data, id: 'from-a-file' } as Omit<Army, 'id'>);
    expect(army.id).not.toBe('from-a-file');
  });
});
