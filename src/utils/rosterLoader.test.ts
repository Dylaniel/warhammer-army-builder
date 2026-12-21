import { describe, it, expect } from 'vitest';
import type { Unit } from '../types/army';
import genericUnitsJson from '../data/units.json';
import { SUB_FACTIONS } from '../data/subFactions';
import { composeChapterRoster, getChapterOverlay } from './chapterRoster';
import { createRosterLoader, isKnownRoster, loadRoster, type FileImporter } from './rosterLoader';
import { SUPPORTED_FACTIONS, getFactionDataSlug } from './unitUtils';
import { HAS_REAL_DATA, loadRealFactionSync } from './testRealData';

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
    const units = await createRosterLoader(importFile).loadRoster('Orks');
    expect(ids(units)).toEqual([...ids(FILES.orks), ...ids(genericUnits)]);
  });

  it('accepts a plain parsed file as well as a module with a default export', async () => {
    const loader = createRosterLoader(async () => FILES.orks);
    expect(ids(await loader.loadRoster('Orks'))).toEqual([
      ...ids(FILES.orks),
      ...ids(genericUnits),
    ]);
  });

  it('does not load again for a second call with the same roster', async () => {
    const { importFile, calls } = countingImporter();
    const loader = createRosterLoader(importFile);
    await loader.loadRoster('Orks');
    await loader.loadRoster('Orks');
    expect(calls).toEqual(['orks']);
  });

  it('shares one load between concurrent calls', async () => {
    const { importFile, calls } = countingImporter();
    const loader = createRosterLoader(importFile);
    await Promise.all([loader.loadRoster('Orks'), loader.loadRoster('Orks')]);
    expect(calls).toEqual(['orks']);
  });

  it('loads space-marines once for two chapters', async () => {
    const { importFile, calls } = countingImporter();
    const loader = createRosterLoader(importFile);
    await loader.loadRoster('Blood Angels');
    await loader.loadRoster('Ultramarines');
    expect(calls.filter((slug: string) => slug === 'space-marines')).toHaveLength(1);
    expect([...calls].sort()).toEqual(['blood-angels', 'space-marines', 'ultramarines']);
  });

  it('composes a chapter roster stamped with the chapter name', async () => {
    const { importFile } = countingImporter();
    const units = await createRosterLoader(importFile).loadRoster('Blood Angels');
    const overlay = getChapterOverlay('Blood Angels');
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
    await expect(loader.loadRoster('Orks')).rejects.toThrow('transient failure for orks');
    const units = await loader.loadRoster('Orks');
    expect(ids(units)).toEqual([...ids(FILES.orks), ...ids(genericUnits)]);
    expect(calls).toEqual(['orks', 'orks']);
  });

  it('evicts a rejected file load, so a chapter retries the shared base file', async () => {
    const { importFile, calls } = countingImporter(['space-marines']);
    const loader = createRosterLoader(importFile);
    await expect(loader.loadRoster('Blood Angels')).rejects.toThrow('transient failure');
    const units = await loader.loadRoster('Ultramarines');
    expect(units.length).toBeGreaterThan(genericUnits.length);
    expect(calls.filter((slug: string) => slug === 'space-marines')).toHaveLength(2);
  });

  it('gives only the generic units for an empty roster name, without loading a file', async () => {
    const { importFile, calls } = countingImporter();
    const units = await createRosterLoader(importFile).loadRoster('');
    expect(ids(units)).toEqual(ids(genericUnits));
    expect(calls).toEqual([]);
  });

  it('returns a fresh array each call, sharing the unit objects', async () => {
    const { importFile } = countingImporter();
    const loader = createRosterLoader(importFile);
    const first = await loader.loadRoster('Orks');
    const expectedLength = first.length;
    first.pop();
    first.push(fakeUnit('intruder', 'Orks'));
    const second = await loader.loadRoster('Orks');
    expect(second).toHaveLength(expectedLength);
    expect(ids(second)).not.toContain('intruder');
    expect(second).not.toBe(first);
    expect(second[0]).toBe(first[0]);
  });

  it('rejects for a faction file that does not exist', async () => {
    const { importFile } = countingImporter();
    await expect(createRosterLoader(importFile).loadRoster('Nonexistent Faction')).rejects.toThrow(
      'Cannot find module nonexistent-faction'
    );
  });
});

describe.runIf(HAS_REAL_DATA)('loadRoster with the real faction files', () => {
  const rosters: string[] = [...SUPPORTED_FACTIONS, ...Object.values(SUB_FACTIONS).flat()];

  /** The units the picker used to get: the faction file (a chapter composed) then the generics. */
  const expectedUnits = async (roster: string): Promise<Unit[]> => {
    const read = async (name: string): Promise<Unit[]> =>
      loadRealFactionSync(getFactionDataSlug(name));
    const overlay = getChapterOverlay(roster);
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
      const loaded: Unit[] = await loadRoster(roster);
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
      expect(isKnownRoster(name), name).toBe(true);
    }
  });

  it('refuses everything else, including non-strings and the empty name', () => {
    for (const name of [...hostile, '']) expect(isKnownRoster(name), name).toBe(false);
    for (const value of [undefined, null, 5, {}, [], ['Orks'], true]) {
      expect(isKnownRoster(value)).toBe(false);
    }
  });

  it('loadRoster rejects an unknown name before importing anything', async () => {
    for (const name of hostile) {
      // An import of a missing file would say "Cannot find module"; this is the guard's own error.
      await expect(loadRoster(name), name).rejects.toThrow('Unknown roster.');
    }
  });

  it.runIf(HAS_REAL_DATA)('loadRoster still loads a known roster', async () => {
    expect((await loadRoster('Orks')).length).toBeGreaterThan(genericUnits.length);
    expect((await loadRoster('Blood Angels')).some((unit) => unit.faction === 'Blood Angels')).toBe(
      true
    );
  });

  it('loadRoster with the empty name still gives the generic units', async () => {
    expect((await loadRoster('')).map((unit) => unit.id)).toEqual(genericUnits.map((u) => u.id));
  });
});
