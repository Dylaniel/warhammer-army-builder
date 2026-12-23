/**
 * Which BSData entries of a catalogue are datasheets. No side effects, so tests can import it.
 */

import { attr, listOf, resolve } from './common';
import type { Catalogue, RunDiagnostics, SourceIndex, XmlNode } from './common';

export const discoverDatasheets = (index: SourceIndex, catalogue: Catalogue, diagnostics: RunDiagnostics): XmlNode[] => {
  const out: XmlNode[] = [];
  const seen = new Set<string>();

  const consider = (node: XmlNode): void => {
    const type = attr(node, 'type');
    if (type !== 'unit' && type !== 'model') return;
    const id = attr(node, 'id');
    if (id === undefined || seen.has(id)) return;
    seen.add(id);
    out.push(node);
  };

  const links = listOf(catalogue.root, 'entryLinks', 'entryLink');
  for (let i = 0; i < links.length; i += 1) {
    const target = resolve(index, attr(links[i], 'targetId'));
    if (target === undefined) {
      diagnostics.unresolvedEntryLinks += 1;
      continue;
    }
    consider(target);
  }
  const inline = listOf(catalogue.root, 'selectionEntries', 'selectionEntry');
  for (let i = 0; i < inline.length; i += 1) consider(inline[i]);

  return out;
};
