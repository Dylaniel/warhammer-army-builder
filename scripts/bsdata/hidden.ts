/**
 * BSData's `hidden`: can a node (entry, group, link, profile, rule, infoGroup) be visible for
 * a datasheet, with no detachment chosen and no other army state? No side effects, so tests
 * can import it.
 *
 * The answer has three values. A node starts from its `hidden` attribute; every modifier that
 * sets `hidden`, with the conditions of the modifierGroups around it, is applied in order:
 *  - `instanceOf` / `notInstanceOf` compare with the faction's catalogue (`primary-catalogue`),
 *    the force (`force`: the plain army roster) or the entries on the path to the node;
 *  - counts with scope `force` or `roster` are 0: nothing is chosen;
 *  - counts of the unit's own picks, and anything else not listed, are unknown;
 *  - so is an `instanceOf` naming a category that one of the unit's picks can add.
 */

import { attr, listOf } from './common';
import type { XmlNode } from './common';

/** `undefined` is unknown: it cannot be decided without the player's choices. */
export type Tri = boolean | undefined;

/** One entry or group on the way from the datasheet down to the node being judged. */
export interface PathStep {
  /** Ids of the entry or group and of the link it is reached through. */
  ids: string[];
  categories: string[];
  /** Categories a pick may add, so an `instanceOf` naming one cannot be decided. */
  addedCategories: string[];
  /** BSData's `type` ('unit', 'model', 'upgrade'); a group has none. */
  type?: string;
  /** A selectionEntry. A group is no selection, so scope `parent` looks past it. */
  isEntry: boolean;
}

export interface Forces {
  /** Ids of the game system's force entries. */
  ids: ReadonlySet<string>;
  /** The force an army is built in when nothing special is chosen. */
  chosen?: string;
}

export interface Scene {
  /** Left out when the node is judged for no datasheet in particular: the catalogue is then unknown. */
  catalogueId?: string;
  /** The datasheet first; the entry that holds the node last. */
  path: PathStep[];
  forces: Forces;
}

export interface HiddenResult {
  state: Tri;
  /** When hidden: the conditions that decided it. Empty for a plain `hidden="true"`. */
  deciding: XmlNode[];
  /** True when `deciding` are conditions that would have shown the node, none of which holds. */
  unless: boolean;
  /**
   * When unknown: the conditions that could not be decided. A holder with `repeats` or
   * `localConditionGroups` stands here itself.
   */
  unknown: XmlNode[];
}

const OPS: { [type: string]: (count: number, value: number) => boolean } = {
  atLeast: (count, value) => count >= value,
  atMost: (count, value) => count <= value,
  greaterThan: (count, value) => count > value,
  lessThan: (count, value) => count < value,
  equalTo: (count, value) => count === value,
  notEqualTo: (count, value) => count !== value,
};

/** The steps of the path a scope speaks about; undefined when it names none of them. */
const stepsOf = (scope: string, path: PathStep[]): PathStep[] | undefined => {
  if (scope === 'ancestor') return path;
  if (scope === 'self') return path.slice(-1);
  if (scope === 'root-entry') return path.slice(0, 1);
  if (scope === 'parent') {
    const above = path.slice(0, -1);
    let from = above.length - 1;
    while (from > 0 && !above[from].isEntry) from -= 1;
    return above.slice(Math.max(from, 0));
  }
  const wanted = scope === 'model-or-unit' ? ['model', 'unit'] : [scope];
  for (let i = path.length - 1; i >= 0; i -= 1) {
    const type = path[i].type;
    if ((type !== undefined && wanted.indexOf(type) !== -1) || path[i].ids.indexOf(scope) !== -1) return [path[i]];
  }
  return undefined;
};

const matches = (childId: string, step: PathStep): Tri => {
  if (childId === 'unit' || childId === 'model' || childId === 'upgrade') return step.type === childId;
  if (step.ids.indexOf(childId) !== -1 || step.categories.indexOf(childId) !== -1) return true;
  return step.addedCategories.indexOf(childId) !== -1 ? undefined : false;
};

const memberOf = (scope: string, childId: string | undefined, scene: Scene): Tri => {
  if (childId === undefined || childId === 'any') return undefined;
  if (scope === 'primary-catalogue') {
    return scene.catalogueId === undefined ? undefined : childId === scene.catalogueId;
  }
  if (scope === 'force') return scene.forces.ids.has(childId) ? childId === scene.forces.chosen : undefined;
  if (scope === 'roster') return undefined;
  const steps = stepsOf(scope, scene.path);
  // A scope that reaches no step (`parent` of the datasheet itself) is not known.
  if (steps === undefined || steps.length === 0) return undefined;
  const results = steps.map((step) => matches(childId, step));
  if (results.indexOf(true) !== -1) return true;
  return results.indexOf(undefined) !== -1 ? undefined : false;
};

export const conditionState = (condition: XmlNode, scene: Scene): Tri => {
  const type = attr(condition, 'type') ?? '';
  const scope = attr(condition, 'scope') ?? '';
  if (type === 'instanceOf' || type === 'notInstanceOf') {
    const member = memberOf(scope, attr(condition, 'childId'), scene);
    if (member === undefined) return undefined;
    return type === 'instanceOf' ? member : !member;
  }
  const op = OPS[type];
  const field = attr(condition, 'field');
  const value = Number(attr(condition, 'value') ?? NaN);
  if (op === undefined || (scope !== 'force' && scope !== 'roster')) return undefined;
  if ((field !== 'selections' && field !== 'forces') || Number.isNaN(value)) return undefined;
  if (attr(condition, 'percentValue') === 'true') return undefined;
  return op(0, value);
};

interface Leaf {
  condition: XmlNode;
  state: Tri;
}

const combine = (states: Tri[], mode: 'and' | 'or'): Tri => {
  const decisive = mode === 'or';
  if (states.indexOf(decisive) !== -1) return decisive;
  return states.indexOf(undefined) !== -1 ? undefined : !decisive;
};

/** A modifier's, modifierGroup's or conditionGroup's `conditions` and `conditionGroups`. */
const holderState = (holder: XmlNode, mode: 'and' | 'or', scene: Scene, leaves: Leaf[]): Tri => {
  // Not modelled: it could be either. The holder stands as the condition, so that it is reported.
  if (holder.repeats !== undefined || holder.localConditionGroups !== undefined) {
    leaves.push({ condition: holder, state: undefined });
    return undefined;
  }
  const states: Tri[] = listOf(holder, 'conditions', 'condition').map((condition) => {
    const state = conditionState(condition, scene);
    leaves.push({ condition, state });
    return state;
  });
  listOf(holder, 'conditionGroups', 'conditionGroup').forEach((group) => {
    states.push(holderState(group, attr(group, 'type') === 'or' ? 'or' : 'and', scene, leaves));
  });
  return states.length === 0 ? true : combine(states, mode);
};

interface Modifier {
  modifier: XmlNode;
  /** The enclosing modifierGroups. */
  groups: XmlNode[];
}

const modifiersOf = (node: XmlNode, groups: XmlNode[] = []): Modifier[] =>
  listOf(node, 'modifierGroups', 'modifierGroup').reduce<Modifier[]>(
    (out, group) => out.concat(modifiersOf(group, groups.concat([group]))),
    listOf(node, 'modifiers', 'modifier').map((modifier) => ({ modifier, groups }))
  );

/** A modifier's own conditions AND those of the groups around it. */
const modifierState = ({ modifier, groups }: Modifier, scene: Scene, leaves: Leaf[]): Tri =>
  combine(
    groups.concat([modifier]).map((holder) => holderState(holder, 'and', scene, leaves)),
    'and'
  );

/** The categories a node's modifiers add, leaving out those whose conditions cannot hold. */
export const categoryAdds = (node: XmlNode, scene: Scene): string[] =>
  modifiersOf(node)
    .filter((m) => attr(m.modifier, 'field') === 'category' && /^(add|set-primary)$/.test(attr(m.modifier, 'type') ?? ''))
    .filter((m) => modifierState(m, scene, []) !== false)
    .map((m) => attr(m.modifier, 'value'))
    .filter((value): value is string => value !== undefined);

export const hiddenState = (node: XmlNode, scene: Scene): HiddenResult => {
  let state: Tri = attr(node, 'hidden') === 'true';
  let deciding: XmlNode[] = [];
  let unless = false;
  const unknown: XmlNode[] = [];
  const unmet: XmlNode[] = [];

  const setsHidden = modifiersOf(node).filter(
    (m) => attr(m.modifier, 'type') === 'set' && attr(m.modifier, 'field') === 'hidden'
  );
  setsHidden.forEach((modifier) => {
    const to = attr(modifier.modifier, 'value') === 'true';
    const leaves: Leaf[] = [];
    const holds = modifierState(modifier, scene, leaves);
    if (holds === true) {
      state = to;
      deciding = to ? leaves.filter((l) => l.state === true).map((l) => l.condition) : [];
    } else if (holds === undefined) {
      leaves.filter((l) => l.state === undefined).forEach((l) => unknown.push(l.condition));
      if (state !== to) state = undefined;
    } else if (!to) {
      leaves.filter((l) => l.state === false).forEach((l) => unmet.push(l.condition));
    }
  });

  if (state === true && deciding.length === 0 && unmet.length > 0) {
    deciding = unmet;
    unless = true;
  }
  return { state, deciding: state === true ? deciding : [], unless, unknown: state === undefined ? unknown : [] };
};
