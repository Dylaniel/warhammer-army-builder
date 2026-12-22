import { describe, expect, it } from 'vitest';
import { Findings } from './findings';
import type { ModelType } from './models';
import { brackets, paidWargear, parseSquad, squadSizes } from './points';
import type { GwUnit } from '../gwPage';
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

describe('parseSquad named models', () => {
  const models = [model('warden', 1, 1), model('keeper', 2, 4)];

  it('refuses an uncounted part, an unknown name and a name given twice', () => {
    expect(parseSquad('2 Keepers, friends', models)).toBeNull();
    expect(parseSquad('1 Warden, 2 Moths', models)).toBeNull();
    expect(parseSquad('2 Keepers and 1 Keeper', models)).toBeNull();
  });

  it('refuses "N models" when a maximum is unknown, even with nothing left over', () => {
    const open = [model('warden', 1, 1), model('keeper', 0, null)];
    expect(parseSquad('1 model', open)).toBeNull();
  });
});

type Line = GwUnit['costBlocks'][number]['lines'][number];

const line = (squad: string, points: number | null = 10): Line => ({
  key: squad,
  squad,
  points,
  change: null,
  price: 'free?',
});

const card = (lines: Line[], copies: { from: number; to: number | null } | null = null) =>
  gwCard({ costBlocks: [{ key: 'a', heading: 'ANY', copies, lines }] });

const kinds = (findings: Findings) => findings.list.map((f) => `${f.kind} ${f.path}`);

describe('squadSizes outside the composition', () => {
  const notes = (printed: string, models: ModelType[]) => {
    const findings = new Findings();
    squadSizes(card([line(printed)]), models, findings);
    return findings.list.map((f) => f.detail);
  };
  const keeper = [model('keeper', 2, 4)];

  it('notes a count below the minimum or above the maximum, but not at either', () => {
    expect(notes('1 keeper', keeper)).toEqual([
      'official squad "1 keeper" has 1 of keeper, whose composition says 2-4',
    ]);
    expect(notes('5 keepers', keeper)).toHaveLength(1);
    expect(notes('2 keepers', keeper)).toEqual([]);
    expect(notes('4 keepers', keeper)).toEqual([]);
  });

  it('counts a model the squad leaves out as none, and skips unknown bounds', () => {
    const models = [model('warden', 1, 1), model('keeper', 2, 4)];
    expect(notes('2 keepers', models)).toEqual([
      'official squad "2 keepers" has 0 of warden, whose composition says 1-1',
    ]);
    expect(notes('2 wardens, 2 keepers', [model('warden', null, 1), ...keeper])).toEqual([]);
    expect(notes('2 keepers', [model('warden', 1, null), ...keeper])).toEqual([]);
  });
});

describe('brackets', () => {
  const models = [model('warden', 1, 1), model('keeper', 2, 4)];
  const run = (input: GwUnit) => {
    const findings = new Findings();
    return { out: brackets(input, models, findings), findings };
  };

  it('reports a card with no price', () => {
    expect(kinds(run(gwCard({ costBlocks: [] })).findings)).toEqual(['no-points copyPointTiers']);
  });

  it('writes null copies, with gaps, for what it cannot read', () => {
    const { out, findings } = run(card([line('some friends', null)]));
    expect(out).toEqual([
      {
        minCopy: null,
        maxCopy: null,
        pointTiers: [{ composition: null, points: null, printed: 'some friends' }],
      },
    ]);
    expect(kinds(findings)).toEqual([
      'copy-range copyPointTiers[0]',
      'squad-composition copyPointTiers[0].pointTiers[0].composition',
      'points copyPointTiers[0].pointTiers[0].points',
    ]);
  });

  it('notes two prices for one make-up however it is printed', () => {
    const notes = (...lines: Line[]) =>
      run(card(lines, { from: 1, to: null })).findings.list.filter((f) => f.category === 'note');
    const one = '1 warden, 2 keepers';
    const same = '2 keepers, 1 warden';
    expect(notes(line(one, 10), line(same, 12)).map((f) => f.kind)).toEqual(['two-prices']);
    expect(notes(line(one, 10), line(same, 10))).toEqual([]);
    expect(notes(line(one, 10), line('1 warden, 3 keepers', 12))).toEqual([]);
  });

  it('does not take two unreadable squads for one', () => {
    const { findings } = run(card([line('some friends', 10), line('more friends', 12)]));
    expect(findings.list.filter((f) => f.kind === 'two-prices')).toEqual([]);
  });
});

describe('paidWargear', () => {
  const lamp = (points: number | null = 2) => ({
    id: 'p',
    label: 'per Tin Lamp',
    item: 'Tin Lamp',
    points,
    change: null,
    price: 'free?',
  });
  const items = [{ id: 'tin-lamp', name: 'Tin Lamp' }];
  const defaults = new Map([['keeper', ['tin-lamp']]]);
  const run = (
    given: Parameters<typeof paidWargear>[2],
    known = items,
    composition: Record<string, number> | null = { keeper: 3 },
    points: number | null = 2
  ) => {
    const findings = new Findings();
    const [out] = paidWargear(
      [lamp(points)],
      known,
      given,
      [{ printed: '', composition }],
      findings
    );
    return { out, findings: kinds(findings) };
  };

  it('reports an unreadable price', () => {
    expect(run(defaults, items, { keeper: 3 }, null).findings).toEqual([
      'points paidWargear[tin-lamp].points',
    ]);
  });

  it('reports an item no wargear is called, and leaves its defaults unknown', () => {
    const { out, findings } = run(defaults, []);
    expect(out.defaultPerModel).toBeNull();
    expect(findings).toEqual([
      'paid-item-unknown paidWargear[tin-lamp].itemIds',
      'paid-defaults paidWargear[tin-lamp].defaultPerModel',
      'paid-defaults paidWargear[tin-lamp].defaultCopies[0]',
    ]);
  });

  it('leaves defaults unknown without structured wargear, without blaming the item', () => {
    const { out, findings } = run(null, []);
    expect(out.defaultPerModel).toBeNull();
    expect(findings).not.toContain('paid-item-unknown paidWargear[tin-lamp].itemIds');
    expect(run(null).out.defaultPerModel).toBeNull();
  });

  it('counts none for a squad without the model, and null for an unreadable squad', () => {
    expect(run(defaults, items, { warden: 1 }).out.defaultCopies).toEqual([0]);
    expect(run(defaults, items, null).out.defaultCopies).toEqual([null]);
  });
});
