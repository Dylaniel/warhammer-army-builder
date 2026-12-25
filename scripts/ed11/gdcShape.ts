// The types of the values `unit/fromGdc.ts` takes from a game-datacards card. It reads them
// leniently, so one of another type would pass for one not given: each is reported here. A field
// newly read there is added here. Pure.

import { checkTypes, isObject, recordList, stringList } from './json';
import type { Discard, FieldKinds, JsonObject } from './json';

const STATS: FieldKinds = { text: ['name'], value: ['m', 't', 'sv', 'w', 'ld', 'oc'] };
const PROFILE: FieldKinds = {
  text: ['name'],
  value: ['range', 'attacks', 'skill', 'strength', 'ap', 'damage'],
};
const ABILITY: FieldKinds = { text: ['name', 'description'] };

export function checkCard(card: JsonObject, discard: Discard): void {
  const rows = (value: unknown, what: string): JsonObject[] => recordList(value, what, discard);
  const check = (record: JsonObject, fields: FieldKinds, what: string): void =>
    checkTypes(record, fields, what, discard);
  /** A list of texts; `null` is not given. */
  const texts = (value: unknown, what: string): void => {
    if (value !== null) stringList(value, what, discard);
  };

  check(card, { text: ['transport'], object: ['abilities'] }, 'card');
  // These two are one text or a list of them.
  for (const field of ['composition', 'loadout'])
    if (typeof card[field] !== 'string') texts(card[field], field);
  texts(card.wargear, 'wargear');
  texts(card.keywords, 'keywords');
  for (const row of rows(card.stats, 'stats')) check(row, STATS, 'stats');
  for (const field of ['rangedWeapons', 'meleeWeapons']) {
    for (const weapon of rows(card[field], field)) {
      for (const profile of rows(weapon.profiles, `${field} profiles`)) {
        check(profile, PROFILE, `${field} profiles`);
        texts(profile.keywords, 'weapon keywords');
      }
    }
  }

  const { abilities } = card;
  if (!isObject(abilities)) return;
  check(abilities, { object: ['invul', 'damaged'] }, 'abilities');
  if (isObject(abilities.invul))
    check(abilities.invul, { value: ['value'], text: ['info'] }, 'abilities.invul');
  if (isObject(abilities.damaged))
    check(abilities.damaged, { text: ['range', 'description'] }, 'abilities.damaged');
  const listed = (value: unknown, what: string): void => {
    for (const row of rows(value, what)) check(row, ABILITY, what);
  };
  for (const group of ['faction', 'core', 'other', 'wargear', 'special'])
    listed(abilities[group], group);
  for (const primarch of rows(abilities.primarch, 'primarch'))
    listed(primarch.abilities, 'primarch abilities');
}
