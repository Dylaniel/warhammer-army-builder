/**
 * Which BSData entries of a catalogue are datasheets, and what is read from the datasheet entry
 * itself. No side effects, so tests can import it.
 */

import type { Unit, UnitRole } from '../../src/types/army';
import { attr, listOf, resolve } from './common';
import type { Catalogue, RunDiagnostics, SourceIndex, XmlNode } from './common';
import { ptsCostOf } from './modelEntries';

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

/** A datasheet BSData types `upgrade`, so its type does not give it away. */
export interface UpgradeDatasheet {
  /** BSData id of the entry. */
  id: string;
  /** What it is read as: `model` when the entry is itself the one model, else `unit`. */
  readAs: 'unit' | 'model';
}

/**
 * The `upgrade` entries that are datasheets in print. The list is explicit because nearly every
 * `upgrade` entry is wargear or an army pick. Check the printed datasheet before adding one; an
 * id that no mapped catalogue reaches as an `upgrade` entry fails the run with nothing written.
 */
export const UPGRADE_DATASHEETS: readonly UpgradeDatasheet[] = [
  // Hand of the Archon (Drukhari): model entries in two groups, as a unit has.
  { id: '76ab-197c-bd41-181b', readAs: 'unit' },
  // X-101 [Legends] (Adeptus Mechanicus): its own Unit profile and weapons, no model entries.
  { id: 'a896-3e21-1319-c86', readAs: 'model' },
];

/** The listed ids that no catalogue reached as an `upgrade` entry. */
export const unusedUpgradeDatasheets = (
  used: ReadonlySet<string>,
  listed: readonly UpgradeDatasheet[] = UPGRADE_DATASHEETS
): string[] => listed.map((entry) => entry.id).filter((id) => !used.has(id));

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
 * The `unit` and `model` root entries of a catalogue, and the listed `upgrade` ones, then those
 * of its listed library. The catalogue's own come first, so adding a library cannot change the
 * ids of the units the catalogue already had; an entry reached twice is taken once. A listed
 * `upgrade` entry is returned as a copy typed by its row, so that everything that reads the
 * type (model groups, gear, `hidden` scopes, costed upgrades) treats it as that.
 */
export const discoverDatasheets = (
  index: SourceIndex,
  catalogue: Catalogue,
  diagnostics: RunDiagnostics,
  libraries: readonly DatasheetLibrary[] = DATASHEET_LIBRARIES,
  upgrades: readonly UpgradeDatasheet[] = UPGRADE_DATASHEETS
): XmlNode[] => {
  const out: XmlNode[] = [];
  const seen = new Set<string>();

  const consider = (node: XmlNode): void => {
    const type = attr(node, 'type');
    const id = attr(node, 'id');
    const upgrade = type === 'upgrade' ? upgrades.find((entry) => entry.id === id) : undefined;
    if (type !== 'unit' && type !== 'model' && upgrade === undefined) return;
    if (id === undefined || seen.has(id)) return;
    seen.add(id);
    if (upgrade === undefined) {
      out.push(node);
      return;
    }
    diagnostics.upgradeDatasheets.add(upgrade.id);
    out.push({ ...node, '@_type': upgrade.readAs });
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

/**
 * The unit's price before cost modifiers: the datasheet's own `pts`, else that of the catalogue's
 * root link to it (BSData writes some prices only on the link that puts the unit in a faction).
 * A datasheet with a price of its own keeps it, whatever its links say.
 */
export const datasheetPointsOf = (datasheet: XmlNode, rootLinks: readonly XmlNode[]): number => {
  const own = ptsCostOf(datasheet);
  if (own !== 0) return own;
  return rootLinks.map(ptsCostOf).find((cost) => cost !== 0) ?? 0;
};

/**
 * Datasheets for models that only appear during a game, which the unit picker does not offer
 * (`Unit.inPlayOnly`, owner decision 2026-12-24). An id that matches no datasheet fails the run.
 */
export const IN_PLAY_ONLY_DATASHEETS: readonly string[] = [
  '4390-b3c7-64d2-c1b8', // Ripper Swarms (Parasite of Mortrex): Tyranids, Genestealer Cults
  '9943-934a-221b-e0c0', // Mucolid Spores (Sporocyst)
  '80c2-aecc-5b59-7345', // Spore Mines (Biovore)
  'dd17-8cb8-ed8c-f6c8', // Chaos Spawn (Flesh Change): print has no such datasheet
];

/** Sets `inPlayOnly` on the unit of a listed datasheet. */
export const markInPlayOnly = (
  unit: Unit,
  datasheetId: string,
  listed: readonly string[] = IN_PLAY_ONLY_DATASHEETS
): void => {
  if (listed.includes(datasheetId)) unit.inPlayOnly = true;
};

/** The listed ids that are no datasheet of any faction. */
export const unusedInPlayOnly = (
  datasheetIds: ReadonlySet<string>,
  listed: readonly string[] = IN_PLAY_ONLY_DATASHEETS
): string[] => listed.filter((id) => !datasheetIds.has(id));

/** The names of a node's categories. */
export const categoryNamesOf = (node: XmlNode): string[] =>
  listOf(node, 'categoryLinks', 'categoryLink')
    .map((c) => attr(c, 'name'))
    .filter((c): c is string => c !== undefined);

/** The category names of a unit's models: each model node's and, when a link reached it, the link's. */
export const modelCategoryNamesOf = (entries: ReadonlyArray<{ node: XmlNode; linkNode?: XmlNode }>): string[] =>
  entries.flatMap(({ node, linkNode }) => categoryNamesOf(node).concat(linkNode ? categoryNamesOf(linkNode) : []));

/**
 * The army section of a datasheet, by its categories; the first rule that applies. `HQ` is print's
 * "Characters": a unit is in it when it or one of its own models is a Character (BSData puts the
 * keyword on the model in some squads). Epic Hero alone says nothing: not every one is a Character.
 */
export const roleFor = (categoryNames: string[], modelCategoryNames: string[]): UnitRole => {
  const has = (name: string): boolean => categoryNames.indexOf(name) !== -1;
  if (has('Aircraft')) return 'FLYER';
  if (has('Dedicated Transport')) return 'DEDICATED_TRANSPORT';
  if (has('Battleline')) return 'TROOPS';
  if (has('Character') || modelCategoryNames.includes('Character')) return 'HQ';
  if (has('Vehicle') || has('Monster') || has('Fortification') || has('Titanic')) {
    return 'HEAVY_SUPPORT';
  }
  if (has('Mounted') || has('Beast') || has('Swarm') || has('Drone')) return 'FAST_ATTACK';
  return 'ELITES';
};
