// The common shape the three datasheet sources are read into before they are compared.

import type { Tag } from './notation';
import type { Source } from './vote';

export const STAT_KEYS = [
  'movement',
  'toughness',
  'save',
  'wounds',
  'leadership',
  'objectiveControl',
] as const;

export type StatKey = (typeof STAT_KEYS)[number];

export interface SheetStatline {
  name: string;
  stats: Partial<Record<StatKey, string>>;
  /** null: the source says, or shows, no invulnerable save. */
  invulnerable: { value: string; condition: string } | null;
}

export const WEAPON_KEYS = [
  'range',
  'attacks',
  'skill',
  'strength',
  'armourPenetration',
  'damage',
] as const;

export type WeaponKey = (typeof WEAPON_KEYS)[number];

export interface SheetWeapon {
  name: string;
  kind: 'ranged' | 'melee';
  /** `-` stands for "no roll to hit". */
  values: Partial<Record<WeaponKey, string>>;
  tags: Tag[];
  /** 40kdc weapon id. */
  itemId?: string;
}

export interface SheetModel {
  name: string;
  min: number;
  max: number;
}

export interface SheetAbility {
  type: string;
  name: string;
  value?: string;
  text: string | null;
  /** The wargear the ability needs, by name. */
  wargear?: string;
}

export interface Sheet {
  source: Source;
  name: string;
  statlines: SheetStatline[];
  weapons: SheetWeapon[];
  models: SheetModel[];
  keywords: string[];
  factionKeywords: string[];
  abilities: SheetAbility[];
  /** Printed wargear option sentences (text sources only). */
  options: string[];
  /** Printed "is equipped with" sentences (text sources only). */
  loadout: string[];
}
