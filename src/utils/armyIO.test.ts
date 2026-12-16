import { describe, it, expect } from 'vitest';
import type { Army, ModelGroup, Unit } from '../types/army';
import { MAX_IMPORT_JSON_LENGTH, parseAndValidateArmyJson, serializeArmy } from './armyIO';

const stats = {
  movement: 6,
  toughness: 4,
  save: '3+',
  wounds: 2,
  leadership: '6+',
  objectiveControl: 2,
};

const group = (id: string, minQuantity: number, maxQuantity: number): ModelGroup => ({
  id,
  name: id,
  category: id === 'boss' ? 'leader' : 'follower',
  stats,
  minQuantity,
  maxQuantity,
  availableOptions: [],
  equippedWargear: [],
});

// Boss + 4-9 grunts. Tiers: 5 models 80 pts, 10 models 160 pts.
const squad = (id: string, extra: Partial<Unit> = {}): Unit => ({
  id,
  name: 'Squad',
  faction: 'Orks',
  role: 'TROOPS',
  basePoints: 80,
  stats,
  options: [],
  weapons: [],
  abilities: [],
  modelGroups: { boss: group('boss', 1, 1), grunt: group('grunt', 4, 9) },
  pointTiers: [
    { composition: { boss: 1, grunt: 4 }, points: 80 },
    { composition: { boss: 1, grunt: 9 }, points: 160 },
  ],
  composition: { boss: 1, grunt: 4 },
  totalPoints: 80,
  ...extra,
});

const makeArmy = (extra: Partial<Army> = {}): Army => ({
  id: 'id-in-the-file',
  armyName: 'Test Army',
  faction: 'Orks',
  detachment: 'War Horde',
  points: 2000,
  characters: [],
  battleline: [squad('squad-1')],
  dedicatedTransports: [],
  otherDatasheets: [],
  alliedUnits: [],
  ...extra,
});

const importArmy = (army: unknown): ReturnType<typeof parseAndValidateArmyJson> =>
  parseAndValidateArmyJson(JSON.stringify(army));

const expectOk = (result: ReturnType<typeof parseAndValidateArmyJson>): Army => {
  if (!result.ok) throw new Error(`expected ok, got error: ${result.error}`);
  return result.army;
};

const allUnits = (
  army: Pick<
    Army,
    'characters' | 'battleline' | 'dedicatedTransports' | 'otherDatasheets' | 'alliedUnits'
  >
): Unit[] => [
  ...army.characters,
  ...army.battleline,
  ...army.dedicatedTransports,
  ...army.otherDatasheets,
  ...army.alliedUnits,
];

/** Asserts a rejected result whose error message contains `substring`. */
const expectRejected = (
  result: ReturnType<typeof parseAndValidateArmyJson>,
  substring: string
): void => {
  expect(result.ok).toBe(false);
  if (result.ok) throw new Error('expected a rejection');
  expect(result.error).toContain(substring);
};

describe('parseAndValidateArmyJson: rejected input', () => {
  it('rejects empty and whitespace-only input', () => {
    for (const input of ['', '   ', '\n\t ']) {
      expectRejected(parseAndValidateArmyJson(input), 'Paste an exported army JSON string');
    }
  });

  it('rejects invalid JSON', () => {
    expectRejected(parseAndValidateArmyJson('{"armyName": '), 'not valid JSON');
  });

  it('rejects non-objects (array, primitives, null)', () => {
    for (const input of ['[]', '[{"armyName":"x"}]', '42', '"text"', 'true', 'null']) {
      expectRejected(parseAndValidateArmyJson(input), 'Expected a JSON object');
    }
  });

  it('rejects text over MAX_IMPORT_JSON_LENGTH before parsing it', () => {
    // Not valid JSON, so reaching JSON.parse would give the "not valid JSON" error instead.
    const tooLong = 'x'.repeat(MAX_IMPORT_JSON_LENGTH + 1);
    const result = parseAndValidateArmyJson(tooLong);
    expect(result.ok).toBe(false);
    if (!result.ok) {
      expect(result.error).toContain('too large');
      expect(result.error).not.toContain('not valid JSON');
    }
  });

  it('accepts a valid army whose text is exactly at the limit', () => {
    // Pad armyName so the exported JSON is exactly MAX_IMPORT_JSON_LENGTH characters.
    const pad = MAX_IMPORT_JSON_LENGTH - JSON.stringify(makeArmy()).length;
    const atLimit = JSON.stringify(makeArmy({ armyName: `Test Army${'x'.repeat(pad)}` }));
    expect(atLimit.length).toBe(MAX_IMPORT_JSON_LENGTH);
    const army = expectOk(parseAndValidateArmyJson(atLimit));
    expect(army.armyName).toHaveLength('Test Army'.length + pad);
  });

  it('rejects wrong-typed top-level fields', () => {
    const base = makeArmy();
    const bad: [Record<string, unknown>, string][] = [
      [{ ...base, armyName: 5 }, '"armyName" must be a string.'],
      [{ ...base, faction: null }, '"faction" must be a string.'],
      [{ ...base, detachment: 1 }, '"detachment" must be a string.'],
      [{ ...base, points: 'a lot' }, '"points" must be a finite number.'],
      [{ ...base, points: null }, '"points" must be a finite number.'],
      [{ ...base, battleline: 'nope' }, '"battleline" must be an array of units.'],
      [
        { ...base, battleline: [{ id: 1, name: 'x' }] },
        `"battleline" contains an entry that isn't a valid unit`,
      ],
    ];
    for (const [army, message] of bad) expectRejected(importArmy(army), message);
  });

  it('never throws, whatever the input', () => {
    const inputs = ['{', '{"__proto__":1}', '[[[[]]]]', '{"armyName":{}}', 'undefined', '\u0000'];
    for (const input of inputs) expect(() => parseAndValidateArmyJson(input)).not.toThrow();
  });
});

describe('parseAndValidateArmyJson: valid armies', () => {
  it('accepts a valid army', () => {
    const army = expectOk(importArmy(makeArmy()));
    expect(army.armyName).toBe('Test Army');
    expect(army.faction).toBe('Orks');
    expect(army.points).toBe(2000);
    expect(army.battleline).toHaveLength(1);
    expect(army.battleline[0].id).toBe('squad-1');
  });

  it('round-trips through serializeArmy', () => {
    const original = expectOk(importArmy(makeArmy()));
    const again = expectOk(parseAndValidateArmyJson(serializeArmy(original)));
    // Everything but the army id, which import replaces every time (task 6.19b).
    expect({ ...again, id: '' }).toEqual({ ...original, id: '' });
  });

  it('ignores the id in the file and makes a new one', () => {
    const army = expectOk(importArmy(makeArmy({ id: 'id-in-the-file' })));
    expect(army.id).not.toBe('id-in-the-file');
    expect(army.id).not.toBe('');
  });

  it('gives two imports of the same file different ids', () => {
    const text = JSON.stringify(makeArmy());
    expect(expectOk(parseAndValidateArmyJson(text)).id).not.toBe(
      expectOk(parseAndValidateArmyJson(text)).id
    );
  });

  it('imports a file with no id, a non-string id or a blank id', () => {
    const { id: _id, ...noId } = makeArmy();
    void _id;
    for (const file of [noId, { ...noId, id: 7 }, { ...noId, id: '  ' }, { ...noId, id: null }]) {
      const army = expectOk(importArmy(file));
      expect(typeof army.id).toBe('string');
      expect(army.id.trim()).not.toBe('');
    }
  });

  it('exports the army id (serializeArmy keeps the whole army)', () => {
    expect(JSON.parse(serializeArmy(makeArmy({ id: 'abc' }))).id).toBe('abc');
  });

  it('defaults missing unit arrays to []', () => {
    const { battleline: _b, ...rest } = makeArmy();
    void _b;
    const army = expectOk(importArmy(rest));
    expect(army.battleline).toEqual([]);
    expect(army.characters).toEqual([]);
  });

  it('imports an unrecognized faction with a warning, not an error', () => {
    const result = importArmy(makeArmy({ faction: 'Made Up Faction' }));
    expect(result.ok).toBe(true);
    if (result.ok) expect(result.warning).toContain('recognized');
  });

  it('migrates a legacy chapter faction to Space Marines plus sub-faction', () => {
    const army = expectOk(importArmy(makeArmy({ faction: 'Blood Angels' })));
    expect(army.faction).toBe('Space Marines');
    expect(army.subFaction).toBe('Blood Angels');
  });

  it('warns, without failing, when points is not a sane positive whole number', () => {
    const result = importArmy(makeArmy({ points: -5 }));
    expect(result.ok).toBe(true);
    if (result.ok) expect(result.warning).toContain('points');
  });

  it('warns, without failing, for points of 0 or a fraction', () => {
    // Checked against the guard in armyIO.ts: 0 fails `points < 1`, 1.5 is not an integer.
    // Values above the safe-integer bound are now refused outright (task 6.21; see the ceiling tests).
    for (const points of [0, 1.5]) {
      const result = importArmy(makeArmy({ points }));
      expect(result.ok).toBe(true);
      if (result.ok) expect(result.warning).toContain(`"points" (${points})`);
    }
  });

  it('imports a negative army points value as 0, and says so', () => {
    for (const points of [-1, -2000, -0.5]) {
      const result = importArmy(makeArmy({ points }));
      expect(result.ok).toBe(true);
      if (result.ok) {
        expect(result.army.points).toBe(0);
        expect(result.warning).toContain(`"points" (${points})`);
        expect(result.warning).toContain('imported with 0 points');
      }
    }
  });

  it('keeps 0 as 0 with the existing warning, and a fraction as it is', () => {
    const zero = importArmy(makeArmy({ points: 0 }));
    const fraction = importArmy(makeArmy({ points: 1.5 }));
    expect(expectOk(zero).points).toBe(0);
    expect(expectOk(fraction).points).toBe(1.5);
    if (zero.ok) expect(zero.warning).not.toContain('negative');
  });

  it('does not warn about points for a sane whole number', () => {
    const result = importArmy(makeArmy({ points: 2000 }));
    expect(result.ok).toBe(true);
    if (result.ok) expect(result.warning).toBeUndefined();
  });
});

describe('parseAndValidateArmyJson: hostile input', () => {
  it('does not pollute Object.prototype via __proto__ keys', () => {
    const hostile =
      '{"armyName":"A","faction":"Orks","detachment":"","points":1000,' +
      '"__proto__":{"polluted":true},' +
      '"battleline":[{"id":"u","name":"U","__proto__":{"polluted":true},' +
      '"composition":{"__proto__":3,"constructor":2},' +
      '"modelGroups":{' +
      '"__proto__":{"id":"x","name":"X","minQuantity":1,"maxQuantity":1},' +
      '"constructor":{"id":"y","name":"Y","minQuantity":1,"maxQuantity":1}}}]}';
    const result = parseAndValidateArmyJson(hostile);
    expect(result.ok).toBe(true);
    expect(({} as Record<string, unknown>).polluted).toBeUndefined();
    expect((Object.prototype as Record<string, unknown>).polluted).toBeUndefined();
    if (result.ok) {
      const unit = result.army.battleline[0];
      // A naive `out[key] = value` copy would leave no own "__proto__" key either, so check the
      // exact own keys and the prototype. The guard keeps both maps as plain objects with no
      // "__proto__" or "constructor" key.
      expect(unit.composition).toBeDefined();
      expect(unit.modelGroups).toBeDefined();
      expect(Object.keys(unit.composition as Record<string, number>)).toEqual([]);
      expect(Object.keys(unit.modelGroups as Record<string, ModelGroup>)).toEqual([]);
      expect(Object.getPrototypeOf(unit.composition)).toBe(Object.prototype);
      expect(Object.getPrototypeOf(unit.modelGroups)).toBe(Object.prototype);
    }
  });

  it('keeps non-finite and non-numeric values out of unit points', () => {
    // JSON has no NaN/Infinity, so these arrive as null, strings or huge exponents.
    const raw =
      '{"armyName":"A","faction":"Orks","detachment":"","points":1000,"battleline":[' +
      '{"id":"a","name":"A","basePoints":1e999,"totalPoints":"lots"},' +
      '{"id":"b","name":"B","basePoints":-50,"totalPoints":null},' +
      '{"id":"c","name":"C","basePoints":"x","totalPoints":-1e999}]}';
    const result = parseAndValidateArmyJson(raw);
    expect(result.ok).toBe(true);
    if (result.ok) {
      for (const unit of allUnits(result.army)) {
        expect(Number.isFinite(unit.basePoints)).toBe(true);
        if (unit.totalPoints !== undefined) {
          expect(Number.isFinite(unit.totalPoints)).toBe(true);
          expect(unit.totalPoints).toBeGreaterThanOrEqual(0);
        }
      }
    }
  });

  it('turns a negative or non-finite unit basePoints into 0', () => {
    // 1e999 parses to Infinity. These units have no tiers, so basePoints is their price.
    const raw =
      '{"armyName":"A","faction":"Orks","detachment":"","points":1000,"battleline":[' +
      '{"id":"neg","name":"N","basePoints":-50},' +
      '{"id":"inf","name":"I","basePoints":1e999},' +
      '{"id":"str","name":"S","basePoints":"x"},' +
      '{"id":"zero","name":"Z","basePoints":0},' +
      '{"id":"ok","name":"K","basePoints":65}]}';
    const army = expectOk(parseAndValidateArmyJson(raw));
    const byId = (id: string): Unit => army.battleline.find((u) => u.id === id) as Unit;
    expect(byId('neg').basePoints).toBe(0);
    expect(byId('inf').basePoints).toBe(0);
    expect(byId('str').basePoints).toBe(0);
    expect(byId('zero').basePoints).toBe(0);
    expect(byId('ok').basePoints).toBe(65);
    // The price follows: nothing prices negative.
    expect(byId('neg').totalPoints).toBe(0);
    expect(byId('ok').totalPoints).toBe(65);
  });

  it('rejects a non-finite army points value', () => {
    const raw = '{"armyName":"A","faction":"Orks","detachment":"","points":1e999}';
    expectRejected(parseAndValidateArmyJson(raw), '"points" must be a finite number.');
  });

  it('gives duplicate unit ids unique ids', () => {
    const army = expectOk(
      importArmy(
        makeArmy({
          characters: [squad('dup')],
          battleline: [squad('dup'), squad('dup'), squad('other')],
        })
      )
    );
    const ids = allUnits(army).map((u) => u.id);
    expect(ids).toHaveLength(4);
    expect(new Set(ids).size).toBe(4);
    // The first occurrence keeps its id and unrelated ids are untouched.
    expect(army.characters[0].id).toBe('dup');
    expect(ids).toContain('other');
  });

  it('raises units below their minimum size and reprices them', () => {
    const tiny = squad('tiny', { composition: { boss: 1, grunt: 0 }, totalPoints: 1 });
    const army = expectOk(importArmy(makeArmy({ battleline: [tiny] })));
    const unit = army.battleline[0];
    expect(unit.composition).toEqual({ boss: 1, grunt: 4 });
    expect(unit.totalPoints).toBe(80);
  });

  it('reprices a stale totalPoints even when the size is fine', () => {
    const stale = squad('stale', { composition: { boss: 1, grunt: 9 }, totalPoints: 5 });
    const army = expectOk(importArmy(makeArmy({ battleline: [stale] })));
    expect(army.battleline[0].totalPoints).toBe(160);
  });

  it('clamps an absurd model count to the group maximum', () => {
    const huge = squad('huge', { composition: { boss: 1, grunt: 1e9 } });
    const army = expectOk(importArmy(makeArmy({ battleline: [huge] })));
    expect(army.battleline[0].composition).toEqual({ boss: 1, grunt: 9 });
    expect(army.battleline[0].totalPoints).toBe(160);
  });

  // The `as never` casts below build entries the Unit type forbids, on purpose, to exercise the importer's guards.
  it('drops malformed options and weapons and still imports, with a warning', () => {
    const raw = makeArmy({
      battleline: [
        squad('n', {
          options: [{ id: 'ok', name: 'Ok', points: 5 }, 'junk', { id: 3 }] as never,
          weapons: [null, 5] as never,
        }),
      ],
    });
    const result = importArmy(raw);
    expect(result.ok).toBe(true);
    if (result.ok) {
      expect(result.army.battleline[0].options.map((o) => o.id)).toEqual(['ok']);
      expect(result.army.battleline[0].weapons).toEqual([]);
      expect(result.warning).toContain('malformed');
    }
  });

  // The `as never` casts below build entries the Unit type forbids, on purpose, to exercise the importer's guards.
  it('drops malformed modelGroups, pointTiers, composition counts and abilities, with a warning', () => {
    const raw = makeArmy({
      battleline: [
        squad('m', {
          modelGroups: {
            boss: group('boss', 1, 1),
            grunt: group('grunt', 4, 9),
            junk: null,
          } as never,
          pointTiers: [
            { composition: { boss: 1, grunt: 4 }, points: 80 },
            { composition: { boss: 1, grunt: -1 }, points: 5 },
            'junk',
          ] as never,
          composition: { boss: 1, grunt: 4, extra: 1.5 } as never,
          abilities: ['Feel No Pain', 42, null, { name: 'no description' }] as never,
        }),
      ],
    });
    const result = importArmy(raw);
    expect(result.ok).toBe(true);
    if (result.ok) {
      const unit = result.army.battleline[0];
      expect(Object.keys(unit.modelGroups ?? {}).sort()).toEqual(['boss', 'grunt']);
      expect(unit.pointTiers).toEqual([{ composition: { boss: 1, grunt: 4 }, points: 80 }]);
      expect(unit.composition).toEqual({ boss: 1, grunt: 4 });
      expect(unit.abilities).toEqual(['Feel No Pain']);
      expect(result.warning).toContain('malformed');
    }
  });
});

describe('parseAndValidateArmyJson: the 4,000-point ceiling (task 6.21)', () => {
  // Each full squad is 160 points, so 25 of them are exactly 4,000.
  const fullSquads = (count: number, extra: Partial<Unit> = {}): Unit[] =>
    Array.from({ length: count }, (_, i) =>
      squad(`squad-${i}`, { composition: { boss: 1, grunt: 9 }, totalPoints: 160, ...extra })
    );

  it('imports a points limit of exactly 4,000', () => {
    const army = expectOk(importArmy(makeArmy({ points: 4000 })));
    expect(army.points).toBe(4000);
  });

  it('refuses a points limit of 4,001 with a message naming the limit', () => {
    const result = importArmy(makeArmy({ points: 4001 }));
    expectRejected(result, '"points" (4,001)');
    expectRejected(result, '4,000-point limit');
  });

  it('refuses a very large or fractional points limit above 4,000', () => {
    for (const points of [200000, 4000.5, Number.MAX_SAFE_INTEGER + 1]) {
      expectRejected(importArmy(makeArmy({ points })), '4,000-point limit');
    }
  });

  it('imports units that total exactly 4,000 points', () => {
    const army = expectOk(importArmy(makeArmy({ points: 4000, battleline: fullSquads(25) })));
    expect(allUnits(army)).toHaveLength(25);
  });

  it('refuses units that total more than 4,000 points, naming the total', () => {
    const result = importArmy(makeArmy({ points: 2000, battleline: fullSquads(26) }));
    expectRejected(result, 'total 4,160 points');
    expectRejected(result, '4,000-point limit');
  });

  it('measures the total after repricing, not from the stored totalPoints', () => {
    // Stored price says 1 point, but the composition (full squad) prices at 160.
    const result = importArmy(makeArmy({ battleline: fullSquads(26, { totalPoints: 1 }) }));
    expectRejected(result, 'total 4,160 points');
    // And the other way: stored price says 9,999 but the composition prices at 80.
    const cheap = fullSquads(26, { composition: { boss: 1, grunt: 4 }, totalPoints: 9999 });
    expect(importArmy(makeArmy({ battleline: cheap })).ok).toBe(true);
  });

  it('counts units across every category', () => {
    const [a, b, c] = [fullSquads(9), fullSquads(9), fullSquads(9)];
    const result = importArmy(
      makeArmy({
        characters: a.map((u, i) => ({ ...u, id: `c-${i}` })),
        battleline: b.map((u, i) => ({ ...u, id: `b-${i}` })),
        alliedUnits: c.map((u, i) => ({ ...u, id: `a-${i}` })),
      })
    );
    expectRejected(result, 'total 4,320 points');
  });
});
