import { describe, expect, it } from 'vitest';

import { attr, newDiagnostics, profilesOf, MELEE_PROFILE, RANGED_PROFILE } from './common';
import type { IndexedNode, SourceIndex, XmlNode } from './common';
import { collectWeapons } from './weapons';

/* Invented data in BSData's shape. */

const many = (wrapper: string, item: string, list: XmlNode[] | undefined): XmlNode =>
  list === undefined ? {} : { [wrapper]: { [item]: list } };

interface Parts {
  hidden?: boolean;
  modifiers?: XmlNode[];
  profiles?: XmlNode[];
  infoLinks?: XmlNode[];
  infoGroups?: XmlNode[];
}

const holder = (id: string, parts: Parts = {}): XmlNode => ({
  '@_id': id,
  '@_name': id,
  ...(parts.hidden === true ? { '@_hidden': 'true' } : {}),
  ...many('modifiers', 'modifier', parts.modifiers),
  ...many('profiles', 'profile', parts.profiles),
  ...many('infoLinks', 'infoLink', parts.infoLinks),
  ...many('infoGroups', 'infoGroup', parts.infoGroups),
});

const profile = (name: string, typeName = RANGED_PROFILE): XmlNode => ({
  '@_id': 'p-' + name,
  '@_name': name,
  '@_typeName': typeName,
});

const linkTo = (target: XmlNode, type: 'profile' | 'infoGroup', parts: Parts = {}): XmlNode => ({
  ...holder('l-' + String(target['@_id']), parts),
  '@_targetId': target['@_id'],
  '@_type': type,
});

const indexOf = (shared: XmlNode[]): SourceIndex => ({
  byId: new Map<string, IndexedNode>(shared.map((node) => [String(node['@_id']), { node, file: 'x' }])),
  catalogues: new Map(),
  ptsTypeId: 'pts',
});

const names = (node: XmlNode, shared: XmlNode[] = [], typeName = RANGED_PROFILE): (string | undefined)[] =>
  profilesOf(node, typeName, indexOf(shared)).map((p) => attr(p, 'name'));

const setHidden = (to: boolean, condition?: XmlNode): XmlNode => ({
  '@_type': 'set',
  '@_field': 'hidden',
  '@_value': String(to),
  ...(condition === undefined ? {} : { conditions: { condition: [condition] } }),
});

describe('profilesOf and infoGroups', () => {
  it('reads an inline group, a linked group and nested ones, after the entry\u2019s own profiles', () => {
    const own = profile('Own');
    const linkedProfile = profile('Shared profile');
    const inner = holder('ig-inner', { profiles: [profile('Deep link')] });
    const linked = holder('ig', {
      profiles: [profile('Linked group')],
      infoGroups: [holder('ig-nested', { profiles: [profile('Nested inline')], infoLinks: [linkTo(inner, 'infoGroup')] })],
    });
    const node = holder('e', {
      profiles: [own],
      infoGroups: [holder('g1', { profiles: [profile('Inline group')], infoLinks: [linkTo(linkedProfile, 'profile')] })],
      infoLinks: [linkTo(linked, 'infoGroup')],
    });
    expect(names(node, [linked, inner, linkedProfile])).toEqual([
      'Own',
      'Linked group',
      'Nested inline',
      'Deep link',
      'Inline group',
      'Shared profile',
    ]);
    // Without an index no group is read, only what the entry declares itself.
    expect(profilesOf(node, RANGED_PROFILE).map((p) => attr(p, 'name'))).toEqual(['Own']);
  });

  it('keeps to the asked profile type in a group too', () => {
    const blade = profile('Blade', MELEE_PROFILE);
    const node = holder('e', {
      infoGroups: [holder('g', { profiles: [profile('Gun'), blade], infoLinks: [linkTo(blade, 'profile')] })],
    });
    expect(names(node, [blade])).toEqual(['Gun']);
    expect(names(node, [blade], MELEE_PROFILE)).toEqual(['Blade', 'Blade']);
    expect(names(node, [blade], 'Unit')).toEqual([]);
  });

  it('stops at a group that links itself, and reads a group two links share both times', () => {
    const loop = holder('ig-loop', {
      profiles: [profile('Looped')],
      infoLinks: [{ '@_targetId': 'ig-loop', '@_type': 'infoGroup' }],
    });
    expect(names(holder('e', { infoLinks: [linkTo(loop, 'infoGroup')] }), [loop])).toEqual(['Looped']);
    const twice = holder('e', { infoLinks: [linkTo(loop, 'infoGroup'), linkTo(loop, 'infoGroup')] });
    expect(names(twice, [loop])).toEqual(['Looped', 'Looped']);
  });

  it('adds nothing for a hidden group or a hidden link', () => {
    const shared = profile('Shared');
    const linked = holder('ig', { profiles: [profile('Behind a link')] });
    const off = holder('ig-off', { hidden: true, profiles: [profile('Hidden linked group')] });
    const node = holder('e', {
      infoGroups: [
        holder('g1', { hidden: true, profiles: [profile('Hidden inline group')] }),
        holder('g2', { modifiers: [setHidden(true)], profiles: [profile('Hidden by modifier')] }),
        holder('g3', { profiles: [profile('Shown')], infoLinks: [linkTo(shared, 'profile', { hidden: true })] }),
      ],
      infoLinks: [linkTo(linked, 'infoGroup', { hidden: true }), linkTo(off, 'infoGroup')],
    });
    expect(names(node, [shared, linked, off])).toEqual(['Shown']);
    // The holder's own profile links are read as before, hidden or not.
    const own = holder('e2', {
      infoLinks: [linkTo(shared, 'profile', { hidden: true })],
      infoGroups: [holder('g4', { profiles: [profile('Grouped')] })],
    });
    expect(names(own, [shared])).toEqual(['Shared', 'Grouped']);
  });

  it('judges modifiers as hidden.ts does: nothing chosen is known, the datasheet is not', () => {
    const noDetachment = { '@_type': 'lessThan', '@_field': 'forces', '@_scope': 'force', '@_value': '1' };
    const otherCatalogue = { '@_type': 'notInstanceOf', '@_scope': 'primary-catalogue', '@_childId': 'cat' };
    const node = holder('e', {
      infoGroups: [
        holder('g1', { modifiers: [setHidden(true, noDetachment)], profiles: [profile('Needs a detachment')] }),
        holder('g2', { modifiers: [setHidden(true, otherCatalogue)], profiles: [profile('Depends on the catalogue')] }),
        holder('g3', { hidden: true, modifiers: [setHidden(false, otherCatalogue)], profiles: [profile('May be shown')] }),
      ],
    });
    expect(names(node)).toEqual(['Depends on the catalogue', 'May be shown']);
  });
});

describe('weapons held in an infoGroup', () => {
  it('reach the unit', () => {
    const characteristics = {
      characteristic: [
        ['Range', '24"'],
        ['A', '1'],
        ['BS', '3+'],
        ['S', '7'],
        ['AP', '-2'],
        ['D', '1'],
        ['Keywords', '-'],
      ].map(([name, value]) => ({ '@_name': name, '#text': value })),
    };
    const sheet = holder('unit', {
      infoGroups: [
        holder('g', {
          profiles: [
            { ...profile('Test gun - low'), characteristics },
            { ...profile('Test gun - high'), characteristics },
          ],
        }),
      ],
    });
    const weapons = collectWeapons(indexOf([]), sheet, newDiagnostics());
    expect(weapons.map((w) => w.name)).toEqual(['Test gun - low', 'Test gun - high']);
  });
});
