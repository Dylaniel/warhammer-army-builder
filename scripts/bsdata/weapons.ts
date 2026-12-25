/**
 * A unit's weapon list, read from the weapon profiles anywhere beneath its
 * datasheet. No side effects, so tests can import it.
 */

import type { Weapon } from '../../src/types/army';
import {
  MELEE_PROFILE,
  RANGED_PROFILE,
  attr,
  profilesOf,
  slug,
  toNumber,
  uniqueId,
  walkSubtree,
} from './common';
import type { RunDiagnostics, SourceIndex, XmlNode } from './common';
import { correctCharacteristics } from './corrections';
import type { Correction, CorrectionRun } from './corrections';
import { characteristics } from './modelEntries';

/** Numeric when possible, otherwise the verbatim source string (e.g. "D6", "2D3"). */
const numberOrText = (raw: string | undefined): number | string => {
  const num = toNumber(raw);
  if (num !== undefined) return num;
  return raw === undefined ? 0 : raw.trim();
};

const WEAPON_TYPE_KEYWORDS: { keyword: string; type: Weapon['type'] }[] = [
  { keyword: 'pistol', type: 'Pistol' },
  { keyword: 'grenade', type: 'Grenade' },
  { keyword: 'rapid fire', type: 'Rapid Fire' },
  { keyword: 'assault', type: 'Assault' },
  { keyword: 'heavy', type: 'Heavy' },
];

const weaponFromProfile = (
  profile: XmlNode,
  melee: boolean,
  c: Map<string, string>,
  diagnostics: RunDiagnostics
): Weapon | undefined => {
  const name = attr(profile, 'name');
  if (name === undefined) return undefined;
  diagnostics.totalWeaponProfiles += 1;

  const rawKeywords = c.get('Keywords');
  const abilities =
    rawKeywords === undefined || rawKeywords === '-' || rawKeywords === ''
      ? []
      : rawKeywords
          .split(',')
          .map((k) => k.trim())
          .filter((k) => k !== '' && k !== '-');

  let type: Weapon['type'];
  if (melee) {
    type = 'Melee';
  } else {
    const lower = abilities.join(', ').toLowerCase();
    let matched: Weapon['type'] | undefined;
    for (let i = 0; i < WEAPON_TYPE_KEYWORDS.length && matched === undefined; i += 1) {
      if (lower.indexOf(WEAPON_TYPE_KEYWORDS[i].keyword) !== -1) matched = WEAPON_TYPE_KEYWORDS[i].type;
    }
    if (matched === undefined) {
      // 10th edition has no weapon "type"; the schema field is a 9th-edition
      // holdover. When the source carries no type-like keyword we fall back to
      // 'Assault' and count it rather than inventing a classification.
      diagnostics.weaponTypeFallbacks += 1;
      type = 'Assault';
    } else {
      type = matched;
    }
  }

  const strength = toNumber(c.get('S'));
  if (strength === undefined) diagnostics.nonNumericStrength += 1;
  const ap = toNumber(c.get('AP'));
  if (ap === undefined) diagnostics.nonNumericAp += 1;

  const rangeRaw = c.get('Range');
  const rangeNum = toNumber(rangeRaw);
  const range: number | 'Melee' = melee || rangeNum === undefined ? 'Melee' : rangeNum;

  const weapon: Weapon = {
    id: slug(name),
    name,
    type,
    range,
    attacks: numberOrText(c.get('A')),
    strength: strength === undefined ? 0 : strength,
    armourPenetration: ap === undefined ? 0 : ap,
    damage: numberOrText(c.get('D')),
    abilities,
  };

  const skill = toNumber(c.get(melee ? 'WS' : 'BS'));
  if (skill !== undefined) {
    if (melee) weapon.weaponSkill = skill;
    else weapon.ballisticSkill = skill;
  }
  return weapon;
};

/** The profiles held for one name slug: the first met, and the first of the other kind. */
interface Halves {
  first: Weapon;
  firstIsMelee: boolean;
  other?: Weapon;
}

/** What a [Crucible] datasheet's weapons are read with (task 20.20). */
export interface CrucibleWeapons {
  /** The datasheet the corrections are scoped by, where `datasheet` is one of its picks. */
  datasheetId?: string;
  /** A profile's characteristics with the datasheet's own modifiers on them. */
  read?: (profile: XmlNode) => Map<string, string>;
}

/**
 * The weapons in the order first met. A weapon that both shoots and fights has a ranged and a melee
 * profile under one name: both are kept, the second directly after the first with `-melee` or
 * `-ranged` on its id. Of two profiles of the same kind under one slug, the first wins.
 * `corrections` changes the numbers BSData has wrong (`corrections.ts`) before they are read; a row
 * counts as used only when the profile it changed is one of the weapons kept. `extra` are entries
 * from outside the datasheet whose profiles belong to it, read after its own.
 */
export const collectWeapons = (
  index: SourceIndex,
  datasheet: XmlNode,
  diagnostics: RunDiagnostics,
  corrections?: { run: CorrectionRun; unit: string },
  extra: XmlNode[] = [],
  crucible: CrucibleWeapons = {}
): Weapon[] => {
  const bySlug = new Map<string, Halves>();
  const datasheetId = crucible.datasheetId ?? attr(datasheet, 'id');
  const note = (name: string, melee: boolean, applied: Correction[]): void => {
    if (corrections === undefined) return;
    const weapon = name + ' (' + (melee ? 'melee' : 'ranged') + ')';
    applied.forEach((row) => {
      corrections.run.used.add(row);
      // Two datasheets of a faction can share a name, and a weapon's two halves do.
      corrections.run.applied.set(
        [corrections.unit, datasheetId, weapon, row.characteristic].join('|'),
        corrections.unit + ': ' + weapon + ' - ' + row.characteristic
      );
    });
  };
  const add = (profile: XmlNode, melee: boolean): void => {
    const read = new Map(crucible.read === undefined ? characteristics(profile) : crucible.read(profile));
    // The profile's own name can be corrected like a characteristic.
    read.set('name', attr(profile, 'name') ?? '');
    const corrected = correctCharacteristics(
      corrections?.run.rows ?? [],
      attr(profile, 'id'),
      datasheetId,
      read,
      melee
    );
    corrected.problems.forEach((problem) => corrections?.run.problems.add(problem));
    const name = corrected.characteristics.get('name');
    const named = name === read.get('name') ? profile : { ...profile, '@_name': name };
    const w = weaponFromProfile(named, melee, corrected.characteristics, diagnostics);
    if (w === undefined) return;
    const held = bySlug.get(w.id);
    if (held === undefined) bySlug.set(w.id, { first: w, firstIsMelee: melee });
    else if (held.other === undefined && held.firstIsMelee !== melee) held.other = w;
    else return;
    note(w.name, melee, corrected.applied);
  };
  [datasheet, ...extra].forEach((root) =>
    walkSubtree(index, root, diagnostics, 8, (node) => {
      const ranged = profilesOf(node, RANGED_PROFILE, index);
      for (let i = 0; i < ranged.length; i += 1) add(ranged[i], false);
      const melee = profilesOf(node, MELEE_PROFILE, index);
      for (let i = 0; i < melee.length; i += 1) add(melee[i], true);
    })
  );

  // Every first half's id is reserved before any suffix is chosen, so none of them can change.
  const used = new Set<string>(bySlug.keys());
  const weapons: Weapon[] = [];
  bySlug.forEach(({ first, firstIsMelee, other }) => {
    weapons.push(first);
    if (other === undefined) return;
    const suffix = firstIsMelee ? '-ranged' : '-melee';
    weapons.push({ ...other, id: uniqueId(other.id + suffix, used) });
  });
  return weapons;
};
