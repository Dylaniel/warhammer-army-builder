/**
 * What holding one [Crucible] pick does to the datasheet (task 20.20): its characteristics, its
 * keywords and its abilities, each as the difference between the datasheet with nothing held and
 * with that pick held, plus what the pick's own entry holds. `crucibleUnit.ts` calls it.
 *
 * A modifier on a statline, a cost or a profile of a pick that is not read here fails the run.
 * Pure apart from `run.used`; importable by tests.
 */

import type { Ability, PickEffect } from '../../src/types/army';
import { ABILITY_PROFILE, CHOICE_ABILITY_PROFILES, EXPLAINING_RULE_LINKS, WEAPON_ABILITY_RULES } from './abilities';
import { keptCandidates } from './abilities';
import type { Candidate } from './abilities';
import { META_SUBTREES, attr, listOf, resolve, slug } from './common';
import type { SourceIndex, XmlNode } from './common';
import { LEFT_OUT, WEAPON_SLOTS, categoryNames, conditionIds, modifiersOf } from './crucibleRead';
import type { Modifier, Part, Pick } from './crucibleRead';
import { applies, hiddenIn, modifiersOn, ownersOf } from './crucibleState';
import type { HeldState } from './crucibleState';
import { characteristics } from './modelEntries';

/* ------------------------------------------------------------------ */
/* Context and states                                                  */
/* ------------------------------------------------------------------ */

export interface EffectContext {
  index: SourceIndex;
  catalogueId: string;
  context: string;
  /** The datasheet and its model entry. */
  nodes: XmlNode[];
  /** The datasheet's own categories, by id. */
  categories: string[];
  /** The catalogue's own chapter, if any. */
  chapters: Part[];
  /** Every pick of the datasheet. */
  picks: Pick[];
  /** Every ability the datasheet itself holds, the picks' entries not walked. */
  ordered: Candidate[];
  /** Further catalogues for single rules, by rule id, as for the datasheet's own (`ALSO_JUDGED_IN`). */
  ruleCatalogueIds?: ReadonlyMap<string, readonly string[]>;
  /** Whether a rule link of a pick only explains the pick's text (`CRUCIBLE_EXPLAINING_LINKS`). */
  explains?: (linkId: string) => boolean;
}

/** The entries a pick is listed as, or the entry it is borrowed from. */
export const partsOf = (pick: Pick): Part[] => {
  if (pick.sources.length > 0) return pick.sources.map((source) => source.chain[source.chain.length - 1].part);
  return pick.from === undefined ? [] : [{ node: pick.from }];
};

const idsOfPick = (pick: Pick): string[] => pick.sources.flatMap((source) => source.ids);

/** The state with these picks held, their keyword changes applied in turn. */
export const stateWith = (context: EffectContext, held: Pick[]): HeldState => {
  const state: HeldState = {
    index: context.index,
    context: context.context,
    catalogueId: context.catalogueId,
    ownIds: new Set(context.nodes.map((node) => attr(node, 'id') ?? '')),
    held: held.map(idsOfPick),
    keywords: new Set(context.categories),
  };
  const parts: Part[] = context.nodes.map((node) => ({ node }));
  context.chapters
    .filter((part) => !hiddenIn(part, state))
    .forEach((part) => {
      parts.push(part);
      state.held.push(ownersOf(part).map((owner) => attr(owner, 'id') ?? ''));
    });
  held.forEach((pick) => parts.push(...partsOf(pick).slice(0, 1)));
  parts.forEach((part) => {
    modifiersOn(part, 'category').forEach((modifier) => {
      const type = attr(modifier.node, 'type');
      // Which category is shown first; it gives and takes no keyword.
      if (type === 'set-primary' || type === 'unset-primary') return;
      if (type !== 'add' && type !== 'remove') {
        throw new Error(context.context + ': category modifier not read: ' + String(type));
      }
      if (!applies(modifier, state)) return;
      const category = attr(modifier.node, 'value') ?? '';
      if (type === 'add') state.keywords.add(category);
      else state.keywords.delete(category);
    });
  });
  return state;
};

/* ------------------------------------------------------------------ */
/* Keywords                                                            */
/* ------------------------------------------------------------------ */

/** A keyword as it is shown; `undefined` for BSData's own helper categories. */
const shownKeyword = (name: string): string | undefined =>
  /non-Battleline$/i.test(name) ? undefined : name.replace(/^Faction:\s*/, '');

export const keywordNames = (context: EffectContext, ids: Iterable<string>): string[] => {
  const names = categoryNames(context.index);
  const out: string[] = [];
  Array.from(ids).forEach((id) => {
    const shown = shownKeyword(names.get(id) ?? '');
    if (shown !== undefined && shown !== '' && !out.some((other) => slug(other) === slug(shown))) out.push(shown);
  });
  return out;
};

export interface KeywordChange {
  add: string[];
  remove: string[];
}

export const keywordsOf = (context: EffectContext, pick: Pick): KeywordChange => {
  const base = stateWith(context, []).keywords;
  const held = stateWith(context, [pick]).keywords;
  return {
    add: keywordNames(context, Array.from(held).filter((id) => !base.has(id))),
    remove: keywordNames(context, Array.from(base).filter((id) => !held.has(id))),
  };
};

/* ------------------------------------------------------------------ */
/* Characteristics                                                     */
/* ------------------------------------------------------------------ */

const STAT_KEYS = {
  M: 'movement',
  T: 'toughness',
  SV: 'save',
  W: 'wounds',
  LD: 'leadership',
  OC: 'objectiveControl',
} as const;
type StatKey = (typeof STAT_KEYS)[keyof typeof STAT_KEYS];
const RAISED: readonly StatKey[] = ['movement', 'toughness', 'wounds'];
const NUMBERS: readonly StatKey[] = [...RAISED, 'objectiveControl'];

const fieldName = (index: SourceIndex, modifier: Modifier): string => {
  const field = attr(modifier.node, 'field') ?? '';
  const node = resolve(index, field);
  return (node === undefined ? undefined : attr(node, 'name')) ?? field;
};

export interface StatChange {
  set: Partial<Record<StatKey | 'invulnerableSave', number | string>>;
  add: Partial<Record<'movement' | 'toughness' | 'wounds', number>>;
}

/** A label BSData writes where a characteristic is changed: the entry's own name. */
const isLabel = (context: EffectContext, modifier: Modifier, entryName: string): boolean =>
  attr(modifier.node, 'type') === 'append' &&
  (fieldName(context.index, modifier) === 'annotation' || slug(attr(modifier.node, 'value') ?? '') === slug(entryName));

/** One modifier of a characteristic, added to what is gathered; anything else throws. */
const readStat = (context: EffectContext, modifier: Modifier, entryName: string, into: StatChange): void => {
  if (isLabel(context, modifier, entryName)) return;
  const unread = (): Error =>
    new Error(
      context.context +
        ': statline modifier not read: ' +
        [entryName, attr(modifier.node, 'type'), fieldName(context.index, modifier)].join(' ')
    );
  const key = STAT_KEYS[fieldName(context.index, modifier) as keyof typeof STAT_KEYS] as StatKey | undefined;
  const type = attr(modifier.node, 'type');
  const raw = (attr(modifier.node, 'value') ?? '').trim();
  if (key === undefined || listOf(modifier.node, 'repeats', 'repeat').length > 0) throw unread();
  const number = Number(raw.replace(/["+]/g, ''));
  if (type === 'set') {
    const value = NUMBERS.includes(key) ? number : raw;
    if ((NUMBERS.includes(key) && !Number.isInteger(number)) || raw === '') throw unread();
    if (into.set[key] !== undefined && into.set[key] !== value) throw unread();
    into.set[key] = value;
    return;
  }
  if (!RAISED.includes(key) || !Number.isInteger(number) || (type !== 'increment' && type !== 'decrement')) {
    throw unread();
  }
  const raised = key as 'movement' | 'toughness' | 'wounds';
  into.add[raised] = (into.add[raised] ?? 0) + (type === 'increment' ? number : -number);
};

/** The Unit profiles of the datasheet and its model: BSData changes some of them by pick. */
const unitProfiles = (context: EffectContext): XmlNode[] =>
  context.nodes.flatMap((node) =>
    listOf(node, 'profiles', 'profile').filter((profile) => attr(profile, 'typeName') === 'Unit')
  );

/** Whether a modifier's conditions count one of the datasheet's picks. */
const dependsOnPicks = (context: EffectContext, part: Part): boolean => {
  const ids = new Set(context.picks.flatMap(idsOfPick));
  return conditionIds(part).some((id) => ids.has(id));
};

export const statsOf = (context: EffectContext, pick: Pick): StatChange => {
  const change: StatChange = { set: {}, add: {} };
  const held = stateWith(context, [pick]);
  const none = stateWith(context, []);
  const part = partsOf(pick)[0];
  if (part !== undefined) {
    ownersOf(part).forEach((owner) => {
      modifiersOf(owner).forEach((modifier) => {
        const field = attr(modifier.node, 'field') ?? '';
        const affects = attr(modifier.node, 'affects') ?? '';
        const fail = (what: string): never => {
          throw new Error(context.context + ': ' + what + ' modifier not read: ' + pick.name);
        };
        if (field === context.index.ptsTypeId) fail('cost');
        // Without a profile it affects, it changes a limit, a name or a category: none of this.
        if (!/profiles\./.test(affects)) return;
        if (/profiles\.Unit$/.test(affects)) {
          if (applies(modifier, held)) readStat(context, modifier, attr(part.node, 'name') ?? '', change);
          return;
        }
        // Keywords a pick's text puts on the unit's weapons stay text (design, "Weapon keywords").
        const name = fieldName(context.index, modifier);
        if (attr(modifier.node, 'type') === 'append' && (name === 'Keywords' || name === 'annotation')) return;
        if (/Weapons$/.test(affects) && !applies(modifier, held)) return;
        fail('profile');
      });
    });
  }
  unitProfiles(context).forEach((profile) => {
    modifiersOf(profile).forEach((modifier) => {
      if (applies(modifier, held) && !applies(modifier, none)) {
        readStat(context, modifier, attr(profile, 'name') ?? '', change);
      }
    });
  });
  return change;
};

/* ------------------------------------------------------------------ */
/* Abilities                                                           */
/* ------------------------------------------------------------------ */

interface Shown {
  name: string;
  /** The name with what BSData appends to it, e.g. a distance. */
  fullName: string;
  description: string;
  rule: boolean;
}

const isAbilityProfile = (profile: XmlNode): boolean => {
  const type = attr(profile, 'typeName') ?? '';
  return type === ABILITY_PROFILE || CHOICE_ABILITY_PROFILES.includes(type);
};

const profileText = (profile: XmlNode): string => {
  const texts = characteristics(profile);
  return (texts.get('Description') ?? Array.from(texts.values())[0] ?? '').trim();
};

/** A name or text with BSData's `set` and `append` modifiers on it, those that hold. */
const changed = (
  context: EffectContext,
  part: Part,
  state: HeldState,
  field: 'name' | 'Description',
  base: string
): string =>
  ownersOf(part)
    .flatMap((owner) => modifiersOf(owner))
    .filter((modifier) => fieldName(context.index, modifier) === field)
    .reduce((value, modifier) => {
      const type = attr(modifier.node, 'type');
      if (type !== 'set' && type !== 'append') {
        throw new Error(context.context + ': ' + field + ' modifier not read: ' + String(type));
      }
      if (!applies(modifier, state)) return value;
      const to = (attr(modifier.node, 'value') ?? '').trim();
      if (type === 'set') return to;
      return value + (field === 'name' ? ' ' : '\n') + to;
    }, base);

/** A profile or rule as it reads in this state; `undefined` while it is hidden. */
const shownOf = (context: EffectContext, part: Part, state: HeldState, rule: boolean): Shown | undefined => {
  if (hiddenIn(part, state)) return undefined;
  const name = attr(part.node, 'name') || (part.link === undefined ? '' : (attr(part.link, 'name') ?? ''));
  const description = rule
    ? String((part.node as { description?: unknown }).description ?? '').trim()
    : changed(context, part, state, 'Description', profileText(part.node));
  if (name === '' || description === '') return undefined;
  const fullName = changed(context, part, state, 'name', name);
  return { name, fullName, description, rule };
};

/** The datasheet's own abilities as they read with these picks held. */
export const datasheetAbilities = (context: EffectContext, held: Pick[]): Shown[] => {
  const state = stateWith(context, held);
  const shown = new Map<Candidate, Shown>();
  context.ordered.forEach((candidate) => {
    const part = candidate.part;
    if (part === undefined) return;
    if (!dependsOnPicks(context, part)) {
      if (candidate.left !== undefined) return;
      const rule = attr(part.node, 'typeName') === undefined;
      shown.set(candidate, {
        name: candidate.name,
        fullName: rule ? changed(context, part, state, 'name', candidate.name) : candidate.name,
        description: candidate.description,
        rule,
      });
      return;
    }
    const result = shownOf(context, part, state, attr(part.node, 'typeName') === undefined);
    if (result !== undefined) shown.set(candidate, result);
  });
  const kept = keptCandidates(
    Array.from(shown.entries()).map(([candidate, result]) => ({
      ...candidate,
      description: result.description,
      left: undefined,
      source: candidate,
    }))
  );
  return kept.map((candidate) => shown.get(candidate.source) as Shown);
};

/** The abilities the pick's own entries hold, and what they hold in turn. */
export const ownAbilities = (context: EffectContext, pick: Pick): Shown[] => {
  const state = stateWith(context, [pick]);
  const weapon = WEAPON_SLOTS.includes(pick.slot);
  const out: Shown[] = [];
  const seen = new Set<XmlNode>();
  const add = (shown: Shown | undefined): void => {
    if (shown !== undefined && !out.some((other) => other.fullName === shown.fullName)) out.push(shown);
  };
  const rule = (part: Part): void => {
    const name = attr(part.node, 'name') ?? '';
    const linkId = (part.link === undefined ? undefined : attr(part.link, 'id')) ?? '';
    if (weapon || WEAPON_ABILITY_RULES.has(name) || EXPLAINING_RULE_LINKS.includes(linkId)) return;
    if (context.explains?.(linkId)) return;
    const further = context.ruleCatalogueIds?.get(attr(part.node, 'id') ?? '') ?? [];
    const catalogues = [state.catalogueId, ...further];
    add(catalogues.map((catalogueId) => shownOf(context, part, { ...state, catalogueId }, true)).find(Boolean));
  };
  const read = (part: Part): void => {
    if (seen.has(part.node)) return;
    seen.add(part.node);
    ownersOf(part).forEach((owner) => {
      listOf(owner, 'profiles', 'profile')
        .filter(isAbilityProfile)
        .forEach((profile) => add(shownOf(context, { node: profile }, state, false)));
      listOf(owner, 'infoLinks', 'infoLink').forEach((link) => {
        const target = resolve(context.index, attr(link, 'targetId'));
        if (target === undefined) throw new Error(context.context + ': link without a target in ' + pick.name);
        if (attr(link, 'type') === 'infoGroup') {
          if (!hiddenIn({ node: target, link }, state)) read({ node: target, link });
        } else if (attr(target, 'typeName') === undefined) {
          rule({ node: target, link });
        } else if (isAbilityProfile(target)) {
          add(shownOf(context, { node: target, link }, state, false));
        }
      });
      listOf(owner, 'infoGroups', 'infoGroup').forEach((group) => {
        if (!hiddenIn({ node: group }, state)) read({ node: group });
      });
      listOf(owner, 'rules', 'rule').forEach((node) => rule({ node }));
      const children: Part[] = [
        ...listOf(owner, 'selectionEntries', 'selectionEntry').map((node) => ({ node })),
        ...listOf(owner, 'selectionEntryGroups', 'selectionEntryGroup').map((node) => ({ node })),
        ...listOf(owner, 'entryLinks', 'entryLink').flatMap((link) => {
          const node = resolve(context.index, attr(link, 'targetId'));
          return node === undefined ? [] : [{ node, link }];
        }),
      ];
      children
        .filter((child) => {
          const names = ownersOf(child).map((o) => attr(o, 'name') ?? '');
          return !names.some((name) => LEFT_OUT.includes(name) || META_SUBTREES.includes(name));
        })
        .forEach((child) => {
          if (!hiddenIn(child, state)) read(child);
        });
    });
  };
  partsOf(pick).slice(0, 1).forEach(read);
  return out;
};

const INVULNERABLE_NAME = /^Invulnerable Save\b/i;

export const isInvulnerableEntry = (name: string): boolean => INVULNERABLE_NAME.test(name);

/** The roll an "Invulnerable Save" entry gives. */
export const invulnerableRoll = (context: string, name: string, description: string): string => {
  const found = /\(([2-6]\+)\)/.exec(name) ?? /\b([2-6]\+) invulnerable save/i.exec(description);
  if (found === null) throw new Error(context + ': no roll in the invulnerable save ' + name);
  return found[1];
};

/** A save the model itself is given by a pick's own words. */
const SAVE_IN_TEXT = /\b(?:this model|it) has (?:a )?([2-6]\+) invulnerable save(?! against)/i;

/** A whole sentence that gives every model of the unit a save, with no condition before or after it. */
const UNIT_SAVE =
  /^models in this unit have (?:an? ([2-6]\+) invulnerable save|an invulnerable save(?: characteristic)? of ([2-6]\+))\.?$/i;

/** The save a text gives the model's whole unit without a condition, if it does. */
export const unitSaveOf = (description: string): string | undefined =>
  description
    .replace(/[\^*■]/g, '')
    .split(/(?<=\.)\s+|\n+/)
    .map((sentence) => UNIT_SAVE.exec(sentence.trim()))
    .flatMap((found) => (found === null ? [] : [found[1] ?? found[2]]))[0];

export interface PickAbilities {
  abilities: Ability[];
  removeAbilities: string[];
  invulnerableSave?: string;
}

const same = (a: string, b: string): boolean => {
  const plain = (s: string): string => s.replace(/[\^*■]/g, '').replace(/\s+/g, ' ').trim();
  return plain(a) === plain(b);
};

export const abilitiesOf = (context: EffectContext, pick: Pick): PickAbilities => {
  const base = datasheetAbilities(context, []);
  const held = datasheetAbilities(context, [pick]);
  const own = WEAPON_SLOTS.includes(pick.slot) ? [] : ownAbilities(context, pick);
  const adds = new Map<string, Ability>();
  const removes = new Set<string>();
  let invulnerableSave: string | undefined;

  const give = (name: string, description: string): void => {
    if (isInvulnerableEntry(name)) invulnerableSave = invulnerableRoll(context.context, name, description);
    else adds.set(name, { name, description });
  };

  // An ability is named with its value ("Deadly Demise D3"), so that is what the sheet holds.
  base.forEach((before) => {
    const after = held.find((shown) => shown.name === before.name);
    // A list of units that BSData hides is not replaced by the core rule's own words.
    if (after === undefined || (after.rule && !before.rule)) {
      removes.add(before.fullName);
      return;
    }
    if (after.fullName !== before.fullName) {
      removes.add(before.fullName);
      give(after.fullName, after.description);
    } else if (!same(after.description, before.description)) {
      give(after.fullName, after.description);
    }
  });
  held
    .filter((after) => !base.some((before) => before.name === after.name))
    .forEach((after) => give(after.fullName, after.description));

  own.forEach((shown) => {
    const before = base.find((other) => other.fullName === shown.fullName);
    if (before !== undefined && same(before.description, shown.description) && !adds.has(before.fullName)) return;
    // The pick's own text goes under its name in the data.
    const entry = partsOf(pick)[0];
    const ownName = entry !== undefined && slug(shown.name) === slug(attr(entry.node, 'name') ?? '');
    give(ownName ? pick.name : shown.fullName, shown.description);
    if (WEAPON_SLOTS.includes(pick.slot)) return;
    const said = SAVE_IN_TEXT.exec(shown.description)?.[1] ?? unitSaveOf(shown.description);
    if (said !== undefined && !isInvulnerableEntry(shown.name)) invulnerableSave = said;
  });
  // A replaced name is not removed as well: the app puts the new one in its place.
  adds.forEach((_, name) => removes.delete(name));

  const out: PickAbilities = {
    abilities: Array.from(adds.values()),
    removeAbilities: Array.from(removes).filter((name) => !isInvulnerableEntry(name)),
  };
  if (invulnerableSave !== undefined) out.invulnerableSave = invulnerableSave;
  return out;
};

/** The effect's parts that are there, in the order the data writes them. */
export const effectOf = (parts: {
  abilities?: Ability[];
  removeAbilities?: string[];
  set?: StatChange['set'];
  add?: StatChange['add'];
  weaponIds?: string[];
  keywords?: KeywordChange;
}): PickEffect | undefined => {
  const out: PickEffect = {};
  if (parts.abilities !== undefined && parts.abilities.length > 0) out.abilities = parts.abilities;
  if (parts.removeAbilities !== undefined && parts.removeAbilities.length > 0) {
    out.removeAbilities = parts.removeAbilities;
  }
  if (parts.set !== undefined && Object.keys(parts.set).length > 0) out.set = parts.set;
  if (parts.add !== undefined && Object.keys(parts.add).length > 0) out.add = parts.add;
  if (parts.weaponIds !== undefined && parts.weaponIds.length > 0) out.weaponIds = parts.weaponIds;
  const keywords: NonNullable<PickEffect['keywords']> = {};
  if ((parts.keywords?.add.length ?? 0) > 0) keywords.add = parts.keywords?.add;
  if ((parts.keywords?.remove.length ?? 0) > 0) keywords.remove = parts.keywords?.remove;
  if (Object.keys(keywords).length > 0) out.keywords = keywords;
  return Object.keys(out).length > 0 ? out : undefined;
};
