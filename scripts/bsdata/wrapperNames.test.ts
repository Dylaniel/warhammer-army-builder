import { describe, expect, it } from 'vitest';

import type { IndexedNode, SourceIndex, XmlNode } from './common';
import { loadSchemaCheck } from './schema';
import { fixtureUnit } from './schemaFixture';
import { validateUnit } from './validate';
import { allWrapperNames, wrapperNameLookup, wrapperNamesUnder } from './wrapperNames';

/* Invented catalogues and ids. */

const group = (name: string, groups: XmlNode[] = []): XmlNode => ({
  '@_id': name,
  '@_name': name,
  selectionEntryGroups: { selectionEntryGroup: groups },
});

/** A wrapper reached inline, one reached through a link, and a library no datasheet links to. */
const inline = group('Wargear Options', [group('Weapon')]);
const linked = group('Linked Wrapper', [group('Weapon')]);
const unit: XmlNode = {
  '@_id': 'sheet',
  '@_name': 'Test Squad',
  '@_type': 'unit',
  selectionEntries: {
    selectionEntry: {
      '@_id': 'trooper',
      // A plain group of real choices, named like nothing that nests groups here.
      selectionEntryGroups: { selectionEntryGroup: [group('Allegiance'), inline] },
      entryLinks: { entryLink: { '@_targetId': 'Linked Wrapper', '@_type': 'selectionEntryGroup' } },
    },
  },
};
const library = group('Weapons', [group('Khorne', [group('Ranged weapons')])]);

const byId = new Map<string, IndexedNode>([['Linked Wrapper', { node: linked, file: 'owner.cat' }]]);
const index: SourceIndex = {
  byId,
  ptsTypeId: '',
  catalogues: new Map([
    ['owner.cat', { file: 'owner.cat', name: 'owner', root: { selectionEntries: { selectionEntry: unit } } }],
    ['library.cat', { file: 'library.cat', name: 'library', root: { sharedSelectionEntryGroups: { selectionEntryGroup: library } } }],
  ]),
};
const lookup = wrapperNameLookup(index, [{ file: 'owner.cat', faction: 'Test Faction' }]);

/** The errors for the fixture unit when its one option is called `name`. */
const errorsFor = (name: string): string[] => {
  const fixture = fixtureUnit();
  fixture.modelGroups!.trooper.availableOptions[0].name = name;
  const errors: string[] = [];
  validateUnit(fixture, errors, loadSchemaCheck(), lookup(fixture.faction, fixture.name));
  return errors;
};
const flagged = (name: string): string[] => [
  `Test Faction / Test Squad: option gun-big-gun is named like a wrapper group (${name})`,
];

describe('wrapper group names', () => {
  it('reads the wrappers a datasheet reaches, inline and through links', () => {
    expect(Array.from(wrapperNamesUnder(index, unit)).sort()).toEqual(['Linked Wrapper', 'Wargear Options']);
  });

  it('accepts a choice named like a wrapper the unit does not reach', () => {
    expect(allWrapperNames(index).has('Khorne')).toBe(true);
    expect(errorsFor('Khorne')).toEqual([]);
  });

  it('still reports a wrapper of the unit that was emitted as an option', () => {
    expect(errorsFor('Wargear Options')).toEqual(flagged('Wargear Options'));
    expect(errorsFor('Linked Wrapper')).toEqual(flagged('Linked Wrapper'));
  });

  it('checks a unit with no datasheet against every wrapper name', () => {
    expect(lookup('Test Faction', 'Renamed Squad')).toEqual(allWrapperNames(index));
    expect(lookup('Other Faction', 'Test Squad').has('Khorne')).toBe(true);
  });
});
