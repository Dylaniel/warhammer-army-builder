/**
 * Model entries, squad bounds, and point-tier helpers extracted from `scripts/parse-bsdata.ts`.
 * No side effects, so tests can import it.
 */

import type { LimitModifier, LimitWhen, ModelGroup, UnitPointTier, UnitStats } from '../../src/types/army';
import {
  META_SUBTREES,
  attr,
  isNode,
  listOf,
  mergeBounds,
  profilesOf,
  resolve,
  selectionBounds,
  slug,
  textOf,
  toNumber,
} from './common';
import type { Bounds, RunDiagnostics, SourceIndex, XmlNode } from './common';
import { conditionOf, modelBoundsAt, rawModifiersOf } from './limits';
import type { CondTree } from './limits';
import { stemOf } from './modelTypes';

export const UNIT_PROFILE = 'Unit';

/* ------------------------------------------------------------------ */
/* Profile extraction                                                  */
/* ------------------------------------------------------------------ */

export const characteristics = (profile: XmlNode): Map<string, string> => {
  const map = new Map<string, string>();
  const chars = listOf(profile, 'characteristics', 'characteristic');
  for (let i = 0; i < chars.length; i += 1) {
    const name = attr(chars[i], 'name');
    if (name !== undefined) map.set(name, textOf(chars[i]).trim());
  }
  return map;
};

/** `-` is BattleScribe's "characteristic does not apply"; encoded as 0, never guessed. */
const statCharacteristic = (raw: string | undefined): number | undefined => {
  if (raw === undefined) return undefined;
  if (raw.trim() === '-' || raw.trim() === 'N/A') return 0;
  return toNumber(raw);
};

export const statsFromProfile = (profile: XmlNode): UnitStats | undefined => {
  const c = characteristics(profile);
  const movement = statCharacteristic(c.get('M'));
  const toughness = statCharacteristic(c.get('T'));
  const wounds = statCharacteristic(c.get('W'));
  const objectiveControl = statCharacteristic(c.get('OC'));
  const save = c.get('SV');
  const leadership = c.get('LD');
  if (
    movement === undefined ||
    toughness === undefined ||
    wounds === undefined ||
    objectiveControl === undefined ||
    save === undefined ||
    leadership === undefined
  ) {
    return undefined;
  }
  return { movement, toughness, save, wounds, leadership, objectiveControl };
};

/* ------------------------------------------------------------------ */
/* Model groups                                                        */
/* ------------------------------------------------------------------ */

/** A statline and the Unit profile node it was read from (the model-type rule needs the profile's name). */
export interface StatSource {
  stats: UnitStats;
  profile: XmlNode;
}

export interface RawModelEntry {
  node: XmlNode;
  stats: UnitStats;
  /** The BSData Unit profile `stats` came from: the entry's own, one inherited from a wrapper group, or the datasheet's. */
  profile: XmlNode;
  bounds: Bounds;
  /** id of the selectionEntryGroup that wraps this model ('' when ungrouped). */
  wrapperId: string;
  /** ids of every selectionEntryGroup above this model, outermost first (the last is `wrapperId`). */
  wrapperPath: string[];
  /** Constraints of the selectionEntryGroup that wraps this model, if any. */
  wrapperBounds: Bounds;
  /** Constraints of every selectionEntryGroup above this model, parallel to `wrapperPath`. */
  wrapperBoundsPath: Bounds[];
  /** `pts` declared on the model entry itself (BSData's per-model pricing form). */
  ownCost: number;
  /** The entryLink that reached the model entry, when it was found through one (`node` is then a merged copy). */
  linkNode?: XmlNode;
  /** The model took another of the datasheet's statlines than the first, by its name. */
  otherStatline?: true;
}

/** Which model's statline is the unit's own: the first not named apart, else the first. */
export const mainStatlineIndex = (entries: ReadonlyArray<Pick<RawModelEntry, 'otherStatline'>>): number =>
  Math.max(entries.findIndex((entry) => !entry.otherStatline), 0);

export const ptsCostOf = (node: XmlNode): number => {
  const costs = listOf(node, 'costs', 'cost');
  for (let i = 0; i < costs.length; i += 1) {
    if (attr(costs[i], 'name') !== 'pts') continue;
    const value = toNumber(attr(costs[i], 'value'));
    if (value !== undefined) return value;
  }
  return 0;
};

/**
 * Reads non-negative `selections` min/max constraints on a `type="model"` entry where
 * `scope` is `'parent'`, `'self'`, `'unit'`, `datasheetId`, or in `wrapperPath`.
 * Negative values (BSData `-1` = no limit) are ignored. Multiple constraints combine
 * via tightest `max` (min) and strictest `min` (max).
 */
export const modelEntryBounds = (
  node: XmlNode,
  datasheetId: string | undefined,
  wrapperPath: ReadonlyArray<string>
): Bounds => {
  const bounds: Bounds = {};
  const constraints = listOf(node, 'constraints', 'constraint');
  for (let i = 0; i < constraints.length; i += 1) {
    const constraint = constraints[i];
    if (attr(constraint, 'field') !== 'selections') continue;
    const scope = attr(constraint, 'scope');
    const inScope =
      scope === 'parent' ||
      scope === 'self' ||
      scope === 'unit' ||
      (datasheetId !== undefined && scope === datasheetId) ||
      (scope !== undefined && wrapperPath.indexOf(scope) !== -1);
    if (!inScope) continue;
    const value = toNumber(attr(constraint, 'value'));
    if (value === undefined || value < 0) continue;
    const type = attr(constraint, 'type');
    if (type === 'min') bounds.min = bounds.min === undefined ? value : Math.max(bounds.min, value);
    if (type === 'max') bounds.max = bounds.max === undefined ? value : Math.min(bounds.max, value);
  }
  return bounds;
};

/**
 * Returns the tightest positive `max` (>= 1) across enclosing wrapper groups, ignoring
 * negative values (BSData `-1` = no limit) and undefined/zero caps.
 */
export const inheritedMaxFromWrappers = (wrapperBoundsPath: ReadonlyArray<Bounds>): number | undefined => {
  let best: number | undefined;
  for (let i = 0; i < wrapperBoundsPath.length; i += 1) {
    const m = wrapperBoundsPath[i].max;
    if (m !== undefined && m >= 1) {
      best = best === undefined ? m : Math.min(best, m);
    }
  }
  return best;
};

/** Whether no other model entry of the datasheet is anywhere inside this entry's wrapper group. */
export const isLoneInWrapper = (entry: RawModelEntry, entries: ReadonlyArray<RawModelEntry>): boolean =>
  entry.wrapperId !== '' && entries.filter((e) => e.wrapperPath.indexOf(entry.wrapperId) !== -1).length === 1;

/**
 * Resolves a model group's `[min, max]` bounds from its own bounds and enclosing
 * wrapper `max` constraints (`inheritedMaxFromWrappers`). An entry with no `min` of its own
 * that is alone in its wrapper (`isLoneInWrapper`) takes the wrapper's: only it can fill it.
 */
export const modelGroupBounds = (
  entry: RawModelEntry,
  groupCount: number,
  lone = false
): { min: number; max: number } => {
  const wrapperMin = lone ? entry.wrapperBounds.min ?? 0 : 0;
  const min = entry.bounds.min ?? Math.max(wrapperMin, groupCount === 1 ? 1 : 0);
  const inheritedMax = inheritedMaxFromWrappers(entry.wrapperBoundsPath);
  const max =
    entry.bounds.max !== undefined
      ? entry.bounds.max
      : inheritedMax !== undefined
        ? Math.max(min, inheritedMax)
        : Math.max(min, 1);
  return { min, max };
};

const statSourceSignature = (source: StatSource): string => {
  const c = characteristics(source.profile);
  const name = attr(source.profile, 'name') ?? '';
  return [
    name,
    c.get('M') ?? '',
    c.get('T') ?? '',
    c.get('SV') ?? '',
    c.get('W') ?? '',
    c.get('LD') ?? '',
    c.get('OC') ?? '',
  ].join('|');
};

const matchFallbackSource = (
  entryName: string,
  distinctSources: ReadonlyArray<StatSource>
): StatSource | undefined => {
  if (distinctSources.length === 0) return undefined;
  if (distinctSources.length === 1) return distinctSources[0];
  const fullSlug = slug(entryName);
  const stemSlug = slug(stemOf(entryName));
  const exactMatches = distinctSources.filter((s) => slug(attr(s.profile, 'name') ?? '') === fullSlug);
  if (exactMatches.length === 1) return exactMatches[0];
  if (exactMatches.length > 1) return undefined;
  const stemMatches = distinctSources.filter((s) => slug(attr(s.profile, 'name') ?? '') === stemSlug);
  return stemMatches.length === 1 ? stemMatches[0] : undefined;
};

/** The plural spellings of a name's slug; only its last word changes. */
const pluralsOf = (one: string): string[] => [
  one + 's',
  one + 'es',
  one.replace(/fe?$/, 'ves'),
  one.replace(/y$/, 'ies'),
  one.replace(/man$/, 'men'),
];

const isSameName = (a: string, b: string): boolean => a === b || pluralsOf(a).includes(b) || pluralsOf(b).includes(a);

/**
 * The one statline named after a model: by its whole name or by a name in its comma list
 * ("Ana Vell, Bo Ness"), a spelling that matches exactly before a singular or plural one.
 * Undefined when none or several are.
 */
const profileNamedFor = (modelName: string, sources: ReadonlyArray<StatSource>): StatSource | undefined => {
  const wanted = slug(modelName);
  const namesOf = (source: StatSource): string[] => {
    const name = attr(source.profile, 'name') ?? '';
    return [name, ...name.split(',')].map((part) => slug(part.trim()));
  };
  const exact = sources.filter((s) => namesOf(s).includes(wanted));
  const hits = exact.length > 0 ? exact : sources.filter((s) => namesOf(s).some((n) => isSameName(n, wanted)));
  return hits.length === 1 ? hits[0] : undefined;
};

interface UnresolvedModelCandidate {
  node: XmlNode;
  bounds: Bounds;
  wrapperId: string;
  wrapperPath: string[];
  wrapperBounds: Bounds;
  wrapperBoundsPath: Bounds[];
  ownCost: number;
  linkNode?: XmlNode;
}

type WalkItem =
  | { resolved: true; entry: RawModelEntry }
  | { resolved: false; candidate: UnresolvedModelCandidate };

/* ------------------------------------------------------------------ */
/* Hierarchical squad tree types                                       */
/* ------------------------------------------------------------------ */

export interface BranchBoundModifier {
  field: 'min' | 'max';
  op: 'set' | 'increment' | 'decrement';
  value: number;
  /** Either an OR/AND condition over branch upgrade ids. */
  mode: 'all' | 'any';
  branchIds: string[];
}

export interface SiblingCapConstraint {
  /** Combined maximum across this group and the referenced external model entries. */
  cap: number;
  siblingEntryIndices: number[];
}

export type DraftSquadNode =
  | {
      kind: 'model';
      entryIndex: number;
      min: number;
      max: number;
      sourceIds: string[];
    }
  | {
      kind: 'group';
      id: string;
      bounds: Bounds;
      defaultChildId?: string;
      sourceIds: string[];
      branchModifiers: BranchBoundModifier[];
      /** Combined cap with external sibling models (e.g. Grot Tanks decrement-on-equalTo). */
      siblingCap?: SiblingCapConstraint;
      children: DraftSquadNode[];
    }
  | {
      kind: 'choice';
      id: string;
      defaultBranchId?: string;
      sourceIds: string[];
      branches: DraftSquadBranch[];
    };

export interface DraftSquadBranch {
  upgradeId: string;
  children: DraftSquadNode[];
  min: number;
  max: number;
}

export type SquadNode =
  | {
      kind: 'model';
      groupId: string;
      min: number;
      max: number;
      sourceIds: string[];
    }
  | {
      kind: 'group';
      id: string;
      bounds: Bounds;
      defaultChildId?: string;
      sourceIds: string[];
      branchModifiers: BranchBoundModifier[];
      siblingCap?: { cap: number; siblingGroupIds: string[] };
      children: SquadNode[];
    }
  | {
      kind: 'choice';
      id: string;
      defaultBranchId?: string;
      sourceIds: string[];
      branches: SquadBranch[];
    };

export interface SquadBranch {
  upgradeId: string;
  children: SquadNode[];
  min: number;
  max: number;
}

export interface SquadTree {
  children: SquadNode[];
}

export interface SquadLayout {
  entries: RawModelEntry[];
  /** Per-branch upgrade id -> branchMin_k, collected strictly from [1..1] composition wrapper branches. */
  branchUpgradeMins: Map<string, number>;
  /** Candidate squad totals from [1..1] wrapper branch scenarios. */
  branchCandidateTotals: number[];
  /** Draft hierarchical tree whose model leaves reference indices into `entries`. */
  draftTree: DraftSquadNode[];
}

const normalizeBoundValue = (v: number | undefined): number | undefined =>
  v !== undefined && v >= 0 ? v : undefined;

const normalizeBounds = (b: Bounds): Bounds => {
  const min = normalizeBoundValue(b.min);
  const max = normalizeBoundValue(b.max);
  const out: Bounds = {};
  if (min !== undefined) out.min = min;
  if (max !== undefined) out.max = max;
  return out;
};

const entrySourceIds = (node: XmlNode, linkNode?: XmlNode): string[] => {
  const ids: string[] = [];
  const nid = attr(node, 'id');
  if (nid !== undefined) ids.push(nid);
  if (linkNode !== undefined) {
    const lid = attr(linkNode, 'id');
    const tid = attr(linkNode, 'targetId');
    if (lid !== undefined && ids.indexOf(lid) === -1) ids.push(lid);
    if (tid !== undefined && ids.indexOf(tid) === -1) ids.push(tid);
  }
  return ids;
};

const statSourceSignatureOfEntry = (entry: RawModelEntry): string =>
  statSourceSignature({ stats: entry.stats, profile: entry.profile });

interface DraftItemRef {
  kind: 'top' | 'branch';
  branchKey?: string;
  itemIndex: number;
}

type TempNode =
  | { kind: 'model'; itemRef: DraftItemRef; sourceIds: string[] }
  | { kind: 'group'; id: string; groupNode: XmlNode; bounds: Bounds; defaultChildId?: string; children: TempNode[] }
  | { kind: 'choice'; id: string; defaultBranchId?: string; branches: TempBranch[] };

interface TempBranch {
  upgradeId: string;
  upgradeNode: XmlNode;
  children: TempNode[];
}

const isSingleSelectionUpgradeWrapper = (index: SourceIndex, groupNode: XmlNode, bounds: Bounds): boolean => {
  if (bounds.min !== 1 || bounds.max !== 1) return false;
  const children = listOf(groupNode, 'selectionEntries', 'selectionEntry');
  if (children.length === 0) return false;
  if (!children.every((c) => attr(c, 'type') === 'upgrade')) return false;
  const subGroups = listOf(groupNode, 'selectionEntryGroups', 'selectionEntryGroup').filter((g) => {
    const gName = attr(g, 'name');
    return gName === undefined || META_SUBTREES.indexOf(gName) === -1;
  });
  if (subGroups.length > 0) return false;
  const links = listOf(groupNode, 'entryLinks', 'entryLink').filter((l) => {
    const lName = attr(l, 'name');
    if (lName !== undefined && META_SUBTREES.indexOf(lName) !== -1) return false;
    const target = resolve(index, attr(l, 'targetId'));
    return target !== undefined && attr(target, 'type') === 'model';
  });
  if (links.length > 0) return false;

  // Confirm at least one upgrade branch actually yields model entries (distinguishes composition
  // wrappers from wargear choice groups like "Weapon 1 [1..1]").
  const hasModel = (node: XmlNode, depth: number, visited: Set<string>): boolean => {
    if (depth > 6) return false;
    const name = attr(node, 'name');
    if (name !== undefined && META_SUBTREES.indexOf(name) !== -1) return false;
    const id = attr(node, 'id');
    if (id !== undefined) {
      if (visited.has(id)) return false;
      visited.add(id);
    }
    const entries = listOf(node, 'selectionEntries', 'selectionEntry');
    for (let i = 0; i < entries.length; i += 1) {
      if (attr(entries[i], 'type') === 'model') return true;
      if (hasModel(entries[i], depth + 1, visited)) return true;
    }
    const entryLinks = listOf(node, 'entryLinks', 'entryLink');
    for (let i = 0; i < entryLinks.length; i += 1) {
      const lName = attr(entryLinks[i], 'name');
      if (lName !== undefined && META_SUBTREES.indexOf(lName) !== -1) continue;
      const target = resolve(index, attr(entryLinks[i], 'targetId'));
      if (target !== undefined) {
        if (attr(target, 'type') === 'model') return true;
        if (attr(entryLinks[i], 'type') === 'selectionEntryGroup' && hasModel(target, depth + 1, visited)) return true;
      }
    }
    const groups = listOf(node, 'selectionEntryGroups', 'selectionEntryGroup');
    for (let i = 0; i < groups.length; i += 1) {
      if (hasModel(groups[i], depth + 1, visited)) return true;
    }
    return false;
  };
  return children.some((c) => hasModel(c, 0, new Set<string>()));
};

/**
 * Reads repeat-decrement `1` modifiers on a model entry's `max` constraint referencing sibling
 * models within the same `[1..1]` branch (e.g. Wolf Scouts: Wolf Scout [9..9] decrements by 1
 * per special scout taken). Returns the referenced childIds (or targetIds) when all repeats are
 * step 1, value 1, decrement 1 on the model's max constraint and unconditional.
 */
const repeatDecrementSiblingIds = (entry: RawModelEntry): string[] => {
  const nodes = entry.linkNode !== undefined ? [entry.linkNode, entry.node] : [entry.node];
  const maxConstraintIds = new Set<string>();
  for (let n = 0; n < nodes.length; n += 1) {
    const cons = listOf(nodes[n], 'constraints', 'constraint');
    for (let i = 0; i < cons.length; i += 1) {
      if (attr(cons[i], 'field') === 'selections' && attr(cons[i], 'type') === 'max') {
        const id = attr(cons[i], 'id');
        if (id !== undefined) maxConstraintIds.add(id);
      }
    }
  }
  if (maxConstraintIds.size === 0) return [];
  const siblingIds: string[] = [];
  for (let n = 0; n < nodes.length; n += 1) {
    const mods = gatherModifiers(nodes[n]);
    for (let m = 0; m < mods.length; m += 1) {
      const mod = mods[m];
      if (attr(mod, 'type') !== 'decrement') continue;
      if (toNumber(attr(mod, 'value')) !== 1) continue;
      const field = attr(mod, 'field');
      if (field === undefined || !maxConstraintIds.has(field)) continue;
      if (listOf(mod, 'conditions', 'condition').length > 0 || isNode(mod.conditionGroups)) continue;
      const repeats = listOf(mod, 'repeats', 'repeat');
      if (repeats.length === 0) continue;
      let allStep1 = true;
      const ids: string[] = [];
      for (let r = 0; r < repeats.length; r += 1) {
        if (
          attr(repeats[r], 'field') !== 'selections' ||
          toNumber(attr(repeats[r], 'value')) !== 1 ||
          toNumber(attr(repeats[r], 'repeats')) !== 1
        ) {
          allStep1 = false;
          break;
        }
        const cid = attr(repeats[r], 'childId');
        if (cid !== undefined) ids.push(cid);
      }
      if (allStep1) ids.forEach((id) => siblingIds.push(id));
    }
  }
  return siblingIds;
};

/**
 * Evaluates bottom-up bounds for a `[1..1]` branch subtree, applying any repeat-decrement
 * trade-offs when the branch upgrade itself has no explicit max constraint.
 */
const computeDraftBranchBounds = (
  children: ReadonlyArray<DraftSquadNode>,
  entries: ReadonlyArray<RawModelEntry>,
  upgradeNode: XmlNode
): { min: number; max: number } => {
  const evalNode = (node: DraftSquadNode): { min: number; max: number } => {
    if (node.kind === 'model') return { min: node.min, max: node.max };
    if (node.kind === 'choice') {
      let cMin = Infinity;
      let cMax = 0;
      for (let i = 0; i < node.branches.length; i += 1) {
        cMin = Math.min(cMin, node.branches[i].min);
        cMax = Math.max(cMax, node.branches[i].max);
      }
      return { min: cMin === Infinity ? 0 : cMin, max: cMax };
    }
    let sMin = 0;
    let sMax = 0;
    for (let i = 0; i < node.children.length; i += 1) {
      const cb = evalNode(node.children[i]);
      sMin += cb.min;
      sMax += cb.max;
    }
    const gMin = node.bounds.min !== undefined ? Math.max(node.bounds.min, sMin) : sMin;
    const gMax = Math.max(gMin, node.bounds.max !== undefined ? Math.min(node.bounds.max, sMax) : sMax);
    return { min: gMin, max: gMax };
  };

  let sumMin = 0;
  let sumMax = 0;
  const directModels: DraftSquadNode[] = [];
  for (let i = 0; i < children.length; i += 1) {
    const b = evalNode(children[i]);
    sumMin += b.min;
    sumMax += b.max;
    if (children[i].kind === 'model') directModels.push(children[i]);
  }

  // If the branch upgrade has no explicit selection cap and contains direct models with
  // unconditional 1-for-1 repeat-decrement modifiers referencing sibling models in this branch
  // (e.g. Wolf Scouts' Wolf Scout [9..9] decrementing for special scouts), cap their combined
  // max at max(model.max, sum(sibling.max)).
  const upgradeBounds = normalizeBounds(selectionBounds(upgradeNode));
  if (upgradeBounds.max === undefined && directModels.length > 1) {
    const consumed = new Set<DraftSquadNode>();
    for (let i = 0; i < directModels.length; i += 1) {
      const m = directModels[i];
      if (m.kind !== 'model' || consumed.has(m)) continue;
      const entry = entries[m.entryIndex];
      const decIds = repeatDecrementSiblingIds(entry);
      if (decIds.length === 0) continue;
      const matchedSiblings: DraftSquadNode[] = [];
      for (let j = 0; j < directModels.length; j += 1) {
        if (i === j) continue;
        const sib = directModels[j];
        if (sib.kind !== 'model' || consumed.has(sib)) continue;
        if (sib.sourceIds.some((id) => decIds.indexOf(id) !== -1)) {
          matchedSiblings.push(sib);
        }
      }
      if (matchedSiblings.length > 0) {
        let sibSumMax = 0;
        for (let s = 0; s < matchedSiblings.length; s += 1) {
          const sn = matchedSiblings[s];
          if (sn.kind === 'model') sibSumMax += sn.max;
          consumed.add(sn);
        }
        const combinedCap = Math.max(m.max, sibSumMax);
        const naiveSum = m.max + sibSumMax;
        if (combinedCap < naiveSum) {
          sumMax -= naiveSum - combinedCap;
        }
        consumed.add(m);
      }
    }
  }

  const min = upgradeBounds.min !== undefined ? Math.max(upgradeBounds.min, sumMin) : sumMin;
  const max = Math.max(min, upgradeBounds.max !== undefined ? Math.min(upgradeBounds.max, sumMax) : sumMax);
  return { min, max };
};

const readBranchBoundModifiers = (
  groupNode: XmlNode,
  knownBranchIds: ReadonlySet<string>
): BranchBoundModifier[] => {
  if (knownBranchIds.size === 0) return [];
  const constraintField = new Map<string, 'min' | 'max'>();
  const cons = listOf(groupNode, 'constraints', 'constraint');
  for (let i = 0; i < cons.length; i += 1) {
    if (attr(cons[i], 'field') !== 'selections') continue;
    const id = attr(cons[i], 'id');
    const t = attr(cons[i], 'type');
    if (id !== undefined && (t === 'min' || t === 'max')) constraintField.set(id, t);
  }
  if (constraintField.size === 0) return [];

  const out: BranchBoundModifier[] = [];
  const mods = gatherModifiers(groupNode);
  for (let i = 0; i < mods.length; i += 1) {
    const mod = mods[i];
    const targetFieldId = attr(mod, 'field');
    const field = targetFieldId === undefined ? undefined : constraintField.get(targetFieldId);
    if (field === undefined) continue;
    const op = attr(mod, 'type');
    if (op !== 'set' && op !== 'increment' && op !== 'decrement') continue;
    const value = toNumber(attr(mod, 'value'));
    if (value === undefined) continue;
    if (isNode(mod.repeats)) continue;

    // Extract single condition or single conditionGroup whose every condition tests a known branch upgrade id.
    let mode: 'all' | 'any' = 'all';
    let conds = listOf(mod, 'conditions', 'condition');
    const cGroups = listOf(mod, 'conditionGroups', 'conditionGroup');
    if (conds.length === 0 && cGroups.length === 1) {
      mode = attr(cGroups[0], 'type') === 'or' ? 'any' : 'all';
      conds = listOf(cGroups[0], 'conditions', 'condition');
      if (listOf(cGroups[0], 'conditionGroups', 'conditionGroup').length > 0) continue;
    } else if (cGroups.length > 0) {
      continue;
    }
    if (conds.length === 0) continue;

    const branchIds: string[] = [];
    let allValid = true;
    for (let c = 0; c < conds.length; c += 1) {
      const cond = conds[c];
      if (attr(cond, 'field') !== 'selections') {
        allValid = false;
        break;
      }
      const cType = attr(cond, 'type');
      const cVal = toNumber(attr(cond, 'value'));
      const childId = attr(cond, 'childId');
      const checksSelected =
        (cType === 'equalTo' && cVal === 1) ||
        (cType === 'atLeast' && cVal === 1) ||
        (cType === 'greaterThan' && cVal === 0);
      if (!checksSelected || childId === undefined || !knownBranchIds.has(childId)) {
        allValid = false;
        break;
      }
      branchIds.push(childId);
    }
    if (allValid && branchIds.length > 0) {
      out.push({ field, op, value, mode, branchIds });
    }
  }
  return out;
};

/**
 * Reads `equalTo k` decrement/set modifiers on a group's `max` constraint referencing external
 * sibling models (e.g. Grot Tanks [Legends]: `Grot Tanks [4..8]` decrements max by 1 when
 * `Grot Tank w/ additional weapon = 1` and by 2 when `= 2`, keeping combined total <= 8).
 */
const readSiblingCap = (
  groupNode: XmlNode,
  groupBounds: Bounds,
  allEntries: ReadonlyArray<RawModelEntry>,
  ownEntryIndices: ReadonlySet<number>
): SiblingCapConstraint | undefined => {
  if (groupBounds.max === undefined) return undefined;
  const baseMax = groupBounds.max;
  const maxConstraintIds = new Set<string>();
  const cons = listOf(groupNode, 'constraints', 'constraint');
  for (let i = 0; i < cons.length; i += 1) {
    if (attr(cons[i], 'field') === 'selections' && attr(cons[i], 'type') === 'max') {
      const id = attr(cons[i], 'id');
      if (id !== undefined) maxConstraintIds.add(id);
    }
  }
  if (maxConstraintIds.size === 0) return undefined;

  const mods = gatherModifiers(groupNode);
  const byTarget = new Map<string, Map<number, number>>();
  for (let i = 0; i < mods.length; i += 1) {
    const mod = mods[i];
    const field = attr(mod, 'field');
    if (field === undefined || !maxConstraintIds.has(field)) continue;
    const op = attr(mod, 'type');
    if (op !== 'decrement' && op !== 'set') continue;
    const value = toNumber(attr(mod, 'value'));
    if (value === undefined) continue;
    if (isNode(mod.repeats) || isNode(mod.conditionGroups)) continue;
    const conds = listOf(mod, 'conditions', 'condition');
    if (conds.length !== 1) continue;
    const cond = conds[0];
    if (attr(cond, 'field') !== 'selections' || attr(cond, 'type') !== 'equalTo') continue;
    const k = toNumber(attr(cond, 'value'));
    const childId = attr(cond, 'childId');
    if (k === undefined || k < 1 || childId === undefined) continue;
    const effectiveMax = op === 'decrement' ? baseMax - value : value;
    let map = byTarget.get(childId);
    if (map === undefined) {
      map = new Map<number, number>();
      byTarget.set(childId, map);
    }
    const prev = map.get(k);
    map.set(k, prev === undefined ? effectiveMax : Math.min(prev, effectiveMax));
  }

  for (const [childId, kMap] of Array.from(byTarget.entries())) {
    const idx = allEntries.findIndex(
      (e, i) => !ownEntryIndices.has(i) && entrySourceIds(e.node, e.linkNode).indexOf(childId) !== -1
    );
    if (idx === -1) continue;
    const sibBounds = modelGroupBounds(allEntries[idx], allEntries.length);
    if (sibBounds.max < 1) continue;
    let coversAll = true;
    for (let k = 1; k <= sibBounds.max; k += 1) {
      const effMax = kMap.get(k);
      if (effMax === undefined || effMax + k > baseMax) {
        coversAll = false;
        break;
      }
    }
    if (coversAll) {
      return { cap: baseMax, siblingEntryIndices: [idx] };
    }
  }
  return undefined;
};

/**
 * Collects model entries, `[1..1]` composition wrapper branches, branch-id min totals, and the
 * hierarchical squad tree for one datasheet. Pure, side-effect-free.
 */
export const collectSquadLayout = (
  index: SourceIndex,
  datasheet: XmlNode,
  diagnostics: RunDiagnostics
): SquadLayout => {
  const topItems: WalkItem[] = [];
  const branchItemsMap = new Map<string, WalkItem[]>();
  const topSeen = new Set<string>();

  const ownProfile = profilesOf(datasheet, UNIT_PROFILE, index)[0];
  const datasheetType = attr(datasheet, 'type');
  const datasheetId = attr(datasheet, 'id');

  /** Statline declared on `node` itself, if any, with the profile it came from. */
  const ownStats = (node: XmlNode): StatSource | undefined => {
    const profile = profilesOf(node, UNIT_PROFILE, index)[0];
    if (profile === undefined) return undefined;
    const stats = statsFromProfile(profile);
    return stats === undefined ? undefined : { stats, profile };
  };

  // A datasheet may carry one statline for each kind of model (a leader, its hounds). The first is
  // what every model without its own inherits, unless another is named after it.
  const sheetSources: StatSource[] = [];
  for (const profile of profilesOf(datasheet, UNIT_PROFILE, index)) {
    const stats = statsFromProfile(profile);
    if (stats !== undefined) sheetSources.push({ stats, profile });
  }
  const sheetSource = sheetSources.find((s) => s.profile === ownProfile);

  interface WalkTarget {
    kind: 'top' | 'branch';
    branchKey?: string;
    items: WalkItem[];
    seen: Set<string>;
  }

  let branchCounter = 0;

  const descend = (
    node: XmlNode,
    depth: number,
    wrapperId: string,
    wrapperBounds: Bounds,
    inherited: StatSource | undefined,
    wrapperPath: string[],
    wrapperBoundsPath: Bounds[],
    insideOptionalUpgrade: boolean,
    target: WalkTarget
  ): TempNode[] => {
    if (depth > 6) return [];
    const name = attr(node, 'name');
    if (name !== undefined && META_SUBTREES.indexOf(name) !== -1) return [];

    const outNodes: TempNode[] = [];
    const children = listOf(node, 'selectionEntries', 'selectionEntry');
    const groups = listOf(node, 'selectionEntryGroups', 'selectionEntryGroup');
    const links = listOf(node, 'entryLinks', 'entryLink');

    for (let i = 0; i < children.length; i += 1) {
      const childNodes = consider(
        children[i],
        depth + 1,
        wrapperId,
        wrapperBounds,
        inherited,
        wrapperPath,
        wrapperBoundsPath,
        insideOptionalUpgrade,
        target
      );
      for (let c = 0; c < childNodes.length; c += 1) outNodes.push(childNodes[c]);
    }
    const descendGroup = (
      groupNode: XmlNode,
      groupBounds: Bounds,
      defaultChildId: string | undefined,
      linkStats?: StatSource
    ): void => {
      const groupId = attr(groupNode, 'id') || '';
      if (groupId !== '' && wrapperPath.indexOf(groupId) !== -1) return;
      const groupStats = linkStats ?? ownStats(groupNode);
      const nextInherited = groupStats === undefined ? inherited : groupStats;

      if (isSingleSelectionUpgradeWrapper(index, groupNode, groupBounds)) {
        const upgradeChildren = listOf(groupNode, 'selectionEntries', 'selectionEntry');
        const tempBranches: TempBranch[] = [];
        for (let b = 0; b < upgradeChildren.length; b += 1) {
          const branchUpgrade = upgradeChildren[b];
          const upgradeId = attr(branchUpgrade, 'id') || '';
          const branchKey = 'b' + String(branchCounter++);
          const branchItems: WalkItem[] = [];
          branchItemsMap.set(branchKey, branchItems);
          const branchTarget: WalkTarget = {
            kind: 'branch',
            branchKey,
            items: branchItems,
            seen: new Set<string>(),
          };
          const branchInherited = ownStats(branchUpgrade) ?? nextInherited;
          // Push `{}` in wrapperBoundsPath for the [1..1] choice group itself so
          // `inheritedMaxFromWrappers` does not misread its 1-branch selection cap as a 1-model cap.
          const branchChildren = descend(
            branchUpgrade,
            depth + 2,
            groupId,
            {},
            branchInherited,
            wrapperPath.concat(groupId),
            wrapperBoundsPath.concat([{}]),
            false,
            branchTarget
          );
          tempBranches.push({ upgradeId, upgradeNode: branchUpgrade, children: branchChildren });
        }
        const choiceNode: TempNode = {
          kind: 'choice',
          id: groupId,
          branches: tempBranches,
        };
        if (defaultChildId !== undefined) choiceNode.defaultBranchId = defaultChildId;
        outNodes.push(choiceNode);
      } else {
        const childNodes = descend(
          groupNode,
          depth + 1,
          groupId,
          groupBounds,
          nextInherited,
          wrapperPath.concat(groupId),
          wrapperBoundsPath.concat([groupBounds]),
          insideOptionalUpgrade,
          target
        );
        const groupTemp: TempNode = {
          kind: 'group',
          id: groupId,
          groupNode,
          bounds: normalizeBounds(groupBounds),
          children: childNodes,
        };
        if (defaultChildId !== undefined) groupTemp.defaultChildId = defaultChildId;
        outNodes.push(groupTemp);
      }
    };

    for (let i = 0; i < links.length; i += 1) {
      const linkName = attr(links[i], 'name');
      if (linkName !== undefined && META_SUBTREES.indexOf(linkName) !== -1) continue;
      const resolvedTarget = resolve(index, attr(links[i], 'targetId'));
      if (resolvedTarget === undefined) {
        diagnostics.unresolvedEntryLinks += 1;
        continue;
      }
      if (attr(links[i], 'type') === 'selectionEntryGroup') {
        const mergedBounds = mergeBounds(selectionBounds(links[i]), selectionBounds(resolvedTarget));
        const defaultChildId = attr(links[i], 'defaultSelectionEntryId') ?? attr(resolvedTarget, 'defaultSelectionEntryId');
        descendGroup(resolvedTarget, mergedBounds, defaultChildId, ownStats(links[i]));
        continue;
      }
      if (attr(resolvedTarget, 'type') !== 'model') continue;
      // Constraints declared on the link override the shared entry's own.
      const merged: XmlNode = { ...resolvedTarget };
      if (isNode(links[i].constraints)) merged.constraints = links[i].constraints;
      const childNodes = consider(
        merged,
        depth + 1,
        wrapperId,
        wrapperBounds,
        inherited,
        wrapperPath,
        wrapperBoundsPath,
        insideOptionalUpgrade,
        target,
        links[i]
      );
      for (let c = 0; c < childNodes.length; c += 1) outNodes.push(childNodes[c]);
    }
    for (let i = 0; i < groups.length; i += 1) {
      const groupName = attr(groups[i], 'name');
      if (groupName !== undefined && META_SUBTREES.indexOf(groupName) !== -1) continue;
      descendGroup(groups[i], selectionBounds(groups[i]), attr(groups[i], 'defaultSelectionEntryId'));
    }
    return outNodes;
  };

  const consider = (
    node: XmlNode,
    depth: number,
    wrapperId: string,
    wrapperBounds: Bounds,
    inherited: StatSource | undefined,
    wrapperPath: string[],
    wrapperBoundsPath: Bounds[],
    insideOptionalUpgrade: boolean,
    target: WalkTarget,
    linkNode?: XmlNode
  ): TempNode[] => {
    if (attr(node, 'type') !== 'model') {
      let nextOptional = insideOptionalUpgrade;
      if (attr(node, 'type') === 'upgrade') {
        const upgBounds = normalizeBounds(selectionBounds(node));
        if (upgBounds.min === undefined || upgBounds.min === 0) {
          nextOptional = true;
        }
      }
      const nextInherited = ownStats(node) ?? inherited;
      return descend(
        node,
        depth,
        wrapperId,
        wrapperBounds,
        nextInherited,
        wrapperPath,
        wrapperBoundsPath,
        nextOptional,
        target
      );
    }
    const id = attr(node, 'id');
    if (id !== undefined) {
      if (target.seen.has(id)) return [];
      target.seen.add(id);
    }
    const declared = ownStats(node);
    // Only what is inherited from the datasheet itself: a nearer group's statline stands.
    const named =
      declared === undefined && inherited === sheetSource && sheetSources.length > 1
        ? profileNamedFor(attr(node, 'name') ?? '', sheetSources)
        : undefined;
    const source = declared ?? named ?? inherited;
    const bounds = modelEntryBounds(node, datasheetId, wrapperPath);
    if (insideOptionalUpgrade) {
      bounds.min = 0;
    }
    const ownCost = ptsCostOf(node);
    const itemIndex = target.items.length;
    if (source === undefined) {
      const candidate: UnresolvedModelCandidate = {
        node,
        bounds,
        wrapperId,
        wrapperPath,
        wrapperBounds,
        wrapperBoundsPath,
        ownCost,
      };
      if (linkNode !== undefined) candidate.linkNode = linkNode;
      target.items.push({ resolved: false, candidate });
    } else {
      const entry: RawModelEntry = {
        node,
        stats: source.stats,
        profile: source.profile,
        bounds,
        wrapperId,
        wrapperPath,
        wrapperBounds,
        wrapperBoundsPath,
        ownCost,
      };
      if (linkNode !== undefined) entry.linkNode = linkNode;
      if (named !== undefined && named.profile !== ownProfile) entry.otherStatline = true;
      target.items.push({ resolved: true, entry });
    }
    const ref: DraftItemRef =
      target.kind === 'top'
        ? { kind: 'top', itemIndex }
        : { kind: 'branch', branchKey: target.branchKey, itemIndex };
    return [{ kind: 'model', itemRef: ref, sourceIds: entrySourceIds(node, linkNode) }];
  };

  const rootNodes: TempNode[] = [];
  if (datasheetType === 'model' && ownProfile !== undefined) {
    const stats = statsFromProfile(ownProfile);
    if (stats !== undefined) {
      const idx = topItems.length;
      topItems.push({
        resolved: true,
        entry: {
          node: datasheet,
          stats,
          profile: ownProfile,
          bounds: { min: 1, max: 1 },
          wrapperId: '',
          wrapperPath: [],
          wrapperBounds: {},
          wrapperBoundsPath: [],
          ownCost: 0,
        },
      });
      rootNodes.push({ kind: 'model', itemRef: { kind: 'top', itemIndex: idx }, sourceIds: entrySourceIds(datasheet) });
    }
  }
  const topTarget: WalkTarget = { kind: 'top', items: topItems, seen: topSeen };
  const walkedRoot = descend(
    datasheet,
    0,
    '',
    {},
    sheetSource,
    [],
    [],
    false,
    topTarget
  );
  for (let i = 0; i < walkedRoot.length; i += 1) rootNodes.push(walkedRoot[i]);

  // Collect distinct Unit StatSources across the datasheet AND all branches for resolving missing profiles.
  const distinctSources: StatSource[] = [];
  const seenSigs = new Set<string>();
  const addSource = (s: StatSource): void => {
    const sig = statSourceSignature(s);
    if (!seenSigs.has(sig)) {
      seenSigs.add(sig);
      distinctSources.push(s);
    }
  };
  if (sheetSource !== undefined) addSource(sheetSource);
  const collectResolvedSources = (items: ReadonlyArray<WalkItem>): void => {
    for (let i = 0; i < items.length; i += 1) {
      const item = items[i];
      if (item.resolved) addSource({ stats: item.entry.stats, profile: item.entry.profile });
    }
  };
  collectResolvedSources(topItems);
  branchItemsMap.forEach((items) => collectResolvedSources(items));

  const resolveItems = (items: ReadonlyArray<WalkItem>): (RawModelEntry | undefined)[] =>
    items.map((item) => {
      if (item.resolved) return item.entry;
      const c = item.candidate;
      const entryName = attr(c.node, 'name') ?? '';
      const matched = matchFallbackSource(entryName, distinctSources);
      if (matched === undefined) return undefined;
      const entry: RawModelEntry = {
        node: c.node,
        stats: matched.stats,
        profile: matched.profile,
        bounds: c.bounds,
        wrapperId: c.wrapperId,
        wrapperPath: c.wrapperPath,
        wrapperBounds: c.wrapperBounds,
        wrapperBoundsPath: c.wrapperBoundsPath,
        ownCost: c.ownCost,
      };
      if (c.linkNode !== undefined) entry.linkNode = c.linkNode;
      return entry;
    });

  const resolvedTop = resolveItems(topItems);
  const resolvedBranches = new Map<string, (RawModelEntry | undefined)[]>();
  branchItemsMap.forEach((items, key) => resolvedBranches.set(key, resolveItems(items)));

  const hasTopModels = resolvedTop.some((e) => e !== undefined);

  // Merge entries across branches of each [1..1] choice node and build the final entries + DraftSquadNode tree.
  const entries: RawModelEntry[] = [];
  const topIndexToFinal = new Map<number, number>();
  const branchUpgradeMins = new Map<string, number>();
  const knownBranchIds = new Set<string>();

  const appendTopModels = (nodes: ReadonlyArray<TempNode>): void => {
    for (let i = 0; i < nodes.length; i += 1) {
      const n = nodes[i];
      if (n.kind === 'model' && n.itemRef.kind === 'top') {
        const entry = resolvedTop[n.itemRef.itemIndex];
        if (entry !== undefined) {
          topIndexToFinal.set(n.itemRef.itemIndex, entries.length);
          entries.push(entry);
        }
      } else if (n.kind === 'group') {
        appendTopModels(n.children);
      } else if (n.kind === 'choice') {
        // Defer choice merging until we know whether other models exist outside this choice.
      }
    }
  };
  appendTopModels(rootNodes);

  // Map (choice TempNode) -> (branchKey|itemIndex -> final entries index) & merged entries
  const branchRefToFinal = new Map<string, number>();
  const choiceBranchSizes = new Map<TempNode, { min: number; max: number }[]>();

  const processChoices = (nodes: ReadonlyArray<TempNode>): void => {
    for (let i = 0; i < nodes.length; i += 1) {
      const n = nodes[i];
      if (n.kind === 'group') {
        processChoices(n.children);
        continue;
      }
      if (n.kind !== 'choice') continue;

      // Collect per-branch resolved entries in branch traversal order.
      interface BranchOcc {
        branchIdx: number;
        branchKey: string;
        itemIndex: number;
        entry: RawModelEntry;
        branchMin: number;
        branchMax: number;
      }
      const keyOrder: string[] = [];
      const byKey = new Map<string, BranchOcc[]>();

      const collectRefsInBranch = (bNodes: ReadonlyArray<TempNode>, out: DraftItemRef[]): void => {
        for (let j = 0; j < bNodes.length; j += 1) {
          const bn = bNodes[j];
          if (bn.kind === 'model') out.push(bn.itemRef);
          else if (bn.kind === 'group') collectRefsInBranch(bn.children, out);
        }
      };

      for (let b = 0; b < n.branches.length; b += 1) {
        const br = n.branches[b];
        if (br.upgradeId !== '') knownBranchIds.add(br.upgradeId);
        const refs: DraftItemRef[] = [];
        collectRefsInBranch(br.children, refs);
        const branchResolvedCount = refs.reduce((acc, r) => {
          const list = r.branchKey !== undefined ? resolvedBranches.get(r.branchKey) : undefined;
          return acc + (list !== undefined && list[r.itemIndex] !== undefined ? 1 : 0);
        }, 0);
        const occCount = new Map<string, number>();
        for (let r = 0; r < refs.length; r += 1) {
          const ref = refs[r];
          if (ref.branchKey === undefined) continue;
          const list = resolvedBranches.get(ref.branchKey);
          const entry = list === undefined ? undefined : list[ref.itemIndex];
          if (entry === undefined) continue;
          const modelName = attr(entry.node, 'name') ?? '';
          const rawKey =
            entry.linkNode !== undefined
              ? 'link:' + (attr(entry.linkNode, 'targetId') ?? attr(entry.node, 'id') ?? slug(modelName))
              : 'inline:' + slug(modelName) + '|' + statSourceSignatureOfEntry(entry);
          const occ = occCount.get(rawKey) ?? 0;
          occCount.set(rawKey, occ + 1);
          const canonicalKey = rawKey + '#' + String(occ);

          // Within this branch, unconstrained min is 0 if other models exist in the branch or unit.
          const effectiveGroupCount = branchResolvedCount + (hasTopModels ? 1 : 0);
          const bBounds = modelGroupBounds(entry, effectiveGroupCount);
          let arr = byKey.get(canonicalKey);
          if (arr === undefined) {
            arr = [];
            byKey.set(canonicalKey, arr);
            keyOrder.push(canonicalKey);
          }
          arr.push({
            branchIdx: b,
            branchKey: ref.branchKey,
            itemIndex: ref.itemIndex,
            entry,
            branchMin: bBounds.min,
            branchMax: bBounds.max,
          });
        }
      }

      // Create one merged RawModelEntry per canonicalKey.
      for (let k = 0; k < keyOrder.length; k += 1) {
        const occs = byKey.get(keyOrder[k]) as BranchOcc[];
        const canonical = occs[0].entry;
        const presentInAll = occs.length === n.branches.length;
        let mergedMin = presentInAll ? Infinity : 0;
        let mergedMax = 0;
        const unionWrapperPath: string[] = [];
        const unionWrapperBoundsPath: Bounds[] = [];
        for (let o = 0; o < occs.length; o += 1) {
          if (presentInAll) mergedMin = Math.min(mergedMin, occs[o].branchMin);
          mergedMax = Math.max(mergedMax, occs[o].branchMax);
          for (let w = 0; w < occs[o].entry.wrapperPath.length; w += 1) {
            const wid = occs[o].entry.wrapperPath[w];
            if (unionWrapperPath.indexOf(wid) === -1) {
              unionWrapperPath.push(wid);
              unionWrapperBoundsPath.push(occs[o].entry.wrapperBoundsPath[w] ?? {});
            }
          }
        }
        if (mergedMin === Infinity) mergedMin = 0;
        mergedMax = Math.max(mergedMin, mergedMax);
        const mergedEntry: RawModelEntry = {
          node: canonical.node,
          stats: canonical.stats,
          profile: canonical.profile,
          bounds: { min: mergedMin, max: mergedMax },
          wrapperId: canonical.wrapperId,
          wrapperPath: unionWrapperPath,
          wrapperBounds: canonical.wrapperBounds,
          wrapperBoundsPath: unionWrapperBoundsPath,
          ownCost: canonical.ownCost,
        };
        if (canonical.linkNode !== undefined) mergedEntry.linkNode = canonical.linkNode;
        if (canonical.otherStatline) mergedEntry.otherStatline = true;
        const finalIdx = entries.length;
        entries.push(mergedEntry);
        for (let o = 0; o < occs.length; o += 1) {
          branchRefToFinal.set(occs[o].branchKey + '|' + String(occs[o].itemIndex), finalIdx);
        }
      }
    }
  };
  processChoices(rootNodes);

  // Fallback implicit single-model unit when no nested model entries resolved (e.g. vehicles).
  if (entries.length === 0 && ownProfile !== undefined) {
    const stats = statsFromProfile(ownProfile);
    if (stats !== undefined) {
      entries.push({
        node: datasheet,
        stats,
        profile: ownProfile,
        bounds: { min: 1, max: 1 },
        wrapperId: '',
        wrapperPath: [],
        wrapperBounds: {},
        wrapperBoundsPath: [],
        ownCost: 0,
      });
      return {
        entries,
        branchUpgradeMins,
        branchCandidateTotals: [],
        draftTree: [
          {
            kind: 'model',
            entryIndex: 0,
            min: 1,
            max: 1,
            sourceIds: entrySourceIds(datasheet),
          },
        ],
      };
    }
  }

  // Convert TempNode tree into DraftSquadNode tree with final entry indices & branch bounds.
  const collectSubtreeEntryIndices = (nodes: ReadonlyArray<TempNode>, out: Set<number>): void => {
    for (let i = 0; i < nodes.length; i += 1) {
      const n = nodes[i];
      if (n.kind === 'model' && n.itemRef.kind === 'top') {
        const idx = topIndexToFinal.get(n.itemRef.itemIndex);
        if (idx !== undefined) out.add(idx);
      } else if (n.kind === 'group') {
        collectSubtreeEntryIndices(n.children, out);
      }
    }
  };

  const buildDraftNodes = (
    nodes: ReadonlyArray<TempNode>,
    branchResolvedCount?: number
  ): DraftSquadNode[] => {
    const out: DraftSquadNode[] = [];
    for (let i = 0; i < nodes.length; i += 1) {
      const n = nodes[i];
      if (n.kind === 'model') {
        if (n.itemRef.kind === 'top') {
          const finalIdx = topIndexToFinal.get(n.itemRef.itemIndex);
          if (finalIdx === undefined) continue;
          const b = modelGroupBounds(entries[finalIdx], entries.length);
          out.push({
            kind: 'model',
            entryIndex: finalIdx,
            min: b.min,
            max: b.max,
            sourceIds: n.sourceIds,
          });
        } else if (n.itemRef.branchKey !== undefined) {
          const finalIdx = branchRefToFinal.get(n.itemRef.branchKey + '|' + String(n.itemRef.itemIndex));
          const list = resolvedBranches.get(n.itemRef.branchKey);
          const rawEntry = list === undefined ? undefined : list[n.itemRef.itemIndex];
          if (finalIdx === undefined || rawEntry === undefined) continue;
          const effectiveCount = (branchResolvedCount ?? 1) + (hasTopModels ? 1 : 0);
          const b = modelGroupBounds(rawEntry, effectiveCount);
          out.push({
            kind: 'model',
            entryIndex: finalIdx,
            min: b.min,
            max: b.max,
            sourceIds: n.sourceIds,
          });
        }
      } else if (n.kind === 'group') {
        const children = buildDraftNodes(n.children, branchResolvedCount);
        if (children.length === 0) continue;
        const ownIndices = new Set<number>();
        collectSubtreeEntryIndices(n.children, ownIndices);
        const siblingCap = readSiblingCap(n.groupNode, n.bounds, entries, ownIndices);
        const groupDraft: DraftSquadNode = {
          kind: 'group',
          id: n.id,
          bounds: n.bounds,
          sourceIds: [n.id],
          branchModifiers: readBranchBoundModifiers(n.groupNode, knownBranchIds),
          children,
        };
        if (n.defaultChildId !== undefined) groupDraft.defaultChildId = n.defaultChildId;
        if (siblingCap !== undefined) groupDraft.siblingCap = siblingCap;
        out.push(groupDraft);
      } else if (n.kind === 'choice') {
        const draftBranches: DraftSquadBranch[] = [];
        for (let b = 0; b < n.branches.length; b += 1) {
          const br = n.branches[b];
          const bKey = 'b' + String(b); // not needed: count directly from br.children
          void bKey;
          const countResolved = (bNodes: ReadonlyArray<TempNode>): number => {
            let total = 0;
            for (let j = 0; j < bNodes.length; j += 1) {
              const bn = bNodes[j];
              if (bn.kind === 'model' && bn.itemRef.branchKey !== undefined) {
                const list = resolvedBranches.get(bn.itemRef.branchKey);
                if (list !== undefined && list[bn.itemRef.itemIndex] !== undefined) total += 1;
              } else if (bn.kind === 'group') {
                total += countResolved(bn.children);
              }
            }
            return total;
          };
          const bCount = countResolved(br.children);
          const bChildren = buildDraftNodes(br.children, bCount);
          const bBounds = computeDraftBranchBounds(bChildren, entries, br.upgradeNode);
          if (br.upgradeId !== '') {
            branchUpgradeMins.set(br.upgradeId, bBounds.min);
          }
          draftBranches.push({
            upgradeId: br.upgradeId,
            children: bChildren,
            min: bBounds.min,
            max: bBounds.max,
          });
        }
        choiceBranchSizes.set(n, draftBranches.map((b) => ({ min: b.min, max: b.max })));
        const choiceDraft: DraftSquadNode = {
          kind: 'choice',
          id: n.id,
          sourceIds: [n.id],
          branches: draftBranches,
        };
        if (n.defaultBranchId !== undefined) choiceDraft.defaultBranchId = n.defaultBranchId;
        out.push(choiceDraft);
      }
    }
    return out;
  };

  const draftTree = buildDraftNodes(rootNodes);
  const scenarios = enumerateScenariosFromDraft(draftTree);
  const branchCandidateTotals: number[] = [];
  if (knownBranchIds.size > 0) {
    for (let s = 0; s < scenarios.length; s += 1) {
      branchCandidateTotals.push(scenarios[s].min, scenarios[s].max);
    }
  }

  return { entries, branchUpgradeMins, branchCandidateTotals, draftTree };
};

/**
 * A model group is a nested `selectionEntry type="model"` that carries its own
 * `Unit` profile plus its own min/max selection constraints. Single-model
 * datasheets (characters) are themselves `type="model"` and yield one group.
 */
export const collectModelEntries = (
  index: SourceIndex,
  datasheet: XmlNode,
  diagnostics: RunDiagnostics
): RawModelEntry[] => collectSquadLayout(index, datasheet, diagnostics).entries;

/* ------------------------------------------------------------------ */
/* Squad tree binding & scenario evaluation                            */
/* ------------------------------------------------------------------ */

export const bindSquadTree = (
  draftTree: ReadonlyArray<DraftSquadNode>,
  entryIds: ReadonlyArray<string>,
  modelBounds: Readonly<Record<string, { minQuantity: number; maxQuantity: number }>>
): SquadTree => {
  const bindNodes = (nodes: ReadonlyArray<DraftSquadNode>, insideBranch: boolean): SquadNode[] => {
    const out: SquadNode[] = [];
    for (let i = 0; i < nodes.length; i += 1) {
      const n = nodes[i];
      if (n.kind === 'model') {
        const groupId = entryIds[n.entryIndex];
        if (groupId === undefined) continue;
        const mb = modelBounds[groupId];
        // Outside a branch, keep exact ModelGroup bounds; inside a branch, keep branch-local bounds
        // clamped to the ModelGroup's merged bounds.
        const min = insideBranch && mb !== undefined ? Math.max(mb.minQuantity, n.min) : mb !== undefined ? mb.minQuantity : n.min;
        const max = insideBranch && mb !== undefined ? Math.min(mb.maxQuantity, n.max) : mb !== undefined ? mb.maxQuantity : n.max;
        out.push({
          kind: 'model',
          groupId,
          min,
          max: Math.max(min, max),
          sourceIds: n.sourceIds,
        });
      } else if (n.kind === 'group') {
        const boundGroup: SquadNode = {
          kind: 'group',
          id: n.id,
          bounds: n.bounds,
          sourceIds: n.sourceIds,
          branchModifiers: n.branchModifiers,
          children: bindNodes(n.children, insideBranch),
        };
        if (n.defaultChildId !== undefined) boundGroup.defaultChildId = n.defaultChildId;
        if (n.siblingCap !== undefined) {
          boundGroup.siblingCap = {
            cap: n.siblingCap.cap,
            siblingGroupIds: n.siblingCap.siblingEntryIndices
              .map((idx) => entryIds[idx])
              .filter((id): id is string => id !== undefined),
          };
        }
        out.push(boundGroup);
      } else {
        out.push({
          kind: 'choice',
          id: n.id,
          ...(n.defaultBranchId !== undefined ? { defaultBranchId: n.defaultBranchId } : {}),
          sourceIds: n.sourceIds,
          branches: n.branches.map((b) => ({
            upgradeId: b.upgradeId,
            children: bindNodes(b.children, true),
            min: b.min,
            max: b.max,
          })),
        });
      }
    }
    return out;
  };
  return { children: bindNodes(draftTree, false) };
};

interface ResolvedNode {
  kind: 'model' | 'group';
  groupId?: string;
  id?: string;
  defaultChildId?: string;
  sourceIds: string[];
  min: number;
  max: number;
  siblingCap?: { cap: number; siblingGroupIds: string[] };
  children: ResolvedNode[];
}

interface TreeScenario {
  activeBranchIds: Set<string>;
  isDefault: boolean;
  branchGroupCount: number;
  root: ResolvedNode;
  min: number;
  max: number;
}

const applyBranchModifiersToBounds = (
  base: Bounds,
  modifiers: ReadonlyArray<BranchBoundModifier>,
  activeBranchIds: ReadonlySet<string>
): Bounds => {
  if (modifiers.length === 0) return base;
  const next: Bounds = { ...base };
  for (let i = 0; i < modifiers.length; i += 1) {
    const m = modifiers[i];
    const matches =
      m.mode === 'any'
        ? m.branchIds.some((id) => activeBranchIds.has(id))
        : m.branchIds.every((id) => activeBranchIds.has(id));
    if (!matches) continue;
    const current = next[m.field];
    if (m.op === 'set') next[m.field] = m.value;
    else if (current !== undefined && m.op === 'increment') next[m.field] = current + m.value;
    else if (current !== undefined && m.op === 'decrement') next[m.field] = Math.max(0, current - m.value);
  }
  return next;
};

const resolveScenarioNode = (
  nodes: ReadonlyArray<SquadNode>,
  branchChoiceByChoiceId: ReadonlyMap<string, SquadBranch>,
  activeBranchIds: ReadonlySet<string>
): ResolvedNode[] => {
  const out: ResolvedNode[] = [];
  for (let i = 0; i < nodes.length; i += 1) {
    const n = nodes[i];
    if (n.kind === 'model') {
      out.push({
        kind: 'model',
        groupId: n.groupId,
        sourceIds: n.sourceIds,
        min: n.min,
        max: n.max,
        children: [],
      });
    } else if (n.kind === 'group') {
      const children = resolveScenarioNode(n.children, branchChoiceByChoiceId, activeBranchIds);
      let sumMin = 0;
      let sumMax = 0;
      for (let c = 0; c < children.length; c += 1) {
        sumMin += children[c].min;
        sumMax += children[c].max;
      }
      const effBounds = applyBranchModifiersToBounds(n.bounds, n.branchModifiers, activeBranchIds);
      const min = effBounds.min !== undefined ? Math.max(effBounds.min, sumMin) : sumMin;
      const max = Math.max(min, effBounds.max !== undefined ? Math.min(effBounds.max, sumMax) : sumMax);
      const resolved: ResolvedNode = {
        kind: 'group',
        id: n.id,
        sourceIds: n.sourceIds,
        min,
        max,
        children,
      };
      if (n.defaultChildId !== undefined) resolved.defaultChildId = n.defaultChildId;
      if (n.siblingCap !== undefined) resolved.siblingCap = n.siblingCap;
      out.push(resolved);
    } else {
      const chosen = branchChoiceByChoiceId.get(n.id) ?? n.branches[0];
      if (chosen === undefined) continue;
      const children = resolveScenarioNode(chosen.children, branchChoiceByChoiceId, activeBranchIds);
      let sumMin = 0;
      let sumMax = 0;
      for (let c = 0; c < children.length; c += 1) {
        sumMin += children[c].min;
        sumMax += children[c].max;
      }
      const min = Math.max(chosen.min, sumMin);
      const max = Math.max(min, Math.min(chosen.max, sumMax));
      out.push({
        kind: 'group',
        id: n.id,
        sourceIds: n.sourceIds,
        min,
        max,
        children,
      });
    }
  }
  return out;
};

const applySiblingCapsToRoot = (rootChildren: ReadonlyArray<ResolvedNode>): { min: number; max: number } => {
  let sumMin = 0;
  let sumMax = 0;
  for (let i = 0; i < rootChildren.length; i += 1) {
    sumMin += rootChildren[i].min;
    sumMax += rootChildren[i].max;
  }
  for (let i = 0; i < rootChildren.length; i += 1) {
    const sc = rootChildren[i].siblingCap;
    if (sc === undefined) continue;
    let sibMax = 0;
    for (let j = 0; j < rootChildren.length; j += 1) {
      if (i === j) continue;
      const other = rootChildren[j];
      if (other.kind === 'model' && other.groupId !== undefined && sc.siblingGroupIds.indexOf(other.groupId) !== -1) {
        sibMax += other.max;
      } else if (other.kind === 'group') {
        const hasSib = other.children.some(
          (c) => c.kind === 'model' && c.groupId !== undefined && sc.siblingGroupIds.indexOf(c.groupId) !== -1
        );
        if (hasSib) sibMax += other.max;
      }
    }
    const naive = rootChildren[i].max + sibMax;
    if (sc.cap < naive) {
      sumMax -= naive - sc.cap;
    }
  }
  const min = Math.max(1, sumMin);
  const max = Math.max(min, sumMax);
  return { min, max };
};

const collectChoicesInTree = (nodes: ReadonlyArray<SquadNode>): Extract<SquadNode, { kind: 'choice' }>[] => {
  const out: Extract<SquadNode, { kind: 'choice' }>[] = [];
  for (let i = 0; i < nodes.length; i += 1) {
    const n = nodes[i];
    if (n.kind === 'choice') out.push(n);
    else if (n.kind === 'group') {
      const inner = collectChoicesInTree(n.children);
      for (let j = 0; j < inner.length; j += 1) out.push(inner[j]);
    }
  }
  return out;
};

const enumerateScenarios = (tree: SquadTree): TreeScenario[] => {
  const choices = collectChoicesInTree(tree.children);
  if (choices.length === 0) {
    const children = resolveScenarioNode(tree.children, new Map(), new Set());
    const { min, max } = applySiblingCapsToRoot(children);
    return [
      {
        activeBranchIds: new Set(),
        isDefault: true,
        branchGroupCount: 0,
        root: { kind: 'group', sourceIds: [], min, max, children },
        min,
        max,
      },
    ];
  }

  const results: TreeScenario[] = [];
  const chosen = new Map<string, SquadBranch>();
  const activeIds = new Set<string>();

  const step = (idx: number, allDefault: boolean, modelCountInBranches: number): void => {
    if (idx >= choices.length) {
      const children = resolveScenarioNode(tree.children, chosen, activeIds);
      const { min, max } = applySiblingCapsToRoot(children);
      results.push({
        activeBranchIds: new Set(activeIds),
        isDefault: allDefault,
        branchGroupCount: modelCountInBranches,
        root: { kind: 'group', sourceIds: [], min, max, children },
        min,
        max,
      });
      return;
    }
    const ch = choices[idx];
    for (let b = 0; b < ch.branches.length; b += 1) {
      const br = ch.branches[b];
      chosen.set(ch.id, br);
      if (br.upgradeId !== '') activeIds.add(br.upgradeId);
      const isDef = ch.defaultBranchId !== undefined && br.upgradeId === ch.defaultBranchId;
      step(idx + 1, allDefault && isDef, modelCountInBranches + br.children.length);
      if (br.upgradeId !== '') activeIds.delete(br.upgradeId);
    }
  };
  step(0, true, 0);
  return results;
};

const enumerateScenariosFromDraft = (
  draftNodes: ReadonlyArray<DraftSquadNode>
): { min: number; max: number }[] => {
  const placeholderIds: string[] = [];
  const placeholderBounds: Record<string, { minQuantity: number; maxQuantity: number }> = {};
  const walk = (nodes: ReadonlyArray<DraftSquadNode>): void => {
    for (let i = 0; i < nodes.length; i += 1) {
      const n = nodes[i];
      if (n.kind === 'model') {
        const id = 'm' + String(n.entryIndex);
        placeholderIds[n.entryIndex] = id;
        if (placeholderBounds[id] === undefined) {
          placeholderBounds[id] = { minQuantity: n.min, maxQuantity: n.max };
        } else {
          placeholderBounds[id] = {
            minQuantity: Math.min(placeholderBounds[id].minQuantity, n.min),
            maxQuantity: Math.max(placeholderBounds[id].maxQuantity, n.max),
          };
        }
      } else if (n.kind === 'group') {
        walk(n.children);
      } else {
        for (let b = 0; b < n.branches.length; b += 1) walk(n.branches[b].children);
      }
    }
  };
  walk(draftNodes);
  const tree = bindSquadTree(draftNodes, placeholderIds, placeholderBounds);
  return enumerateScenarios(tree).map((s) => ({ min: s.min, max: s.max }));
};

export const isValidSquadTotal = (total: number, tree: SquadTree): boolean => {
  const scenarios = enumerateScenarios(tree);
  return scenarios.some((s) => total >= s.min && total <= s.max);
};

/* ------------------------------------------------------------------ */
/* Point tiers & squad bounds                                          */
/* ------------------------------------------------------------------ */

export const gatherModifiers = (node: XmlNode): XmlNode[] => {
  let out = listOf(node, 'modifiers', 'modifier');
  const groups = listOf(node, 'modifierGroups', 'modifierGroup');
  for (let i = 0; i < groups.length; i += 1) {
    out = out.concat(listOf(groups[i], 'modifiers', 'modifier'));
  }
  return out;
};

export type CostOp = 'atLeast' | 'atMost' | 'greaterThan' | 'lessThan' | 'equalTo';

/**
 * A test on the unit's model counts. A leaf counts every model, or only those of `groupIds`;
 * `always` is a test whose answer is the same for every unit of this datasheet.
 */
export type CostCondition =
  | { op: CostOp; value: number; groupIds?: string[] }
  | { all: CostCondition[] }
  | { any: CostCondition[] }
  | { always: boolean };

export interface CostModifier {
  kind: 'set' | 'increment' | 'decrement';
  value: number;
  when: CostCondition;
}

/** What a cost condition may name in one unit. */
export interface CostUnit {
  /** Every model group, with the BSData ids its model entry goes by and the groups around it. */
  models: ReadonlyArray<{ groupId: string; ids: ReadonlyArray<string>; wrapperPath: ReadonlyArray<string> }>;
  /** `[1..1]` composition branch upgrades, with the fewest models each brings. */
  branchUpgradeMins?: ReadonlyMap<string, number>;
}

/** What a cost condition needs to know about one model group. */
export const costModelOf = (entry: RawModelEntry, groupId: string): CostUnit['models'][number] => ({
  groupId,
  ids: [entry.node, entry.linkNode].flatMap((node) =>
    node === undefined ? [] : [attr(node, 'id'), attr(node, 'targetId')].filter((id): id is string => id !== undefined)
  ),
  wrapperPath: entry.wrapperPath,
});

const COST_OPS: Record<string, CostOp> = {
  atLeast: 'atLeast',
  atMost: 'atMost',
  greaterThan: 'greaterThan',
  lessThan: 'lessThan',
  equalTo: 'equalTo',
};

const compare = (count: number, op: CostOp, value: number): boolean => {
  if (op === 'atLeast') return count >= value;
  if (op === 'atMost') return count <= value;
  if (op === 'greaterThan') return count > value;
  if (op === 'lessThan') return count < value;
  return count === value;
};

interface SourceIds {
  /** Catalogue root entryLink ids, by the entry they target: a condition may name the unit by one. */
  unitLinks: Map<string, Set<string>>;
  categories: Set<string>;
}

const sourceIdsCache = new WeakMap<SourceIndex, SourceIds>();

const sourceIdsOf = (index: SourceIndex): SourceIds => {
  const cached = sourceIdsCache.get(index);
  if (cached !== undefined) return cached;
  const out: SourceIds = { unitLinks: new Map(), categories: new Set() };
  index.catalogues.forEach((catalogue) => {
    listOf(catalogue.root, 'categoryEntries', 'categoryEntry').forEach((category) => {
      const id = attr(category, 'id');
      if (id !== undefined) out.categories.add(id);
    });
    listOf(catalogue.root, 'entryLinks', 'entryLink').forEach((link) => {
      const id = attr(link, 'id');
      const targetId = attr(link, 'targetId');
      if (id === undefined || targetId === undefined) return;
      const ids = out.unitLinks.get(targetId) ?? new Set<string>();
      ids.add(id);
      out.unitLinks.set(targetId, ids);
    });
  });
  sourceIdsCache.set(index, out);
  return out;
};

/** True when the datasheet, or anything selectable inside it, carries the category. */
const carriesCategory = (index: SourceIndex, datasheet: XmlNode, categoryId: string): boolean => {
  const seen = new Set<XmlNode>();
  const visit = (node: XmlNode): boolean => {
    if (seen.has(node)) return false;
    seen.add(node);
    if (listOf(node, 'categoryLinks', 'categoryLink').some((c) => attr(c, 'targetId') === categoryId)) return true;
    const links = listOf(node, 'entryLinks', 'entryLink');
    const targets = links.map((link) => resolve(index, attr(link, 'targetId'))).filter((t): t is XmlNode => t !== undefined);
    return links
      .concat(targets, listOf(node, 'selectionEntries', 'selectionEntry'), listOf(node, 'selectionEntryGroups', 'selectionEntryGroup'))
      .some(visit);
  };
  return visit(datasheet);
};

/** One `<condition>`, or undefined when it asks about anything but this unit's model counts. */
const costLeaf = (index: SourceIndex, datasheet: XmlNode, unit: CostUnit, condition: XmlNode): CostCondition | undefined => {
  const op = COST_OPS[attr(condition, 'type') ?? ''];
  const value = toNumber(attr(condition, 'value'));
  const childId = attr(condition, 'childId');
  const scope = attr(condition, 'scope');
  if (op === undefined || value === undefined || childId === undefined || scope === undefined) return undefined;
  if (attr(condition, 'field') !== 'selections' || attr(condition, 'percentValue') === 'true') return undefined;
  // `self` is the datasheet: its modifiers are the only ones read.
  const datasheetId = attr(datasheet, 'id');
  const ids = sourceIdsOf(index);
  const isUnit =
    scope === 'unit' ||
    scope === 'self' ||
    scope === 'root-entry' ||
    scope === datasheetId ||
    (datasheetId !== undefined && ids.unitLinks.get(datasheetId)?.has(scope) === true);
  if (!isUnit) return undefined;
  if (childId === 'model') return { op, value };

  // A [1..1] composition branch being picked means the unit has that branch's models.
  const branchMin = unit.branchUpgradeMins?.get(childId);
  if (branchMin !== undefined && ((op === 'atLeast' && value === 1) || (op === 'greaterThan' && value === 0))) {
    return { op: 'atLeast', value: branchMin };
  }
  // Some of the models: a model entry, or a group of model entries.
  const counted = unit.models.filter((m) => m.ids.indexOf(childId) !== -1 || m.wrapperPath.indexOf(childId) !== -1);
  if (counted.length > 0) {
    return counted.length >= unit.models.length
      ? { op, value }
      : { op, value, groupIds: counted.map((m) => m.groupId) };
  }
  // A category nothing in this datasheet carries (another unit's, joined at the table): always 0.
  if (ids.categories.has(childId) && !carriesCategory(index, datasheet, childId)) {
    return { always: compare(0, op, value) };
  }
  // A wargear pick, an enhancement or anything else is not a unit size.
  return undefined;
};

/** A condition tree with every leaf read, constants folded away; undefined if any leaf can't be read. */
const costCondition = (
  index: SourceIndex,
  datasheet: XmlNode,
  unit: CostUnit,
  tree: CondTree
): CostCondition | undefined => {
  if ('test' in tree) return costLeaf(index, datasheet, unit, tree.test);
  const isAll = 'all' in tree;
  const children = 'all' in tree ? tree.all : tree.any;
  const kept: CostCondition[] = [];
  let decided = false;
  for (let i = 0; i < children.length; i += 1) {
    const child = costCondition(index, datasheet, unit, children[i]);
    if (child === undefined) return undefined;
    if (!('always' in child)) kept.push(child);
    else if (child.always !== isAll) decided = true;
  }
  if (decided) return { always: !isAll };
  if (kept.length === 0) return { always: isAll };
  if (kept.length === 1) return kept[0];
  return isAll ? { all: kept } : { any: kept };
};

/**
 * Reads the datasheet's point cost modifiers: `set`, `increment` and `decrement` whose
 * conditions (its own and those of its modifierGroups, with and/or nesting) count this unit's
 * models. Everything else is counted as unsupported, never guessed: army state (force, roster,
 * catalogue, `instanceOf`), counts of wargear, repeat-driven costs, no condition at all.
 */
export const readCostModifiers = (
  index: SourceIndex,
  datasheet: XmlNode,
  diagnostics: RunDiagnostics,
  unit: CostUnit
): CostModifier[] => {
  const out: CostModifier[] = [];
  const modifiers = rawModifiersOf(datasheet);

  for (let i = 0; i < modifiers.length; i += 1) {
    const { node, type, field, groups } = modifiers[i];
    if (field !== index.ptsTypeId) continue;
    const value = toNumber(attr(node, 'value'));
    const tree = conditionOf(modifiers[i]);
    // Repeat-driven costs are per-N-models pricing. TABLETOP_RULES.md forbids
    // synthesising per-model pricing, so these are reported, not guessed.
    const repeated = [node, ...groups].some((holder) => isNode(holder.repeats));
    const when = tree === undefined || repeated ? undefined : costCondition(index, datasheet, unit, tree);
    if ((type !== 'set' && type !== 'increment' && type !== 'decrement') || value === undefined || when === undefined) {
      diagnostics.unsupportedCostModifiers += 1;
      continue;
    }
    out.push({ kind: type, value, when });
  }
  return out;
};

const holds = (when: CostCondition, total: number, composition: Record<string, number>): boolean => {
  if ('always' in when) return when.always;
  if ('all' in when) return when.all.every((w) => holds(w, total, composition));
  if ('any' in when) return when.any.some((w) => holds(w, total, composition));
  const count =
    when.groupIds === undefined ? total : when.groupIds.reduce((sum, id) => sum + (composition[id] ?? 0), 0);
  return compare(count, when.op, when.value);
};

/** The unit's cost: the modifiers that hold, applied in source order (a later `set` wins). */
export const costAtTotal = (
  base: number,
  modifiers: CostModifier[],
  total: number,
  composition: Record<string, number> = {}
): number =>
  modifiers.reduce((cost, m) => {
    if (!holds(m.when, total, composition)) return cost;
    if (m.kind === 'set') return m.value;
    return m.kind === 'increment' ? cost + m.value : cost - m.value;
  }, base);

const resolvedNodeContainsDefault = (node: ResolvedNode, defaultId: string): boolean => {
  if (node.sourceIds.indexOf(defaultId) !== -1) return true;
  for (let i = 0; i < node.children.length; i += 1) {
    if (resolvedNodeContainsDefault(node.children[i], defaultId)) return true;
  }
  return false;
};

const allocateResolvedNode = (
  node: ResolvedNode,
  target: number,
  counts: Record<string, number>,
  siblingCapUsed?: Map<number, number>
): void => {
  if (node.kind === 'model') {
    if (node.groupId !== undefined) {
      counts[node.groupId] = (counts[node.groupId] ?? 0) + target;
    }
    return;
  }
  const children = node.children;
  if (children.length === 0) return;

  const alloc = children.map((c) => c.min);
  let assigned = alloc.reduce((acc, n) => acc + n, 0);
  let remaining = target - assigned;

  // Handle siblingCap constraints at root: compute how much each child can take without violating siblingCaps.
  const effectiveMaxForChild = (idx: number): number => {
    const child = children[idx];
    let capMax = child.max;
    if (child.siblingCap !== undefined) {
      let sibTotal = 0;
      for (let j = 0; j < children.length; j += 1) {
        if (j === idx) continue;
        const other = children[j];
        const hasSib =
          (other.kind === 'model' &&
            other.groupId !== undefined &&
            child.siblingCap.siblingGroupIds.indexOf(other.groupId) !== -1) ||
          (other.kind === 'group' &&
            other.children.some(
              (c) =>
                c.kind === 'model' &&
                c.groupId !== undefined &&
                child.siblingCap!.siblingGroupIds.indexOf(c.groupId) !== -1
            ));
        if (hasSib) sibTotal += alloc[j];
      }
      capMax = Math.min(capMax, Math.max(alloc[idx], child.siblingCap.cap - sibTotal));
    }
    // Also check if another sibling has a siblingCap referencing this child.
    for (let j = 0; j < children.length; j += 1) {
      if (j === idx) continue;
      const sc = children[j].siblingCap;
      if (sc === undefined) continue;
      const isSib =
        (child.kind === 'model' &&
          child.groupId !== undefined &&
          sc.siblingGroupIds.indexOf(child.groupId) !== -1) ||
        (child.kind === 'group' &&
          child.children.some(
            (c) => c.kind === 'model' && c.groupId !== undefined && sc.siblingGroupIds.indexOf(c.groupId) !== -1
          ));
      if (isSib) {
        capMax = Math.min(capMax, Math.max(alloc[idx], sc.cap - alloc[j]));
      }
    }
    void siblingCapUsed;
    return capMax;
  };

  if (remaining > 0) {
    const order = children
      .map((child, idx) => ({
        idx,
        isDefault: node.defaultChildId !== undefined && resolvedNodeContainsDefault(child, node.defaultChildId),
        headroom: child.max - child.min,
      }))
      .sort((a, b) => {
        if (a.isDefault !== b.isDefault) return a.isDefault ? -1 : 1;
        if (b.headroom !== a.headroom) return b.headroom - a.headroom;
        return a.idx - b.idx;
      });
    for (let i = 0; i < order.length && remaining > 0; i += 1) {
      const idx = order[i].idx;
      const maxAllowed = effectiveMaxForChild(idx);
      const headroom = Math.max(0, maxAllowed - alloc[idx]);
      const take = Math.min(headroom, remaining);
      alloc[idx] += take;
      remaining -= take;
    }
  }

  for (let i = 0; i < children.length; i += 1) {
    allocateResolvedNode(children[i], alloc[i], counts);
  }
};

/**
 * Spreads `total` models across groups. When `tree` is provided, allocates hierarchically
 * respecting every wrapper group's `[min, max]` and `[1..1]` branch bounds, prioritizing
 * recorded default entries and then largest headroom. Without `tree`, falls back to flat
 * greedy allocation.
 */
export const compositionFor = (
  groups: ReadonlyArray<ModelGroup>,
  total: number,
  tree?: SquadTree
): Record<string, number> => {
  const counts: Record<string, number> = {};
  if (tree !== undefined) {
    for (let i = 0; i < groups.length; i += 1) counts[groups[i].id] = 0;
    const scenarios = enumerateScenarios(tree);
    if (scenarios.length > 0) {
      const fitting = scenarios.filter((s) => total >= s.min && total <= s.max);
      let chosen: TreeScenario;
      if (fitting.length > 0) {
        chosen =
          fitting.find((s) => s.isDefault) ??
          fitting.slice().sort((a, b) => a.branchGroupCount - b.branchGroupCount)[0];
      } else {
        chosen = scenarios
          .slice()
          .sort((a, b) => {
            const da = total < a.min ? a.min - total : total - a.max;
            const db = total < b.min ? b.min - total : total - b.max;
            return da - db;
          })[0];
      }
      allocateResolvedNode(chosen.root, total, counts);
      return counts;
    }
  }

  let assigned = 0;
  for (let i = 0; i < groups.length; i += 1) {
    counts[groups[i].id] = groups[i].minQuantity;
    assigned += groups[i].minQuantity;
  }
  let remaining = total - assigned;
  if (remaining <= 0) return counts;

  const order = groups
    .slice()
    .sort((a, b) => b.maxQuantity - b.minQuantity - (a.maxQuantity - a.minQuantity));
  for (let i = 0; i < order.length && remaining > 0; i += 1) {
    const headroom = order[i].maxQuantity - order[i].minQuantity;
    const take = Math.min(headroom, remaining);
    counts[order[i].id] += take;
    remaining -= take;
  }
  return counts;
};

export interface SquadBoundInput {
  id: string;
  minQuantity: number;
  maxQuantity: number;
  wrapperId: string;
  wrapperBounds: Bounds;
  wrapperPath?: ReadonlyArray<string>;
  wrapperBoundsPath?: ReadonlyArray<Bounds>;
}

const buildTreeFromBoundInputs = (groups: ReadonlyArray<SquadBoundInput>): SquadTree => {
  interface MutGroup {
    id: string;
    bounds: Bounds;
    children: (MutGroup | Extract<SquadNode, { kind: 'model' }>)[];
    childGroups: Map<string, MutGroup>;
  }
  const root: MutGroup = { id: '', bounds: {}, children: [], childGroups: new Map() };

  for (let i = 0; i < groups.length; i += 1) {
    const g = groups[i];
    const path = g.wrapperPath !== undefined ? g.wrapperPath : g.wrapperId === '' ? [] : [g.wrapperId];
    const boundsPath =
      g.wrapperBoundsPath !== undefined
        ? g.wrapperBoundsPath
        : g.wrapperId === ''
          ? []
          : [g.wrapperBounds];
    let cur = root;
    for (let p = 0; p < path.length; p += 1) {
      const gid = path[p];
      if (gid === '') continue;
      let next = cur.childGroups.get(gid);
      if (next === undefined) {
        next = {
          id: gid,
          bounds: normalizeBounds(boundsPath[p] ?? {}),
          children: [],
          childGroups: new Map(),
        };
        cur.childGroups.set(gid, next);
        cur.children.push(next);
      }
      cur = next;
    }
    cur.children.push({
      kind: 'model',
      groupId: g.id,
      min: g.minQuantity,
      max: g.maxQuantity,
      sourceIds: [g.id],
    });
  }

  const freeze = (
    items: ReadonlyArray<MutGroup | Extract<SquadNode, { kind: 'model' }>>
  ): SquadNode[] =>
    items.map((item) => {
      if ('kind' in item) return item;
      return {
        kind: 'group',
        id: item.id,
        bounds: item.bounds,
        sourceIds: [item.id],
        branchModifiers: [],
        children: freeze(item.children),
      };
    });

  return { children: freeze(root.children) };
};

export const computeSquadBounds = (
  groups: ReadonlyArray<SquadBoundInput>,
  tree?: SquadTree
): { totalMin: number; totalMax: number } => {
  const effectiveTree = tree !== undefined ? tree : buildTreeFromBoundInputs(groups);
  const scenarios = enumerateScenarios(effectiveTree);
  if (scenarios.length === 0) return { totalMin: 1, totalMax: 1 };
  let totalMin = Infinity;
  let totalMax = 0;
  for (let i = 0; i < scenarios.length; i += 1) {
    totalMin = Math.min(totalMin, scenarios[i].min);
    totalMax = Math.max(totalMax, scenarios[i].max);
  }
  totalMin = Math.max(1, totalMin === Infinity ? 1 : totalMin);
  totalMax = Math.max(totalMin, totalMax);
  return { totalMin, totalMax };
};

export interface PointTierInput {
  /** The unit's model groups, in data order. */
  groups: ReadonlyArray<ModelGroup>;
  boundInputs: ReadonlyArray<SquadBoundInput>;
  tree: SquadTree;
  basePoints: number;
  costModifiers: CostModifier[];
  /** Each model group's own `pts` cost, for a unit the source prices per model. */
  groupCosts: Record<string, number>;
  /** Totals to price besides the bounds and the cost thresholds (the `[1..1]` branches). */
  extraTotals: ReadonlyArray<number>;
  /** The most group counts one search tries; `SEARCH_BUDGET` when left out. */
  searchBudget?: number;
}

export interface PointTiers {
  pointTiers: UnitPointTier[];
  usePerModelCost: boolean;
  /** Modifiers read but left out because the tiers cannot express them. */
  unsupported: number;
  /** What a bound on the search (`MAX_PRICED_COMPOSITIONS`, the search budget) left out, for the run report. */
  leftOut: string[];
}

/** The most group-count combinations priced one by one. */
export const MAX_PRICED_COMPOSITIONS = 100;

/** The totals on either side of every point where one of the condition's totals tests changes. */
const boundaryTotals = (when: CostCondition): number[] => {
  if ('always' in when) return [];
  if ('all' in when) return when.all.flatMap(boundaryTotals);
  if ('any' in when) return when.any.flatMap(boundaryTotals);
  if (when.groupIds !== undefined) return [];
  if (when.op === 'atLeast' || when.op === 'lessThan') return [when.value - 1, when.value];
  if (when.op === 'greaterThan' || when.op === 'atMost') return [when.value, when.value + 1];
  return [when.value - 1, when.value, when.value + 1];
};

const countsSomeModels = (when: CostCondition): boolean => {
  if ('always' in when) return false;
  if ('all' in when) return when.all.some(countsSomeModels);
  if ('any' in when) return when.any.some(countsSomeModels);
  return when.groupIds !== undefined;
};

/**
 * A lone "at least N of these models" test, where "these" leaves some model out (the Outriders
 * without their ATV). It is read as the unit's size: the tiers price a size, and taking the
 * count literally would give the extra model away, since a model's own cost is not charged.
 */
const isSizeStep = (when: CostCondition): when is { op: CostOp; value: number; groupIds?: string[] } =>
  'op' in when && (when.op === 'atLeast' || when.op === 'greaterThan');

/** The most group counts tried in one search: a bound on the work, far above what a unit needs. */
const SEARCH_BUDGET = 200000;

interface CountRange {
  min: number;
  max: number;
}

/** The counts a group may take in any composition: its bounds, widened by its limit modifiers. */
const potentialRange = (group: ModelGroup): CountRange => {
  const modifiers = group.limitModifiers ?? [];
  const lowers = modifiers.some((m) => m.field === 'min' && (m.op === 'set' ? m.value < group.minQuantity : m.value < 0));
  const max = modifiers.reduce((best, m) => {
    if (m.field !== 'max') return best;
    if (m.op === 'set') return Math.max(best, m.value);
    return m.value > 0 ? best + m.value : best;
  }, group.maxQuantity);
  return { min: lowers ? 0 : group.minQuantity, max };
};

/** The tree with each model leaf widened as far as its group's limit modifiers reach. */
const widenTree = (tree: SquadTree, groups: ReadonlyArray<ModelGroup>): SquadTree => {
  const deltas = new Map(
    groups.map((g) => {
      const range = potentialRange(g);
      return [g.id, { min: g.minQuantity - range.min, max: range.max - g.maxQuantity }];
    })
  );
  const widen = (nodes: ReadonlyArray<SquadNode>): SquadNode[] =>
    nodes.map((n) => {
      if (n.kind === 'model') {
        const delta = deltas.get(n.groupId) ?? { min: 0, max: 0 };
        return { ...n, min: Math.max(0, n.min - delta.min), max: n.max + delta.max };
      }
      if (n.kind === 'group') return { ...n, children: widen(n.children) };
      return { ...n, branches: n.branches.map((b) => ({ ...b, children: widen(b.children) })) };
    });
  return { children: widen(tree.children) };
};

const isWithinLimits = (groups: ReadonlyArray<ModelGroup>, composition: Record<string, number>): boolean =>
  groups.every((group) => {
    const { min, max } = modelBoundsAt(group, composition);
    const count = composition[group.id] ?? 0;
    return count >= min && count <= max;
  });

const sizeOf = (composition: Record<string, number>): number =>
  Object.values(composition).reduce((sum, n) => sum + n, 0);

interface Search {
  groups: ReadonlyArray<ModelGroup>;
  boundInputs: ReadonlyArray<SquadBoundInput>;
  /** The tree widened for the limit modifiers (`widenTree`). */
  tree: SquadTree;
  /** Only compositions of this many models. */
  total?: number;
  /** Counts to try first. */
  seed?: Record<string, number>;
  /** Stop once this many are found. */
  limit: number;
  /** The most group counts to try. */
  budget: number;
}

/** Every wrapper group of the unit: its bounds and the model groups (by position) inside it. */
const wrapperGroups = (
  boundInputs: ReadonlyArray<SquadBoundInput>
): Map<string, { bounds: Bounds; members: number[] }> => {
  const wrappers = new Map<string, { bounds: Bounds; members: number[] }>();
  boundInputs.forEach((input, i) => {
    (input.wrapperPath ?? []).forEach((wrapperId, depth) => {
      const wrapper = wrappers.get(wrapperId) ?? {
        bounds: normalizeBounds(input.wrapperBoundsPath?.[depth] ?? {}),
        members: [],
      };
      wrapper.members.push(i);
      wrappers.set(wrapperId, wrapper);
    });
  });
  return wrappers;
};

export interface SharedMaxLimits {
  limits: { groupId: string; modifier: LimitModifier }[];
  /** Wrapper groups whose max these limits don't wholly carry. */
  uncarried: { wrapperId: string; max: number }[];
}

/**
 * The app holds a max per model group only, so a wrapper group's max over several of them stays
 * true just because the unit's size can't pass it. Where `largest`, the largest legal size, is
 * above the tree's own maximum (a limit modifier raised it), each such wrapper that can now be
 * exceeded gets its max as a modifier: on a member that may hold that many alone, less one for
 * each model of the other members. A click on another member then puts that one over its limit.
 */
export const sharedMaxLimits = (
  groups: ReadonlyArray<ModelGroup>,
  boundInputs: ReadonlyArray<SquadBoundInput>,
  tree: SquadTree,
  largest: number
): SharedMaxLimits => {
  const out: SharedMaxLimits = { limits: [], uncarried: [] };
  if (largest <= computeSquadBounds(boundInputs, tree).totalMax) return out;
  const byId = new Map(groups.map((g) => [g.id, g]));
  const rangeOf = (id: string): CountRange => {
    const group = byId.get(id);
    return group === undefined ? { min: 0, max: 0 } : potentialRange(group);
  };
  const carried = new Map<string, string>();
  wrapperGroups(boundInputs).forEach(({ bounds, members }, wrapperId) => {
    const max = bounds.max;
    if (max === undefined || members.length < 2) return;
    const ids = members.map((i) => boundInputs[i].id);
    const outsideMin = boundInputs
      .filter((b) => ids.indexOf(b.id) === -1)
      .reduce((sum, b) => sum + rangeOf(b.id).min, 0);
    const reach = ids.reduce((sum, id) => sum + rangeOf(id).max, 0);
    if (Math.min(reach, largest - outsideMin) <= max) return;
    const key = `${max}:${ids.join()}`;
    const carriers = ids.filter((id) => byId.get(id)?.maxQuantity === max);
    let whole = carriers.length > 0;
    carriers.forEach((groupId) => {
      const others = ids.filter((id) => id !== groupId);
      const modifier: LimitModifier = {
        field: 'max',
        op: 'add',
        value: -1,
        perCount: { kind: 'models', modelGroupIds: others },
      };
      // Two wrappers' limits on one group would subtract twice.
      if (carried.has(groupId)) {
        whole = whole && carried.get(groupId) === key;
        return;
      }
      carried.set(groupId, key);
      // BSData writes this limit itself for some units.
      const held = byId.get(groupId)?.limitModifiers ?? [];
      if (held.some((m) => JSON.stringify(m) === JSON.stringify(modifier))) return;
      out.limits.push({ groupId, modifier });
    });
    // With no carrier in the unit, the others must not be able to pass the max by themselves.
    const rest = ids.filter((id) => carriers.indexOf(id) === -1);
    if (!whole || rest.reduce((sum, id) => sum + rangeOf(id).max, 0) > max) out.uncarried.push({ wrapperId, max });
  });
  return out;
};

/**
 * Adds branch-scoped shared max caps on `modelGroups` for nested groups inside `[1..1]`
 * composition branches (e.g. Cadian Shock Troops' Special Weapon sub-pool capped at 2 in the
 * 10-model branch and 4 in the 20-model branch).
 */
export const attachBranchGroupCaps = (
  tree: SquadTree,
  modelGroups: Record<string, ModelGroup>
): void => {
  const collectMemberIds = (nodes: ReadonlyArray<SquadNode>, out: string[]): void => {
    for (let i = 0; i < nodes.length; i += 1) {
      const n = nodes[i];
      if (n.kind === 'model') {
        if (out.indexOf(n.groupId) === -1) out.push(n.groupId);
      } else if (n.kind === 'group') {
        collectMemberIds(n.children, out);
      }
    }
  };
  const collectCappedGroups = (
    nodes: ReadonlyArray<SquadNode>,
    out: { groupNode: Extract<SquadNode, { kind: 'group' }>; memberIds: string[] }[]
  ): void => {
    for (let i = 0; i < nodes.length; i += 1) {
      const n = nodes[i];
      if (n.kind === 'group') {
        if (n.bounds.max !== undefined) {
          const memberIds: string[] = [];
          collectMemberIds(n.children, memberIds);
          if (memberIds.length >= 2) out.push({ groupNode: n, memberIds });
        }
        collectCappedGroups(n.children, out);
      }
    }
  };
  const addMod = (group: ModelGroup, mod: LimitModifier): void => {
    const existing = group.limitModifiers ?? [];
    const serialized = JSON.stringify(mod);
    if (existing.some((m) => JSON.stringify(m) === serialized)) return;
    group.limitModifiers = existing.concat([mod]);
  };
  const choices = collectChoicesInTree(tree.children);
  for (let c = 0; c < choices.length; c += 1) {
    const branches = choices[c].branches.slice().sort((a, b) => a.min - b.min);
    if (branches.length < 2) continue;
    let disjoint = true;
    for (let k = 1; k < branches.length; k += 1) {
      if (branches[k].min <= branches[k - 1].max) {
        disjoint = false;
        break;
      }
    }
    if (!disjoint) continue;
    for (let k = 0; k < branches.length; k += 1) {
      const br = branches[k];
      const whenBranch: LimitWhen =
        k === 0
          ? { count: { kind: 'models' }, op: 'lessThan', value: branches[1].min }
          : k === branches.length - 1
            ? { count: { kind: 'models' }, op: 'atLeast', value: br.min }
            : {
                all: [
                  { count: { kind: 'models' }, op: 'atLeast', value: br.min },
                  { count: { kind: 'models' }, op: 'lessThan', value: branches[k + 1].min },
                ],
              };
      const capped: { groupNode: Extract<SquadNode, { kind: 'group' }>; memberIds: string[] }[] = [];
      collectCappedGroups(br.children, capped);
      for (let g = 0; g < capped.length; g += 1) {
        const cap = capped[g].groupNode.bounds.max;
        const memberIds = capped[g].memberIds;
        if (cap === undefined || cap >= br.min) continue;
        const maxById = new Map<string, number>();
        let sumMax = 0;
        let allWithinCap = true;
        for (let m = 0; m < memberIds.length; m += 1) {
          const mg = modelGroups[memberIds[m]];
          if (mg === undefined) {
            allWithinCap = false;
            break;
          }
          const mMax = modelBoundsAt(mg, { __branchSize: br.min }).max;
          if (mMax > cap) {
            allWithinCap = false;
            break;
          }
          maxById.set(memberIds[m], mMax);
          sumMax += mMax;
        }
        if (!allWithinCap || sumMax <= cap) continue;
        for (let m = 0; m < memberIds.length; m += 1) {
          const id = memberIds[m];
          const mg = modelGroups[id];
          const mMax = maxById.get(id) ?? 0;
          const others = memberIds.filter((other) => other !== id);
          addMod(mg, {
            field: 'max',
            op: 'set',
            value: 0,
            when: {
              all: [whenBranch, { count: { kind: 'models', modelGroupIds: others }, op: 'atLeast', value: cap }],
            },
          });
          const upper = Math.min(mMax - 1, cap - 1);
          for (let rem = 1; rem <= upper; rem += 1) {
            addMod(mg, {
              field: 'max',
              op: 'set',
              value: rem,
              when: {
                all: [whenBranch, { count: { kind: 'models', modelGroupIds: others }, op: 'equalTo', value: cap - rem }],
              },
            });
          }
        }
      }
    }
  }
};

/**
 * Legal compositions: every wrapper group's sum within its bounds, a total the tree allows, and
 * every group within its effective limits in that composition (no picks). Depth first over the
 * groups in data order, cut where a wrapper or the total can no longer be met. `stopped` says
 * what ended the search early: `limit` or the search budget.
 */
const searchCompositions = (search: Search): { found: Record<string, number>[]; stopped?: 'limit' | 'budget' } => {
  const { groups, boundInputs, tree, total, seed, limit, budget } = search;
  const ranges = boundInputs.map((input) => {
    const group = groups.find((g) => g.id === input.id);
    return group === undefined ? { min: input.minQuantity, max: input.maxQuantity } : potentialRange(group);
  });
  const rest = (pick: (range: CountRange) => number): number[] =>
    ranges.map((_, i) => ranges.slice(i + 1).reduce((sum, range) => sum + pick(range), 0));
  const restMin = rest((r) => r.min);
  const restMax = rest((r) => r.max);

  const wrappers = wrapperGroups(boundInputs);
  const wrappersOf = boundInputs.map((_, i) =>
    Array.from(wrappers.values()).filter((w) => w.members.indexOf(i) !== -1)
  );

  const found: Record<string, number>[] = [];
  const validTotals = new Map<number, boolean>();
  const counts: number[] = [];
  let nodes = 0;
  let stopped: 'limit' | 'budget' | undefined;
  const visit = (i: number, sum: number): void => {
    if (stopped !== undefined) return;
    nodes += 1;
    if (found.length >= limit) stopped = 'limit';
    else if (nodes > budget) stopped = 'budget';
    if (stopped !== undefined) return;
    if (i === boundInputs.length) {
      let valid = validTotals.get(sum);
      if (valid === undefined) {
        valid = sum > 0 && isValidSquadTotal(sum, tree);
        validTotals.set(sum, valid);
      }
      const composition: Record<string, number> = {};
      boundInputs.forEach((input, k) => (composition[input.id] = counts[k]));
      if (valid && isWithinLimits(groups, composition)) found.push(composition);
      return;
    }
    let lo = ranges[i].min;
    let hi = ranges[i].max;
    if (total !== undefined) {
      lo = Math.max(lo, total - sum - restMax[i]);
      hi = Math.min(hi, total - sum - restMin[i]);
    }
    wrappersOf[i].forEach((wrapper) => {
      let done = 0;
      let still = 0;
      wrapper.members.forEach((k) => {
        if (k < i) done += counts[k];
        else if (k > i) still += ranges[k].max;
      });
      lo = Math.max(lo, (wrapper.bounds.min ?? 0) - done - still);
      hi = Math.min(hi, (wrapper.bounds.max ?? Infinity) - done);
    });
    const values: number[] = [];
    for (let v = lo; v <= hi; v += 1) values.push(v);
    const first = seed === undefined ? undefined : seed[boundInputs[i].id] ?? 0;
    if (first !== undefined) values.sort((a, b) => Math.abs(a - first) - Math.abs(b - first) || a - b);
    for (let v = 0; v < values.length; v += 1) {
      counts[i] = values[v];
      visit(i + 1, sum + values[v]);
    }
  };
  visit(0, 0);
  return { found, stopped };
};

/**
 * Every legal composition (`searchCompositions`). None when there are more than
 * `MAX_PRICED_COMPOSITIONS` of them or the search budget ran out; `gaveUp` says which.
 */
const legalCompositions = (
  groups: ReadonlyArray<ModelGroup>,
  boundInputs: ReadonlyArray<SquadBoundInput>,
  tree: SquadTree,
  budget: number
): { compositions?: Record<string, number>[]; gaveUp?: string } => {
  const limit = MAX_PRICED_COMPOSITIONS + 1;
  const { found, stopped } = searchCompositions({ groups, boundInputs, tree, limit, budget });
  if (stopped === 'budget') return { gaveUp: 'search budget hit' };
  if (found.length > MAX_PRICED_COMPOSITIONS) {
    return { gaveUp: 'more than ' + String(MAX_PRICED_COMPOSITIONS) + ' legal mixes' };
  }
  return { compositions: found };
};

/** A price that is the same for every composition of one size, or undefined when it isn't. */
const pricesBySize = (
  compositions: ReadonlyArray<Record<string, number>>,
  pointsFor: (composition: Record<string, number>) => number
): Map<number, number> | undefined => {
  const prices = new Map<number, number>();
  for (let i = 0; i < compositions.length; i += 1) {
    const size = sizeOf(compositions[i]);
    const points = pointsFor(compositions[i]);
    if (prices.has(size) && prices.get(size) !== points) return undefined;
    prices.set(size, points);
  }
  return prices;
};

/**
 * A unit's point tiers. Every tier's composition is legal under the squad tree and the groups'
 * effective limits. A price that depends only on the unit's size gets one tier for each run of
 * sizes with one cost, at the run's largest size, and one at the smallest legal size. A price
 * that depends on which models are in it gets one tier per legal composition (the app matches a
 * composition exactly before it looks at the size). A model with a `pts` of its own beside a
 * datasheet price is added to that price, and the datasheet's steps count the models they name.
 */
export const buildPointTiers = (input: PointTierInput): PointTiers => {
  const { groups, boundInputs, tree, basePoints, groupCosts, extraTotals, searchBudget = SEARCH_BUDGET } = input;
  const squad = computeSquadBounds(boundInputs, tree);

  // Some datasheets (mostly 1-3 identical walkers/bikes) price per model in the
  // source: unit cost 0, each model entry carries its own `pts`. That is the
  // source's own pricing, not a per-model formula we invented, so it is evaluated
  // per composition — and every such unit is listed in the diagnostics.
  const hasPerModelCost = boundInputs.some((b) => (groupCosts[b.id] ?? 0) > 0);
  const usePerModelCost = basePoints === 0 && hasPerModelCost;
  // Models with their own cost on top of the datasheet's.
  const extraIds = basePoints > 0 ? boundInputs.map((b) => b.id).filter((id) => (groupCosts[id] ?? 0) > 0) : [];

  // Only a group with a limit modifier can make the tree's own sizes and compositions illegal.
  const limited = groups.some((g) => (g.limitModifiers ?? []).length > 0);
  const legalTree = limited ? widenTree(tree, groups) : tree;

  const priceOf = (modifiers: CostModifier[], costed: ReadonlyArray<string>) => (composition: Record<string, number>): number =>
    costed.reduce(
      (sum, id) => sum + (composition[id] ?? 0) * (groupCosts[id] ?? 0),
      costAtTotal(basePoints, modifiers, sizeOf(composition), composition)
    );

  // Sizes no composition was looked for to the end.
  const unsearched = new Set<number>();

  /** The size's composition: the tree's own where it is legal, else the legal one nearest to it. */
  const pick = (total: number): Record<string, number> | undefined => {
    const usual = compositionFor(groups, total, tree);
    if (!limited) return usual;
    if (sizeOf(usual) === total && isWithinLimits(groups, usual)) return usual;
    if (!isValidSquadTotal(total, legalTree)) return undefined;
    const seed = compositionFor(groups, total, legalTree);
    const search = { groups, boundInputs, tree: legalTree, total, seed, limit: 1, budget: searchBudget };
    const { found, stopped } = searchCompositions(search);
    if (found.length === 0 && stopped === 'budget') unsearched.add(total);
    return found[0];
  };

  // Which models matter, or is every test about the unit's size?
  let costModifiers = input.costModifiers;
  let unsupported = 0;
  let compositions: Record<string, number>[] | undefined;
  let tableBySize: Map<number, number> | undefined;
  const leftOut: string[] = [];
  let gaveUp: string | undefined;
  const allLegal = (): Record<string, number>[] | undefined => {
    const legal = legalCompositions(groups, boundInputs, legalTree, searchBudget);
    gaveUp = legal.gaveUp;
    return legal.compositions;
  };
  if (extraIds.length > 0) {
    const legal = allLegal();
    if (legal !== undefined) {
      tableBySize = pricesBySize(legal, priceOf(input.costModifiers, extraIds));
      if (tableBySize === undefined) compositions = legal;
    } else {
      const names = extraIds.map((id) => groups.find((g) => g.id === id)?.name ?? id);
      leftOut.push('the price of an extra model (' + names.join(', ') + '): ' + String(gaveUp));
    }
  }
  if (
    compositions === undefined &&
    tableBySize === undefined &&
    costModifiers.some((m) => countsSomeModels(m.when) && !isSizeStep(m.when))
  ) {
    compositions = allLegal();
  }
  const perExtra = compositions !== undefined && extraIds.length > 0;
  if (compositions === undefined) {
    const bySize: CostModifier[] = [];
    costModifiers.forEach((m) => {
      if (!countsSomeModels(m.when)) bySize.push(m);
      else if (isSizeStep(m.when)) bySize.push({ ...m, when: { op: m.when.op, value: m.when.value } });
      else unsupported += 1;
    });
    if (gaveUp !== undefined) {
      const counting = costModifiers.filter((mod) => countsSomeModels(mod.when));
      const dropped = counting.filter((mod) => !isSizeStep(mod.when)).length;
      // Without an extra model's price a step is read by size in any case.
      const bySizeOnly = extraIds.length > 0 ? counting.length - dropped : 0;
      if (dropped > 0) leftOut.push(String(dropped) + ' price step(s) that count models: ' + gaveUp);
      if (bySizeOnly > 0) {
        leftOut.push(String(bySizeOnly) + " price step(s) read by the unit's size, not by their models: " + gaveUp);
      }
    }
    costModifiers = bySize;
  }
  const allLeftOut = (): string[] =>
    unsearched.size === 0
      ? leftOut
      : leftOut.concat(
          'the composition of size(s) ' + Array.from(unsearched).sort((a, b) => a - b).join(', ') + ': search budget hit'
        );

  const pointsFor = priceOf(
    costModifiers,
    usePerModelCost ? boundInputs.map((b) => b.id) : perExtra ? extraIds : []
  );
  const tier = (composition: Record<string, number>): UnitPointTier => ({
    composition,
    points: tableBySize?.get(sizeOf(composition)) ?? pointsFor(composition),
  });
  const size = (t: UnitPointTier): number => sizeOf(t.composition);

  if (compositions !== undefined) {
    // With an extra model's cost the app's starting unit is the first of the smallest tiers, so
    // the tree's own composition of a size comes first among those of one price.
    const isUsual = (t: UnitPointTier): number => {
      if (!perExtra) return 0;
      const usual = pick(size(t)) ?? {};
      return groups.every((g) => (usual[g.id] ?? 0) === (t.composition[g.id] ?? 0)) ? 0 : 1;
    };
    const pointTiers = compositions
      .map(tier)
      .sort((a, b) => a.points - b.points || size(a) - size(b) || isUsual(a) - isUsual(b));
    return { pointTiers, usePerModelCost, unsupported, leftOut: allLeftOut() };
  }

  // The smallest and the largest size that has a legal composition.
  let { totalMin, totalMax } = squad;
  if (limited) {
    const reach = computeSquadBounds(boundInputs, legalTree);
    const highest = groups.reduce((sum, g) => sum + potentialRange(g).max, 0);
    let low = 1;
    while (low < highest && pick(low) === undefined) low += 1;
    let high = Math.max(reach.totalMax, totalMax);
    while (high > low && pick(high) === undefined) high -= 1;
    totalMin = low;
    totalMax = high;
  }

  // Candidate totals: the declared bounds plus the totals around each cost boundary,
  // plus any [1..1] branch totals. Nothing between boundaries is interpolated — except
  // for per-model-costed units, where every legal size has its own cost.
  const candidates: number[] = [totalMin, totalMax, ...extraTotals];
  costModifiers.forEach((m) => candidates.push(...boundaryTotals(m.when)));
  // A step on some of the models has no boundary of its own, so every priced size is looked at.
  candidates.push(...Array.from(tableBySize?.keys() ?? []));
  if (usePerModelCost) {
    for (let t = totalMin; t <= Math.min(totalMax, 60); t += 1) candidates.push(t);
  }
  const totals = Array.from(
    new Set(candidates.filter((t) => t >= totalMin && t <= totalMax && isValidSquadTotal(t, legalTree)))
  ).sort((a, b) => a - b);

  // Collapse each run of one cost to a tier at its largest legal model count — that is the
  // real 10th-edition tier breakpoint. A cost that comes back after another one starts a new
  // run: the app prices a size by the smallest tier at or above it, so one tier for both runs
  // would charge the first run the price in between and could raise the unit's minimum size.
  const runs: UnitPointTier[] = [];
  let smallest: UnitPointTier | undefined;
  for (let i = 0; i < totals.length; i += 1) {
    const composition = pick(totals[i]);
    if (composition === undefined) continue;
    const priced = tier(composition);
    smallest = smallest ?? priced;
    if (runs.length > 0 && runs[runs.length - 1].points === priced.points) runs[runs.length - 1] = priced;
    else runs.push(priced);
  }
  // The app reads the smallest tier as the unit's minimum, so the first run's smallest size is
  // emitted too, at its price. A unit that costs nothing is only put into play, never bought.
  if (smallest !== undefined && smallest.points > 0 && size(smallest) < size(runs[0])) runs.unshift(smallest);
  const pointTiers = runs.sort((a, b) => a.points - b.points);
  return { pointTiers, usePerModelCost, unsupported, leftOut: allLeftOut() };
};
