/**
 * Wargear: the model groups of a datasheet to options, choice groups and the default
 * loadout (`buildWargear`). Moved out of `scripts/parse-bsdata.ts` so tests can import
 * it; this module has no side effects. The rules it models are in `scripts/README.md`.
 */

import type { LimitModifier, ModelGroup, WargearChoiceGroup, WargearOption } from '../../src/types/army';
import { bakeStaticBounds } from './limits';
import {
  META_SUBTREES,
  MELEE_PROFILE,
  RANGED_PROFILE,
  attr,
  listOf,
  mergeBounds,
  newDiagnostics,
  profilesOf,
  resolve,
  selectionBounds,
  slug,
  toNumber,
  uniqueId,
} from './common';
import type { Bounds, RunDiagnostics, SourceIndex, XmlNode } from './common';
import { priceKey, wargearPointsOf } from './cruciblePrices';
import { ptsCostOf } from './modelEntries';
import {
  ADDED_GROUP_OPTIONS,
  DIRECT_OPTION_ENTRIES,
  MODEL_GROUP_LINKS,
  OPTION_NAME_OVERRIDES,
  UNIT_WEAPON_OPTIONS,
  withoutLeftOut,
} from './modelGroupLinks';
import type { AddedGroupOption, FollowedLink, ModelGroupLink, OptionNameOverride, UnitWeaponOption } from './modelGroupLinks';
import { STARTING_LOADOUTS, choicesNamed, findStartingLoadout } from './startingLoadouts';
import type { StartingLoadout } from './startingLoadouts';

const hasWeaponProfile = (index: SourceIndex, node: XmlNode): boolean =>
  profilesOf(node, RANGED_PROFILE, index).length > 0 || profilesOf(node, MELEE_PROFILE, index).length > 0;

/** A selectionEntryGroup that carries wargear choices, with the limits that apply to it. */
interface WargearGroupRef {
  node: XmlNode;
  /**
   * Selection limits of the group. When the group was reached through an entryLink,
   * the link's own limits win and the shared target's fill in whatever the link
   * leaves unset (Sororitas superiors: the link carries `max 1`, the target none).
   */
  bounds: Bounds;
  /** The entryLink that reached the group, when it was not found in place. */
  via?: XmlNode;
  /** The table entry that had the group followed from the model's own link. */
  listed?: ModelGroupLink;
}

/**
 * The selectionEntryGroups that carry a model's wargear choices: the model's own
 * groups, plus any groups nested inside them. BSData often wraps the real swap
 * groups in a single container group called "Wargear" (Dreadnought, Big Mek,
 * Catacomb Command Barge), so reading only the direct children misses them.
 * A group-type entryLink directly on the model is followed only when every
 * entry of its target is a weapon (the shared "Replace Pistol" group) or the
 * target is listed in `MODEL_GROUP_LINKS`; other shared groups are libraries
 * (Enhancements, Crusade) that are not wargear.
 */
const wargearGroupsOf = (index: SourceIndex, modelNode: XmlNode, listedLinks: readonly ModelGroupLink[]): WargearGroupRef[] => {
  const out: WargearGroupRef[] = [];
  const seenIds = new Set<string>();
  const push = (group: XmlNode, bounds: Bounds, via?: XmlNode): boolean => {
    const id = attr(group, 'id');
    if (id !== undefined) {
      if (seenIds.has(id)) return false;
      seenIds.add(id);
    }
    out.push(via === undefined ? { node: group, bounds } : { node: group, bounds, via });
    return true;
  };
  // `bounds` is the limits of `node` when it is a group; undefined for the model itself.
  const visit = (node: XmlNode, bounds: Bounds | undefined): void => {
    const groups = listOf(node, 'selectionEntryGroups', 'selectionEntryGroup');
    for (let i = 0; i < groups.length; i += 1) {
      const groupName = attr(groups[i], 'name');
      if (groupName !== undefined && META_SUBTREES.indexOf(groupName) !== -1) continue;
      const own = selectionBounds(groups[i]);
      if (push(groups[i], own)) visit(groups[i], own);
    }
    // A group whose entries are not alternatives to each other (a container: see
    // entriesAreIndependent) may link to another group ("Wargear Options", the Falcon's
    // "Heavy Weapons", "Drones (0-2)"). That linked group is a real slot or a wrapper of
    // slots, not an item: it is followed here instead of being emitted as an option.
    if (bounds === undefined || !entriesAreIndependent(node, bounds)) return;
    const entries = containerEntriesOf(node);
    for (let i = 0; i < entries.length; i += 1) {
      if (attr(entries[i], 'type') !== 'selectionEntryGroup') continue;
      const linkName = attr(entries[i], 'name');
      if (linkName !== undefined && META_SUBTREES.indexOf(linkName) !== -1) continue;
      const target = resolve(index, attr(entries[i], 'targetId'));
      if (target === undefined) continue;
      const merged = mergeBounds(selectionBounds(entries[i]), selectionBounds(target));
      if (push(target, merged, entries[i])) visit(target, merged);
    }
  };
  visit(modelNode, undefined);
  // A model may also link straight to a shared selection group (Death Company
  // Marine w/ Eviscerator links "Replace Pistol"). Only links on the model itself
  // whose entries are weapons, or whose target is listed, count: the other
  // shared groups are libraries (Enhancements, Warlord Traits, Crusade).
  const links = listOf(modelNode, 'entryLinks', 'entryLink');
  for (let i = 0; i < links.length; i += 1) {
    if (attr(links[i], 'type') !== 'selectionEntryGroup') continue;
    const linkName = attr(links[i], 'name');
    if (linkName !== undefined && META_SUBTREES.indexOf(linkName) !== -1) continue;
    const target = resolve(index, attr(links[i], 'targetId'));
    if (target === undefined) continue;
    const entries = containerEntriesOf(target);
    let weapons = 0;
    for (let e = 0; e < entries.length; e += 1) {
      const entryTarget = resolve(index, attr(entries[e], 'targetId')) || entries[e];
      if (hasWeaponProfile(index, entryTarget)) weapons += 1;
    }
    const listed = listedLinks.find((l) => l.groupId === attr(target, 'id'));
    if (listed === undefined && (entries.length === 0 || weapons !== entries.length)) continue;
    const followed = listed === undefined ? target : withoutLeftOut(target, listed);
    const merged = mergeBounds(selectionBounds(links[i]), selectionBounds(target));
    if (push(followed, merged, links[i])) {
      if (listed !== undefined) out[out.length - 1].listed = listed;
      visit(followed, merged);
    }
  }
  return out;
};

/**
 * A group with no selection cap of its own is not a pick-one choice, whether or
 * not it nests other groups: each direct entry is judged on its own limits (see
 * classifyContainerEntry). Only a group with its own max keeps mutual exclusivity.
 */
const isPerEntryGroup = (ref: WargearGroupRef): boolean => ref.bounds.max === undefined;

/**
 * True when a group's direct entries are judged one by one rather than as alternatives:
 * a group with no cap, or a container whose cap above 1 spans nested groups while it has
 * a single direct entry (Wolf Guard Pack Leader "Loadout"). With a cap of 1 (Wracks
 * "Weapon Options") the group stays a single choice.
 */
const entriesAreIndependent = (group: XmlNode, bounds: Bounds): boolean => {
  if (bounds.max === undefined) return true;
  const nests = listOf(group, 'selectionEntryGroups', 'selectionEntryGroup').length > 0;
  return nests && bounds.max > 1 && containerEntriesOf(group).length < 2;
};

/** Direct links and inline entries of a container group. */
const containerEntriesOf = (group: XmlNode): XmlNode[] =>
  listOf(group, 'entryLinks', 'entryLink').concat(listOf(group, 'selectionEntries', 'selectionEntry'));

/** An entry's limits: its own (a link's) win, its link target's fill in the rest. */
const entryBoundsOf = (index: SourceIndex, entry: XmlNode): Bounds => {
  const targetId = attr(entry, 'targetId');
  const target = targetId === undefined ? undefined : resolve(index, targetId);
  return mergeBounds(selectionBounds(entry), target === undefined ? {} : selectionBounds(target));
};

/**
 * What a direct entry of a container group ("Wargear") is. Container entries are
 * not alternatives to each other, so each is judged on its own limits. BSData
 * often puts min/max on the linked target rather than on the link, so the link's
 * own limits win and the target's fill in whatever the link leaves unset.
 *  - 'equipped': required (min >= 1), or carrying a weapon profile with no limits
 *    at all (Havoc launcher, Armoured tracks, Armoured hull): part of the default
 *    loadout. The profile may come from the entry, its link target or an infoLink.
 * - 'option': capped by a max and not required (Storm bolter 0-1): an optional addition.
 *  - 'skip': unconstrained gear with no weapon profile (a rules-only upgrade),
 *    which is neither a choice nor a weapon, so it is left out, not invented. A linked
 *    group is also skipped here: it is followed as a group of its own.
 */
export const classifyContainerEntry = (index: SourceIndex, node: XmlNode): 'equipped' | 'option' | 'skip' => {
  const targetId = attr(node, 'targetId');
  const target = targetId === undefined ? node : resolve(index, targetId);
  if (target === undefined) return 'skip';
  // A linked group is followed by wargearGroupsOf (a slot or a wrapper), never an item.
  if (attr(node, 'type') === 'selectionEntryGroup') return 'skip';
  const own = selectionBounds(node);
  const inherited: Bounds = target === node ? {} : selectionBounds(target);
  const rawBounds = mergeBounds(own, inherited);
  const staticBounds = bakeStaticBounds(
    entryNodesOf(index, node),
    rawBounds,
    newDiagnostics(),
    ''
  ).bounds;
  const min = staticBounds.min;
  const max = staticBounds.max;
  if (min !== undefined && min >= 1 && max !== undefined && max > min) return 'option';
  if (rawBounds.min !== undefined && rawBounds.min > 0) return 'equipped';
  if (rawBounds.max !== undefined) return 'option';
  return hasWeaponProfile(index, target) ? 'equipped' : 'skip';
};

/* --- "for every N models" ------------------------------------------ */

/** Every modifier of a node, including those inside (nested) modifierGroups. */
const modifiersOf = (node: XmlNode): XmlNode[] => {
  let out = listOf(node, 'modifiers', 'modifier');
  const visit = (holder: XmlNode): void => {
    const groups = listOf(holder, 'modifierGroups', 'modifierGroup');
    for (let i = 0; i < groups.length; i += 1) {
      out = out.concat(listOf(groups[i], 'modifiers', 'modifier'));
      visit(groups[i]);
    }
  };
  visit(node);
  return out;
};

interface PerModelsRule {
  /** The limit applies once per this many models. */
  perModels: number;
  /** What each block of N models allows (increment value x repeats). */
  amount: number;
  /** The constraint's own value before scaling. */
  base: number;
}

/**
 * BSData's "for every N models" form: an `increment` modifier on a `max` selections
 * constraint carrying a single `repeat` over `selections` with value N > 1. Only
 * the plain form (no extra conditions, one repeat) is read; anything else that
 * repeats on N > 1 comes back as 'irregular' so the caller can report it. A repeat
 * with value 1 is "once per other selection" (a coupling between entries), not
 * per-N scaling, and is ignored.
 */
const perModelsOf = (nodes: XmlNode[]): PerModelsRule | 'irregular' | undefined => {
  let irregular = false;
  for (let n = 0; n < nodes.length; n += 1) {
    const bases = new Map<string, number>();
    const constraints = listOf(nodes[n], 'constraints', 'constraint');
    for (let i = 0; i < constraints.length; i += 1) {
      if (attr(constraints[i], 'field') !== 'selections' || attr(constraints[i], 'type') !== 'max') continue;
      const id = attr(constraints[i], 'id');
      const value = toNumber(attr(constraints[i], 'value'));
      if (id !== undefined && value !== undefined) bases.set(id, value);
    }
    if (bases.size === 0) continue;
    const mods = modifiersOf(nodes[n]);
    for (let m = 0; m < mods.length; m += 1) {
      if (attr(mods[m], 'type') !== 'increment') continue;
      const field = attr(mods[m], 'field');
      if (field === undefined || !bases.has(field)) continue;
      const repeats = listOf(mods[m], 'repeats', 'repeat');
      const scaling = repeats.filter((r) => (toNumber(attr(r, 'value')) || 0) > 1);
      if (scaling.length === 0) continue;
      const step = toNumber(attr(scaling[0], 'value'));
      const times = toNumber(attr(scaling[0], 'repeats'));
      const amount = toNumber(attr(mods[m], 'value'));
      const plain =
        repeats.length === 1 &&
        attr(scaling[0], 'field') === 'selections' &&
        mods[m].conditions === undefined &&
        mods[m].conditionGroups === undefined &&
        step !== undefined &&
        times !== undefined &&
        times >= 1 &&
        amount !== undefined &&
        amount > 0;
      if (!plain || step === undefined || times === undefined || amount === undefined) {
        irregular = true;
        continue;
      }
      return { perModels: step, amount: amount * times, base: bases.get(field) as number };
    }
  }
  return irregular ? 'irregular' : undefined;
};

/** The entry plus the shared node it links to: constraints and modifiers may sit on either. */
const entryNodesOf = (index: SourceIndex, entry: XmlNode): XmlNode[] => {
  const target = resolve(index, attr(entry, 'targetId'));
  return target === undefined ? [entry] : [entry, target];
};

/**
 * BSData's `defaultAmount` on an entry or entryLink: how many copies are selected
 * when the parent is. The link's own value wins over its target's. A comma list
 * ("1,1") belongs to model entries, not options; the first number is used.
 */
const defaultAmountOf = (index: SourceIndex, entry: XmlNode): number | undefined => {
  const nodes = entryNodesOf(index, entry);
  for (let i = 0; i < nodes.length; i += 1) {
    const raw = attr(nodes[i], 'defaultAmount');
    if (raw === undefined) continue;
    const first = toNumber(raw.split(',')[0]);
    if (first !== undefined && first >= 0) return first;
  }
  return undefined;
};

/**
 * A plain `max` on selections scoped to the unit (scope="unit"), read from the entry
 * (a link's own value wins over its target's), or naming this unit's datasheet by id.
 * Modifiers that raise it at runtime are not evaluated. Every other scope that is not
 * parent/self is only counted in the run report.
 */
const unitMaxOf = (
  index: SourceIndex,
  entry: XmlNode,
  diagnostics: RunDiagnostics,
  kind: string,
  unitId: string | undefined
): number | undefined => {
  let found: number | undefined;
  const nodes = entryNodesOf(index, entry);
  for (let n = 0; n < nodes.length; n += 1) {
    const constraints = listOf(nodes[n], 'constraints', 'constraint');
    for (let i = 0; i < constraints.length; i += 1) {
      if (attr(constraints[i], 'field') !== 'selections') continue;
      const scope = attr(constraints[i], 'scope') || '?';
      if (scope === 'parent' || scope === 'self') continue;
      const type = attr(constraints[i], 'type') || '?';
      // A scope naming this unit's own datasheet by id means the same as scope="unit".
      const thisUnit = scope === 'unit' || (unitId !== undefined && scope === unitId);
      const scopeLabel = thisUnit ? 'unit' : /^[0-9a-f]{3,4}-/.test(scope) ? 'other-entry-id' : scope;
      const key = kind + '/' + scopeLabel + '/' + type;
      diagnostics.scopedConstraints.set(key, (diagnostics.scopedConstraints.get(key) || 0) + 1);
      if (kind === 'option' && thisUnit && type === 'max' && found === undefined) {
        const value = toNumber(attr(constraints[i], 'value'));
        if (value !== undefined && value > 0) found = value;
      }
    }
    // Only the first node that carries one wins (the link before its target).
    if (found !== undefined) break;
  }
  if (found !== undefined) diagnostics.unitMaxOptions += 1;
  return found;
};

/**
 * Choice groups nested inside an option's own entry (Captain with Jump Pack: the
 * "Melee and Pistol" bundle holds its own Pistol and Melee groups). Counts inline
 * groups and linked groups that offer entries; META groups and link-only libraries
 * (Weapon Upgrades) do not count.
 */
const nestedChoiceGroupNames = (index: SourceIndex, entry: XmlNode): string[] => {
  const names: string[] = [];
  const seen = new Set<string>();
  const visitEntry = (node: XmlNode, depth: number): void => {
    if (depth > 4) return;
    const consider = (group: XmlNode, label: string): void => {
      if (META_SUBTREES.indexOf(label) !== -1) return;
      const gid = attr(group, 'id') || label;
      if (seen.has(gid)) return;
      const links = listOf(group, 'entryLinks', 'entryLink');
      const offers =
        links.some((l) => attr(l, 'type') !== 'selectionEntryGroup') ||
        listOf(group, 'selectionEntries', 'selectionEntry').length > 0 ||
        listOf(group, 'selectionEntryGroups', 'selectionEntryGroup').length > 0;
      if (!offers) return;
      seen.add(gid);
      names.push(label);
    };
    const inline = listOf(node, 'selectionEntryGroups', 'selectionEntryGroup');
    for (let i = 0; i < inline.length; i += 1) consider(inline[i], attr(inline[i], 'name') || '?');
    const links = listOf(node, 'entryLinks', 'entryLink');
    for (let i = 0; i < links.length; i += 1) {
      const target = resolve(index, attr(links[i], 'targetId'));
      if (target === undefined) continue;
      if (attr(links[i], 'type') === 'selectionEntryGroup') consider(target, attr(links[i], 'name') || '?');
      else visitEntry(links[i], depth + 1);
    }
    const subEntries = listOf(node, 'selectionEntries', 'selectionEntry');
    for (let i = 0; i < subEntries.length; i += 1) visitEntry(subEntries[i], depth + 1);
  };
  const nodes = entryNodesOf(index, entry);
  for (let i = 0; i < nodes.length; i += 1) visitEntry(nodes[i], 0);
  return names;
};

/**
 * The BSData nodes behind one emitted group or option, kept so later steps (the limit
 * modifiers, see limits.ts) can read constraints and modifiers from the source.
 */
export interface WargearSource {
  /** The nodes that carry constraints and modifiers: a link before its target; a group's link before the group. */
  nodes: XmlNode[];
  /** BSData ids a condition may name this entry or group by (link id, target id, own id). */
  refIds: string[];
  /** A group made from one optional addition: its entry is both the group and its only option. */
  addition: boolean;
  /** True when this addition came from a unit-level entry (`UNIT_WEAPON_OPTIONS`), so `parent` scope is the unit. */
  unitScoped?: true;
}

/** What the wargear builder produces for one model entry. */
export interface WargearBuild {
  options: WargearOption[];
  groups: WargearChoiceGroup[];
  equipped: string[];
  names: Record<string, string>;
  /** Source nodes by emitted option id and by emitted group id. */
  sources: { options: Record<string, WargearSource>; groups: Record<string, WargearSource> };
  /** Unconditional modifiers already applied to group bounds (`bakeStaticBounds`); the limits step skips them. */
  baked: XmlNode[];
  /** The listed groups followed from this model's own links (`modelGroupLinks.ts`). */
  followed: FollowedLink[];
}

/** Whether a cap can be above 0: as it stands, or once a modifier raises it. */
const canRise = (max: number | null | undefined, modifiers: LimitModifier[] | undefined): boolean =>
  max !== 0 || (modifiers ?? []).some((m) => m.field === 'max' && m.value > 0);

/**
 * `Unit.wargearPoints` from the options whose BSData entry has a `pts` price of its own. An option
 * that can never be picked (its cap stays 0: only a detachment, which is not read, opens it) has
 * no price. The app prices an item by its name alone, so one name with two prices among the
 * options that can be picked (free counts as a price), or a priced name the unit also carries as
 * fixed gear, fails the run. Call after `attachLimits`.
 */
export const optionPointsOf = (
  models: readonly { group: ModelGroup; build: WargearBuild }[],
  context: string
): Record<string, number> | undefined => {
  const priced = models.flatMap(({ build }) =>
    build.options.map((option) => {
      const group = build.groups.find((g) => g.id === option.groupId);
      const pickable =
        group !== undefined && canRise(group.max, group.limitModifiers) && canRise(option.max, option.limitModifiers);
      const cost = (build.sources.options[option.id]?.nodes ?? []).map(ptsCostOf).find((c) => c > 0) ?? 0;
      return { option, pickable, points: pickable ? cost : 0 };
    })
  );
  const prices = new Map<string, number>();
  priced.forEach(({ option, pickable, points }) => {
    if (!pickable) return;
    const key = priceKey(option.name ?? option.id);
    if ((prices.get(key) ?? points) !== points) throw new Error(context + ': two prices for ' + option.id);
    prices.set(key, points);
  });
  const points = wargearPointsOf(priced, context);
  const carried = models.flatMap(({ group }) => group.equippedWargear.map((id) => priceKey(group.wargearNames?.[id] ?? id)));
  const free = carried.find((key) => points[key] !== undefined);
  if (free !== undefined) throw new Error(context + ': a priced item is also carried gear: ' + free);
  return Object.keys(points).length > 0 ? points : undefined;
};

const defaultEntryName = (index: SourceIndex, group: XmlNode): string | undefined => {
  const defaultId = attr(group, 'defaultSelectionEntryId');
  if (defaultId === undefined) return undefined;
  const target = resolve(index, defaultId);
  return target === undefined ? undefined : attr(target, 'name');
};

/**
 * Options, choice groups and default loadout of one model entry. Options keep the
 * ids earlier versions produced; groups and names are the additive 6.9a layer.
 *  - A group with its own max is a pick-one (max 1) or pick-N (max > 1) choice and
 *    becomes one WargearChoiceGroup holding all its alternatives. Only pick-one
 *    options exclude each other; in a pick-N group the group max governs.
 *  - An optional addition (a max, no min, not inside a capped group) becomes its own
 *    one-option group, so every addition has its own counter and limit.
 */
export const buildWargear = (
  index: SourceIndex,
  modelNode: XmlNode,
  diagnostics: RunDiagnostics,
  context: string,
  unitId: string | undefined,
  loadouts: readonly StartingLoadout[] = STARTING_LOADOUTS,
  listedLinks: readonly ModelGroupLink[] = MODEL_GROUP_LINKS,
  directOptions: readonly string[] = DIRECT_OPTION_ENTRIES,
  unitNode?: XmlNode,
  unitWeaponOptions: readonly UnitWeaponOption[] = UNIT_WEAPON_OPTIONS,
  addedGroupOptions: readonly AddedGroupOption[] = ADDED_GROUP_OPTIONS,
  optionNameOverrides: readonly OptionNameOverride[] = OPTION_NAME_OVERRIDES
): WargearBuild => {
  const options: WargearOption[] = [];
  const groups: WargearChoiceGroup[] = [];
  const usedOptionIds = new Set<string>();
  const usedGroupIds = new Set<string>();
  const sources: WargearBuild['sources'] = { options: {}, groups: {} };
  const baked: XmlNode[] = [];
  const idsOf = (nodes: XmlNode[]): string[] => {
    const ids: string[] = [];
    for (let n = 0; n < nodes.length; n += 1) {
      const id = attr(nodes[n], 'id');
      if (id !== undefined && ids.indexOf(id) === -1) ids.push(id);
      const targetId = attr(nodes[n], 'targetId');
      if (targetId !== undefined && ids.indexOf(targetId) === -1) ids.push(targetId);
    }
    return ids;
  };
  const refs = wargearGroupsOf(index, modelNode, listedLinks);
  /** The choice group each ref became, by index into `refs` (an entry inside one may be carried by its default, see addMandatoryLinks). */
  const emittedRefs = new Map<number, WargearChoiceGroup>();
  /** Names of options that defaultAmount selects by default, per ref: they join the loadout. */
  /** The nested-choice note for an option, or '' when it has none. */
  const nestedNote = (entry: XmlNode, label: string): string => {
    const nested = nestedChoiceGroupNames(index, entry);
    return nested.length > 0 ? context + ' / ' + label + ' -> ' + nested.join(', ') : '';
  };
  /** Per ref: the choice change A made the group's default by its name; it joins the loadout like any default. */
  const nameDefaults = new Map<number, string>();
  const amountDefaults = new Map<number, string[]>();
  /** Per ref with a starting loadout entry: the names it makes the model carry. */
  const tableNames = new Map<number, string[]>();
  /** Refs whose defaults come from a starting loadout: BSData's default is neither used nor carried. */
  const tableStarts = new Set<number>();
  const noteAmountDefault = (g: number, name: string): void => {
    const list = amountDefaults.get(g) || [];
    list.push(name);
    amountDefaults.set(g, list);
  };

  const equipped: string[] = [];
  const names: Record<string, string> = {};
  const add = (name: string): void => {
    const id = slug(name);
    if (equipped.indexOf(id) !== -1) return;
    equipped.push(id);
    names[id] = name;
  };

  /** Applies a detected per-N rule to a group, or records why it could not be used. */
  const applyPerModels = (
    group: WargearChoiceGroup,
    rule: PerModelsRule | 'irregular' | undefined,
    label: string
  ): void => {
    if (rule === undefined) return;
    if (rule === 'irregular' || rule.base !== 0) {
      diagnostics.perModelsSkipped.push(context + ' / ' + label + ' (' + (rule === 'irregular' ? 'irregular' : 'base ' + String(rule.base)) + ')');
      return;
    }
    group.perModels = rule.perModels;
    group.max = rule.amount;
    diagnostics.perModelsGroups += 1;
  };

  /**
   * An optional addition: a one-option group of its own. `ref` is the container it sits in; a
   * listed entry placed directly on the model has none, and is never a default.
   */
  const addAddition = (entry: XmlNode, name: string, groupName: string, ref?: number, unitScoped = false): void => {
    // The id is the item's own slug, not prefixed with the container's name
    // (`hunter-killer-missile`, not `wargear-hunter-killer-missile`). When another option
    // of this model group already has it, the container's name goes back in front.
    const bareId = slug(name);
    const optionId = uniqueId(usedOptionIds.has(bareId) ? slug(groupName + '-' + name) : bareId, usedOptionIds);
    const bakedBounds = bakeStaticBounds(entryNodesOf(index, entry), entryBoundsOf(index, entry), diagnostics, context + ' / ' + groupName + ' / ' + name);
    baked.push(...bakedBounds.baked);
    const bounds = bakedBounds.bounds;
    const isCounter = !unitScoped && bounds.min !== undefined && bounds.min >= 1 && bounds.max !== undefined && bounds.max > bounds.min;
    const choiceGroup: WargearChoiceGroup = {
      id: uniqueId(optionId, usedGroupIds),
      name,
      min: unitScoped ? 0 : bounds.min !== undefined && bounds.min > 0 ? bounds.min : 0,
      max: unitScoped ? 1 : bounds.max === undefined ? null : bounds.max,
      defaultOptionIds: [],
    };
    applyPerModels(choiceGroup, perModelsOf(entryNodesOf(index, entry)), groupName + ' / ' + name);
    const addition: WargearOption = {
      id: optionId,
      description: groupName + ': ' + name,
      exclusiveWith: [],
      name,
      groupId: choiceGroup.id,
    };
    const additionNested = nestedNote(entry, groupName + ' / ' + name);
    if (additionNested !== '') diagnostics.nestedChoiceOptions.push(additionNested);
    if (unitScoped) {
      if (bounds.max !== undefined && bounds.max > 0) addition.unitMax = bounds.max;
    } else {
      const additionUnitMax = unitMaxOf(index, entry, diagnostics, 'option', unitId);
      if (additionUnitMax !== undefined) addition.unitMax = additionUnitMax;
    }
    if (isCounter) {
      choiceGroup.defaultOptionIds.push(optionId);
      choiceGroup.replaces = [slug(name)];
      add(name);
    } else if (ref !== undefined) {
      const groupDefaultId = attr(refs[ref].node, 'defaultSelectionEntryId');
      if (groupDefaultId !== undefined && (attr(entry, 'id') === groupDefaultId || attr(entry, 'targetId') === groupDefaultId)) {
        choiceGroup.defaultOptionIds.push(optionId);
        choiceGroup.replaces = [slug(name)];
        add(name);
      }
    }
    // BSData's defaultAmount: an addition that is on by default is part of the loadout.
    const additionDefault = defaultAmountOf(index, entry);
    if (choiceGroup.defaultOptionIds.length === 0) {
      if (additionDefault !== undefined && additionDefault > (choiceGroup.max === null ? additionDefault : choiceGroup.max)) {
        diagnostics.defaultsOverMax.push(context + ' / ' + groupName + ' / ' + name + ' (' + String(additionDefault) + ' > ' + String(choiceGroup.max) + ', ignored)');
      } else if (ref !== undefined && additionDefault !== undefined && additionDefault >= 1) {
        choiceGroup.defaultOptionIds.push(optionId);
        choiceGroup.replaces = [slug(name)];
        noteAmountDefault(ref, name);
        diagnostics.defaultAmountOptions.total += 1;
        const label = context + ' / ' + groupName + ' / ' + name + ' x' + String(additionDefault);
        diagnostics.defaultAmountOptions.list.push(label);
        if (additionDefault > 1) diagnostics.defaultAmountOptions.above1.push(label);
      }
    }
    groups.push(choiceGroup);
    options.push(addition);
    const additionNodes = entryNodesOf(index, entry);
    const source: WargearSource = unitScoped
      ? { nodes: additionNodes, refIds: idsOf(additionNodes), addition: true, unitScoped: true }
      : { nodes: additionNodes, refIds: idsOf(additionNodes), addition: true };
    sources.groups[choiceGroup.id] = source;
    sources.options[optionId] = source;
  };

  // --- options and groups ---------------------------------------------
  for (let g = 0; g < refs.length; g += 1) {
    const group = refs[g].node;
    const groupName = attr(group, 'name') || 'Options';
    // A group that nests other groups and has one direct entry, with a cap above 1, is a
    // container whose min/max span the nested groups (Wolf Guard Pack Leader "Loadout":
    // 2/2 over Ranged, Pistols and Melee, with a lone Storm shield link), not a counter
    // for that entry. The entry is judged on its own limits, like the entries of a group
    // with no cap. With a cap of 1 (Wracks "Weapon Options": the default torturer's
    // tools or one of the nested groups) it stays a skipped single choice.
    if (entriesAreIndependent(group, refs[g].bounds)) {
      // Entries of a group with no cap of its own are not alternatives to one another (see
      // classifyContainerEntry): only the optional ones become options, with
      // nothing excluded.
      const entries = containerEntriesOf(group);
      for (let i = 0; i < entries.length; i += 1) {
        const name = attr(entries[i], 'name');
        if (name === undefined || META_SUBTREES.indexOf(name) !== -1) continue;
        if (classifyContainerEntry(index, entries[i]) !== 'option') continue;
        addAddition(entries[i], name, groupName, g);
      }
      continue;
    }

    interface Choice {
      name: string;
      /** BSData ids a `defaultSelectionEntryId` may point at: the entry's own and its link target's. */
      refIds: string[];
      bounds: Bounds;
      defaultAmount?: number;
      unitMax?: number;
      nested: string;
      /** The entry (a link before its target) that carries the choice's constraints and modifiers. */
      nodes: XmlNode[];
    }
    const choices: Choice[] = [];
    // A link to another group inside a capped group ("Weapon" -> "Special Weapons" and
    // "Heavy Weapons", Battle Sister w/ Special or Heavy Weapon) is a library of items,
    // not an item: its own entries are the choices, in the link's place, and the capped
    // group's limits stay the group's. A link that doesn't resolve, or a group already
    // being followed, is not expanded.
    const followed = new Set<string>();
    const outerId = attr(group, 'id');
    if (outerId !== undefined) followed.add(outerId);
    const collectChoices = (holder: XmlNode): void => {
      const links = listOf(holder, 'entryLinks', 'entryLink');
      for (let i = 0; i < links.length; i += 1) {
        const linkName = attr(links[i], 'name');
        if (linkName === undefined || META_SUBTREES.indexOf(linkName) !== -1) continue;
        const target = resolve(index, attr(links[i], 'targetId'));
        if (target === undefined) diagnostics.unresolvedEntryLinks += 1;
        if (target !== undefined && attr(links[i], 'type') === 'selectionEntryGroup') {
          const targetId = attr(target, 'id');
          if (targetId === undefined || !followed.has(targetId)) {
            if (targetId !== undefined) followed.add(targetId);
            collectChoices(target);
          }
          continue;
        }
        const refIds = [attr(links[i], 'id'), attr(links[i], 'targetId')].filter((v): v is string => v !== undefined);
        choices.push({
          nested: nestedNote(links[i], groupName + ' / ' + linkName),
          name: linkName,
          refIds,
          nodes: entryNodesOf(index, links[i]),
          bounds: entryBoundsOf(index, links[i]),
          defaultAmount: defaultAmountOf(index, links[i]),
          unitMax: unitMaxOf(index, links[i], diagnostics, 'option', unitId),
        });
      }
      const inline = listOf(holder, 'selectionEntries', 'selectionEntry');
      for (let i = 0; i < inline.length; i += 1) {
        const inlineName = attr(inline[i], 'name');
        if (inlineName === undefined) continue;
        const inlineId = attr(inline[i], 'id');
        choices.push({
          nested: nestedNote(inline[i], groupName + ' / ' + inlineName),
          name: inlineName,
          refIds: inlineId === undefined ? [] : [inlineId],
          nodes: [inline[i]],
          bounds: selectionBounds(inline[i]),
          defaultAmount: defaultAmountOf(index, inline[i]),
          unitMax: unitMaxOf(index, inline[i], diagnostics, 'option', unitId),
        });
      }
      const holderId = attr(holder, 'id');
      if (holderId !== undefined) {
        const added = addedGroupOptions.find((entry) => entry.groupId === holderId);
        if (added !== undefined) {
          diagnostics.addedGroupOptions.add(holderId);
          for (const opt of added.options) {
            const target = resolve(index, opt.targetId);
            if (target === undefined) {
              throw new Error('added group options: unresolved targetId ' + opt.targetId + ' in group ' + holderId);
            }
            const syntheticLink: XmlNode = {
              '@_id': holderId + '-added-' + slug(opt.name),
              '@_name': opt.name,
              '@_targetId': opt.targetId,
              '@_type': 'selectionEntry',
            };
            choices.push({
              nested: nestedNote(target, groupName + ' / ' + opt.name),
              name: opt.name,
              refIds: [opt.targetId],
              nodes: [syntheticLink],
              bounds: {},
            });
          }
        }
      }
    };
    collectChoices(group);
    for (let i = 0; i < choices.length; i += 1) {
      const override = optionNameOverrides.find((o) => choices[i].refIds.indexOf(o.entryId) !== -1);
      if (override !== undefined) {
        choices[i].name = override.name;
        diagnostics.optionNameOverrides.add(override.entryId);
      }
    }
    const loadout = findStartingLoadout(
      loadouts,
      [refs[g].via, group].map((node) => (node === undefined ? undefined : attr(node, 'id'))).filter((id): id is string => id !== undefined),
      unitId,
      attr(modelNode, 'id')
    );
    const fixedNames: string[] = [];
    if (loadout !== undefined) {
      const fixed = choicesNamed(loadout, loadout.fixedIds || [], choices.map((c) => c.refIds));
      fixed.sort((a, b) => b - a).forEach((i) => fixedNames.push(...choices.splice(i, 1).map((c) => c.name)));
      tableNames.set(g, fixedNames.slice());
    }
    unitMaxOf(index, group, diagnostics, 'group', unitId);
    const groupNodesForBounds = refs[g].via === undefined ? [group] : [refs[g].via as XmlNode, group];
    const bakedBounds = bakeStaticBounds(groupNodesForBounds, refs[g].bounds, diagnostics, context + ' / ' + groupName);
    baked.push(...bakedBounds.baked);
    const groupMin = bakedBounds.bounds.min;
    const min = groupMin !== undefined && groupMin > 0 ? groupMin : 0;
    let max: number = bakedBounds.bounds.max === undefined ? 1 : bakedBounds.bounds.max;
    // With fixed gear taken out, the group holds no more than what is left to pick.
    if (fixedNames.length > 0) max = Math.min(max, choices.reduce((sum, c) => sum + (c.bounds.max === undefined ? max : c.bounds.max), 0));
    // One alternative is no choice, unless the slot has a range (`min < max` with an optional
    // choice, e.g. `[0..1]`), takes several of it (Dakkajet's 'Twin Supa-shootas (2-3)'),
    // or one is left after fixed gear.
    const singleOptional =
      choices.length === 1 &&
      (max > 1 ||
        fixedNames.length > 0 ||
        (min < max && (choices[0].bounds.min === undefined || choices[0].bounds.min < max)));
    if (choices.length < 2 && !singleOptional) continue;
    const choiceGroup: WargearChoiceGroup = {
      id: uniqueId(slug(groupName), usedGroupIds),
      name: groupName,
      min,
      max,
      defaultOptionIds: [],
    };
    const ids = choices.map((c) => uniqueId(slug(groupName + '-' + c.name), usedOptionIds));
    // A starting loadout replaces whatever BSData says about this group's default.
    const startIds = loadout === undefined ? undefined : loadout.optionIds;
    const defaultId = startIds === undefined ? attr(group, 'defaultSelectionEntryId') : undefined;
    for (let i = 0; i < ids.length; i += 1) {
      const option: WargearOption = {
        id: ids[i],
        description: groupName + ': ' + choices[i].name,
        exclusiveWith: max !== 1 ? [] : ids.filter((_, j) => j !== i),
        name: choices[i].name,
        groupId: choiceGroup.id,
      };
      const ownMax = choices[i].bounds.max;
      if (max > 1 && ownMax !== undefined && ownMax < max) option.max = ownMax;
      if (choices[i].unitMax !== undefined) option.unitMax = choices[i].unitMax;
      options.push(option);
      sources.options[ids[i]] = { nodes: choices[i].nodes, refIds: idsOf(choices[i].nodes), addition: false };
      if (defaultId !== undefined && choices[i].refIds.indexOf(defaultId) !== -1) {
        choiceGroup.defaultOptionIds.push(ids[i]);
      }
    }
    // BSData's defaultAmount: choices that are selected by default. Only used when the
    // amounts fit the group's max: a pick-one group whose every entry says "1" (TX42 Piranha
    // [Legends]) is a BSData inconsistency, and its id default stays the only default.
    const amountNames: string[] = [];
    const counts: Record<string, number> = {};
    let amountTotal = 0;
    for (let i = 0; i < choices.length; i += 1) {
      const amount = choices[i].defaultAmount;
      if (startIds !== undefined || amount === undefined || amount < 1) continue;
      amountNames.push(choices[i].name);
      counts[ids[i]] = amount;
      amountTotal += amount;
    }
    if (amountTotal > max) {
      diagnostics.defaultsOverMax.push(context + ' / ' + groupName + ' (' + String(amountTotal) + ' > ' + String(max) + ', ignored)');
      amountNames.length = 0;
    }
    if (amountNames.length > 0) {
      const idDefaults = choiceGroup.defaultOptionIds.slice();
      for (let i = 0; i < choices.length; i += 1) {
        const amount = choices[i].defaultAmount;
        if (amount === undefined || amount < 1) continue;
        noteAmountDefault(g, choices[i].name);
        const label = context + ' / ' + groupName + ' / ' + choices[i].name + ' x' + String(amount);
        diagnostics.defaultAmountOptions.total += 1;
        diagnostics.defaultAmountOptions.list.push(label);
        if (amount > 1) diagnostics.defaultAmountOptions.above1.push(label);
        if (choiceGroup.defaultOptionIds.indexOf(ids[i]) === -1) choiceGroup.defaultOptionIds.push(ids[i]);
      }
      if (idDefaults.length > 0 && idDefaults.some((d) => counts[d] === undefined)) {
        diagnostics.defaultConflicts.push(context + ' / ' + groupName);
      }
    }
    let unusableAt = -1;
    if (defaultId !== undefined) {
      const defaultName = defaultEntryName(index, group);
      if (choiceGroup.defaultOptionIds.length === 0 && defaultName !== undefined) {
        // The id belongs to another entry (BSData copied the default from a sibling
        // model's identical group). Trust it only when exactly one choice here has
        // that name, ignoring letter case (BSData spells one item two ways: the Immolator's
        // "Turret weapon" default is 'Immolation Flamers', its choice 'Immolation flamers');
        // the loadout already treats the resolved name as equipped.
        const named: number[] = [];
        const wanted = defaultName.toLowerCase();
        for (let i = 0; i < choices.length; i += 1) if (choices[i].name.toLowerCase() === wanted) named.push(i);
        if (named.length === 1) {
          choiceGroup.defaultOptionIds.push(ids[named[0]]);
          diagnostics.defaultsMatchedByName += 1;
        }
      }
      if (choiceGroup.defaultOptionIds.length === 0) {
        // Dangling (resolves to nothing) or pointing at an unrelated entry: no default is guessed.
        // "none" is BSData's own spelling of "nothing selected by default": not a fault.
        if (defaultId !== 'none') {
          diagnostics.unusableDefaults.push(context + ' / ' + groupName + (defaultName === undefined ? ' (dangling)' : ' (foreign: ' + defaultName + ')'));
          unusableAt = diagnostics.unusableDefaults.length - 1;
        }
      }
    }
    // Task 8.12, change A. A required group (min >= 1) that still has no default takes the
    // one choice named like the group (Cadian veteran's "Laspistol" group: Bolt pistol,
    // Laspistol, Plasma pistol, no default id). 211 of the 212 groups that already have both a
    // default and such a choice agree. Two choices with the group's name, or none, gives no
    // default; "none" is BSData saying nothing is selected by default, so it is left alone.
    let nameDefault: string | undefined;
    if (startIds === undefined && min >= 1 && choiceGroup.defaultOptionIds.length === 0 && defaultId !== 'none') {
      const wantedName = slug(groupName);
      const named: number[] = [];
      for (let i = 0; i < choices.length; i += 1) if (slug(choices[i].name) === wantedName) named.push(i);
      if (named.length === 1) {
        choiceGroup.defaultOptionIds.push(ids[named[0]]);
        nameDefault = choices[named[0]].name;
        nameDefaults.set(g, nameDefault);
        diagnostics.defaultsMatchedByGroupName += 1;
        if (unusableAt !== -1) diagnostics.unusableDefaults[unusableAt] += ' -> default by group name: ' + nameDefault;
      }
    }
    if (loadout !== undefined && startIds !== undefined) {
      const started = choicesNamed(loadout, startIds, choices.map((c) => c.refIds));
      started.forEach((i) => {
        const copies = started.filter((other) => other === i).length;
        const ownMax = choices[i].bounds.max;
        if (ownMax !== undefined && copies > ownMax) {
          throw new Error('starting loadouts: ' + String(copies) + ' copies of an option capped at ' + String(ownMax) + ' in wargear group ' + loadout.groupId);
        }
      });
      // No start at all is allowed: the group then begins unpicked.
      if ((started.length > 0 && started.length < min) || started.length > max) {
        throw new Error('starting loadouts: ' + String(started.length) + ' copies in wargear group ' + loadout.groupId + ', which holds ' + String(min) + ' to ' + String(max));
      }
      choiceGroup.defaultOptionIds = started.map((i) => ids[i]);
      tableStarts.add(g);
      const startNames = started.map((i) => choices[i].name).filter((name, at, all) => all.indexOf(name) === at);
      if (startNames.length > 0) choiceGroup.replaces = startNames.map(slug);
      tableNames.set(g, fixedNames.concat(startNames));
    }
    // The equipped items this group's default stands in for, also in a group with a single
    // choice (Dakkajet's counter): the id default's resolved name, plus defaultAmount choices.
    if (choiceGroup.defaultOptionIds.length > 0 && startIds === undefined) {
      const replaced: string[] = [];
      if (defaultId !== undefined) {
        const defaultName = defaultEntryName(index, group);
        const idHit = choiceGroup.defaultOptionIds.some((d) => counts[d] === undefined) || amountNames.length === 0;
        if (defaultName !== undefined && idHit) replaced.push(slug(defaultName));
      }
      for (let i = 0; i < amountNames.length; i += 1) if (replaced.indexOf(slug(amountNames[i])) === -1) replaced.push(slug(amountNames[i]));
      if (nameDefault !== undefined && replaced.indexOf(slug(nameDefault)) === -1) replaced.push(slug(nameDefault));
      if (replaced.length > 0) choiceGroup.replaces = replaced;
    }
    applyPerModels(choiceGroup, perModelsOf([group]), groupName);
    groups.push(choiceGroup);
    emittedRefs.set(g, choiceGroup);
    const groupNodes = refs[g].via === undefined ? [group] : [refs[g].via as XmlNode, group];
    sources.groups[choiceGroup.id] = { nodes: groupNodes, refIds: idsOf(groupNodes), addition: false };
    for (let i = 0; i < choices.length; i += 1) if (choices[i].nested !== '') diagnostics.nestedChoiceOptions.push(choices[i].nested);
    if (loadout !== undefined) {
      const uses = diagnostics.startingLoadouts.get(loadout) || [];
      uses.push(context + ' / ' + groupName);
      diagnostics.startingLoadouts.set(loadout, uses);
    }
  }

  // Listed optional weapons placed directly on the model (`modelGroupLinks.ts`), plus any
  // direct entry/link with a static counter `min >= 1 && max > min` (e.g. Deathshroud Champion).
  const directEntries = listOf(modelNode, 'selectionEntries', 'selectionEntry').concat(
    listOf(modelNode, 'entryLinks', 'entryLink').filter((link) => attr(link, 'type') !== 'selectionEntryGroup')
  );
  for (const entry of directEntries) {
    const id = attr(entry, 'id');
    const rawName = attr(entry, 'name');
    if (id === undefined || rawName === undefined) continue;
    const isListed = directOptions.includes(id);
    const bakedBounds = bakeStaticBounds(entryNodesOf(index, entry), entryBoundsOf(index, entry), newDiagnostics(), '');
    const isCounter =
      bakedBounds.bounds.min !== undefined &&
      bakedBounds.bounds.min >= 1 &&
      bakedBounds.bounds.max !== undefined &&
      bakedBounds.bounds.max > bakedBounds.bounds.min;
    if (!isListed && !isCounter) continue;
    if (classifyContainerEntry(index, entry) !== 'option') continue;
    const override = optionNameOverrides.find((o) => o.entryId === id || o.entryId === attr(entry, 'targetId'));
    if (override !== undefined) diagnostics.optionNameOverrides.add(override.entryId);
    addAddition(entry, override === undefined ? rawName : override.name, 'Wargear');
    if (isListed) diagnostics.directOptions.add(id);
  }

  // Unit-level optional weapons placed directly on the datasheet (`UNIT_WEAPON_OPTIONS`).
  if (unitNode !== undefined) {
    const modelId = attr(modelNode, 'id');
    if (modelId !== undefined) {
      const unitEntries = listOf(unitNode, 'selectionEntries', 'selectionEntry').concat(
        listOf(unitNode, 'entryLinks', 'entryLink').filter((link) => attr(link, 'type') !== 'selectionEntryGroup')
      );
      for (const entry of unitEntries) {
        const entryId = attr(entry, 'id');
        const entryName = attr(entry, 'name');
        if (entryId === undefined || entryName === undefined) continue;
        if (!unitWeaponOptions.some((u) => u.entryId === entryId && u.modelId === modelId)) continue;
        if (classifyContainerEntry(index, entry) !== 'option') continue;
        addAddition(entry, entryName, 'Wargear', undefined, true);
        diagnostics.unitWeaponOptions.add(entryId);
      }
    }
  }

  // --- default loadout ---------------------------------------------------
  /**
   * Mandatory links (min >= 1) of a holder are carried gear. `ref` is given for a group's own
   * links (task 8.12, change C), which are not carried when
   *  - an unconditional modifier sets the link's min to 0 (Space Wolves Pack Leader "Pistols":
   *    Bolt pistol min 1, cancelled by a `set 0`), so BSData means it is optional; or
   *  - the group became a choice group of this model that has a default (after the id, name,
   *    defaultAmount and group-name defaults): the group carries the slot, its default is what is
   *    carried, and listing the link as fixed gear too shows it twice (Chaos Lord on Steed "Bolt
   *    pistol" group: Plasma pistol min 1, default Bolt pistol).
   * It stays carried when the group did not become a choice group (one entry, no counter), and
   * when the group has no default and the min is real: nothing else in the data says the model
   * has the item (Gladiator Valiant Multi-melta, Tankbustas Boss Nob Rokkit pistol). An option's
   * own min as a default is a separate decision (8.12 change B), so those two pairs stay for now.
   */
  const addMandatoryLinks = (holder: XmlNode, ref?: number): void => {
    const links = listOf(holder, 'entryLinks', 'entryLink');
    for (let i = 0; i < links.length; i += 1) {
      const link = links[i];
      const name = attr(link, 'name');
      if (name === undefined || META_SUBTREES.indexOf(name) !== -1) continue;
      // A linked selection group is a choice, not an item (see wargearGroupsOf).
      if (attr(link, 'type') === 'selectionEntryGroup') continue;
      const target = resolve(index, attr(link, 'targetId'));
      if (target === undefined) continue;
      // Link bounds win; the shared target's fill in what the link leaves unset.
      const own = selectionBounds(link);
      const min = own.min !== undefined ? own.min : selectionBounds(target).min;
      if (min === undefined || min < 1) continue;
      if (ref !== undefined) {
        const nodes = entryNodesOf(index, link);
        const cancelled = bakeStaticBounds(nodes, entryBoundsOf(index, link), newDiagnostics(), name).bounds.min;
        const emitted = emittedRefs.get(ref);
        const cancelledMin = cancelled === undefined || cancelled < 1;
        if (cancelledMin || (emitted !== undefined && emitted.defaultOptionIds.length > 0)) {
          diagnostics.groupLinksNotCarried.push(context + ' / ' + (attr(holder, 'name') || '?') + ' / ' + name + (cancelledMin ? ' (min cancelled)' : ' (group has a default)'));
          continue;
        }
      }
      add(name);
    }
  };
  /** Inline entries that must be taken at least once and carry a weapon profile. */
  const addMandatoryWeapons = (holder: XmlNode): void => {
    const entries = listOf(holder, 'selectionEntries', 'selectionEntry');
    for (let i = 0; i < entries.length; i += 1) {
      const name = attr(entries[i], 'name');
      if (name === undefined || META_SUBTREES.indexOf(name) !== -1) continue;
      const bounds = selectionBounds(entries[i]);
      if (bounds.min === undefined || bounds.min < 1) continue;
      if (hasWeaponProfile(index, entries[i])) add(name);
    }
  };
  /**
   * Weapon links and inline weapon entries with no constraints at all on a model entry: BSData's
   * way of saying "this model variant carries it" (Canoptek Wraith w/ claws and beamer;
   * Corsair Reaver / Skyreaver Band [Legends]). Optional extras always have a max, so they are
   * not matched.
   */
  const addUnconstrainedWeaponLinks = (holder: XmlNode): void => {
    const links = listOf(holder, 'entryLinks', 'entryLink');
    for (let i = 0; i < links.length; i += 1) {
      const name = attr(links[i], 'name');
      if (name === undefined || META_SUBTREES.indexOf(name) !== -1) continue;
      const bounds = selectionBounds(links[i]);
      if (bounds.min !== undefined || bounds.max !== undefined) continue;
      if (listOf(links[i], 'constraints', 'constraint').length > 0) continue;
      const target = resolve(index, attr(links[i], 'targetId'));
      if (target !== undefined && hasWeaponProfile(index, target)) add(name);
    }
  };
  const addUnconstrainedWeaponEntries = (holder: XmlNode): void => {
    const entries = listOf(holder, 'selectionEntries', 'selectionEntry');
    for (let i = 0; i < entries.length; i += 1) {
      const name = attr(entries[i], 'name');
      if (name === undefined || META_SUBTREES.indexOf(name) !== -1) continue;
      const bounds = selectionBounds(entries[i]);
      if (bounds.min !== undefined || bounds.max !== undefined) continue;
      if (listOf(entries[i], 'constraints', 'constraint').length > 0) continue;
      if (hasWeaponProfile(index, entries[i])) add(name);
    }
  };
  addMandatoryLinks(modelNode);
  addMandatoryWeapons(modelNode);
  if (attr(modelNode, 'type') === 'model') {
    addUnconstrainedWeaponLinks(modelNode);
    addUnconstrainedWeaponEntries(modelNode);
  }
  for (let g = 0; g < refs.length; g += 1) {
    if (isPerEntryGroup(refs[g])) {
      const entries = containerEntriesOf(refs[g].node);
      for (let i = 0; i < entries.length; i += 1) {
        const name = attr(entries[i], 'name');
        if (name === undefined || META_SUBTREES.indexOf(name) !== -1) continue;
        if (classifyContainerEntry(index, entries[i]) === 'equipped') add(name);
      }
    } else {
      // A group with its own max is a pick-one choice: only its links that are
      // required outright count as loadout.
      addMandatoryLinks(refs[g].node, g);
    }
    const defaultName = tableStarts.has(g) ? undefined : defaultEntryName(index, refs[g].node);
    if (defaultName !== undefined) add(defaultName);
    (tableNames.get(g) || []).forEach(add);
    const byName = nameDefaults.get(g);
    if (byName !== undefined) add(byName);
    const byAmount = amountDefaults.get(g);
    if (byAmount !== undefined) for (let i = 0; i < byAmount.length; i += 1) add(byAmount[i]);
  }

  // Note: Change D (8.12/9.43) previously auto-defaulted [0..1] non-defaulted groups offering a
  // carried item by name. That swallowed additional-weapon slots (Chaos Rhino Pintle weapon,
  // Repressor Storm bolter); BSData's own defaultSelectionEntryId on 1-entry groups (Ethereal Hover
  // Drone) is handled directly in addAddition above.

  // Per-N limits on entries that are part of the loadout rather than options have
  // no choice group to hang on; report them instead of dropping them silently.
  const loadoutEntries = containerEntriesOf(modelNode);
  for (let g = 0; g < refs.length; g += 1) {
    if (!isPerEntryGroup(refs[g])) continue;
    const entries = containerEntriesOf(refs[g].node);
    for (let i = 0; i < entries.length; i += 1) {
      if (classifyContainerEntry(index, entries[i]) !== 'option') loadoutEntries.push(entries[i]);
    }
  }
  for (let i = 0; i < loadoutEntries.length; i += 1) {
    if (perModelsOf(entryNodesOf(index, loadoutEntries[i])) !== undefined) {
      diagnostics.perModelsSkipped.push(context + ' / ' + (attr(loadoutEntries[i], 'name') || '?') + ' (loadout entry, not an option)');
    }
  }

  const followed: FollowedLink[] = [];
  refs.forEach((ref, g) => {
    if (ref.listed === undefined || ref.via === undefined) return;
    const emitted = emittedRefs.get(g);
    followed.push({ entry: ref.listed, link: ref.via, ...(emitted === undefined ? {} : { groupId: emitted.id }) });
  });

  return { options, groups, equipped, names, sources, baked, followed };
};
