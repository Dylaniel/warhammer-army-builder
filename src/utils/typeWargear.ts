/**
 * The unit screen by model type (task 8.03; design `designs/8.00-wargear-by-model-type.md`).
 * The stored state does not change shape: a unit keeps `composition` (models per ModelGroup id)
 * and `wargear` (picks per ModelGroup id and option id, beyond the defaults). This module is
 * a view over that state and a way to edit it:
 *
 * - **Aggregate on read.** A type's items (`typeItems.ts`) count what its members carry.
 * - **Edit by moves.** An item's "+" / "-" never changes the type's model count: it moves one
 *   model between the type's loadout groups (`moveModel`) and sets or clears a pick, so the price
 *   changes only through paid items. The header "+" / "-" changes the count, on a plain member
 *   (`getMemberPriority`); only a unit above its size may lose a swapped model (`applyCount`).
 * - **The engine is the judge.** Every click is built as a candidate per-group state and asked
 *   of `changeWargear`, `moveModel` and `applyModelGroupDelta`, which stay the only judges of
 *   limits. On top, a multi-model item or header click is refused when its after-state has any
 *   model count, choice group, option or unit-wide cap over its effective limit that was not
 *   already over (`typeFindings.ts`), and an item click never leaves a required choice newly
 *   unpicked. An item click is **clean first**: it tries every way (providers, the base and then
 *   every other member as the donor, the augmenting step; for a "-" every member holding the
 *   item) that changes no other option or label item; only when the data allows nothing else
 *   does it bundle (a "+" may bring another item along but never takes one away; a "-" may
 *   take the model's other equipment with it). The view lists those side effects (`addEffects`,
 *   `removeEffects`, `increaseEffects`, `decreaseEffects`) so the screen can show them.
 * - **Stale picks are pruned.** Picks stored on a member that has no models are invisible in
 *   the type view. Before any click on a type, the picks on its 0-model members are dropped
 *   (never on other types), so a model moved into an empty "w/ Special Weapon" group takes the
 *   weapon just chosen and does not revive an old pick. A refused click changes nothing, the
 *   pruning included.
 * - A refused click returns the state it was given (the same object), like `changeWargear`.
 *
 * A one-model type (min = max = 1, or an optional single, with one member) is drawn with
 * checkboxes: its view carries the per-group choice view (`getWargearView`) and its clicks are
 * `changeWargear` (`changeTypeWargear`), with no extra refusal: a cascade is warned, not
 * prevented, as today. Its item rows are the `fixed` items, plus the equipped copies of a paid
 * item that a group offers too (shown as `fixed`; the group shows the picked copies). Pure, no React.
 */

import type { ModelGroup, Unit } from '@/types/army';
import { getItemPrice } from './itemPrice';
import {
  findModelType,
  getBaseMember,
  getMemberPriority,
  getModelTypeKind,
  getModelTypeTotals,
  getModelTypes,
  isPlainMember,
} from './modelTypes';
import type { ModelType, ModelTypeKind } from './modelTypes';
import { buildItems, countItem, itemKeyOf } from './typeItems';
import type { ItemModel, ItemProvider, TypeItemClass } from './typeItems';
import {
  collectFindings,
  countAt,
  groupPicks,
  groupRequired,
  introducesUnpicked,
  introducesViolation,
  modelsOf,
  optionsOfGroup,
} from './typeFindings';
import type { Finding } from './typeFindings';
import { applyModelGroupDelta, getUnitModelCeiling, moveModel } from './unitUtils';
import { effectiveGroupBounds, effectiveOptionLimits } from './wargearLimits';
import type { LimitContext } from './wargearLimits';
import {
  changeWargear,
  effectiveWargear,
  getWargearView,
  sameWargear,
  stripRedundantDefaults,
} from './wargearSelection';
import type {
  WargearAction,
  WargearCounts,
  WargearGroupView,
  WargearSheet,
} from './wargearSelection';

/** The part of a unit these functions read and edit: models per ModelGroup id, and the picks. */
export interface TypeState {
  composition: Record<string, number>;
  wargear: WargearCounts | undefined;
}

/** Another item's count change that a click brings with it ("also adds a Flamer"). */
export interface ItemEffect {
  key: string;
  name: string;
  /** The change in the item's count: positive (it also appears) or negative (it also goes). */
  delta: number;
}

export interface TypeItemView {
  /** The item's identity inside its type: its normalised display name. */
  key: string;
  name: string;
  /** Copies the type carries now (design section 3.3). */
  count: number;
  itemClass: TypeItemClass;
  /** Whether the click would change the unit (false for `fixed` and `default` items). */
  canAdd: boolean;
  canRemove: boolean;
  /**
   * What the click does to the type's other `option` and `label` items, each as a count change;
   * empty when the click is clean (or not possible). A click is clean whenever the data has a way
   * to do it alone; otherwise it brings a variant model's other equipment along ("bundled").
   */
  addEffects: ItemEffect[];
  removeEffects: ItemEffect[];
  /** The price of one copy; only on a paid item. */
  points?: number;
}

export interface TypeView {
  id: string;
  name: string;
  kind: ModelTypeKind;
  /** The ModelGroup ids that make up the type, in data order. */
  memberIds: string[];
  /** Models of the type now. */
  models: number;
  /**
   * Whether the header has its "-" / number / "+" counter: every `pool` type, and a `fixed` or
   * `oneModel` type only while it holds more than its number (a saved unit above its size), so it
   * can be brought down.
   */
  showsCounter: boolean;
  /** Whether the header "+" / "-" would change the unit. */
  canIncrease: boolean;
  canDecrease: boolean;
  /** What the header click does to the type's `option` and `label` items (empty when clean). */
  increaseEffects: ItemEffect[];
  decreaseEffects: ItemEffect[];
  /** Every item once. For a one-model type only the `fixed` items (the rest is in `groups`). */
  items: TypeItemView[];
  /** One-model types only: the choice groups of its one ModelGroup, drawn as checkboxes or counters. */
  groups?: WargearGroupView[];
}

const asUnit = (unit: Unit, s: TypeState): Unit => ({
  ...unit,
  composition: s.composition,
  wargear: s.wargear,
});

/** Whether a type is drawn by its one ModelGroup's choice groups (checkboxes) and not by items. */
const isSingleModel = (unit: Unit, type: ModelType): boolean => {
  const kind = getModelTypeKind(unit, type);
  return (kind === 'oneModel' || kind === 'optionalOne') && type.members.length === 1;
};

/** `s` without the picks stored on the type's members that have no models. */
const pruneStale = (s: TypeState, type: ModelType): TypeState => {
  const stale = type.members
    .filter((m) => modelsOf(s.composition, m.id) === 0 && s.wargear !== undefined)
    .map((m) => m.id)
    .filter((id) => s.wargear !== undefined && Object.prototype.hasOwnProperty.call(s.wargear, id));
  if (stale.length === 0 || s.wargear === undefined) return s;
  const next: WargearCounts = {};
  Object.entries(s.wargear).forEach(([id, counts]) => {
    if (stale.indexOf(id) < 0) next[id] = counts;
  });
  return { composition: s.composition, wargear: Object.keys(next).length > 0 ? next : undefined };
};

const typeSheet = (unit: Unit, type: ModelType): WargearSheet => ({
  modelGroups: Object.fromEntries(type.members.map((m) => [m.id, m])),
  wargearPoints: unit.wargearPoints,
});

/** `s` pruned of stale 0-model picks and redundant defaults on filled groups of `type`. */
const normalizeTypeState = (unit: Unit, s: TypeState, type: ModelType): TypeState => {
  const pruned = pruneStale(s, type);
  const wargear = stripRedundantDefaults(typeSheet(unit, type), pruned.composition, pruned.wargear);
  return sameWargear(wargear, pruned.wargear)
    ? pruned
    : { composition: pruned.composition, wargear };
};

/** What a click is judged against: the state it starts from. */
interface Judge {
  unit: Unit;
  before: Finding[];
}

/** The judge of a state, kept per state object: the view asks about one state many times. */
const judges = new WeakMap<TypeState, Judge>();

const judgeFor = (unit: Unit, s: TypeState): Judge => {
  const known = judges.get(s);
  if (known !== undefined && known.unit === unit) return known;
  const judge: Judge = { unit, before: collectFindings(unit, s.composition, s.wargear) };
  judges.set(s, judge);
  return judge;
};

const passes = (
  judge: Judge,
  s: TypeState,
  allowUnpicked: boolean,
  effective?: WargearCounts
): boolean => {
  const after = collectFindings(judge.unit, s.composition, s.wargear, effective);
  if (introducesViolation(judge.before, after)) return false;
  return allowUnpicked || !introducesUnpicked(judge.before, after);
};

// ---------------------------------------------------------------------------
// Steps: one model moved, one pick added or removed
// ---------------------------------------------------------------------------

const stepMove = (unit: Unit, s: TypeState, from: ModelGroup, to: ModelGroup): TypeState | null => {
  const next = moveModel(asUnit(unit, s), s.composition, from.id, to.id);
  return next === s.composition ? null : { composition: next, wargear: s.wargear };
};

const stepPick = (
  unit: Unit,
  s: TypeState,
  member: ModelGroup,
  optionId: string,
  action: WargearAction
): TypeState | null => {
  const next = changeWargear(unit, s.composition, s.wargear, member.id, optionId, action);
  return sameWargear(next, s.wargear) ? null : { composition: s.composition, wargear: next };
};

/** Everything an item click needs besides the state. */
interface ItemClick {
  unit: Unit;
  type: ModelType;
  base: ModelGroup;
  items: ItemModel[];
  item: ItemModel;
  /** The state the click starts from (stale picks pruned). */
  start: TypeState;
  judge: Judge;
  countBefore: number;
  /** The count of every item (aligned with `items`) in the start state. */
  allBefore: number[];
  /** Clean pass: no other option or label item may change its count at all. */
  strict: boolean;
}

/** Whether the candidate is a legal outcome of the click: item moved the right way, nothing worse. */
const legal = (c: ItemClick, s: TypeState, direction: 1 | -1): boolean => {
  const effective = effectiveWargear(c.unit, s.composition, s.wargear);
  const now = countItem(c.item, s.composition, effective);
  if (now !== c.countBefore + direction) return false;
  // The clean pass takes a way that changes no other option or label item. The fallback pass
  // (only when the data allows nothing clean) never takes a copy of another such item away on a
  // "+" (a swap that drops a visible weapon is not an add); on a "-" the bundle is allowed.
  for (let i = 0; i < c.items.length; i += 1) {
    const other = c.items[i];
    if (other === c.item || (other.itemClass !== 'option' && other.itemClass !== 'label')) continue;
    const n = countItem(other, s.composition, effective);
    if (c.strict ? n !== c.allBefore[i] : direction > 0 && n < c.allBefore[i]) return false;
  }
  return passes(c.judge, s, false, effective);
};

/**
 * The first result of `accept` over the ways to move one model into `to`: out of the base
 * member first, then out of any other member of the type that has models (a swap of one variant
 * for another, which `legal` allows only when no other visible item loses a copy).
 */
const moveInto = (
  c: ItemClick,
  s: TypeState,
  to: ModelGroup,
  accept: (moved: TypeState) => TypeState | null
): TypeState | null => {
  const donors = [c.base].concat(c.type.members.filter((m) => m !== c.base && m !== to));
  for (let i = 0; i < donors.length; i += 1) {
    if (donors[i] === to || modelsOf(s.composition, donors[i].id) < 1) continue;
    const moved = stepMove(c.unit, s, donors[i], to);
    const result = moved === null ? null : accept(moved);
    if (result !== null) return result;
  }
  return null;
};

/** The first legal way to take one more copy of the item from one provider, from state `s`. */
const addVia = (c: ItemClick, s: TypeState, p: ItemProvider): TypeState | null => {
  if (p.kind === 'move') {
    return moveInto(c, s, p.member, (moved) => (legal(c, moved, 1) ? moved : null));
  }
  // The member has models: a pick onto one of them (a default swapped, or an unpicked slot).
  if (modelsOf(s.composition, p.member.id) > 0) {
    const direct = stepPick(c.unit, s, p.member, p.option.id, 'add');
    if (direct !== null && legal(c, direct, 1)) return direct;
  }
  // Otherwise a model comes from the base first (then from another member), and takes the pick.
  return moveInto(c, s, p.member, (moved) => {
    const picked = stepPick(c.unit, moved, p.member, p.option.id, 'add');
    return picked !== null && legal(c, picked, 1) ? picked : null;
  });
};

const addFromProviders = (c: ItemClick, s: TypeState): TypeState | null => {
  for (let i = 0; i < c.item.providers.length; i += 1) {
    const r = addVia(c, s, c.item.providers[i]);
    if (r !== null) return r;
  }
  return null;
};

/**
 * One augmenting step when every provider is full: a pick that sits in a member this item needs
 * (and is of another item that has a second provider) is re-homed, with its model, to that
 * other provider; then the add is tried again. Battle Sisters: the Meltagun sits in "w/ Special
 * or Heavy Weapon" and a Heavy bolter needs that group, so the Meltagun goes to "w/ Special Weapon".
 */
const addAugmented = (c: ItemClick): TypeState | null => {
  const picks = c.start.wargear;
  for (let i = 0; i < c.item.providers.length; i += 1) {
    const from = c.item.providers[i].member;
    const held = Object.prototype.hasOwnProperty.call(picks ?? {}, from.id)
      ? Object.entries((picks ?? {})[from.id])
      : [];
    for (let h = 0; h < held.length; h += 1) {
      const [optionId, n] = held[h];
      const option = from.availableOptions.find((o) => o.id === optionId);
      if (option === undefined || !(n > 0)) continue;
      const otherKey = itemKeyOf(option.name ?? option.description);
      const other = c.items.find((it) => it.key === otherKey);
      if (other === undefined || other === c.item) continue;
      for (let q = 0; q < other.providers.length; q += 1) {
        const target = other.providers[q];
        if (target.kind !== 'option' || target.member === from) continue;
        const lifted = stepPick(c.unit, c.start, from, optionId, 'remove');
        const moved = lifted === null ? null : stepMove(c.unit, lifted, from, target.member);
        const placed =
          moved === null ? null : stepPick(c.unit, moved, target.member, target.option.id, 'add');
        if (placed === null) continue;
        const result = addFromProviders(c, placed);
        if (result !== null) return result;
      }
    }
  }
  return null;
};

/** A member that must pick (a required choice group with no default) and has models without a pick. */
const hasUnpickedModel = (unit: Unit, s: TypeState, member: ModelGroup): boolean => {
  const effective = effectiveWargear(unit, s.composition, s.wargear);
  const ctx = { composition: s.composition, wargear: effective };
  return (member.wargearGroups ?? []).some(
    (g) =>
      g.defaultOptionIds.length === 0 &&
      groupPicks(effective, member.id, optionsOfGroup(member, g)) <
        groupRequired(unit, member.id, g, ctx)
  );
};

/** The bundled "-" (the fallback): from the last provider that holds the item; a variant model left with no pick goes back to the base. */
const removeOne = (c: ItemClick): TypeState | null => {
  for (let i = c.item.providers.length - 1; i >= 0; i -= 1) {
    const p = c.item.providers[i];
    let next: TypeState | null = null;
    if (p.kind === 'option') {
      if (countAt(c.start.wargear, p.member.id, p.option.id) < 1) continue;
      next = stepPick(c.unit, c.start, p.member, p.option.id, 'remove');
      if (next !== null && p.member !== c.base && hasUnpickedModel(c.unit, next, p.member)) {
        next = stepMove(c.unit, next, p.member, c.base);
      }
    } else if (p.member !== c.base && modelsOf(c.start.composition, p.member.id) > 0) {
      next = stepMove(c.unit, c.start, p.member, c.base);
    }
    if (next !== null && legal(c, next, -1)) return next;
  }
  return null;
};

/** The members that hold a copy of the item now: through a pick, as equipment, or as its label. */
const holdersOf = (c: ItemClick): ModelGroup[] => {
  const holders: ModelGroup[] = [];
  const add = (m: ModelGroup): void => {
    if (holders.indexOf(m) < 0 && modelsOf(c.start.composition, m.id) > 0) holders.push(m);
  };
  // Providers narrowest first (the model that has the least besides the item goes first), then
  // the other holders.
  c.item.providers.forEach((p) => add(p.member));
  c.item.equippedBy.forEach(add);
  c.item.options.forEach(({ member }) => add(member));
  if (c.item.labelOf !== undefined) add(c.item.labelOf);
  return holders;
};

/**
 * The clean "-": a copy of the item goes from any member that holds it, and the model that held
 * it moves to the base or to any other member of the type, so a model that carries the item and
 * another one can become a sibling that keeps the other one (Storm Guardians: the Fusion gun and
 * Power sword model goes back to "w/ Fusion gun" when the Power sword is taken off). Candidates
 * per holder: the pick removed and the model left in place; the pick removed and the model
 * moved; the model moved with nothing else changed (the target does not carry the item). Each
 * is judged by `legal`, which in the clean pass requires no other option or label item to change.
 */
const removeClean = (c: ItemClick): TypeState | null => {
  const holders = holdersOf(c);
  const targets = [c.base].concat(c.type.members.filter((m) => m !== c.base));
  for (let h = 0; h < holders.length; h += 1) {
    const from = holders[h];
    const moves = (s: TypeState): TypeState | null => {
      for (let t = 0; t < targets.length; t += 1) {
        if (targets[t] === from) continue;
        const moved = stepMove(c.unit, s, from, targets[t]);
        if (moved !== null && legal(c, moved, -1)) return moved;
      }
      return null;
    };
    const picks = c.item.options.filter((o) => o.member === from);
    for (let i = 0; i < picks.length; i += 1) {
      const { option } = picks[i];
      if (countAt(c.start.wargear, from.id, option.id) < 1) continue;
      const lifted = stepPick(c.unit, c.start, from, option.id, 'remove');
      if (lifted === null) continue;
      if (legal(c, lifted, -1)) return lifted;
      const moved = moves(lifted);
      if (moved !== null) return moved;
    }
    const pure = moves(c.start);
    if (pure !== null) return pure;
  }
  return null;
};

const clickOn = (
  unit: Unit,
  state: TypeState,
  type: ModelType,
  items: ItemModel[],
  item: ItemModel
): ItemClick => {
  const start = pruneStale(state, type);
  const effective = effectiveWargear(unit, start.composition, start.wargear);
  const allBefore = items.map((it) => countItem(it, start.composition, effective));
  return {
    unit,
    type,
    base: getBaseMember(unit, type),
    items,
    item,
    start,
    judge: judgeFor(unit, start),
    countBefore: allBefore[items.indexOf(item)],
    allBefore,
    strict: false,
  };
};

const applyItem = (
  unit: Unit,
  state: TypeState,
  type: ModelType,
  items: ItemModel[],
  item: ItemModel,
  action: 'add' | 'remove'
): TypeState => {
  if (item.providers.length === 0) return state;
  const c = clickOn(unit, state, type, items, item);
  const run = (pass: ItemClick): TypeState | null =>
    action === 'add'
      ? (addFromProviders(pass, pass.start) ?? addAugmented(pass))
      : pass.strict
        ? removeClean(pass)
        : removeOne(pass);
  // Clean first: every way (providers, donors, the augmenting step; for a "-" every member that
  // holds the item) that changes nothing else; only then the bundle.
  const others = items.some(
    (it) => it !== item && (it.itemClass === 'option' || it.itemClass === 'label')
  );
  // With no other option or label item the two "+" passes are the same: run one.
  // (A "-" always runs the clean pass: it is the one that moves a model to a sibling.)
  const result = (others || action === 'remove' ? run({ ...c, strict: true }) : null) ?? run(c);
  return result === null ? state : normalizeTypeState(unit, result, type);
};

/**
 * One item "+" or "-" on a multi-model type (design section 3.5), or `state` itself when the click
 * is not possible: an unknown type or item, a one-model type (use `changeTypeWargear`), an item
 * nothing can change (`fixed`, `default`), or a limit it would break. The type's model count
 * never changes. Never throws.
 */
export const changeTypeItem = (
  unit: Unit,
  state: TypeState,
  typeId: string,
  itemKey: string,
  action: 'add' | 'remove'
): TypeState => {
  if (action !== 'add' && action !== 'remove') return state;
  const type = findModelType(unit, typeId);
  if (type === undefined || isSingleModel(unit, type)) return state;
  const items = buildItems(unit, type);
  const item = items.find((it) => it.key === itemKey);
  return item === undefined ? state : applyItem(unit, state, type, items, item, action);
};

// ---------------------------------------------------------------------------
// The header counter
// ---------------------------------------------------------------------------

/**
 * The header "+" / "-" of a type (`delta` 1 or -1), or `state` itself when nothing changes.
 * "+" goes to the first plain member (tier-priority order) whose bound allows it, "-" comes off
 * the last plain member above its effective minimum that carries no variant (so the total
 * never drops below what the items need). The unit minimum, the tier ceiling and the members'
 * effective bounds are those of `applyModelGroupDelta`. A type with no plain member (a one-model
 * type that must choose a weapon) uses its first member. A click that would put a count
 * further over a limit is refused (a "-" from 10 models with two Sternguard special weapons).
 * On a unit above its size a "-" that finds no such model takes a swapped one, and a `fixed` or
 * one-model type at its number refuses "+".
 */
export const changeTypeCount = (
  unit: Unit,
  state: TypeState,
  typeId: string,
  delta: number
): TypeState => {
  if (delta !== 1 && delta !== -1) return state;
  const type = findModelType(unit, typeId);
  if (type === undefined) return state;
  return applyCount(unit, state, type, delta);
};

const applyCount = (
  unit: Unit,
  state: TypeState,
  type: ModelType,
  delta: 1 | -1,
  items: ItemModel[] = buildItems(unit, type)
): TypeState => {
  // A fixed or one-model type never grows past its number, whatever room the unit and its groups leave.
  const kind = delta > 0 ? getModelTypeKind(unit, type) : undefined;
  if (kind === 'fixed' || kind === 'oneModel') {
    const held = type.members.reduce((sum, m) => sum + modelsOf(state.composition, m.id), 0);
    if (held >= getModelTypeTotals(unit, type).max) return state;
  }
  const start = pruneStale(state, type);
  const priority = getMemberPriority(unit, type);
  const plain = priority.filter(isPlainMember);
  const carriers = new Set<string>();
  items.forEach((item) =>
    item.providers.forEach((p) => {
      if (p.kind === 'move') carriers.add(p.member.id);
    })
  );
  const candidates = plain.length === 0 ? [priority[0]] : delta > 0 ? plain : plain.reverse();
  const judge = judgeFor(unit, start);
  const tryMember = (member: ModelGroup): TypeState | null => {
    const composition = applyModelGroupDelta(asUnit(unit, start), member, delta);
    if (composition[member.id] === start.composition[member.id]) return null;
    const next = normalizeTypeState(unit, { composition, wargear: start.wargear }, type);
    return passes(judge, next, !isPlainMember(member)) ? next : null;
  };
  for (let i = 0; i < candidates.length; i += 1) {
    const member = candidates[i];
    if (delta < 0 && carriers.has(member.id) && member !== getBaseMember(unit, type)) continue;
    const next = tryMember(member);
    if (next !== null) return next;
  }
  // A saved unit above its size may hold nothing but swapped models, with no "Remove" that can
  // move one back: there "-" takes a swapped model itself, so the unit can always come down.
  if (delta < 0 && isOverSize(unit, start.composition)) {
    const swapped = [...priority].reverse().filter((m) => carriers.has(m.id));
    for (let i = 0; i < swapped.length; i += 1) {
      const next = tryMember(swapped[i]);
      if (next !== null) return next;
    }
  }
  return state;
};

/** Whether the unit holds more models than its largest priced tier. */
const isOverSize = (unit: Unit, composition: Record<string, number>): boolean => {
  const ceiling = getUnitModelCeiling(unit);
  return (
    ceiling !== undefined && Object.values(composition).reduce((sum, n) => sum + n, 0) > ceiling
  );
};

// ---------------------------------------------------------------------------
// One-model types
// ---------------------------------------------------------------------------

/**
 * A pick on a one-model type's ModelGroup: exactly what `changeWargear` returns for that group,
 * as on today's screen (design section 4, "a cascade is warned, not prevented"; section 10). A
 * pick that takes another choice's maximum to 0 (a Sternguard Sergeant's combi-weapon while a
 * melee pick is held) or makes a choice required that is not yet picked (a conditional minimum)
 * is taken and the warnings say so; only `changeWargear`'s own limits refuse. The type's stale
 * picks are pruned first (design section 3.5). `state` itself when refused.
 */
export const changeTypeWargear = (
  unit: Unit,
  state: TypeState,
  typeId: string,
  optionId: string,
  action: WargearAction
): TypeState => {
  const type = findModelType(unit, typeId);
  if (type === undefined || !isSingleModel(unit, type)) return state;
  const start = pruneStale(state, type);
  const next = changeWargear(
    unit,
    start.composition,
    start.wargear,
    type.members[0].id,
    optionId,
    action
  );
  if (sameWargear(next, start.wargear)) return state;
  return normalizeTypeState(unit, { composition: start.composition, wargear: next }, type);
};

// ---------------------------------------------------------------------------
// The view
// ---------------------------------------------------------------------------

/** Whether an option provider can never be used now (its group or the option itself allows 0). */
const hiddenProvider = (unit: Unit, ctx: LimitContext, p: ItemProvider): boolean => {
  if (p.kind !== 'option') return false;
  const group = (p.member.wargearGroups ?? []).find((g) => g.id === p.option.groupId);
  const groupMax =
    group === undefined ? undefined : effectiveGroupBounds(unit, p.member.id, group.id, ctx)?.max;
  if (group !== undefined && group.max === 0 && groupMax === 0) return true;
  return effectiveOptionLimits(unit, p.member.id, p.option.id, ctx)?.max === 0;
};

const itemCounts = (unit: Unit, s: TypeState, items: ItemModel[]): number[] => {
  const effective = effectiveWargear(unit, s.composition, s.wargear);
  return items.map((it) => countItem(it, s.composition, effective));
};

/** The count changes of the option and label items (but `self`) between two states of the type. */
const effectsBetween = (
  unit: Unit,
  items: ItemModel[],
  before: number[],
  after: TypeState,
  self?: ItemModel
): ItemEffect[] => {
  const now = itemCounts(unit, after, items);
  const effects: ItemEffect[] = [];
  items.forEach((it, i) => {
    if (it === self || (it.itemClass !== 'option' && it.itemClass !== 'label')) return;
    if (now[i] !== before[i])
      effects.push({ key: it.key, name: it.name, delta: now[i] - before[i] });
  });
  return effects;
};

const typeViewOf = (
  unit: Unit,
  state: TypeState,
  type: ModelType,
  groupViews: Map<string, WargearGroupView[]>
): TypeView => {
  const kind = getModelTypeKind(unit, type);
  const single = isSingleModel(unit, type);
  const items = buildItems(unit, type);
  const effective = effectiveWargear(unit, state.composition, state.wargear);
  const itemViews: TypeItemView[] = [];
  const before = items.map((it) => countItem(it, state.composition, effective));
  items.forEach((item) => {
    const price = getItemPrice(unit, item.key);
    // A one-model type's picks show in its groups, so its rows are what no pick changes: the fixed
    // items, and the equipped copies of a paid item that a group offers too (they are charged,
    // and an untaken choice does not show them). Such a row counts equipped copies only.
    const equippedRow = single && item.itemClass !== 'fixed';
    if (
      equippedRow &&
      (unit.crucible === true || price === undefined || item.equippedBy.length === 0)
    ) {
      return;
    }
    const counted = equippedRow ? { ...item, options: [] } : item;
    const count = countItem(counted, state.composition, effective);
    if (
      count === 0 &&
      item.providers.length > 0 &&
      item.providers.every((p) =>
        hiddenProvider(unit, { composition: state.composition, wargear: effective }, p)
      )
    ) {
      return;
    }
    const click = (action: 'add' | 'remove'): { ok: boolean; effects: ItemEffect[] } => {
      if (single) return { ok: false, effects: [] };
      const next = applyItem(unit, state, type, items, item, action);
      if (next === state) return { ok: false, effects: [] };
      return { ok: true, effects: effectsBetween(unit, items, before, next, item) };
    };
    const add = click('add');
    const remove = click('remove');
    itemViews.push({
      key: item.key,
      name: item.name,
      count,
      itemClass: equippedRow ? 'fixed' : item.itemClass,
      canAdd: add.ok,
      canRemove: remove.ok,
      addEffects: add.effects,
      removeEffects: remove.effects,
      ...(price === undefined ? {} : { points: price }),
    });
  });
  const models = type.members.reduce((sum, m) => sum + modelsOf(state.composition, m.id), 0);
  const up = applyCount(unit, state, type, 1, items);
  const down = applyCount(unit, state, type, -1, items);
  const view: TypeView = {
    id: type.id,
    name: type.name,
    kind,
    memberIds: type.members.map((m) => m.id),
    models,
    showsCounter:
      kind === 'pool' ||
      ((kind === 'fixed' || kind === 'oneModel') && models > getModelTypeTotals(unit, type).max),
    canIncrease: up !== state,
    canDecrease: down !== state,
    increaseEffects: up === state ? [] : effectsBetween(unit, items, before, up),
    decreaseEffects: down === state ? [] : effectsBetween(unit, items, before, down),
    items: itemViews,
  };
  if (single) {
    const member = type.members[0];
    const models = modelsOf(state.composition, member.id);
    const raw = groupViews.get(member.id) ?? [];
    view.groups = raw.map((group) => ({
      ...group,
      options: group.options.map((option) => {
        const selecting = group.kind === 'select';
        const changes = (action: WargearAction): boolean =>
          changeTypeWargear(unit, state, type.id, option.id, action) !== state;
        return {
          ...option,
          canAdd: models > 0 && changes(selecting ? 'select' : 'add'),
          canRemove: models > 0 && changes('remove'),
        };
      }),
    }));
  }
  return view;
};

/**
 * The unit screen as data: one view per model type, in data order, for the state `composition`
 * + `picks` (a normalised composition and the stored picks). Types with no models now are
 * included (an optional single, shown off). Units without `modelGroups` have none. With `typeId`,
 * only that type's view (a screen that draws one block, or a test that walks one type).
 */
export const getTypeViews = (
  unit: Unit,
  composition: Record<string, number>,
  picks: WargearCounts | undefined,
  typeId?: string
): TypeView[] => {
  const state: TypeState = { composition, wargear: picks };
  const groupViews = new Map<string, WargearGroupView[]>();
  getWargearView(unit, composition, picks).forEach((v) => groupViews.set(v.id, v.groups));
  return getModelTypes(unit)
    .filter((type) => typeId === undefined || type.id === typeId)
    .map((type) => typeViewOf(unit, state, type, groupViews));
};
