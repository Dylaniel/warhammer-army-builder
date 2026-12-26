import { afterEach, beforeEach, describe, it, expect, vi } from 'vitest';
import type { Unit } from '../types/army';
import genericUnitsJson from '../data/units.json';
import { SUB_FACTIONS } from '../data/subFactions';
import { composeChapterRoster, getChapterOverlay } from './chapterRoster';
import {
  createRosterLoader,
  isKnownRoster,
  loadRoster,
  type FileImporter,
  type RosterLoader,
} from './rosterLoader';
import { SUPPORTED_FACTIONS, getFactionDataSlug } from './unitUtils';
import { HAS_REAL_DATA, loadRealFactionSync } from './testRealData';
import { formatRosterName, loadPickerUnits, rosterKey } from './rosterLoader';
import {
  FAKE_FILES,
  FAKE_GENERIC_11TH,
  fakeEditionLoader,
  fakeEleventhEdition,
} from './testEditions';

const genericUnits: Unit[] = genericUnitsJson as unknown as Unit[];

const stats = {
  movement: 6,
  toughness: 4,
  save: '3+',
  wounds: 2,
  leadership: '6+',
  objectiveControl: 2,
};

const fakeUnit = (id: string, faction: string): Unit => ({
  id,
  name: id,
  faction,
  role: 'TROOPS',
  basePoints: 50,
  stats,
  options: [],
  weapons: [],
  abilities: [],
});

const FILES: Record<string, Unit[]> = {
  orks: [fakeUnit('boyz', 'Orks'), fakeUnit('nobz', 'Orks')],
  'space-marines': [fakeUnit('sm-a', 'Space Marines'), fakeUnit('sm-b', 'Space Marines')],
  'blood-angels': [fakeUnit('ba-own', 'Blood Angels')],
  ultramarines: [fakeUnit('um-own', 'Ultramarines')],
};

interface CountingImporter {
  importFile: FileImporter;
  calls: string[];
}

/** An importer over `FILES` that records each slug it is asked for. A missing slug rejects. */
const countingImporter = (failFirst: string[] = []): CountingImporter => {
  const calls: string[] = [];
  const failed = new Set<string>();
  const importFile: FileImporter = async (slug: string): Promise<unknown> => {
    calls.push(slug);
    if (failFirst.includes(slug) && !failed.has(slug)) {
      failed.add(slug);
      throw new Error(`transient failure for ${slug}`);
    }
    if (!(slug in FILES)) throw new Error(`Cannot find module ${slug}`);
    return { default: FILES[slug] };
  };
  return { importFile, calls };
};

const ids = (units: Unit[]): string[] => units.map((unit: Unit) => unit.id);

describe('createRosterLoader', () => {
  it('returns the faction units followed by the generic units', async () => {
    const { importFile } = countingImporter();
    const units = await createRosterLoader(importFile).loadRoster('Orks', '10th');
    expect(ids(units)).toEqual([...ids(FILES.orks), ...ids(genericUnits)]);
  });

  it('accepts a plain parsed file as well as a module with a default export', async () => {
    const loader = createRosterLoader(async () => FILES.orks);
    expect(ids(await loader.loadRoster('Orks', '10th'))).toEqual([
      ...ids(FILES.orks),
      ...ids(genericUnits),
    ]);
  });

  it('does not load again for a second call with the same roster', async () => {
    const { importFile, calls } = countingImporter();
    const loader = createRosterLoader(importFile);
    await loader.loadRoster('Orks', '10th');
    await loader.loadRoster('Orks', '10th');
    expect(calls).toEqual(['orks']);
  });

  it('shares one load between concurrent calls', async () => {
    const { importFile, calls } = countingImporter();
    const loader = createRosterLoader(importFile);
    await Promise.all([loader.loadRoster('Orks', '10th'), loader.loadRoster('Orks', '10th')]);
    expect(calls).toEqual(['orks']);
  });

  it('loads space-marines once for two chapters', async () => {
    const { importFile, calls } = countingImporter();
    const loader = createRosterLoader(importFile);
    await loader.loadRoster('Blood Angels', '10th');
    await loader.loadRoster('Ultramarines', '10th');
    expect(calls.filter((slug: string) => slug === 'space-marines')).toHaveLength(1);
    expect([...calls].sort()).toEqual(['blood-angels', 'space-marines', 'ultramarines']);
  });

  it('composes a chapter roster stamped with the chapter name', async () => {
    const { importFile } = countingImporter();
    const units = await createRosterLoader(importFile).loadRoster('Blood Angels', '10th');
    const overlay = getChapterOverlay('Blood Angels', '10th');
    expect(overlay).toBeDefined();
    const expected = composeChapterRoster(
      FILES['space-marines'],
      FILES['blood-angels'],
      overlay?.excludedBaseUnitIds ?? [],
      'Blood Angels'
    );
    expect(units.slice(0, expected.length)).toEqual(expected);
    expect(
      units.slice(0, expected.length).every((unit: Unit) => unit.faction === 'Blood Angels')
    ).toBe(true);
  });

  it('evicts a rejected load so a later call retries and succeeds', async () => {
    const { importFile, calls } = countingImporter(['orks']);
    const loader = createRosterLoader(importFile);
    await expect(loader.loadRoster('Orks', '10th')).rejects.toThrow('transient failure for orks');
    const units = await loader.loadRoster('Orks', '10th');
    expect(ids(units)).toEqual([...ids(FILES.orks), ...ids(genericUnits)]);
    expect(calls).toEqual(['orks', 'orks']);
  });

  it('evicts a rejected file load, so a chapter retries the shared base file', async () => {
    const { importFile, calls } = countingImporter(['space-marines']);
    const loader = createRosterLoader(importFile);
    await expect(loader.loadRoster('Blood Angels', '10th')).rejects.toThrow('transient failure');
    const units = await loader.loadRoster('Ultramarines', '10th');
    expect(units.length).toBeGreaterThan(genericUnits.length);
    expect(calls.filter((slug: string) => slug === 'space-marines')).toHaveLength(2);
  });

  it('gives only the generic units for an empty roster name, without loading a file', async () => {
    const { importFile, calls } = countingImporter();
    const units = await createRosterLoader(importFile).loadRoster('', '10th');
    expect(ids(units)).toEqual(ids(genericUnits));
    expect(calls).toEqual([]);
  });

  it('returns a fresh array each call, sharing the unit objects', async () => {
    const { importFile } = countingImporter();
    const loader = createRosterLoader(importFile);
    const first = await loader.loadRoster('Orks', '10th');
    const expectedLength = first.length;
    first.pop();
    first.push(fakeUnit('intruder', 'Orks'));
    const second = await loader.loadRoster('Orks', '10th');
    expect(second).toHaveLength(expectedLength);
    expect(ids(second)).not.toContain('intruder');
    expect(second).not.toBe(first);
    expect(second[0]).toBe(first[0]);
  });

  it('rejects for a faction file that does not exist', async () => {
    const { importFile } = countingImporter();
    await expect(
      createRosterLoader(importFile).loadRoster('Nonexistent Faction', '10th')
    ).rejects.toThrow('Cannot find module nonexistent-faction');
  });
});

describe.runIf(HAS_REAL_DATA)('loadRoster with the real faction files', () => {
  const rosters: string[] = [...SUPPORTED_FACTIONS, ...Object.values(SUB_FACTIONS).flat()];

  /** The units the picker used to get: the faction file (a chapter composed) then the generics. */
  const expectedUnits = async (roster: string): Promise<Unit[]> => {
    const read = async (name: string): Promise<Unit[]> =>
      loadRealFactionSync(getFactionDataSlug(name));
    const overlay = getChapterOverlay(roster, '10th');
    const factionUnits: Unit[] =
      overlay === undefined
        ? await read(roster)
        : composeChapterRoster(
            await read(overlay.baseFaction),
            await read(roster),
            overlay.excludedBaseUnitIds,
            roster
          );
    return [...factionUnits, ...genericUnits];
  };

  it('covers every faction and sub-faction', () => {
    expect(rosters.length).toBeGreaterThanOrEqual(34);
  });

  it('resolves every roster with the ids and order of its faction file plus the generics', async () => {
    let checked = 0;
    for (const roster of rosters) {
      const loaded: Unit[] = await loadRoster(roster, '10th');
      const expected: Unit[] = await expectedUnits(roster);
      expect(ids(loaded), roster).toEqual(ids(expected));
      expect(
        loaded.map((unit: Unit) => unit.faction),
        roster
      ).toEqual(expected.map((unit: Unit) => unit.faction));
      checked += 1;
    }
    console.log(`loadRoster real-data check: ${checked} rosters compared, all matched`);
    expect(checked).toBe(rosters.length);
    // Real data: about 1.7 s alone, but it timed out at Vitest's 5 s default once, with the whole
    // suite running in parallel (2026-12-17). A generous limit keeps the suite from flaking.
  }, 60_000);
});

describe('isKnownRoster and the guard on loadRoster (task 6.19e)', () => {
  const hostile: string[] = [
    '../../package',
    '../../../etc/passwd',
    '..\\..\\package',
    'constructor',
    '__proto__',
    'prototype',
    'toString',
    'orks',
    'ORKS',
    ' Orks',
    'Orks ',
    'Orks\u0000',
    'Orks/../Necrons',
    'blood-angels',
    'space-marines',
    'units',
    'Nonexistent Faction',
  ];

  it('knows every supported faction and chapter, matched exactly', () => {
    for (const name of [...SUPPORTED_FACTIONS, ...Object.values(SUB_FACTIONS).flat()]) {
      expect(isKnownRoster(name, '10th'), name).toBe(true);
    }
  });

  it('refuses everything else, including non-strings and the empty name', () => {
    for (const name of [...hostile, '']) expect(isKnownRoster(name, '10th'), name).toBe(false);
    for (const value of [undefined, null, 5, {}, [], ['Orks'], true]) {
      expect(isKnownRoster(value, '10th')).toBe(false);
    }
  });

  it('loadRoster rejects an unknown name before importing anything', async () => {
    for (const name of hostile) {
      // An import of a missing file would say "Cannot find module"; this is the guard's own error.
      await expect(loadRoster(name, '10th'), name).rejects.toThrow('Unknown roster.');
    }
  });

  it.runIf(HAS_REAL_DATA)('loadRoster still loads a known roster', async () => {
    expect((await loadRoster('Orks', '10th')).length).toBeGreaterThan(genericUnits.length);
    expect(
      (await loadRoster('Blood Angels', '10th')).some((unit) => unit.faction === 'Blood Angels')
    ).toBe(true);
  });

  it('loadRoster rejects the empty name with Unknown roster.', async () => {
    await expect(loadRoster('', '10th')).rejects.toThrow('Unknown roster.');
  });
});

describe('rosters by edition (task 11.02)', () => {
  let restore: () => void = () => {};
  beforeEach(() => {
    vi.spyOn(console, 'warn').mockImplementation(() => {});
    restore = fakeEleventhEdition();
  });
  afterEach(() => {
    restore();
    vi.restoreAllMocks();
  });

  const points = (units: Unit[]): number[] => units.map((unit: Unit) => unit.basePoints);

  it('gives each edition its own units and generics for one roster and file name', async () => {
    const loader = fakeEditionLoader();
    const tenth = await loader.loadRoster('Orks', '10th');
    const eleventh = await loader.loadRoster('Orks', '11th');
    expect(tenth).toEqual([...FAKE_FILES['10th'].orks, ...genericUnits]);
    expect(eleventh).toEqual([...FAKE_FILES['11th'].orks, FAKE_GENERIC_11TH]);
    expect(loader.calls).toEqual(['10th/orks', '11th/orks']);
  });

  it('caches each edition apart, in either order, for rosters and files', async () => {
    const loader = fakeEditionLoader();
    for (const edition of ['11th', '10th', '11th', '10th'] as const) {
      const units = await loader.loadRoster('Space Marines', edition);
      expect(units[0]).toBe(FAKE_FILES[edition]['space-marines'][0]);
      const chapter = await loader.loadRoster('Blood Angels', edition);
      expect(chapter.slice(0, 2).map((unit: Unit) => unit.basePoints)).toEqual(
        points([...FAKE_FILES[edition]['space-marines'], ...FAKE_FILES[edition]['blood-angels']])
      );
    }
    // One load per edition and file: the chapter shares its own edition's base file only.
    expect([...loader.calls].sort()).toEqual([
      '10th/blood-angels',
      '10th/space-marines',
      '11th/blood-angels',
      '11th/space-marines',
    ]);
  });

  it('uses each edition’s own chapter overlay', async () => {
    restore();
    restore = fakeEleventhEdition({
      chapterOverlays: {
        'Blood Angels': {
          baseFaction: 'Space Marines',
          excludedBaseUnitIds: ['intercessor-squad'],
        },
      },
    });
    const loader = fakeEditionLoader();
    const has = (units: Unit[]): boolean => units.some((unit) => unit.id === 'intercessor-squad');
    expect(has(await loader.loadRoster('Blood Angels', '10th'))).toBe(true);
    expect(has(await loader.loadRoster('Blood Angels', '11th'))).toBe(false);
  });

  it.each<['10th' | '11th', '10th' | '11th']>([
    ['11th', '10th'],
    ['10th', '11th'],
  ])('a failed %s load leaves %s alone, and a retry then works', async (bad, good) => {
    let failures = 0;
    const loader = fakeEditionLoader((_slug, edition) => edition === bad && failures++ === 0);
    const [failed, loaded] = await Promise.allSettled([
      loader.loadRoster('Orks', bad),
      loader.loadRoster('Orks', good),
    ]);
    expect(failed.status).toBe('rejected');
    expect(loaded.status).toBe('fulfilled');
    expect((await loader.loadRoster('Orks', good))[0]).toBe(FAKE_FILES[good].orks[0]);
    expect((await loader.loadRoster('Orks', bad))[0]).toBe(FAKE_FILES[bad].orks[0]);
    expect(loader.calls).toEqual([bad + '/orks', good + '/orks', bad + '/orks']);
  });

  it('gives the empty name each edition’s generic units alone', async () => {
    const loader = fakeEditionLoader();
    expect(await loader.loadRoster('', '10th')).toEqual(genericUnits);
    expect(await loader.loadRoster('', '11th')).toEqual([FAKE_GENERIC_11TH]);
    expect(loader.calls).toEqual([]);
  });

  it('knows and refuses rosters per edition', async () => {
    expect(isKnownRoster('Necrons', '10th')).toBe(true);
    expect(isKnownRoster('Necrons', '11th')).toBe(false);
    expect(isKnownRoster('Blood Angels', '11th')).toBe(true);
    await expect(loadRoster('Necrons', '11th')).rejects.toThrow('Unknown roster.');
    restore();
    restore = () => {};
    // The real 11th edition has no data: every name is unknown and it has no generic units.
    for (const name of ['Orks', 'Space Marines', 'Blood Angels']) {
      expect(isKnownRoster(name, '11th'), name).toBe(false);
      await expect(loadRoster(name, '11th'), name).rejects.toThrow('Unknown roster.');
    }
    await expect(loadRoster('', '11th')).rejects.toThrow('Unknown roster.');
  });

  it('gives one key per edition and name, whatever the name holds', () => {
    const keys = [
      rosterKey('10th', 'Orks'),
      rosterKey('11th', 'Orks'),
      rosterKey('10th', '11th:Orks'),
      rosterKey('10th', 'Orks"],["11th'),
      rosterKey('10th', ''),
      rosterKey('11th', ''),
    ];
    expect(new Set(keys).size).toBe(keys.length);
  });

  it('names a 10th roster plainly and an 11th one with its edition', () => {
    expect(formatRosterName({ edition: '10th', roster: 'Orks' })).toBe('Orks');
    expect(formatRosterName({ edition: '11th', roster: 'Orks' })).toBe('Orks (11th Edition)');
  });

  it('falls back to the same edition’s generic units when the picker’s roster fails', async () => {
    const loader = fakeEditionLoader(() => true);
    expect(await loadPickerUnits('Orks', '10th', loader.loadRoster)).toEqual(genericUnits);
    expect(await loadPickerUnits('Orks', '11th', loader.loadRoster)).toEqual([FAKE_GENERIC_11TH]);
    const ok = fakeEditionLoader();
    expect(await loadPickerUnits('Orks', '11th', ok.loadRoster)).toEqual([
      ...FAKE_FILES['11th'].orks,
      FAKE_GENERIC_11TH,
    ]);
  });

  it('loadPickerUnits returns generic units for empty roster without calling load or warning', async () => {
    const warnSpy = vi.mocked(console.warn);
    warnSpy.mockClear();
    const spyLoad = vi.fn<RosterLoader['loadRoster']>();
    expect(await loadPickerUnits('', '10th', spyLoad)).toEqual(genericUnits);
    expect(await loadPickerUnits('', '11th', spyLoad)).toEqual([FAKE_GENERIC_11TH]);
    expect(spyLoad).not.toHaveBeenCalled();
    expect(warnSpy).not.toHaveBeenCalled();
  });
});
