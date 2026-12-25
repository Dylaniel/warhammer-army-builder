/**
 * BSData's conditions and modifiers as they stand with some [Crucible] picks held (task 20.20).
 * `crucibleRead.ts` judges what can be picked; this judges what a held pick changes, so a count
 * of anything that is no held pick is 0 (no detachment, no Crusade, nothing else in the army).
 * A condition of another form throws. Pure; importable by tests.
 */

import { attr, listOf } from './common';
import type { SourceIndex, XmlNode } from './common';
import { categoryNames, modifiersOf } from './crucibleRead';
import type { Modifier, Part } from './crucibleRead';

export interface HeldState {
  index: SourceIndex;
  context: string;
  catalogueId: string;
  /** Ids of the datasheet and its model entry. */
  ownIds: Set<string>;
  /** The ids each held pick can be counted by. */
  held: string[][];
  /** The keywords of the datasheet and the held picks, by category id. */
  keywords: Set<string>;
}

export const ownersOf = (part: Part): XmlNode[] => (part.link === undefined ? [part.node] : [part.node, part.link]);

const COUNTS: Record<string, (count: number, value: number) => boolean> = {
  atLeast: (count, value) => count >= value,
  atMost: (count, value) => count <= value,
  greaterThan: (count, value) => count > value,
  lessThan: (count, value) => count < value,
  equalTo: (count, value) => count === value,
  notEqualTo: (count, value) => count !== value,
};

const conditionHolds = (condition: XmlNode, state: HeldState): boolean => {
  const type = attr(condition, 'type') ?? '';
  const child = attr(condition, 'childId') ?? '';
  const held = state.held.filter((ids) => ids.includes(child)).length;
  if (type === 'instanceOf' || type === 'notInstanceOf') {
    let is: boolean;
    if (attr(condition, 'scope') === 'primary-catalogue') is = child === state.catalogueId;
    else if (categoryNames(state.index).has(child)) is = state.keywords.has(child);
    else is = state.ownIds.has(child) || held > 0;
    return type === 'instanceOf' ? is : !is;
  }
  const compare = COUNTS[type];
  const value = Number(attr(condition, 'value'));
  if (compare === undefined || !Number.isFinite(value) || attr(condition, 'percentValue') === 'true') {
    throw new Error(state.context + ': condition not read: ' + [type, attr(condition, 'value'), child].join(' '));
  }
  return compare(held + (state.ownIds.has(child) ? 1 : 0), value);
};

const allHold = (owner: XmlNode, type: 'and' | 'or', state: HeldState): boolean => {
  const results = listOf(owner, 'conditions', 'condition')
    .map((c) => conditionHolds(c, state))
    .concat(
      listOf(owner, 'conditionGroups', 'conditionGroup').map((group) => {
        const kind = attr(group, 'type');
        if (kind !== 'and' && kind !== 'or') {
          throw new Error(state.context + ': condition group not read: ' + String(kind));
        }
        return allHold(group, kind, state);
      })
    );
  return type === 'and' ? results.every(Boolean) : results.some(Boolean);
};

/** Whether the modifier applies in this state. */
export const applies = (modifier: Modifier, state: HeldState): boolean =>
  modifier.owners.every((owner) => {
    if (listOf(owner, 'localConditionGroups', 'localConditionGroup').length > 0) {
      throw new Error(state.context + ': local condition group not read');
    }
    return allHold(owner, 'and', state);
  });

/** The entry's or group's modifiers on one field. */
export const modifiersOn = (part: Part, field: string): Modifier[] =>
  ownersOf(part).flatMap((owner) => modifiersOf(owner).filter((m) => attr(m.node, 'field') === field));

/** Whether BSData hides the node or its link in this state. */
export const hiddenIn = (part: Part, state: HeldState): boolean => {
  let hidden = ownersOf(part).some((owner) => attr(owner, 'hidden') === 'true');
  modifiersOn(part, 'hidden').forEach((modifier) => {
    if (applies(modifier, state)) hidden = attr(modifier.node, 'value') === 'true';
  });
  return hidden;
};
