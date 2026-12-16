import { describe, expect, it } from 'vitest';
import { XMLParser } from 'fast-xml-parser';

import { attr, isNode, newDiagnostics } from './common';
import type { IndexedNode, RunDiagnostics, SourceIndex, XmlNode } from './common';
import { buildWargear } from './wargear';
import type { WargearBuild } from './wargear';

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
