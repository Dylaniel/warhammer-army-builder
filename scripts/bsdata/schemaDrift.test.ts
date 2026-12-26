/**
 * Keeps `src/data/unit.schema.json` in step with `src/types/army.ts`. Each record below names every
 * field of one object shape and whether it is required; type-check fails when a record and its type
 * differ, and the tests compare the records with the schema. A shape or union branch added on
 * either side needs a record here. 'army' marks fields only a unit in an army has.
 * The schema describes the 10th-edition faction files: fields only 11th-edition data has are
 * omitted by name below, and `Weapon.type`, optional for 11th, stays required.
 * (`wargearPoints` and the invulnerable save are in both: the 10th data's [Crucible] characters
 * carry them.)
 */
import fs from 'node:fs';
import { describe, expect, it } from 'vitest';

import type {
  Ability,
  Characteristic,
  DetachmentBonus,
  GamePhase,
  LimitCount,
  LimitModifier,
  LimitTest,
  LimitWhen,
  ModelGroup,
  PickEffect,
  Unit,
  UnitOption,
  UnitPointTier,
  UnitRole,
  UnitStats,
  Weapon,
  WargearChoiceGroup,
  WargearOption,
  WeaponStep,
} from '../../src/types/army';
import { SCHEMA_FILE } from './schema';

/** Every key of every member of a union (`keyof` alone gives only the shared ones). */
type AllKeys<T> = T extends unknown ? keyof T : never;
/** 'required' only for a key that every member of T has and requires. */
type Presence<T, K> = K extends keyof T
  ? Record<never, never> extends Pick<T, K>
    ? 'optional' | 'army'
    : 'required'
  : 'optional' | 'army';
type Fields<T> = { [K in AllKeys<T>]: Presence<T, K> };

type TenthUnit = Omit<Unit, 'copyPointTiers' | 'leaderTargets' | 'supportTargets' | 'isLegends'>;
type TenthWeapon = Omit<Weapon, 'profileGroup'> & Required<Pick<Weapon, 'type'>>;

type AbilityEntry = Unit['abilities'][number];
type ModelsCount = Extract<LimitCount, { kind: 'models' }>;
type OptionCount = Extract<LimitCount, { kind: 'option' }>;
type GroupCount = Extract<LimitCount, { kind: 'group' }>;
type TestWhen = Extract<LimitWhen, { count: unknown }>;
type AllWhen = Extract<LimitWhen, { all: unknown }>;
type AnyWhen = Extract<LimitWhen, { any: unknown }>;

/** Fails type-check when a union gains a member that none of the types above picks up. */
const noUnlistedMember: [
  Exclude<AbilityEntry, string | Ability>,
  Exclude<LimitCount, ModelsCount | OptionCount | GroupCount>,
  Exclude<LimitWhen, TestWhen | AllWhen | AnyWhen>,
] extends [never, never, never]
  ? true
  : false = true;

/** Normalized representation of a schema property/value type, independent of `$ref` indirection. */
type ValueSpec =
  | { kind: 'string' }
  | { kind: 'integer' }
  | { kind: 'integerOrNull' }
  | { kind: 'boolean' }
  | { kind: 'const'; value: string }
  | { kind: 'enum'; values: readonly string[] }
  | { kind: 'array'; items: ValueSpec }
  | { kind: 'record'; values: ValueSpec }
  | { kind: 'ref'; name: string }
  | { kind: 'anyOf'; branches: readonly ValueSpec[] };

const sString = { kind: 'string' } as const;
const sInt = { kind: 'integer' } as const;
const sIntOrNull = { kind: 'integerOrNull' } as const;
const sBool = { kind: 'boolean' } as const;
const sConst = <const V extends string>(value: V) => ({ kind: 'const', value }) as const;
const sEnum = <const V extends readonly string[]>(values: V) => ({ kind: 'enum', values }) as const;
const sArray = <const I extends ValueSpec>(items: I) => ({ kind: 'array', items }) as const;
const sRecord = <const V extends ValueSpec>(values: V) => ({ kind: 'record', values }) as const;
const sRef = <const N extends keyof RefTypeMap>(name: N) => ({ kind: 'ref', name }) as const;
const sAnyOf = <const B extends readonly ValueSpec[]>(branches: B) =>
  ({ kind: 'anyOf', branches }) as const;

interface RefTypeMap {
  unit: TenthUnit;
  modelGroup: ModelGroup;
  wargearOption: WargearOption;
  pickEffect: PickEffect;
  statChange: NonNullable<PickEffect['set']>;
  statRaise: NonNullable<PickEffect['add']>;
  keywordChange: NonNullable<PickEffect['keywords']>;
  weaponStep: WeaponStep;
  choiceGroup: WargearChoiceGroup;
  limitModifier: LimitModifier;
  condition: LimitWhen;
  limitTest: LimitTest;
  limitCount: LimitCount;
  pointTier: UnitPointTier;
  weapon: TenthWeapon;
  ability: AbilityEntry;
  abilityObject: Ability;
  stats: UnitStats;
  unitOption: UnitOption;
  detachmentBonus: DetachmentBonus;
  gamePhase: GamePhase;
  diceValue: number | string;
  rollValue: number | string;
}

type TsOf<S> = S extends { kind: 'string' }
  ? string
  : S extends { kind: 'integer' }
    ? number
    : S extends { kind: 'integerOrNull' }
      ? number | null
      : S extends { kind: 'boolean' }
        ? boolean
        : S extends { kind: 'const'; value: infer V }
          ? V
          : S extends { kind: 'enum'; values: readonly (infer E)[] }
            ? E
            : S extends { kind: 'array'; items: infer I }
              ? TsOf<I>[]
              : S extends { kind: 'record'; values: infer V }
                ? Record<string, TsOf<V>>
                : S extends { kind: 'ref'; name: infer N extends keyof RefTypeMap }
                  ? RefTypeMap[N]
                  : S extends { kind: 'anyOf'; branches: readonly (infer B)[] }
                    ? TsOf<B>
                    : never;

type Equal<A, B> =
  (<G>() => G extends A ? 1 : 2) extends <G>() => G extends B ? 1 : 2 ? true : false;

/**
 * Compile-time proof that a shape's `ValueSpec` map matches `T` for every non-army property.
 * `Characteristic` fields (`number | string | null` shared with 11th) are checked via `Overrides`
 * to guarantee their narrowed 10th-edition type is still assignable to `Characteristic`.
 */
type ValueMap<T, ArmyKeys extends keyof T = never> = {
  [K in Exclude<keyof T, ArmyKeys>]-?: ValueSpec;
};

type VerifySpecs<
  T,
  ArmyKeys extends keyof T,
  S extends ValueMap<T, ArmyKeys>,
  Overrides extends Partial<Record<keyof T, unknown>> = Record<never, never>,
> = {
  [K in Exclude<keyof T, ArmyKeys>]: K extends keyof Overrides
    ? TsOf<S[K]> extends Exclude<T[K], undefined>
      ? Equal<TsOf<S[K]>, Overrides[K]>
      : ['mismatch-override', K]
    : Equal<TsOf<S[K]>, Exclude<T[K], undefined>>;
};

type AllTrue<M extends Record<string, unknown>> =
  {
    [K in keyof M]: M[K] extends true ? true : never;
  } extends Record<keyof M, true>
    ? true
    : false;

const unit: Fields<TenthUnit> = {
  id: 'required',
  name: 'required',
  faction: 'required',
  role: 'required',
  basePoints: 'required',
  stats: 'required',
  options: 'required',
  weapons: 'required',
  abilities: 'required',
  detachmentBonuses: 'optional',
  selectedOptions: 'army',
  totalPoints: 'army',
  quantity: 'army',
  composition: 'army',
  isWarlord: 'army',
  wargear: 'army',
  datasheetId: 'army',
  roster: 'army',
  missingDatasheet: 'army',
  modelGroups: 'optional',
  pointTiers: 'optional',
  wargearPoints: 'optional',
  crucible: 'optional',
  inPlayOnly: 'optional',
};
const modelGroup: Fields<ModelGroup> = {
  id: 'required',
  name: 'required',
  category: 'required',
  stats: 'required',
  minQuantity: 'required',
  maxQuantity: 'required',
  availableOptions: 'required',
  equippedWargear: 'required',
  wargearGroups: 'optional',
  wargearNames: 'optional',
  limitModifiers: 'optional',
  typeId: 'optional',
  typeName: 'optional',
  weaponStep: 'optional',
};
const wargearOption: Fields<WargearOption> = {
  id: 'required',
  description: 'required',
  exclusiveWith: 'optional',
  name: 'optional',
  groupId: 'optional',
  max: 'optional',
  unitMax: 'optional',
  limitModifiers: 'optional',
  effect: 'optional',
  armyMax: 'optional',
};
const pickEffect: Fields<PickEffect> = {
  abilities: 'optional',
  removeAbilities: 'optional',
  set: 'optional',
  add: 'optional',
  weaponIds: 'optional',
  keywords: 'optional',
};
const statChange: Fields<NonNullable<PickEffect['set']>> = {
  movement: 'optional',
  toughness: 'optional',
  save: 'optional',
  wounds: 'optional',
  leadership: 'optional',
  objectiveControl: 'optional',
  invulnerableSave: 'optional',
  invulnerableSaveCondition: 'optional',
};
const statRaise: Fields<NonNullable<PickEffect['add']>> = {
  movement: 'optional',
  toughness: 'optional',
  wounds: 'optional',
};
const keywordChange: Fields<NonNullable<PickEffect['keywords']>> = {
  add: 'optional',
  remove: 'optional',
};
const weaponStep: Fields<WeaponStep> = {
  groupIds: 'required',
  free: 'required',
  points: 'required',
};
const choiceGroup: Fields<WargearChoiceGroup> = {
  id: 'required',
  name: 'required',
  min: 'required',
  max: 'required',
  defaultOptionIds: 'required',
  replaces: 'optional',
  perModels: 'optional',
  limitModifiers: 'optional',
};
const pointTier: Fields<UnitPointTier> = {
  composition: 'required',
  points: 'required',
};
const limitModifier: Fields<LimitModifier> = {
  field: 'required',
  op: 'required',
  value: 'required',
  when: 'optional',
  perCount: 'optional',
};
const limitTest: Fields<TestWhen> = {
  count: 'required',
  op: 'required',
  value: 'required',
};
const weapon: Fields<TenthWeapon> = {
  id: 'required',
  name: 'required',
  type: 'required',
  range: 'required',
  attacks: 'required',
  ballisticSkill: 'optional',
  weaponSkill: 'optional',
  strength: 'required',
  armourPenetration: 'required',
  damage: 'required',
  abilities: 'required',
  detachmentBonuses: 'optional',
};
const stats: Fields<UnitStats> = {
  movement: 'required',
  toughness: 'required',
  save: 'required',
  wounds: 'required',
  leadership: 'required',
  objectiveControl: 'required',
  invulnerableSave: 'optional',
  invulnerableSaveCondition: 'optional',
};
const unitOption: Fields<UnitOption> = {
  id: 'required',
  name: 'required',
  points: 'required',
};
const detachmentBonus: Fields<DetachmentBonus> = {
  validationKeys: 'required',
  name: 'required',
  description: 'required',
  phase: 'required',
};
const abilityObject: Fields<Ability> = {
  name: 'required',
  description: 'required',
  phase: 'optional',
};
const modelsCount: Fields<ModelsCount> = {
  kind: 'required',
  modelGroupIds: 'optional',
};
const optionCount: Fields<OptionCount> = {
  kind: 'required',
  refs: 'required',
};
const groupCount: Fields<GroupCount> = {
  kind: 'required',
  refs: 'required',
};
const optionRef: Fields<OptionCount['refs'][number]> = {
  modelGroupId: 'required',
  optionId: 'required',
};
const groupRef: Fields<GroupCount['refs'][number]> = {
  modelGroupId: 'required',
  groupId: 'required',
};
const allWhen: Fields<AllWhen> = {
  all: 'required',
};
const anyWhen: Fields<AnyWhen> = {
  any: 'required',
};

/** The record of every object shape, by its path under the schema's `definitions`. */
const shapes: Record<string, Record<string, 'required' | 'optional' | 'army'>> = {
  unit,
  modelGroup,
  wargearOption,
  pickEffect,
  statChange,
  statRaise,
  keywordChange,
  weaponStep,
  choiceGroup,
  limitModifier,
  'condition/anyOf/1': allWhen,
  'condition/anyOf/2': anyWhen,
  limitTest,
  'limitCount/anyOf/0': modelsCount,
  'limitCount/anyOf/1': optionCount,
  'limitCount/anyOf/1/properties/refs/items': optionRef,
  'limitCount/anyOf/2': groupCount,
  'limitCount/anyOf/2/properties/refs/items': groupRef,
  pointTier,
  weapon,
  abilityObject,
  stats,
  unitOption,
  detachmentBonus,
};

/** How many branches each union of the schema has, by path under `definitions`. */
const branches: Record<string, number> = {
  condition: 3,
  limitCount: 3,
  ability: 2,
  'weapon/properties/range': 2,
  diceValue: 2,
  rollValue: 2,
};

const unitTypes = {
  id: sString,
  name: sString,
  faction: sString,
  role: sEnum([
    'HQ',
    'TROOPS',
    'ELITES',
    'FAST_ATTACK',
    'HEAVY_SUPPORT',
    'FLYER',
    'DEDICATED_TRANSPORT',
  ]),
  basePoints: sInt,
  stats: sRef('stats'),
  options: sArray(sRef('unitOption')),
  weapons: sArray(sRef('weapon')),
  abilities: sArray(sRef('ability')),
  detachmentBonuses: sArray(sRef('detachmentBonus')),
  modelGroups: sRecord(sRef('modelGroup')),
  pointTiers: sArray(sRef('pointTier')),
  wargearPoints: sRecord(sInt),
  crucible: sBool,
  inPlayOnly: sBool,
} as const satisfies ValueMap<
  TenthUnit,
  | 'selectedOptions'
  | 'totalPoints'
  | 'quantity'
  | 'composition'
  | 'isWarlord'
  | 'wargear'
  | 'datasheetId'
  | 'roster'
  | 'missingDatasheet'
>;

const modelGroupTypes = {
  id: sString,
  name: sString,
  category: sEnum(['leader', 'follower']),
  stats: sRef('stats'),
  minQuantity: sInt,
  maxQuantity: sInt,
  availableOptions: sArray(sRef('wargearOption')),
  equippedWargear: sArray(sString),
  wargearGroups: sArray(sRef('choiceGroup')),
  wargearNames: sRecord(sString),
  limitModifiers: sArray(sRef('limitModifier')),
  typeId: sString,
  typeName: sString,
  weaponStep: sRef('weaponStep'),
} as const satisfies ValueMap<ModelGroup>;

const wargearOptionTypes = {
  id: sString,
  description: sString,
  exclusiveWith: sArray(sString),
  name: sString,
  groupId: sString,
  max: sInt,
  unitMax: sInt,
  limitModifiers: sArray(sRef('limitModifier')),
  effect: sRef('pickEffect'),
  armyMax: sInt,
} as const satisfies ValueMap<WargearOption>;

const pickEffectTypes = {
  abilities: sArray(sRef('abilityObject')),
  removeAbilities: sArray(sString),
  set: sRef('statChange'),
  add: sRef('statRaise'),
  weaponIds: sArray(sString),
  keywords: sRef('keywordChange'),
} as const satisfies ValueMap<PickEffect>;

const statChangeTypes = {
  movement: sInt,
  toughness: sInt,
  save: sRef('rollValue'),
  wounds: sInt,
  leadership: sRef('rollValue'),
  objectiveControl: sInt,
  invulnerableSave: sRef('rollValue'),
  invulnerableSaveCondition: sString,
} as const satisfies ValueMap<NonNullable<PickEffect['set']>>;

const statRaiseTypes = {
  movement: sInt,
  toughness: sInt,
  wounds: sInt,
} as const satisfies ValueMap<NonNullable<PickEffect['add']>>;

const keywordChangeTypes = {
  add: sArray(sString),
  remove: sArray(sString),
} as const satisfies ValueMap<NonNullable<PickEffect['keywords']>>;

const weaponStepTypes = {
  groupIds: sArray(sString),
  free: sInt,
  points: sInt,
} as const satisfies ValueMap<WeaponStep>;

const choiceGroupTypes = {
  id: sString,
  name: sString,
  min: sInt,
  max: sIntOrNull,
  defaultOptionIds: sArray(sString),
  replaces: sArray(sString),
  perModels: sInt,
  limitModifiers: sArray(sRef('limitModifier')),
} as const satisfies ValueMap<WargearChoiceGroup>;

const limitModifierTypes = {
  field: sEnum(['min', 'max', 'unitMax']),
  op: sEnum(['set', 'add']),
  value: sInt,
  when: sRef('condition'),
  perCount: sRef('limitCount'),
} as const satisfies ValueMap<LimitModifier>;

const limitTestTypes = {
  count: sRef('limitCount'),
  op: sEnum(['atLeast', 'atMost', 'greaterThan', 'lessThan', 'equalTo', 'notEqualTo']),
  value: sInt,
} as const satisfies ValueMap<LimitTest>;

const pointTierTypes = {
  composition: sRecord(sInt),
  points: sInt,
} as const satisfies ValueMap<UnitPointTier>;

const weaponTypes = {
  id: sString,
  name: sString,
  type: sEnum(['Pistol', 'Assault', 'Rapid Fire', 'Heavy', 'Melee', 'Grenade']),
  range: sAnyOf([sInt, sConst('Melee')]),
  attacks: sRef('diceValue'),
  ballisticSkill: sInt,
  weaponSkill: sInt,
  strength: sInt,
  armourPenetration: sInt,
  damage: sRef('diceValue'),
  abilities: sArray(sString),
  detachmentBonuses: sArray(sRef('detachmentBonus')),
} as const satisfies ValueMap<TenthWeapon>;

const statsTypes = {
  movement: sInt,
  toughness: sInt,
  save: sRef('rollValue'),
  wounds: sInt,
  leadership: sRef('rollValue'),
  objectiveControl: sInt,
  invulnerableSave: sRef('rollValue'),
  invulnerableSaveCondition: sString,
} as const satisfies ValueMap<UnitStats>;

const unitOptionTypes = {
  id: sString,
  name: sString,
  points: sInt,
} as const satisfies ValueMap<UnitOption>;

const detachmentBonusTypes = {
  validationKeys: sArray(sString),
  name: sString,
  description: sString,
  phase: sArray(sRef('gamePhase')),
} as const satisfies ValueMap<DetachmentBonus>;

const abilityObjectTypes = {
  name: sString,
  description: sString,
  phase: sArray(sRef('gamePhase')),
} as const satisfies ValueMap<Ability>;

const modelsCountTypes = {
  kind: sConst('models'),
  modelGroupIds: sArray(sString),
} as const satisfies ValueMap<ModelsCount>;

const optionCountTypes = {
  kind: sConst('option'),
  refs: sArray(sRef('limitCount' as never) as never), // checked inline at limitCount/anyOf/1/properties/refs/items
} as const;
void optionCountTypes;

const optionRefTypes = {
  modelGroupId: sString,
  optionId: sString,
} as const satisfies ValueMap<OptionCount['refs'][number]>;

const groupRefTypes = {
  modelGroupId: sString,
  groupId: sString,
} as const satisfies ValueMap<GroupCount['refs'][number]>;

const allWhenTypes = {
  all: sArray(sRef('condition')),
} as const satisfies ValueMap<AllWhen>;

const anyWhenTypes = {
  any: sArray(sRef('condition')),
} as const satisfies ValueMap<AnyWhen>;

const gamePhaseSpec = sEnum(['Command', 'Movement', 'Shooting', 'Charge', 'Fight']);

/** Compile-time proofs that every shape's specs (including enums and value types) match `army.ts`. */
type CharacteristicStatsOverrides = {
  movement: number;
  toughness: number;
  save: number | string;
  wounds: number;
  leadership: number | string;
  objectiveControl: number;
  invulnerableSave: number | string;
};
type CharacteristicWeaponOverrides = {
  range: number | 'Melee';
  attacks: number | string;
  ballisticSkill: number;
  weaponSkill: number;
  strength: number;
  armourPenetration: number;
  damage: number | string;
};
const _verifyTypes: [
  AllTrue<
    VerifySpecs<
      TenthUnit,
      | 'selectedOptions'
      | 'totalPoints'
      | 'quantity'
      | 'composition'
      | 'isWarlord'
      | 'wargear'
      | 'datasheetId'
      | 'roster'
      | 'missingDatasheet',
      typeof unitTypes
    >
  >,
  AllTrue<VerifySpecs<ModelGroup, never, typeof modelGroupTypes>>,
  AllTrue<VerifySpecs<WargearOption, never, typeof wargearOptionTypes>>,
  AllTrue<VerifySpecs<PickEffect, never, typeof pickEffectTypes>>,
  AllTrue<
    VerifySpecs<
      NonNullable<PickEffect['set']>,
      never,
      typeof statChangeTypes,
      CharacteristicStatsOverrides
    >
  >,
  AllTrue<VerifySpecs<NonNullable<PickEffect['add']>, never, typeof statRaiseTypes>>,
  AllTrue<VerifySpecs<NonNullable<PickEffect['keywords']>, never, typeof keywordChangeTypes>>,
  AllTrue<VerifySpecs<WeaponStep, never, typeof weaponStepTypes>>,
  AllTrue<VerifySpecs<WargearChoiceGroup, never, typeof choiceGroupTypes>>,
  AllTrue<VerifySpecs<LimitModifier, never, typeof limitModifierTypes>>,
  AllTrue<VerifySpecs<LimitTest, never, typeof limitTestTypes>>,
  AllTrue<VerifySpecs<UnitPointTier, never, typeof pointTierTypes>>,
  AllTrue<VerifySpecs<TenthWeapon, never, typeof weaponTypes, CharacteristicWeaponOverrides>>,
  AllTrue<VerifySpecs<UnitStats, never, typeof statsTypes, CharacteristicStatsOverrides>>,
  AllTrue<VerifySpecs<UnitOption, never, typeof unitOptionTypes>>,
  AllTrue<VerifySpecs<DetachmentBonus, never, typeof detachmentBonusTypes>>,
  AllTrue<VerifySpecs<Ability, never, typeof abilityObjectTypes>>,
  AllTrue<VerifySpecs<ModelsCount, never, typeof modelsCountTypes>>,
  AllTrue<VerifySpecs<OptionCount['refs'][number], never, typeof optionRefTypes>>,
  AllTrue<VerifySpecs<GroupCount['refs'][number], never, typeof groupRefTypes>>,
  AllTrue<VerifySpecs<AllWhen, never, typeof allWhenTypes>>,
  AllTrue<VerifySpecs<AnyWhen, never, typeof anyWhenTypes>>,
  Equal<TsOf<typeof gamePhaseSpec>, GamePhase>,
  Equal<UnitRole, TsOf<typeof unitTypes.role>>,
  Equal<Characteristic, number | string | null>,
] = [
  true,
  true,
  true,
  true,
  true,
  true,
  true,
  true,
  true,
  true,
  true,
  true,
  true,
  true,
  true,
  true,
  true,
  true,
  true,
  true,
  true,
  true,
  true,
  true,
  true,
];
expect(_verifyTypes.every(Boolean)).toBe(true);

const shapePropertySpecs: Record<string, Record<string, ValueSpec>> = {
  unit: unitTypes,
  modelGroup: modelGroupTypes,
  wargearOption: wargearOptionTypes,
  pickEffect: pickEffectTypes,
  statChange: statChangeTypes,
  statRaise: statRaiseTypes,
  keywordChange: keywordChangeTypes,
  weaponStep: weaponStepTypes,
  choiceGroup: choiceGroupTypes,
  limitModifier: limitModifierTypes,
  'condition/anyOf/1': allWhenTypes,
  'condition/anyOf/2': anyWhenTypes,
  limitTest: limitTestTypes,
  'limitCount/anyOf/0': modelsCountTypes,
  'limitCount/anyOf/1/properties/refs/items': optionRefTypes,
  'limitCount/anyOf/2/properties/refs/items': groupRefTypes,
  pointTier: pointTierTypes,
  weapon: weaponTypes,
  abilityObject: abilityObjectTypes,
  stats: statsTypes,
  unitOption: unitOptionTypes,
  detachmentBonus: detachmentBonusTypes,
};

/** Named schema definitions whose internal ref name is checked directly instead of expanding inline. */
const NAMED_REFS = new Set<string>([
  'stats',
  'unitOption',
  'weapon',
  'ability',
  'abilityObject',
  'detachmentBonus',
  'modelGroup',
  'pointTier',
  'wargearOption',
  'choiceGroup',
  'limitModifier',
  'weaponStep',
  'pickEffect',
  'statChange',
  'statRaise',
  'keywordChange',
  'condition',
  'limitCount',
  'gamePhase',
  'diceValue',
  'rollValue',
]);

function resolveRef(root: Record<string, unknown>, ref: string): Record<string, unknown> {
  if (!ref.startsWith('#/definitions/')) throw new Error(`Unexpected $ref: ${ref}`);
  const key = ref.slice('#/definitions/'.length);
  const defs = root.definitions as Record<string, Record<string, unknown>>;
  if (!defs[key]) throw new Error(`Missing definition: ${key}`);
  return defs[key];
}

function schemaNodeToSpec(root: Record<string, unknown>, node: Record<string, unknown>): ValueSpec {
  if (typeof node.$ref === 'string') {
    const defName = node.$ref.slice('#/definitions/'.length);
    if (NAMED_REFS.has(defName)) return { kind: 'ref', name: defName };
    return schemaNodeToSpec(root, resolveRef(root, node.$ref));
  }
  if (Array.isArray(node.enum)) {
    return { kind: 'enum', values: node.enum.map(String) };
  }
  if (typeof node.const === 'string') {
    return { kind: 'const', value: node.const };
  }
  if (Array.isArray(node.anyOf)) {
    return {
      kind: 'anyOf',
      branches: (node.anyOf as Record<string, unknown>[]).map((b) => schemaNodeToSpec(root, b)),
    };
  }
  if (
    Array.isArray(node.type) &&
    node.type.length === 2 &&
    node.type.includes('integer') &&
    node.type.includes('null')
  ) {
    return sIntOrNull;
  }
  if (node.type === 'string') return sString;
  if (node.type === 'integer') return sInt;
  if (node.type === 'boolean') return sBool;
  if (node.type === 'array' && node.items && typeof node.items === 'object') {
    return { kind: 'array', items: schemaNodeToSpec(root, node.items as Record<string, unknown>) };
  }
  if (
    node.type === 'object' &&
    node.additionalProperties &&
    typeof node.additionalProperties === 'object'
  ) {
    return {
      kind: 'record',
      values: schemaNodeToSpec(root, node.additionalProperties as Record<string, unknown>),
    };
  }
  throw new Error(`Unsupported schema node: ${JSON.stringify(node)}`);
}

function collectNodes(root: Record<string, unknown>): Map<string, Record<string, unknown>> {
  const out = new Map<string, Record<string, unknown>>();
  const walkNode = (value: unknown, p: string): void => {
    if (typeof value !== 'object' || value === null) return;
    out.set(p, value as Record<string, unknown>);
    Object.entries(value).forEach(([k, v]) => walkNode(v, p === '' ? k : `${p}/${k}`));
  };
  walkNode(root, '');
  return out;
}

/** Returns drift errors comparing enum literals and property value types between `rootSchema` and TS specs. */
function findSchemaDrift(rootSchema: Record<string, unknown>): string[] {
  const errs: string[] = [];
  const allNodes = collectNodes(rootSchema);

  // Check gamePhase definition enum literals directly.
  const gpNode = allNodes.get('definitions/gamePhase');
  if (!gpNode || JSON.stringify(gpNode.enum) !== JSON.stringify(gamePhaseSpec.values)) {
    errs.push(
      `definitions/gamePhase enum mismatch: schema=${JSON.stringify(gpNode?.enum)} expected=${JSON.stringify(gamePhaseSpec.values)}`
    );
  }

  // Check limitCount/anyOf/1 and 2 kind consts.
  for (const [subPath, expectedKind] of [
    ['definitions/limitCount/anyOf/1/properties/kind', 'option'],
    ['definitions/limitCount/anyOf/2/properties/kind', 'group'],
  ] as const) {
    const kindNode = allNodes.get(subPath);
    if (!kindNode || kindNode.const !== expectedKind) {
      errs.push(
        `${subPath} const mismatch: schema=${JSON.stringify(kindNode?.const)} expected=${expectedKind}`
      );
    }
  }

  // Check every shape's property value types and inline enums.
  for (const [shapePath, expectedProps] of Object.entries(shapePropertySpecs)) {
    const node = allNodes.get(`definitions/${shapePath}`) as Node | undefined;
    const props = (node?.properties ?? {}) as Record<string, Record<string, unknown>>;
    for (const [propName, expectedSpec] of Object.entries(expectedProps)) {
      const propNode = props[propName];
      if (!propNode) {
        errs.push(`${shapePath}.${propName}: missing in schema`);
        continue;
      }
      try {
        const actualSpec = schemaNodeToSpec(rootSchema, propNode);
        if (JSON.stringify(actualSpec) !== JSON.stringify(expectedSpec)) {
          errs.push(
            `${shapePath}.${propName}: type/enum mismatch: schema=${JSON.stringify(actualSpec)} expected=${JSON.stringify(expectedSpec)}`
          );
        }
      } catch (e) {
        errs.push(`${shapePath}.${propName}: ${e instanceof Error ? e.message : String(e)}`);
      }
    }
  }
  return errs;
}

interface Node {
  properties?: Record<string, unknown>;
  required?: string[];
  additionalProperties?: unknown;
}

const schema = JSON.parse(fs.readFileSync(SCHEMA_FILE, 'utf8')) as Record<string, unknown>;
const nodes = collectNodes(schema);

describe('the unit schema matches the types', () => {
  it('has a record for every object shape', () => {
    const found = Array.from(nodes)
      // The `if` of limitModifier is a condition on a shape, not a shape.
      .filter(([path, node]) => 'properties' in node && path !== 'definitions/limitModifier/if')
      .map(([path]) => path);
    expect(found.sort()).toEqual(
      Object.keys(shapes)
        .map((key) => `definitions/${key}`)
        .sort()
    );
  });

  it('has no union branch the types lack', () => {
    const found: Record<string, number> = {};
    nodes.forEach((node, path) => {
      ['anyOf', 'oneOf', 'allOf'].forEach((keyword) => {
        const list = node[keyword];
        if (Array.isArray(list)) found[path.replace('definitions/', '')] = list.length;
      });
    });
    expect(found).toEqual(branches);
    expect(noUnlistedMember).toBe(true);
  });

  it.each(Object.entries(shapes))('%s', (path, fields) => {
    const node = nodes.get(`definitions/${path}`) as Node | undefined;
    const keysWhere = (test: (presence: string) => boolean): string[] =>
      Object.keys(fields)
        .filter((key) => test(fields[key]))
        .sort();
    expect(Object.keys(node?.properties ?? {}).sort()).toEqual(keysWhere((p) => p !== 'army'));
    expect([...(node?.required ?? [])].sort()).toEqual(keysWhere((p) => p === 'required'));
    expect(node?.additionalProperties).toBe(false);
  });

  it('matches all enum literals and property value types', () => {
    expect(findSchemaDrift(schema)).toEqual([]);
  });

  it('detects synthetic enum literal mutations and value type mutations', () => {
    // 1. Mutate an inline enum literal (Unit.role)
    const enumMutated = JSON.parse(JSON.stringify(schema)) as Record<string, unknown>;
    const defs1 = enumMutated.definitions as Record<string, Record<string, unknown>>;
    ((defs1.unit.properties as Record<string, Record<string, unknown>>).role.enum as string[])[0] =
      'CHARACTER';
    expect(findSchemaDrift(enumMutated)).toContainEqual(
      expect.stringContaining('unit.role: type/enum mismatch')
    );

    // 2. Mutate a referenced enum literal (gamePhase)
    const gpMutated = JSON.parse(JSON.stringify(schema)) as Record<string, unknown>;
    const defs2 = gpMutated.definitions as Record<string, Record<string, unknown>>;
    (defs2.gamePhase.enum as string[]).push('Psychic');
    expect(findSchemaDrift(gpMutated)).toContainEqual(
      expect.stringContaining('definitions/gamePhase enum mismatch')
    );

    // 3. Mutate a property value type (Unit.basePoints integer -> string, ChoiceGroup.max nullable -> non-nullable)
    const typeMutated = JSON.parse(JSON.stringify(schema)) as Record<string, unknown>;
    const defs3 = typeMutated.definitions as Record<string, Record<string, unknown>>;
    (defs3.unit.properties as Record<string, Record<string, unknown>>).basePoints = {
      type: 'string',
    };
    (defs3.choiceGroup.properties as Record<string, Record<string, unknown>>).max = {
      type: 'integer',
    };
    const drift = findSchemaDrift(typeMutated);
    expect(drift).toContainEqual(expect.stringContaining('unit.basePoints: type/enum mismatch'));
    expect(drift).toContainEqual(expect.stringContaining('choiceGroup.max: type/enum mismatch'));
  });
});
