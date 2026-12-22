import { describe, it, expect, afterEach } from 'vitest';
import type { Army, ModelGroup, Unit } from '../types/army';
import type { StoredArmy, StoredUnit } from '../types/storedArmy';
import {
  ARMIES_FILE_FORMAT,
  ARMY_FILE_FORMAT,
  MAX_IMPORT_JSON_LENGTH,
  parseAndValidateArmiesJson,
  parseAndValidateArmyJson,
  serializeAllArmies,
  serializeArmy,
} from './armyIO';
import { buildRosterIndex, hydrateUnit, toStoredArmy } from './storedArmyHydration';
import { fakeEleventhEdition } from './testEditions';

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
  edition: '10th',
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

/** Parses an army object as text, the way a pasted file arrives. */
const parse = (army: unknown): ReturnType<typeof parseAndValidateArmyJson> =>
  parseAndValidateArmyJson(JSON.stringify(army));

const expectOk = (result: ReturnType<typeof parseAndValidateArmyJson>): StoredArmy => {
  if (!result.ok) throw new Error(`expected ok, got error: ${result.error}`);
  return result.army;
};

const allStored = (army: StoredArmy): StoredUnit[] => [
  ...army.characters,
  ...army.battleline,
  ...army.dedicatedTransports,
  ...army.otherDatasheets,
  ...army.alliedUnits,
];

/** A reference file as an export writes it, with fields overridden by `extra`. */
const referenceFile = (extra: Record<string, unknown> = {}): Record<string, unknown> => ({
  format: 'openforge-army',
  schemaVersion: 2,
  id: 'id-in-the-file',
  armyName: 'Test Army',
  faction: 'Orks',
  detachment: 'War Horde',
  points: 2000,
  characters: [],
  battleline: [
    {
      instanceId: 'squad-1-1700000000000-1',
      datasheetId: 'squad-1',
      roster: 'Orks',
      name: 'Squad',
      composition: { boss: 1, grunt: 4 },
    },
  ],
  dedicatedTransports: [],
  otherDatasheets: [],
  alliedUnits: [],
  ...extra,
});

/** A reference unit entry with fields overridden by `extra`. */
const referenceUnit = (extra: Record<string, unknown> = {}): Record<string, unknown> => ({
  instanceId: 'u',
  datasheetId: 'd',
  roster: 'Orks',
  name: 'U',
  ...extra,
});

/** Asserts a rejected result whose error message contains `substring`. */
const expectRejected = (
  result: ReturnType<typeof parseAndValidateArmyJson>,
  substring: string
): void => {
  expect(result.ok).toBe(false);
  if (result.ok) throw new Error('expected a rejection');
  expect(result.error).toContain(substring);
};

const warningOf = (result: ReturnType<typeof parseAndValidateArmyJson>): string | undefined =>
  result.ok ? result.warning : undefined;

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

  it('applies the same cap to a reference file', () => {
    const pad = MAX_IMPORT_JSON_LENGTH - JSON.stringify(referenceFile()).length + 1;
    const tooLong = JSON.stringify(referenceFile({ armyName: `Test Army${'y'.repeat(pad)}` }));
    expect(tooLong.length).toBe(MAX_IMPORT_JSON_LENGTH + 1);
    expectRejected(parseAndValidateArmyJson(tooLong), 'too large');
  });

  it('accepts a valid reference file whose text is exactly at the limit', () => {
    const pad = MAX_IMPORT_JSON_LENGTH - JSON.stringify(referenceFile()).length;
    const atLimit = JSON.stringify(referenceFile({ armyName: `Test Army${'x'.repeat(pad)}` }));
    expect(atLimit.length).toBe(MAX_IMPORT_JSON_LENGTH);
    expect(expectOk(parseAndValidateArmyJson(atLimit)).armyName).toHaveLength(
      'Test Army'.length + pad
    );
  });

  it('rejects wrong-typed top-level fields', () => {
    const bad: [Record<string, unknown>, string][] = [
      [referenceFile({ armyName: 5 }), '"armyName" must be a string.'],
      [referenceFile({ faction: null }), '"faction" must be a string.'],
      [referenceFile({ detachment: 1 }), '"detachment" must be a string.'],
      [referenceFile({ points: 'a lot' }), '"points" must be a finite number.'],
      [referenceFile({ points: null }), '"points" must be a finite number.'],
    ];
    for (const [army, message] of bad) expectRejected(parse(army), message);
  });

  it('never throws, whatever the input', () => {
    const inputs = [
      '{',
      '{"__proto__":1}',
      '[[[[]]]]',
      '{"armyName":{}}',
      'undefined',
      '\u0000',
      '{"format":"openforge-army"}',
      '{"format":{},"schemaVersion":[]}',
    ];
    for (const input of inputs) expect(() => parseAndValidateArmyJson(input)).not.toThrow();
  });
});

describe('parseAndValidateArmyJson: a file with no format (task 15.01)', () => {
  const MESSAGE =
    "This isn't an OpenForge army file, or it was exported by an older version of the app. Export the army again and import that file.";
  const refusal = { ok: false, error: MESSAGE };

  it('refuses it: a full-copy export, a header-less new export and an unrelated object', () => {
    const { format: _f, schemaVersion: _v, ...headerless } = referenceFile();
    void _f;
    void _v;
    for (const file of [makeArmy(), headerless, {}, { hello: 'world' }]) {
      expect(parse(file)).toEqual(refusal);
    }
  });

  it('refuses it with hostile keys, and pollutes nothing', () => {
    const hostile = [
      '{"__proto__":{"format":"openforge-army","schemaVersion":4,"polluted":true}}',
      '{"constructor":{"format":"openforge-army"},"prototype":{"polluted":true}}',
      '{"armyName":"A","faction":"Orks","detachment":"","points":1,"__proto__":{"polluted":true},' +
        '"battleline":[{"id":"u","name":"U","__proto__":{"polluted":true}}]}',
    ];
    for (const text of hostile) expect(parseAndValidateArmyJson(text), text).toEqual(refusal);
    expect(({} as Record<string, unknown>).polluted).toBeUndefined();
    expect((Object.prototype as Record<string, unknown>).format).toBeUndefined();
  });
});

describe('parseAndValidateArmyJson: the file format and version (task 6.19e)', () => {
  it('refuses a schemaVersion above the known one as made by a newer version', () => {
    for (const schemaVersion of [7, 99, 2.5e9]) {
      expectRejected(
        parse(referenceFile({ schemaVersion })),
        'made by a newer version of OpenForge'
      );
    }
  });

  it('refuses a missing or non-numeric schemaVersion clearly', () => {
    const { schemaVersion: _removed, ...noVersion } = referenceFile();
    void _removed;
    expectRejected(parse(noVersion), '"schemaVersion" must be a positive whole number');
    const bad: unknown[] = ['2', null, true, [2], { v: 2 }, 0, -1, 1.5];
    for (const schemaVersion of bad) {
      expectRejected(parse(referenceFile({ schemaVersion })), '"schemaVersion" must be');
    }
    // 1e999 parses to Infinity, which is no whole number either.
    const infinite = JSON.stringify(referenceFile()).replace(
      '"schemaVersion":2',
      '"schemaVersion":1e999'
    );
    expectRejected(parseAndValidateArmyJson(infinite), '"schemaVersion" must be');
  });

  it('reads schemaVersion 1 to 6', () => {
    for (const schemaVersion of [1, 2, 3, 4, 5, 6]) {
      expect(parse(referenceFile({ schemaVersion })).ok).toBe(true);
    }
  });

  it('refuses a format that is not openforge-army rather than guessing', () => {
    for (const format of ['something-else', 'OPENFORGE-ARMY', '', null, 5, true, {}, []]) {
      expectRejected(parse(referenceFile({ format })), `isn't "openforge-army"`);
    }
  });
});

describe('parseAndValidateArmyJson: the army fields of a file', () => {
  it('ignores the id in the file, a missing or unusable one included, and makes a new one', () => {
    const { id: _id, ...noId } = referenceFile();
    void _id;
    for (const file of [noId, { ...noId, id: 7 }, { ...noId, id: '  ' }, { ...noId, id: null }]) {
      const army = expectOk(parse(file));
      expect(typeof army.id).toBe('string');
      expect(army.id.trim()).not.toBe('');
    }
  });

  it('defaults missing unit arrays to []', () => {
    const { battleline: _b, ...rest } = referenceFile();
    void _b;
    const army = expectOk(parse(rest));
    expect(army.battleline).toEqual([]);
    expect(army.characters).toEqual([]);
  });

  it('imports an unrecognized faction with a warning, not an error', () => {
    const result = parse(referenceFile({ faction: 'Made Up Faction' }));
    expect(result.ok).toBe(true);
    expect(warningOf(result)).toContain('recognized');
  });

  it('reads a chapter given as the faction as Space Marines plus sub-faction', () => {
    const army = expectOk(parse(referenceFile({ faction: 'Blood Angels' })));
    expect(army.faction).toBe('Space Marines');
    expect(army.subFaction).toBe('Blood Angels');
  });

  it('warns when a chapter given as the faction overrides a different subFaction', () => {
    const result = parse(referenceFile({ faction: 'Blood Angels', subFaction: 'Ultramarines' }));
    expect(expectOk(result).subFaction).toBe('Blood Angels');
    expect(warningOf(result)).toContain(
      '"faction" is the chapter Blood Angels, so that chapter was used and the different "subFaction" was dropped.'
    );
  });

  it('warns, without failing, for points of 0 or a fraction', () => {
    // Checked against the guard in armyIO.ts: 0 fails `points < 1`, 1.5 is not an integer.
    // Values above the 4,000 limit are refused outright (task 6.21; see the limit tests).
    for (const points of [0, 1.5]) {
      const result = parse(referenceFile({ points }));
      expect(expectOk(result).points).toBe(points);
      expect(warningOf(result)).toContain(`"points" (${points})`);
      expect(warningOf(result)).not.toContain('negative');
    }
  });

  it('imports a negative army points value as 0, and says so', () => {
    for (const points of [-1, -2000, -0.5]) {
      const result = parse(referenceFile({ points }));
      expect(expectOk(result).points).toBe(0);
      expect(warningOf(result)).toContain(`"points" (${points})`);
      expect(warningOf(result)).toContain('imported with 0 points');
    }
  });

  it('rejects a non-finite army points value', () => {
    const raw = JSON.stringify(referenceFile()).replace('"points":2000', '"points":1e999');
    expectRejected(parseAndValidateArmyJson(raw), '"points" must be a finite number.');
  });

  it('keeps a whole quantity above 1, and treats 1 as the default', () => {
    const quantityOf = (quantity: unknown) => {
      const result = parse(referenceFile({ battleline: [referenceUnit({ quantity })] }));
      return { unit: expectOk(result).battleline[0], warning: warningOf(result) };
    };
    expect(quantityOf(3)).toMatchObject({ unit: { quantity: 3 }, warning: undefined });
    expect(quantityOf(1).unit.quantity).toBeUndefined();
    expect(quantityOf(1).warning).toBeUndefined();
    for (const bad of [0, -1, 2.5, '2', null, 1e300, true]) {
      expect(quantityOf(bad).unit.quantity, String(bad)).toBeUndefined();
      expect(quantityOf(bad).warning, String(bad)).toContain('quantity');
    }
  });

  it('keeps no datasheet content or price a unit in the file claims', () => {
    const raw = JSON.stringify(
      referenceFile({
        battleline: [
          referenceUnit({ totalPoints: 'lots', weapons: [null] }),
          referenceUnit({ instanceId: 'b', basePoints: -50, totalPoints: null }),
        ],
      })
    ).replace('"basePoints":-50', '"basePoints":1e999');
    const result = parseAndValidateArmyJson(raw);
    for (const unit of allStored(expectOk(result))) {
      expect(Object.keys(unit).sort()).toEqual(['datasheetId', 'instanceId', 'name', 'roster']);
    }
    expect(warningOf(result)).toContain('unknown field');
  });
});

describe('parseAndValidateArmyJson: a reference file (task 6.19e)', () => {
  it('reads the stored army and gives it a fresh id', () => {
    const result = parse(referenceFile());
    const army = expectOk(result);
    expect(army.id).not.toBe('id-in-the-file');
    expect(army.id.trim()).not.toBe('');
    expect(army.armyName).toBe('Test Army');
    expect(army.battleline[0]).toEqual({
      instanceId: 'squad-1-1700000000000-1',
      datasheetId: 'squad-1',
      roster: 'Orks',
      name: 'Squad',
      composition: { boss: 1, grunt: 4 },
    });
    expect(warningOf(result)).toBeUndefined();
  });

  it('gives two imports of the same file different ids', () => {
    const text = JSON.stringify(referenceFile());
    expect(expectOk(parseAndValidateArmyJson(text)).id).not.toBe(
      expectOk(parseAndValidateArmyJson(text)).id
    );
  });

  it("keeps a sub-faction, and drops one that is not the faction's, with a warning", () => {
    const good = expectOk(
      parse(referenceFile({ faction: 'Space Marines', subFaction: 'Blood Angels' }))
    );
    expect(good.subFaction).toBe('Blood Angels');
    const bad = parse(referenceFile({ subFaction: 'Not A Chapter' }));
    expect(expectOk(bad).subFaction).toBeUndefined();
    expect(warningOf(bad)).toContain('subFaction');
  });

  it('keeps the options, warlord flag and quantity it was exported with', () => {
    const file = referenceFile({
      characters: [
        referenceUnit({
          instanceId: 'a',
          datasheetId: 'big-mek',
          name: 'Big Mek',
          selectedOptions: ['x', 'y'],
          isWarlord: true,
          quantity: 2,
        }),
      ],
    });
    expect(expectOk(parse(file)).characters[0]).toEqual({
      instanceId: 'a',
      datasheetId: 'big-mek',
      roster: 'Orks',
      name: 'Big Mek',
      selectedOptions: ['x', 'y'],
      isWarlord: true,
      quantity: 2,
    });
  });

  it('ignores unknown army fields, with a warning, and never reads the id', () => {
    const result = parse(referenceFile({ extra: 1, prices: [1, 2], id: 'keep-me?' }));
    const army = expectOk(result) as unknown as Record<string, unknown>;
    expect('extra' in army).toBe(false);
    expect('prices' in army).toBe(false);
    expect(army.id).not.toBe('keep-me?');
    expect(warningOf(result)).toContain('2 unknown fields');
  });

  it('drops a malformed unit and says so, but imports the rest', () => {
    const good = referenceUnit({ instanceId: 'g', datasheetId: 'squad-1', name: 'G' });
    const bad: unknown[] = [
      null,
      5,
      'text',
      { instanceId: 'x', datasheetId: 'd', roster: 'Orks' },
      { instanceId: '', datasheetId: 'd', roster: 'Orks', name: 'n' },
      { instanceId: 'x', datasheetId: '  ', roster: 'Orks', name: 'n' },
      { instanceId: 'x', datasheetId: 5, roster: 'Orks', name: 'n' },
      { instanceId: 'x', datasheetId: 'd', roster: { a: 1 }, name: 'n' },
      { instanceId: 'x', datasheetId: 'd', roster: 'Orks', name: ['n'] },
    ];
    const result = parse(referenceFile({ battleline: [good, ...bad] }));
    expect(expectOk(result).battleline.map((u) => u.instanceId)).toEqual(['g']);
    expect(warningOf(result)).toContain('dropped');
    expect(warningOf(result)).toContain(`${bad.length} malformed unit`);
  });

  it('drops a unit category that is not a list, with a warning', () => {
    const result = parse(referenceFile({ battleline: 'nope', characters: {} }));
    expect(expectOk(result).battleline).toEqual([]);
    expect(expectOk(result).characters).toEqual([]);
    expect(warningOf(result)).toContain('not a list');
  });

  it('drops NaN, negative and non-numeric model counts, with a warning', () => {
    // JSON has no NaN: it arrives as null, a string or an exponent that overflows to Infinity.
    const text = JSON.stringify(referenceFile()).replace(
      '"composition":{"boss":1,"grunt":4}',
      '"composition":{"a":-1,"b":"x","c":null,"d":1e999,"e":4,"f":0}'
    );
    const result = parseAndValidateArmyJson(text);
    expect(expectOk(result).battleline[0].composition).toEqual({ e: 4, f: 0 });
    expect(warningOf(result)).toContain('invalid model count');
  });

  it('drops an invalid quantity, a non-string option and unknown unit fields, each with a warning', () => {
    const cases: [Record<string, unknown>, string][] = [
      [{ quantity: 0 }, 'quantity'],
      [{ quantity: -3 }, 'quantity'],
      [{ quantity: 1.5 }, 'quantity'],
      [{ quantity: 'many' }, 'quantity'],
      [{ selectedOptions: ['ok', 5, null] }, 'option'],
      [{ isWarlord: 'yes' }, 'warlord'],
      [{ totalPoints: 100 }, 'unknown field'],
      [{ modelGroups: {} }, 'unknown field'],
    ];
    for (const [extra, expected] of cases) {
      const result = parse(referenceFile({ battleline: [referenceUnit(extra)] }));
      expect(warningOf(result)).toContain(expected);
    }
    const noQuantity = expectOk(
      parse(referenceFile({ battleline: [referenceUnit({ quantity: 0 })] }))
    );
    expect(noQuantity.battleline[0].quantity).toBeUndefined();
    const options = expectOk(
      parse(referenceFile({ battleline: [referenceUnit({ selectedOptions: ['ok', 5, null] })] }))
    );
    expect(options.battleline[0].selectedOptions).toEqual(['ok']);
  });

  it('limits a long list of problems to a few in the warning', () => {
    const many = Array.from({ length: 200 }, (_, i) =>
      referenceUnit({ instanceId: `u${i}`, quantity: 0 })
    );
    const result = parse(referenceFile({ battleline: many }));
    expect(expectOk(result).battleline).toHaveLength(200);
    expect(warningOf(result)).toContain('(and 197 more.)');
    expect((warningOf(result) ?? '').length).toBeLessThan(1000);
  });

  it('does not pollute Object.prototype via __proto__ keys, at any depth', () => {
    const hostile =
      '{"format":"openforge-army","schemaVersion":2,"armyName":"A","faction":"Orks",' +
      '"detachment":"","points":1000,"__proto__":{"polluted":true},"constructor":{"x":1},' +
      '"battleline":[{"instanceId":"u","datasheetId":"d","roster":"Orks","name":"U",' +
      '"__proto__":{"polluted":true},"composition":{"__proto__":3,"constructor":2,"ok":1},' +
      '"selectedOptions":["__proto__"]}]}';
    const result = parseAndValidateArmyJson(hostile);
    expect(({} as Record<string, unknown>).polluted).toBeUndefined();
    expect((Object.prototype as Record<string, unknown>).polluted).toBeUndefined();
    const army = expectOk(result);
    expect(Object.getPrototypeOf(army)).toBe(Object.prototype);
    const unit = army.battleline[0];
    expect(Object.getPrototypeOf(unit)).toBe(Object.prototype);
    expect(Object.getPrototypeOf(unit.composition)).toBe(Object.prototype);
    // A `constructor` count is an ordinary own key; `__proto__` can't be one and is counted.
    expect(Object.keys(unit.composition ?? {}).sort()).toEqual(['constructor', 'ok']);
    expect(warningOf(result)).toContain('invalid model count');
    expect(warningOf(result)).toContain('2 unknown fields');
  });

  it('copes with a huge number of units inside the size cap, without throwing', () => {
    const units = Array.from({ length: 12_000 }, (_, i) => referenceUnit({ instanceId: `u${i}` }));
    const text = JSON.stringify(referenceFile({ battleline: units }));
    expect(text.length).toBeLessThan(MAX_IMPORT_JSON_LENGTH);
    const started = Date.now();
    const army = expectOk(parseAndValidateArmyJson(text));
    expect(army.battleline).toHaveLength(12_000);
    expect(Date.now() - started).toBeLessThan(5000);
  });
});

describe('serializeArmy (task 6.19e)', () => {
  const fullArmy = (): Army =>
    makeArmy({
      id: 'abc',
      battleline: [
        squad('squad-1-1700000000000-1', {
          datasheetId: 'squad-1',
          roster: 'Orks',
          selectedOptions: ['opt'],
          quantity: 3,
          isWarlord: true,
        }),
      ],
    });

  it('writes the header first, then the stored army, as pretty JSON', () => {
    const army = fullArmy();
    const text = serializeArmy(army);
    expect(text).toBe(
      JSON.stringify({ format: 'openforge-army', schemaVersion: 6, ...toStoredArmy(army) }, null, 2)
    );
    expect(Object.keys(JSON.parse(text)).slice(0, 2)).toEqual(['format', 'schemaVersion']);
    expect(text).toContain('\n  "format"');
  });

  it('exports the army id', () => {
    expect(JSON.parse(serializeArmy(makeArmy({ id: 'abc' }))).id).toBe('abc');
  });

  it('holds no price and no datasheet content', () => {
    const text = serializeArmy(fullArmy());
    const unit = JSON.parse(text).battleline[0];
    expect(Object.keys(unit).sort()).toEqual(
      [
        'composition',
        'datasheetId',
        'instanceId',
        'isWarlord',
        'name',
        'quantity',
        'selectedOptions',
      ].sort()
    );
    for (const key of ['totalPoints', 'basePoints', 'pointTiers', 'modelGroups', 'stats']) {
      expect(key in unit).toBe(false);
    }
    expect(text.length).toBeLessThan(1500);
  });

  it('leaves out unknown army fields, and cannot be clobbered by one named format', () => {
    const army = { ...makeArmy(), format: 'hacked', schemaVersion: 99, extra: 'x' } as Army;
    const parsed = JSON.parse(serializeArmy(army));
    expect(parsed.format).toBe('openforge-army');
    expect(parsed.schemaVersion).toBe(6);
    expect('extra' in parsed).toBe(false);
  });

  it('exports a missing-datasheet stub as its stored record', () => {
    const stub = hydrateUnit(
      {
        instanceId: 'i-1',
        datasheetId: 'gone',
        roster: 'Orks',
        name: 'Gone',
        composition: { a: 3 },
        selectedOptions: ['o'],
        quantity: 2,
        isWarlord: true,
      },
      buildRosterIndex([]),
      'battleline'
    ).unit;
    expect(stub.missingDatasheet).toBe(true);
    const parsed = JSON.parse(serializeArmy(makeArmy({ battleline: [stub] })));
    expect(parsed.battleline[0]).toEqual({
      instanceId: 'i-1',
      datasheetId: 'gone',
      name: 'Gone',
      composition: { a: 3 },
      selectedOptions: ['o'],
      quantity: 2,
      isWarlord: true,
    });
  });

  it('is read back as the same stored army, apart from the id', () => {
    const army = fullArmy();
    const read = expectOk(parseAndValidateArmyJson(serializeArmy(army)));
    expect({ ...read, id: '' }).toEqual({ ...toStoredArmy(army), id: '' });
  });
});

describe('parseAndValidateArmyJson: the 4,000-point limit on the points field (task 6.21)', () => {
  it('imports a points limit of exactly 4,000', () => {
    expect(expectOk(parse(referenceFile({ points: 4000 }))).points).toBe(4000);
  });

  it('refuses a points limit of 4,001 with a message naming the limit', () => {
    const result = parse(referenceFile({ points: 4001 }));
    expectRejected(result, '"points" (4,001)');
    expectRejected(result, '4,000-point limit');
  });

  it('refuses a very large or fractional points limit above 4,000', () => {
    for (const points of [200000, 4000.5, Number.MAX_SAFE_INTEGER + 1]) {
      expectRejected(parse(referenceFile({ points })), '4,000-point limit');
    }
  });
});

describe('wargear in export and import files (task 6.9b)', () => {
  const withWargear = (): Army =>
    makeArmy({
      battleline: [
        squad('squad-1-1700000000000-1', {
          datasheetId: 'squad-1',
          roster: 'Orks',
          wargear: { boss: { 'weapon-fist': 1 }, grunt: { 'weapon-axe': 2 } },
        }),
        squad('squad-2-1700000000000-2', { datasheetId: 'squad-2', roster: 'Orks' }),
      ],
    });

  it('writes schemaVersion 6 and a unit’s wargear, and leaves the field out of a unit without', () => {
    const parsed = JSON.parse(serializeArmy(withWargear()));
    expect(parsed.schemaVersion).toBe(6);
    expect(parsed.battleline[0].wargear).toEqual({
      boss: { 'weapon-fist': 1 },
      grunt: { 'weapon-axe': 2 },
    });
    expect('wargear' in parsed.battleline[1]).toBe(false);
  });

  it('reads the wargear of a version 3 file back, and a version 2 file as having none', () => {
    const v3 = expectOk(parseAndValidateArmyJson(serializeArmy(withWargear())));
    expect(v3.battleline[0].wargear).toEqual({
      boss: { 'weapon-fist': 1 },
      grunt: { 'weapon-axe': 2 },
    });
    expect(warningOf(parseAndValidateArmyJson(serializeArmy(withWargear())))).toBeUndefined();
    const v2 = expectOk(
      parse(
        referenceFile({
          schemaVersion: 2,
          battleline: [referenceUnit({ composition: { a: 1 } })],
        })
      )
    );
    expect(v2.battleline[0]).toEqual(referenceUnit({ composition: { a: 1 } }));
  });

  it('keeps export, import and export identical', () => {
    const first = serializeArmy(withWargear());
    const army = expectOk(parseAndValidateArmyJson(first));
    const second = JSON.stringify({ format: 'openforge-army', schemaVersion: 5, ...army }, null, 2);
    expect(JSON.parse(second).battleline).toEqual(JSON.parse(first).battleline);
  });

  it('drops bad wargear counts with a warning, and never through a hostile key', () => {
    const result = parse(
      referenceFile({
        battleline: [
          referenceUnit({ wargear: { g: { good: 2, neg: -1, frac: 0.5, nan: 'x' }, h: 'no' } }),
        ],
      })
    );
    expect(expectOk(result).battleline[0].wargear).toEqual({ g: { good: 2 } });
    expect(warningOf(result)).toContain('invalid wargear count');
    const hostile = parseAndValidateArmyJson(
      '{"format":"openforge-army","schemaVersion":3,"armyName":"A","faction":"Orks","detachment":"","points":10,' +
        '"battleline":[{"instanceId":"u","datasheetId":"d","roster":"Orks","name":"U",' +
        '"wargear":{"__proto__":{"polluted":1},"constructor":{"__proto__":2,"ok":1}}}]}'
    );
    expect(({} as Record<string, unknown>).polluted).toBeUndefined();
    expect(expectOk(hostile).battleline[0].wargear).toEqual({ constructor: { ok: 1 } });
  });

  it('refuses version 7 as made by a newer version, so no choice is dropped silently', () => {
    expectRejected(
      parse(referenceFile({ schemaVersion: 7 })),
      'made by a newer version of OpenForge'
    );
  });
});

describe('army source in export and import (task 9.01)', () => {
  it('serializeArmy preserves trimmed source and omits blank or absent source', () => {
    const withSource = JSON.parse(serializeArmy(makeArmy({ source: '  Event List  ' })));
    expect(withSource.source).toBe('Event List');

    const blankSource = JSON.parse(serializeArmy(makeArmy({ source: '   ' })));
    expect('source' in blankSource).toBe(false);

    const noSource = JSON.parse(serializeArmy(makeArmy()));
    expect('source' in noSource).toBe(false);
  });

  it('reads valid, blank and invalid source in reference files without flagging source as unknown', () => {
    const valid = parse(referenceFile({ schemaVersion: 4, source: '  Alice  ' }));
    expect(expectOk(valid).source).toBe('Alice');
    expect(warningOf(valid)).toBeUndefined();

    const blank = parse(referenceFile({ schemaVersion: 4, source: '   ' }));
    expect('source' in expectOk(blank)).toBe(false);
    expect(warningOf(blank)).toBeUndefined();

    for (const bad of [null, 42, true, []]) {
      const result = parse(referenceFile({ schemaVersion: 4, source: bad }));
      expect('source' in expectOk(result)).toBe(false);
      expect(warningOf(result)).toContain('invalid source dropped');
      expect(warningOf(result)).not.toContain('unknown field');
    }
  });

  it('round-trips export -> import -> export byte-identically apart from id when source is set', () => {
    const first = serializeArmy(makeArmy({ source: 'Regional GT' }));
    const parsed = expectOk(parseAndValidateArmyJson(first));
    const reExported = JSON.stringify(
      { format: 'openforge-army', schemaVersion: 6, ...parsed },
      null,
      2
    );
    const stripId = (json: string): string =>
      JSON.stringify({ ...JSON.parse(json), id: 'same' }, null, 2);
    expect(stripId(reExported)).toBe(stripId(first));
  });
});

describe('all-armies export and parseAndValidateArmiesJson (task 9.02)', () => {
  const refArmyEntry = (extra: Record<string, unknown> = {}): Record<string, unknown> => {
    const file = referenceFile({ schemaVersion: 4, ...extra });
    delete file.format;
    delete file.schemaVersion;
    return file;
  };

  const armiesEnvelope = (
    armies: unknown[] = [refArmyEntry()],
    extra: Record<string, unknown> = {}
  ): Record<string, unknown> => ({
    format: ARMIES_FILE_FORMAT,
    schemaVersion: 4,
    armies,
    ...extra,
  });

  it('serializeAllArmies writes openforge-armies header, schemaVersion 6, known fields, source and empty list', () => {
    expect(JSON.parse(serializeAllArmies([]))).toEqual({
      format: ARMIES_FILE_FORMAT,
      schemaVersion: 6,
      armies: [],
    });

    const first = makeArmy({
      id: 'a1',
      armyName: 'First',
      source: '  GT Heat 1  ',
      battleline: [
        squad('squad-1-1', {
          datasheetId: 'squad-1',
          roster: 'Orks',
          wargear: { boss: { 'weapon-fist': 1 } },
        }),
      ],
    });
    const dirty = {
      ...first,
      extraUnknownField: 'drop-me',
      format: 'clobber-attempt',
      schemaVersion: 99,
    } as Army;
    const second = makeArmy({ id: 'a2', armyName: 'Second', source: '   ' });

    const text = serializeAllArmies([dirty, second]);
    const parsed = JSON.parse(text);
    expect(parsed.format).toBe('openforge-armies');
    expect(parsed.schemaVersion).toBe(6);
    expect(parsed.armies).toHaveLength(2);
    expect(parsed.armies[0].source).toBe('GT Heat 1');
    expect(parsed.armies[0].battleline[0].wargear).toEqual({ boss: { 'weapon-fist': 1 } });
    expect('extraUnknownField' in parsed.armies[0]).toBe(false);
    expect('format' in parsed.armies[0]).toBe(false);
    expect('schemaVersion' in parsed.armies[0]).toBe(false);
    expect('source' in parsed.armies[1]).toBe(false);
  });

  it('round-trips serialized armies with fresh ids', () => {
    const a1 = makeArmy({
      id: 'orig-1',
      armyName: 'Orks One',
      source: 'Bob',
      battleline: [
        squad('s-1', {
          datasheetId: 'squad-1',
          roster: 'Orks',
          wargear: { boss: { 'weapon-fist': 1 } },
        }),
      ],
    });
    const a2 = makeArmy({
      id: 'orig-2',
      armyName: 'Marines Two',
      faction: 'Space Marines',
      subFaction: 'Blood Angels',
    });
    const json = serializeAllArmies([a1, a2]);
    const result = parseAndValidateArmiesJson(json);
    expect(result.ok).toBe(true);
    if (!result.ok) return;
    expect(result.warning).toBeUndefined();
    expect(result.armies).toHaveLength(2);
    expect(result.armies[0].id).not.toBe('orig-1');
    expect(result.armies[1].id).not.toBe('orig-2');
    expect(result.armies[0].id).not.toBe(result.armies[1].id);
    expect(result.armies[0].source).toBe('Bob');
    expect(result.armies[0].battleline[0].wargear).toEqual({ boss: { 'weapon-fist': 1 } });
    expect(result.armies[1].subFaction).toBe('Blood Angels');
  });

  it('rejects empty, invalid JSON, non-object root, oversize, empty armies, and > MAX_ARMIES', () => {
    expect(parseAndValidateArmiesJson('   ').ok).toBe(false);
    expect(parseAndValidateArmiesJson('{').ok).toBe(false);
    expect(parseAndValidateArmiesJson('[]').ok).toBe(false);

    const tooLong = 'x'.repeat(MAX_IMPORT_JSON_LENGTH + 1);
    const over = parseAndValidateArmiesJson(tooLong);
    expect(over.ok).toBe(false);
    if (!over.ok) {
      expect(over.error).toContain('too large');
      expect(over.error).not.toContain('not valid JSON');
    }

    const emptyArmies = parseAndValidateArmiesJson(JSON.stringify(armiesEnvelope([])));
    expect(emptyArmies.ok).toBe(false);
    if (!emptyArmies.ok) expect(emptyArmies.error).toContain('no armies to import');

    const elevenMalformed = Array.from({ length: 11 }, () => null);
    const tooMany = parseAndValidateArmiesJson(JSON.stringify(armiesEnvelope(elevenMalformed)));
    expect(tooMany.ok).toBe(false);
    if (!tooMany.ok) {
      expect(tooMany.error).toContain('11 armies');
      expect(tooMany.error).toContain('10-army limit');
    }
  });

  it('refuses newer or invalid schemaVersion and gives clear cross-format errors', () => {
    const newer = parseAndValidateArmiesJson(
      JSON.stringify(armiesEnvelope(undefined, { schemaVersion: 7 }))
    );
    expect(newer.ok).toBe(false);
    if (!newer.ok) expect(newer.error).toContain('made by a newer version of OpenForge');

    for (const schemaVersion of [0, -1, 1.5, '4', null]) {
      const bad = parseAndValidateArmiesJson(
        JSON.stringify(armiesEnvelope(undefined, { schemaVersion }))
      );
      expect(bad.ok).toBe(false);
    }

    const singleInAll = parseAndValidateArmiesJson(serializeArmy(makeArmy()));
    expect(singleInAll.ok).toBe(false);
    if (!singleInAll.ok) {
      expect(singleInAll.error).toContain(ARMY_FILE_FORMAT);
      expect(singleInAll.error).toContain('Create Army');
    }

    const allInSingle = parseAndValidateArmyJson(serializeAllArmies([makeArmy()]));
    expect(allInSingle.ok).toBe(false);
    if (!allInSingle.ok) {
      expect(allInSingle.error).toContain(`isn't "${ARMY_FILE_FORMAT}"`);
      expect(allInSingle.error).toContain('Profile -> Import All Armies');
    }
  });

  it('prefixes per-army errors and warnings with Army #N ("<clipped name>")', () => {
    const longName = 'A'.repeat(50);
    const badPoints = parseAndValidateArmiesJson(
      JSON.stringify(
        armiesEnvelope([refArmyEntry(), refArmyEntry({ armyName: longName, points: 4001 })])
      )
    );
    expect(badPoints.ok).toBe(false);
    if (!badPoints.ok) {
      expect(badPoints.error).toContain(`Army #2 ("${'A'.repeat(40)}…")`);
      expect(badPoints.error).toContain('4,000-point limit');
    }

    const nonObject = parseAndValidateArmiesJson(
      JSON.stringify(armiesEnvelope([refArmyEntry(), 'bad']))
    );
    expect(nonObject.ok).toBe(false);
    if (!nonObject.ok) expect(nonObject.error).toContain('Army #2:');

    const warned = parseAndValidateArmiesJson(
      JSON.stringify(
        armiesEnvelope([
          refArmyEntry({ armyName: 'Neg Army', points: -5 }),
          refArmyEntry({
            armyName: 'Dropped Unit Army',
            battleline: [referenceUnit(), { bad: true }],
          }),
        ])
      )
    );
    expect(warned.ok).toBe(true);
    if (warned.ok) {
      expect(warned.armies[0].points).toBe(0);
      expect(warned.armies[1].battleline).toHaveLength(1);
      expect(warned.warning).toContain('Army #1 ("Neg Army")');
      expect(warned.warning).toContain('imported with 0 points');
      expect(warned.warning).toContain('Army #2 ("Dropped Unit Army")');
      expect(warned.warning).toContain('malformed unit');
    }
  });

  it('warns on unknown envelope/army keys and handles hostile __proto__ without polluting Object.prototype', () => {
    const raw =
      `{"format":"${ARMIES_FILE_FORMAT}","schemaVersion":4,"extraEnvelope":true,"__proto__":{"polluted":1},` +
      `"armies":[{"armyName":"Safe","faction":"Orks","detachment":"W","points":1000,"extraArmy":1,"__proto__":{"polluted":2},` +
      `"battleline":[{"instanceId":"u","datasheetId":"d","roster":"Orks","name":"U","__proto__":{"polluted":3}}]}]}`;
    const result = parseAndValidateArmiesJson(raw);
    expect(({} as Record<string, unknown>).polluted).toBeUndefined();
    expect(result.ok).toBe(true);
    if (result.ok) {
      expect(result.warning).toContain('extraEnvelope');
      expect(result.warning).toContain('Army #1 ("Safe")');
      expect(result.warning).toContain('extraArmy');
      expect(Object.getPrototypeOf(result.armies[0])).toBe(Object.prototype);
    }
  });
});

describe('the trimmed file format (schema version 5, task 15.10)', () => {
  const mixedArmy = (): Army =>
    makeArmy({
      faction: 'Space Marines',
      subFaction: 'Blood Angels',
      battleline: [
        squad('aaaaaaaa', { datasheetId: 'squad-1', roster: 'Blood Angels', selectedOptions: [] }),
        squad('bbbbbbbb', { datasheetId: 'squad-1', roster: 'Orks', selectedOptions: ['opt'] }),
      ],
    });

  it('writes only the roster that differs from the army’s and only selected options', () => {
    const [own, other] = JSON.parse(serializeArmy(mixedArmy())).battleline;
    expect('roster' in own).toBe(false);
    expect('selectedOptions' in own).toBe(false);
    expect(other).toMatchObject({ roster: 'Orks', selectedOptions: ['opt'] });
    const [all] = JSON.parse(serializeAllArmies([mixedArmy()])).armies;
    expect(all.battleline).toEqual([own, other]);
  });

  it('exports, reads and exports again the same text apart from the army id', () => {
    const first = serializeArmy(mixedArmy());
    const read = expectOk(parseAndValidateArmyJson(first));
    const second = JSON.stringify(
      { format: ARMY_FILE_FORMAT, schemaVersion: 6, ...read, id: 'id-in-the-file' },
      null,
      2
    );
    expect(JSON.parse(second)).toEqual(JSON.parse(first));
    expect(warningOf(parseAndValidateArmyJson(first))).toBeUndefined();
  });

  it('reads a version 4 file’s explicit roster and empty options without a warning', () => {
    const result = parse(
      referenceFile({ schemaVersion: 4, battleline: [referenceUnit({ selectedOptions: [] })] })
    );
    expect(expectOk(result).battleline[0]).toEqual(referenceUnit());
    expect(warningOf(result)).toBeUndefined();
  });

  it('drops a unit whose roster is present but not a string, with a warning', () => {
    for (const roster of [null, 7, true, ['Orks'], { name: 'Orks' }]) {
      const result = parse(referenceFile({ battleline: [referenceUnit({ roster })] }));
      expect(expectOk(result).battleline, JSON.stringify(roster)).toEqual([]);
      expect(warningOf(result), JSON.stringify(roster)).toContain('malformed unit');
    }
  });

  it('keeps __proto__ as a roster or an id as plain text', () => {
    const result = parse(
      referenceFile({
        battleline: [referenceUnit({ roster: '__proto__', instanceId: '__proto__' })],
      })
    );
    const [unit] = expectOk(result).battleline;
    expect(unit.roster).toBe('__proto__');
    expect(unit.instanceId).toBe('__proto__');
    expect(Object.getPrototypeOf(unit)).toBe(Object.prototype);
  });
});

describe('the edition of an imported army (task 11.02)', () => {
  let restore: () => void = () => {};
  afterEach(() => {
    restore();
    restore = () => {};
  });

  const file = (extra: Record<string, unknown> = {}): Record<string, unknown> =>
    referenceFile({ schemaVersion: 6, ...extra });

  const allFile = (...editions: unknown[]): string =>
    JSON.stringify({
      format: ARMIES_FILE_FORMAT,
      schemaVersion: 6,
      armies: editions.map((edition, index) => {
        const { format, schemaVersion, ...entry } = file({ armyName: 'Army ' + index, edition });
        void format;
        void schemaVersion;
        return entry;
      }),
    });

  const errorOf = (text: string): string => {
    const result = parseAndValidateArmyJson(text);
    if (result.ok) throw new Error('expected a refusal');
    return result.error;
  };

  const UNAVAILABLE = "This army is for 11th Edition, which OpenForge doesn't support yet.";

  it('writes each army’s edition on export', () => {
    expect(JSON.parse(serializeArmy(makeArmy())).edition).toBe('10th');
    const both = [makeArmy(), makeArmy({ edition: '11th' })];
    const { armies } = JSON.parse(serializeAllArmies(both));
    expect(armies.map((a: StoredArmy) => a.edition)).toEqual(['10th', '11th']);
  });

  it('reads a file with no edition as 10th, silently', () => {
    for (const schemaVersion of [1, 2, 3, 4, 5, 6]) {
      const result = parse(referenceFile({ schemaVersion }));
      expect(expectOk(result).edition).toBe('10th');
      expect(warningOf(result)).toBeUndefined();
    }
  });

  it.each<[unknown, string]>([
    ['9th', '"9th"'],
    ['10TH', '"10TH"'],
    ['', '""'],
    ['__proto__', '"__proto__"'],
    ['constructor', '"constructor"'],
    ['toString', '"toString"'],
    ['x'.repeat(5000), '"' + 'x'.repeat(40) + '…"'],
    [12, '12'],
    [null, 'null'],
    [false, 'false'],
    [['11th'], 'a list'],
    [{ toString: 'not a function', valueOf: null }, 'an object'],
  ])('refuses an unrecognised edition, naming it (%#)', (edition, named) => {
    expect(errorOf(JSON.stringify(file({ edition })))).toBe(
      `"edition" is ${named}, which isn't an edition OpenForge knows. The editions it knows are "10th" and "11th".`
    );
  });

  it('never throws on a deeply nested or infinite edition', () => {
    const deep = '['.repeat(100_000) + ']'.repeat(100_000);
    const text = JSON.stringify(file({ edition: 'HERE' }));
    for (const value of [deep, '1e999']) {
      expect(errorOf(text.replace('"HERE"', value))).toContain('"edition" is ');
    }
  });

  it('refuses 11th while it is not selectable, before anything else about the army', () => {
    expect(errorOf(JSON.stringify(file({ edition: '11th' })))).toBe(UNAVAILABLE);
    expect(errorOf(JSON.stringify(file({ edition: '11th', faction: 5 })))).toBe(UNAVAILABLE);
    expect(errorOf(JSON.stringify(file({ edition: '9th', faction: 5 })))).toContain('"edition"');
  });

  it.each(['9th', '11th'])('refuses a whole all-armies file for one %s army', (edition) => {
    const result = parseAndValidateArmiesJson(allFile('10th', edition));
    expect(result.ok).toBe(false);
    if (!result.ok) {
      expect(result.error.startsWith('Army #2 ("Army 1"): ')).toBe(true);
      expect(result.error).toContain(edition === '11th' ? UNAVAILABLE : '"9th"');
    }
  });

  it('accepts 11th as soon as it is selectable, judged by 11th tables', () => {
    restore = fakeEleventhEdition({ selectable: true });
    const chapter = parse(
      file({ edition: '11th', faction: 'Blood Angels', detachment: 'Fake Detachment' })
    );
    expect(expectOk(chapter)).toMatchObject({
      edition: '11th',
      faction: 'Space Marines',
      subFaction: 'Blood Angels',
    });
    expect(warningOf(chapter)).toBeUndefined();
    // Necrons is a 10th faction that this 11th does not have.
    expect(warningOf(parse(file({ edition: '11th', faction: 'Necrons' })))).toContain(
      "isn't a recognized faction"
    );
    expect(warningOf(parse(file({ edition: '10th', faction: 'Necrons' })))).toBeUndefined();
    const foreign = parse(
      file({ edition: '11th', faction: 'Space Marines', subFaction: 'Ultramarines' })
    );
    expect(expectOk(foreign).subFaction).toBeUndefined();
    expect(warningOf(foreign)).toContain("isn't a known sub-faction");
    expect(parseAndValidateArmiesJson(allFile('10th', '11th', undefined)).ok).toBe(true);
  });
});
