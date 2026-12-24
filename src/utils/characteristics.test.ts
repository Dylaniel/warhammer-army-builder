import { describe, expect, it } from 'vitest';

import type { Characteristic, Unit, UnitStats, Weapon } from '../types/army';
import {
  formatCharacteristic,
  formatHitRoll,
  getHitRoll,
  getProfileName,
  groupWeaponProfiles,
  hasInvulnerableSave,
  type CharacteristicKind,
} from './characteristics';

const format = (value: Characteristic | undefined, kind: CharacteristicKind): string =>
  formatCharacteristic(value, kind);

describe('formatCharacteristic', () => {
  it.each<[CharacteristicKind, number, string]>([
    ['distance', 6, '6"'],
    ['roll', 3, '3+'],
    ['plain', 4, '4'],
    ['plain', -1, '-1'],
    ['plain', 0, '0'],
  ])('shows a %s number %d as %s', (kind, value, shown) => {
    expect(format(value, kind)).toBe(shown);
  });

  it.each<[CharacteristicKind, string, string]>([
    ['distance', '20+', '20+"'],
    ['distance', 'D6+1', 'D6+1"'],
    ['distance', '2D6', '2D6"'],
    ['distance', 'Melee', 'Melee'],
    ['distance', 'N/A', 'N/A'],
    ['roll', '3+', '3+'],
    ['roll', '3', '3'],
    ['plain', 'D6+1', 'D6+1'],
    ['plain', '20+', '20+'],
  ])('shows a %s text %s as %s', (kind, value, shown) => {
    expect(format(value, kind)).toBe(shown);
  });

  it.each<CharacteristicKind>(['distance', 'roll', 'plain'])(
    'tells "does not apply" and unknown apart for a %s',
    (kind) => {
      expect(format('-', kind)).toBe('—');
      expect(format(undefined, kind)).toBe('—');
      expect(format(null, kind)).toBe('?');
    }
  );
});

const statline: UnitStats = {
  movement: 6,
  toughness: 4,
  save: 3,
  wounds: 2,
  leadership: 6,
  objectiveControl: 1,
};

const unitWith = (stats: UnitStats, groupStats: UnitStats[] = []): Unit => ({
  id: 'u',
  name: 'Test Keepers',
  faction: 'Test',
  role: 'TROOPS',
  basePoints: 0,
  stats,
  options: [],
  weapons: [],
  abilities: [],
  modelGroups:
    groupStats.length === 0
      ? undefined
      : Object.fromEntries(
          groupStats.map((s, i) => [
            `g${i}`,
            {
              id: `g${i}`,
              name: `Group ${i}`,
              category: 'follower' as const,
              stats: s,
              minQuantity: 1,
              maxQuantity: 1,
              availableOptions: [],
              equippedWargear: [],
            },
          ])
        ),
});

describe('hasInvulnerableSave', () => {
  const withSave = (invulnerableSave: Characteristic): UnitStats => ({
    ...statline,
    invulnerableSave,
  });

  it('is false when no statline has one', () => {
    expect(hasInvulnerableSave(unitWith(statline))).toBe(false);
    expect(hasInvulnerableSave(unitWith(withSave('-')))).toBe(false);
    expect(hasInvulnerableSave(unitWith(statline, [statline, statline]))).toBe(false);
  });

  it('is true for a known or unknown save', () => {
    expect(hasInvulnerableSave(unitWith(withSave(4)))).toBe(true);
    expect(hasInvulnerableSave(unitWith(withSave('4+')))).toBe(true);
    expect(hasInvulnerableSave(unitWith(withSave(null)))).toBe(true);
  });

  it('is true when only one model group has one', () => {
    expect(hasInvulnerableSave(unitWith(statline, [statline, withSave(5)]))).toBe(true);
  });

  it('judges a unit with model groups by them, not by its flat stats', () => {
    expect(hasInvulnerableSave(unitWith(withSave(4), [statline]))).toBe(false);
  });
});

const weapon = (over: Partial<Weapon>): Weapon => ({
  id: 'w',
  name: 'Test Lamp',
  range: 12,
  attacks: 1,
  strength: 4,
  armourPenetration: 0,
  damage: 1,
  abilities: [],
  ...over,
});

describe('getHitRoll', () => {
  it('takes whichever skill the weapon has', () => {
    expect(getHitRoll(weapon({ ballisticSkill: 3 }))).toEqual({ label: 'BS', value: 3 });
    expect(getHitRoll(weapon({ weaponSkill: 4 }))).toEqual({ label: 'WS', value: 4 });
  });

  it('keeps an unknown skill apart from no skill', () => {
    expect(getHitRoll(weapon({ ballisticSkill: null }))).toEqual({ label: 'BS', value: null });
    expect(getHitRoll(weapon({}))).toEqual({ label: 'BS' });
    expect(getHitRoll(weapon({ range: 'Melee' }))).toEqual({ label: 'WS' });
  });
});

describe('formatHitRoll', () => {
  const tenth = (over: Partial<Weapon>): Weapon => weapon({ type: 'Assault', ...over });

  it('shows a 10th weapon skill as a roll', () => {
    expect(formatHitRoll(tenth({ ballisticSkill: 3 }))).toEqual({ label: 'BS', value: '3+' });
    expect(formatHitRoll(tenth({ weaponSkill: 4 }))).toEqual({ label: 'WS', value: '4+' });
  });

  it('shows N/A for a 10th weapon with no skill', () => {
    expect(formatHitRoll(tenth({}))).toEqual({ label: 'BS', value: 'N/A' });
    expect(formatHitRoll(tenth({ type: 'Melee', range: 'Melee' }))).toEqual({
      label: 'WS',
      value: 'N/A',
    });
  });

  it('shows an 11th number as a roll, unknown as ? and no skill as a dash', () => {
    expect(formatHitRoll(weapon({ ballisticSkill: 2 }))).toEqual({ label: 'BS', value: '2+' });
    expect(formatHitRoll(weapon({ weaponSkill: null }))).toEqual({ label: 'WS', value: '?' });
    expect(formatHitRoll(weapon({}))).toEqual({ label: 'BS', value: '—' });
  });
});

describe('profile groups', () => {
  const strike = weapon({ id: 's', name: 'Glaive - Strike', profileGroup: 'Glaive' });
  const sweep = weapon({ id: 'w', name: 'Glaive - Sweep', profileGroup: 'Glaive' });
  const lamp = weapon({ id: 'l' });

  it('gathers the profiles of one group where its first one stands', () => {
    expect(groupWeaponProfiles([strike, lamp, sweep])).toEqual([
      { group: 'Glaive', weapons: [strike, sweep] },
      { weapons: [lamp] },
    ]);
  });

  it('leaves weapons without a group, and 10th weapons, on their own', () => {
    const tenth = weapon({ id: 't', type: 'Assault', profileGroup: 'Glaive' });
    const blocks = groupWeaponProfiles([lamp, lamp, tenth]);
    expect(blocks.map((b) => [b.group, b.weapons.length])).toEqual([
      [undefined, 1],
      [undefined, 1],
      [undefined, 1],
    ]);
    expect(groupWeaponProfiles([])).toEqual([]);
  });

  it('drops the group name from a profile name only when it is the prefix', () => {
    expect(getProfileName(strike)).toBe('Strike');
    expect(getProfileName(weapon({ name: 'Glaive Strike', profileGroup: 'Glaive' }))).toBe(
      'Glaive Strike'
    );
    expect(getProfileName(lamp)).toBe('Test Lamp');
  });
});
