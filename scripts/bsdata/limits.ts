/**
 * Wargear limit modifiers (task 6.9c): BSData modifiers that change a min / max constraint of
 * a model, a wargear group or a wargear option, turned into declarative `LimitModifier`s that
 * `src/utils/wargearLimits.ts` evaluates from the unit's own state. No side effects, so tests
 * can import it. What is read, and what is counted and left out, is in `scripts/README.md`.
 *
 *  - `bakeStaticBounds` applies unconditional modifiers to a group's bounds while the group is built.
 *  - `attachLimits` runs after every model group of a unit exists: it reads the modifiers around the
 *    model groups, resolves the entries their conditions name to the ids the unit emitted, and
 *    appends `limitModifiers`. Anything it cannot carry is counted in `RunDiagnostics.limits`.
 */

import type {
  LimitCount,
  LimitModifier,
  LimitTest,
  LimitWhen,
  ModelGroup,
  WargearChoiceGroup,
  WargearOption,
} from '../../src/types/army';
import { effectiveLimit } from '../../src/utils/wargearLimits';
import { attr, listOf, toNumber } from './common';
import type { Bounds, LimitStat, RunDiagnostics, SourceIndex, XmlNode } from './common';
import type { WargearBuild } from './wargear';

/* ------------------------------------------------------------------ */
/* A model group's limits in one composition                           */
/* ------------------------------------------------------------------ */

/**
 * A model group's `[min, max]` in a composition with no picks, by the app's own evaluator. The
 * repro check's scratch copy (`data-audit`) takes that one file from `src/utils` for it.
 */
export const modelBoundsAt = (
  group: Pick<ModelGroup, 'minQuantity' | 'maxQuantity' | 'limitModifiers'>,
  composition: Record<string, number>
): { min: number; max: number } => {
  const env = { composition, wargear: {}, modelGroups: {} };
  return {
    min: effectiveLimit(group.minQuantity, group.limitModifiers, 'min', env) ?? group.minQuantity,
    max: effectiveLimit(group.maxQuantity, group.limitModifiers, 'max', env) ?? group.maxQuantity,
  };
};

/* ------------------------------------------------------------------ */
/* Modifiers and conditions as BSData writes them                      */
/* ------------------------------------------------------------------ */

interface RawModifier {
  node: XmlNode;
  type: string | undefined;
  field: string | undefined;
  /** The enclosing modifierGroups, outermost first. */
  groups: XmlNode[];
}

/** Every modifier of a node, direct ones first, then those inside (nested) modifierGroups. */
export const rawModifiersOf = (node: XmlNode): RawModifier[] => {
  const out: RawModifier[] = [];
  const direct = listOf(node, 'modifiers', 'modifier');
  for (let i = 0; i < direct.length; i += 1) {
    out.push({ node: direct[i], type: attr(direct[i], 'type'), field: attr(direct[i], 'field'), groups: [] });
  }
  const visit = (holder: XmlNode, chain: XmlNode[]): void => {
    const groups = listOf(holder, 'modifierGroups', 'modifierGroup');
    for (let g = 0; g < groups.length; g += 1) {
      const nextChain = chain.concat([groups[g]]);
      const mods = listOf(groups[g], 'modifiers', 'modifier');
      for (let m = 0; m < mods.length; m += 1) {
        out.push({ node: mods[m], type: attr(mods[m], 'type'), field: attr(mods[m], 'field'), groups: nextChain });
      }
      visit(groups[g], nextChain);
    }
  };
  visit(node, []);
  return out;
};

export type CondTree = { test: XmlNode } | { all: CondTree[] } | { any: CondTree[] };

/** The conditions and conditionGroups of a holder, combined by `mode`. */
const treeOf = (holder: XmlNode, mode: 'all' | 'any'): CondTree | undefined => {
  const items: CondTree[] = [];
  const tests = listOf(holder, 'conditions', 'condition');
  for (let i = 0; i < tests.length; i += 1) items.push({ test: tests[i] });
  const groups = listOf(holder, 'conditionGroups', 'conditionGroup');
  for (let i = 0; i < groups.length; i += 1) {
    const sub = treeOf(groups[i], attr(groups[i], 'type') === 'or' ? 'any' : 'all');
    if (sub !== undefined) items.push(sub);
  }
  if (items.length === 0) return undefined;
  return mode === 'all' ? { all: items } : { any: items };
};

/** All conditions of a modifier: those of its modifierGroups and its own, ANDed. */
export const conditionOf = (mod: RawModifier): CondTree | undefined => {
  const parts: CondTree[] = [];
  for (let i = 0; i < mod.groups.length; i += 1) {
    const sub = treeOf(mod.groups[i], attr(mod.groups[i], 'type') === 'or' ? 'any' : 'all');
    if (sub !== undefined) parts.push(sub);
  }
  const own = treeOf(mod.node, 'all');
  if (own !== undefined) parts.push(own);
  return parts.length === 0 ? undefined : { all: parts };
};

/* ------------------------------------------------------------------ */
/* Static modifiers: baked into group bounds                           */
/* ------------------------------------------------------------------ */

const hasNoCondition = (mod: RawModifier): boolean =>
  conditionOf(mod) === undefined && listOf(mod.node, 'repeats', 'repeat').length === 0;

/**
 * Applies the unconditional `set` / `increment` / `decrement` modifiers of `nodes` (a link before
 * its target) to a group's selection bounds, in order. A modifier only counts when it targets a
 * `selections` constraint with scope parent or self that is one of the nodes' own. A result that
 * would be negative (BSData's -1 is "no limit") is not applied. Returns the bounds and the
 * modifiers that were applied, which `attachLimits` then skips.
 */
export const bakeStaticBounds = (
  nodes: XmlNode[],
  bounds: Bounds,
  diagnostics: RunDiagnostics,
  label: string
): { bounds: Bounds; baked: XmlNode[] } => {
  const types = new Map<string, 'min' | 'max'>();
  for (let n = 0; n < nodes.length; n += 1) {
    const constraints = listOf(nodes[n], 'constraints', 'constraint');
    for (let i = 0; i < constraints.length; i += 1) {
      const id = attr(constraints[i], 'id');
      const type = attr(constraints[i], 'type');
      const scope = attr(constraints[i], 'scope');
      if (id === undefined || attr(constraints[i], 'field') !== 'selections') continue;
      if ((scope === 'parent' || scope === 'self') && (type === 'min' || type === 'max')) types.set(id, type);
    }
  }
  const next: Bounds = { ...bounds };
  const baked: XmlNode[] = [];
  for (let n = 0; n < nodes.length; n += 1) {
    const mods = rawModifiersOf(nodes[n]);
    for (let m = 0; m < mods.length; m += 1) {
      const field = mods[m].field;
      const type = field === undefined ? undefined : types.get(field);
      if (type === undefined || !hasNoCondition(mods[m])) continue;
      const value = toNumber(attr(mods[m].node, 'value'));
      if (value === undefined) continue;
      const current = next[type];
      let result: number | undefined;
      if (mods[m].type === 'set') result = value;
      else if (current !== undefined && mods[m].type === 'increment') result = current + value;
      else if (current !== undefined && mods[m].type === 'decrement') result = current - value;
      if (result === undefined || result < 0) continue;
      diagnostics.limits.baked.push(label + ': ' + type + ' ' + (current === undefined ? 'none' : String(current)) + ' -> ' + String(result));
      next[type] = result;
      baked.push(mods[m].node);
    }
  }
  return { bounds: next, baked };
};

/* ------------------------------------------------------------------ */
/* Reading a unit's modifiers                                          */
/* ------------------------------------------------------------------ */

/** What one model group of the unit is, for attaching limits. */
export interface LimitModelInput {
  group: ModelGroup;
  /** The model entry (a merged copy when it was reached through a link). */
  node: XmlNode;
  /** The entryLink that reached the model entry, when it was found through one. */
  linkNode?: XmlNode;
  /** Id of the selectionEntryGroup that wraps the model entries ('' when ungrouped). */
  wrapperId: string;
  /** Ids of every selectionEntryGroup above the model, outermost first (default: just `wrapperId`). */
  wrapperPath?: string[];
  build: WargearBuild;
}

type Field = LimitModifier['field'];
type Reason = 'army' | 'identity' | 'unresolved' | 'unsupported';

const REASON_RANK: Record<Reason, number> = { army: 3, identity: 2, unresolved: 1, unsupported: 0 };
const worse = (a: Reason, b: Reason): Reason => (REASON_RANK[a] >= REASON_RANK[b] ? a : b);

type Outcome<T> = { ok: true; value: T } | { ok: false; reason: Reason };

type HostKind = 'unit' | 'wrapper' | 'model' | 'group' | 'option' | 'loadout';
interface HostRef {
  modelGroupId: string;
  kind: HostKind;
  unitScoped?: boolean;
}

/** A constraint that a modifier may change, and where its value ends up. */
interface Slot {
  modelGroupId: string;
  kind: 'model' | 'group' | 'option' | 'loadout' | 'pool' | 'other';
  field?: Field;
  groupId?: string;
  optionId?: string;
  /** The constraint's own value: the base of an option's max. */
  base?: number;
  /** Why a modifier of this slot is not carried (kinds loadout, pool, other). */
  note?: string;
}

interface UnitContext {
  datasheetId: string | undefined;
  models: { modelGroupId: string; ids: string[]; wrapperId: string; wrapperPath: string[] }[];
  options: Map<string, { modelGroupId: string; optionId: string }[]>;
  groups: Map<string, { modelGroupId: string; groupId: string }[]>;
  /**
   * Entries every model of a group carries exactly once (min 1, max 1 per model, not an
   * option): counting one of them is counting that group's models.
   */
  carried: Map<string, string[]>;
  branchUpgradeMins?: ReadonlyMap<string, number>;
  minBranchMin?: number;
}

const ARMY_SCOPES = ['roster', 'force', 'primary-catalogue', 'primary-category'];
const OPS: Record<string, LimitTest['op']> = {
  atLeast: 'atLeast',
  atMost: 'atMost',
  greaterThan: 'greaterThan',
  lessThan: 'lessThan',
  equalTo: 'equalTo',
  notEqualTo: 'notEqualTo',
};

/** The model groups a BSData scope stands for (undefined = every model group of the unit). */
const scopeModels = (
  ctx: UnitContext,
  host: HostRef,
  scope: string | undefined
): Outcome<string[] | undefined> => {
  if (scope === undefined) return { ok: false, reason: 'unsupported' };
  if (ARMY_SCOPES.indexOf(scope) !== -1) return { ok: false, reason: 'army' };
  if (scope === 'unit' || scope === 'root-entry' || scope === ctx.datasheetId) return { ok: true, value: undefined };
  if (scope === 'parent') {
    if (host.kind === 'unit' || host.kind === 'wrapper' || (host.kind === 'option' && host.unitScoped)) {
      return { ok: true, value: undefined };
    }
    if (host.kind === 'model') {
      const me = ctx.models.find((m) => m.modelGroupId === host.modelGroupId);
      if (me === undefined || me.wrapperId === '') return { ok: true, value: undefined };
      return { ok: true, value: ctx.models.filter((m) => m.wrapperId === me.wrapperId).map((m) => m.modelGroupId) };
    }
    return { ok: true, value: [host.modelGroupId] };
  }
  if (scope === 'self' || scope === 'model' || scope === 'model-or-unit') {
    if (host.kind === 'unit' || host.kind === 'wrapper') return { ok: true, value: undefined };
    return { ok: true, value: [host.modelGroupId] };
  }
  const named = ctx.models.filter((m) => m.ids.indexOf(scope) !== -1 || m.wrapperPath.indexOf(scope) !== -1);
  if (named.length > 0) return { ok: true, value: named.map((m) => m.modelGroupId) };
  return { ok: false, reason: 'unresolved' };
};

const allOrIds = (ctx: UnitContext, ids: string[] | undefined): string[] | undefined =>
  ids === undefined || ids.length >= ctx.models.length ? undefined : ids;

const countUsesOtherOption = (count: LimitCount, ownModelGroupId: string): boolean =>
  count.kind === 'option' && count.refs.some((r) => r.modelGroupId !== ownModelGroupId);

const whenUsesOtherOption = (w: LimitWhen, ownModelGroupId: string): boolean => {
  if ('count' in w) return countUsesOtherOption(w.count, ownModelGroupId);
  if ('all' in w) return w.all.some((sub) => whenUsesOtherOption(sub, ownModelGroupId));
  return w.any.some((sub) => whenUsesOtherOption(sub, ownModelGroupId));
};

/** What a condition or repeat counts: its scope and the child entry it names. */
const countOf = (
  ctx: UnitContext,
  host: HostRef,
  scope: string | undefined,
  childId: string | undefined
): Outcome<LimitCount> => {
  const scoped = scopeModels(ctx, host, scope);
  if (!scoped.ok) return scoped;
  const within = scoped.value;
  if (childId === undefined) return { ok: false, reason: 'unsupported' };
  if (childId === 'model') return { ok: true, value: { kind: 'models', modelGroupIds: allOrIds(ctx, within) } };
  if (!/^[0-9a-f]{3,4}-/.test(childId)) return { ok: false, reason: 'unsupported' };
  if (childId === ctx.datasheetId) return { ok: true, value: { kind: 'models' } };
  // A wrapper group counts every model below it, however deeply nested.
  const models = ctx.models.filter((m) => m.ids.indexOf(childId) !== -1 || m.wrapperPath.indexOf(childId) !== -1);
  if (models.length > 0) {
    return { ok: true, value: { kind: 'models', modelGroupIds: allOrIds(ctx, models.map((m) => m.modelGroupId)) } };
  }
  const inScope = (id: string): boolean => within === undefined || within.indexOf(id) !== -1;
  const options = (ctx.options.get(childId) || []).filter((r) => inScope(r.modelGroupId));
  if (options.length > 0) return { ok: true, value: { kind: 'option', refs: options } };
  const groups = (ctx.groups.get(childId) || []).filter((r) => inScope(r.modelGroupId));
  if (groups.length > 0) return { ok: true, value: { kind: 'group', refs: groups } };
  const carriers = (ctx.carried.get(childId) || []).filter(inScope);
  if (carriers.length > 0) return { ok: true, value: { kind: 'models', modelGroupIds: allOrIds(ctx, carriers) } };
  return { ok: false, reason: 'unresolved' };
};

const testOf = (
  ctx: UnitContext,
  host: HostRef,
  condition: XmlNode
): Outcome<LimitTest> => {
  const type = attr(condition, 'type');
  const scope = attr(condition, 'scope');
  if (attr(condition, 'field') === 'forces') return { ok: false, reason: 'army' };
  if (scope !== undefined && ARMY_SCOPES.indexOf(scope) !== -1) return { ok: false, reason: 'army' };
  if (type === 'instanceOf' || type === 'notInstanceOf') {
    const childId = attr(condition, 'childId');
    const val = toNumber(attr(condition, 'value'));
    const branchMin = childId === undefined ? undefined : ctx.branchUpgradeMins?.get(childId);
    if (
      type === 'instanceOf' &&
      val === 1 &&
      attr(condition, 'field') === 'selections' &&
      (scope === 'ancestor' || scope === 'unit' || scope === 'root-entry' || scope === ctx.datasheetId) &&
      branchMin !== undefined &&
      ctx.minBranchMin !== undefined &&
      branchMin > ctx.minBranchMin
    ) {
      return { ok: true, value: { count: { kind: 'models' }, op: 'atLeast', value: branchMin } };
    }
    return { ok: false, reason: 'identity' };
  }
  const op = type === undefined ? undefined : OPS[type];
  const value = toNumber(attr(condition, 'value'));
  if (op === undefined || value === undefined || attr(condition, 'field') !== 'selections') return { ok: false, reason: 'unsupported' };
  if (attr(condition, 'percentValue') === 'true') return { ok: false, reason: 'unsupported' };
  const count = countOf(ctx, host, scope, attr(condition, 'childId'));
  if (!count.ok) return count;
  return { ok: true, value: { count: count.value, op, value } };
};

const whenOf = (
  ctx: UnitContext,
  host: HostRef,
  tree: CondTree
): Outcome<LimitWhen> => {
  if ('test' in tree) return testOf(ctx, host, tree.test);
  const items = 'all' in tree ? tree.all : tree.any;
  const out: LimitWhen[] = [];
  let reason: Reason | undefined;
  for (let i = 0; i < items.length; i += 1) {
    const sub = whenOf(ctx, host, items[i]);
    if (sub.ok) out.push(sub.value);
    else reason = reason === undefined ? sub.reason : worse(reason, sub.reason);
  }
  if (reason !== undefined) return { ok: false, reason };
  if (out.length === 1) return { ok: true, value: out[0] };
  return { ok: true, value: 'all' in tree ? { all: out } : { any: out } };
};

/** The kind label a carried modifier is counted under. */
const kindOf = (when: LimitWhen | undefined, perCount: LimitCount | undefined, ctx: UnitContext): string => {
  const kinds = new Set<string>();
  const countKind = (c: LimitCount): string =>
    c.kind === 'models' ? (c.modelGroupIds === undefined || c.modelGroupIds.length >= ctx.models.length ? 'model count' : 'model-type count') : 'option or group picks';
  const walk = (w: LimitWhen): void => {
    if ('count' in w) kinds.add(countKind(w.count));
    else if ('all' in w) w.all.forEach(walk);
    else w.any.forEach(walk);
  };
  if (when !== undefined) walk(when);
  if (perCount !== undefined) kinds.add('repeat');
  if (kinds.size === 0) return 'static';
  if (kinds.has('repeat')) return 'repeat (per selection)';
  return kinds.size > 1 ? 'mixed' : Array.from(kinds)[0];
};

const stat = (map: Map<string, LimitStat>, label: string, mod: XmlNode, unit: { key: string; faction: string }): void => {
  let entry = map.get(label);
  if (entry === undefined) {
    entry = { mods: new Set<XmlNode>(), units: new Set<string>(), factions: new Set<string>(), examples: [] };
    map.set(label, entry);
  }
  if (!entry.mods.has(mod) && entry.examples.length < 3) {
    entry.examples.push(unit.key + ' | ' + String(attr(mod, 'type')) + ' ' + String(attr(mod, 'field')).slice(0, 24) + ' ' + String(attr(mod, 'value')).slice(0, 60));
  }
  entry.mods.add(mod);
  entry.units.add(unit.key);
  entry.factions.add(unit.faction);
};

const constraintsOf = (nodes: XmlNode[]): { id: string; type: string; scope: string; field: string; value: number | undefined }[] => {
  const out: { id: string; type: string; scope: string; field: string; value: number | undefined }[] = [];
  const seen = new Set<string>();
  for (let n = 0; n < nodes.length; n += 1) {
    const constraints = listOf(nodes[n], 'constraints', 'constraint');
    for (let i = 0; i < constraints.length; i += 1) {
      const id = attr(constraints[i], 'id');
      if (id === undefined || seen.has(id)) continue;
      seen.add(id);
      out.push({
        id,
        type: attr(constraints[i], 'type') || '?',
        scope: attr(constraints[i], 'scope') || '?',
        field: attr(constraints[i], 'field') || '?',
        value: toNumber(attr(constraints[i], 'value')),
      });
    }
  }
  return out;
};

const sameJson = (a: LimitModifier, b: LimitModifier): boolean => JSON.stringify(a) === JSON.stringify(b);

/**
 * Reads the limit modifiers around the model groups of one unit and attaches them as
 * `limitModifiers` on the groups, options and model groups they change. Everything a modifier
 * does not fit (see the labels below) is counted, never guessed.
 */
export const attachLimits = (
  index: SourceIndex,
  datasheet: XmlNode,
  unit: { name: string; faction: string },
  models: LimitModelInput[],
  diagnostics: RunDiagnostics,
  branchUpgradeMins?: ReadonlyMap<string, number>
): void => {
  const unitInfo = { key: unit.faction + ' / ' + unit.name, faction: unit.faction };
  const datasheetId = attr(datasheet, 'id');
  const carried = (label: string, mod: XmlNode): void => stat(diagnostics.limits.carried, label, mod, unitInfo);
  const dropped = (label: string, mod: XmlNode): void => stat(diagnostics.limits.notCarried, label, mod, unitInfo);

  // --- ids a condition can name -------------------------------------------------
  let minBranchMin: number | undefined;
  if (branchUpgradeMins !== undefined && branchUpgradeMins.size > 0) {
    branchUpgradeMins.forEach((v) => {
      if (minBranchMin === undefined || v < minBranchMin) minBranchMin = v;
    });
  }
  const ctx: UnitContext = {
    datasheetId,
    models: [],
    options: new Map(),
    groups: new Map(),
    carried: new Map(),
    branchUpgradeMins,
    minBranchMin,
  };
  for (let m = 0; m < models.length; m += 1) {
    const ids: string[] = [];
    [models[m].node, models[m].linkNode].forEach((n) => {
      if (n === undefined) return;
      const id = attr(n, 'id');
      const targetId = attr(n, 'targetId');
      if (id !== undefined) ids.push(id);
      if (targetId !== undefined) ids.push(targetId);
    });
    const wrapperPath = models[m].wrapperPath !== undefined ? (models[m].wrapperPath as string[]) : models[m].wrapperId === '' ? [] : [models[m].wrapperId];
    ctx.models.push({ modelGroupId: models[m].group.id, ids, wrapperId: models[m].wrapperId, wrapperPath });
    const sources = models[m].build.sources;
    Object.keys(sources.options).forEach((optionId) => {
      sources.options[optionId].refIds.forEach((ref) => {
        const list = ctx.options.get(ref) || [];
        list.push({ modelGroupId: models[m].group.id, optionId });
        ctx.options.set(ref, list);
      });
    });
    Object.keys(sources.groups).forEach((groupId) => {
      sources.groups[groupId].refIds.forEach((ref) => {
        const list = ctx.groups.get(ref) || [];
        list.push({ modelGroupId: models[m].group.id, groupId });
        ctx.groups.set(ref, list);
      });
    });
  }

  // --- the constraints a modifier can change ---------------------------------------
  const slots = new Map<string, Slot[]>();
  const addSlot = (id: string, slot: Slot): void => {
    const list = slots.get(id) || [];
    list.push(slot);
    slots.set(id, list);
  };
  const isUnitScope = (scope: string): boolean => scope === 'unit' || (datasheetId !== undefined && scope === datasheetId);
  const hosts = new Map<string, { node: XmlNode; kind: HostKind; unitScoped?: boolean }[]>();
  const addHost = (modelGroupId: string, node: XmlNode | undefined, kind: HostKind, unitScoped?: boolean): void => {
    if (node === undefined) return;
    const list = hosts.get(modelGroupId) || [];
    const existing = list.find((h) => h.node === node);
    if (existing === undefined) list.push({ node, kind, ...(unitScoped ? { unitScoped: true } : {}) });
    else if (unitScoped && !existing.unitScoped) existing.unitScoped = true;
    hosts.set(modelGroupId, list);
  };
  for (let m = 0; m < models.length; m += 1) {
    const input = models[m];
    const mg = input.group.id;
    const wrapper = input.wrapperId === '' ? undefined : index.byId.get(input.wrapperId);
    addHost(mg, datasheet, 'unit');
    addHost(mg, wrapper === undefined ? undefined : wrapper.node, 'wrapper');
    addHost(mg, input.linkNode, 'model');
    addHost(mg, input.node, 'model');

    const modelConstraints = constraintsOf([input.node, input.linkNode].filter((n): n is XmlNode => n !== undefined));
    modelConstraints.forEach((c) => {
      if (c.field !== 'selections') return;
      if ((c.scope === 'parent' || c.scope === 'self') && (c.type === 'min' || c.type === 'max')) {
        addSlot(c.id, { modelGroupId: mg, kind: 'model', field: c.type });
      } else addSlot(c.id, { modelGroupId: mg, kind: 'other', note: 'constraint scope not expressed (' + c.scope + ')' });
    });
    if (wrapper !== undefined) {
      constraintsOf([wrapper.node]).forEach((c) => {
        if (c.field === 'selections') addSlot(c.id, { modelGroupId: mg, kind: 'pool', note: 'unit-size pool (model bounds of a group of model entries)' });
      });
    }
    // Entries directly on the model that are not options (the default loadout).
    // A listed direct entry is an option (`modelGroupLinks.ts`), with its own slot below.
    const offered = new Set(Object.values(input.build.sources.groups).flatMap((source) => source.nodes));
    const direct = listOf(input.node, 'entryLinks', 'entryLink').concat(listOf(input.node, 'selectionEntries', 'selectionEntry'));
    direct.forEach((entry) => {
      if (attr(entry, 'type') === 'selectionEntryGroup' || offered.has(entry)) return;
      const target = attr(entry, 'targetId') === undefined ? undefined : index.byId.get(attr(entry, 'targetId') as string);
      const nodes = target === undefined ? [entry] : [entry, target.node];
      nodes.forEach((n) => addHost(mg, n, 'loadout'));
      const once = constraintsOf(nodes).filter((c) => c.field === 'selections' && (c.scope === 'parent' || c.scope === 'self'));
      const minOne = once.some((c) => c.type === 'min' && c.value === 1);
      const maxOne = once.some((c) => c.type === 'max' && c.value === 1);
      if (minOne && maxOne) {
        nodes.forEach((n) => {
          [attr(n, 'id'), attr(n, 'targetId')].forEach((ref) => {
            if (ref === undefined) return;
            const list = ctx.carried.get(ref) || [];
            if (list.indexOf(mg) === -1) list.push(mg);
            ctx.carried.set(ref, list);
          });
        });
      }
      constraintsOf(nodes).forEach((c) => {
        if (c.field === 'selections') addSlot(c.id, { modelGroupId: mg, kind: 'loadout', note: 'loadout entry (not an option in the data)' });
      });
    });

    const build = input.build;
    Object.keys(build.sources.groups).forEach((groupId) => {
      const source = build.sources.groups[groupId];
      source.nodes.forEach((n) => addHost(mg, n, source.addition ? 'option' : 'group', source.unitScoped));
      const optionId = source.addition ? build.options.filter((o) => o.groupId === groupId).map((o) => o.id)[0] : undefined;
      constraintsOf(source.nodes).forEach((c) => {
        if (c.field !== 'selections' || (c.type !== 'min' && c.type !== 'max')) return;
        if (source.unitScoped && source.addition && optionId !== undefined && c.type === 'max' && (c.scope === 'parent' || isUnitScope(c.scope))) {
          addSlot(c.id, { modelGroupId: mg, kind: 'option', field: 'unitMax', optionId, groupId });
        } else if (c.scope === 'parent' || c.scope === 'self') addSlot(c.id, { modelGroupId: mg, kind: 'group', field: c.type, groupId });
        else if (source.addition && optionId !== undefined && c.type === 'max' && isUnitScope(c.scope)) {
          addSlot(c.id, { modelGroupId: mg, kind: 'option', field: 'unitMax', optionId, groupId });
        } else addSlot(c.id, { modelGroupId: mg, kind: 'other', note: 'constraint scope not expressed (' + c.scope + ')' });
      });
    });
    Object.keys(build.sources.options).forEach((optionId) => {
      const source = build.sources.options[optionId];
      if (source.addition) return;
      source.nodes.forEach((n) => addHost(mg, n, 'option'));
      const groupId = build.options.filter((o) => o.id === optionId).map((o) => o.groupId)[0];
      constraintsOf(source.nodes).forEach((c) => {
        if (c.field !== 'selections' || (c.type !== 'min' && c.type !== 'max')) return;
        if (c.scope === 'parent' || c.scope === 'self') {
          addSlot(c.id, { modelGroupId: mg, kind: 'option', field: c.type, optionId, groupId, base: c.value });
        } else if (c.type === 'max' && isUnitScope(c.scope)) {
          addSlot(c.id, { modelGroupId: mg, kind: 'option', field: 'unitMax', optionId, groupId });
        } else addSlot(c.id, { modelGroupId: mg, kind: 'other', note: 'constraint scope not expressed (' + c.scope + ')' });
      });
    });
  }

  // --- emission ---------------------------------------------------------------
  const push = (list: LimitModifier[] | undefined, mod: LimitModifier): LimitModifier[] => {
    const next = list === undefined ? [] : list;
    if (!next.some((existing) => sameJson(existing, mod))) next.push(mod);
    return next;
  };
  const emit = (slot: Slot, mod: LimitModifier): void => {
    const input = models.find((m) => m.group.id === slot.modelGroupId);
    if (input === undefined || slot.field === undefined) return;
    if (slot.kind === 'model') {
      input.group.limitModifiers = push(input.group.limitModifiers, mod);
    } else if (slot.kind === 'group') {
      const group: WargearChoiceGroup | undefined = input.build.groups.find((g) => g.id === slot.groupId);
      if (group !== undefined) group.limitModifiers = push(group.limitModifiers, mod);
    } else if (slot.kind === 'option') {
      const option: WargearOption | undefined = input.build.options.find((o) => o.id === slot.optionId);
      if (option === undefined) return;
      // An option's own max is only in the data when tighter than its group's: a modifier
      // needs the constraint's value as its base.
      if (mod.field === 'max' && option.max === undefined && slot.base !== undefined && slot.base >= 0) option.max = slot.base;
      option.limitModifiers = push(option.limitModifiers, mod);
    }
  };
  const baseOf = (slot: Slot): number | undefined => {
    const input = models.find((m) => m.group.id === slot.modelGroupId);
    if (input === undefined) return undefined;
    if (slot.kind === 'model') return slot.field === 'min' ? input.group.minQuantity : input.group.maxQuantity;
    if (slot.kind === 'group') {
      const group = input.build.groups.find((g) => g.id === slot.groupId);
      if (group === undefined) return undefined;
      return slot.field === 'min' ? group.min : group.max === null ? undefined : group.max;
    }
    const option = input.build.options.find((o) => o.id === slot.optionId);
    if (option === undefined) return undefined;
    return slot.field === 'unitMax' ? option.unitMax : option.max;
  };
  const baked = new Set<XmlNode>();
  models.forEach((m) => m.build.baked.forEach((b) => baked.add(b)));

  // --- walk the modifiers ---------------------------------------------------------
  /** Per modifier, what it was already read for: a shared entry is visited once per model group. */
  const seenPairs = new Map<XmlNode, Set<string>>();
  const NUMERIC = ['set', 'increment', 'decrement'];
  for (let m = 0; m < models.length; m += 1) {
    const mg = models[m].group.id;
    const list = hosts.get(mg) || [];
    for (let h = 0; h < list.length; h += 1) {
      const host: HostRef = { modelGroupId: mg, kind: list[h].kind, ...(list[h].unitScoped ? { unitScoped: true } : {}) };
      const mods = rawModifiersOf(list[h].node);
      for (let i = 0; i < mods.length; i += 1) {
        const mod = mods[i];
        if (mod.field === undefined) continue;
        if (mod.field === 'error') {
          readError(mod, host);
          continue;
        }
        if (mod.field === 'hidden') {
          readHidden(mod, host, list[h].node, models[m]);
          continue;
        }
        const targets = (slots.get(mod.field) || []).filter((s) => s.modelGroupId === mg);
        if (targets.length === 0) continue;
        for (let t = 0; t < targets.length; t += 1) readLimit(mod, host, targets[t]);
      }
    }
  }

  function readLimit(mod: RawModifier, host: HostRef, slot: Slot): void {
    const marker = mod.node;
    const dedupe = host.modelGroupId + '|' + (slot.optionId || '') + '|' + (slot.groupId || '') + '|' + slot.kind + '|' + (slot.field || '');
    const seenFor = seenPairs.get(marker) || new Set<string>();
    if (seenFor.has(dedupe)) return;
    seenFor.add(dedupe);
    seenPairs.set(marker, seenFor);
    if (slot.kind === 'loadout' || slot.kind === 'pool' || slot.kind === 'other') {
      dropped(slot.note === undefined ? 'unexpressed target' : slot.note, mod.node);
      return;
    }
    if (mod.type === 'floor' || mod.type === 'ceil') {
      dropped('floor / ceil modifier', mod.node);
      return;
    }
    if (mod.type === undefined || NUMERIC.indexOf(mod.type) === -1) {
      dropped('other modifier type on a limit (' + String(mod.type) + ')', mod.node);
      return;
    }
    if (baked.has(mod.node)) {
      carried('static (baked into the group bounds)', mod.node);
      return;
    }
    const value = toNumber(attr(mod.node, 'value'));
    if (value === undefined || slot.field === undefined) {
      dropped('unsupported modifier value', mod.node);
      return;
    }
    const tree = conditionOf(mod);
    let when: LimitWhen | undefined;
    if (tree !== undefined) {
      const converted = whenOf(ctx, host, tree);
      if (!converted.ok) {
        dropped(reasonLabel(converted.reason), mod.node);
        return;
      }
      when = converted.value;
    }
    const repeats = listOf(mod.node, 'repeats', 'repeat');
    const planned: LimitModifier[] = [];
    if (repeats.length === 0) {
      if (mod.type === 'set') planned.push({ field: slot.field, op: 'set', value });
      else planned.push({ field: slot.field, op: 'add', value: mod.type === 'decrement' ? -value : value });
    } else {
      if (mod.type === 'set') {
        dropped('repeat on a set modifier', mod.node);
        return;
      }
      for (let r = 0; r < repeats.length; r += 1) {
        const step = toNumber(attr(repeats[r], 'value'));
        const times = toNumber(attr(repeats[r], 'repeats'));
        if (attr(repeats[r], 'field') !== 'selections' || step !== 1 || times === undefined || times < 1) {
          dropped('repeat that is not once per selection (step above 1)', mod.node);
          return;
        }
        const count = countOf(ctx, host, attr(repeats[r], 'scope'), attr(repeats[r], 'childId'));
        if (!count.ok) {
          dropped(reasonLabel(count.reason), mod.node);
          return;
        }
        const amount = value * times;
        planned.push({ field: slot.field, op: 'add', value: mod.type === 'decrement' ? -amount : amount, perCount: count.value });
      }
    }
    if (planned.length === 0) return;
    if (when === undefined && repeats.length === 0) {
      const only = planned[0];
      if (only.op === 'set' && only.value < 0) {
        dropped('static: sets the cap to BSData\'s -1 (no limit)', mod.node);
        return;
      }
      if (only.op === 'set' && only.value === 0 && slot.kind === 'option' && slot.field === 'min') {
        dropped('static: option min 0 (the data has no option min to lower)', mod.node);
        return;
      }
    }
    let emitted = 0;
    for (let p = 0; p < planned.length; p += 1) {
      const full: LimitModifier = when === undefined ? planned[p] : { ...planned[p], when };
      // A wargear-group `min > 0` modifier conditioned on another model group's option cannot be
      // satisfied in a single click in `typeWargear.ts` (Reiver Sergeant's unlock rule).
      if (
        slot.kind === 'group' &&
        slot.field === 'min' &&
        full.value > 0 &&
        ((full.when !== undefined && whenUsesOtherOption(full.when, slot.modelGroupId)) ||
          (full.perCount !== undefined && countUsesOtherOption(full.perCount, slot.modelGroupId)))
      ) {
        dropped('cross-model-group min on wargear group (not satisfiable in a single click)', mod.node);
        continue;
      }
      emit(slot, full);
      emitted += 1;
    }
    if (emitted > 0) {
      const label = kindOf(when, planned[0].perCount, ctx);
      carried(label === 'static' ? 'static (unconditional, kept as a modifier)' : label, mod.node);
    }
  }

  function reasonLabel(reason: Reason): string {
    if (reason === 'army') return 'needs army state (force type, detachment, roster, catalogue, other entries)';
    if (reason === 'identity') return 'identity test (instanceOf: which entry this sits under)';
    if (reason === 'unresolved') return 'names an entry the unit does not emit (loadout entry, nested bundle, other)';
    return 'condition or repeat not expressed';
  }

  function readHidden(mod: RawModifier, host: HostRef, node: XmlNode, input: LimitModelInput): void {
    if (node === datasheet) return;
    if (host.kind === 'unit' || host.kind === 'wrapper') return;
    if (host.kind === 'model' || host.kind === 'loadout') {
      dropped('hidden on a model or loadout entry', mod.node);
      return;
    }
    const seenFor = seenPairs.get(mod.node) || new Set<string>();
    const dedupe = 'hidden|' + host.modelGroupId;
    if (seenFor.has(dedupe)) return;
    seenFor.add(dedupe);
    seenPairs.set(mod.node, seenFor);
    const value = attr(mod.node, 'value');
    if (mod.type !== 'set' || (value !== 'true' && value !== 'false')) {
      dropped('hidden: not a plain set true / false', mod.node);
      return;
    }
    // Find what the host is: a pick-group's group, an option, or an addition (its group).
    const build = input.build;
    let owner: Slot | undefined;
    const groupId = Object.keys(build.sources.groups).find((g) => build.sources.groups[g].nodes.indexOf(node) !== -1);
    const optionId = Object.keys(build.sources.options).find((o) => build.sources.options[o].nodes.indexOf(node) !== -1);
    const sourceNodes: XmlNode[] =
      optionId !== undefined ? build.sources.options[optionId].nodes : groupId !== undefined ? build.sources.groups[groupId].nodes : [node];
    const hiddenByDefault = sourceNodes.some((n) => attr(n, 'hidden') === 'true');
    if (optionId !== undefined && !build.sources.options[optionId].addition) {
      owner = { modelGroupId: host.modelGroupId, kind: 'option', field: 'max', optionId, groupId: build.options.filter((o) => o.id === optionId).map((o) => o.groupId)[0] };
    } else if (groupId !== undefined) {
      owner = { modelGroupId: host.modelGroupId, kind: 'group', field: 'max', groupId };
    } else if (optionId !== undefined) {
      owner = { modelGroupId: host.modelGroupId, kind: 'group', field: 'max', groupId: build.options.filter((o) => o.id === optionId).map((o) => o.groupId)[0] };
    }
    if (owner === undefined) {
      dropped('hidden on an entry that is not an emitted option or group', mod.node);
      return;
    }
    if (hiddenByDefault) {
      dropped(value === 'false' ? 'hidden by default, un-hidden by a modifier' : 'hidden by default (a hide modifier changes nothing)', mod.node);
      return;
    }
    if (value === 'false') {
      dropped('hidden: un-hides an entry that is shown already', mod.node);
      return;
    }
    const tree = conditionOf(mod);
    if (tree === undefined) {
      dropped('hidden: unconditional', mod.node);
      return;
    }
    const converted = whenOf(ctx, host, tree);
    if (!converted.ok) {
      dropped('hidden: ' + reasonLabel(converted.reason), mod.node);
      return;
    }
    emit(owner, { field: 'max', op: 'set', value: 0, when: converted.value });
    carried('hidden entry (as max 0)', mod.node);
  }

  function readError(mod: RawModifier, host: HostRef): void {
    const seenFor = seenPairs.get(mod.node) || new Set<string>();
    const dedupe = 'error|' + host.modelGroupId;
    if (seenFor.has(dedupe)) return;
    seenFor.add(dedupe);
    seenPairs.set(mod.node, seenFor);
    const tree = conditionOf(mod);
    // A message that reads "Max N X per M models" is a per-N cap the shape may not express; any
    // other message is free text. The run report labels the two apart.
    const perN = /per\s+\d+\s+models?/i.test(attr(mod.node, 'value') || '');
    const notCap = (kind: string): string => (perN ? 'per-N-models cap not expressible: ' + kind : 'free text, not a per-N-models cap');
    if (mod.type !== 'add' || tree === undefined) {
      dropped('error message: free text, no condition', mod.node);
      return;
    }
    const converted = whenOf(ctx, host, tree);
    if (!converted.ok) {
      dropped('error message: ' + (converted.reason === 'army' ? 'army-level' : converted.reason === 'identity' ? 'identity test' : converted.reason === 'unresolved' ? 'names an entry the unit does not emit' : notCap('tiered or nested condition')), mod.node);
      return;
    }
    // The one pattern read: "more than K of X, and fewer than N models" is a cap of K on X while
    // the unit has fewer than N models ("Max 1 {this} per 5 models").
    const tests: LimitTest[] = [];
    let plain = true;
    const flat = (w: LimitWhen): void => {
      if ('count' in w) tests.push(w);
      else if ('all' in w) w.all.forEach(flat);
      else plain = false;
    };
    flat(converted.value);
    // The constraints a cap on this count would set.
    const targetsOf = (count: LimitCount): Slot[] => {
      const out: Slot[] = [];
      if (count.kind === 'option') {
        count.refs.forEach((r) => out.push({ modelGroupId: r.modelGroupId, kind: 'option', field: 'unitMax', optionId: r.optionId }));
      } else if (count.kind === 'models' && count.modelGroupIds !== undefined && count.modelGroupIds.length === 1) {
        count.modelGroupIds.forEach((id) => out.push({ modelGroupId: id, kind: 'model', field: 'max' }));
      }
      return out;
    };
    // "Exactly K" of something whose own max is K is "more than K - 1": the count cannot go above
    // K, so reaching K is the only way to break the cap. (An equalTo below the max is a real tier.)
    const reachesBase = (t: LimitTest): boolean => {
      if (t.op !== 'equalTo') return false;
      const slots = targetsOf(t.count);
      return slots.length > 0 && slots.every((slot) => baseOf(slot) === t.value);
    };
    // "at least K + 1" is "more than K".
    const greater = tests
      .filter((t) => t.op === 'greaterThan' || (t.op === 'atLeast' && t.value >= 1) || (t.value >= 1 && reachesBase(t)))
      .map((t): LimitTest => (t.op === 'greaterThan' ? t : { count: t.count, op: 'greaterThan', value: t.value - 1 }));
    const less = tests.filter((t) => t.op === 'lessThan' && t.count.kind === 'models');
    if (!plain || tests.length !== 2 || greater.length !== 1 || less.length !== 1) {
      dropped('error message: ' + notCap('tiered or nested condition'), mod.node);
      return;
    }
    const cap = greater[0];
    const when: LimitWhen = less[0];
    const targets = targetsOf(cap.count);
    if (targets.length === 0) {
      dropped('error message: ' + (cap.count.kind === 'models' ? notCap('several model types') : cap.count.kind === 'group' ? notCap('group picks') : notCap('tiered or nested condition')), mod.node);
      return;
    }
    let any = false;
    for (let t = 0; t < targets.length; t += 1) {
      const base = baseOf(targets[t]);
      if (base !== undefined && cap.value >= base) continue;
      emit(targets[t], { field: targets[t].field as Field, op: 'set', value: cap.value, when });
      any = true;
    }
    if (any) carried('error message read as a cap (per N models)', mod.node);
    else dropped('error message: cap is not tighter than the base limit', mod.node);
  }
};
