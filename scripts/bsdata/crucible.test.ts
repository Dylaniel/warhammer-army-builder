import { describe, expect, it } from 'vitest';
import { XMLParser } from 'fast-xml-parser';

import type { ModelGroup } from '../../src/types/army';
import { effectiveGroupBounds, effectiveOptionLimits } from '../../src/utils/wargearLimits';
import {
  changeWargear,
  effectiveWargear,
  getWargearView,
  getWargearWarnings,
} from '../../src/utils/wargearSelection';
import type { WargearCounts, WargearSheet } from '../../src/utils/wargearSelection';
import { attr, isNode, newDiagnostics } from './common';
import type { IndexedNode, SourceIndex, XmlNode } from './common';
import { applyCrucible, crucibleRowOf, newCrucibleRun, unusedCrucibleRows } from './crucible';
import type { CrucibleRun } from './crucible';
import type { CrucibleDatasheet, CrucibleSection } from './crucibleTable';
import { collectWeapons } from './weapons';

/* Made-up BSData fragments, parsed with the parser's own XML settings. */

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

/* ------------------------------------------------------------------ */
/* XML fragments                                                       */
/* ------------------------------------------------------------------ */

const wrap = (tag: string, body: string): string => (body === '' ? '' : `<${tag}>${body}</${tag}>`);

const condition = (type: string, childId: string, scope = 'ancestor'): string =>
  `<condition type="${type}" value="1" field="selections" scope="${scope}" childId="${childId}"/>`;

const hiddenIf = (conditions: string, value = 'true', join: 'and' | 'or' = 'and'): string =>
  `<modifier type="set" value="${value}" field="hidden"><conditionGroups><conditionGroup type="${join}">` +
  `<conditions>${conditions}</conditions></conditionGroup></conditionGroups></modifier>`;

const category = (type: 'add' | 'remove', id: string): string =>
  `<modifier type="${type}" value="${id}" field="category"/>`;

interface EntryBits {
  modifiers?: string;
  /** A weapon profile; `strength` tells two profiles apart. */
  weapon?: 'Ranged Weapons' | 'Melee Weapons';
  strength?: string;
  extra?: string;
}

const entry = (id: string, name: string, bits: EntryBits = {}): string =>
  `<selectionEntry type="upgrade" id="${id}" name="${name}">` +
  wrap('modifiers', bits.modifiers ?? '') +
  (bits.weapon === undefined
    ? ''
    : `<profiles><profile typeName="${bits.weapon}" name="${name}"><characteristics>` +
      `<characteristic name="S">${bits.strength ?? '1'}</characteristic>` +
      '</characteristics></profile></profiles>') +
  (bits.extra ?? '') +
  '</selectionEntry>';

const ranged = (id: string, name: string, bits: EntryBits = {}): string =>
  entry(id, name, { weapon: 'Ranged Weapons', ...bits });
const melee = (id: string, name: string, bits: EntryBits = {}): string =>
  entry(id, name, { weapon: 'Melee Weapons', ...bits });

const group = (id: string, name: string, children: string, modifiers = '', hidden = false): string => {
  const groups = children.match(/<selectionEntryGroup[\s\S]*<\/selectionEntryGroup>/)?.[0] ?? '';
  const entries = groups === '' ? children : children.replace(groups, '');
  return (
    `<selectionEntryGroup id="${id}" name="${name}" hidden="${String(hidden)}">` +
    wrap('modifiers', modifiers) +
    wrap('selectionEntries', entries) +
    wrap('selectionEntryGroups', groups) +
    '</selectionEntryGroup>'
  );
};

const CATEGORIES: Record<string, string> = {
  'c-inf': 'Infantry',
  'c-mnt': 'Mounted',
  'c-psy': 'Psyker',
  'c-vec': 'Gadget',
};

const catalogue = (datasheet: string): { index: SourceIndex; sheet: XmlNode } => {
  const categories = Object.entries(CATEGORIES)
    .map(([id, name]) => `<categoryEntry id="${id}" name="${name}"/>`)
    .join('');
  const parsed: unknown = xmlParser.parse(
    '<catalogue id="cat" name="Test">' +
      wrap('categoryEntries', categories) +
      wrap('sharedSelectionEntries', datasheet) +
      '</catalogue>'
  );
  const byId = new Map<string, IndexedNode>();
  indexNodes(parsed, byId);
  const root = (parsed as XmlNode)['catalogue'];
  if (!isNode(root)) throw new Error('no catalogue');
  const index: SourceIndex = {
    byId,
    catalogues: new Map([['test.cat', { file: 'test.cat', name: 'Test', root }]]),
    ptsTypeId: 'pts',
  };
  const sheet = byId.get('ds')?.node;
  if (sheet === undefined) throw new Error('no datasheet');
  return { index, sheet };
};

const datasheetOf = (groups: string, extra = ''): string =>
  '<selectionEntry type="model" id="ds" name="Test Hero [Crucible]">' +
  '<categoryLinks><categoryLink targetId="c-inf"/></categoryLinks>' +
  wrap('selectionEntryGroups', groups) +
  extra +
  '</selectionEntry>';

/* ------------------------------------------------------------------ */
/* Building and asking                                                 */
/* ------------------------------------------------------------------ */

const HERO = 'test-hero';

interface Options {
  datasheet?: Partial<CrucibleDatasheet>;
  section?: Partial<CrucibleSection>;
  catalogueId?: string;
  names?: Record<string, string>;
}

const tableOf = (options: Options): CrucibleSection[] => [
  { section: 'Test', datasheets: { ds: { name: 'Test Hero', ...options.datasheet } }, ...options.section },
];

interface Built {
  unit: WargearSheet;
  composition: Record<string, number>;
  added: XmlNode[];
  index: SourceIndex;
  sheet: XmlNode;
  run: CrucibleRun;
  table: CrucibleSection[];
}

const build = (datasheet: string, options: Options = {}, models = 1, shared = ''): Built => {
  const { index, sheet } = catalogue(datasheet + shared);
  const run = newCrucibleRun();
  const table = tableOf(options);
  const row = crucibleRowOf(sheet, run, table);
  if (row === undefined) throw new Error('no row');
  const base: ModelGroup = {
    id: HERO,
    name: 'Test Hero',
    category: 'leader',
    stats: {} as ModelGroup['stats'],
    minQuantity: models,
    maxQuantity: models,
    availableOptions: [],
    equippedWargear: [],
    typeId: HERO,
    typeName: 'Test Hero',
  };
  const built = applyCrucible(
    {
      index,
      catalogueId: options.catalogueId ?? 'cat',
      row,
      run,
      context: 'Test / Test Hero',
      names: options.names ?? {},
    },
    sheet,
    { modelGroups: { [HERO]: base }, pointTiers: [{ composition: { [HERO]: models }, points: 7 }] }
  );
  return {
    unit: { modelGroups: built.modelGroups },
    composition: built.pointTiers[0].composition,
    added: built.added,
    index,
    sheet,
    run,
    table,
  };
};

/** The option's most copies with these picks held. */
const most = (built: Built, picks: WargearCounts | undefined, optionId: string, modelGroupId = HERO): number | null => {
  const limits = effectiveOptionLimits(built.unit, modelGroupId, optionId, {
    composition: built.composition,
    wargear: effectiveWargear(built.unit, built.composition, picks),
  });
  if (limits === undefined) throw new Error('no option ' + optionId);
  return limits.max;
};

const groupMax = (built: Built, picks: WargearCounts | undefined, groupId: string): number | null | undefined =>
  effectiveGroupBounds(built.unit, HERO, groupId, {
    composition: built.composition,
    wargear: effectiveWargear(built.unit, built.composition, picks),
  })?.max;

/** The picks after clicking each option in turn, as the app does. */
const pick = (built: Built, ids: string[], modelGroupId = HERO): WargearCounts | undefined =>
  ids.reduce<WargearCounts | undefined>((picks, id) => {
    const view = getWargearView(built.unit, built.composition, picks).find((v) => v.id === modelGroupId);
    const owner = view?.groups.find((g) => g.options.some((o) => o.id === id));
    const action = owner?.kind === 'select' ? 'select' : 'add';
    return changeWargear(built.unit, built.composition, picks, modelGroupId, id, action);
  }, undefined);

const count = (picks: WargearCounts | undefined, optionId: string): number => picks?.[HERO]?.[optionId] ?? 0;

const ids = (built: Built, modelGroupId = HERO): string[] =>
  built.unit.modelGroups?.[modelGroupId].availableOptions.map((o) => o.id) ?? [];

/* ------------------------------------------------------------------ */
/* Specialisms, gods and keywords                                      */
/* ------------------------------------------------------------------ */

const gods = group(
  'g-god',
  'Patron Specialisms',
  entry('god-red', 'God Red') +
    entry('god-green', 'God Green', {
      modifiers: hiddenIf(condition('notInstanceOf', 'cat', 'primary-catalogue')),
    })
);

const specialisms = group(
  'g-spec',
  'Specialisms',
  entry('s-mind', 'Third Eye', { modifiers: category('add', 'c-psy') }) +
    entry('s-beast', 'Big Beast', {
      modifiers:
        category('remove', 'c-inf') +
        category('add', 'c-mnt') +
        hiddenIf(condition('notInstanceOf', 'c-inf')),
    }) +
    entry('s-red', 'Red Banner', { modifiers: hiddenIf(condition('lessThan', 'god-red', 'parent')) })
);

const abilities = group(
  'g-abl',
  'Abilities',
  entry('a-plain', 'Plain Trick') +
    entry('a-mind', 'Mind Trick', { modifiers: hiddenIf(condition('notInstanceOf', 'c-psy')) }) +
    entry('a-foot', 'Foot Trick', { modifiers: hiddenIf(condition('notInstanceOf', 'c-inf')) }) +
    entry('a-red-foot', 'Red Foot Trick', {
      modifiers: hiddenIf(
        condition('lessThan', 'god-red', 'parent') + condition('instanceOf', 'c-mnt'),
        'true',
        'or'
      ),
    })
);

const stick = group('g-weapons', 'Weapons', group('g-melee', 'Melee weapons', melee('w-stick', 'Stick')));

const characters = datasheetOf(gods + specialisms + abilities + stick);

describe('keywords the picks change', () => {
  const built = build(characters);

  it('opens a pick for the keyword a specialism adds', () => {
    expect(most(built, undefined, 'abilities-mind-trick')).toBe(0);
    const held = pick(built, ['specialisms-third-eye']);
    expect(most(built, held, 'abilities-mind-trick')).toBeNull();
  });

  it('closes a pick for the keyword a specialism removes', () => {
    expect(most(built, undefined, 'abilities-foot-trick')).toBeNull();
    const held = pick(built, ['specialisms-big-beast']);
    expect(most(built, held, 'abilities-foot-trick')).toBe(0);
  });

  it("judges a specialism's requirement without its own removals", () => {
    const held = pick(built, ['specialisms-big-beast']);
    expect(count(held, 'specialisms-big-beast')).toBe(1);
    expect(most(built, held, 'specialisms-big-beast')).toBeNull();
  });

  it('writes a condition on the god and the specialism together', () => {
    expect(most(built, undefined, 'abilities-red-foot-trick')).toBe(0);
    const red = pick(built, ['god-god-red']);
    expect(most(built, red, 'abilities-red-foot-trick')).toBeNull();
    const mounted = pick(built, ['god-god-red', 'specialisms-big-beast']);
    expect(most(built, mounted, 'abilities-red-foot-trick')).toBe(0);
  });

  it('lets print ask for a keyword BSData does not', () => {
    const asked = build(characters, {
      section: { page: [{ slot: 'abilities', name: 'Plain Trick', needs: ['Infantry'] }] },
    });
    const mounted = pick(asked, ['specialisms-big-beast']);
    expect(most(asked, mounted, 'abilities-plain-trick')).toBe(0);
    expect(unusedCrucibleRows(asked.run, asked.table, {})).toEqual([]);
  });
});

describe('gods', () => {
  it('offers every god of the catalogue and requires one', () => {
    const built = build(characters);
    const god = built.unit.modelGroups?.[HERO].wargearGroups?.find((g) => g.id === 'god');
    expect(god).toMatchObject({ min: 1, max: 1, defaultOptionIds: [] });
    expect(ids(built).filter((id) => id.startsWith('god-'))).toEqual(['god-god-red', 'god-god-green']);
  });

  it('presets the only god of an army, and counts it with nothing stored', () => {
    const built = build(characters, { catalogueId: 'another' });
    const modelGroup = built.unit.modelGroups?.[HERO];
    const god = modelGroup?.wargearGroups?.find((g) => g.id === 'god');
    expect(god).toMatchObject({ defaultOptionIds: ['god-god-red'], replaces: ['god-red'] });
    expect(modelGroup?.equippedWargear).toEqual(['god-red']);
    expect(modelGroup?.wargearNames).toEqual({ 'god-red': 'God Red' });
    expect(effectiveWargear(built.unit, built.composition, undefined)[HERO]['god-god-red']).toBe(1);
    expect(most(built, undefined, 'abilities-red-foot-trick')).toBeNull();
  });

  const nested = (name: string, godId: string, children: string): string =>
    group(name + godId, name, children, hiddenIf(condition('atLeast', godId, 'parent'), 'false'), true);

  const byGod = datasheetOf(
    gods +
      group(
        'g-weapons',
        'Weapons',
        group(
          'w-red',
          'Red',
          group('w-red-r', 'Ranged weapons', ranged('r-red', 'Tube', { strength: '4' })) +
            group('w-red-m', 'Melee weapons', melee('m-red', 'Stick'))
        ) +
          nested('Red', 'god-red', group('n-red', 'Ranged weapons', ranged('r-red2', 'Horn', { strength: '4' }))) +
          nested(
            'Green',
            'god-green',
            group('n-green-r', 'Ranged weapons', ranged('r-green2', 'Horn', { strength: '5' })) +
              group('n-green-m', 'Melee weapons', melee('m-green', 'Stick'))
          )
      )
  );

  it('merges the gods groups into one, with an option per differing profile', () => {
    const built = build(byGod);
    expect(ids(built).filter((id) => id.includes('horn'))).toEqual([
      'ranged-weapons-horn-red',
      'ranged-weapons-horn-green',
    ]);
    expect(ids(built).filter((id) => id.includes('stick'))).toEqual(['melee-weapons-stick']);
    const green = pick(built, ['god-god-green']);
    expect(most(built, green, 'ranged-weapons-horn-green')).toBeNull();
    expect(most(built, green, 'ranged-weapons-horn-red')).toBe(0);
  });
});

/* ------------------------------------------------------------------ */
/* Limits                                                              */
/* ------------------------------------------------------------------ */

const armory = (specialism = '', extraMelee = '', rangedModifiers = ''): string =>
  datasheetOf(
    (specialism === '' ? '' : group('g-spec', 'Specialisms', specialism)) +
      group(
        'g-weapons',
        'Weapons',
        group(
          'g-ranged',
          'Ranged weapons',
          ranged('r-a', 'Alpha') + ranged('r-b', 'Beta') + ranged('r-c', 'Gamma'),
          rangedModifiers
        ) + group('g-melee', 'Melee weapons', melee('m-a', 'Fist') + melee('m-b', 'Knife') + extraMelee)
      )
  );

describe('weapon limits', () => {
  it('caps only a weapon print marks, and lets the rest repeat', () => {
    const built = build(armory(), { section: { once: ['Fist'] } });
    expect(count(pick(built, ['melee-weapons-fist', 'melee-weapons-fist']), 'melee-weapons-fist')).toBe(1);
    expect(count(pick(built, ['melee-weapons-knife', 'melee-weapons-knife']), 'melee-weapons-knife')).toBe(2);
    expect(groupMax(built, undefined, 'melee-weapons')).toBe(2);
  });

  it('shares a joint limit between a ranged and a melee weapon', () => {
    const built = build(armory(), {
      datasheet: { limits: { ranged: 2 } },
      section: { joint: [{ max: 2, names: ['Alpha', 'Fist'] }] },
    });
    const picks = pick(built, ['ranged-weapons-alpha', 'ranged-weapons-alpha']);
    expect(count(picks, 'ranged-weapons-alpha')).toBe(2);
    expect(most(built, picks, 'melee-weapons-fist')).toBe(0);
    const one = pick(built, ['ranged-weapons-alpha', 'melee-weapons-fist', 'melee-weapons-fist']);
    expect(count(one, 'melee-weapons-fist')).toBe(1);
  });

  it('keeps a joint limit above the group maximum within the group', () => {
    const built = build(armory(), { section: { joint: [{ max: 2, names: ['Alpha', 'Fist'] }] } });
    expect(most(built, undefined, 'ranged-weapons-alpha')).toBe(1);
    const one = pick(built, ['melee-weapons-fist']);
    expect(most(built, one, 'ranged-weapons-alpha')).toBe(1);
    const two = pick(built, ['melee-weapons-fist', 'melee-weapons-fist']);
    expect(most(built, two, 'ranged-weapons-alpha')).toBe(0);
  });

  it('takes one of each where a joint limit says so', () => {
    const built = build(armory(), {
      datasheet: { limits: { ranged: 3 } },
      section: { joint: [{ max: 2, once: true, names: ['Alpha', 'Beta', 'Gamma'] }] },
    });
    const picks = pick(built, ['ranged-weapons-alpha', 'ranged-weapons-alpha', 'ranged-weapons-beta', 'ranged-weapons-gamma']);
    expect(picks?.[HERO]).toEqual({ 'ranged-weapons-alpha': 1, 'ranged-weapons-beta': 1 });
  });

  it('leaves a weapon a specialism brings out, and keeps the group maximum', () => {
    const bite = melee('m-bite', 'Bite', { extra: '<constraints><constraint type="min" value="1"/></constraints>' });
    const mount = entry('s-mount', 'Mount', { extra: wrap('selectionEntries', bite) });
    const built = build(armory(mount, melee('m-bite2', 'Bite')), { section: { once: ['Bite'] } });
    expect(ids(built)).not.toContain('melee-weapons-bite');
    expect(groupMax(built, pick(built, ['specialisms-mount']), 'melee-weapons')).toBe(2);
  });

  it('shuts the ranged weapons off while a specialism bars them', () => {
    const built = build(
      armory(entry('s-curse', 'Curse'), '', hiddenIf(condition('atLeast', 's-curse', 'parent')))
    );
    expect(most(built, undefined, 'ranged-weapons-alpha')).toBeNull();
    const held = pick(built, ['specialisms-curse']);
    expect(most(built, held, 'ranged-weapons-alpha')).toBe(0);
  });

  it('changes a limit while a specialism is held', () => {
    const built = build(armory(entry('s-frame', 'Frame')), {
      datasheet: { specialismLimits: { Frame: { ranged: 3 } } },
    });
    expect(groupMax(built, undefined, 'ranged-weapons')).toBe(1);
    expect(groupMax(built, pick(built, ['specialisms-frame']), 'ranged-weapons')).toBe(3);
  });

  it('swaps two of its own weapons for one other', () => {
    const built = build(armory(), { datasheet: { instead: { max: 2, names: ['Alpha', 'Beta'] } } });
    const own = pick(built, ['ranged-weapons-alpha', 'ranged-weapons-beta']);
    expect(own?.[HERO]).toEqual({ 'ranged-weapons-alpha': 1, 'ranged-weapons-beta': 1 });
    expect(most(built, own, 'ranged-weapons-gamma')).toBe(0);
    const other = pick(built, ['ranged-weapons-gamma']);
    expect(most(built, other, 'ranged-weapons-alpha')).toBe(0);
    expect(groupMax(built, other, 'ranged-weapons')).toBe(1);
  });

  it('gives a companion weapon a slot of its own', () => {
    const built = build(armory(), { section: { companions: [{ weapon: 'Alpha', with: 'Beta' }] } });
    const picks = pick(built, ['ranged-weapons-alpha', 'ranged-weapons-beta']);
    expect(picks?.[HERO]).toEqual({ 'ranged-weapons-alpha': 1, 'ranged-weapons-beta': 1 });
    expect(most(built, picks, 'ranged-weapons-gamma')).toBe(0);
    expect(most(built, picks, 'ranged-weapons-alpha')).toBe(1);
    const limits = effectiveOptionLimits(built.unit, HERO, 'ranged-weapons-beta', {
      composition: built.composition,
      wargear: effectiveWargear(built.unit, built.composition, picks),
    });
    expect(limits?.min).toBe(1);
    // Without the companion weapon the usual single weapon stands.
    expect(groupMax(built, pick(built, ['ranged-weapons-gamma']), 'ranged-weapons')).toBe(1);
  });

  it('takes the companion pair in either order, and warns only for the weapon left alone', () => {
    const built = build(armory(), { section: { companions: [{ weapon: 'Alpha', with: 'Beta' }] } });
    const warnings = (picks: WargearCounts | undefined): string[] =>
      getWargearWarnings(built.unit, built.composition, picks).filter((w) => /ranged/i.test(w));
    const pair = { 'ranged-weapons-alpha': 1, 'ranged-weapons-beta': 1 };
    const carbine = pick(built, ['ranged-weapons-beta']);
    expect(warnings(carbine)).toEqual([]);
    expect(most(built, carbine, 'ranged-weapons-gamma')).toBe(0);
    expect(pick(built, ['ranged-weapons-beta', 'ranged-weapons-alpha'])?.[HERO]).toEqual(pair);
    expect(pick(built, ['ranged-weapons-alpha', 'ranged-weapons-beta'])?.[HERO]).toEqual(pair);
    // Neither is taken twice, and nothing else joins them.
    expect(pick(built, ['ranged-weapons-beta', 'ranged-weapons-beta'])?.[HERO]).toEqual({ 'ranged-weapons-beta': 1 });
    expect(pick(built, ['ranged-weapons-beta', 'ranged-weapons-gamma'])?.[HERO]).toEqual({ 'ranged-weapons-beta': 1 });
    expect(warnings(pick(built, ['ranged-weapons-alpha']))).toHaveLength(1);
    // Another single weapon fills the group until it is removed.
    expect(pick(built, ['ranged-weapons-gamma', 'ranged-weapons-beta'])?.[HERO]).toEqual({ 'ranged-weapons-gamma': 1 });
  });

  it('keeps one place for the companion under a specialism that raises the limit', () => {
    const built = build(armory(entry('s-frame', 'Frame')), {
      datasheet: { specialismLimits: { Frame: { ranged: 3 } } },
      section: { companions: [{ weapon: 'Alpha', with: 'Beta' }] },
    });
    const frame = 'specialisms-frame';
    const warnings = (picks: WargearCounts | undefined): string[] =>
      getWargearWarnings(built.unit, built.composition, picks).filter((w) => /ranged/i.test(w));
    const twice = pick(built, [frame, 'ranged-weapons-alpha', 'ranged-weapons-alpha', 'ranged-weapons-gamma']);
    expect(count(twice, 'ranged-weapons-alpha')).toBe(2);
    expect(count(twice, 'ranged-weapons-gamma')).toBe(0);
    expect(warnings(twice)).toHaveLength(1);
    const full = pick(built, [frame, 'ranged-weapons-alpha', 'ranged-weapons-gamma', 'ranged-weapons-beta']);
    expect(warnings(full)).toEqual([]);
    expect(groupMax(built, full, 'ranged-weapons')).toBe(3);
    const carbines = pick(built, [frame, 'ranged-weapons-beta', 'ranged-weapons-beta', 'ranged-weapons-gamma']);
    expect(carbines?.[HERO]).toMatchObject({ 'ranged-weapons-beta': 2, 'ranged-weapons-gamma': 1 });
  });

  it('asks for a required weapon when only another one is held', () => {
    const built = build(armory(), {
      datasheet: { only: ['Fist', 'Knife'], required: ['Fist'], once: ['Knife'] },
    });
    const warnings = (picks: WargearCounts | undefined): string[] =>
      getWargearWarnings(built.unit, built.composition, picks);
    expect(warnings(undefined)).toHaveLength(1);
    const knife = pick(built, ['melee-weapons-knife']);
    expect(warnings(knife)).toHaveLength(1);
    expect(most(built, knife, 'melee-weapons-knife')).toBe(1);
    expect(warnings(pick(built, ['melee-weapons-fist']))).toEqual([]);
    expect(warnings(pick(built, ['melee-weapons-knife', 'melee-weapons-fist']))).toEqual([]);
  });

  it('requires a required weapon and offers only the listed ones', () => {
    const built = build(armory(), { datasheet: { only: ['Fist'], required: ['Fist'] } });
    expect(ids(built)).toEqual(['melee-weapons-fist']);
    const limits = effectiveOptionLimits(built.unit, HERO, 'melee-weapons-fist', {
      composition: built.composition,
      wargear: {},
    });
    expect(limits).toMatchObject({ min: 1, max: 1 });
  });

  it('makes a pick print offers and BSData does not list', () => {
    const built = build(armory(entry('s-frame', 'Frame')), {
      section: {
        page: [{ slot: 'ranged-weapons', name: 'Delta', to: ['Test Hero'], with: 'Frame' }],
      },
    });
    expect(most(built, undefined, 'ranged-weapons-delta')).toBe(0);
    expect(most(built, pick(built, ['specialisms-frame']), 'ranged-weapons-delta')).toBeNull();
    expect(unusedCrucibleRows(built.run, built.table, {})).toEqual([]);
  });

  it('adds a weapon from another entry, with its profile', () => {
    const elsewhere = ranged('x-delta', 'Delta', { strength: '9' });
    const built = build(
      armory(),
      { section: { page: [{ slot: 'ranged-weapons', name: 'Delta', to: ['Test Hero'], from: 'x-delta' }] } },
      1,
      elsewhere
    );
    expect(ids(built)).toContain('ranged-weapons-delta');
    const weapons = collectWeapons(built.index, built.sheet, newDiagnostics(), undefined, built.added);
    expect(weapons.find((w) => w.name === 'Delta')).toMatchObject({ id: 'delta', strength: 9 });
    expect(collectWeapons(built.index, built.sheet, newDiagnostics()).map((w) => w.name)).not.toContain('Delta');
  });

  it('adds no profile for a weapon that can never be picked', () => {
    const built = build(
      armory(),
      { section: { page: [{ slot: 'ranged-weapons', name: 'Delta', to: ['Test Hero'], with: 'Absent', from: 'x-delta' }] } },
      1,
      ranged('x-delta', 'Delta')
    );
    expect(ids(built)).not.toContain('ranged-weapons-delta');
    expect(built.added).toEqual([]);
  });
});

describe('the names table', () => {
  const sheet = datasheetOf(group('g-spec', 'Specialisms', entry('s-odd', 'Unknown')) + stick);

  it('names the option and its id as the page does', () => {
    const built = build(sheet, { names: { 's-odd': 'Right Name' } });
    const option = built.unit.modelGroups?.[HERO].availableOptions.find((o) => o.groupId === 'specialisms');
    expect(option).toMatchObject({ id: 'specialisms-right-name', name: 'Right Name' });
    expect(unusedCrucibleRows(built.run, built.table, { 's-odd': 'Right Name' })).toEqual([]);
  });

  it('reports a name that matches no specialism or ability', () => {
    const built = build(sheet, { names: { 'w-stick': 'Staff' } });
    expect(ids(built)).toContain('melee-weapons-stick');
    expect(unusedCrucibleRows(built.run, built.table, { 'w-stick': 'Staff' })).toEqual(['name w-stick']);
  });
});

describe('abilities', () => {
  const lore = group(
    'g-abl',
    'Abilities',
    entry('a-plain', 'Plain Trick') +
      group('g-pair', 'Paired Tricks', entry('a-one', 'First') + entry('a-two', 'Second') + entry('a-three', 'Third'))
  );

  it('takes two of the paired kind or one of any kind', () => {
    const built = build(datasheetOf(lore + stick), { datasheet: { pairedAbilities: 'Paired Tricks' } });
    const two = pick(built, ['abilities-first', 'abilities-second', 'abilities-third']);
    expect(two?.[HERO]).toEqual({ 'abilities-first': 1, 'abilities-second': 1 });
    expect(most(built, two, 'abilities-plain-trick')).toBe(0);
    const plain = pick(built, ['abilities-plain-trick', 'abilities-first']);
    expect(plain?.[HERO]).toEqual({ 'abilities-plain-trick': 1 });
  });

  it('gives each model of a split unit abilities of its own, never the same one', () => {
    const vectors = datasheetOf(
      group('g-spec', 'Specialisms', entry('s-mind', 'Third Eye', { modifiers: category('add', 'c-psy') })) +
        group(
          'g-abl',
          'Abilities',
          entry('a-plain', 'Plain Trick') +
            entry('a-other', 'Other Trick') +
            entry('a-mind', 'Mind Trick', { modifiers: hiddenIf(condition('notInstanceOf', 'c-psy')) })
        ) +
        stick
    );
    const built = build(vectors, { datasheet: { splitModels: 3 } }, 3);
    const second = HERO + '-2';
    const third = HERO + '-3';
    expect(Object.keys(built.unit.modelGroups ?? {})).toEqual([HERO, second, third]);
    expect(built.composition).toEqual({ [HERO]: 1, [second]: 1, [third]: 1 });
    expect(built.unit.modelGroups?.[second].typeId).toBe(second);
    expect(ids(built, second)).not.toContain('specialisms-third-eye');
    expect(built.unit.modelGroups?.[third].wargearGroups?.map((g) => g.name)).toEqual([
      'Vector 3: Ability',
      'Vector 3: Melee weapons',
    ]);
    const held = pick(built, ['abilities-plain-trick']);
    expect(most(built, held, 'abilities-plain-trick', second)).toBe(0);
    expect(most(built, held, 'abilities-other-trick', second)).toBeNull();
    // The one specialism's keyword counts for all three.
    const mind = pick(built, ['specialisms-third-eye']);
    expect(most(built, mind, 'abilities-mind-trick', third)).toBeNull();
  });
});

/* ------------------------------------------------------------------ */
/* What fails the run                                                  */
/* ------------------------------------------------------------------ */

describe('what is not read', () => {
  it('throws on a condition form it does not read, naming the datasheet', () => {
    const odd = datasheetOf(
      group(
        'g-abl',
        'Abilities',
        entry('a-odd', 'Odd Trick', { modifiers: hiddenIf(condition('atLeast', 'c-psy', 'roster')) })
      ) + stick
    );
    expect(() => build(odd)).toThrow('Test / Test Hero: condition not read');
  });

  it('throws on a pick group it does not know', () => {
    expect(() => build(datasheetOf(group('g-x', 'Trinkets', entry('t', 'Trinket'))))).toThrow(
      'pick group not read: Trinkets'
    );
  });

  it('throws on a [Crucible] datasheet with no row', () => {
    const { sheet } = catalogue(datasheetOf(stick));
    expect(() => crucibleRowOf(sheet, newCrucibleRun(), [])).toThrow('no row in crucibleTable.ts');
  });

  it('reports every table row and name that matched nothing', () => {
    const built = build(armory(), {
      datasheet: { only: ['Fist', 'Nothing'] },
      section: { once: ['Missing'], joint: [{ max: 1, names: ['Absent'] }] },
    });
    expect(unusedCrucibleRows(built.run, built.table, {}).sort()).toEqual([
      'Test Hero | only | nothing',
      'Test | joint | absent',
      'Test | once | missing',
    ]);
  });

  it('leaves a datasheet of a later task alone', () => {
    const { sheet } = catalogue(datasheetOf(stick));
    expect(crucibleRowOf(sheet, newCrucibleRun(), tableOf({ datasheet: { later: true } }))).toBeUndefined();
  });
});
