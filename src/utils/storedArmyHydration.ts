import type { Army, Unit, UnitRole } from '../types/army';
import type { StoredArmy, StoredUnit } from '../types/storedArmy';
import { ensureUniqueUnitIds } from './armyUnitIds';
import { CATEGORIES } from './armyDefinitions';
import type { UnitCategory } from './armyDefinitions';
import { isKnownRoster, loadRoster } from './rosterLoader';
import {
  KNOWN_ARMY_FIELDS,
  isValidQuantity,
  sanitizeArmySource,
  sanitizeWargear,
} from './storedArmyShape';
import { getRosterName } from './subFactions';
import { normalizeStoredUnit } from './unitNormalize';
import { compositionsMatch, stripUniqueSuffix } from './unitUtils';

/**
 * Stored (reference) armies <-> in-memory armies (task 6.19, design sections 1, 2 and 3a).
 * All pure apart from `hydrateArmy(ies)`, which awaits the roster loader it is given.
 * Used by storage (6.19d) and import (6.19e).
 *
 * A stored unit holds the army's own choices; hydration looks the datasheet up in current data
 * and puts the choices back on it. Prices always come from current data, never from storage.
 */

const isRecord = (value: unknown): value is Record<string, unknown> =>
  typeof value === 'object' && value !== null && !Array.isArray(value);

// ---------------------------------------------------------------------------
// Dehydration: in-memory -> stored
// ---------------------------------------------------------------------------

/** A composition keeping only finite, non-negative counts; undefined when `value` is not a record. */
const toCounts = (value: unknown): Record<string, number> | undefined => {
  if (!isRecord(value)) return undefined;
  const counts: Record<string, number> = {};
  for (const [groupId, count] of Object.entries(value)) {
    if (typeof count === 'number' && Number.isFinite(count) && count >= 0) counts[groupId] = count;
  }
  return counts;
};

const buildStoredUnit = (unit: Unit, datasheetId: string, roster: string): StoredUnit => {
  const stored: StoredUnit = { instanceId: unit.id, datasheetId, roster, name: unit.name };
  const composition: Record<string, number> | undefined = toCounts(unit.composition);
  if (composition !== undefined) stored.composition = composition;
  if (Array.isArray(unit.selectedOptions)) {
    stored.selectedOptions = unit.selectedOptions.filter(
      (id: unknown): id is string => typeof id === 'string'
    );
  }
  // Same rule as `sanitizeStoredUnit`: wargear it would drop is not stored (task 6.9b).
  const wargear = sanitizeWargear(unit.wargear).wargear;
  if (wargear !== undefined) stored.wargear = wargear;
  // Same rule as `sanitizeStoredUnit`: a quantity it would drop is not stored (it reads as 1).
  if (isValidQuantity(unit.quantity) && unit.quantity !== 1) stored.quantity = unit.quantity;
  if (unit.isWarlord === true) stored.isWarlord = true;
  return stored;
};

const nonBlank = (value: unknown): value is string => typeof value === 'string' && value !== '';

/** The datasheet id of an army unit: its own, else the instance id without its uniqueness suffix, else the raw id. */
const datasheetIdOf = (unit: Unit): string =>
  nonBlank(unit.datasheetId) ? unit.datasheetId : stripUniqueSuffix(unit.id) || unit.id;

/**
 * The stored form of one army unit: `id` becomes `instanceId`; `datasheetId` and `roster` come
 * from the unit. A unit saved before 6.19a lacks them, so the datasheet id falls back to the
 * instance id without its suffix and the roster to the unit's `faction` (`legacyArmyToStored`
 * applies the fuller rule for those). `composition` and `selectedOptions` are kept as they are,
 * `wargear` as `sanitizeWargear` reads it (task 6.9b), `quantity` only when it is not 1 and `isWarlord` only when true. Nothing derived is stored: no
 * price and no datasheet content. A `missingDatasheet` stand-in gives back the record it was
 * made from.
 */
export const toStoredUnit = (unit: Unit): StoredUnit =>
  buildStoredUnit(
    unit,
    datasheetIdOf(unit),
    typeof unit.roster === 'string'
      ? unit.roster
      : typeof unit.faction === 'string'
        ? unit.faction
        : ''
  );

const storeArmy = (army: Army, storeUnit: (unit: Unit) => StoredUnit): StoredArmy => {
  // Unknown army fields survive (persistence rule), exactly as `sanitizeArmy` keeps them.
  const extra: Record<string, unknown> = { ...army };
  KNOWN_ARMY_FIELDS.forEach((field: string) => {
    delete extra[field];
  });
  const stored: StoredArmy = {
    ...extra,
    id: army.id,
    armyName: army.armyName,
    faction: army.faction,
    detachment: army.detachment,
    points: army.points,
    characters: army.characters.map(storeUnit),
    battleline: army.battleline.map(storeUnit),
    dedicatedTransports: army.dedicatedTransports.map(storeUnit),
    otherDatasheets: army.otherDatasheets.map(storeUnit),
    alliedUnits: army.alliedUnits.map(storeUnit),
  };
  if (army.subFaction !== undefined) stored.subFaction = army.subFaction;
  const { source } = sanitizeArmySource(army.source);
  if (source !== undefined) stored.source = source;
  return stored;
};

/** The stored form of an army (see `toStoredUnit`). Unknown army fields are kept. */
export const toStoredArmy = (army: Army): StoredArmy => storeArmy(army, toStoredUnit);

// ---------------------------------------------------------------------------
// Hydration: stored -> in-memory
// ---------------------------------------------------------------------------

/** One roster's units, looked up by datasheet id and by name (for the re-link). */
export interface RosterIndex {
  byId: ReadonlyMap<string, Unit>;
  byName: ReadonlyMap<string, readonly Unit[]>;
}

/** Indexes a roster's units. If an id repeats, the first unit wins (rosters have none). */
export const buildRosterIndex = (units: readonly Unit[]): RosterIndex => {
  const byId = new Map<string, Unit>();
  const byName = new Map<string, Unit[]>();
  units.forEach((unit: Unit) => {
    if (!byId.has(unit.id)) byId.set(unit.id, unit);
    byName.set(unit.name, [...(byName.get(unit.name) ?? []), unit]);
  });
  return { byId, byName };
};

/** What happened to one stored unit: found by id, re-linked by name, or turned into a stub. */
export type HydrationStatus =
  | 'found'
  | 'relinked'
  /** The roster loaded, but no datasheet matched the id or (uniquely) the name. */
  | 'missing'
  /** The roster could not be loaded (a transient error, not a missing datasheet). */
  | 'rosterFailed';

export interface HydratedUnit {
  unit: Unit;
  status: HydrationStatus;
}

const CATEGORY_ROLES: Record<UnitCategory, UnitRole> = {
  characters: 'HQ',
  battleline: 'TROOPS',
  dedicatedTransports: 'DEDICATED_TRANSPORT',
  otherDatasheets: 'ELITES',
  alliedUnits: 'ELITES',
};

/**
 * The stand-in for a stored unit whose datasheet is not available (design 2c): zeroed stats,
 * no options, weapons or abilities, 0 points, and the stored choices kept exactly so that
 * `toStoredUnit` gives the stored record back.
 */
const buildStub = (stored: StoredUnit, category: UnitCategory): Unit => {
  const stub: Unit = {
    id: stored.instanceId,
    name: stored.name,
    faction: stored.roster,
    role: CATEGORY_ROLES[category],
    basePoints: 0,
    stats: {
      movement: 0,
      toughness: 0,
      save: 0,
      wounds: 0,
      leadership: 0,
      objectiveControl: 0,
    },
    options: [],
    weapons: [],
    abilities: [],
    totalPoints: 0,
    datasheetId: stored.datasheetId,
    roster: stored.roster,
    missingDatasheet: true,
  };
  if (stored.composition !== undefined) stub.composition = { ...stored.composition };
  if (stored.selectedOptions !== undefined) stub.selectedOptions = [...stored.selectedOptions];
  if (stored.wargear !== undefined) stub.wargear = structuredClone(stored.wargear);
  if (stored.quantity !== undefined) stub.quantity = stored.quantity;
  if (stored.isWarlord === true) stub.isWarlord = true;
  return stub;
};

/** The datasheet for a stored unit: by id, else by name when exactly one unit has it. */
const findDatasheet = (
  stored: StoredUnit,
  index: RosterIndex
): { sheet: Unit; relinked: boolean } | null => {
  const byId: Unit | undefined = index.byId.get(stored.datasheetId);
  if (byId !== undefined) return { sheet: byId, relinked: false };
  const sameName: readonly Unit[] = index.byName.get(stored.name) ?? [];
  return sameName.length === 1 ? { sheet: sameName[0], relinked: true } : null;
};

/** The current datasheet with the stored instance state on it, then repaired by `normalizeStoredUnit`. */
const applyStoredState = (stored: StoredUnit, sheet: Unit): Unit => {
  // Share the cached datasheet's nested objects (no deep copy), but never inherit instance state.
  const unit: Unit = { ...sheet };
  delete unit.composition;
  delete unit.selectedOptions;
  delete unit.wargear;
  delete unit.totalPoints;
  delete unit.quantity;
  delete unit.isWarlord;
  delete unit.missingDatasheet;
  unit.id = stored.instanceId;
  unit.datasheetId = sheet.id;
  unit.roster = stored.roster;
  if (stored.composition !== undefined) unit.composition = { ...stored.composition };
  if (stored.selectedOptions !== undefined) {
    // An option the datasheet no longer has resets to its default: it is dropped.
    const known = new Set<string>(
      (Array.isArray(sheet.options) ? sheet.options : []).map((o) => o.id)
    );
    unit.selectedOptions = stored.selectedOptions.filter((id: string) => known.has(id));
  }
  if (stored.wargear !== undefined) {
    // A pick for a model group or option the datasheet no longer has goes back to the default
    // (or to unpicked); counts above the current limits are kept and warned about, not clamped.
    const kept: Record<string, Record<string, number>> = {};
    Object.entries(stored.wargear).forEach(([groupId, counts]) => {
      const group = Object.prototype.hasOwnProperty.call(sheet.modelGroups ?? {}, groupId)
        ? sheet.modelGroups?.[groupId]
        : undefined;
      if (group === undefined || !Array.isArray(group.availableOptions)) return;
      const known = new Set<string>(group.availableOptions.map((o) => o.id));
      const present: Record<string, number> = {};
      Object.entries(counts).forEach(([optionId, count]) => {
        if (known.has(optionId)) present[optionId] = count;
      });
      if (Object.keys(present).length > 0) kept[groupId] = present;
    });
    if (Object.keys(kept).length > 0) unit.wargear = kept;
  }
  unit.quantity = stored.quantity ?? 1;
  if (stored.isWarlord === true) unit.isWarlord = true;
  return normalizeStoredUnit(unit).unit;
};

/**
 * One stored unit as a full in-memory unit. `index` is the unit's roster, or null when that roster
 * failed to load. Found by `datasheetId`; if absent, re-linked by exact name when the name
 * matches one unit in the roster (the new `datasheetId` is used); otherwise a stub
 * (`missingDatasheet`, 0 points) keeps the stored choices. Prices come from current data.
 */
export const hydrateUnit = (
  stored: StoredUnit,
  index: RosterIndex | null,
  category: UnitCategory
): HydratedUnit => {
  if (index === null) return { unit: buildStub(stored, category), status: 'rosterFailed' };
  const found = findDatasheet(stored, index);
  if (found === null) return { unit: buildStub(stored, category), status: 'missing' };
  return {
    unit: applyStoredState(stored, found.sheet),
    status: found.relinked ? 'relinked' : 'found',
  };
};

/** A unit that was re-linked or could not be found, for notices. */
export interface UnitReport {
  armyId: string;
  armyName: string;
  unitName: string;
  roster: string;
  /** The id that was stored. */
  datasheetId: string;
}

/** Rosters by name; a roster that failed to load is `null` (a roster that is absent counts as failed). */
export type RosterIndexes = ReadonlyMap<string, RosterIndex | null>;

export interface HydratedArmy {
  army: Army;
  /** Units whose roster loaded but whose datasheet was not found (stubs). */
  missing: UnitReport[];
  /** Units found again by name after their id was not found. */
  relinked: UnitReport[];
}

/** Synchronous core of `hydrateArmy`: every roster the army uses must already be in `indexes`. */
export const hydrateArmyWithRosters = (
  stored: StoredArmy,
  indexes: RosterIndexes
): HydratedArmy => {
  const missing: UnitReport[] = [];
  const relinked: UnitReport[] = [];
  const hydrateCategory = (category: UnitCategory): Unit[] =>
    stored[category].map((unit: StoredUnit): Unit => {
      const result: HydratedUnit = hydrateUnit(unit, indexes.get(unit.roster) ?? null, category);
      const report: UnitReport = {
        armyId: stored.id,
        armyName: stored.armyName,
        unitName: unit.name,
        roster: unit.roster,
        datasheetId: unit.datasheetId,
      };
      if (result.status === 'missing') missing.push(report);
      if (result.status === 'relinked') relinked.push(report);
      return result.unit;
    });
  const extra: Record<string, unknown> = { ...stored };
  KNOWN_ARMY_FIELDS.forEach((field: string) => {
    delete extra[field];
  });
  const army: Army = {
    ...extra,
    id: stored.id,
    armyName: stored.armyName,
    faction: stored.faction,
    detachment: stored.detachment,
    points: stored.points,
    characters: hydrateCategory('characters'),
    battleline: hydrateCategory('battleline'),
    dedicatedTransports: hydrateCategory('dedicatedTransports'),
    otherDatasheets: hydrateCategory('otherDatasheets'),
    alliedUnits: hydrateCategory('alliedUnits'),
  };
  if (stored.subFaction !== undefined) army.subFaction = stored.subFaction;
  if (stored.source !== undefined) army.source = stored.source;
  // Stored instance ids are unique; this repairs a hand-edited duplicate (silent, like load).
  return { army: ensureUniqueUnitIds(army), missing, relinked };
};

export interface HydrationResult {
  armies: Army[];
  /** Rosters that failed to load (transient: "couldn't load", not "missing"). Their units are stubs. */
  failedRosters: string[];
  /** Units whose roster loaded but whose datasheet was not found. */
  missing: UnitReport[];
  /** Units re-linked by name. */
  relinked: UnitReport[];
}

export type RosterLoad = (roster: string) => Promise<Unit[]>;

/** The distinct rosters the stored units name, in first-use order. */
const collectRosters = (armies: readonly StoredArmy[]): string[] => {
  const rosters = new Set<string>();
  armies.forEach((army: StoredArmy) =>
    CATEGORIES.forEach((category: UnitCategory) =>
      army[category].forEach((unit: StoredUnit) => rosters.add(unit.roster))
    )
  );
  return Array.from(rosters);
};

/**
 * Hydrates stored armies. Loads each distinct roster once (`Promise.allSettled`), so one failed
 * roster never blocks the others; its units become stubs and the roster is listed in
 * `failedRosters`. The default loader is the cached `loadRoster`.
 */
export const hydrateArmies = async (
  stored: readonly StoredArmy[],
  load: RosterLoad = loadRoster
): Promise<HydrationResult> => {
  const rosters: string[] = collectRosters(stored);
  const settled = await Promise.allSettled(rosters.map((roster: string) => load(roster)));
  const indexes = new Map<string, RosterIndex | null>();
  const failedRosters: string[] = [];
  settled.forEach((result, position: number) => {
    const roster: string = rosters[position];
    if (result.status === 'fulfilled') {
      indexes.set(roster, buildRosterIndex(result.value));
    } else {
      indexes.set(roster, null);
      failedRosters.push(roster);
    }
  });
  const hydrated: HydratedArmy[] = stored.map((army: StoredArmy) =>
    hydrateArmyWithRosters(army, indexes)
  );
  return {
    armies: hydrated.map((entry: HydratedArmy) => entry.army),
    failedRosters,
    missing: hydrated.flatMap((entry: HydratedArmy) => entry.missing),
    relinked: hydrated.flatMap((entry: HydratedArmy) => entry.relinked),
  };
};

/** One stored army, hydrated the same way as `hydrateArmies` (the import step, 6.19e). */
export const hydrateArmy = async (
  stored: StoredArmy,
  load: RosterLoad = loadRoster
): Promise<Omit<HydrationResult, 'armies'> & { army: Army }> => {
  const { armies, ...rest } = await hydrateArmies([stored], load);
  return { army: armies[0], ...rest };
};

// ---------------------------------------------------------------------------
// Legacy (full-copy) armies -> stored
// ---------------------------------------------------------------------------

/**
 * Converts a legacy army (full unit copies, as `parseStoredArmies` returns it) to the stored
 * form (design 3a). Per unit: `datasheetId` is the unit's own when set (6.19a onwards), else the
 * instance id without its uniqueness suffix (`stripUniqueSuffix`), else the raw id; `roster` is the
 * unit's own, else its `faction` when that is a loadable roster, else the army's roster
 * (`getRosterName`). A datasheet whose id changed since is re-linked by name at hydration.
 */
export const legacyArmyToStored = (army: Army): StoredArmy => {
  const armyRoster: string = getRosterName(army.faction, army.subFaction);
  return storeArmy(army, (unit: Unit): StoredUnit => {
    const roster: string =
      typeof unit.roster === 'string'
        ? unit.roster
        : isKnownRoster(unit.faction)
          ? unit.faction
          : armyRoster;
    return buildStoredUnit(unit, datasheetIdOf(unit), roster);
  });
};

// ---------------------------------------------------------------------------
// Did every choice carry over? (design 3a, owner Q3)
// ---------------------------------------------------------------------------

export type ChoiceLossKind =
  /** An army detail (name, faction, sub-faction, detachment, points limit) differs. */
  | 'army-details'
  /** The unit's roster loaded but its datasheet was not found. */
  | 'datasheet-missing'
  /** The unit's roster could not be loaded, so its choices could not be checked. */
  | 'roster-unavailable'
  | 'model-counts'
  | 'options'
  /** A wargear pick whose model group or option the datasheet no longer has. */
  | 'wargear'
  | 'warlord'
  /** The unit has no counterpart in the hydrated army. */
  | 'unit-lost';

export interface ChoiceLoss {
  armyId: string;
  armyName: string;
  /** The unit's name, or null for an army detail. */
  unitName: string | null;
  kind: ChoiceLossKind;
  /** A short sentence for a notice, e.g. "its datasheet was not found". */
  reason: string;
}

const totalModels = (counts: Record<string, number>): number =>
  Object.values(counts).reduce((sum: number, n: number) => sum + (Number.isFinite(n) ? n : 0), 0);

const ARMY_DETAIL_FIELDS = [
  'armyName',
  'faction',
  'subFaction',
  'detachment',
  'source',
  'points',
] as const;

/**
 * The name of the option `id` on a legacy unit, or the id itself. The legacy unit comes from old
 * storage text, so its `options` may not be a list of records: never assume it is.
 */
const legacyOptionName = (legacy: Unit, id: string): string => {
  const options: unknown = legacy.options;
  const found: unknown = Array.isArray(options)
    ? options.find((option: unknown) => isRecord(option) && option.id === id)
    : undefined;
  return isRecord(found) && typeof found.name === 'string' ? found.name : id;
};

/** How many (model group, option) picks `before` has that `after` lacks (counts are not compared). */
const countLostWargear = (before: unknown, after: unknown): number => {
  if (!isRecord(before)) return 0;
  let lost = 0;
  Object.entries(before).forEach(([groupId, counts]) => {
    if (!isRecord(counts)) return;
    const kept: unknown = isRecord(after)
      ? Object.getOwnPropertyDescriptor(after, groupId)?.value
      : undefined;
    Object.keys(counts).forEach((optionId: string) => {
      const found = isRecord(kept) && Object.prototype.hasOwnProperty.call(kept, optionId);
      if (!found) lost += 1;
    });
  });
  return lost;
};

/** Compares one legacy unit with its hydrated counterpart. Prices are not choices and are not compared. */
const compareUnitChoices = (
  legacy: Unit,
  hydrated: Unit | undefined,
  failedRosters: readonly string[],
  at: { armyId: string; armyName: string }
): ChoiceLoss[] => {
  const loss = (kind: ChoiceLossKind, reason: string): ChoiceLoss => ({
    ...at,
    unitName: legacy.name,
    kind,
    reason,
  });
  if (hydrated === undefined) return [loss('unit-lost', 'the unit did not carry over')];
  if (hydrated.missingDatasheet === true) {
    return failedRosters.includes(hydrated.roster ?? '')
      ? [loss('roster-unavailable', `the ${hydrated.roster ?? ''} data could not be loaded`)]
      : [loss('datasheet-missing', 'its datasheet was not found')];
  }
  const losses: ChoiceLoss[] = [];
  const before: Record<string, number> | undefined = toCounts(legacy.composition);
  if (before !== undefined && Object.keys(before).length > 0) {
    const after: Record<string, number> = toCounts(hydrated.composition) ?? {};
    if (!compositionsMatch(before, after)) {
      losses.push(
        loss(
          'model-counts',
          `its model counts changed (${totalModels(before)} to ${totalModels(after)} models)`
        )
      );
    }
  }
  const kept = new Set<string>(hydrated.selectedOptions ?? []);
  const gone: string[] = (Array.isArray(legacy.selectedOptions) ? legacy.selectedOptions : [])
    .filter((id: unknown): id is string => typeof id === 'string' && !kept.has(id))
    .map((id: string) => legacyOptionName(legacy, id));
  if (gone.length > 0) losses.push(loss('options', `no longer available: ${gone.join(', ')}`));
  const goneWargear: number = countLostWargear(legacy.wargear, hydrated.wargear);
  if (goneWargear > 0) {
    losses.push(
      loss(
        'wargear',
        `${goneWargear} wargear ${goneWargear === 1 ? 'choice is' : 'choices are'} no longer available and went back to the default`
      )
    );
  }
  if (legacy.isWarlord === true && hydrated.isWarlord !== true) {
    losses.push(loss('warlord', 'it is no longer the Warlord'));
  }
  return losses;
};

/**
 * Did every choice of a legacy army carry over to its hydrated form? Returns what did not, as a
 * list for a notice; empty means yes. Checks only the army's own choices, never datasheet text or
 * prices: the army details are the same, and per unit its datasheet was found, its model counts
 * are equal (zero counts ignored), every selected option still exists and the Warlord is kept.
 * Units are paired by category and position, which hydration preserves. `failedRosters` is the
 * `HydrationResult` field: a stub from a failed roster is reported as unavailable, not missing.
 */
export const compareArmyChoices = (
  legacy: Army,
  hydrated: Army,
  failedRosters: readonly string[] = []
): ChoiceLoss[] => {
  const at = { armyId: hydrated.id, armyName: legacy.armyName };
  const losses: ChoiceLoss[] = [];
  const changed: string[] = ARMY_DETAIL_FIELDS.filter((field) => legacy[field] !== hydrated[field]);
  if (changed.length > 0) {
    losses.push({
      ...at,
      unitName: null,
      kind: 'army-details',
      reason: `army details changed (${changed.join(', ')})`,
    });
  }
  CATEGORIES.forEach((category: UnitCategory) => {
    legacy[category].forEach((unit: Unit, position: number) => {
      losses.push(...compareUnitChoices(unit, hydrated[category][position], failedRosters, at));
    });
  });
  return losses;
};
