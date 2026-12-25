/**
 * Finishes a [Crucible] datasheet once its picks are built (task 20.20): every option gets what
 * it does (`crucibleEffects.ts`) and its price (`cruciblePrices.ts`), the unit keeps only its
 * own abilities and the weapons something names, and the invulnerable save moves into the
 * statline. Pure apart from `run.used`; importable by tests.
 */

import type { Ability, ModelGroup, UnitStats, Weapon, WargearOption } from '../../src/types/army';
import type { AbilitySurvey, Candidate, NamedAbility } from './abilities';
import { attr, resolve, slug } from './common';
import type { SourceIndex, XmlNode } from './common';
import { markRow, rowKey } from './crucible';
import type { CrucibleBuild, CrucibleRow, CrucibleRun } from './crucible';
import {
  abilitiesOf,
  datasheetAbilities,
  effectOf,
  invulnerableRoll,
  isInvulnerableEntry,
  keywordsOf,
  partsOf,
  statsOf,
  unitSaveOf,
} from './crucibleEffects';
import type { EffectContext, KeywordChange, StatChange } from './crucibleEffects';
import { priceOf, readWeaponStep, stepFor, wargearPointsOf } from './cruciblePrices';
import { WEAPON_SLOTS } from './crucibleRead';
import type { Part, Pick } from './crucibleRead';
import { CRUCIBLE_RULE_ID } from './crucibleTable';

export interface FinishInput {
  index: SourceIndex;
  catalogueId: string;
  context: string;
  /** The datasheet as models and gear are read from it. */
  datasheet: XmlNode;
  row: CrucibleRow;
  run: CrucibleRun;
  built: CrucibleBuild;
  /** The datasheet's own abilities, its picks' entries not walked. */
  survey: AbilitySurvey;
  /** Every weapon beneath the datasheet. */
  weapons: Weapon[];
  /** The weapons of one entry. */
  weaponsOf: (part: Part) => Weapon[];
  /** Further catalogues for single rules (`AbilityContext.ruleCatalogueIds`). */
  ruleCatalogueIds?: ReadonlyMap<string, readonly string[]>;
}

export interface FinishedUnit {
  modelGroups: Record<string, ModelGroup>;
  stats: UnitStats;
  abilities: NamedAbility[];
  weapons: Weapon[];
  wargearPoints?: Record<string, number>;
}

/* ------------------------------------------------------------------ */
/* Weapons                                                             */
/* ------------------------------------------------------------------ */

const isMelee = (weapon: Weapon): boolean => weapon.type === 'Melee';
const weaponKey = (weapon: Weapon): string => slug(weapon.name) + (isMelee(weapon) ? '|melee' : '|ranged');
const contents = (weapon: Weapon): string => JSON.stringify({ ...weapon, id: '' });

/** What the id of a pick's option adds to its name's: the god, where one name has two profiles. */
const suffixOf = (pick: Pick): string => {
  const plain = pick.slot + '-' + slug(pick.name) + '-';
  return pick.id.startsWith(plain) ? pick.id.slice(plain.length) : '';
};

/** The names of the weapons a pick other than a weapon brings. */
const broughtBy = (input: FinishInput, pick: Pick): string[] => {
  const choice = input.row.section.broughtChoice;
  const chosen =
    choice !== undefined && slug(choice.with) === slug(pick.name)
      ? input.built.sheet.picks.filter((p) => p.slot === choice.slot).map((p) => slug(p.name))
      : [];
  const listed = pick.brought.filter((name) => !chosen.includes(slug(name)));
  const rows = input.row.section.brings ?? {};
  const added = rows[pick.name] ?? [];
  added.forEach((name) => {
    if (!listed.some((other) => slug(other) === slug(name))) {
      markRow(input.run, input.row.section, 'brings ' + pick.name, name);
    }
  });
  return listed.concat(added);
};

interface Named {
  /** The unit's weapons, in the order the datasheet lists them. */
  weapons: Weapon[];
  /** The ids each pick names. */
  ids: Map<Pick, string[]>;
}

/**
 * The weapons some pick or effect names, plus fixed equipment. Where one name has two profiles
 * among the picks, each is a weapon of its own with the pick's suffix.
 */
export const namedWeapons = (input: FinishInput, picks: Pick[]): Named => {
  const fail = (what: string): never => {
    throw new Error(input.context + ': ' + what);
  };
  const byName = (name: string): Weapon[] => input.weapons.filter((weapon) => slug(weapon.name) === slug(name));
  const held = new Map<Pick, Weapon[]>();
  picks.forEach((pick) => {
    if (WEAPON_SLOTS.includes(pick.slot)) {
      // A weapon print offers that BSData only holds as what a specialism brings has no entry.
      const own = pick.sources.length === 0 && pick.from === undefined ? byName(pick.name) : partsOf(pick).slice(0, 1).flatMap(input.weaponsOf);
      if (own.length === 0) fail('a weapon pick with no weapon profile: ' + pick.name);
      held.set(pick, own);
      return;
    }
    const names = broughtBy(input, pick);
    if (names.length === 0) return;
    const own = partsOf(pick).slice(0, 1).flatMap(input.weaponsOf);
    held.set(
      pick,
      names.flatMap((name) => {
        const found = own.filter((weapon) => slug(weapon.name) === slug(name));
        const all = found.length > 0 ? found : byName(name);
        // A weapon with several profiles is listed under "<name> - <mode>".
        const modes = input.weapons.filter((weapon) => slug(weapon.name).startsWith(slug(name) + '-'));
        const out = all.length > 0 ? all : modes;
        return out.length > 0 ? out : fail(pick.name + ' brings a weapon with no profile: ' + name);
      })
    );
  });

  const versions = new Map<string, Map<string, { weapon: Weapon; picks: Pick[] }>>();
  held.forEach((weapons, pick) => {
    weapons.forEach((weapon) => {
      const key = weaponKey(weapon);
      const known = versions.get(key) ?? new Map<string, { weapon: Weapon; picks: Pick[] }>();
      versions.set(key, known);
      const version = known.get(contents(weapon)) ?? { weapon, picks: [] };
      version.picks.push(pick);
      known.set(contents(weapon), version);
    });
  });

  const ids = new Map<Pick, string[]>();
  const out: Weapon[] = [];
  const used = new Set<string>();
  const keep = (weapon: Weapon): void => {
    if (used.has(weapon.id)) fail('two weapons get the id ' + weapon.id);
    used.add(weapon.id);
    out.push(weapon);
  };
  const fixed = input.built.sheet.fixed.map(slug);
  input.weapons.forEach((weapon) => {
    const key = weaponKey(weapon);
    const known = versions.get(key);
    if (known === undefined) {
      if (fixed.includes(slug(weapon.name))) keep(weapon);
      return;
    }
    versions.delete(key);
    Array.from(known.values()).forEach((version) => {
      let id = weapon.id;
      if (known.size > 1) {
        const suffixes = Array.from(new Set(version.picks.map(suffixOf))).filter((s) => s !== '');
        // One name in two of print's lists: the pistol's version is told apart by its list.
        const pistol = version.picks.every((p) => p.slot === 'pistols');
        if (suffixes.length > 0) id = weapon.id + '-' + suffixes.join('-');
        else if (pistol) id = weapon.id + '-pistol';
      }
      keep({ ...version.weapon, id });
      version.picks.forEach((pick) => ids.set(pick, (ids.get(pick) ?? []).concat([id])));
    });
  });
  if (versions.size > 0) {
    fail('a pick names a weapon the unit does not list: ' + Array.from(versions.keys()).join(', '));
  }
  return { weapons: out, ids };
};

/* ------------------------------------------------------------------ */
/* Keywords and characteristics                                        */
/* ------------------------------------------------------------------ */

/** BSData's keywords of a pick with print's rows on them; a row that changes nothing stays unused. */
const correctedKeywords = (input: FinishInput, context: EffectContext, pick: Pick): KeywordChange => {
  const named = (name: string): string => {
    const print = input.row.section.printed?.[name];
    if (print === undefined) return name;
    markRow(input.run, input.row.section, 'printed', name);
    return print;
  };
  const found = keywordsOf(context, pick);
  const read = { add: found.add.map(named), remove: found.remove.map(named) };
  const row = input.row.section.keywords?.[pick.name];
  if (row === undefined) return read;
  const base = new Set(
    context.categories.map((id) => slug(String(context.index.byId.get(id)?.node['@_name']).replace(/^Faction:\s*/, '')))
  );
  const has = (list: string[], name: string): boolean => list.some((other) => slug(other) === slug(name));
  const out: KeywordChange = { add: [...read.add], remove: [...read.remove] };
  (row.add ?? []).forEach((name) => {
    if (has(out.add, name) || base.has(slug(name))) return;
    markRow(input.run, input.row.section, 'keyword ' + pick.name, name);
    out.add.push(name);
  });
  (row.remove ?? []).forEach((name) => {
    if (has(out.remove, name) || !base.has(slug(name))) return;
    markRow(input.run, input.row.section, 'keyword ' + pick.name, name);
    out.remove.push(name);
  });
  (row.drop ?? []).forEach((name) => {
    if (!has(out.add, name) && !has(out.remove, name)) return;
    markRow(input.run, input.row.section, 'keyword ' + pick.name, name);
    out.add = out.add.filter((other) => slug(other) !== slug(name));
    out.remove = out.remove.filter((other) => slug(other) !== slug(name));
  });
  return out;
};

/* ------------------------------------------------------------------ */
/* The unit                                                            */
/* ------------------------------------------------------------------ */

/** A save with no condition: BSData also writes the character's name for "this model". */
const PLAIN_SAVE = /^(this model|an? [a-z' -]+) has an? [2-6]\+ invulnerable save\.?$/i;

/** The text of a save that holds only sometimes, or `undefined` for a plain one. */
export const saveCondition = (description: string): string | undefined => {
  const text = description.replace(/[\^*■]/g, '').trim();
  return PLAIN_SAVE.test(text) ? undefined : text;
};

/**
 * The datasheet's abilities as print's card has them: without the names the row takes away, and
 * with the rules it adds, "Crucible" among them wherever BSData lacks it.
 */
const cardAbilities = (input: FinishInput, abilityPicks: ReadonlySet<string>): Candidate[] => {
  const { index, row, run } = input;
  const without = (row.datasheet.without ?? []).map(slug);
  const out = input.survey.ordered.filter((candidate) => {
    if (abilityPicks.has(slug(candidate.name))) return false;
    if (!without.includes(slug(candidate.name))) return true;
    if (candidate.left === undefined) run.used.add(rowKey(row, 'without', candidate.name));
    return false;
  });
  const rules = (row.datasheet.rules ?? []).map((id) => ({ id, listed: true }));
  rules.concat([{ id: CRUCIBLE_RULE_ID, listed: false }]).forEach(({ id, listed }) => {
    const node = resolve(index, id);
    const name = node === undefined ? undefined : attr(node, 'name');
    const description = String((node as { description?: unknown } | undefined)?.description ?? '').trim();
    if (node === undefined || name === undefined || description === '') {
      throw new Error(input.context + ': no rule ' + id);
    }
    if (out.some((candidate) => candidate.left === undefined && slug(candidate.name) === slug(name))) return;
    if (listed) run.used.add(rowKey(row, 'rules', id));
    const via = { infoGroup: false, inlineRule: false, ruleLink: true, rootLink: false, depth: 0 };
    out.push({ name, description, via, part: { node } });
  });
  return out;
};

export const finishCrucible = (input: FinishInput): FinishedUnit => {
  const { index, built, row, run, survey } = input;
  const picks = built.sheet.picks;
  const emitted = Array.from(new Set(Array.from(built.picks.values()).flat()));
  const nodes = built.sheet.nodes;

  // An ability the datasheet holds under a pick's name is that pick's, not the unit's.
  const abilityPicks = new Set(picks.filter((p) => p.slot === 'abilities').map((p) => slug(p.name)));
  const moved = survey.ordered.filter((c) => c.left === undefined && abilityPicks.has(slug(c.name)));
  const context: EffectContext = {
    index,
    catalogueId: input.catalogueId,
    context: input.context,
    nodes,
    categories: built.sheet.categories,
    chapters: built.sheet.chapters,
    picks,
    ordered: cardAbilities(input, abilityPicks),
    ruleCatalogueIds: input.ruleCatalogueIds,
    explains: (linkId) => {
      if (!(row.section.explains ?? []).includes(linkId)) return false;
      markRow(run, row.section, 'explains', linkId);
      return true;
    },
  };

  // --- the unit's own abilities and save --------------------------------
  const own = datasheetAbilities(context, []);
  const saves = own.filter((a) => isInvulnerableEntry(a.name));
  const rolls = saves.map((a) => invulnerableRoll(input.context, a.name, a.description));
  if (new Set(rolls).size > 1) throw new Error(input.context + ': two invulnerable saves');
  let save: string | undefined = rolls[0];
  let conditions = saves.flatMap((a) => saveCondition(a.description) ?? []);
  const others = own.filter((a) => !isInvulnerableEntry(a.name));
  // An ability that gives the whole unit a save without a condition: the model has it too.
  others.forEach((a) => {
    const given = unitSaveOf(a.description);
    if (given === undefined) return;
    const better = save === undefined || parseInt(given, 10) < parseInt(save, 10);
    if (!better && !(given === save && conditions.length > 0)) return;
    save = given;
    conditions = [];
  });
  const abilities = others.map(({ fullName, description }) => ({ name: fullName, description }));
  const withSave = (stats: UnitStats): UnitStats => {
    if (save === undefined) return stats;
    const out: UnitStats = { ...stats, invulnerableSave: save };
    if (conditions.length > 0) out.invulnerableSaveCondition = conditions[0];
    return out;
  };

  // --- weapons ------------------------------------------------------------
  const named = namedWeapons(input, emitted);

  // --- each pick ----------------------------------------------------------
  const effects = new Map<Pick, ReturnType<typeof effectOf>>();
  const prices = new Map<Pick, number>();
  emitted.forEach((pick) => {
    const weaponIds = named.ids.get(pick);
    prices.set(pick, priceOf(index, pick, input.context));
    const stats: StatChange = statsOf(context, pick);
    const given = abilitiesOf(context, pick);
    const adds: Ability[] = given.abilities;
    if (pick.sources.length === 0 && pick.slot === 'abilities') {
      moved
        .filter((c) => slug(c.name) === slug(pick.name))
        .slice(0, 1)
        .forEach((c) => adds.push({ name: c.name, description: c.description }));
    }
    const roll = given.invulnerableSave;
    if (roll !== undefined && (save === undefined || parseInt(roll, 10) <= parseInt(save, 10))) {
      stats.set.invulnerableSave = roll;
    }
    effects.set(
      pick,
      effectOf({
        abilities: adds,
        removeAbilities: given.removeAbilities,
        set: stats.set,
        add: stats.add,
        weaponIds,
        keywords: correctedKeywords(input, context, pick),
      })
    );
  });

  // --- the model groups -----------------------------------------------------
  const step = readWeaponStep(index, nodes, input.context);
  if (row.datasheet.noStep === true) markRow(run, row.section, 'no step', row.datasheet.name);
  else if (step === undefined) throw new Error(input.context + ': no price for further weapons');
  const once = new Set((row.section.armyMax ?? []).map(slug));
  const priced: { option: WargearOption; points: number }[] = [];
  const modelGroups = Object.fromEntries(
    Object.entries(built.modelGroups).map(([id, group]) => {
      const groupPicks = built.picks.get(id) ?? [];
      const availableOptions = group.availableOptions.map((option, i) => {
        const pick = groupPicks[i];
        if (pick === undefined || pick.id !== option.id) throw new Error(input.context + ': no pick for ' + option.id);
        priced.push({ option, points: prices.get(pick) ?? 0 });
        const out: WargearOption = { ...option };
        const effect = effects.get(pick);
        if (effect !== undefined) out.effect = effect;
        if (once.has(slug(pick.name))) {
          markRow(run, row.section, 'army max', pick.name);
          out.armyMax = 1;
        }
        return out;
      });
      const dressed: ModelGroup = { ...group, stats: withSave(group.stats), availableOptions };
      if (step !== undefined && row.datasheet.noStep !== true) {
        const weaponStep = stepFor(step, (group.wargearGroups ?? []).map((g) => g.id));
        if (weaponStep !== undefined) dressed.weaponStep = weaponStep;
      }
      return [id, dressed];
    })
  );

  const wargearPoints = wargearPointsOf(priced, input.context);
  const stats = Object.values(modelGroups)[0].stats;
  const out: FinishedUnit = { modelGroups, stats, abilities, weapons: named.weapons };
  if (Object.keys(wargearPoints).length > 0) out.wargearPoints = wargearPoints;
  return out;
};
