// How statline and weapon characteristics are shown, which units get the INV column, and how weapon
// profiles are grouped. 10th data holds its statline rolls as text with the '+' ("3+") and its
// weapon skills as plain numbers, and every weapon has a `type`; 11th data holds all rolls as plain
// numbers and has no weapon `type`.
import type { Characteristic, Unit, UnitStats, Weapon } from '../types/army';

/** `distance` takes the inch mark, `roll` a trailing '+', `plain` neither. */
export type CharacteristicKind = 'distance' | 'roll' | 'plain';

/** Weapons shown together: one weapon, or the profiles sharing a `profileGroup`. */
export interface WeaponProfileBlock {
  group?: string;
  weapons: Weapon[];
}

const NOT_APPLICABLE = '—';
const UNKNOWN = '?';

/** A text that is a distance: 20+, D6+1, 2D6. Words such as 'Melee' or 'N/A' are not. */
const DISTANCE_TEXT = /^(\d+|\d*D\d+)(\+\d+)?\+?$/;

/**
 * `—` for '-' or a missing value, `?` for null (unknown), else the value. A number that is a roll
 * gets its '+'; a text roll is left as written, so 10th values ("3+") don't change.
 */
export function formatCharacteristic(
  value: Characteristic | undefined,
  kind: CharacteristicKind
): string {
  if (value === null) return UNKNOWN;
  if (value === undefined || value === '-') return NOT_APPLICABLE;
  if (kind === 'roll') return typeof value === 'number' ? `${value}+` : value;
  if (kind === 'distance' && (typeof value === 'number' || DISTANCE_TEXT.test(value))) {
    return `${value}"`;
  }
  return String(value);
}

/**
 * Whether a unit's statlines take the invulnerable save column: true when any of them has one,
 * known or unknown. A unit with model groups is judged by their statlines, else by `stats`.
 */
export function hasInvulnerableSave(unit: Unit): boolean {
  const groups = Object.values(unit.modelGroups ?? {});
  const statlines: UnitStats[] = groups.length > 0 ? groups.map((g) => g.stats) : [unit.stats];
  return statlines.some((s) => s.invulnerableSave !== undefined && s.invulnerableSave !== '-');
}

/**
 * A weapon's roll to hit: the ballistic or weapon skill, whichever it has. Null stays null
 * (unknown); a weapon with neither has no roll to hit (undefined).
 */
export function getHitRoll(weapon: Weapon): { label: 'BS' | 'WS'; value?: Characteristic } {
  if (weapon.ballisticSkill !== undefined) return { label: 'BS', value: weapon.ballisticSkill };
  if (weapon.weaponSkill !== undefined) return { label: 'WS', value: weapon.weaponSkill };
  return { label: weapon.range === 'Melee' ? 'WS' : 'BS' };
}

/**
 * A weapon's skill cell. A 10th weapon with no roll to hit reads `N/A`, as its datasheet prints it;
 * an 11th one reads as any missing value does.
 */
export function formatHitRoll(weapon: Weapon): { label: 'BS' | 'WS'; value: string } {
  const { label, value } = getHitRoll(weapon);
  if (value === undefined && weapon.type !== undefined) return { label, value: 'N/A' };
  return { label, value: formatCharacteristic(value, 'roll') };
}

/** A profile's name under its group's heading: "Glaive - Strike" under "Glaive" is "Strike". */
export function getProfileName(weapon: Weapon): string {
  const prefix = `${weapon.profileGroup} - `;
  return weapon.profileGroup && weapon.name.startsWith(prefix)
    ? weapon.name.slice(prefix.length)
    : weapon.name;
}

/**
 * The weapons in data order, with the profiles of one `profileGroup` gathered where its first one
 * stands. A weapon with a `type` (10th data) is always on its own.
 */
export function groupWeaponProfiles(weapons: Weapon[]): WeaponProfileBlock[] {
  const blocks: WeaponProfileBlock[] = [];
  const byGroup = new Map<string, WeaponProfileBlock>();
  for (const weapon of weapons) {
    const group = weapon.type === undefined ? weapon.profileGroup : undefined;
    const existing = group === undefined ? undefined : byGroup.get(group);
    if (existing) {
      existing.weapons.push(weapon);
      continue;
    }
    const block: WeaponProfileBlock = { group, weapons: [weapon] };
    if (group !== undefined) byGroup.set(group, block);
    blocks.push(block);
  }
  return blocks;
}
