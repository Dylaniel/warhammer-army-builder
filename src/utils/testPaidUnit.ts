/**
 * A made-up unit with paid items, for tests. A "Test Walker" type (base, hook and shield loadouts,
 * 3 to 6 models) and a one-model "Test Chief". Every way a copy can arrive is here:
 * Glow Lamp is equipped on every model of both types, Prism Gun is the walkers' default, Ember
 * Hook and Dawn Shield come by moving a model into a loadout group (equipment, and a name only),
 * Star Blade is an option, and the chief's charms are a pick-several group.
 */

import type { ModelGroup, Unit, WargearChoiceGroup, WargearOption } from '../types/army';

export const WALKER = 'walker';
export const HOOK = 'walker-w-hook';
export const SHIELD = 'walker-w-dawn-shield';
export const CHIEF = 'chief';

const stats = {
  movement: 6,
  toughness: 4,
  save: '3+',
  wounds: 2,
  leadership: '6+',
  objectiveControl: 2,
};

const option = (id: string, name: string, groupId: string): WargearOption => ({
  id,
  name,
  groupId,
  description: name,
});

const choice = (
  id: string,
  max: number,
  defaultOptionIds: string[] = [],
  min: number = defaultOptionIds.length
): WargearChoiceGroup => ({ id, name: id, min, max, defaultOptionIds });

const armOptions = [option('prism-gun', 'Prism Gun', 'arm'), option('flat-gun', 'Flat Gun', 'arm')];

const walker = (
  id: string,
  name: string,
  max: number,
  min: number,
  extra: string[] = []
): ModelGroup => ({
  id,
  name,
  category: 'follower',
  stats,
  minQuantity: min,
  maxQuantity: max,
  equippedWargear: ['glow-lamp', ...extra],
  wargearGroups: [choice('arm', 1, ['prism-gun'])],
  availableOptions: armOptions,
  typeId: 'walker',
  typeName: 'Test Walker',
});

export const paidPrices = (): Record<string, number> => ({
  'glow lamp': 2,
  'prism gun': 5,
  'ember hook': 10,
  'dawn shield': 7,
  'star blade': 15,
  'bone charm': 1,
  'salt charm': 3,
});

/** Tiers: 3 walkers and the chief 100 points, 6 walkers and the chief 180. */
export const paidUnit = (
  wargearPoints: Record<string, number> | undefined = paidPrices()
): Unit => ({
  id: 'test-patrol',
  name: 'Test Patrol',
  faction: 'Test',
  role: 'ELITES',
  basePoints: 100,
  stats,
  options: [],
  weapons: [],
  abilities: [],
  modelGroups: {
    [WALKER]: walker(WALKER, 'Test Walker', 6, 0),
    [HOOK]: walker(HOOK, 'Test Walker w/ Ember Hook', 2, 0, ['ember-hook']),
    [SHIELD]: walker(SHIELD, 'Test Walker w/ Dawn Shield', 1, 0),
    [CHIEF]: {
      id: CHIEF,
      name: 'Test Chief',
      category: 'leader',
      stats,
      minQuantity: 1,
      maxQuantity: 1,
      equippedWargear: ['glow-lamp'],
      wargearGroups: [choice('blade', 1, ['plain-blade']), choice('charms', 3)],
      availableOptions: [
        option('plain-blade', 'Plain Blade', 'blade'),
        option('star-blade', 'Star Blade', 'blade'),
        option('bone-charm', 'Bone Charm', 'charms'),
        option('salt-charm', 'Salt Charm', 'charms'),
      ],
    },
  },
  pointTiers: [
    { composition: { [WALKER]: 3, [CHIEF]: 1 }, points: 100 },
    { composition: { [WALKER]: 6, [CHIEF]: 1 }, points: 180 },
  ],
  ...(wargearPoints === undefined ? {} : { wargearPoints }),
});
