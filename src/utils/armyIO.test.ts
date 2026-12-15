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

const allUnits = (army: Army): Unit[] => [
  ...army.characters,
  ...army.battleline,
  ...army.dedicatedTransports,
  ...army.otherDatasheets,
  ...army.alliedUnits,
];

describe('parseAndValidateArmyJson: rejected input', () => {
  it('rejects empty and whitespace-only input', () => {
    for (const input of ['', '   ', '\n\t ']) {
      const result = parseAndValidateArmyJson(input);
      expect(result.ok).toBe(false);
    }
  });

  it('rejects invalid JSON', () => {
    const result = parseAndValidateArmyJson('{"armyName": ');
    expect(result.ok).toBe(false);
  });

  it('rejects non-objects (array, primitives, null)', () => {
    for (const input of ['[]', '[{"armyName":"x"}]', '42', '"text"', 'true', 'null']) {
      const result = parseAndValidateArmyJson(input);
      expect(result.ok).toBe(false);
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

  it('accepts text exactly at the limit as far as the size check goes', () => {
    const atLimit = 'x'.repeat(MAX_IMPORT_JSON_LENGTH);
    const result = parseAndValidateArmyJson(atLimit);
    expect(result.ok).toBe(false);
    if (!result.ok) expect(result.error).not.toContain('too large');
  });

  it('rejects wrong-typed top-level fields', () => {
    const base = makeArmy();
    const bad: Record<string, unknown>[] = [
      { ...base, armyName: 5 },
      { ...base, faction: null },
      { ...base, detachment: 1 },
      { ...base, points: 'a lot' },
      { ...base, points: null },
      { ...base, battleline: 'nope' },
      { ...base, battleline: [{ id: 1, name: 'x' }] },
    ];
    for (const army of bad) expect(importArmy(army).ok).toBe(false);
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
    expect(again).toEqual(original);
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
});

describe('parseAndValidateArmyJson: hostile input', () => {
  it('does not pollute Object.prototype via __proto__ keys', () => {
    const hostile =
      '{"armyName":"A","faction":"Orks","detachment":"","points":1000,' +
      '"__proto__":{"polluted":true},' +
      '"battleline":[{"id":"u","name":"U","__proto__":{"polluted":true},' +
      '"composition":{"__proto__":3,"constructor":2},' +
      '"modelGroups":{"__proto__":{"id":"x","minQuantity":1,"maxQuantity":1}}}]}';
    const result = parseAndValidateArmyJson(hostile);
    expect(result.ok).toBe(true);
    expect(({} as Record<string, unknown>).polluted).toBeUndefined();
    expect((Object.prototype as Record<string, unknown>).polluted).toBeUndefined();
    if (result.ok) {
      const unit = result.army.battleline[0];
      expect(Object.prototype.hasOwnProperty.call(unit.composition ?? {}, '__proto__')).toBe(false);
      expect(Object.prototype.hasOwnProperty.call(unit.modelGroups ?? {}, '__proto__')).toBe(false);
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

  it('rejects a non-finite army points value', () => {
    const raw = '{"armyName":"A","faction":"Orks","detachment":"","points":1e999}';
    expect(parseAndValidateArmyJson(raw).ok).toBe(false);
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

  it('drops malformed nested entries and still imports, with a warning', () => {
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
});
