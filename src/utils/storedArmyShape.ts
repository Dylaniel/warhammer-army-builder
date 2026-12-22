import type { ArmyEdition } from '../types/army';
import type { StoredArmy, StoredUnit } from '../types/storedArmy';
import { ARMIES_SCHEMA_VERSION } from '../types/storedArmy';
import { DEFAULT_LEGACY_EDITION, isArmyEdition } from '../editions/registry';
import { CATEGORIES, isValidPoints } from './armyDefinitions';
import { isStoredChapter } from './subFactions';

/**
 * The one sanitizer for the stored (reference) army format, shared by storage (`armies-v2`)
 * and import (task 6.19 design section 3b). Pure: never throws, no I/O.
 *
 * Rules:
 * - A malformed stored unit is dropped and counted as lossy; a unit category that is not a list
 *   becomes an empty one (lossy).
 * - Army fields are checked (`sanitizeStoredArmy`); unknown army fields survive.
 * - Unknown fields on a stored unit are dropped and counted as lossy (decision, see
 *   `sanitizeStoredUnit`).
 * - Army ids are left as stored when usable and `''` otherwise; callers repair them with
 *   `assignArmyIds` (see `parseStoredEnvelope`).
 */

/** What a sanitizer pass collects: one warning per problem and a count of lossy changes. */
export interface ShapeContext {
  warnings: string[];
  lossy: number;
}

export const newShapeContext = (): ShapeContext => ({ warnings: [], lossy: 0 });

/** Records a lossy change: one warning plus `count` (default 1) to the lossy total. */
const noteLoss = (ctx: ShapeContext, message: string, count = 1): void => {
  ctx.warnings.push(message);
  ctx.lossy += count;
};

const isRecord = (value: unknown): value is Record<string, unknown> =>
  typeof value === 'object' && value !== null && !Array.isArray(value);

const isUsableId = (value: unknown): value is string =>
  typeof value === 'string' && value.trim() !== '';

/**
 * A unit's `quantity` (the count of a unit with no `modelGroups`) is a whole number of at least
 * 1 (task 6.19e, from the 6.19c review). Anything else (0, negative, fractional, non-finite, not a
 * number) is not a count of anything and is dropped, so the unit defaults to 1. The safe-integer
 * bound keeps an absurd `1e300` out as well.
 */
export const isValidQuantity = (value: unknown): value is number =>
  typeof value === 'number' && Number.isSafeInteger(value) && value >= 1;

/**
 * A stored `wargear` read from untrusted text (task 6.9b): per ModelGroup id, per option id, a
 * whole number of at least 1. Kept as it is when well formed. A count that is not (negative,
 * fractional, NaN, not a number, above the safe-integer range), an inner value that is not a
 * record and the key `__proto__` (it can't be stored as a key on a plain object) are dropped and
 * counted in `dropped`. A count of 0 is the same as absent: dropped silently, as are the empty
 * records it leaves. Used by `sanitizeStoredUnit` and `toStoredUnit`, so what is stored and what
 * is read back follow one rule. `wargear` is undefined when nothing is left.
 */
export const sanitizeWargear = (
  value: unknown
): { wargear: Record<string, Record<string, number>> | undefined; dropped: number } => {
  if (!isRecord(value)) return { wargear: undefined, dropped: value === undefined ? 0 : 1 };
  const wargear: Record<string, Record<string, number>> = {};
  let dropped = 0;
  for (const [groupId, counts] of Object.entries(value)) {
    if (groupId === '__proto__' || !isRecord(counts)) {
      dropped += 1;
      continue;
    }
    const kept: Record<string, number> = {};
    for (const [optionId, count] of Object.entries(counts)) {
      if (optionId !== '__proto__' && isValidQuantity(count)) kept[optionId] = count;
      else if (count !== 0) dropped += 1;
    }
    if (Object.keys(kept).length > 0) wargear[groupId] = kept;
  }
  return { wargear: Object.keys(wargear).length > 0 ? wargear : undefined, dropped };
};

/** The fields a stored unit may have; anything else is unknown. */
const STORED_UNIT_FIELDS: readonly string[] = [
  'instanceId',
  'datasheetId',
  'roster',
  'name',
  'composition',
  'selectedOptions',
  'wargear',
  'quantity',
  'isWarlord',
];

/** The army fields the sanitizer checks itself; every other field of an army record survives. */
export const KNOWN_ARMY_FIELDS: readonly string[] = [
  'id',
  'armyName',
  'edition',
  'faction',
  'subFaction',
  'detachment',
  'source',
  'points',
  ...CATEGORIES,
];

/**
 * Sanitizes an optional army `source` field. Blank or whitespace-only strings canonicalize
 * silently to absent (`undefined`); non-string values are flagged `invalid` and dropped.
 */
export const sanitizeArmySource = (
  value: unknown
): { source: string | undefined; invalid: boolean } => {
  if (value === undefined) return { source: undefined, invalid: false };
  if (typeof value === 'string') {
    const trimmed = value.trim();
    return { source: trimmed === '' ? undefined : trimmed, invalid: false };
  }
  return { source: undefined, invalid: true };
};

/**
 * A stored unit read from untrusted text, or null if it has no usable shape (it needs a
 * non-blank string `instanceId` and `datasheetId`, a string `name`, and a `roster` that is a
 * string when present; a missing `roster` means the army's own, task 15.10). The caller counts a
 * null as lossy. A blank `datasheetId` is malformed (task 6.19d): `toStoredUnit` replaces a
 * blank one, so a stub keeping it could not give its stored record back byte for byte.
 *
 * Optional fields are checked and canonicalised: `composition` keeps its finite non-negative
 * counts, `selectedOptions` its strings, `wargear` its whole-number counts (`sanitizeWargear`),
 * `quantity` only when a whole number above 1 (`isValidQuantity`), `isWarlord` only when true. A
 * bad optional field is dropped and counted as lossy; `selectedOptions: []`, `quantity: 1` and
 * `isWarlord: false` are the same as absent and change nothing.
 *
 * Unknown fields (decision, task 6.19c): dropped, and counted as lossy once per unit. Storage
 * rebuilds every unit from the in-memory `Unit` on save (`toStoredUnit`), which has no place
 * for them, so keeping them here would only hide that the next save loses them. A field a newer
 * build adds comes with a higher `schemaVersion`, which blocks saving instead of reaching here.
 * The army record, by contrast, keeps its unknown fields (persistence rule).
 */
export const sanitizeStoredUnit = (value: unknown, ctx: ShapeContext): StoredUnit | null => {
  if (
    !isRecord(value) ||
    !isUsableId(value.instanceId) ||
    !isUsableId(value.datasheetId) ||
    (value.roster !== undefined && typeof value.roster !== 'string') ||
    typeof value.name !== 'string'
  ) {
    return null;
  }
  const label = `Unit "${value.name}"`;
  const unit: StoredUnit = {
    instanceId: value.instanceId,
    datasheetId: value.datasheetId,
    ...(value.roster === undefined ? {} : { roster: value.roster }),
    name: value.name,
  };

  if (value.composition !== undefined) {
    if (!isRecord(value.composition)) {
      noteLoss(ctx, `${label}: composition was not a record and was dropped.`);
    } else {
      const counts: Record<string, number> = {};
      let dropped = 0;
      for (const [groupId, count] of Object.entries(value.composition)) {
        // `__proto__` can't be stored as a key on a plain object (the assignment is silently
        // ignored), so it is counted as dropped instead of vanishing without a trace.
        if (
          groupId !== '__proto__' &&
          typeof count === 'number' &&
          Number.isFinite(count) &&
          count >= 0
        ) {
          counts[groupId] = count;
        } else {
          dropped += 1;
        }
      }
      if (dropped > 0) noteLoss(ctx, `${label}: dropped ${dropped} invalid model count(s).`);
      unit.composition = counts;
    }
  }

  if (value.selectedOptions !== undefined) {
    if (!Array.isArray(value.selectedOptions)) {
      noteLoss(ctx, `${label}: selected options were not a list and were dropped.`);
    } else {
      const options: string[] = value.selectedOptions.filter(
        (id: unknown): id is string => typeof id === 'string'
      );
      if (options.length !== value.selectedOptions.length) {
        noteLoss(
          ctx,
          `${label}: dropped ${value.selectedOptions.length - options.length} invalid option(s).`
        );
      }
      if (options.length > 0) unit.selectedOptions = options;
    }
  }

  if (value.wargear !== undefined) {
    if (!isRecord(value.wargear)) {
      noteLoss(ctx, `${label}: wargear was not a record and was dropped.`);
    } else {
      const read = sanitizeWargear(value.wargear);
      if (read.dropped > 0)
        noteLoss(ctx, `${label}: dropped ${read.dropped} invalid wargear count(s).`);
      if (read.wargear !== undefined) unit.wargear = read.wargear;
    }
  }

  if (value.quantity !== undefined) {
    if (!isValidQuantity(value.quantity)) {
      noteLoss(ctx, `${label}: invalid quantity dropped.`);
    } else if (value.quantity !== 1) {
      unit.quantity = value.quantity;
    }
  }

  if (value.isWarlord !== undefined) {
    if (typeof value.isWarlord !== 'boolean')
      noteLoss(ctx, `${label}: invalid warlord flag dropped.`);
    else if (value.isWarlord) unit.isWarlord = true;
  }

  const unknown: string[] = Object.keys(value).filter(
    (field: string) => !STORED_UNIT_FIELDS.includes(field)
  );
  if (unknown.length > 0)
    noteLoss(ctx, `${label}: dropped unknown field(s) ${unknown.join(', ')}.`);
  return unit;
};

/** A unit category from untrusted text: malformed units are dropped and counted. */
const readStoredUnits = (value: unknown, label: string, ctx: ShapeContext): StoredUnit[] => {
  if (value === undefined) return [];
  if (!Array.isArray(value)) {
    noteLoss(ctx, `${label}: a unit category was not a list and was replaced with an empty one.`);
    return [];
  }
  const units: StoredUnit[] = [];
  value.forEach((entry: unknown) => {
    const unit: StoredUnit | null = sanitizeStoredUnit(entry, ctx);
    if (unit !== null) units.push(unit);
  });
  if (units.length !== value.length) {
    const dropped: number = value.length - units.length;
    noteLoss(ctx, `${label}: dropped ${dropped} malformed unit(s).`, dropped);
  }
  return units;
};

/**
 * The edition of a stored or imported army: a missing one is data from before editions existed.
 * `null` for a value that is there but is not an edition.
 */
export const readArmyEdition = (value: unknown): ArmyEdition | null => {
  if (value === undefined) return DEFAULT_LEGACY_EDITION;
  return isArmyEdition(value) ? value : null;
};

/**
 * A stored army read from untrusted text, or null if it has no usable shape (a record with
 * string `armyName` and `faction`; the caller counts that as lossy). Army fields are validated:
 * `edition` is read by `readArmyEdition` (an invalid one is lossy and read as a missing one),
 * `detachment` defaults to `''` silently, `points` to 0 (lossy), an invalid or foreign
 * `subFaction` is dropped (lossy; judged by the army's edition, see `isStoredChapter`). Unknown
 * fields survive. `id` is kept when it is a non-blank string and is `''` otherwise: the caller
 * owns id repair.
 */
export const sanitizeStoredArmy = (
  entry: unknown,
  index: number,
  ctx: ShapeContext
): StoredArmy | null => {
  if (!isRecord(entry) || typeof entry.armyName !== 'string' || typeof entry.faction !== 'string') {
    noteLoss(ctx, `Stored army #${index + 1} is malformed and was dropped.`);
    return null;
  }
  const label = `Army "${entry.armyName}"`;
  const extra: Record<string, unknown> = { ...entry };
  KNOWN_ARMY_FIELDS.forEach((field: string) => {
    delete extra[field];
  });
  if (!isValidPoints(entry.points))
    noteLoss(ctx, `${label}: points missing or invalid; defaulted to 0.`);
  const read: ArmyEdition | null = readArmyEdition(entry.edition);
  if (read === null) noteLoss(ctx, `${label}: invalid edition dropped.`);
  const edition: ArmyEdition = read ?? DEFAULT_LEGACY_EDITION;
  const army: StoredArmy = {
    ...extra,
    id: isUsableId(entry.id) ? entry.id : '',
    armyName: entry.armyName,
    edition,
    faction: entry.faction,
    detachment: typeof entry.detachment === 'string' ? entry.detachment : '',
    points: isValidPoints(entry.points) ? entry.points : 0,
    characters: readStoredUnits(entry.characters, label, ctx),
    battleline: readStoredUnits(entry.battleline, label, ctx),
    dedicatedTransports: readStoredUnits(entry.dedicatedTransports, label, ctx),
    otherDatasheets: readStoredUnits(entry.otherDatasheets, label, ctx),
    alliedUnits: readStoredUnits(entry.alliedUnits, label, ctx),
  };
  if (typeof entry.subFaction === 'string') {
    if (isStoredChapter(entry.faction, entry.subFaction, edition))
      army.subFaction = entry.subFaction;
    else
      noteLoss(
        ctx,
        `${label}: "${entry.subFaction}" is not a sub-faction of ${entry.faction}; dropped.`
      );
  } else if (entry.subFaction !== undefined) {
    noteLoss(ctx, `${label}: invalid subFaction dropped.`);
  }
  const { source, invalid: invalidSource } = sanitizeArmySource(entry.source);
  if (source !== undefined) army.source = source;
  if (invalidSource) noteLoss(ctx, `${label}: invalid source dropped.`);
  return army;
};

/** Calculates one id (or null for an entry that will be dropped) per raw entry. `assignArmyIds` is the real one. */
export type AssignIds = (entries: unknown[]) => (string | null)[];

export interface SanitizedArmies {
  armies: StoredArmy[];
  /** Stored items dropped or defaulted (information lost if the result is saved over the source). */
  lossy: number;
  warnings: string[];
}

/**
 * Sanitizes a list of stored armies. With `assignIds` (`assignArmyIds` from `storedArmies.ts`),
 * every kept army gets the id it computes for its place in `entries`, so dropped entries still
 * use up their index and every tab gets the same ids. Without it, ids stay as stored or `''`.
 */
export const sanitizeStoredArmies = (
  entries: unknown[],
  assignIds?: AssignIds
): SanitizedArmies => {
  const ctx: ShapeContext = newShapeContext();
  const ids: (string | null)[] | undefined = assignIds?.(entries);
  const armies: StoredArmy[] = [];
  entries.forEach((entry: unknown, index: number) => {
    const army: StoredArmy | null = sanitizeStoredArmy(entry, index, ctx);
    if (army === null) return;
    const assigned: string | null | undefined = ids?.[index];
    armies.push(typeof assigned === 'string' ? { ...army, id: assigned } : army);
  });
  return { armies, lossy: ctx.lossy, warnings: ctx.warnings };
};

export type StoredEnvelopeResult =
  | ({ status: 'ok' } & SanitizedArmies)
  /** Saved by a build that knows a newer format: nothing was parsed, and nothing may be saved over it. */
  | { status: 'newer'; schemaVersion: number }
  /** Not JSON, not an envelope, or a `schemaVersion` that is not a positive whole number. */
  | { status: 'unreadable'; warnings: string[] };

/** Narrows an already parsed value to an envelope result (see `parseStoredEnvelope`). */
export const readStoredEnvelope = (
  parsed: unknown,
  assignIds?: AssignIds
): StoredEnvelopeResult => {
  if (!isRecord(parsed)) {
    return { status: 'unreadable', warnings: ['Stored armies are not an envelope.'] };
  }
  const version: unknown = parsed.schemaVersion;
  if (typeof version !== 'number' || !Number.isInteger(version) || version < 1) {
    return { status: 'unreadable', warnings: ['Stored armies have no valid schema version.'] };
  }
  if (version > ARMIES_SCHEMA_VERSION) return { status: 'newer', schemaVersion: version };
  if (!Array.isArray(parsed.armies)) {
    return { status: 'unreadable', warnings: ['Stored armies are not a list.'] };
  }
  return { status: 'ok', ...sanitizeStoredArmies(parsed.armies, assignIds) };
};

/**
 * Parses envelope text into a result. Never throws. There are no per-version steps for lower
 * versions: what 3 and 4 added (`wargear`, `source`) is optional, what 5 leaves out (`roster`,
 * empty `selectedOptions`) is still read when an earlier version wrote it, and a missing `edition`
 * (added by 6) is read by `readArmyEdition`.
 */
export const parseStoredEnvelope = (raw: string, assignIds?: AssignIds): StoredEnvelopeResult => {
  let parsed: unknown;
  try {
    parsed = JSON.parse(raw);
  } catch {
    return { status: 'unreadable', warnings: ['Stored armies are not valid JSON.'] };
  }
  return readStoredEnvelope(parsed, assignIds);
};
