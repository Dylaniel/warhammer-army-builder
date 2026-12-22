import { describe, it, expect } from 'vitest';
import type { Army } from '../types/army';
import { ARMIES_SCHEMA_VERSION, ARMIES_V2_KEY } from '../types/storedArmy';
import type { StoredArmiesEnvelope, StoredArmy, StoredUnit } from '../types/storedArmy';
import { assignArmyIds } from './storedArmies';
import {
  newShapeContext,
  parseStoredEnvelope,
  readStoredEnvelope,
  sanitizeArmySource,
  sanitizeStoredArmies,
  sanitizeStoredArmy,
  sanitizeStoredUnit,
} from './storedArmyShape';
import type { ShapeContext, StoredEnvelopeResult } from './storedArmyShape';
import { toStoredArmy, toStoredUnit } from './storedArmyHydration';
import { createArmyUnit } from './unitUtils';
import { fakeEleventhEdition } from './testEditions';

const unit = (overrides: Record<string, unknown> = {}): Record<string, unknown> => ({
  instanceId: 'u-1',
  datasheetId: 'boyz',
  roster: 'Orks',
  name: 'Boyz',
  ...overrides,
});

const army = (overrides: Record<string, unknown> = {}): Record<string, unknown> => ({
  id: 'army-1',
  armyName: 'Waaagh',
  faction: 'Orks',
  detachment: 'War Horde',
  points: 2000,
  characters: [],
  battleline: [unit()],
  dedicatedTransports: [],
  otherDatasheets: [],
  alliedUnits: [],
  ...overrides,
});

const envelope = (armies: unknown, schemaVersion: unknown = 2): string =>
  JSON.stringify({ schemaVersion, armies });

const okArmies = (result: StoredEnvelopeResult): StoredArmy[] => {
  if (result.status !== 'ok') throw new Error(`expected ok, got ${result.status}`);
  return result.armies;
};

describe('real-shaped stored data is not lossy on read (task 6.19e quantity rule)', () => {
  it('a unit made by createArmyUnit (quantity 1) and one with no quantity read back unchanged', () => {
    const sheet = {
      id: 'boyz',
      name: 'Boyz',
      faction: 'Orks',
      role: 'TROOPS',
      basePoints: 80,
      stats: {
        movement: 6,
        toughness: 5,
        save: '5+',
        wounds: 1,
        leadership: '7+',
        objectiveControl: 2,
      },
      options: [],
      weapons: [],
      abilities: [],
    } as unknown as Parameters<typeof createArmyUnit>[0];
    const made = createArmyUnit(sheet);
    expect(made.quantity).toBe(1);
    const withoutQuantity = { ...made, quantity: undefined };
    for (const real of [made, withoutQuantity]) {
      const ctx: ShapeContext = newShapeContext();
      expect(sanitizeStoredUnit(toStoredUnit(real), ctx)).toEqual(toStoredUnit(real));
      expect(ctx.lossy).toBe(0);
      expect(ctx.warnings).toEqual([]);
    }
  });
});

describe('constants', () => {
  it('names the v2 key and version', () => {
    expect(ARMIES_V2_KEY).toBe('armies-v2');
    expect(ARMIES_SCHEMA_VERSION).toBe(6);
  });
});

describe('sanitizeStoredUnit', () => {
  const run = (value: unknown): { unit: StoredUnit | null; ctx: ShapeContext } => {
    const ctx: ShapeContext = newShapeContext();
    return { unit: sanitizeStoredUnit(value, ctx), ctx };
  };

  it('keeps a well-formed unit exactly, without loss', () => {
    const full: StoredUnit = {
      instanceId: 'u-1',
      datasheetId: 'boyz',
      roster: 'Orks',
      name: 'Boyz',
      composition: { boy: 9, boss: 1 },
      selectedOptions: ['a', 'b'],
      quantity: 3,
      isWarlord: true,
    };
    const { unit: out, ctx } = run(full);
    expect(out).toEqual(full);
    expect(ctx).toEqual({ warnings: [], lossy: 0 });
    expect(run(unit()).unit).toEqual(unit());
  });

  it('returns null for anything without the four reference strings', () => {
    for (const bad of [
      null,
      undefined,
      7,
      'unit',
      [],
      {},
      unit({ instanceId: 5 }),
      unit({ instanceId: '  ' }),
      unit({ datasheetId: undefined }),
      unit({ roster: null }),
      unit({ name: 3 }),
    ]) {
      expect(run(bad).unit, JSON.stringify(bad)).toBeNull();
    }
  });

  it('keeps a unit with no roster, which means the army’s own (task 15.10)', () => {
    const { roster: _r, ...bare } = unit();
    void _r;
    const { unit: out, ctx } = run(bare);
    expect(out).toEqual(bare);
    expect('roster' in (out as StoredUnit)).toBe(false);
    expect(ctx.lossy).toBe(0);
  });

  it('rejects a roster that is present but not a string', () => {
    for (const roster of [null, 0, false, ['Orks'], { name: 'Orks' }]) {
      expect(run(unit({ roster })).unit, JSON.stringify(roster)).toBeNull();
    }
  });

  it('canonicalises empty selected options silently, and counts a wrong type', () => {
    const empty = run(unit({ selectedOptions: [] }));
    expect(empty.unit).toEqual(unit());
    expect(empty.ctx.lossy).toBe(0);
    for (const selectedOptions of ['a', null, 3, {}]) {
      expect(run(unit({ selectedOptions })).ctx.lossy, JSON.stringify(selectedOptions)).toBe(1);
    }
    // Nothing usable is left: the loss is counted and the field is left out.
    const junk = run(unit({ selectedOptions: [1, null] }));
    expect(junk.unit).toEqual(unit());
    expect(junk.ctx.lossy).toBe(1);
  });

  it('keeps __proto__ as a roster or an id as plain text', () => {
    const { unit: out, ctx } = run(unit({ roster: '__proto__', instanceId: '__proto__' }));
    expect(out).toMatchObject({ roster: '__proto__', instanceId: '__proto__' });
    expect(Object.getPrototypeOf(out)).toBe(Object.prototype);
    expect(ctx.lossy).toBe(0);
  });

  it('treats an empty roster as a string, not a malformed unit', () => {
    expect(run(unit({ roster: '' })).unit).not.toBeNull();
  });

  it('rejects a blank datasheet id as malformed (task 6.19d review finding)', () => {
    // A blank id would make `toStoredUnit` guess one from the instance id, so a stub keeping the
    // unit could not give its stored record back byte for byte.
    for (const blank of ['', '   ', '\t']) {
      expect(run(unit({ datasheetId: blank })).unit, JSON.stringify(blank)).toBeNull();
    }
    const ctx: ShapeContext = newShapeContext();
    const dropped = sanitizeStoredArmy(
      army({ battleline: [unit({ datasheetId: '' }), unit({ instanceId: 'u-2' })] }),
      0,
      ctx
    );
    expect(dropped?.battleline.map((u) => u.instanceId)).toEqual(['u-2']);
    expect(ctx.lossy).toBe(1);
  });

  it('does not silently ignore a __proto__ composition key: it is dropped and counted', () => {
    // JSON.parse makes `__proto__` an own key; assigning it on a plain object does nothing.
    const hostile: unknown = JSON.parse(
      '{"instanceId":"u","datasheetId":"d","roster":"r","name":"n","composition":{"__proto__":3,"boy":5}}'
    );
    const { unit: out, ctx } = run(hostile);
    expect(out?.composition).toEqual({ boy: 5 });
    expect(Object.keys(out?.composition ?? {})).toEqual(['boy']);
    expect(Object.getPrototypeOf(out?.composition)).toBe(Object.prototype);
    expect(ctx.lossy).toBe(1);
    expect(ctx.warnings.join(' ')).toContain('invalid model count');
  });

  it('keeps a whole quantity above 1 and counts nothing as lossy (task 6.19e)', () => {
    for (const quantity of [2, 3, 50]) {
      const { unit: out, ctx } = run(unit({ quantity }));
      expect(out).toEqual(unit({ quantity }));
      expect(ctx.lossy).toBe(0);
    }
  });

  it('canonicalises quantity 1 and isWarlord false silently', () => {
    const { unit: out, ctx } = run(unit({ quantity: 1, isWarlord: false }));
    expect(out).toEqual(unit());
    expect(ctx.lossy).toBe(0);
  });

  it('drops bad optional fields and counts each unit with a problem as lossy', () => {
    const cases: [Record<string, unknown>, Record<string, unknown>][] = [
      [{ composition: 'x' }, {}],
      [{ composition: { a: 1, b: 'two', c: -1, d: null } }, { composition: { a: 1 } }],
      [{ selectedOptions: 'x' }, {}],
      [{ selectedOptions: ['a', 2, null, 'b'] }, { selectedOptions: ['a', 'b'] }],
      [{ quantity: 'many' }, {}],
      [{ quantity: null }, {}],
      [{ quantity: 0 }, {}],
      [{ quantity: -1 }, {}],
      [{ quantity: 2.5 }, {}],
      [{ quantity: 1e300 }, {}],
      [{ quantity: '2' }, {}],
      [{ isWarlord: 'yes' }, {}],
    ];
    for (const [input, expected] of cases) {
      const { unit: out, ctx } = run(unit(input));
      expect(out, JSON.stringify(input)).toEqual(unit(expected));
      expect(ctx.lossy, JSON.stringify(input)).toBeGreaterThan(0);
      expect(ctx.warnings.length).toBe(ctx.lossy);
    }
  });

  it('drops unknown fields and counts them as lossy (the choice made in 6.19c)', () => {
    const { unit: out, ctx } = run(unit({ totalPoints: 999, modelGroups: {}, enhancement: 'x' }));
    expect(out).toEqual(unit());
    expect(ctx.lossy).toBe(1);
    expect(ctx.warnings[0]).toContain('totalPoints');
    expect(ctx.warnings[0]).toContain('enhancement');
  });

  it('is not fooled by a hostile __proto__ key', () => {
    const hostile: unknown = JSON.parse(
      '{"instanceId":"u","datasheetId":"d","roster":"r","name":"n","__proto__":{"polluted":true}}'
    );
    const { unit: out } = run(hostile);
    expect(out).toEqual({ instanceId: 'u', datasheetId: 'd', roster: 'r', name: 'n' });
    expect(({} as Record<string, unknown>).polluted).toBeUndefined();
    expect((out as unknown as Record<string, unknown>).polluted).toBeUndefined();
  });
});

describe('sanitizeStoredArmy', () => {
  const run = (value: unknown): { army: StoredArmy | null; ctx: ShapeContext } => {
    const ctx: ShapeContext = newShapeContext();
    return { army: sanitizeStoredArmy(value, 0, ctx), ctx };
  };

  it('keeps a well-formed army without loss', () => {
    const { army: out, ctx } = run(army());
    expect(out).toEqual({ ...army(), edition: '10th' });
    expect(ctx.lossy).toBe(0);
  });

  it('drops an entry without armyName and faction strings', () => {
    for (const bad of [null, 'a', [], {}, army({ armyName: 5 }), army({ faction: undefined })]) {
      const { army: out, ctx } = run(bad);
      expect(out).toBeNull();
      expect(ctx.lossy).toBe(1);
    }
  });

  it('validates army fields: detachment defaults silently, points with a loss', () => {
    // detachment defaults silently, points defaults with a loss
    const quiet = run(army({ detachment: undefined }));
    expect(quiet.army?.detachment).toBe('');
    expect(quiet.ctx.lossy).toBe(0);
    for (const points of [undefined, -1, NaN, 'lots', Infinity]) {
      const { army: out, ctx } = run(army({ points }));
      expect(out?.points).toBe(0);
      expect(ctx.lossy).toBe(1);
    }
    expect(run(army({ points: 0 })).army?.points).toBe(0);
    expect(run(army({ points: 0 })).ctx.lossy).toBe(0);
  });

  it('keeps a valid subFaction and drops an invalid or foreign one with a loss', () => {
    const good = run(army({ faction: 'Space Marines', subFaction: 'Blood Angels' }));
    expect(good.army?.subFaction).toBe('Blood Angels');
    expect(good.ctx.lossy).toBe(0);
    for (const subFaction of ['Blood Angels', 7, null]) {
      const { army: out, ctx } = run(army({ subFaction }));
      expect(out && 'subFaction' in out).toBe(false);
      expect(ctx.lossy).toBe(1);
    }
  });

  it('keeps unknown army fields (persistence rule)', () => {
    const { army: out, ctx } = run(army({ notes: 'hello', nested: { a: [1] } }));
    expect((out as unknown as Record<string, unknown>).notes).toBe('hello');
    expect((out as unknown as Record<string, unknown>).nested).toEqual({ a: [1] });
    expect(ctx.lossy).toBe(0);
  });

  it('drops malformed units and counts each one; a category that is not a list is emptied', () => {
    const { army: out, ctx } = run(
      army({
        characters: [unit(), null, 'x', { instanceId: 'only' }, unit({ instanceId: 'u-2' })],
        battleline: 'nope',
        otherDatasheets: undefined,
      })
    );
    expect(out?.characters.map((u: StoredUnit) => u.instanceId)).toEqual(['u-1', 'u-2']);
    expect(out?.battleline).toEqual([]);
    expect(out?.otherDatasheets).toEqual([]);
    // three dropped units plus one category replaced
    expect(ctx.lossy).toBe(3 + 1);
  });

  it('leaves a usable id and marks anything else with an empty id', () => {
    expect(run(army({ id: 'keep-me' })).army?.id).toBe('keep-me');
    for (const id of [undefined, '', '   ', 5, null]) {
      const { army: out, ctx } = run(army({ id }));
      expect(out?.id).toBe('');
      expect(ctx.lossy).toBe(0);
    }
  });
});

describe('sanitizeStoredArmies and army ids', () => {
  it('without an id function keeps ids as stored', () => {
    const result = sanitizeStoredArmies([army({ id: 'a' }), army({ id: 'a' }), army({ id: '' })]);
    expect(result.armies.map((a: StoredArmy) => a.id)).toEqual(['a', 'a', '']);
  });

  it('repairs ids with assignArmyIds, which stays the single implementation', () => {
    const entries: unknown[] = [
      army({ id: 'a' }),
      null,
      army({ id: 'a' }),
      army({ id: undefined }),
      army({ id: 'legacy-2' }),
    ];
    const result = sanitizeStoredArmies(entries, assignArmyIds);
    // the null entry still uses up index 1, a duplicate becomes legacy-<its index>
    expect(result.armies.map((a: StoredArmy) => a.id)).toEqual([
      'a',
      'legacy-2-2',
      'legacy-3',
      'legacy-2',
    ]);
    expect(result.lossy).toBe(1);
  });
});

describe('parseStoredEnvelope', () => {
  it('reads an envelope of the current version', () => {
    const result: StoredEnvelopeResult = parseStoredEnvelope(envelope([army()]));
    expect(result.status).toBe('ok');
    expect(okArmies(result)).toEqual([{ ...army(), edition: '10th' }]);
    if (result.status === 'ok') expect(result.lossy).toBe(0);
  });

  it('accepts an older or equal version and an empty list', () => {
    expect(okArmies(parseStoredEnvelope(envelope([], 1)))).toEqual([]);
    expect(okArmies(parseStoredEnvelope(envelope([army()], ARMIES_SCHEMA_VERSION)))).toHaveLength(
      1
    );
  });

  it('reports a newer version without parsing anything', () => {
    for (const version of [7, 99, 1_000_000]) {
      expect(parseStoredEnvelope(envelope([army()], version))).toEqual({
        status: 'newer',
        schemaVersion: version,
      });
    }
    // even when the rest of the record is something this build could not read
    expect(parseStoredEnvelope(envelope({ shape: 'unknown' }, 99))).toEqual({
      status: 'newer',
      schemaVersion: 99,
    });
    expect(parseStoredEnvelope(JSON.stringify({ schemaVersion: 99 })).status).toBe('newer');
  });

  it('reports junk as unreadable', () => {
    const junk: string[] = [
      '',
      'not json',
      '{"schemaVersion": 2',
      'null',
      '[]',
      '[1,2]',
      '"armies"',
      '42',
      '{}',
      JSON.stringify({ armies: [army()] }),
      envelope([army()], '2'),
      envelope([army()], 0),
      envelope([army()], -3),
      envelope([army()], 1.5),
      envelope([army()], null),
      envelope({ not: 'a list' }),
      envelope('text'),
      JSON.stringify({ schemaVersion: 2 }),
    ];
    for (const text of junk) {
      const result: StoredEnvelopeResult = parseStoredEnvelope(text);
      expect(result.status, text).toBe('unreadable');
      if (result.status === 'unreadable') expect(result.warnings.length).toBeGreaterThan(0);
    }
  });

  it('drops and counts what it cannot use while keeping the rest', () => {
    const result = parseStoredEnvelope(
      envelope([army(), 'junk', army({ id: 'b', battleline: [unit(), {}] })])
    );
    expect(result.status).toBe('ok');
    if (result.status !== 'ok') return;
    expect(result.armies.map((a: StoredArmy) => a.id)).toEqual(['army-1', 'b']);
    expect(result.armies[1].battleline).toHaveLength(1);
    expect(result.lossy).toBe(2);
    expect(result.warnings).toHaveLength(2);
  });

  it('passes the id function through', () => {
    const result = parseStoredEnvelope(envelope([army({ id: undefined })]), assignArmyIds);
    expect(okArmies(result)[0].id).toBe('legacy-0');
  });

  it('reads an already parsed value too', () => {
    const value: StoredArmiesEnvelope = { schemaVersion: 2, armies: [] };
    expect(readStoredEnvelope(value)).toMatchObject({ status: 'ok', armies: [], lossy: 0 });
    expect(readStoredEnvelope(undefined).status).toBe('unreadable');
  });

  it('never throws on hostile text', () => {
    const nasty: string[] = [
      '{"schemaVersion":2,"armies":[{"armyName":"a","faction":"f","characters":[null,[],{"instanceId":{}}]}]}',
      '{"schemaVersion":2,"armies":[{"__proto__":{"x":1},"armyName":"a","faction":"f"}]}',
      '{"schemaVersion":2,"armies":[[[[]]]]}',
    ];
    for (const text of nasty) expect(() => parseStoredEnvelope(text)).not.toThrow();
    expect(({} as Record<string, unknown>).x).toBeUndefined();
  });
});

describe('the sanitizer on what toStoredArmy writes', () => {
  it('reads it back unchanged with no loss', () => {
    const base = { ...army(), edition: '10th' } as unknown as Army;
    const sheet = {
      id: 'boyz',
      name: 'Boyz',
      faction: 'Orks',
      role: 'TROOPS',
      basePoints: 80,
      stats: {
        movement: 6,
        toughness: 5,
        save: '5+',
        wounds: 1,
        leadership: '7+',
        objectiveControl: 2,
      },
      options: [{ id: 'o', name: 'O', points: 5 }],
      weapons: [],
      abilities: [],
    } as unknown as Parameters<typeof createArmyUnit>[0];
    const made = { ...createArmyUnit(sheet, ['o']), isWarlord: true, quantity: 2 };
    const stored: StoredArmy = toStoredArmy({
      ...base,
      battleline: [made],
      characters: [],
      notes: 'x',
    } as Army);
    const text: string = JSON.stringify({ schemaVersion: 2, armies: [stored] });
    const result = parseStoredEnvelope(text);
    expect(okArmies(result)).toEqual([stored]);
    if (result.status === 'ok') expect(result.lossy).toBe(0);
    // and a single unit
    const ctx: ShapeContext = newShapeContext();
    expect(sanitizeStoredUnit(toStoredUnit(made), ctx)).toEqual(toStoredUnit(made));
    expect(ctx.lossy).toBe(0);
  });
});

describe('stored wargear (task 6.9b)', () => {
  const run = (value: unknown): { unit: StoredUnit | null; ctx: ShapeContext } => {
    const ctx: ShapeContext = newShapeContext();
    return { unit: sanitizeStoredUnit(value, ctx), ctx };
  };

  it('keeps well-formed wargear exactly, without loss', () => {
    const wargear = { sergeant: { 'weapon-option-combi-weapon': 1 }, boys: { a: 2, b: 7 } };
    const { unit: out, ctx } = run(unit({ wargear }));
    expect(out?.wargear).toEqual(wargear);
    expect(ctx).toEqual({ warnings: [], lossy: 0 });
  });

  it('is not part of a unit that has none', () => {
    expect('wargear' in (run(unit()).unit as StoredUnit)).toBe(false);
  });

  it('drops negative, fractional, NaN, non-number and huge counts, and counts them as lossy', () => {
    const { unit: out, ctx } = run(
      unit({
        wargear: {
          g: { neg: -1, frac: 1.5, str: '2', nul: null, huge: 1e300, inf: 1e999, ok: 3 },
        },
      })
    );
    expect(out?.wargear).toEqual({ g: { ok: 3 } });
    expect(ctx.lossy).toBe(1);
    expect(ctx.warnings).toEqual(['Unit "Boyz": dropped 6 invalid wargear count(s).']);
  });

  it('treats a count of 0, and the empty records it leaves, as absent without a loss', () => {
    const { unit: out, ctx } = run(unit({ wargear: { g: { a: 0 }, h: {} } }));
    expect(out).toEqual(unit());
    expect(ctx.lossy).toBe(0);
  });

  it('drops a group that is not a record, and wargear that is not a record', () => {
    const inner = run(unit({ wargear: { g: 3, h: [1], k: { a: 1 } } }));
    expect(inner.unit?.wargear).toEqual({ k: { a: 1 } });
    expect(inner.ctx.lossy).toBe(1);
    for (const bad of [5, 'x', [], [{ a: { b: 1 } }], null, true]) {
      const { unit: out, ctx } = run(unit({ wargear: bad }));
      expect(out, JSON.stringify(bad)).toEqual(unit());
      expect(ctx.lossy, JSON.stringify(bad)).toBe(1);
      expect(ctx.warnings[0]).toContain('wargear was not a record');
    }
  });

  it('is not fooled by __proto__, constructor and other hostile keys', () => {
    const hostile: unknown = JSON.parse(
      '{"instanceId":"u","datasheetId":"d","roster":"r","name":"n","wargear":{"__proto__":{"polluted":1},"constructor":{"prototype":2,"__proto__":3},"toString":{"hasOwnProperty":1}}}'
    );
    const { unit: out, ctx } = run(hostile);
    expect(({} as Record<string, unknown>).polluted).toBeUndefined();
    expect(Object.getPrototypeOf(out?.wargear)).toBe(Object.prototype);
    expect(Object.keys(out?.wargear ?? {}).sort()).toEqual(['constructor', 'toString']);
    expect(out?.wargear?.constructor).toEqual({ prototype: 2 });
    expect(out?.wargear?.toString).toEqual({ hasOwnProperty: 1 });
    expect(ctx.lossy).toBe(1);
  });

  it('reads the same wargear back from what toStoredUnit writes', () => {
    const made = {
      ...createArmyUnit({
        id: 'boyz',
        name: 'Boyz',
        faction: 'Orks',
        role: 'TROOPS',
        basePoints: 80,
        stats: {
          movement: 6,
          toughness: 5,
          save: '5+',
          wounds: 1,
          leadership: '7+',
          objectiveControl: 2,
        },
        options: [],
        weapons: [],
        abilities: [],
      }),
      wargear: { boy: { choppa: 2 }, zero: { x: 0 }, bad: { y: -1 } },
    };
    const stored = toStoredUnit(made);
    expect(stored.wargear).toEqual({ boy: { choppa: 2 } });
    const ctx: ShapeContext = newShapeContext();
    expect(sanitizeStoredUnit(stored, ctx)).toEqual(stored);
    expect(ctx.lossy).toBe(0);
  });

  it('parses a version 2 envelope as it is and a version 3 one with its wargear', () => {
    const v2 = okArmies(parseStoredEnvelope(envelope([army()], 2)));
    expect(v2[0].battleline[0]).toEqual(unit());
    const v3 = okArmies(
      parseStoredEnvelope(envelope([army({ battleline: [unit({ wargear: { g: { a: 1 } } })] })], 3))
    );
    expect(v3[0].battleline[0].wargear).toEqual({ g: { a: 1 } });
  });

  it('refuses version 7 as newer, so an older build never drops the choices', () => {
    expect(parseStoredEnvelope(envelope([army()], 7))).toEqual({
      status: 'newer',
      schemaVersion: 7,
    });
  });
});

describe('army source (task 9.01)', () => {
  it('sanitizeArmySource trims strings, silently omits blank, and flags non-strings invalid', () => {
    expect(sanitizeArmySource(undefined)).toEqual({ source: undefined, invalid: false });
    expect(sanitizeArmySource('')).toEqual({ source: undefined, invalid: false });
    expect(sanitizeArmySource('   \t ')).toEqual({ source: undefined, invalid: false });
    expect(sanitizeArmySource('  Alice @ LVO  ')).toEqual({
      source: 'Alice @ LVO',
      invalid: false,
    });
    for (const bad of [null, 42, true, [], {}]) {
      expect(sanitizeArmySource(bad)).toEqual({ source: undefined, invalid: true });
    }
  });

  it('sanitizeStoredArmy trims source, omits blank silently, and drops non-string as lossy', () => {
    const keptCtx = newShapeContext();
    const kept = sanitizeStoredArmy(army({ source: '  Alice  ' }), 0, keptCtx);
    expect(kept?.source).toBe('Alice');
    expect(keptCtx.lossy).toBe(0);

    for (const blank of [undefined, '', '   ']) {
      const ctx = newShapeContext();
      const out = sanitizeStoredArmy(army({ source: blank }), 0, ctx);
      expect(out !== null && 'source' in out).toBe(false);
      expect(ctx.lossy).toBe(0);
    }

    for (const bad of [null, 123, false, [], {}]) {
      const ctx = newShapeContext();
      const out = sanitizeStoredArmy(army({ source: bad }), 0, ctx);
      expect(out !== null && 'source' in out).toBe(false);
      expect(ctx.lossy).toBe(1);
      expect(ctx.warnings[0]).toContain('invalid source dropped');
    }
  });

  it('reads a v3 envelope losslessly, a v4 envelope with source, and refuses v7 as newer', () => {
    const v3 = parseStoredEnvelope(envelope([army()], 3));
    expect(v3.status).toBe('ok');
    if (v3.status === 'ok') {
      expect(v3.lossy).toBe(0);
      expect('source' in v3.armies[0]).toBe(false);
    }

    const v4 = parseStoredEnvelope(envelope([army({ source: 'Grand Tournament' })], 4));
    expect(v4.status).toBe('ok');
    if (v4.status === 'ok') {
      expect(v4.lossy).toBe(0);
      expect(v4.armies[0].source).toBe('Grand Tournament');
    }

    expect(parseStoredEnvelope(envelope([army()], 7))).toEqual({
      status: 'newer',
      schemaVersion: 7,
    });
  });

  it('round-trips through toStoredArmy cleanly with and without source', () => {
    const base = {
      ...army(),
      edition: '10th',
      characters: [],
      battleline: [],
    } as unknown as Army;
    const withSource = toStoredArmy({ ...base, source: '  Bob  ' });
    expect(withSource.source).toBe('Bob');
    const blankSource = toStoredArmy({ ...base, source: '   ' });
    expect('source' in blankSource).toBe(false);

    const parsed = parseStoredEnvelope(
      JSON.stringify({ schemaVersion: ARMIES_SCHEMA_VERSION, armies: [withSource, blankSource] })
    );
    expect(okArmies(parsed)).toEqual([withSource, blankSource]);
    if (parsed.status === 'ok') expect(parsed.lossy).toBe(0);
  });
});

describe('the stored army edition (schema version 6, task 11.02)', () => {
  const run = (value: unknown): { army: StoredArmy | null; ctx: ShapeContext } => {
    const ctx: ShapeContext = newShapeContext();
    return { army: sanitizeStoredArmy(value, 0, ctx), ctx };
  };

  it('reads a missing edition as 10th, silently', () => {
    const { army: out, ctx } = run(army());
    expect(out?.edition).toBe('10th');
    expect(ctx).toEqual({ warnings: [], lossy: 0 });
  });

  it.each(['10th', '11th'])('keeps %s', (edition) => {
    const { army: out, ctx } = run(army({ edition }));
    expect(out?.edition).toBe(edition);
    expect(ctx.lossy).toBe(0);
  });

  it.each<unknown>(['9th', 12, null, '10TH', '', ' 11th', true, {}, ['11th'], '__proto__'])(
    'keeps an army with edition %j as 10th, counted as lossy',
    (edition) => {
      const { army: out, ctx } = run(army({ edition }));
      expect(out?.edition).toBe('10th');
      expect(out?.battleline).toHaveLength(1);
      expect(ctx.lossy).toBe(1);
      expect(ctx.warnings).toEqual(['Army "Waaagh": invalid edition dropped.']);
    }
  );

  it.each([1, 2, 3, 4, 5])('reads a version %i envelope as 10th with nothing lossy', (version) => {
    const result = parseStoredEnvelope(envelope([army()], version));
    expect(result).toMatchObject({ status: 'ok', lossy: 0, warnings: [] });
    expect(okArmies(result)[0].edition).toBe('10th');
  });

  const chapterArmy = (edition: string, subFaction: string): Record<string, unknown> =>
    army({ faction: 'Space Marines', edition, subFaction });

  it('keeps any chapter of an 11th army while there is no 11th data to judge it by', () => {
    for (const chapter of ['Blood Angels', 'A Chapter Nobody Has Yet']) {
      const { army: out, ctx } = run(chapterArmy('11th', chapter));
      expect(out?.subFaction).toBe(chapter);
      expect(ctx.lossy).toBe(0);
    }
  });

  it.each(['10th', '11th'])('drops a blank chapter of a %s army as lossy', (edition) => {
    for (const blank of ['', '   ']) {
      const { army: out, ctx } = run(chapterArmy(edition, blank));
      expect(out).not.toHaveProperty('subFaction');
      expect(ctx.lossy).toBe(1);
    }
  });

  it('judges a chapter by the army’s edition once it has data', () => {
    const restore = fakeEleventhEdition({ subFactions: { 'Space Marines': ['New Chapter'] } });
    try {
      expect(run(chapterArmy('11th', 'New Chapter')).army?.subFaction).toBe('New Chapter');
      const dropped = run(chapterArmy('11th', 'Blood Angels'));
      expect(dropped.army?.subFaction).toBeUndefined();
      expect(dropped.ctx.lossy).toBe(1);
      expect(run(chapterArmy('10th', 'Blood Angels')).army?.subFaction).toBe('Blood Angels');
      expect(run(chapterArmy('10th', 'New Chapter')).ctx.lossy).toBe(1);
    } finally {
      restore();
    }
  });
});
