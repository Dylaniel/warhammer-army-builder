import { describe, expect, it } from 'vitest';
import { parseRulings } from './rulings';

const ruling = { unit: 'u', field: 'f', value: 'present', source: 's', reason: 'r' };
const parse = (...rulings: object[]) => parseRulings(JSON.stringify({ rulings }), 'rulings.json');

describe('parseRulings', () => {
  it('reads a text or a number as the value', () => {
    expect(parse(ruling, { ...ruling, field: 'g', value: 3 }).map((r) => r.value)).toEqual([
      'present',
      3,
    ]);
  });

  it('refuses any other value and a missing one, naming the ruling', () => {
    for (const value of [true, null, { a: 1 }, [1]])
      expect(() => parse({ ...ruling, value })).toThrow(
        `rulings.json: the ruling u f has the value ${JSON.stringify(value)}; it takes`
      );
    expect(() => parse({ ...ruling, value: undefined })).toThrow('the ruling u f has no "value"');
  });

  it('refuses two rulings for one field of a unit', () => {
    expect(() => parse(ruling, { ...ruling, value: 'absent' })).toThrow('two rulings for u f');
  });
});

describe('a ruling for a known field', () => {
  const refused: [string, unknown][] = [
    ['statlines[keeper].save', 'banana'],
    ['statlines[keeper].save', 1],
    ['statlines[keeper].toughness', 0],
    ['statlines[keeper].movement', '5 inches'],
    ['statlines[keeper].movement', '+'],
    ['statlines[keeper].movement', '20++'],
    ['statlines[keeper].movement', '-+'],
    ['statlines[keeper].movement', 'D6+'],
    ['statlines[keeper].movement', '-5+'],
    ['statlines[keeper].toughness', '4+'],
    ['statlines[keeper].invulnerableSave', 'present'],
    ['models[keeper].min', -5],
    ['models[keeper].max', 2.5],
    ['weapons[rake].range', 'far'],
    ['weapons[rake].skill', 9],
    ['weapons[rake].armourPenetration', 1],
    ['weapons[rake].damage', 'D7'],
    ['weapons[rake].abilities[glow]', 'yes'],
    ['weapons[rake].abilities[glow]', 'D9'],
    ['weapons[rake].abilities[glow]', 'd3'],
    ['weapons[rake].abilities[glow]', 'D6+'],
    ['weapons[rake].abilities[glow]', ''],
    ['keywords[lantern]', 'yes'],
    ['factionKeywords[moth]', 1],
    ['abilities[glow].text', ' '],
    ['abilities[glow].text', 4],
    ['abilities[glow].text', 4.5],
    ['abilities[glow].text', '4.5'],
    ['abilities[glow].text', '+4'],
    ['statlines[keeper].wounds', 0],
    ['statlines[keeper].leadership', '-'],
    ['statlines[keeper].objectiveControl', -1],
    ['weapons[rake].attacks', '-'],
    ['weapons[rake].strength', 'D4'],
    ['factionKeywords[moth]', 'none'],
    ['models[keeper].max', -1],
  ];
  const accepted: [string, unknown][] = [
    ['statlines[keeper].save', 3],
    ['statlines[keeper].save', '-'],
    ['statlines[keeper].movement', '2D6'],
    ['statlines[keeper].movement', '20+'],
    ['weapons[rake].skill', 'N/A'],
    ['statlines[keeper].invulnerableSave', 'none'],
    ['models[keeper].min', 0],
    ['weapons[rake].range', 'Melee'],
    ['weapons[rake].attacks', 'D6+1'],
    ['weapons[rake].skill', '-'],
    ['weapons[rake].armourPenetration', -2],
    ['weapons[rake].abilities[glow]', 'absent'],
    ['weapons[rake].abilities[glow]', '2+: non-kite'],
    ['weapons[rake].abilities[glow]', ': kite/lamp'],
    ['weapons[rake].abilities[glow]', 'D3'],
    ['weapons[rake].abilities[glow]', 'D6+1'],
    ['weapons[rake].abilities[glow]', '2'],
    ['weapons[rake].abilities[glow]', '4+'],
    ['weapons[rake].abilities[glow]', 'D3: non-kite'],
    ['keywords[lantern]', 'present'],
    ['abilities[glow].text', 'It glows.'],
    ['abilities[glow].text', 'It glows.\nThen it stops.'],
    ['statlines[keeper].toughness', 1],
    ['statlines[keeper].wounds', 12],
    ['statlines[keeper].leadership', '6'],
    ['statlines[keeper].objectiveControl', 0],
    ['statlines[keeper].objectiveControl', '-'],
    ['weapons[rake].strength', 'D6+2'],
    ['weapons[rake].damage', 0],
    ['factionKeywords[moth]', 'absent'],
    ['models[keeper].max', 3],
  ];

  it.each(refused)('refuses %s set to %j', (field, value) => {
    expect(() => parse({ ...ruling, field, value })).toThrow(`the ruling u ${field} has the value`);
  });

  it.each(accepted)('accepts %s set to %j', (field, value) => {
    expect(parse({ ...ruling, field, value })[0].value).toBe(value);
  });
});
