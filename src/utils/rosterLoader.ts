import type { Unit } from '../types/army';
import genericUnitsJson from '../data/units.json';
import { SUPPORTED_FACTIONS, getFactionDataSlug } from './unitUtils';
import { getParentFaction } from './subFactions';
import { composeChapterRoster, getChapterOverlay } from './chapterRoster';

/** Loads one faction file (a module or its parsed JSON) by file slug, e.g. `t-au-empire`. */
export type FileImporter = (slug: string) => Promise<unknown>;

export interface RosterLoader {
  /**
   * The roster's units followed by the generic units. A chapter's roster is composed from its
   * base faction. An empty name gives the generic units only. Rejects when a faction file
   * can't be loaded (a failed load is not an empty roster); a rejected load is not cached.
   * Each call returns a new array; the unit objects are shared with the cache and must not
   * be mutated.
   */
  loadRoster: (roster: string) => Promise<Unit[]>;
}

/** Faction JSON is generated to match `Unit`; the imported literal types are too wide to check structurally. */
const toUnits = (data: unknown): Unit[] => data as Unit[];

/** A dynamic `import()` gives `{ default: json }`; a plain parsed file is the json itself. */
const unwrapModule = (data: unknown): unknown => {
  if (typeof data !== 'object' || data === null) return data;
  const inner: unknown = Reflect.get(data, 'default');
  return inner || data;
};

/**
 * The real importer. `space-marines` is imported by a static path: dynamic import broke Next.js
 * client bundling for it (moved unchanged from `useFactionUnits`). Every other file, including a
 * chapter's base roster, uses the template path, which Next bundles as a context of the folder.
 */
const importFactionFile: FileImporter = (slug: string): Promise<unknown> =>
  slug === 'space-marines'
    ? import('@openforge-data/factions-v3/space-marines.json')
    : import(`@openforge-data/factions-v3/${slug}.json`);

/**
 * Builds a roster loader over an importer. Two caches, both evicting a rejected promise so a
 * later call retries: roster name -> units, and file slug -> file, so the chapters share one
 * `space-marines.json` load.
 */
export const createRosterLoader = (
  importFile: FileImporter,
  genericUnits: Unit[] = toUnits(genericUnitsJson)
): RosterLoader => {
  const rosterCache = new Map<string, Promise<Unit[]>>();
  const fileCache = new Map<string, Promise<unknown>>();

  /** Stores a promise in a cache and removes it again if it rejects. */
  const remember = <T>(
    cache: Map<string, Promise<T>>,
    key: string,
    promise: Promise<T>
  ): Promise<T> => {
    cache.set(key, promise);
    promise.catch(() => {
      if (cache.get(key) === promise) cache.delete(key);
    });
    return promise;
  };

  const loadFile = (slug: string): Promise<Unit[]> => {
    const cached: Promise<unknown> | undefined = fileCache.get(slug);
    const file: Promise<unknown> = cached ?? remember(fileCache, slug, importFile(slug));
    return file.then((data: unknown) => toUnits(unwrapModule(data)));
  };

  const loadFactionUnits = async (roster: string): Promise<Unit[]> => {
    const slug: string = getFactionDataSlug(roster);
    const overlay = getChapterOverlay(roster);
    if (overlay === undefined) return loadFile(slug);
    // Chapter: base roster minus units hidden for it, plus the chapter's own units
    const [baseUnits, chapterUnits] = await Promise.all([
      loadFile(getFactionDataSlug(overlay.baseFaction)),
      loadFile(slug),
    ]);
    return composeChapterRoster(baseUnits, chapterUnits, overlay.excludedBaseUnitIds, roster);
  };

  const loadRoster = (roster: string): Promise<Unit[]> => {
    const cached: Promise<Unit[]> | undefined = rosterCache.get(roster);
    const units: Promise<Unit[]> =
      cached ??
      remember(
        rosterCache,
        roster,
        (roster ? loadFactionUnits(roster) : Promise.resolve<Unit[]>([])).then(
          (factionUnits: Unit[]) => [...factionUnits, ...genericUnits]
        )
      );
    return units.then((all: Unit[]) => [...all]);
  };

  return { loadRoster };
};

const defaultLoader: RosterLoader = createRosterLoader(importFactionFile);

/**
 * True for a roster name the app knows: a supported faction or a chapter (sub-faction), matched
 * exactly. A stored unit's `roster` and a legacy file's `faction` are untrusted text, and the
 * roster name decides which faction file is imported (`getFactionDataSlug`), so only these names
 * may reach the loader (task 6.19e).
 */
export const isKnownRoster = (name: unknown): name is string =>
  typeof name === 'string' &&
  (SUPPORTED_FACTIONS.includes(name) || getParentFaction(name) !== undefined);

/**
 * Loads a roster with the real faction files, cached for the life of the page. Rejects for a
 * name that is not a known roster, before anything is imported; the empty name still gives the
 * generic units alone.
 */
export const loadRoster = (roster: string): Promise<Unit[]> =>
  roster === '' || isKnownRoster(roster)
    ? defaultLoader.loadRoster(roster)
    : Promise.reject(new Error('Unknown roster.'));
