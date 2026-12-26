export type GamePhase = 'Command' | 'Movement' | 'Shooting' | 'Charge' | 'Fight';

export interface DetachmentBonus {
  validationKeys: string[];
  name: string;
  description: string;
  phase: GamePhase[];
}

/** The Warhammer 40,000 edition an army is built for. */
export type ArmyEdition = '10th' | '11th';

export interface Army {
  id: string; // stable, unique within the list; set on create, import and load (see `armyId.ts`)
  armyName: string;
  edition: ArmyEdition; // set on create; an edit never changes it
  faction: string;
  subFaction?: string; // e.g. 'Blood Angels' under 'Space Marines'
  detachment: string;
  /** Optional plain-text note; omitted when blank. */
  note?: string;
  points: number;
  characters: Unit[]; // HQ units
  battleline: Unit[]; // TROOPS units
  dedicatedTransports: Unit[]; // DEDICATED_TRANSPORT units
  otherDatasheets: Unit[]; // ELITES and other units
  alliedUnits: Unit[]; // Allied units
}

/**
 * One characteristic of a statline or weapon: a number, a printed text ('20+', 'D6+1', '-' for
 * "does not apply"), or null when the sources don't settle it (unknown). 11th-edition rolls are
 * numbers without the '+'. Shown with `formatCharacteristic` (src/utils/characteristics.ts).
 */
export type Characteristic = number | string | null;

/** A rule of a unit with its text. */
export interface Ability {
  name: string;
  description: string;
  phase?: GamePhase[];
}

interface UnitStats {
  movement: Characteristic;
  toughness: Characteristic;
  save: Characteristic; // 10th data: "3+"; 11th data: the plain number of the roll
  wounds: Characteristic;
  leadership: Characteristic; // 10th data: "7+"; 11th data: the plain number of the roll
  objectiveControl: Characteristic;
  /** 11th: the invulnerable save roll. Absent (or '-') when there is none; null when unknown. */
  invulnerableSave?: Characteristic;
  /** 11th: when the invulnerable save applies, as printed. Absent when it always does. */
  invulnerableSaveCondition?: string;
}

interface UnitOption {
  id: string;
  name: string;
  points: number;
}

interface Weapon {
  id: string;
  name: string;
  /** 10th data only: a weapon without it is read as 11th data (profiles grouped by `profileGroup`). */
  type?: 'Pistol' | 'Assault' | 'Rapid Fire' | 'Heavy' | 'Melee' | 'Grenade';
  /** 11th: the name shared by the profiles of one weapon, e.g. "Glaive" for "Glaive - Strike". */
  profileGroup?: string;
  range: Characteristic; // A distance, or 'Melee'
  attacks: Characteristic; // Can be "D6", "2D6", etc.
  ballisticSkill?: Characteristic; // For ranged weapons; 11th omits it when there is no roll to hit
  weaponSkill?: Characteristic; // For melee weapons
  strength: Characteristic;
  armourPenetration: Characteristic;
  damage: Characteristic; // Can be "D3", "D6", etc.
  abilities: string[]; // Ability tags, e.g. "Rapid Fire 1"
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
 * What a pick of a [Crucible] character does to its datasheet (task 20.20). Read only by
 * `resolveUnit` and `describePickChanges` (src/utils/resolveUnit.ts); it never decides what can
 * be picked (`limitModifiers` do that).
 */
export interface PickEffect {
  /** Added to the unit's abilities; one with the same name replaces it (the sheet's "Leader"). */
  abilities?: Ability[];
  /** Names of the unit's abilities the pick takes away, before `abilities` are added. */
  removeAbilities?: string[];
  /** Characteristics the pick replaces (invulnerable save included), applied first. */
  set?: Partial<UnitStats>;
  /** Characteristics the pick raises, applied after every `set`. */
  add?: Partial<Record<'movement' | 'toughness' | 'wounds', number>>;
  /** Weapon profiles (`Unit.weapons` ids) the pick puts on the sheet. */
  weaponIds?: string[];
  /** Shown only. */
  keywords?: { add?: string[]; remove?: string[] };
}

/** A price for every copy of a weapon beyond the free ones (task 20.20). */
export interface WeaponStep {
  /** Choice groups of the ModelGroup whose copies count. Priced items in them are not counted. */
  groupIds: string[];
  free: number;
  points: number; // each copy beyond `free`, per model
}

/** What the held picks of a [Crucible] character changed, for the stats card (`describePickChanges`). */
export interface PickChanges {
  /** Characteristics that differ from the datasheet's on some statline. */
  characteristics: (keyof UnitStats)[];
  /** Names of the held picks that change one of them, in data order, each once. */
  changedBy: string[];
  keywordsGained: string[];
  keywordsLost: string[];
}

/** One statline of the stats card; no `label` when it stands for the whole unit. */
export interface Statline {
  key: string;
  label?: string;
  stats: UnitStats;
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
  effect?: PickEffect; // [Crucible] picks only: what holding it does to the datasheet
  armyMax?: number; // Most copies of this item, by name, in one army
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
  defaultOptionIds: string[]; // options selected by default, one copy per listing (an id listed twice is two copies): BSData's default entry, any entry with `defaultAmount` >= 1, or the printed start (`scripts/bsdata/startingLoadouts.ts`); [] when none is known (BSData names no valid default: a dangling or foreign id, or "none")
  replaces?: string[]; // equippedWargear ids this group's default option(s) stand in for; set whenever the group has a known default, including a group with one option (a counter)
  perModels?: number; // when set, `max` applies once per this many models in the unit
  limitModifiers?: LimitModifier[]; // Modifiers of this group's `min` / `max`; omitted when none
}

/**
 * One distinct model type within a Unit (e.g. "Infernus Sergeant" vs
 * "Infernus Marine"). A Unit is composed of one or more ModelGroups.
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
  weaponStep?: WeaponStep; // [Crucible] only: the price of weapons beyond the free ones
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

/**
 * The price table for some of the copies of a datasheet in one army (11th edition): the price can
 * depend on whether this is the 1st, 2nd, ... unit of its kind.
 */
export interface CopyPointBracket {
  minCopy: number; // First copy the table prices, counted from 1
  maxCopy?: number; // Last copy it prices; absent when it has no upper end ("2nd +")
  pointTiers: UnitPointTier[];
}

/** A unit that a Leader or Support unit can join (11th edition). */
export interface AttachTarget {
  name: string; // As printed
  targetId: string | null; // Datasheet id in its own faction; null when the name matched no unit
  targetFaction: string | null; // The faction of that datasheet; null with `targetId`
}

interface Unit {
  id: string;
  name: string;
  faction: string;
  role: UnitRole;
  basePoints: number; // Price of a unit with no `modelGroups`
  /** The statline shown for a unit with no `modelGroups`; a unit with them uses each group's `stats`. */
  stats: UnitStats;
  options: UnitOption[];
  weapons: Weapon[];
  abilities: (string | Ability)[];
  detachmentBonuses?: DetachmentBonus[];
  selectedOptions?: string[]; // Array of selected option IDs (for army units)
  totalPoints?: number; // Tier or base points + paid wargear + selected options (for army units)
  quantity?: number; // The single counter of a unit with no `modelGroups`
  composition?: Record<string, number>; // Army units: model count per ModelGroup id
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
   * Absent on catalogue datasheets.
   */
  datasheetId?: string;
  /**
   * Army units only (task 6.19a): the roster the datasheet came from (the `faction` the loader
   * stamped on it). Always set in memory; the stored form leaves it out when it is the army's own.
   */
  roster?: string;
  /**
   * Army units only (task 6.19c): set on a stand-in for a unit whose datasheet could not be found
   * (its roster loaded but no unit matched, or the roster failed to load). It has no stats or
   * price (0 points) and keeps the stored choices, so saving it gives back the stored record.
   */
  missingDatasheet?: true;
  /**
   * Datasheet only, never stored or exported: a [Crucible] character, whose statline, abilities
   * and weapons follow its picks (`resolveUnit`, task 20.20).
   */
  crucible?: boolean;
  /**
   * Datasheet only, never stored or exported: a model that only appears during a game (a spore
   * mine another unit launches). The unit picker leaves it out; a roster keeps it, so a saved army
   * holding one still loads.
   */
  inPlayOnly?: boolean;

  // --- Task 6.4 schema: per-model-group composition ---
  modelGroups?: Record<string, ModelGroup>; // Distinct model types making up this unit, keyed by ModelGroup id
  pointTiers?: UnitPointTier[]; // Valid ModelGroup-count combinations and their total points

  // --- 11th edition datasheet fields (from the data, never stored) ---
  copyPointTiers?: CopyPointBracket[]; // Prices that depend on which copy the unit is
  wargearPoints?: Record<string, number>; // Price per copy of a paid item, by item key; every copy carried is charged
  leaderTargets?: AttachTarget[]; // Units this one can join as their Leader
  supportTargets?: AttachTarget[]; // Units this one can join as their Support
  isLegends?: boolean; // A Legends datasheet
}

export type { Unit, UnitRole, UnitStats, UnitOption, Weapon };
