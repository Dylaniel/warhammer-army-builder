/**
 * Model entries, squad bounds, and point-tier helpers extracted from `scripts/parse-bsdata.ts`.
 * No side effects, so tests can import it.
 */

import type { ModelGroup, UnitStats } from '../../src/types/army';
import {
  META_SUBTREES,
  attr,
  isNode,
  listOf,
  profilesOf,
  resolve,
  selectionBounds,
  slug,
  textOf,
  toNumber,
} from './common';
import type { Bounds, RunDiagnostics, SourceIndex, XmlNode } from './common';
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
}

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

/**
 * Resolves a model group's `[min, max]` bounds from its own bounds and enclosing
 * wrapper `max` constraints (`inheritedMaxFromWrappers`).
 */
export const modelGroupBounds = (
  entry: RawModelEntry,
  groupCount: number
): { min: number; max: number } => {
  const min = entry.bounds.min === undefined ? (groupCount === 1 ? 1 : 0) : entry.bounds.min;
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

/**
 * A model group is a nested `selectionEntry type="model"` that carries its own
 * `Unit` profile plus its own min/max selection constraints. Single-model
 * datasheets (characters) are themselves `type="model"` and yield one group.
 */
export const collectModelEntries = (
  index: SourceIndex,
  datasheet: XmlNode,
  diagnostics: RunDiagnostics
): RawModelEntry[] => {
  const items: WalkItem[] = [];
  const seen = new Set<string>();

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

  const descend = (
    node: XmlNode,
    depth: number,
    wrapperId: string,
    wrapperBounds: Bounds,
    inherited: StatSource | undefined,
    wrapperPath: string[],
    wrapperBoundsPath: Bounds[]
  ): void => {
    if (depth > 4) return;
    const name = attr(node, 'name');
    if (name !== undefined && META_SUBTREES.indexOf(name) !== -1) return;

    const children = listOf(node, 'selectionEntries', 'selectionEntry');
    const groups = listOf(node, 'selectionEntryGroups', 'selectionEntryGroup');
    const links = listOf(node, 'entryLinks', 'entryLink');

    for (let i = 0; i < children.length; i += 1) {
      consider(children[i], depth + 1, wrapperId, wrapperBounds, inherited, wrapperPath, wrapperBoundsPath);
    }
    for (let i = 0; i < links.length; i += 1) {
      const linkName = attr(links[i], 'name');
      if (linkName !== undefined && META_SUBTREES.indexOf(linkName) !== -1) continue;
      const target = resolve(index, attr(links[i], 'targetId'));
      if (target === undefined) {
        diagnostics.unresolvedEntryLinks += 1;
        continue;
      }
      if (attr(target, 'type') !== 'model') continue;
      // Constraints declared on the link override the shared entry's own.
      const merged: XmlNode = { ...target };
      if (isNode(links[i].constraints)) merged.constraints = links[i].constraints;
      consider(merged, depth + 1, wrapperId, wrapperBounds, inherited, wrapperPath, wrapperBoundsPath, links[i]);
    }
    for (let i = 0; i < groups.length; i += 1) {
      const groupName = attr(groups[i], 'name');
      if (groupName !== undefined && META_SUBTREES.indexOf(groupName) !== -1) continue;
      // Several datasheets hang the shared statline on the wrapping group rather
      // than on each model entry (e.g. Space Wolves Wulfen); inherit it downward.
      const groupStats = ownStats(groups[i]);
      const groupBounds = selectionBounds(groups[i]);
      descend(
        groups[i],
        depth + 1,
        attr(groups[i], 'id') || '',
        groupBounds,
        groupStats === undefined ? inherited : groupStats,
        wrapperPath.concat(attr(groups[i], 'id') || ''),
        wrapperBoundsPath.concat([groupBounds])
      );
    }
  };

  const consider = (
    node: XmlNode,
    depth: number,
    wrapperId: string,
    wrapperBounds: Bounds,
    inherited: StatSource | undefined,
    wrapperPath: string[],
    wrapperBoundsPath: Bounds[],
    linkNode?: XmlNode
  ): void => {
    if (attr(node, 'type') !== 'model') {
      descend(node, depth, wrapperId, wrapperBounds, inherited, wrapperPath, wrapperBoundsPath);
      return;
    }
    const id = attr(node, 'id');
    if (id !== undefined) {
      if (seen.has(id)) return;
      seen.add(id);
    }
    const declared = ownStats(node);
    const source = declared === undefined ? inherited : declared;
    const bounds = modelEntryBounds(node, datasheetId, wrapperPath);
    const ownCost = ptsCostOf(node);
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
      items.push({ resolved: false, candidate });
      return;
    }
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
    items.push({ resolved: true, entry });
  };

  if (datasheetType === 'model' && ownProfile !== undefined) {
    const stats = statsFromProfile(ownProfile);
    if (stats !== undefined) {
      items.push({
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
    }
  }
  const ownStatsOfDatasheet = ownProfile === undefined ? undefined : statsFromProfile(ownProfile);
  descend(
    datasheet,
    0,
    '',
    {},
    ownProfile === undefined || ownStatsOfDatasheet === undefined
      ? undefined
      : { stats: ownStatsOfDatasheet, profile: ownProfile },
    [],
    []
  );

  // Collect distinct Unit StatSources on the datasheet for resolving missing profiles.
  const distinctSources: StatSource[] = [];
  const seenSigs = new Set<string>();
  const addSource = (s: StatSource): void => {
    const sig = statSourceSignature(s);
    if (!seenSigs.has(sig)) {
      seenSigs.add(sig);
      distinctSources.push(s);
    }
  };
  if (ownProfile !== undefined && ownStatsOfDatasheet !== undefined) {
    addSource({ stats: ownStatsOfDatasheet, profile: ownProfile });
  }
  for (let i = 0; i < items.length; i += 1) {
    const item = items[i];
    if (item.resolved) addSource({ stats: item.entry.stats, profile: item.entry.profile });
  }

  const entries: RawModelEntry[] = [];
  for (let i = 0; i < items.length; i += 1) {
    const item = items[i];
    if (item.resolved) {
      entries.push(item.entry);
    } else {
      const c = item.candidate;
      const entryName = attr(c.node, 'name') ?? '';
      const matched = matchFallbackSource(entryName, distinctSources);
      if (matched === undefined) continue;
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
      entries.push(entry);
    }
  }

  // A unit-typed datasheet with no nested model entries but its own Unit profile
  // (e.g. most vehicles) is a single implicit model group.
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
    }
  }
  return entries;
};

/* ------------------------------------------------------------------ */
/* Point tiers & squad bounds                                          */
/* ------------------------------------------------------------------ */

export interface CostModifier {
  kind: 'set' | 'increment' | 'decrement';
  value: number;
  threshold: number;
}

export const gatherModifiers = (node: XmlNode): XmlNode[] => {
  let out = listOf(node, 'modifiers', 'modifier');
  const groups = listOf(node, 'modifierGroups', 'modifierGroup');
  for (let i = 0; i < groups.length; i += 1) {
    out = out.concat(listOf(groups[i], 'modifiers', 'modifier'));
  }
  return out;
};

/**
 * Reads the datasheet's point cost modifiers. Only the simple shape
 * `<modifier type="set|increment|decrement" field="<ptsTypeId>">` gated by a single
 * `atLeast` / `greaterThan` `selections` condition is understood. Everything else
 * (repeat-driven per-model costs, multi-condition groups) is counted as unsupported.
 */
export const readCostModifiers = (
  datasheet: XmlNode,
  ptsTypeId: string,
  diagnostics: RunDiagnostics
): CostModifier[] => {
  const out: CostModifier[] = [];
  const modifiers = gatherModifiers(datasheet);

  for (let i = 0; i < modifiers.length; i += 1) {
    const modifier = modifiers[i];
    if (attr(modifier, 'field') !== ptsTypeId) continue;
    const kindRaw = attr(modifier, 'type');
    if (kindRaw !== 'set' && kindRaw !== 'increment' && kindRaw !== 'decrement') {
      diagnostics.unsupportedCostModifiers += 1;
      continue;
    }
    const value = toNumber(attr(modifier, 'value'));
    if (value === undefined) {
      diagnostics.unsupportedCostModifiers += 1;
      continue;
    }
    if (isNode(modifier.repeats)) {
      // Repeat-driven costs are per-N-models pricing. TABLETOP_RULES.md forbids
      // synthesising per-model pricing, so these are reported, not guessed.
      diagnostics.unsupportedCostModifiers += 1;
      continue;
    }
    const conditions = listOf(modifier, 'conditions', 'condition');
    if (conditions.length !== 1) {
      diagnostics.unsupportedCostModifiers += 1;
      continue;
    }
    const condition = conditions[0];
    if (attr(condition, 'field') !== 'selections') {
      diagnostics.unsupportedCostModifiers += 1;
      continue;
    }
    const conditionValue = toNumber(attr(condition, 'value'));
    if (conditionValue === undefined) {
      diagnostics.unsupportedCostModifiers += 1;
      continue;
    }
    const conditionType = attr(condition, 'type');
    let threshold: number;
    if (conditionType === 'atLeast') threshold = conditionValue;
    else if (conditionType === 'greaterThan') threshold = conditionValue + 1;
    else {
      diagnostics.unsupportedCostModifiers += 1;
      continue;
    }
    out.push({ kind: kindRaw, value, threshold });
  }
  return out;
};

export const costAtTotal = (base: number, modifiers: CostModifier[], total: number): number => {
  let cost = base;
  const applicable = modifiers.filter((m) => total >= m.threshold);
  // `set` wins over increments; apply the highest-threshold `set` first.
  const sets = applicable.filter((m) => m.kind === 'set').sort((a, b) => a.threshold - b.threshold);
  if (sets.length > 0) cost = sets[sets.length - 1].value;
  for (let i = 0; i < applicable.length; i += 1) {
    if (applicable[i].kind === 'increment') cost += applicable[i].value;
    if (applicable[i].kind === 'decrement') cost -= applicable[i].value;
  }
  return cost;
};

/** Spreads `total` models across groups: each at min, surplus to the biggest headroom. */
export const compositionFor = (groups: ModelGroup[], total: number): Record<string, number> => {
  const counts: Record<string, number> = {};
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
}

export const computeSquadBounds = (
  groups: ReadonlyArray<SquadBoundInput>
): { totalMin: number; totalMax: number } => {
  // Squad-size bounds come from the selectionEntryGroup that wraps each set of
  // model entries ("bucket"); ungrouped model entries form their own bucket. The
  // wrapper's own min/max is authoritative over the sum of its members'.
  const buckets = new Map<string, { min: number; max: number; wrapper: Bounds }>();
  for (let i = 0; i < groups.length; i += 1) {
    const group = groups[i];
    const key = group.wrapperId === '' ? 'ungrouped:' + group.id : group.wrapperId;
    const current = buckets.get(key);
    if (current === undefined) {
      buckets.set(key, {
        min: group.minQuantity,
        max: group.maxQuantity,
        wrapper: group.wrapperBounds,
      });
    } else {
      current.min += group.minQuantity;
      current.max += group.maxQuantity;
    }
  }
  let totalMin = 0;
  let totalMax = 0;
  Array.from(buckets.values()).forEach((bucket) => {
    totalMin += bucket.wrapper.min === undefined ? bucket.min : bucket.wrapper.min;
    totalMax +=
      bucket.wrapper.max === undefined ? bucket.max : Math.min(bucket.wrapper.max, bucket.max);
  });
  totalMin = Math.max(1, totalMin);
  totalMax = Math.max(totalMin, totalMax);
  return { totalMin, totalMax };
};
