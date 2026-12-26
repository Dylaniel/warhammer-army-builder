import { describe, expect, it } from 'vitest';
import { XMLParser } from 'fast-xml-parser';

import type { ModelGroup, Unit } from '../../src/types/army';
import { applyTypeWargearChange, getUnitTypeWarnings } from '../../src/utils/unitTypeWargear';
import { effectiveGroupBounds, effectiveOptionLimits } from '../../src/utils/wargearLimits';
import { attr, isNode, newDiagnostics } from './common';
import type { IndexedNode, RunDiagnostics, SourceIndex, XmlNode } from './common';
import { attachLimits } from './limits';
import { attachSharedUnitCaps, unusedDirectOptions, unusedModelGroupLinks } from './modelGroupLinks';
import type { ModelGroupLink } from './modelGroupLinks';
import { buildWargear, optionPointsOf } from './wargear';
import type { WargearBuild } from './wargear';
import { unusedStartingLoadouts } from './startingLoadouts';
import type { StartingLoadout } from './startingLoadouts';

/* Small hand-written BSData fragments, parsed with the parser's own XML settings. */

const xmlParser = new XMLParser({
  ignoreAttributes: false,
  attributeNamePrefix: '@_',
  parseTagValue: false,
  parseAttributeValue: false,
  processEntities: true,
  trimValues: false,
});

const indexNodes = (node: unknown, byId: Map<string, IndexedNode>): void => {
  if (Array.isArray(node)) {
    node.forEach((child) => indexNodes(child, byId));
    return;
  }
  if (!isNode(node)) return;
  const id = attr(node, 'id');
  if (id !== undefined && !byId.has(id)) byId.set(id, { node, file: 'test.cat' });
  Object.keys(node).forEach((key) => {
    if (key.indexOf('@_') !== 0) indexNodes(node[key], byId);
  });
};

const indexOf = (body: string): SourceIndex => {
  const parsed: unknown = xmlParser.parse('<catalogue id="cat" name="Test">' + body + '</catalogue>');
  const byId = new Map<string, IndexedNode>();
  indexNodes(parsed, byId);
  return { byId, catalogues: new Map(), ptsTypeId: '' };
};

const build = (body: string, modelId: string): { result: WargearBuild; diagnostics: RunDiagnostics } => {
  const index = indexOf(body);
  const model = index.byId.get(modelId);
  if (model === undefined) throw new Error('fixture has no entry ' + modelId);
  const diagnostics = newDiagnostics();
  const result = buildWargear(index, model.node as XmlNode, diagnostics, 'Test unit', undefined);
  return { result, diagnostics };
};

const constraint = (type: 'min' | 'max', value: number): string =>
  '<constraint type="' + type + '" value="' + String(value) + '" field="selections" scope="parent" shared="true" id="c-' + type + String(value) + '"/>';
const limits = (min: number | undefined, max: number | undefined): string =>
  '<constraints>' + (min === undefined ? '' : constraint('min', min)) + (max === undefined ? '' : constraint('max', max)) + '</constraints>';

/** A selectionEntry weapon upgrade with an optional max. */
const upgrade = (id: string, name: string, max?: number): string =>
  '<selectionEntry type="upgrade" id="' + id + '" name="' + name + '">' + (max === undefined ? '' : limits(undefined, max)) + '</selectionEntry>';

describe('buildWargear: a group link inside a capped group', () => {
  // The Battle Sister w/ Special or Heavy Weapon shape: a "Weapon" group 1..1 holding
  // links to the shared groups "Special Weapons" and "Heavy Weapons".
  const shared =
    '<sharedSelectionEntryGroups>' +
    '<selectionEntryGroup id="special" name="Special Weapons"><selectionEntries>' +
    upgrade('flamer', 'Ministorum flamer', 1) +
    upgrade('melta', 'Meltagun', 1) +
    '</selectionEntries></selectionEntryGroup>' +
    '<selectionEntryGroup id="heavy" name="Heavy Weapons">' +
    '<entryLinks><entryLink id="heavy-bolter-link" name="Heavy bolter" type="selectionEntry" targetId="hb">' +
    limits(undefined, 1) +
    '</entryLink></entryLinks>' +
    limits(undefined, 1) +
    '</selectionEntryGroup>' +
    '</sharedSelectionEntryGroups>' +
    '<sharedSelectionEntries>' +
    upgrade('hb', 'Heavy bolter') +
    '</sharedSelectionEntries>';
  const model = (outerLimits: string): string =>
    '<selectionEntry type="model" id="m" name="Battle Sister">' +
    '<selectionEntryGroups><selectionEntryGroup id="weapon" name="Weapon">' +
    '<entryLinks>' +
    '<entryLink id="l-special" name="Special Weapons" type="selectionEntryGroup" targetId="special">' +
    limits(undefined, 1) +
    '</entryLink>' +
    '<entryLink id="l-heavy" name="Heavy Weapons" type="selectionEntryGroup" targetId="heavy"/>' +
    '</entryLinks>' +
    outerLimits +
    '</selectionEntryGroup></selectionEntryGroups></selectionEntry>';

  it("emits the linked groups' entries as the choices, not the links", () => {
    const { result } = build(shared + model(limits(1, 1)), 'm');
    expect(result.groups).toHaveLength(1);
    expect(result.options.map((o) => o.name).sort()).toEqual(['Heavy bolter', 'Meltagun', 'Ministorum flamer']);
    expect(result.options.some((o) => o.name === 'Special Weapons' || o.name === 'Heavy Weapons')).toBe(false);
    expect(result.options.every((o) => o.groupId === 'weapon')).toBe(true);
  });

  it("keeps the outer group's limits and makes the choices alternatives", () => {
    const { result } = build(shared + model(limits(1, 1)), 'm');
    expect(result.groups[0]).toMatchObject({ id: 'weapon', name: 'Weapon', min: 1, max: 1 });
    const ids = result.options.map((o) => o.id);
    result.options.forEach((o) => {
      expect((o.exclusiveWith ?? []).slice().sort()).toEqual(ids.filter((id) => id !== o.id).sort());
    });
  });

  it("does not let a link's own cap shrink a larger outer cap", () => {
    // The Special Weapons link says max 1, but the outer group allows 2: the group max wins.
    const { result } = build(shared + model(limits(0, 2)), 'm');
    expect(result.groups[0]).toMatchObject({ min: 0, max: 2 });
    expect(result.options.every((o) => (o.exclusiveWith ?? []).length === 0)).toBe(true);
  });

  it('lists the linked entries in the order of the links', () => {
    const { result } = build(shared + model(limits(1, 1)), 'm');
    expect(result.options.map((o) => o.name)).toEqual(['Ministorum flamer', 'Meltagun', 'Heavy bolter']);
  });

  it('keeps an unresolved group link as an option and counts it', () => {
    const body =
      '<selectionEntry type="model" id="m" name="M"><selectionEntryGroups>' +
      '<selectionEntryGroup id="g" name="Weapon"><entryLinks>' +
      '<entryLink id="l1" name="Missing library" type="selectionEntryGroup" targetId="nowhere"/>' +
      '<entryLink id="l2" name="Gone library" type="selectionEntryGroup" targetId="nowhere-either"/>' +
      '</entryLinks>' +
      limits(1, 1) +
      '</selectionEntryGroup></selectionEntryGroups></selectionEntry>';
    const { result, diagnostics } = build(body, 'm');
    expect(result.options.map((o) => o.name)).toEqual(['Missing library', 'Gone library']);
    expect(diagnostics.unresolvedEntryLinks).toBe(2);
  });

  it('stops at a group that links back to itself', () => {
    const body =
      '<sharedSelectionEntryGroups><selectionEntryGroup id="loop" name="Loop">' +
      '<selectionEntries>' +
      upgrade('a', 'Alpha') +
      upgrade('b', 'Beta') +
      '</selectionEntries>' +
      '<entryLinks><entryLink id="self" name="Loop" type="selectionEntryGroup" targetId="loop"/></entryLinks>' +
      '</selectionEntryGroup></sharedSelectionEntryGroups>' +
      '<selectionEntry type="model" id="m" name="M"><selectionEntryGroups>' +
      '<selectionEntryGroup id="g" name="Weapon"><entryLinks>' +
      '<entryLink id="l" name="Loop" type="selectionEntryGroup" targetId="loop"/>' +
      '</entryLinks>' +
      limits(1, 1) +
      '</selectionEntryGroup></selectionEntryGroups></selectionEntry>';
    const { result } = build(body, 'm');
    expect(result.options.map((o) => o.name)).toEqual(['Alpha', 'Beta']);
  });
});

describe('buildWargear: a default matched by name', () => {
  // The default's id belongs to a sibling's entry (BSData copied it), so buildWargear
  // falls back to the one choice with the same name.
  const withDefault = (defaultName: string, choiceNames: string[]): string =>
    '<sharedSelectionEntries>' +
    upgrade('elsewhere', defaultName) +
    '</sharedSelectionEntries>' +
    '<selectionEntry type="model" id="m" name="Tank"><selectionEntryGroups>' +
    '<selectionEntryGroup id="g" name="Turret weapon" defaultSelectionEntryId="elsewhere">' +
    '<selectionEntries>' +
    choiceNames.map((name, i) => upgrade('choice-' + String(i), name, 1)).join('') +
    '</selectionEntries>' +
    limits(1, 1) +
    '</selectionEntryGroup></selectionEntryGroups></selectionEntry>';

  it('matches a name that differs only in letter case', () => {
    const { result, diagnostics } = build(withDefault('Immolation Flamers', ['Immolation flamers', 'Twin heavy bolter']), 'm');
    const group = result.groups[0];
    expect(group.defaultOptionIds).toEqual([result.options[0].id]);
    expect(group.replaces).toEqual(['immolation-flamers']);
    expect(diagnostics.defaultsMatchedByName).toBe(1);
    expect(diagnostics.unusableDefaults).toEqual([]);
  });

  it('still matches an identical name', () => {
    const { result } = build(withDefault('Twin heavy bolter', ['Immolation flamers', 'Twin heavy bolter']), 'm');
    expect(result.groups[0].defaultOptionIds).toEqual([result.options[1].id]);
    expect(result.groups[0].replaces).toEqual(['twin-heavy-bolter']);
  });

  it('gives no default when a second choice matches once case is ignored', () => {
    const { result, diagnostics } = build(withDefault('Bolter', ['Bolter', 'BOLTER', 'Plasma gun']), 'm');
    expect(result.groups[0].defaultOptionIds).toEqual([]);
    expect(result.groups[0].replaces).toBeUndefined();
    expect(diagnostics.defaultsMatchedByName).toBe(0);
    expect(diagnostics.unusableDefaults).toHaveLength(1);
  });

  it('gives no default when no choice has that name', () => {
    const { result, diagnostics } = build(withDefault('Lascannon', ['Immolation flamers', 'Twin heavy bolter']), 'm');
    expect(result.groups[0].defaultOptionIds).toEqual([]);
    expect(diagnostics.unusableDefaults).toHaveLength(1);
  });
});

describe('buildWargear: ids of optional additions from a container group', () => {
  const addition = (id: string, name: string): string =>
    '<entryLink id="' + id + '" name="' + name + '" type="selectionEntry" targetId="t-' + id + '">' + limits(undefined, 1) + '</entryLink>';
  const target = (id: string, name: string): string => upgrade('t-' + id, name);
  /** A model with uncapped container groups, each holding the given optional additions. */
  const modelWithContainers = (containers: { name: string; items: [string, string][] }[]): string =>
    '<sharedSelectionEntries>' +
    containers.map((c) => c.items.map(([id, name]) => target(id, name)).join('')).join('') +
    '</sharedSelectionEntries>' +
    '<selectionEntry type="model" id="m" name="Vehicle"><selectionEntryGroups>' +
    containers
      .map(
        (c, n) =>
          '<selectionEntryGroup id="container-' + String(n) + '" name="' + c.name + '"><entryLinks>' +
          c.items.map(([id, name]) => addition(id, name)).join('') +
          '</entryLinks></selectionEntryGroup>'
      )
      .join('') +
    '</selectionEntryGroups></selectionEntry>';

  it('drops the container name from the id', () => {
    const { result } = build(modelWithContainers([{ name: 'Wargear Options', items: [['a', 'Hunter-killer missile']] }]), 'm');
    expect(result.options).toHaveLength(1);
    expect(result.options[0].id).toBe('hunter-killer-missile');
    expect(result.groups[0].id).toBe('hunter-killer-missile');
    expect(result.options[0].groupId).toBe(result.groups[0].id);
    // The description is text for people and keeps the container.
    expect(result.options[0].description).toBe('Wargear Options: Hunter-killer missile');
  });

  it('keeps ids unique when two containers offer the same item', () => {
    const { result } = build(
      modelWithContainers([
        { name: 'Wargear', items: [['a', 'Storm bolter']] },
        { name: 'Wargear Options', items: [['b', 'Storm bolter']] },
      ]),
      'm'
    );
    const optionIds = result.options.map((o) => o.id);
    const groupIds = result.groups.map((gr) => gr.id);
    expect(optionIds).toEqual(['storm-bolter', 'wargear-options-storm-bolter']);
    expect(new Set(optionIds).size).toBe(2);
    expect(new Set(groupIds).size).toBe(2);
    result.options.forEach((o, i) => expect(o.groupId).toBe(result.groups[i].id));
  });

  it('keeps ids unique when the prefixed form is also taken', () => {
    const { result } = build(
      modelWithContainers([
        { name: 'Wargear', items: [['a', 'Smoke launcher'], ['b', 'Smoke launcher']] },
        { name: 'Wargear', items: [['c', 'Smoke launcher']] },
      ]),
      'm'
    );
    const optionIds = result.options.map((o) => o.id);
    expect(optionIds).toHaveLength(3);
    expect(new Set(optionIds).size).toBe(3);
    expect(optionIds[0]).toBe('smoke-launcher');
  });
});

/* Task 8.12: the leader wargear fixes (changes A, C and D). */

/** A shared weapon entry, and a link to it. */
const weapon = (id: string, name: string): string => upgrade(id, name);
const link = (id: string, name: string, targetId: string, inner = ''): string =>
  '<entryLink id="' + id + '" name="' + name + '" type="selectionEntry" targetId="' + targetId + '">' + inner + '</entryLink>';
const sharedWeapons = (items: [string, string][]): string =>
  '<sharedSelectionEntries>' + items.map(([id, name]) => weapon(id, name)).join('') + '</sharedSelectionEntries>';
/** A pick group with a name, limits, an optional default id and links to the named shared weapons. */
const pickGroup = (
  id: string,
  name: string,
  lim: string,
  links: string,
  defaultId?: string
): string =>
  '<selectionEntryGroup id="' +
  id +
  '" name="' +
  name +
  '"' +
  (defaultId === undefined ? '' : ' defaultSelectionEntryId="' + defaultId + '"') +
  '>' +
  lim +
  '<entryLinks>' +
  links +
  '</entryLinks></selectionEntryGroup>';
const modelOf = (groupsXml: string, rest = ''): string =>
  '<selectionEntry type="model" id="m" name="Model"><selectionEntryGroups>' + groupsXml + '</selectionEntryGroups>' + rest + '</selectionEntry>';
const groupOf = (result: WargearBuild, id: string): WargearBuild['groups'][number] => {
  const found = result.groups.find((g) => g.id === id);
  if (found === undefined) throw new Error('no group ' + id);
  return found;
};

describe('buildWargear: a required group with no default takes the option named like the group (change A)', () => {
  const pistols: [string, string][] = [['bp', 'Bolt pistol'], ['lp', 'Laspistol'], ['pp', 'Plasma pistol']];
  const pistolLinks = (names: string[]): string =>
    names.map((n, i) => link('l' + String(i), n, pistols.find(([, name]) => name === n)?.[0] ?? 'lp')).join('');

  it("gives the Cadian veteran's Laspistol group its default and replaces", () => {
    // BSData: group "Laspistol" min 1 max 1, three links, no defaultSelectionEntryId.
    const body = sharedWeapons(pistols) + modelOf(pickGroup('laspistol', 'Laspistol', limits(1, 1), pistolLinks(['Bolt pistol', 'Laspistol', 'Plasma pistol'])));
    const { result, diagnostics } = build(body, 'm');
    const group = groupOf(result, 'laspistol');
    expect(group.defaultOptionIds).toEqual(['laspistol-laspistol']);
    expect(group.replaces).toEqual(['laspistol']);
    expect(group).toMatchObject({ min: 1, max: 1 });
    expect(diagnostics.defaultsMatchedByGroupName).toBe(1);
    // Like any default, it joins the carried loadout (its `replaces` id must be an equipped id).
    expect(result.equipped).toEqual(['laspistol']);
  });

  it('also covers a dangling default id, and notes that the BSData default was unusable', () => {
    const body = sharedWeapons(pistols) + modelOf(pickGroup('laspistol', 'Laspistol', limits(1, 1), pistolLinks(['Bolt pistol', 'Laspistol']), 'nowhere'));
    const { result, diagnostics } = build(body, 'm');
    expect(groupOf(result, 'laspistol').defaultOptionIds).toEqual(['laspistol-laspistol']);
    expect(diagnostics.unusableDefaults).toHaveLength(1);
    expect(diagnostics.unusableDefaults[0]).toContain('default by group name');
  });

  it('compares names the way slugs do: letter case and punctuation do not matter', () => {
    const body =
      sharedWeapons([['a', 'Plasma gun'], ['b', 'Ministorum hand-flamer']]) +
      modelOf(pickGroup('g', 'Ministorum hand flamer', limits(1, 1), link('l1', 'Plasma gun', 'a') + link('l2', 'Ministorum hand-flamer', 'b')));
    expect(groupOf(build(body, 'm').result, 'ministorum-hand-flamer').defaultOptionIds).toEqual(['ministorum-hand-flamer-ministorum-hand-flamer']);
  });

  it('gives no default when two options share the group name', () => {
    const body = sharedWeapons(pistols) + modelOf(pickGroup('laspistol', 'Laspistol', limits(1, 1), pistolLinks(['Laspistol', 'Laspistol', 'Plasma pistol'])));
    const { result, diagnostics } = build(body, 'm');
    expect(groupOf(result, 'laspistol').defaultOptionIds).toEqual([]);
    expect(groupOf(result, 'laspistol').replaces).toBeUndefined();
    expect(diagnostics.defaultsMatchedByGroupName).toBe(0);
  });

  it('gives no default when no option has the group name', () => {
    const body = sharedWeapons(pistols) + modelOf(pickGroup('sidearm', 'Sidearm', limits(1, 1), pistolLinks(['Bolt pistol', 'Laspistol'])));
    expect(groupOf(build(body, 'm').result, 'sidearm').defaultOptionIds).toEqual([]);
  });

  it('leaves a group with min 0 alone', () => {
    const body = sharedWeapons(pistols) + modelOf(pickGroup('laspistol', 'Laspistol', limits(0, 1), pistolLinks(['Bolt pistol', 'Laspistol', 'Plasma pistol'])));
    const { result, diagnostics } = build(body, 'm');
    expect(groupOf(result, 'laspistol').defaultOptionIds).toEqual([]);
    expect(diagnostics.defaultsMatchedByGroupName).toBe(0);
  });

  it('leaves a group that already has a default alone, even when another option has the name', () => {
    // The Drukhari Razorwing Jetfighter shape: group "Splinter cannon", default Twin Splinter Rifle.
    const body =
      sharedWeapons([['sc', 'Splinter Cannon'], ['tsr', 'Twin Splinter Rifle']]) +
      modelOf(pickGroup('splinter-cannon', 'Splinter cannon', limits(1, 1), link('l1', 'Splinter Cannon', 'sc') + link('l2', 'Twin Splinter Rifle', 'tsr'), 'tsr'));
    const { result, diagnostics } = build(body, 'm');
    const group = groupOf(result, 'splinter-cannon');
    expect(group.defaultOptionIds).toEqual(['splinter-cannon-twin-splinter-rifle']);
    expect(group.replaces).toEqual(['twin-splinter-rifle']);
    expect(diagnostics.defaultsMatchedByGroupName).toBe(0);
  });

  it('leaves a group whose default is "none" alone', () => {
    const body = sharedWeapons(pistols) + modelOf(pickGroup('laspistol', 'Laspistol', limits(1, 1), pistolLinks(['Bolt pistol', 'Laspistol']), 'none'));
    expect(groupOf(build(body, 'm').result, 'laspistol').defaultOptionIds).toEqual([]);
  });
});

describe('buildWargear: a cancelled or in-group min 1 is not carried gear (change C)', () => {
  const items: [string, string][] = [['bp', 'Bolt pistol'], ['pp', 'Plasma pistol'], ['cw', 'Close combat weapon']];
  /** A link with its own min 1, plus whatever else goes inside the link. */
  const mandatory = (id: string, name: string, target: string, extra = ''): string => link(id, name, target, limits(1, undefined).replace('</constraints>', '</constraints>') + extra);

  it('does not carry a link whose min an unconditional modifier sets to 0 (Space Wolves "Pistols")', () => {
    // Group max 1, default id that resolves to nothing, Bolt pistol min 1 with `set min 0`.
    const cancel = '<modifiers><modifier type="set" value="0" field="c-min1"/></modifiers>';
    const body =
      sharedWeapons(items) +
      modelOf(pickGroup('pistols', 'Pistols', limits(undefined, 1), mandatory('l1', 'Bolt pistol', 'bp', cancel) + link('l2', 'Plasma pistol', 'pp'), '715-e78d-37fc-f2b'));
    const { result, diagnostics } = build(body, 'm');
    expect(result.equipped).toEqual([]);
    expect(groupOf(result, 'pistols')).toMatchObject({ min: 0, max: 1, defaultOptionIds: [] });
    expect(result.options.map((o) => o.name)).toEqual(['Bolt pistol', 'Plasma pistol']);
    expect(diagnostics.groupLinksNotCarried).toHaveLength(1);
    expect(diagnostics.groupLinksNotCarried[0]).toContain('min cancelled');
  });

  it('still carries it when the modifier has a condition', () => {
    const conditional =
      '<modifiers><modifier type="set" value="0" field="c-min1"><conditions>' +
      '<condition type="atLeast" value="1" field="selections" scope="parent" childId="pp" shared="true" id="cond"/>' +
      '</conditions></modifier></modifiers>';
    const body =
      sharedWeapons(items) +
      modelOf(pickGroup('pistols', 'Pistols', limits(undefined, 1), mandatory('l1', 'Bolt pistol', 'bp', conditional) + link('l2', 'Plasma pistol', 'pp')));
    expect(build(body, 'm').result.equipped).toEqual(['bolt-pistol']);
  });

  it("does not carry an in-group min 1 when the group has a default (Chaos Lord on Steed's \"Bolt pistol\" group)", () => {
    const body =
      sharedWeapons(items) +
      modelOf(pickGroup('bolt-pistol', 'Bolt pistol', limits(1, 1), link('l1', 'Bolt pistol', 'bp') + mandatory('l2', 'Plasma pistol', 'pp'), 'bp'));
    const { result, diagnostics } = build(body, 'm');
    expect(groupOf(result, 'bolt-pistol').defaultOptionIds).toEqual(['bolt-pistol-bolt-pistol']);
    // The group's default is what is carried; the Plasma pistol is a pick only.
    expect(result.equipped).toEqual(['bolt-pistol']);
    expect(diagnostics.groupLinksNotCarried[0]).toContain('group has a default');
  });

  it('does not carry an in-group min 1 whose group takes it as the default by name (change A)', () => {
    const body =
      sharedWeapons(items) +
      modelOf(pickGroup('bolt-pistol', 'Bolt pistol', limits(1, 1), mandatory('l1', 'Bolt pistol', 'bp') + link('l2', 'Plasma pistol', 'pp')));
    const { result } = build(body, 'm');
    expect(groupOf(result, 'bolt-pistol').defaultOptionIds).toEqual(['bolt-pistol-bolt-pistol']);
    expect(result.equipped).toEqual(['bolt-pistol']);
  });

  it('keeps an in-group min 1 as carried gear when the group has no default (nothing else carries it)', () => {
    // Tankbustas Boss Nob shape: "Wargear Options" 2/2, no default, Rokkit pistol min 1.
    const body =
      sharedWeapons([['sh', 'Smash hammer'], ['rp', 'Rokkit pistol']]) +
      modelOf(pickGroup('wargear-options', 'Wargear Options', limits(2, 2), link('l1', 'Smash hammer', 'sh') + mandatory('l2', 'Rokkit pistol', 'rp')));
    const { result, diagnostics } = build(body, 'm');
    expect(groupOf(result, 'wargear-options').defaultOptionIds).toEqual([]);
    expect(result.equipped).toEqual(['rokkit-pistol']);
    expect(diagnostics.groupLinksNotCarried).toEqual([]);
  });

  it('keeps a mandatory link of a group that did not become a choice group', () => {
    const body = sharedWeapons(items) + modelOf(pickGroup('single', 'Single', limits(undefined, 1), mandatory('l1', 'Close combat weapon', 'cw')));
    const { result } = build(body, 'm');
    expect(result.groups).toEqual([]);
    expect(result.equipped).toEqual(['close-combat-weapon']);
  });

  it('keeps a mandatory link on the model itself', () => {
    const body = sharedWeapons(items) + modelOf('', '<entryLinks>' + mandatory('l1', 'Close combat weapon', 'cw') + '</entryLinks>');
    expect(build(body, 'm').result.equipped).toEqual(['close-combat-weapon']);
  });
});

describe('buildWargear: carried items do not swallow additional-weapon slots (21.21 removed change D)', () => {
  const rhinoItems: [string, string][] = [['cb', 'Combi-bolter'], ['cw', 'Combi-weapon'], ['hl', 'Havoc launcher']];
  /** The Chaos Rhino: a "Wargear" container with a carried Combi-bolter link and a nested "Pintle weapon" pick group. */
  const rhino = (pintle: string): string =>
    sharedWeapons(rhinoItems) +
    '<selectionEntry type="model" id="m" name="Chaos Rhino"><selectionEntryGroups>' +
    '<selectionEntryGroup id="wargear" name="Wargear"><entryLinks>' +
    link('carried', 'Combi-bolter', 'cb', limits(1, undefined)) +
    '</entryLinks><selectionEntryGroups>' +
    pintle +
    '</selectionEntryGroups></selectionEntryGroup></selectionEntryGroups></selectionEntry>';
  const pintleLinks = link('p1', 'Combi-bolter', 'cb') + link('p2', 'Combi-weapon', 'cw');

  it('keeps the carried Combi-bolter separate from an un-defaulted Rhino pintle group', () => {
    const { result, diagnostics } = build(rhino(pickGroup('pintle', 'Pintle weapon', limits(undefined, 1), pintleLinks)), 'm');
    expect(result.equipped).toEqual(['combi-bolter']);
    const group = groupOf(result, 'pintle-weapon');
    expect(group).toMatchObject({ min: 0, max: 1, defaultOptionIds: [] });
    expect(group.replaces).toBeUndefined();
    expect(result.options.find((o) => o.id === 'pintle-weapon-combi-weapon')?.exclusiveWith).toEqual(['pintle-weapon-combi-bolter']);
    expect(diagnostics.carriedItemDefaults).toEqual([]);
  });

  it('leaves a group with its own default alone (an item carried in another slot stays a second copy)', () => {
    // The Venom shape: Combi-weapon swaps for the default Combi-bolter-less rifle; Combi-bolter is carried elsewhere.
    const pintle = pickGroup('pintle', 'Pintle weapon', limits(undefined, 1), pintleLinks + link('p3', 'Havoc launcher', 'hl'), 'hl');
    const { result, diagnostics } = build(rhino(pintle), 'm');
    expect(groupOf(result, 'pintle-weapon').defaultOptionIds).toEqual(['pintle-weapon-havoc-launcher']);
    expect(groupOf(result, 'pintle-weapon').replaces).toEqual(['havoc-launcher']);
    expect(diagnostics.carriedItemDefaults).toEqual([]);
  });

  it('leaves a required group (min 1) alone', () => {
    const { result } = build(rhino(pickGroup('pintle', 'Pintle weapon', limits(1, 1), pintleLinks)), 'm');
    expect(groupOf(result, 'pintle-weapon').defaultOptionIds).toEqual([]);
  });

  it('leaves a group that takes more than one pick alone', () => {
    const { result } = build(rhino(pickGroup('pintle', 'Pintle weapon', limits(undefined, 2), pintleLinks)), 'm');
    expect(groupOf(result, 'pintle-weapon').defaultOptionIds).toEqual([]);
    expect(groupOf(result, 'pintle-weapon').replaces).toBeUndefined();
  });

  it('leaves a group alone when no option has the carried item\'s name', () => {
    const { result } = build(rhino(pickGroup('pintle', 'Pintle weapon', limits(undefined, 1), link('p2', 'Combi-weapon', 'cw') + link('p3', 'Havoc launcher', 'hl'))), 'm');
    expect(groupOf(result, 'pintle-weapon').defaultOptionIds).toEqual([]);
  });

  it("makes BSData's own default the Ethereal's Hover Drone addition", () => {
    // "Wargear" container, nested "Hover Drone" group (no limits, default = the drone) holding one entry, max 1.
    const body =
      '<selectionEntry type="model" id="m" name="Ethereal"><selectionEntryGroups>' +
      '<selectionEntryGroup id="wargear" name="Wargear"><selectionEntryGroups>' +
      '<selectionEntryGroup id="drone-group" name="Hover Drone" defaultSelectionEntryId="drone"><selectionEntries>' +
      upgrade('drone', 'Hover Drone', 1) +
      '</selectionEntries></selectionEntryGroup></selectionEntryGroups></selectionEntryGroup></selectionEntryGroups></selectionEntry>';
    const { result } = build(body, 'm');
    expect(result.equipped).toEqual(['hover-drone']);
    expect(groupOf(result, 'hover-drone')).toMatchObject({ min: 0, max: 1, defaultOptionIds: ['hover-drone'], replaces: ['hover-drone'] });
  });

  it("keeps a carried Storm bolter separate from the Repressor's additional storm bolter slot", () => {
    // A carried link (min 1, max 1) and, in a container, the same item as an optional addition (max 1).
    const body =
      sharedWeapons([['sb', 'Storm bolter']]) +
      '<selectionEntry type="model" id="m" name="Repressor"><selectionEntryGroups>' +
      '<selectionEntryGroup id="wargear" name="Wargear"><entryLinks>' +
      link('carried', 'Storm bolter', 'sb', limits(1, 1)) +
      '</entryLinks><selectionEntryGroups>' +
      '<selectionEntryGroup id="may" name="May be equipped with"><entryLinks>' +
      link('extra', 'Storm bolter', 'sb', limits(undefined, 1)) +
      '</entryLinks></selectionEntryGroup></selectionEntryGroups></selectionEntryGroup></selectionEntryGroups></selectionEntry>';
    const { result } = build(body, 'm');
    expect(result.equipped).toEqual(['storm-bolter']);
    expect(groupOf(result, 'storm-bolter')).toMatchObject({ min: 0, max: 1, defaultOptionIds: [] });
    expect(groupOf(result, 'storm-bolter').replaces).toBeUndefined();
  });
});

describe('buildWargear: defaulted optional additions stay separate from un-defaulted multi-option groups (21.21)', () => {
  const rhinoItems: [string, string][] = [['cb', 'Combi-bolter'], ['cw', 'Combi-weapon'], ['hl', 'Havoc launcher']];
  const additionLink = (id: string, name: string, targetId: string, defaulted: boolean): string =>
    '<entryLink id="' +
    id +
    '" name="' +
    name +
    '" type="selectionEntry" targetId="' +
    targetId +
    '"' +
    (defaulted ? ' defaultAmount="1"' : '') +
    '>' +
    limits(undefined, 1) +
    '</entryLink>';
  const rhinoWithAddition = (addition: string, nestedGroups: string): string =>
    sharedWeapons(rhinoItems) +
    '<selectionEntry type="model" id="m" name="Chaos Rhino"><selectionEntryGroups>' +
    '<selectionEntryGroup id="wargear" name="Wargear"><entryLinks>' +
    addition +
    '</entryLinks><selectionEntryGroups>' +
    nestedGroups +
    '</selectionEntryGroups></selectionEntryGroup></selectionEntryGroups></selectionEntry>';
  const pintleLinks = link('p1', 'Combi-bolter', 'cb') + link('p2', 'Combi-weapon', 'cw');

  it('keeps a defaulted 1-option addition separate from a [0..1] no-default multi-option group so an additional slot is not swallowed', () => {
    const body = rhinoWithAddition(
      additionLink('cb-add', 'Combi-bolter', 'cb', true),
      pickGroup('pintle', 'Pintle weapon', limits(undefined, 1), pintleLinks)
    );
    const { result, diagnostics } = build(body, 'm');
    expect(result.equipped).toEqual(['combi-bolter']);
    expect(result.groups.map((g) => g.id)).toEqual(['combi-bolter', 'pintle-weapon']);
    expect(groupOf(result, 'combi-bolter')).toMatchObject({
      min: 0,
      max: 1,
      defaultOptionIds: ['combi-bolter'],
      replaces: ['combi-bolter'],
    });
    expect(groupOf(result, 'pintle-weapon')).toMatchObject({
      min: 0,
      max: 1,
      defaultOptionIds: [],
    });
    expect(diagnostics.carriedItemDefaults).toEqual([]);
  });

  it('does not absorb the addition when the multi-option group already has a default', () => {
    const body = rhinoWithAddition(
      additionLink('cb-add', 'Combi-bolter', 'cb', true),
      pickGroup('pintle', 'Pintle weapon', limits(undefined, 1), pintleLinks + link('p3', 'Havoc launcher', 'hl'), 'hl')
    );
    const { result, diagnostics } = build(body, 'm');
    expect(result.groups.map((g) => g.id)).toEqual(['combi-bolter', 'pintle-weapon']);
    expect(groupOf(result, 'combi-bolter')).toMatchObject({ defaultOptionIds: ['combi-bolter'], replaces: ['combi-bolter'] });
    expect(groupOf(result, 'pintle-weapon')).toMatchObject({ defaultOptionIds: ['pintle-weapon-havoc-launcher'], replaces: ['havoc-launcher'] });
    expect(diagnostics.carriedItemDefaults).toEqual([]);
  });

  it('leaves an un-defaulted optional addition (no defaultAmount) untouched', () => {
    const body = rhinoWithAddition(
      additionLink('cb-add', 'Combi-bolter', 'cb', false),
      pickGroup('pintle', 'Pintle weapon', limits(undefined, 1), pintleLinks)
    );
    const { result, diagnostics } = build(body, 'm');
    expect(result.equipped).toEqual([]);
    expect(result.groups.map((g) => g.id)).toEqual(['combi-bolter', 'pintle-weapon']);
    expect(groupOf(result, 'combi-bolter').defaultOptionIds).toEqual([]);
    expect(groupOf(result, 'combi-bolter').replaces).toBeUndefined();
    expect(groupOf(result, 'pintle-weapon').defaultOptionIds).toEqual([]);
    expect(groupOf(result, 'pintle-weapon').replaces).toBeUndefined();
    expect(diagnostics.carriedItemDefaults).toEqual([]);
  });

  it('keeps a non-defaultAmount addition separate even when the item is carried elsewhere', () => {
    const body =
      sharedWeapons(rhinoItems) +
      '<selectionEntry type="model" id="m" name="Chaos Rhino"><selectionEntryGroups>' +
      '<selectionEntryGroup id="wargear" name="Wargear"><entryLinks>' +
      link('carried', 'Combi-bolter', 'cb', limits(1, undefined)) +
      additionLink('cb-add', 'Combi-bolter', 'cb', false) +
      '</entryLinks><selectionEntryGroups>' +
      pickGroup('pintle', 'Pintle weapon', limits(undefined, 1), pintleLinks) +
      '</selectionEntryGroups></selectionEntryGroup></selectionEntryGroups></selectionEntry>';
    const { result } = build(body, 'm');
    expect(result.equipped).toEqual(['combi-bolter']);
    expect(result.groups.map((g) => g.id)).toEqual(['combi-bolter', 'pintle-weapon']);
    expect(groupOf(result, 'combi-bolter').defaultOptionIds).toEqual([]);
    expect(groupOf(result, 'pintle-weapon').defaultOptionIds).toEqual([]);
  });

  it('leaves the addition and multi-option group untouched when max > 1', () => {
    const body = rhinoWithAddition(
      additionLink('cb-add', 'Combi-bolter', 'cb', true),
      pickGroup('pintle', 'Pintle weapon', limits(undefined, 2), pintleLinks)
    );
    const { result, diagnostics } = build(body, 'm');
    expect(result.groups.map((g) => g.id)).toEqual(['combi-bolter', 'pintle-weapon']);
    expect(groupOf(result, 'combi-bolter')).toMatchObject({ defaultOptionIds: ['combi-bolter'], replaces: ['combi-bolter'] });
    expect(groupOf(result, 'pintle-weapon').defaultOptionIds).toEqual([]);
    expect(groupOf(result, 'pintle-weapon').replaces).toBeUndefined();
    expect(diagnostics.carriedItemDefaults).toEqual([]);
  });

  it('does not absorb or default when the item is already replaced by a non-addition group', () => {
    const primary = pickGroup('primary', 'Primary pintle', limits(undefined, 1), link('q1', 'Combi-bolter', 'cb') + link('q2', 'Havoc launcher', 'hl'), 'cb');
    const secondary = pickGroup('pintle', 'Pintle weapon', limits(undefined, 1), pintleLinks);
    const body = rhinoWithAddition(additionLink('cb-add', 'Combi-bolter', 'cb', true), primary + secondary);
    const { result, diagnostics } = build(body, 'm');
    expect(result.groups.map((g) => g.id)).toEqual(['combi-bolter', 'primary-pintle', 'pintle-weapon']);
    expect(groupOf(result, 'combi-bolter')).toMatchObject({ defaultOptionIds: ['combi-bolter'], replaces: ['combi-bolter'] });
    expect(groupOf(result, 'primary-pintle')).toMatchObject({ defaultOptionIds: ['primary-pintle-combi-bolter'], replaces: ['combi-bolter'] });
    expect(groupOf(result, 'pintle-weapon').defaultOptionIds).toEqual([]);
    expect(groupOf(result, 'pintle-weapon').replaces).toBeUndefined();
    expect(diagnostics.carriedItemDefaults).toEqual([]);
  });
});

describe('buildWargear: a starting loadout entry', () => {
  // A walker's two arms: exactly two of three weapons, BSData naming 'saw' as the default.
  const model =
    '<selectionEntry type="model" id="m" name="Walker">' +
    '<selectionEntryGroups><selectionEntryGroup id="arms" name="Arms" defaultSelectionEntryId="saw">' +
    '<selectionEntries>' +
    upgrade('gun', 'Gun') +
    upgrade('claw', 'Claw') +
    upgrade('saw', 'Saw', 1) +
    '</selectionEntries>' +
    limits(2, 2) +
    '</selectionEntryGroup></selectionEntryGroups></selectionEntry>';

  const withTable = (table: StartingLoadout[], unitId?: string) => {
    const index = indexOf(model);
    const diagnostics = newDiagnostics();
    const node = index.byId.get('m')?.node as XmlNode;
    const result = buildWargear(index, node, diagnostics, 'Test unit', unitId, table);
    return { result, diagnostics };
  };

  it('makes the named options the defaults, carried and replaced, instead of BSData\'s', () => {
    const entry: StartingLoadout = { groupId: 'arms', optionIds: ['gun', 'claw'] };
    const { result, diagnostics } = withTable([entry]);
    expect(result.groups[0].defaultOptionIds).toEqual(['arms-gun', 'arms-claw']);
    expect(result.groups[0].replaces).toEqual(['gun', 'claw']);
    expect(result.equipped).toEqual(['gun', 'claw']);
    expect(diagnostics.startingLoadouts.get(entry)).toEqual(['Test unit / Arms']);
  });

  it('takes away BSData\'s default for an empty list, in a group that requires a pick too', () => {
    // Without the entry 'saw' is the default and is carried.
    expect(withTable([]).result.groups[0].defaultOptionIds).toEqual(['arms-saw']);
    expect(withTable([]).result.equipped).toEqual(['saw']);

    const entry: StartingLoadout = { groupId: 'arms', optionIds: [] };
    const { result, diagnostics } = withTable([entry]);
    expect(result.groups[0].min).toBe(2);
    expect(result.groups[0].defaultOptionIds).toEqual([]);
    expect(result.groups[0]).not.toHaveProperty('replaces');
    expect(result.equipped).toEqual([]);
    expect(result.options.map((o) => o.name)).toEqual(['Gun', 'Claw', 'Saw']);
    expect(diagnostics.startingLoadouts.get(entry)).toEqual(['Test unit / Arms']);
  });

  it('lists an option twice for two copies, and carries its name once', () => {
    const { result } = withTable([{ groupId: 'arms', optionIds: ['claw', 'claw'] }]);
    expect(result.groups[0].defaultOptionIds).toEqual(['arms-claw', 'arms-claw']);
    expect(result.groups[0].replaces).toEqual(['claw']);
    expect(result.equipped).toEqual(['claw']);
  });

  it('fails on an option the group does not offer', () => {
    expect(() => withTable([{ groupId: 'arms', optionIds: ['lance'] }])).toThrow('matches 0 options');
  });

  it('fails on more copies than the option or the group holds', () => {
    expect(() => withTable([{ groupId: 'arms', optionIds: ['saw', 'saw'] }])).toThrow('capped at 1');
    expect(() => withTable([{ groupId: 'arms', optionIds: ['gun'] }])).toThrow('holds 2 to 2');
  });

  it('leaves an entry for another group or datasheet unused, for the run to fail on', () => {
    const other: StartingLoadout = { groupId: 'legs', optionIds: ['gun', 'claw'] };
    const scoped: StartingLoadout = { groupId: 'arms', datasheetId: 'sheet-1', optionIds: ['gun', 'claw'] };
    const { result, diagnostics } = withTable([other, scoped], 'sheet-2');
    expect(result.groups[0].defaultOptionIds).not.toContain('arms-gun');
    expect(unusedStartingLoadouts([other, scoped], diagnostics.startingLoadouts)).toEqual([other, scoped]);
    expect(withTable([scoped], 'sheet-1').result.groups[0].defaultOptionIds).toEqual(['arms-gun', 'arms-claw']);
  });

  it('turns a fixed option into carried gear and takes it off the choices', () => {
    const { result } = withTable([{ groupId: 'arms', fixedIds: ['saw'] }]);
    expect(result.options.map((o) => o.name)).toEqual(['Gun', 'Claw']);
    expect(result.equipped).toContain('saw');
    expect(result.groups[0].max).toBe(2);
  });
});

describe('buildWargear: a listed group linked on the model (task 20.10)', () => {
  // All names and ids are made up.
  const gadgets =
    '<sharedSelectionEntryGroups>' +
    '<selectionEntryGroup id="gear" name="Gadgets">' +
    limits(undefined, 3) +
    '<selectionEntries>' +
    upgrade('lantern', 'Lantern', 1) +
    upgrade('whistle', 'Whistle', 1) +
    '</selectionEntries></selectionEntryGroup>' +
    '<selectionEntryGroup id="library" name="Specialisms"><selectionEntries>' +
    upgrade('cook', 'Cook', 1) +
    upgrade('scribe', 'Scribe', 1) +
    '</selectionEntries></selectionEntryGroup>' +
    '<selectionEntryGroup id="wrapper" name="Kit"><selectionEntryGroups>' +
    '<selectionEntryGroup id="inner" name="Hat">' +
    limits(1, 1) +
    '<selectionEntries>' +
    upgrade('cap', 'Cap') +
    upgrade('hood', 'Hood') +
    '</selectionEntries></selectionEntryGroup>' +
    '</selectionEntryGroups></selectionEntryGroup>' +
    '</sharedSelectionEntryGroups>';
  const groupLink = (id: string, targetId: string, inner = ''): string =>
    '<entryLink id="' + id + '" name="Link ' + id + '" type="selectionEntryGroup" targetId="' + targetId + '">' + inner + '</entryLink>';
  const modelWith = (links: string): string => '<selectionEntry type="model" id="m" name="M"><entryLinks>' + links + '</entryLinks></selectionEntry>';
  const buildListed = (body: string, table: readonly ModelGroupLink[], unitId?: string): WargearBuild => {
    const index = indexOf(body);
    const model = index.byId.get('m');
    if (model === undefined) throw new Error('fixture has no model');
    return buildWargear(index, model.node as XmlNode, newDiagnostics(), 'Test unit', unitId, [], table);
  };
  const names = (result: WargearBuild): (string | undefined)[] => result.options.map((o) => o.name);

  it('follows a listed group whose entries are not weapons', () => {
    const result = buildListed(gadgets + modelWith(groupLink('l', 'gear')), [{ groupId: 'gear' }]);
    expect(names(result)).toEqual(['Lantern', 'Whistle']);
    expect(result.groups[0]).toMatchObject({ id: 'gadgets', min: 0, max: 3 });
    expect(result.followed.map((f) => f.groupId)).toEqual(['gadgets']);
  });

  it('does not follow a group that is not listed, such as a library', () => {
    const table: ModelGroupLink[] = [{ groupId: 'gear' }];
    const result = buildListed(gadgets + modelWith(groupLink('l', 'gear') + groupLink('k', 'library')), table);
    expect(names(result)).toEqual(['Lantern', 'Whistle']);
  });

  it('follows a listed wrapper that holds only groups', () => {
    const result = buildListed(gadgets + modelWith(groupLink('l', 'wrapper')), [{ groupId: 'wrapper' }]);
    expect(names(result)).toEqual(['Cap', 'Hood']);
    expect(result.groups.map((g) => g.name)).toEqual(['Hat']);
  });

  it("lets the link's limits win over the target's", () => {
    const result = buildListed(gadgets + modelWith(groupLink('l', 'gear', limits(1, 2))), [{ groupId: 'gear' }]);
    expect(result.groups[0]).toMatchObject({ min: 1, max: 2 });
  });

  it('still follows a group of weapons only with an empty table', () => {
    const body =
      '<sharedSelectionEntryGroups><selectionEntryGroup id="arms" name="Arms">' +
      limits(1, 1) +
      '<entryLinks><entryLink id="a" name="Stick" type="selectionEntry" targetId="stick"/>' +
      '<entryLink id="b" name="Sling" type="selectionEntry" targetId="sling"/></entryLinks>' +
      '</selectionEntryGroup></sharedSelectionEntryGroups><sharedSelectionEntries>' +
      ['stick', 'sling']
        .map((id) => '<selectionEntry type="upgrade" id="' + id + '" name="' + id + '"><profiles><profile typeName="Melee Weapons" name="' + id + '"/></profiles></selectionEntry>')
        .join('') +
      '</sharedSelectionEntries>';
    expect(names(buildListed(body + modelWith(groupLink('l', 'arms')), []))).toEqual(['Stick', 'Sling']);
    // The same link to a group with no weapon is left alone.
    expect(names(buildListed(gadgets + modelWith(groupLink('l', 'gear')), []))).toEqual([]);
  });

  it('leaves out the listed entries', () => {
    const result = buildListed(gadgets + modelWith(groupLink('l', 'gear')), [{ groupId: 'gear', leftOut: ['whistle'] }]);
    expect(names(result)).toEqual(['Lantern']);
  });

  it('fails on a left-out id the group does not hold', () => {
    expect(() => buildListed(gadgets + modelWith(groupLink('l', 'gear')), [{ groupId: 'gear', leftOut: ['nothing'] }])).toThrow(/holds no entry nothing/);
  });

  it('names the table entries no model linked', () => {
    const table: ModelGroupLink[] = [{ groupId: 'gear' }, { groupId: 'no-such-group' }];
    const result = buildListed(gadgets + modelWith(groupLink('l', 'gear')), table);
    const used = new Set(result.followed.map((f) => f.entry));
    expect(unusedModelGroupLinks(table, used).map((e) => e.groupId)).toEqual(['no-such-group']);
  });

  describe('a cap over the whole unit', () => {
    // One pick in the unit, two at exactly 6 models.
    const unitCap = (modifierType: string): string =>
      '<constraints><constraint type="max" value="1" field="selections" scope="sheet" id="per-unit"/></constraints>' +
      '<modifiers><modifier type="' + modifierType + '" value="1" field="per-unit"><conditions>' +
      '<condition type="equalTo" value="6" field="selections" scope="sheet" childId="model"/>' +
      '</conditions></modifier></modifiers>';
    const onePick =
      '<sharedSelectionEntryGroups><selectionEntryGroup id="gear" name="Gadgets">' +
      limits(undefined, 1) +
      '<selectionEntries>' +
      upgrade('lantern', 'Lantern', 1) +
      upgrade('whistle', 'Whistle', 1) +
      '</selectionEntries></selectionEntryGroup></sharedSelectionEntryGroups>';
    const table: ModelGroupLink[] = [{ groupId: 'gear', sharedUnitCap: true }];
    const capped = (link: string): Record<string, ModelGroup> => {
      const build = buildListed(onePick + modelWith(link), table, 'sheet');
      const groupOfModels = (id: string): ModelGroup => ({
        id,
        name: id,
        category: 'follower',
        stats: { movement: 0, toughness: 0, save: '-', wounds: 0, leadership: '-', objectiveControl: 0 },
        minQuantity: 0,
        maxQuantity: 6,
        availableOptions: build.options.map((o) => ({ ...o })),
        equippedWargear: [],
        wargearGroups: build.groups,
      });
      const groups = { a: groupOfModels('a'), b: groupOfModels('b') };
      attachSharedUnitCaps([{ group: groups.a, build }, { group: groups.b, build }], 'sheet');
      return groups;
    };
    const unitMax = (modelGroups: Record<string, ModelGroup>, optionId: string, a: number, wargear: Record<string, Record<string, number>>): number | null | undefined =>
      effectiveOptionLimits({ modelGroups }, 'a', optionId, { composition: { a, b: 1 }, wargear })?.unitMax;

    it('gives each option the cap less the picks of the other, in any model group', () => {
      const groups = capped(groupLink('l', 'gear', unitCap('increment')));
      expect(unitMax(groups, 'gadgets-lantern', 2, {})).toBe(1);
      expect(unitMax(groups, 'gadgets-lantern', 2, { b: { 'gadgets-whistle': 1 } })).toBe(0);
      expect(unitMax(groups, 'gadgets-whistle', 2, { a: { 'gadgets-lantern': 1 } })).toBe(0);
      // Copies of the option itself are counted against its own cap by the app, not taken off it.
      expect(unitMax(groups, 'gadgets-lantern', 2, { b: { 'gadgets-lantern': 1 } })).toBe(1);
    });

    it('carries the change at a model count', () => {
      const groups = capped(groupLink('l', 'gear', unitCap('increment')));
      expect(unitMax(groups, 'gadgets-lantern', 5, {})).toBe(2);
      expect(unitMax(groups, 'gadgets-lantern', 5, { b: { 'gadgets-whistle': 1 } })).toBe(1);
      expect(unitMax(groups, 'gadgets-lantern', 4, {})).toBe(1);
    });

    it('fails on a link with no cap across the unit, or a modifier it cannot read', () => {
      expect(() => capped(groupLink('l', 'gear'))).toThrow(/no single cap/);
      expect(() => capped(groupLink('l', 'gear', unitCap('set')))).toThrow(/not a plain change/);
    });
  });
});

describe('buildWargear: an optional weapon placed directly on a model', () => {
  // A weapon the model may add only while it holds the long gun: max 1, set to 0 without it.
  const censer =
    '<selectionEntry type="upgrade" id="censer" name="Blaze censer">' +
    '<constraints><constraint type="max" value="1" field="selections" scope="parent" shared="true" id="censer-max"/></constraints>' +
    '<modifiers><modifier type="set" value="0" field="censer-max"><conditions>' +
    '<condition type="lessThan" value="1" field="selections" scope="parent" childId="a001-0001" shared="true" includeChildSelections="true"/>' +
    '</conditions></modifier></modifiers></selectionEntry>';
  const body =
    '<selectionEntry type="unit" id="ds" name="Preachers"><selectionEntries>' +
    '<selectionEntry type="model" id="m" name="Preacher">' +
    '<selectionEntries>' + censer + '</selectionEntries>' +
    '<selectionEntryGroups><selectionEntryGroup id="gun" name="Weapon" defaultSelectionEntryId="a001-0001">' +
    limits(1, 1) +
    '<selectionEntries>' + upgrade('a001-0001', 'Long gun', 1) + upgrade('short-gun', 'Short gun', 1) + '</selectionEntries>' +
    '</selectionEntryGroup></selectionEntryGroups>' +
    '</selectionEntry></selectionEntries></selectionEntry>';

  const builtWith = (listed: readonly string[]): { unit: Unit; used: string[] } => {
    const index = indexOf(body);
    const node = index.byId.get('m')?.node as XmlNode;
    const diagnostics = newDiagnostics();
    const wargear = buildWargear(index, node, diagnostics, 'Test unit', undefined, [], [], listed);
    const group: ModelGroup = {
      id: 'preacher',
      name: 'Preacher',
      category: 'follower',
      stats: { movement: 6, toughness: 3, save: '6+', wounds: 1, leadership: '7+', objectiveControl: 1 },
      minQuantity: 1,
      maxQuantity: 1,
      availableOptions: wargear.options,
      equippedWargear: wargear.equipped,
      wargearGroups: wargear.groups,
      wargearNames: wargear.names,
      typeId: 'preacher',
      typeName: 'Preacher',
    };
    attachLimits(index, index.byId.get('ds')?.node as XmlNode, { name: 'Preachers', faction: 'Test' }, [{ group, node, wrapperId: '', build: wargear }], diagnostics);
    const unit: Unit = {
      id: 'preachers',
      name: 'Preachers',
      faction: 'Test',
      role: 'ELITES',
      basePoints: 10,
      stats: group.stats,
      options: [],
      weapons: [],
      abilities: [],
      modelGroups: { preacher: group },
      pointTiers: [{ composition: { preacher: 1 }, points: 10 }],
      composition: { preacher: 1 },
    };
    return { unit, used: Array.from(diagnostics.directOptions) };
  };

  it('offers a listed entry as an addition nobody starts with', () => {
    const { unit, used } = builtWith(['censer']);
    const group = unit.modelGroups?.preacher;
    expect(group?.wargearGroups?.find((g) => g.id === 'blaze-censer')).toMatchObject({ min: 0, max: 1, defaultOptionIds: [] });
    expect(group?.availableOptions.find((o) => o.id === 'blaze-censer')?.name).toBe('Blaze censer');
    expect(group?.equippedWargear).not.toContain('blaze-censer');
    expect(used).toEqual(['censer']);
  });

  it('drops an entry that is not listed', () => {
    const { unit, used } = builtWith([]);
    expect(unit.modelGroups?.preacher.availableOptions.map((o) => o.id)).not.toContain('blaze-censer');
    expect(used).toEqual([]);
  });

  it('allows it only while the gun it needs is held', () => {
    const { unit } = builtWith(['censer']);
    const maxWith = (gun: string): number | null | undefined =>
      effectiveGroupBounds(unit, 'preacher', 'blaze-censer', { composition: { preacher: 1 }, wargear: { preacher: { [gun]: 1 } } })?.max;
    expect(maxWith('weapon-long-gun')).toBe(1);
    expect(maxWith('weapon-short-gun')).toBe(0);
  });

  it('is warned about when the gun is swapped away, and refused beside the other gun', () => {
    const { unit } = builtWith(['censer']);
    const swap = (u: Unit): Unit => applyTypeWargearChange(u, 'preacher', 'weapon-short-gun', 'select');
    const add = (u: Unit): Unit => applyTypeWargearChange(u, 'preacher', 'blaze-censer', 'add');
    expect(getUnitTypeWarnings(add(unit))).toEqual([]);
    expect(getUnitTypeWarnings(swap(add(unit))).join(' ')).toContain('Blaze censer');
    const swapped = swap(unit);
    expect(add(swapped)).toBe(swapped);
  });

  it('reports a listed id that no model offers', () => {
    expect(unusedDirectOptions(['censer', 'gone'], new Set(['censer']))).toEqual(['gone']);
  });
});

describe('optionPointsOf', () => {
  const cost = (points: number): string => '<costs><cost name="pts" value="' + String(points) + '"/></costs>';
  const paid = (id: string, name: string, points: number, bounds: string): string =>
    '<selectionEntry type="upgrade" id="' + id + '" name="' + name + '">' + bounds + cost(points) + '</selectionEntry>';
  const pointsOf = (entries: string): Record<string, number> | undefined => {
    const { result } = build(
      '<selectionEntry type="model" id="m" name="Barrow"><selectionEntryGroups>' +
        '<selectionEntryGroup id="w" name="Wargear"><selectionEntries>' + entries + '</selectionEntries>' +
        '</selectionEntryGroup></selectionEntryGroups></selectionEntry>',
      'm'
    );
    const group = {
      id: 'barrow',
      name: 'Barrow',
      category: 'follower',
      stats: { movement: 0, toughness: 6, save: '3+', wounds: 8, leadership: '7+', objectiveControl: 0 },
      minQuantity: 1,
      maxQuantity: 1,
      availableOptions: result.options,
      equippedWargear: result.equipped,
      wargearNames: result.names,
    } satisfies ModelGroup;
    return optionPointsOf([{ group, build: result }], 'Test unit');
  };

  it('prices an option by the price of its own entry', () => {
    expect(pointsOf(paid('a', 'Gun Deck (Mk II)', 15, limits(undefined, 1)) + upgrade('b', 'Flag', 1))).toEqual({
      'gun deck mk ii': 15,
    });
  });

  it('gives no price to an option that can never be picked', () => {
    expect(pointsOf(paid('a', 'Far Anchor', 25, limits(0, 0)))).toBeUndefined();
  });

  it('prices an option a modifier can open', () => {
    const opened =
      '<selectionEntry type="upgrade" id="a" name="Far Anchor">' +
      '<constraints><constraint type="max" value="0" field="selections" scope="parent" shared="true" id="anchor-max"/></constraints>' +
      cost(25) + '</selectionEntry>';
    const { result } = build(
      '<selectionEntry type="model" id="m" name="Barrow"><selectionEntryGroups><selectionEntryGroup id="w" name="Wargear">' +
        '<selectionEntries>' + opened + '</selectionEntries></selectionEntryGroup></selectionEntryGroups></selectionEntry>',
      'm'
    );
    result.groups[0].limitModifiers = [{ field: 'max', op: 'set', value: 1 }];
    const group: ModelGroup = {
      id: 'barrow',
      name: 'Barrow',
      category: 'follower',
      stats: { movement: 0, toughness: 6, save: '3+', wounds: 8, leadership: '7+', objectiveControl: 0 },
      minQuantity: 1,
      maxQuantity: 1,
      availableOptions: result.options,
      equippedWargear: result.equipped,
    };
    expect(optionPointsOf([{ group, build: result }], 'Test unit')).toEqual({ 'far anchor': 25 });
  });

  /** One model per list of entries, each with the same gear carried. */
  const modelsOf = (entries: string[], carried: Record<string, string> = {}) =>
    entries.map((xml, i) => {
      const { result } = build(
        '<selectionEntry type="model" id="m" name="Barrow"><selectionEntryGroups><selectionEntryGroup id="w" name="Wargear">' +
          '<selectionEntries>' + xml + '</selectionEntries></selectionEntryGroup></selectionEntryGroups></selectionEntry>',
        'm'
      );
      const group: ModelGroup = {
        id: 'barrow-' + String(i),
        name: 'Barrow',
        category: 'follower',
        stats: { movement: 0, toughness: 6, save: '3+', wounds: 8, leadership: '7+', objectiveControl: 0 },
        minQuantity: 1,
        maxQuantity: 1,
        availableOptions: result.options,
        equippedWargear: Object.keys(carried),
        wargearNames: carried,
      };
      return { group, build: result };
    });
  const deck = (points: number, max = 1): string => paid('a', 'Gun Deck', points, limits(undefined, max));

  it('fails on a priced item that is also carried gear', () => {
    expect(() => optionPointsOf(modelsOf([deck(15)], { x: 'Gun Deck' }), 'Test unit')).toThrow(
      'Test unit: a priced item is also carried gear: gun deck'
    );
  });

  it('fails on one name with two prices', () => {
    expect(() => optionPointsOf(modelsOf([deck(15), deck(20)]), 'Test unit')).toThrow('Test unit: two prices for ');
  });

  it('fails on a name that is free on one model and priced on another', () => {
    for (const entries of [[deck(0), deck(15)], [deck(15), deck(0)]]) {
      expect(() => optionPointsOf(modelsOf(entries), 'Test unit')).toThrow('Test unit: two prices for ');
    }
  });

  it('ignores the price of an option that can never be picked', () => {
    expect(optionPointsOf(modelsOf([deck(15), deck(0, 0)]), 'Test unit')).toEqual({ 'gun deck': 15 });
  });

  it('has none when no entry has a price', () => {
    expect(pointsOf(upgrade('b', 'Flag', 1) + paid('a', 'Free deck', 0, limits(undefined, 1)))).toBeUndefined();
  });
});

describe('buildWargear: task 21.21 missing weapon rules', () => {
  const rangedProfile = (id: string, name: string): string =>
    '<profile name="' +
    name +
    '" typeName="Ranged Weapons" id="' +
    id +
    '">' +
    '<characteristics><characteristic name="Range">12"</characteristic></characteristics></profile>';

  it('keeps a single-option [0..1] optional group as a choice group', () => {
    const body =
      sharedWeapons([['opt-a', 'Rack Pod']]) +
      modelOf(pickGroup('rack-pod', 'Rack Pod', limits(0, 1), link('l1', 'Rack Pod', 'opt-a', limits(undefined, 1))));
    const { result } = build(body, 'm');
    expect(groupOf(result, 'rack-pod')).toMatchObject({ min: 0, max: 1, defaultOptionIds: [] });
    expect(result.options.map((o) => o.id)).toEqual(['rack-pod-rack-pod']);
  });

  it('emits a defaulted counter group for min >= 1 with max > min in container and direct model entries', () => {
    const body =
      sharedWeapons([['auto-a', 'Twin Pod'], ['spray-a', 'Foam Nozzle']]) +
      '<selectionEntry type="model" id="m" name="Bunker">' +
      '<entryLinks>' +
      '<entryLink id="direct-foam" name="Foam Nozzle" type="selectionEntry" targetId="spray-a">' +
      '<constraints>' +
      '<constraint type="min" value="1" field="selections" scope="parent" shared="true" id="f-min"/>' +
      '<constraint type="max" value="1" field="selections" scope="parent" shared="true" id="f-max"/>' +
      '</constraints>' +
      '<modifiers><modifier type="set" value="2" field="f-max"/></modifiers>' +
      '</entryLink>' +
      '</entryLinks>' +
      '<selectionEntryGroups>' +
      '<selectionEntryGroup id="w" name="Wargear"><entryLinks>' +
      link('c-pod', 'Twin Pod', 'auto-a', limits(1, 4)) +
      '</entryLinks></selectionEntryGroup>' +
      '</selectionEntryGroups></selectionEntry>';
    const { result } = build(body, 'm');
    expect(result.equipped).toEqual(['twin-pod', 'foam-nozzle']);
    expect(groupOf(result, 'twin-pod')).toMatchObject({
      min: 1,
      max: 4,
      defaultOptionIds: ['twin-pod'],
      replaces: ['twin-pod'],
    });
    expect(groupOf(result, 'foam-nozzle')).toMatchObject({
      min: 1,
      max: 2,
      defaultOptionIds: ['foam-nozzle'],
      replaces: ['foam-nozzle'],
    });
  });

  it('scans direct entryLinks on the model node when listed in DIRECT_OPTION_ENTRIES', () => {
    const body =
      sharedWeapons([['claw', 'Twin Claw']]) +
      modelOf('', '<entryLinks>' + link('link-claw', 'Twin Claw', 'claw', limits(undefined, 1)) + '</entryLinks>');
    const index = indexOf(body);
    const model = index.byId.get('m');
    if (model === undefined) throw new Error('missing model');
    const diagnostics = newDiagnostics();
    const result = buildWargear(index, model.node as XmlNode, diagnostics, 'Test unit', 'u1', [], [], ['link-claw']);
    expect(groupOf(result, 'twin-claw')).toMatchObject({ min: 0, max: 1, defaultOptionIds: [] });
    expect(diagnostics.directOptions.size).toBe(1);
    expect(unusedDirectOptions(['link-claw'], diagnostics.directOptions)).toEqual([]);
  });

  it('attaches unit-level weapon additions from UNIT_WEAPON_OPTIONS with unitMax and modifiers', () => {
    const body =
      '<selectionEntry type="unit" id="u1" name="Squad">' +
      '<selectionEntries>' +
      '<selectionEntry type="upgrade" id="unit-wpn" name="Satchel Charge">' +
      '<constraints><constraint type="max" value="1" field="selections" scope="parent" shared="true" id="sc-max"/></constraints>' +
      '<modifiers><modifier type="increment" value="1" field="sc-max">' +
      '<conditions><condition type="atLeast" value="10" field="selections" scope="parent" childId="model"/></conditions>' +
      '</modifier></modifiers>' +
      '</selectionEntry>' +
      '</selectionEntries>' +
      '</selectionEntry>' +
      '<selectionEntry type="model" id="trooper" name="Trooper"></selectionEntry>';
    const index = indexOf(body);
    const model = index.byId.get('trooper');
    const unit = index.byId.get('u1');
    if (model === undefined || unit === undefined) throw new Error('missing node');
    const diagnostics = newDiagnostics();
    const wargear = buildWargear(
      index,
      model.node as XmlNode,
      diagnostics,
      'Test unit',
      'u1',
      [],
      [],
      [],
      unit.node as XmlNode,
      [{ entryId: 'unit-wpn', modelId: 'trooper' }]
    );
    expect(wargear.options).toHaveLength(1);
    expect(wargear.options[0]).toMatchObject({ id: 'satchel-charge', unitMax: 1 });
    const dummyGroup: ModelGroup = {
      id: 'trooper',
      name: 'Trooper',
      category: 'follower',
      stats: { movement: 6, toughness: 4, save: '4+', wounds: 1, leadership: '7+', objectiveControl: 1 },
      minQuantity: 5,
      maxQuantity: 10,
      availableOptions: wargear.options,
      equippedWargear: wargear.equipped,
      wargearGroups: wargear.groups,
    };
    attachLimits(index, unit.node as XmlNode, { name: 'Squad', faction: 'Test' }, [
      { group: dummyGroup, node: model.node as XmlNode, wrapperId: '', build: wargear },
    ], diagnostics);
    expect(wargear.options[0].limitModifiers).toEqual([
      { field: 'unitMax', op: 'add', value: 1, when: { count: { kind: 'models' }, op: 'atLeast', value: 10 } },
    ]);
  });

  it('adds omitted group options and applies option name overrides', () => {
    const body =
      sharedWeapons([['opt-base', 'Iron Blade'], ['opt-extra', 'Arc Pistol']]) +
      modelOf(pickGroup('sidearm', 'Sidearm', limits(1, 1), link('l1', 'Iron Blade', 'opt-base'), 'l1'));
    const index = indexOf(body);
    const model = index.byId.get('m');
    if (model === undefined) throw new Error('missing model');
    const diagnostics = newDiagnostics();
    const result = buildWargear(
      index,
      model.node as XmlNode,
      diagnostics,
      'Test unit',
      'u1',
      [],
      [],
      [],
      undefined,
      [],
      [{ groupId: 'sidearm', options: [{ name: 'Arc Pistol', targetId: 'opt-extra' }] }],
      [{ entryId: 'l1', name: 'Iron Blade and Stubber' }]
    );
    expect(result.options.map((o) => o.name)).toEqual(['Iron Blade and Stubber', 'Arc Pistol']);
    expect(result.equipped).toEqual(['iron-blade']);
    expect(groupOf(result, 'sidearm').replaces).toEqual(['iron-blade']);
  });

  it('collects unconstrained inline weapon selectionEntries directly on a model entry', () => {
    const body =
      '<selectionEntry type="model" id="m" name="Rider">' +
      '<selectionEntries>' +
      '<selectionEntry type="upgrade" id="inline-gun" name="Light Carbine">' +
      '<profiles>' +
      rangedProfile('p-gun', 'Light Carbine') +
      '</profiles>' +
      '</selectionEntry>' +
      '<selectionEntry type="upgrade" id="inline-note" name="Scout Rule Only">' +
      '</selectionEntry>' +
      '</selectionEntries>' +
      '</selectionEntry>';
    const { result } = build(body, 'm');
    expect(result.equipped).toEqual(['light-carbine']);
  });
});
