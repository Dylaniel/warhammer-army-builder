// Test helper: made-up 11th edition data, put into the registry's own 11th definition for a test,
// plus small fake faction files for both editions. Not used by the app. The units share datasheet
// ids across editions and differ in price, so a lookup in the wrong edition shows.
import { getEdition } from '../editions/registry';
import type { EditionDefinition } from '../editions/types';
import type { ArmyEdition, Unit } from '../types/army';
import { createRosterLoader, type RosterLoader } from './rosterLoader';

export const fakeSheet = (
  id: string,
  faction: string,
  basePoints: number,
  extra: Partial<Unit> = {}
): Unit => ({
  id,
  name: `Name of ${id}`,
  faction,
  role: 'TROOPS',
  basePoints,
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

/** Faction files by edition and slug: the same file names and datasheet ids in both. */
export const FAKE_FILES: Record<ArmyEdition, Record<string, Unit[]>> = {
  '10th': {
    'space-marines': [fakeSheet('intercessor-squad', 'Space Marines', 80)],
    'blood-angels': [fakeSheet('death-company', 'Blood Angels', 120)],
    orks: [fakeSheet('boyz', 'Orks', 75)],
  },
  '11th': {
    'space-marines': [fakeSheet('intercessor-squad', 'Space Marines', 111)],
    'blood-angels': [fakeSheet('death-company', 'Blood Angels', 222)],
    orks: [fakeSheet('boyz', 'Orks', 99)],
  },
};

export const FAKE_GENERIC_11TH: Unit = fakeSheet('generic-11th', 'Generic', 1);

/** A loader over `FAKE_FILES`. `fail` makes a file load reject; `calls` records `edition/slug`. */
export const fakeEditionLoader = (
  fail: (slug: string, edition: ArmyEdition) => boolean = () => false
): RosterLoader & { calls: string[] } => {
  const calls: string[] = [];
  const loader = createRosterLoader(async (slug: string, edition: ArmyEdition) => {
    calls.push(`${edition}/${slug}`);
    const files = FAKE_FILES[edition];
    if (fail(slug, edition) || !Object.prototype.hasOwnProperty.call(files, slug)) {
      throw new Error(`no ${edition} file ${slug}`);
    }
    return { default: files[slug] };
  });
  return { ...loader, calls };
};

/**
 * Gives the registry's 11th definition factions, a chapter, detachments, generic units and an
 * importer (over `FAKE_FILES`), for a test. It stays not selectable unless `overrides` says so.
 * Returns the function that puts the real definition back.
 */
export const fakeEleventhEdition = (overrides: Partial<EditionDefinition> = {}): (() => void) => {
  const definition: EditionDefinition = getEdition('11th');
  const original: EditionDefinition = { ...definition };
  Object.assign(definition, {
    factions: ['Space Marines', 'Orks'],
    subFactions: { 'Space Marines': ['Blood Angels'] },
    detachments: { 'Space Marines': ['Fake Detachment'] },
    chapterOverlays: {
      'Blood Angels': { baseFaction: 'Space Marines', excludedBaseUnitIds: [] },
    },
    genericUnits: [FAKE_GENERIC_11TH],
    importFactionFile: async (slug: string) => FAKE_FILES['11th'][slug],
    ...overrides,
  });
  return () => {
    Object.assign(definition, original);
  };
};
