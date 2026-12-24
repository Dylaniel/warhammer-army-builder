/**
 * The picks of a [Crucible] character as ordinary wargear (task 20.10): a god, at most one
 * specialism, an ability and weapons, each an option in a choice group, with every "only with X"
 * and every limit as `limitModifiers`. `parse-bsdata.ts` calls `applyCrucible` in place of
 * `buildWargear` and `attachLimits`.
 *
 * BSData says what a character can pick and what hides a pick: its conditions are judged in
 * every state of god, specialism and keyword-giving pick (`crucibleRead.ts`), and the answer is
 * written back as a condition over the held picks (`crucibleExpress.ts`). Print says how many,
 * and where it differs from BSData: `crucibleTable.ts`.
 *
 * Pure apart from `run.used`; importable by tests.
 */

import type {
  LimitModifier,
  LimitWhen,
  ModelGroup,
  UnitPointTier,
  WargearChoiceGroup,
  WargearOption,
} from '../../src/types/army';
import { attr, resolve, slug } from './common';
import type { SourceIndex, XmlNode } from './common';
import {
  SLOTS,
  WEAPON_SLOTS,
  applyKeywords,
  categoryNames,
  changesKeywords,
  conditionIds,
  idsOf,
  isHidden,
  readSheet,
  refuseHidingLimits,
} from './crucibleRead';
import type { CrucibleSheet, Pick, PickState, Slot, Source } from './crucibleRead';
import { express } from './crucibleExpress';
import type { OptionRef, Variable } from './crucibleExpress';
import { CRUCIBLE_NAMES, CRUCIBLE_TABLE, USUAL_LIMITS } from './crucibleTable';
import type { CrucibleDatasheet, CrucibleLimits, CruciblePagePick, CrucibleSection } from './crucibleTable';

/* ------------------------------------------------------------------ */
/* Table rows                                                          */
/* ------------------------------------------------------------------ */

export interface CrucibleRow {
  id: string;
  section: CrucibleSection;
  datasheet: CrucibleDatasheet;
}

/** The table rows and names this run has used; the rest fail it. */
export interface CrucibleRun {
  used: Set<string>;
}

export const newCrucibleRun = (): CrucibleRun => ({ used: new Set<string>() });

const datasheetKey = (id: string): string => 'datasheet ' + id;
const sectionKey = (section: CrucibleSection, kind: string, name: string): string =>
  section.section + ' | ' + kind + ' | ' + slug(name);
const rowKey = (row: CrucibleRow, kind: string, name: string): string =>
  row.datasheet.name + ' | ' + kind + ' | ' + slug(name);

/**
 * The row of a [Crucible] datasheet; `undefined` for any other datasheet. A [Crucible] datasheet
 * with no row fails the run.
 */
export const crucibleRowOf = (
  datasheet: XmlNode,
  run: CrucibleRun,
  table: CrucibleSection[] = CRUCIBLE_TABLE
): CrucibleRow | undefined => {
  if (!/\[Crucible\]/i.test(attr(datasheet, 'name') ?? '')) return undefined;
  const id = attr(datasheet, 'id') ?? '';
  const section = table.find((s) => s.datasheets[id] !== undefined);
  if (section === undefined) {
    throw new Error('[Crucible] datasheet with no row in crucibleTable.ts: ' + String(attr(datasheet, 'name')) + ' ' + id);
  }
  run.used.add(datasheetKey(id));
  return { id, section, datasheet: section.datasheets[id] };
};

const nameKey = (id: string): string => 'name ' + id;

/** Every row and name of the tables that nothing in the run matched. */
export const unusedCrucibleRows = (
  run: CrucibleRun,
  table: CrucibleSection[] = CRUCIBLE_TABLE,
  names: Record<string, string> = CRUCIBLE_NAMES
): string[] => {
  const keys: string[] = Object.keys(names).map(nameKey);
  table.forEach((section) => {
    (section.once ?? []).forEach((name) => keys.push(sectionKey(section, 'once', name)));
    (section.joint ?? []).forEach((joint) => joint.names.forEach((name) => keys.push(sectionKey(section, 'joint', name))));
    (section.companions ?? []).forEach((c) => {
      keys.push(sectionKey(section, 'companion', c.weapon), sectionKey(section, 'companion', c.with));
    });
    (section.loose ?? []).forEach((weapon) => keys.push(sectionKey(section, 'loose', weapon.name)));
    if (section.broughtChoice !== undefined) {
      keys.push(sectionKey(section, 'brought', section.broughtChoice.subgroup));
      keys.push(sectionKey(section, 'brought with', section.broughtChoice.with));
    }
    (section.page ?? []).forEach((rule) => {
      if (rule.to === undefined) keys.push(sectionKey(section, 'page', rule.name));
      else rule.to.forEach((name) => keys.push(name + ' | page | ' + slug(rule.name)));
    });
    Object.entries(section.datasheets).forEach(([id, datasheet]) => {
      keys.push(datasheetKey(id));
      const row = { id, section, datasheet };
      Object.keys(datasheet.specialismLimits ?? {}).forEach((name) => keys.push(rowKey(row, 'limits', name)));
      (datasheet.instead?.names ?? []).forEach((name) => keys.push(rowKey(row, 'instead', name)));
      (datasheet.only ?? []).forEach((name) => keys.push(rowKey(row, 'only', name)));
      (datasheet.required ?? []).forEach((name) => keys.push(rowKey(row, 'required', name)));
      (datasheet.once ?? []).forEach((name) => keys.push(rowKey(row, 'once', name)));
      (datasheet.unhidden ?? []).forEach((name) => keys.push(rowKey(row, 'unhidden', name)));
      if (datasheet.pairedAbilities !== undefined) keys.push(rowKey(row, 'paired', datasheet.pairedAbilities));
    });
  });
  return keys.filter((key) => !run.used.has(key));
};

const pageRuleOf = (row: CrucibleRow, slot: Slot, name: string): CruciblePagePick | undefined =>
  (row.section.page ?? []).find((rule) => rule.slot === slot && slug(rule.name) === slug(name));

/* ------------------------------------------------------------------ */
/* States                                                              */
/* ------------------------------------------------------------------ */

interface Input {
  index: SourceIndex;
  catalogueId: string;
  row: CrucibleRow;
  run: CrucibleRun;
  context: string;
  /** The names table; `CRUCIBLE_NAMES` where absent. */
  names?: Record<string, string>;
}

interface Judge {
  /** The variables of the state, in the order of an assignment. */
  variables: Variable[];
  /** Index into `variables` of the variable a pick is a value of, if any. */
  variableOf: Map<Pick, number>;
  /** The held picks of an assignment, as far as they can be held in it. */
  held: (values: string[]) => Pick[];
  /** Whether the pick can be chosen in this assignment, its own variable cleared. */
  available: (pick: Pick, values: string[]) => boolean;
}

/** Whether a weapon group of print's is hidden by BSData only, for this datasheet. */
const unhidden = (input: Input, weaponGroup: 'ranged' | 'pistols' | undefined): boolean => {
  if (weaponGroup === undefined || !(input.row.datasheet.unhidden ?? []).includes(weaponGroup)) return false;
  input.run.used.add(rowKey(input.row, 'unhidden', weaponGroup));
  return true;
};

const judgeOf = (
  input: Input,
  sheet: CrucibleSheet,
  gods: Pick[],
  refsOf: (pick: Pick) => OptionRef[]
): Judge => {
  const { index, row, run, context } = input;
  const ownIds = new Set(sheet.nodes.map((node) => attr(node, 'id') ?? ''));
  const stateful = (pick: Pick): boolean => pick.slot === 'god' || pick.slot === 'specialisms';
  const givers = sheet.picks.filter(
    (pick) => !stateful(pick) && pick.sources.some((s) => changesKeywords(s.chain[s.chain.length - 1].part))
  );
  // Picks another pick's condition counts, e.g. the arm that takes the other arm's place.
  const asked = new Set(
    sheet.picks.flatMap((p) => p.sources.flatMap((s) => s.chain.flatMap((step) => conditionIds(step.part))))
  );
  const counted = sheet.picks.filter(
    (pick) => !stateful(pick) && !givers.includes(pick) && pick.sources.some((s) => s.ids.some((id) => asked.has(id)))
  );
  const chapterIds = sheet.chapters.flatMap(idsOf);
  const countable = new Set(
    sheet.picks
      .filter((pick) => stateful(pick) || givers.includes(pick) || counted.includes(pick))
      .flatMap((p) => p.sources.flatMap((s) => s.ids))
      .concat(chapterIds)
  );

  const categoryId = (name: string): string => {
    const found = Array.from(categoryNames(index)).find((entry) => slug(entry[1]) === slug(name));
    if (found === undefined) throw new Error(context + ': no category is named ' + name);
    return found[0];
  };

  const offered = new Set(sheet.picks.flatMap((p) => p.sources.flatMap((s) => s.ids)).concat(chapterIds));
  const ruleOf = (pick: Pick): CruciblePagePick | undefined => pageRuleOf(row, pick.slot, pick.name);

  const emptyState = (heldIds: string[][]): PickState => ({
    index,
    context,
    catalogueId: input.catalogueId,
    ownIds,
    countable,
    offered,
    unpicked: sheet.unpicked,
    held: heldIds,
    keywords: new Set(sheet.categories),
  });
  // The catalogue's own chapter is held from the start; none is in the base catalogue.
  const chapter = sheet.chapters.filter((part) => !isHidden(part, emptyState([])));
  if (chapter.length > 1) throw new Error(context + ': more than one chapter in one catalogue');

  const stateOf = (held: Pick[]): PickState => {
    const state = emptyState(chapter.map(idsOf).concat(held.map((pick) => pick.sources.flatMap((s) => s.ids))));
    sheet.nodes.forEach((node) => applyKeywords({ node }, state));
    chapter.forEach((part) => applyKeywords(part, state));
    held.forEach((pick) => {
      pick.sources
        .filter((source) => ruleOf(pick)?.to !== undefined || visible(source, state))
        .forEach((source) => applyKeywords(source.chain[source.chain.length - 1].part, state));
    });
    return state;
  };

  const visible = (source: Source, state: PickState): boolean =>
    source.chain.every((step) => unhidden(input, step.weaponGroup) || !isHidden(step.part, state));

  const allowed = (pick: Pick, held: Pick[]): boolean => {
    const state = stateOf(held);
    const rule = ruleOf(pick);
    if (rule?.to !== undefined) {
      if (!rule.to.includes(row.datasheet.name)) return false;
    } else if (!pick.sources.map((source) => visible(source, state)).some(Boolean)) {
      // Every source is judged, so that a condition nobody reads can't hide behind a shown one.
      return false;
    }
    const companion = pick.with ?? rule?.with;
    if (companion !== undefined && !held.some((p) => slug(p.name) === slug(companion))) return false;
    const has = (name: string): boolean => state.keywords.has(categoryId(name));
    if (rule?.needsAny !== undefined && !rule.needsAny.some(has)) return false;
    return (rule?.needs ?? []).every(has);
  };

  const variables: Variable[] = [];
  const variableOf = new Map<Pick, number>();
  const values: Pick[][] = [];
  const addVariable = (picks: Pick[], withNone: boolean): void => {
    if (picks.length === 0) return;
    picks.forEach((pick) => variableOf.set(pick, variables.length));
    values.push(picks);
    variables.push({
      values: (withNone ? [''] : []).concat(picks.map((p) => p.id)),
      refs: (value) => refsOf(picks.find((p) => p.id === value) as Pick),
    });
  };
  // A god army's one god is preset and can't be given up.
  addVariable(gods, gods.length > 1);
  addVariable(
    sheet.picks.filter((p) => p.slot === 'specialisms'),
    true
  );
  givers.forEach((giver) => addVariable([giver], true));
  // The groups of a Dreadnought hold one pick each, so their picks are values of one variable.
  Array.from(new Set(counted.map((p) => p.slot))).forEach((slot) =>
    addVariable(
      counted.filter((p) => p.slot === slot),
      true
    )
  );

  const cache = new Map<string, Pick[]>();
  const held = (assignment: string[]): Pick[] => {
    const key = assignment.join('|');
    let found = cache.get(key);
    if (found === undefined) {
      found = [];
      for (let i = 0; i < variables.length; i += 1) {
        const pick = values[i].find((p) => p.id === assignment[i]);
        if (pick === undefined) continue;
        if (pick.slot === 'god' || allowed(pick, found)) found.push(pick);
      }
      cache.set(key, found);
    }
    return found;
  };

  const available = (pick: Pick, assignment: string[]): boolean => {
    const own = variableOf.get(pick);
    const others = own === undefined ? assignment : assignment.map((v, i) => (i === own ? '' : v));
    return allowed(pick, held(others));
  };

  return { variables, variableOf, held, available };
};

/* ------------------------------------------------------------------ */
/* Options and groups                                                  */
/* ------------------------------------------------------------------ */

const GROUP_NAMES: Record<Slot, string> = {
  god: 'God',
  specialisms: 'Specialism',
  abilities: 'Ability',
  'weapon-arm-1': 'Weapon Arm 1',
  'weapon-arm-2': 'Weapon Arm 2',
  'aux-weapons': 'Aux Weapons',
  'icarus-rocket-pod': 'Icarus Rocket Pod',
  'ranged-weapons': 'Ranged weapons',
  'psychic-weapon': 'Psychic weapon',
  'ravenwing-weapons': 'Ravenwing Weapons',
  pistols: 'Pistols',
  'melee-weapons': 'Melee weapons',
};

/** The groups with the same bounds on every datasheet: one pick, required or not. */
const FIXED_BOUNDS: Partial<Record<Slot, { min: number; max: number }>> = {
  'weapon-arm-1': { min: 1, max: 1 },
  'weapon-arm-2': { min: 1, max: 1 },
  'aux-weapons': { min: 1, max: 1 },
  'icarus-rocket-pod': { min: 0, max: 1 },
  'psychic-weapon': { min: 0, max: 1 },
  'ravenwing-weapons': { min: 1, max: 1 },
};

/** Groups that are shut, and ask for nothing, while none of their picks can be taken. */
const CLOSABLE: readonly Slot[] = ['weapon-arm-2', 'icarus-rocket-pod', 'psychic-weapon', 'ravenwing-weapons'];

/** What one model group of the character gets. */
export interface CrucibleWargear {
  options: WargearOption[];
  groups: WargearChoiceGroup[];
  equipped: string[];
  names: Record<string, string>;
  /** Entries from elsewhere whose weapon profiles this model's picks need. */
  added: XmlNode[];
}

const set = (field: 'min' | 'max', value: number, when?: LimitWhen): LimitModifier =>
  when === undefined ? { field, op: 'set', value } : { field, op: 'set', value, when };

const countOf = (refs: OptionRef[]): { kind: 'option'; refs: OptionRef[] } => ({ kind: 'option', refs });
const held = (refs: OptionRef[]): LimitWhen => ({ count: countOf(refs), op: 'atLeast', value: 1 });

const both = (a: LimitWhen | true, b: LimitWhen): LimitWhen => (a === true ? b : { all: [a, b] });

/** The names of the picks, slugged, mapped to the options a model group emits under them. */
const byName = (picks: Pick[]): Map<string, Pick[]> => {
  const out = new Map<string, Pick[]>();
  picks.forEach((pick) => out.set(slug(pick.name), (out.get(slug(pick.name)) ?? []).concat([pick])));
  return out;
};

export const buildCrucible = (input: Input, datasheet: XmlNode, modelGroupIds: string[]): CrucibleWargear[] => {
  const { index, row, run, context } = input;
  const sheet = readSheet(index, datasheet, context, {
    names: input.names ?? CRUCIBLE_NAMES,
    loose: row.section.loose,
  });
  sheet.renamed.forEach((id) => run.used.add(nameKey(id)));
  (row.section.loose ?? []).forEach((weapon) => {
    if (sheet.loose.includes(slug(weapon.name))) run.used.add(sectionKey(row.section, 'loose', weapon.name));
  });
  // What a specialism brings one of: a group of its own beside the list print offers it in.
  const brought = row.section.broughtChoice;
  if (brought !== undefined) {
    if (sheet.picks.some((p) => p.slot === 'specialisms' && slug(p.name) === slug(brought.with))) {
      run.used.add(sectionKey(row.section, 'brought with', brought.with));
    }
    sheet.picks
      .filter((p) => p.sources.some((s) => s.subgroup === brought.subgroup))
      .forEach((pick) => {
        run.used.add(sectionKey(row.section, 'brought', brought.subgroup));
        const id = brought.slot + '-' + slug(pick.name);
        sheet.picks.push({ ...pick, slot: brought.slot, id, with: brought.with });
      });
  }
  (row.section.page ?? []).forEach((rule) => {
    const listed = sheet.picks.filter((p) => p.slot === rule.slot && slug(p.name) === slug(rule.name));
    if (rule.to === undefined) {
      if (listed.length > 0) run.used.add(sectionKey(row.section, 'page', rule.name));
      return;
    }
    if (!rule.to.includes(row.datasheet.name)) return;
    run.used.add(rowKey(row, 'page', rule.name));
    if (rule.from !== undefined && listed.length > 0) {
      throw new Error(context + ': ' + rule.name + ' is listed by BSData and also taken from elsewhere');
    }
    // Print offers a pick BSData doesn't list for this character.
    if (listed.length === 0) {
      const pick: Pick = { slot: rule.slot, id: rule.slot + '-' + slug(rule.name), name: rule.name, sources: [], brought: [] };
      if (rule.from !== undefined) {
        pick.from = resolve(index, rule.from);
        if (pick.from === undefined) throw new Error(context + ': no entry ' + rule.from + ' for ' + rule.name);
      }
      sheet.picks.push(pick);
    }
  });
  const split = modelGroupIds.length > 1;
  const first = modelGroupIds[0];
  const ref = (modelGroupId: string, pick: Pick): OptionRef => ({ modelGroupId, optionId: pick.id });
  const sharedSlot = (slot: Slot): boolean => slot === 'god' || slot === 'specialisms';

  sheet.picks.forEach((pick) => {
    if (WEAPON_SLOTS.includes(pick.slot)) return;
    pick.sources.forEach((s) => s.chain.forEach((step) => refuseHidingLimits(step.part, context)));
  });

  // The gods of this catalogue: BSData hides the others by the army's faction alone.
  const godless = judgeOf(input, sheet, [], () => []);
  const gods = sheet.picks.filter((p) => p.slot === 'god' && godless.available(p, godless.variables.map(() => '')));
  const preset = gods.length === 1 ? gods[0] : undefined;
  const judge = judgeOf(input, sheet, gods, (pick) => [ref(first, pick)]);
  if (split && judge.variables.some((v) => v.values.some((id) => id !== '' && !sheet.picks.some((p) => p.id === id && sharedSlot(p.slot))))) {
    throw new Error(context + ': a pick of one model changes keywords; not read for a split unit');
  }

  // Every full assignment of the state, to know which picks can ever be chosen.
  const assignments = judge.variables.reduce<string[][]>(
    (list, variable) => list.flatMap((a) => variable.values.map((v) => a.concat([v]))),
    [[]]
  );

  const whenNot = new Map<Pick, LimitWhen | false>();
  sheet.picks.forEach((pick) => {
    if (pick.slot === 'god') {
      if (gods.includes(pick)) whenNot.set(pick, false);
      return;
    }
    const unavailable = express(judge.variables, (values) => !judge.available(pick, values));
    if (unavailable !== true) whenNot.set(pick, unavailable);
  });

  // --- print's rules on the weapons -------------------------------------
  const weapons = sheet.picks.filter((p) => WEAPON_SLOTS.includes(p.slot) && whenNot.has(p));
  const named = byName(sheet.picks);
  const emitted = byName(weapons);
  /** Marks a section name as met, whether or not a datasheet can ever choose it. */
  const meet = (kind: string, name: string): Pick[] => {
    if (named.has(slug(name))) run.used.add(sectionKey(row.section, kind, name));
    return emitted.get(slug(name)) ?? [];
  };
  const own = (kind: string, name: string): Pick[] => {
    if (named.has(slug(name))) run.used.add(rowKey(row, kind, name));
    return emitted.get(slug(name)) ?? [];
  };

  const once = new Set([
    ...(row.section.once ?? []).flatMap((name) => meet('once', name)),
    ...(row.datasheet.once ?? []).flatMap((name) => own('once', name)),
  ]);
  // A weapon a specialism brings is no pick where print allows only one of it.
  const broughtNames = new Set(
    sheet.picks
      .filter((p) => p.slot === 'specialisms' && whenNot.has(p))
      .flatMap((p) => p.brought.map((name) => slug(name)))
  );
  once.forEach((pick) => {
    if (broughtNames.has(slug(pick.name))) whenNot.delete(pick);
  });
  if (row.datasheet.only !== undefined) {
    const only = new Set(row.datasheet.only.flatMap((name) => own('only', name)));
    weapons.filter((p) => !only.has(p)).forEach((p) => whenNot.delete(p));
  }

  const inOrder = SLOTS.flatMap((slot) => sheet.picks.filter((p) => p.slot === slot && whenNot.has(p)));
  const chosen = (slot: Slot): Pick[] => inOrder.filter((p) => p.slot === slot);

  const required = new Set((row.datasheet.required ?? []).flatMap((name) => own('required', name)));
  const insteadOwn = new Set((row.datasheet.instead?.names ?? []).flatMap((name) => own('instead', name)));
  const joints = (row.section.joint ?? []).map((joint) => ({
    joint,
    members: joint.names.flatMap((name) => meet('joint', name)).filter((p) => whenNot.has(p)),
  }));
  const companions = (row.section.companions ?? []).map((c) => ({
    weapon: meet('companion', c.weapon)[0] as Pick | undefined,
    other: meet('companion', c.with)[0] as Pick | undefined,
  }));

  // --- limits per state ---------------------------------------------------
  const limitsOf = (values: string[]): CrucibleLimits => {
    const limits = { ...USUAL_LIMITS, ...row.datasheet.limits };
    judge.held(values).forEach((pick) => {
      Object.entries(row.datasheet.specialismLimits ?? {})
        .filter(([name]) => slug(name) === slug(pick.name))
        .forEach(([, change]) => Object.assign(limits, change));
    });
    return limits;
  };
  Object.keys(row.datasheet.specialismLimits ?? {}).forEach((name) => {
    if (named.has(slug(name))) run.used.add(rowKey(row, 'limits', name));
  });
  const specialismSets = (values: string[], key: keyof CrucibleLimits): boolean =>
    judge.held(values).some((pick) =>
      Object.entries(row.datasheet.specialismLimits ?? {}).some(
        ([name, change]) => slug(name) === slug(pick.name) && change[key] !== undefined
      )
    );

  return modelGroupIds.map((modelGroupId, model): CrucibleWargear => {
    const options: WargearOption[] = [];
    const groups: WargearChoiceGroup[] = [];
    const equipped: string[] = [];
    const names: Record<string, string> = {};
    sheet.fixed.forEach((name) => {
      equipped.push(slug(name));
      names[slug(name)] = name;
    });

    const mine = model === 0 ? inOrder : inOrder.filter((p) => !sharedSlot(p.slot));
    const modifiers = new Map<Pick, LimitModifier[]>(mine.map((p) => [p, []]));
    const maxOf = new Map<Pick, number>();
    const push = (pick: Pick, modifier: LimitModifier): void => {
      modifiers.get(pick)?.push(modifier);
    };
    const refs = (picks: Pick[]): OptionRef[] => picks.map((p) => ref(modelGroupId, p));
    const mineIn = (slot: Slot): Pick[] => mine.filter((p) => p.slot === slot);
    once.forEach((pick) => maxOf.set(pick, 1));

    // --- the group limits -------------------------------------------------
    const groupLimit = new Map<Slot, { min: number; max: number; modifiers: LimitModifier[] }>();
    /** A group maximum that the state changes: the highest, lowered where it is lower. */
    const stateMax = (
      variables: Variable[],
      maxIn: (values: string[]) => number
    ): { max: number; modifiers: LimitModifier[] } => {
      const all = variables.reduce<string[][]>(
        (list, variable) => list.flatMap((a) => variable.values.map((v) => a.concat([v]))),
        [[]]
      );
      const found = Array.from(new Set(all.map(maxIn))).sort((a, b) => b - a);
      const lower = found.slice(1).map((value) => {
        const when = express(variables, (values) => maxIn(values) === value);
        return set('max', value, typeof when === 'boolean' ? undefined : when);
      });
      return { max: found[0], modifiers: lower };
    };

    mine.forEach((pick) => {
      const bounds = FIXED_BOUNDS[pick.slot];
      if (bounds === undefined || groupLimit.has(pick.slot)) return;
      let modifiers: LimitModifier[] = [];
      if (CLOSABLE.includes(pick.slot)) {
        const theirs = mineIn(pick.slot);
        const shut = express(judge.variables, (values) => theirs.every((p) => !judge.available(p, values)));
        if (shut !== false && shut !== true) {
          modifiers = [set('max', 0, shut)].concat(bounds.min > 0 ? [set('min', 0, shut)] : []);
        }
      }
      groupLimit.set(pick.slot, { ...bounds, modifiers });
    });

    groupLimit.set('god', { min: 1, max: 1, modifiers: [] });
    groupLimit.set('specialisms', { min: 0, max: 1, modifiers: [] });
    groupLimit.set('pistols', { min: 0, ...stateMax(judge.variables, (v) => limitsOf(v).pistols) });
    groupLimit.set('melee-weapons', { min: 1, ...stateMax(judge.variables, (v) => limitsOf(v).melee) });

    // Abilities: one; a paired group allows two of its own instead.
    const abilities = mineIn('abilities');
    const paired = row.datasheet.pairedAbilities;
    groupLimit.set('abilities', { min: 1, max: 1, modifiers: [] });
    if (paired !== undefined) {
      const pair = abilities.filter((p) => p.sources.some((s) => slug(s.subgroup ?? '') === slug(paired)));
      const single = abilities.filter((p) => !pair.includes(p));
      if (pair.length > 1) {
        run.used.add(rowKey(row, 'paired', paired));
        groupLimit.set('abilities', {
          min: 1,
          max: 2,
          modifiers: single.length === 0 ? [] : [set('max', 1, held(refs(single)))],
        });
        pair.forEach((pick) => {
          maxOf.set(pick, 1);
          if (single.length > 0) push(pick, set('max', 0, held(refs(single))));
        });
        single.forEach((pick) => {
          maxOf.set(pick, 1);
          push(pick, set('max', 0, held(refs(abilities.filter((p) => p !== pick)))));
        });
      }
    }

    // Ranged weapons: a companion takes a slot of its own, and "instead" swaps the limit.
    const ranged = mineIn('ranged-weapons');
    const instead = row.datasheet.instead;
    const companion = companions.find(
      (c) => c.weapon !== undefined && c.other !== undefined && ranged.includes(c.weapon) && ranged.includes(c.other)
    );
    const flag = (flagRefs: OptionRef[]): Variable => ({ values: ['', 'held'], refs: () => flagRefs });
    if (instead !== undefined && insteadOwn.size > 0) {
      const theirs = ranged.filter((p) => insteadOwn.has(p));
      const others = ranged.filter((p) => !insteadOwn.has(p));
      const usual = { ...USUAL_LIMITS, ...row.datasheet.limits }.ranged;
      groupLimit.set('ranged-weapons', {
        min: 0,
        max: instead.max,
        modifiers: others.length === 0 ? [] : [set('max', usual, held(refs(others)))],
      });
      theirs.forEach((pick) => {
        if (others.length > 0) push(pick, set('max', 0, held(refs(others))));
      });
      others.forEach((pick) => {
        if (theirs.length > 0) push(pick, set('max', 0, held(refs(theirs))));
      });
    } else if (companion !== undefined) {
      const weapon = companion.weapon as Pick;
      const other = companion.other as Pick;
      if ({ ...USUAL_LIMITS, ...row.datasheet.limits }.ranged !== 1) {
        throw new Error(context + ': a companion weapon beside more than one ranged weapon is not read');
      }
      const pair = refs([weapon, other]);
      const state = judge.variables.concat([flag(pair)]);
      /** The group's maximum: two while either of the pair is held, unless a specialism set it. */
      const maxIn = (values: string[]): number => {
        const picks = values.slice(0, judge.variables.length);
        const extra = values[judge.variables.length] === 'held' && !specialismSets(picks, 'ranged') ? 1 : 0;
        return limitsOf(picks).ranged + extra;
      };
      const limit = stateMax(state, maxIn);
      const withWeapon = held(refs([weapon]));
      const rest = ranged.filter((p) => p !== other);
      // While it is held, the group keeps one slot for the companion.
      groupLimit.set('ranged-weapons', {
        min: 0,
        max: limit.max,
        modifiers: [
          ...limit.modifiers,
          set('min', 1, withWeapon),
          { field: 'min', op: 'add', value: 1, when: withWeapon, perCount: countOf(refs(rest)) },
        ],
      });
      ranged.forEach((pick) => {
        if (maxOf.has(pick)) throw new Error(context + ': a companion weapon limit beside another: ' + pick.name);
        maxOf.set(pick, limit.max);
      });
      // Under a specialism that sets the limit: copies as usual, one place kept for the companion.
      const raised = express(judge.variables, (values) => specialismSets(values, 'ranged'));
      if (raised !== false) {
        const room = (values: string[]): number | undefined =>
          specialismSets(values, 'ranged') ? limitsOf(values).ranged - 1 : undefined;
        const rooms = Array.from(new Set(assignments.map(room)));
        rest.forEach((pick) => {
          rooms.forEach((value) => {
            if (value === undefined) return;
            const when = express(judge.variables, (values) => room(values) === value);
            if (when !== false) push(pick, set('max', value, both(when, withWeapon)));
          });
          const theirs = rest.filter((p) => p !== pick);
          if (theirs.length > 0) {
            push(pick, { field: 'max', op: 'add', value: -1, when: both(raised, withWeapon), perCount: countOf(refs(theirs)) });
          }
        });
      }
      // Otherwise one of each of the pair, and nothing else beside either of them.
      const usual = express(judge.variables, (values) => !specialismSets(values, 'ranged'));
      if (usual !== false) {
        [weapon, other].forEach((pick) => {
          if (usual === true) maxOf.set(pick, 1);
          else push(pick, set('max', 1, usual));
        });
        ranged
          .filter((p) => p !== weapon && p !== other)
          .forEach((pick) => push(pick, set('max', 0, both(usual, held(pair)))));
      }
      push(other, set('min', 1, withWeapon));
    } else {
      groupLimit.set('ranged-weapons', { min: 0, ...stateMax(judge.variables, (v) => limitsOf(v).ranged) });
    }

    required.forEach((pick) => {
      maxOf.set(pick, 1);
      push(pick, set('min', 1));
    });
    // The app warns by group: each other pick in the group asks for one more, so it can't stand in.
    SLOTS.forEach((slot) => {
      const needed = mineIn(slot).filter((p) => required.has(p));
      const limit = groupLimit.get(slot);
      if (needed.length === 0 || limit === undefined) return;
      const theirs = mineIn(slot).filter((p) => !required.has(p));
      limit.min = Math.max(limit.min, needed.length);
      if (theirs.length > 0) {
        limit.modifiers = limit.modifiers.concat([{ field: 'min', op: 'add', value: 1, perCount: countOf(refs(theirs)) }]);
      }
    });

    // One of a weapon listed in two groups.
    mine.filter((p) => once.has(p)).forEach((pick) => {
      const twins = mine.filter((p) => p.slot !== pick.slot && once.has(p) && slug(p.name) === slug(pick.name));
      if (twins.length > 0) push(pick, set('max', 0, held(refs(twins))));
    });

    // Each model of a split unit has a different ability.
    if (split) {
      abilities.forEach((pick) => {
        const theirs = modelGroupIds.filter((id) => id !== modelGroupId).map((id) => ref(id, pick));
        push(pick, set('max', 0, held(theirs)));
      });
    }

    // "Not more than N of these options". Last of the counts: an option can't have more copies
    // than its group, so where N is above the group's maximum the steps are written out.
    joints.forEach(({ joint, members }) => {
      members.forEach((pick) => {
        const rest = refs(members.filter((p) => p !== pick));
        const inGroup = groupLimit.get(pick.slot)?.max ?? joint.max;
        const max = Math.min(joint.once === true ? 1 : joint.max, inGroup);
        maxOf.set(pick, max);
        if (rest.length === 0) return;
        if (joint.once !== true && max === joint.max) {
          push(pick, { field: 'max', op: 'add', value: -1, perCount: countOf(rest) });
          return;
        }
        for (let left = max - 1; left >= 0; left -= 1) {
          push(pick, set('max', left, { count: countOf(rest), op: 'atLeast', value: joint.max - left }));
        }
      });
    });

    // Only with what gives it: last, so that it wins over every other limit.
    mine.forEach((pick) => {
      const when = whenNot.get(pick);
      if (when !== false && when !== undefined) push(pick, set('max', 0, when));
    });

    // --- emit ---------------------------------------------------------------
    SLOTS.forEach((slot) => {
      const picks = mineIn(slot);
      if (picks.length === 0) return;
      const limit = groupLimit.get(slot) as { min: number; max: number; modifiers: LimitModifier[] };
      const name = split
        ? sharedSlot(slot)
          ? GROUP_NAMES[slot] + ' (all ' + (modelGroupIds.length === 3 ? 'three' : String(modelGroupIds.length)) + ')'
          : 'Vector ' + String(model + 1) + ': ' + GROUP_NAMES[slot]
        : GROUP_NAMES[slot];
      const group: WargearChoiceGroup = { id: slot, name, min: limit.min, max: limit.max, defaultOptionIds: [] };
      if (slot === 'god' && preset !== undefined) {
        const carried = slug(preset.name);
        equipped.push(carried);
        names[carried] = preset.name;
        group.defaultOptionIds = [preset.id];
        group.replaces = [carried];
      }
      if (limit.modifiers.length > 0) group.limitModifiers = limit.modifiers;
      groups.push(group);
      picks.forEach((pick) => {
        const option: WargearOption = {
          id: pick.id,
          description: name + ': ' + pick.name,
          exclusiveWith: group.max === 1 ? picks.filter((p) => p !== pick).map((p) => p.id) : [],
          name: pick.name,
          groupId: slot,
        };
        const max = maxOf.get(pick);
        if (max !== undefined) option.max = max;
        const changes = modifiers.get(pick) ?? [];
        if (changes.length > 0) option.limitModifiers = changes;
        options.push(option);
      });
    });
    const added = mine.flatMap((pick) => (pick.from === undefined ? [] : [pick.from]));
    return { options, groups, equipped, names, added };
  });
};

/* ------------------------------------------------------------------ */
/* The unit                                                            */
/* ------------------------------------------------------------------ */

export interface CrucibleUnit {
  modelGroups: Record<string, ModelGroup>;
  pointTiers: UnitPointTier[];
}

export interface CrucibleBuild extends CrucibleUnit {
  /** Entries from elsewhere whose weapon profiles belong on the unit, each once. */
  added: XmlNode[];
}

/** The model group with its wargear, keys in the order the parser writes them. */
const dressed = (group: ModelGroup, wargear: CrucibleWargear): ModelGroup => {
  const { typeId, typeName, ...rest } = group;
  const out: ModelGroup = { ...rest, availableOptions: wargear.options, equippedWargear: wargear.equipped };
  if (wargear.groups.length > 0) out.wargearGroups = wargear.groups;
  if (wargear.equipped.length > 0) out.wargearNames = wargear.names;
  if (typeId !== undefined) out.typeId = typeId;
  if (typeName !== undefined) out.typeName = typeName;
  return out;
};

/**
 * The unit's model groups with the character's picks. A split unit (`splitModels`) gets one
 * group per model, and its point tiers name them all at the same price. `unit` is not changed.
 */
export const applyCrucible = (input: Input, datasheet: XmlNode, unit: CrucibleUnit): CrucibleBuild => {
  const groups = Object.values(unit.modelGroups);
  const models = input.row.datasheet.splitModels;
  const fail = (what: string): never => {
    throw new Error(input.context + ': ' + what);
  };
  if (groups.length !== 1) fail('a [Crucible] datasheet with ' + String(groups.length) + ' model groups');
  const base = groups[0];
  let parts = [base];
  let pointTiers = unit.pointTiers;
  if (models !== undefined) {
    if (base.minQuantity !== models || base.maxQuantity !== models) fail('not ' + String(models) + ' models');
    const ids = Array.from({ length: models }, (_, i) => (i === 0 ? base.id : base.id + '-' + String(i + 1)));
    parts = ids.map((id) => ({ ...base, id, minQuantity: 1, maxQuantity: 1, typeId: id }));
    pointTiers = unit.pointTiers.map((tier) => {
      if (Object.keys(tier.composition).join() !== base.id || tier.composition[base.id] !== models) {
        fail('a point tier that does not price all ' + String(models) + ' models');
      }
      return { ...tier, composition: Object.fromEntries(ids.map((id) => [id, 1])) };
    });
  }
  const wargear = buildCrucible(
    input,
    datasheet,
    parts.map((g) => g.id)
  );
  const added = Array.from(new Set(wargear.flatMap((w) => w.added)));
  return { modelGroups: Object.fromEntries(parts.map((g, i) => [g.id, dressed(g, wargear[i])])), pointTiers, added };
};
