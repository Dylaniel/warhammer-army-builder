import { readdirSync, readFileSync } from 'fs';
import { join } from 'path';
import { beforeAll, describe, expect, it } from 'vitest';

import type { ModelGroup, Unit } from '@/types/army';
import {
  getBaseMember,
  getMemberPriority,
  getModelTypeKind,
  getModelTypes,
  isPlainMember,
} from './modelTypes';
import type { ModelTypeKind } from './modelTypes';
import { HAS_REAL_DATA, loadRealFactionSync, REAL_DATA_DIR } from './testRealData';

let adeptaSororitas: Unit[] = [];
let aeldari: Unit[] = [];
let astraMilitarum: Unit[] = [];
let chaosSpaceMarines: Unit[] = [];
let spaceMarines: Unit[] = [];

beforeAll(() => {
  if (!HAS_REAL_DATA) return;
  adeptaSororitas = loadRealFactionSync('adepta-sororitas');
  aeldari = loadRealFactionSync('aeldari');
  astraMilitarum = loadRealFactionSync('astra-militarum');
  chaosSpaceMarines = loadRealFactionSync('chaos-space-marines');
  spaceMarines = loadRealFactionSync('space-marines');
});

const realUnit = (list: unknown, id: string): Unit => {
  const found = (list as Unit[]).find((u) => u.id === id);
  if (found === undefined) throw new Error(`no unit ${id}`);
  return found;
};

const kinds = (unit: Unit): Record<string, ModelTypeKind> => {
  const result: Record<string, ModelTypeKind> = {};
  getModelTypes(unit).forEach((t) => {
    result[t.id] = getModelTypeKind(unit, t);
  });
  return result;
};

const STATS = {
  movement: 6,
  toughness: 4,
  save: '3+',
  wounds: 2,
  leadership: '6+',
  objectiveControl: 1,
};

const group = (
  id: string,
  min: number,
  max: number,
  extra: Partial<ModelGroup> = {}
): ModelGroup => ({
  id,
  name: id,
  category: 'follower',
  stats: STATS,
  minQuantity: min,
  maxQuantity: max,
  availableOptions: [],
  equippedWargear: [],
  ...extra,
});

const sheet = (groups: ModelGroup[], tiers: Record<string, number>[]): Unit => ({
  id: 'fixture',
  name: 'Fixture',
  faction: 'Test',
  role: 'TROOPS',
  basePoints: 10,
  stats: STATS,
  options: [],
  weapons: [],
  abilities: [],
  modelGroups: Object.fromEntries(groups.map((g) => [g.id, g])),
  pointTiers: tiers.map((composition, i) => ({ composition, points: 10 * (i + 1) })),
});

describe.runIf(HAS_REAL_DATA)('getModelTypes and getModelTypeKind on real units', () => {
  it('Infernus Squad: a pool of marines and a one-model sergeant', () => {
    const unit = realUnit(spaceMarines, 'infernus-squad');
    expect(getModelTypes(unit).map((t) => [t.id, t.name])).toEqual([
      ['infernus-marines', 'Infernus Marines'],
      ['infernus-sergeant', 'Infernus Sergeant'],
    ]);
    expect(kinds(unit)).toEqual({ 'infernus-marines': 'pool', 'infernus-sergeant': 'oneModel' });
  });

  it('Sternguard Veteran Squad: three loadout groups are one type, in data order', () => {
    const unit = realUnit(spaceMarines, 'sternguard-veteran-squad');
    const types = getModelTypes(unit);
    expect(types.map((t) => t.id)).toEqual(['sternguard-veteran', 'sternguard-veteran-sergeant']);
    expect(types[0].name).toBe('Sternguard Veteran');
    expect(types[0].members.map((m) => m.id)).toEqual([
      'sternguard-veteran-w-bolt-rifle',
      'sternguard-veteran-w-special-weapon',
      'sternguard-veteran-w-combi-weapon',
    ]);
    expect(kinds(unit)).toEqual({
      'sternguard-veteran': 'pool',
      'sternguard-veteran-sergeant': 'oneModel',
    });
  });

  it('Battle Sisters Squad: the type is fixed at 9 (one tier) and the superior is one model', () => {
    const unit = realUnit(adeptaSororitas, 'battle-sisters-squad');
    expect(kinds(unit)).toEqual({ 'sister-superior': 'oneModel', 'battle-sister': 'fixed' });
    expect(getModelTypes(unit)[1].members).toHaveLength(4);
  });

  it('Terminator Assault Squad: three types; the one no tier uses is a pool of 0', () => {
    const unit = realUnit(spaceMarines, 'terminator-assault-squad');
    expect(getModelTypes(unit)).toHaveLength(3);
    expect(kinds(unit)).toEqual({
      'assault-terminator-w-thunder-hammer-storm-shield': 'pool',
      'assault-terminator-w-twin-lightning-claws': 'pool',
      'assault-terminator-sergeant': 'oneModel',
    });
  });

  it('Cadian Command Squad: each of the four veterans is a one-model type of one group', () => {
    const unit = realUnit(astraMilitarum, 'cadian-command-squad');
    expect(kinds(unit)).toEqual({
      'cadian-commander': 'oneModel',
      'cadian-veteran-guardsman-w-regimental-standard': 'oneModel',
      'cadian-veteran-guardsman': 'oneModel',
      'cadian-veteran-guardsman-w-master-vox': 'oneModel',
      'cadian-veteran-guardsman-w-medi-pack': 'oneModel',
    });
    getModelTypes(unit).forEach((type) => expect(type.members).toHaveLength(1));
  });

  it('a vehicle and a character are one one-model type each', () => {
    const tank = realUnit(astraMilitarum, 'leman-russ-battle-tank');
    expect(kinds(tank)).toEqual({ 'leman-russ-battle-tank': 'oneModel' });
    const captain = realUnit(spaceMarines, 'captain');
    expect(kinds(captain)).toEqual({ captain: 'oneModel' });
  });

  it('Corsair Voidscarred: Shade Runner is 0 across 5m/10m tiers (pool) and Felarch is oneModel', () => {
    const unit = realUnit(aeldari, 'corsair-voidscarred');
    expect(kinds(unit)['shade-runner']).toBe('pool');
    expect(kinds(unit)['voidscarred']).toBe('pool');
    expect(kinds(unit)['voidscarred-felarch']).toBe('oneModel');
  });

  it('Chaos Terminator Squad: eight loadout-named groups are one type, with the champion apart', () => {
    const unit = realUnit(chaosSpaceMarines, 'chaos-terminator-squad');
    const types = getModelTypes(unit);
    expect(types.map((t) => t.name)).toEqual(['Chaos Terminator', 'Terminator Champion']);
    expect(types[0].members).toHaveLength(8);
  });
});

describe.runIf(HAS_REAL_DATA)('the base member (design 8.00 section 3.5)', () => {
  it('is the plain member with the most models in a tier', () => {
    const sternguard = realUnit(spaceMarines, 'sternguard-veteran-squad');
    const veterans = getModelTypes(sternguard)[0];
    expect(getBaseMember(sternguard, veterans).id).toBe('sternguard-veteran-w-bolt-rifle');
    const sisters = realUnit(adeptaSororitas, 'battle-sisters-squad');
    expect(getBaseMember(sisters, getModelTypes(sisters)[1]).id).toBe('battle-sister');
  });

  it('skips a member with a required choice and no default (Battle Sister w/ Special Weapon)', () => {
    const sisters = realUnit(adeptaSororitas, 'battle-sisters-squad');
    const members = getModelTypes(sisters)[1].members;
    expect(members.map((m) => [m.id, isPlainMember(m)])).toEqual([
      ['battle-sister', true],
      ['battle-sister-w-simulacrum-imperialis', true],
      ['battle-sister-w-special-or-heavy-weapon', false],
      ['battle-sister-w-special-weapon', false],
    ]);
  });

  it('breaks a tier tie by data order and falls back to maxQuantity when no tier names a member', () => {
    const tie = sheet(
      [group('a', 0, 5, { typeId: 't' }), group('b', 0, 5, { typeId: 't' })],
      [{ a: 2, b: 2 }]
    );
    expect(getBaseMember(tie, getModelTypes(tie)[0]).id).toBe('a');
    const unused = sheet(
      [group('a', 0, 2, { typeId: 't' }), group('b', 0, 7, { typeId: 't' }), group('c', 1, 1)],
      [{ c: 1 }]
    );
    expect(getBaseMember(unused, getModelTypes(unused)[0]).id).toBe('b');
  });

  it('uses the first member when no member is plain', () => {
    const required = {
      wargearGroups: [{ id: 'w', name: 'Weapon', min: 1, max: 1, defaultOptionIds: [] }],
    };
    const unit = sheet(
      [
        group('a', 0, 1, { typeId: 't', ...required }),
        group('b', 0, 1, { typeId: 't', ...required }),
      ],
      [{ a: 1 }]
    );
    expect(getBaseMember(unit, getModelTypes(unit)[0]).id).toBe('a');
  });

  it('puts the base first in the header priority, then the other plain members by tier count', () => {
    const unit = sheet(
      [
        group('a', 0, 5, { typeId: 't' }),
        group('b', 0, 5, { typeId: 't' }),
        group('c', 0, 5, { typeId: 't' }),
      ],
      [{ a: 1, b: 3, c: 2 }]
    );
    expect(getMemberPriority(unit, getModelTypes(unit)[0]).map((m) => m.id)).toEqual([
      'b',
      'c',
      'a',
    ]);
  });
});

describe('the fallback when a group has no typeId (fixtures, old data)', () => {
  it('makes one type per group, named by the group, with the kind from the tiers', () => {
    const unit = sheet(
      [group('boss', 1, 1), group('grunt', 4, 9)],
      [
        { boss: 1, grunt: 4 },
        { boss: 1, grunt: 9 },
      ]
    );
    const types = getModelTypes(unit);
    expect(types.map((t) => [t.id, t.name, t.members.length])).toEqual([
      ['boss', 'boss', 1],
      ['grunt', 'grunt', 1],
    ]);
    expect(kinds(unit)).toEqual({ boss: 'oneModel', grunt: 'pool' });
  });

  it('mixes real and fallback types, and keeps a fallback id that a real type already uses apart', () => {
    const unit = sheet(
      [
        group('a', 0, 3, { typeId: 'x', typeName: 'Xs' }),
        group('x', 0, 3),
        group('b', 0, 3, { typeId: 'x', typeName: 'Xs' }),
      ],
      [{ a: 3 }]
    );
    const types = getModelTypes(unit);
    expect(types.map((t) => [t.id, t.members.map((m) => m.id)])).toEqual([
      ['x', ['a', 'b']],
      ['x-group', ['x']],
    ]);
    expect(types[0].name).toBe('Xs');
  });

  it('has no types for a unit without model groups, and falls back to the groups own limits without tiers', () => {
    expect(getModelTypes({ modelGroups: undefined })).toEqual([]);
    const noTiers = sheet([group('a', 1, 1)], []);
    expect(getModelTypeKind(noTiers, getModelTypes(noTiers)[0])).toBe('oneModel');
  });

  it('ignores an empty or non-string typeId', () => {
    const unit = sheet(
      [group('a', 1, 1, { typeId: '' }), group('b', 1, 1, { typeId: 7 as unknown as string })],
      [{ a: 1, b: 1 }]
    );
    expect(getModelTypes(unit).map((t) => t.id)).toEqual(['a', 'b']);
  });
});

describe.runIf(HAS_REAL_DATA)('every real unit', () => {
  it('has a base member in every type, and one-model types are a single group (except two-loadout Sicarian Princeps)', () => {
    const dir = REAL_DATA_DIR;
    const units = readdirSync(dir)
      .filter((f) => f.endsWith('.json'))
      .flatMap((f) => JSON.parse(readFileSync(join(dir, f), 'utf8')) as Unit[]);
    let types = 0;
    const multiMemberOneModel: string[] = [];
    units.forEach((unit) => {
      getModelTypes(unit).forEach((type) => {
        types += 1;
        expect(type.members).toContain(getBaseMember(unit, type));
        const kind = getModelTypeKind(unit, type);
        if ((kind === 'oneModel' || kind === 'optionalOne') && type.members.length !== 1) {
          multiMemberOneModel.push(`${unit.id}/${type.id}`);
        }
      });
    });
    expect(units).toHaveLength(1778);
    expect(types).toBe(2241); // the parser's typeId rule and override table (tasks 8.02, 9.42, 16.20, 19.20, 20.10)
    expect(multiMemberOneModel).toEqual([
      'sicarian-infiltrators/sicarian-infiltrator-princeps',
      'sicarian-ruststalkers/sicarian-ruststalker-princeps',
    ]);
    // Real data: all 1,778 units. Explicit limit so a loaded machine does not trip the 5 s default.
  }, 60_000);
});
