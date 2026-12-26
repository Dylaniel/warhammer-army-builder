/**
 * Shared wargear groups that a model entry links itself and that are followed although not every
 * entry is a weapon (task 20.10). Only BSData ids and unit names are written here.
 *
 * Why a table and not a rule: BSData links libraries (Enhancements, Specialisms, Chaos Boons) the
 * same way, and nothing in the XML tells a wargear group from a library.
 *
 * `buildWargear` follows a listed group; `attachSharedUnitCaps` then adds the unit-wide cap of an
 * entry marked `sharedUnitCap`, once every model group of the unit exists. A group id that no
 * datasheet links, or a `leftOut` id the group doesn't hold, fails the run. Check the printed
 * datasheet of every unit that links the group before adding one. Pure; importable by tests.
 */

import type { LimitModifier, LimitTest, ModelGroup, WargearOption } from '../../src/types/army';
import { attr, listOf, toNumber } from './common';
import type { XmlNode } from './common';
import { rawModifiersOf } from './limits';

export interface ModelGroupLink {
  /** BSData id of the shared selectionEntryGroup. */
  groupId: string;
  /** BSData ids of entries of the group that print does not give the linking model. */
  leftOut?: readonly string[];
  /**
   * The link's `max` scoped to the unit caps the picks of the whole group over the unit ("1 model
   * in every 3"), not of each option on its own.
   */
  sharedUnitCap?: true;
}

export const MODEL_GROUP_LINKS: readonly ModelGroupLink[] = [
  // Reavers, Ynnari Reavers: Reaver Wargear
  { groupId: 'aa50-13de-17f0-0c47', sharedUnitCap: true },
  // Broadside Battlesuits (the Shas'ui): Drones (0-2)
  { groupId: '8af8-6f80-96ef-6cdf' },
  // XV9 Hazard Battlesuits [Legends]: Drones (0-2), without the Guardian and Missile Drones
  { groupId: 'de95-b481-fb09-1bce', leftOut: ['12f4-d656-7665-eb8c', 'a658-7737-2031-8e07'] },
  // Deathwatch Terminator Squad: Terminator Heavy Weapons
  { groupId: '77ef-f5b6-e6bc-7618' },
  // Deathwatch Terminator Squad [Legends]: Terminator Heavy Weapons
  { groupId: '3fc1-d76f-66f4-931b' },
  // Deathwatch Terminator Squad [Legends]: Terminator Weapons
  { groupId: '96e4-051e-b7c1-76e9' },
];

/** The entries no datasheet linked. */
export const unusedModelGroupLinks = (
  table: readonly ModelGroupLink[],
  used: ReadonlySet<ModelGroupLink>
): ModelGroupLink[] => table.filter((entry) => !used.has(entry));

/**
 * Optional weapons BSData writes as a `selectionEntry` directly on a model entry (a max, no min),
 * outside any group. Such entries are dropped; a listed one is offered as an optional addition,
 * with its limit modifiers (task 21.00). More models have the same form, but each needs its print
 * checked first (task 21.21). An id that is no optional entry of a model fails the run.
 */
export const DIRECT_OPTION_ENTRIES: readonly string[] = [
  // Sanctifiers (Adepta Sororitas): the plasma-gun Missionary's Holy fire
  'cc08-0b4e-b6a2-7f70',
  // Sanctifiers (Agents of the Imperium): the same
  '882e-6343-ba20-3dcb',
];

/** The listed ids no model offered. */
export const unusedDirectOptions = (table: readonly string[], used: ReadonlySet<string>): string[] =>
  table.filter((id) => !used.has(id));

/** The group without its `leftOut` entries. The source is not modified. */
export const withoutLeftOut = (group: XmlNode, entry: ModelGroupLink): XmlNode => {
  const leftOut = entry.leftOut;
  if (leftOut === undefined) return group;
  const copy: XmlNode = { ...group };
  const found = new Set<string>();
  [
    ['entryLinks', 'entryLink'],
    ['selectionEntries', 'selectionEntry'],
  ].forEach(([wrapper, item]) => {
    copy[wrapper] = {
      [item]: listOf(group, wrapper, item).filter((child) => {
        const id = attr(child, 'id');
        if (id === undefined || leftOut.indexOf(id) === -1) return true;
        found.add(id);
        return false;
      }),
    };
  });
  const missing = leftOut.filter((id) => !found.has(id));
  if (missing.length > 0) {
    throw new Error('model group links: wargear group ' + entry.groupId + ' holds no entry ' + missing.join(', '));
  }
  return copy;
};

/** A listed group that was followed for one model entry. */
export interface FollowedLink {
  entry: ModelGroupLink;
  /** The model's entryLink to the group. */
  link: XmlNode;
  /** The emitted choice group's id; absent when the group became none. */
  groupId?: string;
}

/** What `attachSharedUnitCaps` needs of a model group. */
export interface CappedModel {
  group: ModelGroup;
  build: { followed: FollowedLink[] };
}

const OPS: readonly LimitTest['op'][] = ['atLeast', 'atMost', 'greaterThan', 'lessThan', 'equalTo', 'notEqualTo'];

/**
 * The link's cap across the unit, and the modifiers that change it. Only the form in the data is
 * read: one condition that counts the unit's models. Anything else throws.
 */
const unitCapOf = (link: XmlNode, datasheetId: string | undefined): { base: number; modifiers: LimitModifier[] } => {
  const fail = (what: string): never => {
    throw new Error('model group links: link ' + String(attr(link, 'id')) + ': ' + what);
  };
  const isUnit = (scope: string | undefined): boolean => scope === 'unit' || (scope !== undefined && scope === datasheetId);
  const caps = listOf(link, 'constraints', 'constraint').filter(
    (c) => attr(c, 'field') === 'selections' && attr(c, 'type') === 'max' && isUnit(attr(c, 'scope'))
  );
  const base = caps.length === 1 ? toNumber(attr(caps[0], 'value')) : undefined;
  if (base === undefined) return fail('no single cap scoped to the unit');
  const capId = attr(caps[0], 'id');
  const modifiers = rawModifiersOf(link)
    .filter((mod) => mod.field === capId)
    .map((mod): LimitModifier => {
      const value = toNumber(attr(mod.node, 'value'));
      const conditions = listOf(mod.node, 'conditions', 'condition');
      const condition = conditions[0];
      const op = OPS.find((o) => condition !== undefined && o === attr(condition, 'type'));
      const count = condition === undefined ? undefined : toNumber(attr(condition, 'value'));
      const plain =
        mod.groups.length === 0 &&
        conditions.length === 1 &&
        listOf(mod.node, 'conditionGroups', 'conditionGroup').length === 0 &&
        listOf(mod.node, 'repeats', 'repeat').length === 0 &&
        attr(condition, 'field') === 'selections' &&
        attr(condition, 'childId') === 'model' &&
        isUnit(attr(condition, 'scope'));
      if (!plain || value === undefined || op === undefined || count === undefined || (mod.type !== 'increment' && mod.type !== 'decrement')) {
        return fail('a modifier of its cap is not a plain change at a model count');
      }
      return {
        field: 'unitMax',
        op: 'add',
        value: mod.type === 'decrement' ? -value : value,
        when: { count: { kind: 'models' }, op, value: count },
      };
    });
  return { base, modifiers };
};

/**
 * One cap over several options: each option's `unitMax` is the cap less the picks of the other
 * options, in any model group (copies of the option itself are what `unitMax` counts).
 */
export const attachSharedUnitCaps = (models: CappedModel[], datasheetId: string | undefined): void => {
  const capped = new Map<ModelGroupLink, { modelGroupId: string; link: XmlNode; option: WargearOption }[]>();
  models.forEach(({ group, build }) => {
    build.followed.forEach(({ entry, link, groupId }) => {
      if (entry.sharedUnitCap !== true) return;
      if (groupId === undefined) {
        throw new Error('model group links: wargear group ' + entry.groupId + ' became no choice group, so it takes no cap');
      }
      const list = capped.get(entry) || [];
      group.availableOptions
        .filter((option) => option.groupId === groupId)
        .forEach((option) => list.push({ modelGroupId: group.id, link, option }));
      capped.set(entry, list);
    });
  });
  capped.forEach((list) => {
    const refs = list.map((item) => ({ modelGroupId: item.modelGroupId, optionId: item.option.id }));
    list.forEach(({ link, option }) => {
      const { base, modifiers } = unitCapOf(link, datasheetId);
      const others = refs.filter((ref) => ref.optionId !== option.id);
      option.unitMax = base;
      const added: LimitModifier[] = [...modifiers, { field: 'unitMax', op: 'add', value: -1, perCount: { kind: 'option', refs: others } }];
      option.limitModifiers = [...(option.limitModifiers || []), ...added];
    });
  });
};
