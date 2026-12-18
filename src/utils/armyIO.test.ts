import { describe, it, expect } from 'vitest';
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

  it('accepts a valid old-format army whose text is exactly at the limit', () => {
    // Pad armyName so the exported JSON is exactly MAX_IMPORT_JSON_LENGTH characters.
    const pad = MAX_IMPORT_JSON_LENGTH - JSON.stringify(makeArmy()).length;
    const atLimit = JSON.stringify(makeArmy({ armyName: `Test Army${'x'.repeat(pad)}` }));
    expect(atLimit.length).toBe(MAX_IMPORT_JSON_LENGTH);
    const army = expectOk(parseAndValidateArmyJson(atLimit));
    expect(army.armyName).toHaveLength('Test Army'.length + pad);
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
      [referenceFile({ armyName: 5 }), '"armyName" must be a string.'],
      [referenceFile({ faction: null }), '"faction" must be a string.'],
      [referenceFile({ detachment: 1 }), '"detachment" must be a string.'],
      [referenceFile({ points: '1' }), '"points" must be a finite number.'],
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

describe('parseAndValidateArmyJson: the file format and version (task 6.19e)', () => {
  it('refuses a schemaVersion above the known one as made by a newer version', () => {
    for (const schemaVersion of [5, 99, 2.5e9]) {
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

  it('reads schemaVersion 1, 2, 3 and 4', () => {
    for (const schemaVersion of [1, 2, 3, 4]) {
      expect(parse(referenceFile({ schemaVersion })).ok).toBe(true);
    }
  });

  it('refuses a format that is not openforge-army rather than guessing', () => {
    for (const format of ['something-else', 'OPENFORGE-ARMY', '', null, 5, true, {}, []]) {
      expectRejected(parse({ ...makeArmy(), format }), `isn't "openforge-army"`);
    }
  });

  it('refuses a file with the header removed loudly, as an older build does for a new export', () => {
    // Without `format` it is read as an old full copy, whose units need a string "id". A
    // reference unit has `instanceId` instead, so an older build (same check) rejects a new export.
    const { format: _f, schemaVersion: _v, ...headerless } = referenceFile();
    void _f;
    void _v;
    expectRejected(parse(headerless), 'each unit needs a string "id" and "name"');
  });
});

describe('parseAndValidateArmyJson: valid old-format armies', () => {
  it('accepts a valid army and returns it as a stored army with the 6.19a fields', () => {
    const army = expectOk(parse(makeArmy()));
    expect(army.armyName).toBe('Test Army');
    expect(army.faction).toBe('Orks');
    expect(army.points).toBe(2000);
    expect(army.battleline).toHaveLength(1);
    expect(army.battleline[0]).toEqual({
      instanceId: 'squad-1',
      datasheetId: 'squad-1',
      roster: 'Orks',
      name: 'Squad',
      composition: { boss: 1, grunt: 4 },
    });
  });

  it('returns the sanitized full army for the choice comparison', () => {
    const result = parse(makeArmy());
    expect(result.ok && result.legacy?.battleline[0].id).toBe('squad-1');
    expect(result.ok && result.legacy?.battleline[0].totalPoints).toBe(80);
  });

  it('gives a unit with an empty or blank id a fresh id, so it can be opened (task 6.18)', () => {
    const army = expectOk(
      parse(makeArmy({ battleline: [squad(''), squad('   '), squad('keep')] }))
    );
    const ids = army.battleline.map((unit) => unit.instanceId);
    expect(ids[2]).toBe('keep');
    expect(ids.every((id) => id.trim() !== '')).toBe(true);
    expect(new Set(ids).size).toBe(3);
  });

  it('ignores the id in the file and makes a new one', () => {
    const army = expectOk(parse(makeArmy({ id: 'id-in-the-file' })));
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
      const army = expectOk(parse(file));
      expect(typeof army.id).toBe('string');
      expect(army.id.trim()).not.toBe('');
    }
  });

  it('defaults missing unit arrays to []', () => {
    const { battleline: _b, ...rest } = makeArmy();
    void _b;
    const army = expectOk(parse(rest));
    expect(army.battleline).toEqual([]);
    expect(army.characters).toEqual([]);
  });

  it('imports an unrecognized faction with a warning, not an error', () => {
    const result = parse(makeArmy({ faction: 'Made Up Faction' }));
    expect(result.ok).toBe(true);
    expect(warningOf(result)).toContain('recognized');
  });

  it('migrates a legacy chapter faction to Space Marines plus sub-faction', () => {
    const army = expectOk(parse(makeArmy({ faction: 'Blood Angels' })));
    expect(army.faction).toBe('Space Marines');
    expect(army.subFaction).toBe('Blood Angels');
  });

  it('warns, without failing, when points is not a sane positive whole number', () => {
    const result = parse(makeArmy({ points: -5 }));
    expect(result.ok).toBe(true);
    expect(warningOf(result)).toContain('points');
  });

  it('warns, without failing, for points of 0 or a fraction', () => {
    // Checked against the guard in armyIO.ts: 0 fails `points < 1`, 1.5 is not an integer.
    // Values above the 4,000 limit are refused outright (task 6.21; see the limit tests).
    for (const points of [0, 1.5]) {
      const result = parse(makeArmy({ points }));
      expect(result.ok).toBe(true);
      expect(warningOf(result)).toContain(`"points" (${points})`);
    }
  });

  it('imports a negative army points value as 0, and says so', () => {
    for (const points of [-1, -2000, -0.5]) {
      const result = parse(makeArmy({ points }));
      expect(expectOk(result).points).toBe(0);
      expect(warningOf(result)).toContain(`"points" (${points})`);
      expect(warningOf(result)).toContain('imported with 0 points');
    }
  });

  it('keeps 0 as 0 with the existing warning, and a fraction as it is', () => {
    const zero = parse(makeArmy({ points: 0 }));
    const fraction = parse(makeArmy({ points: 1.5 }));
    expect(expectOk(zero).points).toBe(0);
    expect(expectOk(fraction).points).toBe(1.5);
    expect(warningOf(zero)).not.toContain('negative');
  });

  it('does not warn about points for a sane whole number', () => {
    const result = parse(makeArmy({ points: 2000 }));
    expect(result.ok).toBe(true);
    expect(warningOf(result)).toBeUndefined();
  });
});

describe('parseAndValidateArmyJson: old files keep datasheetId and roster (task 6.19e)', () => {
  const stored = (extra: Record<string, unknown>): StoredUnit =>
    expectOk(
      parse(makeArmy({ battleline: [squad('squad-1-1700000000000-1', extra as Partial<Unit>)] }))
    ).battleline[0];

  it('keeps a non-blank datasheetId and roster from the file', () => {
    const unit = stored({ datasheetId: 'boyz', roster: 'Necrons' });
    expect(unit.datasheetId).toBe('boyz');
    expect(unit.roster).toBe('Necrons');
    expect(unit.instanceId).toBe('squad-1-1700000000000-1');
  });

  it('falls back to the id without its suffix and to the unit faction when they are absent', () => {
    const unit = stored({});
    expect(unit.datasheetId).toBe('squad-1');
    expect(unit.roster).toBe('Orks');
  });

  it('ignores a blank, whitespace or non-string datasheetId and roster', () => {
    for (const bad of ['', '   ', 5, null, ['boyz'], {}]) {
      const unit = stored({ datasheetId: bad, roster: bad });
      expect(unit.datasheetId).toBe('squad-1');
      expect(unit.roster).toBe('Orks');
    }
  });

  it('gives a unit with a blank id a new usable id, so it can be stored', () => {
    const army = expectOk(
      parse(makeArmy({ battleline: [squad('', { name: 'Boyz' }), squad('   ', { name: 'Boyz' })] }))
    );
    const ids = army.battleline.map((u) => u.instanceId);
    expect(new Set(ids).size).toBe(2);
    for (const unit of army.battleline) {
      expect(unit.instanceId.trim()).not.toBe('');
      expect(unit.datasheetId).toBe('Boyz');
    }
  });
});

describe('parseAndValidateArmyJson: quantity is a whole number of at least 1 (task 6.19e)', () => {
  const quantityOf = (quantity: unknown): { unit: StoredUnit; warning: string | undefined } => {
    const result = parse(
      makeArmy({ battleline: [squad('q', { quantity } as unknown as Partial<Unit>)] })
    );
    return { unit: expectOk(result).battleline[0], warning: warningOf(result) };
  };

  it('keeps a whole quantity above 1', () => {
    const { unit, warning } = quantityOf(3);
    expect(unit.quantity).toBe(3);
    expect(warning).toBeUndefined();
  });

  it('treats 1 as the default and stores nothing', () => {
    const { unit, warning } = quantityOf(1);
    expect(unit.quantity).toBeUndefined();
    expect(warning).toBeUndefined();
  });

  it('drops 0, a negative, a fraction, a string, null and an absurd value, with a warning', () => {
    for (const bad of [0, -1, 2.5, '2', null, 1e300, true]) {
      const { unit, warning } = quantityOf(bad);
      expect(unit.quantity).toBeUndefined();
      expect(warning).toContain('malformed');
    }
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
    expect(result.ok && result.legacy).toBeUndefined();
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
      JSON.stringify({ format: 'openforge-army', schemaVersion: 4, ...toStoredArmy(army) }, null, 2)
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
        'roster',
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
    expect(parsed.schemaVersion).toBe(4);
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
      roster: 'Orks',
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

describe('parseAndValidateArmyJson: hostile old-format input', () => {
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
      // exact own keys and the prototype: no "__proto__" or "constructor" key survives.
      expect(Object.keys(unit.composition ?? {})).toEqual([]);
      expect(Object.getPrototypeOf(unit.composition)).toBe(Object.prototype);
      const legacy = result.legacy?.battleline[0];
      expect(Object.keys(legacy?.modelGroups ?? {})).toEqual([]);
      expect(Object.getPrototypeOf(legacy?.modelGroups)).toBe(Object.prototype);
    }
  });

  it("keeps a hostile army's result a plain stored army with no datasheet content or prices", () => {
    const raw =
      '{"armyName":"A","faction":"Orks","detachment":"","points":1000,"battleline":[' +
      '{"id":"a","name":"A","basePoints":1e999,"totalPoints":"lots","weapons":[null]},' +
      '{"id":"b","name":"B","basePoints":-50,"totalPoints":null},' +
      '{"id":"c","name":"C","basePoints":"x","totalPoints":-1e999}]}';
    const result = parseAndValidateArmyJson(raw);
    expect(result.ok).toBe(true);
    if (result.ok) {
      for (const unit of allStored(result.army)) {
        expect(Object.keys(unit).sort()).toEqual(['datasheetId', 'instanceId', 'name', 'roster']);
      }
      expect(result.warning).toContain('malformed');
    }
  });

  it('rejects a non-finite army points value', () => {
    const raw = '{"armyName":"A","faction":"Orks","detachment":"","points":1e999}';
    expectRejected(parseAndValidateArmyJson(raw), '"points" must be a finite number.');
  });

  it('gives duplicate unit ids unique ids', () => {
    const army = expectOk(
      parse(
        makeArmy({
          characters: [squad('dup')],
          battleline: [squad('dup'), squad('dup'), squad('other')],
        })
      )
    );
    const ids = allStored(army).map((u) => u.instanceId);
    expect(ids).toHaveLength(4);
    expect(new Set(ids).size).toBe(4);
    // The first occurrence keeps its id and unrelated ids are untouched.
    expect(army.characters[0].instanceId).toBe('dup');
    expect(ids).toContain('other');
    // The re-id'd copies still point at the same datasheet.
    expect(army.battleline[0].datasheetId).toBe('dup');
  });

  it('raises a unit below its minimum size before storing it', () => {
    const tiny = squad('tiny', { composition: { boss: 1, grunt: 0 }, totalPoints: 1 });
    const army = expectOk(parse(makeArmy({ battleline: [tiny] })));
    expect(army.battleline[0].composition).toEqual({ boss: 1, grunt: 4 });
  });

  it('clamps an absurd model count to the group maximum', () => {
    const huge = squad('huge', { composition: { boss: 1, grunt: 1e9 } });
    const army = expectOk(parse(makeArmy({ battleline: [huge] })));
    expect(army.battleline[0].composition).toEqual({ boss: 1, grunt: 9 });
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
    const result = parse(raw);
    expect(result.ok).toBe(true);
    if (result.ok) {
      expect(result.legacy?.battleline[0].options.map((o) => o.id)).toEqual(['ok']);
      expect(result.legacy?.battleline[0].weapons).toEqual([]);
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
    const result = parse(raw);
    expect(result.ok).toBe(true);
    if (result.ok) {
      const unit = result.legacy?.battleline[0] as Unit;
      expect(Object.keys(unit.modelGroups ?? {}).sort()).toEqual(['boss', 'grunt']);
      expect(unit.pointTiers).toEqual([{ composition: { boss: 1, grunt: 4 }, points: 80 }]);
      expect(unit.composition).toEqual({ boss: 1, grunt: 4 });
      expect(unit.abilities).toEqual(['Feel No Pain']);
      expect(result.army.battleline[0].composition).toEqual({ boss: 1, grunt: 4 });
      expect(result.warning).toContain('malformed');
    }
  });
});

describe('parseAndValidateArmyJson: the 4,000-point limit on the points field (task 6.21)', () => {
  it('imports a points limit of exactly 4,000, in both formats', () => {
    expect(expectOk(parse(makeArmy({ points: 4000 }))).points).toBe(4000);
    expect(expectOk(parse(referenceFile({ points: 4000 }))).points).toBe(4000);
  });

  it('refuses a points limit of 4,001 with a message naming the limit, in both formats', () => {
    for (const file of [makeArmy({ points: 4001 }), referenceFile({ points: 4001 })]) {
      const result = parse(file);
      expectRejected(result, '"points" (4,001)');
      expectRejected(result, '4,000-point limit');
    }
  });

  it('refuses a very large or fractional points limit above 4,000', () => {
    for (const points of [200000, 4000.5, Number.MAX_SAFE_INTEGER + 1]) {
      expectRejected(parse(makeArmy({ points })), '4,000-point limit');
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

  it('writes schemaVersion 4 and a unit’s wargear, and leaves the field out of a unit without', () => {
    const parsed = JSON.parse(serializeArmy(withWargear()));
    expect(parsed.schemaVersion).toBe(4);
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
    const second = JSON.stringify({ format: 'openforge-army', schemaVersion: 4, ...army }, null, 2);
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

  it('refuses version 5 as made by a newer version, so no choice is dropped silently', () => {
    expectRejected(
      parse(referenceFile({ schemaVersion: 5 })),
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

  it('reads valid, blank and invalid source in legacy full-copy files', () => {
    const valid = parse(makeArmy({ source: '  Legacy Author  ' }));
    expect(expectOk(valid).source).toBe('Legacy Author');
    expect(valid.ok && valid.legacy?.source).toBe('Legacy Author');
    expect(warningOf(valid)).toBeUndefined();

    const blank = parse(makeArmy({ source: '   ' }));
    expect('source' in expectOk(blank)).toBe(false);
    expect(blank.ok && 'source' in (blank.legacy ?? {})).toBe(false);
    expect(warningOf(blank)).toBeUndefined();

    for (const bad of [null, 99, {}]) {
      const result = parse(makeArmy({ source: bad as unknown as string }));
      expect('source' in expectOk(result)).toBe(false);
      expect(result.ok && 'source' in (result.legacy ?? {})).toBe(false);
      expect(warningOf(result)).toContain('"source" must be a string, so it was dropped.');
    }
  });

  it('round-trips export -> import -> export byte-identically apart from id when source is set', () => {
    const first = serializeArmy(makeArmy({ source: 'Regional GT' }));
    const parsed = expectOk(parseAndValidateArmyJson(first));
    const reExported = JSON.stringify(
      { format: 'openforge-army', schemaVersion: 4, ...parsed },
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

  it('serializeAllArmies writes openforge-armies header, schemaVersion 4, known fields, source and empty list', () => {
    expect(JSON.parse(serializeAllArmies([]))).toEqual({
      format: ARMIES_FILE_FORMAT,
      schemaVersion: 4,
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
    expect(parsed.schemaVersion).toBe(4);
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
      JSON.stringify(armiesEnvelope(undefined, { schemaVersion: 5 }))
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
