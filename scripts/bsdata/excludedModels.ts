/**
 * Model entries BSData puts inside a datasheet that are not models of that unit on the printed
 * datasheet. Only BSData ids and unit names are written here. No side effects, so tests can
 * import it.
 */

import { attr, isNode, listOf } from './common';
import type { XmlNode } from './common';

/** BSData ids of inline model entries left out of their unit. Check the printed datasheet first. */
export const EXCLUDED_MODEL_ENTRIES: readonly string[] = [
  // Canis Rex: the pilot, Sir Hekhtur, is on the table only once the Knight is destroyed and has
  // a datasheet of his own.
  'a41b-81a0-ca89-75c1',
];

/** The two lists an inline entry can sit under, and the list that can hold further groups. */
const ENTRY_LIST = ['selectionEntries', 'selectionEntry'] as const;
const GROUP_LIST = ['selectionEntryGroups', 'selectionEntryGroup'] as const;

/**
 * The datasheet without the listed entries, at any depth of its inline entries and groups. The
 * source is not modified, and is returned as it is when nothing in it is listed. Every id that
 * was left out is added to `used`, so the run can fail on a listed id that matched nothing.
 * An entry reached through an entryLink is not looked for: it counts as not matched.
 */
export const withoutExcludedModels = (
  node: XmlNode,
  used: Set<string>,
  excluded: readonly string[] = EXCLUDED_MODEL_ENTRIES
): XmlNode => {
  let copy: XmlNode | undefined;
  [ENTRY_LIST, GROUP_LIST].forEach(([wrapper, item]) => {
    const children = listOf(node, wrapper, item);
    let changed = false;
    const kept: XmlNode[] = [];
    children.forEach((child) => {
      const id = attr(child, 'id');
      if (item === 'selectionEntry' && attr(child, 'type') === 'model' && id !== undefined && excluded.indexOf(id) !== -1) {
        used.add(id);
        changed = true;
        return;
      }
      const next = withoutExcludedModels(child, used, excluded);
      if (next !== child) changed = true;
      kept.push(next);
    });
    if (!changed) return;
    if (copy === undefined) copy = Object.assign({}, node);
    const holder = node[wrapper];
    copy[wrapper] = Object.assign({}, isNode(holder) ? holder : {}, { [item]: kept });
  });
  return copy === undefined ? node : copy;
};

/** The listed ids no datasheet held. */
export const unusedExcludedModels = (
  used: ReadonlySet<string>,
  excluded: readonly string[] = EXCLUDED_MODEL_ENTRIES
): string[] => excluded.filter((id) => !used.has(id));
