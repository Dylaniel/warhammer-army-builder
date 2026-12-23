/**
 * Which BSData entries of a catalogue are datasheets. No side effects, so tests can import it.
 */

import { attr, listOf, resolve } from './common';
import type { Catalogue, RunDiagnostics, SourceIndex, XmlNode } from './common';

/** A library catalogue that holds a faction's own datasheets. */
export interface DatasheetLibrary {
  /** The faction's catalogue file. */
  catalogue: string;
  /** The library's catalogue file. */
  library: string;
}

/**
 * The factions whose own datasheets are root entries of a library catalogue. The list is
 * explicit, and `catalogueLink importRootEntries="true"` is not followed in general, because
 * many factions import the same libraries (and others) for allies: following every such link
 * would give each of them another faction's units. Add a pair only for the faction that owns
 * the library's datasheets.
 */
export const DATASHEET_LIBRARIES: readonly DatasheetLibrary[] = [
  { catalogue: 'Chaos - Chaos Daemons.cat', library: 'Chaos - Chaos Daemons Library.cat' },
  { catalogue: 'Chaos - Chaos Knights.cat', library: 'Chaos - Chaos Knights Library.cat' },
  { catalogue: 'Imperium - Imperial Knights.cat', library: 'Imperium - Imperial Knights - Library.cat' },
];

/** Does `owner` link the catalogue with this id and take its root entries? */
export const importsRootEntries = (owner: Catalogue, targetId: string): boolean =>
  listOf(owner.root, 'catalogueLinks', 'catalogueLink').some(
    (link) => attr(link, 'targetId') === targetId && attr(link, 'importRootEntries') === 'true'
  );

/**
 * Why a listed pair cannot be used, one line each: the library is missing, or the faction
 * catalogue has no `catalogueLink` to it with `importRootEntries="true"`. The run fails on any.
 */
export const datasheetLibraryProblems = (
  index: SourceIndex,
  libraries: readonly DatasheetLibrary[] = DATASHEET_LIBRARIES
): string[] => {
  const problems: string[] = [];
  libraries.forEach(({ catalogue, library }) => {
    const target = index.catalogues.get(library);
    if (target === undefined) {
      problems.push(library + ': library catalogue not found');
      return;
    }
    const id = attr(target.root, 'id');
    const owner = index.catalogues.get(catalogue);
    const imports = owner !== undefined && id !== undefined && importsRootEntries(owner, id);
    if (!imports) problems.push(catalogue + ': no catalogueLink with importRootEntries="true" to ' + library);
  });
  return problems;
};

/**
 * The `unit` and `model` root entries of a catalogue, then those of its listed library. The
 * catalogue's own come first, so adding a library cannot change the ids of the units the
 * catalogue already had; an entry reached twice is taken once.
 */
export const discoverDatasheets = (
  index: SourceIndex,
  catalogue: Catalogue,
  diagnostics: RunDiagnostics,
  libraries: readonly DatasheetLibrary[] = DATASHEET_LIBRARIES
): XmlNode[] => {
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

  const considerRoots = (source: Catalogue): void => {
    const links = listOf(source.root, 'entryLinks', 'entryLink');
    for (let i = 0; i < links.length; i += 1) {
      const target = resolve(index, attr(links[i], 'targetId'));
      if (target === undefined) {
        diagnostics.unresolvedEntryLinks += 1;
        continue;
      }
      consider(target);
    }
    const inline = listOf(source.root, 'selectionEntries', 'selectionEntry');
    for (let i = 0; i < inline.length; i += 1) consider(inline[i]);
  };

  considerRoots(catalogue);
  libraries.forEach((pair) => {
    if (pair.catalogue !== catalogue.file) return;
    const library = index.catalogues.get(pair.library);
    if (library !== undefined) considerRoots(library);
  });

  return out;
};
