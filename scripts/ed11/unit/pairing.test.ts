import { describe, expect, it } from 'vitest';
import { Findings } from './findings';
import { buildModels } from './models';
import { pair } from './pairing';
import type { Sheet, SheetModel } from './sheet';

const model = (name: string, min = 1, max = min): SheetModel => ({ name, min, max });

const sheet = (source: Sheet['source'], models: SheetModel[], unread?: string[]): Sheet => ({
  source,
  name: 'Keeper Watch',
  statlines: [],
  weapons: [],
  models,
  unread,
  keywords: [],
  factionKeywords: [],
  abilities: [],
  options: [],
  loadout: [],
});

const rows = [model('Warden'), model('Keeper (Hook)'), model('Keeper with lamp', 1, 2)];

const build = (kdc: SheetModel[], gdc: SheetModel[], rulings = new Map<string, unknown>()) => {
  const findings = new Findings(rulings);
  const out = buildModels([sheet('gdc', gdc), sheet('kdc', kdc)], findings);
  return { out, findings: findings.list };
};

const counts = (out: ReturnType<typeof buildModels>) => out.map((m) => [m.id, m.min, m.max]);

describe('pair with rows that share a name', () => {
  it('gives a line of the shared name to the rows together', () => {
    const { together, each } = pair(rows, [model('Warden'), model('Keepers', 2, 3)], true);
    expect(together).toEqual([{ lines: [model('Keepers', 2, 3)], rows: [1, 2] }]);
    expect(each).toEqual([model('Warden'), undefined, undefined]);
  });

  it('lets a line that one row alone has pair with that row', () => {
    const base = [model('Keeper'), model('Keeper with lamp')];
    const { together, each } = pair(base, [model('Keepers')], true);
    expect(together).toEqual([]);
    expect(each).toEqual([model('Keepers'), undefined]);
  });

  it('groups nothing when the model list is not 40kdc’s', () => {
    expect(pair(rows, [model('Keepers', 2, 3)], false).together).toEqual([]);
  });

  it('pairs rows of one name that the text names apart', () => {
    const { each, together } = pair(
      rows,
      [model('Keeper (Hook)'), model('Keeper with lamp')],
      true
    );
    expect(together).toEqual([]);
    expect(each.map((m) => m?.name)).toEqual([undefined, 'Keeper (Hook)', 'Keeper with lamp']);
  });
});

describe('buildModels with a line for several rows', () => {
  it('agrees with each row when the line is their sum, keeping the rows’ own names', () => {
    const { out, findings } = build(rows, [model('Warden'), model('Keepers', 2, 3)]);
    expect(counts(out)).toEqual([
      ['warden', 1, 1],
      ['keeper-hook', 1, 1],
      ['keeper-with-lamp', 1, 2],
    ]);
    expect(findings).toEqual([]);
  });

  it('adds up identical rows', () => {
    const same = [model('Keeper'), model('Keeper')];
    const { out, findings } = build(same, [model('Keepers', 2)]);
    expect(counts(out)).toEqual([
      ['keeper', 1, 1],
      ['keeper-2', 1, 1],
    ]);
    expect(findings).toEqual([]);
  });

  it('keeps 40kdc’s name for each row, so that its wargear still finds them', () => {
    const { out } = build(rows, [model('Warden'), model('Keepers', 2, 3)]);
    expect(out.map((m) => m.keys)).toEqual([['warden'], ['keeper hook'], ['keeper with lamp']]);
    const same = build([model('Keeper'), model('Keeper')], [model('Keepers', 2)]).out;
    expect(same.map((m) => m.names)).toEqual([{ kdc: 'Keeper' }, { kdc: 'Keeper' }]);
  });

  it('leaves every such row unknown, with gaps giving the line, when it is not their sum', () => {
    const line = { ...model('Keepers', 2, 4), line: '2-4 Keepers' };
    const { out, findings } = build(rows, [model('Warden'), line]);
    expect(counts(out)).toEqual([
      ['warden', 1, 1],
      ['keeper-hook', null, null],
      ['keeper-with-lamp', null, null],
    ]);
    expect(findings.map((f) => `${f.category} ${f.path}`)).toEqual([
      'gap models[keeper-hook].min',
      'gap models[keeper-hook].max',
      'gap models[keeper-with-lamp].min',
      'gap models[keeper-with-lamp].max',
    ]);
    expect(findings[0].detail).toContain('game-datacards: "2-4 Keepers"');
  });

  it('lets a ruling set a row the line leaves unknown', () => {
    const rulings = new Map([['models[keeper-hook].min', '0']]);
    const { out } = build(rows, [model('Keepers', 9)], rulings);
    expect(out[1].min).toBe(0);
    expect(out[2].min).toBeNull();
  });

  it('notes each unread composition line with its source', () => {
    const findings = new Findings();
    buildModels([sheet('wahapedia', [model('Warden')], ['A Moth'])], findings);
    expect(findings.list.filter((f) => f.category === 'note')).toEqual([
      {
        category: 'note',
        kind: 'composition-line-not-read',
        path: 'models',
        detail: 'Wahapedia: "A Moth"',
      },
    ]);
  });
});
