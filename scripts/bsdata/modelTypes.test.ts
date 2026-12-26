import * as fs from 'fs';
import * as path from 'path';
import { beforeAll, describe, expect, it } from 'vitest';
import { HAS_REAL_DATA, REAL_DATA_DIR } from '../../src/utils/testRealData';

import type { ModelGroup, Unit, WargearOption } from '../../src/types/army';
import { assignModelTypes, isLoadoutNamed, MODEL_TYPE_OVERRIDES, stemOf, unusedModelTypeOverrides } from './modelTypes';
import type { ModelProfile, ModelType, ModelTypeGroup, ModelTypeOverride } from './modelTypes';

/* ------------------------------------------------------------------ */
/* Fixtures                                                            */
/* ------------------------------------------------------------------ */

const profile = (name: string, changes: Partial<ModelProfile> = {}): ModelProfile => ({
  name,
  M: '6"',
  T: '4',
  SV: '3+',
  W: '2',
  LD: '6+',
  OC: '1',
  ...changes,
});

const idOf = (name: string): string =>
  name
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '');

interface GroupSpec {
  max?: number;
  /** Equipped item display names (go to `wargearNames`). */
  equipped?: string[];
  /** Option display names (go to `availableOptions`). */
  options?: string[];
  /** Choice-group names (`wargearGroups`). */
  choiceGroups?: string[];
}

const group = (name: string, prof: ModelProfile, spec: GroupSpec = {}): ModelTypeGroup => {
  const equipped = spec.equipped ?? [];
  const options: WargearOption[] = (spec.options ?? []).map((o) => ({ id: idOf(o), description: 'Take ' + o, name: o }));
  const result: ModelTypeGroup = {
    id: idOf(name),
    name,
    maxQuantity: spec.max ?? 1,
    availableOptions: options,
    profile: prof,
  };
  if (equipped.length > 0) {
    const names: Record<string, string> = {};
    equipped.forEach((e) => {
      names[idOf(e)] = e;
    });
    result.wargearNames = names;
  }
  if (spec.choiceGroups !== undefined) {
    result.wargearGroups = spec.choiceGroups.map((c) => ({ id: idOf(c), name: c, min: 0, max: 1, defaultOptionIds: [] }));
  }
  return result;
};

/** Every group counted in one tier, so none is "unused" (R2 off) unless a test says otherwise. */
const tierOf = (groups: ModelTypeGroup[], counts: Record<string, number> = {}): Record<string, number> => {
  const tier: Record<string, number> = {};
  groups.forEach((g) => {
    tier[g.id] = counts[g.id] === undefined ? 1 : counts[g.id];
  });
  return tier;
};

const typesOf = (groups: ModelTypeGroup[], tiers?: Record<string, number>[], datasheetId = 'ds'): ModelType[] =>
  assignModelTypes(datasheetId, groups, tiers === undefined ? [tierOf(groups)] : tiers);

/** The partition as sorted group-id lists, e.g. `[['a', 'b'], ['c']]`, in type order. */
const partition = (types: ModelType[]): string[][] => types.map((t) => t.groupIds);

const names = (types: ModelType[]): string[] => types.map((t) => t.typeName);

/* ------------------------------------------------------------------ */
/* stemOf                                                              */
/* ------------------------------------------------------------------ */

describe('stemOf (the loadout tail)', () => {
  it('removes " w/ X", "w/X", " with X" and a trailing "(X)"', () => {
    expect(stemOf('Sternguard Veteran w/ Bolt Rifle')).toBe('Sternguard Veteran');
    expect(stemOf('Aggressor w/Flamestorm gauntlets')).toBe('Aggressor');
    expect(stemOf('Wraithguard with D-scythes')).toBe('Wraithguard');
    expect(stemOf('Kataphron Breacher (Torsion Cannon)')).toBe('Kataphron Breacher');
  });

  it('removes a paren tail first, then a w/ tail', () => {
    expect(stemOf('Death Korps Trooper w/ Lasgun (Block 2)')).toBe('Death Korps Trooper');
  });

  it('keeps a name that has no tail, a "with" inside a word, and collapses spaces', () => {
    expect(stemOf('Battle Sister')).toBe('Battle Sister');
    expect(stemOf('Withered   Hulk')).toBe('Withered Hulk');
    expect(stemOf('Chaos  Lord')).toBe('Chaos Lord');
  });
});

/* ------------------------------------------------------------------ */
/* Rule R, step by step                                                */
/* ------------------------------------------------------------------ */

describe('assignModelTypes: same profile and same model name', () => {
  const marine = profile('Sternguard Veteran Squad');

  it.each([
    ['" w/ X"', 'Sternguard Veteran w/ Bolt Rifle', 'Sternguard Veteran w/ Special Weapon'],
    ['"w/X" with no space', 'Sternguard Veteran w/Bolt Rifle', 'Sternguard Veteran w/Special Weapon'],
    ['" with X"', 'Sternguard Veteran with Bolt Rifle', 'Sternguard Veteran with Special Weapon'],
    ['a trailing "(X)"', 'Sternguard Veteran (Bolt Rifle)', 'Sternguard Veteran (Special Weapon)'],
  ])('groups loadout entries that differ only by %s', (_label, first, second) => {
    const groups = [group(first, marine, { max: 9 }), group(second, marine, { max: 1 })];
    const types = typesOf(groups);
    expect(types).toHaveLength(1);
    expect(types[0].typeName).toBe('Sternguard Veteran');
    expect(types[0].groupIds).toEqual(groups.map((g) => g.id));
  });

  it('puts a plain-named entry and its loadout entries in one type and names it by the plain entry', () => {
    const groups = [
      group('Battle Sister w/ Heavy Bolter', profile('Battle Sister'), { max: 1 }),
      group('Battle Sister', profile('Battle Sister'), { max: 9 }),
    ];
    const types = typesOf(groups);
    expect(partition(types)).toEqual([['battle-sister-w-heavy-bolter', 'battle-sister']]);
    expect(names(types)).toEqual(['Battle Sister']);
  });

  it('names a type by the stem when no member is named by it alone', () => {
    const groups = [group('Scout w/ Boltgun', profile('Scout Squad')), group('Scout w/ Shotgun', profile('Scout Squad'))];
    expect(names(typesOf(groups))).toEqual(['Scout']);
  });

  it('folds the plural "s" of the last word', () => {
    const scouts = [group('Scouts', profile('Scout Squad'), { max: 9 }), group('Scout w/ Missile launcher', profile('Scout Squad'), { max: 1 })];
    const types = typesOf(scouts);
    expect(partition(types)).toEqual([['scouts', 'scout-w-missile-launcher']]);
    expect(names(types)).toEqual(['Scouts']);
  });

  it('keeps apart the same stem with a different profile name', () => {
    const groups = [group('Guardian w/ Lasgun', profile('Guardian')), group('Guardian w/ Pistol', profile('Guardian Defenders'))];
    expect(partition(typesOf(groups))).toEqual([['guardian-w-lasgun'], ['guardian-w-pistol']]);
  });

  it('keeps apart the same stem and profile name when a characteristic differs (Terminator Assault Squad)', () => {
    const hammer = group('Assault Terminator w/ Thunder Hammer & Storm Shield', profile('Assault Terminator', { W: '4' }), { max: 4 });
    const claws = group('Assault Terminator w/ Twin Lightning Claws', profile('Assault Terminator', { W: '3' }), { max: 4 });
    const types = typesOf([hammer, claws]);
    expect(types).toHaveLength(2);
    // Both would be named "Assault Terminator": a display-name collision falls back to the full group names.
    expect(names(types)).toEqual([hammer.name, claws.name]);
  });

  it('compares every characteristic: M, T, SV, W, LD and OC each split a type', () => {
    (['M', 'T', 'SV', 'W', 'LD', 'OC'] as const).forEach((key) => {
      const a = group('Intercessor w/ Bolt rifle', profile('Intercessor'));
      const b = group('Intercessor w/ Stalker rifle', profile('Intercessor', { [key]: 'changed' }));
      expect(typesOf([a, b])).toHaveLength(2);
    });
  });

  it('keeps a leader apart when it shares the profile with the main models (Sister Superior)', () => {
    const sister = profile('Battle Sister');
    const groups = [
      group('Sister Superior', sister, { max: 1 }),
      group('Battle Sister', sister, { max: 9 }),
      group('Battle Sister w/ Simulacrum Imperialis', sister, { max: 1 }),
      group('Battle Sister w/ Special Weapon', sister, { max: 1 }),
    ];
    const types = typesOf(groups);
    expect(partition(types)).toEqual([['sister-superior'], ['battle-sister', 'battle-sister-w-simulacrum-imperialis', 'battle-sister-w-special-weapon']]);
    expect(names(types)).toEqual(['Sister Superior', 'Battle Sister']);
  });

  it('makes typeId a slug of the name, unique within the unit, and the same for every member', () => {
    const groups = [group('Sternguard Veteran w/ Bolt Rifle', profile('Sternguard Veteran Squad'), { max: 9 }), group('Sternguard Veteran w/ Special Weapon', profile('Sternguard Veteran Squad'), { max: 1 }), group('Sternguard Veteran Sergeant', profile('Sternguard Veteran Sergeant'))];
    const types = typesOf(groups);
    expect(types.map((t) => t.typeId)).toEqual(['sternguard-veteran', 'sternguard-veteran-sergeant']);
  });

  it('orders types by their first member and members in data order', () => {
    const p = profile('Trooper');
    const groups = [group('Sergeant', profile('Sergeant')), group('Trooper w/ Lasgun', p), group('Medic', profile('Medic')), group('Trooper w/ Plasma', p)];
    expect(partition(typesOf(groups))).toEqual([['sergeant'], ['trooper-w-lasgun', 'trooper-w-plasma'], ['medic']]);
  });
});

describe('assignModelTypes: rule 3, loadout-named entries', () => {
  const terminator = profile('Chaos Terminator', { W: '4', SV: '2+' });

  it('reads an entry named only by its weapons as the profile name (Chaos Terminator Squad)', () => {
    const groups = [
      group('Accursed weapon and Combi-bolter', terminator, { max: 8, equipped: ['Combi-bolter', 'Accursed weapon'] }),
      group('Chainfist and Combi-weapon', terminator, { max: 2, equipped: ['Chainfist'], options: ['Combi-weapon'] }),
      group('Heavy weapon', terminator, { max: 2, choiceGroups: ['Heavy weapon'] }),
      group('Terminator Champion', profile('Terminator Champion', { W: '4', SV: '2+' })),
    ];
    const types = typesOf(groups);
    expect(partition(types)).toEqual([['accursed-weapon-and-combi-bolter', 'chainfist-and-combi-weapon', 'heavy-weapon'], ['terminator-champion']]);
    expect(names(types)).toEqual(['Chaos Terminator', 'Terminator Champion']);
  });

  it('is decided by the group\'s own item, choice-group and weapon names', () => {
    expect(isLoadoutNamed(group('Heavy weapon', terminator, { choiceGroups: ['Heavy weapon'] }))).toBe(true);
    expect(isLoadoutNamed(group('Power fist and Combi-bolter', terminator, { equipped: ['Power fist', 'Combi-bolter'] }))).toBe(true);
    expect(isLoadoutNamed(group('Paired accursed weapons', terminator))).toBe(true);
    expect(isLoadoutNamed(group('Sister Superior', terminator, { equipped: ['Bolt pistol'] }))).toBe(false);
    expect(isLoadoutNamed(group('Terminator Champion', terminator, { equipped: ['Power fist'] }))).toBe(false);
  });

  it('is not loadout-named when one part of the stem has no item name in it', () => {
    // "Boltgun" is an item, "Veteran" is not: every part must be wargear.
    expect(isLoadoutNamed(group('Veteran and Boltgun', terminator, { equipped: ['Boltgun'] }))).toBe(false);
  });

  it('counts a part that contains an item name of 4+ characters as a whole word', () => {
    expect(isLoadoutNamed(group('Burna Boy', terminator, { equipped: ['Burna'] }))).toBe(true);
  });

  it('ignores a contained item name shorter than 4 characters', () => {
    // "Axe" (3 characters) sits inside "Axe Boy" but is too short to count; "Boy" is no item.
    expect(isLoadoutNamed(group('Axe Boy', terminator, { equipped: ['Axe'] }))).toBe(false);
    expect(isLoadoutNamed(group('Axe', terminator, { equipped: ['Axe'] }))).toBe(true);
  });

  it('leaves a loadout-named entry with its own profile name apart from a different profile', () => {
    const groups = [group('Power fist and Combi-bolter', terminator, { equipped: ['Power fist', 'Combi-bolter'] }), group('Power fist and Combi-bolter 2', profile('Chaos Terminator', { W: '5' }), { equipped: ['Power fist', 'Combi-bolter'] })];
    expect(typesOf(groups)).toHaveLength(2);
  });
});

describe('assignModelTypes: R2, a type no tier uses', () => {
  const novitiate = profile('Sister Novitiate', { M: '6"', SV: '4+', W: '1', T: '3' });
  const build = (): ModelTypeGroup[] => [
    group('Novitiate Superior', profile('Novitiate Superior')),
    group('Novitiate with Sacred Banner', novitiate, { max: 1 }),
    group('Sister Novitiate Autogun', novitiate, { max: 9 }),
  ];

  it('merges it into the same-profile type that has a pool member and a word-subset name', () => {
    const groups = build();
    const tiers = [{ 'novitiate-superior': 1, 'novitiate-with-sacred-banner': 0, 'sister-novitiate-autogun': 9 }];
    const types = typesOf(groups, tiers);
    expect(partition(types)).toEqual([['novitiate-superior'], ['novitiate-with-sacred-banner', 'sister-novitiate-autogun']]);
    expect(types[1].typeName).toBe('Sister Novitiate Autogun');
  });

  it('does not merge when a tier uses the type', () => {
    const groups = build();
    const tiers = [{ 'novitiate-superior': 1, 'novitiate-with-sacred-banner': 1, 'sister-novitiate-autogun': 8 }];
    expect(typesOf(groups, tiers)).toHaveLength(3);
  });

  it('does not merge into a type without a pool member', () => {
    const groups = build();
    groups[2] = { ...groups[2], maxQuantity: 1 };
    const tiers = [{ 'novitiate-superior': 1, 'novitiate-with-sacred-banner': 0, 'sister-novitiate-autogun': 1 }];
    expect(typesOf(groups, tiers)).toHaveLength(3);
  });

  it('does not merge across profiles or into a type whose name shares no word-subset', () => {
    const otherProfile = [group('Trooper', profile('Trooper'), { max: 4 }), group('Heavy Trooper', profile('Heavy Trooper')), group('Trooper Veteran w/ Lasgun', profile('Trooper'), { max: 4 })];
    expect(typesOf(otherProfile, [{ trooper: 4, 'heavy-trooper': 0, 'trooper-veteran-w-lasgun': 1 }])).toHaveLength(3);
    const noSubset = [group('Ganger', profile('Ganger'), { max: 8 }), group('Brute w/ Club', profile('Ganger'), { max: 1 })];
    expect(typesOf(noSubset, [{ ganger: 8, 'brute-w-club': 0 }])).toHaveLength(2);
  });
});

describe('assignModelTypes: display-name collisions and a single group', () => {
  it('gives two same-named types their full group names, and keeps typeIds unique', () => {
    const groups = [group('Custodian Guard (Guardian Spear)', profile('Custodian Guard'), { max: 4 }), group('Custodian Guard (Sentinel Blade)', profile('Custodian Guard', { W: '3' }), { max: 4 })];
    const types = typesOf(groups);
    expect(names(types)).toEqual(['Custodian Guard (Guardian Spear)', 'Custodian Guard (Sentinel Blade)']);
    expect(types.map((t) => t.typeId)).toEqual(['custodian-guard-guardian-spear', 'custodian-guard-sentinel-blade']);
  });

  it('suffixes a typeId that would still repeat', () => {
    // Two multi-member types with one display name: the fallback only renames single-member types.
    const a = profile('Kill Team Heavy Intercessor');
    const b = profile('Kill Team Heavy Intercessor', { M: '12"' });
    const groups = [group('Heavy Intercessor', a), group('Heavy Intercessor w/ Melta', a), group('Heavy Intercessor w/ Jump Pack Melta', b), group('Heavy Intercessor w/ Jump Pack Plasma', b)];
    const types = typesOf(groups);
    expect(names(types)).toEqual(['Heavy Intercessor', 'Heavy Intercessor']);
    expect(types.map((t) => t.typeId)).toEqual(['heavy-intercessor', 'heavy-intercessor-2']);
  });

  it('makes a single-group unit one type of that group', () => {
    const groups = [group('Leman Russ Battle Tank', profile('Leman Russ Battle Tank', { W: '13' }))];
    expect(typesOf(groups)).toEqual([{ typeId: 'leman-russ-battle-tank', typeName: 'Leman Russ Battle Tank', groupIds: ['leman-russ-battle-tank'] }]);
  });

  it('copes with a unit that has no groups', () => {
    expect(typesOf([])).toEqual([]);
  });
});

/* ------------------------------------------------------------------ */
/* Overrides                                                           */
/* ------------------------------------------------------------------ */

describe('assignModelTypes: override table', () => {
  const heavy = profile('Kill Team Heavy Intercessor');
  const heavyOther = profile('Kill Team Heavy Intercessor w/ Heavy Bolter');
  const groups = (): ModelTypeGroup[] => [
    group('Heavy Intercessor w/ Melta', heavy, { max: 4 }),
    group('Heavy Intercessor w/ Plasma', heavy, { max: 4 }),
    group('Heavy Intercessor w/ Heavy Bolter', heavyOther, { max: 1 }),
  ];
  const run = (override: ModelTypeOverride | undefined): ModelType[] =>
    assignModelTypes('ds-1', groups(), [tierOf(groups())], override === undefined ? {} : { 'ds-1': override });

  it('holds the ten named-model datasheets, each splitting one list of groups apart', () => {
    expect(Object.keys(MODEL_TYPE_OVERRIDES)).toHaveLength(10);
    Object.values(MODEL_TYPE_OVERRIDES).forEach((entry) => {
      expect(entry.together).toBeUndefined();
      expect(entry.apart).toHaveLength(1);
    });
  });

  it('lists the ids no parsed datasheet has, so that a stale entry fails the run', () => {
    const table: Record<string, ModelTypeOverride> = { 'sheet-1': {}, 'sheet-2': {}, 'sheet-3': {} };
    expect(unusedModelTypeOverrides(table, new Set(['sheet-2', 'other']))).toEqual(['sheet-1', 'sheet-3']);
    expect(unusedModelTypeOverrides(table, new Set(['sheet-1', 'sheet-2', 'sheet-3']))).toEqual([]);
    expect(unusedModelTypeOverrides({}, new Set())).toEqual([]);
  });

  it('is a no-op for a datasheet it does not list', () => {
    expect(partition(run(undefined))).toEqual([['heavy-intercessor-w-melta', 'heavy-intercessor-w-plasma'], ['heavy-intercessor-w-heavy-bolter']]);
    expect(partition(assignModelTypes('other', groups(), [tierOf(groups())], { 'ds-1': { together: [['heavy-intercessor-w-melta', 'heavy-intercessor-w-heavy-bolter']] } }))).toHaveLength(2);
  });

  it('forces groups together, naming the merged type like its earliest member', () => {
    const types = run({ together: [['heavy-intercessor-w-plasma', 'heavy-intercessor-w-heavy-bolter']] });
    expect(partition(types)).toEqual([['heavy-intercessor-w-melta', 'heavy-intercessor-w-plasma', 'heavy-intercessor-w-heavy-bolter']]);
    expect(names(types)).toEqual(['Heavy Intercessor']);
  });

  it('forces groups apart, keeping the first in the type and splitting the others off', () => {
    const types = run({ apart: [['heavy-intercessor-w-melta', 'heavy-intercessor-w-plasma']] });
    expect(partition(types)).toEqual([['heavy-intercessor-w-melta'], ['heavy-intercessor-w-plasma'], ['heavy-intercessor-w-heavy-bolter']]);
    // Each is the only member of its type, so the name clash falls back to the full group names.
    expect(names(types).slice(0, 2)).toEqual(['Heavy Intercessor w/ Melta', 'Heavy Intercessor w/ Plasma']);
    expect(new Set(types.map((t) => t.typeId)).size).toBe(types.length);
  });

  it('leaves groups already in different types alone when forced apart', () => {
    const types = run({ apart: [['heavy-intercessor-w-melta', 'heavy-intercessor-w-heavy-bolter']] });
    expect(partition(types)).toEqual([['heavy-intercessor-w-melta', 'heavy-intercessor-w-plasma'], ['heavy-intercessor-w-heavy-bolter']]);
  });

  it('throws on a group id the unit does not have, and on a pair both together and apart', () => {
    expect(() => run({ together: [['heavy-intercessor-w-melta', 'no-such-group']] })).toThrow(/unknown model group "no-such-group"/);
    expect(() => run({ apart: [['no-such-group']] })).toThrow(/unknown model group/);
    expect(() =>
      run({ together: [['heavy-intercessor-w-melta', 'heavy-intercessor-w-heavy-bolter']], apart: [['heavy-intercessor-w-heavy-bolter', 'heavy-intercessor-w-melta']] })
    ).toThrow(/both together and apart/);
  });
});

/* ------------------------------------------------------------------ */
/* The generated data                                                  */
/* ------------------------------------------------------------------ */

/** The units the override table splits, with the datasheet id the parser passes (Cults copies share one). */
const OVERRIDDEN: [string, string, string][] = [
  ['adepta-sororitas.json', 'Sanctifiers', 'eade-6ec7-7236-bfdb'],
  ['agents-of-the-imperium.json', 'Sanctifiers', '4e74-3710-7a66-9d6c'],
  ['adeptus-mechanicus.json', 'Servitor Battleclade', 'a523-606f-b05c-851e'],
  ['agents-of-the-imperium.json', 'Aquila Kill Team', 'b040-ce24-7e1a-c903'],
  ['deathwatch.json', 'Decimus Kill Team', 'b169-ff89-b05e-3884'],
  ['astra-militarum.json', 'Cadian Command Squad', '4d28-f2a7-67c1-eb2e'],
  ['genestealer-cults.json', 'Cadian Command Squad', '4d28-f2a7-67c1-eb2e'],
  ['astra-militarum.json', 'Krieg Command Squad', 'fbcd-274b-0196-b4f6'],
  ['genestealer-cults.json', 'Krieg Command Squad', 'fbcd-274b-0196-b4f6'],
  ['astra-militarum.json', 'Gaunt’s Ghosts', '653d-80-d715-7d55'],
  ['astra-militarum.json', "Hell's Last [Legends]", '2408-cf76-fe11-c6da'],
  ['space-marines.json', 'Company Heroes', '2f2e-d99b-b235-163a'],
];

describe.runIf(HAS_REAL_DATA)('model types in src/data/factions-v3', () => {
  const dir = REAL_DATA_DIR;
  let files: string[] = [];
  let units: { file: string; unit: Unit }[] = [];
  beforeAll(() => {
    files = fs.readdirSync(dir).filter((f) => f.endsWith('.json')).sort();
    units = [];
    files.forEach((file) => {
      const parsed = JSON.parse(fs.readFileSync(path.join(dir, file), 'utf8')) as Unit[];
      parsed.forEach((unit) => units.push({ file, unit }));
    });
  });
  const groupsOf = (unit: Unit): ModelGroup[] => Object.keys(unit.modelGroups ?? {}).map((id) => (unit.modelGroups as Record<string, ModelGroup>)[id]);
  /** typeId -> member groups, in data order. */
  const typesIn = (unit: Unit): Map<string, ModelGroup[]> => {
    const map = new Map<string, ModelGroup[]>();
    groupsOf(unit).forEach((g) => {
      const key = g.typeId as string;
      map.set(key, (map.get(key) ?? []).concat(g));
    });
    return map;
  };
  const find = (file: string, name: string): Unit => {
    const hit = units.find((u) => u.file === file && u.unit.name === name);
    if (hit === undefined) throw new Error('no unit ' + name + ' in ' + file);
    return hit.unit;
  };
  const describeTypes = (unit: Unit): Record<string, string[]> => {
    const out: Record<string, string[]> = {};
    typesIn(unit).forEach((members) => {
      out[members[0].typeName as string] = members.map((m) => m.id);
    });
    return out;
  };

  it('reads all 1,778 units', () => {
    expect(files).toHaveLength(34);
    expect(units).toHaveLength(1778);
  });

  it('gives every ModelGroup a typeId and a typeName', () => {
    const missing: string[] = [];
    units.forEach(({ file, unit }) => {
      groupsOf(unit).forEach((g) => {
        if (typeof g.typeId !== 'string' || g.typeId === '' || typeof g.typeName !== 'string' || g.typeName === '') missing.push(file + ' | ' + unit.name + ' | ' + g.id);
      });
    });
    expect(missing).toEqual([]);
  });

  it('keeps typeIds unique per unit, and typeId and typeName the same for all members of a type', () => {
    const problems: string[] = [];
    units.forEach(({ file, unit }) => {
      const nameOf = new Map<string, string>();
      groupsOf(unit).forEach((g) => {
        const known = nameOf.get(g.typeId as string);
        if (known !== undefined && known !== g.typeName) problems.push(file + ' | ' + unit.name + ' | ' + g.typeId + ' has two names');
        nameOf.set(g.typeId as string, g.typeName as string);
      });
      // Two types may share a display name only if their ids differ (checked above by construction).
      const ids = Array.from(nameOf.keys());
      if (new Set(ids).size !== ids.length) problems.push(file + ' | ' + unit.name + ' | duplicate typeId');
    });
    expect(problems).toEqual([]);
  });

  it('counts 2,241 types from 3,030 groups', () => {
    let groups = 0;
    let types = 0;
    units.forEach(({ unit }) => {
      groups += groupsOf(unit).length;
      types += typesIn(unit).size;
    });
    expect(groups).toBe(3030);
    expect(types).toBe(2241);
  });

  it('splits units into 1,372 one-group, 164 several-group without a merge, and 242 with a merge', () => {
    const shape = { one: 0, noMerge: 0, merge: 0 };
    units.forEach(({ unit }) => {
      const groups = groupsOf(unit);
      if (groups.length === 1) shape.one += 1;
      else if (typesIn(unit).size === groups.length) shape.noMerge += 1;
      else shape.merge += 1;
    });
    expect(shape).toEqual({ one: 1372, noMerge: 164, merge: 242 });
  });

  it('counts units by number of types', () => {
    const byCount: Record<number, number> = {};
    units.forEach(({ unit }) => {
      const n = typesIn(unit).size;
      byCount[n] = (byCount[n] ?? 0) + 1;
    });
    expect(byCount).toEqual({ 1: 1432, 2: 293, 3: 26, 4: 10, 5: 7, 6: 8, 11: 2 });
  });

  it('makes the one-type shapes the design names: a vehicle and a character are one type each', () => {
    expect(describeTypes(find('astra-militarum.json', 'Leman Russ Battle Tank'))).toEqual({ 'Leman Russ Battle Tank': ['leman-russ-battle-tank'] });
    expect(describeTypes(find('space-marines.json', 'Captain'))).toEqual({ Captain: ['captain'] });
  });

  it('Infernus Squad has 2 types', () => {
    expect(describeTypes(find('space-marines.json', 'Infernus Squad'))).toEqual({ 'Infernus Marines': ['infernus-marines'], 'Infernus Sergeant': ['infernus-sergeant'] });
  });

  it('Sternguard Veteran Squad has the Veteran type (bolt rifle, special weapon, combi-weapon) and the Sergeant', () => {
    const expected = {
      'Sternguard Veteran': ['sternguard-veteran-w-bolt-rifle', 'sternguard-veteran-w-special-weapon', 'sternguard-veteran-w-combi-weapon'],
      'Sternguard Veteran Sergeant': ['sternguard-veteran-sergeant'],
    };
    expect(describeTypes(find('space-marines.json', 'Sternguard Veteran Squad'))).toEqual(expected);
    expect(describeTypes(find('black-templars.json', 'Sternguard Veteran Squad'))).toEqual(expected);
  });

  it('Battle Sisters Squad has the Sister Superior and one Battle Sister type of four groups', () => {
    expect(describeTypes(find('adepta-sororitas.json', 'Battle Sisters Squad'))).toEqual({
      'Sister Superior': ['sister-superior'],
      'Battle Sister': ['battle-sister', 'battle-sister-w-simulacrum-imperialis', 'battle-sister-w-special-or-heavy-weapon', 'battle-sister-w-special-weapon'],
    });
  });

  it('Terminator Assault Squad has 3 types, the two Assault Terminators named by their full group names', () => {
    expect(describeTypes(find('space-marines.json', 'Terminator Assault Squad'))).toEqual({
      'Assault Terminator w/ Thunder Hammer & Storm Shield': ['assault-terminator-w-thunder-hammer-storm-shield'],
      'Assault Terminator w/ Twin Lightning Claws': ['assault-terminator-w-twin-lightning-claws'],
      'Assault Terminator Sergeant': ['assault-terminator-sergeant'],
    });
  });

  it('Chaos Terminator Squad has the Chaos Terminator type of eight loadout groups and the Champion', () => {
    const types = describeTypes(find('chaos-space-marines.json', 'Chaos Terminator Squad'));
    expect(Object.keys(types)).toEqual(['Chaos Terminator', 'Terminator Champion']);
    expect(types['Chaos Terminator']).toHaveLength(8);
    expect(types['Terminator Champion']).toEqual(['terminator-champion']);
  });

  it('covers every datasheet of the override table', () => {
    expect(new Set(OVERRIDDEN.map(([, , id]) => id))).toEqual(new Set(Object.keys(MODEL_TYPE_OVERRIDES)));
  });

  it.each(OVERRIDDEN)('%s %s: every group the table lists is a type of its own, named after it', (file, name, datasheetId) => {
    const unit = find(file, name);
    const listed = (MODEL_TYPE_OVERRIDES[datasheetId].apart as string[][])[0];
    const all = groupsOf(unit);
    listed.forEach((id) => {
      const own = all.find((g) => g.id === id) as ModelGroup;
      expect(own).toBeDefined();
      expect(all.filter((g) => g.typeId === own.typeId)).toEqual([own]);
      expect(own.typeName).toBe(own.name);
    });
  });

  it('Cadian Command Squad has the Commander and four single veterans', () => {
    ['astra-militarum.json', 'genestealer-cults.json'].forEach((file) => {
      expect(describeTypes(find(file, 'Cadian Command Squad'))).toEqual({
        'Cadian Commander': ['cadian-commander'],
        'Cadian Veteran Guardsman w/ Regimental standard': ['cadian-veteran-guardsman-w-regimental-standard'],
        'Cadian Veteran Guardsman': ['cadian-veteran-guardsman'],
        'Cadian Veteran Guardsman w/ Master vox': ['cadian-veteran-guardsman-w-master-vox'],
        'Cadian Veteran Guardsman w/ Medi-pack': ['cadian-veteran-guardsman-w-medi-pack'],
      });
    });
  });

  it('Canoptek Tomb Crawlers stay one type: either model may take the swap', () => {
    expect(describeTypes(find('necrons.json', 'Canoptek Tomb Crawlers'))).toEqual({
      'Tomb Crawler': ['tomb-crawler-w-twin-gauss-reaper', 'tomb-crawler-w-twin-gauss-reaper-2'],
    });
  });

  it('merges R2 types (Sisters Novitiate Squad)', () => {
    expect(describeTypes(find('adepta-sororitas.json', 'Sisters Novitiate Squad'))['Sister Novitiate']).toHaveLength(5);
  });

  it('is what the rule gives when re-run on the committed groups (the profile name is not in the data)', () => {
    // The data holds no BSData profile names, so the profile is rebuilt from the group's stats with
    // an empty name. A unit whose groups include a loadout-named entry (rule 3) needs the profile
    // name to be named, so it is skipped. Everything else must reproduce the committed partition,
    // except the three units whose types hang on a profile name that the stats do not show
    // (design section 1.5: Custodian Guard's spear and shield variants, both Indomitor Kill Teams),
    // and Tri-lobe Vectors, whose three models are split apart so each has its own picks (20.10).
    const mismatches: string[] = [];
    units.forEach(({ file, unit }) => {
      const input: ModelTypeGroup[] = groupsOf(unit).map((g) => ({
        id: g.id,
        name: g.name,
        maxQuantity: g.maxQuantity,
        availableOptions: g.availableOptions,
        wargearNames: g.wargearNames,
        wargearGroups: g.wargearGroups,
        profile: { name: '', M: String(g.stats.movement), T: String(g.stats.toughness), SV: String(g.stats.save), W: String(g.stats.wounds), LD: String(g.stats.leadership), OC: String(g.stats.objectiveControl) },
      }));
      if (input.some((g) => isLoadoutNamed(g))) return;
      const datasheetId = OVERRIDDEN.find(([f, n]) => f === file && n === unit.name)?.[2] ?? 'none';
      const rerun = assignModelTypes(datasheetId, input, (unit.pointTiers ?? []).map((t) => t.composition));
      const key = (parts: string[][]): string => parts.map((p) => p.join(',')).sort().join('|');
      const committed = Array.from(typesIn(unit).values()).map((members) => members.map((m) => m.id));
      if (key(rerun.map((t) => t.groupIds)) !== key(committed)) mismatches.push(file + ' | ' + unit.name);
    });
    expect(mismatches).toEqual([
      'adeptus-custodes.json | Custodian Guard',
      'agents-of-the-imperium.json | Indomitor Kill Team [Legends]',
      'death-guard.json | Tri-lobe Vectors [Crucible]',
      'deathwatch.json | Indomitor Kill Team',
    ]);
  });
});
