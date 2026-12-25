/**
 * A made-up [Crucible] character for the tests of `crucible.ts`: BSData fragments, a table of
 * one section, and the app's own functions to ask what can be picked. Only tests import it.
 */

import { XMLParser } from 'fast-xml-parser';

import type { ModelGroup } from '../../src/types/army';
import { effectiveGroupBounds, effectiveOptionLimits } from '../../src/utils/wargearLimits';
import { changeWargear, effectiveWargear, getWargearView } from '../../src/utils/wargearSelection';
import type { WargearCounts, WargearSheet } from '../../src/utils/wargearSelection';
import { attr, isNode } from './common';
import type { IndexedNode, SourceIndex, XmlNode } from './common';
import { applyCrucible, crucibleRowOf, newCrucibleRun } from './crucible';
import type { CrucibleRun, CrucibleUnit } from './crucible';
import { CRUCIBLE_RULE_ID } from './crucibleTable';
import type { CrucibleDatasheet, CrucibleSection } from './crucibleTable';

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

export const wrap = (tag: string, body: string): string => (body === '' ? '' : `<${tag}>${body}</${tag}>`);

export const condition = (type: string, childId: string, scope = 'ancestor'): string =>
  `<condition type="${type}" value="1" field="selections" scope="${scope}" childId="${childId}"/>`;

export const hiddenIf = (conditions: string, value = 'true', join: 'and' | 'or' = 'and'): string =>
  `<modifier type="set" value="${value}" field="hidden"><conditionGroups><conditionGroup type="${join}">` +
  `<conditions>${conditions}</conditions></conditionGroup></conditionGroups></modifier>`;

export const category = (type: 'add' | 'remove', id: string): string =>
  `<modifier type="${type}" value="${id}" field="category"/>`;

interface EntryBits {
  modifiers?: string;
  /** A weapon profile; `strength` tells two profiles apart. */
  weapon?: 'Ranged Weapons' | 'Melee Weapons';
  strength?: string;
  extra?: string;
}

export const entry = (id: string, name: string, bits: EntryBits = {}): string =>
  `<selectionEntry type="upgrade" id="${id}" name="${name}">` +
  wrap('modifiers', bits.modifiers ?? '') +
  (bits.weapon === undefined
    ? ''
    : `<profiles><profile typeName="${bits.weapon}" name="${name}"><characteristics>` +
      `<characteristic name="S">${bits.strength ?? '1'}</characteristic>` +
      '</characteristics></profile></profiles>') +
  (bits.extra ?? '') +
  '</selectionEntry>';

export const ranged = (id: string, name: string, bits: EntryBits = {}): string =>
  entry(id, name, { weapon: 'Ranged Weapons', ...bits });
export const melee = (id: string, name: string, bits: EntryBits = {}): string =>
  entry(id, name, { weapon: 'Melee Weapons', ...bits });

export const group = (id: string, name: string, children: string, modifiers = '', hidden = false): string => {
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
  'c-army': 'Lone Champion',
};

export const catalogue = (datasheet: string): { index: SourceIndex; sheet: XmlNode } => {
  const categories = Object.entries(CATEGORIES)
    .map(([id, name]) => `<categoryEntry id="${id}" name="${name}"/>`)
    .join('');
  const parsed: unknown = xmlParser.parse(
    '<catalogue id="cat" name="Test">' +
      wrap('categoryEntries', categories) +
      wrap('sharedSelectionEntries', datasheet) +
      // Every character's card has this rule, so the finishing needs it.
      `<sharedRules><rule id="${CRUCIBLE_RULE_ID}" name="Crucible"><description>Made up.</description></rule></sharedRules>` +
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

export const datasheetOf = (groups: string, extra = ''): string =>
  '<selectionEntry type="model" id="ds" name="Test Hero [Crucible]">' +
  '<categoryLinks><categoryLink targetId="c-inf"/></categoryLinks>' +
  wrap('selectionEntryGroups', groups) +
  extra +
  '</selectionEntry>';

/* ------------------------------------------------------------------ */
/* Building and asking                                                 */
/* ------------------------------------------------------------------ */

export const HERO = 'test-hero';

export interface Options {
  datasheet?: Partial<CrucibleDatasheet>;
  section?: Partial<CrucibleSection>;
  catalogueId?: string;
  names?: Record<string, string>;
  /** Changes the unit the parser would hand in, to try one it can't dress. */
  unit?: (unit: CrucibleUnit) => CrucibleUnit;
}

export const tableOf = (options: Options): CrucibleSection[] => [
  { section: 'Test', datasheets: { ds: { name: 'Test Hero', ...options.datasheet } }, ...options.section },
];

export interface Built {
  unit: WargearSheet;
  composition: Record<string, number>;
  added: XmlNode[];
  index: SourceIndex;
  sheet: XmlNode;
  run: CrucibleRun;
  table: CrucibleSection[];
  row: NonNullable<ReturnType<typeof crucibleRowOf>>;
  /** All that was built, for `finishCrucible`. */
  full: ReturnType<typeof applyCrucible>;
}

export const build = (datasheet: string, options: Options = {}, models = 1, shared = ''): Built => {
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
  const unit: CrucibleUnit = {
    modelGroups: { [HERO]: base },
    pointTiers: [{ composition: { [HERO]: models }, points: 7 }],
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
    options.unit === undefined ? unit : options.unit(unit)
  );
  return {
    unit: { modelGroups: built.modelGroups },
    composition: built.pointTiers[0].composition,
    added: built.added,
    index,
    sheet,
    run,
    table,
    row,
    full: built,
  };
};

/** The option's most copies with these picks held. */
export const most = (built: Built, picks: WargearCounts | undefined, optionId: string, modelGroupId = HERO): number | null => {
  const limits = effectiveOptionLimits(built.unit, modelGroupId, optionId, {
    composition: built.composition,
    wargear: effectiveWargear(built.unit, built.composition, picks),
  });
  if (limits === undefined) throw new Error('no option ' + optionId);
  return limits.max;
};

export const groupMax = (built: Built, picks: WargearCounts | undefined, groupId: string): number | null | undefined =>
  effectiveGroupBounds(built.unit, HERO, groupId, {
    composition: built.composition,
    wargear: effectiveWargear(built.unit, built.composition, picks),
  })?.max;

/** The picks after clicking each option in turn, as the app does. */
export const pick = (built: Built, ids: string[], modelGroupId = HERO): WargearCounts | undefined =>
  ids.reduce<WargearCounts | undefined>((picks, id) => {
    const view = getWargearView(built.unit, built.composition, picks).find((v) => v.id === modelGroupId);
    const owner = view?.groups.find((g) => g.options.some((o) => o.id === id));
    const action = owner?.kind === 'select' ? 'select' : 'add';
    return changeWargear(built.unit, built.composition, picks, modelGroupId, id, action);
  }, undefined);

export const count = (picks: WargearCounts | undefined, optionId: string): number => picks?.[HERO]?.[optionId] ?? 0;

export const ids = (built: Built, modelGroupId = HERO): string[] =>
  built.unit.modelGroups?.[modelGroupId].availableOptions.map((o) => o.id) ?? [];
