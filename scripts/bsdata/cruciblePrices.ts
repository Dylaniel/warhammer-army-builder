/**
 * What a [Crucible] character's picks cost (task 20.20), from BSData's costs: the price of each
 * priced pick under its name, and the price of every weapon beyond the free ones. No price is
 * written here. Pure; importable by tests.
 */

import type { WargearOption, WeaponStep } from '../../src/types/army';
import { attr, listOf, resolve } from './common';
import type { SourceIndex, XmlNode } from './common';
import { LEFT_OUT, modifiersOf } from './crucibleRead';
import type { Part, Pick } from './crucibleRead';
import { partsOf } from './crucibleEffects';
import { ownersOf } from './crucibleState';

/** As `itemKeyOf` (`src/utils/itemPrice.ts`), which the parser can't import: tests hold them equal. */
export const priceKey = (name: string): string =>
  name
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, ' ')
    .trim();

const costOf = (index: SourceIndex, part: Part): number =>
  ownersOf(part)
    .flatMap((owner) => listOf(owner, 'costs', 'cost'))
    .filter((cost) => attr(cost, 'typeId') === index.ptsTypeId)
    .reduce((sum, cost) => sum + Number(attr(cost, 'value') ?? 0), 0);

/** A cost further down than the pick itself would be lost: it fails the run. */
const refuseNestedCosts = (index: SourceIndex, part: Part, context: string, depth = 0): void => {
  ownersOf(part).forEach((owner) => {
    const children: Part[] = [
      ...listOf(owner, 'selectionEntries', 'selectionEntry').map((node) => ({ node })),
      ...listOf(owner, 'selectionEntryGroups', 'selectionEntryGroup').map((node) => ({ node })),
      ...listOf(owner, 'entryLinks', 'entryLink').flatMap((link) => {
        const node = resolve(index, attr(link, 'targetId'));
        return node === undefined ? [] : [{ node, link }];
      }),
    ];
    children
      .filter((child) => !ownersOf(child).some((o) => LEFT_OUT.includes(attr(o, 'name') ?? '')))
      .forEach((child) => {
        if (costOf(index, child) !== 0) throw new Error(context + ': a cost inside a pick is not read');
        if (depth < 3) refuseNestedCosts(index, child, context, depth + 1);
      });
  });
};

/** The pick's price, the same everywhere BSData lists it; 0 is free. */
export const priceOf = (index: SourceIndex, pick: Pick, context: string): number => {
  // A borrowed entry's price is another datasheet's.
  if (pick.sources.length === 0) return 0;
  const parts = partsOf(pick);
  parts.forEach((part) => refuseNestedCosts(index, part, context + ': ' + pick.name));
  const prices = Array.from(new Set(parts.map((part) => costOf(index, part))));
  if (prices.length > 1) throw new Error(context + ': ' + pick.name + ' has two prices');
  return prices[0];
};

/**
 * `Unit.wargearPoints` from the priced picks. One name for two different picks fails the run:
 * the app prices an item by its name alone.
 */
export const wargearPointsOf = (
  priced: { option: WargearOption; points: number }[],
  context: string
): Record<string, number> => {
  const out: Record<string, number> = {};
  const owners = new Map<string, Set<string>>();
  priced.forEach(({ option, points }) => {
    const key = priceKey(option.name ?? option.id);
    owners.set(key, (owners.get(key) ?? new Set<string>()).add(option.id));
    if (points === 0) return;
    if (out[key] !== undefined && out[key] !== points) throw new Error(context + ': two prices for ' + option.id);
    out[key] = points;
  });
  Object.keys(out).forEach((key) => {
    if ((owners.get(key)?.size ?? 0) > 1) throw new Error(context + ': a priced name used twice: ' + key);
  });
  return out;
};

/** One change of the price with the number of weapons: at `at` or more, once or once per weapon. */
interface CostStep {
  at: number;
  amount: number;
  perWeapon: boolean;
}

const stepsOf = (index: SourceIndex, node: XmlNode, context: string): CostStep[] =>
  modifiersOf(node)
    .filter((modifier) => attr(modifier.node, 'field') === index.ptsTypeId)
    .map((modifier) => {
      const unread = (): Error => new Error(context + ': price of further weapons not read');
      const conditions = modifier.owners.flatMap((owner) =>
        listOf(owner, 'conditions', 'condition').concat(
          listOf(owner, 'conditionGroups', 'conditionGroup').flatMap((group) => listOf(group, 'conditions', 'condition'))
        )
      );
      const condition = conditions[0];
      const counted = condition === undefined ? undefined : resolve(index, attr(condition, 'childId'));
      const type = attr(modifier.node, 'type');
      const comparison = condition === undefined ? undefined : attr(condition, 'type');
      if (
        conditions.length !== 1 ||
        counted === undefined ||
        !/^weapons$/i.test(attr(counted, 'name') ?? '') ||
        (comparison !== 'atLeast' && comparison !== 'greaterThan') ||
        (type !== 'increment' && type !== 'decrement')
      ) {
        throw unread();
      }
      const repeats = modifier.owners.flatMap((owner) => listOf(owner, 'repeats', 'repeat'));
      if (repeats.some((r) => attr(r, 'repeats') !== '1' || Number(attr(r, 'value')) !== 1)) throw unread();
      const value = Number(attr(modifier.node, 'value'));
      return {
        at: Number(attr(condition, 'value')) + (comparison === 'greaterThan' ? 1 : 0),
        amount: type === 'increment' ? value : -value,
        perWeapon: repeats.length > 0,
      };
    });

/**
 * BSData's price per further weapon, from the modifiers of the cost on the datasheet or its model
 * that count its weapons: how many are free and what each further one adds. `undefined` where
 * there is none. A price that isn't the same for every further weapon fails the run.
 */
export const readWeaponStep = (
  index: SourceIndex,
  nodes: XmlNode[],
  context: string
): { free: number; points: number } | undefined => {
  const steps = nodes.flatMap((node) => stepsOf(index, node, context));
  if (steps.length === 0) return undefined;
  const cost = (weapons: number): number =>
    steps
      .filter((step) => weapons >= step.at)
      .reduce((sum, step) => sum + step.amount * (step.perWeapon ? weapons : 1), 0);
  const free = Math.min(...steps.map((step) => step.at)) - 1;
  const points = cost(free + 1);
  // BSData lists the thresholds only as far as a model can reach.
  const last = Math.max(...steps.map((step) => step.at), ...(steps.some((s) => s.perWeapon) ? [free + 6] : []));
  for (let weapons = free + 1; weapons <= last; weapons += 1) {
    if (points <= 0 || cost(weapons) !== points * (weapons - free)) {
      throw new Error(context + ': further weapons cost different amounts');
    }
  }
  return { free, points };
};

/** The groups whose weapons count towards the free ones: the ones print's lists fill. */
export const STEP_GROUPS: readonly string[] = ['ranged-weapons', 'pistols', 'melee-weapons'];

export const stepFor = (
  step: { free: number; points: number },
  groupIds: string[]
): WeaponStep | undefined => {
  const counted = groupIds.filter((id) => STEP_GROUPS.some((known) => id === known || id.endsWith('-' + known)));
  return counted.length === 0 ? undefined : { groupIds: counted, free: step.free, points: step.points };
};
