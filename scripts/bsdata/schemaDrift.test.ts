/**
 * Keeps `src/data/unit.schema.json` in step with `src/types/army.ts`. Each record below names every
 * field of one object shape and whether it is required; type-check fails when a record and its type
 * differ, and the tests compare the records with the schema. A shape or union branch added on
 * either side needs a record here. 'army' marks fields only a unit in an army has.
 * The schema describes the 10th-edition faction files: fields only 11th-edition data has are
 * omitted by name below, and `Weapon.type`, optional for 11th, stays required.
 * (`wargearPoints` is in both: the 10th data's [Crucible] characters carry it.)
 */
import fs from 'node:fs';
import { describe, expect, it } from 'vitest';

import type {
  Ability,
  DetachmentBonus,
  LimitCount,
  LimitModifier,
  LimitWhen,
  ModelGroup,
  PickEffect,
  Unit,
  UnitOption,
  UnitPointTier,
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
type TenthStats = Omit<UnitStats, 'invulnerableSave' | 'invulnerableSaveCondition'>;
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
/** A `set` may name the invulnerable save, which 10th statlines have no field for. */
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
const stats: Fields<TenthStats> = {
  movement: 'required',
  toughness: 'required',
  save: 'required',
  wounds: 'required',
  leadership: 'required',
  objectiveControl: 'required',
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

interface Node {
  properties?: Record<string, unknown>;
  required?: string[];
  additionalProperties?: unknown;
}

const schema = JSON.parse(fs.readFileSync(SCHEMA_FILE, 'utf8')) as Record<string, unknown>;

/** Every object in the schema, by its path. */
const nodes = new Map<string, Record<string, unknown>>();
const walk = (value: unknown, path: string): void => {
  if (typeof value !== 'object' || value === null) return;
  nodes.set(path, value as Record<string, unknown>);
  Object.entries(value).forEach(([key, child]) =>
    walk(child, path === '' ? key : `${path}/${key}`)
  );
};
walk(schema, '');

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
});
