/**
 * Names of the wrapper groups (`selectionEntryGroup`s that nest other groups) a datasheet can
 * reach, for the check that no emitted option is named like one (`validate.ts`). Per datasheet,
 * not for all of BSData: a library can have wrappers called like another unit's real choices
 * (the Daemons weapon library groups weapons by god; a god is also an Allegiance pick). No side
 * effects, so tests can import it.
 */

import { asArray, attr, isNode, listOf, newDiagnostics, resolve } from './common';
import type { SourceIndex, XmlNode } from './common';
import { discoverDatasheets } from './datasheets';

/** True for a group that holds groups of its own. */
const isWrapper = (group: XmlNode): boolean =>
  listOf(group, 'selectionEntryGroups', 'selectionEntryGroup').length > 0;

/** Every wrapper group in every catalogue, reached by a datasheet or not. */
export const allWrapperNames = (index: SourceIndex): Set<string> => {
  const names = new Set<string>();
  const walk = (node: unknown): void => {
    if (Array.isArray(node)) {
      node.forEach(walk);
      return;
    }
    if (!isNode(node)) return;
    const keys = Object.keys(node);
    for (let i = 0; i < keys.length; i += 1) {
      if (keys[i].indexOf('@_') === 0) continue;
      if (keys[i] === 'selectionEntryGroup') {
        const groups = asArray(node[keys[i]]);
        for (let g = 0; g < groups.length; g += 1) {
          const name = attr(groups[g], 'name');
          if (name !== undefined && isWrapper(groups[g])) names.add(name);
        }
      }
      walk(node[keys[i]]);
    }
  };
  index.catalogues.forEach((c) => walk(c.root));
  return names;
};

/**
 * Every wrapper group on the node or below it, following every entryLink (the parser can only
 * emit an option from what a datasheet reaches).
 */
export const wrapperNamesUnder = (index: SourceIndex, root: XmlNode): Set<string> => {
  const names = new Set<string>();
  const followed = new Set<XmlNode>([root]);
  const pending: XmlNode[] = [root];
  const walk = (node: XmlNode): void => {
    const keys = Object.keys(node);
    for (let i = 0; i < keys.length; i += 1) {
      const key = keys[i];
      if (key.indexOf('@_') === 0) continue;
      const children = asArray(node[key]);
      for (let c = 0; c < children.length; c += 1) {
        const child = children[c];
        if (key === 'selectionEntryGroup') {
          const name = attr(child, 'name');
          if (name !== undefined && isWrapper(child)) names.add(name);
        }
        if (key === 'entryLink') {
          const target = resolve(index, attr(child, 'targetId'));
          if (target !== undefined && !followed.has(target)) {
            followed.add(target);
            // A linked group is a group of this datasheet too, so its own name counts.
            const name = attr(target, 'name');
            if (name !== undefined && attr(child, 'type') === 'selectionEntryGroup' && isWrapper(target)) names.add(name);
            pending.push(target);
          }
        }
        if (isNode(child)) walk(child);
      }
    }
  };
  while (pending.length > 0) walk(pending.pop() as XmlNode);
  return names;
};

/**
 * The names to check one parsed unit's options against: those its datasheet reaches. A unit
 * that matches no datasheet of the listed catalogues is checked against every wrapper name, so
 * a renamed or hand-made unit is never checked less strictly.
 */
export const wrapperNameLookup = (
  index: SourceIndex,
  catalogues: readonly { file: string; faction: string }[]
): ((faction: string, unitName: string) => Set<string>) => {
  const sheets = new Map<string, XmlNode[]>();
  const keyOf = (faction: string, unitName: string): string => JSON.stringify([faction, unitName]);
  catalogues.forEach(({ file, faction }) => {
    const catalogue = index.catalogues.get(file);
    if (catalogue === undefined) return;
    // The run's own discovery counts unresolved links; these counts are thrown away.
    discoverDatasheets(index, catalogue, newDiagnostics()).forEach((node) => {
      const key = keyOf(faction, attr(node, 'name') ?? '');
      sheets.set(key, (sheets.get(key) ?? []).concat([node]));
    });
  });
  let all: Set<string> | undefined;
  return (faction, unitName) => {
    const nodes = sheets.get(keyOf(faction, unitName));
    if (nodes === undefined) {
      if (all === undefined) all = allWrapperNames(index);
      return all;
    }
    const names = new Set<string>();
    nodes.forEach((node) => wrapperNamesUnder(index, node).forEach((name) => names.add(name)));
    return names;
  };
};
