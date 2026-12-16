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
import { SUPPORTED_FACTIONS } from './unitUtils';
import { ARMY_POINTS_CEILING, getArmyTotalPoints } from './armyLimits';
import { generateArmyId } from './armyId';
import { ensureUniqueUnitIds } from './armyUnitIds';
import { normalizeStoredUnit } from './unitNormalize';
import { isSubFactionOf, resolveFactionSelection } from './subFactions';

/**
 * Task 6.7 — Army Import / Export via JSON.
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
// (`saveOutcome.ts`). 2MB is far more
// than any legitimate exported army (a few KB) will ever need.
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

  const unit: Unit = {
    id: String(raw.id),
    name: String(raw.name),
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
  if (isFiniteNumber(raw.quantity)) unit.quantity = raw.quantity;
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

export interface ArmyImportSuccess {
  ok: true;
  army: Army;
  /** Set when the army imported successfully but with a non-blocking caveat, e.g. an unrecognized faction. */
  warning?: string;
}

export interface ArmyImportFailure {
  ok: false;
  error: string;
}

export type ArmyImportResult = ArmyImportSuccess | ArmyImportFailure;

/**
 * Serialize an `Army` to a pretty-printed JSON string for export/clipboard
 * copy. Kept trivial and centralized here so the export format is defined
 * in exactly one place (and stays symmetric with `parseAndValidateArmyJson`
 * below).
 */
export const serializeArmy = (army: Army): string => JSON.stringify(army, null, 2);

/**
 * Parse and validate a pasted JSON string as an `Army`. Never throws —
 * every failure mode (malformed JSON, wrong top-level type, wrong field
 * types, malformed unit arrays) returns `{ ok: false, error }` instead, so
 * callers can render an inline error rather than crashing the React tree.
 *
 * Per Task 6.7: an unrecognized `faction` (not in `SUPPORTED_FACTIONS`)
 * warns but never blocks the import — it is returned as `{ ok: true, warning }`.
 * The same applies to malformed nested data (bad `modelGroups`/`pointTiers`
 * members, bad `options`/`weapons`/`abilities` entries, or a `points` value
 * the manual creation form would refuse): those are dropped/kept-with-a-
 * warning rather than failing the import. The army's own `id` in the file is ignored and a new one
 * is made. Unit ids are kept, except that a
 * duplicate id within the army is replaced (`ensureUniqueUnitIds`). Every unit
 * is then raised to its minimum size and re-priced (`normalizeStoredUnit`).
 *
 * The one thing it refuses besides malformed structure (task 6.21): a `points`
 * limit above `ARMY_POINTS_CEILING`, or units that total more than that after
 * repricing.
 */
export const parseAndValidateArmyJson = (input: string): ArmyImportResult => {
  if (!input || !input.trim()) {
    return { ok: false, error: 'Paste an exported army JSON string before importing.' };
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
    return {
      ok: false,
      error: 'That text is not valid JSON. Paste or choose an army file exported from OpenForge.',
    };
  }

  if (!isPlainObject(parsed)) {
    return {
      ok: false,
      error: 'Expected a JSON object describing an army, not an array or a primitive value.',
    };
  }

  const { armyName, faction, detachment, points } = parsed;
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

  let droppedNestedEntries = 0;
  const sanitizeUnitList = (entries: Record<string, unknown>[]): Unit[] =>
    entries.map((entry) => {
      const { unit, dropped } = sanitizeUnit(entry);
      droppedNestedEntries += dropped;
      return normalizeStoredUnit(unit).unit;
    });

  // Legacy exports have a chapter as `faction`: migrate it to Space Marines + sub-faction.
  const resolved = resolveFactionSelection(faction, undefined);
  const rawSubFaction: unknown = parsed.subFaction;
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

  // The file's `id` is never read: importing always makes a new army (task 6.19b). The result
  // carries a fresh id so it is a complete `Army`; the create path stamps its own as well.
  const army: Army = ensureUniqueUnitIds({
    id: generateArmyId(),
    armyName,
    faction: resolved.faction,
    ...(subFaction === undefined ? {} : { subFaction }),
    detachment,
    // A negative limit imports as 0, as storage load does (`isValidPoints` in storedArmies.ts).
    points: points < 0 ? 0 : points,
    characters: sanitizeUnitList(unitsByField.characters),
    battleline: sanitizeUnitList(unitsByField.battleline),
    dedicatedTransports: sanitizeUnitList(unitsByField.dedicatedTransports),
    otherDatasheets: sanitizeUnitList(unitsByField.otherDatasheets),
    alliedUnits: sanitizeUnitList(unitsByField.alliedUnits),
  });

  // Task 6.21: measured after the normal repricing above, so a stale `totalPoints` can't hide it.
  const unitsTotal = getArmyTotalPoints(army);
  if (unitsTotal > ARMY_POINTS_CEILING) {
    return {
      ok: false,
      error: `The units in this army total ${unitsTotal.toLocaleString('en-US')} points, above the ${ARMY_POINTS_CEILING.toLocaleString('en-US')}-point limit for any army. Remove some units from the file and try again.`,
    };
  }

  if (!SUPPORTED_FACTIONS.includes(resolved.faction)) {
    warnings.push(
      `"${faction}" isn't a recognized faction. The army was imported anyway, but the unit picker and other faction-aware features may not work correctly for it.`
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

  if (droppedNestedEntries > 0) {
    warnings.push(
      `${droppedNestedEntries} malformed nested value${droppedNestedEntries === 1 ? '' : 's'} (inside a unit's modelGroups, pointTiers, composition counts, options, weapons, or abilities) ${droppedNestedEntries === 1 ? 'was' : 'were'} invalid and ${droppedNestedEntries === 1 ? 'has' : 'have'} been dropped. The rest of the army imported normally.`
    );
  }

  return { ok: true, army, warning: warnings.length > 0 ? warnings.join(' ') : undefined };
};
