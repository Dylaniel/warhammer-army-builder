import { describe, expect, it } from 'vitest';
import { XMLParser } from 'fast-xml-parser';

import type { LimitCount, LimitModifier, LimitWhen, ModelGroup } from '../../src/types/army';
import { attr, isNode, newDiagnostics } from './common';
import type { IndexedNode, RunDiagnostics, SourceIndex, XmlNode } from './common';
import { attachLimits, modelBoundsAt } from './limits';
import type { LimitModelInput } from './limits';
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

interface ModelFixture {
  groupId: string;
  nodeId: string;
  min?: number;
  max?: number;
  wrapperId?: string;
  /** Every group above the model, outermost first (default: just `wrapperId`). */
  wrapperPath?: string[];
}

const STATS = { movement: 6, toughness: 4, save: '3+', wounds: 2, leadership: '6+', objectiveControl: 1 };

/** Builds the model groups of a fixture datasheet and runs the limits step over them. */
const run = (
  body: string,
  datasheetId: string,
  models: ModelFixture[]
): { groups: Record<string, ModelGroup>; builds: Record<string, WargearBuild>; diagnostics: RunDiagnostics } => {
  const index = indexOf(body);
  const diagnostics = newDiagnostics();
  const datasheet = (index.byId.get(datasheetId) as IndexedNode).node as XmlNode;
  const groups: Record<string, ModelGroup> = {};
  const builds: Record<string, WargearBuild> = {};
  const inputs: LimitModelInput[] = models.map((m) => {
    const node = (index.byId.get(m.nodeId) as IndexedNode).node as XmlNode;
    const build = buildWargear(index, node, diagnostics, 'Test / ' + m.groupId, datasheetId);
    const group: ModelGroup = {
      id: m.groupId,
      name: m.groupId,
      category: 'follower',
      stats: STATS,
      minQuantity: m.min === undefined ? 0 : m.min,
      maxQuantity: m.max === undefined ? 1 : m.max,
      availableOptions: build.options,
      equippedWargear: build.equipped,
    };
    if (build.groups.length > 0) group.wargearGroups = build.groups;
    groups[m.groupId] = group;
    builds[m.groupId] = build;
    const input: LimitModelInput = { group, node, wrapperId: m.wrapperId === undefined ? '' : m.wrapperId, build };
    if (m.wrapperPath !== undefined) input.wrapperPath = m.wrapperPath;
    return input;
  });
  attachLimits(index, datasheet, { name: 'Test unit', faction: 'Test' }, inputs, diagnostics);
  return { groups, builds, diagnostics };
};

const statOf = (map: Map<string, { mods: Set<XmlNode> }>, fragment: string): number => {
  let n = 0;
  map.forEach((v, k) => {
    if (k.indexOf(fragment) !== -1) n += v.mods.size;
  });
  return n;
};

const cons = (id: string, type: 'min' | 'max', value: number, scope = 'parent'): string =>
  '<constraint type="' + type + '" value="' + String(value) + '" field="selections" scope="' + scope + '" shared="true" id="' + id + '"/>';

const link = (id: string, name: string, target: string, inner = ''): string =>
  '<entryLink import="true" name="' + name + '" hidden="false" type="selectionEntry" id="' + id + '" targetId="' + target + '">' + inner + '</entryLink>';

const weapon = (id: string, name: string): string => '<selectionEntry type="upgrade" id="' + id + '" name="' + name + '"/>';

const test = (type: string, value: number, scope: string, childId: string): string =>
  '<condition type="' + type + '" value="' + String(value) + '" field="selections" scope="' + scope + '" childId="' + childId + '" shared="true"/>';

const mod = (type: string, field: string, value: string, inner: string): string =>
  '<modifier type="' + type + '" value="' + value + '" field="' + field + '">' + inner + '</modifier>';

/** The Sternguard Veteran Squad in miniature: a wrapper of models, a special weapon model, a sergeant. */
const STERNGUARD =
  weapon('aa01-0001', 'Combi-weapon') +
  weapon('aa01-0002', 'Bolt rifle') +
  weapon('aa01-0003', 'Power fist') +
  weapon('aa01-0004', 'Chainsword') +
  '<selectionEntry type="unit" id="d501-0001" name="Sternguard Veteran Squad">' +
  '<selectionEntryGroups><selectionEntryGroup id="d501-0002" name="Sternguard Veterans">' +
  '<constraints>' + cons('c501-0001', 'min', 5) + cons('c501-0002', 'max', 10) + '</constraints>' +
  '<selectionEntries>' +
  '<selectionEntry type="model" id="d501-0010" name="Sternguard Veteran w/ Bolt Rifle"><constraints>' + cons('c501-0010', 'max', 9) + '</constraints></selectionEntry>' +
  '<selectionEntry type="model" id="d501-0011" name="Sternguard Veteran w/ Special Weapon">' +
  '<constraints>' + cons('c501-0011', 'max', 1) + '</constraints>' +
  '<modifiers>' + mod('increment', 'c501-0011', '1', '<conditions>' + test('equalTo', 10, 'd501-0001', 'd501-0002') + '</conditions>') + '</modifiers>' +
  '</selectionEntry>' +
  '<selectionEntry type="model" id="d501-0012" name="Sternguard Veteran Sergeant">' +
  '<constraints>' + cons('c501-0012', 'min', 1) + cons('c501-0013', 'max', 1) + '</constraints>' +
  '<selectionEntryGroups>' +
  '<selectionEntryGroup name="Weapon Option" id="d501-0020" defaultSelectionEntryId="l501-0002"><constraints>' + cons('c501-0020', 'min', 1) + cons('c501-0021', 'max', 1) + '</constraints><entryLinks>' +
  link('l501-0001', 'Combi-weapon', 'aa01-0001') + link('l501-0002', 'Bolt rifle', 'aa01-0002') +
  '</entryLinks></selectionEntryGroup>' +
  '<selectionEntryGroup name="Melee Option" id="d501-0021"><constraints>' + cons('c501-0030', 'max', 1) + '</constraints>' +
  '<modifiers>' + mod('set', 'c501-0030', '0', '<conditions>' + test('atLeast', 1, 'd501-0012', 'aa01-0001') + '</conditions>') + '</modifiers>' +
  '<entryLinks>' + link('l501-0003', 'Power fist', 'aa01-0003') + link('l501-0004', 'Chainsword', 'aa01-0004') + '</entryLinks></selectionEntryGroup>' +
  '</selectionEntryGroups></selectionEntry>' +
  '</selectionEntries></selectionEntryGroup></selectionEntryGroups></selectionEntry>';

const STERNGUARD_MODELS: ModelFixture[] = [
  { groupId: 'veteran', nodeId: 'd501-0010', min: 0, max: 9, wrapperId: 'd501-0002' },
  { groupId: 'special', nodeId: 'd501-0011', min: 0, max: 1, wrapperId: 'd501-0002' },
  { groupId: 'sergeant', nodeId: 'd501-0012', min: 1, max: 1, wrapperId: 'd501-0002' },
];

describe('attachLimits: the two Sternguard rules', () => {
  const result = run(STERNGUARD, 'd501-0001', STERNGUARD_MODELS);

  it('adds one to the special weapon veteran at exactly 10 models in the unit', () => {
    expect(result.groups.special.limitModifiers).toEqual([
      { field: 'max', op: 'add', value: 1, when: { count: { kind: 'models' }, op: 'equalTo', value: 10 } },
    ]);
    expect(result.groups.veteran.limitModifiers).toBeUndefined();
  });

  it("closes the sergeant's melee group once a combi-weapon is taken", () => {
    const melee = result.groups.sergeant.wargearGroups?.find((g) => g.name === 'Melee Option');
    expect(melee?.limitModifiers).toEqual([
      {
        field: 'max',
        op: 'set',
        value: 0,
        when: { count: { kind: 'option', refs: [{ modelGroupId: 'sergeant', optionId: 'weapon-option-combi-weapon' }] }, op: 'atLeast', value: 1 },
      },
    ]);
    const weaponGroup = result.groups.sergeant.wargearGroups?.find((g) => g.name === 'Weapon Option');
    expect(weaponGroup?.limitModifiers).toBeUndefined();
  });

  it('counts both as carried', () => {
    expect(statOf(result.diagnostics.limits.carried, 'model count')).toBe(1);
    expect(statOf(result.diagnostics.limits.carried, 'option or group picks')).toBe(1);
    expect(result.diagnostics.limits.notCarried.size).toBe(0);
  });
});

/** One model with a pick-one group and the given modifier XML on a second group "Sidearm" (max 1). */
const oneModel = (sidearmInner: string, extraWeapons = ''): string =>
  weapon('bb01-0001', 'Plasma gun') + weapon('bb01-0002', 'Meltagun') + weapon('bb01-0003', 'Pistol') + weapon('bb01-0004', 'Knife') + extraWeapons +
  '<selectionEntry type="model" id="d601-0001" name="Trooper">' +
  '<selectionEntryGroups>' +
  '<selectionEntryGroup name="Special" id="d601-0010"><constraints>' + cons('c601-0010', 'max', 1) + '</constraints><entryLinks>' +
  link('l601-0001', 'Plasma gun', 'bb01-0001') + link('l601-0002', 'Meltagun', 'bb01-0002') + '</entryLinks></selectionEntryGroup>' +
  '<selectionEntryGroup name="Sidearm" id="d601-0011"><constraints>' + cons('c601-0011', 'min', 0) + cons('c601-0012', 'max', 1) + '</constraints>' + sidearmInner + '<entryLinks>' +
  link('l601-0003', 'Pistol', 'bb01-0003') + link('l601-0004', 'Knife', 'bb01-0004') + '</entryLinks></selectionEntryGroup>' +
  '</selectionEntryGroups></selectionEntry>';
const TROOPER: ModelFixture[] = [{ groupId: 'trooper', nodeId: 'd601-0001', min: 1, max: 5 }];
const sidearmOf = (r: ReturnType<typeof run>): LimitModifier[] | undefined => r.groups.trooper.wargearGroups?.find((g) => g.name === 'Sidearm')?.limitModifiers;

describe('attachLimits: conditions and repeats', () => {
  it('reads and/or condition groups into all / any', () => {
    const inner =
      '<modifiers>' +
      mod(
        'set',
        'c601-0012',
        '0',
        '<conditionGroups><conditionGroup type="or"><conditions>' +
          test('atLeast', 1, 'parent', 'bb01-0001') +
          '</conditions><conditionGroups><conditionGroup type="and"><conditions>' +
          test('atLeast', 2, 'unit', 'model') +
          test('lessThan', 6, 'unit', 'model') +
          '</conditions></conditionGroup></conditionGroups></conditionGroup></conditionGroups>'
      ) +
      '</modifiers>';
    const r = run(oneModel(inner), 'd601-0001', TROOPER);
    const trooperPlasma = { count: { kind: 'option', refs: [{ modelGroupId: 'trooper', optionId: 'special-plasma-gun' }] }, op: 'atLeast', value: 1 };
    expect(sidearmOf(r)).toEqual([
      {
        field: 'max',
        op: 'set',
        value: 0,
        when: {
          any: [
            trooperPlasma,
            { all: [{ count: { kind: 'models' }, op: 'atLeast', value: 2 }, { count: { kind: 'models' }, op: 'lessThan', value: 6 }] },
          ],
        },
      },
    ]);
  });

  it('turns a repeat into perCount, with decrement as a negative add', () => {
    const repeat = (value: number): string => '<repeats><repeat value="' + String(value) + '" repeats="1" field="selections" scope="parent" childId="bb01-0001" shared="true"/></repeats>';
    const inner =
      '<modifiers>' + mod('decrement', 'c601-0012', '1', repeat(1)) + '</modifiers>';
    const r = run(oneModel(inner), 'd601-0001', TROOPER);
    expect(sidearmOf(r)).toEqual([
      { field: 'max', op: 'add', value: -1, perCount: { kind: 'option', refs: [{ modelGroupId: 'trooper', optionId: 'special-plasma-gun' }] } },
    ]);
    expect(statOf(r.diagnostics.limits.carried, 'repeat')).toBe(1);

    const stepped = run(oneModel('<modifiers>' + mod('increment', 'c601-0012', '1', repeat(5)) + '</modifiers>'), 'd601-0001', TROOPER);
    expect(sidearmOf(stepped)).toBeUndefined();
    expect(statOf(stepped.diagnostics.limits.notCarried, 'step above 1')).toBe(1);
  });

  it('keeps modifiers in document order (set, then add)', () => {
    const when = '<conditions>' + test('atLeast', 1, 'unit', 'model') + '</conditions>';
    const inner = '<modifiers>' + mod('set', 'c601-0012', '2', when) + mod('increment', 'c601-0012', '1', when) + '</modifiers>';
    const r = run(oneModel(inner), 'd601-0001', TROOPER);
    expect(sidearmOf(r)?.map((m) => m.op + String(m.value))).toEqual(['set2', 'add1']);
  });

  it('drops a condition that names an entry the unit does not emit, and counts it', () => {
    const inner = '<modifiers>' + mod('set', 'c601-0012', '0', '<conditions>' + test('atLeast', 1, 'parent', 'ffff-ffff') + '</conditions>') + '</modifiers>';
    const r = run(oneModel(inner), 'd601-0001', TROOPER);
    expect(sidearmOf(r)).toBeUndefined();
    expect(statOf(r.diagnostics.limits.notCarried, 'names an entry the unit does not emit')).toBe(1);
  });

  it('does not carry army-level conditions, and counts them', () => {
    const inner = '<modifiers>' + mod('set', 'c601-0012', '0', '<conditions>' + test('atLeast', 1, 'force', 'ffff-0001') + '</conditions>') + '</modifiers>';
    const r = run(oneModel(inner), 'd601-0001', TROOPER);
    expect(sidearmOf(r)).toBeUndefined();
    expect(statOf(r.diagnostics.limits.notCarried, 'needs army state')).toBe(1);
  });

  it('reads a limit that only a modifier gives an option (option min)', () => {
    const inner = '';
    const extra = '';
    const base = oneModel(inner, extra).replace(
      link('l601-0004', 'Knife', 'bb01-0004'),
      link(
        'l601-0004',
        'Knife',
        'bb01-0004',
        '<constraints>' + cons('c601-0040', 'max', 1) + '</constraints><modifiers>' + mod('set', 'c601-0040', '0', '<conditions>' + test('atLeast', 1, 'parent', 'bb01-0003') + '</conditions>') + '</modifiers>'
      )
    );
    const r = run(base, 'd601-0001', TROOPER);
    const knife = r.groups.trooper.availableOptions.find((o) => o.id === 'sidearm-knife');
    expect(knife?.limitModifiers).toEqual([
      { field: 'max', op: 'set', value: 0, when: { count: { kind: 'option', refs: [{ modelGroupId: 'trooper', optionId: 'sidearm-pistol' }] }, op: 'atLeast', value: 1 } },
    ]);
    // The option's own max is the base of its constraint, so an `add` can build on it.
    expect(knife?.max).toBe(1);
  });
});

describe('attachLimits: static modifiers', () => {
  it('bakes an unconditional modifier into a group bound', () => {
    const inner = '<modifiers>' + mod('set', 'c601-0012', '2', '') + '</modifiers>';
    const r = run(oneModel(inner), 'd601-0001', TROOPER);
    const sidearm = r.groups.trooper.wargearGroups?.find((g) => g.name === 'Sidearm');
    expect(sidearm?.max).toBe(2);
    expect(sidearm?.limitModifiers).toBeUndefined();
    // A pick-N group: its options no longer exclude each other.
    expect(r.groups.trooper.availableOptions.filter((o) => o.groupId === sidearm?.id).every((o) => (o.exclusiveWith || []).length === 0)).toBe(true);
    expect(r.diagnostics.limits.baked).toEqual(['Test / trooper / Sidearm: max 1 -> 2']);
    expect(statOf(r.diagnostics.limits.carried, 'static (baked')).toBe(1);
  });

  it('keeps an unconditional modifier of a model count as a modifier (the tiers use the base)', () => {
    const body = STERNGUARD.replace(
      '<constraints>' + cons('c501-0010', 'max', 9) + '</constraints>',
      '<constraints>' + cons('c501-0010', 'max', 9) + '</constraints><modifiers>' + mod('decrement', 'c501-0010', '2', '') + '</modifiers>'
    );
    const r = run(body, 'd501-0001', STERNGUARD_MODELS);
    expect(r.groups.veteran.maxQuantity).toBe(9);
    expect(r.groups.veteran.limitModifiers).toEqual([{ field: 'max', op: 'add', value: -2 }]);
    expect(statOf(r.diagnostics.limits.carried, 'static (unconditional')).toBe(1);
  });
});

describe('attachLimits: error messages read as a cap', () => {
  /** A model with an optional addition, "Plasma gun", capped at 2 per unit and 1 per model. */
  const addition = (errorConditions: string, message = 'Max 1 {this} per 5 models'): string =>
    weapon('bb01-0001', 'Plasma gun') +
    '<selectionEntry type="model" id="d701-0001" name="Trooper"><selectionEntryGroups><selectionEntryGroup name="Wargear" id="d701-0010"><entryLinks>' +
    link(
      'l701-0001',
      'Plasma gun',
      'bb01-0001',
      '<constraints>' + cons('c701-0001', 'max', 1) + cons('c701-0002', 'max', 2, 'unit') + '</constraints><modifiers>' +
        mod('add', 'error', message, '<conditionGroups><conditionGroup type="and"><conditions>' + errorConditions + '</conditions></conditionGroup></conditionGroups>') +
        '</modifiers>'
    ) +
    '</entryLinks></selectionEntryGroup></selectionEntryGroups></selectionEntry>';
  const optionOf = (r: ReturnType<typeof run>): LimitModifier[] | undefined => r.groups.trooper.availableOptions[0].limitModifiers;

  it('turns "more than K of X and fewer than N models" into a cap of K while the unit is small', () => {
    const r = run(addition(test('greaterThan', 1, 'unit', 'bb01-0001') + test('lessThan', 10, 'unit', 'model')), 'd701-0001', [{ groupId: 'trooper', nodeId: 'd701-0001', min: 1, max: 9 }]);
    expect(r.groups.trooper.availableOptions[0].unitMax).toBe(2);
    expect(optionOf(r)).toEqual([{ field: 'unitMax', op: 'set', value: 1, when: { count: { kind: 'models' }, op: 'lessThan', value: 10 } }]);
    expect(statOf(r.diagnostics.limits.carried, 'error message')).toBe(1);
  });

  it('leaves a near miss alone: equalTo below the base max is a tier, and a lone test is not the pattern', () => {
    const equal = run(addition(test('equalTo', 1, 'unit', 'bb01-0001') + test('lessThan', 10, 'unit', 'model')), 'd701-0001', [{ groupId: 'trooper', nodeId: 'd701-0001', min: 1, max: 9 }]);
    expect(optionOf(equal)).toBeUndefined();
    expect(statOf(equal.diagnostics.limits.notCarried, 'tiered or nested condition')).toBe(1);
    const lone = run(addition(test('greaterThan', 1, 'unit', 'bb01-0001')), 'd701-0001', [{ groupId: 'trooper', nodeId: 'd701-0001', min: 1, max: 9 }]);
    expect(optionOf(lone)).toBeUndefined();
    expect(statOf(lone.diagnostics.limits.notCarried, 'tiered or nested condition')).toBe(1);
  });

  const SMALL: ModelFixture[] = [{ groupId: 'trooper', nodeId: 'd701-0001', min: 1, max: 9 }];
  const notCarried = (r: ReturnType<typeof run>, label: string): number => statOf(r.diagnostics.limits.notCarried, label);

  it('labels a per-N cap in a form it cannot express (tiered) apart from free text', () => {
    const r = run(addition(test('equalTo', 1, 'unit', 'bb01-0001') + test('lessThan', 10, 'unit', 'model')), 'd701-0001', SMALL);
    expect(notCarried(r, 'per-N-models cap not expressible: tiered or nested condition')).toBe(1);
    expect(notCarried(r, 'free text')).toBe(0);
  });

  it('labels a per-N cap that counts several model types', () => {
    const body = STERNGUARD.replace(
      '</modifiers></selectionEntry>',
      mod('add', 'error', 'Max 1 special weapon per 5 models', '<conditionGroups><conditionGroup type="and"><conditions>' + test('greaterThan', 1, 'unit', 'd501-0002') + test('lessThan', 10, 'unit', 'model') + '</conditions></conditionGroup></conditionGroups>') +
        '</modifiers></selectionEntry>'
    );
    const r = run(body, 'd501-0001', STERNGUARD_MODELS);
    expect(notCarried(r, 'per-N-models cap not expressible: several model types')).toBe(1);
    expect(notCarried(r, 'free text')).toBe(0);
  });

  it('labels a per-N cap that counts the picks of a group', () => {
    const inner =
      '<modifiers>' +
      mod('add', 'error', 'Max 1 Special weapon per 5 models', '<conditionGroups><conditionGroup type="and"><conditions>' + test('greaterThan', 1, 'unit', 'd601-0010') + test('lessThan', 10, 'unit', 'model') + '</conditions></conditionGroup></conditionGroups>') +
      '</modifiers>';
    const r = run(oneModel(inner), 'd601-0001', TROOPER);
    expect(notCarried(r, 'per-N-models cap not expressible: group picks')).toBe(1);
    expect(notCarried(r, 'free text')).toBe(0);
  });

  it('keeps a message that is no per-N cap as free text', () => {
    const r = run(addition(test('equalTo', 1, 'unit', 'bb01-0001') + test('lessThan', 10, 'unit', 'model'), 'All models must have the same weapon'), 'd701-0001', SMALL);
    expect(notCarried(r, 'free text, not a per-N-models cap')).toBe(1);
    expect(notCarried(r, 'per-N-models cap not expressible')).toBe(0);
  });

  it('reads "exactly K" of something whose own max is K as "more than K - 1" (the count cannot pass K)', () => {
    // Plasma gun's unit max is 2: "equalTo 2" is reached only at the cap, so it is "more than 1".
    const r = run(addition(test('equalTo', 2, 'unit', 'bb01-0001') + test('lessThan', 10, 'unit', 'model')), 'd701-0001', SMALL);
    expect(optionOf(r)).toEqual([{ field: 'unitMax', op: 'set', value: 1, when: { count: { kind: 'models' }, op: 'lessThan', value: 10 } }]);
    expect(statOf(r.diagnostics.limits.carried, 'error message')).toBe(1);
    expect(notCarried(r, 'per-N-models cap')).toBe(0);
  });

  it('reads the same "exactly K" of a model type whose max is K, and leaves one below its max', () => {
    const errorOn = (equal: number): string =>
      STERNGUARD.replace(
        '</modifiers></selectionEntry>',
        mod('add', 'error', 'Max 8 veterans per 5 models', '<conditionGroups><conditionGroup type="and"><conditions>' + test('equalTo', equal, 'unit', 'd501-0010') + test('lessThan', 10, 'unit', 'model') + '</conditions></conditionGroup></conditionGroups>') +
          '</modifiers></selectionEntry>'
      );
    const atMax = run(errorOn(9), 'd501-0001', STERNGUARD_MODELS);
    expect(atMax.groups.veteran.limitModifiers).toEqual([{ field: 'max', op: 'set', value: 8, when: { count: { kind: 'models' }, op: 'lessThan', value: 10 } }]);
    const below = run(errorOn(8), 'd501-0001', STERNGUARD_MODELS);
    expect(below.groups.veteran.limitModifiers).toBeUndefined();
    expect(notCarried(below, 'per-N-models cap not expressible: tiered or nested condition')).toBe(1);
  });

  it('does not read a cap that is not tighter than the base', () => {
    const r = run(addition(test('greaterThan', 2, 'unit', 'bb01-0001') + test('lessThan', 10, 'unit', 'model')), 'd701-0001', [{ groupId: 'trooper', nodeId: 'd701-0001', min: 1, max: 9 }]);
    expect(optionOf(r)).toBeUndefined();
    expect(statOf(r.diagnostics.limits.notCarried, 'not tighter')).toBe(1);
  });
});

describe('attachLimits: hidden entries', () => {
  const hideWhenPistol = (hiddenAttr: string, value: string): string =>
    oneModel('').replace(
      link('l601-0001', 'Plasma gun', 'bb01-0001'),
      '<entryLink import="true" name="Plasma gun" hidden="' + hiddenAttr + '" type="selectionEntry" id="l601-0001" targetId="bb01-0001"><modifiers>' +
        mod('set', 'hidden', value, '<conditions>' + test('atLeast', 1, 'unit', 'bb01-0003') + '</conditions>') +
        '</modifiers></entryLink>'
    );

  it('reads a hide on an entry that is shown by default as max 0 under the same condition', () => {
    const r = run(hideWhenPistol('false', 'true'), 'd601-0001', TROOPER);
    const plasma = r.groups.trooper.availableOptions.find((o) => o.id === 'special-plasma-gun');
    expect(plasma?.limitModifiers).toEqual([
      { field: 'max', op: 'set', value: 0, when: { count: { kind: 'option', refs: [{ modelGroupId: 'trooper', optionId: 'sidearm-pistol' }] }, op: 'atLeast', value: 1 } },
    ]);
    expect(statOf(r.diagnostics.limits.carried, 'hidden')).toBe(1);
  });

  it('leaves out an entry that is hidden by default and un-hidden by a modifier, and counts it', () => {
    const r = run(hideWhenPistol('true', 'false'), 'd601-0001', TROOPER);
    expect(r.groups.trooper.availableOptions.find((o) => o.id === 'special-plasma-gun')?.limitModifiers).toBeUndefined();
    expect(statOf(r.diagnostics.limits.notCarried, 'hidden by default, un-hidden')).toBe(1);
  });
});

describe('attachLimits: a wrapper group counts the models at any depth below it', () => {
  /** Unit > wrapper group (model A, and a sub-group holding models B and C) and model D outside it. */
  const NESTED =
    '<selectionEntry type="unit" id="d801-0001" name="Nested Squad">' +
    '<selectionEntryGroups><selectionEntryGroup id="d801-0002" name="Crusaders">' +
    '<selectionEntries><selectionEntry type="model" id="d801-0010" name="A"/></selectionEntries>' +
    '<selectionEntryGroups><selectionEntryGroup id="d801-0003" name="Initiates"><selectionEntries>' +
    '<selectionEntry type="model" id="d801-0011" name="B"/><selectionEntry type="model" id="d801-0012" name="C"/>' +
    '</selectionEntries></selectionEntryGroup></selectionEntryGroups></selectionEntryGroup></selectionEntryGroups>' +
    '<selectionEntries><selectionEntry type="model" id="d801-0013" name="D"><constraints>' + cons('c801-0013', 'max', 2) + '</constraints>' +
    '<modifiers>' + mod('set', 'c801-0013', '4', '<conditions>' + test('atLeast', 20, 'd801-0001', 'd801-0002') + '</conditions>') + '</modifiers>' +
    '</selectionEntry></selectionEntries></selectionEntry>';
  const inWrapper: ModelFixture[] = [
    { groupId: 'a', nodeId: 'd801-0010', max: 1, wrapperId: 'd801-0002', wrapperPath: ['d801-0002'] },
    { groupId: 'b', nodeId: 'd801-0011', max: 5, wrapperId: 'd801-0003', wrapperPath: ['d801-0002', 'd801-0003'] },
    { groupId: 'c', nodeId: 'd801-0012', max: 5, wrapperId: 'd801-0003', wrapperPath: ['d801-0002', 'd801-0003'] },
  ];
  const outside: ModelFixture = { groupId: 'd', nodeId: 'd801-0013', max: 2 };

  it('counts all three model groups, direct and nested, for a test of the wrapper', () => {
    const r = run(NESTED, 'd801-0001', inWrapper.concat(outside));
    expect(r.groups.d.limitModifiers).toEqual([
      { field: 'max', op: 'set', value: 4, when: { count: { kind: 'models', modelGroupIds: ['a', 'b', 'c'] }, op: 'atLeast', value: 20 } },
    ]);
  });

  it('is the whole unit when the wrapper covers every model group', () => {
    const r = run(NESTED, 'd801-0001', inWrapper.concat({ ...outside, wrapperId: 'd801-0002', wrapperPath: ['d801-0002'] }));
    expect(r.groups.d.limitModifiers).toEqual([
      { field: 'max', op: 'set', value: 4, when: { count: { kind: 'models' }, op: 'atLeast', value: 20 } },
    ]);
  });

  it('reads a wrapper path left out as just the nearest wrapper', () => {
    const r = run(NESTED, 'd801-0001', inWrapper.map((m): ModelFixture => ({ ...m, wrapperPath: undefined })).concat(outside));
    expect(r.groups.d.limitModifiers).toEqual([
      { field: 'max', op: 'set', value: 4, when: { count: { kind: 'models', modelGroupIds: ['a'] }, op: 'atLeast', value: 20 } },
    ]);
  });
});

/** The parser's copy of the app's evaluation: the scratch copy of `repro-check` has no `src/utils`. */
describe('modelBoundsAt', () => {
  const group = {
    minQuantity: 1,
    maxQuantity: 8,
    limitModifiers: [
      { field: 'max', op: 'add', value: -1, perCount: { kind: 'models', modelGroupIds: ['special'] } },
      { field: 'min', op: 'set', value: 0, when: { count: { kind: 'models' }, op: 'atLeast', value: 6 } },
    ] as LimitModifier[],
  };

  it('reads model counts of the composition', () => {
    expect(modelBoundsAt(group, { special: 3 })).toEqual({ min: 1, max: 5 });
    expect(modelBoundsAt(group, { plain: 4, special: 2 })).toEqual({ min: 0, max: 6 });
  });

  it('counts no picks and never goes below 0', () => {
    const picks = [
      { field: 'max', op: 'set', value: 2, when: { count: { kind: 'group', refs: [] }, op: 'atLeast', value: 1 } },
    ] as LimitModifier[];
    expect(modelBoundsAt({ ...group, limitModifiers: picks }, { plain: 4 })).toEqual({ min: 1, max: 8 });
    expect(modelBoundsAt(group, { special: 20 })).toEqual({ min: 0, max: 0 });
  });
});

describe('attachLimits: instanceOf on branchUpgradeMins (task 21.21)', () => {
  const BRANCH_UNIT =
    '<selectionEntry type="unit" id="u-br" name="Squad">' +
    '<selectionEntryGroups>' +
    '<selectionEntryGroup id="g-sp" name="Special">' +
    '<selectionEntries>' +
    '<selectionEntry type="model" id="m-sp" name="Specialist">' +
    '<constraints>' + cons('c-sp-max', 'max', 1) + '</constraints>' +
    '<modifiers>' +
    mod('increment', 'c-sp-max', '1', '<conditions>' + test('instanceOf', 1, 'ancestor', 'br-20') + '</conditions>') +
    mod('increment', 'c-sp-max', '1', '<conditions>' + test('instanceOf', 1, 'ancestor', 'br-10') + '</conditions>') +
    '</modifiers>' +
    '</selectionEntry>' +
    '</selectionEntries>' +
    '</selectionEntryGroup>' +
    '</selectionEntryGroups>' +
    '</selectionEntry>';

  it('converts instanceOf for a strictly larger branch upgrade into an atLeast model-count test', () => {
    const index = indexOf(BRANCH_UNIT);
    const datasheet = index.byId.get('u-br')?.node;
    const modelNode = index.byId.get('m-sp')?.node;
    if (datasheet === undefined || modelNode === undefined) throw new Error('missing fixture');
    const diagnostics = newDiagnostics();
    const build = buildWargear(index, modelNode as XmlNode, diagnostics, 'Test unit', 'u-br');
    const group: ModelGroup = {
      id: 'specialist',
      name: 'Specialist',
      category: 'follower',
      stats: STATS,
      minQuantity: 0,
      maxQuantity: 1,
      availableOptions: build.options,
      equippedWargear: build.equipped,
    };
    const branchMins = new Map<string, number>([
      ['br-10', 10],
      ['br-20', 20],
    ]);
    attachLimits(
      index,
      datasheet as XmlNode,
      { name: 'Squad', faction: 'Test' },
      [{ group, node: modelNode as XmlNode, wrapperId: 'g-sp', build }],
      diagnostics,
      branchMins
    );
    expect(group.limitModifiers).toEqual([
      { field: 'max', op: 'add', value: 1, when: { count: { kind: 'models' }, op: 'atLeast', value: 20 } },
    ]);
    expect(statOf(diagnostics.limits.notCarried, 'identity test')).toBe(1);
  });
});

describe('attachLimits: cross-modelGroup wargear-group min > 0 (Reiver Squad)', () => {
  const CROSS_GROUP_MIN =
    weapon('ee01-0001', 'Combat knife') +
    weapon('ee01-0002', 'Bolt carbine') +
    '<selectionEntry type="unit" id="d901-0001" name="Reiver Squad">' +
    '<selectionEntries>' +
    '<selectionEntry type="model" id="d901-0010" name="Reivers">' +
    '<selectionEntryGroups>' +
    '<selectionEntryGroup name="Weapon Option" id="d901-0020" defaultSelectionEntryId="e901-0001">' +
    '<constraints>' + cons('c901-0001', 'min', 1) + cons('c901-0002', 'max', 1) + '</constraints>' +
    '<entryLinks>' + link('e901-0001', 'Combat knife', 'ee01-0001') + link('e901-0002', 'Bolt carbine', 'ee01-0002') + '</entryLinks>' +
    '</selectionEntryGroup>' +
    '</selectionEntryGroups>' +
    '</selectionEntry>' +
    '<selectionEntry type="model" id="d901-0011" name="Reiver Sergeant">' +
    '<selectionEntryGroups>' +
    '<selectionEntryGroup name="Bolt Carbine" id="d901-0021">' +
    '<constraints>' + cons('c901-0003', 'min', 0) + cons('c901-0004', 'max', 1) + '</constraints>' +
    '<modifiers>' +
    mod('set', 'c901-0004', '0', '<conditions>' + test('lessThan', 1, 'd901-0001', 'e901-0002') + '</conditions>') +
    mod('set', 'c901-0003', '1', '<conditions>' + test('atLeast', 1, 'd901-0001', 'e901-0002') + '</conditions>') +
    '</modifiers>' +
    '<entryLinks>' + link('e901-0003', 'Bolt carbine', 'ee01-0002') + '</entryLinks>' +
    '</selectionEntryGroup>' +
    '<selectionEntryGroup name="Same Model" id="d901-0022">' +
    '<constraints>' + cons('c901-0005', 'min', 0) + cons('c901-0006', 'max', 1) + '</constraints>' +
    '<modifiers>' +
    mod('set', 'c901-0005', '1', '<conditions>' + test('atLeast', 1, 'd901-0011', 'e901-0003') + '</conditions>') +
    '</modifiers>' +
    '<entryLinks>' + link('e901-0004', 'Combat knife', 'ee01-0001') + '</entryLinks>' +
    '</selectionEntryGroup>' +
    '</selectionEntryGroups>' +
    '</selectionEntry>' +
    '</selectionEntries>' +
    '</selectionEntry>';

  const MODELS: ModelFixture[] = [
    { groupId: 'reivers', nodeId: 'd901-0010', min: 4, max: 9 },
    { groupId: 'sergeant', nodeId: 'd901-0011', min: 1, max: 1 },
  ];

  it('skips cross-modelGroup set min > 0 on a wargear group, keeps set max = 0 and same-modelGroup set min > 0', () => {
    const r = run(CROSS_GROUP_MIN, 'd901-0001', MODELS);
    const sgtCarbine = r.groups.sergeant.wargearGroups?.find((g) => g.name === 'Bolt Carbine');
    expect(sgtCarbine?.limitModifiers).toEqual([
      {
        field: 'max',
        op: 'set',
        value: 0,
        when: {
          count: { kind: 'option', refs: [{ modelGroupId: 'reivers', optionId: 'weapon-option-bolt-carbine' }] },
          op: 'lessThan',
          value: 1,
        },
      },
    ]);
    const sgtSame = r.groups.sergeant.wargearGroups?.find((g) => g.name === 'Same Model');
    expect(sgtSame?.limitModifiers).toEqual([
      {
        field: 'min',
        op: 'set',
        value: 1,
        when: {
          count: { kind: 'option', refs: [{ modelGroupId: 'sergeant', optionId: 'bolt-carbine-bolt-carbine' }] },
          op: 'atLeast',
          value: 1,
        },
      },
    ]);
    expect(statOf(r.diagnostics.limits.notCarried, 'cross-model-group min on wargear group')).toBe(1);
  });
});

describe('attachLimits: unitScoped UNIT_WEAPON_OPTIONS with scope="parent"', () => {
  const UNIT_SCOPED_MULTI_MODEL =
    '<selectionEntry type="unit" id="u-scoped" name="Breachers">' +
    '<selectionEntries>' +
    '<selectionEntry type="model" id="m-leader" name="Leader"></selectionEntry>' +
    '<selectionEntry type="model" id="m-trooper" name="Trooper"></selectionEntry>' +
    '<selectionEntry type="upgrade" id="u-opt" name="Demolition charge">' +
    '<constraints><constraint type="max" value="1" field="selections" scope="parent" shared="true" id="c-uopt-max"/></constraints>' +
    '<modifiers><modifier type="increment" value="1" field="c-uopt-max">' +
    '<conditions><condition type="atLeast" value="10" field="selections" scope="parent" childId="model"/></conditions>' +
    '</modifier></modifiers>' +
    '</selectionEntry>' +
    '</selectionEntries>' +
    '</selectionEntry>';

  it('treats scope="parent" on a unitScoped option as unit-wide (undefined modelGroupIds) even with multiple model groups', () => {
    const index = indexOf(UNIT_SCOPED_MULTI_MODEL);
    const datasheet = index.byId.get('u-scoped')?.node as XmlNode | undefined;
    const leaderNode = index.byId.get('m-leader')?.node as XmlNode | undefined;
    const trooperNode = index.byId.get('m-trooper')?.node as XmlNode | undefined;
    if (datasheet === undefined || leaderNode === undefined || trooperNode === undefined) throw new Error('missing fixture');
    const diagnostics = newDiagnostics();
    const unitWeaponOpts = [{ entryId: 'u-opt', modelId: 'm-trooper' }];
    const leaderBuild = buildWargear(index, leaderNode, diagnostics, 'Test / Leader', 'u-scoped', [], [], [], datasheet, unitWeaponOpts);
    const trooperBuild = buildWargear(index, trooperNode, diagnostics, 'Test / Trooper', 'u-scoped', [], [], [], datasheet, unitWeaponOpts);
    const leaderGroup: ModelGroup = {
      id: 'leader',
      name: 'Leader',
      category: 'leader',
      stats: STATS,
      minQuantity: 1,
      maxQuantity: 1,
      availableOptions: leaderBuild.options,
      equippedWargear: leaderBuild.equipped,
    };
    const trooperGroup: ModelGroup = {
      id: 'trooper',
      name: 'Trooper',
      category: 'follower',
      stats: STATS,
      minQuantity: 4,
      maxQuantity: 9,
      availableOptions: trooperBuild.options,
      equippedWargear: trooperBuild.equipped,
      wargearGroups: trooperBuild.groups,
    };
    attachLimits(
      index,
      datasheet,
      { name: 'Breachers', faction: 'Test' },
      [
        { group: leaderGroup, node: leaderNode, wrapperId: '', build: leaderBuild },
        { group: trooperGroup, node: trooperNode, wrapperId: '', build: trooperBuild },
      ],
      diagnostics
    );
    expect(trooperGroup.availableOptions[0].limitModifiers).toEqual([
      { field: 'unitMax', op: 'add', value: 1, when: { count: { kind: 'models' }, op: 'atLeast', value: 10 } },
    ]);
  });
});
