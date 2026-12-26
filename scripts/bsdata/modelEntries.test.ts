import * as fs from 'fs';
import * as path from 'path';
import { describe, expect, it } from 'vitest';
import { HAS_REAL_DATA, REAL_DATA_DIR } from '../../src/utils/testRealData';
import { XMLParser } from 'fast-xml-parser';

import type { LimitModifier, ModelGroup, Unit } from '../../src/types/army';
import { attr, isNode, newDiagnostics } from './common';
import type { Bounds, IndexedNode, SourceIndex, XmlNode } from './common';
import {
  attachBranchGroupCaps,
  bindSquadTree,
  collectModelEntries,
  collectSquadLayout,
  buildPointTiers,
  compositionFor,
  computeSquadBounds,
  isLoneInWrapper,
  mainStatlineIndex,
  costAtTotal,
  costModelOf,
  inheritedMaxFromWrappers,
  modelEntryBounds,
  modelGroupBounds,
  ptsCostOf,
  readCostModifiers,
  sharedMaxLimits,
} from './modelEntries';
import type { CostModifier, RawModelEntry, SquadNode, SquadTree } from './modelEntries';
import { modelBoundsAt } from './limits';
import { createArmyUnit } from '../../src/utils/unitUtils';
import { applyTypeCountChange, applyTypeItemChange, getUnitTypeView } from '../../src/utils/unitTypeWargear';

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

describe.runIf(HAS_REAL_DATA)('model bounds and profiles in src/data/factions-v3', () => {
  const dir = REAL_DATA_DIR;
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

  it('Purifier Squad: purifier inherits maxQuantity 9 and has 5m/125 & 10m/250 tiers', () => {
    const u = findUnit('grey-knights.json', 'purifier-squad');
    expect(u.modelGroups?.purifier?.maxQuantity).toBe(9);
    expect(u.pointTiers?.map((t) => ({ points: t.points, total: tierTotal(t.composition) }))).toEqual([
      { points: 125, total: 5 },
      { points: 250, total: 10 },
    ]);
    expect(u.pointTiers?.[1].composition.purifier).toBe(9);
  });

  it('Grot Tanks [Legends]: grot-tank-w-additional-weapon inherits maxQuantity 2 and has 4m/155 & 8m/310 tiers', () => {
    const u = findUnit('orks.json', 'grot-tanks-legends');
    expect(u.modelGroups?.['grot-tank-w-additional-weapon']?.maxQuantity).toBe(2);
    expect(u.pointTiers?.map((t) => ({ points: t.points, total: tierTotal(t.composition) }))).toEqual([
      { points: 155, total: 4 },
      { points: 310, total: 8 },
    ]);
  });

  it('World Eaters and CSM Khorne Berzerkers: 10m/180 & 20m/360 tiers', () => {
    const we = findUnit('world-eaters.json', 'khorne-berzerkers');
    expect(Object.keys(we.modelGroups ?? {})).toEqual([
      'khorne-berzerker-champion',
      'khorne-berzerker',
      'khorne-berzerker-w-eviscerator-and-bolt-pistol',
      'khorne-berzerker-w-eviscerator-and-plasma-pistol',
      'khorne-berzerker-w-chainblade-and-plasma-pistol',
    ]);
    expect(we.modelGroups?.['khorne-berzerker']).toMatchObject({ minQuantity: 5, maxQuantity: 19 });
    expect(we.pointTiers?.map((t) => ({ points: t.points, total: tierTotal(t.composition) }))).toEqual([
      { points: 180, total: 10 },
      { points: 360, total: 20 },
    ]);

    const csm = findUnit('chaos-space-marines.json', 'khorne-berzerkers');
    expect(csm.pointTiers?.map((t) => ({ points: t.points, total: tierTotal(t.composition) }))).toEqual([
      { points: 180, total: 10 },
      { points: 360, total: 20 },
    ]);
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

  it('fixes nested group bounds across key multi-group datasheets', () => {
    const tiersOf = (file: string, id: string) =>
      (findUnit(file, id).pointTiers ?? []).map((t) => ({
        points: t.points,
        total: tierTotal(t.composition),
      }));

    expect(tiersOf('chaos-space-marines.json', 'raptors')).toEqual([
      { points: 110, total: 5 },
      { points: 210, total: 10 },
    ]);
    const oneEverySize = (points: number) => [{ points, total: 3 }, { points, total: 10 }];
    expect(tiersOf('deathwatch.json', 'indomitor-kill-team')).toEqual(oneEverySize(265));
    expect(tiersOf('deathwatch.json', 'fortis-kill-team')).toEqual(oneEverySize(180));
    expect(tiersOf('deathwatch.json', 'spectrus-kill-team')).toEqual(oneEverySize(180));
    expect(tiersOf('deathwatch.json', 'deathwatch-veterans')).toEqual([
      { points: 100, total: 5 },
      { points: 190, total: 10 },
    ]);
    expect(tiersOf('astra-militarum.json', 'death-korps-grenadier-squad-legends')).toEqual([
      { points: 110, total: 10 },
    ]);
    expect(tiersOf('chaos-space-marines.json', 'plague-marines')).toEqual([
      { points: 95, total: 5 },
      { points: 130, total: 7 },
      { points: 190, total: 10 },
    ]);
    expect(tiersOf('death-guard.json', 'plague-marines')).toEqual([
      { points: 95, total: 5 },
      { points: 130, total: 7 },
      { points: 190, total: 10 },
    ]);
    expect(tiersOf('thousand-sons.json', 'scarab-occult-terminators')).toEqual([
      { points: 180, total: 5 },
      { points: 360, total: 10 },
    ]);
    expect(tiersOf('leagues-of-votann.json', 'hearthkyn-warriors')).toEqual([
      { points: 100, total: 10 },
    ]);
    expect(tiersOf('chaos-space-marines.json', 'chaos-bikers')).toEqual([
      { points: 70, total: 3 },
      { points: 130, total: 6 },
    ]);
    expect(tiersOf('leagues-of-votann.json', 'hernkyn-pioneers')).toEqual([
      { points: 80, total: 3 },
      { points: 160, total: 6 },
    ]);
    expect(tiersOf('aeldari.json', 'corsair-voidscarred')).toEqual([
      { points: 80, total: 5 },
      { points: 160, total: 10 },
    ]);
  });

  it('Crusader Squad: 10m/150pt with 4 Neophytes and 20m/300pt with 8 Neophytes', () => {
    const u = findUnit('black-templars.json', 'crusader-squad');
    expect(u.pointTiers).toHaveLength(2);
    expect(u.pointTiers?.[0].points).toBe(150);
    expect(tierTotal(u.pointTiers![0].composition)).toBe(10);
    expect(u.pointTiers![0].composition['sword-brother']).toBe(1);
    const neo10 =
      u.pointTiers![0].composition['neophyte-w-firearm'] +
      u.pointTiers![0].composition['neophyte-w-astartes-chainsword'];
    expect(neo10).toBe(4);

    expect(u.pointTiers?.[1].points).toBe(300);
    expect(tierTotal(u.pointTiers![1].composition)).toBe(20);
    const neo20 =
      u.pointTiers![1].composition['neophyte-w-firearm'] +
      u.pointTiers![1].composition['neophyte-w-astartes-chainsword'];
    expect(neo20).toBe(8);
  });

  it('Jakhals: 10m/65pt & 20m/140pt with Dishonoured >= 1 and merged mauler chainblade', () => {
    const u = findUnit('world-eaters.json', 'jakhals');
    expect(Object.keys(u.modelGroups ?? {})).not.toContain('jakhal-w-mauler-chainblade-2');
    expect(u.pointTiers?.map((t) => ({ points: t.points, total: tierTotal(t.composition) }))).toEqual([
      { points: 65, total: 10 },
      { points: 140, total: 20 },
    ]);
    const dis10 =
      u.pointTiers![0].composition['dishonoured-w-skullsmasher-and-mangler'] +
      u.pointTiers![0].composition['dishonoured-w-paired-manglers'];
    const dis20 =
      u.pointTiers![1].composition['dishonoured-w-skullsmasher-and-mangler'] +
      u.pointTiers![1].composition['dishonoured-w-paired-manglers'];
    expect(dis10).toBe(1);
    expect(dis20).toBe(2);
  });

  it('handles all [1..1] upgrade-typed composition wrappers cleanly', () => {
    const tiersOf = (file: string, id: string) =>
      (findUnit(file, id).pointTiers ?? []).map((t) => ({
        points: t.points,
        total: tierTotal(t.composition),
      }));

    expect(tiersOf('orks.json', 'gretchin')).toEqual([
      { points: 40, total: 11 },
      { points: 80, total: 22 },
    ]);
    expect(tiersOf('orks.json', 'burna-boyz')).toEqual([
      { points: 60, total: 5 },
      { points: 120, total: 10 },
    ]);
    expect(tiersOf('orks.json', 'lootas')).toEqual([
      { points: 50, total: 5 },
      { points: 100, total: 10 },
    ]);
    expect(tiersOf('orks.json', 'squighog-boyz')).toEqual([
      { points: 150, total: 4 },
      { points: 300, total: 8 },
    ]);
    expect(tiersOf('astra-militarum.json', 'cadian-shock-troops')).toEqual([
      { points: 65, total: 10 },
      { points: 120, total: 20 },
    ]);
    expect(tiersOf('astra-militarum.json', 'death-korps-of-krieg')).toEqual([
      { points: 65, total: 10 },
      { points: 145, total: 20 },
    ]);
    expect(Object.keys(findUnit('astra-militarum.json', 'death-korps-of-krieg').modelGroups ?? {})).not.toContain(
      'death-korps-trooper-2'
    );
    expect(tiersOf('astra-militarum.json', 'catachan-jungle-fighters')).toEqual([
      { points: 65, total: 10 },
      { points: 120, total: 20 },
    ]);
    expect(Object.keys(findUnit('astra-militarum.json', 'catachan-jungle-fighters').modelGroups ?? {})).not.toContain(
      'jungle-fighter-sergeant-2'
    );
    expect(tiersOf('space-wolves.json', 'wolf-scouts')).toEqual([
      { points: 105, total: 6 },
      { points: 210, total: 12 },
    ]);
    expect(tiersOf('deathwatch.json', 'decimus-kill-team')).toEqual([
      { points: 100, total: 5 },
      { points: 200, total: 10 },
    ]);
    expect(tiersOf('agents-of-the-imperium.json', 'aquila-kill-team')).toEqual([
      { points: 100, total: 5 },
      { points: 200, total: 10 },
    ]);
  });

  it('Cadian Recon Squad: clamps optional Weapons Team mins to 0 and gives 10m/80pt', () => {
    const u = findUnit('astra-militarum.json', 'cadian-recon-squad');
    expect(u.modelGroups?.['recon-trooper-w-missile-launcher']?.minQuantity).toBe(0);
    expect(u.modelGroups?.['recon-trooper-w-laspistol']?.minQuantity).toBe(0);
    expect(u.pointTiers?.map((t) => ({ points: t.points, total: tierTotal(t.composition) }))).toEqual([
      { points: 80, total: 10 },
    ]);
  });

  it('every unit in factions-v3 has pointTiers whose counts sum to positive totals within modelGroup bounds', () => {
    const files = fs.readdirSync(dir).filter((f) => f.endsWith('.json')).sort();
    for (const file of files) {
      for (const u of readFaction(file)) {
        const groups = u.modelGroups ?? {};
        for (const tier of u.pointTiers ?? []) {
          const sum = tierTotal(tier.composition);
          expect(sum, `${file} / ${u.id}`).toBeGreaterThan(0);
          for (const [gid, count] of Object.entries(tier.composition)) {
            const g = groups[gid];
            expect(g, `${file} / ${u.id} / ${gid}`).toBeDefined();
            const { min, max } = modelBoundsAt(g, tier.composition);
            expect(count, `${file} / ${u.id} / ${gid}`).toBeGreaterThanOrEqual(min);
            expect(count, `${file} / ${u.id} / ${gid}`).toBeLessThanOrEqual(max);
          }
        }
      }
    }
  });
});

/* ------------------------------------------------------------------ */
/* Hand-written fixtures for 9.42 hierarchy, [1..1] wrappers, upgrades */
/* ------------------------------------------------------------------ */

describe('hierarchical tree bounds, [1..1] wrappers, optional upgrades & compositionFor', () => {
  const buildFromXml = (body: string, datasheetId: string) => {
    const index = indexOf(body);
    const hit = index.byId.get(datasheetId);
    if (hit === undefined) throw new Error('missing datasheet ' + datasheetId);
    const diagnostics = newDiagnostics();
    const layout = collectSquadLayout(index, hit.node as XmlNode, diagnostics);
    const ids = layout.entries.map((e, i) => (attr(e.node, 'id') ?? 'g-' + String(i)) + '-' + String(i));
    const modelGroups: Record<string, ModelGroup> = {};
    const ordered: ModelGroup[] = [];
    for (let i = 0; i < layout.entries.length; i += 1) {
      const b = modelGroupBounds(layout.entries[i], layout.entries.length);
      const mg: ModelGroup = {
        id: ids[i],
        name: attr(layout.entries[i].node, 'name') ?? ids[i],
        category: 'follower',
        stats: layout.entries[i].stats,
        minQuantity: b.min,
        maxQuantity: b.max,
        availableOptions: [],
        equippedWargear: [],
      };
      modelGroups[ids[i]] = mg;
      ordered.push(mg);
    }
    const tree = bindSquadTree(layout.draftTree, ids, modelGroups);
    const bounds = computeSquadBounds(
      layout.entries.map((e, i) => ({
        id: ids[i],
        minQuantity: modelGroups[ids[i]].minQuantity,
        maxQuantity: modelGroups[ids[i]].maxQuantity,
        wrapperId: e.wrapperId,
        wrapperBounds: e.wrapperBounds,
        wrapperPath: e.wrapperPath,
        wrapperBoundsPath: e.wrapperBoundsPath,
      })),
      tree
    );
    const costModifiers = readCostModifiers(index, hit.node as XmlNode, diagnostics, {
      models: layout.entries.map((e, i) => costModelOf(e, ids[i])),
      branchUpgradeMins: layout.branchUpgradeMins,
    });
    const { pointTiers } = buildPointTiers({
      groups: ordered,
      boundInputs: layout.entries.map((e, i) => ({
        id: ids[i],
        minQuantity: modelGroups[ids[i]].minQuantity,
        maxQuantity: modelGroups[ids[i]].maxQuantity,
        wrapperId: e.wrapperId,
        wrapperBounds: e.wrapperBounds,
        wrapperPath: e.wrapperPath,
        wrapperBoundsPath: e.wrapperBoundsPath,
      })),
      tree,
      basePoints: ptsCostOf(hit.node as XmlNode),
      costModifiers,
      groupCosts: {},
      extraTotals: layout.branchCandidateTotals,
    });
    const tiers = pointTiers.map((t): [number, { total: number; composition: Record<string, number> }] => [
      t.points,
      { total: Object.values(t.composition).reduce((sum, n) => sum + n, 0), composition: t.composition },
    ]);
    return { layout, diagnostics, ids, modelGroups, ordered, tree, bounds, costModifiers, tiers };
  };

  it('evaluates Raptors-like, Crusader-like, and 3-level nested bounds bottom-up', () => {
    // Direct computeSquadBounds with wrapperPath + wrapperBoundsPath (ignoring -1)
    expect(
      computeSquadBounds([
        { id: 'champ', minQuantity: 1, maxQuantity: 1, wrapperId: '', wrapperBounds: {}, wrapperPath: [], wrapperBoundsPath: [] },
        { id: 'raptor', minQuantity: 0, maxQuantity: 9, wrapperId: 'g-outer', wrapperBounds: { min: 4, max: 9 }, wrapperPath: ['g-outer'], wrapperBoundsPath: [{ min: 4, max: 9 }] },
        { id: 'melta', minQuantity: 0, maxQuantity: 2, wrapperId: 'g-inner', wrapperBounds: { max: 4 }, wrapperPath: ['g-outer', 'g-inner'], wrapperBoundsPath: [{ min: 4, max: 9 }, { max: 4 }] },
        { id: 'plasma', minQuantity: 0, maxQuantity: 2, wrapperId: 'g-inner', wrapperBounds: { max: 4 }, wrapperPath: ['g-outer', 'g-inner'], wrapperBoundsPath: [{ min: 4, max: 9 }, { max: 4 }] },
      ])
    ).toEqual({ totalMin: 5, totalMax: 10 });

    // 3-level nesting: outer [5..10] -> mid [2..6] -> inner [0..2]
    expect(
      computeSquadBounds([
        { id: 'base', minQuantity: 0, maxQuantity: 10, wrapperId: 'outer', wrapperBounds: { min: 5, max: 10 }, wrapperPath: ['outer'], wrapperBoundsPath: [{ min: 5, max: 10 }] },
        { id: 'mid-m', minQuantity: 0, maxQuantity: 6, wrapperId: 'mid', wrapperBounds: { min: 2, max: 6 }, wrapperPath: ['outer', 'mid'], wrapperBoundsPath: [{ min: 5, max: 10 }, { min: 2, max: 6 }] },
        { id: 'in-a', minQuantity: 0, maxQuantity: 2, wrapperId: 'inner', wrapperBounds: { max: 2 }, wrapperPath: ['outer', 'mid', 'inner'], wrapperBoundsPath: [{ min: 5, max: 10 }, { min: 2, max: 6 }, { max: 2 }] },
        { id: 'in-b', minQuantity: 0, maxQuantity: 2, wrapperId: 'inner', wrapperBounds: { max: 2 }, wrapperPath: ['outer', 'mid', 'inner'], wrapperBoundsPath: [{ min: 5, max: 10 }, { min: 2, max: 6 }, { max: 2 }] },
      ])
    ).toEqual({ totalMin: 5, totalMax: 10 });

    // Crusader-like XML fixture
    const crusaderXml =
      '<selectionEntries><selectionEntry id="ds-crus" name="Crusaders" type="unit">' +
      '<costs><cost name="pts" typeId="pts-id" value="150"/></costs>' +
      '<modifiers><modifier type="set" field="pts-id" value="300"><conditions>' +
      '<condition type="atLeast" field="selections" value="11" scope="ds-crus" childId="wrap-all"/>' +
      '</conditions></modifier></modifiers>' +
      '<selectionEntryGroups><selectionEntryGroup id="wrap-all" name="Crusaders">' +
      '<constraints>' + constraintXml('min', 10) + constraintXml('max', 20) + '</constraints>' +
      '<selectionEntries><selectionEntry id="sb" name="Sword Brother" type="model">' +
      unitProfileXml('Sword Brother') + '<constraints>' + constraintXml('min', 1) + constraintXml('max', 1) + '</constraints>' +
      '</selectionEntry></selectionEntries>' +
      '<selectionEntryGroups>' +
      '<selectionEntryGroup id="init" name="Initiates" defaultSelectionEntryId="init-bolt">' +
      '<constraints>' + constraintXml('min', 5) + constraintXml('max', 11) + '</constraints>' +
      '<selectionEntries>' +
      '<selectionEntry id="init-bolt" name="Initiate w/ Bolt" type="model">' + unitProfileXml('Initiate') + '<constraints>' + constraintXml('max', 11) + '</constraints></selectionEntry>' +
      '<selectionEntry id="init-cs" name="Initiate w/ CS" type="model">' + unitProfileXml('Initiate') + '<constraints>' + constraintXml('max', 11) + '</constraints></selectionEntry>' +
      '</selectionEntries></selectionEntryGroup>' +
      '<selectionEntryGroup id="neo" name="Neophytes" defaultSelectionEntryId="neo-cs">' +
      '<constraints>' + constraintXml('min', 4) + constraintXml('max', 8) + '</constraints>' +
      '<selectionEntries>' +
      '<selectionEntry id="neo-gun" name="Neophyte w/ Gun" type="model">' + unitProfileXml('Neophyte') + '<constraints>' + constraintXml('max', 8) + '</constraints></selectionEntry>' +
      '<selectionEntry id="neo-cs" name="Neophyte w/ CS" type="model">' + unitProfileXml('Neophyte') + '<constraints>' + constraintXml('max', 8) + '</constraints></selectionEntry>' +
      '</selectionEntries></selectionEntryGroup>' +
      '</selectionEntryGroups></selectionEntryGroup></selectionEntryGroups></selectionEntry></selectionEntries>';

    const res = buildFromXml(crusaderXml, 'ds-crus');
    expect(res.bounds).toEqual({ totalMin: 10, totalMax: 20 });
    expect(res.tiers.map(([pts, v]) => ({ pts, total: v.total }))).toEqual([
      { pts: 150, total: 10 },
      { pts: 300, total: 20 },
    ]);
    // 10m = 1 SB + 5 Init + 4 Neo; 20m = 1 SB + 11 Init + 8 Neo
    expect(Object.values(res.tiers[0][1].composition)).toEqual([1, 5, 0, 0, 4]);
    expect(Object.values(res.tiers[1][1].composition)).toEqual([1, 11, 0, 0, 8]);
  });

  it('merges linked & inline [1..1] branches, sets branch-only min to 0, and translates atLeast 1 branch cost modifiers', () => {
    const body =
      '<sharedSelectionEntries>' +
      '<selectionEntry id="shared-sgt" name="Sergeant" type="model">' +
      unitProfileXml('Sergeant') + '<constraints>' + constraintXml('min', 1) + constraintXml('max', 1) + '</constraints>' +
      '</selectionEntry>' +
      '</sharedSelectionEntries>' +
      '<selectionEntries><selectionEntry id="ds-11" name="Branch Squad" type="unit">' +
      '<costs><cost name="pts" typeId="pts-id" value="100"/></costs>' +
      '<modifiers>' +
      '<modifier type="set" field="pts-id" value="200"><conditions>' +
      '<condition type="atLeast" field="selections" value="1" scope="ds-11" childId="br-10"/>' +
      '</conditions></modifier>' +
      '<modifier type="increment" field="pts-id" value="99"><conditions>' +
      '<condition type="atLeast" field="selections" value="2" scope="ds-11" childId="br-10"/>' +
      '</conditions></modifier>' +
      '</modifiers>' +
      '<selectionEntryGroups><selectionEntryGroup id="comp-grp" name="Composition" defaultSelectionEntryId="br-5">' +
      '<constraints>' + constraintXml('min', 1) + constraintXml('max', 1) + '</constraints>' +
      '<selectionEntries>' +
      '<selectionEntry id="br-5" name="5 models" type="upgrade">' +
      '<entryLinks><entryLink id="l-sgt-5" name="Sergeant" targetId="shared-sgt" type="selectionEntry"/></entryLinks>' +
      '<selectionEntries><selectionEntry id="tr-5" name="Trooper" type="model">' +
      unitProfileXml('Trooper') + '<constraints>' + constraintXml('min', 4) + constraintXml('max', 4) + '</constraints>' +
      '</selectionEntry></selectionEntries>' +
      '</selectionEntry>' +
      '<selectionEntry id="br-10" name="10 models" type="upgrade">' +
      '<entryLinks><entryLink id="l-sgt-10" name="Sergeant" targetId="shared-sgt" type="selectionEntry"/></entryLinks>' +
      '<selectionEntries>' +
      '<selectionEntry id="tr-10" name="Trooper" type="model">' +
      unitProfileXml('Trooper') + '<constraints>' + constraintXml('min', 8) + constraintXml('max', 8) + '</constraints>' +
      '</selectionEntry>' +
      '<selectionEntry id="spec-10" name="Specialist" type="model">' +
      unitProfileXml('Trooper') + '<constraints>' + constraintXml('min', 1) + constraintXml('max', 1) + '</constraints>' +
      '</selectionEntry>' +
      '</selectionEntries>' +
      '</selectionEntry>' +
      '</selectionEntries></selectionEntryGroup></selectionEntryGroups>' +
      '</selectionEntry></selectionEntries>';

    const res = buildFromXml(body, 'ds-11');
    // 3 merged groups: Trooper [4..8], Sergeant [1..1], Specialist [0..1] (no duplicate Trooper!)
    expect(res.ordered.map((g) => ({ name: g.name, min: g.minQuantity, max: g.maxQuantity }))).toEqual([
      { name: 'Trooper', min: 4, max: 8 },
      { name: 'Sergeant', min: 1, max: 1 },
      { name: 'Specialist', min: 0, max: 1 },
    ]);
    expect(res.bounds).toEqual({ totalMin: 5, totalMax: 10 });
    expect(res.layout.branchUpgradeMins.get('br-5')).toBe(5);
    expect(res.layout.branchUpgradeMins.get('br-10')).toBe(10);
    // atLeast 1 br-10 means the 10-model branch; atLeast 2 counts upgrade picks, not models.
    expect(res.costModifiers).toEqual([{ kind: 'set', value: 200, when: { op: 'atLeast', value: 10 } }]);
    expect(res.diagnostics.unsupportedCostModifiers).toBe(1);
    expect(res.tiers.map(([pts, v]) => ({ pts, total: v.total }))).toEqual([
      { pts: 100, total: 5 },
      { pts: 200, total: 10 },
    ]);
  });

  it('does not treat [0..1] upgrade groups or [1..1] groups with direct model children as [1..1] wrappers', () => {
    const body =
      '<selectionEntries>' +
      '<selectionEntry id="ds-near" name="Near Miss" type="unit">' +
      '<selectionEntries><selectionEntry id="lead" name="Leader" type="model">' +
      unitProfileXml('Leader') + '<constraints>' + constraintXml('min', 1) + constraintXml('max', 1) + '</constraints>' +
      '</selectionEntry></selectionEntries>' +
      '<selectionEntryGroups>' +
      '<selectionEntryGroup id="opt-01" name="Optional 0-1">' +
      '<constraints>' + constraintXml('max', 1) + '</constraints>' +
      '<selectionEntries><selectionEntry id="u-opt" name="Extra" type="upgrade">' +
      '<selectionEntries><selectionEntry id="m-extra" name="Extra Model" type="model">' +
      unitProfileXml('Extra') + '<constraints>' + constraintXml('min', 1) + constraintXml('max', 1) + '</constraints>' +
      '</selectionEntry></selectionEntries></selectionEntry></selectionEntries>' +
      '</selectionEntryGroup>' +
      '<selectionEntryGroup id="mixed-11" name="Mixed 1-1">' +
      '<constraints>' + constraintXml('min', 1) + constraintXml('max', 1) + '</constraints>' +
      '<selectionEntries>' +
      '<selectionEntry id="m-direct" name="Direct" type="model">' + unitProfileXml('Direct') + '<constraints>' + constraintXml('max', 1) + '</constraints></selectionEntry>' +
      '<selectionEntry id="u-branch" name="Upgrade" type="upgrade"><selectionEntries>' +
      '<selectionEntry id="m-in-u" name="Inside" type="model">' + unitProfileXml('Inside') + '<constraints>' + constraintXml('min', 1) + constraintXml('max', 1) + '</constraints></selectionEntry>' +
      '</selectionEntries></selectionEntry>' +
      '</selectionEntries></selectionEntryGroup>' +
      '</selectionEntryGroups></selectionEntry></selectionEntries>';

    const res = buildFromXml(body, 'ds-near');
    expect(res.layout.branchUpgradeMins.size).toBe(0);
    // Both m-extra and m-in-u are inside type="upgrade" nodes without min, so their min is clamped to 0.
    expect(res.modelGroups[res.ids[1]].minQuantity).toBe(0);
    expect(res.modelGroups[res.ids[3]].minQuantity).toBe(0);
  });

  it('clamps child model min to 0 under optional type="upgrade" (Weapons Team), keeps required upgrade min', () => {
    const body =
      '<selectionEntries><selectionEntry id="ds-recon" name="Recon" type="unit">' +
      '<selectionEntryGroups>' +
      '<selectionEntryGroup id="grp-9" name="9 Troopers">' +
      '<constraints>' + constraintXml('min', 9) + constraintXml('max', 9) + '</constraints>' +
      '<selectionEntries>' +
      '<selectionEntry id="tr" name="Trooper" type="model">' + unitProfileXml('Trooper') + '<constraints>' + constraintXml('min', 3) + constraintXml('max', 9) + '</constraints></selectionEntry>' +
      '<selectionEntry id="wt" name="Weapons Team" type="upgrade">' +
      '<constraints>' + constraintXml('max', 1) + '</constraints>' +
      '<selectionEntries>' +
      '<selectionEntry id="wt-ml" name="Team ML" type="model">' + unitProfileXml('Trooper') + '<constraints>' + constraintXml('min', 1) + constraintXml('max', 1) + '</constraints></selectionEntry>' +
      '<selectionEntry id="wt-lp" name="Team LP" type="model">' + unitProfileXml('Trooper') + '<constraints>' + constraintXml('min', 1) + constraintXml('max', 1) + '</constraints></selectionEntry>' +
      '</selectionEntries></selectionEntry>' +
      '<selectionEntry id="req-upg" name="Required Pair" type="upgrade">' +
      '<constraints>' + constraintXml('min', 1) + constraintXml('max', 1) + '</constraints>' +
      '<selectionEntries>' +
      '<selectionEntry id="req-m" name="Required Model" type="model">' + unitProfileXml('Trooper') + '<constraints>' + constraintXml('min', 1) + constraintXml('max', 1) + '</constraints></selectionEntry>' +
      '</selectionEntries></selectionEntry>' +
      '</selectionEntries></selectionEntryGroup></selectionEntryGroups>' +
      '</selectionEntry></selectionEntries>';

    const res = buildFromXml(body, 'ds-recon');
    expect(res.modelGroups[res.ids[1]].minQuantity).toBe(0);
    expect(res.modelGroups[res.ids[2]].minQuantity).toBe(0);
    expect(res.modelGroups[res.ids[3]].minQuantity).toBe(1);
    expect(res.bounds).toEqual({ totalMin: 9, totalMax: 9 });
  });

  it('selects [1..1] branch fitting target and applies branch-conditioned sibling group bounds (Jakhals-like)', () => {
    const body =
      '<selectionEntries><selectionEntry id="ds-jak" name="Cultists" type="unit">' +
      '<costs><cost name="pts" typeId="pts-id" value="65"/></costs>' +
      '<modifiers><modifier type="set" field="pts-id" value="140"><conditions>' +
      '<condition type="greaterThan" field="selections" value="10" scope="ds-jak" childId="model"/>' +
      '</conditions></modifier></modifiers>' +
      '<selectionEntries><selectionEntry id="lead" name="Pack Leader" type="model">' +
      unitProfileXml('Cultist') + '<constraints>' + constraintXml('min', 1) + constraintXml('max', 1) + '</constraints>' +
      '</selectionEntry></selectionEntries>' +
      '<selectionEntryGroups>' +
      '<selectionEntryGroup id="grp-br" name="Main" defaultSelectionEntryId="br-8">' +
      '<constraints>' + constraintXml('min', 1) + constraintXml('max', 1) + '</constraints>' +
      '<selectionEntries>' +
      '<selectionEntry id="br-8" name="8 models" type="upgrade">' +
      '<selectionEntries><selectionEntry id="m-8" name="Cultist" type="model">' +
      unitProfileXml('Cultist') + '<constraints>' + constraintXml('min', 8) + constraintXml('max', 8) + '</constraints>' +
      '</selectionEntry></selectionEntries></selectionEntry>' +
      '<selectionEntry id="br-17" name="17 models" type="upgrade">' +
      '<selectionEntries><selectionEntry id="m-17" name="Cultist" type="model">' +
      unitProfileXml('Cultist') + '<constraints>' + constraintXml('min', 17) + constraintXml('max', 17) + '</constraints>' +
      '</selectionEntry></selectionEntries></selectionEntry>' +
      '</selectionEntries></selectionEntryGroup>' +
      '<selectionEntryGroup id="grp-dis" name="Heavy" defaultSelectionEntryId="dis-a">' +
      '<constraints>' + constraintXml('min', 1, 'parent', 'dis-min') + constraintXml('max', 1, 'parent', 'dis-max') + '</constraints>' +
      '<modifiers>' +
      '<modifier type="set" field="dis-min" value="2"><conditions><condition type="equalTo" field="selections" value="1" childId="br-17"/></conditions></modifier>' +
      '<modifier type="set" field="dis-max" value="2"><conditions><condition type="equalTo" field="selections" value="1" childId="br-17"/></conditions></modifier>' +
      '</modifiers>' +
      '<selectionEntries>' +
      '<selectionEntry id="dis-a" name="Heavy A" type="model">' + unitProfileXml('Cultist') + '<constraints>' + constraintXml('max', 2) + '</constraints></selectionEntry>' +
      '<selectionEntry id="dis-b" name="Heavy B" type="model">' + unitProfileXml('Cultist') + '<constraints>' + constraintXml('max', 2) + '</constraints></selectionEntry>' +
      '</selectionEntries></selectionEntryGroup>' +
      '</selectionEntryGroups></selectionEntry></selectionEntries>';

    const res = buildFromXml(body, 'ds-jak');
    expect(res.bounds).toEqual({ totalMin: 10, totalMax: 20 });
    expect(res.tiers.map(([pts, v]) => ({ pts, total: v.total }))).toEqual([
      { pts: 65, total: 10 },
      { pts: 140, total: 20 },
    ]);
    expect(res.tiers[0][1].composition[res.ids[0]]).toBe(1);
    expect(res.tiers[0][1].composition[res.ids[3]]).toBe(8);
    expect(res.tiers[0][1].composition[res.ids[1]]).toBe(1);
    expect(res.tiers[1][1].composition[res.ids[0]]).toBe(1);
    expect(res.tiers[1][1].composition[res.ids[3]]).toBe(17);
    expect(res.tiers[1][1].composition[res.ids[1]]).toBe(2);
  });

  it('keeps flat compositionFor backwards-compatible when called without a tree', () => {
    const groups: ModelGroup[] = [
      { id: 'sgt', name: 'Sgt', category: 'leader', stats: { movement: 6, toughness: 4, save: '3+', wounds: 2, leadership: '6+', objectiveControl: 1 }, minQuantity: 1, maxQuantity: 1, availableOptions: [], equippedWargear: [] },
      { id: 'marine', name: 'Marine', category: 'follower', stats: { movement: 6, toughness: 4, save: '3+', wounds: 2, leadership: '6+', objectiveControl: 1 }, minQuantity: 4, maxQuantity: 9, availableOptions: [], equippedWargear: [] },
    ];
    expect(compositionFor(groups, 5)).toEqual({ sgt: 1, marine: 4 });
    expect(compositionFor(groups, 10)).toEqual({ sgt: 1, marine: 9 });
  });
});

/* ------------------------------------------------------------------ */
/* Point cost modifiers                                                */
/* ------------------------------------------------------------------ */

describe('point cost modifiers', () => {
  const test = (type: string, value: number, childId = 'model', scope = 'u', extra = ''): string =>
    '<condition type="' + type + '" value="' + String(value) + '" field="selections" scope="' + scope + '" childId="' + childId + '" ' + extra + '/>';
  const conditions = (...items: string[]): string => '<conditions>' + items.join('') + '</conditions>';
  const groupOf = (type: 'and' | 'or', ...items: string[]): string =>
    '<conditionGroups><conditionGroup type="' + type + '">' + conditions(...items) + '</conditionGroup></conditionGroups>';
  const modifier = (value: number, inner: string, type = 'set'): string =>
    '<modifier type="' + type + '" field="pts-id" value="' + String(value) + '">' + inner + '</modifier>';

  const model = (id: string, name: string, max: number, min = 0): string =>
    '<selectionEntry type="model" id="' + id + '" name="' + name + '"><constraints>' +
    constraintXml('min', min, 'parent', id + '-min') + constraintXml('max', max, 'parent', id + '-max') +
    '</constraints></selectionEntry>';
  const squad = (id: string, min: number, max: number, inner: string): string =>
    '<selectionEntryGroup id="' + id + '" name="' + id + '"><constraints>' +
    constraintXml('min', min, 'parent', id + '-min') + constraintXml('max', max, 'parent', id + '-max') +
    '</constraints><selectionEntries>' + inner + '</selectionEntries></selectionEntryGroup>';

  /** A unit "u" with base cost `base`: `models` directly in it, `groups` around model entries. */
  const unitXml = (base: number, modifiers: string, models: string, groups = '', extra = ''): string =>
    '<selectionEntry type="unit" id="u" name="Lantern Guild">' + unitProfileXml('Lantern Guild') +
    '<costs><cost name="pts" typeId="pts-id" value="' + String(base) + '"/></costs>' + modifiers + extra +
    '<selectionEntries>' + models + '</selectionEntries><selectionEntryGroups>' + groups + '</selectionEntryGroups></selectionEntry>';
  const direct = (...mods: string[]): string => '<modifiers>' + mods.join('') + '</modifiers>';

  /** 1 leader and 4 to 11 followers: a unit of 5 to 12. */
  const troupeShape = (modifiers: string, extra = ''): string =>
    unitXml(10, modifiers, model('lead', 'Lamplighter', 1, 1), squad('rest', 4, 11, model('wick', 'Wickbearer', 11)), extra);

  /** What the parser does with one datasheet, down to its tiers. */
  const parseUnit = (xml: string, catalogueRoot = '') => {
    const index = indexOf(xml + catalogueRoot);
    if (catalogueRoot !== '') {
      const root = (xmlParser.parse('<catalogue>' + catalogueRoot + '</catalogue>') as { catalogue: XmlNode }).catalogue;
      index.catalogues.set('test.cat', { file: 'test.cat', name: 'Test', root });
    }
    const datasheet = index.byId.get('u')?.node as XmlNode;
    const diagnostics = newDiagnostics();
    const layout = collectSquadLayout(index, datasheet, diagnostics);
    const groups: ModelGroup[] = layout.entries.map((entry) => {
      const bounds = modelGroupBounds(entry, layout.entries.length);
      return {
        id: attr(entry.node, 'id') as string,
        name: attr(entry.node, 'name') as string,
        category: 'follower',
        stats: entry.stats,
        minQuantity: bounds.min,
        maxQuantity: bounds.max,
        availableOptions: [],
        equippedWargear: [],
      };
    });
    const modifiers = readCostModifiers(index, datasheet, diagnostics, {
      models: layout.entries.map((entry, i) => costModelOf(entry, groups[i].id)),
    });
    const tree = bindSquadTree(layout.draftTree, groups.map((g) => g.id), Object.fromEntries(groups.map((g) => [g.id, g])));
    const built = buildPointTiers({
      groups,
      boundInputs: layout.entries.map((entry, i) => ({
        id: groups[i].id,
        minQuantity: groups[i].minQuantity,
        maxQuantity: groups[i].maxQuantity,
        wrapperId: entry.wrapperId,
        wrapperBounds: entry.wrapperBounds,
        wrapperPath: entry.wrapperPath,
        wrapperBoundsPath: entry.wrapperBoundsPath,
      })),
      tree,
      basePoints: ptsCostOf(datasheet),
      costModifiers: modifiers,
      groupCosts: {},
      extraTotals: layout.branchCandidateTotals,
    });
    const sizes = built.pointTiers.map((t) => [Object.values(t.composition).reduce((a, b) => a + b, 0), t.points]);
    return { modifiers, diagnostics, sizes, ...built };
  };

  const pricesAt = (parsed: ReturnType<typeof parseUnit>, totals: number[]): number[] =>
    totals.map((total) => costAtTotal(10, parsed.modifiers, total));

  it('reads equalTo, a two-sided range and an OR', () => {
    const equal = parseUnit(troupeShape(direct(modifier(20, conditions(test('equalTo', 6))))));
    expect(pricesAt(equal, [5, 6, 7])).toEqual([10, 20, 10]);

    const range = parseUnit(troupeShape(direct(modifier(30, groupOf('and', test('greaterThan', 6), test('lessThan', 12))))));
    expect(pricesAt(range, [6, 7, 11, 12])).toEqual([10, 30, 30, 10]);
    expect(range.sizes).toEqual([[5, 10], [6, 10], [12, 10], [11, 30]]);

    const either = parseUnit(troupeShape(direct(modifier(40, groupOf('or', test('atMost', 5), test('atLeast', 11))))));
    expect(pricesAt(either, [5, 6, 10, 11])).toEqual([40, 10, 10, 40]);
    expect(either.diagnostics.unsupportedCostModifiers).toBe(0);
  });

  it('ANDs the conditions of enclosing modifierGroups with the modifier\'s own', () => {
    const nested =
      '<modifierGroups><modifierGroup type="and">' + conditions(test('atLeast', 7)) +
      '<modifierGroups><modifierGroup>' + direct(modifier(50, conditions(test('lessThan', 9)))) +
      '</modifierGroup></modifierGroups></modifierGroup></modifierGroups>';
    const parsed = parseUnit(troupeShape(nested));
    expect(pricesAt(parsed, [6, 7, 8, 9])).toEqual([10, 50, 50, 10]);
  });

  it('gives a Troupe-shaped unit one tier for each price, at its largest size', () => {
    const parsed = parseUnit(
      troupeShape(
        '<modifierGroups><modifierGroup>' +
          direct(
            modifier(40, conditions(test('equalTo', 12))),
            modifier(30, groupOf('and', test('greaterThan', 6), test('lessThan', 12))),
            modifier(20, conditions(test('equalTo', 6)))
          ) +
          '</modifierGroup></modifierGroups>'
      )
    );
    expect(parsed.sizes).toEqual([[5, 10], [6, 20], [11, 30], [12, 40]]);
    expect(parsed.pointTiers[0].composition).toEqual({ lead: 1, wick: 4 });
  });

  it('applies modifiers in source order, so a later set wins', () => {
    const parsed = parseUnit(
      troupeShape(
        direct(
          modifier(20, conditions(test('atLeast', 6))),
          modifier(30, conditions(test('greaterThan', 6))),
          modifier(5, conditions(test('atLeast', 8)), 'increment'),
          modifier(1, conditions(test('atLeast', 9)), 'decrement')
        )
      )
    );
    expect(pricesAt(parsed, [5, 6, 7, 8, 9])).toEqual([10, 20, 30, 35, 34]);
  });

  it('lets a later set win even when its threshold is the lower one', () => {
    const parsed = parseUnit(
      troupeShape(direct(modifier(30, conditions(test('atLeast', 8))), modifier(20, conditions(test('atLeast', 6)))))
    );
    expect(pricesAt(parsed, [5, 6, 8, 12])).toEqual([10, 20, 20, 20]);
  });

  it('overwrites an increment with a later set', () => {
    const parsed = parseUnit(
      troupeShape(
        direct(modifier(5, conditions(test('atLeast', 6)), 'increment'), modifier(20, conditions(test('atLeast', 7))))
      )
    );
    expect(pricesAt(parsed, [5, 6, 7, 12])).toEqual([10, 15, 20, 20]);
  });

  it('gives a price that comes back after another one a tier for each run of sizes', () => {
    const parsed = parseUnit(troupeShape(direct(modifier(20, conditions(test('equalTo', 6))))));
    // Sizes 5 and 7 to 12 cost the same: one tier for both would charge 5 models the 6-model
    // price and make 6 the smallest unit.
    expect(parsed.sizes).toEqual([[5, 10], [12, 10], [6, 20]]);
  });

  it('drops and counts army state, repeats and a missing condition', () => {
    const parsed = parseUnit(
      troupeShape(
        direct(
          modifier(20, conditions(test('notInstanceOf', 1, 'cafe-1', 'primary-catalogue'))),
          modifier(20, conditions(test('atLeast', 1, 'cafe-2', 'roster'))),
          modifier(20, conditions(test('atLeast', 1, 'model', 'force'))),
          modifier(20, groupOf('or', test('atLeast', 6), test('instanceOf', 1, 'cafe-3', 'force'))),
          modifier(20, conditions(test('atLeast', 6)) + '<repeats><repeat value="1"/></repeats>'),
          modifier(20, '')
        )
      )
    );
    expect(parsed.modifiers).toEqual([]);
    expect(parsed.diagnostics.unsupportedCostModifiers).toBe(6);
    expect(parsed.sizes).toEqual([[5, 10], [12, 10]]);
  });

  it('does not read a count of wargear picks as a unit size', () => {
    const lamp = '<selectionEntry type="upgrade" id="cafe-4" name="Spare Lamp"/>';
    const parsed = parseUnit(
      troupeShape(direct(modifier(5, conditions(test('atLeast', 6, 'cafe-4')), 'increment')), '<entryLinks/>' + lamp)
    );
    expect(parsed.modifiers).toEqual([]);
    expect(parsed.diagnostics.unsupportedCostModifiers).toBe(1);
  });

  it('counts a category nothing in the datasheet carries as zero', () => {
    const category = '<categoryEntries><categoryEntry id="cafe-5" name="Visiting Keeper"/></categoryEntries>';
    const either =
      '<conditionGroups><conditionGroup type="or"><conditionGroups>' +
      '<conditionGroup type="and">' + conditions(test('greaterThan', 6), test('lessThan', 1, 'cafe-5')) + '</conditionGroup>' +
      '<conditionGroup type="and">' + conditions(test('greaterThan', 8), test('atLeast', 1, 'cafe-5')) + '</conditionGroup>' +
      '</conditionGroups></conditionGroup></conditionGroups>';
    const parsed = parseUnit(troupeShape(direct(modifier(20, either))), category);
    expect(parsed.sizes).toEqual([[5, 10], [6, 10], [12, 20]]);
    expect(parsed.diagnostics.unsupportedCostModifiers).toBe(0);
  });

  it('takes a condition scoped to the unit\'s root link as the unit', () => {
    const link = '<entryLinks><entryLink id="cafe-6" targetId="u"/></entryLinks>';
    const parsed = parseUnit(troupeShape(direct(modifier(20, conditions(test('atLeast', 7, 'model', 'cafe-6'))))), link);
    expect(parsed.sizes).toEqual([[5, 10], [6, 10], [12, 20]]);
  });

  it('counts a group that holds every model as the whole unit', () => {
    const everyone = squad('cafe-7', 5, 10, model('lead', 'Lamplighter', 1, 1) + model('wick', 'Wickbearer', 9, 4));
    const parsed = parseUnit(unitXml(10, direct(modifier(20, conditions(test('atLeast', 6, 'cafe-7')))), '', everyone));
    expect(parsed.sizes).toEqual([[5, 10], [10, 20]]);
  });

  it('reads a lone lower bound on some of the models as the unit size', () => {
    const riders = squad('cafe-8', 3, 6, model('rider', 'Rider', 6, 3));
    const parsed = parseUnit(
      unitXml(10, direct(modifier(20, conditions(test('atLeast', 4, 'cafe-8')))), model('cart', 'Cart', 1), riders)
    );
    expect(parsed.sizes).toEqual([[3, 10], [7, 20]]);
    expect(parsed.unsupported).toBe(0);
  });

  it('prices each composition when the cost depends on which models are in the unit', () => {
    const keepers = squad('cafe-9', 3, 6, model('cafe-10', 'Keeper', 6, 3));
    const hounds = squad('cafe-11', 0, 6, model('cafe-12', 'Hound', 6));
    const parsed = parseUnit(
      unitXml(
        10,
        direct(
          modifier(20, groupOf('and', test('atLeast', 4, 'cafe-10'), test('equalTo', 0, 'cafe-12'))),
          modifier(30, groupOf('and', test('atLeast', 4, 'cafe-10'), test('atLeast', 1, 'cafe-12'))),
          modifier(15, groupOf('and', test('equalTo', 3, 'cafe-10'), test('atLeast', 1, 'cafe-12'))),
          modifier(30, conditions(test('atLeast', 4, 'cafe-12')))
        ),
        '',
        keepers + hounds
      )
    );
    expect(parsed.pointTiers).toHaveLength(4 * 7);
    const price = (k: number, h: number): number | undefined =>
      parsed.pointTiers.find((t) => t.composition['cafe-10'] === k && t.composition['cafe-12'] === h)?.points;
    expect([price(3, 0), price(3, 3), price(3, 4), price(4, 0), price(6, 0), price(4, 1), price(6, 6)]).toEqual([
      10, 15, 30, 20, 20, 30, 30,
    ]);
  });

  it('leaves out, and counts, what would need too many compositions', () => {
    const many = squad('cafe-13', 0, 10, model('a1', 'Ash', 10) + model('a2', 'Birch', 10) + model('a3', 'Cedar', 10));
    const parsed = parseUnit(
      unitXml(
        10,
        direct(
          modifier(20, conditions(test('atLeast', 4, 'cafe-13'))),
          modifier(30, groupOf('and', test('atLeast', 1, 'cafe-13'), test('lessThan', 4, 'cafe-13')))
        ),
        model('lead', 'Lamplighter', 1, 1),
        many
      )
    );
    expect(parsed.unsupported).toBe(1);
    expect(parsed.sizes).toEqual([[1, 10], [3, 10], [11, 20]]);
  });
});

/* ------------------------------------------------------------------ */
/* Several statlines on one datasheet                                  */
/* ------------------------------------------------------------------ */

describe('several Unit profiles on a datasheet', () => {
  /** Made-up statlines, told apart by their wounds. */
  const sheetProfiles = (names: string[]): string =>
    '<profiles>' +
    names
      .map((name, i) => unitProfileXml(name, { W: String(i + 1) }).replace(/<\/?profiles>/g, ''))
      .join('') +
    '</profiles>';

  const woundsByModel = (profileNames: string[], models: string[], ownFor?: string): Record<string, unknown> => {
    const body =
      '<selectionEntry id="ds" name="Fen Wardens" type="unit">' +
      sheetProfiles(profileNames) +
      '<selectionEntries>' +
      models
        .map(
          (model, i) =>
            '<selectionEntry id="m' + String(i) + '" name="' + model + '" type="model">' +
            (model === ownFor ? unitProfileXml('Own line', { W: '9' }) : '') +
            '<constraints>' + constraintXml('max', 1) + '</constraints></selectionEntry>'
        )
        .join('') +
      '</selectionEntries></selectionEntry>';
    return Object.fromEntries(
      collectFrom(body, 'ds').entries.map((e) => [attr(e.node, 'name') ?? '', e.stats.wounds])
    );
  };

  it('gives a model the statline with its whole name, else the first', () => {
    expect(woundsByModel(['Fen Wardens', 'Marsh Hounds'], ['Marsh Hounds', 'Warden'])).toEqual({
      'Marsh Hounds': 2,
      Warden: 1,
    });
  });

  it('matches a singular model to a plural statline and the reverse', () => {
    expect(woundsByModel(['Fen Wardens', 'Marsh Wolves', 'Bog Hag'], ['Marsh Wolf', 'Bog Hags'])).toEqual({
      'Marsh Wolf': 2,
      'Bog Hags': 3,
    });
  });

  it('matches a name in a comma list', () => {
    expect(woundsByModel(['Ana Vell, Bo Ness', 'Cai Orr, Dee Pym'], ['Bo Ness', 'Dee Pym', 'Cai Orr'])).toEqual({
      'Bo Ness': 1,
      'Dee Pym': 2,
      'Cai Orr': 2,
    });
  });

  it('keeps the first statline for a name no statline matches, or only part of which matches', () => {
    expect(woundsByModel(['Vell', 'Marsh Hounds'], ['Captain Vell', 'Hounds'])).toEqual({
      'Captain Vell': 1,
      Hounds: 1,
    });
  });

  it('marks the models that take another line than the first', () => {
    const body =
      '<selectionEntry id="ds" name="Fen Wardens" type="unit">' +
      sheetProfiles(['Fen Wardens', 'Marsh Hounds']) +
      '<selectionEntries>' +
      ['Marsh Hounds', 'Fen Wardens']
        .map((model, i) => '<selectionEntry id="m' + String(i) + '" name="' + model + '" type="model"/>')
        .join('') +
      '</selectionEntries></selectionEntry>';
    expect(collectFrom(body, 'ds').entries.map((e) => e.otherStatline === true)).toEqual([true, false]);
  });

  it('leaves a single statline to every model', () => {
    expect(woundsByModel(['Fen Wardens'], ['Marsh Hounds', 'Warden'])).toEqual({ 'Marsh Hounds': 1, Warden: 1 });
  });

  it('keeps a statline a model declares itself', () => {
    expect(woundsByModel(['Fen Wardens', 'Marsh Hounds'], ['Marsh Hounds'], 'Marsh Hounds')).toEqual({
      'Marsh Hounds': 9,
    });
  });
});

describe('point tiers and the limits that change with the unit (task 21.00)', () => {
  const bare = (id: string, minQuantity: number, maxQuantity: number, limitModifiers?: LimitModifier[]): ModelGroup => ({
    id,
    name: id,
    category: 'follower',
    stats: { movement: 6, toughness: 4, save: '3+', wounds: 1, leadership: '6+', objectiveControl: 1 },
    minQuantity,
    maxQuantity,
    availableOptions: [],
    equippedWargear: [],
    ...(limitModifiers ? { limitModifiers } : {}),
  });
  const models = (...ids: string[]) => ({ kind: 'models' as const, modelGroupIds: ids });

  interface Wrapped {
    bounds: Bounds;
    ids: string[];
  }
  /** Made-up unit: `wrappers` hold some of the groups, the rest sit directly in the unit. */
  const shapeOf = (groups: ModelGroup[], wrappers: Wrapped[]) => {
    const inputs = groups.map((g) => {
      const at = wrappers.findIndex((w) => w.ids.includes(g.id));
      return {
        id: g.id,
        minQuantity: g.minQuantity,
        maxQuantity: g.maxQuantity,
        wrapperId: at === -1 ? '' : 'w' + String(at),
        wrapperBounds: at === -1 ? {} : wrappers[at].bounds,
        wrapperPath: at === -1 ? [] : ['w' + String(at)],
        wrapperBoundsPath: at === -1 ? [] : [wrappers[at].bounds],
      };
    });
    const leaf = (g: ModelGroup): SquadNode => ({
      kind: 'model',
      groupId: g.id,
      min: g.minQuantity,
      max: g.maxQuantity,
      sourceIds: [g.id],
    });
    const tree: SquadTree = {
      children: [
        ...groups.filter((g) => !wrappers.some((w) => w.ids.includes(g.id))).map(leaf),
        ...wrappers.map(
          (w, i): SquadNode => ({
            kind: 'group',
            id: 'w' + String(i),
            bounds: w.bounds,
            sourceIds: [],
            branchModifiers: [],
            children: groups.filter((g) => w.ids.includes(g.id)).map(leaf),
          })
        ),
      ],
    };
    return { inputs, tree };
  };
  const tiersOf = (
    groups: ModelGroup[],
    basePoints: number,
    costModifiers: CostModifier[] = [],
    wrappers: Wrapped[] = [],
    groupCosts: Record<string, number> = {}
  ) => {
    const { inputs, tree } = shapeOf(groups, wrappers);
    return buildPointTiers({ groups, boundInputs: inputs, tree, basePoints, costModifiers, groupCosts, extraTotals: [] });
  };
  const size = (composition: Record<string, number>): number => Object.values(composition).reduce((a, b) => a + b, 0);

  describe('what a bound on the search leaves out is returned', () => {
    // A leader, three kinds of 0-9 in a wrapper, and an extra model with a price of its own.
    const groups = [bare('boss', 1, 1), bare('axe', 0, 9), bare('bow', 0, 9), bare('net', 0, 9), bare('hound', 0, 1)];
    const wrapped = (max: number): Wrapped[] => [{ bounds: { min: 4, max }, ids: ['axe', 'bow', 'net'] }];
    const extra = { hound: 7 };

    it('names the extra model whose price was dropped past the most mixes', () => {
      const built = tiersOf(groups, 100, [stepAt(8, 200)], wrapped(9), extra);
      expect(built.leftOut).toEqual(['the price of an extra model (hound): more than 100 legal mixes']);
    });

    it('says when a step of some models is then read by size', () => {
      const built = tiersOf(groups, 100, [stepAt(3, 200, ['axe'])], wrapped(9), extra);
      expect(built.leftOut).toEqual([
        'the price of an extra model (hound): more than 100 legal mixes',
        "1 price step(s) read by the unit's size, not by their models: more than 100 legal mixes",
      ]);
    });

    it('counts the dropped steps that count models', () => {
      const step: CostModifier = { kind: 'set', value: 150, when: { op: 'equalTo', value: 2, groupIds: ['axe'] } };
      const built = tiersOf(groups, 100, [step], wrapped(9));
      expect(built.leftOut).toEqual(['1 price step(s) that count models: more than 100 legal mixes']);
      expect(built.unsupported).toBe(1);
    });

    it('lists nothing for a unit within the bounds', () => {
      expect(tiersOf(groups, 100, [stepAt(3, 200, ['axe'])], wrapped(4), extra).leftOut).toEqual([]);
    });

    it('lists nothing past the most mixes when no price needs them', () => {
      expect(tiersOf(groups, 100, [stepAt(8, 200)], wrapped(9)).leftOut).toEqual([]);
    });

    const budgeted = (unit: ModelGroup[], searchBudget: number, groupCosts: Record<string, number>) => {
      const { inputs, tree } = shapeOf(unit, []);
      const input = { groups: unit, boundInputs: inputs, tree, basePoints: 100, costModifiers: [], groupCosts };
      return buildPointTiers({ ...input, extraTotals: [], searchBudget });
    };

    it('says when the search budget ran out on the mixes', () => {
      const unit = [bare('boss', 1, 1), bare('hound', 0, 1)];
      expect(budgeted(unit, 2, extra).leftOut).toEqual(['the price of an extra model (hound): search budget hit']);
      expect(budgeted(unit, 100, extra).leftOut).toEqual([]);
    });

    it("names the sizes whose composition wasn't found within the budget", () => {
      const unit = [bare('boss', 1, 1), bare('axe', 0, 1, [{ field: 'max', op: 'set', value: 3 }])];
      expect(budgeted(unit, 1, {}).leftOut).toEqual([expect.stringMatching(/^the composition of size\(s\) [\d, ]+: search budget hit$/)]);
      expect(budgeted(unit, 100, {}).leftOut).toEqual([]);
    });
  });

  const sizes = (built: ReturnType<typeof tiersOf>) => built.pointTiers.map((t) => [size(t.composition), t.points]);
  const stepAt = (value: number, points: number, groupIds?: string[]): CostModifier => ({
    kind: 'set',
    value: points,
    when: { op: 'atLeast', value, ...(groupIds ? { groupIds } : {}) },
  });

  it('counts a maximum raised at a count in the largest size', () => {
    const beast = bare('beast', 1, 1, [
      { field: 'max', op: 'add', value: 1, when: { count: models('gaunt'), op: 'atLeast', value: 20 } },
    ]);
    const built = tiersOf([beast, bare('gaunt', 10, 20)], 40, [stepAt(12, 80)]);
    expect(sizes(built)).toEqual([[11, 40], [22, 80]]);
    expect(built.pointTiers[1].composition).toEqual({ beast: 2, gaunt: 20 });
  });

  it('keeps one size where each loadout model lowers the minimum and maximum of the rest', () => {
    const fewer = (field: 'min' | 'max', id: string): LimitModifier => ({
      field,
      op: 'add',
      value: -1,
      perCount: models(id),
    });
    const rest = bare('rest', 4, 4, [fewer('min', 'bell'), fewer('min', 'torch'), fewer('max', 'bell'), fewer('max', 'torch')]);
    const built = tiersOf([bare('lead', 1, 1), bare('bell', 0, 1), bare('torch', 0, 1), rest], 30);
    expect(sizes(built)).toEqual([[5, 30]]);
    expect(built.pointTiers[0].composition).toEqual({ lead: 1, bell: 0, torch: 0, rest: 4 });
  });

  it('takes another mix of the same size where the tree\'s own is over a limit', () => {
    const wide = bare('wide', 0, 8, [
      { field: 'max', op: 'set', value: 1, when: { count: { kind: 'models' }, op: 'lessThan', value: 10 } },
    ]);
    const built = tiersOf([wide, bare('narrow', 0, 4)], 30, [], [{ bounds: { min: 5, max: 5 }, ids: ['wide', 'narrow'] }]);
    expect(built.pointTiers.map((t) => t.composition)).toEqual([{ wide: 1, narrow: 4 }]);
  });

  it('emits the smallest size too where one price covers a run of sizes', () => {
    const built = tiersOf([bare('lead', 1, 1), bare('rest', 2, 9)], 30);
    expect(sizes(built)).toEqual([[3, 30], [10, 30]]);
    // Not a second tier for a unit that only goes into play.
    expect(sizes(tiersOf([bare('lead', 1, 1), bare('rest', 2, 9)], 0))).toEqual([[10, 0]]);
  });

  it('emits one tier for a unit of one size', () => {
    expect(sizes(tiersOf([bare('lead', 1, 1), bare('rest', 4, 4)], 30))).toEqual([[5, 30]]);
  });

  const riders = () => [bare('sarge', 1, 1), bare('rider', 2, 5), bare('trike', 0, 1)];
  const ridersWrapper: Wrapped[] = [{ bounds: { min: 3, max: 6 }, ids: ['sarge', 'rider'] }];

  it('adds an extra model\'s own cost to a step that counts the other models', () => {
    const built = tiersOf(riders(), 40, [stepAt(4, 80, ['sarge', 'rider'])], ridersWrapper, { trike: 25 });
    expect(built.pointTiers).toHaveLength(8);
    built.pointTiers.forEach((t) => {
      const others = t.composition.sarge + t.composition.rider;
      expect(t.points).toBe((others >= 4 ? 80 : 40) + 25 * t.composition.trike);
    });
    // The first of the smallest tiers is what a new unit starts as.
    expect(built.pointTiers[0].composition).toEqual({ sarge: 1, rider: 2, trike: 0 });
    expect(built.unsupported).toBe(0);
  });

  it('keeps tiers by size where the price is the same for every mix of a size', () => {
    const groups = [bare('sarge', 1, 1), bare('rider', 2, 9), bare('flag', 1, 1)];
    const built = tiersOf(groups, 40, [stepAt(5, 80, ['sarge', 'rider'])], [], { flag: 5 });
    // The step is at 6 models in all, the flag bearer among them.
    expect(sizes(built)).toEqual([[4, 45], [5, 45], [11, 85]]);
  });

  /** Two kinds of up to `most` models in one wrapper: (most + 1)(most + 2) / 2 legal mixes of (most + 1)^2. */
  const mixes = (most: number) =>
    tiersOf(
      [bare('lead', 1, 1), bare('ash', 0, most), bare('elm', 0, most)],
      40,
      [{ kind: 'set', value: 60, when: { op: 'equalTo', value: 0, groupIds: ['ash'] } }],
      [{ bounds: { max: most }, ids: ['ash', 'elm'] }]
    );

  it('prices each mix while the legal ones number 100 or fewer, however many the ranges allow', () => {
    const built = mixes(12);
    expect(built.pointTiers).toHaveLength(91);
    expect(built.unsupported).toBe(0);
  });

  it('leaves the mixes out past 100 legal ones', () => {
    const built = mixes(13);
    expect(sizes(built)).toEqual([[1, 40], [14, 40]]);
    expect(built.unsupported).toBe(1);
  });

  it('keeps the step read as a size, with no extra cost, past 100 legal mixes', () => {
    const groups = [bare('sarge', 1, 1), bare('ash', 0, 13), bare('elm', 0, 13), bare('trike', 0, 1)];
    const wrappers = [{ bounds: { max: 13 }, ids: ['ash', 'elm'] }];
    const built = tiersOf(groups, 40, [stepAt(4, 80, ['sarge', 'ash', 'elm'])], wrappers, { trike: 25 });
    expect(new Set(built.pointTiers.map((t) => t.points))).toEqual(new Set([40, 80]));
  });

  describe('a shared max the raised size no longer keeps', () => {
    const jackal = (id: string, min: number, max: number, equippedWargear: string[]): ModelGroup => ({
      ...bare(id, min, max),
      typeId: 'jackal',
      typeName: 'Jackal',
      equippedWargear,
    });
    const jackalIds = ['plain', 'launcher', 'blade', 'both'];
    const others = jackalIds.slice(1);
    /** Made-up: four loadouts share 8 places; a second rider joins at 8 of them. */
    const unitGroups = (secondRider: boolean): ModelGroup[] => [
      jackal('plain', 1, 8, ['knife', 'pistol']),
      jackal('launcher', 0, 2, ['knife', 'launcher']),
      jackal('blade', 0, 4, ['pistol', 'blade']),
      jackal('both', 0, 2, ['launcher', 'blade']),
      {
        ...bare(
          'rider',
          1,
          1,
          secondRider
            ? [{ field: 'max', op: 'add', value: 1, when: { count: models(...jackalIds), op: 'atLeast', value: 8 } }]
            : undefined
        ),
        typeId: 'rider',
        typeName: 'Rider',
      },
    ];
    const wrappers: Wrapped[] = [{ bounds: { min: 4, max: 8 }, ids: jackalIds }];
    const sharedOf = (groups: ModelGroup[]) => {
      const { inputs, tree } = shapeOf(groups, wrappers);
      const built = tiersOf(groups, 80, [], wrappers);
      return sharedMaxLimits(groups, inputs, tree, Math.max(...built.pointTiers.map((t) => size(t.composition))));
    };
    const limit: LimitModifier = { field: 'max', op: 'add', value: -1, perCount: models(...others) };

    it('puts the wrapper max on the member that can hold that many, less the others', () => {
      expect(sharedOf(unitGroups(true))).toEqual({ limits: [{ groupId: 'plain', modifier: limit }], uncarried: [] });
    });

    it('adds nothing where no modifier raises the size', () => {
      expect(sharedOf(unitGroups(false))).toEqual({ limits: [], uncarried: [] });
    });

    it('does not repeat a limit BSData wrote itself', () => {
      const groups = unitGroups(true);
      groups[0].limitModifiers = [limit];
      expect(sharedOf(groups)).toEqual({ limits: [], uncarried: [] });
    });

    it('reports a wrapper with no member that may hold its whole max', () => {
      const groups = unitGroups(true);
      groups[0].maxQuantity = 6;
      expect(sharedOf(groups)).toEqual({ limits: [], uncarried: [{ wrapperId: 'w0', max: 8 }] });
    });

    /** Every composition that type-level clicks reach from a fresh unit. */
    const reached = (groups: ModelGroup[]): Record<string, number>[] => {
      const sheet: Unit = {
        id: 'riders',
        name: 'Riders',
        faction: 'Test',
        role: 'TROOPS',
        basePoints: 80,
        stats: groups[0].stats,
        options: [],
        weapons: [],
        abilities: [],
        modelGroups: Object.fromEntries(groups.map((g) => [g.id, g])),
        pointTiers: tiersOf(groups, 80, [], wrappers).pointTiers,
      };
      const seen = new Map<string, Unit>();
      const queue = [createArmyUnit(sheet)];
      const visit = (unit: Unit) => {
        const key = JSON.stringify(groups.map((g) => unit.composition?.[g.id] ?? 0));
        if (seen.has(key)) return;
        seen.set(key, unit);
        queue.push(unit);
      };
      visit(queue.shift()!);
      while (queue.length > 0) {
        const unit = queue.shift()!;
        for (const typeId of ['jackal', 'rider']) {
          visit(applyTypeCountChange(unit, typeId, 1));
          visit(applyTypeCountChange(unit, typeId, -1));
          for (const item of getUnitTypeView(unit, typeId)[0]?.items ?? []) {
            visit(applyTypeItemChange(unit, typeId, item.key, 'add'));
            visit(applyTypeItemChange(unit, typeId, item.key, 'remove'));
          }
        }
      }
      return Array.from(seen.values(), (unit) => unit.composition!);
    };
    const jackalsIn = (composition: Record<string, number>): number =>
      jackalIds.reduce((sum, id) => sum + (composition[id] ?? 0), 0);
    const keyOf = (composition: Record<string, number>): string =>
      jackalIds.map((id) => composition[id] ?? 0).join();

    it('stops every click at the shared max and still reaches every legal mix', () => {
      const loose = unitGroups(true);
      expect(reached(loose).some((c) => jackalsIn(c) > 8)).toBe(true);

      const groups = unitGroups(true);
      sharedOf(groups).limits.forEach(({ groupId, modifier }) => {
        const group = groups.find((g) => g.id === groupId)!;
        group.limitModifiers = [...(group.limitModifiers ?? []), modifier];
      });
      const states = reached(groups);
      expect(states.filter((c) => jackalsIn(c) > 8)).toEqual([]);

      const legal: string[] = [];
      for (let launcher = 0; launcher <= 2; launcher += 1) {
        for (let blade = 0; blade <= 4; blade += 1) {
          for (let both = 0; both <= 2; both += 1) {
            const plain = 8 - launcher - blade - both;
            if (plain >= 1) legal.push(keyOf({ plain, launcher, blade, both }));
          }
        }
      }
      const largest = states.filter((c) => size(c) === 10).map(keyOf);
      expect(Array.from(new Set(largest)).sort()).toEqual(legal.sort());
    }, 30_000);
  });
});

describe('a wrapper\'s minimum (task 21.00)', () => {
  const entry = (wrapperPath: string[]): RawModelEntry =>
    ({
      bounds: {},
      wrapperId: wrapperPath[wrapperPath.length - 1] ?? '',
      wrapperPath,
      wrapperBounds: { min: 5, max: 10 },
      wrapperBoundsPath: [{ min: 5, max: 10 }],
    }) as unknown as RawModelEntry;

  it('passes to the only entry in the wrapper', () => {
    const entries = [entry([]), entry(['w'])];
    expect(isLoneInWrapper(entries[1], entries)).toBe(true);
    expect(modelGroupBounds(entries[1], 2, true)).toEqual({ min: 5, max: 10 });
  });

  it('passes to neither of two entries, nested ones counted', () => {
    const two = [entry(['w']), entry(['w'])];
    expect(isLoneInWrapper(two[0], two)).toBe(false);
    const nested = [entry(['w']), entry(['w', 'inner'])];
    expect(isLoneInWrapper(nested[0], nested)).toBe(false);
    expect(modelGroupBounds(two[0], 2)).toEqual({ min: 0, max: 10 });
    expect(isLoneInWrapper(entry([]), [entry([])])).toBe(false);
  });
});

describe('mainStatlineIndex', () => {
  it('skips the models named apart', () => {
    expect(mainStatlineIndex([{ otherStatline: true }, {}, {}])).toBe(1);
  });

  it('takes the first when every model is named apart, or there is none', () => {
    expect(mainStatlineIndex([{ otherStatline: true }, { otherStatline: true }])).toBe(0);
    expect(mainStatlineIndex([])).toBe(0);
  });
});

describe('entryLink[type="selectionEntryGroup"] and branch group caps (task 21.21)', () => {
  it('follows selectionEntryGroup entryLinks containing models, merges link bounds, guards cycles, and attaches branch group caps', () => {
    const body =
      '<sharedSelectionEntryGroups>' +
      '<selectionEntryGroup id="g-special" name="Special Troopers">' +
      '<selectionEntries>' +
      '<selectionEntry type="model" id="m-flamer" name="Trooper A">' +
      unitProfileXml('Trooper') +
      '<constraints><constraint type="max" value="1" field="selections" scope="parent" shared="true" id="fa"/></constraints>' +
      '</selectionEntry>' +
      '<selectionEntry type="model" id="m-plasma" name="Trooper B">' +
      unitProfileXml('Trooper') +
      '<constraints><constraint type="max" value="1" field="selections" scope="parent" shared="true" id="fb"/></constraints>' +
      '</selectionEntry>' +
      '<selectionEntry type="model" id="m-melta" name="Trooper C">' +
      unitProfileXml('Trooper') +
      '<constraints><constraint type="max" value="1" field="selections" scope="parent" shared="true" id="fc"/></constraints>' +
      '</selectionEntry>' +
      '</selectionEntries>' +
      '<entryLinks>' +
      '<entryLink id="cycle-link" name="Cycle" type="selectionEntryGroup" targetId="g-special"/>' +
      '</entryLinks>' +
      '</selectionEntryGroup>' +
      '</sharedSelectionEntryGroups>' +
      '<selectionEntry type="unit" id="u-squad" name="Trooper Squad">' +
      unitProfileXml('Trooper') +
      '<selectionEntryGroups>' +
      '<selectionEntryGroup id="g-comp" name="Unit Composition" defaultSelectionEntryId="br-10">' +
      '<constraints>' +
      '<constraint type="min" value="1" field="selections" scope="parent" shared="true" id="cmin"/>' +
      '<constraint type="max" value="1" field="selections" scope="parent" shared="true" id="cmax"/>' +
      '</constraints>' +
      '<selectionEntries>' +
      '<selectionEntry type="upgrade" id="br-10" name="10 Troopers">' +
      '<selectionEntryGroups>' +
      '<selectionEntryGroup id="g-9" name="9 Troopers">' +
      '<constraints>' +
      '<constraint type="min" value="9" field="selections" scope="parent" shared="true" id="g9min"/>' +
      '<constraint type="max" value="9" field="selections" scope="parent" shared="true" id="g9max"/>' +
      '</constraints>' +
      '<selectionEntries>' +
      '<selectionEntry type="model" id="m-base" name="Base Trooper">' +
      unitProfileXml('Trooper') +
      '<constraints><constraint type="min" value="6" field="selections" scope="parent" shared="true" id="bmin1"/>' +
      '<constraint type="max" value="9" field="selections" scope="parent" shared="true" id="bmax1"/></constraints>' +
      '</selectionEntry>' +
      '</selectionEntries>' +
      '<entryLinks>' +
      '<entryLink id="lnk-sp-2" name="Special" type="selectionEntryGroup" targetId="g-special">' +
      '<constraints><constraint type="max" value="2" field="selections" scope="parent" shared="true" id="l2max"/></constraints>' +
      '</entryLink>' +
      '</entryLinks>' +
      '</selectionEntryGroup>' +
      '</selectionEntryGroups>' +
      '<selectionEntries>' +
      '<selectionEntry type="model" id="m-sgt" name="Sergeant">' +
      unitProfileXml('Sergeant') +
      '<constraints><constraint type="min" value="1" field="selections" scope="parent" shared="true" id="smin1"/>' +
      '<constraint type="max" value="1" field="selections" scope="parent" shared="true" id="smax1"/></constraints>' +
      '</selectionEntry>' +
      '</selectionEntries>' +
      '</selectionEntry>' +
      '<selectionEntry type="upgrade" id="br-20" name="20 Troopers">' +
      '<selectionEntryGroups>' +
      '<selectionEntryGroup id="g-18" name="18 Troopers">' +
      '<constraints>' +
      '<constraint type="min" value="18" field="selections" scope="parent" shared="true" id="g18min"/>' +
      '<constraint type="max" value="18" field="selections" scope="parent" shared="true" id="g18max"/>' +
      '</constraints>' +
      '<selectionEntries>' +
      '<selectionEntry type="model" id="m-base" name="Base Trooper">' +
      unitProfileXml('Trooper') +
      '<constraints><constraint type="min" value="12" field="selections" scope="parent" shared="true" id="bmin2"/>' +
      '<constraint type="max" value="18" field="selections" scope="parent" shared="true" id="bmax2"/></constraints>' +
      '</selectionEntry>' +
      '</selectionEntries>' +
      '<entryLinks>' +
      '<entryLink id="lnk-sp-4" name="Special" type="selectionEntryGroup" targetId="g-special">' +
      '<constraints><constraint type="max" value="4" field="selections" scope="parent" shared="true" id="l4max"/></constraints>' +
      '</entryLink>' +
      '</entryLinks>' +
      '</selectionEntryGroup>' +
      '</selectionEntryGroups>' +
      '<selectionEntries>' +
      '<selectionEntry type="model" id="m-sgt" name="Sergeant">' +
      unitProfileXml('Sergeant') +
      '<constraints><constraint type="min" value="2" field="selections" scope="parent" shared="true" id="smin2"/>' +
      '<constraint type="max" value="2" field="selections" scope="parent" shared="true" id="smax2"/></constraints>' +
      '</selectionEntry>' +
      '</selectionEntries>' +
      '</selectionEntry>' +
      '</selectionEntries>' +
      '</selectionEntryGroup>' +
      '</selectionEntryGroups>' +
      '</selectionEntry>';
    const index = indexOf(body);
    const unit = index.byId.get('u-squad');
    if (unit === undefined) throw new Error('missing squad');
    const diagnostics = newDiagnostics();
    const layout = collectSquadLayout(index, unit.node as XmlNode, diagnostics);
    expect(diagnostics.unresolvedEntryLinks).toBe(0);
    expect(layout.entries).toHaveLength(5);
    expect(layout.branchCandidateTotals).toEqual([10, 10, 20, 20]);

    const groupIds = layout.entries.map((e) => {
      const n = (attr(e.node, 'name') ?? '').toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '');
      return n;
    });
    const modelGroups: Record<string, ModelGroup> = {};
    layout.entries.forEach((e, i) => {
      const b = modelGroupBounds(e, layout.entries.length);
      modelGroups[groupIds[i]] = {
        id: groupIds[i],
        name: groupIds[i],
        category: 'follower',
        stats: e.stats,
        minQuantity: b.min,
        maxQuantity: b.max,
        availableOptions: [],
        equippedWargear: [],
      };
    });
    const tree = bindSquadTree(layout.draftTree, groupIds, modelGroups);
    attachBranchGroupCaps(tree, modelGroups);
    expect(modelBoundsAt(modelGroups['trooper-a'], { 'base-trooper': 8, sergeant: 1, 'trooper-b': 1, 'trooper-c': 1 }).max).toBe(0);
    expect(modelBoundsAt(modelGroups['trooper-a'], { 'base-trooper': 8, sergeant: 1, 'trooper-b': 1 }).max).toBe(1);
    expect(modelBoundsAt(modelGroups['trooper-a'], { 'base-trooper': 15, sergeant: 2, 'trooper-a': 1, 'trooper-b': 1, 'trooper-c': 1 }).max).toBe(1);
  });
});
