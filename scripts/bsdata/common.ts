/**
 * Helpers shared by `scripts/parse-bsdata.ts` and the modules split out of it
 * (`wargear.ts`): XML plumbing, id slugs, the id index types, the subtree walk
 * (`walkSubtree`), the run diagnostics and selection bounds. No side effects, so tests can import it.
 */

import { hiddenState } from './hidden';
import type { Scene } from './hidden';
import type { StartingLoadout } from './startingLoadouts';

/* ------------------------------------------------------------------ */
/* Raw XML plumbing                                                    */
/* ------------------------------------------------------------------ */

export type XmlNode = { [key: string]: unknown };

export const isNode = (value: unknown): value is XmlNode =>
  typeof value === 'object' && value !== null && !Array.isArray(value);

export const asArray = (value: unknown): XmlNode[] => {
  if (value === undefined || value === null) return [];
  if (Array.isArray(value)) return value.filter(isNode);
  return isNode(value) ? [value] : [];
};

export const attr = (node: XmlNode, name: string): string | undefined => {
  const value = node['@_' + name];
  if (value === undefined || value === null) return undefined;
  return String(value);
};

export const textOf = (node: XmlNode): string => {
  const value = node['#text'];
  if (value === undefined || value === null) return '';
  return String(value);
};

/** `node.<wrapper>.<item>` normalised to an array (BattleScribe's list idiom). */
export const listOf = (node: XmlNode, wrapper: string, item: string): XmlNode[] => {
  const holder = node[wrapper];
  if (!isNode(holder)) return [];
  return asArray(holder[item]);
};

/* Constants shared with the parser                                    */

export const RANGED_PROFILE = 'Ranged Weapons';
export const MELEE_PROFILE = 'Melee Weapons';

/**
 * Meta selection groups that exist for BattleScribe roster bookkeeping (Crusade
 * progression, per-weapon "modification" hooks). They carry no datasheet content
 * and pull in thousands of irrelevant nodes, so subtree walks stop at them.
 */
export const META_SUBTREES = ['Crusade', 'Weapon Modifications', 'Experience Points', 'Battle Honours'];

export const slug = (value: string): string =>
  value
    .toLowerCase()
    .replace(/['’]/g, '')
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '') || 'unnamed';

/** Parses `6"`, `12`, `-1`, `3+` to a number; returns undefined when not numeric. */
export const toNumber = (raw: string | undefined): number | undefined => {
  if (raw === undefined) return undefined;
  const cleaned = raw.replace(/["+\s]/g, '').replace(/″/g, '');
  if (cleaned === '' || cleaned === '-' || /^n\/?a$/i.test(cleaned)) return undefined;
  if (!/^-?\d+$/.test(cleaned)) return undefined;
  return parseInt(cleaned, 10);
};

export const uniqueId = (base: string, used: Set<string>): string => {
  if (!used.has(base)) {
    used.add(base);
    return base;
  }
  let n = 2;
  while (used.has(base + '-' + String(n))) n += 1;
  const next = base + '-' + String(n);
  used.add(next);
  return next;
};

/* ------------------------------------------------------------------ */
/* Global id index (types and lookup; loadSources stays in the parser) */
/* ------------------------------------------------------------------ */

export interface IndexedNode {
  node: XmlNode;
  file: string;
}

export interface Catalogue {
  file: string;
  name: string;
  root: XmlNode;
}

export interface SourceIndex {
  byId: Map<string, IndexedNode>;
  catalogues: Map<string, Catalogue>;
  ptsTypeId: string;
}

export const resolve = (index: SourceIndex, targetId: string | undefined): XmlNode | undefined => {
  if (targetId === undefined) return undefined;
  const hit = index.byId.get(targetId);
  return hit === undefined ? undefined : hit.node;
};

/* ------------------------------------------------------------------ */
/* Subtree traversal (entryLink-resolving, cycle-safe)                 */
/* ------------------------------------------------------------------ */

/**
 * Yields every selectionEntry / selectionEntryGroup reachable beneath `root`,
 * following `entryLink`s through the global index. Stops at META_SUBTREES and at
 * `maxDepth` so Crusade bookkeeping and weapon-modification hooks stay out.
 */
export const walkSubtree = (
  index: SourceIndex,
  root: XmlNode,
  diagnostics: RunDiagnostics,
  maxDepth: number,
  visit: (node: XmlNode, depth: number) => void
): void => {
  const seen = new Set<string>();

  const step = (node: XmlNode, depth: number): void => {
    if (depth > maxDepth) return;
    const name = attr(node, 'name');
    if (name !== undefined && META_SUBTREES.indexOf(name) !== -1) return;
    const id = attr(node, 'id');
    if (id !== undefined) {
      if (seen.has(id)) return;
      seen.add(id);
    }
    visit(node, depth);

    const children = listOf(node, 'selectionEntries', 'selectionEntry')
      .concat(listOf(node, 'selectionEntryGroups', 'selectionEntryGroup'))
      .concat(listOf(node, 'sharedSelectionEntries', 'selectionEntry'));
    for (let i = 0; i < children.length; i += 1) step(children[i], depth + 1);

    const links = listOf(node, 'entryLinks', 'entryLink');
    for (let i = 0; i < links.length; i += 1) {
      const linkName = attr(links[i], 'name');
      if (linkName !== undefined && META_SUBTREES.indexOf(linkName) !== -1) continue;
      const target = resolve(index, attr(links[i], 'targetId'));
      if (target === undefined) {
        diagnostics.unresolvedEntryLinks += 1;
        continue;
      }
      step(target, depth + 1);
    }
  };

  step(root, 0);
};

/* ------------------------------------------------------------------ */
/* Statistics / diagnostics collected during a run                     */
/* ------------------------------------------------------------------ */

export interface RunDiagnostics {
  unresolvedEntryLinks: number;
  unresolvedInfoLinks: number;
  unsupportedCostModifiers: number;
  weaponTypeFallbacks: number;
  totalWeaponProfiles: number;
  nonNumericStrength: number;
  nonNumericAp: number;
  perModelCostedUnits: string[];
  datasheetsWithoutStats: string[];
  /** Wrapper groups whose shared max the unit's size can pass and no limit carries. */
  uncarriedSharedMax: string[];
  /** What the bounds of the point tier search left out, as "faction / unit: what: why". */
  leftOutAtSearchBounds: string[];
  datasheetsWithoutWeapons: string[];
  datasheetsWithoutPoints: string[];
  /** Choice groups that received a perModels scaling ("1 per N models"). */
  perModelsGroups: number;
  /** Per-N limits found in the source that were not emitted, with why. */
  perModelsSkipped: string[];
  /** Groups whose BSData default entry is missing or points outside the group. */
  unusableDefaults: string[];
  /** Defaults whose id sits outside the group but whose name matches exactly one choice. */
  defaultsMatchedByName: number;
  /** Required groups (min >= 1) with no other default whose one option is named like the group (task 8.12, change A). */
  defaultsMatchedByGroupName: number;
  /** Carried items of a group-level mandatory link left out because the group carries them (task 8.12, change C). */
  groupLinksNotCarried: string[];
  /** Optional additions or options that stand in for a carried item of the same name and became its default (task 8.12, change D). */
  carriedItemDefaults: string[];
  /** Per starting loadout entry applied (`startingLoadouts.ts`): the groups it was applied to. */
  startingLoadouts: Map<StartingLoadout, string[]>;
  /** Ids of the datasheets parsed into a unit, to catch a model type override that matches none. */
  datasheetIds: Set<string>;
  /** Ids of the listed model entries a datasheet held and was built without (`excludedModels.ts`). */
  excludedModels: Set<string>;
  /** Ids of the listed `upgrade` datasheets a catalogue reached (`datasheets.ts`). */
  upgradeDatasheets: Set<string>;
  /** Ids of the listed direct entries a model offered (`modelGroupLinks.ts`). */
  directOptions: Set<string>;
  /** Ids of the listed unit-level weapon entries offered (`modelGroupLinks.ts`). */
  unitWeaponOptions: Set<string>;
  /** Group ids whose missing options were added (`modelGroupLinks.ts`). */
  addedGroupOptions: Set<string>;
  /** Entry ids whose display name was overridden (`modelGroupLinks.ts`). */
  optionNameOverrides: Set<string>;
  /** Choices (options) that BSData's `defaultAmount` marks as selected by default, by amount. */
  defaultAmountOptions: { total: number; above1: string[]; list: string[] };
  /** Groups where defaultAmount and the group's defaultSelectionEntryId name different options. */
  defaultConflicts: string[];
  /** Groups whose default counts add up to more than the group's max. */
  defaultsOverMax: string[];
  /** Constraints on emitted options/groups whose scope is not parent/self, by "scope/type/kind". */
  scopedConstraints: Map<string, number>;
  /** Options that received a unitMax. */
  unitMaxOptions: number;
  /** Abilities left out of a unit, per cause (`abilities.ts`), as "faction / unit | ability". */
  abilitiesLeftOut: Map<string, Set<string>>;
  /** Conditions `collectAbilities` could not decide, in words, with the number of units each was met on. */
  abilityUnknownConditions: Map<string, number>;
  /** Ids of the listed hidden profiles a datasheet held, to catch a listed id that matches none. */
  listedHiddenProfiles: Set<string>;
  /** Ids of the rules judged in further catalogues that a datasheet held, likewise. */
  judgedRulesMet: Set<string>;
  /** Ids of the listed explaining rule links a datasheet held, likewise. */
  explainingLinksMet: Set<string>;
  /** Every profile type met on a datasheet, with the units ("faction / unit") that hold it. */
  profileTypes: Map<string, Set<string>>;
  /** Wargear entries whose only ability text would be a rule link, as "entry | rule". */
  wargearRuleLinks: Set<string>;
  /** Options that carry choice groups of their own (not emitted), with the count of such groups. */
  nestedChoiceOptions: string[];
  /** Limit modifiers (task 6.9c): what was carried or baked, and what was counted and left out, by kind. */
  limits: { carried: Map<string, LimitStat>; notCarried: Map<string, LimitStat>; baked: string[] };
}

/** Distinct BSData modifiers of one kind, with the units and factions they reach. */
export interface LimitStat {
  mods: Set<XmlNode>;
  units: Set<string>;
  factions: Set<string>;
  /** The first few modifiers seen, as "unit | type field value", for the report. */
  examples: string[];
}

export const newDiagnostics = (): RunDiagnostics => ({
  unresolvedEntryLinks: 0,
  unresolvedInfoLinks: 0,
  unsupportedCostModifiers: 0,
  weaponTypeFallbacks: 0,
  totalWeaponProfiles: 0,
  nonNumericStrength: 0,
  nonNumericAp: 0,
  perModelCostedUnits: [],
  datasheetsWithoutStats: [],
  uncarriedSharedMax: [],
  leftOutAtSearchBounds: [],
  datasheetsWithoutWeapons: [],
  datasheetsWithoutPoints: [],
  abilitiesLeftOut: new Map<string, Set<string>>(),
  abilityUnknownConditions: new Map<string, number>(),
  listedHiddenProfiles: new Set<string>(),
  judgedRulesMet: new Set<string>(),
  explainingLinksMet: new Set<string>(),
  profileTypes: new Map<string, Set<string>>(),
  wargearRuleLinks: new Set<string>(),
  perModelsGroups: 0,
  perModelsSkipped: [],
  unusableDefaults: [],
  defaultsMatchedByName: 0,
  defaultsMatchedByGroupName: 0,
  groupLinksNotCarried: [],
  carriedItemDefaults: [],
  startingLoadouts: new Map<StartingLoadout, string[]>(),
  datasheetIds: new Set<string>(),
  excludedModels: new Set<string>(),
  upgradeDatasheets: new Set<string>(),
  directOptions: new Set<string>(),
  unitWeaponOptions: new Set<string>(),
  addedGroupOptions: new Set<string>(),
  optionNameOverrides: new Set<string>(),
  defaultAmountOptions: { total: 0, above1: [], list: [] },
  defaultConflicts: [],
  defaultsOverMax: [],
  scopedConstraints: new Map<string, number>(),
  unitMaxOptions: 0,
  nestedChoiceOptions: [],
  limits: { carried: new Map<string, LimitStat>(), notCarried: new Map<string, LimitStat>(), baked: [] },
});

/**
 * No catalogue, no entries above and nothing chosen: what `hiddenState` calls hidden here is hidden
 * for every datasheet, and a condition that depends on the datasheet or a pick stays unknown.
 */
const ANY_DATASHEET: Scene = { path: [], forces: { ids: new Set<string>() } };

/** Unknown keeps it, as everywhere `hidden` is read. */
const isHidden = (node: XmlNode): boolean => hiddenState(node, ANY_DATASHEET).state === true;

/**
 * Profiles of a given type declared inline on `node`, plus, with an index, any referenced through
 * `<infoLink type="profile">` or held in an infoGroup (inline or linked, at any depth). BSData
 * routinely shares one statline across several model entries via infoLink (e.g. every Adepta
 * Sororitas "Battle Sister"), and writes some weapons' profiles only in an infoGroup, so ignoring
 * either loses whole squads or weapons. A hidden group, and a hidden link to or inside one, adds
 * nothing. The entry's own profiles come first.
 */
export const profilesOf = (node: XmlNode, typeName: string, index?: SourceIndex): XmlNode[] => {
  const out = listOf(node, 'profiles', 'profile').filter((p) => attr(p, 'typeName') === typeName);
  if (index === undefined) return out;
  /** The groups being read, so that one that links itself ends. */
  const open = new Set<XmlNode>();

  const read = (holder: XmlNode, inGroup: boolean): void => {
    const groups: XmlNode[] = [];
    listOf(holder, 'infoLinks', 'infoLink').forEach((link) => {
      const type = attr(link, 'type');
      if (type !== 'profile' && type !== 'infoGroup') return;
      const target = resolve(index, attr(link, 'targetId'));
      if (target === undefined) return;
      // The holder's own profile links are read as they are, hidden or not.
      if ((inGroup || type === 'infoGroup') && isHidden(link)) return;
      if (type === 'infoGroup') groups.push(target);
      else if (attr(target, 'typeName') === typeName) out.push(target);
    });
    listOf(holder, 'infoGroups', 'infoGroup').forEach((group) => groups.push(group));
    groups.forEach((group) => {
      if (open.has(group) || isHidden(group)) return;
      open.add(group);
      listOf(group, 'profiles', 'profile')
        .filter((p) => attr(p, 'typeName') === typeName)
        .forEach((p) => out.push(p));
      read(group, true);
      open.delete(group);
    });
  };

  read(node, false);
  return out;
};

/* ------------------------------------------------------------------ */
/* Constraints                                                         */
/* ------------------------------------------------------------------ */

export interface Bounds {
  min?: number;
  max?: number;
}

export const selectionBounds = (node: XmlNode): Bounds => {
  const bounds: Bounds = {};
  const constraints = listOf(node, 'constraints', 'constraint');
  for (let i = 0; i < constraints.length; i += 1) {
    const constraint = constraints[i];
    if (attr(constraint, 'field') !== 'selections') continue;
    const scope = attr(constraint, 'scope');
    if (scope !== 'parent' && scope !== 'self') continue;
    const value = toNumber(attr(constraint, 'value'));
    if (value === undefined) continue;
    const type = attr(constraint, 'type');
    if (type === 'min') bounds.min = value;
    if (type === 'max') bounds.max = value;
  }
  return bounds;
};

export const mergeBounds = (own: Bounds, inherited: Bounds): Bounds => {
  const merged: Bounds = {};
  const min = own.min !== undefined ? own.min : inherited.min;
  const max = own.max !== undefined ? own.max : inherited.max;
  if (min !== undefined) merged.min = min;
  if (max !== undefined) merged.max = max;
  return merged;
};
