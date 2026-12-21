/**
 * Keeps `src/data/unit.schema.json` in step with `src/types/army.ts`. Each record below must name
 * every field of its type and no other, or type-check fails; the tests then compare the records
 * with the schema's property names. 'army' marks fields only a unit in an army has.
 */
import fs from 'node:fs';
import { describe, expect, it } from 'vitest';

import type {
  DetachmentBonus,
  LimitModifier,
  LimitTest,
  ModelGroup,
  Profile,
  Unit,
  UnitOption,
  UnitPointTier,
  UnitStats,
  Weapon,
  WargearChoiceGroup,
  WargearOption,
} from '../../src/types/army';
import { SCHEMA_FILE } from './schema';

type Fields<T> = Record<keyof T, 'stored' | 'army'>;

const unit: Fields<Unit> = {
  id: 'stored',
  name: 'stored',
  faction: 'stored',
  role: 'stored',
  basePoints: 'stored',
  pointsTiers: 'stored',
  stats: 'stored',
  profiles: 'stored',
  options: 'stored',
  weapons: 'stored',
  abilities: 'stored',
  detachmentBonuses: 'stored',
  selectedOptions: 'army',
  totalPoints: 'army',
  quantity: 'army',
  composition: 'army',
  isWarlord: 'army',
  wargear: 'army',
  datasheetId: 'army',
  roster: 'army',
  missingDatasheet: 'army',
  modelGroups: 'stored',
  pointTiers: 'stored',
};
const modelGroup: Fields<ModelGroup> = {
  id: 'stored',
  name: 'stored',
  category: 'stored',
  stats: 'stored',
  minQuantity: 'stored',
  maxQuantity: 'stored',
  availableOptions: 'stored',
  equippedWargear: 'stored',
  wargearGroups: 'stored',
  wargearNames: 'stored',
  limitModifiers: 'stored',
  typeId: 'stored',
  typeName: 'stored',
};
const wargearOption: Fields<WargearOption> = {
  id: 'stored',
  description: 'stored',
  exclusiveWith: 'stored',
  name: 'stored',
  groupId: 'stored',
  max: 'stored',
  unitMax: 'stored',
  limitModifiers: 'stored',
};
const choiceGroup: Fields<WargearChoiceGroup> = {
  id: 'stored',
  name: 'stored',
  min: 'stored',
  max: 'stored',
  defaultOptionIds: 'stored',
  replaces: 'stored',
  perModels: 'stored',
  limitModifiers: 'stored',
};
const pointTier: Fields<UnitPointTier> = { composition: 'stored', points: 'stored' };
const limitModifier: Fields<LimitModifier> = {
  field: 'stored',
  op: 'stored',
  value: 'stored',
  when: 'stored',
  perCount: 'stored',
};
const limitTest: Fields<LimitTest> = { count: 'stored', op: 'stored', value: 'stored' };
const weapon: Fields<Weapon> = {
  id: 'stored',
  name: 'stored',
  type: 'stored',
  range: 'stored',
  attacks: 'stored',
  ballisticSkill: 'stored',
  weaponSkill: 'stored',
  strength: 'stored',
  armourPenetration: 'stored',
  damage: 'stored',
  abilities: 'stored',
  detachmentBonuses: 'stored',
};
const stats: Fields<UnitStats> = {
  movement: 'stored',
  toughness: 'stored',
  save: 'stored',
  wounds: 'stored',
  leadership: 'stored',
  objectiveControl: 'stored',
};
const unitOption: Fields<UnitOption> = { id: 'stored', name: 'stored', points: 'stored' };
const profile: Fields<Profile> = {
  name: 'stored',
  stats: 'stored',
  minQuantity: 'stored',
  maxQuantity: 'stored',
  equippedWeapons: 'stored',
};
const detachmentBonus: Fields<DetachmentBonus> = {
  validationKeys: 'stored',
  name: 'stored',
  description: 'stored',
  phase: 'stored',
};

const schema = JSON.parse(fs.readFileSync(SCHEMA_FILE, 'utf8')) as {
  definitions: Record<string, { properties?: Record<string, unknown> }>;
};

describe('the unit schema matches the types', () => {
  it.each(
    Object.entries({
      unit,
      modelGroup,
      wargearOption,
      choiceGroup,
      pointTier,
      limitModifier,
      limitTest,
      weapon,
      stats,
      unitOption,
      profile,
      detachmentBonus,
    })
  )('%s', (definition, fields) => {
    const stored = Object.entries(fields)
      .filter(([, kind]) => kind === 'stored')
      .map(([key]) => key);
    const properties = Object.keys(schema.definitions[definition].properties ?? {});
    expect(properties.sort()).toEqual(stored.sort());
  });
});
