import { describe, expect, it } from 'vitest';
import type { Unit } from '../types/army';
import { SUB_FACTIONS } from '../data/subFactions';
import { dedupeIdenticalDatasheets, withoutInPlayOnly } from './uniqueDatasheets';
import { SUPPORTED_FACTIONS } from './unitUtils';
import { createRealDataLoader, HAS_REAL_DATA } from './testRealData';

const real = createRealDataLoader();

const unit = (id: string, extra: Record<string, unknown> = {}): Unit =>
  ({
    id,
    name: 'Intercessors',
    faction: 'Space Marines',
    role: 'TROOPS',
    basePoints: 80,
    stats: {
      movement: 6,
      toughness: 4,
      save: '3+',
      wounds: 2,
      leadership: '6+',
      objectiveControl: 2,
    },
    options: [],
    weapons: [{ name: 'Bolt rifle', range: 24 }],
    abilities: [],
    ...extra,
  }) as unknown as Unit;

const ids = (units: Unit[]): string[] => units.map((u: Unit) => u.id);

describe.runIf(HAS_REAL_DATA)('dedupeIdenticalDatasheets, real data', () => {
  it('lists Space Wolves Wolf Guard Headtakers once, as the first id', async () => {
    const roster: Unit[] = await real.loadRoster('Space Wolves', '10th');
    expect(roster.filter((u: Unit) => u.name === 'Wolf Guard Headtakers')).toHaveLength(2);
    const picker: Unit[] = dedupeIdenticalDatasheets(roster);
    const headtakers: Unit[] = picker.filter((u: Unit) => u.name === 'Wolf Guard Headtakers');
    expect(ids(headtakers)).toEqual(['wolf-guard-headtakers']);
    expect(picker).toHaveLength(roster.length - 1);
    // the roster itself keeps both ids, so a saved army holding either still hydrates by id
    expect(roster.map((u: Unit) => u.id)).toContain('wolf-guard-headtakers-2');
  });

  it('keeps every other Space Wolves unit in roster order', async () => {
    const roster: Unit[] = await real.loadRoster('Space Wolves', '10th');
    expect(ids(dedupeIdenticalDatasheets(roster))).toEqual(
      ids(roster).filter((id: string) => id !== 'wolf-guard-headtakers-2')
    );
  });

  it('drops exactly that one unit across every roster (census)', async () => {
    const rosters: string[] = [...SUPPORTED_FACTIONS, ...Object.values(SUB_FACTIONS).flat()];
    expect(rosters).toHaveLength(34);
    const dropped: string[] = [];
    for (const roster of rosters) {
      const units: Unit[] = await real.loadRoster(roster, '10th');
      const picker: Unit[] = dedupeIdenticalDatasheets(units);
      const kept = new Set<Unit>(picker);
      units
        .filter((u: Unit) => !kept.has(u))
        .forEach((u: Unit) => dropped.push(`${roster}/${u.id}`));
    }
    expect(dropped).toEqual(['Space Wolves/wolf-guard-headtakers-2']);
  }, 60000);
});

describe('dedupeIdenticalDatasheets', () => {
  it('returns the same array and objects when nothing repeats', () => {
    const units: Unit[] = [
      unit('a', { name: 'A' }),
      unit('b', { name: 'B' }),
      unit('c', { name: 'C' }),
    ];
    const result: Unit[] = dedupeIdenticalDatasheets(units);
    expect(result).toBe(units);
    expect(result.every((u: Unit, i: number) => u === units[i])).toBe(true);
  });

  it('returns an empty list for an empty list', () => {
    expect(dedupeIdenticalDatasheets([])).toEqual([]);
  });

  it('keeps the first of two units that differ only in id, and keeps the order', () => {
    const units: Unit[] = [
      unit('x', { name: 'X' }),
      unit('a'),
      unit('y', { name: 'Y' }),
      unit('a-2'),
      unit('z', { name: 'Z' }),
    ];
    const result: Unit[] = dedupeIdenticalDatasheets(units);
    expect(ids(result)).toEqual(['x', 'a', 'y', 'z']);
    expect(result[1]).toBe(units[1]);
  });

  it('keeps the first of three identical units', () => {
    const units: Unit[] = [unit('a'), unit('a-2'), unit('a-3')];
    expect(ids(dedupeIdenticalDatasheets(units))).toEqual(['a']);
  });

  it('keeps one of each of two separate identical groups', () => {
    const units: Unit[] = [
      unit('a'),
      unit('b', { name: 'B' }),
      unit('a-2'),
      unit('b-2', { name: 'B' }),
    ];
    expect(ids(dedupeIdenticalDatasheets(units))).toEqual(['a', 'b']);
  });

  it('treats units that differ only in key order (at any depth) as identical', () => {
    const first: Unit = unit('a');
    const second: Unit = {
      weapons: [{ range: 24, name: 'Bolt rifle' }],
      stats: {
        objectiveControl: 2,
        leadership: '6+',
        wounds: 2,
        save: '3+',
        toughness: 4,
        movement: 6,
      },
      abilities: [],
      options: [],
      basePoints: 80,
      role: 'TROOPS',
      faction: 'Space Marines',
      name: 'Intercessors',
      id: 'a-2',
    } as unknown as Unit;
    expect(ids(dedupeIdenticalDatasheets([first, second]))).toEqual(['a']);
  });

  it('keeps both when any field other than id differs', () => {
    const differing: Record<string, unknown>[] = [
      { name: 'Intercessors II' },
      { basePoints: 85 },
      { role: 'ELITES' },
      { faction: 'Blood Angels' },
      { weapons: [{ name: 'Bolt rifle', range: 30 }] },
      { weapons: [] },
      {
        stats: {
          movement: 6,
          toughness: 4,
          save: '3+',
          wounds: 3,
          leadership: '6+',
          objectiveControl: 2,
        },
      },
      { typeId: 'x' },
      { extra: true },
    ];
    for (const change of differing) {
      const result: Unit[] = dedupeIdenticalDatasheets([unit('a'), unit('b', change)]);
      expect(ids(result), JSON.stringify(change)).toEqual(['a', 'b']);
    }
  });

  it('tells apart values that look alike: 1 and "1", null and a missing key, array order', () => {
    expect(ids(dedupeIdenticalDatasheets([unit('a', { v: 1 }), unit('b', { v: '1' })]))).toEqual([
      'a',
      'b',
    ]);
    expect(ids(dedupeIdenticalDatasheets([unit('a', { v: null }), unit('b')]))).toEqual(['a', 'b']);
    expect(
      ids(dedupeIdenticalDatasheets([unit('a', { v: [1, 2] }), unit('b', { v: [2, 1] })]))
    ).toEqual(['a', 'b']);
    expect(
      ids(dedupeIdenticalDatasheets([unit('a', { v: Number.NaN }), unit('b', { v: null })]))
    ).toEqual(['a', 'b']);
  });

  it('compares nested ids: only the unit-level id is ignored', () => {
    const a: Unit = unit('a', { modelGroups: [{ id: 'g1' }] });
    const b: Unit = unit('b', { modelGroups: [{ id: 'g2' }] });
    expect(ids(dedupeIdenticalDatasheets([a, b]))).toEqual(['a', 'b']);
  });

  it('does not change the input list', () => {
    const units: Unit[] = [unit('a'), unit('a-2')];
    dedupeIdenticalDatasheets(units);
    expect(ids(units)).toEqual(['a', 'a-2']);
  });
});

describe('dedupeIdenticalDatasheets, hostile input', () => {
  it('does not throw for a unit with no id, and still collapses two such twins', () => {
    const noId = (): Unit => {
      const { id: _id, ...rest } = unit('a');
      void _id;
      return rest as unknown as Unit;
    };
    expect(() => dedupeIdenticalDatasheets([noId(), noId()])).not.toThrow();
    expect(dedupeIdenticalDatasheets([noId(), noId()])).toHaveLength(1);
    expect(dedupeIdenticalDatasheets([noId(), unit('a')])).toHaveLength(1);
  });

  it('treats own __proto__ and constructor keys as plain data', () => {
    const parse = (id: string, text: string): Unit => ({ id, ...JSON.parse(text) }) as Unit;
    const a: Unit = parse('a', '{"__proto__":{"x":1},"constructor":{"y":2},"prototype":3}');
    const b: Unit = parse('b', '{"__proto__":{"x":1},"constructor":{"y":2},"prototype":3}');
    const c: Unit = parse('c', '{"__proto__":{"x":2},"constructor":{"y":2},"prototype":3}');
    const d: Unit = parse('d', '{"constructor":{"y":2},"prototype":3}');
    expect(Object.keys(a)).toContain('__proto__');
    expect(ids(dedupeIdenticalDatasheets([a, b, c, d]))).toEqual(['a', 'c', 'd']);
    // nothing leaked onto Object.prototype
    expect(({} as Record<string, unknown>).x).toBeUndefined();
  });

  it('a unit whose id is a prototype-looking name is an ordinary id', () => {
    const units: Unit[] = [unit('__proto__'), unit('constructor'), unit('toString')];
    expect(ids(dedupeIdenticalDatasheets(units))).toEqual(['__proto__']);
  });

  it('keeps null, non-object and array entries without throwing', () => {
    const junk: unknown[] = [null, undefined, 7, 'text', [], [1, 2], [1, 2], null];
    const units: Unit[] = [unit('a'), ...(junk as Unit[]), unit('a-2')];
    let result: Unit[] = [];
    expect(() => {
      result = dedupeIdenticalDatasheets(units);
    }).not.toThrow();
    // every junk entry stays; only the real twin goes
    expect(result).toHaveLength(units.length - 1);
    expect(result[0].id).toBe('a');
  });

  it('keeps a unit with a cyclic reference instead of looping', () => {
    const a: Record<string, unknown> = { id: 'a', name: 'Loop' };
    a.self = a;
    const b: Record<string, unknown> = { id: 'b', name: 'Loop' };
    b.self = b;
    expect(dedupeIdenticalDatasheets([a as unknown as Unit, b as unknown as Unit])).toHaveLength(2);
  });

  it('keeps a unit nested deeper than the limit instead of overflowing the stack', () => {
    const deep = (): Record<string, unknown> => {
      let node: Record<string, unknown> = {};
      for (let i = 0; i < 5000; i += 1) node = { node };
      return node;
    };
    const units: Unit[] = [unit('a', { deep: deep() }), unit('b', { deep: deep() })];
    expect(() => dedupeIdenticalDatasheets(units)).not.toThrow();
    expect(dedupeIdenticalDatasheets(units)).toHaveLength(2);
  });

  it('handles a few thousand units quickly', () => {
    const units: Unit[] = Array.from({ length: 3000 }, (_: unknown, i: number) =>
      unit(`u${i}`, { name: `Unit ${i % 1500}` })
    );
    const started: number = Date.now();
    const result: Unit[] = dedupeIdenticalDatasheets(units);
    expect(result).toHaveLength(1500);
    expect(Date.now() - started).toBeLessThan(2000);
  });
});

describe('withoutInPlayOnly', () => {
  it('leaves out a datasheet flagged true', () => {
    const units = [unit('a'), unit('spore', { inPlayOnly: true }), unit('b')];
    expect(ids(withoutInPlayOnly(units))).toEqual(['a', 'b']);
  });

  it('offers a unit whose flag is false, absent or odd', () => {
    const units = [
      unit('no', { inPlayOnly: false }),
      unit('none'),
      unit('text', { inPlayOnly: 'true' }),
      unit('one', { inPlayOnly: 1 }),
      unit('nothing', { inPlayOnly: null }),
    ];
    expect(withoutInPlayOnly(units)).toBe(units);
  });

  it('does not change its input, and survives odd entries', () => {
    const odd = null as unknown as Unit;
    const units = [unit('a'), odd, unit('spore', { inPlayOnly: true })];
    const before = units.slice();
    expect(withoutInPlayOnly(units)).toEqual([before[0], odd]);
    expect(units).toEqual(before);
  });

  it('leaves the dedupe of the other units as it was', () => {
    const units = [
      unit('a'),
      unit('a-2'),
      unit('spore', { inPlayOnly: true }),
      unit('b', { basePoints: 90 }),
    ];
    expect(ids(withoutInPlayOnly(dedupeIdenticalDatasheets(units)))).toEqual(['a', 'b']);
  });
});
