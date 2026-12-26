import type { ArmyEdition, Unit } from '../types/army';
import { getEdition } from '../editions/registry';
import type { FileImporter } from '../editions/types';
import { getFactionDataSlug } from './unitUtils';
import { getParentFaction } from './subFactions';
import { composeChapterRoster, getChapterOverlay } from './chapterRoster';

export type { FileImporter };

/** Loads one faction file of an edition by file slug. */
export type RosterImporter = (slug: string, edition: ArmyEdition) => Promise<unknown>;

/** Which roster: a name means a different roster in each edition. */
export interface RosterRef {
  edition: ArmyEdition;
  roster: string;
}

/**
 * One key per edition and roster (or file slug). JSON, so no name, however odd, can give the key
 * of another pair.
 */
export const rosterKey = (edition: ArmyEdition, name: string): string =>
  JSON.stringify([edition, name]);

/** A roster's name for a message; a 10th edition roster is just its name. */
export const formatRosterName = ({ edition, roster }: RosterRef): string =>
  `${roster}${getEdition(edition).rosterNameSuffix}`;

export interface RosterLoader {
  /**
   * The roster's units followed by the generic units, all from the given edition. A chapter's
   * roster is composed from its base faction. An empty name gives the generic units only. Rejects
   * when a faction file can't be loaded (a failed load is not an empty roster); a rejected load is
   * not cached. Each call returns a new array; the unit objects are shared with the cache and
   * must not be mutated.
   */
  loadRoster: (roster: string, edition: ArmyEdition) => Promise<Unit[]>;
}

/** Faction JSON is generated to match `Unit`; the imported literal types are too wide to check structurally. */
const toUnits = (data: unknown): Unit[] => data as Unit[];

/** A dynamic `import()` gives `{ default: json }`; a plain parsed file is the json itself. */
const unwrapModule = (data: unknown): unknown => {
  if (typeof data !== 'object' || data === null) return data;
  const inner: unknown = Reflect.get(data, 'default');
  return inner || data;
};

/** The real faction files: each edition's own importer. */
const importEditionFile: RosterImporter = (slug: string, edition: ArmyEdition): Promise<unknown> =>
  getEdition(edition).importFactionFile(slug);

/**
 * Builds a roster loader over an importer. Overlays and generic units are the edition's own. Two
 * caches, both keyed by edition (`rosterKey`) and both evicting a rejected promise so a later call
 * retries: roster name -> units, and file slug -> file, so the chapters of an edition share one
 * `space-marines.json` load.
 */
export const createRosterLoader = (
  importFile: RosterImporter = importEditionFile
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

  const loadFile = (slug: string, edition: ArmyEdition): Promise<Unit[]> => {
    const key: string = rosterKey(edition, slug);
    const cached: Promise<unknown> | undefined = fileCache.get(key);
    const file: Promise<unknown> = cached ?? remember(fileCache, key, importFile(slug, edition));
    return file.then((data: unknown) => toUnits(unwrapModule(data)));
  };

  const loadFactionUnits = async (roster: string, edition: ArmyEdition): Promise<Unit[]> => {
    const slug: string = getFactionDataSlug(roster);
    const overlay = getChapterOverlay(roster, edition);
    if (overlay === undefined) return loadFile(slug, edition);
    // Chapter: base roster minus units hidden for it, plus the chapter's own units
    const [baseUnits, chapterUnits] = await Promise.all([
      loadFile(getFactionDataSlug(overlay.baseFaction), edition),
      loadFile(slug, edition),
    ]);
    return composeChapterRoster(baseUnits, chapterUnits, overlay.excludedBaseUnitIds, roster);
  };

  const loadRoster = (roster: string, edition: ArmyEdition): Promise<Unit[]> => {
    const key: string = rosterKey(edition, roster);
    const cached: Promise<Unit[]> | undefined = rosterCache.get(key);
    const units: Promise<Unit[]> =
      cached ??
      remember(
        rosterCache,
        key,
        (roster ? loadFactionUnits(roster, edition) : Promise.resolve<Unit[]>([])).then(
          (factionUnits: Unit[]) => [...factionUnits, ...getEdition(edition).genericUnits]
        )
      );
    return units.then((all: Unit[]) => [...all]);
  };

  return { loadRoster };
};

const defaultLoader: RosterLoader = createRosterLoader();

/**
 * True for a roster name the edition has: one of its factions or chapters (sub-factions), matched
 * exactly. A stored unit's `roster` is untrusted text, and the
 * roster name decides which faction file is imported (`getFactionDataSlug`), so only these names
 * may reach the loader (task 6.19e).
 */
export const isKnownRoster = (name: unknown, edition: ArmyEdition): name is string =>
  typeof name === 'string' &&
  (getEdition(edition).factions.includes(name) || getParentFaction(name, edition) !== undefined);

/**
 * Loads a roster with the real faction files, cached for the life of the page. Rejects for a
 * name the edition does not have (including `''`), before anything is imported, matching
 * `isKnownRoster`.
 */
export const loadRoster = (roster: string, edition: ArmyEdition): Promise<Unit[]> =>
  isKnownRoster(roster, edition)
    ? defaultLoader.loadRoster(roster, edition)
    : Promise.reject(new Error('Unknown roster.'));

/**
 * The unit picker's roster. An empty roster returns the edition's generic units directly without
 * calling `load`; if loading a faction roster fails, falls back to the edition's generic units so
 * the picker still works; never another edition's.
 */
export const loadPickerUnits = async (
  roster: string,
  edition: ArmyEdition,
  load: RosterLoader['loadRoster'] = loadRoster
): Promise<Unit[]> => {
  if (roster === '') return [...getEdition(edition).genericUnits];
  try {
    return await load(roster, edition);
  } catch (error) {
    console.warn(
      `Could not load specific data for faction: ${formatRosterName({ edition, roster })}`,
      error
    );
    return [...getEdition(edition).genericUnits];
  }
};
