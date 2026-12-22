import type { Army, ArmyEdition, Unit } from '../types/army';
import type { StoredArmy } from '../types/storedArmy';
import { ARMY_POINTS_CEILING, getArmyTotalPoints } from './armyLimits';
import { parseAndValidateArmiesJson, parseAndValidateArmyJson } from './armyIO';
import { CATEGORIES } from './armyDefinitions';
import type { UnitCategory } from './armyDefinitions';
import { formatRosterName, isKnownRoster, loadRoster } from './rosterLoader';
import type { RosterRef } from './rosterLoader';
import {
  compareArmyChoices,
  hydrateArmies,
  hydrateArmy,
  hydrateArmyWithRosters,
} from './storedArmyHydration';
import type { ChoiceLoss, RosterLoad } from './storedArmyHydration';

/**
 * Task 6.19e / 9.02: the async half of army import. `parseAndValidateArmyJson` /
 * `parseAndValidateArmiesJson` (`armyIO.ts`) read text into stored armies, sync and pure; this
 * looks the datasheets up in current data (`hydrateArmy` / `hydrateArmies`, the functions storage
 * uses), applies the 4,000-point check on the real prices, and turns everything that did not carry
 * over into warnings. Nothing the file holds is lost silently: a missing datasheet, an unknown
 * faction, a roster that failed to load, an option that is gone and a model count that current data
 * changed are all named.
 */

/** What `importArmy` returns: a hydrated army with a fresh id, or the reason it was refused. */
export type ArmyImportResult =
  | {
      ok: true;
      army: Army;
      /** A non-blocking caveat: everything in the file that did not carry over. */
      warning?: string;
    }
  | { ok: false; error: string };

/** What `importAllArmies` returns: hydrated armies with fresh ids, or the reason all were refused. */
export type ArmiesImportResult =
  | {
      ok: true;
      armies: Army[];
      /** A non-blocking caveat: everything in the file that did not carry over. */
      warning?: string;
    }
  | { ok: false; error: string };

const IMPORT_FAILED_MESSAGE =
  'Something went wrong importing this army. Please check the JSON and try again.';
const IMPORT_ALL_FAILED_MESSAGE =
  'Something went wrong importing these armies. Please check the JSON and try again.';

/** How many unit names a sentence lists before it says "and N more". */
const MAX_LISTED_UNITS = 3;

/** How many lost choices a warning lists before it says "and N more". */
const MAX_LISTED_LOSSES = 3;

/** `Boyz in "Waaagh": its datasheet was not found`. */
const describeLoss = (loss: ChoiceLoss): string =>
  `${loss.unitName} in "${loss.armyName}": ${loss.reason}`;

/** An untrusted name cut to a readable length for a message. */
const clip = (text: string, max = 40): string =>
  text.length > max ? `${text.slice(0, max)}…` : text;

const formatImportedArmyLabel = (index: number, armyName: string): string =>
  armyName.trim() !== '' ? `Army #${index + 1} ("${clip(armyName)}")` : `Army #${index + 1}`;

/** `"A", "B" and "C"`, or `"A", "B", "C" and 2 more`; empty for none. */
const listNames = (names: readonly string[], max: number = MAX_LISTED_UNITS): string => {
  const quoted: string[] = names.slice(0, max).map((name: string) => `"${clip(name)}"`);
  const more: number = names.length - quoted.length;
  if (more > 0) return `${quoted.join(', ')} and ${more} more`;
  return quoted.length <= 1
    ? (quoted[0] ?? '')
    : `${quoted.slice(0, -1).join(', ')} and ${quoted[quoted.length - 1]}`;
};

/** `Orks`, `Orks and Necrons`, `Orks, Necrons and Tyranids`. */
const listRosters = (rosters: readonly string[]): string =>
  rosters.length <= 1
    ? (rosters[0] ?? '')
    : `${rosters.slice(0, -1).join(', ')} and ${rosters[rosters.length - 1]}`;

const plural = (count: number, one: string, many: string): string => (count === 1 ? one : many);

/** What a stub is called in the warning: "an unavailable placeholder that counts 0 points" or the plural. */
const placeholderPhrase = (count: number): string =>
  plural(
    count,
    'an unavailable placeholder that counts 0 points',
    'unavailable placeholders that count 0 points'
  );

/** The loss kinds `describeUnavailable` already names, so the choice sentence skips them. */
const UNAVAILABLE_KINDS: readonly ChoiceLoss['kind'][] = [
  'datasheet-missing',
  'roster-unavailable',
];

/** The placeholder units (`missingDatasheet`) of a hydrated army, with the roster each one named. */
const stubsOf = (army: Army): Unit[] =>
  CATEGORIES.flatMap((category: UnitCategory) =>
    army[category].filter((unit: Unit) => unit.missingDatasheet === true)
  );

/**
 * Sentences for the units that became placeholders, each saying they count 0 points. Two
 * causes, kept apart because the fix differs: the faction name is unknown (the file may be
 * damaged), or the faction loaded but has no such datasheet (the data changed since the army was
 * made). A known faction whose data failed to load never gets here: `importArmy` refuses first.
 */
const describeUnavailable = (stubs: readonly Unit[], edition: ArmyEdition): string[] => {
  const unknown: Unit[] = stubs.filter((unit: Unit) => !isKnownRoster(unit.roster, edition));
  const missing: Unit[] = stubs.filter((unit: Unit) => isKnownRoster(unit.roster, edition));
  const sentences: string[] = [];
  if (unknown.length > 0) {
    const rosters: string[] = Array.from(new Set(unknown.map((unit: Unit) => unit.roster ?? '')));
    sentences.push(
      `${unknown.length} ${plural(unknown.length, 'unit names', 'units name')} a faction OpenForge doesn't know (${listNames(rosters)}), so ${plural(unknown.length, 'it was', 'they were')} kept as ${placeholderPhrase(unknown.length)}: ${listNames(unknown.map((unit: Unit) => unit.name))}.`
    );
  }
  if (missing.length > 0) {
    sentences.push(
      `${missing.length} ${plural(missing.length, 'unit has', 'units have')} no datasheet in the current data, so ${plural(missing.length, 'it was', 'they were')} kept as ${placeholderPhrase(missing.length)}: ${listNames(missing.map((unit: Unit) => unit.name))}.`
    );
  }
  return sentences;
};

/** The choices current data changed or dropped, as one sentence. */
const describeChoiceLosses = (losses: readonly ChoiceLoss[]): string | null => {
  const lost: ChoiceLoss[] = losses.filter(
    (loss: ChoiceLoss) => !UNAVAILABLE_KINDS.includes(loss.kind)
  );
  if (lost.length === 0) return null;
  const listed: string = lost.slice(0, MAX_LISTED_LOSSES).map(describeLoss).join('; ');
  const more: number = lost.length - MAX_LISTED_LOSSES;
  return `${lost.length} ${plural(lost.length, 'choice', 'choices')} in the file did not carry over to the current data: ${listed}${more > 0 ? `; and ${more} more` : ''}.`;
};

/** Wraps `load` so only known roster names reach it (untrusted names become stubs). */
const makeGuardedLoad = (load: RosterLoad): RosterLoad => {
  // `async` so a loader that throws before returning a promise is a rejection too.
  return async (roster: string, edition: ArmyEdition): Promise<Unit[]> => {
    if (!isKnownRoster(roster, edition)) throw new Error('Unknown roster.');
    return load(roster, edition);
  };
};

const failedRosterResult = (
  failedRosters: readonly RosterRef[],
  scopePhrase: string
): { ok: false; error: string } | null => {
  const failedKnown: RosterRef[] = failedRosters.filter(({ roster, edition }: RosterRef) =>
    isKnownRoster(roster, edition)
  );
  if (failedKnown.length === 0) return null;
  return {
    ok: false,
    error: `The ${listRosters(failedKnown.map(formatRosterName))} faction data could not be loaded, so ${scopePhrase} points can't be checked. Nothing was imported; please try again.`,
  };
};

const collectArmyWarnings = (
  stored: StoredArmy,
  army: Army,
  failedRosters: readonly RosterRef[]
): string[] => {
  // The file's stored choices: placeholders built from the stored army carry them exactly.
  const chosen: Army = hydrateArmyWithRosters(stored, new Map()).army;
  const losses: ChoiceLoss[] = compareArmyChoices(chosen, army, failedRosters);

  const warnings: string[] = [...describeUnavailable(stubsOf(army), army.edition)];
  const choices: string | null = describeChoiceLosses(losses);
  if (choices !== null) warnings.push(choices);
  return warnings;
};

/**
 * Imports army text: the sync parse, then hydration from current data, the 4,000-point check and
 * the warnings. Never throws and never rejects: every failure is `{ ok: false, error }`.
 *
 * - **Hydration** is `hydrateArmy`, the function storage uses, so prices and counts come from
 *   current data. A file holds no prices.
 * - **Ceiling.** The total of the hydrated army above `ARMY_POINTS_CEILING` refuses the import
 *   (task 6.21). Placeholders count 0, so this is the real total of what loaded.
 * - **Losses are warnings, not errors**: units whose datasheet is missing become placeholders
 *   that count 0 points, and the warning names them. The hydrated army is compared with the
 *   choices the file stored (`compareArmyChoices`).
 * - **Untrusted roster names.** A unit's `roster` decides which faction
 *   file is loaded, so only a known roster (`isKnownRoster`) ever reaches `load`. Anything else
 *   becomes a placeholder and the warning says the faction is unknown (it can never load, so it
 *   can't grow later).
 * - **A known roster whose loader fails** (a transient network or chunk error) refuses the import:
 *   its units would be 0-point placeholders and the ceiling could not see their real price, yet
 *   they load at their true total after a reload. Import is a user action and the file stays
 *   with the user, so nothing is lost. Storage load differs: it keeps placeholders (6.19d).
 * - **A fresh army id** every time: the id the parse minted is kept, the file's is ignored.
 *
 * `load` is the roster loader (default `loadRoster`); tests pass `createRosterLoader(...)`.
 */
export const importArmy = async (
  text: string,
  load: RosterLoad = loadRoster
): Promise<ArmyImportResult> => {
  try {
    const parsed = parseAndValidateArmyJson(text);
    if (!parsed.ok) return parsed;

    const hydrated = await hydrateArmy(parsed.army, makeGuardedLoad(load));
    const army: Army = hydrated.army;

    const failed = failedRosterResult(hydrated.failedRosters, "this army's");
    if (failed !== null) return failed;

    const total: number = getArmyTotalPoints(army);
    if (total > ARMY_POINTS_CEILING) {
      return {
        ok: false,
        error: `The units in this army total ${total.toLocaleString('en-US')} points, above the ${ARMY_POINTS_CEILING.toLocaleString('en-US')}-point limit for any army. Remove some units from the file and try again.`,
      };
    }

    const warnings: string[] = [];
    if (parsed.warning !== undefined) warnings.push(parsed.warning);
    warnings.push(...collectArmyWarnings(parsed.army, army, hydrated.failedRosters));

    return warnings.length > 0
      ? { ok: true, army, warning: warnings.join(' ') }
      : { ok: true, army };
  } catch {
    return { ok: false, error: IMPORT_FAILED_MESSAGE };
  }
};

/**
 * Imports an all-armies JSON export (`format: 'openforge-armies'`): parses all entries, hydrates
 * them in one batch via `hydrateArmies`, enforces `ARMY_POINTS_CEILING` on every hydrated army,
 * and collects per-army warnings. Refuses the entire batch if any known roster fails to load or
 * any army exceeds the ceiling. Never throws or rejects.
 */
export const importAllArmies = async (
  text: string,
  load: RosterLoad = loadRoster
): Promise<ArmiesImportResult> => {
  try {
    const parsed = parseAndValidateArmiesJson(text);
    if (!parsed.ok) return parsed;

    const hydrated = await hydrateArmies(parsed.armies, makeGuardedLoad(load));

    const failed = failedRosterResult(hydrated.failedRosters, "these armies'");
    if (failed !== null) return failed;

    for (let i = 0; i < hydrated.armies.length; i += 1) {
      const army: Army = hydrated.armies[i];
      const total: number = getArmyTotalPoints(army);
      if (total > ARMY_POINTS_CEILING) {
        return {
          ok: false,
          error: `${formatImportedArmyLabel(i, army.armyName)} totals ${total.toLocaleString('en-US')} points, above the ${ARMY_POINTS_CEILING.toLocaleString('en-US')}-point limit for any army. Remove some units from the file and try again.`,
        };
      }
    }

    const warnings: string[] = [];
    if (parsed.warning !== undefined) warnings.push(parsed.warning);
    for (let i = 0; i < hydrated.armies.length; i += 1) {
      const army: Army = hydrated.armies[i];
      const armyWarnings: string[] = collectArmyWarnings(
        parsed.armies[i],
        army,
        hydrated.failedRosters
      );
      if (armyWarnings.length > 0) {
        warnings.push(`${formatImportedArmyLabel(i, army.armyName)}: ${armyWarnings.join(' ')}`);
      }
    }

    return warnings.length > 0
      ? { ok: true, armies: hydrated.armies, warning: warnings.join(' ') }
      : { ok: true, armies: hydrated.armies };
  } catch {
    return { ok: false, error: IMPORT_ALL_FAILED_MESSAGE };
  }
};
