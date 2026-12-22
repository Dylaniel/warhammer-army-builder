import { describe, expect, it } from 'vitest';
import { parseCopyRange, parseGwPage, parsePrice } from './gwPage';
import {
  costBlock,
  div,
  linkBlock,
  markedCard,
  pageHtml,
  span,
  unitCard,
  wargearBlock,
} from './pageFixture';

describe('parseCopyRange', () => {
  it('reads every heading form', () => {
    expect(parseCopyRange('YOUR UNIT COSTS')).toEqual({ from: 1, to: null });
    expect(parseCopyRange('YOUR 1ST UNIT COSTS')).toEqual({ from: 1, to: 1 });
    expect(parseCopyRange('YOUR 2ND + UNIT COSTS')).toEqual({ from: 2, to: null });
    expect(parseCopyRange('YOUR 1ST TO 2ND UNITS COST')).toEqual({ from: 1, to: 2 });
    expect(parseCopyRange('YOUR 3RD + UNIT COSTS')).toEqual({ from: 3, to: null });
    expect(parseCopyRange('YOUR 1ST TO 3RD UNITS COST')).toEqual({ from: 1, to: 3 });
    expect(parseCopyRange('YOUR 4TH + UNIT COSTS')).toEqual({ from: 4, to: null });
  });

  it('returns null for a heading it does not know', () => {
    expect(parseCopyRange('YOUR EVERY OTHER UNIT COSTS')).toBeNull();
  });
});

describe('parsePrice', () => {
  it('takes the number before "pts" as the current cost', () => {
    expect(parsePrice('40 pts')).toMatchObject({ points: 40, change: null });
    expect(parsePrice('\u25b2 (+5) 40 pts')).toMatchObject({ points: 40, change: 5 });
    expect(parsePrice('\u25bc (-15) 1,250 pts')).toMatchObject({ points: 1250, change: -15 });
  });

  it('gives no number for an unknown format', () => {
    expect(parsePrice('about 40 pts')).toMatchObject({ points: null, price: 'about 40 pts' });
  });
});

describe('parseGwPage', () => {
  const card = unitCard(
    'id-lamp',
    'Lamp Wardens',
    costBlock('YOUR 1ST TO 2ND UNITS COST', [
      ['2 Lampers, 1 Wick', '40 pts'],
      [['$undefined', '6 models'], '\u25b2 (+5) 75 pts'],
    ]),
    costBlock('YOUR 3RD + UNIT COSTS', [['2 Lampers, 1 Wick', '50 pts']], 'later'),
    wargearBlock([['per Brass Lantern', '\u25bc (-1) 4 pts', 'gear-1']]),
    linkBlock('LEADER', 'OIL SQUAD, TALLOW GUARD'),
    linkBlock('SUPPORT', 'SNUFFERS'),
    div('m-0 bg-purple-300', [span('UPDATED')])
  );
  const spec = {
    units: [card],
    sections: [
      [
        'MOTHS',
        [
          markedCard(
            'id-moth',
            'Moth Rider',
            '\u25b2',
            costBlock('YOUR UNIT COSTS', [['1 model', '9 pts']])
          ),
        ],
      ],
    ] as [string, unknown[]][],
    legends: [
      unitCard('id-old', 'Old Beacon', costBlock('YOUR UNIT COSTS', [['1 model', '1 pts']])),
    ],
    detachments: [
      div(
        'm-1 flex flex-col space-y-1',
        [div('flex', [span('Night Shift'), span('1DP')])],
        'det-1'
      ),
    ],
  };
  const page = parseGwPage(pageHtml(spec), 'test-page');

  it('reads units, sections, Legends and detachments with nothing unexplained', () => {
    expect(page.problems).toEqual([]);
    expect(
      page.units.map((u) => [u.id, u.name, u.section, u.area, u.legends, u.changeMark])
    ).toEqual([
      ['id-lamp', 'Lamp Wardens', '', 'units', false, ''],
      ['id-moth', 'Moth Rider', 'MOTHS', 'units', false, '\u25b2'],
      ['id-old', 'Old Beacon', '', 'legends', true, ''],
    ]);
    expect(page.detachments).toEqual([{ id: 'det-1', name: 'Night Shift' }]);
  });

  it('keeps squad text, copy ranges, paid wargear, links and notices', () => {
    const [unit] = page.units;
    expect(
      unit.costBlocks.map((b) => [b.copies, b.lines.map((l) => [l.squad, l.points, l.change])])
    ).toEqual([
      [
        { from: 1, to: 2 },
        [
          ['2 Lampers, 1 Wick', 40, null],
          ['6 models', 75, 5],
        ],
      ],
      [{ from: 3, to: null }, [['2 Lampers, 1 Wick', 50, null]]],
    ]);
    expect(unit.wargear).toMatchObject([
      { id: 'gear-1', item: 'Brass Lantern', points: 4, change: -1 },
    ]);
    expect(unit.leader).toEqual(['OIL SQUAD', 'TALLOW GUARD']);
    expect(unit.support).toEqual(['SNUFFERS']);
    expect(unit.notices).toEqual(['UPDATED']);
  });

  it('keeps and reports a block it does not know, never dropping it', () => {
    const odd = unitCard(
      'id-odd',
      'Odd Unit',
      costBlock('YOUR UNIT COSTS', [['1 model', '5 pts']]),
      div('space-y-2 new-thing', 'Surcharge 3 pts'),
      div('m-0 bg-slate-200', [span('SOMETHING ELSE')])
    );
    const read = parseGwPage(pageHtml({ units: [odd] }), 'test-page');
    expect(read.units[0].unknownBlocks).toEqual(['Surcharge 3 pts', 'SOMETHING ELSE']);
    expect(read.problems.map((p) => p.message)).toEqual([
      'Odd Unit: unrecognised block: Surcharge 3 pts',
      'Odd Unit: unrecognised block: SOMETHING ELSE',
      'UNITS: 2 prices printed but 1 read',
    ]);
  });

  it('reports an unknown price format and cost heading', () => {
    const odd = unitCard(
      'id-odd',
      'Odd Unit',
      costBlock('YOUR WHOLE COSTS', [['1 model', 'free']])
    );
    const messages = parseGwPage(pageHtml({ units: [odd] }), 'test-page').problems.map(
      (p) => p.message
    );
    expect(messages).toContain('Odd Unit: unknown cost heading: YOUR WHOLE COSTS');
    expect(messages).toContain('Odd Unit: unknown price format "free" for "1 model"');
  });

  it('reports the two streams disagreeing on a price', () => {
    const at = (price: string): { units: unknown[] } => ({
      units: [unitCard('id-a', 'Lamp Wardens', costBlock('YOUR UNIT COSTS', [['1 model', price]]))],
    });
    const read = parseGwPage(pageHtml(at('10 pts'), at('15 pts')), 'test-page');
    expect(read.problems.map((p) => p.message)).toContain(
      'the two streams disagree on Lamp Wardens (id-a)'
    );
    expect(read.units[0].costBlocks[0].lines[0].points).toBe(10);
  });

  it('accepts one unit in two sections but not twice in one', () => {
    const twice = unitCard(
      'id-a',
      'Lamp Wardens',
      costBlock('YOUR UNIT COSTS', [['1 model', '10 pts']])
    );
    expect(
      parseGwPage(pageHtml({ units: [twice], sections: [['ALLIES', [twice]]] }), 'p').problems
    ).toEqual([]);
    expect(
      parseGwPage(pageHtml({ units: [twice, twice] }), 'p').problems.map((p) => p.message)
    ).toContain('Lamp Wardens: the page lists id id-a twice in one section');
  });

  it('names the file for a truncated page', () => {
    expect(() => parseGwPage(pageHtml(spec).slice(0, 200), 'test-page')).toThrow(
      'gw-40k-rules/html/legends-shown/test-page.html: the page is truncated'
    );
  });
});
