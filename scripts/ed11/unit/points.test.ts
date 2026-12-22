import { describe, expect, it } from 'vitest';
import { Findings } from './findings';
import type { ModelType } from './models';
import { brackets, listing, paidWargear } from './points';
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

describe('a cost added to a squad', () => {
  it('stays in the bracket with no composition and a gap of its own', () => {
    const findings = new Findings();
    const input = card([line('2 keepers'), line('+ 1 keeper', 5)], { from: 1, to: null });
    const [bracket] = brackets(input, [model('keeper', 2, 4)], findings);
    expect(bracket.pointTiers[1]).toEqual({ composition: null, points: 5, printed: '+ 1 keeper' });
    expect(kinds(findings)).toEqual(['add-on-price copyPointTiers[0].pointTiers[1].composition']);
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

  it('leaves ids and defaults unknown without structured wargear, saying why', () => {
    const { out, findings } = run(null, []);
    expect(out.itemIds).toBeNull();
    expect(out.defaultPerModel).toBeNull();
    expect(findings).toContain('paid-item-unknown paidWargear[tin-lamp].itemIds');
  });

  it('writes null for the ids of an item it cannot find, and the ids it can', () => {
    expect(run(defaults, []).out.itemIds).toBeNull();
    expect(run(defaults).out.itemIds).toEqual(['tin-lamp']);
    expect(run(defaults).findings).toEqual([]);
  });

  it('counts none for a squad without the model, and null for an unreadable squad', () => {
    expect(run(defaults, items, { warden: 1 }).out.defaultCopies).toEqual([0]);
    expect(run(defaults, items, null).out.defaultCopies).toEqual([null]);
  });
});

describe('copies and ids of a paid item', () => {
  const item = {
    id: 'w',
    item: 'Tin Lamp',
    label: 'per lamp',
    points: 2,
    change: null,
    price: '+2',
  };
  const run = (defaults: Map<string, string[]>, items = [{ id: 'tin-lamp', name: 'Tin Lamp' }]) =>
    paidWargear([item], items, defaults, [{ printed: '', composition: null }], new Findings())[0];

  it('are 0 for an unknown squad when no model type starts with it', () => {
    expect(run(new Map([['keeper', ['staff']]])).defaultCopies).toEqual([0]);
    expect(run(new Map([['keeper', ['tin-lamp']]])).defaultCopies).toEqual([null]);
  });

  it('name an id once, though a weapon and a piece of wargear both have it', () => {
    const twice = { id: 'tin-lamp', name: 'Tin Lamp' };
    expect(run(new Map(), [twice, twice]).itemIds).toEqual(['tin-lamp']);
  });
});

describe('a listing elsewhere', () => {
  it('writes its paid items\u2019 names cleaned', () => {
    const other = gwCard({
      wargear: [
        {
          id: 'w',
          item: 'Tin\u2011Lamp',
          label: 'per lamp',
          points: 2,
          change: null,
          price: '+2',
        },
      ],
    });
    expect(listing(other, [], new Findings(), 0).paidWargear[0].name).toBe('Tin-Lamp');
  });
});
