import {
  Army,
  DetachmentBonus,
  GamePhase,
  ModelGroup,
  Profile,
  Unit,
  UnitOption,
  UnitPointTier,
  UnitRole,
  UnitStats,
  WargearOption,
  Weapon,
} from '../types/army';
import type { StoredArmy } from '../types/storedArmy';
import { ARMIES_SCHEMA_VERSION } from '../types/storedArmy';
import { SUPPORTED_FACTIONS, generateArmyUnitId } from './unitUtils';
import { ARMY_POINTS_CEILING, MAX_ARMIES } from './armyLimits';
import { generateArmyId } from './armyId';
import { ensureUniqueUnitIds } from './armyUnitIds';
import { normalizeStoredUnit } from './unitNormalize';
import { isSubFactionOf, resolveFactionSelection } from './subFactions';
import {
  KNOWN_ARMY_FIELDS,
  isValidQuantity,
  newShapeContext,
  sanitizeArmySource,
  sanitizeStoredArmy,
} from './storedArmyShape';
import type { ShapeContext } from './storedArmyShape';
import { legacyArmyToStored, toStoredArmy } from './storedArmyHydration';

/**
 * Task 6.7 — Army Import / Export via JSON; since task 6.19e files are references.
 *
 * Export is the army's own choices only (`toStoredArmy`), under a `format` and `schemaVersion`
 * header. This file does the sync, pure part of import: it reads the text into a stored army
 * (`StoredArmy`), either a reference file (`format: 'openforge-army'`, through the shared
 * `sanitizeStoredArmy`) or an old full-copy file (the `sanitizeUnit` path, then
 * `legacyArmyToStored`). Looking the datasheets up, the 4,000-point check on the real prices and
 * the loss warnings are the async part, `importArmy` in `armyImport.ts`.
 *
 * All parsing and validation of untrusted, user-pasted JSON lives here so
 * components never touch `unknown` data directly (per AGENTS.md: components
 * render, utils decide). Nothing in this file trusts the shape of parsed
 * JSON — every field, including deeply nested ones (`modelGroups`,
 * `pointTiers`, `options`, `weapons`, `abilities`), is narrowed field-by-
 * field via an explicit type guard or sanitizer before use. Malformed
 * nested entries are dropped individually (never the whole import) and
 * surfaced as a non-blocking warning, consistent with the rest of this
 * module's warns-but-never-blocks behaviour.
 */

// A hard cap on the size of pasted import text, applied before `JSON.parse`
// runs. This is defence in depth against a single oversized field (e.g. a
// multi-megabyte `armyName`) blowing past `localStorage`'s quota once saved
// — a refused save is handled in `saveArmiesToStorage` and undone by `runSave`
// (`saveOutcome.ts`). A reference export is a few KB (about 4 KB for 15 units), so 2MB
// is far more than it needs. The cap is unchanged so old full-copy exports, which were
// up to about 1.2MB pretty-printed, keep importing.
export const MAX_IMPORT_JSON_LENGTH = 2_000_000;

// --- Primitive guards -------------------------------------------------

const isPlainObject = (value: unknown): value is Record<string, unknown> =>
  typeof value === 'object' && value !== null && !Array.isArray(value);

/**
 * Keys that must never be copied onto a plain-object record built from
 * untrusted JSON: `JSON.parse` can yield an own "__proto__" key, and
 * assigning it on a `{}` literal sets the prototype instead of adding a key.
 */
const UNSAFE_KEYS = ['__proto__', 'constructor', 'prototype'];
const isSafeKey = (key: string): boolean => !UNSAFE_KEYS.includes(key);

const isString = (value: unknown): value is string => typeof value === 'string';

const isFiniteNumber = (value: unknown): value is number =>
  typeof value === 'number' && Number.isFinite(value);

const isNonNegativeInteger = (value: unknown): value is number =>
  typeof value === 'number' && Number.isInteger(value) && value >= 0;

/**
 * Sanitize a model-count map (a unit's `composition` or a point tier's
 * `composition`). Every count must be a non-negative integer; any other
 * value (fractional, negative, non-finite, non-numeric) is dropped and
 * counted so the caller can include it in the dropped-values warning.
 * Unsafe keys are skipped silently, as elsewhere in this module.
 */
const sanitizeCountMap = (
  value: Record<string, unknown>
): { map: Record<string, number>; dropped: number } => {
  const map: Record<string, number> = {};
  let dropped = 0;
  for (const [key, count] of Object.entries(value)) {
    if (!isSafeKey(key)) continue;
    if (isNonNegativeInteger(count)) {
      map[key] = count;
    } else {
      dropped += 1;
    }
  }
  return { map, dropped };
};

/** Coerce to a finite number if possible, else fall back to a string, else 0. */
const numOrStr = (value: unknown): number | string => {
  if (isFiniteNumber(value)) return value;
  if (isString(value)) return value;
  return 0;
};

const VALID_ROLES: UnitRole[] = [
  'HQ',
  'TROOPS',
  'ELITES',
  'FAST_ATTACK',
  'HEAVY_SUPPORT',
  'FLYER',
  'DEDICATED_TRANSPORT',
];

const isUnitRole = (value: unknown): value is UnitRole =>
  isString(value) && (VALID_ROLES as string[]).includes(value);

const GAME_PHASES: GamePhase[] = ['Command', 'Movement', 'Shooting', 'Charge', 'Fight'];

const isGamePhase = (value: unknown): value is GamePhase =>
  isString(value) && (GAME_PHASES as string[]).includes(value);

const WEAPON_TYPES: Weapon['type'][] = [
  'Pistol',
  'Assault',
  'Rapid Fire',
  'Heavy',
  'Melee',
  'Grenade',
];

const isWeaponType = (value: unknown): value is Weapon['type'] =>
  isString(value) && (WEAPON_TYPES as string[]).includes(value);

const isModelGroupCategory = (value: unknown): value is ModelGroup['category'] =>
  value === 'leader' || value === 'follower';

/**
 * Loose structural check used to decide whether an array entry is even
 * worth treating as a unit. Per the Task 6.7 spec this is deliberately
 * shallow — only `id` and `name` are required to be strings. Anything else
 * on the object is defaulted/coerced by `sanitizeUnit` below rather than
 * validated, so legacy/partial exported units never crash the app.
 */
const looksLikeUnit = (value: unknown): value is Record<string, unknown> =>
  isPlainObject(value) && isString(value.id) && isString(value.name);

const DEFAULT_STATS: UnitStats = {
  movement: 0,
  toughness: 0,
  save: 0,
  wounds: 0,
  leadership: 0,
  objectiveControl: 0,
};

const sanitizeStats = (value: unknown): UnitStats => {
  if (!isPlainObject(value)) return { ...DEFAULT_STATS };

  const num = (v: unknown): number => (isFiniteNumber(v) ? v : 0);

  return {
    movement: num(value.movement),
    toughness: num(value.toughness),
    save: numOrStr(value.save),
    wounds: num(value.wounds),
    leadership: numOrStr(value.leadership),
    objectiveControl: num(value.objectiveControl),
  };
};

// --- Nested-array sanitization helper ----------------------------------

/**
 * Sanitize every entry of an array with `sanitizeOne`, dropping (not
 * rejecting the whole import for) any entry that doesn't hold up — e.g. a
 * `null`, a primitive, or an object missing required fields. Returns both
 * the surviving entries and a count of how many were dropped so callers can
 * surface a single aggregate warning instead of failing the import.
 */
const sanitizeEntries = <T>(
  value: unknown,
  sanitizeOne: (entry: unknown) => T | null
): { items: T[]; dropped: number } => {
  if (!Array.isArray(value)) return { items: [], dropped: 0 };
  const items: T[] = [];
  let dropped = 0;
  for (const entry of value) {
    const sanitized = sanitizeOne(entry);
    if (sanitized === null) {
      dropped += 1;
    } else {
      items.push(sanitized);
    }
  }
  return { items, dropped };
};

// --- Nested-object sanitizers --------------------------------------------

const sanitizeDetachmentBonus = (value: unknown): DetachmentBonus | null => {
  if (!isPlainObject(value)) return null;
  if (!isString(value.name) || !isString(value.description)) return null;
  return {
    name: value.name,
    description: value.description,
    validationKeys: Array.isArray(value.validationKeys)
      ? value.validationKeys.filter(isString)
      : [],
    phase: Array.isArray(value.phase) ? value.phase.filter(isGamePhase) : [],
  };
};

const sanitizeUnitOption = (value: unknown): UnitOption | null => {
  if (!isPlainObject(value)) return null;
  if (!isString(value.id) || !isString(value.name)) return null;
  return {
    id: value.id,
    name: value.name,
    points: isFiniteNumber(value.points) ? value.points : 0,
  };
};

const sanitizeWeapon = (value: unknown): Weapon | null => {
  if (!isPlainObject(value)) return null;
  if (!isString(value.id) || !isString(value.name)) return null;

  const weapon: Weapon = {
    id: value.id,
    name: value.name,
    type: isWeaponType(value.type) ? value.type : 'Melee',
    range: isFiniteNumber(value.range) ? value.range : value.range === 'Melee' ? 'Melee' : 0,
    attacks: numOrStr(value.attacks),
    strength: isFiniteNumber(value.strength) ? value.strength : 0,
    armourPenetration: isFiniteNumber(value.armourPenetration) ? value.armourPenetration : 0,
    damage: numOrStr(value.damage),
    abilities: Array.isArray(value.abilities) ? value.abilities.filter(isString) : [],
  };

  if (isFiniteNumber(value.ballisticSkill)) weapon.ballisticSkill = value.ballisticSkill;
  if (isFiniteNumber(value.weaponSkill)) weapon.weaponSkill = value.weaponSkill;

  if (Array.isArray(value.detachmentBonuses)) {
    const { items } = sanitizeEntries(value.detachmentBonuses, sanitizeDetachmentBonus);
    weapon.detachmentBonuses = items;
  }

  return weapon;
};

/** Entries of `Unit['abilities']`: either a plain display string, or a rich `{ name, description, phase? }` object. */
type UnitAbility = Unit['abilities'][number];

const sanitizeAbility = (value: unknown): UnitAbility | null => {
  if (isString(value)) return value;
  if (isPlainObject(value) && isString(value.name) && isString(value.description)) {
    const phase = Array.isArray(value.phase) ? value.phase.filter(isGamePhase) : [];
    return phase.length > 0
      ? { name: value.name, description: value.description, phase }
      : { name: value.name, description: value.description };
  }
  return null;
};

const sanitizeWargearOption = (value: unknown): WargearOption | null => {
  if (!isPlainObject(value)) return null;
  if (!isString(value.id) || !isString(value.description)) return null;
  const option: WargearOption = { id: value.id, description: value.description };
  if (Array.isArray(value.exclusiveWith)) {
    option.exclusiveWith = value.exclusiveWith.filter(isString);
  }
  return option;
};

const sanitizeModelGroup = (value: unknown): ModelGroup | null => {
  if (!isPlainObject(value)) return null;
  if (!isString(value.id) || !isString(value.name)) return null;

  const minQuantity = isFiniteNumber(value.minQuantity) ? value.minQuantity : 0;
  const maxQuantity = isFiniteNumber(value.maxQuantity) ? value.maxQuantity : minQuantity;
  const { items: availableOptions } = sanitizeEntries(
    value.availableOptions,
    sanitizeWargearOption
  );
  const equippedWargear = Array.isArray(value.equippedWargear)
    ? value.equippedWargear.filter(isString)
    : [];

  return {
    id: value.id,
    name: value.name,
    category: isModelGroupCategory(value.category) ? value.category : 'follower',
    stats: sanitizeStats(value.stats),
    minQuantity,
    maxQuantity,
    availableOptions,
    equippedWargear,
  };
};

/**
 * Sanitize a `modelGroups` record (keyed by group id) member-by-member.
 * Any value that isn't a well-formed `ModelGroup` — including `null`, a
 * primitive, or an object missing `id`/`name` — is dropped rather than
 * being blindly asserted through, which is what let a `{"g": null}`
 * payload crash `normalizeModelGroupComposition`'s `g.minQuantity`
 * dereference before this fix.
 */
const sanitizeModelGroups = (
  value: unknown
): { modelGroups: Record<string, ModelGroup> | undefined; dropped: number } => {
  if (!isPlainObject(value)) return { modelGroups: undefined, dropped: 0 };
  const modelGroups: Record<string, ModelGroup> = {};
  let dropped = 0;
  for (const [key, entry] of Object.entries(value)) {
    if (!isSafeKey(key)) continue;
    const group = sanitizeModelGroup(entry);
    if (group === null) {
      dropped += 1;
    } else {
      modelGroups[key] = group;
    }
  }
  return { modelGroups, dropped };
};

/**
 * A point tier is only usable whole: any bad count, a missing composition, no
 * models at all, or a bad price drops the entire tier (a tier with a count
 * silently removed would describe a different, unmatchable squad).
 */
const sanitizeUnitPointTier = (value: unknown): UnitPointTier | null => {
  if (!isPlainObject(value) || !isPlainObject(value.composition)) return null;
  if (!isFiniteNumber(value.points)) return null;
  const { map, dropped } = sanitizeCountMap(value.composition);
  if (dropped > 0) return null;
  if (Object.values(map).reduce((sum, count) => sum + count, 0) <= 0) return null;
  return { composition: map, points: value.points };
};

/** Deprecated legacy `pointsTiers` entry; still read by `calculateUnitPoints` for legacy units. */
type LegacyPointsTier = NonNullable<Unit['pointsTiers']>[number];

const sanitizeLegacyPointsTier = (value: unknown): LegacyPointsTier | null => {
  if (!isPlainObject(value)) return null;
  if (!isFiniteNumber(value.models) || !isFiniteNumber(value.points)) return null;
  return { models: value.models, points: value.points };
};

/** Deprecated legacy `profiles` entry; still read as a fallback by `UnitDetailTab` and `unitUtils`. */
const sanitizeProfile = (value: unknown): Profile | null => {
  if (!isPlainObject(value)) return null;
  if (!isString(value.name)) return null;
  const minQuantity = isFiniteNumber(value.minQuantity) ? value.minQuantity : 0;
  const profile: Profile = {
    name: value.name,
    stats: sanitizeStats(value.stats),
    minQuantity,
    maxQuantity: isFiniteNumber(value.maxQuantity) ? value.maxQuantity : minQuantity,
  };
  if (Array.isArray(value.equippedWeapons)) {
    profile.equippedWeapons = value.equippedWeapons.filter(isString);
  }
  return profile;
};

/**
 * Build a fully-formed `Unit` from a loosely-shaped, already-`looksLikeUnit`
 * object. Every field the `Unit` interface requires is defaulted if absent
 * or the wrong type, so a partial/legacy exported unit can never crash
 * downstream rendering. The id is kept as exported; duplicates within the
 * army are re-id'd afterwards by `ensureUniqueUnitIds` (first one keeps its id).
 *
 * `modelGroups`, `pointTiers`, `options`, `weapons` and `abilities` are all
 * deeply nested, untrusted structures. Every member of every one of them is
 * narrowed field-by-field (see the `sanitize*` helpers above) rather than
 * asserted through with an `as` cast — a well-formed *container* (a plain
 * object or array) says nothing about whether its *contents* are safe to
 * dereference, and this module exists specifically to guard that boundary.
 * Malformed members are dropped individually so one bad entry can't sink
 * the whole import; the caller aggregates a dropped-entry count into a
 * warning.
 */
const sanitizeUnit = (raw: Record<string, unknown>): { unit: Unit; dropped: number } => {
  let dropped = 0;

  const options = sanitizeEntries(raw.options, sanitizeUnitOption);
  const weapons = sanitizeEntries(raw.weapons, sanitizeWeapon);
  const abilities = sanitizeEntries(raw.abilities, sanitizeAbility);
  dropped += options.dropped + weapons.dropped + abilities.dropped;

  const name: string = String(raw.name);
  const unit: Unit = {
    // A blank id can't be stored as a reference (`instanceId` must be usable), so it gets a new one,
    // built from the name so the name re-link can still find the datasheet. Duplicates are re-id'd
    // by `ensureUniqueUnitIds` in the same way.
    id: String(raw.id).trim() === '' ? generateArmyUnitId(name.trim() || 'unit') : String(raw.id),
    name,
    faction: isString(raw.faction) ? raw.faction : '',
    role: isUnitRole(raw.role) ? raw.role : 'HQ',
    // Same `>= 0` rule as `toFinitePoints` in unitUtils.ts: a negative or non-finite price becomes 0.
    basePoints: isFiniteNumber(raw.basePoints) && raw.basePoints >= 0 ? raw.basePoints : 0,
    stats: sanitizeStats(raw.stats),
    options: options.items,
    weapons: weapons.items,
    abilities: abilities.items,
  };

  if (Array.isArray(raw.selectedOptions)) {
    unit.selectedOptions = raw.selectedOptions.filter(isString);
  }
  if (isFiniteNumber(raw.totalPoints)) unit.totalPoints = raw.totalPoints;
  // A quantity is a whole number of at least 1 (task 6.19e); anything else is dropped (reads as 1).
  if (raw.quantity !== undefined) {
    if (isValidQuantity(raw.quantity)) unit.quantity = raw.quantity;
    else dropped += 1;
  }
  // Task 6.19e keeps the 6.19a fields (they say which datasheet and roster the unit came from).
  // A blank one is not an id, so it is left out and the id fallbacks in `legacyArmyToStored` apply.
  if (isString(raw.datasheetId) && raw.datasheetId.trim() !== '')
    unit.datasheetId = raw.datasheetId;
  if (isString(raw.roster) && raw.roster.trim() !== '') unit.roster = raw.roster;
  if (typeof raw.isWarlord === 'boolean') unit.isWarlord = raw.isWarlord;

  if (isPlainObject(raw.composition)) {
    const { map, dropped: compositionDropped } = sanitizeCountMap(raw.composition);
    unit.composition = map;
    dropped += compositionDropped;
  }

  const { modelGroups, dropped: modelGroupsDropped } = sanitizeModelGroups(raw.modelGroups);
  if (modelGroups !== undefined) unit.modelGroups = modelGroups;
  dropped += modelGroupsDropped;

  if (Array.isArray(raw.pointTiers)) {
    const { items: pointTiers, dropped: pointTiersDropped } = sanitizeEntries(
      raw.pointTiers,
      sanitizeUnitPointTier
    );
    unit.pointTiers = pointTiers;
    dropped += pointTiersDropped;
  }

  if (Array.isArray(raw.detachmentBonuses)) {
    const { items, dropped: bonusesDropped } = sanitizeEntries(
      raw.detachmentBonuses,
      sanitizeDetachmentBonus
    );
    unit.detachmentBonuses = items;
    dropped += bonusesDropped;
  }

  if (Array.isArray(raw.pointsTiers)) {
    const { items, dropped: tiersDropped } = sanitizeEntries(
      raw.pointsTiers,
      sanitizeLegacyPointsTier
    );
    unit.pointsTiers = items;
    dropped += tiersDropped;
  }

  if (Array.isArray(raw.profiles)) {
    const { items, dropped: profilesDropped } = sanitizeEntries(raw.profiles, sanitizeProfile);
    unit.profiles = items;
    dropped += profilesDropped;
  }

  return { unit, dropped };
};

const UNIT_ARRAY_FIELDS = [
  'characters',
  'battleline',
  'dedicatedTransports',
  'otherDatasheets',
  'alliedUnits',
] as const;

type UnitArrayField = (typeof UNIT_ARRAY_FIELDS)[number];

/**
 * Validates a single unit-array field of a parsed army object. Per the
 * Task 6.7 spec the field is valid when it is either absent (defaults to
 * `[]`) or an array whose every entry "looks like" a Unit (string `id` and
 * `name`). Anything else — present but not an array, or an array containing
 * a non-unit-shaped entry — fails validation for the whole import so we
 * never silently drop or guess at malformed data.
 */
const validateUnitArrayField = (
  value: unknown,
  fieldName: UnitArrayField
): { ok: true; entries: Record<string, unknown>[] } | { ok: false; error: string } => {
  if (value === undefined) return { ok: true, entries: [] };
  if (!Array.isArray(value)) {
    return { ok: false, error: `"${fieldName}" must be an array of units.` };
  }
  for (const entry of value) {
    if (!looksLikeUnit(entry)) {
      return {
        ok: false,
        error: `"${fieldName}" contains an entry that isn't a valid unit (each unit needs a string "id" and "name").`,
      };
    }
  }
  return { ok: true, entries: value as Record<string, unknown>[] };
};

/** The `format` value of a single-army reference export (task 6.19e). A file with no `format` is an old full copy. */
export const ARMY_FILE_FORMAT = 'openforge-army';

/** The `format` value of an all-armies reference export (task 9.02). */
export const ARMIES_FILE_FORMAT = 'openforge-armies';

export interface ParsedArmySuccess {
  ok: true;
  /** The army as a stored (reference) army, with a fresh id. Datasheets are not looked up yet. */
  army: StoredArmy;
  /**
   * Old full-copy files only: the sanitized army with its full units, as the file had them (after
   * `normalizeStoredUnit` and unique ids). `importArmy` compares it with the hydrated army to
   * find choices that did not carry over (`compareArmyChoices`).
   */
  legacy?: Army;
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

interface ValidatedArmyHeader {
  armyName: string;
  faction: string;
  detachment: string;
  points: number;
  importedPoints: number;
  resolved: { faction: string; subFaction: string | undefined };
  warnings: string[];
}

const validateArmyHeader = (
  raw: Record<string, unknown>
): { ok: true; header: ValidatedArmyHeader } | ArmyImportFailure => {
  const { armyName, faction, detachment, points } = raw;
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

  // Legacy exports have a chapter as `faction`: migrate it to Space Marines + sub-faction.
  const resolved = resolveFactionSelection(faction, undefined);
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
      `"faction" is the legacy chapter ${resolved.subFaction}, so that chapter was used and the different "subFaction" was dropped.`
    );
  }
  if (subFaction === undefined && rawSubFaction !== undefined && rawSubFaction !== null) {
    if (isString(rawSubFaction) && isSubFactionOf(resolved.faction, rawSubFaction)) {
      subFaction = rawSubFaction;
    } else {
      warnings.push(
        `"subFaction" isn't a known sub-faction of ${resolved.faction}, so it was dropped. The army was imported without one.`
      );
    }
  }

  // A negative limit imports as 0, as storage load does (`isValidPoints` in storedArmies.ts).
  const importedPoints: number = points < 0 ? 0 : points;
  return {
    ok: true,
    header: {
      armyName,
      faction,
      detachment,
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
  warnings: string[]
): void => {
  if (!SUPPORTED_FACTIONS.includes(resolvedFaction)) {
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
  const { faction, importedPoints, points, resolved, warnings } = headerResult.header;
  const army = readReferenceArmy(raw, resolved, importedPoints, warnings, ignoreEnvelopeKeys);
  if (army === null) return { ok: false, error: 'That file does not describe an army.' };
  appendFactionAndPointsWarnings(faction, resolved.faction, points, warnings);
  return { ok: true, army, warnings };
};

const formatArmyPrefix = (index: number, raw: unknown): string =>
  isPlainObject(raw) && isString(raw.armyName) && raw.armyName.trim() !== ''
    ? `Army #${index + 1} ("${clip(raw.armyName, 40)}")`
    : `Army #${index + 1}`;

/**
 * Parse and validate a pasted or loaded JSON string as a stored (reference) army. Sync, pure and
 * never throws: every failure mode (malformed JSON, wrong top-level type, wrong field types,
 * malformed unit arrays, a newer or unknown file format) returns `{ ok: false, error }` instead, so
 * callers can render an inline error rather than crashing the React tree. The datasheets are not
 * looked up here: `importArmy` (`armyImport.ts`) hydrates the result and applies the 4,000-point
 * check on the real prices.
 *
 * Two formats (task 6.19e):
 * - `format: 'openforge-army'` is a reference file. Its `schemaVersion` must be a positive whole
 *   number; above `ARMIES_SCHEMA_VERSION` it is refused as made by a newer version. It is read by
 *   `sanitizeStoredArmy`, the sanitizer storage uses.
 * - No `format` is an old full-copy file. Each unit goes through `sanitizeUnit`, then
 *   `normalizeStoredUnit` and `legacyArmyToStored`, and `legacy` keeps the full army for the
 *   comparison. Any other `format` is refused rather than guessed at.
 *
 * Per Task 6.7: an unrecognized `faction` (not in `SUPPORTED_FACTIONS`) warns but never blocks the
 * import. The same applies to malformed nested data and to a `points` value the manual creation
 * form would refuse: those are dropped/kept-with-a-warning rather than failing the import. The
 * army's own `id` in the file is ignored and a new one is made. In an old file, unit ids are kept
 * except that a duplicate id within the army is replaced (`ensureUniqueUnitIds`).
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

  const isReference: boolean = parsed.format !== undefined;
  if (isReference) {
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
  }

  const headerResult = validateArmyHeader(parsed);
  if (!headerResult.ok) return headerResult;
  const { armyName, faction, detachment, points, importedPoints, resolved, warnings } =
    headerResult.header;

  // The file's `id` is never read: importing always makes a new army (task 6.19b).
  const unitsByField: Record<UnitArrayField, Record<string, unknown>[]> = {
    characters: [],
    battleline: [],
    dedicatedTransports: [],
    otherDatasheets: [],
    alliedUnits: [],
  };

  for (const field of UNIT_ARRAY_FIELDS) {
    const result = validateUnitArrayField(parsed[field], field);
    if (!result.ok) return { ok: false, error: result.error };
    unitsByField[field] = result.entries;
  }

  const { source, invalid: invalidSource } = sanitizeArmySource(parsed.source);
  if (invalidSource) {
    warnings.push('"source" must be a string, so it was dropped.');
  }

  let droppedNestedEntries = 0;
  const sanitizeUnitList = (entries: Record<string, unknown>[]): Unit[] =>
    entries.map((entry) => {
      const { unit, dropped } = sanitizeUnit(entry);
      droppedNestedEntries += dropped;
      return normalizeStoredUnit(unit).unit;
    });

  const legacy: Army = ensureUniqueUnitIds({
    id: generateArmyId(),
    armyName,
    faction: resolved.faction,
    ...(resolved.subFaction === undefined ? {} : { subFaction: resolved.subFaction }),
    detachment,
    ...(source === undefined ? {} : { source }),
    points: importedPoints,
    characters: sanitizeUnitList(unitsByField.characters),
    battleline: sanitizeUnitList(unitsByField.battleline),
    dedicatedTransports: sanitizeUnitList(unitsByField.dedicatedTransports),
    otherDatasheets: sanitizeUnitList(unitsByField.otherDatasheets),
    alliedUnits: sanitizeUnitList(unitsByField.alliedUnits),
  });
  const army: StoredArmy = legacyArmyToStored(legacy);

  if (droppedNestedEntries > 0) {
    warnings.push(
      `${droppedNestedEntries} malformed nested value${droppedNestedEntries === 1 ? '' : 's'} (inside a unit's modelGroups, pointTiers, composition counts, quantity, options, weapons, or abilities) ${droppedNestedEntries === 1 ? 'was' : 'were'} invalid and ${droppedNestedEntries === 1 ? 'has' : 'have'} been dropped. The rest of the army imported normally.`
    );
  }

  appendFactionAndPointsWarnings(faction, resolved.faction, points, warnings);

  return {
    ok: true,
    army,
    legacy,
    warning: warnings.length > 0 ? warnings.join(' ') : undefined,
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
