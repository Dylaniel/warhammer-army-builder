import { readdirSync, readFileSync } from 'fs';
import { join } from 'path';
import { describe, expect, it } from 'vitest';

import type { Unit } from '@/types/army';
import { getModelTypes, isPlainMember } from './modelTypes';
import { sanitizeWargear } from './storedArmyShape';
import {
  applyTypeCountChange,
  applyTypeItemChange,
  applyTypeWargearChange,
  getUnitTypeView,
  getUnitTypeWarnings,
} from './unitTypeWargear';
import {
  calculateUnitPoints,
  createArmyUnit,
  getUnitMinModels,
  getUnitModelCeiling,
  normalizeModelGroupComposition,
} from './unitUtils';
import { getUnitWarnings } from './unitWarnings';

/**
 * The property test of design 8.00 section 3.5: over every real unit (all of `factions-v3`), a
 * seeded random walk of type actions from the default state, with the invariants checked after
 * every step. Deterministic: the seed is the unit's file, id and position.
 */

const DATA = join(process.cwd(), 'src', 'data', 'factions-v3');
const STEPS_PER_UNIT = 25;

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

/** A warning without its numbers, so a count that changed is still the same warning. */
const mask = (warning: string): string => warning.replace(/ \(\d+ more\)/, '').replace(/\d+/g, 'N');

const newOnes = (before: string[], after: string[]): string[] => {
  const known = new Set(before.map(mask));
  return after.filter((w) => !known.has(mask(w)));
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

interface Coverage {
  units: number;
  steps: number;
  refused: number;
  accepted: number;
  header: number;
  item: number;
  oneModel: number;
  skipped: string[];
}

describe('type actions over every real unit (random walks)', () => {
  it('keeps every invariant of the type layer for all units of factions-v3', () => {
    const coverage: Coverage = {
      units: 0,
      steps: 0,
      refused: 0,
      accepted: 0,
      header: 0,
      item: 0,
      oneModel: 0,
      skipped: [],
    };
    const failures: string[] = [];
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
          const startPoints = unit.totalPoints;
          const min = getUnitMinModels(unit);
          const ceiling = getUnitModelCeiling(unit);

          for (let step = 1; step <= STEPS_PER_UNIT; step += 1) {
            const views = getUnitTypeView(unit);
            const view = pick(views);
            const before = unit;
            const beforeTotals = typeTotals(unit);
            let kind: 'header' | 'item' | 'oneModel';
            let flag: boolean;
            let after: Unit;
            let delta = 0;
            let what = '';
            let removedRequired = false;
            const single = view.groups !== undefined;
            const roll = random();
            if (roll < 0.3 || (single && view.groups?.length === 0)) {
              kind = 'header';
              delta = random() < 0.5 ? 1 : -1;
              flag = delta > 0 ? view.canIncrease : view.canDecrease;
              after = applyTypeCountChange(unit, view.id, delta);
            } else if (single) {
              kind = 'oneModel';
              const group = pick(view.groups ?? []);
              const option = pick(group.options);
              const action = pick(
                group.kind === 'select'
                  ? (['select', 'remove'] as const)
                  : (['add', 'remove'] as const)
              );
              flag = action === 'remove' ? option.canRemove : option.canAdd;
              removedRequired = action === 'remove';
              what = `${action} ${option.id}`;
              after = applyTypeWargearChange(unit, view.id, option.id, action);
            } else if (view.items.length > 0) {
              kind = 'item';
              const item = pick(view.items);
              const action = random() < 0.55 ? 'add' : 'remove';
              flag = action === 'add' ? item.canAdd : item.canRemove;
              what = `${action} ${item.key}`;
              after = applyTypeItemChange(unit, view.id, item.key, action);
            } else {
              continue;
            }
            coverage.steps += 1;
            coverage[kind] += 1;
            const changed = after !== before;
            if (changed !== flag) fail(unit, step, `${kind}: flag ${flag} but changed ${changed}`);
            if (!changed) {
              coverage.refused += 1;
              continue;
            }
            coverage.accepted += 1;
            unit = after;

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
            if (kind !== 'header') {
              if (JSON.stringify(afterTotals) !== JSON.stringify(beforeTotals)) {
                fail(unit, step, `${kind} changed a type total`);
              }
              if (unit.totalPoints !== before.totalPoints) fail(unit, step, 'price changed');
            } else {
              const types = Object.keys(beforeTotals);
              types.forEach((id) => {
                const d = afterTotals[id] - beforeTotals[id];
                if (id === view.id ? d !== delta : d !== 0) {
                  fail(unit, step, `header on ${view.id}: type ${id} changed by ${d}`);
                }
              });
            }

            // No new over-limit warning, by the per-group engine's own warnings.
            const added = newOnes(getUnitWarnings(before), getUnitWarnings(unit));
            const addedChoose = added.filter((w) => w.startsWith('Choose'));
            const addedLimit = added.filter((w) => !w.startsWith('Choose'));
            if (addedLimit.length > 0) fail(unit, step, `new warning ${addedLimit[0]}`);
            if (addedChoose.length > 0) {
              const grew = Object.keys(unit.composition ?? {}).filter(
                (id) => (unit.composition?.[id] ?? 0) > (before.composition?.[id] ?? 0)
              );
              const needsChoice =
                kind === 'header' &&
                delta > 0 &&
                grew.some((id) => !isPlainMember((unit.modelGroups ?? {})[id]));
              if (!needsChoice && !(kind === 'oneModel' && removedRequired)) {
                fail(
                  unit,
                  step,
                  `new warning ${addedChoose[0]} [${kind} on ${view.id} ${view.kind} delta ${delta}] ${what} BEFORE ${JSON.stringify(before.composition)} ${JSON.stringify(before.wargear)} AFTER ${JSON.stringify(unit.composition)} ${JSON.stringify(unit.wargear)}`
                );
              }
            }

            // The type warnings are the same rules in other words.
            const afterOld = getUnitWarnings(unit);
            const afterNew = getUnitTypeWarnings(unit);
            const limitsOld = afterOld.filter((w) => !w.startsWith('Choose')).length;
            const limitsNew = afterNew.filter((w) => !w.startsWith('Choose')).length;
            if (limitsOld !== limitsNew)
              fail(unit, step, 'type warnings differ from unit warnings');
            if (
              afterOld.some((w) => w.startsWith('Choose')) !==
              afterNew.some((w) => w.startsWith('Choose'))
            ) {
              fail(unit, step, 'choose warnings differ');
            }
          }
          if (unit.totalPoints !== startPoints && unit.wargear === undefined) {
            // Header clicks may reprice; nothing to check without picks.
          }
        });
      });

    // eslint-disable-next-line no-console
    console.log(`type walk coverage: ${JSON.stringify(coverage)}`);
    expect(failures).toEqual([]);
    expect(coverage.units).toBe(1653);
    expect(coverage.skipped).toEqual([]);
    expect(coverage.accepted).toBeGreaterThan(5000);
  }, 300_000); // The 5 s default would be far too tight on a loaded machine. // Real-data test: 1,653 units x 25 steps, each with the whole view built before the click.
});
