import { describe, expect, it } from 'vitest';
import { Findings } from './findings';
import type { ModelType } from './models';
import { parseSquad, squadSizes } from './points';
import { gwCard } from './unitFixture';

const model = (id: string, min: number | null, max: number | null): ModelType => ({
  id,
  name: id,
  min,
  max,
  statlineId: null,
  keys: [id],
  names: {},
});

describe('parseSquad "N models"', () => {
  it('gives all of them to a lone model type', () => {
    expect(parseSquad('7 models', [model('keeper', null, null)])).toEqual({ keeper: 7 });
    expect(parseSquad('1 model', [model('keeper', 1, 1)])).toEqual({ keeper: 1 });
  });

  it('takes the fixed leader first and gives the rest to the one ranged type', () => {
    const models = [model('warden', 1, 1), model('keeper', 2, 4)];
    expect(parseSquad('5 models', models)).toEqual({ warden: 1, keeper: 4 });
    expect(parseSquad('3 models', models)).toEqual({ warden: 1, keeper: 2 });
  });

  it('handles several fixed types, with or without a ranged one', () => {
    const fixed = [model('warden', 1, 1), model('bearer', 2, 2)];
    expect(parseSquad('3 models', fixed)).toEqual({ warden: 1, bearer: 2 });
    expect(parseSquad('4 models', fixed)).toBeNull();
    expect(parseSquad('6 models', [...fixed, model('keeper', 2, 4)])).toEqual({
      warden: 1,
      bearer: 2,
      keeper: 3,
    });
  });

  it('refuses a rest outside the ranged type, two ranged types and an unknown bound', () => {
    const models = [model('warden', 1, 1), model('keeper', 2, 4)];
    expect(parseSquad('2 models', models)).toBeNull();
    expect(parseSquad('6 models', models)).toBeNull();
    expect(parseSquad('5 models', [model('bearer', 1, 6), model('keeper', 2, 4)])).toBeNull();
    expect(parseSquad('5 models', [model('warden', 1, 1), model('keeper', 2, null)])).toBeNull();
  });

  it('refuses a ranged type whose minimum is unknown', () => {
    const models = [model('warden', 1, 1), model('keeper', null, 4)];
    expect(parseSquad('5 models', models)).toBeNull();
  });

  it('records a split that cannot be decided as a gap', () => {
    const findings = new Findings();
    const card = gwCard({
      costBlocks: [
        {
          key: 'a',
          heading: 'ANY',
          copies: null,
          lines: [{ key: 'l', squad: '5 models', points: 10, change: null, price: '10 pts' }],
        },
      ],
    });
    const sizes = squadSizes(card, [model('bearer', 1, 6), model('keeper', 2, 4)], findings);
    expect(sizes).toEqual([{ printed: '5 models', composition: null }]);
    expect(findings.list.map((f) => [f.category, f.kind, f.path])).toEqual([
      ['gap', 'squad-composition', 'squadSizes[0].composition'],
    ]);
  });
});
