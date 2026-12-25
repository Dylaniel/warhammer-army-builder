/**
 * The picks of a [Crucible] character as ordinary wargear (task 20.10): a god, at most one
 * specialism, an ability and weapons, each an option in a choice group, with every "only with X"
 * and every limit as `limitModifiers`. `parse-bsdata.ts` calls `applyCrucible` in place of
 * `buildWargear` and `attachLimits`.
 *
 * BSData says what a character can pick and what hides a pick: its conditions are judged in
 * every state of god, specialism and keyword-giving pick (`crucibleRead.ts`), and the answer is
 * written back as a condition over the held picks (`crucibleExpress.ts`). Print says how many,
 * and where it differs from BSData: `crucibleTable.ts`. The limits of a model's groups and
 * picks are worked out in `crucibleLimits.ts`.
 *
 * Pure apart from `run.used`; importable by tests.
 */

import type {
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
import { modelLimits, refTo } from './crucibleLimits';
import type { CharacterRules, GroupLimit } from './crucibleLimits';
import type { OptionRef, Variable } from './crucibleExpress';
import { CRUCIBLE_NAMES, CRUCIBLE_TABLE, USUAL_LIMITS } from './crucibleTable';
import type { CrucibleDatasheet, CruciblePagePick, CrucibleSection } from './crucibleTable';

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
export const rowKey = (row: CrucibleRow, kind: string, name: string): string =>
  row.datasheet.name + ' | ' + kind + ' | ' + slug(name);

/** Marks a row of the section as used: `unusedCrucibleRows` lists every other. */
export const markRow = (run: CrucibleRun, section: CrucibleSection, kind: string, name: string): void => {
  run.used.add(sectionKey(section, kind, name));
};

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
    Object.entries(section.keywords ?? {}).forEach(([pick, change]) => {
      [...(change.add ?? []), ...(change.remove ?? []), ...(change.drop ?? [])].forEach((name) =>
        keys.push(sectionKey(section, 'keyword ' + pick, name))
      );
    });
    Object.entries(section.brings ?? {}).forEach(([pick, weapons]) => {
      weapons.forEach((name) => keys.push(sectionKey(section, 'brings ' + pick, name)));
    });
    (section.armyMax ?? []).forEach((name) => keys.push(sectionKey(section, 'army max', name)));
    (section.explains ?? []).forEach((id) => keys.push(sectionKey(section, 'explains', id)));
    Object.keys(section.printed ?? {}).forEach((name) => keys.push(sectionKey(section, 'printed', name)));
    Object.values(section.datasheets).forEach((datasheet) => {
      if (datasheet.noStep === true) keys.push(sectionKey(section, 'no step', datasheet.name));
    });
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
      (datasheet.without ?? []).forEach((name) => keys.push(rowKey(row, 'without', name)));
      (datasheet.rules ?? []).forEach((id) => keys.push(rowKey(row, 'rules', id)));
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
  const paired = row.datasheet.pairedAbilities;
  const pairPicks =
    paired === undefined
      ? []
      : sheet.picks.filter(
          (p) => p.slot === 'abilities' && p.sources.some((s) => slug(s.subgroup ?? '') === slug(paired))
        );
  const pairedAbilityIds = new Set(pairPicks.length > 1 ? pairPicks.map((p) => p.id) : []);
  const maxOfSlot = (key: 'ranged' | 'pistols' | 'melee'): number =>
    Math.max(
      row.datasheet.limits?.[key] ?? USUAL_LIMITS[key],
      ...Object.values(row.datasheet.specialismLimits ?? {}).map((c) => c[key] ?? 0)
    );
  const exclusiveSlot = (slot: Slot): boolean => {
    if (slot === 'abilities') return true;
    if (
      slot === 'weapon-arm-1' ||
      slot === 'weapon-arm-2' ||
      slot === 'aux-weapons' ||
      slot === 'icarus-rocket-pod' ||
      slot === 'psychic-weapon' ||
      slot === 'ravenwing-weapons'
    ) {
      return true;
    }
    if (slot === 'ranged-weapons') {
      if (row.datasheet.instead !== undefined) return false;
      const hasCompanion = (row.section.companions ?? []).some(
        (c) =>
          sheet.picks.some((p) => p.slot === 'ranged-weapons' && slug(p.name) === slug(c.weapon)) &&
          sheet.picks.some((p) => p.slot === 'ranged-weapons' && slug(p.name) === slug(c.with))
      );
      return !hasCompanion && maxOfSlot('ranged') <= 1;
    }
    if (slot === 'pistols') return maxOfSlot('pistols') <= 1;
    if (slot === 'melee-weapons') return maxOfSlot('melee') <= 1;
    return false;
  };
  const pairedGivers = givers.filter((giver) => pairedAbilityIds.has(giver.id));
  pairedGivers.forEach((giver) => addVariable([giver], true));
  const otherGivers = givers.filter((giver) => !pairedAbilityIds.has(giver.id));
  Array.from(new Set(otherGivers.map((p) => p.slot))).forEach((slot) => {
    const inSlot = otherGivers.filter((p) => p.slot === slot);
    if (exclusiveSlot(slot)) addVariable(inSlot, true);
    else inSlot.forEach((giver) => addVariable([giver], true));
  });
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

/** What one model group of the character gets. */
export interface CrucibleWargear {
  options: WargearOption[];
  groups: WargearChoiceGroup[];
  equipped: string[];
  names: Record<string, string>;
  /** Entries from elsewhere whose weapon profiles this model's picks need. */
  added: XmlNode[];
  /** The picks behind `options`, in the same order. */
  picks: Pick[];
}

/** The names of the picks, slugged, mapped to the options a model group emits under them. */
const byName = (picks: Pick[]): Map<string, Pick[]> => {
  const out = new Map<string, Pick[]>();
  picks.forEach((pick) => out.set(slug(pick.name), (out.get(slug(pick.name)) ?? []).concat([pick])));
  return out;
};

export const buildCrucible = (
  input: Input,
  datasheet: XmlNode,
  modelGroupIds: string[],
  read: (sheet: CrucibleSheet) => void = () => {}
): CrucibleWargear[] => {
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
  read(sheet);
  const split = modelGroupIds.length > 1;
  const first = modelGroupIds[0];
  const sharedSlot = (slot: Slot): boolean => slot === 'god' || slot === 'specialisms';

  sheet.picks.forEach((pick) => {
    if (WEAPON_SLOTS.includes(pick.slot)) return;
    pick.sources.forEach((s) => s.chain.forEach((step) => refuseHidingLimits(step.part, context)));
  });

  // The gods of this catalogue: BSData hides the others by the army's faction alone.
  const godless = judgeOf(input, sheet, [], () => []);
  const gods = sheet.picks.filter((p) => p.slot === 'god' && godless.available(p, godless.variables.map(() => '')));
  const preset = gods.length === 1 ? gods[0] : undefined;
  const judge = judgeOf(input, sheet, gods, (pick) => [refTo(first, pick)]);
  if (split && judge.variables.some((v) => v.values.some((id) => id !== '' && !sheet.picks.some((p) => p.id === id && sharedSlot(p.slot))))) {
    throw new Error(context + ': a pick of one model changes keywords; not read for a split unit');
  }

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
  // A weapon a specialism brings is no pick while a specialism bringing it is held.
  const bringingByWeapon = new Map<string, Pick[]>();
  sheet.picks
    .filter((p) => p.slot === 'specialisms' && whenNot.has(p))
    .forEach((p) => {
      p.brought.forEach((name) => {
        const key = slug(name);
        bringingByWeapon.set(key, (bringingByWeapon.get(key) ?? []).concat([p]));
      });
    });
  once.forEach((pick) => {
    const bringers = bringingByWeapon.get(slug(pick.name));
    if (bringers === undefined || bringers.length === 0) return;
    const unavailable = express(
      judge.variables,
      (values) => !judge.available(pick, values) || judge.held(values).some((p) => bringers.includes(p))
    );
    if (unavailable === true) whenNot.delete(pick);
    else whenNot.set(pick, unavailable);
  });
  if (row.datasheet.only !== undefined) {
    const only = new Set(row.datasheet.only.flatMap((name) => own('only', name)));
    weapons.filter((p) => !only.has(p)).forEach((p) => whenNot.delete(p));
  }

  const inOrder = SLOTS.flatMap((slot) => sheet.picks.filter((p) => p.slot === slot && whenNot.has(p)));

  const required = new Set((row.datasheet.required ?? []).flatMap((name) => own('required', name)));
  const insteadOwn = new Set((row.datasheet.instead?.names ?? []).flatMap((name) => own('instead', name)));
  const joints = (row.section.joint ?? []).map((joint) => {
    if (new Set(joint.names.map(slug)).size < 2) {
      throw new Error(
        context + ': the shared limit of ' + row.section.section + ' names one weapon: ' + joint.names.join()
      );
    }
    return { joint, members: joint.names.flatMap((name) => meet('joint', name)).filter((p) => whenNot.has(p)) };
  });
  const companions = (row.section.companions ?? []).map((c) => ({
    weapon: meet('companion', c.weapon)[0] as Pick | undefined,
    other: meet('companion', c.with)[0] as Pick | undefined,
  }));

  const rules: CharacterRules = {
    context,
    datasheet: row.datasheet,
    modelGroupIds,
    judge,
    whenNot,
    once,
    required,
    insteadOwn,
    joints,
    companions,
  };
  Object.keys(row.datasheet.specialismLimits ?? {}).forEach((name) => {
    if (named.has(slug(name))) run.used.add(rowKey(row, 'limits', name));
  });

  return modelGroupIds.map((modelGroupId, model): CrucibleWargear => {
    const options: WargearOption[] = [];
    const emittedPicks: Pick[] = [];
    const groups: WargearChoiceGroup[] = [];
    const equipped: string[] = [];
    const names: Record<string, string> = {};
    sheet.fixed.forEach((name) => {
      equipped.push(slug(name));
      names[slug(name)] = name;
    });

    const mine = model === 0 ? inOrder : inOrder.filter((p) => !sharedSlot(p.slot));
    const mineIn = (slot: Slot): Pick[] => mine.filter((p) => p.slot === slot);
    const { groups: groupLimit, maxOf, modifiers, paired } = modelLimits(rules, modelGroupId, mine);
    if (paired !== undefined) run.used.add(rowKey(row, 'paired', paired));

    // --- emit ---------------------------------------------------------------
    SLOTS.forEach((slot) => {
      const picks = mineIn(slot);
      if (picks.length === 0) return;
      const limit = groupLimit.get(slot) as GroupLimit;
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
        emittedPicks.push(pick);
      });
    });
    const added = mine.flatMap((pick) => (pick.from === undefined ? [] : [pick.from]));
    return { options, groups, equipped, names, added, picks: emittedPicks };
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
  /** The datasheet's picks as read, and those of each model group by its id. */
  sheet: CrucibleSheet;
  picks: Map<string, Pick[]>;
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
  let read: CrucibleSheet | undefined;
  const wargear = buildCrucible(
    input,
    datasheet,
    parts.map((g) => g.id),
    (sheet) => {
      read = sheet;
    }
  );
  const added = Array.from(new Set(wargear.flatMap((w) => w.added)));
  return {
    modelGroups: Object.fromEntries(parts.map((g, i) => [g.id, dressed(g, wargear[i])])),
    pointTiers,
    added,
    sheet: read as CrucibleSheet,
    picks: new Map(parts.map((g, i) => [g.id, wargear[i].picks])),
  };
};
