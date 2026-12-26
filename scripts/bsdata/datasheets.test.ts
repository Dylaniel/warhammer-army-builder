import * as fs from 'fs';
import * as path from 'path';
import { XMLParser } from 'fast-xml-parser';
import { describe, expect, it } from 'vitest';

import type { Unit } from '../../src/types/army';
import { HAS_REAL_DATA, REAL_DATA_DIR } from '../../src/utils/testRealData';
import { attr, isNode, listOf, newDiagnostics } from './common';
import type { Catalogue, IndexedNode, SourceIndex, XmlNode } from './common';
import {
  DATASHEET_LIBRARIES,
  datasheetLibraryProblems,
  datasheetPointsOf,
  discoverDatasheets,
  markInPlayOnly,
  modelCategoryNamesOf,
  unusedInPlayOnly,
  roleFor,
  unusedUpgradeDatasheets,
} from './datasheets';
import type { DatasheetLibrary, UpgradeDatasheet } from './datasheets';

/* Invented catalogues and ids. */

const entry = (id: string, type = 'unit'): XmlNode => ({ '@_id': id, '@_name': id, '@_type': type });
const link = (targetId: string): XmlNode => ({ '@_targetId': targetId });

interface Source {
  file: string;
  id: string;
  links?: XmlNode[];
  inline?: XmlNode[];
  /** Entries only a link reaches. */
  shared?: XmlNode[];
  catalogueLinks?: XmlNode[];
}

const indexOf = (...sources: Source[]): SourceIndex => {
  const byId = new Map<string, IndexedNode>();
  const catalogues = new Map<string, Catalogue>();
  sources.forEach(({ file, id, links = [], inline = [], shared = [], catalogueLinks = [] }) => {
    const root: XmlNode = {
      '@_id': id,
      entryLinks: { entryLink: links },
      selectionEntries: { selectionEntry: inline },
      catalogueLinks: { catalogueLink: catalogueLinks },
    };
    catalogues.set(file, { file, name: file, root });
    inline.concat(shared).forEach((node) => byId.set(attr(node, 'id') ?? '', { node, file }));
  });
  return { byId, catalogues, ptsTypeId: '' };
};

const imports = (targetId: string, importRootEntries = 'true'): XmlNode => ({
  '@_targetId': targetId,
  '@_importRootEntries': importRootEntries,
});

const PAIRS: DatasheetLibrary[] = [{ catalogue: 'owner.cat', library: 'library.cat' }];

const world = (ownerLinks: XmlNode[] = [imports('lib')]): SourceIndex =>
  indexOf(
    { file: 'owner.cat', id: 'own', links: [link('ally'), link('both')], inline: [entry('own-inline', 'model')], shared: [entry('ally')], catalogueLinks: ownerLinks },
    { file: 'other.cat', id: 'oth', inline: [entry('other-unit')], catalogueLinks: [imports('lib')] },
    {
      file: 'library.cat',
      id: 'lib',
      links: [link('lib-linked'), link('lib-upgrade'), link('both')],
      inline: [entry('lib-inline', 'model'), entry('lib-inline-upgrade', 'upgrade')],
      shared: [entry('lib-linked'), entry('lib-upgrade', 'upgrade'), entry('both'), entry('not-a-root')],
    }
  );

const idsFor = (index: SourceIndex, file: string): (string | undefined)[] =>
  discoverDatasheets(index, index.catalogues.get(file) as Catalogue, newDiagnostics(), PAIRS).map((node) => attr(node, 'id'));

describe('discoverDatasheets', () => {
  it("takes the catalogue's own roots first, then its library's, each entry once and no upgrades", () => {
    expect(idsFor(world(), 'owner.cat')).toEqual(['ally', 'both', 'own-inline', 'lib-linked', 'lib-inline']);
  });

  it('adds nothing to a catalogue with no listed library, though it imports the same one', () => {
    expect(idsFor(world(), 'other.cat')).toEqual(['other-unit']);
  });

  it('counts a library root link that does not resolve', () => {
    const index = indexOf(
      { file: 'owner.cat', id: 'own', catalogueLinks: [imports('lib')] },
      { file: 'library.cat', id: 'lib', links: [link('gone')] }
    );
    const diagnostics = newDiagnostics();
    expect(discoverDatasheets(index, index.catalogues.get('owner.cat') as Catalogue, diagnostics, PAIRS)).toEqual([]);
    expect(diagnostics.unresolvedEntryLinks).toBe(1);
  });
});

describe('upgrade datasheets', () => {
  const LISTED: UpgradeDatasheet[] = [
    { id: 'squad', readAs: 'unit' },
    { id: 'lone', readAs: 'model' },
    { id: 'absent', readAs: 'unit' },
  ];
  const index = indexOf({
    file: 'owner.cat',
    id: 'own',
    links: [link('squad'), link('gear'), link('squad')],
    inline: [entry('lone', 'upgrade'), entry('pick', 'upgrade')],
    shared: [entry('squad', 'upgrade'), entry('gear', 'upgrade')],
  });
  const diagnostics = newDiagnostics();
  const found = discoverDatasheets(index, index.catalogues.get('owner.cat') as Catalogue, diagnostics, [], LISTED);

  it('takes a listed upgrade entry once, typed as its row says, and no unlisted one', () => {
    expect(found.map((node) => [attr(node, 'id'), attr(node, 'type')])).toEqual([
      ['squad', 'unit'],
      ['lone', 'model'],
    ]);
  });

  it('leaves the source entry as it was', () => {
    expect(attr(index.byId.get('squad')?.node as XmlNode, 'type')).toBe('upgrade');
  });

  it('reports the listed ids that no catalogue reached', () => {
    expect(unusedUpgradeDatasheets(diagnostics.upgradeDatasheets, LISTED)).toEqual(['absent']);
  });
});

describe('datasheetLibraryProblems', () => {
  it('has nothing to say about a library the catalogue imports', () => {
    expect(datasheetLibraryProblems(world(), PAIRS)).toEqual([]);
  });

  it('reports a listed library that is missing', () => {
    const index = indexOf({ file: 'owner.cat', id: 'own', catalogueLinks: [imports('lib')] });
    expect(datasheetLibraryProblems(index, PAIRS)).toEqual(['library.cat: library catalogue not found']);
  });

  const noLink = 'owner.cat: no catalogueLink with importRootEntries="true" to library.cat';

  it('reports a catalogue with no link to its library', () => {
    expect(datasheetLibraryProblems(world([]), PAIRS)).toEqual([noLink]);
    expect(datasheetLibraryProblems(world([imports('elsewhere')]), PAIRS)).toEqual([noLink]);
  });

  it('reports a link that does not import the root entries', () => {
    expect(datasheetLibraryProblems(world([imports('lib', 'false')]), PAIRS)).toEqual([noLink]);
    expect(datasheetLibraryProblems(world([link('lib')]), PAIRS)).toEqual([noLink]);
  });

  it('reports a faction catalogue that is missing', () => {
    const index = indexOf({ file: 'library.cat', id: 'lib' });
    expect(datasheetLibraryProblems(index, PAIRS)).toEqual([noLink]);
  });
});

const RAW_DIR = path.resolve(process.cwd(), 'raw-data');

describe.runIf(HAS_REAL_DATA && fs.existsSync(RAW_DIR))('the listed libraries in src/data/factions-v3', () => {
  const FILES: Record<string, string> = {
    'Chaos - Chaos Daemons.cat': 'chaos-daemons.json',
    'Chaos - Chaos Knights.cat': 'chaos-knights.json',
    'Imperium - Imperial Knights.cat': 'imperial-knights.json',
  };

  /** Names of the library's `unit` and `model` root entries, read without the parser's helpers. */
  const rootNames = (file: string): string[] => {
    const parser = new XMLParser({ ignoreAttributes: false, attributeNamePrefix: '@_', parseTagValue: false, parseAttributeValue: false, processEntities: true });
    const parsed: unknown = parser.parse(fs.readFileSync(path.join(RAW_DIR, file), 'utf8'));
    const root = (parsed as XmlNode).catalogue;
    if (!isNode(root)) throw new Error('no catalogue in ' + file);
    const byId = new Map<string, XmlNode>();
    listOf(root, 'sharedSelectionEntries', 'selectionEntry')
      .concat(listOf(root, 'selectionEntries', 'selectionEntry'))
      .forEach((node) => byId.set(attr(node, 'id') ?? '', node));
    const roots = listOf(root, 'entryLinks', 'entryLink').map((node) => {
      const target = byId.get(attr(node, 'targetId') ?? '');
      if (target === undefined) throw new Error('root link leaves ' + file + ': ' + String(attr(node, 'name')));
      return target;
    });
    return roots
      .concat(listOf(root, 'selectionEntries', 'selectionEntry'))
      .filter((node) => attr(node, 'type') === 'unit' || attr(node, 'type') === 'model')
      .map((node) => attr(node, 'name') ?? '');
  };

  it.each(DATASHEET_LIBRARIES.map((pair) => [pair.library, FILES[pair.catalogue]]))(
    'holds every unit and model root of %s',
    (library, file) => {
      const units = JSON.parse(fs.readFileSync(path.join(REAL_DATA_DIR, file), 'utf8')) as Unit[];
      const names = new Set(units.map((unit) => unit.name));
      const roots = rootNames(library);
      expect(roots.length).toBeGreaterThan(0);
      expect(roots.filter((name) => !names.has(name))).toEqual([]);
    }
  );
});

const priced = (points?: string): XmlNode =>
  points === undefined ? {} : { costs: { cost: { '@_name': 'pts', '@_value': points } } };

describe('datasheetPointsOf', () => {
  it('takes the price of the root link when the datasheet has none of its own', () => {
    expect(datasheetPointsOf(priced(), [priced('35')])).toBe(35);
    expect(datasheetPointsOf(priced('0'), [priced(), priced('35')])).toBe(35);
  });

  it('keeps the datasheet price when it has one', () => {
    expect(datasheetPointsOf(priced('50'), [priced('35')])).toBe(50);
  });

  it('is 0 when neither has a price', () => {
    expect(datasheetPointsOf(priced(), [])).toBe(0);
    expect(datasheetPointsOf(priced(), [priced('0')])).toBe(0);
  });
});

describe('roleFor', () => {
  it('puts a unit that is a Character in HQ', () => {
    expect(roleFor(['Infantry', 'Character'], [])).toBe('HQ');
  });

  it('puts a unit with a Character model in HQ', () => {
    expect(roleFor(['Infantry'], ['Infantry', 'Character'])).toBe('HQ');
    expect(roleFor(['Vehicle'], ['Character'])).toBe('HQ');
  });

  it('goes by the other rules for an Epic Hero that is no Character', () => {
    expect(roleFor(['Infantry', 'Epic Hero'], ['Infantry'])).toBe('ELITES');
    expect(roleFor(['Monster', 'Epic Hero'], [])).toBe('HEAVY_SUPPORT');
    expect(roleFor(['Mounted', 'Epic Hero'], [])).toBe('FAST_ATTACK');
  });

  it('keeps the earlier rules ahead of a Character', () => {
    expect(roleFor(['Aircraft', 'Character'], [])).toBe('FLYER');
    expect(roleFor(['Dedicated Transport', 'Character'], [])).toBe('DEDICATED_TRANSPORT');
    expect(roleFor(['Battleline'], ['Character'])).toBe('TROOPS');
  });

  it('reads nothing but Character from a model', () => {
    expect(roleFor(['Infantry'], ['Vehicle', 'Battleline', 'Aircraft'])).toBe('ELITES');
  });
});

describe('modelCategoryNamesOf', () => {
  const node = (...names: string[]): XmlNode => ({
    categoryLinks: { categoryLink: names.map((name) => ({ '@_name': name })) },
  });

  it("reads each model's own categories and its link's", () => {
    const entries = [{ node: node('Infantry') }, { node: node('Beast'), linkNode: node('Character') }];
    expect(modelCategoryNamesOf(entries)).toEqual(['Infantry', 'Beast', 'Character']);
  });
});

describe('in-play-only datasheets', () => {
  const sheet = (): Unit => ({ id: 'mine', name: 'Mine' }) as unknown as Unit;

  it('flags the unit of a listed datasheet and no other', () => {
    const listed = sheet();
    const other = sheet();
    markInPlayOnly(listed, 'aaa1', ['aaa1']);
    markInPlayOnly(other, 'bbb2', ['aaa1']);
    expect(listed.inPlayOnly).toBe(true);
    expect('inPlayOnly' in other).toBe(false);
  });

  it('reports a listed id that is no datasheet', () => {
    expect(unusedInPlayOnly(new Set(['aaa1']), ['aaa1', 'ccc3'])).toEqual(['ccc3']);
  });
});
