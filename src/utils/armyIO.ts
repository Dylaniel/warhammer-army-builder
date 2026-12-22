import type { Army, ArmyEdition } from '../types/army';
import type { StoredArmy } from '../types/storedArmy';
import { ARMIES_SCHEMA_VERSION } from '../types/storedArmy';
import { EDITIONS, getEdition } from '../editions/registry';
import { ARMY_POINTS_CEILING, MAX_ARMIES } from './armyLimits';
import { generateArmyId } from './armyId';
import { isSubFactionOf, resolveFactionSelection } from './subFactions';
import {
  KNOWN_ARMY_FIELDS,
  newShapeContext,
  readArmyEdition,
  sanitizeStoredArmy,
} from './storedArmyShape';
import type { ShapeContext } from './storedArmyShape';
import { toStoredArmy } from './storedArmyHydration';

/**
 * Task 6.7 — Army Import / Export via JSON; since task 6.19e files are references.
 *
 * Export is the army's own choices only (`toStoredArmy`), under a `format` and `schemaVersion`
 * header. This file does the sync, pure part of import: it reads the text into a stored army
 * (`StoredArmy`) through the shared `sanitizeStoredArmy`. Looking the datasheets up, the
 * 4,000-point check on the real prices and the loss warnings are the async part, `importArmy` in
 * `armyImport.ts`.
 *
 * All parsing and validation of untrusted, user-pasted JSON lives here (and in
 * `storedArmyShape.ts`) so components never touch `unknown` data directly (per AGENTS.md:
 * components render, utils decide). Nothing in this file trusts the shape of parsed JSON.
 * Malformed units and fields are dropped individually (never the whole import) and surfaced as a
 * non-blocking warning.
 */

// A hard cap on the size of pasted import text, applied before `JSON.parse`
// runs. This is defence in depth against a single oversized field (e.g. a
// multi-megabyte `armyName`) blowing past `localStorage`'s quota once saved
// — a refused save is handled in `saveArmiesToStorage` and undone by `runSave`
// (`saveOutcome.ts`). An export is a few KB (about 4 KB for 15 units), so 2MB
// is far more than it needs.
export const MAX_IMPORT_JSON_LENGTH = 2_000_000;

// --- Primitive guards -------------------------------------------------

const isPlainObject = (value: unknown): value is Record<string, unknown> =>
  typeof value === 'object' && value !== null && !Array.isArray(value);

/**
 * Keys never reported or copied from untrusted JSON: `JSON.parse` can yield an own "__proto__"
 * key, and assigning it on a `{}` literal sets the prototype instead of adding a key.
 */
const UNSAFE_KEYS = ['__proto__', 'constructor', 'prototype'];
const isSafeKey = (key: string): boolean => !UNSAFE_KEYS.includes(key);

const isString = (value: unknown): value is string => typeof value === 'string';

const isFiniteNumber = (value: unknown): value is number =>
  typeof value === 'number' && Number.isFinite(value);

/** The `format` value of a single-army reference export (task 6.19e). */
export const ARMY_FILE_FORMAT = 'openforge-army';

/** The `format` value of an all-armies reference export (task 9.02). */
export const ARMIES_FILE_FORMAT = 'openforge-armies';

/** Why a file with no `format` is refused. */
const NO_FORMAT_ERROR =
  "This isn't an OpenForge army file, or it was exported by an older version of the app. Export the army again and import that file.";

export interface ParsedArmySuccess {
  ok: true;
  /** The army as a stored (reference) army, with a fresh id. Datasheets are not looked up yet. */
  army: StoredArmy;
  /** Set when the army imported successfully but with a non-blocking caveat, e.g. an unrecognized faction. */
  warning?: string;
}

export interface ParsedArmiesSuccess {
  ok: true;
  armies: StoredArmy[];
  warning?: string;
}

export interface ArmyImportFailure {
  ok: false;
  error: string;
}

export type ParsedArmyResult = ParsedArmySuccess | ArmyImportFailure;
export type ParsedArmiesResult = ParsedArmiesSuccess | ArmyImportFailure;

/** Keeps only `KNOWN_ARMY_FIELDS` on a stored army, omitting unknown fields and `format`/`schemaVersion`. */
const toExportableStoredArmy = (army: Army): Record<string, unknown> => {
  const stored: Record<string, unknown> = { ...toStoredArmy(army) };
  const body: Record<string, unknown> = {};
  for (const field of Object.keys(stored)) {
    if (KNOWN_ARMY_FIELDS.includes(field)) body[field] = stored[field];
  }
  return body;
};

/**
 * Serialize an `Army` for export/clipboard copy (task 6.19e): the army's own choices as
 * pretty-printed JSON, `format` and `schemaVersion` first, then the stored army
 * (`toStoredArmy`). It holds no price and no datasheet content: importing looks the datasheets up
 * again, so a file only opens in a build that has them, and its points follow that build's data.
 * A missing-datasheet stub exports its stored record unchanged. Unknown army fields are left out
 * (import ignores them, so exporting them would make export, import and export differ), and so
 * is any army field named `format` or `schemaVersion`, which would clobber the header.
 */
export const serializeArmy = (army: Army): string =>
  JSON.stringify(
    {
      format: ARMY_FILE_FORMAT,
      schemaVersion: ARMIES_SCHEMA_VERSION,
      ...toExportableStoredArmy(army),
    },
    null,
    2
  );

/** Serialize all saved armies into a single pretty-printed `openforge-armies` JSON envelope (task 9.02). */
export const serializeAllArmies = (armies: Army[]): string =>
  JSON.stringify(
    {
      format: ARMIES_FILE_FORMAT,
      schemaVersion: ARMIES_SCHEMA_VERSION,
      armies: armies.map(toExportableStoredArmy),
    },
    null,
    2
  );

/** At most `max` strings joined by a space, then "and N more." when there are more. */
const joinLimited = (messages: readonly string[], max: number): string => {
  const listed = messages.slice(0, max).join(' ');
  const more = messages.length - max;
  return more > 0 ? `${listed} (and ${more} more.)` : listed;
};

/** A string cut to `max` characters for a message (an untrusted field name or value). */
const clip = (text: string, max = 40): string =>
  text.length > max ? `${text.slice(0, max)}…` : text;

const describeUnknownKeys = (keys: readonly string[], known: readonly string[]): string | null => {
  const unknownFields = keys.filter((field) => !known.includes(field));
  if (unknownFields.length === 0) return null;
  return `${unknownFields.length} unknown field${unknownFields.length === 1 ? '' : 's'} in the file (${unknownFields
    .slice(0, 3)
    .map((field) => clip(field, 30))
    .join(
      ', '
    )}${unknownFields.length > 3 ? ', ...' : ''}) ${unknownFields.length === 1 ? 'was' : 'were'} ignored.`;
};

/**
 * Reads a reference army record into a stored army through the shared `sanitizeStoredArmy`. Only
 * the known army fields are passed on, so an unknown field can never reach the army; it is
 * counted in a warning. `id` is never passed (import mints one).
 */
const readReferenceArmy = (
  parsed: Record<string, unknown>,
  edition: ArmyEdition,
  resolved: { faction: string; subFaction: string | undefined },
  points: number,
  warnings: string[],
  ignoreEnvelopeKeys: boolean
): StoredArmy | null => {
  const entry: Record<string, unknown> = {};
  for (const field of KNOWN_ARMY_FIELDS) {
    if (field !== 'id' && Object.prototype.hasOwnProperty.call(parsed, field)) {
      entry[field] = parsed[field];
    }
  }
  entry.edition = edition;
  entry.faction = resolved.faction;
  entry.points = points;
  if (resolved.subFaction === undefined) delete entry.subFaction;
  else entry.subFaction = resolved.subFaction;

  const ctx: ShapeContext = newShapeContext();
  const army: StoredArmy | null = sanitizeStoredArmy(entry, 0, ctx);
  if (army === null) return null;

  if (ctx.warnings.length > 0) {
    warnings.push(
      `Some of the file was invalid and was dropped. ${joinLimited(
        ctx.warnings.map((message) => clip(message, 160)),
        3
      )}`
    );
  }
  const knownKeys = ignoreEnvelopeKeys
    ? [...KNOWN_ARMY_FIELDS, 'format', 'schemaVersion']
    : KNOWN_ARMY_FIELDS;
  const unknownWarning = describeUnknownKeys(Object.keys(parsed), knownKeys);
  if (unknownWarning !== null) warnings.push(unknownWarning);
  return { ...army, id: generateArmyId() };
};

const parseEnvelopeObject = (
  input: string,
  emptyError: string,
  invalidJsonError: string,
  nonObjectError: string
): { ok: true; parsed: Record<string, unknown> } | ArmyImportFailure => {
  if (!input || !input.trim()) {
    return { ok: false, error: emptyError };
  }
  if (input.length > MAX_IMPORT_JSON_LENGTH) {
    return {
      ok: false,
      error: `That JSON is too large to import (${input.length.toLocaleString()} characters, limit ${MAX_IMPORT_JSON_LENGTH.toLocaleString()}). Exported armies are typically a few KB — check the pasted text.`,
    };
  }
  let parsed: unknown;
  try {
    parsed = JSON.parse(input);
  } catch {
    return { ok: false, error: invalidJsonError };
  }
  if (!isPlainObject(parsed)) {
    return { ok: false, error: nonObjectError };
  }
  return { ok: true, parsed };
};

const validateSchemaVersion = (
  version: unknown,
  noun: 'army' | 'armies'
): ArmyImportFailure | null => {
  if (typeof version !== 'number' || !Number.isInteger(version) || version < 1) {
    return {
      ok: false,
      error: '"schemaVersion" must be a positive whole number. This file may be damaged.',
    };
  }
  if (version > ARMIES_SCHEMA_VERSION) {
    const fileNoun = noun === 'army' ? 'army file' : 'armies file';
    return {
      ok: false,
      error: `This ${fileNoun} was made by a newer version of OpenForge (file version ${version}; this version reads up to ${ARMIES_SCHEMA_VERSION}). Update OpenForge, or export the ${noun} again from the version that made it.`,
    };
  }
  return null;
};

/** An untrusted `edition` value as a message names it. Never stringifies an object or a list. */
const describeEditionValue = (value: unknown): string => {
  if (typeof value === 'string') return `"${clip(value)}"`;
  if (Array.isArray(value)) return 'a list';
  if (typeof value === 'object' && value !== null) return 'an object';
  return String(value);
};

/**
 * A file's `edition`: missing is read as `readArmyEdition` says; a value that is not an edition, or
 * an edition the user can't choose yet (`selectable`), refuses the army.
 */
const validateEdition = (
  value: unknown
): { ok: true; edition: ArmyEdition } | ArmyImportFailure => {
  const edition: ArmyEdition | null = readArmyEdition(value);
  if (edition === null) {
    const known: string = EDITIONS.map(({ id }) => `"${id}"`).join(' and ');
    return {
      ok: false,
      error: `"edition" is ${describeEditionValue(value)}, which isn't an edition OpenForge knows. The editions it knows are ${known}.`,
    };
  }
  const { selectable, shortLabel } = getEdition(edition);
  if (!selectable) {
    return {
      ok: false,
      error: `This army is for ${shortLabel} Edition, which OpenForge doesn't support yet.`,
    };
  }
  return { ok: true, edition };
};

interface ValidatedArmyHeader {
  edition: ArmyEdition;
  faction: string;
  points: number;
  importedPoints: number;
  resolved: { faction: string; subFaction: string | undefined };
  warnings: string[];
}

const validateArmyHeader = (
  raw: Record<string, unknown>
): { ok: true; header: ValidatedArmyHeader } | ArmyImportFailure => {
  const { armyName, faction, detachment, points } = raw;
  // First: the faction, chapter and known rosters below are all the edition's.
  const editionResult = validateEdition(raw.edition);
  if (!editionResult.ok) return editionResult;
  const { edition } = editionResult;
  if (!isString(armyName)) return { ok: false, error: '"armyName" must be a string.' };
  if (!isString(faction)) return { ok: false, error: '"faction" must be a string.' };
  if (!isString(detachment)) return { ok: false, error: '"detachment" must be a string.' };
  if (!isFiniteNumber(points)) return { ok: false, error: '"points" must be a finite number.' };
  // Task 6.21: the one hard limit. Refused here, before any unit work.
  if (points > ARMY_POINTS_CEILING) {
    return {
      ok: false,
      error: `"points" (${points.toLocaleString('en-US')}) is above the ${ARMY_POINTS_CEILING.toLocaleString('en-US')}-point limit for any army. Lower it to ${ARMY_POINTS_CEILING.toLocaleString('en-US')} or less.`,
    };
  }

  // A chapter given as `faction` becomes Space Marines + sub-faction.
  const resolved = resolveFactionSelection(faction, undefined, edition);
  const rawSubFaction: unknown = raw.subFaction;
  const warnings: string[] = [];
  let subFaction: string | undefined = resolved.subFaction;
  if (
    resolved.subFaction !== undefined &&
    rawSubFaction !== undefined &&
    rawSubFaction !== null &&
    rawSubFaction !== resolved.subFaction
  ) {
    warnings.push(
      `"faction" is the chapter ${resolved.subFaction}, so that chapter was used and the different "subFaction" was dropped.`
    );
  }
  if (subFaction === undefined && rawSubFaction !== undefined && rawSubFaction !== null) {
    if (isString(rawSubFaction) && isSubFactionOf(resolved.faction, rawSubFaction, edition)) {
      subFaction = rawSubFaction;
    } else {
      warnings.push(
        `"subFaction" isn't a known sub-faction of ${resolved.faction}, so it was dropped. The army was imported without one.`
      );
    }
  }

  // A negative limit imports as 0, as storage load does (`sanitizeStoredArmy`).
  const importedPoints: number = points < 0 ? 0 : points;
  return {
    ok: true,
    header: {
      edition,
      faction,
      points,
      importedPoints,
      resolved: { faction: resolved.faction, subFaction },
      warnings,
    },
  };
};

const appendFactionAndPointsWarnings = (
  faction: string,
  resolvedFaction: string,
  points: number,
  edition: ArmyEdition,
  warnings: string[]
): void => {
  if (!getEdition(edition).factions.includes(resolvedFaction)) {
    warnings.push(
      `"${clip(faction, 80)}" isn't a recognized faction. The army was imported anyway, but the unit picker and other faction-aware features may not work correctly for it.`
    );
  }

  // Mirrors the validation NewArmyModal's manual "Create Army" form applies
  // to `points` (positive integers only) — import must not be a way to
  // bypass it, but per the warns-never-blocks rule for this module it's a
  // warning rather than a rejection. The upper bound isn't in the manual
  // form's explicit check, but nothing typed through its number input can
  // ever reach a value like `1e308`, so it's just as much "a value the
  // manual path would refuse" in practice.
  if (points < 0) {
    warnings.push(
      `"points" (${points}) is negative, so the army was imported with 0 points. The manual army form would normally require a positive whole number.`
    );
  } else if (!Number.isInteger(points) || points < 1 || points > Number.MAX_SAFE_INTEGER) {
    warnings.push(
      `"points" (${points}) isn't a sane positive whole number, which the manual army form would normally require. The army was imported with this value anyway.`
    );
  }
};

const parseReferenceArmyRecord = (
  raw: Record<string, unknown>,
  ignoreEnvelopeKeys: boolean
): { ok: true; army: StoredArmy; warnings: string[] } | ArmyImportFailure => {
  const headerResult = validateArmyHeader(raw);
  if (!headerResult.ok) return headerResult;
  const { edition, faction, importedPoints, points, resolved, warnings } = headerResult.header;
  const army = readReferenceArmy(
    raw,
    edition,
    resolved,
    importedPoints,
    warnings,
    ignoreEnvelopeKeys
  );
  if (army === null) return { ok: false, error: 'That file does not describe an army.' };
  appendFactionAndPointsWarnings(faction, resolved.faction, points, edition, warnings);
  return { ok: true, army, warnings };
};

const formatArmyPrefix = (index: number, raw: unknown): string =>
  isPlainObject(raw) && isString(raw.armyName) && raw.armyName.trim() !== ''
    ? `Army #${index + 1} ("${clip(raw.armyName, 40)}")`
    : `Army #${index + 1}`;

/**
 * Parse and validate a pasted or loaded JSON string as a stored (reference) army. Sync, pure and
 * never throws: every failure mode (malformed JSON, wrong top-level type, wrong field types,
 * a newer or unknown file format) returns `{ ok: false, error }` instead, so callers can render
 * an inline error rather than crashing the React tree. The datasheets are not looked up here:
 * `importArmy` (`armyImport.ts`) hydrates the result and applies the 4,000-point check on the
 * real prices.
 *
 * Only `format: 'openforge-army'` is read. Its `schemaVersion` must be a positive whole number;
 * above `ARMIES_SCHEMA_VERSION` it is refused as made by a newer version. The army is read by
 * `sanitizeStoredArmy`, the sanitizer storage uses. A file with no `format`, or any other one, is
 * refused rather than guessed at.
 *
 * The army's `edition` is read first (`validateEdition`): a file without one is 10th; an unknown
 * value, or an edition the user can't choose yet, is refused. Faction and chapter are judged by it.
 *
 * Per Task 6.7: an unrecognized `faction` (not one of the edition's) warns but never blocks the
 * import. The same applies to malformed units and to a `points` value the manual creation form
 * would refuse: those are dropped/kept-with-a-warning rather than failing the import. The army's
 * own `id` in the file is ignored and a new one is made.
 *
 * The one thing it refuses besides malformed structure (task 6.21): a `points` limit above
 * `ARMY_POINTS_CEILING`. The total of the units is checked by `importArmy`, after repricing.
 */
export const parseAndValidateArmyJson = (input: string): ParsedArmyResult => {
  const envelope = parseEnvelopeObject(
    input,
    'Paste an exported army JSON string before importing.',
    'That text is not valid JSON. Paste or choose an army file exported from OpenForge.',
    'Expected a JSON object describing an army, not an array or a primitive value.'
  );
  if (!envelope.ok) return envelope;
  const parsed = envelope.parsed;

  if (parsed.format === undefined) return { ok: false, error: NO_FORMAT_ERROR };
  if (parsed.format === ARMIES_FILE_FORMAT) {
    return {
      ok: false,
      error: `This file's "format" is "${ARMIES_FILE_FORMAT}", so it isn't "${ARMY_FILE_FORMAT}" — it is an all-armies export. Use Profile -> Import All Armies instead.`,
    };
  }
  if (parsed.format !== ARMY_FILE_FORMAT) {
    return {
      ok: false,
      error: `This file's "format" isn't "${ARMY_FILE_FORMAT}", so it isn't an army exported from OpenForge.`,
    };
  }
  const versionError = validateSchemaVersion(parsed.schemaVersion, 'army');
  if (versionError !== null) return versionError;

  const result = parseReferenceArmyRecord(parsed, true);
  if (!result.ok) return result;
  return {
    ok: true,
    army: result.army,
    warning: result.warnings.length > 0 ? result.warnings.join(' ') : undefined,
  };
};

/**
 * Parse and validate an all-armies JSON string (`format: 'openforge-armies'`). Sync, pure and
 * never throws. Validates the outer envelope, schema version, army count (`1..MAX_ARMIES`), and
 * each entry through the shared reference-army validation. Any army-level failure refuses the
 * whole import with an error prefixed by `Army #N ("<clipped name>")`.
 */
export const parseAndValidateArmiesJson = (input: string): ParsedArmiesResult => {
  const envelope = parseEnvelopeObject(
    input,
    'Paste an exported all-armies JSON string before importing.',
    'That text is not valid JSON. Paste or choose an all-armies file exported from OpenForge.',
    'Expected a JSON object describing an all-armies export, not an array or a primitive value.'
  );
  if (!envelope.ok) return envelope;
  const parsed = envelope.parsed;

  if (parsed.format === ARMY_FILE_FORMAT) {
    return {
      ok: false,
      error: `This is a single-army export ("${ARMY_FILE_FORMAT}"), not an all-armies export ("${ARMIES_FILE_FORMAT}"). Use Import Army from JSON under Create Army instead.`,
    };
  }
  if (parsed.format !== ARMIES_FILE_FORMAT) {
    return {
      ok: false,
      error: `This file's "format" isn't "${ARMIES_FILE_FORMAT}", so it isn't an all-armies file exported from OpenForge.`,
    };
  }

  const versionError = validateSchemaVersion(parsed.schemaVersion, 'armies');
  if (versionError !== null) return versionError;

  if (!Array.isArray(parsed.armies)) {
    return { ok: false, error: '"armies" must be an array of armies.' };
  }
  if (parsed.armies.length === 0) {
    return { ok: false, error: 'This file contains no armies to import.' };
  }
  if (parsed.armies.length > MAX_ARMIES) {
    return {
      ok: false,
      error: `This file contains ${parsed.armies.length} armies, above the ${MAX_ARMIES}-army limit. Remove some armies from the file and try again.`,
    };
  }

  const warnings: string[] = [];
  const envelopeWarning = describeUnknownKeys(Object.keys(parsed).filter(isSafeKey), [
    'format',
    'schemaVersion',
    'armies',
  ]);
  if (envelopeWarning !== null) warnings.push(envelopeWarning);

  const armies: StoredArmy[] = [];
  for (let i = 0; i < parsed.armies.length; i += 1) {
    const raw: unknown = parsed.armies[i];
    const prefix = formatArmyPrefix(i, raw);
    if (!isPlainObject(raw)) {
      return { ok: false, error: `${prefix}: Expected a JSON object describing an army.` };
    }
    const result = parseReferenceArmyRecord(raw, false);
    if (!result.ok) {
      return { ok: false, error: `${prefix}: ${result.error}` };
    }
    armies.push(result.army);
    if (result.warnings.length > 0) {
      warnings.push(`${prefix}: ${result.warnings.join(' ')}`);
    }
  }

  return {
    ok: true,
    armies,
    warning: warnings.length > 0 ? warnings.join(' ') : undefined,
  };
};
