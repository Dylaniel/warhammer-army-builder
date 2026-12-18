export type GamePhase = 'Command' | 'Movement' | 'Shooting' | 'Charge' | 'Fight';

export interface DetachmentBonus {
  validationKeys: string[];
  name: string;
  description: string;
  phase: GamePhase[];
}

export interface Army {
  id: string; // stable, unique within the list; set on create, import and load (see `armyId.ts`)
  armyName: string;
  faction: string;
  subFaction?: string; // e.g. 'Blood Angels' under 'Space Marines'
  detachment: string;
  /** Optional plain-text creator or event name (no accounts); omitted when blank. */
  source?: string;
  points: number;
  characters: Unit[]; // HQ units
  battleline: Unit[]; // TROOPS units
  dedicatedTransports: Unit[]; // DEDICATED_TRANSPORT units
  otherDatasheets: Unit[]; // ELITES and other units
  alliedUnits: Unit[]; // Allied units
}

interface UnitStats {
  movement: number;
  toughness: number;
  save: number | string; // Can be 3 or "3+" for roll requirements
  wounds: number;
  leadership: number | string; // Can be 7 or "7+" for roll requirements
  objectiveControl: number;
}

interface UnitOption {
  id: string;
  name: string;
  points: number;
}

interface Weapon {
  id: string;
  name: string;
  type: 'Pistol' | 'Assault' | 'Rapid Fire' | 'Heavy' | 'Melee' | 'Grenade';
  range: number | 'Melee';
  attacks: number | string; // Can be "D6", "2D6", etc.
  ballisticSkill?: number; // For ranged weapons
  weaponSkill?: number; // For melee weapons
  strength: number;
  armourPenetration: number;
  damage: number | string; // Can be "D3", "D6", etc.
  abilities: string[];
  detachmentBonuses?: DetachmentBonus[];
}

type UnitRole =
  | 'HQ'
  | 'TROOPS'
  | 'ELITES'
  | 'FAST_ATTACK'
  | 'HEAVY_SUPPORT'
  | 'FLYER'
  | 'DEDICATED_TRANSPORT';

/**
 * @deprecated Legacy per-profile schema retained for history (pre Task 6.4).
 * No unit in src/data/factions-v2 populates this at runtime. Superseded by
 * `ModelGroup` / `UnitPointTier`. Kept in the codebase intentionally so the
 * migration path and prior data shape remain visible.
 */
export interface Profile {
  name: string;
  stats: UnitStats;
  minQuantity: number; // e.g., 1 for a Sergeant, 4 for standard troops
  maxQuantity: number; // e.g., 1 for a Sergeant, 9 for standard troops
  equippedWeapons?: string[]; // Array of weapon IDs/Names assigned specifically to this profile
}

/**
 * What a limit rule counts (task 6.9c). Ids are the unit's own: ModelGroup ids (the keys of
 * `modelGroups`), WargearChoiceGroup ids and WargearOption ids, which are unique within a
 * ModelGroup. Counts come from the unit's state: the model count per ModelGroup and, per
 * ModelGroup, how many models took each option (see `src/utils/wargearLimits.ts`).
 */
export type LimitCount =
  /** Models in the unit: the listed ModelGroups, or all of them when `modelGroupIds` is absent. */
  | { kind: 'models'; modelGroupIds?: string[] }
  /** Models that took the option, summed over the refs (the same item in several ModelGroups). */
  | { kind: 'option'; refs: { modelGroupId: string; optionId: string }[] }
  /** Picks made in the choice group: the sum of its options' counts. */
  | { kind: 'group'; refs: { modelGroupId: string; groupId: string }[] };

/** One comparison of a count with a number. */
export interface LimitTest {
  count: LimitCount;
  op: 'atLeast' | 'atMost' | 'greaterThan' | 'lessThan' | 'equalTo' | 'notEqualTo';
  value: number;
}

/** A condition: one test, or tests combined with AND (`all`) or OR (`any`). */
export type LimitWhen = LimitTest | { all: LimitWhen[] } | { any: LimitWhen[] };

/**
 * A BSData modifier that changes a limit of the entry it sits on, read from the source (task 6.9c).
 * Applied in array order to the limit's base value: `set` replaces it, `add` adds `value`
 * (negative for a BSData decrement), times the `perCount` count when present. Skipped when `when`
 * is false; absent `when` means always. Evaluate with `effectiveLimit` (src/utils/wargearLimits.ts).
 */
export interface LimitModifier {
  /**
   * Which limit it changes: `min` / `max` of the owner (a ModelGroup's `minQuantity` /
   * `maxQuantity`, a choice group's `min` / `max`, an option's own `min` (base 0 when absent) /
   * `max`), or `unitMax` (an option's cap across the whole unit).
   */
  field: 'min' | 'max' | 'unitMax';
  op: 'set' | 'add';
  value: number;
  when?: LimitWhen;
  /** `add` only: `value` is added once per counted selection (a BSData `repeat` with step 1). */
  perCount?: LimitCount;
}

/**
 * A single wargear swap/addition available to a specific ModelGroup.
 */
export interface WargearOption {
  id: string;
  description: string; // e.g., "Replace bolt rifle with power fist"
  exclusiveWith?: string[]; // Prevents conflicting selections
  name?: string; // Display name of the item chosen, e.g. "Combi-weapon" (always set on generated options)
  groupId?: string; // id of the WargearChoiceGroup (in the same ModelGroup.wargearGroups) this option belongs to
  max?: number; // Cap on this one option when tighter than its group's (only set inside pick-N groups), and whenever a BSData modifier changes the option's own max (then it is that constraint's base value, so `limitModifiers` can add to it)
  unitMax?: number; // BSData's plain `max` with scope="unit" (or the unit's own id): most copies of this option across the whole unit, whatever the per-model group max. This is the base value: `limitModifiers` may raise or lower it with the model count or other choices (evaluate with `effectiveLimit`). Absent when BSData sets none. Roster-, model- and other-entry-scoped caps are not expressed (see src/data/README.md)
  limitModifiers?: LimitModifier[]; // Modifiers of this option's `min` / `max` / `unitMax`; omitted when none
}

/**
 * One BSData selection slot of a model: a pick-one / pick-N group ("Weapon 1",
 * "Replace Pistol"), or a single optional addition (a group of exactly one
 * option). Two slots that offer the same weapon (Chimera hull and turret) are
 * two separate groups.
 */
export interface WargearChoiceGroup {
  id: string; // unique within the ModelGroup
  name: string; // BSData group name, or the item's name for a one-option group
  min: number; // selections required per model (0 if none)
  max: number | null; // selections allowed per model; null = no cap; 0 = not selectable unless a BSData modifier enables it (see `limitModifiers`)
  defaultOptionIds: string[]; // options selected by default, one copy each: BSData's default entry and any entry with `defaultAmount` >= 1; [] when BSData names no valid default (a dangling or foreign id, or "none")
  replaces?: string[]; // equippedWargear ids this group's default option(s) stand in for; set whenever the group has a known default, including a group with one option (a counter)
  perModels?: number; // when set, `max` applies once per this many models in the unit
  limitModifiers?: LimitModifier[]; // Modifiers of this group's `min` / `max`; omitted when none
}

/**
 * One distinct model type within a Unit (e.g. "Infernus Sergeant" vs
 * "Infernus Marine"). A Unit is composed of one or more ModelGroups.
 * This is the 10th-edition-accurate replacement for the legacy `Profile`.
 */
export interface ModelGroup {
  id: string; // kebab-case, unique within the unit, e.g. "infernus-sergeant"
  name: string; // e.g., "Infernus Sergeant"
  category: 'leader' | 'follower'; // Explicitly distinguishes leader vs base minis
  stats: UnitStats;
  minQuantity: number; // e.g., 1 (for sergeant) or 4 (for base marines)
  maxQuantity: number; // e.g., 1 (for sergeant) or 9 (for base marines)
  availableOptions: WargearOption[]; // Wargear options specific to this model type; [] valid, never omit
  equippedWargear: string[]; // Selected loadout IDs for this group; [] valid, never omit
  wargearGroups?: WargearChoiceGroup[]; // Choice slots behind availableOptions; omitted when there are none
  wargearNames?: Record<string, string>; // equippedWargear id -> display name; omitted when nothing is equipped
  limitModifiers?: LimitModifier[]; // Modifiers of `minQuantity` / `maxQuantity` (field min / max), e.g. one more special weapon at 10 models; omitted when none
  /**
   * The model type this group belongs to (task 8.02). BSData builds one ModelGroup per loadout
   * entry ("Sternguard Veteran w/ Bolt Rifle", "... w/ Special Weapon"); the groups that are one
   * model on the printed datasheet share a `typeId`. Unique per type within the unit (a slug of
   * `typeName`, suffixed `-2` on a clash) and identical for every member of the type. Set by the
   * parser on every group of the generated data; absent on fixtures and old data, which a reader
   * treats as "each group is its own type". Not related to BSData's profile attribute `typeName`.
   */
  typeId?: string;
  /** Display name of the model type, the same for every member ("Sternguard Veteran"). See `typeId`. */
  typeName?: string;
}

/**
 * A valid combination of ModelGroup counts and the total points cost for
 * that exact configuration. Points in 10th edition are strictly tier-based
 * by total composition, never computed per-model.
 */
export interface UnitPointTier {
  composition: Record<string, number>; // Maps modelGroup id to count
  points: number; // Total points for this exact configuration
}

interface Unit {
  id: string;
  name: string;
  faction: string;
  role: UnitRole;
  basePoints: number; // Legacy fallback points
  /**
   * @deprecated Legacy tiered points keyed by raw model count. Superseded by
   * `pointTiers` (keyed by per-ModelGroup composition). Retained for history.
   */
  pointsTiers?: { models: number; points: number }[];
  /**
   * @deprecated Legacy flat statline fallback, used only when `modelGroups`
   * is absent. Superseded by per-ModelGroup `stats`.
   */
  stats: UnitStats;
  /**
   * @deprecated 10th edition explicit model profiles, superseded by
   * `modelGroups`. No production data populates this field anymore.
   */
  profiles?: Profile[];
  options: UnitOption[];
  weapons: Weapon[];
  abilities: (string | { name: string; description: string; phase?: GamePhase[] })[];
  detachmentBonuses?: DetachmentBonus[];
  selectedOptions?: string[]; // Array of selected option IDs (for army units)
  totalPoints?: number; // Base points + selected options (for army units)
  quantity?: number; // Legacy single-counter fallback
  /**
   * @deprecated Legacy composition keyed by Profile `name`. Superseded by
   * the `composition` semantics implied by `pointTiers` (keyed by
   * ModelGroup id). Armies persisted before Task 6.4 may still have this
   * shape in `localStorage`; consumers must normalize defensively.
   */
  composition?: Record<string, number>; // Dictionary mapping Profile name -> current active quantity
  isWarlord?: boolean; // Indicates if this unit is the army's Warlord (for army units)
  /**
   * Army units only (task 6.9b): the wargear the user chose beyond the defaults, per ModelGroup id,
   * per option id, how many models took the option. Omitted when empty; zero counts are not kept.
   * Defaults are derived from the datasheet and the model counts, never stored (see
   * `src/utils/wargearSelection.ts`).
   */
  wargear?: Record<string, Record<string, number>>;
  /**
   * Army units only (task 6.19a): the catalogue datasheet id this unit was created from. `id`
   * is replaced by a fresh instance id when a unit joins an army, so this keeps the original.
   * Absent on armies saved or imported before 6.19a.
   */
  datasheetId?: string;
  /** Army units only (task 6.19a): the roster the datasheet came from (the `faction` the loader stamped on it). */
  roster?: string;
  /**
   * Army units only (task 6.19c): set on a stand-in for a unit whose datasheet could not be found
   * (its roster loaded but no unit matched, or the roster failed to load). It has no stats or
   * price (0 points) and keeps the stored choices, so saving it gives back the stored record.
   */
  missingDatasheet?: true;

  // --- Task 6.4 schema: per-model-group composition ---
  modelGroups?: Record<string, ModelGroup>; // Distinct model types making up this unit, keyed by ModelGroup id
  pointTiers?: UnitPointTier[]; // Valid ModelGroup-count combinations and their total points
}

export type { Unit, UnitRole, UnitStats, UnitOption, Weapon };
