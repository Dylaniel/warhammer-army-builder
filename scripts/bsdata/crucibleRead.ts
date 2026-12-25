/**
 * Reads a [Crucible] datasheet's picks from BSData, and judges BSData's conditions on them
 * (task 20.10): which entries are picks, which keywords the held ones add and remove, and
 * whether a pick can be seen in a given state. `crucible.ts` turns the answers into options
 * and limits. Pure; importable by tests.
 *
 * Every form of modifier and condition that decides visibility or keywords is read here or
 * fails the run, naming the datasheet. Changes of a `selections` limit are not read: print's
 * limits are in `crucibleTable.ts`. Only a `set` of a god's, specialism's or ability's `max`
 * to 0, which hides it, fails the run.
 */

import {
  META_SUBTREES,
  MELEE_PROFILE,
  RANGED_PROFILE,
  attr,
  listOf,
  profilesOf,
  resolve,
  slug,
} from './common';
import type { SourceIndex, XmlNode } from './common';

/** The pick groups of a [Crucible] character, in the order they are shown. */
export const SLOTS = [
  'god',
  'specialisms',
  'abilities',
  'weapon-arm-1',
  'weapon-arm-2',
  'aux-weapons',
  'icarus-rocket-pod',
  'ranged-weapons',
  'psychic-weapon',
  'ravenwing-weapons',
  'pistols',
  'melee-weapons',
] as const;
export type Slot = (typeof SLOTS)[number];

export const WEAPON_SLOTS: readonly Slot[] = SLOTS.filter((s) => s !== 'god' && s !== 'specialisms' && s !== 'abilities');

/** A Dreadnought's weapon groups, by BSData name. */
const DREADNOUGHT_GROUPS: Record<string, Slot> = {
  'weapon arm 1': 'weapon-arm-1',
  'weapon arm 2': 'weapon-arm-2',
  'aux weapons': 'aux-weapons',
  'icarus rocket pod': 'icarus-rocket-pod',
};

/** A weapon BSData lists outside its weapon groups. */
export interface LooseWeapon {
  name: string;
  /** Where it is offered, under the id of its name alone; absent: never offered. */
  slot?: Slot;
}

/** An entry or group as it is reached: the node, and the link that leads to it. */
export interface Part {
  node: XmlNode;
  link?: XmlNode;
}

export interface ChainStep {
  part: Part;
  /** Set on the group that makes its entries ranged weapons or pistols. */
  weaponGroup?: 'ranged' | 'pistols';
}

/** One place in BSData a pick is listed. */
export interface Source {
  /** The groups it is listed in, outermost first, then the entry itself. */
  chain: ChainStep[];
  /** Ids a condition can count it by: its entry's, its link's and its groups'. */
  ids: string[];
  /** The innermost group below the pick group, e.g. a god's or "Cryptek Abilities". */
  subgroup?: string;
}

export interface Pick {
  slot: Slot;
  /**
   * Option id: `<slot>-<slug of the name>`, plus the god where one name has two profiles. A loose
   * weapon, and a group's one pick of its own name, have the slug alone.
   */
  id: string;
  name: string;
  sources: Source[];
  /** Weapons a specialism brings with it. */
  brought: string[];
  /** An entry from elsewhere whose weapon profiles the unit needs for this pick. */
  from?: XmlNode;
  /** Offered only while this specialism is held. */
  with?: string;
}

export interface CrucibleSheet {
  picks: Pick[];
  /** Weapons the character always carries, by name. */
  fixed: string[];
  /** The datasheet's own categories (keywords), by id. */
  categories: string[];
  /** The datasheet and its model entry: what `instanceOf` and a `scope` can name. */
  nodes: XmlNode[];
  /** Ids of what the datasheet lists that is no pick: fixed equipment, what a pick brings. */
  unpicked: Set<string>;
  /** Ids of the entries a name of the names table was used for. */
  renamed: string[];
  /** The entries of BSData's "Chapter" group, which is no pick of the player's. */
  chapters: Part[];
  /** Slugs of the loose weapons met. */
  loose: string[];
}

/** Whether the entry or group has a modifier on its categories, of any kind. */
const changesCategories = (part: Part): boolean =>
  (part.link === undefined ? [part.node] : [part.node, part.link]).some((owner) =>
    modifiersOf(owner).some((m) => attr(m.node, 'field') === 'category')
  );

/* ------------------------------------------------------------------ */
/* Walking                                                             */
/* ------------------------------------------------------------------ */

interface Child {
  part: Part;
  isGroup: boolean;
  name: string;
}

/** BSData's name of the entry or group, without the footnote marks it ends some names with. */
const nameOf = (part: Part): string =>
  ((part.link === undefined ? undefined : attr(part.link, 'name')) ?? attr(part.node, 'name') ?? '')
    .replace(/(?:\s*[*±†])+\s*$/, '');

const childrenOf = (index: SourceIndex, part: Part, context: string): Child[] => {
  const out: Child[] = [];
  const owners = part.link === undefined ? [part.node] : [part.node, part.link];
  owners.forEach((owner) => {
    const add = (child: Part, isGroup: boolean): void => {
      out.push({ part: child, isGroup, name: nameOf(child) });
    };
    listOf(owner, 'selectionEntries', 'selectionEntry').forEach((node) => add({ node }, false));
    listOf(owner, 'selectionEntryGroups', 'selectionEntryGroup').forEach((node) => add({ node }, true));
    listOf(owner, 'entryLinks', 'entryLink').forEach((link) => {
      const node = resolve(index, attr(link, 'targetId'));
      if (node === undefined) throw new Error(context + ': link without a target: ' + (attr(link, 'name') ?? ''));
      add({ node, link }, attr(link, 'type') === 'selectionEntryGroup');
    });
  });
  return out;
};

export const idsOf = (part: Part): string[] =>
  [attr(part.node, 'id'), part.link === undefined ? undefined : attr(part.link, 'id')].filter(
    (id): id is string => id !== undefined
  );

/** Roster bookkeeping and picks every unit leaves out. */
export const LEFT_OUT = [...META_SUBTREES, 'Enhancements', 'Warlord', 'Mark of Chaos', 'Weapon Upgrades'];

/** The weapon profiles an entry holds, itself or beneath it. */
const weaponProfiles = (index: SourceIndex, part: Part, context: string, depth = 0): XmlNode[] => {
  const owners = part.link === undefined ? [part.node] : [part.node, part.link];
  const own = owners.flatMap((owner) =>
    profilesOf(owner, RANGED_PROFILE, index).concat(profilesOf(owner, MELEE_PROFILE, index))
  );
  if (depth >= 3) return own;
  return own.concat(
    childrenOf(index, part, context)
      .filter((child) => LEFT_OUT.indexOf(child.name) === -1)
      .flatMap((child) => weaponProfiles(index, child.part, context, depth + 1))
  );
};

/** What an entry's weapon profiles say, without their names: equal for equal profiles. */
const profileKey = (index: SourceIndex, part: Part, context: string): string =>
  weaponProfiles(index, part, context)
    .map((profile) =>
      JSON.stringify([
        attr(profile, 'typeName'),
        listOf(profile, 'characteristics', 'characteristic').map((c) => [attr(c, 'name'), c['#text'] ?? '']),
      ])
    )
    .sort()
    .join('|');

const broughtBy = (index: SourceIndex, part: Part, context: string): string[] =>
  childrenOf(index, part, context)
    .filter((child) => LEFT_OUT.indexOf(child.name) === -1)
    .flatMap((child) =>
      !child.isGroup && weaponProfiles(index, child.part, context).length > 0
        ? [child.name]
        : broughtBy(index, child.part, context)
    );

interface Raw {
  slot: Slot;
  name: string;
  source: Source;
  profile: string;
  brought: string[];
  /** Where the id is not made from the slot and the name. */
  id?: string;
}

const slotOfGroup = (name: string): Slot | 'weapons' | undefined => {
  if (/^patron specialisms$/i.test(name)) return 'god';
  if (/^specialisms?$/i.test(name)) return 'specialisms';
  if (/^(ability|abilities|abilties)$/i.test(name)) return 'abilities';
  if (/^weapons$/i.test(name)) return 'weapons';
  return undefined;
};

/**
 * The picks, fixed weapons and keywords of a datasheet. `names` renames a specialism or ability
 * by the id of its entry; `loose` says what to do with the weapons outside the weapon groups.
 */
export const readSheet = (
  index: SourceIndex,
  datasheet: XmlNode,
  context: string,
  words: { names?: Record<string, string>; loose?: LooseWeapon[] } = {}
): CrucibleSheet => {
  const names = words.names ?? {};
  const raws: Raw[] = [];
  const renamed: string[] = [];
  const chapters: Part[] = [];
  const looseMet: string[] = [];
  const unpicked = new Set<string>();
  /**
   * Keywords are read from a pick's own entry, the datasheet, its model and its chapter. A change
   * anywhere else on the datasheet fails the run, `set-primary` ones included. Two places are not
   * looked at: the entries left out (`LEFT_OUT`) and the weapons borrowed from another datasheet.
   */
  const refuseKeywords = (part: Part): void => {
    if (changesCategories(part)) throw new Error(context + ': keyword change not read: ' + nameOf(part));
  };
  const notAPick = (part: Part): void => idsOf(part).forEach((id) => unpicked.add(id));
  /** What an entry holds is no pick, although it can be carried with the entry. */
  const within = (part: Part, seen: XmlNode[] = []): void => {
    childrenOf(index, part, context).forEach((child) => {
      if (LEFT_OUT.indexOf(child.name) !== -1 || seen.indexOf(child.part.node) !== -1) return;
      refuseKeywords(child.part);
      notAPick(child.part);
      within(child.part, seen.concat([child.part.node]));
    });
  };
  /** Takes the entry if it is a loose weapon of the table. */
  const takenLoose = (child: Child): boolean => {
    const found = (words.loose ?? []).find((weapon) => slug(weapon.name) === slug(child.name));
    if (found === undefined) return false;
    looseMet.push(slug(found.name));
    within(child.part);
    if (found.slot === undefined) {
      refuseKeywords(child.part);
      notAPick(child.part);
    }
    if (found.slot !== undefined) {
      raws.push({
        slot: found.slot,
        name: child.name,
        id: slug(child.name),
        source: { chain: [{ part: child.part }], ids: idsOf(child.part) },
        profile: profileKey(index, child.part, context),
        brought: [],
      });
    }
    return true;
  };
  const nameFor = (slot: Slot | 'weapons', child: Child): string => {
    if (slot !== 'specialisms' && slot !== 'abilities') return child.name;
    const id = idsOf(child.part).find((found) => names[found] !== undefined);
    if (id === undefined) return child.name;
    renamed.push(id);
    return names[id];
  };
  const fixed: string[] = [];
  const nodes: XmlNode[] = [datasheet];

  const walk = (part: Part, slot: Slot | 'weapons', chain: ChainStep[], ids: string[], subgroup?: string): void => {
    childrenOf(index, part, context).forEach((child) => {
      if (LEFT_OUT.indexOf(child.name) !== -1) return;
      const childIds = ids.concat(idsOf(child.part));
      if (child.isGroup) {
        refuseKeywords(child.part);
        let next = slot;
        const step: ChainStep = { part: child.part };
        let inner: string | undefined = child.name;
        if (slot === 'weapons' || WEAPON_SLOTS.indexOf(slot) !== -1) {
          const kind: Slot | undefined =
            DREADNOUGHT_GROUPS[child.name.toLowerCase()] ??
            (/ranged/i.test(child.name)
              ? 'ranged-weapons'
              : /pistol/i.test(child.name)
                ? 'pistols'
                : /melee/i.test(child.name)
                  ? 'melee-weapons'
                  : undefined);
          if (kind !== undefined) {
            next = kind;
            inner = subgroup;
            if (kind === 'ranged-weapons') step.weaponGroup = 'ranged';
            if (kind === 'pistols') step.weaponGroup = 'pistols';
          }
        }
        walk(child.part, next, chain.concat([step]), childIds, inner);
        return;
      }
      if (slot === 'weapons') {
        if (takenLoose(child)) return;
        throw new Error(context + ': weapon in no ranged, pistol or melee group: ' + child.name);
      }
      within(child.part);
      const source: Source = { chain: chain.concat([{ part: child.part }]), ids: childIds };
      if (subgroup !== undefined) source.subgroup = subgroup;
      raws.push({
        slot,
        name: nameFor(slot, child),
        source,
        profile: WEAPON_SLOTS.indexOf(slot) !== -1 ? profileKey(index, child.part, context) : '',
        brought: slot === 'specialisms' ? broughtBy(index, child.part, context) : [],
      });
    });
  };

  const top = (part: Part): void => {
    childrenOf(index, part, context).forEach((child) => {
      if (LEFT_OUT.indexOf(child.name) !== -1) return;
      if (child.isGroup) {
        refuseKeywords(child.part);
        if (child.name === 'Chapter') {
          childrenOf(index, child.part, context).forEach((chapter) => {
            chapters.push(chapter.part);
            within(chapter.part);
          });
          return;
        }
        const slot = slotOfGroup(child.name);
        if (slot === undefined) throw new Error(context + ': pick group not read: ' + child.name);
        walk(child.part, slot, [{ part: child.part }], idsOf(child.part));
        return;
      }
      if (attr(child.part.node, 'type') === 'model') {
        nodes.push(child.part.node);
        // The model's own keyword changes are applied, those of a link to it are not.
        if (child.part.link !== undefined) refuseKeywords({ node: child.part.link });
        notAPick(child.part);
        top(child.part);
        return;
      }
      if (takenLoose(child)) return;
      const owners = child.part.link === undefined ? [child.part.node] : [child.part.node, child.part.link];
      const carried = owners
        .flatMap((owner) => listOf(owner, 'constraints', 'constraint'))
        .some((c) => attr(c, 'type') === 'min' && Number(attr(c, 'value')) >= 1);
      if (!carried || weaponProfiles(index, child.part, context).length === 0) {
        throw new Error(context + ': entry that is neither a pick group nor a carried weapon: ' + child.name);
      }
      refuseKeywords(child.part);
      notAPick(child.part);
      within(child.part);
      fixed.push(child.name);
    });
  };
  notAPick({ node: datasheet });
  top({ node: datasheet });

  // One pick per name and group; one per profile where the profiles differ.
  const byName = new Map<string, Raw[]>();
  raws.forEach((raw) => {
    const key = raw.id ?? (raw.slot === slug(raw.name) ? raw.slot : raw.slot + '-' + slug(raw.name));
    byName.set(key, (byName.get(key) ?? []).concat([raw]));
  });
  const picks: Pick[] = [];
  byName.forEach((same, key) => {
    const profiles = Array.from(new Set(same.map((raw) => raw.profile)));
    profiles.forEach((profile) => {
      const variant = same.filter((raw) => raw.profile === profile);
      let id = key;
      if (profiles.length > 1) {
        const gods = Array.from(new Set(variant.map((raw) => slug(raw.source.subgroup ?? ''))));
        id = key + '-' + gods.join('-');
      }
      if (picks.some((p) => p.id === id)) throw new Error(context + ': two picks get the id ' + id);
      picks.push({
        slot: variant[0].slot,
        id,
        name: variant[0].name,
        sources: variant.map((raw) => raw.source),
        brought: Array.from(new Set(variant.flatMap((raw) => raw.brought))),
      });
    });
  });

  const categories = nodes.flatMap((node) =>
    listOf(node, 'categoryLinks', 'categoryLink')
      .map((link) => attr(link, 'targetId'))
      .filter((id): id is string => id !== undefined)
  );
  return { picks, fixed, categories, nodes, unpicked, renamed, chapters, loose: looseMet };
};

/* ------------------------------------------------------------------ */
/* Categories                                                          */
/* ------------------------------------------------------------------ */

const categoryCache = new WeakMap<SourceIndex, Map<string, string>>();

/** Every category BSData defines, by id, with its name. */
export const categoryNames = (index: SourceIndex): Map<string, string> => {
  let found = categoryCache.get(index);
  if (found === undefined) {
    const names = new Map<string, string>();
    index.catalogues.forEach((catalogue) => {
      listOf(catalogue.root, 'categoryEntries', 'categoryEntry').forEach((category) => {
        const id = attr(category, 'id');
        if (id !== undefined) names.set(id, attr(category, 'name') ?? '');
      });
    });
    found = names;
    categoryCache.set(index, found);
  }
  return found;
};

/* ------------------------------------------------------------------ */
/* Modifiers and conditions                                            */
/* ------------------------------------------------------------------ */

/** Every id a condition on the entry counts or compares, at any depth of its modifiers. */
export const conditionIds = (part: Part): string[] => {
  const within = (holder: XmlNode): string[] =>
    listOf(holder, 'conditions', 'condition')
      .map((c) => attr(c, 'childId') ?? '')
      .concat(listOf(holder, 'conditionGroups', 'conditionGroup').flatMap(within));
  return (part.link === undefined ? [part.node] : [part.node, part.link]).flatMap((owner) =>
    modifiersOf(owner).flatMap((modifier) => modifier.owners.flatMap(within))
  );
};

export interface Modifier {
  node: XmlNode;
  /** Every one of these must hold: the modifier's and its modifier groups'. */
  owners: XmlNode[];
}

export const modifiersOf = (holder: XmlNode, above: XmlNode[] = []): Modifier[] =>
  listOf(holder, 'modifiers', 'modifier')
    .map((node) => ({ node, owners: above.concat([node]) }))
    .concat(
      listOf(holder, 'modifierGroups', 'modifierGroup').flatMap((group) => modifiersOf(group, above.concat([group])))
    );

/** What BSData's conditions are judged against. */
export interface PickState {
  index: SourceIndex;
  context: string;
  catalogueId: string;
  /** Ids of the datasheet and its model entry. */
  ownIds: Set<string>;
  /** Ids of every pick a condition may count: whether it is held is part of the state. */
  countable: Set<string>;
  /** Ids of every pick of the datasheet, countable or not. */
  offered: Set<string>;
  /** Ids of what the datasheet lists that is no pick. */
  unpicked: Set<string>;
  /** The `ids` of each held pick's sources. */
  held: string[][];
  keywords: Set<string>;
}

const SELF_SCOPES = ['ancestor', 'root-entry', 'parent', 'self'];

const conditionHolds = (condition: XmlNode, state: PickState): boolean => {
  const type = attr(condition, 'type') ?? '';
  const scope = attr(condition, 'scope') ?? '';
  const child = attr(condition, 'childId') ?? '';
  const value = Number(attr(condition, 'value'));
  const unread = (): Error =>
    new Error(
      state.context +
        ': condition not read: ' +
        [type, attr(condition, 'value'), attr(condition, 'field'), scope, child].join(' ')
    );
  if (attr(condition, 'field') !== 'selections' || attr(condition, 'percentValue') === 'true') throw unread();
  const here = SELF_SCOPES.indexOf(scope) !== -1 || state.ownIds.has(scope);

  if (type === 'instanceOf' || type === 'notInstanceOf') {
    let is: boolean;
    if (scope === 'primary-catalogue') {
      is = child === state.catalogueId;
    } else if (here && categoryNames(state.index).has(child)) {
      is = state.keywords.has(child);
    } else {
      const entry = resolve(state.index, child);
      const kind = entry === undefined ? undefined : attr(entry, 'type');
      if (!here || (kind !== 'unit' && kind !== 'model')) throw unread();
      is = state.ownIds.has(child);
    }
    return type === 'instanceOf' ? is : !is;
  }

  // An entry this datasheet doesn't list can't be held, and counts 0. One it lists that is no
  // pick can be carried, so a count of it is not read. A keyword of other units counted over the
  // whole army counts 0 too: limits over the army are not read (task 20.20).
  const elsewhere = !state.offered.has(child) && resolve(state.index, child) !== undefined;
  const otherUnits = scope === 'roster' && categoryNames(state.index).has(child) && !state.keywords.has(child);
  if (state.unpicked.has(child)) throw unread();
  if (!otherUnits && (!here || !(state.countable.has(child) || elsewhere))) throw unread();
  if (!Number.isFinite(value)) throw unread();
  const count = state.held.filter((ids) => ids.indexOf(child) !== -1).length;
  switch (type) {
    case 'atLeast':
      return count >= value;
    case 'atMost':
      return count <= value;
    case 'greaterThan':
      return count > value;
    case 'lessThan':
      return count < value;
    case 'equalTo':
      return count === value;
    case 'notEqualTo':
      return count !== value;
    default:
      throw unread();
  }
};

const allHold = (owner: XmlNode, type: 'and' | 'or', state: PickState): boolean => {
  const results = listOf(owner, 'conditions', 'condition')
    .map((c) => conditionHolds(c, state))
    .concat(
      listOf(owner, 'conditionGroups', 'conditionGroup').map((group) => {
        const kind = attr(group, 'type');
        if (kind !== 'and' && kind !== 'or') throw new Error(state.context + ': condition group not read: ' + String(kind));
        return allHold(group, kind, state);
      })
    );
  return type === 'and' ? results.every(Boolean) : results.some(Boolean);
};

const applies = (modifier: Modifier, state: PickState): boolean =>
  modifier.owners.every((owner) => {
    if (listOf(owner, 'localConditionGroups', 'localConditionGroup').length > 0) {
      throw new Error(state.context + ': local condition group not read');
    }
    return allHold(owner, 'and', state);
  });

const refuseRepeats = (modifier: Modifier, state: PickState): void => {
  if (modifier.owners.some((owner) => listOf(owner, 'repeats', 'repeat').length > 0)) {
    throw new Error(state.context + ': repeated modifier not read');
  }
};

/** Whether BSData hides the entry or group in this state. */
export const isHidden = (part: Part, state: PickState): boolean => {
  const owners = part.link === undefined ? [part.node] : [part.node, part.link];
  return owners
    .map((owner) => {
      let hidden = attr(owner, 'hidden') === 'true';
      modifiersOf(owner).forEach((modifier) => {
        if (attr(modifier.node, 'field') !== 'hidden') return;
        if (attr(modifier.node, 'type') !== 'set') {
          throw new Error(state.context + ': hidden modifier not read: ' + String(attr(modifier.node, 'type')));
        }
        refuseRepeats(modifier, state);
        if (applies(modifier, state)) hidden = attr(modifier.node, 'value') === 'true';
      });
      return hidden;
    })
    .some(Boolean);
};

/** Applies the entry's keyword changes to the state, in BSData order. */
export const applyKeywords = (part: Part, state: PickState): void => {
  const owners = part.link === undefined ? [part.node] : [part.node, part.link];
  owners.forEach((owner) => {
    modifiersOf(owner).forEach((modifier) => {
      if (attr(modifier.node, 'field') !== 'category') return;
      const type = attr(modifier.node, 'type');
      // Which category is shown first; it gives and takes no keyword.
      if (type === 'set-primary' || type === 'unset-primary') return;
      if (type !== 'add' && type !== 'remove') {
        throw new Error(state.context + ': category modifier not read: ' + String(type));
      }
      refuseRepeats(modifier, state);
      if (!applies(modifier, state)) return;
      const category = attr(modifier.node, 'value') ?? '';
      if (type === 'add') state.keywords.add(category);
      else state.keywords.delete(category);
    });
  });
};

/** Whether the entry adds or removes a keyword under some condition. */
export const changesKeywords = (part: Part): boolean =>
  (part.link === undefined ? [part.node] : [part.node, part.link]).some((owner) =>
    modifiersOf(owner).some(
      (m) =>
        attr(m.node, 'field') === 'category' &&
        (attr(m.node, 'type') === 'add' || attr(m.node, 'type') === 'remove')
    )
  );

/** Fails on a `set` of a pick's own or its group's `max` to 0: it would hide it unread. */
export const refuseHidingLimits = (part: Part, context: string): void => {
  const owners = part.link === undefined ? [part.node] : [part.node, part.link];
  const maxIds = new Set(
    owners
      .flatMap((owner) => listOf(owner, 'constraints', 'constraint'))
      .filter((c) => attr(c, 'type') === 'max' && attr(c, 'scope') !== 'roster' && attr(c, 'scope') !== 'force')
      .map((c) => attr(c, 'id'))
  );
  owners.forEach((owner) => {
    modifiersOf(owner).forEach((modifier) => {
      const node = modifier.node;
      if (maxIds.has(attr(node, 'field')) && attr(node, 'type') === 'set' && Number(attr(node, 'value')) === 0) {
        throw new Error(context + ': limit set to 0 not read: ' + nameOf(part));
      }
    });
  });
};
