import * as fs from 'fs';
import * as path from 'path';
import { describe, expect, it } from 'vitest';
import { XMLParser } from 'fast-xml-parser';

import type { Unit } from '../../src/types/army';
import { attr, isNode, newDiagnostics } from './common';
import type { IndexedNode, SourceIndex, XmlNode } from './common';
import {
  collectModelEntries,
  inheritedMaxFromWrappers,
  modelEntryBounds,
  modelGroupBounds,
} from './modelEntries';

/* ------------------------------------------------------------------ */
/* Hand-written XML fixture helpers                                    */
/* ------------------------------------------------------------------ */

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
  return { byId, catalogues: new Map(), ptsTypeId: 'pts-id' };
};

const unitProfileXml = (name: string, overrides: Partial<Record<'M' | 'T' | 'SV' | 'W' | 'LD' | 'OC', string>> = {}): string => {
  const m = overrides.M ?? '6"';
  const t = overrides.T ?? '4';
  const sv = overrides.SV ?? '3+';
  const w = overrides.W ?? '2';
  const ld = overrides.LD ?? '6+';
  const oc = overrides.OC ?? '1';
  return (
    '<profiles><profile id="p-' +
    name.replace(/[^a-z0-9]/gi, '') +
    '" name="' +
    name +
    '" typeName="Unit"><characteristics>' +
    '<characteristic name="M">' + m + '</characteristic>' +
    '<characteristic name="T">' + t + '</characteristic>' +
    '<characteristic name="SV">' + sv + '</characteristic>' +
    '<characteristic name="W">' + w + '</characteristic>' +
    '<characteristic name="LD">' + ld + '</characteristic>' +
    '<characteristic name="OC">' + oc + '</characteristic>' +
    '</characteristics></profile></profiles>'
  );
};

const constraintXml = (type: 'min' | 'max', value: number, scope = 'parent', id = 'c-' + type + '-' + scope + '-' + String(value)): string =>
  '<constraint id="' + id + '" type="' + type + '" value="' + String(value) + '" field="selections" scope="' + scope + '"/>';

const collectFrom = (body: string, datasheetId: string) => {
  const index = indexOf(body);
  const hit = index.byId.get(datasheetId);
  if (hit === undefined) throw new Error('fixture missing datasheet ' + datasheetId);
  const diagnostics = newDiagnostics();
  const entries = collectModelEntries(index, hit.node as XmlNode, diagnostics);
  return { entries, diagnostics };
};

/* ------------------------------------------------------------------ */
/* Scoped model bounds                                                 */
/* ------------------------------------------------------------------ */

describe('modelEntryBounds & scoped constraints', () => {
  it('reads unit, datasheetId, and wrapperPath scopes, ignores -1 and unrelated scopes, and takes tightest bounds', () => {
    const body =
      '<selectionEntries>' +
      '<selectionEntry id="ds-1" name="Squad" type="unit">' +
      '<selectionEntryGroups>' +
      '<selectionEntryGroup id="wrap-outer" name="Outer">' +
      '<constraints>' + constraintXml('max', 10) + '</constraints>' +
      '<selectionEntryGroups>' +
      '<selectionEntryGroup id="wrap-inner" name="Inner">' +
      '<constraints>' + constraintXml('min', 4) + constraintXml('max', 9) + '</constraints>' +
      '<selectionEntries>' +
      '<selectionEntry id="m-unit" name="Scoped Unit" type="model">' +
      unitProfileXml('Trooper') +
      '<constraints>' +
      constraintXml('min', -1, 'parent') +
      constraintXml('max', -1, 'self') +
      constraintXml('max', 3, 'unit') +
      constraintXml('max', 2, 'ds-1') +
      constraintXml('max', 5, 'wrap-outer') +
      constraintXml('min', 1, 'wrap-inner') +
      constraintXml('max', 1, 'roster') +
      '</constraints>' +
      '</selectionEntry>' +
      '</selectionEntries>' +
      '</selectionEntryGroup>' +
      '</selectionEntryGroups>' +
      '</selectionEntryGroup>' +
      '</selectionEntryGroups>' +
      '</selectionEntry>' +
      '</selectionEntries>';

    const { entries } = collectFrom(body, 'ds-1');
    expect(entries).toHaveLength(1);
    expect(entries[0].bounds).toEqual({ min: 1, max: 2 });
    expect(entries[0].wrapperPath).toEqual(['wrap-outer', 'wrap-inner']);
    expect(entries[0].wrapperBoundsPath).toEqual([{ max: 10 }, { min: 4, max: 9 }]);
  });

  it('lets entryLink constraints override shared target constraints', () => {
    const body =
      '<sharedSelectionEntries>' +
      '<selectionEntry id="shared-m" name="Veteran" type="model">' +
      unitProfileXml('Veteran') +
      '<constraints>' + constraintXml('min', 1, 'parent') + constraintXml('max', 5, 'parent') + '</constraints>' +
      '</selectionEntry>' +
      '</sharedSelectionEntries>' +
      '<selectionEntries>' +
      '<selectionEntry id="ds-link" name="Squad" type="unit">' +
      '<entryLinks>' +
      '<entryLink id="link-1" name="Veteran" targetId="shared-m" type="selectionEntry">' +
      '<constraints>' + constraintXml('max', 2, 'ds-link') + '</constraints>' +
      '</entryLink>' +
      '</entryLinks>' +
      '</selectionEntry>' +
      '</selectionEntries>';

    const { entries } = collectFrom(body, 'ds-link');
    expect(entries).toHaveLength(1);
    expect(entries[0].bounds).toEqual({ max: 2 });
    expect(entries[0].linkNode).toBeDefined();
  });

  it('modelEntryBounds picks strictest min and tightest max directly', () => {
    const index = indexOf(
      '<selectionEntry id="m" name="M" type="model"><constraints>' +
        constraintXml('min', 1, 'parent', 'c1') +
        constraintXml('min', 3, 'ds', 'c2') +
        constraintXml('max', 8, 'wrap', 'c3') +
        constraintXml('max', 4, 'unit', 'c4') +
        constraintXml('max', -1, 'self', 'c5') +
        '</constraints></selectionEntry>'
    );
    const node = index.byId.get('m')!.node;
    expect(modelEntryBounds(node, 'ds', ['wrap'])).toEqual({ min: 3, max: 4 });
  });
});

/* ------------------------------------------------------------------ */
/* Wrapper max inheritance                                             */
/* ------------------------------------------------------------------ */

describe('wrapper max inheritance', () => {
  it('inherits from a single wrapper when model max is undefined', () => {
    const body =
      '<selectionEntries>' +
      '<selectionEntry id="ds-wrap" name="Strike" type="unit">' +
      '<selectionEntryGroups>' +
      '<selectionEntryGroup id="grp" name="4-9 Knights">' +
      '<constraints>' + constraintXml('min', 4) + constraintXml('max', 9) + '</constraints>' +
      '<selectionEntries>' +
      '<selectionEntry id="m-1" name="Knight" type="model">' + unitProfileXml('Knight') + '</selectionEntry>' +
      '<selectionEntry id="m-2" name="Leader" type="model">' + unitProfileXml('Knight') +
      '<constraints>' + constraintXml('min', 1) + constraintXml('max', 1) + '</constraints></selectionEntry>' +
      '</selectionEntries>' +
      '</selectionEntryGroup>' +
      '</selectionEntryGroups>' +
      '</selectionEntry>' +
      '</selectionEntries>';

    const { entries } = collectFrom(body, 'ds-wrap');
    expect(entries).toHaveLength(2);
    expect(modelGroupBounds(entries[0], entries.length)).toEqual({ min: 0, max: 9 });
    expect(modelGroupBounds(entries[1], entries.length)).toEqual({ min: 1, max: 1 });
  });

  it('picks the tightest positive max across nested wrappers, ignoring -1 and 0', () => {
    expect(inheritedMaxFromWrappers([{ max: -1 }, { max: 9 }, { max: 2 }, { max: 0 }])).toBe(2);
    expect(inheritedMaxFromWrappers([{ max: -1 }, {}])).toBeUndefined();

    const body =
      '<selectionEntries>' +
      '<selectionEntry id="ds-nested" name="Scouts" type="unit">' +
      '<selectionEntryGroups>' +
      '<selectionEntryGroup id="outer" name="4-9 Scouts">' +
      '<constraints>' + constraintXml('min', 4) + constraintXml('max', 9) + '</constraints>' +
      '<selectionEntryGroups>' +
      '<selectionEntryGroup id="inner" name="Up to 1 of">' +
      '<constraints>' + constraintXml('max', 1) + '</constraints>' +
      '<selectionEntries>' +
      '<selectionEntry id="m-spec" name="Scout w/ Plasma" type="model">' + unitProfileXml('Scout') + '</selectionEntry>' +
      '</selectionEntries>' +
      '</selectionEntryGroup>' +
      '</selectionEntryGroups>' +
      '</selectionEntryGroup>' +
      '</selectionEntryGroups>' +
      '</selectionEntry>' +
      '</selectionEntries>';

    const { entries } = collectFrom(body, 'ds-nested');
    expect(entries).toHaveLength(1);
    expect(modelGroupBounds(entries[0], entries.length)).toEqual({ min: 1, max: 1 });
  });

  it('falls back to Math.max(min, 1) when no enclosing wrapper defines a positive max', () => {
    const body =
      '<selectionEntries>' +
      '<selectionEntry id="ds-nomax" name="Plain" type="unit">' +
      '<selectionEntryGroups>' +
      '<selectionEntryGroup id="grp" name="No Max">' +
      '<constraints>' + constraintXml('min', 3) + '</constraints>' +
      '<selectionEntries>' +
      '<selectionEntry id="m-1" name="Model A" type="model">' + unitProfileXml('A') +
      '<constraints>' + constraintXml('min', 3) + '</constraints></selectionEntry>' +
      '<selectionEntry id="m-2" name="Model B" type="model">' + unitProfileXml('B') + '</selectionEntry>' +
      '</selectionEntries>' +
      '</selectionEntryGroup>' +
      '</selectionEntryGroups>' +
      '</selectionEntry>' +
      '</selectionEntries>';

    const { entries } = collectFrom(body, 'ds-nomax');
    expect(modelGroupBounds(entries[0], entries.length)).toEqual({ min: 3, max: 3 });
    expect(modelGroupBounds(entries[1], entries.length)).toEqual({ min: 0, max: 1 });
  });
});

/* ------------------------------------------------------------------ */
/* Missing Unit profile fallback                                       */
/* ------------------------------------------------------------------ */

describe('missing Unit profile fallback', () => {
  it('resolves unresolved models when exactly 1 distinct Unit profile exists on the datasheet', () => {
    const body =
      '<selectionEntries>' +
      '<selectionEntry id="ds-berz" name="Khorne Berzerkers" type="unit">' +
      '<selectionEntries>' +
      '<selectionEntry id="champ" name="Khorne Berzerker Champion" type="model">' +
      unitProfileXml('Khorne Berzerker', { M: '8"' }) +
      '<constraints>' + constraintXml('min', 1) + constraintXml('max', 1) + '</constraints>' +
      '</selectionEntry>' +
      '</selectionEntries>' +
      '<selectionEntryGroups>' +
      '<selectionEntryGroup id="followers" name="9-19 Berzerkers">' +
      '<constraints>' + constraintXml('min', 9) + constraintXml('max', 19) + '</constraints>' +
      '<selectionEntries>' +
      '<selectionEntry id="berz" name="Khorne Berzerker" type="model">' +
      '<costs><cost name="pts" typeId="pts-id" value="18"/></costs>' +
      '<constraints>' + constraintXml('min', 5) + constraintXml('max', 19) + '</constraints>' +
      '</selectionEntry>' +
      '</selectionEntries>' +
      '</selectionEntryGroup>' +
      '</selectionEntryGroups>' +
      '</selectionEntry>' +
      '</selectionEntries>';

    const { entries } = collectFrom(body, 'ds-berz');
    expect(entries).toHaveLength(2);
    expect(attr(entries[0].node, 'id')).toBe('champ');
    expect(attr(entries[1].node, 'id')).toBe('berz');
    expect(entries[1].stats.movement).toBe(8);
    expect(attr(entries[1].profile, 'name')).toBe('Khorne Berzerker');
    expect(entries[1].ownCost).toBe(18);
    expect(entries[1].wrapperId).toBe('followers');
    expect(entries[1].wrapperBounds).toEqual({ min: 9, max: 19 });
    expect(entries[1].bounds).toEqual({ min: 5, max: 19 });
  });

  it('matches stemOf or exact name uniquely when multiple distinct Unit profiles exist', () => {
    const body =
      '<selectionEntries>' +
      '<selectionEntry id="ds-multi" name="Mixed Squad" type="unit">' +
      '<selectionEntries>' +
      '<selectionEntry id="m1" name="Alpha" type="model">' + unitProfileXml('Alpha', { W: '1' }) + '</selectionEntry>' +
      '<selectionEntry id="m2" name="Beta w/ Flamer" type="model">' +
      '<constraints>' + constraintXml('max', 1) + '</constraints>' +
      '</selectionEntry>' +
      '<selectionEntry id="m3" name="Beta" type="model">' + unitProfileXml('Beta', { W: '4' }) + '</selectionEntry>' +
      '<selectionEntry id="m4" name="Alpha" type="model">' +
      '<constraints>' + constraintXml('min', 1) + '</constraints>' +
      '</selectionEntry>' +
      '</selectionEntries>' +
      '</selectionEntry>' +
      '</selectionEntries>';

    const { entries } = collectFrom(body, 'ds-multi');
    expect(entries.map((e) => attr(e.node, 'id'))).toEqual(['m1', 'm2', 'm3', 'm4']);
    expect(entries[1].stats.wounds).toBe(4);
    expect(attr(entries[1].profile, 'name')).toBe('Beta');
    expect(entries[3].stats.wounds).toBe(1);
    expect(attr(entries[3].profile, 'name')).toBe('Alpha');
  });

  it('skips ambiguous unresolved entries when multiple distinct profiles share a name or none matches', () => {
    const body =
      '<selectionEntries>' +
      '<selectionEntry id="ds-ambig" name="Ambiguous" type="unit">' +
      '<selectionEntries>' +
      '<selectionEntry id="a1" name="Hulk A" type="model">' + unitProfileXml('Hulk', { W: '3' }) + '</selectionEntry>' +
      '<selectionEntry id="a2" name="Hulk B" type="model">' + unitProfileXml('Hulk', { W: '4' }) + '</selectionEntry>' +
      '<selectionEntry id="a3" name="Hulk w/ Flamer" type="model"/>' +
      '<selectionEntry id="a4" name="Mystery" type="model"/>' +
      '</selectionEntries>' +
      '</selectionEntry>' +
      '</selectionEntries>';

    const { entries } = collectFrom(body, 'ds-ambig');
    expect(entries.map((e) => attr(e.node, 'id'))).toEqual(['a1', 'a2']);
  });

  it('deduplicates repeated model ids across branches while preserving order', () => {
    const body =
      '<sharedSelectionEntries>' +
      '<selectionEntry id="shared-vet" name="Veteran" type="model">' +
      '<constraints>' + constraintXml('min', 1) + constraintXml('max', 1) + '</constraints>' +
      '</selectionEntry>' +
      '</sharedSelectionEntries>' +
      '<selectionEntries>' +
      '<selectionEntry id="ds-dup" name="Kill Team" type="unit">' +
      '<selectionEntries>' +
      '<selectionEntry id="sgt" name="Veteran Sergeant" type="model">' + unitProfileXml('Veteran') + '</selectionEntry>' +
      '</selectionEntries>' +
      '<entryLinks>' +
      '<entryLink id="l1" name="Veteran" targetId="shared-vet" type="selectionEntry"/>' +
      '<entryLink id="l2" name="Veteran" targetId="shared-vet" type="selectionEntry">' +
      '<constraints>' + constraintXml('min', 2) + constraintXml('max', 2) + '</constraints>' +
      '</entryLink>' +
      '</entryLinks>' +
      '</selectionEntry>' +
      '</selectionEntries>';

    const { entries } = collectFrom(body, 'ds-dup');
    expect(entries).toHaveLength(2);
    expect(entries.map((e) => attr(e.node, 'id'))).toEqual(['sgt', 'shared-vet']);
    expect(entries[1].bounds).toEqual({ min: 1, max: 1 });
  });
});

/* ------------------------------------------------------------------ */
/* Real-data regression checks in src/data/factions-v3                 */
/* ------------------------------------------------------------------ */

describe('model bounds and profiles in src/data/factions-v3', () => {
  const dir = path.join(__dirname, '..', '..', 'src', 'data', 'factions-v3');
  const readFaction = (file: string): Unit[] =>
    JSON.parse(fs.readFileSync(path.join(dir, file), 'utf8')) as Unit[];
  const findUnit = (file: string, id: string): Unit => {
    const u = readFaction(file).find((x) => x.id === id);
    if (u === undefined) throw new Error('missing unit ' + file + ' / ' + id);
    return u;
  };
  const tierTotal = (comp: Record<string, number>): number =>
    Object.values(comp).reduce((acc, n) => acc + n, 0);

  it('Strike Squad: grey-knight inherits maxQuantity 9 and has 5m/120 & 10m/240 tiers', () => {
    const u = findUnit('grey-knights.json', 'strike-squad');
    expect(u.modelGroups?.['grey-knight']?.maxQuantity).toBe(9);
    expect(u.pointTiers?.map((t) => ({ points: t.points, total: tierTotal(t.composition) }))).toEqual([
      { points: 120, total: 5 },
      { points: 240, total: 10 },
    ]);
  });

  it('Purifier Squad: purifier inherits maxQuantity 9 and has 5m/125 & 250 upper tier', () => {
    const u = findUnit('grey-knights.json', 'purifier-squad');
    expect(u.modelGroups?.purifier?.maxQuantity).toBe(9);
    expect(u.pointTiers).toHaveLength(2);
    expect(u.pointTiers?.[0].points).toBe(125);
    expect(tierTotal(u.pointTiers![0].composition)).toBe(5);
    expect(u.pointTiers?.[1].points).toBe(250);
    expect(u.pointTiers?.[1].composition.purifier).toBe(9);
  });

  it('Grot Tanks [Legends]: grot-tank-w-additional-weapon inherits maxQuantity 2', () => {
    const u = findUnit('orks.json', 'grot-tanks-legends');
    expect(u.modelGroups?.['grot-tank-w-additional-weapon']?.maxQuantity).toBe(2);
    expect(u.pointTiers?.map((t) => t.points)).toEqual([155, 310]);
  });

  it('World Eaters Khorne Berzerkers: recovers followers and 10m/180 + 360 upper tier', () => {
    const u = findUnit('world-eaters.json', 'khorne-berzerkers');
    expect(Object.keys(u.modelGroups ?? {})).toEqual([
      'khorne-berzerker-champion',
      'khorne-berzerker',
      'khorne-berzerker-w-eviscerator-and-bolt-pistol',
      'khorne-berzerker-w-eviscerator-and-plasma-pistol',
      'khorne-berzerker-w-chainblade-and-plasma-pistol',
    ]);
    expect(u.modelGroups?.['khorne-berzerker']).toMatchObject({ minQuantity: 5, maxQuantity: 19 });
    expect(u.pointTiers).toHaveLength(2);
    expect(u.pointTiers?.[0].points).toBe(180);
    expect(tierTotal(u.pointTiers![0].composition)).toBe(10);
    expect(u.pointTiers?.[1].points).toBe(360);
  });

  it('preserves datasheet-scoped caps on Hybrid Metamorphs (Cult Icon = 1) and Kasrkin (Flamer = 2)', () => {
    const meta = findUnit('genestealer-cults.json', 'hybrid-metamorphs');
    expect(meta.modelGroups?.['hybrid-metamorph-w-cult-icon']?.maxQuantity).toBe(1);

    const kasrkin = findUnit('astra-militarum.json', 'kasrkin');
    expect(kasrkin.modelGroups?.['kasrkin-trooper-w-flamer']?.maxQuantity).toBe(2);
  });

  it('Seekers (Emperor\'s Children): recovers Heartseeker and 5m/80 + 10m/160 tiers', () => {
    const u = findUnit('emperor-s-children.json', 'seekers');
    expect(u.modelGroups?.heartseeker).toMatchObject({ minQuantity: 1, maxQuantity: 1 });
    expect(u.modelGroups?.seeker).toMatchObject({ minQuantity: 4, maxQuantity: 9 });
    expect(u.pointTiers?.map((t) => ({ points: t.points, total: tierTotal(t.composition) }))).toEqual([
      { points: 80, total: 5 },
      { points: 160, total: 10 },
    ]);
  });

  it('Brôkhyr Iron-master: recovers all 3 E-COG models', () => {
    const u = findUnit('leagues-of-votann.json', 'br-khyr-iron-master');
    expect(Object.keys(u.modelGroups ?? {})).toEqual([
      'br-khyr-iron-master',
      'e-cog',
      'e-cog-2',
      'e-cog-3',
      'ironkyn-assistant',
    ]);
    expect(u.pointTiers?.map((t) => ({ points: t.points, total: tierTotal(t.composition) }))).toEqual([
      { points: 75, total: 5 },
    ]);
  });
});
