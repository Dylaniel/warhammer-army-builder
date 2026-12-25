// A 40kdc record as a Sheet. It holds no rules text, printed sentences or ability types. Pure.

import { isObject, recordList, stringList } from '../json';
import type { Discard, JsonObject } from '../json';
import type { KdcUnit } from '../kdc';
import { cleanName, looseKey, modelName, statValue } from './notation';
import type { Tag } from './notation';
import type { Sheet, SheetModel, SheetStatline, SheetWeapon } from './sheet';

const text = (value: unknown): string => (typeof value === 'string' ? value : '');

/** A structured weapon keyword in the form the text sources print. */
export function kdcTag(keyword: JsonObject, discard: Discard): Tag | null {
  const id = text(keyword.keyword_id);
  if (!id) return null;
  const parameters = isObject(keyword.parameters) ? keyword.parameters : {};
  // "close-quarters" and "twin-linked" are hyphenated in print; the rest are words.
  const words = ['close-quarters', 'twin-linked'].includes(id) ? id : id.replace(/-/g, ' ');
  const list = (value: unknown): string =>
    stringList(value, `${id} target keywords`, discard).join('/').toLowerCase();
  let rating = '';
  let condition = '';
  let subject = words;
  for (const [name, value] of Object.entries(parameters)) {
    if (name === 'value') rating = String(value);
    else if (name === 'threshold') rating = `${String(value)}+`;
    else if (name === 'target_keyword') subject = `anti-${String(value).toLowerCase()}`;
    else if (name === 'excluded_target_keywords') condition = `: non-${list(value)}`;
    else if (name === 'required_target_keywords_any') condition = `: ${list(value)}`;
    else discard(`weapon keyword ${id} has a parameter that is not read: ${name}`);
  }
  // Lower case like a printed tag, whatever the case the data is in.
  return { key: subject.toLowerCase(), value: `${rating}${condition}`.toLowerCase() };
}

function weaponsOf(unit: KdcUnit, discard: Discard): SheetWeapon[] {
  const out: SheetWeapon[] = [];
  for (const weapon of unit.weapons) {
    const profiles = recordList(weapon.profiles, 'profiles', discard);
    const kindOf = (p: JsonObject): 'ranged' | 'melee' =>
      p.range === 'Melee' ? 'melee' : 'ranged';
    for (const profile of profiles) {
      const kind = kindOf(profile);
      const whole = cleanName(text(weapon.name));
      const part = cleanName(text(profile.name));
      const several = profiles.filter((p) => kindOf(p) === kind).length > 1;
      const stats = isObject(profile.stats) ? profile.stats : {};
      const values: SheetWeapon['values'] = {};
      const columns = [
        ['range', profile.range],
        ['attacks', stats.A],
        ['skill', kind === 'melee' ? stats.WS : stats.BS],
        ['strength', stats.S],
        ['armourPenetration', stats.AP],
        ['damage', stats.D],
      ] as const;
      for (const [key, raw] of columns) {
        const value = statValue(raw);
        if (value !== null) values[key] = value;
      }
      // An absent skill is this source's way of writing "no roll to hit".
      values.skill ??= '-';
      // Some profile names already begin with the weapon's name.
      const full = looseKey(part).startsWith(looseKey(whole)) ? part : `${whole} - ${part}`;
      out.push({
        name: several && looseKey(part) !== looseKey(whole) ? full : whole,
        kind,
        values,
        tags: recordList(profile.keywords, 'keywords', discard)
          .map((k) => kdcTag(k, discard))
          .filter((tag) => tag !== null),
        itemId: text(weapon.id),
      });
    }
  }
  return out;
}

function statline(profile: JsonObject): SheetStatline {
  const stats: SheetStatline['stats'] = {};
  const columns = [
    ['movement', 'M'],
    ['toughness', 'T'],
    ['save', 'Sv'],
    ['wounds', 'W'],
    ['leadership', 'Ld'],
    ['objectiveControl', 'OC'],
  ] as const;
  for (const [key, column] of columns) {
    const value = statValue(profile[column], key === 'movement');
    if (value !== null) stats[key] = value;
  }
  const save = statValue(profile.invuln_sv);
  return {
    name: modelName(text(profile.name)),
    stats,
    invulnerable: save === null ? null : { value: save, condition: '' },
  };
}

/** The unit's composition rows of one list: `models`, or `added_models`. */
export function kdcModels(unit: KdcUnit, list: 'models' | 'added_models'): JsonObject[] {
  return unit.compositions.flatMap((c) => recordList(c[list], list, () => undefined));
}

/** A model count of 40kdc's; null when it gives none, which is unknown and not 0. */
export function kdcCount(value: unknown): number | null {
  const count = value === null || value === '' ? NaN : Number(value);
  return Number.isFinite(count) ? count : null;
}

export function kdcSheet(unit: KdcUnit, discard: Discard): Sheet {
  const models: SheetModel[] = kdcModels(unit, 'models').map((m) => ({
    name: modelName(text(m.name)),
    min: kdcCount(m.min),
    max: kdcCount(m.max),
  }));
  return {
    source: 'kdc',
    name: cleanName(unit.name),
    statlines: unit.profiles.map(statline),
    weapons: weaponsOf(unit, discard),
    models,
    keywords: unit.keywords,
    factionKeywords: unit.factionKeywords,
    abilities: [],
    options: [],
    loadout: [],
  };
}
