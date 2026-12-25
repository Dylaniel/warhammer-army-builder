// The types of the values the unit builder takes from 40kdc records. It reads them leniently (a
// value of another type is taken for none, or turned into a number or a text), so each is reported
// here. A field newly read in `unit/` is added here. Lists `kdc.ts` itself reports on are walked
// without a second report. Pure.

import { checkTypes, isObject, listOf, recordList, stringList } from './json';
import type { Discard, FieldKinds, JsonObject } from './json';

const PROFILE: FieldKinds = {
  text: ['name'],
  value: ['M', 'T', 'Sv', 'W', 'Ld', 'OC', 'invuln_sv'],
};
const MODEL: FieldKinds = { text: ['name'], numeric: ['min', 'max'] };

const quiet = (value: unknown): JsonObject[] => recordList(value, '', () => undefined);

export function checkUnit(record: JsonObject, discard: Discard): void {
  checkTypes(record, { number: ['max_model_count'] }, 'the unit', discard);
  for (const profile of quiet(record.profiles)) checkTypes(profile, PROFILE, 'profiles', discard);
  const budget: FieldKinds = { count: ['count', 'per_models'], numeric: ['duplicate_limit'] };
  for (const row of quiet(record.wargear_budgets))
    checkTypes(row, budget, 'wargear_budgets', discard);
}

export function checkComposition(composition: JsonObject, discard: Discard): void {
  const rows = (value: unknown, what: string): JsonObject[] => recordList(value, what, discard);
  const check = (record: JsonObject, fields: FieldKinds, what: string): void =>
    checkTypes(record, fields, what, discard);
  const counted = (items: JsonObject[], what: string): void => {
    for (const item of items) check(item, { count: ['count'] }, what);
  };
  const choices = (value: unknown, what: string): void => {
    for (const group of listOf(value, `${what} choices`, discard))
      counted(rows(group, `${what} choices`), `${what} choices`);
  };

  for (const model of quiet(composition.models)) {
    check(model, MODEL, 'models');
    check(model, { text: ['profile_name'] }, 'models');
    for (const variant of quiet(model.loadout_variants))
      check(variant, { text: ['name'], numeric: ['max_count'] }, 'loadout_variants');
    for (const budget of rows(model.loadout_variant_budgets, 'loadout_variant_budgets')) {
      const fields = { count: ['count', 'per_models'], text: ['scope'], flag: ['stepped'] };
      check(budget, fields, 'loadout_variant_budgets');
      stringList(budget.variant_names, 'variant_names', discard);
    }
  }
  for (const model of quiet(composition.added_models)) check(model, MODEL, 'added_models');

  const { loadout } = composition;
  if (!isObject(loadout)) return;
  for (const stock of quiet(loadout.stock)) {
    const fields = { text: ['model'], count: ['models'], flag: ['individual'] };
    check(stock, fields, 'loadout.stock');
    counted(quiet(stock.items), 'loadout.stock items');
  }
  for (const slot of quiet(loadout.slots)) {
    const fields = { text: ['model'], count: ['picks'], flag: ['repeats', 'alternate'] };
    check(slot, fields, 'loadout.slots');
    choices(slot.choices, 'loadout.slots');
  }
  for (const limit of quiet(loadout.limits)) {
    check(limit, { text: ['model'] }, 'loadout.limits');
    for (const step of rows(limit.breakpoints, 'breakpoints'))
      check(step, { count: ['models', 'choices'], numeric: ['per_choice'] }, 'breakpoints');
    choices(limit.choices, 'loadout.limits');
  }
  for (const option of rows(loadout.options, 'loadout.options'))
    check(option, { text: ['model', 'input'], count: ['default'] }, 'loadout.options');
  for (const rule of quiet(loadout.uniform)) {
    check(rule, { text: ['model'] }, 'loadout.uniform');
    for (const choice of quiet(rule.choices)) {
      check(choice, { flag: ['substitute'] }, 'loadout.uniform choices');
      counted(rows(choice.items, 'loadout.uniform items'), 'loadout.uniform items');
    }
  }
}

export function checkOption(option: JsonObject, discard: Discard): void {
  checkTypes(option, { text: ['id'], object: ['model_constraint'] }, 'the option', discard);
  const constraint = option.model_constraint;
  if (!isObject(constraint)) return;
  const fields: FieldKinds = {
    text: ['model_name'],
    flag: ['any_number'],
    number: ['per_n_models', 'max_count'],
  };
  checkTypes(constraint, fields, 'model_constraint', discard);
}

export function checkWeapon(weapon: JsonObject, discard: Discard): void {
  const rows = (value: unknown, what: string): JsonObject[] => recordList(value, what, discard);
  const check = (record: JsonObject, fields: FieldKinds, what: string): void =>
    checkTypes(record, fields, what, discard);

  check(weapon, { text: ['name'] }, 'the weapon');
  for (const profile of rows(weapon.profiles, 'profiles')) {
    check(profile, { text: ['name'], value: ['range'], object: ['stats'] }, 'profiles');
    if (isObject(profile.stats))
      check(profile.stats, { value: ['A', 'WS', 'BS', 'S', 'AP', 'D'] }, 'stats');
    for (const keyword of rows(profile.keywords, 'keywords')) {
      check(keyword, { text: ['keyword_id'], object: ['parameters'] }, 'keywords');
      const { parameters } = keyword;
      if (!isObject(parameters)) continue;
      const fields = { value: ['value', 'threshold'], text: ['target_keyword'] };
      check(parameters, fields, 'parameters');
      for (const key of ['excluded_target_keywords', 'required_target_keywords_any'])
        stringList(parameters[key], key, discard);
    }
  }
}
