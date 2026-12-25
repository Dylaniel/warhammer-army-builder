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

/** `value` is null when the source gives only the condition. */
export interface Invulnerable {
  value: string | null;
  condition: string;
}

export interface SheetStatline {
  name: string;
  stats: Partial<Record<StatKey, string>>;
  /** null: the source gives neither a save nor a condition. */
  invulnerable: Invulnerable | null;
  /** Set when the source says "none" of this row though the card has a save for others. */
  statesNone?: boolean;
  /** Set when the card's save is for a model the unit does not have, so it says nothing. */
  silent?: boolean;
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
  /** null: unknown, so the source states nothing of it (40kdc only; a text line gives both). */
  min: number | null;
  max: number | null;
  /** The composition line it was read from (text sources only). */
  line?: string;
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
  /** Composition lines that could not be read (text sources only). */
  unread?: string[];
  keywords: string[];
  factionKeywords: string[];
  abilities: SheetAbility[];
  /** Printed wargear option sentences (text sources only). */
  options: string[];
  /** Printed "is equipped with" sentences (text sources only). */
  loadout: string[];
}
