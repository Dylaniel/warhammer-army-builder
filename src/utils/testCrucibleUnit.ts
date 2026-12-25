/**
 * A made-up [Crucible] character, for tests. Every name and number is invented. Its "path" picks
 * open a mount, the mount opens a heavy blade; the arms have a weapon step (one free) and a
 * priced cannon that uses no free place; "Old Blade" no option names, so it is always carried.
 */

import type { LimitModifier, ModelGroup, Unit, WargearOption, Weapon } from '../types/army';

export const HERO = 'test-hero-crucible';

const stats = () => ({
  movement: 5,
  toughness: 3,
  save: '4+',
  wounds: 4,
  leadership: '7+',
  objectiveControl: 1,
});

const weapon = (id: string, name: string): Weapon => ({
  id,
  name,
  type: 'Melee',
  range: 'Melee',
  attacks: 2,
  weaponSkill: 3,
  strength: 4,
  armourPenetration: 0,
  damage: 1,
  abilities: [],
});

/** "Offered only while one of `refs` is held". */
export const onlyWith = (...refs: string[]): LimitModifier => ({
  field: 'max',
  op: 'set',
  value: 0,
  when: {
    count: { kind: 'option', refs: refs.map((optionId) => ({ modelGroupId: HERO, optionId })) },
    op: 'lessThan',
    value: 1,
  },
});

const option = (
  groupId: string,
  id: string,
  name: string,
  extra: Partial<WargearOption> = {}
): WargearOption => ({ id, name, groupId, description: name, ...extra });

const arm = (id: string, name: string, extra: Partial<WargearOption> = {}): WargearOption =>
  option('arms', id, name, { effect: { weaponIds: [id] }, ...extra });

export const heroGroup = (): ModelGroup => ({
  id: HERO,
  name: 'Test Hero',
  category: 'leader',
  stats: stats(),
  minQuantity: 1,
  maxQuantity: 1,
  equippedWargear: ['old-blade'],
  wargearNames: { 'old-blade': 'Old Blade' },
  wargearGroups: [
    { id: 'path', name: 'Path', min: 1, max: 1, defaultOptionIds: [] },
    { id: 'mount', name: 'Mount', min: 0, max: 1, defaultOptionIds: [] },
    { id: 'arms', name: 'Arms', min: 1, max: 3, defaultOptionIds: [] },
  ],
  weaponStep: { groupIds: ['arms'], free: 1, points: 7 },
  availableOptions: [
    option('path', 'sky', 'Sky Path', {
      effect: {
        set: { movement: 9, invulnerableSave: '5+' },
        add: { wounds: 1 },
        abilities: [{ name: 'Leader', description: 'Invented: leads sky folk.' }],
        keywords: { add: ['Winged'], remove: ['Walker'] },
      },
    }),
    option('path', 'stone', 'Stone Path', {
      effect: {
        removeAbilities: ['Leader'],
        add: { toughness: 1 },
        abilities: [{ name: 'Still', description: 'Invented.' }],
      },
    }),
    option('mount', 'drake', 'Test Drake', {
      limitModifiers: [onlyWith('sky')],
      effect: { set: { wounds: 6 }, weaponIds: ['drake-jaws'], keywords: { add: ['Rider'] } },
    }),
    arm('knife', 'Test Knife'),
    arm('spear', 'Test Spear'),
    arm('great-blade', 'Great Blade', { limitModifiers: [onlyWith('drake')] }),
    arm('cannon', 'Test Cannon'),
  ],
});

export const crucibleUnit = (): Unit => ({
  id: 'test-hero',
  name: 'Test Hero [Crucible]',
  faction: 'Test',
  role: 'HQ',
  basePoints: 50,
  stats: stats(),
  options: [],
  crucible: true,
  wargearPoints: { 'test cannon': 20, 'test drake': 30 },
  weapons: [
    weapon('old-blade', 'Old Blade'),
    weapon('knife', 'Test Knife'),
    weapon('spear', 'Test Spear'),
    weapon('great-blade', 'Great Blade'),
    weapon('cannon', 'Test Cannon'),
    weapon('drake-jaws', 'Drake Jaws'),
  ],
  abilities: [
    { name: 'Leader', description: 'Invented: leads anyone.' },
    { name: 'Born Here', description: 'Invented.' },
  ],
  modelGroups: { [HERO]: heroGroup() },
  pointTiers: [{ composition: { [HERO]: 1 }, points: 50 }],
});

/** The hero holding these options. */
export const heroWith = (...optionIds: string[]): Unit => ({
  ...crucibleUnit(),
  composition: { [HERO]: 1 },
  ...(optionIds.length === 0
    ? {}
    : { wargear: { [HERO]: Object.fromEntries(optionIds.map((id) => [id, 1])) } }),
});
