import { readdirSync, readFileSync } from 'fs';
import { join } from 'path';
import { describe, expect, it } from 'vitest';

import type { Unit } from '@/types/army';
import { findModelType, getModelTypes, isPlainMember } from './modelTypes';
import { sanitizeWargear } from './storedArmyShape';
import { collectFindings, introducesUnpicked, introducesViolation } from './typeFindings';
import { buildItems, countItem } from './typeItems';
import type { ItemModel } from './typeItems';
import type { ItemEffect, TypeView } from './typeWargear';
import {
  applyTypeCountChange,
  applyTypeItemChange,
  applyTypeWargearChange,
  getUnitTypeView,
  getUnitTypeWarnings,
} from './unitTypeWargear';
import {
  applyModelGroupDelta,
  calculateUnitPoints,
  createArmyUnit,
  getUnitMinModels,
  getUnitModelCeiling,
  moveModel,
  normalizeModelGroupComposition,
} from './unitUtils';
import { applyWargearChange, getUnitWargearView } from './unitWargear';
import { getUnitWarnings } from './unitWarnings';
import { dropImpossiblePicks, effectiveWargear } from './wargearSelection';
import type { WargearCounts } from './wargearSelection';
import { HAS_REAL_DATA, REAL_DATA_DIR } from './testRealData';

/**
 * The property test of design 8.00 section 3.5: over every real unit (all of `factions-v3`), a
 * seeded random walk of type actions with the invariants checked after every step. About half
 * the units start from a state reached by a few of today's per-group actions (an "old save",
 * which may already carry warnings); the others from the default state. Three in four steps
 * pick among the clicks the view says are enabled, the rest among all clicks, so refusals stay
 * tested. Every refused or bundled item click in a type of up to four members is also searched by brute
 * force for a legal state the greedy provider search missed (design section 11).
 * Deterministic: the seed is the unit's file, id and position.
 */

const DATA = REAL_DATA_DIR;
/** Steps of a walk; units with a type of several loadouts get more, and visit those types more. */
const STEPS_PER_UNIT = 18;
const STEPS_MULTI = 28;
const STEPS_MANY = 40;
/** Share of live steps that leave out the header clicks, to reach states with several variants. */
const SKIP_HEADER = 0.85;
const MULTI_SHARE = 0.8;
/** Share of steps that pick among the enabled clicks. */
const LIVE_SHARE = 0.75;
/** Share of the refused item "+" that get the brute-force search (1 = all of them). */
const SEARCH_SHARE = 1;
/** Candidate states tried per search at most. */
const SEARCH_CAP = 4000;

/** mulberry32: a small seeded generator. */
const rng = (seed: number): (() => number) => {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
};

const hash = (text: string): number => {
  let h = 2166136261;
  for (let i = 0; i < text.length; i += 1) h = Math.imul(h ^ text.charCodeAt(i), 16777619);
  return h >>> 0;
};

const OVER = /(\d+)(?: models| in the unit| chosen)?,? over its limit of (\d+)/;
const UNDER = /(\d+) models, below its minimum of (\d+)/;
const MISSING = / \((\d+) more\)/;

/**
 * How far each limit warning is past its limit (or below its minimum), per warning text with its
 * numbers cut out: a list per text, largest first, so two groups with the same name are two
 * entries and never net out.
 */
const excessOf = (warnings: string[]): Record<string, number[]> => {
  const excess: Record<string, number[]> = {};
  const push = (key: string, value: number): void => {
    (excess[key] = excess[key] ?? []).push(value);
  };
  warnings.forEach((w) => {
    const over = OVER.exec(w);
    const under = UNDER.exec(w);
    if (over !== null) push(w.replace(OVER, '#over'), Number(over[1]) - Number(over[2]));
    else if (under !== null) push(w.replace(UNDER, '#under'), Number(under[2]) - Number(under[1]));
  });
  Object.keys(excess).forEach((key) => excess[key].sort((x, y) => y - x));
  return excess;
};

/** The first limit that is newly violated or further violated than before, or undefined. */
const worsened = (before: string[], after: string[]): string | undefined => {
  const was = excessOf(before);
  const now = excessOf(after);
  return Object.keys(now).find((key) =>
    now[key].some((value, i) => value > 0 && value > ((was[key] ?? [])[i] ?? 0))
  );
};

/** Unpicked choices per "Choose ..." warning (its "(N more)" counted), keyed by the text without it. */
const missingOf = (warnings: string[]): Record<string, number> => {
  const missing: Record<string, number> = {};
  warnings
    .filter((w) => w.startsWith('Choose'))
    .forEach((w) => {
      const n = MISSING.exec(w);
      const key = w.replace(MISSING, '');
      missing[key] = (missing[key] ?? 0) + (n === null ? 1 : Number(n[1]));
    });
  return missing;
};

/** The first choice that is newly unpicked or more unpicked than before, or undefined. */
const moreMissing = (before: string[], after: string[]): string | undefined => {
  const was = missingOf(before);
  const now = missingOf(after);
  return Object.keys(now).find((key) => now[key] > (was[key] ?? 0));
};

/** The count of each option and label item of a type in a unit's state (cheap: no click is run). */
const itemCountsOf = (unit: Unit, typeId: string): Record<string, number> => {
  const type = findModelType(unit, typeId);
  if (type === undefined) return {};
  const composition = normalizeModelGroupComposition(unit, unit.composition);
  const effective = effectiveWargear(unit, composition, unit.wargear);
  const result: Record<string, number> = {};
  buildItems(unit, type).forEach((item) => {
    result[`${item.itemClass}|${item.key}`] = countItem(item, composition, effective);
  });
  return result;
};

const totalOf = (unit: Unit): number =>
  Object.values(normalizeModelGroupComposition(unit, unit.composition)).reduce((a, b) => a + b, 0);

const typeTotals = (unit: Unit): Record<string, number> => {
  const composition = normalizeModelGroupComposition(unit, unit.composition);
  const totals: Record<string, number> = {};
  getModelTypes(unit).forEach((type) => {
    totals[type.id] = type.members.reduce((sum, m) => sum + composition[m.id], 0);
  });
  return totals;
};

type SearchKind = 'refusedAdd' | 'bundledAdd' | 'refusedRemove' | 'bundledRemove';

interface Coverage {
  units: number;
  oldSaveStarts: number;
  steps: number;
  live: number;
  refused: number;
  accepted: number;
  header: number;
  item: number;
  oneModel: number;
  /** Steps on a type with two or more loadout groups. */
  multiSteps: number;
  /** Steps from a state where two or more members besides the first carry models. */
  variantSteps: number;
  itemAdds: number;
  itemRemoves: number;
  /** Accepted item "+" that changed the picks of two or more groups (a re-homed pick). */
  rehomed: number;
  /** Accepted item or header clicks that brought other items along (the bundle fallback). */
  bundledClicks: number;
  /** Accepted item or header clicks that were clean (nothing else changed). */
  cleanClicks: number;
  /** Distinct (unit, type) pairs that needed the bundle in the walks. */
  bundledTypes: number;
  /** The brute-force search by click kind: clicks searched, loose finds, strict misses (failures). */
  search: Record<SearchKind, { searched: number; loose: number; misses: number }>;
  searchCandidates: number;
  searchTruncated: number;
  skipped: string[];
}

// ---------------------------------------------------------------------------
// The brute-force search for what the greedy provider search could miss
// ---------------------------------------------------------------------------

const keyOfState = (composition: Record<string, number>): string =>
  JSON.stringify(
    Object.keys(composition)
      .sort()
      .map((k) => [k, composition[k]])
  );

interface SearchResult {
  candidates: number;
  truncated: boolean;
  loose: string | undefined;
  strict: string | undefined;
}

/**
 * Every state reachable from the unit's by at most two model moves inside the type (each move
 * judged by `moveModel`), with the picks of the members involved set or cleared (current picks,
 * none, the item's own options added or alone, one held pick removed), where the item has one
 * more copy and the same judge passes. A loose miss is any such state; a strict miss is one
 * with exactly one more copy and no other option or label item losing a copy.
 */
const searchForMiss = (
  unit: Unit,
  typeId: string,
  itemKey: string,
  direction: 1 | -1,
  mode: 'refused' | 'bundled'
): SearchResult => {
  const result: SearchResult = {
    candidates: 0,
    truncated: false,
    loose: undefined,
    strict: undefined,
  };
  const type = findModelType(unit, typeId);
  if (type === undefined) return result;
  const items: ItemModel[] = buildItems(unit, type);
  const item = items.find((i) => i.key === itemKey);
  if (item === undefined) return result;

  const comp0 = normalizeModelGroupComposition(unit, unit.composition);
  // The click prunes the picks on the type's empty members first; so does the baseline.
  let picks0: WargearCounts | undefined = unit.wargear;
  if (picks0 !== undefined) {
    const kept: WargearCounts = {};
    const all = picks0;
    Object.keys(all).forEach((id) => {
      const stale = type.members.some((m) => m.id === id && comp0[m.id] === 0);
      if (!stale) kept[id] = all[id];
    });
    picks0 = Object.keys(kept).length > 0 ? kept : undefined;
  }
  const effective0 = effectiveWargear(unit, comp0, picks0);
  const before = collectFindings(unit, comp0, picks0, effective0);
  const count0 = countItem(item, comp0, effective0);
  const others0 = items.map((i) => countItem(i, comp0, effective0));

  // Compositions by at most two moves.
  const comps = new Map<string, Record<string, number>>();
  comps.set(keyOfState(comp0), comp0);
  let frontier: Record<string, number>[] = [comp0];
  for (let round = 0; round < 2; round += 1) {
    const next: Record<string, number>[] = [];
    frontier.forEach((comp) => {
      type.members.forEach((from) => {
        type.members.forEach((to) => {
          if (from === to) return;
          const moved = moveModel(
            { ...unit, composition: comp, wargear: picks0 },
            comp,
            from.id,
            to.id
          );
          if (moved === comp) return;
          const key = keyOfState(moved);
          if (comps.has(key)) return;
          comps.set(key, moved);
          next.push(moved);
        });
      });
    });
    frontier = next;
  }

  const providers = item.options.map((o) => o.member);
  const compList: Record<string, number>[] = [];
  comps.forEach((c) => compList.push(c));

  for (let ci = 0; ci < compList.length; ci += 1) {
    const comp = compList[ci];
    const involved = type.members.filter(
      (m) => comp[m.id] !== comp0[m.id] || providers.indexOf(m) >= 0
    );
    // Candidate pick maps per involved member.
    const options: Record<string, number>[][] = involved.map((m) => {
      const cur: Record<string, number> = { ...(picks0?.[m.id] ?? {}) };
      const seen = new Set<string>();
      const out: Record<string, number>[] = [];
      const add = (map: Record<string, number>): void => {
        const clean: Record<string, number> = {};
        Object.keys(map).forEach((k) => {
          if (map[k] > 0) clean[k] = map[k];
        });
        const key = JSON.stringify(
          Object.keys(clean)
            .sort()
            .map((k) => [k, clean[k]])
        );
        if (!seen.has(key)) {
          seen.add(key);
          out.push(clean);
        }
      };
      add(cur);
      add({});
      item.options
        .filter((o) => o.member === m)
        .forEach(({ option }) => {
          add({ ...cur, [option.id]: (cur[option.id] ?? 0) + 1 });
          add({ [option.id]: 1 });
        });
      Object.keys(cur).forEach((id) => add({ ...cur, [id]: cur[id] - 1 }));
      return out;
    });
    const index: number[] = involved.map(() => 0);
    for (;;) {
      result.candidates += 1;
      if (result.candidates > SEARCH_CAP) {
        result.truncated = true;
        return result;
      }
      const picks: WargearCounts = { ...(picks0 ?? {}) };
      involved.forEach((m, i) => {
        const map = options[i][index[i]];
        if (Object.keys(map).length > 0) picks[m.id] = map;
        else delete picks[m.id];
      });
      const pickState = Object.keys(picks).length > 0 ? picks : undefined;
      const effective = effectiveWargear(unit, comp, pickState);
      const now = countItem(item, comp, effective);
      if (direction > 0 ? now > count0 : now < count0) {
        const after = collectFindings(unit, comp, pickState, effective);
        if (!introducesViolation(before, after) && !introducesUnpicked(before, after)) {
          const description = `${JSON.stringify(comp)} ${JSON.stringify(pickState)}`;
          if (result.loose === undefined) result.loose = description;
          // A clean state: the item moved by exactly one and, for a bundled click or a refused
          // "-", no other option or label item changed; for a refused "+" none lost a copy.
          const cleanOthers = items.every((other, k) => {
            if (other === item || (other.itemClass !== 'option' && other.itemClass !== 'label')) {
              return true;
            }
            const n = countItem(other, comp, effective);
            return mode === 'bundled' || direction < 0 ? n === others0[k] : n >= others0[k];
          });
          if (result.strict === undefined && now === count0 + direction && cleanOthers) {
            result.strict = description;
          }
        }
      }
      // Next combination.
      let pos = involved.length - 1;
      while (pos >= 0) {
        index[pos] += 1;
        if (index[pos] < options[pos].length) break;
        index[pos] = 0;
        pos -= 1;
      }
      if (pos < 0) break;
    }
  }
  return result;
};

// ---------------------------------------------------------------------------
// The walk
// ---------------------------------------------------------------------------

interface Click {
  kind: 'header' | 'item' | 'oneModel';
  flag: boolean;
  what: string;
  delta: number;
  itemKey?: string;
  action?: string;
  optionId?: string;
  /** What the view said this click does to the type's other option and label items. */
  effects: ItemEffect[];
  run: () => Unit;
}

const clicksOf = (unit: Unit, view: TypeView): Click[] => {
  const clicks: Click[] = [];
  [1, -1].forEach((delta) =>
    clicks.push({
      kind: 'header',
      flag: delta > 0 ? view.canIncrease : view.canDecrease,
      what: `header ${delta}`,
      delta,
      effects: delta > 0 ? view.increaseEffects : view.decreaseEffects,
      run: () => applyTypeCountChange(unit, view.id, delta),
    })
  );
  if (view.groups !== undefined) {
    view.groups.forEach((group) =>
      group.options.forEach((option) => {
        const actions = group.kind === 'select' ? ['select', 'remove'] : ['add', 'remove'];
        actions.forEach((action) =>
          clicks.push({
            kind: 'oneModel',
            flag: action === 'remove' ? option.canRemove : option.canAdd,
            what: `${action} ${option.id}`,
            delta: 0,
            effects: [],
            action,
            optionId: option.id,
            run: () =>
              applyTypeWargearChange(
                unit,
                view.id,
                option.id,
                action as 'add' | 'remove' | 'select'
              ),
          })
        );
      })
    );
  } else {
    view.items.forEach((item) =>
      (['add', 'remove'] as const).forEach((action) =>
        clicks.push({
          kind: 'item',
          flag: action === 'add' ? item.canAdd : item.canRemove,
          what: `${action} ${item.key}`,
          delta: 0,
          effects: action === 'add' ? item.addEffects : item.removeEffects,
          itemKey: item.key,
          action,
          run: () => applyTypeItemChange(unit, view.id, item.key, action),
        })
      )
    );
  }
  return clicks;
};

/** A state reached by a few of today's per-group actions, as the screen made them. */
const oldSaveState = (sheet: Unit, random: () => number): Unit => {
  let unit = createArmyUnit(sheet);
  const groups = Object.values(sheet.modelGroups ?? {});
  const actions = 2 + Math.floor(random() * 6);
  for (let i = 0; i < actions; i += 1) {
    if (random() < 0.5) {
      const group = groups[Math.floor(random() * groups.length)];
      const composition = applyModelGroupDelta(unit, group, random() < 0.5 ? 1 : -1);
      const updated: Unit = { ...unit, composition };
      updated.totalPoints = calculateUnitPoints(updated, updated.selectedOptions);
      unit = updated;
    } else {
      const views = getUnitWargearView(unit).filter((v) => v.models > 0 && v.groups.length > 0);
      if (views.length === 0) continue;
      const view = views[Math.floor(random() * views.length)];
      const group = view.groups[Math.floor(random() * view.groups.length)];
      if (group.options.length === 0) continue;
      const option = group.options[Math.floor(random() * group.options.length)];
      const action =
        group.kind === 'select'
          ? random() < 0.8
            ? 'select'
            : 'remove'
          : random() < 0.7
            ? 'add'
            : 'remove';
      unit = applyWargearChange(unit, view.id, option.id, action);
    }
  }
  return unit;
};

describe.runIf(HAS_REAL_DATA)('type actions over every real unit (random walks)', () => {
  it('keeps every invariant of the type layer for all units of factions-v3', () => {
    const coverage: Coverage = {
      units: 0,
      oldSaveStarts: 0,
      steps: 0,
      live: 0,
      refused: 0,
      accepted: 0,
      header: 0,
      item: 0,
      oneModel: 0,
      multiSteps: 0,
      variantSteps: 0,
      itemAdds: 0,
      itemRemoves: 0,
      rehomed: 0,
      bundledClicks: 0,
      cleanClicks: 0,
      bundledTypes: 0,
      search: {
        refusedAdd: { searched: 0, loose: 0, misses: 0 },
        bundledAdd: { searched: 0, loose: 0, misses: 0 },
        refusedRemove: { searched: 0, loose: 0, misses: 0 },
        bundledRemove: { searched: 0, loose: 0, misses: 0 },
      },
      searchCandidates: 0,
      searchTruncated: 0,
      skipped: [],
    };
    const failures: string[] = [];
    const bundled = new Set<string>();
    const fail = (unit: Unit, step: number, what: string): void => {
      if (failures.length < 20) failures.push(`${unit.faction}/${unit.id} step ${step}: ${what}`);
    };

    readdirSync(DATA)
      .filter((f) => f.endsWith('.json'))
      .sort()
      .forEach((file) => {
        const list = JSON.parse(readFileSync(join(DATA, file), 'utf8')) as Unit[];
        list.forEach((sheet, index) => {
          if (sheet.modelGroups === undefined) {
            coverage.skipped.push(`${file}/${sheet.id}: no modelGroups`);
            return;
          }
          coverage.units += 1;
          const random = rng(hash(`${file}|${sheet.id}|${index}`));
          const pick = <T>(items: T[]): T => items[Math.floor(random() * items.length)];
          let unit = createArmyUnit(sheet);
          if (random() < 0.5) {
            unit = oldSaveState(sheet, random);
            coverage.oldSaveStarts += 1;
          }
          const min = getUnitMinModels(unit);
          const ceiling = getUnitModelCeiling(unit);
          const types = getModelTypes(unit);
          const typeIds = types.map((t) => t.id);
          const multiIds = types.filter((t) => t.members.length >= 2).map((t) => t.id);
          const manyMembers = types.some((t) => t.members.length >= 3);
          const steps = manyMembers
            ? STEPS_MANY
            : multiIds.length > 0
              ? STEPS_MULTI
              : STEPS_PER_UNIT;

          for (let step = 1; step <= steps; step += 1) {
            const typeId =
              multiIds.length > 0 && random() < MULTI_SHARE ? pick(multiIds) : pick(typeIds);
            const view = getUnitTypeView(unit, typeId)[0];
            const clicks = clicksOf(unit, view);
            const live0 = clicks.filter((c) => c.flag);
            const noHeader = live0.filter((c) => c.kind !== 'header');
            const enabled = noHeader.length > 0 && random() < SKIP_HEADER ? noHeader : live0;
            const live = enabled.length > 0 && random() < LIVE_SHARE;
            const click = pick(live ? enabled : clicks);
            const before = unit;
            const beforeTotals = typeTotals(unit);
            const beforeWarnings = getUnitWarnings(before);
            const beforeItems = click.kind === 'oneModel' ? {} : itemCountsOf(before, view.id);
            const clickedItem = view.items.find((i) => i.key === click.itemKey);
            if (
              click.kind === 'item' &&
              view.memberIds.length <= 4 &&
              (clickedItem?.itemClass === 'option' || clickedItem?.itemClass === 'label') &&
              (!click.flag || click.effects.length > 0) &&
              random() < SEARCH_SHARE
            ) {
              const mode = click.flag ? 'bundled' : 'refused';
              const direction = click.action === 'add' ? 1 : -1;
              const found = searchForMiss(unit, view.id, click.itemKey as string, direction, mode);
              const bucket = coverage.search[`${mode}${direction > 0 ? 'Add' : 'Remove'}`];
              bucket.searched += 1;
              coverage.searchCandidates += found.candidates;
              if (found.truncated) coverage.searchTruncated += 1;
              if (found.loose !== undefined) bucket.loose += 1;
              if (found.strict !== undefined) {
                bucket.misses += 1;
                fail(
                  unit,
                  step,
                  `greedy miss (${mode}): ${click.what} from ${JSON.stringify(unit.composition)} ${JSON.stringify(unit.wargear)} is reachable at ${found.strict}`
                );
              }
            }
            const after = click.run();
            coverage.steps += 1;
            if (view.memberIds.length >= 2) coverage.multiSteps += 1;
            if (
              view.memberIds.slice(1).filter((id) => (before.composition?.[id] ?? 0) > 0).length >=
              2
            ) {
              coverage.variantSteps += 1;
            }
            if (live) coverage.live += 1;
            coverage[click.kind] += 1;
            const changed = after !== before;
            if (changed !== click.flag) {
              fail(unit, step, `${click.kind}: flag ${click.flag} but changed ${changed}`);
            }
            if (!changed) {
              coverage.refused += 1;
              continue;
            }
            coverage.accepted += 1;
            unit = after;
            if (click.kind !== 'oneModel') {
              // The clicked item moved by exactly one; every other option and label item moved exactly
              // as the view said beforehand (the side effects are all listed, and only those).
              const afterItems = itemCountsOf(unit, view.id);
              const said: Record<string, number> = {};
              click.effects.forEach((e) => {
                said[e.key] = e.delta;
              });
              Object.keys(afterItems).forEach((k) => {
                const [itemClass, key] = [k.slice(0, k.indexOf('|')), k.slice(k.indexOf('|') + 1)];
                const d = afterItems[k] - (beforeItems[k] ?? 0);
                if (click.kind === 'item' && key === click.itemKey) {
                  if (d !== (click.action === 'add' ? 1 : -1))
                    fail(unit, step, `${click.what} changed it by ${d}`);
                } else if (itemClass === 'option' || itemClass === 'label') {
                  if (d !== (said[key] ?? 0))
                    fail(
                      unit,
                      step,
                      `${click.what}: ${key} changed by ${d}, the view said ${said[key] ?? 0}`
                    );
                }
              });
              if (click.kind === 'item' && click.action === 'add') {
                // A "+" only ever brings items along (a "-" may also give a model back its
                // base equipment, so its effects have no fixed sign).
                click.effects.forEach((e) => {
                  if (e.delta <= 0)
                    fail(unit, step, `${click.what}: effect ${e.key} ${e.delta} is not positive`);
                });
              }
              if (click.effects.length > 0) {
                coverage.bundledClicks += 1;
                bundled.add(`${file}/${sheet.id}/${view.id}`);
              } else coverage.cleanClicks += 1;
            }
            if (click.kind === 'item')
              coverage[click.action === 'add' ? 'itemAdds' : 'itemRemoves'] += 1;
            if (click.kind === 'item' && click.action === 'add') {
              const ids = Object.keys(unit.modelGroups ?? {}).filter(
                (id) => JSON.stringify(unit.wargear?.[id]) !== JSON.stringify(before.wargear?.[id])
              );
              if (ids.length >= 2) coverage.rehomed += 1;
            }

            // The stored state is still what the engine accepts.
            const normal = normalizeModelGroupComposition(unit, unit.composition);
            if (JSON.stringify(normal) !== JSON.stringify(unit.composition)) {
              fail(unit, step, `composition not normal: ${JSON.stringify(unit.composition)}`);
            }
            if (unit.wargear !== undefined) {
              const cleaned = sanitizeWargear(unit.wargear);
              if (JSON.stringify(cleaned.wargear) !== JSON.stringify(unit.wargear)) {
                fail(unit, step, 'stored picks not clean');
              }
              if (Object.keys(unit.wargear).length === 0) fail(unit, step, 'empty wargear kept');
            }
            const total = totalOf(unit);
            if (total < min || (ceiling !== undefined && total > ceiling)) {
              fail(unit, step, `total ${total} outside ${min}..${ceiling}`);
            }
            if (unit.totalPoints !== calculateUnitPoints(unit, unit.selectedOptions)) {
              fail(unit, step, 'totalPoints is not the calculated price');
            }

            const afterTotals = typeTotals(unit);
            if (click.kind !== 'header') {
              if (JSON.stringify(afterTotals) !== JSON.stringify(beforeTotals)) {
                fail(unit, step, `${click.kind} changed a type total`);
              }
              // A [Crucible] character's picks have prices of their own (task 20.20), as has a paid
              // item (`wargearPoints`; the price itself is checked above).
              if (
                !sheet.crucible &&
                !sheet.wargearPoints &&
                unit.totalPoints !== before.totalPoints
              )
                fail(unit, step, 'price changed');
            } else {
              Object.keys(beforeTotals).forEach((id) => {
                const d = afterTotals[id] - beforeTotals[id];
                if (id === view.id ? d !== click.delta : d !== 0) {
                  fail(unit, step, `header on ${view.id}: type ${id} changed by ${d}`);
                }
              });
            }

            const afterWarnings = getUnitWarnings(unit);
            if (click.kind === 'oneModel') {
              // A one-model click is exactly today's checkbox on that group; cascades are warned.
              const old = applyWargearChange(
                before,
                view.memberIds[0],
                click.optionId as string,
                click.action as 'add' | 'remove' | 'select'
              );
              // A click on the unit screen also takes off the picks it made impossible (task 20.20).
              const kept = dropImpossiblePicks(
                old,
                unit.composition!,
                before.wargear,
                old.wargear
              ).picks;
              if (JSON.stringify(kept) !== JSON.stringify(unit.wargear)) {
                fail(unit, step, `one-model ${click.what} differs from changeWargear`);
              }
            } else {
              // No limit newly violated or further violated, by the per-group engine's own warnings.
              const worse = worsened(beforeWarnings, afterWarnings);
              if (worse !== undefined) {
                fail(
                  unit,
                  step,
                  `limit worse: ${worse} [${click.what} on ${view.id}] BEFORE ${JSON.stringify(before.composition)} ${JSON.stringify(before.wargear)} AFTER ${JSON.stringify(unit.composition)} ${JSON.stringify(unit.wargear)}`
                );
              }
              const addedChoose = moreMissing(beforeWarnings, afterWarnings);
              if (addedChoose !== undefined) {
                const grew = Object.keys(unit.composition ?? {}).filter(
                  (id) => (unit.composition?.[id] ?? 0) > (before.composition?.[id] ?? 0)
                );
                const needsChoice =
                  click.kind === 'header' &&
                  click.delta > 0 &&
                  grew.some((id) => !isPlainMember((unit.modelGroups ?? {})[id]));
                if (!needsChoice) {
                  fail(
                    unit,
                    step,
                    `more unpicked: ${addedChoose} [${click.what} on ${view.id} ${view.kind}] BEFORE ${JSON.stringify(before.composition)} ${JSON.stringify(before.wargear)} AFTER ${JSON.stringify(unit.composition)} ${JSON.stringify(unit.wargear)}`
                  );
                }
              }
            }

            // The type warnings are the same rules in other words.
            const afterNew = getUnitTypeWarnings(unit);
            const typeChoose = /^(?:Vector \d+: )?Choose/;
            const limitsOld = afterWarnings.filter((w) => !w.startsWith('Choose')).length;
            const limitsNew = afterNew.filter((w) => !typeChoose.test(w)).length;
            if (limitsOld !== limitsNew) {
              fail(unit, step, 'type warnings differ from unit warnings');
            }
            if (
              afterWarnings.some((w) => w.startsWith('Choose')) !==
              afterNew.some((w) => typeChoose.test(w))
            ) {
              fail(unit, step, 'choose warnings differ');
            }
          }
        });
      });

    coverage.bundledTypes = bundled.size;
    // eslint-disable-next-line no-console
    console.log(`type walk coverage: ${JSON.stringify(coverage)}`);
    expect(failures).toEqual([]);
    expect(coverage.units).toBe(1778);
    expect(coverage.skipped).toEqual([]);
    expect(coverage.accepted).toBeGreaterThan(15000);
    // The walks must reach the deep states, not only the easy ones.
    expect(coverage.oldSaveStarts).toBeGreaterThan(700);
    expect(coverage.multiSteps).toBeGreaterThan(6000);
    expect(coverage.variantSteps).toBeGreaterThan(2500);
    expect(coverage.itemAdds).toBeGreaterThan(2000);
    expect(coverage.itemRemoves).toBeGreaterThan(2000);
    (Object.keys(coverage.search) as SearchKind[]).forEach((kind) => {
      expect(coverage.search[kind].searched, kind).toBeGreaterThan(40);
      expect(coverage.search[kind].misses, kind).toBe(0);
    });
    expect(coverage.cleanClicks).toBeGreaterThan(coverage.bundledClicks);
  }, 300_000);
  // The 5 s default would be far too tight on a loaded machine: 1,778 units x 18 to 40 steps, each with
  // a type view built before the click, plus the brute-force search on refused item "+".
});
