import { describe, it, expect } from 'vitest';
import type { Army, ArmyEdition, Unit } from '../types/army';
import { FACTION_DETACHMENTS } from '../data/detachments';
import { SUB_FACTIONS } from '../data/subFactions';
import genericUnitsJson from '../data/units.json';
import { getArmyCompositionWarnings } from '../utils/armyCompositionWarnings';
import { CATEGORIES } from '../utils/armyDefinitions';
import { getArmyTotalPoints } from '../utils/armyLimits';
import { getChapterOverlay } from '../utils/chapterRoster';
import { SUPPORTED_FACTIONS } from '../utils/unitUtils';
import { HAS_REAL_DATA, REAL_OVERLAYS_FILE } from '../utils/testRealData';
import fs from 'node:fs';
import {
  DEFAULT_LEGACY_EDITION,
  DEFAULT_NEW_ARMY_EDITION,
  EDITIONS,
  getEdition,
  isArmyEdition,
} from './registry';

const tenth = getEdition('10th');
const eleventh = getEdition('11th');

const unit = (id: string, extra: Partial<Unit> = {}): Unit => ({
  id,
  name: `Unit ${id}`,
  faction: 'Space Marines',
  role: 'ELITES',
  basePoints: 100,
  stats: {
    movement: 6,
    toughness: 4,
    save: '3+',
    wounds: 2,
    leadership: '6+',
    objectiveControl: 2,
  },
  options: [],
  weapons: [],
  abilities: [],
  ...extra,
});

// One unit per category, plus four copies of one datasheet so a limit warning fires
const army: Army = {
  id: 'a',
  armyName: 'Test',
  edition: '10th',
  faction: 'Space Marines',
  detachment: '',
  points: 2000,
  characters: [unit('c', { role: 'HQ', totalPoints: 85 })],
  battleline: [unit('b', { role: 'TROOPS', totalPoints: 80 })],
  dedicatedTransports: [unit('t', { role: 'DEDICATED_TRANSPORT', basePoints: 75 })],
  otherDatasheets: ['o1', 'o2', 'o3', 'o4'].map((id) => unit(id, { name: 'Same', basePoints: 10 })),
  alliedUnits: [unit('al', { totalPoints: 0 })],
};

describe('registry', () => {
  it('looks editions up by id and lists them in order', () => {
    expect(tenth.id).toBe('10th');
    expect(eleventh.id).toBe('11th');
    expect(EDITIONS).toEqual([tenth, eleventh]);
    expect([tenth.shortLabel, tenth.pillLabel]).toEqual(['10th', '10th Ed']);
    expect([eleventh.shortLabel, eleventh.pillLabel]).toEqual(['11th', '11th Ed']);
    expect(tenth.selectable).toBe(true);
    expect(eleventh.selectable).toBe(false);
  });

  it('defaults to 10th for missing and new editions', () => {
    expect(DEFAULT_LEGACY_EDITION).toBe('10th');
    expect(DEFAULT_NEW_ARMY_EDITION).toBe('10th');
  });

  it.each<ArmyEdition>(['10th', '11th'])('isArmyEdition accepts %s', (value) => {
    expect(isArmyEdition(value)).toBe(true);
  });

  it.each<unknown>([
    '__proto__',
    'constructor',
    'toString',
    '9th',
    '',
    ' 10th',
    '10th ',
    '10TH',
    10,
    null,
    undefined,
    {},
    ['10th'],
  ])('isArmyEdition refuses %j', (value) => {
    expect(isArmyEdition(value)).toBe(false);
  });
});

describe('10th edition', () => {
  it('holds the existing tables themselves, not copies', () => {
    expect(tenth.factions).toBe(SUPPORTED_FACTIONS);
    expect(tenth.subFactions).toBe(SUB_FACTIONS);
    expect(tenth.detachments).toBe(FACTION_DETACHMENTS);
    expect(tenth.genericUnits).toBe(genericUnitsJson);
  });

  it('has the overlay getChapterOverlay returns for every chapter', () => {
    const chapters: string[] = Object.values(SUB_FACTIONS).flat();
    expect(chapters.length).toBeGreaterThan(0);
    chapters.forEach((chapter) => {
      expect(tenth.chapterOverlays[chapter], chapter).toBeDefined();
      expect(getChapterOverlay(chapter, '10th'), chapter).toBe(tenth.chapterOverlays[chapter]);
    });
  });

  it.runIf(HAS_REAL_DATA)('keeps every overlay of the data file unchanged', () => {
    const raw: unknown = JSON.parse(fs.readFileSync(REAL_OVERLAYS_FILE, 'utf8'));
    expect(tenth.chapterOverlays).toEqual(raw);
  });

  it('totals an army like getArmyTotalPoints', () => {
    CATEGORIES.forEach((category) => expect(army[category].length).toBeGreaterThan(0));
    expect(tenth.calculateArmyPoints(army)).toBe(280);
    expect(tenth.calculateArmyPoints(army)).toBe(getArmyTotalPoints(army));
  });

  it('gives the composition warnings of getArmyCompositionWarnings', () => {
    const warnings = tenth.getCompositionWarnings(army);
    expect(warnings.length).toBeGreaterThan(0);
    expect(warnings).toEqual(getArmyCompositionWarnings(army));
  });
});

describe('11th edition', () => {
  it('has empty tables and no warnings', () => {
    expect(eleventh.factions).toEqual([]);
    expect(eleventh.subFactions).toEqual({});
    expect(eleventh.detachments).toEqual({});
    expect(eleventh.chapterOverlays).toEqual({});
    expect(eleventh.genericUnits).toEqual([]);
    expect(eleventh.getCompositionWarnings(army)).toEqual([]);
  });

  it('shares no table or importer with 10th', () => {
    expect(eleventh.factions).not.toBe(tenth.factions);
    expect(eleventh.subFactions).not.toBe(tenth.subFactions);
    expect(eleventh.detachments).not.toBe(tenth.detachments);
    expect(eleventh.chapterOverlays).not.toBe(tenth.chapterOverlays);
    expect(eleventh.genericUnits).not.toBe(tenth.genericUnits);
    expect(eleventh.importFactionFile).not.toBe(tenth.importFactionFile);
    expect(eleventh.getCompositionWarnings).not.toBe(tenth.getCompositionWarnings);
  });

  it.each(['space-marines', 'orks', 'blood-angels'])('refuses to import %s', async (slug) => {
    await expect(eleventh.importFactionFile(slug)).rejects.toThrow(
      '11th edition faction data is not available yet.'
    );
  });

  it('totals an army as the sum of its units', () => {
    expect(eleventh.calculateArmyPoints(army)).toBe(getArmyTotalPoints(army));
  });
});
